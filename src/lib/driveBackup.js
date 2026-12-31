// Step 106 (design BK1): backup files in your Google Drive, once the app holds your only copy of
// your money. Once a week (Step 288; it was once a month) and whenever you press Back up now, a dated
// backup file goes into a "Premium Planner Backups" folder the app makes. The last 12 are kept, and before
// those the last one of each month, for 12 months. The permission used,
// "drive.file", only reaches files and folders this app created — the same one as itineraries.

import { call } from './googleApi'

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
export const BACKUP_FOLDER = 'Premium Planner Backups'
const FOLDER_TYPE = 'application/vnd.google-apps.folder'
export const KEEP_BACKUPS = 12
export const KEEP_MONTHS = 12
export const BACKUP_EVERY_DAYS = 7
const DAY = 24 * 60 * 60 * 1000

const pad = (n) => String(n).padStart(2, '0')

/** "Premium Planner backup 2026-12-14.json" (the local date). */
export function backupName(now = new Date()) {
  return `Premium Planner backup ${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`
}

/** True when automatic backups are on and the last one was a week or more ago (or never). */
export function backupDue(settings, now = new Date()) {
  if (!settings?.backupAuto) return false
  const last = Date.parse(settings.driveBackupAt ?? '')
  return !Number.isFinite(last) || now.getTime() - last >= BACKUP_EVERY_DAYS * DAY
}

/**
 * The backups to delete (files listed in any order). The newest `keep` stay, and of those before them the
 * last one of each month, for `months` months.
 */
export function oldBackups(files, keep = KEEP_BACKUPS, months = KEEP_MONTHS) {
  const all = [...files].sort((a, b) => (a.createdTime < b.createdTime ? 1 : a.createdTime > b.createdTime ? -1 : 0))
  const monthOf = (f) => f.createdTime.slice(0, 7)
  const lastOfMonth = all.filter((f, i) => i === 0 || monthOf(f) !== monthOf(all[i - 1]))
  const kept = new Set([...all.slice(0, keep), ...lastOfMonth.filter((f) => all.indexOf(f) >= keep).slice(0, months)])
  return all.filter((f) => !kept.has(f))
}

/** "412 KB" / "1.2 MB". */
export function sizeText(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

/** A two-part upload body: the file's details, then the backup text. */
export function backupUpload(metadata, text, boundary = 'premium-planner-backup') {
  return {
    contentType: `multipart/related; boundary=${boundary}`,
    body: [`--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', JSON.stringify(metadata), `--${boundary}`, 'Content-Type: application/json; charset=UTF-8', '', text, `--${boundary}--`, ''].join('\r\n'),
  }
}

/** The backups folder: the one used before (if still there), one the app made earlier, or a new one. */
async function folderId(token, known) {
  if (known) {
    try {
      const f = await (await call(token, `${API}/${encodeURIComponent(known)}?fields=id,trashed`)).json()
      if (!f.trashed) return f.id
    } catch (e) {
      if (e?.status !== 404) throw e
    }
  }
  const q = encodeURIComponent(`name='${BACKUP_FOLDER}' and mimeType='${FOLDER_TYPE}' and trashed=false`)
  const found = await (await call(token, `${API}?q=${q}&fields=files(id)&spaces=drive`)).json()
  if (found.files?.[0]?.id) return found.files[0].id
  const made = await call(token, `${API}?fields=id`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: BACKUP_FOLDER, mimeType: FOLDER_TYPE }) })
  return (await made.json()).id
}

/** The backups in the folder, newest first: [{ id, name, createdTime, size }]. */
export async function listBackups(token, folder) {
  const q = encodeURIComponent(`'${folder}' in parents and trashed=false`)
  const res = await (await call(token, `${API}?q=${q}&fields=files(id,name,createdTime,size)&orderBy=createdTime desc&pageSize=100&spaces=drive`)).json()
  return (res.files ?? []).map((f) => ({ id: f.id, name: f.name, createdTime: f.createdTime, size: Number(f.size) || 0 })).sort((a, b) => (a.createdTime < b.createdTime ? 1 : -1))
}

/**
 * Save a backup file and delete the old ones (see oldBackups).
 * Returns { folderId, fileId, name, size, savedAt }.
 */
export async function saveBackup(token, text, knownFolder, now = new Date()) {
  const folder = await folderId(token, knownFolder)
  const name = backupName(now)
  const { contentType, body } = backupUpload({ name, mimeType: 'application/json', parents: [folder] }, text)
  const made = await (await call(token, `${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': contentType }, body })).json()
  try {
    const all = await listBackups(token, folder)
    for (const f of oldBackups(all)) await call(token, `${API}/${encodeURIComponent(f.id)}`, { method: 'DELETE' })
  } catch {
    // Tidying up old backups can wait until next time; the new one is saved.
  }
  return { folderId: folder, fileId: made.id, name, size: new TextEncoder().encode(text).length, savedAt: now.toISOString() }
}

/** The text of one backup file. */
export async function readBackup(token, id) {
  return (await call(token, `${API}/${encodeURIComponent(id)}?alt=media`)).text()
}
