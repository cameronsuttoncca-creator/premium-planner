// The words of a PDF, page by page (Step 291). pdf.js is only read in when a PDF is added.

import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.min.mjs'

/** What a page says, line by line. items: pdf.js's own pieces of text, in the order the page has them. */
export function pageText(items) {
  let out = ''
  let last = null
  for (const it of items) {
    if (typeof it.str !== 'string') continue
    const [, , , , x, y] = it.transform
    const size = Math.hypot(it.transform[2], it.transform[3]) || it.height || 10
    if (last && !out.endsWith('\n') && it.str.trim()) {
      if (Math.abs(y - last.y) > size * 0.5) out += '\n'
      else if (x - last.end > size * 0.15 && !out.endsWith(' ') && !it.str.startsWith(' ')) out += ' '
    }
    out += it.str
    if (it.hasEOL && !out.endsWith('\n')) out += '\n'
    if (it.str.trim()) last = { y, end: x + it.width }
  }
  return out
}

/** bytes → [{ page, text }]. onPage(n, of) after each one. */
export async function readPdf(bytes, onPage = () => {}, options = {}) {
  const job = pdfjs.getDocument({ data: bytes, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, stopAtErrors: false, verbosity: 0, ...options })
  try {
    const doc = await job.promise
    const pages = []
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n)
      pages.push({ page: n, text: pageText((await page.getTextContent()).items) })
      page.cleanup()
      onPage(n, doc.numPages)
    }
    return pages
  } finally {
    await job.destroy()
  }
}

export const setWorker = (url) => (pdfjs.GlobalWorkerOptions.workerSrc = url)
