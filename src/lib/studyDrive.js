// Chapter notes for the study section (Step 217): PDFs go into a "Premium Planner Study Notes" folder in
// your Google Drive. The permission used, "drive.file", only reaches files this app created.

import { call } from './googleApi'

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
export const NOTES_FOLDER = 'Premium Planner Study Notes'
const FOLDER_TYPE = 'application/vnd.google-apps.folder'
const PDF = 'application/pdf'
/** Google takes files up to 5 MB in one request; bigger ones are announced first, then sent. */
const ONE_REQUEST = 5 * 1024 * 1024

export const isPdf = (file) => file.type === PDF || /\.pdf$/i.test(file.name)

/** The notes folder: the one used before (if still there), one the app made earlier, or a new one. */
export async function notesFolder(token, known) {
  if (known) {
    try {
      const f = await (await call(token, `${API}/${encodeURIComponent(known)}?fields=id,trashed`)).json()
      if (!f.trashed) return f.id
    } catch (e) {
      if (e?.status !== 404) throw e
    }
  }
  const q = encodeURIComponent(`name='${NOTES_FOLDER}' and mimeType='${FOLDER_TYPE}' and trashed=false`)
  const found = await (await call(token, `${API}?q=${q}&fields=files(id)&spaces=drive`)).json()
  if (found.files?.[0]?.id) return found.files[0].id
  const made = await call(token, `${API}?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: NOTES_FOLDER, mimeType: FOLDER_TYPE }) })
  return (await made.json()).id
}

/** Put one PDF in the folder. Returns its Drive id. */
export async function uploadPdf(token, folderId, file) {
  const about = JSON.stringify({ name: file.name, mimeType: PDF, parents: [folderId] })
  if (file.size > ONE_REQUEST) {
    const start = await call(token, `${UPLOAD}?uploadType=resumable&fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=UTF-8', 'X-Upload-Content-Type': PDF }, body: about })
    const to = start.headers.get('Location')
    if (!to) throw new Error('Google Drive didn’t accept the file. Try again.')
    return (await (await call(token, to, { method: 'PUT', headers: { 'Content-Type': PDF }, body: file })).json()).id
  }
  const boundary = `premium-planner-${globalThis.crypto.randomUUID()}`
  const body = new Blob([`--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${about}\r\n--${boundary}\r\nContent-Type: ${PDF}\r\n\r\n`, file, `\r\n--${boundary}--\r\n`])
  return (await (await call(token, `${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': `multipart/related; boundary=${boundary}` }, body })).json()).id
}
