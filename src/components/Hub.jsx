// Step 92 (phone only): a section hub — Money, Planner or Life (design NV1). A summary card on top,
// then one row per page with its key number; tap a row to open the page. The Planner hub also
// lists your projects, and the Life hub has Settings in its own card at the bottom.

import { GROUPS } from './navGroups'
import { lifeHub, moneyHub, plannerHub, HUB_TITLES } from '../lib/phoneHubs'
import { PlusIcon } from './Icons'

const ITEMS = Object.fromEntries(GROUPS.flatMap((g) => g.items).map((i) => [i.id, i]))

function Chevron() {
  return (
    <svg className="hub-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M9 6l6 6-6 6" />
    </svg>
  )
}

function HubRow({ row, onSelect }) {
  const item = ITEMS[row.id]
  const { Icon } = item
  return (
    <li>
      <button type="button" className="hub-row" onClick={() => onSelect(row.id)} data-testid={`hub-row-${row.id}`}>
        <span className="hub-icon">
          <Icon size={20} />
        </span>
        <span className="hub-text">
          <span className="hub-label">{item.label}</span>
          {row.sub && <span className="hub-sub">{row.sub}</span>}
        </span>
        {(row.value || row.valueSub) && (
          <span className="hub-value">
            {row.value && <span className={`hub-num ${row.tone ? `tone-${row.tone}` : ''}`}>{row.value}</span>}
            {row.valueSub && <span className={`hub-num-sub ${row.valueTone ? `tone-${row.valueTone}` : ''}`}>{row.valueSub}</span>}
          </span>
        )}
        <Chevron />
      </button>
    </li>
  )
}

function Summary({ s }) {
  return (
    <section className={`hub-summary ${s.tone ? `tone-${s.tone}` : ''}`} data-testid="hub-summary">
      <p className="hub-eyebrow">{s.eyebrow}</p>
      <p className="hub-big">
        <strong>{s.big}</strong> <span>{s.unit}</span>
        {s.badge && <span className="hub-badge">{s.badge}</span>}
      </p>
      {s.pct != null && (
        <span className="hub-bar" aria-hidden="true">
          <span style={{ width: `${s.pct}%` }} />
        </span>
      )}
      {s.line && <p className="hub-line">{s.line}</p>}
      {s.line2 && (
        <p className="hub-line" data-testid="hub-kept">
          {s.line2}
        </p>
      )}
    </section>
  )
}

export function Hub({ safe = null, hub, data, today, upcoming = 0, syncOn = false, projects, projectCounts, onSelect, onNewProject }) {
  const model =
    hub === 'money'
      ? moneyHub({ budget: data.budget, bills: data.bills, paychecks: data.paychecks, safe }, today)
      : hub === 'planner'
        ? plannerHub({ tasks: data.tasks, habits: data.habits, dates: data.dates, notes: data.notes }, today, { upcoming })
        : lifeHub({ health: data.health, travel: data.travel, books: data.books, recipes: data.recipes, learning: data.learning }, today, { syncOn })
  return (
    <div className="hub" data-testid={`hub-${hub}`}>
      <h1 className="visually-hidden">{HUB_TITLES[hub]}</h1>
      {model.summary && <Summary s={model.summary} />}
      <ul className="hub-list" aria-label={`${HUB_TITLES[hub]} pages`}>
        {model.rows.map((row) => (
          <HubRow key={row.id} row={row} onSelect={onSelect} />
        ))}
      </ul>
      {hub === 'planner' && (
        <section className="hub-projects" aria-label="Projects">
          <div className="hub-heading-row">
            <h2 className="hub-heading">Projects</h2>
            <button type="button" className="hub-heading-link" onClick={() => onSelect('projects')}>
              All projects ›
            </button>
          </div>
          <ul className="hub-list">
            {projects.active.map((p) => (
              <li key={p.id}>
                <button type="button" className="hub-row is-project" onClick={() => onSelect(`project:${p.id}`)} style={{ '--project': p.color }}>
                  <span className="hub-icon">
                    <span className="diamond" aria-hidden="true" />
                  </span>
                  <span className="hub-text">
                    <span className="hub-label">{p.name}</span>
                  </span>
                  {projectCounts[p.id] > 0 && (
                    <span className="hub-value">
                      <span className="hub-num">{projectCounts[p.id]}</span>
                    </span>
                  )}
                  <Chevron />
                </button>
              </li>
            ))}
            <li>
              <button type="button" className="hub-row is-add" onClick={onNewProject}>
                <span className="hub-icon">
                  <PlusIcon size={18} />
                </span>
                <span className="hub-text">
                  <span className="hub-label">New project</span>
                </span>
              </button>
            </li>
          </ul>
        </section>
      )}
      {model.settings && (
        <ul className="hub-list" aria-label="Settings">
          <HubRow row={model.settings} onSelect={onSelect} />
        </ul>
      )}
    </div>
  )
}
