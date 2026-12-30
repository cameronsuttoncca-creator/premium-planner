// Settings → JARVIS (Step 268). Everything here is for this device only.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { canHear } from '../../lib/jarvis/ears'
import { withName } from '../../lib/jarvis/commands'
import { CALLS, COLOURS, PARTS, PITCH, RATE, SPHERES, callName, setPrefs, useJarvisPrefs } from '../../lib/jarvis/prefs'
import { isBritish, isHere, isMan, pickVoice, rankVoices, readVoices, speak, voiceName, watchVoices } from '../../lib/jarvis/voice'
import { SettingsGroup, SettingsRow } from '../SettingsCard'

let known = []
/** The device's voices; the list can arrive a moment after the page. */
function currentVoices() {
  const list = readVoices()
  if (list.length !== known.length || list.some((v, i) => v.voiceURI !== known[i].voiceURI)) known = list
  return known
}

const Switch = ({ on, label, onChange }) => <input type="checkbox" role="switch" className="switch" checked={on} aria-label={label} onChange={() => onChange(!on)} />

function Pills({ name, label, options, value, onPick }) {
  return (
    <div className="look-pills" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.id} className={`look-pill ${value === o.id ? 'is-selected' : ''}`}>
          <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onPick(o.id)} />
          {o.label}
        </label>
      ))}
    </div>
  )
}

const about = (v) => `${isBritish(v) ? (isMan(v) ? 'British man' : 'British') : v.lang.replace('_', '-')} · ${isHere(v) ? 'no internet needed' : 'online'}`

export function JarvisRows({ name = '' }) {
  const p = useJarvisPrefs()
  const voices = rankVoices(useSyncExternalStore(watchVoices, currentVoices))
  const chosen = pickVoice(voices, p.voice)
  const british = voices.filter(isBritish)
  const others = voices.filter((v) => !isBritish(v))
  const [testing, setTesting] = useState(false)
  const said = useRef(null)
  useEffect(() => () => said.current?.stop(), [])
  const test = async () => {
    said.current?.stop()
    if (testing) return setTesting(false)
    const mine = speak(withName(['Good day.', 'Everything is in order, and I am at your service.'], callName(p.call, name)), { voice: chosen, rate: p.rate, pitch: p.pitch })
    said.current = mine
    setTesting(true)
    await mine.done
    if (said.current === mine) setTesting(false)
  }
  const option = (v) => (
    <option key={v.voiceURI} value={v.voiceURI}>
      {voiceName(v)} ({about(v)})
    </option>
  )
  return (
    <SettingsGroup title="JARVIS">
      <SettingsRow
        title="JARVIS button"
        testId="jarvis-on"
        note={p.on ? 'On every page. On a computer you can also press J.' : 'Off. JARVIS is hidden on this device.'}
        control={<Switch on={p.on} label="JARVIS button" onChange={(on) => setPrefs({ on })} />}
      />
      <SettingsRow title="Hologram" testId="jarvis-look">
        <div className="jv-set-looks">
          <Pills name="jarvis-sphere" label="Sphere" options={SPHERES} value={p.sphere} onPick={(sphere) => setPrefs({ sphere })} />
          <Pills name="jarvis-colour" label="Colour" options={COLOURS} value={p.colour} onPick={(colour) => setPrefs({ colour })} />
        </div>
      </SettingsRow>
      <SettingsRow
        title="What it calls you"
        testId="jarvis-call"
        note={p.call === 'By name' && !name ? 'Add your name under Settings → You first.' : null}
        control={
          <select value={p.call} onChange={(e) => setPrefs({ call: e.target.value })} aria-label="What it calls you">
            {CALLS.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        }
      />
      <SettingsRow
        title="Speak out loud"
        testId="jarvis-speak"
        note={p.mute ? 'Off. Answers are only shown.' : 'Answers are spoken and shown.'}
        control={<Switch on={!p.mute} label="Speak out loud" onChange={(on) => setPrefs({ mute: !on })} />}
      />
      {!p.mute && (
        <SettingsRow
          title="Say money amounts"
          testId="jarvis-amounts"
          note={p.amounts ? 'On. Amounts are said out loud, so anyone near you can hear them. A voice marked “online” sends them to your browser’s maker.' : 'Off. Amounts are shown, and only said when you tap “Say the amounts”.'}
          control={<Switch on={p.amounts} label="Say money amounts" onChange={(amounts) => setPrefs({ amounts })} />}
        />
      )}
      {!p.mute && (
        <SettingsRow
          title="Voice"
          testId="jarvis-voice"
          note={
            !chosen
              ? 'This browser has no English voice to offer, so answers are only shown.'
              : isHere(chosen)
                ? 'This voice is on your device, so nothing it says is sent anywhere.'
                : 'This voice is made online: your browser sends the words JARVIS says to the browser’s maker (Google for Chrome). For full privacy, pick one marked “no internet needed”.'
          }
        >
          {chosen && (
            <div className="jv-set-voice">
              <select value={chosen.voiceURI} onChange={(e) => setPrefs({ voice: e.target.value })} aria-label="Voice">
                {british.length > 0 && <optgroup label="British">{british.map(option)}</optgroup>}
                {others.length > 0 && <optgroup label="Other English">{others.map(option)}</optgroup>}
              </select>
              <label>
                Speed {p.rate.toFixed(2)}
                <input type="range" {...RATE} value={p.rate} onChange={(e) => setPrefs({ rate: Number(e.target.value) })} aria-label="Speed" />
              </label>
              <label>
                Depth {p.pitch.toFixed(2)}
                <input type="range" {...PITCH} value={p.pitch} onChange={(e) => setPrefs({ pitch: Number(e.target.value) })} aria-label="Depth" />
              </label>
              <button type="button" className="button button-ghost button-small" onClick={test}>
                {testing ? 'Stop' : 'Test'}
              </button>
            </div>
          )}
        </SettingsRow>
      )}
      <SettingsRow title="Briefing and wrap-up" testId="jarvis-parts" note="What it tells you. Say “Good morning” or “Wrap up my day”.">
        <div className="look-pills jv-set-parts" role="group" aria-label="What it tells you">
          {PARTS.map(({ id, label }) => {
            const on = p.parts.includes(id)
            return (
              <label key={id} className={`look-pill ${on ? 'is-selected' : ''}`}>
                <input type="checkbox" checked={on} onChange={() => setPrefs({ parts: on ? p.parts.filter((x) => x !== id) : [...p.parts, id] })} />
                {label}
              </label>
            )
          })}
        </div>
      </SettingsRow>
      <SettingsRow
        title="Open from the morning reminder"
        testId="jarvis-morning"
        note={p.morning ? 'Tapping your morning summary opens JARVIS with your briefing.' : 'Off. Tapping your morning summary opens Today.'}
        control={<Switch on={p.morning} label="Open from the morning reminder" onChange={(morning) => setPrefs({ morning })} />}
      />
      <SettingsRow title="Sounds" testId="jarvis-sounds" note="Small sounds when it wakes, answers and closes." control={<Switch on={p.sounds} label="Sounds" onChange={(sounds) => setPrefs({ sounds })} />} />
      <SettingsRow
        title="Microphone"
        testId="jarvis-mic"
        note={
          !canHear()
            ? 'This browser can’t turn speech into text. You can type to JARVIS.'
            : p.ears === 'device'
              ? 'On. Speech becomes text on this device. It listens as soon as you wake it, for one thing at a time.'
              : p.ears === 'online'
                ? 'On. Your browser sends what you say to its maker to turn it into text. It listens as soon as you wake it, for one thing at a time.'
                : 'Not on yet. Tap the sphere or the microphone in JARVIS to turn it on.'
        }
        control={
          p.ears && (
            <button type="button" className="button button-ghost button-small" onClick={() => setPrefs({ ears: null })}>
              Turn off
            </button>
          )
        }
      />
    </SettingsGroup>
  )
}
