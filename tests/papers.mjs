// Made-up papers for the tests of “Reads your papers” (Step 291): a PDF, a scan, and a Word file, made on the spot.

const LEASE = [
  ['Maple Court Apartments. Lease agreement. Made-up paper for a test.', 'The tenant is Robin Example and the home is number 12.', 'Rent is $900.00 a month and is due on the 1st day of each month.', 'Rent that arrives after the 5th day brings a late fee of $45.00.', 'The deposit of $500.00 comes back within 30 days after moving out.'],
  ['Animals. Up to two cats are welcome. Dogs need written permission from the office first.', 'The pet deposit is $150.00 for each animal.', 'Quiet hours run from 10 PM until 7 AM.', 'Grills and fire pits may not be used on a balcony.'],
  ['Lost keys. A locked-out tenant calls the night desk at extension 7, and a new key costs $20.00.', 'Ending early takes 60 days of notice in writing and one extra month of rent.'],
]
const latin = (text) => Uint8Array.from(text, (c) => c.charCodeAt(0))

/** pages: lists of lines. An empty list is a page without words, like a scan. */
export function makePdf(pages = LEASE) {
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']
  pages.forEach((lines, i) => {
    const text = `BT /F1 11 Tf 60 760 Td 16 TL ${lines.map((l) => `(${l.replace(/([()\\])/g, '\\$1')}) Tj T*`).join(' ')} ET`
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`, `<< /Length ${text.length} >>\nstream\n${text}\nendstream`)
  })
  let out = '%PDF-1.4\n'
  const at = objects.map((o, i) => {
    const from = out.length
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
    return from
  })
  const table = out.length
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF`
  return latin(out)
}

const XML = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body><w:p><w:r><w:t>Example Gym membership. Made-up paper for a test.</w:t></w:r></w:p><w:p><w:r><w:t xml:space="preserve">You can cancel by </w:t></w:r><w:r><w:t>letter &amp; email, 14 days ahead.</w:t></w:r></w:p><w:p><w:del><w:r><w:delText>Crossed out.</w:delText></w:r></w:del><w:r><w:t>The sauna is open on Sundays.</w:t></w:r></w:p></w:body></w:document>`

/** A Word file: a zip, with its text squeezed as Word does it. */
export async function makeDocx(xml = XML) {
  const squeezed = new Uint8Array(await new Response(new Blob([xml]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())
  const files = [['[Content_Types].xml', latin('<Types/>'), 0], ['word/document.xml', squeezed, 8]]
  const [parts, list] = [[], []]
  let at = 0
  const numbers = (...pairs) => {
    const view = new DataView(new ArrayBuffer(pairs.reduce((n, [size]) => n + size, 0)))
    let i = 0
    for (const [size, v] of pairs) {
      if (size === 4) view.setUint32(i, v, true)
      else view.setUint16(i, v, true)
      i += size
    }
    return new Uint8Array(view.buffer)
  }
  for (const [name, body, how] of files) {
    const head = numbers([4, 0x04034b50], [2, 20], [2, 0], [2, how], [4, 0], [4, 0], [4, body.length], [4, body.length], [2, name.length], [2, 0])
    list.push(numbers([4, 0x02014b50], [2, 20], [2, 20], [2, 0], [2, how], [4, 0], [4, 0], [4, body.length], [4, body.length], [2, name.length], [2, 0], [2, 0], [2, 0], [2, 0], [4, 0], [4, at]), latin(name))
    parts.push(head, latin(name), body)
    at += head.length + name.length + body.length
  }
  const size = list.reduce((n, p) => n + p.length, 0)
  const all = [...parts, ...list, numbers([4, 0x06054b50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, size], [4, at], [2, 0])]
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0))
  let i = 0
  for (const p of all) {
    out.set(p, i)
    i += p.length
  }
  return out
}
