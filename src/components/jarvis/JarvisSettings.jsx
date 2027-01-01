// Settings → JARVIS (Step 268), a tab at a time since Step 292. Everything here is for this device only, but for what
// he remembers.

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
import { AccessRows, ClaudeRows, MemoryRows, Switch } from './JarvisFree'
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
const WAKE_ON = 'On. Say “Hey Jarvis”, wait for the sphere, then ask. The microphone stays on while the planner is open on your screen and unlocked; the JARVIS button shows it. Nothing it hears is recorded or sent.'
const WAKE_OFF = 'Wakes JARVIS when you say it, while the planner is open on your screen and unlocked. This device listens by itself, so nothing is recorded or sent, but the microphone stays on all that time, which uses more battery.'
const APPLE_NOTE = ' On an iPhone or iPad, other sound can be quieter while it listens.'

const WIT_NOTES = {
  proper: 'Polite and to the point, with no jokes.',
  dry: 'A dry remark now and then, and an opinion when you ask for one.',
  cheeky: 'He teases you. He turns serious when something is.',
}
const NUDGE_NOTES = {
  off: 'He waits until he’s asked.',
  show: 'A small card when something matters, like a bill due or an event about to start. Each thing comes up once.',
  aloud: 'A small card when something matters, like a bill due or an event about to start, said out loud from 7 AM to 10 PM. Bills and sleep are said without the details.',
}

/** The tabs (Step 292): a few settings at a time. Access is only there while Claude is. */
const TABS = [
  { id: 'basics', label: 'Basics' },
  { id: 'voice', label: 'Voice' },
  { id: 'listening', label: 'Listening' },
  { id: 'briefings', label: 'Briefings' },
  { id: 'claude', label: 'Claude' },
  { id: 'access', label: 'Access' },
  { id: 'memory', label: 'Memory' },
  { id: 'papers', label: 'Papers' },
]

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
  const [picked, setPicked] = useState(TABS[0].id)
  const tabs = TABS.filter((t) => t.id !== 'access' || p.free)
  const tab = tabs.some((t) => t.id === picked) ? picked : 'claude'
  // What needs a look is marked on its tab, as it can't be seen from the others.
  const look = { claude: p.free && Boolean(status?.talk), voice: !p.mute && draco && Boolean(trouble || status?.voice) }
  return (
    <>
      <div className="itin-tabs jv-tabs" role="tablist" aria-label="JARVIS settings" data-stays>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" id={`jarvis-tab-${t.id}`} aria-selected={tab === t.id} aria-controls="jarvis-tab-panel" onClick={() => setPicked(t.id)}>
            {t.label}
            {look[t.id] && (
              <span className="jv-tab-look" role="img" aria-label="needs a look" title="Needs a look">
                !
              </span>
            )}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="jarvis-tab-panel" aria-labelledby={`jarvis-tab-${tab}`}>
        <SettingsGroup title="JARVIS">
          {tab === 'basics' && (
            <>
              <SettingsRow
                title="JARVIS button"
                testId="jarvis-on"
                note={p.on ? 'On every page. On a computer you can also press J.' : 'JARVIS is hidden on this device.'}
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
            </>
          )}
          {tab === 'voice' && (
            <>
              <SettingsRow
                title="Speak out loud"
                testId="jarvis-speak"
                note={p.mute ? 'Answers are only shown.' : 'Answers are spoken and shown.'}
                control={<Switch on={!p.mute} label="Speak out loud" onChange={(on) => setPrefs({ mute: !on })} />}
              />
              {!p.mute && (
                <SettingsRow
                  title="Voice"
                  testId="jarvis-voice"
                  note={
                    draco
                      ? `Lifelike, and made online: what he says goes through your Cloudflare service. Free for about 20 short answers a day. After that${chosen ? `, ${voiceName(chosen)} takes over` : ' they are only shown'} until midnight UTC.`
                      : !chosen
                        ? 'This browser has no English voice to offer, so answers are only shown.'
                        : isHere(chosen)
                          ? 'This voice is on your device, so nothing it says is sent anywhere.'
                          : 'This voice is made online: your browser sends what he says to its maker (Google for Chrome). One marked “no internet needed” keeps it here.'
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
              {!p.mute && (
                <SettingsRow
                  title="Say money amounts"
                  testId="jarvis-amounts"
                  note={p.amounts ? 'Anyone near you can hear them, and a voice marked “online” sends them out to be turned into sound.' : 'Amounts are shown, and only said when you tap “Say the amounts”.'}
                  control={<Switch on={p.amounts} label="Say money amounts" onChange={(amounts) => setPrefs({ amounts })} />}
                />
              )}
              {p.free && (
                <SettingsRow title="Say “One moment”" testId="jarvis-fill" note="When an answer takes longer than a moment, instead of staying silent." control={<Switch on={p.fill} label="Say “One moment”" onChange={(fill) => setPrefs({ fill })} />} />
              )}
              <SettingsRow title="Sounds" testId="jarvis-sounds" note="Small sounds when it wakes, answers and closes." control={<Switch on={p.sounds} label="Sounds" onChange={(sounds) => setPrefs({ sounds })} />} />
            </>
          )}
          {tab === 'listening' && (
            <>
              <SettingsRow
                title="Microphone"
                testId="jarvis-mic"
                note={
                  !canHear()
                    ? 'This browser can’t turn speech into text. You can type to JARVIS.'
                    : p.ears === 'device'
                      ? 'On. Speech becomes text on this device.'
                      : p.ears === 'online'
                        ? 'On. Your browser sends what you say to its maker to turn it into text.'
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
                  note={p.follow ? 'For a few seconds, when you’ve said something. “That’s all” closes it.' : 'Tap the sphere each time you want to say something.'}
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
            </>
          )}
          {tab === 'briefings' && (
            <>
              <SettingsRow title="Speaks first" testId="jarvis-nudge-row" note={NUDGE_NOTES[p.nudge === 'aloud' && p.mute ? 'show' : p.nudge]}>
                <div className="jv-set-looks">
                  <Pills name="jarvis-nudge" label="Speaks first" options={NUDGES} value={p.nudge} onPick={(nudge) => setPrefs({ nudge })} />
                </div>
              </SettingsRow>
              <SettingsRow title="Briefing and wrap-up" testId="jarvis-parts" note="What he tells you, also when he speaks first. Say “Good morning” or “Wrap up my day”.">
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
                note={p.morning ? 'Tapping your morning summary opens your briefing.' : 'Tapping your morning summary opens Today.'}
                control={<Switch on={p.morning} label="Open from the morning reminder" onChange={(morning) => setPrefs({ morning })} />}
              />
            </>
          )}
          {tab === 'claude' && <ClaudeRows prefs={p} status={status} onSwitch={switchFree} />}
          {tab === 'access' && <AccessRows prefs={p} status={status} calendar={calendar} />}
          {tab === 'memory' && <MemoryRows prefs={p} memory={memory} talks={talks} onForget={onForget} />}
          {tab === 'papers' && <PapersRow on={p.papers} />}
        </SettingsGroup>
      </div>
    </>
  )
}
