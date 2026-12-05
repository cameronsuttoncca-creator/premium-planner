// True on phone-sized screens (the same width where the phone layout starts).
import { useEffect, useState } from 'react'

export function useNarrowScreen(query = '(max-width: 760px)') {
  const [narrow, setNarrow] = useState(() => window.matchMedia?.(query).matches ?? false)
  useEffect(() => {
    const mq = window.matchMedia?.(query)
    if (!mq) return
    const onChange = () => setNarrow(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [query])
  return narrow
}

/**
 * False on a phone-sized screen. Forms use it for `autoFocus`, so on a phone
 * they open without jumping into the first box (and the keyboard stays away).
 */
export const wideScreen = () => !(window.matchMedia?.('(max-width: 760px)').matches ?? false)
