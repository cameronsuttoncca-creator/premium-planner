// Recipes (Step 91, design RC2 "Cookbook"): a searchable list of recipes on the left, grouped
// by section, and the chosen recipe open as a page on the right (times, nutrition, ingredients,
// steps, storage, swaps, the cook's tip, freezer details, a star and your notes). The same space
// also shows the grocery list and the weekly meal plan. "Start cooking" opens one big step at a
// time and keeps the screen on. On a phone the list and the page are two screens.

import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  DAYS,
  DIFFICULTIES,
  MEALS,
  RECIPE_SECTIONS,
  addToGrocery,
  cellLabel,
  filterRecipes,
  groceryGroups,
  isHeading,
  isHighProtein,
  linesToText,
  minutesText,
  planRecipeIds,
  planSummary,
  recipeCounts,
  recipeKey,
  scaleLine,
  sectionLabel,
  sortRecipes,
} from '../lib/recipes'
import { useBack } from '../hooks/useBack'
import { useNarrowScreen, wideScreen } from '../hooks/useNarrowScreen'
import { servingsOf, weekDinners } from '../lib/journalHouse'
import { closePaper } from '../lib/fitPages'
import { useJournalLook } from '../lib/journalLook'
import { PlusIcon, RecipeIcon, SearchIcon } from './Icons'
import { Scrap, Tape } from './BookParts'
import { ConfirmDialog, Modal } from './Modal'
import { CookbookPages, GroceryPages, PlanPages, RecipeSheet } from './JournalKitchen'
import { RecipeMenu } from './JournalInk'
import { GroupTitle, PhoneRow, Rows } from './MoneyPhone'
import { PageEyebrow } from './PageEyebrow'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const kindLabel = (kind) => (kind === 'favorite' ? 'Favourites' : sectionLabel(kind))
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
export function RecipesView({ recipes, today, startAdding = false, actions, page: place = '', pageTurn, onPage }) {
  const narrow = useNarrowScreen()
  // Step 251: in the Heirloom every kind of recipe is a page of the book (601 to 613), with its recipes on the left and
  // the one you pick on the right. The meal plan (615) and the groceries (617) are pages too.
  const { shown: journal } = useJournalLook()
  const items = recipes.items
  const byId = useMemo(() => new Map(items.map((r) => [r.id, r])), [items])
  const sorted = useMemo(() => sortRecipes(items), [items])
  const [filter, setFilter] = useState('all')
  const kind = !journal || ['plan', 'grocery'].includes(place) ? null : place || 'breakfast' // the kind of recipe the book is open at
  const [picked, setPicked] = useState({}) // the recipe on the right page of each kind
  const [query, setQuery] = useState('')
  // The right side: { kind: 'recipe', id } | { kind: 'grocery' } | { kind: 'plan' } | null (phone list).
  const [pane, setPane] = useState(() => (journal ? (kind ? null : { kind: place }) : narrow || !sorted.length ? null : { kind: 'recipe', id: sorted[0].id }))
  const [form, setForm] = useState(startAdding ? { recipe: null } : null)
  const [toDelete, setToDelete] = useState(null)
  const [cooking, setCooking] = useState(null)
  const [flash, setFlash] = useState('')
  const [planning, setPlanning] = useState(null) // Step 175: the recipe being put on the meal plan
  const [lastId, setLastId] = useState(null) // the recipe to come back to from the other tabs

  const [turned, setTurned] = useState(pageTurn)
  if (turned !== pageTurn) {
    setTurned(pageTurn)
    if (journal) setPane(kind ? null : { kind: place })
    setQuery('')
  }

  // (In the book a search looks through every kind.)
  const shown = filterRecipes(sorted, journal ? (query ? 'all' : kind ?? 'all') : filter, query)
  const counts = recipeCounts(items)
  // The page of a kind opens at what you picked there, else at tonight's supper, else at its first recipe.
  const ofKind = kind ? filterRecipes(sorted, kind) : []
  const tonight = kind ? weekDinners(recipes.plan, byId, today).find((d) => d.today)?.recipeId : null
  const selected = kind ? ofKind.find((x) => x.id === picked[kind]) ?? ofKind.find((x) => x.id === tonight) ?? ofKind[0] ?? null : pane?.kind === 'recipe' ? byId.get(pane.id) ?? null : null
  const groceryLeft = recipes.grocery.filter((g) => !g.done).length

  useEffect(() => {
    if (!flash) return undefined
    const t = setTimeout(() => setFlash(''), 4000)
    return () => clearTimeout(t)
  }, [flash])

  const addToList = (list, times = 1) => {
    const { added } = addToGrocery(recipes.grocery, list)
    actions.addToGrocery(list.map((r) => r.id), times)
    setFlash(added ? `${plural(added, 'item')} added to your grocery list.` : 'Those items are already on your grocery list.')
  }

  const chipList = [
    { id: 'all', label: 'All' },
    ...RECIPE_SECTIONS.filter((s) => counts[s.id] || filter === s.id),
    { id: 'favorite', label: '★ Favourites' },
  ]
  const chips = (
    <div className="category-chips recipe-chips" role="group" aria-label="Show recipes">
      {chipList.map((c) => (
        <button
          key={c.id}
          type="button"
          className="category-chip"
          aria-pressed={filter === c.id}
          onClick={() => setFilter(filter === c.id && c.id !== 'all' ? 'all' : c.id)}
        >
          {c.label}
          <span className="category-chip-count">{counts[c.id] ?? 0}</span>
        </button>
      ))}
    </div>
  )

  const groups = RECIPE_SECTIONS.map((s) => ({ ...s, list: shown.filter((r) => r.section === s.id) })).filter((g) => g.list.length)
  const openOne = (id) => {
    if (!journal) return setPane({ kind: 'recipe', id })
    const r = byId.get(id)
    if (!r) return
    closePaper()
    const to = kind === 'favorite' && r.favorite ? kind : r.section
    setPicked((was) => ({ ...was, [to]: id }))
    if (to !== kind) onPage(to === 'breakfast' ? 'recipes' : `recipes@${to}`)
  }
  const emptyWords =
    items.length === 0
      ? journal
        ? 'No recipes yet. Add your own, or load your cookbook in Settings → Your data → Import recipes.'
        : 'No recipes yet.'
      : !journal || query
        ? 'No recipes match.'
        : kind === 'favorite'
          ? 'No favourites yet. Press the star on a recipe to keep it here.'
          : `No ${sectionLabel(kind).toLowerCase()} recipes yet.`
  const list = (
    <section className={narrow ? 'dash-card recipe-list-card' : 'bl-card recipe-list-card'} data-of="recipes" aria-label="All recipes">
      {!narrow && <label className="notes-search">
        <SearchIcon size={15} />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search recipes or ingredients" aria-label="Search recipes" />
      </label>}
      {!narrow && chips}
      {shown.length === 0 ? (
        <p className="notes-empty-list">{emptyWords}</p>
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
                    onClick={() => openOne(r.id)}
                    data-testid="recipe-item"
                  >
                    <span className="recipe-item-name">{r.name}</span>
                    <span className="recipe-item-meta">
                      {[minutesText(r.totalMin), r.calories !== null && `${r.calories} cal`, r.protein !== null && `${r.protein} g protein`].filter(Boolean).join(' · ')}
                    </span>
                    <span className="recipe-item-marks">
                      {isHighProtein(r) && (
                        <span className="recipe-protein-mark" title={`High protein: ${r.protein} g a serving`}>
                          <span className="visually-hidden">High </span>protein
                        </span>
                      )}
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

  // Step 175 (RC1): on a computer, Cookbook, Meal plan and Grocery list are three tabs.
  const tab = pane?.kind === 'grocery' || pane?.kind === 'plan' ? pane.kind : 'cookbook'
  const mealsPlanned = planSummary(recipes.plan, byId).filled
  const openTab = (id) => {
    if (id === 'cookbook') {
      const back = byId.get(lastId) ?? sorted[0]
      setPane(back ? { kind: 'recipe', id: back.id } : null)
    } else {
      if (pane?.kind === 'recipe') setLastId(pane.id)
      setPane({ kind: id })
    }
  }
  const flashLine = flash && (
    <p className="recipe-flash" role="status">
      {flash}
    </p>
  )
  const head = (title, sub, buttons, backLink = null) => (
    <>
      <header className="nw-head page-head">
        <div>
          <PageEyebrow className="nw-eyebrow" section="Life" page="Recipes" />
          {backLink}
          <h1 data-testid="recipes-headline">{title}</h1>
          <span className="nw-updated" data-testid="recipes-subtitle">
            {sub}
          </span>
        </div>
        <div className="nw-head-right page-tools">{buttons}</div>
      </header>
      {!journal && <div className="view-switch finance-tabs" role="group" aria-label="Recipes view">
        {[
          ['cookbook', 'Cookbook'],
          ['plan', 'Meal plan'],
          ['grocery', `Grocery list${groceryLeft ? ` ${groceryLeft}` : ''}`],
        ].map(([id, label]) => (
          <button key={id} type="button" className={tab === id ? 'is-active' : ''} aria-pressed={tab === id} onClick={() => openTab(id)}>
            {label}
          </button>
        ))}
      </div>}
      {flashLine}
    </>
  )

  let page
  if (pane?.kind === 'grocery') {
    page = <GroceryPane recipes={recipes} byId={byId} today={today} journal={journal} onOpen={openOne} onPlace={onPage} back={back} head={narrow ? null : head} actions={actions} onAddPlan={(list) => addToList(list)} />
  } else if (pane?.kind === 'plan') {
    page = <PlanPane recipes={recipes} byId={byId} today={today} journal={journal} toBuy={groceryLeft} onCook={setCooking} onPlace={onPage} back={back} head={narrow ? null : head} actions={actions} onOpen={openOne} onShop={addToList} />
  } else if (selected) {
    page = (
      <RecipePage
        key={selected.id}
        recipe={selected}
        narrow={narrow}
        back={back}
        book={journal}
        onEdit={() => setForm({ recipe: selected })}
        onFavorite={() => actions.edit(selected.id, { favorite: !selected.favorite })}
        onNotes={(notes) => actions.edit(selected.id, { notes })}
        onCook={(scaled) => setCooking(scaled ?? selected)}
        onShop={(times) => addToList([selected], times)}
        onPlan={() => setPlanning(selected)}
      />
    )
  } else {
    page = (
      <section className={journal ? 'jk-card recipe-empty' : 'dash-card note-page is-empty recipe-empty'} aria-label="No recipe open">
        <RecipeIcon size={28} />
        <p>
          {items.length === 0
            ? 'Add your own recipes, or load your cookbook from a file in Settings → Your data → Import recipes.'
            : journal
              ? kind === 'favorite' ? 'The recipes you star are kept on this page.' : 'The first recipe you add here is written out on this page.'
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
      {!narrow && tab !== 'cookbook' && page}
      {kind && (
        <CookbookPages
          list={
            <RecipeMenu
              title={kindLabel(kind)}
              total={ofKind.length}
              groups={groups}
              titled={Boolean(query) || kind === 'favorite'}
              selected={selected}
              empty={emptyWords}
              query={query}
              onQuery={setQuery}
              onOpen={openOne}
              onAdd={() => setForm({ recipe: null })}
              flash={flashLine}
            />
          }
        >
          {page}
        </CookbookPages>
      )}
      {!narrow && !journal && tab === 'cookbook' && (
        <>
          {head(
            items.length ? `${plural(items.length, 'recipe')} · ${plural(mealsPlanned, 'meal')} planned this week` : 'Start your cookbook',
            'Your cookbook, this week’s meals and what to buy',
            <button type="button" className="button button-primary" onClick={() => setForm({ recipe: null })}>
              <PlusIcon size={15} /> Add recipe
            </button>,
          )}
          <section className="nw-strip" aria-label="Recipes at a glance" data-testid="recipes-strip">
            <div>
              <span className="nw-label">Recipes</span>
              <b>{items.length}</b>
              <small>in your cookbook</small>
            </div>
            <div>
              <span className="nw-label">Favourites</span>
              <b>{counts.favorite ?? 0}</b>
              <small>starred</small>
            </div>
            <div>
              <span className="nw-label">Freezer-friendly</span>
              <b>{counts.freezer ?? 0}</b>
              <small>can be frozen</small>
            </div>
            <div>
              <span className="nw-label">This week</span>
              <b>{plural(mealsPlanned, 'meal')}</b>
              <small>planned · {plural(groceryLeft, 'item')} to buy</small>
            </div>
          </section>
          <div className="recipes-layout">
            {list}
            {page}
          </div>
        </>
      )}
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
          section={kind && kind !== 'favorite' ? kind : undefined}
          names={new Set(items.filter((r) => r.id !== form.recipe?.id).map((r) => recipeKey(r.name)))}
          onClose={() => setForm(null)}
          onDelete={() => setToDelete(form.recipe)}
          onSave={(fields) => {
            if (form.recipe) actions.edit(form.recipe.id, fields)
            else {
              const made = actions.add(fields)
              setFilter('all')
              if (journal) {
                setQuery('')
                setPicked((was) => ({ ...was, [made.section]: made.id }))
                if (made.section !== kind) onPage(made.section === 'breakfast' ? 'recipes' : `recipes@${made.section}`)
              } else setPane({ kind: 'recipe', id: made.id })
            }
            setForm(null)
          }}
        />
      )}
      {toDelete && (
        <ConfirmDialog
          title="Delete this recipe?"
          message={`“${toDelete.name}” will be deleted. You can get it back from Settings → Trash for 30 days.`}
          onConfirm={() => {
            actions.remove(toDelete.id)
            setToDelete(null)
            setForm(null)
            if (!journal) setPane(narrow ? null : sorted.find((r) => r.id !== toDelete.id) ? { kind: 'recipe', id: sorted.find((r) => r.id !== toDelete.id).id } : null)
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

function RecipePage({ recipe: whole, back, narrow = false, book = false, onEdit, onFavorite, onNotes, onCook, onShop, onPlan }) {
  // Step 245: the Heirloom can write the amounts out for more or fewer people. Nothing is saved.
  const written = book ? servingsOf(whole.serves) : null
  const [serving, setServing] = useState(written)
  const [writtenFor, setWrittenFor] = useState(written)
  if (writtenFor !== written) {
    setWrittenFor(written)
    setServing(written) // the recipe itself was changed in its form
  }
  const share = written && serving ? serving / written : 1
  const r = share === 1 ? whole : { ...whole, serves: String(serving), ingredients: whole.ingredients.map((l) => (isHeading(l) ? l : scaleLine(l, share))) }
  const [foldOpen] = useState(Boolean(r.notes)) // the fold starts open when you've written notes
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
              <li key={i} className="recipe-ing-heading" data-heading>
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

  if (book)
    return (
      <RecipeSheet
        recipe={r}
        times={times.filter((t) => !t.startsWith('Total') && !(written && t.startsWith('Serves')))}
        stamps={[isHighProtein(r) && 'High protein', r.freezerLife && 'Freezer'].filter(Boolean)}
        nutrition={nutrition}
        servings={
          written && (
            <p className="jk-serves" role="group" aria-label="Servings">
              <button type="button" onClick={() => setServing(serving - 1)} disabled={serving <= 1} aria-label="Fewer servings">
                −
              </button>
              <span aria-live="polite">serves {serving}</span>
              <button type="button" onClick={() => setServing(serving + 1)} disabled={serving >= 99} aria-label="More servings">
                +
              </button>
            </p>
          )
        }
        ingredients={
          <>
            {ingredients}
            {share !== 1 && <p className="jk-scaled">Written for {written}. A line that doesn’t start with an amount stays as it was.</p>}
          </>
        }
        notes={notesBox}
        buttons={
          <>
            <button type="button" className="button button-primary" onClick={() => onCook(r)} disabled={!r.steps.length}>
              Start cooking
            </button>
            <button type="button" className="button button-ghost" onClick={() => onShop(share)} disabled={!r.ingredients.length} aria-label="Add to grocery list">
              Grocery list
            </button>
            <button type="button" className="button button-ghost" onClick={onPlan} aria-label="Add to meal plan">
              Meal plan
            </button>
            <button type="button" className="button button-ghost" aria-pressed={r.favorite} onClick={onFavorite} aria-label={r.favorite ? 'Favourite' : 'Add to favourites'} title={r.favorite ? 'Favourite' : 'Add to favourites'}>
              <Star on={r.favorite} />
            </button>
            <button type="button" className="button button-ghost" onClick={onEdit}>
              Edit
            </button>
          </>
        }
      />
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
            {isHighProtein(r) && <span>High protein</span>}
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
        <button type="button" className="phone-gold-button" onClick={() => onCook()} disabled={!r.steps.length}>
          <span aria-hidden="true">▶</span> Start cooking
        </button>
        <div className="recipe-phone-links">
          <button type="button" className="text-button" aria-pressed={r.favorite} onClick={onFavorite}>
            <Star on={r.favorite} /> {r.favorite ? 'Favourite' : 'Add to favourites'}
          </button>
          <button type="button" className="text-button" onClick={() => onShop()} disabled={!r.ingredients.length}>
            🛒 Add to grocery list
          </button>
          <button type="button" className="text-button" onClick={onEdit}>
            Edit
          </button>
        </div>
      </article>
    )

  return (
    <article className="bl-card recipe-page" aria-label={`Recipe: ${r.name}`} data-testid="recipe-page">
      <div className="recipe-page-head">
        <div>
          <p className="recipe-section-label">{sectionLabel(r.section)}</p>
          <h2 className="recipe-title">{r.name}</h2>
          {r.summary && <p className="recipe-summary">{r.summary}</p>}
          <p className="recipe-facts" data-testid="recipe-facts">
            {times.join(' · ')}
            {r.freezerLife && <span className="recipe-freezer-pill">❄ Freezes {r.freezerLife}</span>}
            {isHighProtein(r) && <span className="recipe-freezer-pill is-protein">High protein</span>}
          </p>
        </div>
        <div className="recipe-actions-row">
          <button type="button" className="button button-primary" onClick={() => onCook()} disabled={!r.steps.length}>
            Start cooking
          </button>
          <button type="button" className="button button-ghost" onClick={() => onShop()} disabled={!r.ingredients.length}>
            Add to grocery list
          </button>
          <button type="button" className="button button-ghost" onClick={onPlan}>
            Add to meal plan
          </button>
          <button type="button" className="button button-ghost" aria-pressed={r.favorite} onClick={onFavorite}>
            <Star on={r.favorite} /> {r.favorite ? 'Favourite' : 'Add to favourites'}
          </button>
          <button type="button" className="button button-ghost" onClick={onEdit}>
            Edit
          </button>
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
        <div>
          {instructions}
          {tips}
        </div>
      </div>
      <details className="recipe-fold" open={foldOpen}>
        <summary>{[(r.storage || r.reheating) && 'Storage & reheating', r.swaps.length > 0 && 'Swaps & substitutions', 'Your notes'].filter(Boolean).join(' · ')}</summary>
        {keeping}
        {notesBox}
      </details>
    </article>
  )
}

function GroceryPane({ recipes, byId, today, journal = false, back, head, actions, onAddPlan, onOpen, onPlace }) {
  const [draft, setDraft] = useState('')
  const groups = groceryGroups(recipes.grocery)
  const done = recipes.grocery.filter((g) => g.done).length
  const planIds = planRecipeIds(recipes.plan, byId)
  const [confirmClear, setConfirmClear] = useState(false)

  const left = recipes.grocery.length - done
  const clearButtons = recipes.grocery.length > 0 && (
    <>
      <button type="button" className={`button button-ghost ${head ? '' : 'button-small'}`} disabled={!done} onClick={() => actions.clearGrocery(true)}>
        Clear ticked
      </button>
      <button type="button" className={`button button-ghost ${head ? '' : 'button-small'}`} onClick={() => setConfirmClear(true)}>
        Clear all
      </button>
    </>
  )

  const addForm = (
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
  )
  const sections = groups.map((g) => (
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
  ))
  const confirm = confirmClear && (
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
  )
  const weekButton = (
    <button type="button" className="button button-primary button-small" disabled={!planIds.length} onClick={() => onAddPlan(planIds.map((id) => byId.get(id)))}>
      Add this week&apos;s meals ({plural(planIds.length, 'recipe')})
    </button>
  )

  if (journal)
    return (
      <>
        {head(left ? `${plural(left, 'thing')} to buy` : recipes.grocery.length ? 'All in the cart' : 'Nothing to buy', 'By the parts of the store', clearButtons)}
        <GroceryPages
          sheet={
            <Scrap seed={34} tone="paper" className="jk-sheet" aria-label="Grocery list" data-testid="grocery-pane">
              <Tape />
              <p className="recipe-fine">
                {recipes.grocery.length === 0 ? 'Empty. Add a recipe with “Add to grocery list”, or add this week’s meals.' : `${done} of ${recipes.grocery.length} ticked`}
              </p>
              {sections}
            </Scrap>
          }
          add={
            <section className="jk-adding" aria-label="Add to the list">
              {addForm}
              {weekButton}
            </section>
          }
          recipes={recipes}
          byId={byId}
          today={today}
          onOpen={onOpen}
          onPlace={onPlace}
        />
        {confirm}
      </>
    )

  return (
    <>
    {head?.(left ? `Grocery list: ${plural(left, 'item')} to buy` : recipes.grocery.length ? 'Grocery list: all ticked off' : 'Grocery list: nothing to buy', 'Grouped by store section, with the recipe each item is for', clearButtons)}
    <section className={head ? 'bl-card recipe-pane is-grocery' : 'dash-card recipe-pane'} aria-label="Grocery list" data-testid="grocery-pane">
      {back}
      <div className="recipe-pane-head">
        <div>
          {!head && <h2 className="recipe-title">Grocery list</h2>}
          <p className="recipe-fine">
            {recipes.grocery.length === 0 ? 'Empty. Add a recipe with “Add to grocery list”, or add this week’s meals.' : `${done} of ${recipes.grocery.length} ticked`}
          </p>
        </div>
        {weekButton}
      </div>
      {addForm}
      {sections}
      {!head && clearButtons && <div className="grocery-foot">{clearButtons}</div>}
      {confirm}
    </section>
    </>
  )
}

function PlanPane({ recipes, byId, today, onCook, journal = false, toBuy, back, head, actions, onOpen, onShop, onPlace }) {
  const sorted = useMemo(() => sortRecipes(recipes.items), [recipes.items])
  const byKey = useMemo(() => new Map(recipes.items.map((r) => [recipeKey(r.name), r])), [recipes.items])
  const summary = planSummary(recipes.plan, byId)
  const ids = planRecipeIds(recipes.plan, byId)
  const [confirmClear, setConfirmClear] = useState(false)
  const commit = (day, meal, value) => {
    const r = byKey.get(recipeKey(value))
    actions.setCell(day, meal, r ? { recipeId: r.id } : { text: value })
  }

  const small = head ? '' : 'button-small'
  const buttons = (
    <>
      <button type="button" className={`button button-ghost ${small}`} disabled={!summary.filled} onClick={() => setConfirmClear(true)}>
        Clear week
      </button>
      <button type="button" className={`button button-primary ${small}`} disabled={!ids.length} onClick={() => onShop(ids.map((id) => byId.get(id)))}>
        {head ? 'Add week to grocery list' : 'Add to grocery list'}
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
        {head && label && (
          <span className="meal-text" aria-hidden="true">
            {journal ? <span>{label}</span> : label}
          </span>
        )}
        {cell.recipeId && (
          <button type="button" className="meal-open" onClick={() => onOpen(cell.recipeId)} aria-label={`Open ${label}`}>
            ↗
          </button>
        )}
      </span>
    )
  }

  const confirm = confirmClear && (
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
  )
  const names = (
    <datalist id="recipe-names">
      {sorted.map((r) => (
        <option key={r.id} value={r.name} />
      ))}
    </datalist>
  )
  const across = head && !journal
  const week = (
    <div className={`meal-plan ${across ? 'is-week' : ''}`} role="table" aria-label="This week's meals">
      <div role="row" className="meal-plan-row is-head" data-heading>
        <span role="columnheader" />
        {(across ? DAYS : MEALS).map((c) => (
          <span role="columnheader" key={c.id}>
            {c.label}
          </span>
        ))}
      </div>
      {(across ? MEALS : DAYS).map((r) => (
        <div role="row" className="meal-plan-row" key={r.id}>
          <span role="rowheader" className="meal-plan-day">
            {r.label}
          </span>
          {(across ? DAYS.map((d) => [d, r]) : MEALS.map((m) => [r, m])).map(([d, m]) => cellFor(d, m))}
        </div>
      ))}
    </div>
  )

  if (journal)
    return (
      <>
        {head('This week’s table', `${plural(summary.filled, 'meal')} planned`, buttons)}
        <PlanPages
          today={today}
          onCook={onCook}
          board={
            <section className="jk-board" aria-label="Meal plan" data-testid="plan-pane">
              {names}
              {week}
              <p data-testid="plan-summary">
                {summary.filled} of {summary.cells} meals planned.
                {summary.avgCalories !== null && ` About ${summary.avgCalories.toLocaleString()} cal and ${summary.avgProtein} g protein a day from recipes.`}
              </p>
              <p>Type a recipe&apos;s name to link it, or anything else (like “Leftovers”).</p>
            </section>
          }
          recipes={recipes}
          byId={byId}
          left={toBuy}
          onOpen={onOpen}
          onPlace={onPlace}
        />
        {confirm}
      </>
    )

  return (
    <>
    {head?.(`This week: ${plural(summary.filled, 'meal')} planned`, 'Breakfast, lunch, dinner and a snack for each day', buttons)}
    <section className={head ? 'bl-card recipe-pane' : 'dash-card recipe-pane'} aria-label="Meal plan" data-testid="plan-pane">
      {back}
      <div className="recipe-pane-head">
        <div>
          {!head && <h2 className="recipe-title">Meal plan</h2>}
          <p className="recipe-fine" data-testid="plan-summary">
            {summary.filled} of {summary.cells} meals planned
            {summary.avgCalories !== null && ` · about ${summary.avgCalories.toLocaleString()} cal and ${summary.avgProtein} g protein a day from recipes`}
          </p>
        </div>
        {!head && <div className="recipe-small-actions">{buttons}</div>}
      </div>
      <p className="recipe-fine">Type a recipe&apos;s name to link it, or anything else (like “Leftovers”).</p>
      {names}
      {week}
      {confirm}
    </section>
    </>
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

  // In the book it lies over all of it, the fold, the corners and the notes too, not only over the open page.
  const [book] = useState(() => document.querySelector('.app.in-book'))
  const cook = (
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
  return book ? createPortal(cook, book) : cook
}

function RecipeForm({ recipe, section, names, onSave, onDelete, onClose }) {
  const editing = Boolean(recipe)
  const r = recipe ?? {}
  const num = (v) => (v === null || v === undefined ? '' : String(v))
  const [f, setF] = useState(() => ({
    name: r.name ?? '',
    section: r.section ?? section ?? 'dinner',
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
