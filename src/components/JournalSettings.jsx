// Step 246: the last thing in the Heirloom's back pockets (990): the wastebasket, with what you threw away last and a
// way to take it out again. The sections themselves are SettingsConsole.jsx's, drawn as kraft pockets.

import { fromDateKey, toDateKey } from '../lib/dates'
import { TRASH_DAYS, TRASH_KINDS, placeTaken, trashName } from '../lib/trash'

const day = (at) => fromDateKey(toDateKey(new Date(at))).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })

export function Wastebasket({ data, onRestore, onOpen }) {
  const list = [...(data.trash ?? [])].reverse()
  return (
    <section className="jz-basket" aria-label="The wastebasket" data-testid="wastebasket">
      <header>
        <h2>The wastebasket</h2>
        <small>Kept {TRASH_DAYS} days</small>
      </header>
      {list.length === 0 ? (
        <p>Nothing in it. What you delete waits here first.</p>
      ) : (
        <ul>
          {list.slice(0, 3).map((e) => (
            <li key={e.id}>
              <s>
                {TRASH_KINDS[e.kind].label}: {trashName(e)}
              </s>
              <small>{day(e.at)}</small>
              <button type="button" className="text-button" disabled={placeTaken(data, e)} onClick={() => onRestore(e)} aria-label={`Put back ${trashName(e)}`}>
                Put back
              </button>
            </li>
          ))}
        </ul>
      )}
      {list.length > 0 && (
        <button type="button" className="text-button" onClick={onOpen}>
          {list.length > 3 ? `See all ${list.length}` : 'Open the trash'}
        </button>
      )}
    </section>
  )
}
