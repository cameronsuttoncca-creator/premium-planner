// Reading and writing the one data file in your Drive's hidden app folder (for sync).
// Signing in is in googleApi.js.

import { SYNC_FILE_NAME } from './sync'
import { call } from './googleApi'

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'

/** The data file's info ({ id, modifiedTime }), or null if there isn't one yet. */
export async function findFile(token) {
  const q = encodeURIComponent(`name='${SYNC_FILE_NAME}' and trashed=false`)
  const res = await call(token, `${API}?spaces=appDataFolder&q=${q}&fields=files(id,modifiedTime)&orderBy=modifiedTime desc`)
  const { files } = await res.json()
  return files?.[0] ?? null
}

/** The data file's contents (text). */
export async function readFile(token, id) {
  const res = await call(token, `${API}/${id}?alt=media`)
  return res.text()
}

/** Write the data file (creating it the first time). Returns { id, modifiedTime }. */
export async function writeFile(token, id, text) {
  let fileId = id
  if (!fileId) {
    const res = await call(token, `${API}?fields=id`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: SYNC_FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' }),
    })
    fileId = (await res.json()).id
  }
  const res = await call(token, `${UPLOAD}/${fileId}?uploadType=media&fields=id,modifiedTime`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: text,
  })
  return res.json()
}
