import { describe, expect, it } from 'vitest'
import {
  addGroceryItem,
  addToGrocery,
  aisleFor,
  applyRecipesImport,
  cellLabel,
  createRecipe,
  filterRecipes,
  groceryGroups,
  groceryText,
  minutesText,
  scaleLine,
  normalizeRecipes,
  parseRecipesFile,
  planRecipeIds,
  planRecipesImport,
  planSummary,
  recipeCounts,
  setPlanCell,
  sortRecipes,
  updateRecipe,
} from './recipes'

const omelet = createRecipe({ name: 'Herb Omelet', section: 'breakfast', prepMin: '5', cookMin: '7', calories: 380, protein: 26, ingredients: '3 large eggs\n1 tbsp butter\n\nFresh chives, chopped' })
const chicken = createRecipe({
  name: 'Lemon Pepper Chicken',
  section: 'dinner',
  prepMin: 10,
  cookMin: 25,
  totalMin: 40,
  calories: 410,
  protein: 46,
  freezerLife: '3 months',
  ingredients: ['For the chicken:', '1 lb chicken breasts', '1 tbsp butter', '1 lemon, sliced', 'Parsley (optional)'],
})

describe('recipe fields (Step 91)', () => {
  it('cleans what the form gives', () => {
    expect(omelet.totalMin).toBe(12) // prep + cook when no total is typed
    expect(chicken.totalMin).toBe(40) // a typed total wins
    expect(omelet.ingredients).toEqual(['3 large eggs', '1 tbsp butter', 'Fresh chives, chopped'])
    expect(omelet.difficulty).toBe('')
    expect(createRecipe({ name: 'x', section: 'nope', calories: '-5' })).toMatchObject({ section: 'dinner', calories: null, totalMin: null })
  })
  it('updates keep the star and notes unless changed', () => {
    const fav = updateRecipe(chicken, { favorite: true, notes: 'More garlic' })
    expect(fav).toMatchObject({ favorite: true, notes: 'More garlic', name: 'Lemon Pepper Chicken' })
    expect(updateRecipe(fav, { serves: '4' })).toMatchObject({ favorite: true, notes: 'More garlic', serves: '4' })
  })
  it('normalizes saved data, dropping broken recipes and unknown plan links', () => {
    const plan = setPlanCell(normalizeRecipes(null).plan, 'mon', 'dinner', { recipeId: chicken.id })
    const bad = setPlanCell(plan, 'tue', 'lunch', { recipeId: 'gone' })
    const saved = normalizeRecipes({ items: [chicken, { id: 'x' }, chicken], plan: bad, grocery: [{ id: 'g1', text: '2 lemons', aisle: '??' }, { id: 'g2', text: '' }] })
    expect(saved.items).toHaveLength(1)
    expect(saved.plan.mon.dinner.recipeId).toBe(chicken.id)
    expect(saved.plan.tue.lunch.recipeId).toBe(null)
    expect(saved.grocery).toEqual([{ id: 'g1', text: '2 lemons', aisle: 'produce', done: false, from: [] }])
  })
})

describe('finding recipes', () => {
  const all = [chicken, updateRecipe(omelet, { favorite: true })]
  it('sorts by section then name, filters and searches ingredients', () => {
    expect(sortRecipes(all).map((r) => r.name)).toEqual(['Herb Omelet', 'Lemon Pepper Chicken'])
    expect(filterRecipes(all, 'favorite').map((r) => r.name)).toEqual(['Herb Omelet'])
    expect(filterRecipes(all, 'freezer').map((r) => r.name)).toEqual(['Lemon Pepper Chicken'])
    expect(filterRecipes(all, 'protein').map((r) => r.name)).toEqual(['Lemon Pepper Chicken'])
    expect(filterRecipes(all, 'all', 'eggs').map((r) => r.name)).toEqual(['Herb Omelet'])
    expect(recipeCounts(all)).toMatchObject({ all: 2, breakfast: 1, dinner: 1, favorite: 1, freezer: 1, protein: 1, sides: 0 })
  })
  it('writes times', () => {
    expect([minutesText(null), minutesText(45), minutesText(60), minutesText(80)]).toEqual(['', '45 min', '1 h', '1 h 20 min'])
  })
})

describe('meal plan', () => {
  it('sets cells, lists the recipes used and averages a day', () => {
    const byId = new Map([chicken, omelet].map((r) => [r.id, r]))
    let plan = normalizeRecipes(null).plan
    plan = setPlanCell(plan, 'mon', 'breakfast', { recipeId: omelet.id })
    plan = setPlanCell(plan, 'mon', 'dinner', { recipeId: chicken.id })
    plan = setPlanCell(plan, 'tue', 'snack', { text: ' Apple + almonds ' })
    plan = setPlanCell(plan, 'wed', 'dinner', { recipeId: chicken.id })
    expect(cellLabel(plan.tue.snack, byId)).toBe('Apple + almonds')
    expect(planRecipeIds(plan, byId)).toEqual([omelet.id, chicken.id])
    expect(planSummary(plan, byId)).toEqual({ filled: 4, cells: 28, avgCalories: 600, avgProtein: 59 })
  })
})

describe('grocery list', () => {
  it('guesses the store section', () => {
    expect(['1 lb chicken breasts', '2 tbsp peanut butter', '1 cup frozen peas', '6 large eggs', '2 cloves garlic', '1/4 tsp salt', '8 flour tortillas', 'Paper towels'].map(aisleFor)).toEqual([
      'meat', 'pantry', 'frozen', 'dairy', 'produce', 'spices', 'bakery', 'other',
    ])
  })
  it('turns ingredient lines into shopping lines', () => {
    expect(groceryText('1 lemon, sliced')).toBe('1 lemon')
    expect(groceryText('Parsley (optional)')).toBe('Parsley')
    expect(groceryText('1 lb boneless, skinless chicken breast')).toBe('1 lb boneless, skinless chicken breast')
  })
  it('adds recipes, skipping headings and merging the same item', () => {
    const { grocery, added } = addToGrocery([], [omelet, chicken])
    expect(added).toBe(6) // 1 tbsp butter appears in both recipes, so the list has 2
    expect(grocery.find((g) => g.text === '2 tbsp butter').from).toEqual(['Herb Omelet', 'Lemon Pepper Chicken'])
    expect(grocery.some((g) => g.text.startsWith('For the'))).toBe(false)
    const again = addToGrocery(grocery, [chicken])
    expect(again.added).toBe(0)
    const withMine = addGroceryItem(grocery, ' Paper towels ')
    expect(groceryGroups(withMine).map((g) => g.id)).toEqual(['produce', 'meat', 'dairy', 'other'])
  })
})

describe('importing a cookbook', () => {
  const file = {
    app: 'premium-planner',
    kind: 'recipes',
    recipes: [
      { name: 'Lemon pepper chicken!', section: 'dinner', calories: 400, ingredients: ['1 lb chicken'] },
      { name: 'Berry Oat Jars', section: 'breakfast', prepMin: 5, serves: '4' },
      { name: 'Berry oat jars', section: 'breakfast' },
      { name: '' },
    ],
    plan: { mon: { breakfast: { recipe: 'Berry Oat Jars', text: 'Berry Oat Jars' }, snack: { recipe: null, text: 'Apple + almonds' } }, tue: { dinner: { recipe: 'Nope', text: 'Takeout' } } },
  }
  it('reads the file and refuses others', () => {
    expect(parseRecipesFile('{').error).toMatch(/could not be read/)
    expect(parseRecipesFile({ app: 'premium-planner', kind: 'books' }).error).toMatch(/not a Premium Planner recipes/)
    expect(parseRecipesFile({ app: 'premium-planner', kind: 'recipes', recipes: [] }).error).toMatch(/no recipes/)
    const parsed = parseRecipesFile(JSON.stringify(file))
    expect(parsed.recipes.map((r) => r.name)).toEqual(['Lemon pepper chicken!', 'Berry Oat Jars'])
    expect(parsed.plan.tue.dinner).toEqual({ recipe: null, text: 'Takeout' })
  })
  it('updates matching recipes (keeping name, star and notes), adds new ones and fills an empty plan', () => {
    const current = { ...normalizeRecipes(null), items: [updateRecipe(chicken, { favorite: true, notes: 'Mine' })] }
    const parsed = parseRecipesFile(file)
    const plan = planRecipesImport(current, parsed)
    expect(plan.add.map((r) => r.name)).toEqual(['Berry Oat Jars'])
    expect(plan.update).toHaveLength(1)
    expect(plan.usePlan).toBe(true)
    const next = applyRecipesImport(current, plan, parsed)
    const c = next.items.find((r) => r.id === chicken.id)
    expect(c).toMatchObject({ name: 'Lemon Pepper Chicken', favorite: true, notes: 'Mine', calories: 400, ingredients: ['1 lb chicken'] })
    const oats = next.items.find((r) => r.name === 'Berry Oat Jars')
    expect(next.plan.mon.breakfast.recipeId).toBe(oats.id)
    expect(next.plan.mon.snack).toEqual({ recipeId: null, text: 'Apple + almonds' })
    // A plan you've already filled in is left alone.
    expect(planRecipesImport(next, parsed).usePlan).toBe(false)
  })
})

describe('scaleLine: an ingredient for more or fewer people (Step 245)', () => {
  it('multiplies the amount and keeps the words in step with it', () => {
    expect(scaleLine('2 lb ground beef', 1)).toBe('2 lb ground beef')
    expect(scaleLine('2 lb ground beef', 1.5)).toBe('3 lb ground beef')
    expect(scaleLine('1 cup orzo', 2)).toBe('2 cups orzo')
    expect(scaleLine('2 cans black beans', 0.5)).toBe('1 can black beans')
    expect(scaleLine('1/2 tsp salt', 3)).toBe('1 1/2 tsp salt')
    expect(scaleLine('2–3 lemons', 2)).toBe('4–6 lemons')
  })
  it('leaves a line with no amount as it is written', () => {
    expect(scaleLine('Salt, to taste', 3)).toBe('Salt, to taste')
    expect(scaleLine('A square of chocolate', 2)).toBe('A square of chocolate')
  })
})
