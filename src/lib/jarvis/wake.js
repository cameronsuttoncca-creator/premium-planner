// Waking JARVIS by saying "Hey Jarvis" (Step 273). Off until it's turned on in Settings. It can only listen while the
// planner is open and on the screen: a web page gets no microphone in the background.
//
// The listening is done on the device (spotter.js), so nothing is sent anywhere. The microphone is let go whenever
// something else needs it: while JARVIS hears what you say (many devices give it to one listener at a time), and on an
// iPhone or iPad also while it talks, because an open microphone turns the sound down there.

import { useSyncExternalStore } from 'react'
import micUrl from './wakeMic.js?url&no-inline'
import { KEPT } from './wakeKept'

export const canWake = () => Boolean(globalThis.navigator?.mediaDevices?.getUserMedia && globalThis.AudioWorkletNode && globalThis.Worker)
/** iPhone and iPad. (An iPad says it's a Mac.) */
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1)

/**
 * 'off', 'starting' (the first time it's fetching its files), 'tap' (the browser wants the page tapped once first),
 * 'on', 'resting' (the microphone is let go for a moment), 'blocked' (no permission), 'no-mic' or 'failed'.
 */
let state = 'off'
const watchers = new Set()
const become = (next) => {
  if (state === next) return
  state = next
  watchers.forEach((w) => w())
}
const subscribe = (w) => {
  watchers.add(w)
  return () => watchers.delete(w)
}
export const useWakeState = () => useSyncExternalStore(subscribe, () => state)

let wanted = false
let resting = false
let worker = null
let context = null
let mic = null // { stream, source, node }
let ready = false
const listeners = [] // the newest one hears

const wants = () => wanted && !resting

function letGo() {
  worker?.postMessage({ stop: true })
  ready = false
  if (!mic) return
  mic.stream.getTracks().forEach((t) => t.stop())
  mic.source?.disconnect()
  mic.node?.disconnect()
  mic = null
  context?.suspend?.().catch(() => {})
}

function openWorker() {
  if (worker) return
  worker = new Worker(new URL('./wakeWorker.js', import.meta.url), { type: 'module' })
  worker.onmessage = ({ data }) => {
    if (data === 'ready') {
      ready = true
      settle()
    } else if (data === 'heard') {
      if (wants() && mic) listeners.at(-1)?.()
    } else if (data.failed) give('failed')
  }
  worker.onerror = () => give('failed')
}

/** It can't go on. It's tried again the next time the planner is opened or comes back to the screen. */
function give(why) {
  letGo()
  worker?.terminate()
  worker = null
  become(why)
}

const settle = () => mic && become(context.state !== 'running' ? 'tap' : ready ? 'on' : 'starting')

async function openMic() {
  // (Echo cancelling is left off: on phones it turns everything else down, as in a call.)
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: true, channelCount: 1 } })
  const got = { stream }
  mic = got
  stream.getAudioTracks()[0]?.addEventListener('ended', () => mic === got && give('no-mic'))
  if (!wants()) return letGo()
  const attach = async (options) => {
    if (!context) {
      const made = new AudioContext(options)
      await made.audioWorklet.addModule(micUrl)
      made.onstatechange = settle
      context = made
    }
    got.source = context.createMediaStreamSource(stream)
  }
  try {
    await attach({ sampleRate: 16000 })
  } catch {
    // Some browsers only take a microphone at its own speed.
    await context?.close().catch(() => {})
    context = null
    await attach()
  }
  got.node = new AudioWorkletNode(context, 'wake-mic', { numberOfOutputs: 0 })
  const line = new MessageChannel()
  got.node.port.postMessage(line.port1, [line.port1])
  openWorker()
  worker.postMessage({ port: line.port2, rate: context.sampleRate }, [line.port2])
  got.source.connect(got.node)
  // (This waits for a tap when the page hasn't had one.)
  if (context.state !== 'running') await Promise.race([context.resume().catch(() => {}), new Promise((done) => setTimeout(done, 500))])
  settle()
}

// One change at a time: opening a microphone takes a moment, and it may not be wanted any more by then.
let work = Promise.resolve()
const update = () =>
  (work = work.then(async () => {
    if (!wants()) {
      letGo()
      return become(wanted ? 'resting' : 'off')
    }
    if (mic) return
    if (state !== 'on' && state !== 'resting') become('starting')
    try {
      await openMic()
    } catch (e) {
      give(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'blocked' : e?.name === 'NotFoundError' || e?.name === 'NotReadableError' ? 'no-mic' : 'failed')
    }
  }))

/** Should it be listening? Yes only while it's turned on and the planner is on the screen and unlocked. */
export function setWake(on) {
  if (wanted === on) return
  wanted = on
  update()
}

/**
 * Let go of the microphone for a moment, or take it up again. Gives a promise for when that's done, or null when
 * there's nothing to wait for (an iPhone only starts listening to you in the same moment as your tap).
 */
export function restWake(yes) {
  const changed = resting !== yes
  resting = yes
  if (!wanted) return null
  return changed ? update() : work
}

/** Calls back when "Hey Jarvis" is heard; the last one to ask is the one that's called. Returns how to stop. */
export function onHeyJarvis(tell) {
  listeners.push(tell)
  return () => listeners.splice(listeners.indexOf(tell), 1)
}

/** A tap lets the browser start listening, when it was waiting for one. */
export const tapWake = () => state === 'tap' && context?.resume().catch(() => {})

/** Turned off in Settings: forget the files it fetched too. */
export function clearWake() {
  setWake(false)
  work = work.then(() => {
    worker?.terminate()
    worker = null
    context?.close().catch(() => {})
    context = null
    return globalThis.caches?.delete(KEPT).catch(() => {})
  })
  return work
}
