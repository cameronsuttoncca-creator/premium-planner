// Home-screen shortcuts (Step 185): press and hold the app's icon to add an expense, a task or a note.
//
// Each shortcut in public/manifest.webmanifest opens the app at ?add=…, and the app then opens that
// form over Home. The ending is taken off the address at once, so a reload doesn't open the form again.

const KINDS = { expense: 'transaction', task: 'task', note: 'note' }

/** What a shortcut asked to add (a "+ New" kind), or null. Only answers once. */
export function takeLaunch(win = window) {
  const url = new URL(win.location.href)
  const asked = url.searchParams.get('add')
  if (asked === null) return null
  url.searchParams.delete('add')
  // Keeps the Back button's place in the browser's history.
  win.history.replaceState(win.history.state, '', url.href)
  return Object.hasOwn(KINDS, asked) ? KINDS[asked] : null
}
