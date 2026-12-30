// The glowing button that wakes JARVIS (Step 268): in the computer's sidebar, at the foot of the Heirloom,
// and over the bottom bar on a phone.

import { useJarvisPrefs } from '../../lib/jarvis/prefs'
import { allowVoice } from '../../lib/jarvis/voice'

export function MicIcon({ size = 20 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="3" width="6" height="11" rx="3" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3" />
    </svg>
  )
}

/** kind: 'side' (sidebar), 'book' or 'float' (phone). */
export function JarvisButton({ kind, onOpen, open = false }) {
  const { on, colour, mute } = useJarvisPrefs()
  if (!on) return null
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
      aria-label="Wake JARVIS"
      title={kind === 'float' ? undefined : 'Wake JARVIS (or press J)'}
    >
      <i aria-hidden="true" />
      {kind !== 'float' && <span>JARVIS</span>}
      {kind === 'side' && (
        <kbd className="search-key" aria-hidden="true">
          J
        </kbd>
      )}
    </button>
  )
}
