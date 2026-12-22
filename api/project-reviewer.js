// Project Reviewer proxy — requires valid Supabase JWT with defense_pack entitlement.
// Server-side enforcement: frontend gating alone is not enough.

import { CLAUDE_MODEL, REFUSAL_MESSAGE, buildClaudeBody, keepTextBlocks, isRefusal } from './_lib/claude-model.js';
import { supabaseAdmin } from './_lib/supabase-admin.js';
import { Sentry }        from './_lib/sentry-server.js';
import { rateLimitCheck } from './_lib/rate-limit.js';
import { checkDailyCap, checkUserCap, trackUsage, trackUserUsage } from './_lib/usage-tracker.js';
import { generateTraceId, traceLog } from './_lib/trace.js';
import { logAiCall } from './_lib/ai-cost-log.js';
import { writeSystemLog } from './_lib/system-log.js';
import { setCorsHeaders } from './_lib/cors.js';
import { sendTelegramAlert } from './_lib/telegram.js';
import mammoth from 'mammoth';
import { getReviewerSystemPrompt, buildDocxReviewerUserMessage, buildPdfReviewerUserTextBlock } from './_lib/ai-prompts.js';
import { loadPdfFromStorage, deleteReviewerUpload, sweepStaleUploads } from './_lib/reviewer-storage.js';
import { reserveRun, syncRunCount } from './_lib/run-reservation.js';
import { EXPRESS_TOTAL_LIMITS } from './_lib/express-limits.js';
import { getExpressBetaFree } from './_lib/express-beta.js';

export const config = { maxDuration: 60 };

const MAX_TOKENS_LIMIT = 4096;

/**
 * Project Reviewer — accepts a PDF (base64-encoded in the messages array) and returns
 * a Claude AI review. Requires a valid JWT with defense_pack entitlement. Validates PDF
 * magic bytes (%PDF) and enforces a 4 MB total file size limit server-side before forwarding.
 * System prompt is resolved server-side from promptType + previousSteps (never client-supplied).
 * @param {object} req - Vercel request; expects Authorization header and JSON body with promptType, previousSteps, messages, max_tokens
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 * @throws {Error} If Anthropic request times out after 50s (returns 504)
 */
const handler = async (req, res) => {
  try {
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);

  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: 'No authentication token provided.' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    traceLog(traceId, 'error', '[project-reviewer] ANTHROPIC_API_KEY is not set');
    return res.status(500).json({ error: 'API key not configured on server.' });
  }

  // Phase 1: rate limit + auth in parallel
  let authResult, rl;
  try {
    [authResult, rl] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: 10, ipDay: 100, prefix: 'reviewer' }).catch(() => ({ allowed: true, reason: '' })),
    ]);
  } catch (err) {
    traceLog(traceId, 'error', '[project-reviewer] auth.getUser threw:', err.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }

  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });

  // Phase 2: entitlements + daily cap in parallel (both need user.id or are independent)
  const [entResult, cap] = await Promise.all([
    supabaseAdmin.from('user_entitlements').select('paid_features, run_counts').eq('user_id', user.id).maybeSingle(),
    checkDailyCap().catch(() => ({ allowed: true })),
  ]);

  if (entResult.error) {
    traceLog(traceId, 'error', '[project-reviewer] entitlements query error:', entResult.error.message);
    return res.status(500).json({ error: 'Failed to verify entitlements. Please try again.' });
  }

  const paidFeatures = Array.isArray(entResult.data?.paid_features)
    ? entResult.data.paid_features
    : [];

  const betaFree = await getExpressBetaFree();
  if (!paidFeatures.includes('defense_pack') && !paidFeatures.includes('express_defense') && !betaFree) {
    return res.status(403).json({ error: 'Feature not unlocked. Please purchase the Defense Pack.' });
  }

  if (!cap.allowed) {
    return res.status(503).json({ error: 'FYPro is at capacity for today. Please try again tomorrow.' });
  }

  // Per-user daily spend ceiling. Reviewer is paid-only, so use the paid tier.
  // PDF reviews are the heaviest calls — this stops one account running up the bill.
  const userCap = await checkUserCap(user.id, true);
  if (!userCap.allowed) {
    return res.status(429).json({ error: "You've reached today's usage limit. It resets at midnight UTC." });
  }

  // Lifetime cap for express-only users. Express Defence is a one-time unlock, so
  // the daily ceiling alone leaves total cost unbounded. Defense Pack holders are
  // exempt (richer purchase, bounded by daily caps only). Reserved below, after
  // PDF validation passes, so a malformed upload never consumes a slot.
  const expressOnly = paidFeatures.includes('express_defense') && !paidFeatures.includes('defense_pack');
  const dbRunCounts = (entResult.data?.run_counts && typeof entResult.data.run_counts === 'object')
    ? entResult.data.run_counts
    : {};
  let refundRun = () => {};
  let reservedCount = null;
  let uploadedPath = null;   // set if this request used the PDF-via-storage path

  try {
    const {
      promptType,
      previousSteps,
      messages: clientMessages,
      max_tokens: rawMaxTokens = 2000,
      docx_base64,
      student_context,
      pdf_storage_path,
    } = req.body || {};

    let messages = clientMessages;

    // System prompt resolved server-side from promptType + structured context.
    // The client can no longer send a raw system string — closes the loophole
    // where a Defense Pack user could use this endpoint as a general Claude proxy.
    const system = getReviewerSystemPrompt(promptType, { previousSteps });
    if (!system) {
      return res.status(400).json({ error: 'Invalid or missing promptType.' });
    }

    const max_tokens = Math.min(Number(rawMaxTokens) || 2000, MAX_TOKENS_LIMIT);

    // Server-side file validation: find the PDF source blocks (if any) and check
    // magic bytes + size. The frontend encodes PDFs as base64 and embeds them in
    // the messages array as { type:'document', source:{ type:'base64', data:'...' } }.
    // Size is summed across ALL document blocks and capped at 4 MB decoded
    // (~5.6 MB base64) — matches the frontend MAX_BYTES limit and stays under
    // Vercel's ~4.5 MB request body cap, which would reject larger payloads anyway.
    if (Array.isArray(messages)) {
      const MAX_TOTAL_B64_CHARS = 5_600_000;
      let totalB64Chars = 0;
      for (const msg of messages) {
        const content = Array.isArray(msg.content) ? msg.content : [];
        for (const block of content) {
          if (block?.type === 'document' && block?.source?.type === 'base64') {
            const b64 = block.source.data || '';
            totalB64Chars += b64.length;
            if (totalB64Chars > MAX_TOTAL_B64_CHARS) {
              return res.status(400).json({ error: 'File too large. Maximum size is 4 MB.' });
            }
            // Magic-byte check: first 4 bytes of a PDF must be %PDF (25 50 44 46)
            const headerBytes = Buffer.from(b64.slice(0, 8), 'base64');
            if (headerBytes.slice(0, 4).toString('ascii') !== '%PDF') {
              return res.status(400).json({ error: 'Invalid file type. Only PDF files are accepted.' });
            }
          }
        }
      }
    }

    // For DOCX uploads: extract full text server-side with mammoth, then build the
    // user message here instead of trusting the client-side extracted text (which was
    // capped at 12,000 characters — roughly the first 3-4 pages of a full project).
    if (docx_base64) {
      if (typeof docx_base64 !== 'string' || docx_base64.length === 0) {
        return res.status(400).json({ error: 'Invalid DOCX data.' });
      }
      // Size cap: same 4 MB decoded ceiling as PDFs (~5.6 MB as base64).
      if (docx_base64.length > 5_600_000) {
        return res.status(400).json({ error: 'File too large. Maximum size is 4 MB.' });
      }
      let extractedText;
      try {
        const buffer = Buffer.from(docx_base64, 'base64');
        const { value, messages: warnings } = await mammoth.extractRawText({ buffer });
        extractedText = value;
        if (warnings && warnings.length) {
          traceLog(traceId, 'warn', '[project-reviewer] mammoth warnings:', warnings.map(w => w.message).join('; '));
        }
      } catch (mammothErr) {
        traceLog(traceId, 'error', '[project-reviewer] mammoth extraction failed:', mammothErr.message);
        return res.status(400).json({
          error: 'Could not extract text from this Word file — it may be encrypted or image-only. Please convert it to PDF and upload again.',
        });
      }
      if (!extractedText || extractedText.trim().length < 20) {
        return res.status(400).json({
          error: 'No text content found in this Word file — it may contain only images. Please convert it to PDF and upload again.',
        });
      }
      messages = [{ role: 'user', content: buildDocxReviewerUserMessage(student_context, extractedText) }];
    }

    // PDF-via-storage path: the browser uploaded the PDF directly to the
    // project-uploads bucket (off this 60s-capped function) and sent only a
    // reference. Download + validate here, then build the same document block
    // the inline-base64 path used. Cleanup is scheduled for every exit below.
    if (pdf_storage_path) {
      if (typeof pdf_storage_path !== 'string' || !pdf_storage_path) {
        return res.status(400).json({ error: 'Invalid upload reference.' });
      }
      uploadedPath = pdf_storage_path;
      // Opportunistic orphan cleanup for this user — best-effort, never blocks.
      sweepStaleUploads(supabaseAdmin, user.id).catch(() => {});
      let pdfBase64;
      try {
        pdfBase64 = await loadPdfFromStorage({ storageClient: supabaseAdmin, userId: user.id, storagePath: pdf_storage_path });
      } catch (err) {
        await deleteReviewerUpload(supabaseAdmin, uploadedPath);
        const status = err.code === 'OWNERSHIP' ? 403
          : err.code === 'DOWNLOAD_FAILED' ? 502 : 400;
        return res.status(status).json({ error: err.code === 'OWNERSHIP'
          ? 'You do not have access to that upload.'
          : err.message });
      }
      messages = [{
        role: 'user',
        content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: pdfBase64 } },
          { type: 'text', text: buildPdfReviewerUserTextBlock(student_context) },
        ],
      }];
    }

    // Reserve a lifetime slot for express-only users now that the file is valid.
    // The relevance pre-check (promptType === 'relevance-check') is a cheap ~200-token
    // gate call, not an actual review — it must never consume a lifetime slot, otherwise
    // a text upload burns two of the user's 5 reviews (pre-check + review) for one document.
    if (expressOnly && promptType !== 'relevance-check') {
      const r = await reserveRun({
        dbKey: 'express_reviewer',
        userId: user.id,
        limit: EXPRESS_TOTAL_LIMITS.express_reviewer,
        dbRunCounts,
      });
      if (!r.allowed) {
        await deleteReviewerUpload(supabaseAdmin, uploadedPath); // no-op for non-storage paths
        return res.status(429).json({
          error: `You've used all ${EXPRESS_TOTAL_LIMITS.express_reviewer} of your Express project reviews.`,
        });
      }
      refundRun     = r.refund;
      reservedCount = r.reservedCount;
    }

    const start = Date.now();

    // ── Streaming path (?stream=1) ────────────────────────────────────────────
    // Pipes Anthropic SSE chunks to the client so the browser connection stays
    // alive on slow/Nigerian networks that drop idle 30+ second requests.
    if (req.query?.stream === '1') {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('X-Accel-Buffering', 'no');

      const send = (data) => { if (!res.writableEnded) res.write(`data: ${JSON.stringify(data)}\n\n`); };

      let anthropicRes;
      try {
        anthropicRes = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-beta': 'pdfs-2024-09-25',
          },
          body: JSON.stringify(buildClaudeBody({ max_tokens, system, messages, stream: true, effort: 'medium' })),
          signal: AbortSignal.timeout(55000),
        });
      } catch (err) {
        await refundRun();
        send({ type: 'error', message: err.name === 'TimeoutError' || err.name === 'AbortError'
          ? 'Request timed out. Please try again.'
          : 'An unexpected error occurred. Please try again.' });
        await deleteReviewerUpload(supabaseAdmin, uploadedPath);
        res.end();
        return;
      }

      if (!anthropicRes.ok) {
        await refundRun();
        const errData = await anthropicRes.json().catch(() => ({}));
        const rawMsg = errData.error?.message || '';
        let userMsg;
        if (anthropicRes.status === 429 || rawMsg.includes('rate limit') || rawMsg.includes('tokens per minute')) {
          userMsg = 'Your document is too large to process right now. Try uploading a shorter excerpt (10–15 pages) or a .txt version of your key chapters.';
        } else if (anthropicRes.status === 402 || rawMsg.includes('credit') || rawMsg.includes('billing')) {
          userMsg = 'Service temporarily unavailable. Please try again later.';
        } else {
          userMsg = 'AI service error. Please try again.';
        }
        send({ type: 'error', message: userMsg });
        await deleteReviewerUpload(supabaseAdmin, uploadedPath);
        res.end();
        return;
      }

      const reader = anthropicRes.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      let fullText = '';
      let inputTokens = 0;
      let outputTokens = 0;
      let stopReason = null;

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buf += decoder.decode(value, { stream: true });
          const lines = buf.split('\n');
          buf = lines.pop();
          for (const line of lines) {
            if (!line.startsWith('data: ')) continue;
            const raw = line.slice(6).trim();
            if (!raw || raw === '[DONE]') continue;
            let ev;
            try { ev = JSON.parse(raw); } catch { continue; }
            if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') {
              fullText += ev.delta.text;
              send({ type: 'delta', text: ev.delta.text });
            } else if (ev.type === 'message_start') {
              inputTokens = ev.message?.usage?.input_tokens || 0;
            } else if (ev.type === 'message_delta') {
              stopReason = ev.delta?.stop_reason;
              outputTokens = ev.usage?.output_tokens || 0;
            }
          }
        }
      } catch (err) {
        await refundRun();
        if (res.headersSent) {
          const isTimeout = err.name === 'TimeoutError' || err.name === 'AbortError';
          send({ type: 'error', message: isTimeout
            ? 'This is taking too long — your document may be too large. Try uploading a shorter document or a .txt version.'
            : 'Connection dropped mid-review. Please try again.' });
          if (!res.writableEnded) res.end();
        }
        await deleteReviewerUpload(supabaseAdmin, uploadedPath);
        return;
      }

      if (inputTokens || outputTokens) {
        await trackUsage(inputTokens, outputTokens, CLAUDE_MODEL).catch(() => {});
        await trackUserUsage(user.id, inputTokens, outputTokens, CLAUDE_MODEL).catch(() => {});
        await logAiCall({ userId: user.id, feature: 'project-reviewer', model: CLAUDE_MODEL, tokensIn: inputTokens, tokensOut: outputTokens, traceId, durationMs: Date.now() - start });
      }

      if (stopReason === 'refusal') {
        await refundRun();
        send({ type: 'error', message: REFUSAL_MESSAGE });
        await deleteReviewerUpload(supabaseAdmin, uploadedPath);
        res.end();
        return;
      }

      if (stopReason === 'max_tokens') {
        await refundRun();
        send({ type: 'error', message: 'The review was too long to complete. Please try again or upload a shorter document.' });
        await deleteReviewerUpload(supabaseAdmin, uploadedPath);
        res.end();
        return;
      }

      let parsed;
      try {
        const stripped = fullText.replace(/```json|```/g, '').trim();
        const jsonMatch = stripped.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
        parsed = JSON.parse(jsonMatch ? jsonMatch[0] : stripped);
      } catch {
        await refundRun();
        send({ type: 'error', message: 'Received an unexpected response. Please try again.' });
        await deleteReviewerUpload(supabaseAdmin, uploadedPath);
        res.end();
        return;
      }

      // Merged relevance gate: a wrong-document rejection completed the call but
      // must not consume an Express lifetime review slot — refund instead of sync.
      // Awaited so the decrement lands before we respond and Vercel freezes the function.
      const wrongDocument = parsed && parsed.relevant === false;
      if (wrongDocument) {
        await refundRun();
      } else if (expressOnly && reservedCount !== null) {
        await syncRunCount({ userId: user.id, dbKey: 'express_reviewer', newCount: reservedCount, dbRunCounts }).catch(() => {});
      }

      // Safety-net log only — the system prompt now instructs 1-3 genuine
      // weaknesses (never fabricated to hit exactly 3), never 0. This never
      // blocks or retries the response; it exists purely so system_logs shows
      // whether the model ever actually violates that floor in practice.
      if (!wrongDocument && Array.isArray(parsed?.weaknesses) && parsed.weaknesses.length === 0) {
        writeSystemLog({
          severity: 'warning',
          feature: 'Project Reviewer',
          source: 'ai',
          plain_message: 'Reviewer returned 0 weaknesses despite 1-3 floor instruction',
          raw_detail: { userId: user.id },
        });
      }

      const streamDuration = Date.now() - start;
      supabaseAdmin.from('response_times').insert({ feature: 'project-reviewer', duration_ms: streamDuration, user_id: user.id }).then(() => {}, () => {});

      await deleteReviewerUpload(supabaseAdmin, uploadedPath);
      send({ type: 'done', result: parsed });
      res.end();
      return;
    }
    // ── End streaming path ────────────────────────────────────────────────────

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-beta': 'pdfs-2024-09-25',
      },
      body: JSON.stringify(buildClaudeBody({ max_tokens, system, messages, effort: 'medium' })),
      signal: AbortSignal.timeout(50000),
    });

    const data = keepTextBlocks(await response.json());
    console.log('[project-reviewer] Anthropic responded with status:', response.status);
    if (data.usage) {
      await trackUsage(data.usage.input_tokens, data.usage.output_tokens, CLAUDE_MODEL);
      await trackUserUsage(user.id, data.usage.input_tokens, data.usage.output_tokens, CLAUDE_MODEL);
      await logAiCall({ userId: user.id, feature: 'project-reviewer', model: CLAUDE_MODEL, tokensIn: data.usage.input_tokens, tokensOut: data.usage.output_tokens, traceId, durationMs: Date.now() - start });
    }

    if (response.ok && isRefusal(data)) {
      await refundRun();
      await deleteReviewerUpload(supabaseAdmin, uploadedPath);
      return res.status(422).json({ error: REFUSAL_MESSAGE });
    }

    if (response.ok) {
      // Guard against truncated responses — if Claude hit the token limit the JSON
      // will be incomplete and the client will show "unexpected response" despite 200.
      if (data?.stop_reason === 'max_tokens') {
        await refundRun();
        await deleteReviewerUpload(supabaseAdmin, uploadedPath);
        traceLog(traceId, 'warn', '[project-reviewer] Claude hit max_tokens — response truncated');
        return res.status(500).json({ error: 'The review was too long to complete. Please try again or upload a shorter document.' });
      }

      // Merged relevance gate (non-streaming mirror): parse the output to detect a
      // wrong-document rejection and refund the Express slot instead of persisting it.
      let nsParsed = null;
      try {
        const nsText     = data?.content?.[0]?.text || '';
        const nsStripped = nsText.replace(/```json|```/g, '').trim();
        const nsMatch    = nsStripped.match(/\{[\s\S]*\}|\[[\s\S]*\]/);
        nsParsed = JSON.parse(nsMatch ? nsMatch[0] : nsStripped);
      } catch { /* unparseable output is surfaced by the client's shape validation */ }

      if (nsParsed && nsParsed.relevant === false) {
        // Awaited for the same reason as syncRunCount below: fire before responding,
        // Vercel freezes the function right after.
        await refundRun();
      } else if (expressOnly && reservedCount !== null) {
        // Persist the reserved lifetime count (display/fallback only — Redis is the
        // enforcement source). Fire before responding; Vercel freezes after.
        await syncRunCount({ userId: user.id, dbKey: 'express_reviewer', newCount: reservedCount, dbRunCounts });
      }

      // Same safety-net log as the streaming path above.
      const nsWrongDocument = nsParsed && nsParsed.relevant === false;
      if (!nsWrongDocument && Array.isArray(nsParsed?.weaknesses) && nsParsed.weaknesses.length === 0) {
        writeSystemLog({
          severity: 'warning',
          feature: 'Project Reviewer',
          source: 'ai',
          plain_message: 'Reviewer returned 0 weaknesses despite 1-3 floor instruction',
          raw_detail: { userId: user.id },
        });
      }

      const duration = Date.now() - start;
      const insertPromise  = supabaseAdmin.from('response_times').insert({ feature: 'project-reviewer', duration_ms: duration, user_id: user.id });
      const timeoutPromise = new Promise(resolve => setTimeout(resolve, 3000));
      await Promise.race([insertPromise, timeoutPromise]).catch(err => {
        traceLog(traceId, 'error', '[project-reviewer] response_times insert failed:', err?.message, err?.code, err?.details, err?.hint, JSON.stringify(err));
      });

      await deleteReviewerUpload(supabaseAdmin, uploadedPath);
      return res.status(200).json(data);
    }

    // Non-ok Anthropic response — refund the run and return a sanitised error.
    // Never forward the raw Anthropic error body (it can carry org IDs / URLs).
    await refundRun();
    await deleteReviewerUpload(supabaseAdmin, uploadedPath);
    const rawMsg = String(data?.error?.message || '');
    traceLog(traceId, 'error', '[project-reviewer] Anthropic error', response.status, rawMsg.slice(0, 200));
    let userMsg;
    if (response.status === 429 || rawMsg.includes('rate limit') || rawMsg.includes('tokens per minute')) {
      userMsg = 'Your document is too large to process right now. Try uploading a shorter excerpt (10–15 pages) or a .txt version of your key chapters.';
    } else {
      userMsg = 'AI service error. Please try again.';
    }
    const status = response.status === 429 ? 429 : response.status >= 500 ? 503 : response.status;
    return res.status(status).json({ error: userMsg });
  } catch (err) {
    await refundRun(); // request never produced a result — don't charge the run
    await deleteReviewerUpload(supabaseAdmin, uploadedPath); // no-op for non-storage paths
    // If SSE has already started (streaming path), we cannot write another HTTP response.
    // Alert on Telegram for visibility and close the stream cleanly.
    if (res.headersSent) {
      sendTelegramAlert(`🔴 Project Reviewer failed mid-stream for user:${user.id.slice(0, 8)} — ${err.message}`).catch(() => null);
      if (!res.writableEnded) res.end();
      return;
    }
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      traceLog(traceId, 'error', '[project-reviewer] Anthropic request timed out after 55s');
      sendTelegramAlert(`⏱️ Project Reviewer timed out for user:${user.id.slice(0, 8)} (Defense Pack)`).catch(() => null);
      return res.status(504).json({ error: 'Request timed out. Please try again.' });
    }
    traceLog(traceId, 'error', '[project-reviewer] error:', err.message);
    sendTelegramAlert(`🔴 Project Reviewer failed for user:${user.id.slice(0, 8)} — ${err.message}`).catch(() => null);
    writeSystemLog({
      severity: 'error',
      feature: 'Project Reviewer',
      source: 'ai',
      plain_message: 'A project review failed — PDF may be too large or AI timed out',
      raw_detail: { error: err.message, userId: user.id },
    });
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
  } catch (err) {
    Sentry.captureException(err, { tags: { trace_id: res.getHeader('X-Trace-Id') } });
    console.error('[api/project-reviewer] unhandled error:', err);
    if (!res.headersSent) return res.status(500).json({ error: 'Internal server error' });
  }
};

export default handler;
