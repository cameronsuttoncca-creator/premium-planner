// Building blocks shared by the Learning center's pages (Steps 110–111).
import { STATUS_LABELS } from '../lib/learning'

export function Status({ s }) {
  return <span className={`lc-st lc-st-${s}`}>{STATUS_LABELS[s]}</span>
}

export function Panel({ title, right, children, flush, testId }) {
  return (
    <section className="lc-pn" data-testid={testId}>
      <div className="lc-pn-h">
        <h3 className="lc-lab">{title}</h3>
        {right != null && <span className="lc-pn-r">{right}</span>}
      </div>
      <div className={flush ? '' : 'lc-pn-b'}>{children}</div>
    </section>
  )
}

export function RailSection({ title, children, testId }) {
  return (
    <section className="lc-rail-sec" data-testid={testId}>
      <h3 className="lc-lab">{title}</h3>
      {children}
    </section>
  )
}
