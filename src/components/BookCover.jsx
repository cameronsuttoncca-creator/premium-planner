// A book's cover (Step 90, reworked in Step 231). A picture you chose yourself comes first. Otherwise the
// viewer's browser looks the book up at Open Library, once, when the cover comes into view: by ISBN, then by
// that ISBN's picture, then by title and author. Answers are remembered on this device. A book with no
// cover found shows its first letter on a steady colour, and is looked up again two weeks later.

import { useEffect, useRef, useState } from 'react'
import { coverIdFrom, coverKey, coverSearchUrls, coverTone, idCoverUrl, isbnCoverUrl, isbnSearchUrl, rememberedCover } from '../lib/books'

const CACHE_KEY = 'premium-planner:covers'
const TONES = ['#14213d', '#3b4d75', '#86672f', '#2f6b4f', '#8a4b3c', '#55678f', '#a07a3f', '#4f6b5f']
const dayNumber = () => Math.floor(Date.now() / 86_400_000)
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

/** Try each address in turn. The first cover id found is remembered, and so is "none", if every answer came through. */
function lookup(key, urls, last) {
  if (pending.has(key)) return pending.get(key)
  const p = new Promise((resolve) => {
    queue.push(async () => {
      let id = 0
      try {
        for (const url of urls) {
          const res = await fetch(url)
          if (!res.ok) throw new Error(`cover search ${res.status}`)
          id = coverIdFrom(await res.json())
          if (id) break
        }
        if (id || last) remember(key.slice(2), id || -dayNumber())
      } catch {
        // Offline, blocked or busy: not remembered, so it's tried again next time.
      } finally {
        active -= 1
        resolve(id)
        next()
      }
    })
    next()
  })
  pending.set(key, p)
  p.finally(() => pending.delete(key))
  return p
}

/** size: 'small' (a row thumbnail) or 'big' (the covers grid). */
export function BookCover({ book, size = 'big' }) {
  const ref = useRef(null)
  const key = coverKey(book)
  const known = rememberedCover(readCache()[key], dayNumber())
  const [stage, setStage] = useState(book.cover ? 'own' : known ? 'id' : known === 0 ? 'none' : book.isbn ? 'ask' : 'find') // own | ask (by ISBN) | isbn (its picture) | find (by title) | id | none
  const [id, setId] = useState(known || 0)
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
    if ((stage !== 'ask' && stage !== 'find') || !visible) return undefined
    let live = true
    const byIsbn = stage === 'ask'
    lookup(`${byIsbn ? 'a' : 'f'}:${key}`, byIsbn ? [isbnSearchUrl(book.isbn)] : coverSearchUrls(book), !byIsbn).then((n) => {
      if (!live) return
      if (n) setId(n)
      setStage(n ? 'id' : byIsbn ? 'isbn' : 'none')
    })
    return () => {
      live = false
    }
  }, [stage, visible, book, key])

  const src = stage === 'own' ? book.cover : !visible ? null : stage === 'isbn' ? isbnCoverUrl(book.isbn) : stage === 'id' ? `${idCoverUrl(id)}?default=false` : null
  return (
    <span ref={ref} className={`book-cover is-${size}`} data-testid="book-cover" data-cover={src ? 'picture' : 'letter'}>
      {src ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setStage(stage === 'isbn' ? 'find' : 'none')} />
      ) : (
        <span className="book-cover-letter" style={{ background: coverTone(book.title, TONES) }} aria-hidden="true">
          {[...book.title.trim()][0]?.toUpperCase() ?? '?'}
        </span>
      )}
    </span>
  )
}
