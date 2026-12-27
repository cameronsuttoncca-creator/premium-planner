// Pictures of the book's open pages (Step 242): for the leaf that turns (Book.jsx), and for the page that stays lying
// there while the rest of a list is read on its note (shortLists.js).

const IN_A_TABLE = 'table, thead, tbody, tr, td, th, colgroup, col, svg, svg *, option'

/**
 * A picture of one of the open pages: a copy nobody can click, focus or read out twice. What isn't on that page
 * (the page beside it, the leaves before and after) is copied as an empty box of the same size, so even a page
 * with a year of purchases behind it is a small picture, and turning it is quick.
 */
export function pictureOf(main, side) {
  if (!main) return null
  const frame = main.getBoundingClientRect()
  const middle = frame.left + frame.width / 2
  const [from, to] = side === 'left' ? [frame.left, middle] : [middle, frame.right]
  const copy = (node) => {
    if (node.nodeType !== 1) return node.cloneNode()
    const r = node.getBoundingClientRect()
    const away = r.width > 0 && (r.right < from - 60 || r.left > to + 60 || r.bottom < frame.top - 60 || r.top > frame.bottom + 60)
    const looks = away && !node.matches(IN_A_TABLE) && getComputedStyle(node)
    // (Words in a line keep their words: a line can't be given a size, and what is beside it would move.)
    if (looks && looks.display !== 'inline') {
      const blank = node.cloneNode()
      if (looks.display !== 'contents') Object.assign(blank.style, { width: looks.width, height: looks.height, visibility: 'hidden', flex: 'none', alignSelf: 'start' })
      return blank
    }
    const own = node.cloneNode()
    if ('checked' in node) own.toggleAttribute('checked', node.checked)
    if (node.tagName === 'INPUT') own.setAttribute('value', node.value)
    for (const child of node.childNodes) own.append(copy(child))
    if (node.tagName === 'SELECT') own.selectedIndex = node.selectedIndex
    if (node.tagName === 'TEXTAREA') own.value = node.value
    // (The ids and test ids stay: some of the styles go by them, and without them a paper changes as its leaf turns.)
    for (const name of ['name', 'popover', 'autofocus']) own.removeAttribute(name)
    return own
  }
  const picture = copy(main)
  picture.classList.add('is-picture')
  return picture
}

/** Half of a picture: the left or the right page, with what is stuck `on` it. */
export function half(picture, side, on) {
  const page = document.createElement('div')
  page.className = `hb-half is-${side}`
  if (picture) page.append(picture)
  if (on) page.append(on)
  const shade = document.createElement('i')
  shade.className = 'hb-shade'
  page.append(shade)
  return page
}

/** Lay a picture of both pages over them, so nothing on them moves while a part is taken off. Returns what takes it away. */
export function keepLying(main) {
  const still = document.createElement('div')
  still.className = 'hb-still'
  still.setAttribute('aria-hidden', 'true')
  still.inert = true
  for (const side of ['left', 'right']) still.append(half(pictureOf(main, side), side))
  main.parentElement.append(still)
  return () => still.remove()
}
