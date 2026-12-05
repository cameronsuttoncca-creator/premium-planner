// Small helpers shared by the app's SVG charts.

/** Round numbers for the side labels (e.g. -10,000 / -5,000 / 0). */
export function niceTicks(min, max, count = 4) {
  const span = max - min || Math.abs(max) || 1
  const raw = span / count
  const mag = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)
  const lo = Math.floor(min / step) * step
  const hi = Math.ceil(max / step) * step
  const ticks = []
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v))
  return ticks
}

export const short = (n) => {
  const a = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (a >= 1000) return `${sign}$${Math.round(a / 100) / 10}k`
  return `${sign}$${Math.round(a)}`
}
