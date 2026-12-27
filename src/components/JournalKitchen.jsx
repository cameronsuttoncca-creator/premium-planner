// Step 245: the Heirloom's Kitchen: the cookbook beside the groceries and the week's dinners (601), the meal plan
// on a chalkboard (603), the grocery list (605), and one recipe over two pages. The parts that do the work come from
// Recipes.jsx; here they are laid out and drawn.

import { useState } from 'react'
import { groceryGroups, minutesText } from '../lib/recipes'
import { panBits, plannedRecipes, weekDinners } from '../lib/journalHouse'
import { Scrap, Tape } from './BookParts'
import { Spread } from './JournalMoney'

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/* ---------- 601: the cookbook ---------- */

/** The week's dinners on a paper bag. A linked recipe opens. */
function Dinners({ plan, byId, today, onOpen, onPlan }) {
  return (
    <section className="jk-bag" aria-labelledby="jk-bag" data-testid="week-dinners">
      <h2 id="jk-bag">This week</h2>
      <ol>
        {weekDinners(plan, byId, today).map((d) => (
          <li key={d.id} className={d.today ? 'is-today' : ''}>
            <span>{d.label}</span>
            {d.recipeId ? (
              <button type="button" onClick={() => onOpen(d.recipeId)}>
                {d.text}
              </button>
            ) : (
              <b>{d.text || <i aria-label="Nothing planned">…</i>}</b>
            )}
          </li>
        ))}
      </ol>
      {onPlan && (
        <button type="button" className="text-button" onClick={onPlan}>
          Meal plan, 603
        </button>
      )}
    </section>
  )
}

const ON_LIST = 11
/** The first things to buy, to tick off here; the whole list is on its own page. */
function ToBuy({ grocery, onToggle, onAll }) {
  const items = groceryGroups(grocery).flatMap((g) => g.items)
  const done = items.filter((g) => g.done).length
  const shown = [...items.filter((g) => !g.done), ...items.filter((g) => g.done)].slice(0, ON_LIST)
  return (
    <Scrap seed={34} tone="paper" className="jk-tobuy" aria-label="Groceries" data-testid="kitchen-groceries">
      <Tape />
      <h2>Groceries</h2>
      <p>{items.length ? `${done} of ${items.length} in the cart` : 'Nothing to buy. Open a recipe and add it to the list.'}</p>
      <ul>
        {shown.map((g) => (
          <li key={g.id} className={g.done ? 'is-done' : ''}>
            <label>
              <input type="checkbox" checked={g.done} onChange={() => onToggle(g.id)} />
              <span>{g.text}</span>
            </label>
          </li>
        ))}
      </ul>
      <button type="button" className="text-button" onClick={onAll}>
        {items.length > ON_LIST ? `All ${items.length}, 605` : 'Groceries, 605'}
      </button>
    </Scrap>
  )
}

/** Tonight's recipe on its card. */
function Tonight({ recipe: r, onOpen, onCook }) {
  return (
    <section className="jk-card is-tonight" aria-label={`Tonight: ${r.name}`} data-testid="kitchen-tonight">
      <header>
        <h2>
          <button type="button" onClick={() => onOpen(r.id)}>
            {r.name}
          </button>
        </h2>
        <span>{[minutesText(r.totalMin), r.serves && `serves ${r.serves}`].filter(Boolean).join(', ')}</span>
      </header>
      <p className="jk-tonight">On tonight.</p>
      <div className="jr-buttons">
        <button type="button" className="button button-primary" onClick={() => onCook(r)} disabled={!r.steps.length}>
          Start cooking
        </button>
        <button type="button" className="button button-ghost" onClick={() => onOpen(r.id)}>
          Open the recipe
        </button>
      </div>
    </section>
  )
}

export function CookbookPages({ list, recipes, byId, today, onOpen, onCook, onToggle, onPlace }) {
  const tonight = weekDinners(recipes.plan, byId, today).find((d) => d.today)
  const recipe = byId.get(tonight?.recipeId)
  return (
    <Spread
      className="jk-book"
      left={list}
      right={
        <>
          {recipe && <Tonight recipe={recipe} onOpen={onOpen} onCook={onCook} />}
          <div className="jk-two">
            <ToBuy grocery={recipes.grocery} onToggle={onToggle} onAll={() => onPlace('recipes@grocery')} />
            <Dinners plan={recipes.plan} byId={byId} today={today} onOpen={onOpen} onPlan={() => onPlace('recipes@plan')} />
          </div>
        </>
      }
    />
  )
}

/* ---------- 603: the meal plan ---------- */

export function PlanPages({ board, recipes, byId, left, onOpen, onPlace }) {
  const planned = plannedRecipes(recipes.plan, byId)
  return (
    <Spread
      className="jk-plan"
      left={board}
      right={
        <>
          {planned.length > 0 ? (
            <ul className="jk-cards" aria-label="Recipes this week" data-testid="plan-recipes">
              {planned.map(({ recipe: r, when }) => (
                <li key={r.id} className="jk-card">
                  <header>
                    <h2>
                      <button type="button" onClick={() => onOpen(r.id)}>
                        {r.name}
                      </button>
                    </h2>
                    <span>{minutesText(r.totalMin)}</span>
                  </header>
                  <p>{when}</p>
                  <small>{[r.serves && `Serves ${r.serves}`, r.protein !== null && `${r.protein} g protein`].filter(Boolean).join(', ')}</small>
                </li>
              ))}
            </ul>
          ) : (
            <section className="jk-card">
              <p>Type a recipe’s name on the board and its card is laid out here.</p>
            </section>
          )}
          <div className="jm-row">
            {planned.length > 0 && <p className="jm-sticky is-yellow">{left ? `${plural(left, 'thing')} still to buy.` : 'Nothing left to buy.'}</p>}
            <button type="button" className="button button-primary" onClick={() => onPlace('recipes@grocery')}>
              Groceries, 605
            </button>
          </div>
        </>
      }
    />
  )
}

/* ---------- 605: the grocery list ---------- */

export function GroceryPages({ sheet, add, recipes, byId, today, onOpen, onPlace }) {
  const wanted = new Map()
  for (const g of recipes.grocery) for (const name of g.from) wanted.set(name, [...(wanted.get(name) ?? []), g])
  return (
    <Spread
      className="jk-grocery"
      left={sheet}
      right={
        <>
          {add}
          <div className="jk-two is-even">
            {wanted.size > 0 && (
              <section className="jk-for" aria-labelledby="jk-for">
                <h2 id="jk-for">What it is for</h2>
                <ul>
                  {[...wanted].map(([name, items]) => (
                    <li key={name}>
                      <span>{name}</span>
                      <small>{items.some((g) => !g.done) ? `${items.filter((g) => !g.done).length} to buy` : 'all in the cart'}</small>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <Dinners plan={recipes.plan} byId={byId} today={today} onOpen={onOpen} onPlan={() => onPlace('recipes@plan')} />
          </div>
        </>
      }
    />
  )
}

/* ---------- One recipe ---------- */

// Places for the pieces in the pan, spread like the seeds of a sunflower.
const PLACES = Array.from({ length: 64 }, (_, i) => {
  const [r, a] = [Math.sqrt((i + 0.5) / 64), i * 2.39996]
  return { x: Math.cos(a) * r, y: Math.sin(a) * r, turn: (i * 47) % 180 }
})
const PIECES = {
  leaf: <rect x="-10" y="-4.5" width="20" height="9" rx="4" />,
  bean: <ellipse rx="8.500" ry="5.500" />,
  round: <circle r="8" />,
  grain: <ellipse rx="6" ry="3" />,
}

/** What is cooking, in the colors of its ingredients: dinner in a skillet, breakfast and lunch on a plate, the rest in a bowl. */
export function PanPicture({ recipe }) {
  const bits = panBits(recipe.ingredients)
  const ware = ['dinner', 'mealprep'].includes(recipe.section) ? 'skillet' : ['breakfast', 'lunch'].includes(recipe.section) ? 'plate' : 'bowl'
  const base = { skillet: '#8f4a22', plate: '#fbf4e4', bowl: '#e9d3a2' }[ware]
  return (
    <div className="jk-picture" aria-hidden="true">
      <Tape />
      <svg viewBox="0 0 582 250" preserveAspectRatio="xMidYMid slice">
        <rect width="582" height="250" fill="#a8703d" />
        <g fill="none" stroke="#8a5629" strokeWidth="2">
          {[14, 56, 98, 140, 182, 224].map((y) => (
            <path key={y} d={`M0 ${y + 6}C150 ${y - 6} 320 ${y + 20} 582 ${y}`} />
          ))}
        </g>
        {ware === 'skillet' && <path d="M372 108 566 62l8 30-190 50Z" fill="#26201d" />}
        <circle cx="276" cy="126" r="118" fill={ware === 'skillet' ? '#26201d' : ware === 'plate' ? '#f3ead6' : '#48617a'} />
        {ware === 'plate' && <circle cx="276" cy="126" r="118" fill="none" stroke="#7b2a25" strokeWidth="4" />}
        <circle cx="276" cy="126" r="101" fill={base} />
        {bits.length > 0 &&
          PLACES.map((p, i) => (
            <g key={i} fill={bits[i % bits.length].color} transform={`translate(${276 + p.x * 90} ${126 + p.y * 90}) rotate(${p.turn})`}>
              {PIECES[bits[i % bits.length].shape]}
            </g>
          ))}
      </svg>
    </div>
  )
}

/** The steps, to tick off as you go (nothing is saved, like the ingredients). */
function Steps({ steps }) {
  const [done, setDone] = useState(() => new Set())
  const flip = (i) => setDone((was) => new Set(was.has(i) ? [...was].filter((x) => x !== i) : [...was, i]))
  if (!steps.length) return <p className="recipe-fine">No steps yet.</p>
  return (
    <ol>
      {steps.map((s, i) => (
        <li key={i} className={done.has(i) ? 'is-done' : ''}>
          <label>
            <input type="checkbox" checked={done.has(i)} onChange={() => flip(i)} />
            <span>{s}</span>
          </label>
        </li>
      ))}
    </ol>
  )
}

export function OneRecipePages({ recipe: r, times, nutrition, servings, ingredients, notes }) {
  return (
    <Spread
      className="jk-one"
      data-testid="recipe-page"
      left={
        <>
          <PanPicture recipe={r} />
          <section className="jk-card is-lined" aria-label="Ingredients and nutrition">
            <div className="jk-card-top">
              <p data-testid="recipe-facts">{times.join(', ')}</p>
              {servings}
            </div>
            <div className={nutrition.length ? 'jk-label-row' : ''}>
              {ingredients}
              {nutrition.length > 0 && (
                <div className="jk-label">
                  <b>Nutrition</b>
                  <dl data-testid="recipe-nutrition">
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
                  <small>{r.nutritionNote || 'Per serving.'}</small>
                </div>
              )}
            </div>
          </section>
        </>
      }
      right={
        <>
          <Scrap seed={88} tone="paper" className="jk-how" aria-label="How to make it">
            <div className="jk-how-top">
              <h2>How to make it</h2>
              {r.totalMin !== null && <span>{minutesText(r.totalMin)}</span>}
            </div>
            <Steps steps={r.steps} />
          </Scrap>
          <div className="jm-pair">
            {(r.storage || r.reheating || r.freezerLife) && (
              <section className="jk-masking" aria-label="Keeping it">
                {r.freezerLife && (
                  <p className="jm-pen" data-testid="recipe-freezer">
                    Freezer: keeps {r.freezerLife}
                  </p>
                )}
                {r.freezerReheat && <p>{r.freezerReheat}</p>}
                {r.storage && (
                  <p>
                    <b>Storage:</b> {r.storage}
                  </p>
                )}
                {r.reheating && (
                  <p>
                    <b>Reheating:</b> {r.reheating}
                  </p>
                )}
              </section>
            )}
            {r.swaps.length > 0 && (
              <section className="jk-swaps" aria-labelledby={`swaps-${r.id}`}>
                <h2 id={`swaps-${r.id}`}>Swaps</h2>
                <ul>
                  {r.swaps.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </section>
            )}
            {r.tip && (
              <Scrap seed={91} className="jk-tip" aria-label="Cook’s tip">
                <p className="jm-pen">{r.tip}</p>
              </Scrap>
            )}
          </div>
          {notes}
        </>
      }
    />
  )
}
