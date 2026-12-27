import { describe, expect, it } from 'vitest'
import { clientIp } from './client-ip.js'

const ask = headers => clientIp({ headers })

describe('clientIp', () => {
  it('uses the student\'s own address when the request came through Cloudflare', () => {
    expect(ask({ 'x-forwarded-for': '172.70.1.2', 'cf-connecting-ip': '102.89.1.5' })).toBe('102.89.1.5')
    expect(ask({ 'x-forwarded-for': '2606:4700::1', 'cf-connecting-ip': '2c0f:1::9' })).toBe('2c0f:1::9')
  })
  it('ignores the header when the request did not come through Cloudflare', () => {
    expect(ask({ 'x-forwarded-for': '102.89.1.5, 10.0.0.1', 'cf-connecting-ip': '1.1.1.1' })).toBe('102.89.1.5')
  })
  it('ignores something that is not an address', () => {
    expect(ask({ 'x-forwarded-for': '172.70.1.2', 'cf-connecting-ip': 'me' })).toBe('172.70.1.2')
    expect(ask({})).toBe('unknown')
  })
})
