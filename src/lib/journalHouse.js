// Step 245: what the Heirloom's Library, Kitchen and Health pages say in drawings (the shelf of spines, the pan on
// the stove, the tape measure, the miles of each week). Pure and tested; nothing here is saved.

import { addDays, fromDateKey } from './dates'
import { isRestDay, plannedWorkout } from './health'
import { DAYS, MEALS, cellLabel } from './recipes'
import { startOfWeek } from './planner'

const WORDS = ['None', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen', 'Twenty']
/** 9 → "Nine", and 31 → "31". */
export const inWords = (n) => WORDS[n] ?? String(n)

/** A steady whole number from some words, so a book always has the same spine. */
const sumOf = (s) => [...s].reduce((n, c) => (n * 31 + c.codePointAt(0)) % 9973, 7)

/* ---------- The Library ---------- */

/** The headline on the shelf: "Nine of twelve", or how many without a goal. `y` is bookYear's answer. */
export const shelfWords = (y) => (y.goal ? `${inWords(y.done)} of ${inWords(y.goal).toLowerCase()}` : y.done ? `${inWords(y.done)} ${y.done === 1 ? 'book' : 'books'} read` : 'The first shelf')

const SHELF = 32
/**
 * The books finished in a year, oldest first, as spines, then a gap for each one still to go. At most 32 places: the
 * newest books are kept, and the words beside the shelf hold the real count. → { spines: [{ book, tone, height, wide }], gaps }
 */
export function spinesOf(books, year, goal) {
  const done = books.filter((b) => b.status === 'finished' && b.finishedOn?.startsWith(year)).sort((a, b) => a.finishedOn.localeCompare(b.finishedOn))
  const spines = done.slice(-SHELF).map((book) => {
    const n = sumOf(book.title)
    return { book, tone: n % 7, height: 124 + (n % 5) * 10, wide: n % 3 }
  })
  return { spines, gaps: Math.min(SHELF - spines.length, Math.max(0, (goal ?? 0) - done.length)) }
}
export const spineTone = (book) => sumOf(book.title) % 7

/** How many of the finished books got each number of stars, best first, from five down to the lowest one given. */
export function starCounts(books) {
  const rated = books.filter((b) => b.status === 'finished' && b.rating)
  if (!rated.length) return []
  const lowest = Math.min(...rated.map((b) => b.rating))
  return Array.from({ length: 6 - lowest }, (_, i) => ({ stars: 5 - i, count: rated.filter((b) => b.rating === 5 - i).length }))
}

/* ---------- The Kitchen ---------- */

// The colors that go into the pan, by the words of the ingredients.
const FOODS = [
  [/\b(spinach|kale|lettuce|broccoli|zucchini|cucumbers?|green beans|peas|asparagus|celery|cilantro|parsley|basil|herbs?|chives|scallions?|limes?|avocados?)\b/i, '#5d7a35', 'leaf'],
  [/\b(black beans|beans|lentils|raisins|olives|chocolate)\b/i, '#3a1a14', 'bean'],
  [/\b(ground beef|beef|steak|sausage|bacon|mushrooms?|brisket)\b/i, '#6d3a22', 'bean'],
  [/\b(tomato(es)?|salsa|red peppers?|chili|paprika|strawberr(y|ies))\b/i, '#b5341f', 'round'],
  [/\b(bell peppers?|peppers?|carrots?|sweet potato(es)?|oranges?|salmon|shrimp)\b/i, '#d9682c', 'leaf'],
  [/\b(lemons?|corn|cheddar|cheese|egg yolks?|pineapple|bananas?|mustard)\b/i, '#e8b93a', 'round'],
  [/\b(chicken|turkey|pork|bread|tortillas?|oats|potato(es)?|pancakes?|granola|nuts?|almonds|walnuts)\b/i, '#c98d4e', 'round'],
  [/\b(rice|orzo|pasta|noodles|eggs?|onions?|garlic|feta|mozzarella|yogurt|cream|milk|coconut)\b/i, '#f3e6c4', 'grain'],
  [/\b(blueberr(y|ies)|berries|grapes|cabbage|beets?)\b/i, '#5b3a66', 'round'],
]
/** What to draw in the pan: up to six { color, shape }, in the order the recipe names them; [] when nothing is known. */
export function panBits(ingredients) {
  const bits = []
  for (const line of ingredients) {
    const food = FOODS.find(([re]) => re.test(line))
    if (food && !bits.some((b) => b.color === food[1])) bits.push({ color: food[1], shape: food[2] })
    if (bits.length === 6) break
  }
  return bits
}

/** The number of servings a recipe is written for, when it says one plain number ("6", "6 bowls"); else null. */
export function servingsOf(serves) {
  const m = /^\s*(?:about\s+)?(\d{1,3})(?!\s*(?:[-–.]|to\b|or\b)\s*\d)\b/i.exec(serves ?? '')
  return m && Number(m[1]) > 0 ? Number(m[1]) : null
}

/** The planned recipes, each once, with where in the week it is: [{ recipe, when: 'Mon and Sat dinner' }]. */
export function plannedRecipes(plan, byId) {
  const found = new Map()
  for (const d of DAYS) {
    for (const m of MEALS) {
      const recipe = byId.get(plan[d.id][m.id].recipeId)
      if (!recipe) continue
      if (!found.has(recipe.id)) found.set(recipe.id, { recipe, meals: new Map() })
      const { meals } = found.get(recipe.id)
      meals.set(m.id, [...(meals.get(m.id) ?? []), d.label])
    }
  }
  const list = (words) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`)
  return [...found.values()].map(({ recipe, meals }) => ({
    recipe,
    when: MEALS.filter((m) => meals.has(m.id)).map((m) => `${list(meals.get(m.id))} ${m.label.toLowerCase()}`).join('; '),
  }))
}

/** The week's dinners, Monday first: [{ id, label, text, recipeId, today }]. */
export function weekDinners(plan, byId, today) {
  const now = (fromDateKey(today).getDay() + 6) % 7
  return DAYS.map((d, i) => {
    const cell = plan[d.id].dinner
    return { id: d.id, label: d.label, text: cellLabel(cell, byId), recipeId: byId.has(cell.recipeId) ? cell.recipeId : null, today: i === now }
  })
}

/* ---------- Health ---------- */

/**
 * The tape measure: the latest weight in the middle of nine marks, and the year's first weigh-in to set it against.
 * → { latest, first, firstOn, marks: [174, 175, …], at } (`at` is 0 to 100), or null with no weight logged.
 */
export function weightTape(entries, today) {
  const weighed = entries.filter((e) => e.weight !== null && e.weight !== undefined && e.date <= today).sort((a, b) => a.date.localeCompare(b.date))
  if (!weighed.length) return null
  const latest = weighed.at(-1).weight
  const first = weighed.find((e) => e.date.startsWith(today.slice(0, 4)))
  const from = Math.round(latest) - 4
  return {
    latest,
    first: first && first !== weighed.at(-1) ? first.weight : null,
    firstOn: first?.date ?? null,
    marks: Array.from({ length: 9 }, (_, i) => from + i),
    at: ((latest - from + 0.5) / 9) * 100,
  }
}

/** The miles run in each of the last `weeks` weeks (Monday first), oldest first: [{ week, miles, now }]; [] with none. */
export function milesByWeek(entries, today, weeks = 8) {
  const start = startOfWeek(today)
  const list = Array.from({ length: weeks }, (_, i) => {
    const week = addDays(start, (i - weeks + 1) * 7)
    const end = addDays(week, 7)
    const miles = entries.filter((e) => e.date >= week && e.date < end).reduce((n, e) => n + (e.runMiles || 0), 0)
    return { week, miles: Math.round(miles * 10) / 10, now: i === weeks - 1 }
  })
  return list.some((w) => w.miles) ? list : []
}

/** The next planned workout after today, within a week: { date, day }, or null (also when the routine is off). */
export function nextWorkout(workout, today) {
  for (let i = 1; i <= 7; i++) {
    const date = addDays(today, i)
    const day = plannedWorkout(workout, date)
    if (day && !isRestDay(day)) return { date, day }
  }
  return null
}
