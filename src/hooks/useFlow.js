import { useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'

/** One list over the two pages: how many of its `rows` lie on the left one. The book says so once it has measured them. */
const shares = {}
export function useFlow(name, rows) {
  const [share, setShare] = useState(() => shares[name] ?? Math.ceil(rows.length / 2))
  const left = useRef(null)
  const any = rows.length > 0
  useLayoutEffect(() => {
    const el = left.current
    // (Before it is drawn, but not while React is still putting this page up.)
    const onFlow = (e) => {
      e.preventDefault() // heard
      queueMicrotask(() => flushSync(() => setShare((shares[name] = e.detail))))
    }
    el?.addEventListener('book:flow', onFlow)
    el?.dispatchEvent(new CustomEvent('book:back', { bubbles: true })) // it may have been measured already
    return () => el?.removeEventListener('book:flow', onFlow)
  }, [name, any])
  return [left, rows.slice(0, Math.max(share, 1)), rows.slice(Math.max(share, 1))]
}
