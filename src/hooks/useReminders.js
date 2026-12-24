// Keeps the reminder service's list up to date (Step 208). The list is one for all your devices: a change
// made on the computer reaches the phone's reminders without opening the phone.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { JUST_NOW_MS, newReminders, lockAll, lockNote, planReminders } from '../lib/reminders'
import { askService, canRemind, dropAddress, forgetDevice, keepDevice, keepKey, phoneAddress, readDevice } from '../lib/reminderPhone'

const WAIT_MS = 8000 // a pause in typing before the list goes out
const RETRY_MS = 5 * 60_000

/** `synced`: this device's data is known to be current (synced, or sync isn't used). */
export function useReminders(data, now, google, { syncOn, synced }, onUpdateSettings) {
  const prefs = data.settings.reminders
  const { pass, scopes } = google.auth
  const [device, setDevice] = useState(readDevice)
  const [able] = useState(() => canRemind())
  const [problem, setProblem] = useState(null)
  const [retry, setRetry] = useState(0)
  const sent = useRef(null) // what this window last handed over: { to, list }
  const failedAt = useRef(0)

  // Any device hands the list over once its data is current. Without sync, only the phone itself does.
  const mayTell = Boolean(prefs && pass && (syncOn ? synced : device))
  const list = useMemo(() => (mayTell ? planReminders(data, prefs, now) : null), [mayTell, data, prefs, now])

  const tell = useCallback(async (items, key, id) => {
    const body = { items: await lockAll(items, key), pass }
    if (!id) return askService('/reminders', body)
    const phone = await phoneAddress(id)
    let answer = await askService('/reminders', phone ? { ...body, phone } : body)
    // The browser dropped the address, or the service has a new key: get a fresh address.
    const renewed = answer.key && (await phoneAddress(id, answer.key))
    if (renewed && renewed.endpoint !== phone?.endpoint) answer = await askService('/reminders', { ...body, phone: renewed })
    return answer
  }, [pass])

  useEffect(() => {
    if (!list) return
    const to = `${prefs.key} ${device}`
    // An item that left the list because its time has passed isn't news; one you finished is.
    const left = sent.current?.list.filter((i) => i.at > now.getTime() - JUST_NOW_MS)
    if (sent.current?.to === to && JSON.stringify(left) === JSON.stringify(list)) return
    if (Date.now() - failedAt.current < RETRY_MS) return
    const timer = setTimeout(async () => {
      try {
        if (device) await keepKey(prefs.key)
        await tell(list, prefs.key, device)
        sent.current = { to, list }
        setProblem(null)
      } catch (e) {
        if (device) setProblem(e.message)
        failedAt.current = Date.now()
        setTimeout(() => setRetry((n) => n + 1), RETRY_MS)
      }
    }, WAIT_MS)
    return () => clearTimeout(timer)
  }, [list, now, prefs, device, tell, retry])

  // Signed out of Google on purpose: this device stops getting them.
  const signedOut = !pass && !scopes.length
  useEffect(() => {
    if (!device || !signedOut) return
    dropAddress().catch(() => {})
    keepKey(null).catch(() => {})
    forgetDevice()
    setDevice(null)
  }, [device, signedOut])

  /** Must be started by a tap: the phone asks for permission. */
  const turnOn = async (hide) => {
    if ((await Notification.requestPermission()) !== 'granted') throw new Error('Notifications are blocked for this app. Allow them in your phone’s settings for the app, then try again.')
    const { key } = await askService('/reminders/key', { pass })
    const id = readDevice() ?? crypto.randomUUID()
    const phone = await phoneAddress(id, key)
    const choices = prefs ?? newReminders(hide)
    await keepKey(choices.key)
    await askService('/reminders', { pass, phone, items: await lockAll(planReminders(data, choices, new Date()), choices.key) })
    keepDevice(id)
    if (!prefs) onUpdateSettings({ reminders: choices })
    setDevice(id)
    setProblem(null)
  }

  const turnOff = async () => {
    await dropAddress() // enough by itself: nothing can reach this phone after it
    await keepKey(null).catch(() => {})
    forgetDevice()
    setDevice(null)
    if (pass) await askService('/reminders/off', { pass, id: device }).catch(() => {})
  }

  /** For a lost phone: the service forgets every device, then this one signs up again. */
  const stopOthers = async () => {
    await askService('/reminders/off', { pass, all: true })
    if (device) await tell(planReminders(data, prefs, new Date()), prefs.key, device)
  }

  /** Sends one now. Says whether the timer that sends the rest is running. */
  const test = async () => {
    const note = prefs.hide ? { title: 'Premium Planner', body: 'You have a reminder.' } : { title: 'Reminders work', body: 'This is what they look like.' }
    await keepKey(prefs.key)
    const { key } = await askService('/reminders/key', { pass })
    const { timer } = await askService('/reminders/test', { pass, phone: await phoneAddress(device, key), text: await lockNote({ ...note, tag: 'test' }, prefs.key) })
    return timer
  }

  return { able, canStay: Boolean(pass), on: Boolean(device && prefs), prefs, problem, appMoney: data.settings.moneySource === 'app', turnOn, turnOff, stopOthers, test, change: (changes) => onUpdateSettings({ reminders: { ...prefs, ...changes } }) }
}
