import { describe, expect, it } from 'vitest'
import { onApple } from './appInstall'

describe('onApple', () => {
  it('knows an iPhone and an iPad, also one that says it is a Mac', () => {
    expect(onApple({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5 })).toBe(true)
    expect(onApple({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true)
  })
  it('leaves out Macs, Android and Windows', () => {
    expect(onApple({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false)
    expect(onApple({ userAgent: 'Mozilla/5.0 (Linux; Android 16; Pixel 9)', platform: 'Linux armv8l', maxTouchPoints: 5 })).toBe(false)
    expect(onApple({ userAgent: 'Mozilla/5.0 (Windows NT 10.0)', platform: 'Win32', maxTouchPoints: 10 })).toBe(false)
    expect(onApple(undefined)).toBe(false)
  })
})
