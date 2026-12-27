// Recipes (Step 91): your cookbook. Each recipe has its section, times, servings, difficulty,
// nutrition per serving, ingredients and numbered steps, storage, reheating, swaps, a cook's tip,
// freezer details, a favourite star and your own notes. The Recipes section also holds a
// weekly meal plan (Mon–Sun × breakfast, lunch, dinner, snack) and a grocery list.

import { searchWords, simplify } from './search'
import { makeId } from './tasks'

export const RECIPE_SECTIONS = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snacks', label: 'Snacks' },
  { id: 'sides', label: 'Sides' },
  { id: 'mealprep', label: 'Meal prep' },
]
const SECTION_IDS = RECIPE_SECTIONS.map((s) => s.id)
export const sectionLabel = (id) => RECIPE_SECTIONS.find((s) => s.id === id)?.label ?? 'Other'

export const DIFFICULTIES = [
  { id: 'easy', label: 'Easy' },
  { id: 'medium', label: 'Medium' },
  { id: 'hard', label: 'Hard' },
]
export const DAYS = [
  { id: 'mon', label: 'Mon' },
  { id: 'tue', label: 'Tue' },
  { id: 'wed', label: 'Wed' },
  { id: 'thu', label: 'Thu' },
  { id: 'fri', label: 'Fri' },
  { id: 'sat', label: 'Sat' },
  { id: 'sun', label: 'Sun' },
]
export const MEALS = [
  { id: 'breakfast', label: 'Breakfast' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'dinner', label: 'Dinner' },
  { id: 'snack', label: 'Snack' },
]
/** "High protein" means at least this many grams of protein a serving. */
export const HIGH_PROTEIN = 30

const text = (v) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const whole = (v, hi = 99999) => {
  if (v === '' || v === null || v === undefined) return null
  const n = Math.round(Number(v))
  return Number.isFinite(n) && n >= 0 ? Math.min(hi, n) : null
}
const lines = (v) =>
  (Array.isArray(v) ? v : text(v).split('\n'))
    .map((x) => text(x).trim())
    .filter(Boolean)
    .slice(0, 200)

/** A list of lines as the text in a form box (one per line), and back. */
export const linesToText = (list) => (list ?? []).join('\n')
export const textToLines = (s) => lines(s)

/** An ingredient line ending with ':' is a small heading ("For the sauce:"). */
export const isHeading = (line) => /:\s*$/.test(line)

/** Clean the form's (or a file's) fields into a recipe's fields. The name is required (checked by the form). */
export function recipeFields(f) {
  const prepMin = whole(f.prepMin, 10000)
  const cookMin = whole(f.cookMin, 10000)
  const typedTotal = whole(f.totalMin, 10000)
  return {
    name: text(f.name).trim().slice(0, 160),
    section: SECTION_IDS.includes(f.section) ? f.section : 'dinner',
    summary: text(f.summary).trim(),
    prepMin,
    cookMin,
    // The total is what was typed, else prep + cook.
    totalMin: typedTotal ?? (prepMin !== null || cookMin !== null ? (prepMin ?? 0) + (cookMin ?? 0) : null),
    serves: text(f.serves).trim().slice(0, 60),
    difficulty: DIFFICULTIES.some((d) => d.id === f.difficulty) ? f.difficulty : '',
    calories: whole(f.calories),
    protein: whole(f.protein, 1000),
    carbs: whole(f.carbs, 1000),
    fat: whole(f.fat, 1000),
    nutritionNote: text(f.nutritionNote).trim(),
    ingredients: lines(f.ingredients),
    steps: lines(f.steps),
    storage: text(f.storage).trim(),
    reheating: text(f.reheating).trim(),
    swaps: lines(f.swaps),
    tip: text(f.tip).trim(),
    freezerLife: text(f.freezerLife).trim().slice(0, 60),
    freezerReheat: text(f.freezerReheat).trim(),
  }
}

export function createRecipe(fields = {}, now = new Date()) {
  const at = now.toISOString()
  return { id: `recipe-${makeId()}`, ...recipeFields(fields), favorite: fields.favorite === true, notes: text(fields.notes).trim(), createdAt: at, updatedAt: at }
}

export function updateRecipe(recipe, fields, now = new Date()) {
  const merged = { ...recipe, ...fields }
  return {
    ...recipe,
    ...recipeFields(merged),
    favorite: merged.favorite === true,
    notes: text(merged.notes),
    updatedAt: now.toISOString(),
  }
}

/** Check and clean a saved recipe; null if it isn't one. */
export function normalizeRecipe(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id || !text(raw.name).trim()) return null
  const at = typeof raw.createdAt === 'string' ? raw.createdAt : new Date(0).toISOString()
  return {
    id: raw.id,
    ...recipeFields(raw),
    favorite: raw.favorite === true,
    notes: text(raw.notes),
    createdAt: at,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : at,
  }
}

const emptyCell = () => ({ recipeId: null, text: '' })
function normalizeCell(raw, ids) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const recipeId = typeof r.recipeId === 'string' && ids.has(r.recipeId) ? r.recipeId : null
  return { recipeId, text: text(r.text).trim().slice(0, 160) }
}
export function emptyPlan() {
  return Object.fromEntries(DAYS.map((d) => [d.id, Object.fromEntries(MEALS.map((m) => [m.id, emptyCell()]))]))
}

/** The saved Recipes section: { items, plan, grocery }. */
export function normalizeRecipes(raw) {
  const r = raw && typeof raw === 'object' ? raw : {}
  const seen = new Set()
  const items = []
  for (const x of Array.isArray(r.items) ? r.items : []) {
    const clean = normalizeRecipe(x)
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id)
      items.push(clean)
    }
  }
  const plan = emptyPlan()
  const rawPlan = r.plan && typeof r.plan === 'object' ? r.plan : {}
  for (const d of DAYS) for (const m of MEALS) plan[d.id][m.id] = normalizeCell(rawPlan[d.id]?.[m.id], seen)
  const grocery = []
  const gSeen = new Set()
  for (const g of Array.isArray(r.grocery) ? r.grocery : []) {
    if (!g || typeof g.id !== 'string' || !text(g.text).trim() || gSeen.has(g.id)) continue
    gSeen.add(g.id)
    grocery.push({
      id: g.id,
      text: text(g.text).trim().slice(0, 200),
      aisle: AISLE_IDS.includes(g.aisle) ? g.aisle : aisleFor(text(g.text)),
      done: g.done === true,
      from: lines(g.from).slice(0, 20),
    })
  }
  return { items, plan, grocery }
}

/** Recipes in section order, then by name. */
export function sortRecipes(items) {
  return [...items].sort((a, b) => SECTION_IDS.indexOf(a.section) - SECTION_IDS.indexOf(b.section) || a.name.localeCompare(b.name))
}

/** Whether a recipe is in a filter chip: 'all', a section id, 'favorite', 'freezer' or 'protein'. */
export function inFilter(r, filter) {
  if (filter === 'all') return true
  if (filter === 'favorite') return r.favorite
  if (filter === 'freezer') return Boolean(r.freezerLife)
  if (filter === 'protein') return (r.protein ?? 0) >= HIGH_PROTEIN
  return r.section === filter
}

/** The recipes in a filter whose name, summary or ingredients match every word searched. */
export function filterRecipes(items, filter = 'all', query = '') {
  const words = searchWords(query)
  return items.filter((r) => {
    if (!inFilter(r, filter)) return false
    if (!words.length) return true
    const hay = simplify(`${r.name} ${r.summary} ${r.ingredients.join(' ')}`)
    return words.every((w) => hay.includes(w))
  })
}

export function recipeCounts(items) {
  const c = { all: items.length, favorite: 0, freezer: 0, protein: 0 }
  for (const s of SECTION_IDS) c[s] = 0
  for (const r of items) {
    c[r.section] += 1
    if (inFilter(r, 'favorite')) c.favorite += 1
    if (inFilter(r, 'freezer')) c.freezer += 1
    if (inFilter(r, 'protein')) c.protein += 1
  }
  return c
}

/** "45 min" or "1 h 20 min"; '' when unknown. */
export function minutesText(m) {
  if (m === null || m === undefined) return ''
  if (m < 60) return `${m} min`
  return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`
}

// ---------- Meal plan ----------

/** Set one cell of the plan to a recipe (by id) or to plain text ('' clears it). */
export function setPlanCell(plan, day, meal, cell) {
  return { ...plan, [day]: { ...plan[day], [meal]: { recipeId: cell.recipeId ?? null, text: cell.recipeId ? '' : text(cell.text).trim() } } }
}

/** What a cell shows: the recipe's name, its text, or ''. */
export function cellLabel(cell, byId) {
  if (cell.recipeId && byId.get(cell.recipeId)) return byId.get(cell.recipeId).name
  return cell.text
}

/** The distinct recipes used in the plan, in day and meal order. */
export function planRecipeIds(plan, byId) {
  const ids = []
  for (const d of DAYS) for (const m of MEALS) {
    const id = plan[d.id][m.id].recipeId
    if (id && byId.has(id) && !ids.includes(id)) ids.push(id)
  }
  return ids
}

/** The plan's filled cells and its average calories and protein a day (days with any recipe counted). */
export function planSummary(plan, byId) {
  let filled = 0
  const days = []
  for (const d of DAYS) {
    let cal = 0
    let protein = 0
    let any = false
    for (const m of MEALS) {
      const c = plan[d.id][m.id]
      if (c.recipeId || c.text) filled += 1
      const r = c.recipeId ? byId.get(c.recipeId) : null
      if (r && r.calories !== null) {
        any = true
        cal += r.calories
        protein += r.protein ?? 0
      }
    }
    if (any) days.push({ cal, protein })
  }
  const avg = (k) => (days.length ? Math.round(days.reduce((n, x) => n + x[k], 0) / days.length) : null)
  return { filled, cells: DAYS.length * MEALS.length, avgCalories: avg('cal'), avgProtein: avg('protein') }
}

export function clearPlan() {
  return emptyPlan()
}

// ---------- Grocery list ----------

export const AISLES = [
  { id: 'produce', label: 'Produce' },
  { id: 'meat', label: 'Meat & seafood' },
  { id: 'dairy', label: 'Dairy & eggs' },
  { id: 'bakery', label: 'Bread & tortillas' },
  { id: 'frozen', label: 'Frozen' },
  { id: 'pantry', label: 'Pantry' },
  { id: 'spices', label: 'Spices & sauces' },
  { id: 'other', label: 'Other' },
]
const AISLE_IDS = AISLES.map((a) => a.id)
const AISLE_WORDS = [
  ['pantry', /\b(peanut butter|almond butter|broth|stock|protein powder|coconut milk|canned|can of)\b/],
  ['frozen', /\bfrozen\b/],
  ['meat', /\b(chicken|beef|turkey|pork|steak|sirloin|salmon|shrimp|tuna|fish|sausage|bacon|ham|deli)\b/],
  ['dairy', /\b(eggs?|milk|yogurt|cheese|cheddar|mozzarella|parmesan|feta|butter|cream|cottage|sour cream)\b/],
  ['bakery', /\b(bread|tortillas?|buns?|muffins?|pita|bagels?|wraps?)\b/],
  ['spices', /\b(salt|pepper flakes|black pepper|paprika|cumin|chili powder|oregano|garlic powder|onion powder|cinnamon|seasoning|soy sauce|sriracha|mustard|mayonnaise|ketchup|vinegar|hot sauce|salsa|dressing|teriyaki|bbq|honey|maple syrup|vanilla)\b/],
  ['produce', /\b(lettuce|spinach|romaine|kale|tomato(es)?|onions?|garlic|peppers?|broccoli|carrots?|cucumbers?|potato(es)?|sweet potato|avocados?|lemons?|limes?|bananas?|berries|strawberr|blueberr|apples?|grapes|oranges?|pears?|zucchini|mushrooms?|green beans|celery|cilantro|parsley|basil|chives|ginger|herbs?|fruit|vegetables?|scallions?|green onions?)\b/],
  ['pantry', /\b(rice|pasta|spaghetti|penne|oats|flour|sugar|oil|beans|lentils|broth|stock|peanut butter|almond butter|nuts?|almonds|walnuts|cashews|pistachios|seeds|chia|granola|protein powder|cornstarch|baking|chocolate|raisins|crackers|cans?|canned|quinoa|noodles)\b/],
]
/** A guess at the store section for a grocery line. */
export function aisleFor(line) {
  const s = simplify(line)
  for (const [id, re] of AISLE_WORDS) if (re.test(s)) return id
  return 'other'
}

/** A grocery line from an ingredient: without "(optional)" or a trailing ", minced"-style note. */
export function groceryText(line) {
  return text(line)
    .replace(/\s*\((optional|for serving|to taste)\)\s*/gi, ' ')
    .replace(/,\s*(minced|chopped|diced|sliced|grated|shredded|cut|halved|peeled|rinsed|drained|divided|softened|melted|thinly|finely|roughly|torn|cubed|crushed|beaten|at room|cooked and|plus)\b.*$/i, '')
    .replace(/\s+/g, ' ')
    .trim()
}

const itemKey = (t) => simplify(t).replace(/[^a-z0-9]+/g, ' ').trim()

const FRACTIONS = { '¼': 0.25, '½': 0.5, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 0.125 }
/** "1 1/2 cups flour" → { n: 1.5, rest: 'cups flour' }; null when it doesn't start with one plain amount ("2-3 eggs", "salt"). */
function amountOf(line) {
  const m = line.match(/^(?:(\d+(?:\.\d+)?)(?:\s+(\d+)\/(\d+)|\s*([¼½¾⅓⅔⅛]))?|(\d+)\/(\d+)|([¼½¾⅓⅔⅛]))\s+(?![-–]|to\s)(.+)$/)
  if (!m) return null
  const [, whole, a, b, f, c, d, only, rest] = m
  const n = Number(whole ?? 0) + (a ? a / b : 0) + (f ? FRACTIONS[f] : 0) + (c ? c / d : 0) + (only ? FRACTIONS[only] : 0)
  return Number.isFinite(n) && n > 0 ? { n, rest } : null
}
const ONE_OF = /^(cup|egg|teaspoon|tablespoon|pound|ounce|can|clove|slice|onion|carrot|lemon|lime|apple|banana|avocado)\b/i
const MANY_OF = /^(cup|egg|teaspoon|tablespoon|pound|ounce|can|clove|slice|onion|carrot|lemon|lime|apple|banana|avocado)s\b/i
/** 1.5 → "1 1/2". */
function amountText(n) {
  const whole = Math.floor(n + 0.01)
  const part = n - whole
  const f = [[1, 8], [1, 4], [1, 3], [1, 2], [2, 3], [3, 4]].find(([a, b]) => Math.abs(part - a / b) < 0.01)
  if (Math.abs(part) < 0.01) return String(whole)
  return f ? `${whole ? `${whole} ` : ''}${f[0]}/${f[1]}` : String(Math.round(n * 100) / 100)
}
/** An ingredient for more or fewer people: "2 cups rice" by 1.5 is "3 cups rice". A line with no plain amount first stays as written. */
export function scaleLine(line, by) {
  if (by === 1) return line
  const range = line.match(/^(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)(\s.+)$/)
  if (range) return `${amountText(range[1] * by)}–${amountText(range[2] * by)}${range[3]}`
  const a = amountOf(line)
  if (!a) return line
  const n = a.n * by
  const rest = n > 1 && a.n <= 1 ? a.rest.replace(ONE_OF, '$1s') : n <= 1 && a.n > 1 ? a.rest.replace(MANY_OF, '$1') : a.rest
  return `${amountText(n)} ${rest}`
}

/** What an item is, without how much ("2 cups flour" and "1 cup flour" are both "cup flour"). */
const thingKey = (line) => {
  const a = amountOf(line)
  if (!a) return null
  const [first, ...more] = itemKey(a.rest).split(' ')
  return [first.length > 3 ? first.replace(/s$/, '') : first, ...more].join(' ')
}

/**
 * Add the ingredients of these recipes to the list. Step 207: amounts of the same thing add up (a recipe
 * planned twice counts twice). A recipe already on the list from before isn't added again.
 */
export function addToGrocery(grocery, recipes) {
  const next = grocery.map((g) => ({ ...g }))
  const keyOf = (t) => thingKey(t) ?? itemKey(t)
  const byKey = new Map(next.map((g) => [keyOf(g.text), g]))
  const before = new Map(next.map((g) => [g.id, g.from]))
  let added = 0
  for (const r of recipes) {
    for (const line of r.ingredients) {
      if (isHeading(line)) continue
      const t = groceryText(line)
      if (!t) continue
      const key = keyOf(t)
      const have = byKey.get(key)
      if (have) {
        const [was, more] = [amountOf(have.text), amountOf(t)]
        if (before.get(have.id)?.includes(r.name)) continue
        if (was && more) {
          // Already ticked off: that amount is bought, so only the new one is needed.
          const n = more.n + (have.done ? 0 : was.n)
          const rest = have.done || more.n > was.n ? more.rest : was.rest
          have.text = `${amountText(n)} ${n > 1 && Math.max(was.n, more.n) <= 1 ? rest.replace(ONE_OF, '$1s') : rest}`
          if (have.done) added += 1
          have.done = false
        }
        if (!have.from.includes(r.name)) have.from = [...have.from, r.name]
        continue
      }
      const item = { id: `grocery-${makeId()}`, text: t, aisle: aisleFor(t), done: false, from: [r.name] }
      next.push(item)
      byKey.set(key, item)
      added += 1
    }
  }
  return { grocery: next, added }
}

export function addGroceryItem(grocery, t) {
  const clean = text(t).trim()
  if (!clean) return grocery
  return [...grocery, { id: `grocery-${makeId()}`, text: clean.slice(0, 200), aisle: aisleFor(clean), done: false, from: [] }]
}

/** The list grouped by store section, in AISLES order; ticked items last within a section. */
export function groceryGroups(grocery) {
  return AISLES.map((a) => ({
    ...a,
    items: grocery.filter((g) => g.aisle === a.id).sort((x, y) => Number(x.done) - Number(y.done)),
  })).filter((a) => a.items.length)
}

// ---------- Importing your cookbook (Step 91) ----------

/** Two recipes are the same if their names match ignoring case, spaces and punctuation. */
export const recipeKey = (name) => simplify(text(name)).replace(/[^a-z0-9]+/g, '')

/** Read a recipes import file: { app: 'premium-planner', kind: 'recipes', recipes: [...], plan? }. */
export function parseRecipesFile(raw) {
  let file
  try {
    file = typeof raw === 'string' ? JSON.parse(raw) : raw
  } catch {
    return { error: 'This file could not be read. Choose a recipes import (.json) file.' }
  }
  if (!file || file.app !== 'premium-planner' || file.kind !== 'recipes') return { error: 'This is not a Premium Planner recipes import file.' }
  const seen = new Set()
  const recipes = []
  for (const r of Array.isArray(file.recipes) ? file.recipes : []) {
    if (!r || !text(r.name).trim()) continue
    const fields = recipeFields(r)
    const key = recipeKey(fields.name)
    if (seen.has(key)) continue
    seen.add(key)
    recipes.push(fields)
  }
  // The plan names recipes by name; a cell that names no recipe keeps its text.
  const plan = {}
  const rawPlan = file.plan && typeof file.plan === 'object' ? file.plan : {}
  for (const d of DAYS) {
    for (const m of MEALS) {
      const c = rawPlan[d.id]?.[m.id]
      if (!c) continue
      const cell = typeof c === 'string' ? { recipe: null, text: c } : c
      const t = text(cell.text).trim()
      const recipe = text(cell.recipe).trim()
      if (!t && !recipe) continue
      plan[d.id] = { ...plan[d.id], [m.id]: { recipe: recipe && seen.has(recipeKey(recipe)) ? recipe : null, text: t || recipe } }
    }
  }
  if (!recipes.length) return { error: 'This file has no recipes to import.' }
  return { recipes, plan }
}

const planIsEmpty = (plan) => DAYS.every((d) => MEALS.every((m) => !plan[d.id][m.id].recipeId && !plan[d.id][m.id].text))

/** What an import would do: { add, update: [{ entry, recipe }], usePlan }. A recipe with the same name is updated. */
export function planRecipesImport(current, file) {
  const byKey = new Map(current.items.map((r) => [recipeKey(r.name), r]))
  const add = []
  const update = []
  for (const entry of file.recipes) {
    const recipe = byKey.get(recipeKey(entry.name))
    if (recipe) update.push({ entry, recipe })
    else add.push(entry)
  }
  // The file's sample week is only used when your meal plan is still empty.
  return { add, update, usePlan: Object.keys(file.plan).length > 0 && planIsEmpty(current.plan) }
}

/** Apply a planned import. Nothing is removed; an updated recipe keeps its name, star and notes. */
export function applyRecipesImport(current, plan, file, now = new Date()) {
  const changes = new Map(plan.update.map(({ entry, recipe }) => [recipe.id, entry]))
  const at = now.toISOString()
  const items = current.items.map((r) =>
    changes.has(r.id) ? { ...r, ...recipeFields({ ...changes.get(r.id), name: r.name }), updatedAt: at } : r,
  )
  const added = plan.add.map((e) => ({ id: `recipe-${makeId()}`, ...recipeFields(e), favorite: false, notes: '', createdAt: at, updatedAt: at }))
  const all = [...items, ...added]
  let mealPlan = current.plan
  if (plan.usePlan) {
    const byKey = new Map(all.map((r) => [recipeKey(r.name), r]))
    mealPlan = emptyPlan()
    for (const [day, meals] of Object.entries(file.plan)) {
      for (const [meal, cell] of Object.entries(meals)) {
        const r = cell.recipe ? byKey.get(recipeKey(cell.recipe)) : null
        mealPlan = setPlanCell(mealPlan, day, meal, r ? { recipeId: r.id } : { text: cell.text })
      }
    }
  }
  return { ...current, items: all, plan: mealPlan }
}
