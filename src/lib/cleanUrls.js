// Sign-in, password reset and payment links carry private codes in the address. This
// removes everything after the path from every address in an analytics event, except the
// utm_ tags, which only say where a visitor came from.
export function cleanUrl(text) {
  if (!/^https?:\/\//i.test(text)) return text
  const base = text.split(/[?#]/)[0]
  const query = text.split('#')[0].split('?').slice(1).join('?')
  const kept = new URLSearchParams()
  new URLSearchParams(query).forEach((value, name) => { if (name.startsWith('utm_')) kept.append(name, value) })
  const tags = kept.toString()
  return tags ? `${base}?${tags}` : base
}

// Addresses also sit inside nested objects, and as the names of heatmap entries.
export function cleanUrls(value) {
  if (typeof value === 'string') return cleanUrl(value)
  if (Array.isArray(value)) return value.map(cleanUrls)
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [cleanUrl(k), cleanUrls(v)]))
  }
  return value
}

// PostHog saves the words of whatever is clicked. On these pages the words are ours. Anywhere
// else they can be a student's topic or chapter, so clicks are not saved there at all.
const OUR_WORDS = /^\/(pricing|about|contact|privacy|terms|cookie-policy|login|signup|guides(\/[\w-]+)?)?\/?$/

function withoutTheirWords(event) {
  const props = event.properties ?? {}
  if (OUR_WORDS.test(props.$pathname ?? '')) return event
  if (event.event === '$autocapture' || event.event === '$copy_autocapture') return null
  const properties = { ...props }
  for (const key of ['$elements', '$elements_chain', '$el_text', '$selected_content']) delete properties[key]
  return { ...event, properties }
}

export function cleanEvent(original) {
  const event = original && withoutTheirWords(original)
  if (!event) return null
  const out = { ...event, properties: cleanUrls(event.properties) }
  if (event.$set) out.$set = cleanUrls(event.$set)
  if (event.$set_once) out.$set_once = cleanUrls(event.$set_once)
  return out
}
