// Reading and writing the one data file in your Drive's hidden app folder (for sync).
// Signing in is in googleApi.js.

import { SYNC_FILE_NAME } from './sync'
import { backupUpload } from './driveBackup'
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

/**
 * Write the data file. Returns { id, modifiedTime }. The first time, the file is made and filled in one
 * request (Step 179), so a dropped connection can't leave an empty file behind.
 */
export async function writeFile(token, id, text) {
  const made = id ? null : backupUpload({ name: SYNC_FILE_NAME, parents: ['appDataFolder'], mimeType: 'application/json' }, text, `premium-planner-${globalThis.crypto.randomUUID()}`)
  const res = await call(token, `${UPLOAD}${id ? `/${id}` : ''}?uploadType=${id ? 'media' : 'multipart'}&fields=id,modifiedTime`, {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': made?.contentType ?? 'application/json' },
    body: made?.body ?? text,
  })
  return res.json()
}
