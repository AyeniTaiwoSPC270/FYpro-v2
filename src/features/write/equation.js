// Turns an equation typed on one line, such as "y = (a + b)/2" or "x_1^2 + sqrt(n)", into the
// form Word uses and the form browsers draw. Nothing here is loaded from outside.

const NAMES = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', theta: 'θ', lambda: 'λ', mu: 'μ', pi: 'π', rho: 'ρ', sigma: 'σ', tau: 'τ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω', eta: 'η', nu: 'ν',
  Delta: 'Δ', Sigma: 'Σ', Omega: 'Ω', Phi: 'Φ', sum: '∑', int: '∫', inf: '∞', infinity: '∞', degree: '°',
}
const SIGNS = { '<=': '≤', '>=': '≥', '!=': '≠', '+-': '±', '->': '→', '~=': '≈', '*': '×', '-': '−' }
const CLOSERS = { '(': ')', '[': ']', '{': '}' }
const TOKENS = /\s+|<=|>=|!=|\+-|->|~=|\d+(?:\.\d+)?|[A-Za-z]+|\S/gu

const text = v => ({ t: 'text', v })

/** The typed line as a small tree. It never fails: anything unexpected stays as it was typed. */
export function parseEquation(source) {
  const tokens = String(source ?? '').match(TOKENS)?.filter(t => t.trim()) ?? []
  let at = 0
  const atom = () => {
    const token = tokens[at++]
    if (token === undefined) return text('')
    if (CLOSERS[token]) {
      const items = row(CLOSERS[token])
      if (tokens[at] === CLOSERS[token]) at++
      return { t: 'group', open: token, items }
    }
    if (token === 'sqrt') return { t: 'root', e: bare(atom()) }
    return text(NAMES[token] ?? SIGNS[token] ?? token)
  }
  const scripted = () => {
    let base = atom()
    let sub = null
    let sup = null
    while (tokens[at] === '^' || tokens[at] === '_') {
      const which = tokens[at++]
      let value = atom()
      // "10^-3" keeps the minus with the number.
      if (value.v === '−') value = { t: 'row', items: [value, atom()] }
      if (which === '^') sup = bare(value)
      else sub = bare(value)
    }
    if (sub && sup) return { t: 'subsup', e: base, sub, sup }
    if (sup) return { t: 'sup', e: base, sup }
    if (sub) return { t: 'sub', e: base, sub }
    return base
  }
  const row = until => {
    const items = []
    while (at < tokens.length && tokens[at] !== until) {
      if (tokens[at] === '/' && items.length && tokens[at + 1] !== undefined) {
        at++
        items.push({ t: 'frac', num: bare(items.pop()), den: bare(scripted()) })
      } else items.push(scripted())
    }
    return items
  }
  return { t: 'row', items: row(undefined) }
}

// Brackets that only said what belongs together are not drawn.
const bare = node => (node.t === 'group' && node.open !== '[' ? { t: 'row', items: node.items } : node)

const escape = v => v.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const run = v => `<m:r><m:t xml:space="preserve">${escape(v)}</m:t></m:r>`
const part = (name, node) => `<m:${name}>${omml(node)}</m:${name}>`

function omml(node) {
  switch (node.t) {
    case 'text': return run(node.v)
    case 'row': return node.items.map(omml).join('')
    case 'frac': return `<m:f>${part('num', node.num)}${part('den', node.den)}</m:f>`
    case 'sup': return `<m:sSup>${part('e', node.e)}${part('sup', node.sup)}</m:sSup>`
    case 'sub': return `<m:sSub>${part('e', node.e)}${part('sub', node.sub)}</m:sSub>`
    case 'subsup': return `<m:sSubSup>${part('e', node.e)}${part('sub', node.sub)}${part('sup', node.sup)}</m:sSubSup>`
    case 'root': return `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/>${part('e', node.e)}</m:rad>`
    case 'group': return node.open === '{'
      ? node.items.map(omml).join('')
      : `<m:d><m:dPr><m:begChr m:val="${node.open}"/><m:endChr m:val="${CLOSERS[node.open]}"/></m:dPr><m:e>${node.items.map(omml).join('')}</m:e></m:d>`
    default: return ''
  }
}

/** The equation as Word writes it. */
export const toOmml = source => `<m:oMath xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">${omml(parseEquation(source))}</m:oMath>`

/** The equation as [tag, children] pairs of MathML, for the preview. */
export function toMathML(source) {
  const row = items => ['mrow', items.map(draw)]
  const draw = node => {
    switch (node.t) {
      case 'text': return [/^\d/.test(node.v) ? 'mn' : /^\p{L}/u.test(node.v) ? 'mi' : 'mo', node.v]
      case 'row': return row(node.items)
      case 'frac': return ['mfrac', [draw(node.num), draw(node.den)]]
      case 'sup': return ['msup', [draw(node.e), draw(node.sup)]]
      case 'sub': return ['msub', [draw(node.e), draw(node.sub)]]
      case 'subsup': return ['msubsup', [draw(node.e), draw(node.sub), draw(node.sup)]]
      case 'root': return ['msqrt', [draw(node.e)]]
      case 'group': return node.open === '{' ? row(node.items) : ['mrow', [['mo', node.open], ...node.items.map(draw), ['mo', CLOSERS[node.open]]]]
      default: return ['mrow', []]
    }
  }
  return ['math', [draw(parseEquation(source))]]
}
