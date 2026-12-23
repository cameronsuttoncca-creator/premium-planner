// Recipes (Step 91). On a computer (Meridian) one page has three views behind the switch under the
// title: Cookbook (a gallery of recipe cards with search and filters; a card opens the recipe as a
// page with "Start cooking", add to meal plan / grocery list, favourite and edit), Meal plan (the
// week as a table with the grocery list beside it) and Grocery list. "Start cooking" opens one big
// step at a time and keeps the screen on. On a phone the list and the page are two screens.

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
import { useBack } from '../hooks/useBack'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { HeartIcon, PlusIcon, RecipeIcon, SearchIcon } from './Icons'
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
  // What is open: { kind: 'recipe', id } | { kind: 'grocery' } | { kind: 'plan' } | null (the cookbook / phone list).
  const [pane, setPane] = useState(null)
  const [form, setForm] = useState(startAdding ? { recipe: null } : null)
  const [toDelete, setToDelete] = useState(null)
  const [cooking, setCooking] = useState(null)
  const [flash, setFlash] = useState('')
  const [planning, setPlanning] = useState(null) // Step 175: the recipe being put on the meal plan
  const [confirm, setConfirm] = useState(null) // computer: 'plan' | 'grocery' while asking before clearing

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
  const groups = RECIPE_SECTIONS.map((s) => ({ ...s, list: shown.filter((r) => r.section === s.id) })).filter((g) => g.list.length)
  // The phone's list of recipes, grouped by section.
  const list = (
    <section className="dash-card recipe-list-card" aria-label="All recipes">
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
  const clearFilter = () => {
    setFilter('all')
    setQuery('')
  }
  // Step 181: the phone's Back button does the same as the links below.
  useBack(narrow && (filter !== 'all' || Boolean(query)), clearFilter)
  useBack(narrow && Boolean(pane), () => setPane(null))
  const phoneFilterBack = narrow && !pane && !phoneHome && (
    <button type="button" className="button button-ghost button-small note-back" onClick={clearFilter}>
      <span aria-hidden="true">‹</span> {filter === 'all' ? 'Clear search' : `${chipList.find((c) => c.id === filter)?.label ?? 'All'} · all sections`}
    </button>
  )

  const back = narrow && (
    <button type="button" className="button button-ghost button-small note-back" onClick={() => setPane(null)}>
      <span aria-hidden="true">‹</span> All recipes
    </button>
  )

  const tab = pane?.kind === 'grocery' || pane?.kind === 'plan' ? pane.kind : 'cookbook'
  const mealsPlanned = planSummary(recipes.plan, byId).filled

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
            : 'Pick a recipe from the list.'}
        </p>
        <button type="button" className="button button-primary" onClick={() => setForm({ recipe: null })}>
          <PlusIcon size={15} /> Add recipe
        </button>
      </section>
    )
  }

  const showList = !narrow || !pane
  const todayId = DAYS[(new Date().getDay() + 6) % 7].id

  // ---------- Computer ----------
  const headline =
    tab === 'grocery'
      ? groceryLeft
        ? `Grocery list: ${plural(groceryLeft, 'item')} to buy`
        : recipes.grocery.length
          ? 'Grocery list: all ticked off'
          : 'Grocery list: nothing to buy'
      : items.length
        ? `${plural(items.length, 'recipe')} · ${plural(mealsPlanned, 'meal')} planned this week`
        : 'Start your cookbook'
  const groceryDone = recipes.grocery.length - groceryLeft
  const planIds = planRecipeIds(recipes.plan, byId)
  const addButton = (
    <button type="button" className="lb-btn is-pri" onClick={() => setForm({ recipe: null })}>
      <PlusIcon size={15} /> Add recipe
    </button>
  )
  const desk = !narrow && (
    <>
      <header className="lb-head">
        <div className="lb-head-text">
          <p className="lb-crumb">Life</p>
          <h1 className="lb-title">Recipes</h1>
          <p className="lb-head-sub" data-testid="recipes-headline">
            {headline}
          </p>
        </div>
        <div className="lb-head-actions">
          {tab === 'cookbook' && selected && (
            <button type="button" className="lb-btn" onClick={() => setForm({ recipe: selected })}>
              Edit
            </button>
          )}
          {tab === 'cookbook' && addButton}
          {tab === 'plan' && (
            <>
              <button type="button" className="lb-btn" disabled={!mealsPlanned} onClick={() => setConfirm('plan')}>
                Clear week
              </button>
              <button type="button" className="lb-btn is-pri" disabled={!planIds.length} onClick={() => addToList(planIds.map((id) => byId.get(id)))}>
                Add week to grocery list
              </button>
            </>
          )}
          {tab === 'grocery' && recipes.grocery.length > 0 && (
            <>
              <button type="button" className="lb-btn" disabled={!groceryDone} onClick={() => actions.clearGrocery(true)}>
                Clear ticked
              </button>
              <button type="button" className="lb-btn" onClick={() => setConfirm('grocery')}>
                Clear all
              </button>
            </>
          )}
        </div>
      </header>
      <div className="lb-tabs" role="group" aria-label="Recipes view">
        {[
          ['cookbook', 'Cookbook'],
          ['plan', 'Meal plan'],
          ['grocery', 'Grocery list'],
        ].map(([id, label]) => (
          <button key={id} type="button" aria-pressed={tab === id} onClick={() => setPane(id === 'cookbook' ? null : { kind: id })}>
            {label}
            {id === 'grocery' && groceryLeft > 0 && <span className="lb-tag">{groceryLeft}</span>}
          </button>
        ))}
      </div>
      {flash && (
        <p className="lb-note" role="status">
          {flash}
        </p>
      )}

      {tab === 'cookbook' && selected && (
        <DeskRecipe
          key={selected.id}
          recipe={selected}
          onBack={() => setPane(null)}
          onFavorite={() => actions.edit(selected.id, { favorite: !selected.favorite })}
          onNotes={(notes) => actions.edit(selected.id, { notes })}
          onCook={() => setCooking(selected)}
          onShop={() => addToList([selected])}
          onPlan={() => setPlanning(selected)}
        />
      )}
      {tab === 'cookbook' && !selected && (
        <>
          <div className="lb-cook-tools">
            <label className="lb-search">
              <SearchIcon size={15} />
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${plural(items.length, 'recipe')} or ingredients`} aria-label="Search recipes" />
            </label>
            <div className="lb-fchips" role="group" aria-label="Show recipes">
              {chipList.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="lb-fchip"
                  aria-pressed={filter === c.id}
                  title={c.id === 'protein' ? `${HIGH_PROTEIN} g of protein or more a serving` : undefined}
                  onClick={() => setFilter(filter === c.id && c.id !== 'all' ? 'all' : c.id)}
                >
                  {c.label.replace(/^[★❄] /, '')}
                  <span className="lb-fchip-n">{counts[c.id] ?? 0}</span>
                </button>
              ))}
            </div>
          </div>
          {shown.length === 0 ? (
            <section className="lb-card lb-empty" aria-label="No recipes">
              <RecipeIcon size={28} />
              <p>{items.length === 0 ? 'Add your own recipes, or load your cookbook from a file in Settings → Your data → Import recipes.' : 'No recipes match.'}</p>
              {items.length === 0 && addButton}
            </section>
          ) : (
            <ul className="lb-rgrid" aria-label="All recipes">
              {shown.map((r) => (
                <li key={r.id} className={`lb-rcard is-${r.section}`}>
                  <button type="button" className="lb-rcard-open" onClick={() => setPane({ kind: 'recipe', id: r.id })} data-testid="recipe-item">
                    <span className="lb-rcard-top">
                      <span className="lb-rcard-time">
                        {r.totalMin === null ? (
                          <small>{sectionLabel(r.section)}</small>
                        ) : (
                          <>
                            <b>{r.totalMin}</b>
                            <small>min</small>
                          </>
                        )}
                      </span>
                      <span className="lb-rcard-kind">{[sectionLabel(r.section), r.freezerLife && 'Freezer'].filter(Boolean).join(' · ')}</span>
                    </span>
                    <span className="lb-rcard-foot">
                      <span className="recipe-item-name lb-rcard-name">{r.name}</span>
                      <span className="lb-sub">
                        {[r.calories !== null && `${r.calories} kcal`, r.protein !== null && `${r.protein} g protein`].filter(Boolean).join(' · ') || 'No nutrition noted'}
                      </span>
                    </span>
                  </button>
                  <span className="lb-rcard-actions">
                    <button type="button" className="lb-btn is-sm is-ink" disabled={!r.steps.length} onClick={() => setCooking(r)} aria-label={`Cook ${r.name}`}>
                      Cook
                    </button>
                    <button type="button" className="lb-btn is-sm" onClick={() => setPlanning(r)} aria-label={`Add ${r.name} to the meal plan`}>
                      Add to plan
                    </button>
                    <button type="button" className="lb-btn is-sm" disabled={!r.ingredients.length} onClick={() => addToList([r])} aria-label={`Add ${r.name} to the grocery list`}>
                      Add to list
                    </button>
                  </span>
                  <button
                    type="button"
                    className={`lb-heart ${r.favorite ? 'is-on' : ''}`}
                    aria-pressed={r.favorite}
                    aria-label={r.favorite ? `${r.name} is a favourite` : `Make ${r.name} a favourite`}
                    onClick={() => actions.edit(r.id, { favorite: !r.favorite })}
                  >
                    <HeartIcon size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}

      {tab === 'plan' && (
        <div className="lb-split">
          <DeskPlan recipes={recipes} byId={byId} todayId={todayId} actions={actions} onOpen={(id) => setPane({ kind: 'recipe', id })} />
          <GroceryCard recipes={recipes} byId={byId} actions={actions} side onOpen={() => setPane({ kind: 'grocery' })} onAddPlan={addToList} />
        </div>
      )}
      {tab === 'grocery' && <GroceryCard recipes={recipes} byId={byId} actions={actions} onAddPlan={addToList} />}
      {confirm && (
        <ConfirmDialog
          title={confirm === 'plan' ? "Clear this week's plan?" : 'Clear the grocery list?'}
          message={confirm === 'plan' ? "Every meal in the plan will be cleared. Your recipes aren't changed." : `All ${plural(recipes.grocery.length, 'item')} will be removed.`}
          confirmLabel={confirm === 'plan' ? 'Clear week' : 'Clear all'}
          onConfirm={() => {
            if (confirm === 'plan') actions.clearPlan()
            else actions.clearGrocery(false)
            setConfirm(null)
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  )

  return (
    <div className={narrow ? 'view recipes-view is-wide' : 'view lb lb-recipes'}>
      {narrow && <header className="view-header">
        <div>
          <p className="eyebrow">Life</p>
          <h1>Recipes</h1>
          <p className="subtitle" data-testid="recipes-subtitle">
            {items.length === 0 ? 'Your cookbook, meal plan and grocery list.' : `${plural(items.length, 'recipe')}${counts.favorite ? ` · ${counts.favorite} favourite${counts.favorite === 1 ? '' : 's'}` : ''}`}
          </p>
        </div>
      </header>}
      {narrow && flash && (
        <p className="recipe-flash" role="status">
          {flash}
        </p>
      )}
      {narrow && showList && phoneTop}
      {narrow && showList && phoneFilterBack}
      {narrow && (showList ? phoneSections || list : page)}
      {desk}
      {planning && (
        <AddToPlan
          recipe={planning}
          plan={recipes.plan}
          byId={byId}
          onClose={() => setPlanning(null)}
          onSave={(day, meal) => {
            actions.setCell(day, meal, { recipeId: planning.id })
            setFlash(`${planning.name} is planned for ${DAYS.find((d) => d.id === day).label} ${MEALS.find((m) => m.id === meal).label.toLowerCase()}.`)
            setPlanning(null)
          }}
        />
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
            setPane(null)
          }}
          onCancel={() => setToDelete(null)}
        />
      )}
      {cooking && <CookingMode recipe={cooking} onClose={() => setCooking(null)} />}
    </div>
  )
}

/** Step 175: put a recipe on this week's plan; an occupied slot says what it replaces. */
function AddToPlan({ recipe, plan, byId, onSave, onClose }) {
  const [day, setDay] = useState(DAYS[(new Date().getDay() + 6) % 7].id)
  const [meal, setMeal] = useState(MEALS.some((m) => m.id === recipe.section) ? recipe.section : 'dinner')
  const now = cellLabel(plan[day][meal], byId)
  return (
    <Modal title="Add to meal plan" onClose={onClose} width={420}>
      <form
        className="task-form"
        data-testid="add-to-plan"
        onSubmit={(e) => {
          e.preventDefault()
          onSave(day, meal)
        }}
      >
        <p className="modal-message">{recipe.name}</p>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Day</span>
            <select value={day} onChange={(e) => setDay(e.target.value)}>
              {DAYS.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Meal</span>
            <select value={meal} onChange={(e) => setMeal(e.target.value)}>
              {MEALS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {now && <p className="field-hint">This replaces “{now}”.</p>}
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            Add to plan
          </button>
        </div>
      </form>
    </Modal>
  )
}

/** The phone's recipe screen: one part at a time (ingredients, steps or notes). The computer's page is DeskRecipe. */
function RecipePage({ recipe: r, back, onEdit, onFavorite, onNotes, onCook, onShop }) {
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
  const keeping = (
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
    </>
  )
  const tips = (
    <>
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
    </>
  )
  const notesBox = (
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
  )
  const more = (
    <>
      {keeping}
      {tips}
      {notesBox}
    </>
  )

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
}

// ---------- Computer: one recipe as a page (P-Recipes-C) ----------

function DeskRecipe({ recipe: r, onBack, onFavorite, onNotes, onCook, onShop, onPlan }) {
  const [ticked, setTicked] = useState(() => new Set())
  const [notes, setNotes] = useState(r.notes)
  const [notesOpen] = useState(Boolean(r.notes)) // the notes start open when you've written some
  const toggle = (i) =>
    setTicked((s) => {
      const n = new Set(s)
      if (n.has(i)) n.delete(i)
      else n.add(i)
      return n
    })
  const figures = [
    r.totalMin !== null && { id: 'time', label: 'Time', value: minutesText(r.totalMin), sub: [r.prepMin !== null && `Prep ${minutesText(r.prepMin)}`, r.cookMin ? `Cook ${minutesText(r.cookMin)}` : null].filter(Boolean).join(' · ') },
    r.calories !== null && { id: 'calories', label: 'Calories', value: String(r.calories), sub: 'kcal per serving', nutrition: true },
    r.protein !== null && { id: 'protein', label: 'Protein', value: `${r.protein} g`, sub: 'per serving', nutrition: true },
    r.carbs !== null && { id: 'carbs', label: 'Carbs', value: `${r.carbs} g`, sub: 'per serving', nutrition: true },
    r.fat !== null && { id: 'fat', label: 'Fat', value: `${r.fat} g`, sub: 'per serving', nutrition: true },
    (r.serves || r.difficulty) && { id: 'serves', label: r.serves ? 'Serves' : 'Difficulty', value: r.serves || difficultyLabel(r.difficulty), sub: r.serves ? difficultyLabel(r.difficulty) : '' },
  ].filter(Boolean)
  const count = r.ingredients.filter((l) => !isHeading(l)).length
  return (
    <article className="lb-col" aria-label={`Recipe: ${r.name}`} data-testid="recipe-page">
      <header className={`lb-rhero is-${r.section}`}>
        <div className="lb-rhero-text">
          <button type="button" className="lb-link lb-back" onClick={onBack}>
            ‹ Back to cookbook
          </button>
          <h2 className="lb-rhero-title">{r.name}</h2>
          {r.summary && <p className="lb-rhero-sum">{r.summary}</p>}
          <p className="lb-rhero-chips">
            <span className="lb-chip">{sectionLabel(r.section)}</span>
            {(r.protein ?? 0) >= HIGH_PROTEIN && <span className="lb-chip">High protein</span>}
            {r.freezerLife && <span className="lb-chip">Freezes {r.freezerLife}</span>}
            <button type="button" className={`lb-chip lb-fav ${r.favorite ? 'is-on' : ''}`} aria-pressed={r.favorite} onClick={onFavorite}>
              <HeartIcon size={12} /> {r.favorite ? 'Favourite' : 'Add to favourites'}
            </button>
          </p>
        </div>
        <div className="lb-rhero-actions">
          <button type="button" className="lb-btn" onClick={onPlan}>
            Add to meal plan
          </button>
          <button type="button" className="lb-btn is-ink lb-btn-lg" onClick={onCook} disabled={!r.steps.length}>
            Start cooking
          </button>
        </div>
      </header>

      {figures.length > 0 && (
        <dl className="lb-stats" data-testid="recipe-facts">
          {figures.map((f) => (
            <div key={f.id} className="lb-stat" data-nutrition={f.nutrition ? '' : undefined} data-testid={`recipe-fact-${f.id}`}>
              <dt className="lb-lbl">{f.label}</dt>
              <dd className="lb-mid">{f.value}</dd>
              {f.sub && <span className="lb-sub">{f.sub}</span>}
            </div>
          ))}
        </dl>
      )}
      {r.nutritionNote && !/^per serving\.?$/i.test(r.nutritionNote.trim()) && <p className="lb-sub">{r.nutritionNote}</p>}

      <div className="lb-split lb-rsplit">
        <div className="lb-col">
          <section className="lb-card" aria-labelledby={`steps-${r.id}`}>
            <div className="lb-card-h">
              <h2 id={`steps-${r.id}`}>Steps</h2>
              <span className="lb-sub">{r.steps.length ? plural(r.steps.length, 'step') : 'none yet'}</span>
            </div>
            {r.steps.length === 0 ? (
              <p className="lb-sub">No steps yet.</p>
            ) : (
              <ol className="lb-steps">
                {r.steps.map((s, i) => (
                  <li key={i}>
                    <span className="lb-step-n" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            )}
            {r.tip && (
              <p className="lb-note">
                <span>
                  <b>Cook&apos;s tip:</b> {r.tip}
                </span>
              </p>
            )}
          </section>
          <section className="lb-card is-flush lb-folds" aria-label="Keeping, swaps and notes">
            {(r.storage || r.reheating || r.freezerLife) && (
              <details open>
                <summary>
                  <b>Storage</b>
                </summary>
                <div className="lb-fold-body">
                  {r.storage && <p>{r.storage}</p>}
                  {r.reheating && (
                    <p>
                      <b>Reheating:</b> {r.reheating}
                    </p>
                  )}
                  {r.freezerLife && (
                    <p data-testid="recipe-freezer">
                      <b>Freezer:</b> keeps {r.freezerLife}.{r.freezerReheat && ` ${r.freezerReheat}.`}
                    </p>
                  )}
                </div>
              </details>
            )}
            {r.swaps.length > 0 && (
              <details>
                <summary>
                  <b>Swaps</b>
                  <span className="lb-sub">{plural(r.swaps.length, 'idea')}</span>
                </summary>
                <ul className="lb-fold-body lb-swaps">
                  {r.swaps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </details>
            )}
            <details open={notesOpen}>
              <summary>
                <b>Your notes</b>
                <span className="lb-sub">{notes.trim() ? 'written' : 'nothing yet'}</span>
              </summary>
              <div className="lb-fold-body">
                <textarea
                  className="lb-in"
                  value={notes}
                  onChange={(e) => {
                    setNotes(e.target.value)
                    onNotes(e.target.value)
                  }}
                  placeholder="Anything you changed or want to remember…"
                  aria-label="Your notes"
                />
              </div>
            </details>
          </section>
        </div>
        <section className="lb-card" aria-labelledby={`ing-${r.id}`}>
          <div className="lb-card-h">
            <h2 id={`ing-${r.id}`}>Ingredients</h2>
            <span className="lb-sub">{[count ? plural(count, 'item') : null, r.serves && `for ${r.serves}`].filter(Boolean).join(' · ')}</span>
          </div>
          {r.ingredients.length === 0 ? (
            <p className="lb-sub">No ingredients yet.</p>
          ) : (
            <ul className="lb-ings">
              {r.ingredients.map((line, i) =>
                isHeading(line) ? (
                  <li key={i} className="lb-lbl lb-ing-heading">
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
          <button type="button" className="lb-btn" onClick={onShop} disabled={!r.ingredients.length}>
            Add to grocery list
          </button>
        </section>
      </div>
    </article>
  )
}

// ---------- Computer: the week's meals as a table (P-Recipes-B) ----------

function DeskPlan({ recipes, byId, todayId, actions, onOpen }) {
  const sorted = useMemo(() => sortRecipes(recipes.items), [recipes.items])
  const byKey = useMemo(() => new Map(recipes.items.map((r) => [recipeKey(r.name), r])), [recipes.items])
  const summary = planSummary(recipes.plan, byId)
  const commit = (day, meal, value) => {
    const r = byKey.get(recipeKey(value))
    actions.setCell(day, meal, r ? { recipeId: r.id } : { text: value })
  }
  // A day's calories from the recipes planned for it (text-only meals have none to count).
  const dayCalories = (d) => {
    const list = MEALS.map((m) => byId.get(recipes.plan[d.id][m.id].recipeId)).filter((r) => r && r.calories !== null)
    return list.length ? list.reduce((n, r) => n + r.calories, 0) : null
  }
  return (
    <section className="lb-card is-flush" aria-label="Meal plan" data-testid="plan-pane">
      <div className="lb-card-h lb-pad">
        <h2>This week</h2>
        <span className="lb-sub" data-testid="plan-summary">
          {summary.filled} of {summary.cells} meals planned
          {summary.avgCalories !== null && ` · about ${summary.avgCalories.toLocaleString()} cal and ${summary.avgProtein} g protein a day from recipes`}
        </span>
      </div>
      <datalist id="recipe-names">
        {sorted.map((r) => (
          <option key={r.id} value={r.name} />
        ))}
      </datalist>
      <div className="lb-scroll-x">
        <table className="lb-table lb-plan" aria-label="This week's meals">
          <thead>
            <tr>
              <th scope="col">Day</th>
              {MEALS.map((m) => (
                <th scope="col" key={m.id}>
                  {m.label}
                </th>
              ))}
              <th scope="col" className="is-n">
                Kcal
              </th>
            </tr>
          </thead>
          <tbody>
            {DAYS.map((d) => {
              const cal = dayCalories(d)
              return (
                <tr key={d.id} className={d.id === todayId ? 'is-today' : ''}>
                  <th scope="row">
                    {d.label}
                    {d.id === todayId && <span className="lb-sub">Today</span>}
                  </th>
                  {MEALS.map((m) => {
                    const cell = recipes.plan[d.id][m.id]
                    const label = cellLabel(cell, byId)
                    return (
                      <td key={m.id} className={`lb-meal ${cell.recipeId ? 'is-linked' : ''}`}>
                        <span className="lb-meal-box">
                          <MealInput label={`${d.label} ${m.label}`} value={label} onCommit={(v) => commit(d.id, m.id, v)} placeholder="+ Add" />
                          {label && (
                            <span className="lb-meal-text" aria-hidden="true">
                              {label}
                            </span>
                          )}
                          {cell.recipeId && (
                            <button type="button" className="lb-ibtn is-bare lb-meal-open" onClick={() => onOpen(cell.recipeId)} aria-label={`Open ${label}`}>
                              ↗
                            </button>
                          )}
                        </span>
                      </td>
                    )
                  })}
                  <td className={`is-n ${cal === null ? 'is-muted' : ''}`}>{cal === null ? '–' : cal.toLocaleString()}</td>
                </tr>
              )
            })}
          </tbody>
          {summary.avgCalories !== null && (
            <tfoot>
              <tr>
                <th scope="row">Average</th>
                <td colSpan={3} className="lb-sub">
                  on days with a recipe planned
                </td>
                <td className="is-n">{summary.avgProtein} g protein</td>
                <td className="is-n">{summary.avgCalories.toLocaleString()}</td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
      <p className="lb-sub lb-pad lb-plan-hint">Click a meal to change it. Type a recipe&apos;s name to link it, or anything else (like “Leftovers”).</p>
    </section>
  )
}

// ---------- Computer: the grocery list, beside the meal plan (`side`) or as its own view ----------

function GroceryCard({ recipes, byId, actions, side = false, onOpen, onAddPlan }) {
  const [draft, setDraft] = useState('')
  const groups = groceryGroups(recipes.grocery)
  const done = recipes.grocery.filter((g) => g.done).length
  const planIds = planRecipeIds(recipes.plan, byId)
  return (
    <section className={`lb-card lb-grocery ${side ? 'is-side' : ''}`} aria-label="Grocery list" data-testid={side ? 'grocery-side' : 'grocery-pane'}>
      <div className="lb-card-h">
        <h2>Grocery list</h2>
        <span className="lb-sub">{recipes.grocery.length === 0 ? 'empty' : `${done} of ${recipes.grocery.length} ticked`}</span>
        {side ? (
          <button type="button" className="lb-link lb-more" onClick={onOpen}>
            Open
          </button>
        ) : (
          <button type="button" className="lb-btn is-sm lb-more" disabled={!planIds.length} onClick={() => onAddPlan(planIds.map((id) => byId.get(id)))}>
            Add this week&apos;s meals ({plural(planIds.length, 'recipe')})
          </button>
        )}
      </div>
      {recipes.grocery.length === 0 && <p className="lb-sub">Add a recipe with “Add to grocery list”, or add this week’s meals.</p>}
      <div className={side ? 'lb-grocery-groups' : 'lb-grocery-groups is-cols'}>
        {groups.map((g) => (
          <div key={g.id} className="lb-grocery-group">
            <h3 className="lb-lbl">{g.label}</h3>
            <ul>
              {g.items.map((item) => (
                <li key={item.id} className={item.done ? 'is-done' : ''} data-testid="grocery-item">
                  <label>
                    <input type="checkbox" checked={item.done} onChange={() => actions.toggleGrocery(item.id)} />
                    <span className="grocery-text">{item.text}</span>
                  </label>
                  {!side && item.from.length > 0 && <span className="lb-sub lb-grocery-from">{item.from.join(', ')}</span>}
                  <button type="button" className="lb-ibtn is-bare lb-grocery-x" aria-label={`Remove ${item.text}`} onClick={() => actions.removeGrocery(item.id)}>
                    ✕
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <form
        className="lb-grocery-add"
        onSubmit={(e) => {
          e.preventDefault()
          if (!draft.trim()) return
          actions.addGroceryItem(draft)
          setDraft('')
        }}
      >
        <input className="lb-in" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="+ Add an item, e.g. paper towels" aria-label="Add a grocery item" maxLength={200} />
        {draft.trim() && (
          <button type="submit" className="lb-btn">
            Add
          </button>
        )}
      </form>
    </section>
  )
}

/** The phone's grocery screen. */
function GroceryPane({ recipes, byId, back, actions, onAddPlan }) {
  const [draft, setDraft] = useState('')
  const groups = groceryGroups(recipes.grocery)
  const done = recipes.grocery.filter((g) => g.done).length
  const planIds = planRecipeIds(recipes.plan, byId)
  const [confirmClear, setConfirmClear] = useState(false)

  const clearButtons = recipes.grocery.length > 0 && (
    <>
      <button type="button" className="button button-ghost button-small" disabled={!done} onClick={() => actions.clearGrocery(true)}>
        Clear ticked
      </button>
      <button type="button" className="button button-ghost button-small" onClick={() => setConfirmClear(true)}>
        Clear all
      </button>
    </>
  )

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
      {clearButtons && <div className="grocery-foot">{clearButtons}</div>}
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

/** The phone's meal plan screen: days down, meals across. */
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

  const buttons = (
    <>
      <button type="button" className="button button-ghost button-small" disabled={!summary.filled} onClick={() => setConfirmClear(true)}>
        Clear week
      </button>
      <button type="button" className="button button-primary button-small" disabled={!ids.length} onClick={() => onShop(ids.map((id) => byId.get(id)))}>
        Add to grocery list
      </button>
    </>
  )
  // Days run across on a computer and down on a phone; the cells are the same.
  const cellFor = (d, m) => {
    const cell = recipes.plan[d.id][m.id]
    const label = cellLabel(cell, byId)
    return (
      <span role="cell" key={`${d.id}-${m.id}`} className={`meal-cell ${cell.recipeId ? 'is-linked' : ''} ${label ? 'is-set' : ''}`}>
        <MealInput label={`${d.label} ${m.label}`} value={label} onCommit={(v) => commit(d.id, m.id, v)} />
        {cell.recipeId && (
          <button type="button" className="meal-open" onClick={() => onOpen(cell.recipeId)} aria-label={`Open ${label}`}>
            ↗
          </button>
        )}
      </span>
    )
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
        <div className="recipe-small-actions">{buttons}</div>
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
          {MEALS.map((c) => (
            <span role="columnheader" key={c.id}>
              {c.label}
            </span>
          ))}
        </div>
        {DAYS.map((r) => (
          <div role="row" className="meal-plan-row" key={r.id}>
            <span role="rowheader" className="meal-plan-day">
              {r.label}
            </span>
            {MEALS.map((m) => cellFor(r, m))}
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

function MealInput({ label, value, onCommit, placeholder = '—' }) {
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
      placeholder={placeholder}
      maxLength={160}
    />
  )
}

function CookingMode({ recipe, onClose }) {
  useBack(true, onClose)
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
