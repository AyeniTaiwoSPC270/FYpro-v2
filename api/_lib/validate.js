// api/_lib/validate.js
import { z } from 'zod';

const emailField = z.string().max(254, 'Invalid email address.').email('Invalid email address.');

// What the human check gave the browser. Anything odd counts as missing, and Supabase refuses that.
const human = z.string().max(2048).optional().catch(undefined);

export const AuthLoginSchema = z.object({
  email:    emailField,
  password: z.string().min(1, 'Password is required.').max(200, 'Invalid email or password'),
  human,
});

export const AuthSignupSchema = z.object({
  email:      emailField,
  password:   z.string().min(8, 'Password must be at least 8 characters.').max(72, 'Keep your password under 72 characters.'),
  full_name:  z.string().max(100).optional(),
  university: z.string().max(200).optional(),
  human,
});

export const AuthForgotSchema = z.object({
  email: emailField,
  human,
});

export const PaymentInitiateSchema = z.object({
  tier: z.enum(['student_pack', 'defense_pack', 'defense_pack_upgrade']),
  helper_code: z.string().max(40).optional().catch(undefined), // a wrong code is ignored, it never stops a payment
});

export const HelperSchema = z.object({
  name:     z.string().trim().min(1, 'Add their name.').max(80),
  whatsapp: z.string().trim().max(30).regex(/^[+\d\s-]*$/, 'Use only numbers in the WhatsApp number.').optional(),
  email:    z.union([z.literal(''), z.string().trim().email('That email does not look right.').max(200)]).optional(),
  code:     z.string().trim().toUpperCase().regex(/^[A-Z0-9]{3,12}$/, 'Use 3 to 12 letters or numbers for the code.'),
});

export const AdminEmailSchema = z.object({
  to:      z.string().trim().email('That email does not look right.').max(200),
  subject: z.string().trim().min(1, 'Add a subject.').max(150).regex(/^[^\r\n]*$/, 'Keep the subject on one line.'),
  message: z.string().trim().min(1, 'Write a message.').max(5000, 'Keep the message under 5,000 characters.'),
});

export const TestAccountsSchema = z.object({
  accounts: z.array(z.string().uuid()).max(1000),
  payments: z.array(z.string().max(100)).max(1000),
});

export const HelperActiveSchema = z.object({ id: z.string().uuid(), active: z.boolean() });

const saleStatus = z.enum(['owed', 'paid', 'cancelled']);
export const HelperSaleSchema = z.object({ id: z.string().uuid(), from: saleStatus, to: saleStatus });

// Bounds are defence-in-depth against token/cost abuse. They are generous enough
// for a full multi-turn defense transcript (history is resent every turn) while
// capping a single request well under Vercel's ~4.5 MB body limit.
// 100k chars ≈ 25k tokens per message; 100 messages covers the longest session.
export const AiMessagesSchema = z.object({
  messages: z
    .array(
      z.object({
        role:    z.enum(['user', 'assistant']),
        content: z.string().max(100000, 'Message content is too long.'),
      })
    )
    .min(1, 'At least one message is required.')
    .max(100, 'Too many messages in one request.'),
});

// The editor's AI tools. Text limits cover a long chapter (about 15,000 words).
const NOTES_MAX = 6000; // room for a page of results. DraftPanel.jsx has the same limit.
const CORRECTIONS_MAX = 8000; // Corrections.jsx has the same limit.
const shortText = max => z.string().max(max).nullish();
export const WorkspaceSchema = z.object({
  mode:    z.enum(['review', 'draft', 'fix', 'slides', 'corrections']),
  section: z.string().regex(/^(abstract|chapter-\d{1,2}|slides)$/, 'Unknown section.'),
  title:   z.string().max(300),
  text:    z.string().max(100000, 'This chapter is too long to check in one go. Split it into two chapters or trim it first.'),
  others:  z.array(z.object({ title: z.string().max(300), text: z.string().max(100000) })).max(14).optional(),
  student: z.object({ topic: shortText(1000), department: shortText(200), faculty: shortText(200), level: shortText(20) }).optional(),
  plan:    z.object({ method: shortText(500), question: shortText(1000), points: z.array(z.string().max(1000)).max(30).optional() }).optional(),
  heading: z.string().max(300).optional(),
  sections: z.array(z.string().max(300)).max(60).optional(),
  notes:   z.string().max(NOTES_MAX, 'Your notes are too long. Keep them under 6,000 characters.').optional(),
  length:  z.union([z.literal(250), z.literal(500), z.literal(900)]).optional(),
  replacing: z.string().max(100000).optional(), // the section as it stands, when the draft takes its place
  passage: z.string().max(4000, 'That passage is too long to fix in one go. Split the sentence first.').optional(),
  cited:   z.array(z.string().max(500)).max(40).optional(), // what [S1], [S2] in the passage look like on the page
  comment: z.object({ kind: shortText(20), title: shortText(80), body: shortText(600), fix: shortText(400) }).optional(),
  // The last check of this chapter: what it said, and a fingerprint of every sentence it read.
  last: z.object({
    items: z.array(z.object({ kind: shortText(20), level: shortText(10), title: shortText(80), body: shortText(600), fix: shortText(400), quote: shortText(400), other: shortText(400), closed: z.boolean().optional(), final: z.boolean().optional(), gaps: z.boolean().optional(), cites: z.boolean().optional(), late: z.boolean().optional() })).max(60).optional(),
    seen: z.array(z.string().max(16)).max(6000).optional(),
    seenOthers: z.array(z.string().max(16)).max(20).optional(),
  }).optional(),
  // For a check: the papers added through FYPro, and the reference list the student typed, one string each.
  known: z.array(z.string().max(1000)).max(400).optional(),
  references: z.array(z.string().max(1000)).max(400).optional(),
  corrections: z.string().max(CORRECTIONS_MAX, 'That is too much to read in one go. Paste it in two parts.').optional(), // what their supervisor wrote
  chapters: z.array(z.object({ key: z.string().regex(/^(abstract|chapter-\d{1,2})$/), title: z.string().max(300), text: z.string().max(100000) })).max(14).optional(),
  minutes: z.union([z.literal(5), z.literal(10), z.literal(15)]).optional(),
  figures: z.array(z.string().max(1500)).max(30).optional(),
}).superRefine((body, ctx) => {
  if (body.mode === 'review' && body.text.trim().split(/\s+/).length < 50) {
    ctx.addIssue({ code: 'custom', message: 'Write at least 50 words before asking for a check.' });
  }
  if (body.mode === 'draft' && (!body.heading?.trim() || !body.length)) {
    ctx.addIssue({ code: 'custom', message: 'Say which section you want drafted.' });
  }
  if (body.mode === 'fix' && (!body.passage?.trim() || !body.comment?.body)) {
    ctx.addIssue({ code: 'custom', message: 'That line has changed since it was checked. Check the chapter again.' });
  }
  if (body.mode === 'corrections' && (body.corrections ?? '').trim().length < 5) {
    ctx.addIssue({ code: 'custom', message: 'Paste what your supervisor wrote first.' });
  }
  if (body.mode === 'corrections' && !body.chapters?.some(c => c.text.trim())) {
    ctx.addIssue({ code: 'custom', message: 'Bring in the chapter your supervisor marked first.' });
  }
  if (body.mode === 'slides' && (!body.minutes || (body.others ?? []).map(o => o.text).join(' ').trim().split(/\s+/).length < 200)) {
    ctx.addIssue({ code: 'custom', message: 'Write at least 200 words of your project first, so there is something to put on the slides.' });
  }
});

export const CiteSearchSchema = z.object({
  q: z.string().trim().min(5, 'Type at least 5 characters.').max(500, 'That is too long to search for. Try the title or the DOI.'),
});

// One step of a defence: the start, an answer, or the verdict. What was said comes back with its seal (defence-talk.js).
export const DefencePanelSchema = z.object({
  stage:          z.enum(['first', 'answer', 'summary']),
  defenseContext: z.record(z.string(), z.unknown()),
  sessionId:      z.string().uuid().nullish(),
  said:           z.array(z.string().max(20000)).max(11).default([]),
  seal:           z.string().max(64).nullish(),
  answer:         z.string().max(4000, 'Input too long. Please shorten your text to continue.').optional(),
});

// The browser sends one message to the reviewer, the document as text, or none when it sends a file.
export const ReviewMessagesSchema = z.array(z.object({
  role:    z.literal('user'),
  content: z.string().max(1500000, 'This document is too long. Take out the appendices and try again.'),
})).max(1).optional();

/**
 * Returns { ok: true } or { ok: false, error: '<first Zod issue message>' }.
 * @param {import('zod').ZodTypeAny} schema
 * @param {unknown} data
 */
export function validate(schema, data) {
  const result = schema.safeParse(data);
  if (result.success) return { ok: true, data: result.data };
  return {
    ok:    false,
    error: result.error.issues[0]?.message ?? 'Invalid request.',
  };
}
