// The words of a Word file (Step 291). A .docx is a zip with the text inside as XML.

const find = (view, sign, from) => {
  for (let i = from; i >= 0; i--) if (view.getUint32(i, true) === sign) return i
  return -1
}

/** One file out of a zip, as text, or null when it isn't in there. */
export async function unzip(bytes, wanted) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const end = bytes.length >= 22 ? find(view, 0x06054b50, bytes.length - 22) : -1
  if (end < 0) return null
  let at = view.getUint32(end + 16, true)
  for (let n = view.getUint16(end + 10, true); n > 0 && at + 46 <= bytes.length && view.getUint32(at, true) === 0x02014b50; n--) {
    const [how, size, name, extra, note, start] = [view.getUint16(at + 10, true), view.getUint32(at + 20, true), view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true), view.getUint32(at + 42, true)]
    if (new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)) === wanted) {
      const from = start + 30 + view.getUint16(start + 26, true) + view.getUint16(start + 28, true)
      const body = new Blob([bytes.subarray(from, from + size)]).stream()
      return new Response(how === 8 ? body.pipeThrough(new DecompressionStream('deflate-raw')) : body).text()
    }
    at += 46 + name + extra + note
  }
  return null
}

const MARKS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }
/** Word's XML as lines: one for each paragraph. */
export const wordText = (xml) =>
  xml
    .replace(/<w:(?:del|instrText)\b[^>]*>[\s\S]*?<\/w:(?:del|instrText)>/g, '') // crossed out, and the workings of page numbers
    .replace(/<w:tab\/>/g, ' ')
    .replace(/<w:(?:br|cr)\b[^>]*\/>|<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, n, hex, name) => (n || hex ? String.fromCodePoint(n ? Number(n) : parseInt(hex, 16)) : (MARKS[name] ?? all)))

export async function readDocx(bytes) {
  const xml = await unzip(bytes, 'word/document.xml')
  return xml == null ? null : [{ page: null, text: wordText(xml) }]
}
