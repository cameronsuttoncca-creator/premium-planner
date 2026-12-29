// Step 260: is a backup worth having? A new device once saved two backups of a planner with nothing
// in it. The app uses isBlankPlanner to refuse that, and the night watch (scripts/night-watch.mjs)
// uses checkBackups to look at the files in Drive. Only counts come out of here, never what was written.

import { BACKUP_EVERY_DAYS } from './driveBackup'
import { emptyData, normalizeData, parseBackupText } from './storage'
import { stableStringify } from './sync'

const DAY = 24 * 60 * 60 * 1000
/** A monthly backup waits for the app to be opened, so it gets a week longer before it counts as late. */
export const LATE_AFTER_DAYS = BACKUP_EVERY_DAYS + 7

const undated = ({ createdAt, updatedAt, ...p }) => stableStringify(p) // eslint-disable-line no-unused-vars

/** Everything but the settings and the starter projects nobody has touched. */
const content = (data) => {
  const { settings, version, projects, ...rest } = normalizeData(data) // eslint-disable-line no-unused-vars
  const starters = new Set(normalizeData(emptyData()).projects.map(undated))
  return stableStringify({ ...rest, projects: projects.map(undated).filter((p) => !starters.has(p)) })
}

/** True for a planner as it is on a new device. Anything at all you put in makes it false. */
export const isBlankPlanner = (data) => content(data) === content(emptyData())

/** How much is in a planner: { tasks: 14, transactions: 869, … }. */
export function whatsInside(data) {
  return {
    tasks: data.tasks.length,
    projects: data.projects.length,
    habits: data.habits.length,
    bills: data.bills.length,
    dates: data.dates.length,
    notes: data.notes.length,
    transactions: data.budget.transactions.length,
    'older money rows': data.moneyVault?.past?.rows.length ?? 0,
    books: data.books.items.length,
    recipes: data.recipes.items.length,
    trips: data.travel.trips.length,
    'bucket list goals': data.travel.bucket.length,
    'health entries': data.health.entries.length,
  }
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`

/**
 * Look over backup files, given as [{ name, text }] in any order.
 * Returns { files: [{ name, savedAt, state: 'good' | 'blank' | 'broken', inside }] newest first, problems, notes }.
 * Problems need doing something about; notes are only worth knowing.
 */
export function checkBackups(files, now = new Date()) {
  const problems = []
  const notes = []
  const read = files
    .map(({ name, text }) => {
      try {
        const data = parseBackupText(text)
        const savedAt = JSON.parse(text).exportedAt
        if (!Number.isFinite(Date.parse(savedAt))) return { name, savedAt: null, state: 'broken', inside: null }
        return { name, savedAt, state: isBlankPlanner(data) ? 'blank' : 'good', inside: whatsInside(data) }
      } catch {
        return { name, savedAt: null, state: 'broken', inside: null }
      }
    })
    .sort((a, b) => (Date.parse(b.savedAt) || 0) - (Date.parse(a.savedAt) || 0))

  const good = read.filter((f) => f.state === 'good')
  const blank = read.filter((f) => f.state === 'blank')
  const broken = read.filter((f) => f.state === 'broken')
  if (!good.length) problems.push(read.length ? 'None of the backups has anything in it that can be restored.' : 'There are no backups.')
  if (broken.length) problems.push(`${plural(broken.length, 'backup')} can’t be opened: ${broken.map((f) => f.name).join(', ')}.`)
  if (good.length) {
    const age = Math.floor((now.getTime() - Date.parse(good[0].savedAt)) / DAY)
    if (age > LATE_AFTER_DAYS) problems.push(`The newest full backup is ${age} days old.`)
    const newerBlank = blank.filter((f) => Date.parse(f.savedAt) > Date.parse(good[0].savedAt)).length
    if (newerBlank) problems.push(`${plural(newerBlank, 'blank backup')} ${newerBlank === 1 ? 'is' : 'are'} newer than the last full one, which is ${plural(age, 'day')} old.`)
    if (blank.length > newerBlank) notes.push(`${plural(blank.length - newerBlank, 'older blank backup')} can be deleted.`)
  }
  if (good.length > 1) {
    // Half of something going missing between two backups is rarely on purpose (a handful of tasks is).
    const [last, before] = good
    const lost = Object.keys(before.inside).filter((k) => before.inside[k] >= 10 && last.inside[k] < before.inside[k] / 2)
    if (lost.length) problems.push(`The newest full backup has far less than the one before: ${lost.map((k) => `${k} ${before.inside[k]} to ${last.inside[k]}`).join(', ')}.`)
  }
  return { files: read, problems, notes }
}
