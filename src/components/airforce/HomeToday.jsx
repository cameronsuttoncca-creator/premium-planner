// Today's study and workout on Home (Step 230): under the tasks in the Planner room on a computer, and in
// the Today card on a phone. The tick, the details and the forms are the Air Force page's own.

import { useEffect, useMemo } from 'react'
import { minutesText } from '../../lib/study'
import { homeName, homeToday } from '../../lib/airforce/home'
import { lookOf, minutesOf } from '../../lib/airforce/looks'
import { PhoneRow } from '../MoneyPhone'
import { Tick } from './Parts'
import { useAirforce } from './useAirforce'

/** `onLeft(n)` tells the page around it how many are still to do today. */
export function AirForceToday({ data, today, phone = false, onChange, onToast, onOpenPage, onLeft }) {
  const { af, plan, on, popups } = useAirforce({ data, today, onChange, onToast })
  const { left, line } = useMemo(() => homeToday(af, plan, today), [af, plan, today])
  useEffect(() => {
    onLeft?.(left.length)
    return () => onLeft?.(0)
  }, [left.length, onLeft])

  if (phone)
    return (
      <>
        <ul className="phone-rows af-home" data-testid="home-airforce">
          {left.map((e) => (
            <li key={e.id} className="phone-task" style={{ '--af': lookOf(e).color }} data-testid="home-airforce-row">
              <Tick e={e} onTick={on.onTick} />
              <button type="button" className="phone-task-body" onClick={() => on.onOpen(e)}>
                <span className="phone-row-title">{homeName(e)}</span>
                <span className="phone-row-sub">Air Force · {minutesText(minutesOf(e))}</span>
              </button>
            </li>
          ))}
          {line && (
            <li>
              <PhoneRow title="Air Force" sub={line} onClick={onOpenPage} />
            </li>
          )}
        </ul>
        {popups()}
      </>
    )
  return (
    <>
      <div className="af-home" data-testid="home-airforce">
        <button type="button" className="af-home-head" onClick={onOpenPage}>
          Air Force
        </button>
        <ul className="hr-list">
          {left.map((e) => (
            <li key={e.id} className="hr-row" style={{ '--af': lookOf(e).color }} data-testid="home-airforce-row">
              <Tick e={e} onTick={on.onTick} />
              <button type="button" className="hr-row-label" onClick={() => on.onOpen(e)}>
                {homeName(e)}
              </button>
            </li>
          ))}
          {line && <li className="hr-muted">{line}.</li>}
        </ul>
      </div>
      {popups()}
    </>
  )
}
