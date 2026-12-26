import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({ replies: {}, asked: [] }))
vi.mock('./anthropic-proxy.js', () => ({ callAnthropic: async ({ feature, messages }) => {
  h.asked.push([feature, messages[0].content])
  const json = h.replies[feature]
  if (!json) throw new Error('down')
  return { response: { ok: true }, data: { content: [{ type: 'text', text: JSON.stringify(json) }] } }
} }))
const { secondReader } = await import('./read-twice.js')

const TEXT = 'The sample is 120 traders. Most save weekly. In all, 90 traders answered.'
const p = (title, quote, over) => ({ rule: 'contradiction', title, body: 'Two numbers clash here.', fix: 'f', quote, ...over })
const read = (first = [], left = 20000) => secondReader({ userId: 'u', traceId: 't', content: 'work', text: TEXT })(first, () => left)

beforeEach(() => { h.asked = []; h.replies = {} })

describe('the second reader', () => {
  it('adds only what is new, really there and against a rule', async () => {
    h.replies = { 'second-reader': { points: [p('Same line', 'The sample is 120'), p('Invented', 'not in the text'), p('Taste', 'Most save weekly', { rule: 'none' }), p('Kept', '90 traders answered'), p('Known', 'Most save weekly')] }, 'second-reader-compare': { keep: [1] } }
    expect((await read([p('First', 'sample is 120 traders')])).map(x => x.title)).toEqual(['Kept'])
  })

  it('does not ask twice when nothing is left, and gives up quietly', async () => {
    h.replies = { 'second-reader': { points: [] } }
    expect(await read()).toEqual([])
    expect(h.asked).toHaveLength(1)
    h.replies = {}
    expect(await read()).toEqual([])
  })

  it('compares the words itself when there is no time to ask', async () => {
    h.replies = { 'second-reader': { points: [p('Sample size clash', '90 traders answered', { body: 'The sample is given as 120 and as 90 traders.' }), p('Unsupported claim', 'Most save weekly', { body: 'Nothing here shows how often anyone saves.' })] } }
    const first = [p('Two sample sizes', '', { body: 'You give the sample as 120 traders and then as 90 traders.' })]
    expect((await read(first, 1000)).map(x => x.title)).toEqual(['Unsupported claim'])
    expect(h.asked).toHaveLength(1)
  })
})
