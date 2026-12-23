// The lock screen, and its row in Settings (Step 206). How it works is in lib/appLock.js.

import { useCallback, useEffect, useRef, useState } from 'react'
import { AWAY_MS, PIN_RE, addFingerprint, canUseFingerprint, checkFingerprint, checkPin, locksNow, markSeen, readLock, removeLock, saveLock, waitLeft } from '../lib/appLock'
import { Modal } from './Modal'

/**
 * Wraps the app. While it's locked the app can't be seen, touched or reached with the keyboard. If it was
 * already open it stays as it was underneath, so half-typed words and syncing aren't lost.
 */
export function AppLock({ children }) {
  const [locked, setLocked] = useState(() => locksNow())
  const [started, setStarted] = useState(!locked) // nothing of the app is drawn before the first unlock

  useEffect(() => {
    if (locked) return undefined
    let timer = null
    const leave = () => {
      if (document.visibilityState !== 'hidden') return
      markSeen()
      clearTimeout(timer)
      if (readLock()) timer = setTimeout(() => setLocked(true), AWAY_MS) // locked before you're back, so nothing shows
    }
    const back = () => {
      if (document.visibilityState === 'hidden') return leave()
      clearTimeout(timer)
      if (locksNow()) setLocked(true)
      else markSeen()
    }
    const gone = () => markSeen()
    markSeen()
    document.addEventListener('visibilitychange', back)
    window.addEventListener('pagehide', gone)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', back)
      window.removeEventListener('pagehide', gone)
    }
  }, [locked])

  const unlock = useCallback(() => {
    markSeen()
    setStarted(true)
    setLocked(false)
  }, [])

  return (
    <>
      {started && (
        <div className="lock-app" inert={locked}>
          {children}
        </div>
      )}
      {locked && <LockScreen onUnlock={unlock} />}
    </>
  )
}

const waitText = (ms) => {
  const s = Math.ceil(ms / 1000)
  return s < 60 ? `${s} seconds` : `${Math.ceil(s / 60)} minutes`
}

function PinInput({ value, onChange, label, autoFocus = false, newPin = false }) {
  return (
    <input
      type="password"
      inputMode="numeric"
      className="lock-pin"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 8))}
      aria-label={label}
      placeholder="••••"
      autoComplete={newPin ? 'new-password' : 'off'}
      autoFocus={autoFocus}
    />
  )
}

function LockScreen({ onUnlock }) {
  const [lock] = useState(readLock)
  const [withPin, setWithPin] = useState(!lock?.credentialId)
  const [pin, setPin] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [help, setHelp] = useState(false)
  const box = useRef(null)
  const asking = useRef(null)

  const ask = useCallback(async () => {
    asking.current?.abort()
    const mine = new AbortController()
    asking.current = mine
    setError(null)
    const ok = await checkFingerprint(lock.credentialId, mine.signal)
    if (mine.signal.aborted) return
    if (ok) onUnlock()
    else setError('That didn’t work. Try again, or use your PIN.')
  }, [lock, onUnlock])

  // Asks once by itself. Some phones only allow it after a tap; then the button is there.
  useEffect(() => {
    if (!lock) return onUnlock() // switched off in another window
    box.current?.focus()
    if (!lock.credentialId) return undefined
    const start = setTimeout(async () => {
      const mine = new AbortController()
      asking.current = mine
      if (await checkFingerprint(lock.credentialId, mine.signal)) onUnlock()
    }, 0)
    return () => {
      clearTimeout(start)
      asking.current?.abort()
    }
  }, [lock, onUnlock])

  // Keys pressed while it's locked never reach the app underneath.
  useEffect(() => {
    const onKey = (e) => {
      if (box.current?.contains(e.target)) return
      e.stopImmediatePropagation()
      e.preventDefault()
      box.current?.focus()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const tryPin = async (e) => {
    e.preventDefault()
    if (busy) return
    if (!PIN_RE.test(pin)) return setError('Your PIN is 4 to 8 numbers.')
    setBusy(true)
    const { ok, wait } = await checkPin(pin)
    setBusy(false)
    if (ok) return onUnlock()
    setPin('')
    setError(wait ? `Too many tries. Wait ${waitText(wait)}.` : 'That’s not the PIN.')
  }

  return (
    <div className="lock-screen" role="dialog" aria-modal="true" aria-label="Premium Planner is locked" ref={box} tabIndex={-1} onKeyDown={(e) => e.stopPropagation()} data-testid="lock-screen">
      <div className="lock-top">
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <rect x="4.5" y="10.5" width="15" height="10" rx="2.5" />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3M12 14.5v2" />
        </svg>
        <h1>Premium Planner</h1>
      </div>
      <p className="lock-error" role="alert">
        {error}
      </p>
      {withPin ? (
        <form className="lock-form" onSubmit={tryPin}>
          <PinInput value={pin} onChange={setPin} label="PIN" autoFocus />
          <button type="submit" className="lock-main" disabled={busy}>
            {busy ? 'Checking…' : 'Unlock'}
          </button>
          {lock?.credentialId && (
            <button
              type="button"
              className="lock-other"
              onClick={() => {
                setWithPin(false)
                ask()
              }}
            >
              Use fingerprint instead
            </button>
          )}
        </form>
      ) : (
        <div className="lock-form">
          <button type="button" className="lock-main" onClick={ask}>
            Unlock with fingerprint
          </button>
          <button
            type="button"
            className="lock-other"
            onClick={() => {
              asking.current?.abort()
              setError(null)
              setWithPin(true)
            }}
          >
            Use PIN instead
          </button>
        </div>
      )}
      <button type="button" className="lock-help" onClick={() => setHelp((h) => !h)} aria-expanded={help}>
        Can’t get in?
      </button>
      {help && (
        <p className="lock-help-text">
          {lock?.credentialId ? 'In the fingerprint prompt you can also use your phone’s own screen lock. ' : ''}
          If you’ve forgotten the PIN too, clearing this site’s data in your browser removes the lock, and the copy of your planner on this phone with it. Everything you’ve synced or backed up can
          be put back; anything only on this phone is lost.
        </p>
      )}
    </div>
  )
}

/** Settings: switch the lock on or off for this device. */
export function LockSetting({ row, onMessage }) {
  const SettingRow = row
  const [lock, setLock] = useState(readLock)
  const [able, setAble] = useState(null) // null while asking the device
  const [panel, setPanel] = useState(null) // 'on' | 'off'
  useEffect(() => {
    let live = true
    canUseFingerprint().then((yes) => live && setAble(yes))
    return () => {
      live = false
    }
  }, [])
  const done = (text) => {
    setLock(readLock())
    setPanel(null)
    onMessage({ tone: 'success', text })
  }
  return (
    <>
      <SettingRow
        title="Fingerprint lock"
        testId="lock-row"
        note={
          lock
            ? 'On. Asks when you open the app, and after 5 minutes away. This device only.'
            : able === false
              ? 'This device or browser can’t check a fingerprint for the app, or no screen lock is set up on it.'
              : 'Asks for your fingerprint, face or a PIN before showing the app. This device only.'
        }
        control={
          lock ? (
            <button type="button" className="button button-ghost button-small" onClick={() => setPanel('off')}>
              Turn off…
            </button>
          ) : (
            able && (
              <button type="button" className="button button-primary button-small" onClick={() => setPanel('on')}>
                Turn on…
              </button>
            )
          )
        }
      />
      {panel === 'on' && <TurnOn onClose={() => setPanel(null)} onDone={() => done('Fingerprint lock is on for this device.')} />}
      {panel === 'off' && <TurnOff lock={lock} onClose={() => setPanel(null)} onDone={() => done('Fingerprint lock is off.')} />}
    </>
  )
}

function TurnOn({ onClose, onDone }) {
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)
  const save = async (e) => {
    e.preventDefault()
    if (busy) return
    if (!PIN_RE.test(pin)) return setError('Choose a PIN of 4 to 8 numbers.')
    if (pin !== again) return setError('The two PINs aren’t the same.')
    setBusy(true)
    setError(null)
    try {
      const id = await addFingerprint()
      await saveLock(pin, id)
      markSeen()
      onDone()
    } catch {
      setError('The fingerprint wasn’t added, so the lock is still off. Try again.')
      setBusy(false)
    }
  }
  return (
    <Modal title="Turn on fingerprint lock" onClose={onClose}>
      <form className="lock-setup" onSubmit={save}>
        <p className="modal-message">Choose a PIN first. It’s your way in when the fingerprint doesn’t work.</p>
        <label>
          <span>PIN, 4 to 8 numbers</span>
          <PinInput value={pin} onChange={setPin} label="New PIN" newPin autoFocus />
        </label>
        <label>
          <span>The same PIN again</span>
          <PinInput value={again} onChange={setAgain} label="New PIN again" newPin />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <p className="lock-fine">The lock keeps out someone holding your phone. It doesn’t encrypt what’s stored on it.</p>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={busy}>
            {busy ? 'Waiting…' : 'Add fingerprint'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function TurnOff({ lock, onClose, onDone }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState(null)
  const off = () => {
    removeLock()
    onDone()
  }
  const byPin = async (e) => {
    e.preventDefault()
    const { ok, wait } = await checkPin(pin)
    if (ok) return off()
    setPin('')
    setError(wait || waitLeft(readLock(), Date.now()) ? `Too many tries. Wait ${waitText(wait)}.` : 'That’s not the PIN.')
  }
  return (
    <Modal title="Turn off fingerprint lock" onClose={onClose}>
      <form className="lock-setup" onSubmit={byPin}>
        <label>
          <span>Your PIN</span>
          <PinInput value={pin} onChange={setPin} label="Your PIN" autoFocus />
        </label>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {lock?.credentialId && (
            <button type="button" className="button button-ghost" onClick={async () => ((await checkFingerprint(lock.credentialId)) ? off() : setError('That didn’t work. Use your PIN.'))}>
              Use fingerprint
            </button>
          )}
          <button type="submit" className="button button-primary">
            Turn off
          </button>
        </div>
      </form>
    </Modal>
  )
}
