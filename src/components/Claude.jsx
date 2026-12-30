// Settings → Claude (Step 265): the switch, what Claude can and can't see, and what it changed, with Undo.

import { useState } from 'react'
import { claudeChanges } from '../lib/claudeNotes'
import { timeAgo } from '../lib/dates'
import { SettingsGroup, SettingsRow } from './SettingsCard'

const PAGE = 10

export function ClaudeRows({ data, claude, now, onMessage }) {
  const [limit, setLimit] = useState(PAGE)
  const list = claudeChanges(data)
  const flip = () => {
    if (claude.on) {
      claude.turnOff()
      onMessage({ tone: 'success', text: 'Switched off. The list for Claude and any changes still waiting are deleted from your Google Drive.' })
    } else {
      claude.turnOn()
      onMessage({ tone: 'success', text: 'Switched on. A list of your tasks, calendar items and trip dates now goes to the planner’s hidden folder in your Google Drive.' })
    }
  }
  const undo = (c) => {
    const why = claude.undo(c.id)
    onMessage(why ? { tone: 'warning', text: `Not undone: ${why}. Change it by hand instead.` } : { tone: 'success', text: `Undone: ${c.what}` })
  }
  const note = claude.on
    ? 'On, for all your devices. Claude only gets in through the connector, which needs its own setup.'
    : claude.able
      ? 'Off. Nothing is shared with Claude. Using it also needs the connector, which has its own setup.'
      : 'Off. Turn on sync first, under Devices & sync.'
  return (
    <SettingsGroup title="Claude">
      <SettingsRow
        title="Let Claude use the planner"
        testId="claude-switch"
        note={note}
        control={(claude.on || claude.able) && <input type="checkbox" role="switch" className="switch" checked={claude.on} aria-label="Let Claude use the planner" onChange={flip} />}
      >
        <ul className="claude-can">
          <li>
            <b>It can see</b> the titles, days, times and repeats of your tasks and calendar items, and the names and dates of your trips.
          </li>
          <li>
            <b>It can ask to</b> add one, move one, or tick off a task. The planner makes the change when it’s open.
          </li>
          <li>
            <b>It isn’t given</b> notes, health, your journal, or money: tasks under Finance and titles with an amount are left out. It can’t change trips or delete what you made.
          </li>
        </ul>
        {claude.on && claude.problem && (
          <small className="is-warn" role="alert">
            Not up to date: {claude.problem}
          </small>
        )}
      </SettingsRow>
      <SettingsRow title="What Claude changed" testId="claude-changes" note={list.length ? null : 'Nothing yet. Every change is listed here, with Undo.'}>
        {list.length > 0 && (
          <ul className="trash-list">
            {list.slice(0, limit).map((c) => (
              <li key={c.id} className="trash-row" data-testid="claude-change">
                <div className="trash-text">
                  <span className="trash-name">{c.state === 'refused' ? `Not done: ${c.what}` : c.what}</span>
                  <span className="setting-note">
                    {timeAgo(c.at, now)}
                    {c.state === 'undone' && ' · undone'}
                    {c.state === 'refused' && c.why && ` · ${c.why}`}
                  </span>
                </div>
                {c.state === 'done' && c.undo && (
                  <div className="trash-actions">
                    <button type="button" className="button button-ghost button-small" onClick={() => undo(c)} aria-label={`Undo: ${c.what}`}>
                      Undo
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
        {list.length > limit && (
          <button type="button" className="text-button" onClick={() => setLimit(limit + PAGE)}>
            Show more
          </button>
        )}
      </SettingsRow>
    </SettingsGroup>
  )
}
