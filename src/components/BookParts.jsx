// Step 242: small drawn things the book's own pages share: the engraved rosette, torn paper, tape and a paper clip.

import { ROSETTE, ROSETTE_CIRCLES, torn } from '../lib/paperShapes'

export function Rosette({ size, className = '' }) {
  return (
    <svg className={`hb-rosette ${className}`} width={size} height={size} viewBox="-110 -110 220 220" fill="none" stroke="currentColor" strokeWidth="0.7" aria-hidden="true">
      {ROSETTE.map((d, i) => (
        <path key={i} d={d} />
      ))}
      {ROSETTE_CIRCLES.map((r) => (
        <circle key={r} r={r} />
      ))}
    </svg>
  )
}

/** A piece of paper with torn edges. `seed` picks the tear. */
export function Scrap({ seed = 5, tone = 'cream', className = '', children, ...rest }) {
  return (
    <section className={`hb-scrap ${className}`} {...rest}>
      <span className={`hb-scrap-paper is-${tone}`} style={{ clipPath: torn(seed) }} aria-hidden="true" />
      <div className="hb-scrap-in">{children}</div>
    </section>
  )
}

export const Tape = ({ tone = '', className = '' }) => <i className={`hb-tape ${tone} ${className}`} aria-hidden="true" />

export const Clip = () => (
  <svg className="hb-clip" width="22" height="54" viewBox="0 0 22 54" fill="none" stroke="#8d8a86" strokeWidth="2.3" aria-hidden="true">
    <path d="M6 14V41a5 5 0 0 0 10 0V9a7 7 0 0 0-14 0v32" />
  </svg>
)
