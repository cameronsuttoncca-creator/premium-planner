// The window and the notes in your Drive, for the connector. It can read both and add notes. There is
// deliberately nothing here that opens the planner's own copy, or changes or deletes a file.

import { listClaudeFiles, readNotes, readWindow, writeNote } from '../src/lib/claudeDrive'

/** `access`: an hour's Google sign-in, from server.js. */
export function driveStore(access) {
  const files = listClaudeFiles(access)
  files.catch(() => {}) // said when it's used
  return {
    readWindow: async () => {
      const text = await readWindow(access, await files)
      return text ? JSON.parse(text) : null
    },
    readNotes: async () => readNotes(access, (await files).notes),
    addNote: (note) => writeNote(access, note),
  }
}
