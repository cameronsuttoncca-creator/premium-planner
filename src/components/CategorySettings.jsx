// The "Categories" section in Settings: add, rename, recolor, reorder and delete
// categories, and choose the default for new tasks.

import { useState } from 'react'
import {
  CATEGORY_COLORS,
  MAX_CATEGORY_NAME,
  categoryNameProblem,
  deleteProblem,
} from '../lib/categories'
import { ArrowIcon, ChevronIcon, PencilIcon, PlusIcon, TrashIcon } from './Icons'
import { Modal } from './Modal'
import { SettingsRow } from './SettingsCard'
import { useNarrowScreen } from '../hooks/useNarrowScreen'

function ColorPicker({ value, onChange }) {
  return (
    <div className="swatches small" role="group" aria-label="Color">
      {CATEGORY_COLORS.map((c, i) => (
        <button
          key={c}
          type="button"
          className={`swatch ${value === c ? 'is-selected' : ''}`}
          style={{ background: c }}
          onClick={() => onChange(c)}
          aria-label={`Color ${i + 1}`}
          aria-pressed={value === c}
        />
      ))}
    </div>
  )
}

/** The inline form used both to add a category and to edit one. */
function CategoryEditor({ list, category, onSave, onCancel }) {
  const [label, setLabel] = useState(category?.label ?? '')
  // New categories start with the first color no other category uses.
  const [color, setColor] = useState(
    category?.color ?? CATEGORY_COLORS.find((c) => !list.some((x) => x.color === c)) ?? CATEGORY_COLORS[0],
  )
  const [error, setError] = useState('')
  const submit = (e) => {
    e.preventDefault()
    const problem = categoryNameProblem(list, label, category?.id)
    if (problem) return setError(problem)
    onSave({ label, color })
  }
  return (
    <form className="category-editor" onSubmit={submit} noValidate>
      <div className="category-editor-row">
        <span className="dot big" style={{ background: color }} />
        <input
          type="text"
          value={label}
          onChange={(e) => {
            setLabel(e.target.value)
            if (error) setError('')
          }}
          placeholder="Category name"
          aria-label="Category name"
          maxLength={MAX_CATEGORY_NAME}
          autoFocus
          aria-invalid={Boolean(error)}
          onKeyDown={(e) => e.key === 'Escape' && (e.preventDefault(), onCancel())}
        />
        <button type="button" className="button button-ghost button-small" onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className="button button-primary button-small">
          {category ? 'Save' : 'Add'}
        </button>
      </div>
      {error && <span className="field-error">{error}</span>}
      <ColorPicker value={color} onChange={setColor} />
    </form>
  )
}

function DeleteCategoryDialog({ category, list, taskCount, onCancel, onConfirm }) {
  const others = list.filter((c) => c.id !== category.id)
  const [moveTo, setMoveTo] = useState(others.some((c) => c.id === 'other') ? 'other' : others[0].id)
  return (
    <Modal title="Delete category?" onClose={onCancel} width={440} labelledBy="delete-category-title">
      <p className="modal-message">
        {taskCount === 0
          ? `"${category.label}" will be deleted. No tasks use it.`
          : `${taskCount} ${taskCount === 1 ? 'task uses' : 'tasks use'} "${category.label}". Choose where to move ${taskCount === 1 ? 'it' : 'them'} before deleting.`}
      </p>
      {taskCount > 0 && (
        <label className="field">
          <span className="field-label">Move tasks to</span>
          <select value={moveTo} onChange={(e) => setMoveTo(e.target.value)} aria-label="Move tasks to">
            {others.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="modal-actions">
        <button type="button" className="button button-ghost" onClick={onCancel}>
          Cancel
        </button>
        <button type="button" className="button button-danger" onClick={() => onConfirm(moveTo)} autoFocus>
          {taskCount > 0 ? 'Move tasks & delete' : 'Delete category'}
        </button>
      </div>
    </Modal>
  )
}

/**
 * Phone only: the full-screen form you get by tapping a category row (or Add category).
 * Name, colour, Move up / Move down and Delete are all here as big buttons.
 */
function CategorySheet({ list, category, defaultId, onSave, onMove, onDelete, onClose }) {
  const [label, setLabel] = useState(category?.label ?? '')
  const [color, setColor] = useState(
    category?.color ?? CATEGORY_COLORS.find((c) => !list.some((x) => x.color === c)) ?? CATEGORY_COLORS[0],
  )
  const [error, setError] = useState('')
  const index = category ? list.findIndex((c) => c.id === category.id) : -1
  const cantDelete = category ? deleteProblem(list, category.id, defaultId) : null
  const submit = (e) => {
    e.preventDefault()
    const problem = categoryNameProblem(list, label, category?.id)
    if (problem) return setError(problem)
    onSave({ label, color })
  }
  return (
    <Modal title={category ? 'Edit category' : 'New category'} onClose={onClose} labelledBy="category-sheet-title">
      <form className="category-sheet" onSubmit={submit} noValidate>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            type="text"
            value={label}
            onChange={(e) => {
              setLabel(e.target.value)
              if (error) setError('')
            }}
            placeholder="Category name"
            maxLength={MAX_CATEGORY_NAME}
            aria-invalid={Boolean(error)}
          />
          {error && <span className="field-error">{error}</span>}
        </label>
        <div className="field">
          <span className="field-label">Colour</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        {category && (
          <div className="field">
            <span className="field-label">
              Position: {index + 1} of {list.length}
            </span>
            <div className="button-row">
              <button type="button" className="button button-ghost" onClick={() => onMove(-1)} disabled={index === 0}>
                <ArrowIcon dir="left" size={16} className="rotate-90" /> Move up
              </button>
              <button
                type="button"
                className="button button-ghost"
                onClick={() => onMove(1)}
                disabled={index === list.length - 1}
              >
                <ArrowIcon size={16} className="rotate-90" /> Move down
              </button>
            </div>
          </div>
        )}
        {category && (
          <div className="field">
            <button type="button" className="button button-danger-ghost" onClick={onDelete} disabled={Boolean(cantDelete)}>
              <TrashIcon size={16} /> Delete category
            </button>
            {cantDelete && <span className="field-hint">{cantDelete}</span>}
          </div>
        )}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {category ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

export function CategorySettings({ categories, tasks, defaultId, onSetDefault, actions, onMessage }) {
  const [editing, setEditing] = useState(null) // category id, 'new', or null
  const [toDelete, setToDelete] = useState(null)
  const narrow = useNarrowScreen()
  const counts = {}
  for (const t of tasks) counts[t.category] = (counts[t.category] ?? 0) + 1

  return (
    <>
      <SettingsRow
        title="Default for new tasks"
        note="The category a new task starts with."
        control={
          <select value={defaultId} onChange={(e) => onSetDefault(e.target.value)} aria-label="Default category for new tasks">
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        }
      />
      <SettingsRow
        title={`${categories.length} ${categories.length === 1 ? 'category' : 'categories'}`}
        id="categories-title"
        note="Rename, recolor, reorder or add. The order here is the order in every list."
        control={
          editing !== 'new' && (
            <button type="button" className="button button-ghost button-small" onClick={() => setEditing('new')}>
              <PlusIcon size={14} /> Add category
            </button>
          )
        }
      >

      <ul className="category-list">
        {categories.map((c, i) =>
          narrow ? (
            <li key={c.id} className="category-row is-tappable" data-testid="category-row">
              <button type="button" className="category-open" onClick={() => setEditing(c.id)} aria-label={`Edit "${c.label}"`}>
                <span className="dot big" style={{ background: c.color }} />
                <span className="category-name">{c.label}</span>
                {c.id === defaultId && <span className="badge">Default</span>}
                <span className="category-count">
                  {counts[c.id] ?? 0} {(counts[c.id] ?? 0) === 1 ? 'task' : 'tasks'}
                </span>
                <ChevronIcon size={16} className="category-chevron" />
              </button>
            </li>
          ) : editing === c.id ? (
            <li key={c.id} className="category-row is-editing">
              <CategoryEditor
                list={categories}
                category={c}
                onCancel={() => setEditing(null)}
                onSave={(fields) => {
                  actions.edit(c.id, fields)
                  setEditing(null)
                  onMessage(`Saved "${fields.label.trim()}".`)
                }}
              />
            </li>
          ) : (
            <li key={c.id} className="category-row" data-testid="category-row">
              <span className="dot big" style={{ background: c.color }} />
              <span className="category-name">{c.label}</span>
              {c.id === defaultId && <span className="badge">Default</span>}
              <span className="category-count">
                {counts[c.id] ?? 0} {(counts[c.id] ?? 0) === 1 ? 'task' : 'tasks'}
              </span>
              <span className="category-actions">
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => actions.move(c.id, -1)}
                  disabled={i === 0}
                  aria-label={`Move "${c.label}" up`}
                >
                  <ArrowIcon dir="left" size={16} className="rotate-90" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => actions.move(c.id, 1)}
                  disabled={i === categories.length - 1}
                  aria-label={`Move "${c.label}" down`}
                >
                  <ArrowIcon size={16} className="rotate-90" />
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setEditing(c.id)}
                  aria-label={`Edit "${c.label}"`}
                >
                  <PencilIcon size={16} />
                </button>
                <button
                  type="button"
                  className="icon-button danger"
                  onClick={() => setToDelete(c)}
                  disabled={Boolean(deleteProblem(categories, c.id, defaultId))}
                  aria-label={`Delete "${c.label}"`}
                  title={deleteProblem(categories, c.id, defaultId) ?? 'Delete'}
                >
                  <TrashIcon size={16} />
                </button>
              </span>
            </li>
          ),
        )}
        {editing === 'new' && !narrow && (
          <li className="category-row is-editing">
            <CategoryEditor
              list={categories}
              onCancel={() => setEditing(null)}
              onSave={(fields) => {
                actions.add(fields)
                setEditing(null)
                onMessage(`Added "${fields.label.trim()}".`)
              }}
            />
          </li>
        )}
      </ul>

      </SettingsRow>

      {narrow && editing && (
        <CategorySheet
          list={categories}
          category={categories.find((c) => c.id === editing)}
          defaultId={defaultId}
          onClose={() => setEditing(null)}
          onMove={(dir) => actions.move(editing, dir)}
          onDelete={() => {
            setToDelete(categories.find((c) => c.id === editing))
            setEditing(null)
          }}
          onSave={(fields) => {
            if (editing === 'new') actions.add(fields)
            else actions.edit(editing, fields)
            setEditing(null)
            onMessage(`${editing === 'new' ? 'Added' : 'Saved'} "${fields.label.trim()}".`)
          }}
        />
      )}

      {toDelete && (
        <DeleteCategoryDialog
          category={toDelete}
          list={categories}
          taskCount={counts[toDelete.id] ?? 0}
          onCancel={() => setToDelete(null)}
          onConfirm={(moveTo) => {
            const n = counts[toDelete.id] ?? 0
            const target = categories.find((c) => c.id === moveTo)
            actions.remove(toDelete.id, moveTo)
            setToDelete(null)
            onMessage(n ? `Deleted "${toDelete.label}" and moved ${n} ${n === 1 ? 'task' : 'tasks'} to ${target.label}.` : `Deleted "${toDelete.label}".`)
          }}
        />
      )}
    </>
  )
}
