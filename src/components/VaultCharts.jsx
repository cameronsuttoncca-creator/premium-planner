// The Money Vault's charts (Step 262): bars down the page for names, and columns or a line by month. Drawn with SVG and
// plain elements, no chart library. Hover, tap or use the arrow keys to see a month's numbers.

import { useEffect, useRef, useState } from 'react'
import { niceTicks, short } from '../lib/chart'
import { money, monthName } from '../lib/vaultAsk'

/** Bars for names or years. A value below zero runs to the left of a line they all share. `tone`: 'in' or 'out'. */
export function NameBars({ bars, tone = 'out', below = 'out', format = (v) => money(v), testId }) {
  const hi = Math.max(0, ...bars.map((b) => b.value))
  const lo = Math.min(0, ...bars.map((b) => b.value))
  const width = hi - lo || 1
  return (
    <ul className="mv-bars" data-testid={testId}>
      {bars.map((b) => (
        <li key={b.key ?? b.label} className={b.mark ? 'is-marked' : ''}>
          <span className="mv-bar-name">
            {b.label}
            {b.extra && <small>{b.extra}</small>}
          </span>
          <b>{format(b.value)}</b>
          <span className="mv-bar-track" aria-hidden="true">
            {b.value !== 0 && <i className={`is-${b.rest ? 'rest' : b.value < 0 ? below : tone}`} style={{ left: `${((Math.min(0, b.value) - lo) / width) * 100}%`, width: `${(Math.abs(b.value) / width) * 100}%` }} />}
          </span>
        </li>
      ))}
    </ul>
  )
}

/** Columns (or a line) by month. `series`: [{ name, tone, values }], one value for each of `months`. */
export function MonthChart({ months, series, line = false, format = (v) => money(v), label, height = 230 }) {
  const wrap = useRef(null)
  const [width, setWidth] = useState(600)
  const [active, setActive] = useState(null)
  useEffect(() => {
    const el = wrap.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(200, Math.floor(entry.contentRect.width))))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const all = series.flatMap((s) => s.values)
  const ticks = niceTicks(Math.min(0, ...all), Math.max(1, ...all))
  const [lo, hi] = [ticks[0], ticks.at(-1)]
  const pad = { top: 10, left: 48, bottom: 40 }
  const plot = height - pad.top - pad.bottom
  const slot = (width - pad.left) / months.length
  const x = (i) => pad.left + slot * (i + 0.5)
  const y = (v) => pad.top + ((hi - v) / (hi - lo)) * plot
  const gap = Math.min(2, slot * 0.1)
  const bar = Math.max(1, Math.min(24, (slot * 0.8 - gap * (series.length - 1)) / series.length))
  // Month names wherever there is room, starting again at each January; the year under its first month.
  const every = Math.ceil(36 / slot)
  const starts = months.flatMap((m, i) => (i === 0 || m.endsWith('-01') ? [i] : []))
  const startOf = (i) => starts.filter((s) => s <= i).at(-1)
  const roomToNext = (i) => (starts.find((s) => s > i) ?? months.length) - i
  const named = (i) => (i - startOf(i)) % every === 0 && (starts.includes(i) ? roomToNext(i) * slot > 34 || i > 0 : roomToNext(i) >= every || starts.at(-1) <= i)

  const pick = (e) => {
    const i = Math.floor((e.clientX - wrap.current.getBoundingClientRect().left - pad.left) / slot)
    setActive(i >= 0 && i < months.length ? i : null)
  }
  const onKey = (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key]
    if (e.key === 'Escape') return setActive(null)
    if (!step) return
    e.preventDefault()
    setActive((a) => Math.min(months.length - 1, Math.max(0, a === null ? (step > 0 ? 0 : months.length - 1) : a + step)))
  }

  return (
    <div className="mv-chart" ref={wrap} data-whole="">
      <svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} tabIndex={0} onKeyDown={onKey} onBlur={() => setActive(null)} onPointerMove={pick} onPointerDown={pick} onPointerLeave={(e) => e.pointerType === 'mouse' && setActive(null)}>
        {ticks.map((t) => (
          <g key={t}>
            <line className={t === 0 ? 'mv-zero' : 'chart-grid'} x1={pad.left} x2={width} y1={y(t)} y2={y(t)} />
            <text className="chart-axis" x={pad.left - 8} y={y(t)} dy="0.35em" textAnchor="end">
              {short(t).replace('-', '−')}
            </text>
          </g>
        ))}
        {active !== null && <rect className="mv-chart-on" x={pad.left + slot * active} y={pad.top} width={slot} height={plot} />}
        {line
          ? series.map((s) => <path key={s.name} className={`mv-line is-${s.tone}`} d={s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join('')} />)
          : series.map((s, k) =>
              s.values.map((v, i) => v !== 0 && <rect key={`${s.name}${months[i]}`} className={`is-${v < 0 && s.below ? s.below : s.tone}`} x={x(i) - (bar * series.length + gap * (series.length - 1)) / 2 + k * (bar + gap)} y={Math.min(y(v), y(0))} width={bar} height={Math.max(1, Math.abs(y(v) - y(0)))} rx={Math.min(2, bar / 3)} />),
            )}
        {line && series.map((s) => <circle key={s.name} className={`mv-dot is-${s.tone}`} cx={x(active ?? months.length - 1)} cy={y(s.values[active ?? months.length - 1])} r="5" />)}
        {months.map((m, i) => (
          <g key={m}>
            {named(i) && (
              <text className="chart-axis" x={x(i)} y={height - pad.bottom + 17} textAnchor="middle">
                {monthName(m, true).slice(0, 3)}
              </text>
            )}
            {starts.includes(i) && roomToNext(i) * slot > 34 && (
              <text className="chart-axis" x={x(i)} y={height - 4} textAnchor={i === months.length - 1 ? 'end' : 'middle'}>
                {m.slice(0, 4)}
              </text>
            )}
          </g>
        ))}
      </svg>
      {active !== null && (
        <div className="chart-tooltip mv-tip" role="status" data-testid="vault-tip" style={{ left: Math.min(Math.max(x(active), 80), Math.max(80, width - 80)), top: 0 }}>
          <strong>{monthName(months[active])}</strong>
          {series.map((s) => (
            <span key={s.name}>
              {s.name} {format(s.values[active])}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
