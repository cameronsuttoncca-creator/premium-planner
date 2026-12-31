// Settings → JARVIS (Step 268). Everything here is for this device only.

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { WHY, canReach, readStatus } from '../../lib/jarvis/cloud'
import { speakDraco } from '../../lib/jarvis/draco'
import { canHear } from '../../lib/jarvis/ears'
import { withName } from '../../lib/jarvis/commands'
import { WITS } from '../../lib/jarvis/character'
import { CALLS, COLOURS, DRACO, PARTS, PITCH, RATE, SPHERES, callName, setPrefs, useJarvisPrefs, NUDGES } from '../../lib/jarvis/prefs'
import { allowVoice, isBritish, isHere, isMan, pickVoice, rankVoices, readVoices, speak, voiceName, watchVoices } from '../../lib/jarvis/voice'
import { canWake, clearWake, isApple, useWakeState } from '../../lib/jarvis/wake'
import { SettingsGroup, SettingsRow } from '../SettingsCard'
import { FreeRows, Switch } from './JarvisFree'
import { PapersRow } from './JarvisPapers'
import { Pills } from './Pills'

let known = []
/** The device's voices; the list can arrive a moment after the page. */
function currentVoices() {
  const list = readVoices()
  if (list.length !== known.length || list.some((v, i) => v.voiceURI !== known[i].voiceURI)) known = list
  return known
}

const about = (v) => `${isBritish(v) ? (isMan(v) ? 'British man' : 'British') : v.lang.replace('_', '-')} · ${isHere(v) ? 'no internet needed' : 'online'}`

// What "Hey Jarvis" is doing (Step 273), and before that, what turning it on means.
const WAKE_NOTES = {
  starting: 'Getting ready. The first time, it downloads about 7 MB.',
  tap: 'On. Tap anywhere once, so your browser lets it listen.',
  blocked: 'The microphone is blocked for this page. Allow it in your browser’s site settings, then open the planner again.',
  'no-mic': 'No microphone was found, or something else is using it. It tries again the next time you come back to the planner.',
  failed: 'That didn’t work. Check your internet; it tries again the next time you come back to the planner.',
}
const WAKE_ON = 'On. Say “Hey Jarvis”, wait for the sphere, then ask. The microphone stays on while the planner is open on your screen and unlocked, and a small microphone on the JARVIS button shows it. Nothing it hears is recorded or sent.'
const WAKE_OFF = 'Off. Wakes JARVIS when you say “Hey Jarvis”. It only works while the planner is open on your screen and unlocked, and the microphone stays on all that time, which uses more battery. This device listens for those two words by itself: nothing is recorded or sent.'
const APPLE_NOTE = ' On an iPhone or iPad, other sound can be quieter while it listens.'

const WIT_NOTES = {
  proper: 'Polite and to the point, with no jokes.',
  dry: 'A dry remark now and then, and an opinion when you ask for one. You can also say “be more cheeky” or “be serious”.',
  cheeky: 'He teases you. He turns serious when something is. You can also say “tone it down”.',
}
const BRINGS_UP = 'bills due, two things at once, an event about to start, late tasks, dates, trips, short nights and habits about to lapse. The parts are the same as for the briefing.'
const NUDGE_NOTES = {
  off: 'Off. He waits until he’s asked. “What should I know?” still works.',
  show: `A small card, while the planner is open: ${BRINGS_UP} Each thing comes up once on each device.`,
  aloud: `A small card, said out loud from 7 AM to 10 PM, while the planner is open: ${BRINGS_UP} Bills and sleep are said without the details. Each thing comes up once on each device.`,
}

/** calendar: whether Google Calendar can be read (calendarReach). memory, talks: what JARVIS remembers (memory.js). onForget(ids) takes some of it away. */
export function JarvisRows({ name = '', memory = [], talks = [], calendar = 'no', onForget }) {
  const p = useJarvisPrefs()
  const draco = p.voice === DRACO
  // What's ready in Cloudflare. Only looked up when something here uses it.
  const [status, setStatus] = useState(null)
  const asks = p.free || draco
  useEffect(() => {
    if (!asks) return
    let here = true
    readStatus().then((s) => here && setStatus(s))
    return () => {
      here = false
    }
  }, [asks])
  const [trouble, setTrouble] = useState('')
  const switchFree = async (free) => {
    setPrefs({ free })
    if (!free || p.voice) return
    if (!(await readStatus()).voice) setPrefs({ voice: DRACO }) // unless you picked another one
  }
  const wake = useWakeState()
  const voices = rankVoices(useSyncExternalStore(watchVoices, currentVoices))
  const chosen = pickVoice(voices, p.voice) // with Draco: what takes over when it can't be used
  const british = voices.filter(isBritish)
  const others = voices.filter((v) => !isBritish(v))
  const [testing, setTesting] = useState(false)
  const said = useRef(null)
  useEffect(() => () => said.current?.stop(), [])
  const test = async () => {
    said.current?.stop()
    if (testing) return setTesting(false)
    const lines = withName(['Good day.', 'Everything is in order, and I am at your service.'], callName(p.call, name))
    const device = { voice: chosen, rate: p.rate, pitch: p.pitch }
    setTrouble('')
    if (draco) allowVoice()
    const mine = draco ? speakDraco(lines, { rate: p.rate, device, onTrouble: setTrouble }) : speak(lines, device)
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
      <SettingsRow title="Personality" testId="jarvis-wit" note={WIT_NOTES[p.wit]}>
        <div className="jv-set-looks">
          <Pills name="jarvis-wit" label="Personality" options={WITS} value={p.wit} onPick={(wit) => setPrefs({ wit })} />
        </div>
      </SettingsRow>
      <SettingsRow title="Speaks first" testId="jarvis-nudge-row" note={NUDGE_NOTES[p.nudge === 'aloud' && p.mute ? 'show' : p.nudge]}>
        <div className="jv-set-looks">
          <Pills name="jarvis-nudge" label="Speaks first" options={NUDGES} value={p.nudge} onPick={(nudge) => setPrefs({ nudge })} />
        </div>
      </SettingsRow>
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
            draco
              ? `Lifelike, and made online: the words JARVIS says go through your Cloudflare service to be turned into sound. Free for about 20 short answers a day. After that${chosen ? `, ${voiceName(chosen)} takes over` : ' they are only shown'} until midnight UTC.`
              : !chosen
                ? 'This browser has no English voice to offer, so answers are only shown.'
                : isHere(chosen)
                  ? 'This voice is on your device, so nothing it says is sent anywhere.'
                  : 'This voice is made online: your browser sends the words JARVIS says to the browser’s maker (Google for Chrome). For full privacy, pick one marked “no internet needed”.'
          }
        >
          {(chosen || draco || canReach()) && (
            <div className="jv-set-voice">
              <select value={draco ? DRACO : (chosen?.voiceURI ?? '')} onChange={(e) => setPrefs({ voice: e.target.value })} aria-label="Voice">
                {(draco || canReach()) && (
                  <optgroup label="Lifelike">
                    <option value={DRACO}>Draco (British man · online)</option>
                  </optgroup>
                )}
                {british.length > 0 && <optgroup label="British">{british.map(option)}</optgroup>}
                {others.length > 0 && <optgroup label="Other English">{others.map(option)}</optgroup>}
              </select>
              <label>
                Speed {p.rate.toFixed(2)}
                <input type="range" {...RATE} value={p.rate} onChange={(e) => setPrefs({ rate: Number(e.target.value) })} aria-label="Speed" />
              </label>
              {!draco && (
                <label>
                  Depth {p.pitch.toFixed(2)}
                  <input type="range" {...PITCH} value={p.pitch} onChange={(e) => setPrefs({ pitch: Number(e.target.value) })} aria-label="Depth" />
                </label>
              )}
              <button type="button" className="button button-ghost button-small" onClick={test}>
                {testing ? 'Stop' : 'Test'}
              </button>
              {draco && (trouble || status?.voice) && (
                <small className="is-warn" role="alert">
                  {trouble || (WHY[status.voice] ?? WHY.other)}
                </small>
              )}
            </div>
          )}
        </SettingsRow>
      )}
      <FreeRows prefs={p} status={status} memory={memory} talks={talks} calendar={calendar} onForget={onForget} onSwitch={switchFree} />
      <PapersRow on={p.papers} />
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
              ? 'On. Speech becomes text on this device. It listens as soon as you wake it.'
              : p.ears === 'online'
                ? 'On. Your browser sends what you say to its maker to turn it into text. It listens as soon as you wake it.'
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
      {p.ears && canHear() && (
        <SettingsRow
          title="Keep listening after an answer"
          testId="jarvis-follow"
          note={p.follow ? 'On. When you’ve said something, it listens again after it answers, for a few seconds. “That’s all” closes it.' : 'Off. Tap the sphere each time you want to say something.'}
          control={<Switch on={p.follow} label="Keep listening after an answer" onChange={(follow) => setPrefs({ follow })} />}
        />
      )}
      <SettingsRow
        title="“Hey Jarvis”"
        testId="jarvis-wake"
        note={!canWake() || !canHear() ? 'This browser can’t listen for it. Wake JARVIS with its button.' : p.wake && p.on ? (WAKE_NOTES[wake] ?? WAKE_ON) : `${WAKE_OFF}${isApple() ? APPLE_NOTE : ''}`}
        control={
          canWake() &&
          canHear() && (
            <Switch
              on={p.wake}
              label="Hey Jarvis"
              onChange={(on) => {
                setPrefs({ wake: on })
                if (!on) clearWake()
              }}
            />
          )
        }
      />
    </SettingsGroup>
  )
}
