import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The microphone and the listening are pretend here; what's checked is when it's on, and when it's let go.
let mics, workers, permission, wake
const settle = () => new Promise((done) => setTimeout(done, 5))
const open = () => mics.filter((m) => !m.stopped).length

beforeEach(async () => {
  ;[mics, workers, permission] = [[], [], null]
  vi.stubGlobal('navigator', {
    userAgent: 'test',
    mediaDevices: {
      getUserMedia: async () => {
        if (permission) throw Object.assign(new Error('no'), { name: permission })
        const track = { stopped: false, stop: () => (track.stopped = true), addEventListener: (_, tell) => (track.end = tell) }
        mics.push(track)
        return { getTracks: () => [track], getAudioTracks: () => [track] }
      },
    },
  })
  vi.stubGlobal(
    'AudioContext',
    class {
      state = 'running'
      sampleRate = 16000
      audioWorklet = { addModule: async () => {} }
      createMediaStreamSource = () => ({ connect() {}, disconnect() {} })
      suspend = async () => {}
      resume = async () => {}
      close = async () => {}
    },
  )
  vi.stubGlobal('AudioWorkletNode', class {
    port = { postMessage() {} }
    disconnect() {}
  })
  vi.stubGlobal('Worker', class {
    constructor() {
      workers.push(this)
    }
    postMessage(m) {
      if (m.port) setTimeout(() => this.onmessage({ data: 'ready' }), 0)
    }
    terminate() {
      this.gone = true
    }
  })
  vi.resetModules()
  wake = await import('./wake')
})
afterEach(() => vi.unstubAllGlobals())

describe('the microphone for "Hey Jarvis"', () => {
  it('is only on while it’s wanted, and is let go while something else needs it', async () => {
    await settle()
    expect(mics).toHaveLength(0)
    wake.setWake(true)
    await settle()
    expect(open()).toBe(1)
    await wake.restWake(true)
    expect(open()).toBe(0)
    await wake.restWake(false)
    expect(open()).toBe(1)
    wake.setWake(false)
    await settle()
    expect(open()).toBe(0)
    expect(wake.restWake(true)).toBe(null) // nothing to wait for
    wake.restWake(false)
    await settle()
    expect(open()).toBe(0)
  })
  it('never leaves one on when it changes its mind quickly', async () => {
    wake.setWake(true)
    wake.setWake(false)
    await settle()
    expect(open()).toBe(0)
    wake.setWake(true)
    wake.setWake(false)
    wake.setWake(true)
    await settle()
    expect(open()).toBe(1)
    wake.setWake(false)
    await settle()
    expect(open()).toBe(0)
  })
  it('tells the newest one that asked, and nobody once it’s off', async () => {
    const heard = []
    wake.onHeyJarvis(() => heard.push('page'))
    const stop = wake.onHeyJarvis(() => heard.push('window'))
    wake.setWake(true)
    await settle()
    const hey = () => workers.at(-1).onmessage({ data: 'heard' })
    hey()
    stop()
    hey()
    expect(heard).toEqual(['window', 'page'])
    wake.setWake(false)
    hey()
    await settle()
    hey()
    expect(heard).toHaveLength(2)
  })
  it('gives up when it’s blocked or the microphone goes away, and tries again next time', async () => {
    permission = 'NotAllowedError'
    wake.setWake(true)
    await settle()
    expect(open()).toBe(0)
    permission = null
    wake.setWake(false)
    wake.setWake(true)
    await settle()
    expect(open()).toBe(1)
    mics.at(-1).end()
    expect(open()).toBe(0)
    expect(workers.at(-1).gone).toBe(true)
  })
})
