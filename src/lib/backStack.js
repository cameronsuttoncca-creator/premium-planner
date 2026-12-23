// The phone's Back button, and a browser's Back (Step 181).
//
// The app is one web page, so on its own Back would leave it. Each time you open something (a page, a
// level inside a page, a pop-up) one step is added to the browser's history; Back then undoes the
// newest one. When you close something yourself, its step is taken off again, so Back never needs an
// extra press. With nothing left to undo (Home), Back leaves the app as usual.
//
// Pop-ups and inner levels always go before pages, whatever order they were added in.

// Browsers keep only the newest 50 steps. Adding more would lose the first ones, and going back past
// what's kept does nothing at all, so Back would stop working after a long visit (Step 207).
const MAX_STEPS = 40

export function createBackStack(win) {
  const pages = []
  const layers = []
  let pos = 0 // how many of our steps the browser is on top of
  let moving = false // we asked the browser to go back ourselves
  let timer = null
  let started = false

  const at = () => win.history.state?.ppBack ?? 0

  const later = (ms) => {
    win.clearTimeout(timer)
    timer = win.setTimeout(match, ms)
  }

  /** Make the browser's history as long as what's open. Waits a moment, so closing one thing and opening another costs nothing. */
  function match() {
    if (moving) return
    const want = Math.min(MAX_STEPS, pages.length + layers.length)
    while (pos < want) win.history.pushState({ ppBack: ++pos }, '')
    if (pos > want) {
      moving = true
      win.history.go(want - pos)
      // If the browser never answers, look at where it is and carry on.
      win.clearTimeout(timer)
      timer = win.setTimeout(() => {
        moving = false
        pos = at()
      }, 1000)
    }
  }

  function onPop() {
    const was = pos
    pos = at()
    if (moving) {
      moving = false
      later(0)
      return
    }
    const open = [...pages, ...layers].filter((x) => !x.closing)
    // More than one when Back was pressed quickly or held.
    // With more open than there are steps for, undo as many as were pressed.
    const keep = open.length > MAX_STEPS ? open.length - Math.max(0, was - pos) : Math.min(pos, open.length)
    for (const x of open.slice(keep).reverse()) {
      x.closing = true
      x.run()
    }
    // Something may have stayed open (a form that asks first), or this was the Forward button.
    win.clearTimeout(timer)
    timer = win.setTimeout(() => {
      for (const x of [...pages, ...layers]) x.closing = false
      match()
    }, 150)
  }

  function start() {
    if (started) return
    started = true
    pos = at() // left over from before a reload; the first match() takes them off
    // Closing a pop-up must not make the page jump to where it was scrolled before.
    if ('scrollRestoration' in win.history) win.history.scrollRestoration = 'manual'
    win.addEventListener('popstate', onPop)
    later(0)
  }

  return {
    start,
    /** Something opened; `run` undoes it. Returns a function to call when it's gone. */
    add(run, isPage = false) {
      start()
      const list = isPage ? pages : layers
      const x = { run, closing: false }
      list.push(x)
      later(0)
      return () => {
        const i = list.indexOf(x)
        if (i < 0) return
        list.splice(i, 1)
        later(0)
      }
    },
  }
}

/**
 * Which earlier places Back should still go through after moving from `was` to `here`:
 * how many of `trail` to keep, and whether `was` joins them. Places are { key, level }:
 *   'root'  nothing before it (Home);
 *   'tab'   sits right above the first place (the phone's bottom tabs);
 *   'front' goes back to its earlier visit when there is one;
 *   'pass'  is never gone back to (something under way that can't be returned to).
 */
export function nextTrail(trail, was, here) {
  if (here.level === 'root') return { keep: 0, add: false }
  if (here.level === 'tab' && trail.length) return { keep: 1, add: false }
  const i = trail.findIndex((t) => t.key === here.key)
  if (i >= 0 && (i === trail.length - 1 || here.level === 'front')) return { keep: i, add: false }
  return { keep: trail.length, add: was.level !== 'pass' }
}
