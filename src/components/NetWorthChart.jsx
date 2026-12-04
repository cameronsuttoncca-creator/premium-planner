// A line chart of net worth at each month-end, drawn with SVG (no chart library).
// Hover (or tap, or use the arrow keys) to see a month's numbers; "Show as table"
// lists them all. A $0 line makes it easy to see when net worth goes above zero.

import { useEffect, useRef, useState } from 'react'
import { formatMoney } from '../lib/money'

const HEIGHT = 220
const PAD = { top: 20, right: 24, bottom: 30, left: 64 }

/** Round numbers for the side labels (e.g. -10,000 / -5,000 / 0). */
function niceTicks(min, max, count = 4) {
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

const short = (n) => {
  const a = Math.abs(n)
  const sign = n < 0 ? '-' : ''
  if (a >= 1000) return `${sign}$${Math.round(a / 100) / 10}k`
  return `${sign}$${Math.round(a)}`
}

export function NetWorthChart({ history }) {
  const wrap = useRef(null)
  const [width, setWidth] = useState(600)
  const [active, setActive] = useState(null) // index of the month being looked at
  const hasPoints = history.length > 0

  // Draw at the real width of the screen (re-measured when it changes, e.g. turning a phone).
  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasPoints])

  if (!hasPoints)
    return (
      <p className="card-text muted" data-testid="networth-chart-empty">
        The chart fills in as you record each month-end in your spreadsheet.
      </p>
    )

  const values = history.map((m) => m.netWorth)
  const ticks = niceTicks(Math.min(0, ...values), Math.max(0, ...values))
  const yMin = ticks[0]
  const yMax = ticks[ticks.length - 1]
  const plotW = width - PAD.left - PAD.right
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const x = (i) => PAD.left + (history.length === 1 ? plotW / 2 : (i / (history.length - 1)) * plotW)
  const y = (v) => PAD.top + ((yMax - v) / (yMax - yMin || 1)) * plotH
  const points = history.map((m, i) => [x(i), y(m.netWorth)])
  const line = points.map(([px, py], i) => `${i ? 'L' : 'M'}${px},${py}`).join(' ')
  const every = Math.ceil(history.length / Math.max(1, Math.floor(plotW / 56))) // month labels that fit
  const last = history.length - 1

  const pick = (clientX) => {
    const box = wrap.current.getBoundingClientRect()
    const px = clientX - box.left
    let best = 0
    points.forEach(([pxi], i) => {
      if (Math.abs(pxi - px) < Math.abs(points[best][0] - px)) best = i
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
  const shown = active == null ? null : history[active]
  const first = history[0]
  const summary = `Net worth by month-end, ${first.month} to ${history[last].month}: from ${formatMoney(first.netWorth, { whole: true })} to ${formatMoney(history[last].netWorth, { whole: true })}.`

  return (
    <div className="chart-card" data-testid="networth-chart">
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
          {/* Side labels and hairline grid; the $0 line is a little stronger. */}
          {ticks.map((t) => (
            <g key={t}>
              <line className={`chart-grid ${t === 0 ? 'is-zero' : ''}`} x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
              <text className="chart-axis" x={PAD.left - 10} y={y(t)} dy="0.35em" textAnchor="end">
                {short(t)}
              </text>
            </g>
          ))}
          {history.map((m, i) =>
            i % every === 0 || i === last ? (
              <text key={m.month} className="chart-axis" x={x(i)} y={HEIGHT - 8} textAnchor="middle">
                {m.month.replace(/ \d{2}(\d{2})$/, " '$1")}
              </text>
            ) : null,
          )}
          {history.length > 1 && <path className="chart-line" d={line} />}
          {shown && <line className="chart-crosshair" x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} />}
          {points.map(([px, py], i) => (
            <circle key={history[i].month} className={`chart-dot ${i === active ? 'is-active' : ''}`} cx={px} cy={py} r={i === active ? 6 : 4} />
          ))}
          {/* The latest value, labelled directly. */}
          {active == null && (
            <text className="chart-label" x={points[last][0]} y={points[last][1] - 12} textAnchor={history.length === 1 ? 'middle' : 'end'}>
              {formatMoney(history[last].netWorth, { whole: true })}
            </text>
          )}
        </svg>
        {shown && (
          <div
            className="chart-tooltip"
            role="status"
            data-testid="networth-tooltip"
            style={{ left: Math.min(Math.max(x(active), 90), width - 90), top: Math.max(0, y(shown.netWorth) - 78) }}
          >
            <strong>{shown.month}</strong>
            <span>Net worth {formatMoney(shown.netWorth, { whole: true })}</span>
            {shown.change != null && (
              <span className="muted">
                {shown.change >= 0 ? 'Up' : 'Down'} {formatMoney(Math.abs(shown.change), { whole: true })} from the month before
              </span>
            )}
          </div>
        )}
      </div>
      <details className="chart-table">
        <summary>Show as table</summary>
        <table className="bill-table">
          <thead>
            <tr>
              <th scope="col">Month-end</th>
              <th scope="col" className="num">
                Own
              </th>
              <th scope="col" className="num">
                Owe
              </th>
              <th scope="col" className="num">
                Net worth
              </th>
            </tr>
          </thead>
          <tbody>
            {history.map((m) => (
              <tr key={m.month}>
                <td>{m.month}</td>
                <td className="num">{m.assets != null ? formatMoney(m.assets, { whole: true }) : '—'}</td>
                <td className="num">{m.liabilities != null ? formatMoney(m.liabilities, { whole: true }) : '—'}</td>
                <td className="num">{formatMoney(m.netWorth, { whole: true })}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
