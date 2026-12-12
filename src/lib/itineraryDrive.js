// Saving a trip's itinerary to Google Drive as a Google Doc (Step 87, design DS1 "one button").
// The doc goes in a "Premium Planner Itineraries" folder the app makes. The permission used,
// "drive.file", only reaches files and folders this app created. Saving again updates the same
// doc. You can move or rename the folder or the doc in Drive and saving keeps working.

import { call } from './googleApi'
import { filledSections, itineraryTitle, linesOf, longDay, priceTotal, scheduleDays, travelDates } from './itinerary'
import { formatMoney } from './money'

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
export const FOLDER_NAME = 'Premium Planner Itineraries'
const FOLDER_TYPE = 'application/vnd.google-apps.folder'
const DOC_TYPE = 'application/vnd.google-apps.document'

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const li = (body, booked = false) => `<li>${booked ? `<b>${body}</b>` : body}</li>`
const ul = (items) => `<ul>${items.join('')}</ul>`

/**
 * The itinerary as a web page that Google Drive turns into a Google Doc: the same sections,
 * order and wording as the page in the app (bold-italic section headings, bulleted lists,
 * booked items in bold, empty sections left out).
 */
export function itineraryHtml(trip, it) {
  const shown = new Set(filledSections(it, trip))
  const acts = it.activities.filter((a) => a.text)
  const out = [`<h1>${esc(itineraryTitle(trip))}</h1>`, '<p><i>Bold items are booked.</i></p>']
  const section = (name, body) => shown.has(name) && out.push(`<h2><b><i>${name}</i></b></h2>${body}`)
  section(
    'General information',
    ul(
      [
        it.location && li(`<b>Location:</b> ${esc(it.location)}`),
        trip.startDate && li(`<b>Travel dates:</b> ${esc(travelDates(trip))}`),
        it.airline && li(`<b>Flight airline:</b> ${esc(it.airline)}`),
        it.hotel && li(`<b>Hotel:</b> ${esc(it.hotel)}`),
        acts.length && li(`<b>Activities:</b> ${esc(acts.map((a) => a.text).join(', '))}`),
        it.modes && li(`<b>Mode of transportation:</b> ${esc(it.modes)}`),
      ].filter(Boolean),
    ),
  )
  section(
    'Transportation',
    ul(it.transport.filter((g) => linesOf(g.lines).length).map((g) => li(`${g.heading ? `<b>${esc(g.heading)}</b>` : ''}${ul(linesOf(g.lines).map((l) => li(esc(l))))}`))),
  )
  section(
    'Flight information',
    ul(
      it.flights
        .filter((f) => f.route || f.depart || f.arrive)
        .map((f) =>
          li(
            `${f.date ? `<b>${esc(longDay(f.date))}</b>` : ''}${ul(
              [
                f.route && li(esc(f.route)),
                f.depart && li(`Depart: ${esc(f.depart)}`),
                f.arrive && li(`Arrive: ${esc(f.arrive)}`),
                f.seat && li(`Seat: ${esc(f.seat)}`),
                (it.airline || f.reservation) && li(`${esc(it.airline)}${f.reservation ? ` (reservation number: ${esc(f.reservation)})` : ''}`),
              ].filter(Boolean),
            )}`,
          ),
        ),
    ),
  )
  section(
    'Hotel information',
    ul(
      [
        li(`Hotel name: ${esc(it.hotel)}`),
        trip.startDate && li(`Reservation dates: ${esc(travelDates(trip))}`),
        it.checkIn && li(`Check in time: ${esc(it.checkIn)}`),
        it.checkOut && li(`Check out time: ${esc(it.checkOut)}`),
        linesOf(it.amenities).length && li(`Amenities${ul(linesOf(it.amenities).map((l) => li(esc(l))))}`),
      ].filter(Boolean),
    ),
  )
  section(
    'Prices',
    ul([
      ...it.prices.filter((p) => p.name).map((p) => li(`${esc(p.name)}${p.amount !== null ? `: ${formatMoney(p.amount)}` : ''}`, p.booked)),
      li(`Total = ${formatMoney(priceTotal(it))}`, true),
    ]),
  )
  section('Activities', ul(acts.map((a) => li(esc(a.text), a.booked))))
  section(
    'Daily schedule',
    scheduleDays(it, trip)
      .filter((d) => d.items.some((x) => x.text))
      .map((d) => `<h3><b><i>${esc(longDay(d.key))}</i></b></h3>${ul(d.items.filter((x) => x.text).map((x) => li(`${x.time ? `${esc(x.time)} – ` : ''}${esc(x.text)}`, x.booked)))}`)
      .join(''),
  )
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(itineraryTitle(trip))}</title></head><body>${out.join('')}</body></html>`
}

/** A two-part upload body (the file's details, then the page). */
export function multipart(metadata, html, boundary = 'premium-planner-itinerary') {
  return {
    contentType: `multipart/related; boundary=${boundary}`,
    body: [`--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata), `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', '', html, `--${boundary}--`, ''].join('\r\n'),
  }
}

const gone = (e) => e?.status === 404

/** A file this app made that is still there (not deleted or in the bin), or null. */
async function stillThere(token, id) {
  if (!id) return null
  try {
    const f = await (await call(token, `${API}/${encodeURIComponent(id)}?fields=id,trashed`)).json()
    return f.trashed ? null : f.id
  } catch (e) {
    if (gone(e)) return null
    throw e
  }
}

/** The "Premium Planner Itineraries" folder: the one used before, one the app made earlier, or a new one. */
async function folderId(token, known) {
  const kept = await stillThere(token, known)
  if (kept) return kept
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='${FOLDER_TYPE}' and trashed=false`)
  const found = await (await call(token, `${API}?q=${q}&fields=files(id)&spaces=drive`)).json()
  if (found.files?.[0]?.id) return found.files[0].id
  const made = await call(token, `${API}?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: FOLDER_NAME, mimeType: FOLDER_TYPE }) })
  return (await made.json()).id
}

/**
 * Save (or update) the trip's itinerary as a Google Doc.
 * Returns the new `drive` details to keep on the itinerary: { fileId, folderId, link, savedAt }.
 */
export async function saveItineraryDoc(token, trip, it, now = () => new Date()) {
  const html = itineraryHtml(trip, it)
  const name = itineraryTitle(trip)
  const fields = 'id,webViewLink,trashed'
  const known = it.drive ?? {}
  let file = null
  if (await stillThere(token, known.fileId)) {
    const { contentType, body } = multipart({ name }, html)
    try {
      file = await (await call(token, `${UPLOAD}/${encodeURIComponent(known.fileId)}?uploadType=multipart&fields=${fields}`, { method: 'PATCH', headers: { 'Content-Type': contentType }, body })).json()
    } catch (e) {
      if (!gone(e)) throw e
    }
  }
  const folder = file ? known.folderId : await folderId(token, known.folderId)
  if (!file) {
    const { contentType, body } = multipart({ name, mimeType: DOC_TYPE, parents: [folder] }, html)
    file = await (await call(token, `${UPLOAD}?uploadType=multipart&fields=${fields}`, { method: 'POST', headers: { 'Content-Type': contentType }, body })).json()
  }
  return { fileId: file.id, folderId: folder ?? null, link: file.webViewLink || `https://docs.google.com/document/d/${file.id}/edit`, savedAt: now().toISOString() }
}
