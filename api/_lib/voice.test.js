import { describe, it, expect, vi, afterEach } from 'vitest'

const row = { value: null, error: null }
const upsert = vi.fn(async () => ({ error: null }))
vi.mock('./supabase-admin.js', () => ({
  supabaseAdmin: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row.value === null ? null : { value: row.value }, error: row.error }) }) }), upsert: (...a) => upsert(...a) }) },
}))
const { getVoiceEnabled, setVoiceEnabled, voiceUsage, voiceText, voiceWarning } = await import('./voice.js')

const answer = (status, body) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })))
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); row.value = null; row.error = null })

describe('the switch', () => {
  it('is on until somebody turns it off, and stays on if it can\'t be read', async () => {
    expect(await getVoiceEnabled()).toBe(true)
    row.value = 'false'
    expect(await getVoiceEnabled()).toBe(false)
    row.error = { message: 'down' }
    expect(await getVoiceEnabled()).toBe(true)
  })
  it('is saved', async () => {
    await setVoiceEnabled(false)
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({ key: 'elevenlabs_enabled', value: 'false' }))
  })
})

describe('usage', () => {
  it('says how much is used, left and when it starts again', async () => {
    vi.stubEnv('EL_API_KEY', 'k')
    answer(200, { tier: 'free', character_count: 7473, character_limit: 10000, next_character_count_reset_unix: 1800100401 })
    const usage = await voiceUsage()
    expect(usage).toMatchObject({ ready: true, used: 7473, limit: 10000, left: 2527, percent: 75, plan: 'free' })
    expect(voiceText(usage)).toBe('7,473 of 10,000 characters used (75%), 2,527 left. Starts again 16 Jan. Plan: free.')
  })
  it('says what to do when the key may not read it', async () => {
    vi.stubEnv('EL_API_KEY', 'k')
    answer(401, { detail: { status: 'missing_permissions' } })
    expect(voiceText(await voiceUsage())).toContain('User: Read')
  })
  it('says when there is no key', async () => {
    vi.stubEnv('EL_API_KEY', '')
    expect((await voiceUsage()).ready).toBe(false)
  })
  it('warns at 80% and when it is all gone, not before', () => {
    const at = used => ({ ready: true, used, limit: 100, left: 100 - used, percent: used, plan: 'free', resets: 1 })
    expect(voiceWarning(at(79))).toBeNull()
    expect(voiceWarning(at(80)).key).toBe('voice:80:1')
    expect(voiceWarning(at(100)).key).toBe('voice:100:1')
    expect(voiceWarning({ ready: false })).toBeNull()
  })
})
