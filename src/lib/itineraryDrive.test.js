import { afterEach, describe, expect, it, vi } from 'vitest'
import { FOLDER_NAME, itineraryHtml, multipart, saveItineraryDoc } from './itineraryDrive'
import { changedSinceDrive, normalizeItinerary } from './itinerary'
import { normalizeTrip } from './travel'

const trip = normalizeTrip({
  id: 't1',
  name: 'Test Trip',
  destination: 'Test City <Old Town>',
  startDate: '2027-03-12',
  endDate: '2027-03-13',
  costs: [{ category: 'Hotel', amount: 100, booked: true }, { category: 'Food', amount: 50 }],
})
const it1 = normalizeItinerary({ days: { '2027-03-12': [{ time: '9:00 AM', text: 'Museum', booked: true }] } })

describe('itineraries in Google Drive (Step 87)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('turns the itinerary into a page Drive makes a Google Doc from', () => {
    const html = itineraryHtml(trip, it1)
    expect(html).toContain('<h1>Test Trip Itinerary</h1>')
    expect(html).toContain('<li><b>Location:</b> Test City &lt;Old Town&gt;</li>')
    expect(html).toContain('<li><b>Hotel: $100.00</b></li><li>Food: $50.00</li><li><b>Total = $150.00</b></li>')
    expect(html).toContain('<h3><b><i>Friday, March 12, 2027</i></b></h3><ul><li>9:00 AM – Museum</li></ul>')
    expect(html).not.toContain('Transportation')
    const m = multipart({ name: 'x' }, '<p>hi</p>', 'b')
    expect(m.contentType).toBe('multipart/related; boundary=b')
    expect(m.body).toBe('--b\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n{"name":"x"}\r\n--b\r\nContent-Type: text/html; charset=UTF-8\r\n\r\n<p>hi</p>\r\n--b--\r\n')
  })

  it('has the activities in the daily schedule, the booked ones in bold (Step 292)', () => {
    const t = normalizeTrip({ ...trip, excursions: [{ name: 'Boat tour', day: '2027-03-12', time: '2:00 PM', booked: true }, { name: 'Park', day: '2027-03-12' }] })
    expect(itineraryHtml(t, it1)).toContain('<ul><li>9:00 AM – Museum</li><li><b>2:00 PM – Boat tour</b></li><li>Park</li></ul>')
  })

  it('keeps where it was saved, and knows when there are newer changes', () => {
    const a = normalizeItinerary({ drive: { fileId: 'doc-12345', link: 'https://evil.example/x', savedAt: '2026-12-12T10:00:00.000Z' }, updatedAt: '2026-12-12T11:00:00.000Z' })
    expect(a.drive).toEqual({ fileId: 'doc-12345', folderId: null, link: 'https://docs.google.com/document/d/doc-12345/edit', savedAt: '2026-12-12T10:00:00.000Z' })
    expect(changedSinceDrive(a)).toBe(true)
    expect(changedSinceDrive({ ...a, updatedAt: a.drive.savedAt })).toBe(false)
    expect(normalizeItinerary({ drive: { fileId: 'bad id!' } }).drive).toBeNull()
  })

  it('makes the folder and the doc the first time, then updates the same doc', async () => {
    const calls = []
    const reply = (body, status = 200) => Promise.resolve(new Response(JSON.stringify(body), { status }))
    vi.stubGlobal('fetch', (url, opts = {}) => {
      calls.push(`${opts.method ?? 'GET'} ${url.replace('https://www.googleapis.com', '').split('&fields')[0]}`)
      if (url.includes('/upload/') && opts.method === 'POST') return reply({ id: 'doc-11111', webViewLink: 'https://docs.google.com/document/d/doc-11111/edit' })
      if (url.includes('/upload/') && opts.method === 'PATCH') return reply({ id: 'doc-11111', webViewLink: 'https://docs.google.com/document/d/doc-11111/edit' })
      if (opts.method === 'POST') return reply({ id: 'folder-1' })
      if (url.includes('?q=')) return reply({ files: [] })
      return reply({ id: 'doc-11111', trashed: false })
    })
    const now = () => new Date('2026-12-12T10:00:00Z')
    const first = await saveItineraryDoc('t', trip, it1, now)
    expect(first).toEqual({ fileId: 'doc-11111', folderId: 'folder-1', link: 'https://docs.google.com/document/d/doc-11111/edit', savedAt: '2026-12-12T10:00:00.000Z' })
    expect(calls).toEqual([`GET /drive/v3/files?q=${encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`)}`, 'POST /drive/v3/files?fields=id', 'POST /upload/drive/v3/files?uploadType=multipart'])
    calls.length = 0
    await saveItineraryDoc('t', trip, { ...it1, drive: first }, now)
    expect(calls).toEqual(['GET /drive/v3/files/doc-11111?fields=id,trashed', 'PATCH /upload/drive/v3/files/doc-11111?uploadType=multipart'])
  })

  it('makes a new doc if the old one was deleted', async () => {
    const calls = []
    vi.stubGlobal('fetch', (url, opts = {}) => {
      calls.push(`${opts.method ?? 'GET'} ${url.split('?')[0].replace('https://www.googleapis.com', '')}`)
      if (url.includes('/doc-old')) return Promise.resolve(new Response('{}', { status: 404 }))
      if (url.includes('/folder-1')) return Promise.resolve(new Response(JSON.stringify({ id: 'folder-1', trashed: false })))
      return Promise.resolve(new Response(JSON.stringify({ id: 'doc-new22' })))
    })
    const r = await saveItineraryDoc('t', trip, { ...it1, drive: { fileId: 'doc-old', folderId: 'folder-1' } })
    expect(r.fileId).toBe('doc-new22')
    expect(r.link).toBe('https://docs.google.com/document/d/doc-new22/edit')
    expect(calls).toEqual(['GET /drive/v3/files/doc-old', 'GET /drive/v3/files/folder-1', 'POST /upload/drive/v3/files'])
  })
})
