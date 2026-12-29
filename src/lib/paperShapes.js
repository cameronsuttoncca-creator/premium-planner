// Step 242: shapes for the book's papers and leather: a torn edge, and the engraved rosette on the cover.

const random = (seed) => {
  let x = seed * 7919 + 13
  return () => (x = (x * 48271) % 2147483647) / 2147483647
}

/** A clip-path with torn edges. The same seed always tears the same way. */
export function torn(seed, depth = 6, across = 30, down = 18) {
  const r = random(seed)
  const at = (i, n) => `${((i / n) * 100).toFixed(1)}%`
  const near = () => `${(r() * depth).toFixed(1)}px`
  const far = () => `calc(100% - ${(r() * depth).toFixed(1)}px)`
  const points = []
  for (let i = 0; i < across; i++) points.push(`${at(i, across)} ${near()}`)
  for (let i = 0; i < down; i++) points.push(`${far()} ${at(i, down)}`)
  for (let i = across; i > 0; i--) points.push(`${at(i, across)} ${far()}`)
  for (let i = down; i > 0; i--) points.push(`${near()} ${at(i, down)}`)
  return `polygon(${points.join(',')})`
}

// One closed wavy ring, drawn as a chain of curves.
function ring(radius, swing, waves, turn) {
  const n = waves * 7
  const at = Array.from({ length: n }, (_, i) => {
    const t = (i / n) * 2 * Math.PI
    const r = radius + swing * 1.09 * Math.cos(waves * t + turn)
    return [r * Math.cos(t), r * Math.sin(t)]
  })
  const num = (v) => +v.toFixed(1)
  const mid = (a, b) => `${num((a[0] + b[0]) / 2)} ${num((a[1] + b[1]) / 2)}`
  return `M${mid(at[n - 1], at[0])}${at.map((p, i) => `Q${num(p[0])} ${num(p[1])} ${mid(p, at[(i + 1) % n])}`).join('')}Z`
}

/** The rosette's three bands, for a drawing that runs from -110 to 110 both ways. */
export const ROSETTE = [
  [82, 15, 12, 6],
  [52, 11, 9, 6],
  [26, 7, 6, 4],
].map(([radius, swing, waves, copies]) => Array.from({ length: copies }, (_, i) => ring(radius, swing, waves, (i * 2 * Math.PI) / copies)).join(''))
export const ROSETTE_CIRCLES = [103, 106, 66.5, 36, 16]
