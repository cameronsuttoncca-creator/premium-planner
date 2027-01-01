// Settings → JARVIS, the tabs about talking freely (Step 274; tabs since Step 292): Claude (the switch, which one, what
// it cost), Access (what Claude may see and do) and Memory (what JARVIS was asked to remember).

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
  freeNotes: { title: 'Notes and journal', note: 'Also life moments, year reviews, and what you wrote on tasks and trips.' },
  freeMoney: { title: 'Money', note: 'Transactions, balances, debts, bills, the budget. It asks before saving.' },
  freeHealth: { title: 'Health', note: 'Sleep, weight, your health log and workouts.' },
  freePapers: { title: 'Your papers', note: 'The few passages that fit a question best, never the whole paper.' },
  freeWeb: { title: 'Web search', note: 'Weather, news and prices. About 1¢ a search; the search words go out.' },
  freeCalendar: { title: 'Google Calendar', note: 'Events that are only there. It can’t change them.' },
  freeDelete: { title: 'Deleting', note: 'It asks first. You can put it back from the Trash for 30 days.' },
}
const CALENDAR_WHY = {
  off: 'Your events are kept in the planner, with Google Calendar switched off, so there is nothing more to see there.',
  no: 'Google Calendar isn’t connected on this device yet. You can connect it on the Calendar page.',
}

export const Switch = ({ on, label, onChange }) => <input type="checkbox" role="switch" className="switch" checked={on} aria-label={label} onChange={() => onChange(!on)} />

const cents = (n) => (n < 0.005 ? 'under 1¢' : n < 0.995 ? `${Math.round(n * 100)}¢` : `$${n.toFixed(2)}`)
const dollars = (n) => (n < 0.01 ? 'Less than 1¢' : `About ${cents(n)}`)

/** The Claude tab. status: what's ready in Cloudflare (readStatus), or null while that isn't known. onSwitch(on): the main switch. */
export function ClaudeRows({ prefs, status, onSwitch }) {
  const spent = useSpent()
  return (
    <>
      <SettingsRow
        title="Talk freely"
        testId="jarvis-free"
        note={
          prefs.free
            ? 'Say things your own way: Claude answers, looks things up and changes them. With no internet, or past a limit, JARVIS goes by its own rules.'
            : 'Off, JARVIS goes by its own fixed rules, on this device. On, Claude leads the conversation. That costs a little for each question, and needs your own key for Claude in Cloudflare.'
        }
        control={<Switch on={prefs.free} label="Talk freely" onChange={onSwitch} />}
      >
        {prefs.free && status?.talk && (
          <small className="is-warn" role="alert">
            Not ready: {WHY[status.talk] ?? WHY.other}
          </small>
        )}
      </SettingsRow>
      {prefs.free && (
        <>
          <SettingsRow
            title="Which Claude answers"
            testId="jarvis-model"
            note={prefs.model === 'sonnet' ? 'Thinks better, and costs about 20 times as much as Haiku: roughly 2 to 10¢ a question.' : 'Quick, and well under 1¢ a question. For something harder, start with “Ask Sonnet …”.'}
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
          <SettingsRow title="Cost this month" testId="jarvis-cost" note={spent.asks ? `${dollars(spent.cost)} on this device${spent.sonnet ? ` (Haiku ${cents(spent.cost - spent.sonnet)}, Sonnet ${cents(spent.sonnet)})` : ''}, worked out from what Claude read and wrote. The Claude Console has the exact bill.` : 'Nothing yet on this device.'} />
        </>
      )}
      {/* (Not lists: in the Heirloom, the settings themselves are the list that is shortened to fit the page.) */}
      <SettingsRow title="What is sent" testId="jarvis-sent-what">
        <div className="jv-set-sent">
          <p>
            <b>To Claude:</b> what you say, as you say it, the conversation so far, what JARVIS remembers, and the parts of your planner a question needs. Every answer can show you what was given.
          </p>
          <p>
            <b>Never:</b> the sound of your voice, and your email.
          </p>
          <p>
            <b>Only when you allow it{prefs.free ? ' under Access' : ''}:</b> notes, money, health and your papers.
          </p>
        </div>
        <a href={SETUP} target="_blank" rel="noreferrer">
          Set-up steps
        </a>
      </SettingsRow>
    </>
  )
}

/** The Access tab: what Claude may see and do, each with its own switch. calendar: see JarvisRows. */
export function AccessRows({ prefs, status, calendar }) {
  const open = REACH.filter((r) => prefs[r.id]).length
  const everything = open === REACH.length
  const warning = { freePapers: !prefs.papers && 'Switch on “Reads your papers” under Papers first, and add some.', freeWeb: status?.web === 'not-found' && !status.talk && 'Not ready: the service in Cloudflare needs its newest code. Part 2 of the set-up steps says how.', freeCalendar: CALENDAR_WHY[calendar] }
  return (
    <>
      <SettingsRow
        title="Everything"
        testId="jarvis-everything"
        note={everything ? 'All of the switches below are on.' : `${open ? `${open} of ${REACH.length} are on.` : 'All off.'} What’s off isn’t sent to Claude: the planner’s own rules answer.`}
        control={<Switch on={everything} label="Everything" onChange={(on) => setPrefs(Object.fromEntries(REACH.map((r) => [r.id, on])))} />}
      />
      {REACH.map(({ id }) => (
        <SettingsRow key={id} title={DOORS[id].title} testId={`jarvis-free-${id.slice(4).toLowerCase()}`} note={DOORS[id].note} control={<Switch on={prefs[id]} label={DOORS[id].title} onChange={(on) => setPrefs({ [id]: on })} />}>
          {prefs[id] && warning[id] && (
            <small {...(id === 'freeCalendar' && calendar === 'off' ? {} : { className: 'is-warn', role: 'alert' })}>{warning[id]}</small>
          )}
        </SettingsRow>
      ))}
    </>
  )
}

/** The Memory tab: what JARVIS remembers, and past conversations. */
export function MemoryRows({ prefs, memory, talks, onForget }) {
  return (
    <>
      {prefs.free && (
        <SettingsRow
          title="Remembers your conversations"
          testId="jarvis-learn"
          note={
            prefs.learn
              ? 'A conversation goes on where it was for 12 hours. When it’s over, Haiku notes what’s worth keeping, for a small part of a cent. Say “forget this conversation” to keep nothing of one.'
              : 'Each conversation is forgotten when his window closes. He only remembers what you ask him to.'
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
      <Kept title="What JARVIS remembers" testId="jarvis-memory" note={memory.length ? `On all your devices.${prefs.free ? ' Claude gets this list with every question, without what’s about money or health while that is off.' : ''}` : 'Nothing yet. Say “Remember that …”.'} items={[...memory].reverse()} detail={(m) => `${m.learned ? 'Picked up' : 'You asked'}${m.createdAt ? `, ${timeAgo(m.createdAt, new Date())}` : ''}`} onForget={onForget} />
      {talks.length > 0 && <Kept title="Past conversations" testId="jarvis-talks" note={`Short notes, on all your devices.${prefs.free ? ' Claude gets the last few with a question, and can look for older ones.' : ''}`} items={[...talks].reverse()} detail={(t) => fromDateKey(t.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} onForget={onForget} />}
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
