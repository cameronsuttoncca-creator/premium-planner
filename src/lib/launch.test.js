// Home-screen shortcuts (Step 185). Run with: npm test

import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { takeLaunch } from './launch'

const at = (href) => {
  const win = { location: { href }, history: { state: { ppBack: 2 }, replaceState: (state, _t, to) => ((win.history.state = state), (win.location.href = to)) } }
  return win
}

describe('home-screen shortcuts', () => {
  it('says what to add once, and cleans the address', () => {
    const win = at('https://example.test/planner/?x=1&add=expense')
    expect(takeLaunch(win)).toBe('transaction')
    expect(win.location.href).toBe('https://example.test/planner/?x=1')
    expect(win.history.state).toEqual({ ppBack: 2 })
    expect(takeLaunch(win)).toBe(null)
  })

  it('ignores anything it does not know', () => {
    for (const add of ['', 'constructor', 'delete']) {
      const win = at(`https://example.test/?add=${add}`)
      expect(takeLaunch(win)).toBe(null)
      expect(win.location.href).toBe('https://example.test/')
    }
  })

  it('every shortcut in the manifest opens something', () => {
    const { shortcuts } = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'))
    expect(shortcuts.map((s) => [s.name, takeLaunch(at(new URL(s.url, 'https://example.test/planner/').href))])).toEqual([
      ['Add expense', 'transaction'],
      ['Add task', 'task'],
      ['Add note', 'note'],
    ])
  })
})
