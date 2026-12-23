// A book's cover (Step 90). The viewer's browser loads it from Open Library: by ISBN when the
// book has one; otherwise (or when that ISBN has no cover) by searching its title and author once,
// only when the cover comes into view. Answers are remembered on this device. A book with no cover
// found shows its first letter on a steady colour.

import { useEffect, useRef, useState } from 'react'
import { coverIdFrom, coverKey, coverSearchUrl, coverTone, idCoverUrl, isbnCoverUrl } from '../lib/books'

const CACHE_KEY = 'premium-planner:covers'
// A book with no cover gets one of the app's soft tones (the same one every time, from its title).
const TONES = ['acc', 'pos', 'vio', 'warn', 'teal', 'ink']
let cache = null

function readCache() {
  if (cache) return cache
  try {
    cache = JSON.parse(localStorage.getItem(CACHE_KEY)) || {}
  } catch {
    cache = {}
  }
  if (!cache || typeof cache !== 'object') cache = {}
  return cache
}

function remember(key, id) {
  readCache()[key] = id
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify(cache))
  } catch {
    // Full or blocked storage: the cover is simply looked up again next time.
  }
}

// At most three searches at a time, and one per book.
const pending = new Map()
const queue = []
let active = 0
function next() {
  while (active < 3 && queue.length) {
    active += 1
    queue.shift()()
  }
}

function lookup(book) {
  const key = coverKey(book)
  const known = readCache()[key]
  if (known !== undefined) return Promise.resolve(known)
  if (pending.has(key)) return pending.get(key)
  const p = new Promise((resolve) => {
    queue.push(async () => {
      try {
        const res = await fetch(coverSearchUrl(book))
        if (!res.ok) return resolve(0)
        const id = coverIdFrom(await res.json())
        remember(key, id)
        resolve(id)
      } catch {
        resolve(0) // offline or blocked: not remembered, so it's tried again later
      } finally {
        active -= 1
        next()
      }
    })
    next()
  })
  pending.set(key, p)
  p.finally(() => pending.delete(key))
  return p
}

/** size: 'small' (a row thumbnail), 'big' (the covers grid) or 'hero' (the book being read). */
export function BookCover({ book, size = 'big' }) {
  const ref = useRef(null)
  const [stage, setStage] = useState(book.isbn ? 'isbn' : 'find') // isbn | find | id | none
  const [id, setId] = useState(0)
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    if (visible) return undefined
    const el = ref.current
    if (!el || typeof IntersectionObserver !== 'function') {
      setVisible(true)
      return undefined
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisible(true)
          io.disconnect()
        }
      },
      { rootMargin: '300px' },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [visible])

  useEffect(() => {
    if (stage !== 'find' || !visible) return undefined
    let live = true
    lookup(book).then((n) => {
      if (!live) return
      if (n) {
        setId(n)
        setStage('id')
      } else setStage('none')
    })
    return () => {
      live = false
    }
  }, [stage, visible, book])

  const src = !visible ? null : stage === 'isbn' ? isbnCoverUrl(book.isbn) : stage === 'id' ? `${idCoverUrl(id)}?default=false` : null
  return (
    <span ref={ref} className={`book-cover is-${size}`} data-testid="book-cover" data-cover={src ? 'picture' : 'letter'}>
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setStage(stage === 'isbn' ? 'find' : 'none')} />
      ) : (
        <span className={`book-cover-letter is-tone-${coverTone(book.title, TONES)}`} aria-hidden="true">
          {[...book.title.trim()][0]?.toUpperCase() ?? '?'}
        </span>
      )}
    </span>
  )
}
