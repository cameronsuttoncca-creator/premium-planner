// Settings → JARVIS, the part about talking freely (Step 274): the switch, what Claude may know, what it cost,
// and what JARVIS was asked to remember.

import { WHY, useSpent } from '../../lib/jarvis/cloud'
import { setPrefs } from '../../lib/jarvis/prefs'
import { timeAgo } from '../../lib/dates'
import { SettingsRow } from '../SettingsCard'

const SETUP = 'https://github.com/cameronsuttoncca-creator/premium-planner/blob/main/service/JARVIS-SETUP.md'

export const Switch = ({ on, label, onChange }) => <input type="checkbox" role="switch" className="switch" checked={on} aria-label={label} onChange={() => onChange(!on)} />

const dollars = (n) => (n < 0.01 ? 'Less than 1¢' : n < 1 ? `About ${Math.round(n * 100)}¢` : `About $${n.toFixed(2)}`)

/** status: what's ready in Cloudflare (readStatus), or null while that isn't known. onSwitch(on): the main switch. */
export function FreeRows({ prefs, status, memory, onForget, onSwitch }) {
  const spent = useSpent()
  return (
    <>
      <SettingsRow
        title="Talk freely"
        testId="jarvis-free"
        note={
          prefs.free
            ? 'On. Say things your own way: Claude answers, and can look things up and change them. With no internet, or when a limit is reached, JARVIS goes by its own rules.'
            : 'Off. JARVIS goes by its own fixed rules, on this device. When it’s on, Claude leads the conversation. That costs a little for each question, and needs your own key for Claude in Cloudflare.'
        }
        control={<Switch on={prefs.free} label="Talk freely" onChange={onSwitch} />}
      >
        {prefs.free && status?.talk && (
          <small className="is-warn" role="alert">
            Not ready: {WHY[status.talk] ?? WHY.other}
          </small>
        )}
        {/* (Not lists: in the Heirloom, the settings themselves are the list that is shortened to fit the page.) */}
        <div className="jv-set-sent">
          <p>
            <b>Sent to Claude:</b> what you say, the conversation so far, what you asked JARVIS to remember, and the parts of your planner a question needs. Every answer can show you what was given.
          </p>
          <p>
            <b>Kept out:</b> sound, notes, your journal and your email, and the planner’s money and health unless you switch them on here. Your own words are sent as you say them.
          </p>
        </div>
        <a href={SETUP} target="_blank" rel="noreferrer">
          Set-up steps
        </a>
      </SettingsRow>
      {prefs.free && (
        <>
          <SettingsRow
            title="Claude may see money"
            testId="jarvis-free-money"
            note={prefs.freeMoney ? 'On. Budget, bills, balances and spending are sent when a question needs them.' : 'Off. The planner’s own rules answer about money, on this device.'}
            control={<Switch on={prefs.freeMoney} label="Claude may see money" onChange={(freeMoney) => setPrefs({ freeMoney })} />}
          />
          <SettingsRow
            title="Claude may see health"
            testId="jarvis-free-health"
            note={prefs.freeHealth ? 'On. Sleep, your health log and workouts are sent when a question needs them.' : 'Off. The planner’s own rules answer about sleep, your health log and workouts, on this device.'}
            control={<Switch on={prefs.freeHealth} label="Claude may see health" onChange={(freeHealth) => setPrefs({ freeHealth })} />}
          />
          <SettingsRow title="Cost this month" testId="jarvis-cost" note={spent.asks ? `${dollars(spent.cost)} on this device, worked out from what Claude read and wrote. The Claude Console has the exact bill.` : 'Nothing yet on this device.'} />
        </>
      )}
      {(prefs.free || memory.length > 0) && (
        <SettingsRow
          title="What JARVIS remembers"
          testId="jarvis-memory"
          note={memory.length ? 'On all your devices. Claude gets this list with every question.' : 'Nothing yet. Say “Remember that …”.'}
          control={
            memory.length > 1 && (
              <button type="button" className="button button-ghost button-small" onClick={() => onForget(memory.map((m) => m.id))}>
                Forget all
              </button>
            )
          }
        >
          {memory.length > 0 && (
            <div className="jv-set-memory" role="list">
              {memory.map((m) => (
                <p key={m.id} role="listitem">
                  <span>
                    {m.text} <small>{m.createdAt && timeAgo(m.createdAt, new Date())}</small>
                  </span>
                  <button type="button" className="button button-ghost button-small" aria-label={`Forget: ${m.text}`} onClick={() => onForget([m.id])}>
                    Forget
                  </button>
                </p>
              ))}
            </div>
          )}
        </SettingsRow>
      )}
    </>
  )
}
