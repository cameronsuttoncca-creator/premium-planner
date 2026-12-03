// The "Categories" section in Settings: add, rename, recolor, reorder and delete
// categories, and choose the default for new tasks.

import { useState } from 'react'
import {
  BILLS_CATEGORY_ID,
  CATEGORY_COLORS,
  MAX_CATEGORY_NAME,
  categoryNameProblem,
  deleteProblem,
} from '../lib/categories'
import { ArrowIcon, PencilIcon, PlusIcon, TrashIcon } from './Icons'
import { Modal } from './Modal'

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

export function CategorySettings({ categories, tasks, defaultId, onSetDefault, actions, onMessage }) {
  const [editing, setEditing] = useState(null) // category id, 'new', or null
  const [toDelete, setToDelete] = useState(null)
  const counts = {}
  for (const t of tasks) counts[t.category] = (counts[t.category] ?? 0) + 1

  return (
    <section className="card" aria-labelledby="categories-title">
      <h3 className="card-title" id="categories-title">
        Categories
      </h3>
      <p className="card-text">Rename, recolor, reorder or add categories. The order here is the order in every list.</p>

      <label className="field inline-field">
        <span className="field-label">Default for new tasks</span>
        <select value={defaultId} onChange={(e) => onSetDefault(e.target.value)} aria-label="Default category for new tasks">
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </label>

      <ul className="category-list">
        {categories.map((c, i) =>
          editing === c.id ? (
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
              {c.id === BILLS_CATEGORY_ID && <span className="badge">Bills &amp; payments</span>}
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
        {editing === 'new' && (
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

      {editing !== 'new' && (
        <button type="button" className="button button-ghost button-small" onClick={() => setEditing('new')}>
          <PlusIcon size={14} /> Add category
        </button>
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
    </section>
  )
}
