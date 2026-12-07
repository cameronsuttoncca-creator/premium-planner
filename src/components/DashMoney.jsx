// The split-bar of the biggest spending categories, used beside the Budget page.
// (Step 51 removed the old computer Dashboard money cards that used to live here.)

import { formatMoney } from '../lib/money'

const whole = (n) => formatMoney(n, { whole: true })
const monthName = (key) => {
  const [y, m] = key.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long' })
}

/** One bar split into the biggest categories (largest first), with a list giving each one's name and amount. */
export function SpendingSplit({ top, month }) {
  const total = top.reduce((c, t) => c + t.spent, 0)
  return (
    <>
      <div className="dash-segments" role="img" aria-label={`Spending in ${monthName(month)}: ${top.map((t) => `${t.name} ${whole(t.spent)}`).join(', ')}`}>
        {top.map((t, i) => (
          <span key={t.name} className={`dash-segment ${t.other ? 'is-other' : `is-${i + 1}`}`} style={{ flexGrow: t.spent / total }} />
        ))}
      </div>
      <ul className="dash-legend">
        {top.map((t, i) => (
          <li key={t.name} className="dash-legend-row" data-testid="dash-spending-row">
            <span className={`dash-swatch ${t.other ? 'is-other' : `is-${i + 1}`}`} aria-hidden="true" />
            <span className="dash-legend-name">{t.name}</span>
            <span className="dash-legend-amount">{whole(t.spent)}</span>
          </li>
        ))}
      </ul>
    </>
  )
}
