// src/services/api.test.js
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('../lib/supabase', () => ({
  supabase: { auth: { getSession: () => Promise.resolve({ data: { session: { access_token: 'tok' } } }) } },
}));
vi.mock('../lib/sentry', () => ({ setTraceId: vi.fn() }));

const { buildChapters, handleApiError } = await import('./api.js');

beforeEach(() => {
  vi.stubGlobal('navigator', { onLine: true });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('callClaude 422 handling', () => {
  it('throws AI_INVALID_RESPONSE with the server message on a 422', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
      ok: false,
      status: 422,
      headers: { get: () => null },
      json: async () => ({ error: "This attempt didn't use one of your free generations." }),
    }));

    await expect(buildChapters({}, 'topic', 'linear', 8000, [])).rejects.toMatchObject({
      code: 'AI_INVALID_RESPONSE',
      message: "This attempt didn't use one of your free generations.",
    });
  });
});

describe('handleApiError AI_INVALID_RESPONSE', () => {
  it('shows the invalid_response message', () => {
    const showError = vi.fn();
    const handled = handleApiError({ code: 'AI_INVALID_RESPONSE' }, showError);
    expect(handled).toBe(true);
    expect(showError).toHaveBeenCalledWith(
      "FYPro's AI returned an unusable response. This attempt didn't use one of your free generations — please try again."
    );
  });
});

describe('a refusal for too many requests', () => {
  const refuse = error => vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 429, headers: { get: () => null }, json: async () => ({ error }) }));
  const attempt = () => buildChapters({}, 'topic', 'linear', 8000, []).catch(err => err);

  it('says when a daily limit resets, with no countdown', async () => {
    refuse('Daily limit reached. It resets at 1am, Nigerian time.');
    const err = await attempt();
    const showError = vi.fn();
    handleApiError(err, showError);
    expect(err.code).toBe('LIMIT_REACHED');
    expect(showError.mock.calls).toEqual([['Daily limit reached. It resets at 1am, Nigerian time.']]);
  });

  it('counts down only when FYPro is busy for a moment', async () => {
    refuse('FYPro is in high demand right now. Please try again in a moment.');
    expect((await attempt()).code).toBe('RATE_LIMIT');
    refuse(undefined);
    expect((await attempt()).code).toBe('RATE_LIMIT');
  });
});
