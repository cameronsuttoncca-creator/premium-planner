// Step 178: saved data is never silently hidden, replaced or overwritten. Run with: npm test
// Uses a small pretend IndexedDB; each fresh import of bigStore.js acts as one browser tab.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const DATA = 'premium-planner:data'

/** Just enough of IndexedDB for bigStore.js: one store; a transaction runs alone and undoes itself on abort. */
function pretendIndexedDB() {
  const disk = new Map()
  let line = Promise.resolve()
  const idb = { disk, broken: false }
  const transaction = () => {
    const t = { error: null }
    const steps = []
    let stopped = false
    const request = (run) => {
      const r = {}
      steps.push(() => {
        r.result = run()
        r.onsuccess?.()
      })
      return r
    }
    t.abort = () => (stopped = true)
    t.objectStore = () => ({
      get: (k) => request(() => disk.get(k)),
      getAll: () => request(() => [...disk.values()]),
      getAllKeys: () => request(() => [...disk.keys()]),
      put: (v, k) => request(() => void disk.set(k, v)),
      delete: (k) => request(() => void disk.delete(k)),
      clear: () => request(() => disk.clear()),
    })
    line = line.then(async () => {
      await null
      const before = [...disk]
      while (steps.length && !stopped) steps.shift()()
      if (!stopped) return t.oncomplete?.()
      disk.clear()
      before.forEach(([k, v]) => disk.set(k, v))
      t.onabort?.()
    })
    return t
  }
  idb.open = () => {
    const r = {}
    setTimeout(() => {
      if (idb.broken) return r.onerror?.()
      r.result = { transaction }
      r.onsuccess?.()
    }, 0)
    return r
  }
  return idb
}

function pretendLocalStorage() {
  const store = {}
  Object.defineProperties(store, {
    getItem: { value: (k) => (Object.hasOwn(store, k) ? store[k] : null) },
    setItem: { value: (k, v) => void (store[k] = String(v)) },
    removeItem: { value: (k) => void delete store[k] },
  })
  return store
}

async function tab() {
  vi.resetModules()
  const store = await import('./bigStore')
  const mode = await store.openBigStore({ wait: 0 })
  return { ...store, mode, save: (d) => store.bigStore.setItem(DATA, JSON.stringify(d)), read: () => JSON.parse(store.bigStore.getItem(DATA)) }
}
const plan = (...titles) => ({ version: 35, tasks: titles.map((t) => ({ id: t, title: t })) })
const titles = (d) => d.tasks.map((t) => t.title).sort()

let idb
beforeEach(() => {
  idb = pretendIndexedDB()
  vi.stubGlobal('indexedDB', idb)
  vi.stubGlobal('localStorage', pretendLocalStorage())
  vi.stubGlobal('BroadcastChannel', undefined) // the browser checks cover tabs telling each other
})
afterEach(() => vi.unstubAllGlobals())
const onDisk = () => JSON.parse(idb.disk.get(DATA))

describe('opening the saved data', () => {
  it('stops instead of starting empty when IndexedDB fails after data was saved there', async () => {
    const a = await tab()
    a.save(plan('one'))
    await a.flushBigStore()
    idb.broken = true
    expect((await tab()).mode).toBe('blocked')
    idb.broken = false
    const again = await tab()
    expect(again.mode).toBe('idb')
    expect(titles(again.read())).toEqual(['one'])
  })

  it('also stops on a device that synced before the marker existed', async () => {
    localStorage.setItem('premium-planner:sync', JSON.stringify({ enabled: true, lastPrint: 'x' }))
    idb.broken = true
    expect((await tab()).mode).toBe('blocked')
  })

  it('still uses localStorage in a browser that never had IndexedDB', async () => {
    idb.broken = true
    const a = await tab()
    expect(a.mode).toBe('local')
    a.save(plan('one'))
    expect((await tab()).mode).toBe('local')
  })

  it('says when data that was here is gone, but not on a new device', async () => {
    expect((await tab()).bigStore.startProblem).toBeNull()
    const a = await tab()
    a.save(plan('one'))
    await a.flushBigStore()
    idb.disk.clear()
    expect((await tab()).bigStore.startProblem).toBe('missing')
  })

  it('keeps the older data aside when newer data from localStorage replaces it', async () => {
    const a = await tab()
    a.save(plan('one', 'two'))
    await a.flushBigStore()
    localStorage.setItem(DATA, JSON.stringify(plan('three')))
    const b = await tab()
    expect(titles(b.read())).toEqual(['three'])
    expect(b.bigStore.startProblem).toBe('replaced')
    expect(titles(JSON.parse(idb.disk.get(b.REPLACED_COPY_KEY)))).toEqual(['one', 'two'])
  })
})

describe('two tabs', () => {
  const twoTabs = async () => {
    const start = await tab()
    start.save(plan('one'))
    await start.flushBigStore()
    return [await tab(), await tab()]
  }

  it('merges a save with what the other tab saved in the meantime, and hands the result to the app', async () => {
    const [a, b] = await twoTabs()
    const seen = []
    b.onOutsideChange((text) => seen.push(titles(JSON.parse(text))))
    await b.flushBigStore()
    a.save(plan('one', 'from a'))
    await a.flushBigStore()
    b.save(plan('one', 'from b'))
    await b.flushBigStore()
    expect(titles(onDisk())).toEqual(['from a', 'from b', 'one'])
    expect(seen).toEqual([['from a', 'from b', 'one']])
    expect(titles(b.read())).toEqual(['from a', 'from b', 'one'])
  })

  it('keeps both sides through several quick saves', async () => {
    const [a, b] = await twoTabs()
    a.save(plan('one', 'from a'))
    await a.flushBigStore()
    b.save(plan('one', 'b1'))
    b.save(plan('one', 'b1', 'b2'))
    b.save(plan('one', 'b2'))
    await b.flushBigStore()
    expect(titles(onDisk())).toEqual(['b2', 'from a', 'one'])
  })

  it('a delete in one tab stays deleted when the other saves', async () => {
    const [a, b] = await twoTabs()
    a.save(plan())
    await a.flushBigStore()
    b.save(plan('one', 'from b'))
    await b.flushBigStore()
    expect(titles(onDisk())).toEqual(['from b'])
  })

  it('shows the other tab’s change when asked to look', async () => {
    const [a, b] = await twoTabs()
    b.onOutsideChange(() => true)
    a.save(plan('one', 'from a'))
    await a.flushBigStore()
    await b.checkOtherTabs()
    expect(titles(b.read())).toEqual(['from a', 'one'])
  })

  it('never writes over data saved by a newer version of the app', async () => {
    const [a, b] = await twoTabs()
    a.save({ ...plan('one', 'newer'), version: 36 })
    await a.flushBigStore()
    const results = []
    b.onWriteResult((ok) => results.push(ok))
    b.save(plan('old'))
    await b.flushBigStore()
    expect(results).toEqual([false])
    expect(onDisk().version).toBe(36)
    expect(titles(onDisk())).toEqual(['newer', 'one'])
  })
})
