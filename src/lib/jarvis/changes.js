// How JARVIS changes the planner, and takes it back (Step 270). A command only says how to turn the planner's data
// into the new data. What that changed is worked out here, item by item, so there's one way to undo everything, and
// it never touches anything else: something changed again since is left as it is.
//
// A change is a list of { path, before, after }. A path goes through objects by name, and through a list by its
// items' id (or day): ['tasks', '#t1']. `before` is undefined when it wasn't there.

import { stableStringify } from '../sync'

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const same = (a, b) => a === b || stableStringify(a ?? null) === stableStringify(b ?? null)
const keyOf = (x) => (isObj(x) ? (x.id ?? x.date) : null)
const hasKeys = (list) => Array.isArray(list) && list.every((x) => keyOf(x) != null)

/** What's different between two versions of the planner. */
export function changesBetween(before, after, path = []) {
  if (before === after) return []
  if (isObj(before) && isObj(after) && keyOf(before) == null)
    return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap((k) => changesBetween(before[k], after[k], [...path, k]))
  if (hasKeys(before) && hasKeys(after)) {
    const [old, fresh] = [before, after].map((list) => new Map(list.map((x) => [keyOf(x), x])))
    return [...new Set([...old.keys(), ...fresh.keys()])].flatMap((id) => (same(old.get(id), fresh.get(id)) ? [] : [{ path: [...path, `#${id}`], before: old.get(id), after: fresh.get(id) }]))
  }
  return same(before, after) ? [] : [{ path, before, after }]
}

const read = (data, [step, ...more]) => {
  const next = step.startsWith('#') ? (data ?? []).find?.((x) => String(keyOf(x)) === step.slice(1)) : data?.[step]
  return more.length ? read(next, more) : next
}

function write(data, [step, ...more], value) {
  if (step.startsWith('#')) {
    const list = data ?? []
    const id = step.slice(1)
    if (!list.some((x) => String(keyOf(x)) === id)) return value === undefined ? list : [...list, value]
    return value === undefined ? list.filter((x) => String(keyOf(x)) !== id) : list.map((x) => (String(keyOf(x)) === id ? value : x))
  }
  const next = more.length ? write(data?.[step], more, value) : value
  const { [step]: _was, ...others } = data ?? {}
  return next === undefined ? others : { ...data, [step]: next }
}

/** Make these changes in the planner as it is now, except to what isn't as it was. */
export const makeChanges = (data, changes) => changes.reduce((d, c) => (same(read(d, c.path), c.before) ? write(d, c.path, c.after) : d), data)
/** The changes that would take these back, leaving out what was changed again since. */
export const takeBack = (data, changes) => changes.filter((c) => same(read(data, c.path), c.after)).map((c) => ({ path: c.path, before: c.after, after: c.before })).reverse()
/** The ids of the list items in some changes. */
export const idsIn = (changes) => changes.map((c) => c.path.at(-1)).filter((s) => s.startsWith('#')).map((s) => s.slice(1))
