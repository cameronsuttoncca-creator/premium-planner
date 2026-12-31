// Settings → JARVIS, the part about talking freely (Step 274): the switch, what Claude may know, what it cost,
// and what JARVIS was asked to remember.

import { useState } from 'react'
import { WHY, useSpent } from '../../lib/jarvis/cloud'
import { MODELS } from '../../lib/jarvis/models'
import { REACH, setPrefs } from '../../lib/jarvis/prefs'
import { wipeTalk } from '../../lib/jarvis/talk'
import { fromDateKey, timeAgo } from '../../lib/dates'
import { SettingsRow } from '../SettingsCard'
import { Pills } from './Pills'

const SETUP = 'https://github.com/cameronsuttoncca-creator/premium-planner/blob/main/service/JARVIS-SETUP.md'

/** What each switch opens, in the words of Settings (Step 277). The order is the one of REACH. */
const DOORS = {
  freeNotes: {
    title: 'Claude may read notes and journal',
    on: 'On. Notes, life moments, year reviews, and what you wrote on tasks and trips are sent when a question needs them.',
    off: 'Off. Your notes and what you wrote on tasks and trips stay out.',
  },
  freeMoney: {
    title: 'Claude may see money',
    on: 'On. Transactions, balances, debts, bills and the budget are sent when a question needs them. It still asks before saving anything.',
    off: 'Off. The planner’s own rules answer about money, on this device.',
  },
  freeHealth: {
    title: 'Claude may see health',
    on: 'On. Sleep, weight, your health log and workouts are sent when a question needs them.',
    off: 'Off. The planner’s own rules answer about sleep, your health log and workouts, on this device.',
  },
  freePapers: {
    title: 'Claude may read your papers',
    on: 'On. When a question needs them, the few passages that fit best are sent, not the whole paper. They show next to the answer.',
    off: 'Off. JARVIS shows you the passage that fits best, on this device, and Claude isn’t told what’s in it.',
  },
  freeWeb: {
    title: 'Claude may search the web',
    on: 'On. For weather, opening hours, news and prices. About 1¢ a search. What it searches for goes out; its sources show under the answer.',
    off: 'Off. Claude answers from what it knows.',
  },
  freeCalendar: {
    title: 'Claude may see Google Calendar',
    on: 'On. Events that are only in Google Calendar are looked at too. It can’t change them.',
    off: 'Off. Only the events kept in the planner count.',
  },
  freeDelete: {
    title: 'JARVIS may delete',
    on: 'On. It says exactly what would go and waits for your yes. It goes to the Trash, where you can put it back for 30 days.',
    off: 'Off. You delete things yourself, on their page.',
  },
}
const CALENDAR_WHY = {
  off: 'Your events are kept in the planner, with Google Calendar switched off, so there is nothing more to see there.',
  no: 'Google Calendar isn’t connected on this device yet. You can connect it on the Calendar page.',
}

export const Switch = ({ on, label, onChange }) => <input type="checkbox" role="switch" className="switch" checked={on} aria-label={label} onChange={() => onChange(!on)} />

const cents = (n) => (n < 0.005 ? 'under 1¢' : n < 0.995 ? `${Math.round(n * 100)}¢` : `$${n.toFixed(2)}`)
const dollars = (n) => (n < 0.01 ? 'Less than 1¢' : `About ${cents(n)}`)

/** calendar: see JarvisRows. status: what's ready in Cloudflare (readStatus), or null while that isn't known. onSwitch(on): the main switch. */
export function FreeRows({ prefs, status, memory, talks, calendar, onForget, onSwitch }) {
  const spent = useSpent()
  const open = REACH.filter((r) => prefs[r.id]).length
  const everything = open === REACH.length
  const warning = { freePapers: !prefs.papers && 'Switch on “Reads your papers” below first, and add some.', freeWeb: status?.web === 'not-found' && !status.talk && 'Not ready: the service in Cloudflare needs its newest code. Part 2 of the set-up steps says how.', freeCalendar: CALENDAR_WHY[calendar] }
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
            <b>Sent to Claude:</b> what you say, the conversation so far, what JARVIS remembers, and the parts of your planner a question needs. Every answer can show you what was given.
          </p>
          <p>
            <b>Always kept out:</b> the sound of your voice, and your email. Notes, money, health and your papers are kept out too, until you switch them on here. Your own words are sent as you say them.
          </p>
        </div>
        <a href={SETUP} target="_blank" rel="noreferrer">
          Set-up steps
        </a>
      </SettingsRow>
      {prefs.free && (
        <>
          <SettingsRow
            title="Which Claude answers"
            testId="jarvis-model"
            note={
              prefs.model === 'sonnet'
                ? 'Sonnet, on this device. It thinks better and costs about 20 times as much as Haiku, roughly 2 to 10¢ a question. Say “switch to Haiku” to go back.'
                : 'Haiku, on this device: quick, and well under 1¢ a question. For something harder, start with “Ask Sonnet …”, or say “switch to Sonnet”.'
            }
          >
            <div className="jv-set-looks">
              <Pills name="jarvis-model" label="Which Claude answers" options={MODELS} value={prefs.model} onPick={(model) => setPrefs({ model })} />
            </div>
            {prefs.model === 'sonnet' && status?.sonnet === 'not-found' && !status.talk && (
              <small className="is-warn" role="alert">
                Haiku still answers: the service in Cloudflare needs its newest code for Sonnet. Part 2 of the set-up steps says how.
              </small>
            )}
          </SettingsRow>
          <SettingsRow
            title="Everything"
            testId="jarvis-everything"
            note={everything ? 'On. All of the switches below are on.' : `${open ? `${open} of ${REACH.length} are on.` : 'Off.'} Switches on all of these at once: notes and journal, money, health, your papers, the web, Google Calendar, and deleting.`}
            control={<Switch on={everything} label="Everything" onChange={(on) => setPrefs(Object.fromEntries(REACH.map((r) => [r.id, on])))} />}
          />
          {REACH.map(({ id }) => (
            <SettingsRow key={id} title={DOORS[id].title} testId={`jarvis-free-${id.slice(4).toLowerCase()}`} note={prefs[id] ? DOORS[id].on : DOORS[id].off} control={<Switch on={prefs[id]} label={DOORS[id].title} onChange={(on) => setPrefs({ [id]: on })} />}>
              {prefs[id] && warning[id] && (
                <small {...(id === 'freeCalendar' && calendar === 'off' ? {} : { className: 'is-warn', role: 'alert' })}>{warning[id]}</small>
              )}
            </SettingsRow>
          ))}
          <SettingsRow title="Say “One moment”" testId="jarvis-fill" note="When an answer takes longer than a moment, it says so instead of staying silent." control={<Switch on={prefs.fill} label="Say “One moment”" onChange={(fill) => setPrefs({ fill })} />} />
          <SettingsRow title="Cost this month" testId="jarvis-cost" note={spent.asks ? `${dollars(spent.cost)} on this device${spent.sonnet ? ` (Haiku ${cents(spent.cost - spent.sonnet)}, Sonnet ${cents(spent.sonnet)})` : ''}, worked out from what Claude read and wrote. The Claude Console has the exact bill.` : 'Nothing yet on this device.'} />
        </>
      )}
      {prefs.free && (
        <SettingsRow
          title="Remembers your conversations"
          testId="jarvis-learn"
          note={
            prefs.learn
              ? 'On. A conversation goes on where it was for 12 hours, on this device. When it’s over, Haiku makes a short note of it, and picks up what’s worth knowing about you. That costs a small part of a cent. Say “forget this conversation” to keep nothing of one.'
              : 'Off. Each conversation is forgotten when his window closes. JARVIS only remembers what you ask him to.'
          }
          control={
            <Switch
              on={prefs.learn}
              label="Remembers your conversations"
              onChange={(learn) => {
                if (!learn) wipeTalk()
                setPrefs({ learn })
              }}
            />
          }
        />
      )}
      {(prefs.free || memory.length > 0) && (
        <Kept title="What JARVIS remembers" testId="jarvis-memory" note={memory.length ? 'On all your devices. Claude gets this list with every question, without what’s about money or health while that is off.' : 'Nothing yet. Say “Remember that …”.'} items={[...memory].reverse()} detail={(m) => `${m.learned ? 'Picked up' : 'You asked'}${m.createdAt ? `, ${timeAgo(m.createdAt, new Date())}` : ''}`} onForget={onForget} />
      )}
      {talks.length > 0 && <Kept title="Past conversations" testId="jarvis-talks" note="Short notes, on all your devices. Claude gets the last few with a question, and can look for older ones." items={[...talks].reverse()} detail={(t) => fromDateKey(t.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} onForget={onForget} />}
    </>
  )
}

const SHOWN = 5
/** A list of what's remembered, the newest first, each with a way to take it off. */
function Kept({ title, testId, note, items, detail, onForget }) {
  const [all, setAll] = useState(false)
  const [sure, setSure] = useState(false)
  return (
    <SettingsRow
      title={title}
      testId={testId}
      note={note}
      control={
        items.length > 1 && (
          <button type="button" className={`button button-small ${sure ? 'button-danger' : 'button-ghost'}`} onBlur={() => setSure(false)} onClick={() => (sure ? (setSure(false), onForget(items.map((m) => m.id))) : setSure(true))}>
            {sure ? `Forget all ${items.length}?` : 'Forget all'}
          </button>
        )
      }
    >
      {items.length > 0 && (
        <div className="jv-set-memory" role="list">
          {(all ? items : items.slice(0, SHOWN)).map((m) => (
            <p key={m.id} role="listitem">
              <span>
                {m.text} <small>{detail(m)}</small>
              </span>
              <button type="button" className="button button-ghost button-small" aria-label={`Forget: ${m.text}`} onClick={() => onForget([m.id])}>
                Forget
              </button>
            </p>
          ))}
        </div>
      )}
      {items.length > SHOWN && (
        <button type="button" className="button button-ghost button-small" onClick={() => setAll(!all)}>
          {all ? 'Show fewer' : `Show all ${items.length}`}
        </button>
      )}
    </SettingsRow>
  )
}
