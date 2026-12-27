// Step 247: where a page of the Heirloom that is too long for the paper is cut into leaves. Nothing scrolls in the
// book: a long list carries on overleaf, and a row, a card or a heading is never cut in half.
// Only the arithmetic is here; lib/fitPages.js measures the page and puts it on its leaves.

/** The furthest place at or before `limit` where no part ({ top, bottom }) is cut in two. */
function cleanCut(parts, limit) {
  let cut = limit
  // Moving the cut above one part can put it inside another beside it, so go on until nothing is cut.
  for (;;) {
    const top = parts.reduce((least, p) => (p.top < cut - 0.5 && p.bottom > cut + 0.5 ? Math.min(least, p.top) : least), cut)
    if (top === cut) return cut
    cut = top
  }
}

/** Where papers overlap all the way down there is no clean place: the lowest one that cuts the fewest of them. */
function leastCut(parts, from, room) {
  const cuts = (y) => parts.filter((p) => p.top < y - 0.5 && p.bottom > y + 0.5).length
  let best = { y: from + room, cut: cuts(from + room) }
  for (const { top: y } of parts) {
    if (y <= from + room * 0.4 || y >= from + room) continue
    const cut = cuts(y)
    if (cut < best.cut || (cut === best.cut && best.y < from + room && y > best.y)) best = { y, cut }
  }
  return best.y
}

/**
 * The tops of the leaves a column needs: [start, ...]. `parts` are what may not be cut: [{ top, bottom, heading }],
 * `room` is how tall a leaf is. A heading goes over to the next leaf with what is under it.
 * So does a card ({ top, bottom } in `cards`) that would show only its first few lines at the foot of a leaf.
 * A part taller than a whole leaf is the only thing that is ever cut.
 */
export function pageBreaks(parts, start, room, cards = []) {
  const end = parts.reduce((most, p) => Math.max(most, p.bottom), start)
  const tops = [start]
  while (room > 0 && end - tops.at(-1) > room + 1 && tops.length < 200) {
    const from = tops.at(-1)
    let cut = cleanCut(parts, from + room)
    for (;;) {
      const above = parts.filter((p) => p.bottom <= cut + 0.5 && p.top > from + 0.5)
      const last = above.reduce((low, p) => (!low || p.bottom > low.bottom ? p : low), null)
      const barely = cards.find((c) => c.top > from + room * 0.3 && c.top < cut - 1 && c.bottom > cut + 1 && cut - c.top < room * 0.2)
      if (!last?.heading && !barely) break
      const higher = cleanCut(parts, barely ? Math.min(barely.top, last?.heading ? last.top : Infinity) : last.top)
      if (higher <= from + 1) break
      cut = higher
    }
    if (cut <= from + 1) {
      tops.push(leastCut(parts, from, room))
      continue
    }
    // The next leaf begins at the next thing there is, not in the gap before it.
    const next = parts.reduce((least, p) => (p.top >= cut - 0.5 && p.top < least ? p.top : least), Infinity)
    tops.push(next === Infinity ? cut : next)
  }
  return tops
}

/**
 * Where each leaf is trimmed: { from, to } (`to` is null on the last). It ends just under the last thing on it and
 * begins just over the first, so what sticks up from its neighbour (a tab, a pin) isn't seen, and the empty foot of a
 * card stays with the card. `spare` is how far that foot may run past the leaf.
 */
export function leafEdges(parts, tops, room, cards = [], spare = 30) {
  const seams = tops.slice(1).map((top, i) => {
    const above = parts.reduce((low, p) => (p.bottom <= top + 0.5 ? Math.max(low, p.bottom) : low), tops[i])
    const foot = cards.reduce((low, c) => (c.bottom > above && c.bottom <= top + 0.5 && c.top < above ? Math.max(low, c.bottom) : low), above)
    const open = cards.reduce((low, c) => (c.bottom > top + 0.5 && c.top < above && !parts.some((p) => p.top >= top - 0.5 && p.top < c.bottom - 1) ? Math.max(low, c.bottom) : low), foot)
    const to = Math.min(Math.max(open, above + Math.min(8, (top - above) / 3)), Math.max(above, tops[i] + room + spare))
    return { to, from: Math.max(top - 26, Math.min(foot, top)) }
  })
  return tops.map((_, i) => ({ from: i ? seams[i - 1].from : -Infinity, to: seams[i]?.to ?? null }))
}

/** The leaf (0, 1, …) that shows the place `y` of a column cut at `tops`. */
export function leafAt(tops, y) {
  let leaf = 0
  for (let i = 1; i < tops.length; i++) if (y >= tops[i] - 1) leaf = i
  return leaf
}

/** Where both pages lie after turning one leaf. A page with nothing more on it stays; null at the end (or the start) of both. */
export function turnLeaf(at, counts, way) {
  const now = { left: Math.min(at.left, counts.left - 1), right: Math.min(at.right, counts.right - 1) }
  if (way > 0) {
    if (now.left >= counts.left - 1 && now.right >= counts.right - 1) return null
    return { left: Math.min(now.left + 1, counts.left - 1), right: Math.min(now.right + 1, counts.right - 1) }
  }
  const far = Math.max(now.left, now.right)
  if (far <= 0) return null
  return { left: Math.min(now.left, far - 1), right: Math.min(now.right, far - 1) }
}
