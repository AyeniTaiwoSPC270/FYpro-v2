import { describe, it, expect } from 'vitest'
import { cleanUrl, cleanEvent } from './cleanUrls'

const site = 'https://www.fypro.com.ng'

describe('cleanUrl', () => {
  it('removes private codes from the query and the hash', () => {
    expect(cleanUrl(`${site}/reset-password?token_hash=secret&type=recovery`)).toBe(`${site}/reset-password`)
    expect(cleanUrl(`${site}/auth/confirm#access_token=secret&refresh_token=x`)).toBe(`${site}/auth/confirm`)
    expect(cleanUrl(`${site}/payment-success?reference=abc`)).toBe(`${site}/payment-success`)
  })

  it('keeps only the utm tags', () => {
    expect(cleanUrl(`${site}/?utm_source=instagram&code=secret&utm_medium=bio#x`)).toBe(`${site}/?utm_source=instagram&utm_medium=bio`)
  })

  it('leaves other text alone', () => {
    expect(cleanUrl('$direct')).toBe('$direct')
    expect(cleanUrl('What is this? #1')).toBe('What is this? #1')
  })
})

describe('cleanEvent', () => {
  it('cleans every place an address can sit', () => {
    const bad = `${site}/auth/callback?code=secret`
    const out = cleanEvent({
      event: '$pageview',
      properties: { $current_url: bad, $referrer: bad, n: 1, none: null, $heatmap_data: { [bad]: [{ x: 1 }] }, vitals: { $current_url: bad } },
      $set: { $current_url: bad },
      $set_once: { $initial_current_url: bad },
    })
    expect(JSON.stringify(out)).not.toContain('secret')
    expect(out.properties.n).toBe(1)
    expect(out.properties.none).toBeNull()
    expect(out.properties.$heatmap_data[`${site}/auth/callback`]).toEqual([{ x: 1 }])
  })

  it('passes an empty event through', () => {
    expect(cleanEvent(null)).toBeNull()
  })
})
