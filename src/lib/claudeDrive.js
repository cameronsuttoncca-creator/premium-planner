// The files that pass between the planner and the connector (Step 265), in the planner's own hidden Drive
// folder: one window, and one file for each note. What they hold is in claudeNotes.js.
// Used by both sides, so the names and the way they're read can't drift apart.

import { readNote } from './claudeNotes'
import { backupUpload } from './driveBackup'
import { call } from './googleApi'

const API = 'https://www.googleapis.com/drive/v3/files'
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files'
export const WINDOW_NAME = 'claude-window.json'
const NOTE_NAME = /^claude-note-([\w-]{1,120})\.json$/
const PAGE = 200

/** What's there: { windows: [file id], notes: [{ id, file, at }] }, oldest note first. */
export async function listClaudeFiles(token) {
  // Asks for every name in the hidden folder (there are only a few) and picks here: Drive's own search for part
  // of a name goes by whole words, and what counts as one isn't promised.
  const { files = [] } = await (await call(token, `${API}?spaces=appDataFolder&q=trashed%3Dfalse&fields=files(id,name,createdTime)&orderBy=createdTime&pageSize=${PAGE}`)).json()
  return {
    windows: files.filter((f) => f.name === WINDOW_NAME).map((f) => f.id),
    notes: files.flatMap((f) => {
      const id = f.name?.match(NOTE_NAME)?.[1]
      return id ? [{ id, file: f.id, at: f.createdTime }] : []
    }),
  }
}

const read = async (token, file) => (await call(token, `${API}/${encodeURIComponent(file)}?alt=media`)).text()

/** Something another device has already tidied away is as good as done. */
async function unlessGone(work) {
  try {
    return await work()
  } catch (e) {
    if (e?.status === 404) return null
    throw e
  }
}

/** The notes behind a list from listClaudeFiles, checked. */
export const readNotes = async (token, list) =>
  (await Promise.all(list.map(({ id, file, at }) => unlessGone(async () => readNote(await read(token, file), id, at))))).filter(Boolean)

/** The window's text, or null when there isn't one. */
export const readWindow = async (token, { windows }) => (windows.length ? unlessGone(() => read(token, windows[0])) : null)

async function create(token, name, text) {
  const { contentType, body } = backupUpload({ name, parents: ['appDataFolder'], mimeType: 'application/json' }, text, `premium-planner-${globalThis.crypto.randomUUID()}`)
  await call(token, `${UPLOAD}?uploadType=multipart&fields=id`, { method: 'POST', headers: { 'Content-Type': contentType }, body })
}

export async function writeWindow(token, { windows }, text) {
  const [first, ...extra] = windows
  if (!first) return create(token, WINDOW_NAME, text)
  await call(token, `${UPLOAD}/${encodeURIComponent(first)}?uploadType=media&fields=id`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: text })
  await deleteFiles(token, extra) // two devices made one at the same moment
}

export const writeNote = (token, note) => create(token, `claude-note-${note.id}.json`, JSON.stringify(note))

export const deleteFiles = (token, files) => Promise.all(files.map((f) => unlessGone(() => call(token, `${API}/${encodeURIComponent(f)}`, { method: 'DELETE' }))))
