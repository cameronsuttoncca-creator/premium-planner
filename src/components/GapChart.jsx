// The Net worth tab's chart (Step 59): what you own and what you owe as two lines over the
// month-ends in the Net Worth Tracker. The space between them is your net worth: tan where
// you own more, pink where you owe more. Hover (or tap, or use the arrow keys) to see a month.
// Drawn with SVG (no chart library).

import { useEffect, useRef, useState } from 'react'
import { niceTicks, short } from '../lib/chart'
import { formatMoney } from '../lib/money'

const whole = (n) => formatMoney(n, { whole: true })

/** `crossing`: from gapCrossing() — the month own passed owe (or the other way), marked with a dotted line. */
export function GapChart({ history, crossing, height: HEIGHT = 320 }) {
  const wrap = useRef(null)
  const [width, setWidth] = useState(700)
  const [active, setActive] = useState(null)
  const rows = history.filter((m) => m.assets != null && m.liabilities != null)
  const hasPoints = rows.length > 0

  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasPoints])

  if (!hasPoints)
    return (
      <p className="bl-muted" data-testid="networth-chart-empty">
        The chart fills in as you record each month-end&apos;s own and owe in your spreadsheet.
      </p>
    )

  const narrow = width < 520
  const PAD = { top: 24, right: narrow ? 64 : 120, bottom: 30, left: narrow ? 44 : 56 }
  const all = rows.flatMap((m) => [m.assets, m.liabilities])
  const ticks = niceTicks(Math.min(...all), Math.max(...all))
  const yMin = ticks[0]
  const yMax = ticks.at(-1)
  const plotW = width - PAD.left - PAD.right
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const last = rows.length - 1
  const x = (i) => PAD.left + (rows.length === 1 ? plotW / 2 : (i / last) * plotW)
  const y = (v) => PAD.top + ((yMax - v) / (yMax - yMin || 1)) * plotH
  const path = (key) => rows.map((m, i) => `${i ? 'L' : 'M'}${x(i)},${y(m[key])}`).join(' ')

  // The shaded gap, a piece per month-to-month step, split where the lines cross.
  const pieces = []
  for (let i = 0; i < last; i++) {
    const a = rows[i]
    const b = rows[i + 1]
    const da = a.assets - a.liabilities
    const db = b.assets - b.liabilities
    const quad = (x0, o0, w0, x1, o1, w1, own) => pieces.push({ own, d: `M${x0},${y(o0)} L${x1},${y(o1)} L${x1},${y(w1)} L${x0},${y(w0)} Z` })
    if ((da >= 0) === (db >= 0)) quad(x(i), a.assets, a.liabilities, x(i + 1), b.assets, b.liabilities, da + db >= 0)
    else {
      const t = da / (da - db)
      const xc = x(i) + t * (x(i + 1) - x(i))
      const vc = a.assets + t * (b.assets - a.assets)
      quad(x(i), a.assets, a.liabilities, xc, vc, vc, da >= 0)
      quad(xc, vc, vc, x(i + 1), b.assets, b.liabilities, db >= 0)
    }
  }

  const every = Math.ceil(rows.length / Math.max(1, Math.floor(plotW / 56)))
  const cross = crossing ? rows.findIndex((m) => m.month === crossing.month) : -1
  const crossX = cross > 0 ? (x(cross - 1) + x(cross)) / 2 : null

  const pick = (clientX) => {
    const box = wrap.current.getBoundingClientRect()
    const px = clientX - box.left
    let best = 0
    rows.forEach((_, i) => {
      if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i
    })
    setActive(best)
  }
  const onKey = (e) => {
    if (e.key === 'ArrowLeft') setActive((a) => Math.max(0, (a ?? last) - 1))
    else if (e.key === 'ArrowRight') setActive((a) => Math.min(last, (a ?? last) + 1))
    else if (e.key === 'Escape') setActive(null)
    else return
    e.preventDefault()
  }

  const first = rows[0]
  const end = rows[last]
  const summary =
    `What you own and owe by month-end, ${first.month} to ${end.month}: own ${whole(first.assets)} to ${whole(end.assets)}, ` +
    `owe ${whole(first.liabilities)} to ${whole(end.liabilities)}; net worth from ${whole(first.netWorth ?? first.assets - first.liabilities)} to ${whole(end.netWorth ?? end.assets - end.liabilities)}.`
  const shown = active == null ? null : rows[active]
  const net = (m) => m.netWorth ?? m.assets - m.liabilities
  const ownTop = end.assets >= end.liabilities
  // A lower line that ends at the foot of the chart is labelled above its end, clear of the last month's name.
  const lowDy = !narrow && y(Math.min(end.assets, end.liabilities)) > HEIGHT - PAD.bottom - 16 && Math.abs(y(end.assets) - y(end.liabilities)) > 32 ? '-0.4em' : '1em'

  return (
    <div className="of-gap-chart" data-testid="networth-chart">
      <div className="chart-wrap" ref={wrap}>
        <svg
          width="100%"
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={summary}
          tabIndex={0}
          onKeyDown={onKey}
          onFocus={() => setActive((a) => a ?? last)}
          onBlur={() => setActive(null)}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={PAD.left} x2={PAD.left + plotW} y1={y(t)} y2={y(t)} />
              <text className="chart-axis" x={PAD.left - 10} y={y(t)} dy="0.35em" textAnchor="end">
                {short(t)}
              </text>
            </g>
          ))}
          {rows.map((m, i) =>
            (i % every === 0 && (narrow || last - i >= every)) || i === last ? (
              <text key={m.month} className="chart-axis" x={x(i)} y={HEIGHT - 8} textAnchor="middle">
                {m.month.replace(/ \d{2}(\d{2})$/, " '$1")}
              </text>
            ) : null,
          )}
          {pieces.map((p, i) => (
            <path key={i} className={`of-gap-fill ${p.own ? 'is-own' : 'is-owe'}`} d={p.d} />
          ))}
          {crossX != null && (
            <g className="of-gap-cross" data-testid="gap-crossing">
              <line x1={crossX} x2={crossX} y1={PAD.top - 8} y2={PAD.top + plotH} />
              <text x={crossX + 6} y={PAD.top + 4}>
                {crossing.ownPassedOwe ? 'Own passed owe' : 'Owe passed own'} ({crossing.month.slice(0, 3)})
              </text>
            </g>
          )}
          {rows.length > 1 && (
            <>
              <path className="of-gap-line is-own" d={path('assets')} />
              <path className="of-gap-line is-owe" d={path('liabilities')} />
            </>
          )}
          {shown && <line className="chart-crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} />}
          {rows.map((m, i) => (
            <g key={m.month}>
              <circle className={`of-gap-dot is-own ${i === active ? 'is-active' : ''}`} cx={x(i)} cy={y(m.assets)} r={i === active ? 5 : 3} />
              <circle className={`of-gap-dot is-owe ${i === active ? 'is-active' : ''}`} cx={x(i)} cy={y(m.liabilities)} r={i === active ? 5 : 3} />
            </g>
          ))}
          {/* The latest own, owe and the gap between them, labelled at the right. */}
          <text className="of-gap-end is-own" x={x(last) + 10} y={y(end.assets)} dy={ownTop ? '-0.2em' : lowDy}>
            {narrow ? short(end.assets) : `Own ${whole(end.assets)}`}
          </text>
          <text className="of-gap-end is-owe" x={x(last) + 10} y={y(end.liabilities)} dy={ownTop ? lowDy : '-0.2em'}>
            {narrow ? short(end.liabilities) : `Owe ${whole(end.liabilities)}`}
          </text>
        </svg>
        {shown && (
          <div
            className="chart-tooltip"
            role="status"
            data-testid="networth-tooltip"
            style={{ left: Math.min(Math.max(x(active), 90), width - 90), top: Math.max(0, Math.min(y(shown.assets), y(shown.liabilities)) - 104) }}
          >
            <strong>{shown.month}</strong>
            <span>Own {whole(shown.assets)} · Owe {whole(shown.liabilities)}</span>
            <span>Net worth {whole(net(shown))}</span>
            {shown.change != null && (
              <span className="muted">
                {shown.change >= 0 ? 'Up' : 'Down'} {whole(Math.abs(shown.change))} from the month before
              </span>
            )}
          </div>
        )}
      </div>
      <p className="of-gap-key" aria-hidden="true">
        <span className="is-own">Own</span>
        <span className="is-owe">Owe</span>
        <span className="is-gap">The gap = net worth</span>
      </p>
    </div>
  )
}
