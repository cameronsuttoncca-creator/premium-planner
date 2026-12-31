// A file you add, as text (Step 291). It's read here on the device; the file itself isn't kept, only its words.

import { readDocx } from './docx'
import { passagesOf } from './split'

/** What went wrong with a file, in words to show. */
export class CantRead extends Error {}

const BIGGEST = 50 * 1024 * 1024
const MOST_PASSAGES = 4000
const FEW_LETTERS = 25 // on a page: it's a picture, or nearly empty

/** "apartment_lease-2025.PDF" → "Apartment lease-2025" */
export function nameFrom(file) {
  const plain = file.replace(/\.[a-z0-9]{1,5}$/i, '').replace(/[_\s]+/g, ' ').trim().slice(0, 80)
  return plain ? plain.charAt(0).toUpperCase() + plain.slice(1) : 'Paper'
}

const letters = (text) => (text.match(/[\p{L}\p{N}]/gu) ?? []).length
const starts = (bytes, sign) => [...sign].every((c, i) => bytes[i] === c.charCodeAt(0))

async function pagesOf(bytes, file, onPage) {
  if (starts(bytes, '%PDF')) {
    const { openPdf } = await import('./openPdf')
    try {
      return await openPdf(bytes, onPage)
    } catch (e) {
      if (e?.name === 'PasswordException') throw new CantRead('It’s locked with a password. Save a copy without one, and add that.')
      if (e?.name === 'InvalidPDFException') throw new CantRead('This PDF is damaged, so it can’t be opened.')
      throw e
    }
  }
  if (starts(bytes, 'PK')) {
    const pages = await readDocx(bytes).catch(() => null)
    if (pages) return pages
  } else if (/\.(txt|md|markdown|text)$/i.test(file.name) || /^text\/(plain|markdown)/.test(file.type)) {
    return [{ page: null, text: new TextDecoder(bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : 'utf-8').decode(bytes) }]
  }
  throw new CantRead('He can read PDF, Word (.docx) and text files. Save it as one of those, and add that.')
}

/**
 * A file → { name, file, pages, blank, passages }. pages: how many, or null for a kind without pages. blank: the
 * numbers of those without words that can be read. onPage(n, of) while it's at it. Throws CantRead.
 */
export async function readPaper(file, onPage) {
  if (file.size > BIGGEST) throw new CantRead('It’s over 50 MB, which is too big.')
  const pages = await pagesOf(new Uint8Array(await file.arrayBuffer()), file, onPage)
  const blank = pages.filter((p) => letters(p.text) < FEW_LETTERS).map((p) => p.page)
  const passages = passagesOf(pages)
  if (!passages.length || letters(pages.map((p) => p.text).join('')) < FEW_LETTERS) throw new CantRead('It has no words he can read. It’s probably a scan or a photo, and he can’t read pictures yet.')
  if (passages.length > MOST_PASSAGES) throw new CantRead('It’s too long. Add only the part you need.')
  const numbered = pages[0].page != null
  return { name: nameFrom(file.name), file: file.name, pages: numbered ? pages.length : null, blank: numbered ? blank : [], passages }
}
