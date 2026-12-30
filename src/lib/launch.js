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

/** The pages a reminder can open. */
export const REMINDER_PAGES = { today: 'today', balances: 'networth', morning: 'today', jarvis: 'today' }

/**
 * What a tapped reminder opened the app for (?open=today, Step 208): one of REMINDER_PAGES' names, or null.
 * 'jarvis' is his word about tomorrow (Step 283). 'morning' is the morning summary, which JARVIS can read out (Step 269). Only answers once.
 */
export function takeOpen(win = window) {
  const url = new URL(win.location.href)
  const asked = url.searchParams.get('open')
  if (asked === null) return null
  url.searchParams.delete('open')
  win.history.replaceState(win.history.state, '', url.href)
  return Object.hasOwn(REMINDER_PAGES, asked) ? asked : null
}
