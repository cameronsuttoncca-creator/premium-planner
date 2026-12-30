// The small sounds of JARVIS (Step 268), made here from plain tones.

let audio = null

/** [from Hz, to Hz, starts after, lasts, loudness] */
const TONES = {
  wake: [[160, 640, 0, 0.9, 0.05], [320, 1280, 0.12, 0.8, 0.022], [1320, 1320, 0.85, 0.5, 0.03], [1980, 1980, 0.93, 0.5, 0.018]],
  ok: [[880, 880, 0, 0.16, 0.035], [1320, 1320, 0.1, 0.3, 0.03]],
  close: [[900, 140, 0, 0.6, 0.045], [450, 70, 0.05, 0.6, 0.03]],
}

export function playSound(name) {
  try {
    audio ??= new AudioContext()
    audio.resume()
    for (const [from, to, after, lasts, loud] of TONES[name]) {
      const tone = audio.createOscillator()
      const volume = audio.createGain()
      const at = audio.currentTime + after
      tone.frequency.setValueAtTime(from, at)
      tone.frequency.exponentialRampToValueAtTime(to, at + lasts)
      volume.gain.setValueAtTime(0.0001, at)
      volume.gain.exponentialRampToValueAtTime(loud, at + lasts * 0.25)
      volume.gain.exponentialRampToValueAtTime(0.0001, at + lasts)
      tone.connect(volume).connect(audio.destination)
      tone.start(at)
      tone.stop(at + lasts)
    }
  } catch {
    // No sound here; everything is on the screen too.
  }
}
