// Recipes (Step 91, design RC2 "Cookbook"): a searchable list of recipes on the left, grouped
// by section, and the chosen recipe open as a page on the right (times, nutrition, ingredients,
// steps, storage, swaps, the cook's tip, freezer details, a star and your notes). The same space
// also shows the grocery list and the weekly meal plan. "Start cooking" opens one big step at a
// time and keeps the screen on. On a phone the list and the page are two screens.

import { useEffect, useMemo, useState } from 'react'
import {
  DAYS,
  DIFFICULTIES,
  HIGH_PROTEIN,
  MEALS,
  RECIPE_SECTIONS,
  addToGrocery,
  cellLabel,
  filterRecipes,
  groceryGroups,
  isHeading,
  linesToText,
  minutesText,
  planRecipeIds,
  planSummary,
  recipeCounts,
  recipeKey,
  sectionLabel,
  sortRecipes,
} from '../lib/recipes'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { PlusIcon, RecipeIcon, SearchIcon } from './Icons'
import { ConfirmDialog, Modal } from './Modal'
import { GroupTitle, PhoneRow, Rows } from './MoneyPhone'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const difficultyLabel = (id) => DIFFICULTIES.find((d) => d.id === id)?.label ?? ''

function Star({ on }) {
  return (
    <span className={`recipe-star ${on ? 'is-on' : ''}`} aria-hidden="true">
      ★
    </span>
  )
}

/**
 * `recipes`: { items, plan, grocery }
 * `actions`: { add, edit, remove, setCell, clearPlan, addToGrocery, addGroceryItem, toggleGrocery, removeGrocery, clearGrocery }
 */
export function RecipesView({ recipes, startAdding = false, actions }) {
  const narrow = useNarrowScreen()
  const items = recipes.items
  const byId = useMemo(() => new Map(items.map((r) => [r.id, r])), [items])
  const sorted = useMemo(() => sortRecipes(items), [items])
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  // The right side: { kind: 'recipe', id } | { kind: 'grocery' } | { kind: 'plan' } | null (phone list).
  const [pane, setPane] = useState(() => (narrow || !sorted.length ? null : { kind: 'recipe', id: sorted[0].id }))
  const [form, setForm] = useState(startAdding ? { recipe: null } : null)
  const [toDelete, setToDelete] = useState(null)
  const [cooking, setCooking] = useState(null)
  const [flash, setFlash] = useState('')

  const shown = filterRecipes(sorted, filter, query)
  const counts = recipeCounts(items)
  const selected = pane?.kind === 'recipe' ? byId.get(pane.id) ?? null : null
  const groceryLeft = recipes.grocery.filter((g) => !g.done).length

  useEffect(() => {
    if (!flash) return undefined
    const t = setTimeout(() => setFlash(''), 4000)
    return () => clearTimeout(t)
  }, [flash])

  const addToList = (list) => {
    const { added } = addToGrocery(recipes.grocery, list)
    actions.addToGrocery(list.map((r) => r.id))
    setFlash(added ? `${plural(added, 'item')} added to your grocery list.` : 'Those items are already on your grocery list.')
  }

  const chipList = [
    { id: 'all', label: 'All' },
    ...RECIPE_SECTIONS.filter((s) => counts[s.id] || filter === s.id),
    { id: 'favorite', label: '★ Favourites' },
    { id: 'freezer', label: '❄ Freezer' },
    { id: 'protein', label: `High protein` },
  ]
  const chips = (
    <div className="category-chips recipe-chips" role="group" aria-label="Show recipes">
      {chipList.map((c) => (
        <button
          key={c.id}
          type="button"
          className="category-chip"
          aria-pressed={filter === c.id}
          title={c.id === 'protein' ? `${HIGH_PROTEIN} g of protein or more a serving` : undefined}
          onClick={() => setFilter(filter === c.id && c.id !== 'all' ? 'all' : c.id)}
        >
          {c.label}
          <span className="category-chip-count">{counts[c.id] ?? 0}</span>
        </button>
      ))}
    </div>
  )

  const groups = RECIPE_SECTIONS.map((s) => ({ ...s, list: shown.filter((r) => r.section === s.id) })).filter((g) => g.list.length)
  const list = (
    <section className="dash-card recipe-list-card" aria-label="All recipes">
      {!narrow && <label className="notes-search">
        <SearchIcon size={15} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search recipes or ingredients" aria-label="Search recipes" />
      </label>}
      {shown.length === 0 ? (
        <p className="notes-empty-list">{items.length === 0 ? 'No recipes yet.' : 'No recipes match.'}</p>
      ) : (
        groups.map((g) => (
          <div key={g.id} className="recipe-group">
            <h2 className="recipe-group-title">{g.label}</h2>
            <ul className="recipe-list">
              {g.list.map((r) => (
                <li key={r.id}>
                  <button
                    type="button"
                    className={`recipe-item ${r.id === selected?.id ? 'is-selected' : ''}`}
                    aria-current={r.id === selected?.id ? 'true' : undefined}
                    onClick={() => setPane({ kind: 'recipe', id: r.id })}
                    data-testid="recipe-item"
                  >
                    <span className="recipe-item-name">{r.name}</span>
                    <span className="recipe-item-meta">
                      {[minutesText(r.totalMin), r.calories !== null && `${r.calories} cal`, r.protein !== null && `${r.protein} g protein`].filter(Boolean).join(' · ')}
                    </span>
                    <span className="recipe-item-marks">
                      {r.freezerLife && (
                        <span className="recipe-freezer-mark" title={`Freezes for ${r.freezerLife}`}>
                          ❄<span className="visually-hidden"> Freezes</span>
                        </span>
                      )}
                      {r.favorite && (
                        <>
                          <Star on />
                          <span className="visually-hidden"> Favourite</span>
                        </>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))
      )}
    </section>
  )

  // Step 99 (RC1): on a phone with no search or filter, the list starts with sections as rows.
  const phoneHome = narrow && !pane && filter === 'all' && !query
  const favourites = sorted.filter((r) => r.favorite)
  const phoneTop = narrow && !pane && (
    <div className="recipe-phone-top">
      <label className="notes-search">
        <SearchIcon size={15} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${plural(items.length, 'recipe')} or ingredients`} aria-label="Search recipes" />
      </label>
      <div className="recipe-phone-buttons">
        <button type="button" className="button button-ghost" onClick={() => setPane({ kind: 'grocery' })}>
          <span aria-hidden="true">🛒</span> Grocery list{groceryLeft ? ` · ${groceryLeft}` : ''}
        </button>
        <button type="button" className="button button-ghost" onClick={() => setPane({ kind: 'plan' })}>
          <span aria-hidden="true">📅</span> This week
        </button>
      </div>
    </div>
  )
  const phoneSections = phoneHome && (
    <div className="recipe-phone-home" data-testid="recipe-phone-home">
      {favourites.length > 0 && (
        <>
          <div className="phone-group-head">
            <GroupTitle>Favourites</GroupTitle>
            <span className="phone-group-note">{favourites.length}</span>
          </div>
          <Rows label="Favourites" testId="recipe-phone-favourites">
            {favourites.slice(0, 4).map((r) => (
              <PhoneRow
                key={r.id}
                title={`★ ${r.name}`}
                sub={[sectionLabel(r.section), minutesText(r.totalMin), r.protein !== null && `${r.protein} g protein`, r.freezerLife && '❄ freezes'].filter(Boolean).join(' · ')}
                onClick={() => setPane({ kind: 'recipe', id: r.id })}
                testId="recipe-item"
              />
            ))}
          </Rows>
          {favourites.length > 4 && (
            <button type="button" className="text-button phone-more" onClick={() => setFilter('favorite')}>
              All {favourites.length} favourites ›
            </button>
          )}
        </>
      )}
      <GroupTitle>Sections</GroupTitle>
      {items.length === 0 ? (
        <p className="phone-empty">No recipes yet. Add your own, or load your cookbook in Settings → Your data → Import recipes.</p>
      ) : (
        <Rows label="Sections" testId="recipe-phone-sections">
          {RECIPE_SECTIONS.filter((sec) => counts[sec.id]).map((sec) => (
            <PhoneRow key={sec.id} title={sec.label} num={counts[sec.id]} onClick={() => setFilter(sec.id)} testId="recipe-phone-section" />
          ))}
        </Rows>
      )}
      <button type="button" className="button button-primary phone-wide-button" onClick={() => setForm({ recipe: null })}>
        <PlusIcon size={15} /> Add recipe
      </button>
    </div>
  )
  const phoneFilterBack = narrow && !pane && !phoneHome && (
    <button
      type="button"
      className="button button-ghost button-small note-back"
      onClick={() => {
        setFilter('all')
        setQuery('')
      }}
    >
      <span aria-hidden="true">‹</span> {filter === 'all' ? 'Clear search' : `${chipList.find((c) => c.id === filter)?.label ?? 'All'} · all sections`}
    </button>
  )

  const back = narrow && (
    <button type="button" className="button button-ghost button-small note-back" onClick={() => setPane(null)}>
      <span aria-hidden="true">‹</span> All recipes
    </button>
  )

  let page
  if (pane?.kind === 'grocery') {
    page = <GroceryPane recipes={recipes} byId={byId} back={back} actions={actions} onAddPlan={(list) => addToList(list)} />
  } else if (pane?.kind === 'plan') {
    page = <PlanPane recipes={recipes} byId={byId} back={back} actions={actions} onOpen={(id) => setPane({ kind: 'recipe', id })} onShop={addToList} />
  } else if (selected) {
    page = (
      <RecipePage
        key={selected.id}
        recipe={selected}
        narrow={narrow}
        back={back}
        onEdit={() => setForm({ recipe: selected })}
        onFavorite={() => actions.edit(selected.id, { favorite: !selected.favorite })}
        onNotes={(notes) => actions.edit(selected.id, { notes })}
        onCook={() => setCooking(selected)}
        onShop={() => addToList([selected])}
      />
    )
  } else {
    page = (
      <section className="dash-card note-page is-empty recipe-empty" aria-label="No recipe open">
        <RecipeIcon size={28} />
        <p>
          {items.length === 0
            ? 'Add your own recipes, or load your cookbook from a file in Settings → Your data → Import recipes.'
            : 'Pick a recipe on the left.'}
        </p>
        <button type="button" className="button button-primary" onClick={() => setForm({ recipe: null })}>
          <PlusIcon size={15} /> Add recipe
        </button>
      </section>
    )
  }

  const showList = !narrow || !pane

  return (
    <div className="view recipes-view is-wide">
      <header className="view-header">
        <div>
          <p className="eyebrow">Life</p>
          <h1>Recipes</h1>
          <p className="subtitle" data-testid="recipes-subtitle">
            {items.length === 0 ? 'Your cookbook, meal plan and grocery list.' : `${plural(items.length, 'recipe')}${counts.favorite ? ` · ${counts.favorite} favourite${counts.favorite === 1 ? '' : 's'}` : ''}`}
          </p>
        </div>
        <div className="recipe-header-actions">
          <button type="button" className="button button-ghost" aria-pressed={pane?.kind === 'grocery'} onClick={() => setPane({ kind: 'grocery' })}>
            <span aria-hidden="true">🛒</span> Grocery list{groceryLeft ? ` (${groceryLeft})` : ''}
          </button>
          <button type="button" className="button button-ghost" aria-pressed={pane?.kind === 'plan'} onClick={() => setPane({ kind: 'plan' })}>
            <span aria-hidden="true">📅</span> Meal plan
          </button>
          <button type="button" className="button button-primary" onClick={() => setForm({ recipe: null })}>
            <PlusIcon size={15} /> Add recipe
          </button>
        </div>
      </header>
      {flash && (
        <p className="recipe-flash" role="status">
          {flash}
        </p>
      )}
      {narrow && showList && phoneTop}
      {narrow && showList && phoneFilterBack}
      {!narrow && showList && chips}
      {narrow ? (showList ? phoneSections || list : page) : (
        <div className="recipes-layout">
          {list}
          {page}
        </div>
      )}
      {form && (
        <RecipeForm
          recipe={form.recipe}
          names={new Set(items.filter((r) => r.id !== form.recipe?.id).map((r) => recipeKey(r.name)))}
          onClose={() => setForm(null)}
          onDelete={() => setToDelete(form.recipe)}
          onSave={(fields) => {
            if (form.recipe) actions.edit(form.recipe.id, fields)
            else {
              const made = actions.add(fields)
              setFilter('all')
              setPane({ kind: 'recipe', id: made.id })
            }
            setForm(null)
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this recipe?"
          message={`“${toDelete.name}” will be deleted. This can't be undone.`}
          onConfirm={() => {
            actions.remove(toDelete.id)
            setToDelete(null)
            setForm(null)
            setPane(narrow ? null : sorted.find((r) => r.id !== toDelete.id) ? { kind: 'recipe', id: sorted.find((r) => r.id !== toDelete.id).id } : null)
          }}
          onCancel={() => setToDelete(null)}
        />
      )}
      {cooking && <CookingMode recipe={cooking} onClose={() => setCooking(null)} />}
    </div>
  )
}

function RecipePage({ recipe: r, back, narrow = false, onEdit, onFavorite, onNotes, onCook, onShop }) {
  const [ticked, setTicked] = useState(() => new Set())
  const [tab, setTab] = useState('ingredients') // Step 99: the phone shows one part at a time
  const [notes, setNotes] = useState(r.notes)
  const times = [
    r.prepMin !== null && `Prep ${minutesText(r.prepMin)}`,
    r.cookMin ? `Cook ${minutesText(r.cookMin)}` : null,
    r.totalMin !== null && `Total ${minutesText(r.totalMin)}`,
    r.serves && `Serves ${r.serves}`,
    difficultyLabel(r.difficulty),
  ].filter(Boolean)
  const nutrition = [
    ['calories', r.calories, ''],
    ['protein', r.protein, ' g'],
    ['carbs', r.carbs, ' g'],
    ['fat', r.fat, ' g'],
  ].filter(([, v]) => v !== null)
  const toggle = (i) =>
    setTicked((s) => {
      const n = new Set(s)
      if (n.has(i)) n.delete(i)
      else n.add(i)
      return n
    })

  const ingredients = (
    <section aria-labelledby={`ing-${r.id}`}>
      <h3 className="recipe-h" id={`ing-${r.id}`}>
        Ingredients
      </h3>
      {r.ingredients.length === 0 ? (
        <p className="recipe-fine">No ingredients yet.</p>
      ) : (
        <ul className="recipe-ingredients">
          {r.ingredients.map((line, i) =>
            isHeading(line) ? (
              <li key={i} className="recipe-ing-heading">
                {line.replace(/:\s*$/, '')}
              </li>
            ) : (
              <li key={i}>
                <label className={ticked.has(i) ? 'is-ticked' : ''}>
                  <input type="checkbox" checked={ticked.has(i)} onChange={() => toggle(i)} />
                  <span>{line}</span>
                </label>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  )
  const instructions = (
    <section aria-labelledby={`steps-${r.id}`}>
      <h3 className="recipe-h" id={`steps-${r.id}`}>
        Instructions
      </h3>
      {r.steps.length === 0 ? (
        <p className="recipe-fine">No steps yet.</p>
      ) : (
        <ol className="recipe-steps">
          {r.steps.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ol>
      )}
    </section>
  )
  const more = (
    <>
      {(r.storage || r.reheating || r.swaps.length > 0) && (
        <div className="recipe-columns is-even">
          {(r.storage || r.reheating) && (
            <section>
              <h3 className="recipe-h">Storage &amp; reheating</h3>
              {r.storage && (
                <p className="recipe-p">
                  <b>Storage:</b> {r.storage}
                </p>
              )}
              {r.reheating && (
                <p className="recipe-p">
                  <b>Reheating:</b> {r.reheating}
                </p>
              )}
            </section>
          )}
          {r.swaps.length > 0 && (
            <section>
              <h3 className="recipe-h">Swaps &amp; substitutions</h3>
              <ul className="recipe-swaps">
                {r.swaps.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
      {r.freezerLife && (
        <p className="recipe-freezer-box" data-testid="recipe-freezer">
          <b>❄ Freezer:</b> keeps {r.freezerLife}.{r.freezerReheat && ` ${r.freezerReheat}.`}
        </p>
      )}
      {r.tip && (
        <p className="recipe-tip">
          <b>Cook&apos;s tip:</b> {r.tip}
        </p>
      )}
      <label className="recipe-notes">
        <span className="recipe-h">Your notes</span>
        <textarea
          value={notes}
          onChange={(e) => {
            setNotes(e.target.value)
            onNotes(e.target.value)
          }}
          placeholder="Anything you changed or want to remember…"
          aria-label="Your notes"
        />
      </label>
    </>
  )

  if (narrow)
    return (
      <article className="dash-card recipe-page is-phone" aria-label={`Recipe: ${r.name}`} data-testid="recipe-page">
        {back}
        <p className="recipe-section-label">{sectionLabel(r.section)}</p>
        <h2 className="recipe-title">{r.name}</h2>
        <p className="recipe-facts" data-testid="recipe-facts">
          {times.join(' · ')}
        </p>
        {(nutrition.length > 0 || r.freezerLife) && (
          <p className="recipe-phone-chips" data-testid="recipe-nutrition">
            {nutrition.map(([k, v, unit]) => (
              <span key={k}>
                {v}
                {unit} {k === 'calories' ? 'cal' : k}
              </span>
            ))}
            {r.freezerLife && <span>❄ {r.freezerLife}</span>}
          </p>
        )}
        <div className="phone-tabs" role="tablist" aria-label="Show">
          {[
            ['ingredients', 'Ingredients'],
            ['steps', 'Steps'],
            ['notes', 'Notes'],
          ].map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-active' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="recipe-phone-tab">{tab === 'ingredients' ? ingredients : tab === 'steps' ? instructions : more}</div>
        <button type="button" className="phone-gold-button" onClick={onCook} disabled={!r.steps.length}>
          <span aria-hidden="true">▶</span> Start cooking
        </button>
        <div className="recipe-phone-links">
          <button type="button" className="text-button" aria-pressed={r.favorite} onClick={onFavorite}>
            <Star on={r.favorite} /> {r.favorite ? 'Favourite' : 'Add to favourites'}
          </button>
          <button type="button" className="text-button" onClick={onShop} disabled={!r.ingredients.length}>
            🛒 Add to grocery list
          </button>
          <button type="button" className="text-button" onClick={onEdit}>
            Edit
          </button>
        </div>
      </article>
    )

  return (
    <article className="dash-card recipe-page" aria-label={`Recipe: ${r.name}`} data-testid="recipe-page">
      {back}
      <div className="recipe-page-head">
        <div>
          <p className="recipe-section-label">{sectionLabel(r.section)}</p>
          <h2 className="recipe-title">{r.name}</h2>
          {r.summary && <p className="recipe-summary">{r.summary}</p>}
          <p className="recipe-facts" data-testid="recipe-facts">
            {times.join(' · ')}
            {r.freezerLife && <span className="recipe-freezer-pill">❄ Freezes {r.freezerLife}</span>}
          </p>
        </div>
        <div className="recipe-page-actions">
          <button type="button" className="button button-primary" onClick={onCook} disabled={!r.steps.length}>
            <span aria-hidden="true">▶</span> Start cooking
          </button>
          <div className="recipe-small-actions">
            <button type="button" className="button button-ghost button-small" aria-pressed={r.favorite} onClick={onFavorite}>
              <Star on={r.favorite} /> {r.favorite ? 'Favourite' : 'Add to favourites'}
            </button>
            <button type="button" className="button button-ghost button-small" onClick={onShop} disabled={!r.ingredients.length}>
              <span aria-hidden="true">🛒</span> Add to grocery list
            </button>
            <button type="button" className="button button-ghost button-small" onClick={onEdit}>
              Edit
            </button>
          </div>
        </div>
      </div>
      {nutrition.length > 0 && (
        <>
          <dl className="recipe-nutrition" data-testid="recipe-nutrition">
            {nutrition.map(([k, v, unit]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>
                  {v}
                  {unit}
                </dd>
              </div>
            ))}
          </dl>
          <p className="recipe-fine">{r.nutritionNote || 'Per serving.'}</p>
        </>
      )}
      <div className="recipe-columns">
        {ingredients}
        {instructions}
      </div>
      {more}
    </article>
  )
}

function GroceryPane({ recipes, byId, back, actions, onAddPlan }) {
  const [draft, setDraft] = useState('')
  const groups = groceryGroups(recipes.grocery)
  const done = recipes.grocery.filter((g) => g.done).length
  const planIds = planRecipeIds(recipes.plan, byId)
  const [confirmClear, setConfirmClear] = useState(false)

  return (
    <section className="dash-card recipe-pane" aria-label="Grocery list" data-testid="grocery-pane">
      {back}
      <div className="recipe-pane-head">
        <div>
          <h2 className="recipe-title">Grocery list</h2>
          <p className="recipe-fine">
            {recipes.grocery.length === 0 ? 'Empty. Add a recipe with “Add to grocery list”, or add this week’s meals.' : `${done} of ${recipes.grocery.length} ticked`}
          </p>
        </div>
        <button type="button" className="button button-primary button-small" disabled={!planIds.length} onClick={() => onAddPlan(planIds.map((id) => byId.get(id)))}>
          Add this week&apos;s meals ({plural(planIds.length, 'recipe')})
        </button>
      </div>
      <form
        className="grocery-add"
        onSubmit={(e) => {
          e.preventDefault()
          if (!draft.trim()) return
          actions.addGroceryItem(draft)
          setDraft('')
        }}
      >
        <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Add an item, e.g. paper towels" aria-label="Add a grocery item" maxLength={200} />
        <button type="submit" className="button button-ghost button-small">
          Add
        </button>
      </form>
      {groups.map((g) => (
        <div key={g.id} className="grocery-group">
          <h3 className="recipe-h">{g.label}</h3>
          <ul className="grocery-items">
            {g.items.map((item) => (
              <li key={item.id} className={item.done ? 'is-done' : ''} data-testid="grocery-item">
                <label>
                  <input type="checkbox" checked={item.done} onChange={() => actions.toggleGrocery(item.id)} />
                  <span className="grocery-text">{item.text}</span>
                </label>
                {item.from.length > 0 && <span className="grocery-from">{item.from.join(', ')}</span>}
                <button type="button" className="icon-button grocery-remove" aria-label={`Remove ${item.text}`} onClick={() => actions.removeGrocery(item.id)}>
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {recipes.grocery.length > 0 && (
        <div className="grocery-foot">
          <button type="button" className="button button-ghost button-small" disabled={!done} onClick={() => actions.clearGrocery(true)}>
            Clear ticked
          </button>
          <button type="button" className="button button-ghost button-small" onClick={() => setConfirmClear(true)}>
            Clear all
          </button>
        </div>
      )}
      {confirmClear && (
        <ConfirmDialog
          title="Clear the grocery list?"
          message={`All ${plural(recipes.grocery.length, 'item')} will be removed.`}
          confirmLabel="Clear all"
          onConfirm={() => {
            actions.clearGrocery(false)
            setConfirmClear(false)
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </section>
  )
}

function PlanPane({ recipes, byId, back, actions, onOpen, onShop }) {
  const sorted = useMemo(() => sortRecipes(recipes.items), [recipes.items])
  const byKey = useMemo(() => new Map(recipes.items.map((r) => [recipeKey(r.name), r])), [recipes.items])
  const summary = planSummary(recipes.plan, byId)
  const ids = planRecipeIds(recipes.plan, byId)
  const [confirmClear, setConfirmClear] = useState(false)
  const commit = (day, meal, value) => {
    const r = byKey.get(recipeKey(value))
    actions.setCell(day, meal, r ? { recipeId: r.id } : { text: value })
  }

  return (
    <section className="dash-card recipe-pane" aria-label="Meal plan" data-testid="plan-pane">
      {back}
      <div className="recipe-pane-head">
        <div>
          <h2 className="recipe-title">Meal plan</h2>
          <p className="recipe-fine" data-testid="plan-summary">
            {summary.filled} of {summary.cells} meals planned
            {summary.avgCalories !== null && ` · about ${summary.avgCalories.toLocaleString()} cal and ${summary.avgProtein} g protein a day from recipes`}
          </p>
        </div>
        <div className="recipe-small-actions">
          <button type="button" className="button button-primary button-small" disabled={!ids.length} onClick={() => onShop(ids.map((id) => byId.get(id)))}>
            <span aria-hidden="true">🛒</span> Add to grocery list
          </button>
          <button type="button" className="button button-ghost button-small" disabled={!summary.filled} onClick={() => setConfirmClear(true)}>
            Clear week
          </button>
        </div>
      </div>
      <p className="recipe-fine">Type a recipe&apos;s name to link it, or anything else (like “Leftovers”).</p>
      <datalist id="recipe-names">
        {sorted.map((r) => (
          <option key={r.id} value={r.name} />
        ))}
      </datalist>
      <div className="meal-plan" role="table" aria-label="This week's meals">
        <div role="row" className="meal-plan-row is-head">
          <span role="columnheader" />
          {MEALS.map((m) => (
            <span role="columnheader" key={m.id}>
              {m.label}
            </span>
          ))}
        </div>
        {DAYS.map((d) => (
          <div role="row" className="meal-plan-row" key={d.id}>
            <span role="rowheader" className="meal-plan-day">
              {d.label}
            </span>
            {MEALS.map((m) => {
              const cell = recipes.plan[d.id][m.id]
              const label = cellLabel(cell, byId)
              return (
                <span role="cell" key={m.id} className={`meal-cell ${cell.recipeId ? 'is-linked' : ''}`}>
                  <MealInput label={`${d.label} ${m.label}`} value={label} onCommit={(v) => commit(d.id, m.id, v)} />
                  {cell.recipeId && (
                    <button type="button" className="meal-open" onClick={() => onOpen(cell.recipeId)} aria-label={`Open ${label}`}>
                      ↗
                    </button>
                  )}
                </span>
              )
            })}
          </div>
        ))}
      </div>
      {confirmClear && (
        <ConfirmDialog
          title="Clear this week's plan?"
          message="Every meal in the plan will be cleared. Your recipes aren't changed."
          confirmLabel="Clear week"
          onConfirm={() => {
            actions.clearPlan()
            setConfirmClear(false)
          }}
          onCancel={() => setConfirmClear(false)}
        />
      )}
    </section>
  )
}

function MealInput({ label, value, onCommit }) {
  const [draft, setDraft] = useState(value)
  const [last, setLast] = useState(value)
  if (value !== last) {
    setLast(value)
    setDraft(value)
  }
  const done = () => {
    if (draft.trim() !== value) onCommit(draft.trim())
  }
  return (
    <input
      list="recipe-names"
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={done}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur()
      }}
      aria-label={label}
      title={draft || undefined}
      placeholder="—"
      maxLength={160}
    />
  )
}

function CookingMode({ recipe, onClose }) {
  const [step, setStep] = useState(0)
  const [showIng, setShowIng] = useState(false)
  const total = recipe.steps.length
  // Keep the screen on while cooking, where the browser allows it.
  useEffect(() => {
    let lock = null
    let gone = false
    const ask = async () => {
      try {
        if (navigator.wakeLock && document.visibilityState === 'visible') lock = await navigator.wakeLock.request('screen')
        if (gone && lock) lock.release().catch(() => {})
      } catch {
        lock = null
      }
    }
    ask()
    const again = () => document.visibilityState === 'visible' && ask()
    document.addEventListener('visibilitychange', again)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', again)
      lock?.release().catch(() => {})
    }
  }, [])
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
      if (e.key === 'ArrowRight') setStep((s) => Math.min(total - 1, s + 1))
      if (e.key === 'ArrowLeft') setStep((s) => Math.max(0, s - 1))
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose, total])

  return (
    <div className="cooking-mode" role="dialog" aria-modal="true" aria-label={`Cooking ${recipe.name}`} data-testid="cooking-mode">
      <div className="cooking-inner">
        <div className="cooking-top">
          <span>Cooking · {recipe.name}</span>
          <span>
            Step {step + 1} of {total}
            <button type="button" className="cooking-close" onClick={onClose} aria-label="Stop cooking" autoFocus>
              ✕
            </button>
          </span>
        </div>
        <div className="cooking-bar" aria-hidden="true">
          <i style={{ width: `${((step + 1) / total) * 100}%` }} />
        </div>
        <p className="cooking-step" aria-live="polite">
          {recipe.steps[step]}
        </p>
        <button type="button" className="cooking-ing-toggle" aria-expanded={showIng} onClick={() => setShowIng((v) => !v)}>
          {showIng ? 'Hide ingredients' : 'Show ingredients'}
        </button>
        {showIng && (
          <ul className="cooking-ing">
            {recipe.ingredients.map((l, i) => (
              <li key={i} className={isHeading(l) ? 'is-heading' : ''}>
                {l}
              </li>
            ))}
          </ul>
        )}
        <div className="cooking-nav">
          <button type="button" className="button cooking-back" disabled={step === 0} onClick={() => setStep(step - 1)}>
            ← Back
          </button>
          <span className="cooking-hint">The screen stays on while you cook.</span>
          {step < total - 1 ? (
            <button type="button" className="button cooking-next" onClick={() => setStep(step + 1)}>
              Next step →
            </button>
          ) : (
            <button type="button" className="button cooking-next" onClick={onClose}>
              Done ✓
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

function RecipeForm({ recipe, names, onSave, onDelete, onClose }) {
  const editing = Boolean(recipe)
  const r = recipe ?? {}
  const num = (v) => (v === null || v === undefined ? '' : String(v))
  const [f, setF] = useState(() => ({
    name: r.name ?? '',
    section: r.section ?? 'dinner',
    summary: r.summary ?? '',
    prepMin: num(r.prepMin),
    cookMin: num(r.cookMin),
    totalMin: editing && r.totalMin !== (r.prepMin ?? 0) + (r.cookMin ?? 0) ? num(r.totalMin) : '',
    serves: r.serves ?? '',
    difficulty: r.difficulty ?? '',
    calories: num(r.calories),
    protein: num(r.protein),
    carbs: num(r.carbs),
    fat: num(r.fat),
    ingredients: linesToText(r.ingredients),
    steps: linesToText(r.steps),
    storage: r.storage ?? '',
    reheating: r.reheating ?? '',
    swaps: linesToText(r.swaps),
    tip: r.tip ?? '',
    freezerLife: r.freezerLife ?? '',
    freezerReheat: r.freezerReheat ?? '',
  }))
  const [error, setError] = useState('')
  const set = (k) => (e) => {
    setF({ ...f, [k]: e.target.value })
    setError('')
  }
  const numberFields = [
    ['prepMin', 'Prep'],
    ['cookMin', 'Cook'],
    ['totalMin', 'Total'],
    ['calories', 'Calories'],
    ['protein', 'Protein'],
    ['carbs', 'Carbs'],
    ['fat', 'Fat'],
  ]
  const submit = (e) => {
    e.preventDefault()
    if (!f.name.trim()) return setError('Please give the recipe a name.')
    if (names.has(recipeKey(f.name))) return setError('You already have a recipe with this name.')
    for (const [k, label] of numberFields) {
      if (f[k] === '') continue
      const n = Number(f[k])
      if (!Number.isFinite(n) || n < 0) return setError(`${label} must be a number (0 or more).`)
    }
    onSave(f)
  }
  const numInput = (k, label, unit) => (
    <label className="field">
      <span className="field-label">
        {label}
        {unit && <span className="field-unit"> ({unit})</span>}
      </span>
      <input type="number" min={0} inputMode="numeric" value={f[k]} onChange={set(k)} />
    </label>
  )

  return (
    <Modal title={editing ? 'Edit recipe' : 'New recipe'} onClose={onClose} width={680} labelledBy="recipe-form-title">
      <form onSubmit={submit} className="task-form recipe-form" noValidate data-testid="recipe-form">
        <label className="field">
          <span className="field-label">Name</span>
          <input type="text" value={f.name} onChange={set('name')} maxLength={160} autoFocus={wideScreen()} />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Section</span>
            <select value={f.section} onChange={set('section')}>
              {RECIPE_SECTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Difficulty</span>
            <select value={f.difficulty} onChange={set('difficulty')}>
              <option value="">Not set</option>
              {DIFFICULTIES.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Serves</span>
            <input type="text" value={f.serves} onChange={set('serves')} maxLength={60} placeholder="e.g. 4" />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Short description (optional)</span>
          <input type="text" value={f.summary} onChange={set('summary')} maxLength={300} />
        </label>
        <div className="field-row recipe-form-nums">
          {numInput('prepMin', 'Prep', 'min')}
          {numInput('cookMin', 'Cook', 'min')}
          {numInput('totalMin', 'Total', 'min')}
        </div>
        <p className="field-hint">Leave Total empty to use prep + cook.</p>
        <div className="field-row recipe-form-nums">
          {numInput('calories', 'Calories')}
          {numInput('protein', 'Protein', 'g')}
          {numInput('carbs', 'Carbs', 'g')}
          {numInput('fat', 'Fat', 'g')}
        </div>
        <p className="field-hint">Nutrition is per serving.</p>
        <label className="field">
          <span className="field-label">Ingredients (one per line)</span>
          <textarea value={f.ingredients} onChange={set('ingredients')} rows={6} placeholder={'1 lb chicken breasts\n1 tbsp olive oil\nFor the sauce:\n2 tbsp honey'} />
        </label>
        <p className="field-hint">A line ending with “:” becomes a small heading.</p>
        <label className="field">
          <span className="field-label">Steps (one per line)</span>
          <textarea value={f.steps} onChange={set('steps')} rows={6} />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Storage (optional)</span>
            <input type="text" value={f.storage} onChange={set('storage')} />
          </label>
          <label className="field">
            <span className="field-label">Reheating (optional)</span>
            <input type="text" value={f.reheating} onChange={set('reheating')} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Swaps (optional, one per line)</span>
          <textarea value={f.swaps} onChange={set('swaps')} rows={3} />
        </label>
        <label className="field">
          <span className="field-label">Cook&apos;s tip (optional)</span>
          <input type="text" value={f.tip} onChange={set('tip')} />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Freezes for (optional)</span>
            <input type="text" value={f.freezerLife} onChange={set('freezerLife')} maxLength={60} placeholder="e.g. 3 months" />
          </label>
          <label className="field">
            <span className="field-label">Thaw &amp; reheat (optional)</span>
            <input type="text" value={f.freezerReheat} onChange={set('freezerReheat')} />
          </label>
        </div>
        {error && (
          <p className="field-error" role="alert">
            {error}
          </p>
        )}
        <div className="modal-actions">
          {editing && (
            <button type="button" className="button button-danger-ghost form-delete" onClick={onDelete}>
              Delete
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {editing ? 'Save' : 'Add recipe'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
