// The Air Force plan as a Google Sheet (Step 225): one button makes it, and the same button updates it.
// It's a copy that goes one way: changes made in the Sheet don't come back into the app. The permission
// used, "drive.file", only reaches files this app created. It goes into a "Premium Planner Air Force" folder.

import { addDays, fromDateKey } from '../dates'
import { call } from '../googleApi'
import { SUBJECTS, minutesText, subjectName } from '../study'
import { LEVEL_NAMES, STUDY_LOOKS, WORKOUT_LOOKS, dayText, doneWhen, goalOf, kindName, lookOf, minutesOf, monthText, pagesText, shortOf, titleOf } from './looks'
import { LEVELS, PHASES, percentOf, studyMinutes, subjectProgress, weakest } from './plan'
import { dayInfo, readyBy } from './schedule'
import { PASSING, limitsFor, runTime, scoreCheck } from './standards'
import { ADDED, records } from './workouts'

const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const SHEETS = 'https://sheets.googleapis.com/v4/spreadsheets'
export const SHEET_FOLDER = 'Premium Planner Air Force'
export const SHEET_NAME = 'Air Force preparation plan'
const FOLDER_TYPE = 'application/vnd.google-apps.folder'
const SHEET_TYPE = 'application/vnd.google-apps.spreadsheet'
const NAVY = '#14213d'

/** A cell: text or a number, and how it looks. */
const c = (v, look = {}) => ({ v, ...look })
const title = (v) => c(v, { bold: true, size: 16 })
const section = (v) => c(v, { bold: true, size: 12 })
const head = (list) => list.map((v) => c(v, { bold: true, bg: NAVY, color: '#ffffff' }))
const pale = (e) => ({ bg: lookOf(e).color, tint: e.done ? 0.1 : 0.24 })
const mark = (e) => (e.done ? '✓ ' : '')

const status = (e) => (e.done ? 'Done' : e.late ? 'Carried over' : e.moved ? 'Moved' : 'To do')
const scoreText = (r) => (percentOf(r) == null ? '' : `${r.right} of ${r.total} (${percentOf(r)}%)`)

/** Month grids, one under another, from the first entry's month to the last. */
function calendar(name, af, plan, keep) {
  const entries = plan.entries.filter(keep)
  const rows = [[title(name)], [c('✓ = done. This is a copy: changes here don’t go back to the app.', { color: '#5f5a50' })]]
  const dates = entries.map((e) => e.date).sort()
  const [first, last] = [dates[0] ?? plan.today, dates.at(-1) ?? plan.today]
  for (let m = `${first.slice(0, 7)}-01`; m <= last; m = addDays(m, 32).slice(0, 8) + '01') {
    rows.push([], [section(monthText(m))], head(['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']))
    for (let w = addDays(m, -fromDateKey(m).getDay()); w.slice(0, 7) <= m.slice(0, 7); w = addDays(w, 7)) {
      const days = Array.from({ length: 7 }, (_, i) => addDays(w, i))
      const inside = (d) => d.slice(0, 7) === m.slice(0, 7)
      const lists = days.map((d) => (inside(d) ? (plan.days.get(d) ?? []).filter(keep) : []))
      rows.push(days.map((d) => (inside(d) ? c([Number(d.slice(8)), dayInfo(af, d).away?.name].filter(Boolean).join(' · '), { bold: true, bg: '#e9e2d2' }) : c('', { bg: '#f6f3ec' }))))
      for (let i = 0; i < Math.max(1, ...lists.map((l) => l.length)); i += 1) rows.push(lists.map((l) => (l[i] ? c(mark(l[i]) + shortOf(l[i]), pale(l[i])) : c(''))))
    }
  }
  return { title: name, widths: Array(7).fill(170), rows }
}

/** Every tab of the Sheet: { title, widths, rows, freeze }. */
export function sheetTabs(af, plan) {
  const { today, items } = plan
  const at = new Map(plan.entries.map((e) => [e.id, e]))
  const study = plan.entries.filter((e) => e.type === 'study' && !e.part)
  const workouts = plan.entries.filter((e) => e.type === 'workout').sort((a, b) => (a.date < b.date ? -1 : 1))
  const settled = study.filter((e) => e.done).length
  const best = records(af)
  const need = limitsFor(af.group)
  const weak = weakest(af, items)
  const subjects = subjectProgress(af, items)

  const overview = {
    title: 'Overview', widths: [230, 200, 200, 330],
    rows: [
      [title('Air Force preparation')],
      [c(`Copied from Premium Planner on ${dayText(today)}, ${today.slice(0, 4)}. Changes here don’t go back to the app. Save again in the app to update this copy.`, { color: '#5f5a50' })],
      [], [section('Where you are')],
      ...[
        ['Study assignments done', `${settled} of ${study.length}`],
        ['Time studied', minutesText(studyMinutes(af, items))],
        ['Study plan ends', plan.finish ? dayText(plan.finish, today) : ''],
        ['Ready by', readyBy(af) ? dayText(readyBy(af), today) : 'No date set'],
        ['ASVAB', af.test ? dayText(af.test, today) : 'No date yet'],
        ['Basic Training', af.ship ? dayText(af.ship, today) : 'No date yet'],
        ['Workouts done', Object.keys(af.workouts).length],
        ['Weakest subjects', weak.map((s) => `${s.name} (${s.pct}%)`).join(', ') || 'No scores yet'],
      ].map(([a, b]) => [c(a), c(b, { bold: true })]),
      [], [section('Subjects')], head(['Subject', 'Done', 'Recent score', 'Level']),
      ...subjects.map((s) => [c(s.name, { bg: STUDY_LOOKS[s.id].color, tint: 0.24 }), c(`${s.done} of ${s.total}`), c(s.pct == null ? '' : `${s.pct}%`), c(LEVELS[s.level])]),
      [], [section('Vacations')],
      ...(af.breaks.length ? af.breaks.map((b) => [c(b.name), c(`${dayText(b.start, today)} to ${dayText(b.end, today)}`), c(b.minutes || b.workout ? 'Partly active' : 'Full break')]) : [[c('None')]]),
      [], [section('Colors')],
      ...Object.values(STUDY_LOOKS).map((l) => [c(l.name, { bg: l.color, tint: 0.24 }), c('Study')]),
      ...Object.values(WORKOUT_LOOKS).map((l) => [c(l.name, { bg: l.color, tint: 0.24 }), c('Workout')]),
    ],
  }

  const weekly = { title: 'Weekly schedule', widths: [120, 90, 190, 400, 80, 100], freeze: 1, rows: [head(['Day', 'Plan', 'Category', 'Assignment', 'Minutes', 'Status'])] }
  let week = ''
  for (const date of [...plan.days.keys()].sort()) {
    const start = addDays(date, -fromDateKey(date).getDay())
    if (start !== week) weekly.rows.push([c(`Week of ${dayText(start, today)}`, { bold: true, bg: '#e9e2d2' }), ...Array(5).fill(c('', { bg: '#e9e2d2' }))])
    week = start
    for (const e of plan.days.get(date)) weekly.rows.push([c(dayText(date)), c(e.type === 'study' ? 'Study' : 'Workout'), c(e.type === 'study' ? lookOf(e).name : kindName(e), pale(e)), c(mark(e) + titleOf(e)), c(minutesOf(e)), c(status(e))])
  }

  const curriculum = { title: 'Study plan', widths: [150, 70, 180, 260, 90, 380, 300, 260, 70, 70, 300, 110, 100, 110], freeze: 1, rows: [head(['Part', 'Chapter', 'Subject', 'Assignment', 'Pages', 'What to do', 'Key points', 'Goal', 'Minutes', 'Level', 'Done when', 'Date', 'Status', 'Score'])] }
  for (const x of items) {
    const e = at.get(x.id)
    const r = af.items[x.id]
    curriculum.rows.push([
      c(PHASES.find((p) => p.id === x.phase)?.title ?? ''), c(x.chapter ?? ''), c(x.subject ? subjectName(x.subject) : '', { bg: lookOf({ type: 'study', item: x }).color, tint: 0.24 }),
      c(x.title, { bold: true }), c(pagesText(x.pages)), c([x.do, x.note && `Note: ${x.note}`].filter(Boolean).join('\n')), c([...(x.know ?? []), ...(x.rules ?? [])].join('\n')), c(goalOf(x)),
      c(x.minutes), c(LEVEL_NAMES[x.level] ?? ''), c(doneWhen(x)), c(e ? dayText(e.date, today) : ''), c(e ? status(e) : r?.skip ? 'Skipped' : 'No date'), c(scoreText(r)),
    ])
  }

  const exams = { title: 'Exams and scores', widths: [260, 130, 100, ...Array(9).fill(95)], rows: [[title('Practice exams')], [c('Percent right in each part. The book’s exams can’t be turned into a real AFQT score.', { color: '#5f5a50' })], head(['Exam', 'Date', 'Status', ...SUBJECTS.map((s) => s.name)])] }
  for (const x of items.filter((i) => i.kind === 'exam')) {
    const [e, r] = [at.get(x.id), af.items[x.id]]
    exams.rows.push([c(x.title, { bold: true }), c(e ? dayText(e.date, today) : ''), c(e ? status(e) : 'Skipped'), ...SUBJECTS.map((s) => c(r?.parts?.[s.id] ? `${percentOf(r.parts[s.id])}%` : ''))])
  }
  exams.rows.push([], [section('Every score')], head(['From', 'Date', 'Percent', 'Subject']))
  for (const s of subjects) for (const x of s.scores) exams.rows.push([c(x.from), c(dayText(x.date, today)), c(x.pct), c(s.name, { bg: STUDY_LOOKS[s.id].color, tint: 0.24 })])

  const program = { title: 'Workout program', widths: [120, 60, 180, 230, 230, 130, 330, 230, 70, 260, 100], freeze: 1, rows: [head(['Date', 'Week', 'Workout', 'Sit-ups', 'Push-ups', 'Rest', 'Run', 'Warm-up and cooldown', 'Minutes', 'Recovery', 'Status'])] }
  for (const e of workouts) {
    const part = (...names) => e.session.parts.find((p) => names.includes(p.name))?.amount ?? ''
    program.rows.push([c(dayText(e.date, today)), c(e.session.week), c(e.session.title, pale(e)), c(part('Sit-ups')), c(part('Push-ups')), c(part('Rest')), c(part('Run', 'Easy jog', 'Intervals', '2 miles, timed')), c(`${part('Warm-up')} warm-up; ${part('Cooldown')}`), c(minutesOf(e)), c(e.session.recovery), c(status(e))])
  }
  program.rows.push([], [section('How to do each exercise')])
  for (const kind of ['main', 'check']) for (const p of workouts.find((e) => e.session.kind === kind)?.session.parts.filter((x) => x.how) ?? []) program.rows.push([c(p.name, { bold: true }), c(''), c(''), c(p.how, { wide: true })])
  program.rows.push([], [section('What was added to the Air Force’s own plan, and why')])
  for (const a of ADDED) program.rows.push([c(a.what, { wide: true, bold: true }), c(''), c(''), c(a.why, { wide: true })])

  const fitness = {
    title: 'Fitness records', widths: [190, 130, 130, 130, 130, 130, 130, 260],
    rows: [
      [title('Fitness records')], [], head(['', 'Push-ups in 1 minute', 'Sit-ups in 1 minute', '2-mile run']),
      [c('Minimum'), c(need.pushups.min), c(need.situps.min), c(runTime(need.run.min))],
      [c('Every point'), c(need.pushups.max), c(need.situps.max), c(runTime(need.run.max))],
      [c('Your best', { bold: true }), ...['pushups', 'situps'].map((k) => c(best[k]?.value ?? '', { bold: true })), c(best.run ? runTime(best.run.value) : '', { bold: true })],
      [c(`Passing takes every minimum and at least ${PASSING} points in all.`, { color: '#5f5a50' })],
      [], [section('Fitness checks')], head(['Date', 'Push-ups', 'Sit-ups', '2 miles', 'Waist to height', 'Points']),
      ...Object.entries(af.checks).sort(([a], [b]) => (a < b ? -1 : 1)).map(([d, k]) => {
        const s = scoreCheck(k, af.group)
        return [c(dayText(d, today)), c(k.pushups ?? ''), c(k.situps ?? ''), c(k.run ? runTime(k.run) : ''), c(s.waist == null ? '' : `${s.waist} points`), c(s.total ?? '')]
      }),
      [], [section('Workouts done')], head(['Date', 'Week', 'Workout', 'How it felt', 'Push-ups', 'Sit-ups', 'Miles', 'Notes']),
      ...workouts.filter((e) => e.done).map((e) => [c(dayText(e.date, today)), c(e.log.week), c(e.session.name, pale(e)), c({ easy: 'Easy', good: 'Good', hard: 'Too hard' }[e.log.felt]), c(e.log.pushups ?? ''), c(e.log.situps ?? ''), c(e.log.miles ?? ''), c(e.log.note ?? '')]),
    ],
  }
  const isStudy = (e) => e.type === 'study'
  return [overview, calendar('Combined calendar', af, plan, () => true), weekly, curriculum, calendar('Study calendar', af, plan, isStudy), exams, program, calendar('Workout calendar', af, plan, (e) => !isStudy(e)), fitness]
}

// ---------- Google's format ----------

const rgb = (hex, tint = 1) => {
  const [red, green, blue] = [1, 3, 5].map((i) => 1 - (1 - parseInt(hex.slice(i, i + 2), 16) / 255) * tint)
  return { red, green, blue }
}
const cellData = (x) => ({
  ...(x.v === '' || x.v == null ? {} : { userEnteredValue: typeof x.v === 'number' ? { numberValue: x.v } : { stringValue: String(x.v) } }),
  userEnteredFormat: {
    wrapStrategy: x.size || x.wide ? 'OVERFLOW_CELL' : 'WRAP', verticalAlignment: 'TOP',
    ...(x.bg ? { backgroundColor: rgb(x.bg, x.tint) } : {}),
    textFormat: { ...(x.bold ? { bold: true } : {}), ...(x.size ? { fontSize: x.size } : {}), ...(x.color ? { foregroundColor: rgb(x.color) } : {}) },
  },
})

/**
 * Everything that turns the file into these tabs, in one go: Google does all of it or none, so a copy
 * is never left half updated. New tabs come first, then the old ones go, then the new get their names.
 */
export function sheetRequests(tabs, oldIds, firstId) {
  const long = (t) => t.rows.reduce((n, r) => Math.max(n, r.length), t.widths.length)
  const id = (i) => firstId + i
  return [
    ...tabs.map((t, i) => ({ addSheet: { properties: { sheetId: id(i), index: i, title: `${t.title} (new ${firstId})`, gridProperties: { rowCount: Math.max(2, t.rows.length + 1), columnCount: long(t), ...(t.freeze ? { frozenRowCount: t.freeze } : {}) } } } })),
    ...oldIds.map((sheetId) => ({ deleteSheet: { sheetId } })),
    ...tabs.flatMap((t, i) => [
      { updateSheetProperties: { properties: { sheetId: id(i), title: t.title }, fields: 'title' } },
      { updateCells: { start: { sheetId: id(i), rowIndex: 0, columnIndex: 0 }, rows: t.rows.map((r) => ({ values: r.map(cellData) })), fields: 'userEnteredValue,userEnteredFormat' } },
      ...t.widths.map((pixelSize, n) => ({ updateDimensionProperties: { range: { sheetId: id(i), dimension: 'COLUMNS', startIndex: n, endIndex: n + 1 }, properties: { pixelSize }, fields: 'pixelSize' } })),
    ]),
  ]
}

const json = (body, method = 'POST') => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** A file this app made that's still there (not deleted or in the bin), or null. */
async function stillThere(token, id) {
  if (!id) return null
  try {
    const f = await (await call(token, `${DRIVE}/${encodeURIComponent(id)}?fields=id,trashed`)).json()
    return f.trashed ? null : f.id
  } catch (e) {
    if (e?.status === 404) return null
    throw e
  }
}
async function folder(token, known) {
  const kept = await stillThere(token, known)
  if (kept) return kept
  const q = encodeURIComponent(`name='${SHEET_FOLDER}' and mimeType='${FOLDER_TYPE}' and trashed=false`)
  const found = await (await call(token, `${DRIVE}?q=${q}&fields=files(id)&spaces=drive`)).json()
  if (found.files?.[0]?.id) return found.files[0].id
  return (await (await call(token, `${DRIVE}?fields=id`, json({ name: SHEET_FOLDER, mimeType: FOLDER_TYPE }))).json()).id
}

/** Make the Sheet, or update the one made before. Returns what to remember: { fileId, folderId, link, savedAt }. */
export async function saveSheet(token, af, plan, now = () => new Date()) {
  const tabs = sheetTabs(af, plan)
  const known = af.sheet ?? {}
  let fileId = await stillThere(token, known.fileId)
  let folderId = known.folderId ?? null
  if (!fileId) {
    folderId = await folder(token, known.folderId)
    fileId = (await (await call(token, `${DRIVE}?fields=id`, json({ name: SHEET_NAME, mimeType: SHEET_TYPE, parents: [folderId] }))).json()).id
  }
  const at = `${SHEETS}/${encodeURIComponent(fileId)}`
  const old = (await (await call(token, `${at}?fields=sheets.properties(sheetId,title)`)).json()).sheets ?? []
  const ids = old.map((s) => s.properties.sheetId ?? 0)
  // Tabs you added yourself stay; only the ones made here (and a new file's empty first tab) are replaced.
  const ours = old.filter((s) => fileId !== known.fileId || tabs.some((t) => t.title === s.properties.title)).map((s) => s.properties.sheetId ?? 0)
  let firstId = 1000
  while (ids.some((i) => i >= firstId && i < firstId + tabs.length)) firstId += 1000
  await call(token, `${at}:batchUpdate`, json({ requests: sheetRequests(tabs, ours, firstId) }))
  return { fileId, folderId, link: `https://docs.google.com/spreadsheets/d/${fileId}/edit`, savedAt: now().toISOString() }
}
