// The Learning & Education Center, Phase 5 (Step 133): pictures for flashcards and study notes.
//
// Saved as data.learning.images [{ id, data, w, h, bytes, createdAt }]
//   `data` is a shrunk picture as a data URL (about 1200 px on its longest side, JPEG), so it syncs with
//   everything else. Cards (picture and diagram types) and note picture blocks point to a picture by `imageId`.
//   Pictures nothing points to are removed when the data is cleaned.
import { makeId } from './tasks'

export const IMAGE_MAX_SIDE = 1200
export const IMAGE_MAX_CHARS = 1_600_000 // one picture's data URL; anything bigger is dropped
export const IMAGE_WARN_BYTES = 20 * 1024 * 1024 // Settings shows a note from about 20 MB of pictures

const stamp = (now) => (now instanceof Date ? now : new Date(now)).toISOString()
const isData = (v) => typeof v === 'string' && /^data:image\/(jpeg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= IMAGE_MAX_CHARS

/** Roughly how many bytes a base64 data URL holds. */
export function dataBytes(data) {
  const i = String(data ?? '').indexOf(',')
  return i < 0 ? 0 : Math.round(((data.length - i - 1) * 3) / 4)
}

/** Clean data.learning.images. With `used`, pictures nothing points to are left out. */
export function normalizeImages(raw, used) {
  const seen = new Set()
  return (Array.isArray(raw) ? raw : [])
    .filter((m) => m && m.id && isData(m.data) && !seen.has(String(m.id)) && seen.add(String(m.id)))
    .filter((m) => !used || used.has(String(m.id)))
    .map((m) => ({
      id: String(m.id),
      data: m.data,
      w: Math.max(1, Math.round(Number(m.w) || 1)),
      h: Math.max(1, Math.round(Number(m.h) || 1)),
      bytes: dataBytes(m.data),
      createdAt: typeof m.createdAt === 'string' ? m.createdAt : null,
    }))
}

/** Ids of pictures used by cards or note picture blocks. */
export function usedImageIds(l) {
  const ids = new Set()
  for (const c of l.cards ?? []) if (c.imageId) ids.add(c.imageId)
  for (const n of l.notes ?? []) for (const b of n.blocks ?? []) if (b.type === 'image' && b.imageId) ids.add(b.imageId)
  return ids
}

/** Drop pictures nothing uses any more. */
export function pruneImages(l) {
  const used = usedImageIds(l)
  const images = (l.images ?? []).filter((m) => used.has(m.id))
  return images.length === (l.images ?? []).length ? l : { ...l, images }
}

export function imageOf(l, id) {
  return (l.images ?? []).find((m) => m.id === id) ?? null
}

/**
 * Store a picture ({ data, w, h, id? }). The same picture added twice is stored once (unless an id is given).
 * Returns { learning, id } (id is null if the picture isn't usable).
 */
export function addImage(l, img, now = new Date()) {
  if (!img || !isData(img.data)) return { learning: l, id: null }
  const taken = (id) => (l.images ?? []).some((m) => m.id === id)
  // A note's picture block names its picture's id up front, so it's stored under that id.
  const preset = img.id && !taken(String(img.id)) ? String(img.id) : null
  const same = !preset && (l.images ?? []).find((m) => m.data === img.data)
  if (same) return { learning: l, id: same.id }
  const id = preset ?? makeId()
  const m = { id, data: img.data, w: Math.max(1, Math.round(img.w || 1)), h: Math.max(1, Math.round(img.h || 1)), bytes: dataBytes(img.data), createdAt: stamp(now) }
  return { learning: { ...l, images: [...(l.images ?? []), m] }, id }
}

/** { count, bytes } of the pictures kept. */
export function imageStats(l) {
  const list = l?.images ?? []
  return { count: list.length, bytes: list.reduce((a, m) => a + (m.bytes || 0), 0) }
}

/** "240 KB", "3.4 MB". */
export function bytesText(n) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}

// ---------- Shrinking a picture in the browser ----------

/** The size a picture is shrunk to: its longest side at most `max`. */
export function fitSize(w, h, max = IMAGE_MAX_SIDE) {
  const s = Math.min(1, max / Math.max(w, h, 1))
  return { w: Math.max(1, Math.round(w * s)), h: Math.max(1, Math.round(h * s)) }
}

/**
 * Shrink a picture file (or pasted blob) to a JPEG data URL. Resolves to { data, w, h } or rejects with a
 * message to show. Browser only.
 */
export async function shrinkImage(file, max = IMAGE_MAX_SIDE) {
  if (!file || !/^image\//.test(file.type || '')) throw new Error('That file isn’t a picture.')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('That picture couldn’t be opened.'))
      el.src = url
    })
    const { w, h } = fitSize(img.naturalWidth, img.naturalHeight, max)
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    ctx.fillStyle = '#ffffff' // JPEG has no see-through parts
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)
    let data = canvas.toDataURL('image/jpeg', 0.82)
    if (data.length > IMAGE_MAX_CHARS) data = canvas.toDataURL('image/jpeg', 0.6)
    if (!isData(data)) throw new Error('That picture is too big, even after shrinking.')
    return { data, w, h }
  } finally {
    URL.revokeObjectURL(url)
  }
}
