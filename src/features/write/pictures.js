// Pictures from an imported Word file are kept inside the chapter, so they are made small
// enough to save and to load on a phone.

// One saved row holds 3 MB. This leaves room for the words and the comments.
const ROOM = 2_500_000
const SHOWN = /^image\/(png|jpeg|gif|bmp)$/

const blobOf = (base64, type) => new Blob([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], { type })

/** Redraws a picture no wider than `max` pixels. Null when the browser can't read it. */
async function redraw(base64, type, max, quality) {
  try {
    const bitmap = await createImageBitmap(blobOf(base64, type))
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(bitmap.width * scale)), height: Math.max(1, Math.round(bitmap.height * scale)) })
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', quality)
  } catch {
    return null
  }
}

/** A picture from Word as a data address, or null for a kind no browser shows (old Windows drawings). */
export async function readPicture(base64, type) {
  const own = SHOWN.test(type) ? `data:${type};base64,${base64}` : null
  // Small logos and diagrams stay exactly as they were.
  if (own && /png|jpeg/.test(type) && base64.length < 150_000) return own
  if (typeof createImageBitmap === 'undefined') return own
  return redraw(base64, type, 1100, 0.75)
}

const pictures = (node, out = []) => {
  if (node?.type === 'picture') out.push(node)
  else if (node && typeof node === 'object') Object.values(node).forEach(child => pictures(child, out))
  return out
}
const size = content => JSON.stringify(content).length

/** Makes the pictures smaller until `content` fits in one row. Returns how many still had to be left out. */
export async function fitPictures(content, room = ROOM) {
  if (size(content) <= room) return 0
  const found = pictures(content)
  for (const [max, quality] of [[800, 0.6], [560, 0.5], [400, 0.45]]) {
    for (const node of found) {
      const [head, base64] = node.attrs.src.split(',')
      const smaller = base64 && await redraw(base64, head.slice(5).split(';')[0], max, quality)
      if (smaller && smaller.length < node.attrs.src.length) node.attrs.src = smaller
    }
    if (size(content) <= room) return 0
  }
  let dropped = 0
  for (const node of [...found].sort((a, b) => b.attrs.src.length - a.attrs.src.length)) {
    if (size(content) <= room) break
    node.attrs.src = ''
    dropped++
  }
  prune(content)
  return dropped
}

function prune(node) {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node.content)) node.content = node.content.filter(c => c.type !== 'picture' || c.attrs.src)
  Object.values(node).forEach(prune)
}

/** A photo or screenshot the student chose or pasted, made small enough to save. Null if it can't be read. */
export async function pictureFromFile(file) {
  if (!file?.type?.startsWith('image/')) return null
  const data = await new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  }).catch(() => null)
  const base64 = data?.split(',')[1]
  return base64 ? redraw(base64, file.type, 1100, 0.8) : null
}

/** Whether a chapter still fits in one saved row with this picture added. */
export const hasRoom = (content, src) => size(content) + src.length <= ROOM
