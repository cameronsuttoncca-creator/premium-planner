import { describe, expect, it } from 'vitest'
import { inParts } from './draco'
import { partsToKeep, shortenPauses, soundFile } from './pauses'

const HZ = 1000
/** [[seconds, loudness]] as sound. */
const sound = (...parts) => Float32Array.from(parts.flatMap(([s, loud]) => Array.from({ length: s * HZ }, (_, i) => (i % 2 ? loud : -loud))))
const seconds = (parts) => parts.reduce((n, [a, b]) => n + b - a, 0) / HZ

describe('the Draco voice without its long pauses', () => {
  it('cuts the silence at both ends and shortens a long pause, but keeps every word', () => {
    const said = sound([0.4, 0.001], [1, 0.5], [0.9, 0.002], [1, 0.4], [0.6, 0])
    const parts = partsToKeep(said, HZ)
    expect(seconds(parts)).toBeCloseTo(0.02 + 1 + 0.26 + 1 + 0.14, 1)
    for (const i of [400, 1399, 2300, 3299]) expect(parts.some(([a, b]) => a <= i && i < b)).toBe(true)
  })
  it('leaves short pauses and quiet words alone', () => {
    const parts = partsToKeep(sound([1, 0.5], [0.2, 0], [0.5, 0.05], [1, 0.5]), HZ)
    expect(parts).toEqual([[0, 2700]])
  })
  it('gives back the sound as it was when there is nothing in it, or it can’t be looked into', async () => {
    expect(partsToKeep(sound([1, 0]), HZ)).toEqual([])
    const blob = new Blob(['?'])
    expect(await shortenPauses(blob)).toBe(blob)
  })
  it('writes a sound file', async () => {
    const file = soundFile(sound([0.1, 0.5]), [[0, 10], [50, 60]], HZ)
    const view = new DataView(await file.arrayBuffer())
    expect(view.byteLength).toBe(44 + 40)
    expect(view.getUint32(24, true)).toBe(HZ)
    expect(view.getInt16(46, true)).toBe(16383)
  })
  it('makes the first sentence alone and the rest together, so it doesn’t stop between them', () => {
    expect(inParts(['Your week is rather full on Tuesday and Thursday.', 'Friday is free.', 'Shall I move the dentist?'])).toEqual([['Your week is rather full on Tuesday and Thursday.'], ['Friday is free.', 'Shall I move the dentist?']])
    expect(inParts(['Very good, Sir.', 'The plants are now down for tomorrow.', 'Anything else?'])).toEqual([['Very good, Sir.', 'The plants are now down for tomorrow.'], ['Anything else?']])
    expect(inParts([])).toEqual([])
    const long = Array.from({ length: 30 }, () => 'This is a sentence of about fifty letters, or so.')
    expect(inParts(long).flat()).toEqual(long)
    expect(Math.max(...inParts(long).map((p) => p.join(' ').length))).toBeLessThan(700)
  })
})
