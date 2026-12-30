// Shorter pauses in the Draco voice (Step 275). Every sound file comes with silence at both ends, and the voice
// likes to stop for a while at commas and full stops. That is heard as hesitating, so it's cut down here before playing.

const HERTZ = 24000 // what the voice is made in
const LOOK = 0.01 // seconds looked at in one go
const QUIET = 0.015 // of the loudest: softer than this is a pause
const LONGEST = 0.26 // a pause within the words
const BEFORE = 0.02
const AFTER = 0.14 // a breath before the next sound

/** The parts to keep, [[from, to]] in samples. Empty when nothing is heard in it at all. */
export function partsToKeep(samples, hertz = HERTZ) {
  const step = Math.round(hertz * LOOK)
  const loud = []
  let most = 0
  for (let i = 0; i < samples.length; i += step) {
    let top = 0
    for (let k = i; k < Math.min(i + step, samples.length); k++) top = Math.max(top, Math.abs(samples[k]))
    loud.push(top)
    most = Math.max(most, top)
  }
  const heard = loud.map((l) => l > most * QUIET)
  const [first, last] = [heard.indexOf(true), heard.lastIndexOf(true)]
  if (first < 0) return []
  const within = (n) => Math.min(Math.max(Math.round(n), 0), samples.length)
  const half = (hertz * LONGEST) / 2
  const parts = []
  let from = within(first * step - hertz * BEFORE)
  for (let i = first; i <= last; i++) {
    if (heard[i]) continue
    let end = i
    while (!heard[end]) end++
    if ((end - i) * step > half * 2) {
      parts.push([from, within(i * step + half)])
      from = within(end * step - half)
    }
    i = end
  }
  return [...parts, [from, within((last + 1) * step + hertz * AFTER)]]
}

/** Those parts of it as one sound file (WAV). */
export function soundFile(samples, parts, hertz = HERTZ) {
  const count = parts.reduce((n, [a, b]) => n + b - a, 0)
  const view = new DataView(new ArrayBuffer(44 + count * 2))
  const word = (at, s) => [...s].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)))
  word(0, 'RIFF')
  view.setUint32(4, 36 + count * 2, true)
  word(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, hertz, true)
  view.setUint32(28, hertz * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  word(36, 'data')
  view.setUint32(40, count * 2, true)
  let at = 44
  for (const [a, b] of parts) for (let i = a; i < b; i++, at += 2) view.setInt16(at, Math.max(-1, Math.min(1, samples[i])) * 32767, true)
  return new Blob([view], { type: 'audio/wav' })
}

/** A sound with its pauses cut down. The sound as it was, when this browser can't look into it. */
export async function shortenPauses(sound) {
  try {
    const heard = await new OfflineAudioContext(1, 1, HERTZ).decodeAudioData(await sound.arrayBuffer())
    const samples = heard.getChannelData(0)
    const parts = partsToKeep(samples, heard.sampleRate)
    return parts.length ? soundFile(samples, parts, heard.sampleRate) : sound
  } catch {
    return sound
  }
}
