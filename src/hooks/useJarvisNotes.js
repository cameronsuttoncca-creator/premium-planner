// Once a conversation with JARVIS is over, notes are made of it in the background (Step 285, lib/jarvis/talk.js):
// a little after his window closes, or when the planner opens again if there was no time for it then.

import { useEffect, useRef } from 'react'
import { askClaude, canReach } from '../lib/jarvis/cloud'
import { memoryOf, talksOf } from '../lib/jarvis/memory'
import { allowedBy, getPrefs, useJarvisPrefs } from '../lib/jarvis/prefs'
import { hasNews, makeNotes, markNoted, readTalk, withNotes } from '../lib/jarvis/talk'

const AFTER_MS = 12_000

/** open: his window is. change(fn): see changeForJarvis. */
export function useJarvisNotes({ open, data, change }) {
  const { on, free, learn } = useJarvisPrefs()
  const now = useRef({ data, change })
  useEffect(() => {
    now.current = { data, change }
  })
  const active = on && free && learn && !open
  useEffect(() => {
    if (!active) return undefined
    const stopper = new AbortController()
    const timer = setTimeout(async () => {
      const talk = readTalk()
      if (!hasNews(talk) || !canReach() || navigator.onLine === false) return
      try {
        const notes = await makeNotes(talk, { data: now.current.data, allow: allowedBy(getPrefs()), ask: (q) => askClaude(q, stopper.signal) })
        // It may have been wiped, or switched off, in the meantime.
        if (stopper.signal.aborted || !getPrefs().learn || readTalk().turns.at(-1)?.at !== talk.turns.at(-1).at) return
        const was = now.current.data
        const next = withNotes(was, notes, talk.turns.at(-1).at)
        const added = (of) => of(next).filter((m) => !of(was).some((x) => x.id === m.id))
        const [facts, talks] = [added(memoryOf), added(talksOf)]
        const gone = memoryOf(was).filter((m) => !memoryOf(next).some((x) => x.id === m.id)).map((m) => m.id)
        if (facts.length || talks.length)
          now.current.change((d) => ({
            ...d,
            ...(facts.length ? { jarvisMemory: [...memoryOf(d).filter((m) => !gone.includes(m.id)), ...facts] } : {}),
            ...(talks.length ? { jarvisTalks: [...talksOf(d), ...talks] } : {}),
          }))
        markNoted(talk.turns.at(-1).at, [...facts, ...talks].map((x) => x.id), facts.map((x) => x.id))
      } catch (e) {
        // No way to Claude just now: it's tried again after the next conversation, or when the planner opens.
        if (e?.name !== 'AbortError' && !e?.code) console.error(e)
      }
    }, AFTER_MS)
    return () => {
      clearTimeout(timer)
      stopper.abort()
    }
  }, [active])
}
