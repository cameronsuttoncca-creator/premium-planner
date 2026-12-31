// Your papers on this device (Step 291): their words, in a database of their own. They aren't in your planner's saved
// data, so they don't sync and aren't in any backup. The files themselves aren't kept.
//
//   a paper: { id, name, file, pages, blank, addedAt, passages: [{ page, text }], meanings: [numbers] or null, made }
//     made   which model and which name its meanings are of. When that isn't today's, they're made again

import { useEffect, useSyncExternalStore } from 'react'
import { makeId } from '../../tasks'
import { getPrefs, setPrefs } from '../prefs'
import { clearHelper, meaningsOf } from './helper'
import { MODEL } from './meaning'
import { keysOf, rank } from './rank'

const DB = 'premium-planner-papers'
const AT_ONCE = 4 // passages: small steps, so a question in between doesn't wait long
const WAIT_FOR_MODEL = 6000

// ---------- The database ----------

const done = (request) =>
  new Promise((yes, no) => {
    request.onsuccess = () => yes(request.result)
    request.onerror = () => no(request.error)
  })
let opening = null
const open = () =>
  (opening ??= (async () => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => request.result.createObjectStore('papers', { keyPath: 'id' })
    const db = await done(request)
    db.onversionchange = () => {
      db.close()
      opening = null
    }
    return db
  })().catch((e) => {
    opening = null
    throw e
  }))
async function write(work) {
  const deal = (await open()).transaction('papers', 'readwrite')
  work(deal.objectStore('papers'))
  await new Promise((yes, no) => {
    deal.oncomplete = yes
    deal.onerror = deal.onabort = () => no(deal.error)
  })
}

// ---------- What's on the screen ----------

let papers = null // as they're saved, or null until they've been read
/** busy: { name, doing: 'reading' | 'learning', part: 0 to 1 }. helper: 'off' | 'getting' | 'ready' | 'failed'. said: [{ name, text, bad }] about the last ones added. */
let state = { list: [], busy: null, helper: 'off', said: [], broken: false }
const watchers = new Set()
function show(changes) {
  state = { ...state, ...changes }
  watchers.forEach((w) => w())
}
const subscribe = (w) => {
  watchers.add(w)
  return () => watchers.delete(w)
}
const listed = () => papers.map(({ id, name, pages, blank, addedAt }) => ({ id, name, pages, blank, addedAt })).sort((a, b) => a.name.localeCompare(b.name))

/** Reads them in. Another tab may have changed them, so it's done each time they're shown or JARVIS wakes. */
export async function readShelf() {
  try {
    papers = await done((await open()).transaction('papers').objectStore('papers').getAll())
    show({ list: listed(), broken: false })
  } catch {
    papers ??= []
    show({ list: listed(), broken: true })
  }
}

export function usePapers() {
  useEffect(() => void readShelf().then(learn), [])
  return useSyncExternalStore(subscribe, () => state)
}

/** For JARVIS: { on, list: [{ id, name }] }. */
export const papersNow = () => ({ on: getPrefs().papers, list: getPrefs().papers ? state.list : [] })

// ---------- Changing them ----------

const save = async (paper) => {
  await write((s) => s.put(paper))
  papers = [...papers.filter((p) => p.id !== paper.id), paper]
  show({ list: listed() })
}

/** Adds files, one after another. One with the same file name takes the older one's place. */
export async function addPapers(files) {
  if (state.busy) return
  show({ said: [], busy: { name: files[0].name, doing: 'reading', part: 0 } })
  try {
    if (!papers) await readShelf()
    const { CantRead, readPaper } = await import('./read')
    for (const file of files) {
      const about = (text, bad = false) => show({ said: [...state.said, { name: file.name, text, bad }] })
      show({ busy: { name: file.name, doing: 'reading', part: 0 } })
      try {
        const read = await readPaper(file, (n, of) => show({ busy: { name: file.name, doing: 'reading', part: n / of } }))
        const was = papers.find((p) => p.file === read.file)
        await save({ ...read, id: was?.id ?? makeId(), name: was?.name ?? read.name, addedAt: new Date().toISOString(), meanings: null, made: null })
        if (was) about('The newer one took its place.')
      } catch (e) {
        if (!(e instanceof CantRead)) console.error(e)
        about(e instanceof CantRead ? e.message : e?.name === 'QuotaExceededError' ? 'There’s no room left on this device.' : 'It couldn’t be read. Check your internet and try once more.', true)
      }
    }
  } finally {
    show({ busy: null })
  }
  await learn()
}

export async function renamePaper(id, name) {
  const paper = papers.find((p) => p.id === id)
  const next = name.replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!paper || !next || next === paper.name) return
  await save({ ...paper, name: next })
  await learn()
}

export async function removePapers(ids) {
  await write((s) => ids.forEach((id) => s.delete(id)))
  papers = papers.filter((p) => !ids.includes(p.id))
  show({ list: listed(), said: [] })
}

/** The switch in Settings. Off: he doesn't look in them any more and the download goes; the papers stay until they're removed. */
export async function switchPapers(on) {
  setPrefs({ papers: on, ...(on ? {} : { freePapers: false }) })
  if (on) return learn()
  await clearHelper()
  show({ helper: 'off', busy: null, said: [] })
}

// ---------- What they mean ----------

const withName = (paper, text) => `${paper.name}\n${text}`
const madeFor = (paper) => `${MODEL}|${paper.name}`
let learning = null
/** Works out what each new paper means. Without the model (no internet yet) they're found by their words. */
export function learn() {
  if (!getPrefs().papers || !papers) return Promise.resolve()
  return (learning ??= learnAll().finally(() => (learning = null)))
}
async function learnAll() {
  const on = () => getPrefs().papers
  try {
    if (state.helper !== 'ready') {
      show({ helper: 'getting' })
      await meaningsOf([]) // the first time, it's downloaded
      if (!on()) return
      show({ helper: 'ready' })
    }
    for (let paper; on() && (paper = papers.find((p) => p.made !== madeFor(p))); ) {
      const meanings = []
      const still = () => on() && papers.includes(paper)
      for (let i = 0; i < paper.passages.length && still(); i += AT_ONCE) {
        show({ busy: { name: paper.name, doing: 'learning', part: i / paper.passages.length } })
        meanings.push(...(await meaningsOf(paper.passages.slice(i, i + AT_ONCE).map((p) => withName(paper, p.text)))))
      }
      if (still()) await save({ ...paper, meanings, made: madeFor(paper) }) // unless it was renamed or removed meanwhile
    }
  } catch (e) {
    if (!on()) return
    console.warn('papers:', e)
    show({ helper: 'failed' })
  } finally {
    if (state.busy?.doing === 'learning') show({ busy: null })
  }
}

// ---------- Looking in them ----------

const keys = new WeakMap() // passage → its words, worked out once
const soon = (promise, ms) => Promise.race([promise, new Promise((yes) => setTimeout(yes, ms, null))])

/**
 * The pieces that fit best: [{ paper, page, text, words, meaning }], best first (see rank.js). only: the id of a
 * paper, to look in that one alone.
 */
export async function searchPapers(asked, { only = null, most = 5 } = {}) {
  if (!papers) await readShelf()
  const all = papers
    .filter((p) => !only || p.id === only)
    .flatMap((paper) =>
      paper.passages.map((passage, i) => {
        if (!keys.has(passage)) keys.set(passage, keysOf(passage.text))
        return { paper, passage, keys: [...keysOf(paper.name), ...keys.get(passage)], vector: paper.made === madeFor(paper) ? paper.meanings[i] : null }
      }),
    )
  if (!all.length) return []
  const [vector] = (all.some((p) => p.vector) && (await soon(meaningsOf([asked]).catch(() => null), WAIT_FOR_MODEL))) || [null]
  return rank(all, { keys: keysOf(asked), vector })
    .slice(0, most)
    .map(({ at, words, meaning }) => ({ paper: all[at].paper.name, page: all[at].passage.page, text: all[at].passage.text, words, meaning }))
}
