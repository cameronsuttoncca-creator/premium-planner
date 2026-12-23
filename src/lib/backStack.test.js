// The phone's Back button (Step 181). Run with: npm test

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createBackStack, nextTrail } from './backStack'

/** A pretend browser: a list of history steps, and Back. */
function pretend(steps = [null], index = steps.length - 1) {
  let onPop = () => {}
  const win = {
    left: false,
    steps,
    history: {
      scrollRestoration: 'auto',
      get state() {
        return steps[index]
      },
      pushState(state) {
        steps.splice(++index, Infinity, state)
        if (steps.length > 50) index -= steps.splice(0, steps.length - 50).length // like a real browser
      },
      go(n) {
        setTimeout(() => {
          if (index + n < 0 && n < -1) return // further than it remembers: nothing happens
          if (index + n < 0) return void (win.left = true)
          index = Math.min(steps.length - 1, index + n)
          onPop()
        }, 5)
      },
    },
    setTimeout: (f, ms) => setTimeout(f, ms),
    clearTimeout: (t) => clearTimeout(t),
    addEventListener: (_, f) => (onPop = f),
    at: () => index,
  }
  return win
}

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())
const settle = () => vi.advanceTimersByTime(2000)

describe('the Back button', () => {
  const setup = (win = pretend()) => {
    const stack = createBackStack(win)
    const log = []
    const open = (name, isPage) => {
      const gone = stack.add(() => {
        log.push(name)
        gone()
      }, isPage)
      return gone
    }
    const back = () => {
      win.history.go(-1)
      settle()
    }
    return { win, stack, log, open, back }
  }

  it('undoes the newest thing first, pop-ups before pages, then leaves the app', () => {
    const { win, log, open, back } = setup()
    open('note') // a level inside a page can be added just before the page itself
    open('page', true)
    settle()
    expect(win.at()).toBe(2)
    back()
    back()
    expect(log).toEqual(['note', 'page'])
    expect(win.left).toBe(false)
    back()
    expect(win.left).toBe(true)
  })

  it('keeps working after more places than a browser remembers, and after a reload then (Step 207)', () => {
    const { win, log, open, back } = setup()
    for (let i = 1; i <= 70; i++) {
      open(`page ${i}`, true)
      settle()
    }
    back()
    back()
    expect(log).toEqual(['page 70', 'page 69'])
    for (let i = 0; i < 68; i++) back()
    expect(log).toHaveLength(70)
    expect(win.left).toBe(false)
    back()
    expect(win.left).toBe(true)

    const again = setup()
    for (let i = 1; i <= 70; i++) {
      again.open(`page ${i}`, true)
      settle()
    }
    const fresh = setup(again.win) // the page was reloaded
    fresh.open('form')
    settle()
    fresh.back()
    expect(fresh.log).toEqual(['form'])
  })

  it('closing something yourself takes its step off again', () => {
    const { win, log, open, back } = setup()
    open('page', true)
    const close = open('form')
    settle()
    close()
    settle()
    expect(win.at()).toBe(1)
    back()
    expect(log).toEqual(['page'])
    // Closing one thing and opening another at once leaves the history alone.
    const a = open('a')
    settle()
    a()
    open('b')
    settle()
    expect(win.at()).toBe(1)
  })

  it('two quick presses undo two things, and something that stays open can be undone again', () => {
    const { win, stack, log, open, back } = setup()
    open('one')
    open('two')
    settle()
    win.history.go(-1)
    win.history.go(-1)
    settle()
    expect(log).toEqual(['two', 'one'])
    let asked = 0
    stack.add(() => asked++)
    settle()
    back()
    back()
    expect(asked).toBe(2)
    expect(win.left).toBe(false)
  })

  it('takes off steps left over from before a reload', () => {
    const { win, stack } = setup(pretend([null, { ppBack: 1 }, { ppBack: 2 }]))
    stack.start()
    settle()
    expect(win.at()).toBe(0)
  })
})

describe('where Back goes', () => {
  const p = (key, level) => ({ key, level })
  it('keeps a short trail', () => {
    const home = p('home', 'root')
    expect(nextTrail([], home, p('bills'))).toEqual({ keep: 0, add: true })
    expect(nextTrail([home, p('bills')], p('notes'), home)).toEqual({ keep: 0, add: false })
    // A bottom tab always sits right above Home.
    expect(nextTrail([home, p('hub:money', 'tab')], p('bills'), p('hub:life', 'tab'))).toEqual({ keep: 1, add: false })
    // Going to the page you just came from is the same as Back.
    expect(nextTrail([home, p('projects')], p('project:1'), p('projects'))).toEqual({ keep: 1, add: false })
    expect(nextTrail([home, p('a')], p('exam', 'pass'), p('result'))).toEqual({ keep: 2, add: false })
  })
})
