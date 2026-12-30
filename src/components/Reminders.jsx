// Settings → You → Reminders (Step 208): a morning summary and a nudge before timed tasks, sent while
// the app is closed.

import { useState } from 'react'
import { readLock } from '../lib/appLock'
import { MINUTES_BEFORE } from '../lib/reminders'
import { SettingsRow } from './SettingsCard'

function Switch({ on, label, onChange }) {
  return <input type="checkbox" role="switch" className="switch" checked={on} aria-label={label} onChange={(e) => onChange(e.target.checked)} />
}

export function ReminderSetting({ reminders, onMessage }) {
  const { able, canStay, on, prefs, problem, appMoney, turnOn, turnOff, stopOthers, test, change } = reminders
  const [busy, setBusy] = useState(false)
  const run = (work) => async () => {
    if (busy) return
    setBusy(true)
    try {
      onMessage(await work())
    } catch (e) {
      onMessage({ tone: 'danger', text: e.message })
    }
    setBusy(false)
  }
  const start = run(async () => {
    await turnOn(Boolean(readLock()))
    return { tone: 'success', text: 'Reminders are on for this device. Send a test to see one.' }
  })
  const stop = run(async () => {
    await turnOff()
    return { tone: 'success', text: 'Reminders are off for this device.' }
  })
  const others = run(async () => {
    await stopOthers()
    return { tone: 'success', text: 'Reminders are stopped on your other devices. Any you still use start again when you open the app there.' }
  })
  const tryOne = run(async () =>
    (await test())
      ? { tone: 'success', text: 'Sent. It should show in a few seconds.' }
      : { tone: 'warning', text: 'Sent. But the timer in Cloudflare isn’t running yet, so nothing else will come (service/SETUP.md, Reminders).' },
  )
  const note = !able
    ? 'This browser can’t show reminders while the app is closed.'
    : on
      ? 'On for this device. They come even when the app is closed.'
      : canStay
        ? 'A summary each morning and a nudge before timed tasks, even when the app is closed.'
        : 'Sign in to Google first, under Devices & sync.'
  return (
    <SettingsRow
      title="Reminders"
      testId="reminders-row"
      note={note}
      control={
        on ? (
          <button type="button" className="button button-ghost button-small" onClick={stop} disabled={busy}>
            Turn off
          </button>
        ) : (
          able &&
          canStay && (
            <button type="button" className="button button-primary button-small" onClick={start} disabled={busy}>
              {busy ? 'Waiting…' : 'Turn on…'}
            </button>
          )
        )
      }
    >
      {on && (
        <ul className="remind-list">
          <li>
            <span>
              <b>Morning summary</b>
              <small>Tasks, bills and dates. Quiet on days with nothing on.</small>
            </span>
            {prefs.morning && <input type="time" value={prefs.morningAt} onChange={(e) => e.target.value && change({ morningAt: e.target.value })} aria-label="Morning summary time" />}
            <Switch on={prefs.morning} label="Morning summary" onChange={(morning) => change({ morning })} />
          </li>
          {appMoney && prefs.morning && (
            <li>
              <span>
                <b>Balances</b>
                <small>In the morning summary when they’re over 30 days old, then weekly until you update them.</small>
              </span>
              <Switch on={prefs.balances} label="Balances" onChange={(balances) => change({ balances })} />
            </li>
          )}
          <li>
            <span>
              <b>Timed tasks</b>
              <small>{MINUTES_BEFORE} minutes before each one.</small>
            </span>
            <Switch on={prefs.tasks} label="Timed tasks" onChange={(tasks) => change({ tasks })} />
          </li>
          <li>
            <span>
              <b>A word from JARVIS</b>
              <small>At 7 PM, only when tomorrow has a bill due, two things at once or an early start.</small>
            </span>
            <Switch on={prefs.evening} label="A word from JARVIS" onChange={(evening) => change({ evening })} />
          </li>
          <li>
            <span>
              <b>Hide the details</b>
              <small>Only says you have a reminder, since notifications can show on a locked phone.</small>
            </span>
            <Switch on={prefs.hide} label="Hide the details" onChange={(hide) => change({ hide })} />
          </li>
          <li>
            <span>
              {problem ? (
                <small className="is-warn" role="alert">
                  Not up to date: {problem}
                </small>
              ) : (
                <small>These choices are for all your devices.</small>
              )}
            </span>
            <button type="button" className="button button-ghost button-small" onClick={tryOne} disabled={busy}>
              Send a test
            </button>
          </li>
        </ul>
      )}
      {prefs && canStay && (
        <div className="remind-lost">
          <small>
            Lost a device? First <a href="https://myaccount.google.com/connections" target="_blank" rel="noopener noreferrer">remove the planner’s access at Google</a> and sign in again here. Then stop its reminders.
          </small>
          <button type="button" className="button button-ghost button-small" onClick={others} disabled={busy}>
            Stop on other devices
          </button>
        </div>
      )}
    </SettingsRow>
  )
}
