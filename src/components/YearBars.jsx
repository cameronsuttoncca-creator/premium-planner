// The Year view's chart (Step 64): income and spending side by side for each month, with what was
// left after spending in a pill underneath (green, or red when more went out than came in).
// Hover (or tap, or use the arrow keys) to see a month's numbers. Drawn with SVG (no chart library).

import { useEffect, useRef, useState } from 'react'
import { niceTicks, short } from '../lib/chart'
import { formatMoney } from '../lib/money'

const whole = (n) => formatMoney(n, { whole: true })
const signedWhole = (n) => `${n < 0 ? '−' : '+'}${whole(Math.abs(n))}`

export function YearBars({ months, height: HEIGHT = 300 }) {
  const wrap = useRef(null)
  const [width, setWidth] = useState(800)
  const [active, setActive] = useState(null)
  const done = months.map((m, i) => (m.kept != null ? i : -1)).filter((i) => i >= 0)

  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  if (!done.length)
    return (
      <p className="bl-muted" data-testid="year-chart-empty">
        The chart fills in once your spreadsheet&apos;s Annual Financial Summary has income and spending for a month.
      </p>
    )

  const narrow = width < 520
  const PAD = { top: 16, right: 4, bottom: narrow ? 48 : 62, left: narrow ? 36 : 48 }
  const ticks = niceTicks(0, Math.max(...done.flatMap((i) => [months[i].income, months[i].spending])))
  const yMax = ticks.at(-1) || 1
  const plotW = width - PAD.left - PAD.right
  const plotH = HEIGHT - PAD.top - PAD.bottom
  const slot = plotW / 12
  const bar = Math.max(3, Math.min(26, slot * 0.32))
  const cx = (i) => PAD.left + slot * (i + 0.5)
  const y = (v) => PAD.top + ((yMax - Math.max(0, v)) / yMax) * plotH
  const base = PAD.top + plotH

  const onKey = (e) => {
    const at = active == null ? done.length : done.indexOf(active)
    if (e.key === 'ArrowLeft') setActive(done[Math.max(0, at - 1)])
    else if (e.key === 'ArrowRight') setActive(done[Math.min(done.length - 1, at + 1)])
    else if (e.key === 'Escape') setActive(null)
    else return
    e.preventDefault()
  }
  const pick = (clientX) => {
    const px = clientX - wrap.current.getBoundingClientRect().left
    const i = Math.floor((px - PAD.left) / slot)
    setActive(done.includes(i) ? i : null)
  }

  const summary =
    'Income and spending by month: ' +
    done.map((i) => `${months[i].month} in ${whole(months[i].income)}, out ${whole(months[i].spending)}, ${months[i].kept < 0 ? 'short' : 'kept'} ${whole(Math.abs(months[i].kept))}`).join('; ') +
    '.'
  const shown = active == null ? null : months[active]

  return (
    <div className="rp-bars" data-testid="year-chart">
      <div className="chart-wrap" ref={wrap}>
        <svg
          width="100%"
          height={HEIGHT}
          viewBox={`0 0 ${width} ${HEIGHT}`}
          role="img"
          aria-label={summary}
          tabIndex={0}
          onKeyDown={onKey}
          onFocus={() => setActive((a) => a ?? done.at(-1))}
          onBlur={() => setActive(null)}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerDown={(e) => pick(e.clientX)}
          onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}
        >
          {ticks.map((t) => (
            <g key={t}>
              <line className="chart-grid" x1={PAD.left} x2={PAD.left + plotW} y1={y(t)} y2={y(t)} />
              <text className="chart-axis" x={PAD.left - 8} y={y(t)} dy="0.35em" textAnchor="end">
                {short(t)}
              </text>
            </g>
          ))}
          {active != null && <rect className="rp-bars-hover" x={cx(active) - slot / 2 + 1} y={PAD.top} width={slot - 2} height={plotH} />}
          {months.map((m, i) => {
            const has = m.kept != null
            const pillW = narrow ? Math.min(slot - 4, 18) : Math.min(slot - 6, 64)
            return (
              <g key={m.month} className={`rp-bars-month ${has ? '' : 'is-empty'} ${m.copied ? 'is-copied' : ''}`} data-testid="year-chart-month">
                {has ? (
                  <>
                    <rect className="rp-bars-in" x={cx(i) - bar - 1} y={y(m.income)} width={bar} height={base - y(m.income)} rx="2" />
                    <rect className="rp-bars-out" x={cx(i) + 1} y={y(m.spending)} width={bar} height={base - y(m.spending)} rx="2" />
                  </>
                ) : (
                  !narrow && (
                    <text className="chart-axis" x={cx(i)} y={base - 6} textAnchor="middle">
                      not yet
                    </text>
                  )
                )}
                <text className="chart-axis rp-bars-label" x={cx(i)} y={base + 18} textAnchor="middle">
                  {narrow ? m.month[0] : m.month}
                </text>
                {has && (
                  <g className={`rp-pill ${m.kept < 0 ? 'is-neg' : 'is-pos'}`}>
                    <rect x={cx(i) - pillW / 2} y={base + 28} width={pillW} height={narrow ? 8 : 22} rx={narrow ? 4 : 11} />
                    {!narrow && (
                      <text x={cx(i)} y={base + 43} textAnchor="middle">
                        {signedWhole(m.kept)}
                      </text>
                    )}
                  </g>
                )}
              </g>
            )
          })}
        </svg>
        {shown && (
          <div className="chart-tooltip" role="status" data-testid="year-tooltip" style={{ left: Math.min(Math.max(cx(active), 90), width - 90), top: 0 }}>
            <strong>{shown.month}</strong>
            <span>
              In {whole(shown.income)} · Out {whole(shown.spending)}
            </span>
            <span>
              {shown.kept < 0 ? 'Spent' : 'Kept'} {whole(Math.abs(shown.kept))}
              {shown.kept < 0 ? ' more than came in' : ''}
            </span>
          </div>
        )}
      </div>
      <p className="rp-bars-key" aria-hidden="true">
        <span className="is-in">Income</span>
        <span className="is-out">Spending</span>
        <span className="is-pill">{narrow ? 'Dot = left after spending (red = spent more)' : 'Pill = left after spending (red = spent more than came in)'}</span>
      </p>
    </div>
  )
}
