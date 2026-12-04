// A card on the Settings page. On a phone its title is a button that folds the
// card down to one line (the Dashboard does the same). On a computer it is a plain card.
import { useContext } from 'react'
import { ChevronIcon } from './Icons'
import { SettingsFoldContext } from '../hooks/settingsFolds'

export function SettingsCard({ title, id, testId, children }) {
  const folds = useContext(SettingsFoldContext)
  const canFold = Boolean(folds?.narrow)
  const folded = canFold && folds.isFolded(title)
  return (
    <section
      className={`card ${canFold ? 'is-foldable' : ''} ${folded ? 'is-folded' : ''}`}
      aria-labelledby={id || undefined}
      data-testid={testId}
    >
      <h3 className="card-title" id={id || undefined}>
        {canFold ? (
          <button type="button" className="dash-fold" aria-expanded={!folded} onClick={() => folds.toggle(title)}>
            {title}
            <ChevronIcon size={16} />
          </button>
        ) : (
          title
        )}
      </h3>
      {!folded && children}
    </section>
  )
}
