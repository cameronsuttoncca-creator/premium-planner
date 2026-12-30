// The glowing button that wakes JARVIS (Step 268): in the computer's sidebar, at the foot of the Heirloom,
// and over the bottom bar on a phone.

import { useJarvisPrefs } from '../../lib/jarvis/prefs'
import { allowVoice } from '../../lib/jarvis/voice'
import { useWakeState } from '../../lib/jarvis/wake'

export function MicIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </svg>
  )
}

/** "Hey Jarvis" is listening, where the button isn't: the closed book, and the phone's search (Step 273). */
export function WakeSign({ closed = false }) {
  const wake = useWakeState()
  const { colour } = useJarvisPrefs()
  if (wake !== 'on') return null
  return (
    <p className={`jv-sign is-${colour} ${closed ? 'is-closed' : ''}`}>
      <MicIcon size={14} /> Listening for “Hey Jarvis”
    </p>
  )
}

/** kind: 'side' (sidebar), 'book' or 'float' (phone). */
export function JarvisButton({ kind, onOpen, open = false }) {
  const { on, colour, mute } = useJarvisPrefs()
  const wake = useWakeState()
  if (!on) return null
  // Step 273: the microphone is on, so it says so.
  const sign = wake === 'on' ? 'listening for “Hey Jarvis”' : wake === 'tap' ? 'tap the page once to turn on “Hey Jarvis”' : ''
  return (
    <button
      type="button"
      className={`jv-open is-${kind} is-${colour}`}
      onClick={() => {
        if (!mute) allowVoice()
        onOpen()
      }}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-label={`Wake JARVIS${sign ? ` (${sign})` : ''}`}
      title={kind === 'float' ? undefined : `Wake JARVIS (or press J)${sign ? `: ${sign}` : ''}`}
      data-wake={wake}
    >
      <i aria-hidden="true" />
      {kind !== 'float' && <span>JARVIS</span>}
      {sign && (
        <span className={`jv-hears ${wake === 'on' ? '' : 'is-waiting'}`} aria-hidden="true">
          <MicIcon size={13} />
        </span>
      )}
      {kind === 'side' && (
        <kbd className="search-key" aria-hidden="true">
          J
        </kbd>
      )}
    </button>
  )
}
