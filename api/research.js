// FYPro — Research proxy
// ?action=validate → Topic Validator (5 papers, augments system prompt)
// ?action=lit-map  → Literature Map  (20 papers, clusters into themes)
// ?action=cite     → the editor's Sources panel (paper search or DOI lookup, no AI)

import { CLAUDE_MODEL, REFUSAL_MESSAGE, buildClaudeBody, keepTextBlocks, isRefusal } from './_lib/claude-model.js';
import { rateLimitCheck, redis, freeRunKey } from './_lib/rate-limit.js';
import { setCorsHeaders }                 from './_lib/cors.js';
import { checkDailyCap, checkUserCap, trackUsage, trackUserUsage } from './_lib/usage-tracker.js';
import { getCached, setCached, buildCacheKey } from './_lib/cache.js';
import { generateTraceId, traceLog }      from './_lib/trace.js';
import { logAiCall }                      from './_lib/ai-cost-log.js';
import { fetchPapersForValidation, fetchPapersForLitMap, fetchPapersToCite } from './_lib/papers.js';
import { supabaseAdmin }                  from './_lib/supabase-admin.js';
import { TOPIC_VALIDATOR_SYSTEM, LITERATURE_MAP_SYSTEM } from './_lib/ai-prompts.js';
import { FREE_STEP_LIMITS }               from './_lib/free-limits.js';
import { sendTelegramAlert }              from './_lib/telegram.js';
import { writeSystemLog }                 from './_lib/system-log.js';
import { validate, CiteSearchSchema }     from './_lib/validate.js';
import { Sentry }                         from './_lib/sentry-server.js';
import { extractModelJson }               from './_lib/parse-model-json.js';
import { logServerGenerationFailure }     from './_lib/generation-failure.js';

export const config = { maxDuration: 60 };

const CLAUDE_TTL = 86400; // 24h
const MAX_TOKENS_LIMIT = 4096; // hard cap on client-requested output tokens (matches ai.js)

/**
 * Per-user daily spend gate for the research endpoints. Topic Validator and
 * Literature Map are reachable by free users, so this is a primary place a
 * free-tier abuser could try to run up the global bill. Looks up the user's
 * entitlement tier (so paid users get the higher ceiling), then checks their
 * per-user counter. On a 429 it writes the response and returns true.
 * If entitlements can't be read we conservatively assume the free tier.
 * @param {string}  userId
 * @param {object}  res
 * @param {boolean} [knownIsPaid] - If provided, skips the entitlement fetch (caller already knows the tier).
 * @returns {Promise<boolean>} true if the request was blocked (response sent)
 */
async function userCapBlocked(userId, res, knownIsPaid) {
  let isPaid = knownIsPaid;
  if (typeof isPaid !== 'boolean') {
    try {
      const { data } = await supabaseAdmin
        .from('user_entitlements')
        .select('paid_features')
        .eq('user_id', userId)
        .maybeSingle();
      const pf = Array.isArray(data?.paid_features) ? data.paid_features : [];
      isPaid = pf.includes('student_pack') || pf.includes('defense_pack') || pf.includes('express_defense');
    } catch (e) {
      console.error('[research] entitlements fetch for cap tier failed (assuming free):', e.message);
      isPaid = false;
    }
  }
  const userCap = await checkUserCap(userId, isPaid);
  if (!userCap.allowed) {
    res.status(429).json({
      error: isPaid
        ? "You've reached today's usage limit. It resets at 1am, Nigerian time."
        : "You've reached today's free usage limit. Upgrade for more, or try again after 1am, Nigerian time.",
    });
    return true;
  }
  return false;
}

/**
 * Topic Validator — fetches up to 5 real papers from Semantic Scholar/OpenAlex, augments the
 * system prompt with them, then calls Claude. Injects paper metadata into the JSON verdict before
 * caching. Responses cached for 24h.
 * @param {object} req - Vercel request; expects Authorization header and JSON body with topic, messages, max_tokens
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 * @throws {Error} If Anthropic request times out after 50s (returns 504)
 */
async function handleValidate(req, res) {
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'API key not configured on server.' });

  const { messages, max_tokens: rawMaxTokens = 2000, topic } = req.body || {};
  const max_tokens = Math.min(Number(rawMaxTokens) || 2000, MAX_TOKENS_LIMIT);

  if (!topic || typeof topic !== 'string' || topic.trim().length < 5) {
    return res.status(400).json({ error: 'Topic must be at least 5 characters.' });
  }
  const topicWordCount = topic.trim() === '' ? 0 : topic.trim().split(/\s+/).length;
  if (topicWordCount > 500) {
    return res.status(400).json({ error: 'Input too long. Please shorten your text to continue.' });
  }

  const userContent = messages?.find(m => m.role === 'user')?.content ?? '';
  const userPrompt  = typeof userContent === 'string' ? userContent : JSON.stringify(userContent);
  // Cache key uses the server-side system prompt — client can no longer influence it
  const claudeKey   = buildCacheKey('topic-validator', TOPIC_VALIDATOR_SYSTEM, userPrompt);

  let authResult, rl, cap, claudeCached;
  try {
    [authResult, rl, cap, claudeCached] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: 10, ipDay: 200, prefix: 'topic-validator' }).catch(() => ({ allowed: true, reason: '' })),
      checkDailyCap().catch(() => ({ allowed: true })),
      getCached(claudeKey).catch(() => null),
    ]);
  } catch (err) {
    traceLog(traceId, 'error', '[research/validate] auth.getUser threw:', err.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }

  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });
  if (!cap.allowed) return res.status(503).json({ error: 'FYPro is at capacity for today. Please try again tomorrow.' });

  if (claudeCached) {
    const { error: cacheInsertErr } = await supabaseAdmin.from('response_times').insert({ feature: 'topic-validator', duration_ms: 0, user_id: user.id });
    if (cacheInsertErr) {
      traceLog(traceId, 'error', '[research/validate] response_times insert failed (cache-hit):', cacheInsertErr?.message, cacheInsertErr?.code, cacheInsertErr?.details, cacheInsertErr?.hint, JSON.stringify(cacheInsertErr));
    }
    await logAiCall({ userId: user.id, feature: 'topic-validator', model: CLAUDE_MODEL, cacheHit: true, traceId });
    res.setHeader('X-Cache', 'HIT');
    return res.status(200).json(claudeCached);
  }

  // Fetch entitlements once on the cache-miss path: tier (for the per-user spend
  // cap) and run_counts (for the free-tier run limit below).
  let entData = null;
  try {
    const { data } = await supabaseAdmin
      .from('user_entitlements')
      .select('paid_features, run_counts')
      .eq('user_id', user.id)
      .maybeSingle();
    entData = data;
  } catch (e) {
    traceLog(traceId, 'error', '[research/validate] entitlements fetch failed (assuming free):', e.message);
  }
  const paidFeatures = Array.isArray(entData?.paid_features) ? entData.paid_features : [];
  // express_defense is no longer sold, but the students who bought it keep paid access.
  const isPaidUser = ['student_pack', 'defense_pack', 'express_defense'].some(f => paidFeatures.includes(f));

  // Per-user spend gate on cache miss (cache hits above cost nothing).
  if (await userCapBlocked(user.id, res, isPaidUser)) return;

  // Server-side free-tier run limit for Topic Validator. The client enforces the
  // same limit, but the client check is bypassable — this is the authoritative
  // gate. Mirrors the atomic reservation pattern in api/ai.js handleGeneral.
  const freeLimit   = FREE_STEP_LIMITS.topic_validator;
  const dbRunCounts = (entData?.run_counts && typeof entData.run_counts === 'object') ? entData.run_counts : {};
  const serverCount = typeof dbRunCounts.topic_validator === 'number' ? dbRunCounts.topic_validator : 0;

  if (!isPaidUser && serverCount >= freeLimit) {
    return res.status(429).json({ error: 'Free tier limit reached for this feature. Upgrade to the Student Pack to continue.' });
  }

  // Atomic run reservation — closes the concurrency race where N parallel requests
  // all pass the read-check above before any increment lands. Counter is seeded
  // from the DB count (SET NX), then INCR reserves a slot. Refunded if the call
  // fails. Fails open to the read-check above if Redis is unavailable.
  let runKey = null;
  let reservedCount = null;
  if (!isPaidUser) {
    try {
      const key = freeRunKey('topic_validator', user.id);
      await redis.set(key, serverCount, { nx: true });
      reservedCount = await redis.incr(key);
      runKey = key;
      if (reservedCount > freeLimit) {
        return res.status(429).json({ error: 'Free tier limit reached for this feature. Upgrade to the Student Pack to continue.' });
      }
    } catch (redisErr) {
      traceLog(traceId, 'error', '[research/validate] run reservation failed (failing open):', redisErr?.message);
      runKey = null;
      reservedCount = null;
    }
  }
  const refundRun = () => { if (runKey) redis.decr(runKey).catch(() => {}); };

  try {

    const papersResult = await fetchPapersForValidation(topic.trim());

    let augmentedSystem = TOPIC_VALIDATOR_SYSTEM;
    if (papersResult.papers.length > 0) {
      const papersList = papersResult.papers.slice(0, 5)
        .map((p, i) => {
          const authors  = p.authors.slice(0, 3).join(', ') || 'Unknown';
          const rawAbstract = p.abstract ? p.abstract.slice(0, 400) + (p.abstract.length > 400 ? '…' : '') : '';
          const abstract = rawAbstract ? ` Abstract: ${rawAbstract}` : '';
          return `${i + 1}. "${p.title}" (${p.year || 'n.d.'}). Authors: ${authors}.${abstract}`;
        })
        .join('\n');
      augmentedSystem += `\n\nReal papers in this area:\n${papersList}\n\nUse these to inform your validation. DO NOT invent papers.`;
      if (papersResult.sparse_literature) {
        augmentedSystem += '\nSparse literature flag is active — do not penalize the topic for low paper count. Frame it as "limited prior work, which can strengthen originality but increases methodology risk."';
      }
      if (papersResult.status === 'metadata_only') {
        augmentedSystem += '\nOnly paper titles and authors are available — no abstracts. Validate based on topic construction and what the titles reveal.';
      }
    } else {
      augmentedSystem += '\n\nNo real papers were found for this topic. Validate the topic based on its construction and feasibility alone. Mention to the student that we could not find directly related published work — this may be a research gap or may indicate the topic needs reframing.';
    }

    const start = Date.now();
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         apiKey,
        'anthropic-version': '2023-06-01',
      },
      body:   JSON.stringify(buildClaudeBody({ max_tokens, system: augmentedSystem, messages })),
      signal: AbortSignal.timeout(50000),
    });

    const data = keepTextBlocks(await response.json());
    if (data.usage) {
      await trackUsage(data.usage.input_tokens, data.usage.output_tokens, CLAUDE_MODEL);
      await trackUserUsage(user.id, data.usage.input_tokens, data.usage.output_tokens, CLAUDE_MODEL);
      await logAiCall({ userId: user.id, feature: 'topic-validator', model: CLAUDE_MODEL, tokensIn: data.usage.input_tokens, tokensOut: data.usage.output_tokens, traceId });
    }

    if (isRefusal(data)) {
      refundRun();
      return res.status(422).json({ error: REFUSAL_MESSAGE });
    }

    if (!response.ok) {
      refundRun(); // Anthropic returned an error status — don't charge the run
      const errorMsg = data?.error?.message || data?.error || `Claude API error (${response.status})`;
      traceLog(traceId, 'error', '[research/validate] Anthropic error:', response.status, errorMsg);
      return res.status(502).json({ error: errorMsg });
    }

    // Reject a "successful" Anthropic call whose output is truncated or not
    // valid JSON BEFORE it can charge the free-tier run or get cached — this
    // replaces the old silent console.warn-and-continue behavior, which used
    // to charge the run and cache a broken response even when this exact
    // parse attempt failed.
    const check = extractModelJson(data);
    if (!check.ok) {
      refundRun();
      await logServerGenerationFailure({
        userId: user.id,
        feature: 'topic_validator',
        errorMessage: `validation failed (${check.reason})`,
      });
      return res.status(422).json({
        error: "FYPro's AI returned an unusable response. This attempt didn't use one of your free generations — please try again.",
      });
    }

    // Inject real paper metadata into the validated verdict before caching/returning.
    check.parsed.papers            = papersResult.papers;
    check.parsed.papers_status     = papersResult.status;
    check.parsed.sparse_literature = papersResult.sparse_literature;
    data.content[0].text           = JSON.stringify(check.parsed);

    res.setHeader('X-Cache', 'MISS');
    setCached(claudeKey, data, CLAUDE_TTL);

    // Sync the DB run count for free users — fire-and-forget, mirrors the Redis
    // reservation (or read+1 when Redis was unavailable). Display/fallback only.
    if (!isPaidUser) {
      const newCount = reservedCount ?? (serverCount + 1);
      const { error: runSyncErr } = await supabaseAdmin
        .from('user_entitlements')
        .upsert(
          { user_id: user.id, run_counts: { ...dbRunCounts, topic_validator: newCount }, updated_at: new Date().toISOString() },
          { onConflict: 'user_id' }
        );
      if (runSyncErr) traceLog(traceId, 'error', '[research/validate] run count sync failed:', runSyncErr?.message);
    }

    const duration = Date.now() - start;
    const insertPromise  = supabaseAdmin.from('response_times').insert({ feature: 'topic-validator', duration_ms: duration, user_id: user.id });
    const timeoutPromise = new Promise(resolve => setTimeout(resolve, 3000));
    await Promise.race([insertPromise, timeoutPromise]).catch(err => {
      traceLog(traceId, 'error', '[research/validate] response_times insert failed:', err?.message, err?.code, err?.details, err?.hint, JSON.stringify(err));
    });
    return res.status(200).json(data);
  } catch (err) {
    refundRun(); // request never produced a result — don't charge the run
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      traceLog(traceId, 'error', '[research/validate] Anthropic request timed out after 50s');
      return res.status(504).json({ error: 'Request timed out. Please try again.' });
    }
    traceLog(traceId, 'error', '[research/validate]', err.message);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}

/**
 * Literature Map — fetches up to 20 papers and asks Claude to cluster them into 4–6 themes.
 * Returns 422 if no papers are found after sparse-literature filtering. Responses cached 24h.
 * @param {object} req - Vercel request; expects Authorization header and JSON body with topic, messages, max_tokens
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 * @throws {Error} If Anthropic request times out after 50s (returns 504)
 */
async function handleLitMap(req, res) {
  const traceId = generateTraceId();
  res.setHeader('X-Trace-Id', traceId);

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Authentication required.' });

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'API key not configured on server.' });

  const { messages, max_tokens: rawMaxTokens = 3000, topic } = req.body || {};
  const max_tokens = Math.min(Number(rawMaxTokens) || 3000, MAX_TOKENS_LIMIT);

  if (!topic || typeof topic !== 'string' || topic.trim().length < 5) {
    return res.status(400).json({ error: 'Topic must be at least 5 characters.' });
  }

  const userContent = messages?.find(m => m.role === 'user')?.content ?? '';
  const userPrompt  = typeof userContent === 'string' ? userContent : JSON.stringify(userContent);
  // Cache key uses the server-side system prompt — client can no longer influence it
  const claudeKey   = buildCacheKey('literature-map', LITERATURE_MAP_SYSTEM, userPrompt);

  let authResult, rl, cap, claudeCached;
  try {
    [authResult, rl, cap, claudeCached] = await Promise.all([
      supabaseAdmin.auth.getUser(token),
      rateLimitCheck(req, { userDay: 20, ipDay: 200, prefix: 'literature-map' }).catch(() => ({ allowed: true, reason: '' })),
      checkDailyCap().catch(() => ({ allowed: true })),
      getCached(claudeKey).catch(() => null),
    ]);
  } catch (err) {
    traceLog(traceId, 'error', '[research/lit-map] auth.getUser threw:', err.message);
    return res.status(503).json({ error: 'Authentication service unavailable. Please try again.' });
  }

  const { data: { user } = {}, error: authError } = authResult;
  if (authError || !user) return res.status(401).json({ error: 'Invalid or expired authentication token.' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });
  if (!cap.allowed) return res.status(503).json({ error: 'FYPro is at capacity for today. Please try again tomorrow.' });

  if (claudeCached) {
    const { error: cacheInsertErr } = await supabaseAdmin.from('response_times').insert({ feature: 'lit-map', duration_ms: 0, user_id: user.id });
    if (cacheInsertErr) {
      traceLog(traceId, 'error', '[research/lit-map] response_times insert failed (cache-hit):', cacheInsertErr?.message, cacheInsertErr?.code, cacheInsertErr?.details, cacheInsertErr?.hint, JSON.stringify(cacheInsertErr));
    }
    await logAiCall({ userId: user.id, feature: 'lit-map', model: CLAUDE_MODEL, cacheHit: true, traceId });
    res.setHeader('X-Cache', 'HIT');
    return res.status(200).json(claudeCached);
  }

  // Per-user spend gate on cache miss (cache hits above cost nothing).
  if (await userCapBlocked(user.id, res)) return;

  try {

    const papersResult = await fetchPapersForLitMap(topic.trim());

    let papers = papersResult.papers;
    if (papersResult.sparse_literature) {
      papers = papers.filter(p => p.abstract != null && p.abstract.length > 0);
    }

    if (papers.length === 0) {
      return res.status(422).json({
        error:   'no_papers_found',
        message: "We couldn't find papers for this topic. Try broadening it (remove geographic specifics like 'in Nigeria') or check the spelling.",
      });
    }

    const papersList = papers.slice(0, 15)
      .map((p, i) => {
        const firstAuthor  = p.authors?.[0] || 'Unknown';
        const citations    = typeof p.citationCount === 'number' ? ` Citations: ${p.citationCount}.` : '';
        const rawAbstract  = p.abstract ? p.abstract.slice(0, 300) + (p.abstract.length > 300 ? '…' : '') : '';
        const abstract     = rawAbstract ? ` Abstract: ${rawAbstract}` : '';
        return `${i + 1}. "${p.title}" (${p.year || 'n.d.'}). Authors: ${firstAuthor}.${citations}${abstract}`;
      })
      .join('\n');

    const augmentedSystem = LITERATURE_MAP_SYSTEM +
      `\n\nReal papers in this area:\n${papersList}\n\n` +
      `Cluster these real papers into 3 to 6 themes. Use ONLY the papers provided. ` +
      `Do NOT invent papers or add citations not in this list. ` +
      `Each theme should contain the paper numbers (1-based indices) that belong to it — ` +
      `include a "paper_indices" array of integers in each thematic_area object.` +
      (papersResult.sparse_literature ? '\nNote: limited published work was found — acknowledge this as a potential research gap in the synthesis_guide.' : '');

    const start = Date.now();
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: {
        'Content-Type':      'application/json',
        'x-api-key':         apiKey,
        'anthropic-version': '2023-06-01',
      },
      body:   JSON.stringify(buildClaudeBody({ max_tokens, system: augmentedSystem, messages })),
      signal: AbortSignal.timeout(50000),
    });

    const data = keepTextBlocks(await response.json());
    if (data.usage) {
      await trackUsage(data.usage.input_tokens, data.usage.output_tokens, CLAUDE_MODEL);
      await trackUserUsage(user.id, data.usage.input_tokens, data.usage.output_tokens, CLAUDE_MODEL);
      await logAiCall({ userId: user.id, feature: 'lit-map', model: CLAUDE_MODEL, tokensIn: data.usage.input_tokens, tokensOut: data.usage.output_tokens, traceId });
    }

    if (isRefusal(data)) return res.status(422).json({ error: REFUSAL_MESSAGE });

    if (response.ok && data.content?.[0]?.text) {
      try {
        const raw     = data.content[0].text;
        const cleaned = raw.replace(/```json/gi, '').replace(/```/g, '').trim();
        const match   = cleaned.match(/\{[\s\S]*\}/);
        if (match) {
          const litMap = JSON.parse(match[0]);
          litMap.papers            = papers;
          litMap.papers_status     = papersResult.status;
          litMap.sparse_literature = papersResult.sparse_literature;
          data.content[0].text     = JSON.stringify(litMap);
        }
      } catch {
        traceLog(traceId, 'warn', '[research/lit-map] Could not inject papers into Claude response — returning map only');
      }
    }

    if (!response.ok) {
      const errorMsg = data?.error?.message || data?.error || `Claude API error (${response.status})`;
      traceLog(traceId, 'error', '[research/lit-map] Anthropic error:', response.status, errorMsg);
      return res.status(502).json({ error: errorMsg });
    }

    res.setHeader('X-Cache', 'MISS');
    setCached(claudeKey, data, CLAUDE_TTL);
    const duration = Date.now() - start;
    const insertPromise  = supabaseAdmin.from('response_times').insert({ feature: 'lit-map', duration_ms: duration, user_id: user.id });
    const timeoutPromise = new Promise(resolve => setTimeout(resolve, 3000));
    await Promise.race([insertPromise, timeoutPromise]).catch(err => {
      traceLog(traceId, 'error', '[research/lit-map] response_times insert failed:', err?.message, err?.code, err?.details, err?.hint, JSON.stringify(err));
    });
    return res.status(200).json(data);
  } catch (err) {
    if (err.name === 'TimeoutError' || err.name === 'AbortError') {
      traceLog(traceId, 'error', '[research/lit-map] Anthropic request timed out after 50s');
      return res.status(504).json({ error: 'Request timed out. Please try again.' });
    }
    traceLog(traceId, 'error', '[research/lit-map]', err.message);
    return res.status(500).json({ error: 'An unexpected error occurred. Please try again.' });
  }
}

/**
 * Returns the total count of registered users. CDN-cached for 1h via Cache-Control.
 * Fails open — returns 0 on DB error rather than exposing a 5xx to the landing page.
 * @param {object} req - Vercel request (GET, no auth required)
 * @param {object} res - Vercel response
 * @returns {Promise<void>}
 */
async function handleCite(req, res) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (!token) return res.status(401).json({ error: 'Please log in again.' });
  const v = validate(CiteSearchSchema, req.body);
  if (!v.ok) return res.status(400).json({ error: v.error });

  const [{ data, error }, rl] = await Promise.all([
    supabaseAdmin.auth.getUser(token),
    rateLimitCheck(req, { userDay: 100, ipDay: 1000, prefix: 'cite' }),
  ]);
  if (error || !data?.user) return res.status(401).json({ error: 'Please log in again.' });
  if (!rl.allowed) return res.status(429).json({ error: rl.reason });

  const papers = await fetchPapersToCite(req.body.q);
  return res.status(200).json({ papers });
}

async function handleUserCount(req, res) {
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=3600');
  try {
    const { count, error } = await supabaseAdmin
      .from('users')
      .select('*', { count: 'exact', head: true });
    if (error) throw error;
    return res.status(200).json({ count: count ?? 0 });
  } catch (err) {
    console.error('[research/user-count]', err.message);
    return res.status(200).json({ count: 0 });
  }
}

export default async function handler(req, res) {
  // Top-level catch-all so that any future bug in any action branch — including
  // bugs inside action handlers that escape their own try/catch — reaches Sentry,
  // Telegram, and the system_logs table rather than silently producing a Vercel 500.
  try {
    setCorsHeaders(req, res);

    if (req.method === 'OPTIONS') return res.status(200).end();

    const { action } = req.query;

    if (action === 'user-count') return handleUserCount(req, res);

    if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

    if (action === 'validate') return handleValidate(req, res);
    if (action === 'lit-map')  return handleLitMap(req, res);
    if (action === 'cite')     return await handleCite(req, res);
    return res.status(400).json({ error: 'Unknown action. Use ?action=validate, ?action=lit-map, ?action=cite, or ?action=user-count' });
  } catch (err) {
    Sentry.captureException(err, { tags: { trace_id: res.getHeader('X-Trace-Id') } });
    console.error('[api/research] unhandled error:', err);
    sendTelegramAlert(`🔴 Unhandled error in /api/research?action=${req.query?.action || 'unknown'} — ${err.message}`).catch(() => null);
    writeSystemLog({ severity: 'critical', feature: 'research', source: 'api', plain_message: `Unhandled error: ${err.message}`, raw_detail: { stack: err.stack, action: req.query?.action } }).catch(() => null);
    if (!res.headersSent) {
      return res.status(500).json({ error: 'Internal server error' });
    }
  }
}
