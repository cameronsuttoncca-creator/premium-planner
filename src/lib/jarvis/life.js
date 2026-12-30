// JARVIS and everyday life (Step 270): dinner, groceries and recipes read out step by step, the health log, books,
// and trips, with the time left until you're due aboard. How a command is written is in commands.js.

import { normalizeBooks, noteReadingDay, updateBook } from '../books'
import { addDays, daysBetween, fromDateKey, todayKey } from '../dates'
import { entryFor, entryHighlights, formatHours, formatRunTime, healthSummary, normalizeHealth, parseRunTime, saveEntry, sleepHours } from '../health'
import { DAYS, MEALS, addGroceryItem, addToGrocery, cellLabel, groceryGroups, isHeading, minutesText, normalizeRecipes, setPlanCell } from '../recipes'
import { weekdayIndex } from '../routines'
import { nextTrip } from '../travel'
import { dayPlan, dayState, isAtSea, isUnderWay, openingDay, shipNow, showTime } from '../voyage'
import { listed, plural, sayDay, sayMinutes, someOf } from './next'
import { lengthOf, minutesOf, numberOf, readWhen } from './when'
import { asTitle, matching, plainWords, withOne, yesOrNo } from './words'

// ---------- Food ----------

const kitchen = (d) => d.recipes ?? normalizeRecipes(null)
const inKitchen = (make) => (d) => ({ ...d, recipes: { ...kitchen(d), ...make(kitchen(d)) } })
export const groceryItems = (data) => kitchen(data).grocery
const OPEN_RECIPES = { label: 'Open Recipes', view: 'recipes' }

/** Tick groceries off the list. */
export function tickGroceries(items) {
  const ids = new Set(items.map((g) => g.id))
  return {
    say: [`${someOf(items.map((g) => asTitle(g.text)))} ${items.length === 1 ? 'is' : 'are'} ticked off your groceries.`],
    change: { make: inKitchen((k) => ({ grocery: k.grocery.map((g) => (ids.has(g.id) ? { ...g, done: true } : g)) })), back: `${someOf(items.map((g) => asTitle(g.text)))} ${items.length === 1 ? 'is' : 'are'} back on the list.` },
  }
}

const ONE_THING = /\b(mac|half|salt|peanut butter|ham|rice|chips|fish|pork|surf|franks) and (cheese|half|pepper|jelly|eggs|beans|salsa|dip|chips)\b/gi
/** "milk, eggs and mac and cheese" → three things. */
const things = (words) =>
  words
    .replace(ONE_THING, '$1 & $2')
    .split(/\s*,\s*(?:and )?|\s+and\s+/i)
    .map((w) => w.replace(/ & /, ' and ').replace(/^(?:some|more|a|an|the|my)\s+/i, '').trim())
    .filter(Boolean)

const LIST = '(?:grocer(?:y|ies)|shopping)(?: list)?'
const MEAL_WORDS = [
  ['breakfast', /\bbreakfast\b/],
  ['lunch', /\blunch\b/],
  ['snack', /\bsnacks?\b/],
  ['dinner', /\b(?:dinner|supper|eat|eating|cooking|tonight)\b/],
]
const mealIn = (t) => MEAL_WORDS.find(([, re]) => re.test(t))?.[0] ?? null
const namesOf = (k) => new Map(k.items.map((r) => [r.id, r]))
const recipeLabel = (r) => `${r.name}${r.totalMin ? `, ${minutesText(r.totalMin)}` : ''}`

/** The day a meal is for. The meal plan is one week, so it can't be further away than that. */
function mealDay(words, now) {
  const today = todayKey(now)
  const when = readWhen(words, now)
  const day = when.day ?? today
  return { day, rest: when.rest, tooFar: daysBetween(today, day) > 6 || day < today, cell: DAYS[weekdayIndex(day)].id }
}
const TOO_FAR = { say: ['The meal plan is only for the week ahead.'], choices: [OPEN_RECIPES] }

function tellMeal({ meal, words }, { data, now }) {
  const k = kitchen(data)
  const at = mealDay(words, now)
  if (at.tooFar) return TOO_FAR
  const cell = k.plan[at.cell][meal]
  const what = cellLabel(cell, namesOf(k))
  const recipe = namesOf(k).get(cell.recipeId)
  const day = meal === 'dinner' && at.day === todayKey(now) ? 'tonight' : sayDay(at.day, todayKey(now))
  if (!what) {
    const others = MEALS.filter((m) => m.id !== meal && cellLabel(k.plan[at.cell][m.id], namesOf(k)))
    return { say: [`Nothing is planned for ${meal} ${day}.`, ...(others.length ? [`There is ${listed(others.map((m) => `${cellLabel(k.plan[at.cell][m.id], namesOf(k))} for ${m.id}`))}.`] : [])], choices: [OPEN_RECIPES] }
  }
  return {
    say: [`${cap(meal)} ${day} is ${what}.`, ...(recipe?.totalMin ? [`It takes ${sayMinutes(recipe.totalMin)}.`] : [])],
    ...(recipe ? { panel: { title: recipe.name, rows: recipe.ingredients.filter((l) => !isHeading(l)).map((l) => [l, '']) } } : {}),
    choices: recipe?.steps.length ? [{ label: 'Read me the recipe', run: () => startCooking(recipe) }] : null,
  }
}

function planMeal({ meal, food, words }, { data, now }) {
  const k = kitchen(data)
  const at = mealDay(words, now)
  if (at.tooFar) return TOO_FAR
  const when = at.day === todayKey(now) ? (meal === 'dinner' ? 'tonight' : 'today') : sayDay(at.day, todayKey(now))
  const was = cellLabel(k.plan[at.cell][meal], namesOf(k))
  const save = (recipe) => () => {
    const name = recipe?.name ?? asTitle(food)
    return {
      say: [`${name} it is, for ${meal} ${when}.`],
      change: { make: inKitchen((x) => ({ plan: setPlanCell(x.plan, at.cell, meal, recipe ? { recipeId: recipe.id } : { text: name }) })), back: was ? `${cap(meal)} is ${was} again.` : `${cap(meal)} is open again.` },
    }
  }
  const go = (recipe) => {
    const name = recipe?.name ?? asTitle(food)
    if (was && plainWords(was) === plainWords(name)) return { say: [`${was} is already planned for ${meal} ${when}.`] }
    return was ? { say: [`${cap(meal)} ${when} is already ${was}.`, `Shall I make it ${name}?`], choices: yesOrNo({ yes: 'Change it', run: save(recipe), no: 'Keep it', stay: `${was} it is.` }) } : save(recipe)()
  }
  const found = matching(food, k.items)
  return found.length > 1 && found.length <= 4 ? withOne(found, { label: recipeLabel, run: go }) : go(found.length === 1 ? found[0] : null)
}

// Reading a recipe out: which one, and which step you're at, are remembered while JARVIS is open, so "next" works
// even after asking something else in between. Step -1 is the ingredients.
const stepsOf = (r) => r.steps.filter((s) => !isHeading(s))
function cookStep(recipe, n) {
  const steps = stepsOf(recipe)
  const rows = steps.map((s, i) => [`${i + 1}. ${s}`, i < n ? '✓' : ''])
  if (n >= steps.length) return { say: [`That was the last step of ${recipe.name}.`, 'Enjoy.'], cook: null }
  return {
    say: [`Step ${n + 1} of ${steps.length}.`, steps[n].replace(/^\d+[.)]\s*/, '')],
    panel: { title: recipe.name, rows: rows.slice(n, n + 3) },
    cook: { id: recipe.id, step: n },
    choices: [...(n ? [{ label: 'Back', run: () => cookStep(recipe, n - 1) }] : []), { label: n + 1 < steps.length ? 'Next step' : 'Finished', main: true, run: () => cookStep(recipe, n + 1) }],
  }
}
function startCooking(recipe) {
  const steps = stepsOf(recipe)
  const need = recipe.ingredients.filter((l) => !isHeading(l))
  if (!steps.length) return { say: [`${recipe.name} has no steps written down.`], ...(need.length ? { panel: { title: recipe.name, rows: need.map((l) => [l, '']) } } : {}), choices: [OPEN_RECIPES] }
  return {
    say: [`${recipe.name}: ${plural(need.length, 'ingredient')} and ${plural(steps.length, 'step')}${recipe.totalMin ? `, about ${sayMinutes(recipe.totalMin)}` : ''}.`, 'Say “next” when you are ready to start.'],
    panel: { title: 'You need', rows: need.map((l) => [l, '']) },
    cook: { id: recipe.id, step: -1 },
    choices: [{ label: 'Read the ingredients', run: () => tellIngredients(recipe, -1) }, { label: 'First step', main: true, run: () => cookStep(recipe, 0) }],
  }
}
function tellIngredients(recipe, step = null) {
  const need = recipe.ingredients.filter((l) => !isHeading(l))
  return {
    say: need.length ? [`For ${recipe.name}, you need:`, ...need.map((l) => l.replace(/\.?$/, '.'))] : [`${recipe.name} has no ingredients written down.`],
    panel: need.length ? { title: 'You need', rows: need.map((l) => [l, '']) } : null,
    ...(step === null ? {} : { cook: { id: recipe.id, step } }),
    choices: [...(step === null || !stepsOf(recipe).length ? [] : [{ label: step < 0 ? 'First step' : 'Back to the steps', main: true, run: () => cookStep(recipe, Math.max(0, step)) }]), ...(need.length ? [{ label: 'Add to groceries', run: (ctx) => buyFor(recipe, ctx) }] : [])],
  }
}
function buyFor(recipe, { data }) {
  const { added } = addToGrocery(groceryItems(data), [recipe])
  if (!added) return { say: [`Everything for ${recipe.name} is already on your grocery list.`] }
  return { say: [`${plural(added, 'thing')} for ${recipe.name} ${added === 1 ? 'is' : 'are'} on your grocery list.`], change: { make: inKitchen((k) => ({ grocery: addToGrocery(k.grocery, [recipe]).grocery })), back: `The groceries for ${recipe.name} are off the list.` } }
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
/** The recipe some words mean, or what's for dinner ("read me tonight's recipe"). */
function withRecipe(words, { data, now, cook }, run) {
  const k = kitchen(data)
  if (/^(?:it|that|this|the|dinner|tonight(?:'s)?(?: dinner)?|supper|)$/.test(words)) {
    const id = cook?.id ?? k.plan[DAYS[weekdayIndex(todayKey(now))].id].dinner.recipeId
    const r = namesOf(k).get(id)
    return r ? run(r) : { say: ['Which recipe would you like?'], reply: (t, ctx) => (matching(t, kitchen(ctx.data).items).length ? withRecipe(t, ctx, run) : null) }
  }
  return withOne(matching(words, k.items), { label: recipeLabel, run, none: { say: [`I can’t find a recipe called “${words}”.`], choices: [OPEN_RECIPES] } })
}

// ---------- Health ----------

/** What was said about the body: { fields, told } for today's health log, or null. */
function readHealth(t, said) {
  const fields = {}
  const told = []
  const add = (k, v, words) => {
    fields[k] = v
    told.push(words)
  }
  const num = (re) => {
    const m = said.match(re)
    return m ? Number(m[1]) : null
  }
  const weight = num(/^(?:i (?:weigh|weighed)(?: in at)?|(?:log |set |record )?my weight(?: is| was| at| as| to)?|(?:log|record) (?:a )?weight(?: of)?|weight) (\d{2,3}(?:\.\d)?)(?: ?(?:pounds|lbs?))?(?: (?:today|this morning))?$/i)
  if (weight >= 50 && weight <= 700) add('weight', weight, `${weight} pounds`)
  const energy = num(/^(?:log |set |record )?(?:my |an? )?energy(?: level)?(?: is| was| at| of| to)? (?:an? )?(\d{1,2})(?: out of (?:10|ten))?(?: today)?$/i)
  if (energy >= 1 && energy <= 10) add('energy', energy, `energy ${energy}`)
  const ran = said.match(/^(?:i |log |record )?(?:just )?(?:ran|jogged|a run of|run|a) ?(\d+(?:\.\d+)?|one|two|three|four|five|six|a) ?(?:-| )?(?:miles?|mi)\b(?: run)?(?: (?:in|at) (.+?))?(?: today| this morning)?$/i)
  if (ran && /ran|jog|run/i.test(said)) {
    const miles = numberOf(ran[1])
    add('runMiles', miles, `${plural(miles, 'mile')}`)
    const minutes = ran[2] && lengthOf(ran[2])
    const seconds = ran[2] ? (minutes ? minutes * 60 : parseRunTime(ran[2].replace(/ minutes?(?: and)? (\d+) seconds?/i, ':$1'))) : null
    if (ran[2] && !seconds) return null
    if (seconds) add('runSeconds', seconds, `in ${formatRunTime(seconds)}`)
  }
  for (const [k, re, name] of [['pushups', 'push ?ups?', 'push-ups'], ['situps', 'sit ?ups?', 'sit-ups']]) {
    const m = t.match(new RegExp(`^(?:i |log |record )?(?:just )?(?:did |got |managed )?(?:.* and )?(\\d{1,4}) ${re}\\b`))
    if (m) add(k, Number(m[1]), `${m[1]} ${name}`)
  }
  const plank = t.match(/^(?:i |log |record )?(?:just )?(?:held |did )?(?:an? )?(?:plank (?:for|of) )?(\d{1,3}) (second|minute)s? ?(?:plank)?$/)
  if (plank && /plank/.test(t)) add('plankSeconds', Number(plank[1]) * (plank[2] === 'minute' ? 60 : 1), `a ${plank[1]}-${plank[2]} plank`)
  return told.length ? { fields, told } : null
}

const nightTime = (h, m, half) => clockOf(Number(h), Number(m ?? 0), half ?? (Number(h) === 12 || Number(h) < 5 ? 'a' : 'p'))
const clockOf = (h, m, half) => (h > 23 || m > 59 ? null : `${String(h > 12 ? h : (h % 12) + (half?.toLowerCase() === 'p' ? 12 : 0)).padStart(2, '0')}:${String(m).padStart(2, '0')}`)
const NIGHT = /(\d{1,2})(?:[: ](\d\d))?(?: ?([ap])m)?/
/** "I slept from 11 to 6:30", "went to bed at 11 and woke up at 7". */
function readSleep(said) {
  const both = said.match(new RegExp(`^(?:i )?(?:slept|was asleep|log (?:my )?sleep|went to (?:bed|sleep)|sleep|got to bed)(?: last night)?(?: from| at)? ${NIGHT.source}(?: (?:to|until|till|and (?:woke(?: up)?|got up|was up)(?: at)?),?| ?-) ?${NIGHT.source}(?: (?:last night|today|this morning))?$`, 'i'))
  if (both) {
    const bedtime = nightTime(both[1], both[2], both[3])
    const wake = clockOf(Number(both[4]), Number(both[5] ?? 0), both[6] ?? 'a')
    return bedtime && wake ? { bedtime, wake } : null
  }
  const long = said.match(/^i (?:slept|got)(?: for)? (.+?)(?: of sleep)?(?: last night)?$/i)
  const minutes = long && /slept|sleep/i.test(said) ? lengthOf(long[1]) : null
  return minutes >= 60 && minutes <= 1080 ? { minutes } : null
}

function logHealth(fields, told, { data, now }) {
  const today = todayKey(now)
  const was = entryFor((data.health ?? normalizeHealth(null)).entries, today)
  const changed = Object.keys(fields).filter((k) => was?.[k] != null && was[k] !== fields[k])
  return {
    say: ['Noted.', `${cap(told.join(' '))} in today’s health log.`, ...(changed.length ? ['That takes the place of what was there.'] : [])],
    change: { make: (d) => ({ ...d, health: { ...(d.health ?? normalizeHealth(null)), entries: saveEntry((d.health ?? normalizeHealth(null)).entries, today, { ...entryFor((d.health ?? normalizeHealth(null)).entries, today), ...fields }, now) } }), back: 'Today’s health log is as it was.' },
  }
}
const logSleep = (bedtime, wake, ctx) => logHealth({ bedtime, wake }, [`${sayMinutes(Math.round(sleepHours({ bedtime, wake }) * 60))} of sleep`], ctx)

// ---------- Books ----------

const books = (d) => d.books ?? normalizeBooks(null)
const reading = (data) => books(data).items.filter((b) => b.status === 'reading')
const readBook = (book, fields, today) => (d) => {
  const b = books(d)
  const was = b.items.find((x) => x.id === book.id)
  const after = updateBook(was, fields, today)
  return { ...d, books: noteReadingDay({ ...b, items: b.items.map((x) => (x.id === book.id ? after : x)) }, was, after, today) }
}
/** "I finished Dune", or null when that's no book of yours. */
export function finishBook(words, { data, now }) {
  const found = matching(words, books(data).items.filter((b) => b.status !== 'finished'), (b) => b.title)
  if (!found.length) return null
  return withOne(found, { label: (b) => b.title, run: (b) => ({ say: ['Congratulations.', `${b.title} is on your finished shelf.`], change: { make: readBook(b, { status: 'finished', finishedOn: todayKey(now) }, todayKey(now)), back: `${b.title} is ${b.status === 'reading' ? 'being read' : 'on your list'} again.` } }) })
}
function setProgress({ percent, page, pages, words }, { data, now }) {
  const pct = percent ?? (pages ? Math.round((page / pages) * 100) : null)
  const found = words ? matching(words, books(data).items.filter((b) => b.status !== 'finished'), (b) => b.title) : reading(data)
  if (pct !== null && (pct > 100 || pct < 0)) return { say: ['That is past the end of the book.'] }
  return withOne(found, {
    label: (b) => b.title,
    none: { say: [words ? `I can’t find “${words}” in your books.` : 'You aren’t reading a book at the moment.'], choices: [{ label: 'Open Books', view: 'books' }] },
    run: (b) => {
      if (pct === null)
        return {
          say: ['How many pages does it have?'],
          reply: (t, ctx) => (/^\d+( pages)?$/.test(t) && Number(t.match(/\d+/)[0]) >= page ? setProgress({ page, pages: Number(t.match(/\d+/)[0]), words: b.title }, ctx) : null),
        }
      if (pct === 100) return finishBook(b.title, { data, now })
      return { say: [`${b.title} is at ${pct} percent.`], change: { make: readBook(b, { status: 'reading', progress: pct }, todayKey(now)), back: b.status === 'reading' ? `${b.title} is back at ${b.progress ?? 0} percent.` : `${b.title} is back on your list.` } }
    },
  })
}

// ---------- Trips ----------

const OPEN_TRAVEL = { label: 'Open Travel', view: 'travel' }
/** The trip you're on by the ship's clock, or null. */
const underWay = (data, now) => (data.travel?.trips ?? []).find((t) => !['cancelled', 'completed'].includes(t.status) && isUnderWay(t, now)) ?? null

function tellAboard({ clock }, { data, now }) {
  const trip = underWay(data, now)
  if (!trip) {
    const next = nextTrip(data.travel?.trips ?? [], todayKey(now))
    return { say: ['You are on dry land today.', ...(next ? [`${next.name} is ${sayDay(next.startDate, todayKey(now))}.`] : [])] }
  }
  const ship = shipNow(trip.voyage, now)
  const s = dayState(trip, ship.day, now)
  if (s.aboard === null) return { say: [...(clock ? [`By the ship’s clock it is ${showTime(ship.minutes)}.`] : []), isAtSea(s.stop) ? 'You are at sea today, so there is nowhere to be late from.' : `There is no time for ${s.place} in your plan.`], choices: [OPEN_TRAVEL] }
  if (s.left < 0) return { say: [`You were due aboard at ${showTime(s.aboard)}, ship’s time.`, 'If you aren’t on the ship, please call them now.'], choices: [OPEN_TRAVEL] }
  return {
    say: [
      ...(clock ? [`By the ship’s clock it is ${showTime(ship.minutes)}.`] : []),
      s.left ? `You have ${sayMinutes(s.left)}. Be aboard by ${showTime(s.aboard).replace(':00', '')}, ship’s time.` : 'You are due aboard now.',
      ...(clock ? [] : [`By the ship’s clock it is ${showTime(ship.minutes)}.`]),
      ...(s.askClock ? [`${s.place} is ${sayMinutes(Math.abs(s.portAhead))} ${s.portAhead > 0 ? 'ahead of' : 'behind'} it, so please check that the ship hasn’t changed its clock.`] : []),
    ],
    panel: { title: s.place, rows: dayPlan(trip, ship.day, now).map((r) => [r.title, r.past ? '✓' : r.time]) },
    choices: [OPEN_TRAVEL],
  }
}
function tellPort({ day: asked }, { data, now }) {
  const trip = underWay(data, now) ?? nextTrip(data.travel?.trips ?? [], todayKey(now))
  if (!trip) return { say: ['No trip is planned.'], choices: [OPEN_TRAVEL] }
  const ship = shipNow(trip.voyage, now)
  const first = openingDay(trip, now)
  const day = asked === 'next' ? (dayState(trip, first, now).next?.day ?? null) : asked === 'tomorrow' ? addDays(ship.day, 1) : first
  if (!day) return { say: ['There are no more ports in your plan.'] }
  const s = dayState(trip, day, now)
  const rows = dayPlan(trip, day, now)
  const ahead = rows.filter((r) => !r.past && r.id !== 'aboard')
  const when = day === ship.day ? 'today' : fromDateKey(day).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })
  const late = rows.find((r) => r.warning)
  if (!s.stop && !rows.length) return { say: [`${trip.name} ${day <= ship.day ? 'is under way' : `starts ${sayDay(trip.startDate, ship.day)}`}, and that day has no port in your plan yet.`], choices: [OPEN_TRAVEL] }
  return {
    say: [
      isAtSea(s.stop) ? `${cap(when)} is a day at sea.` : `${cap(when)} is ${s.place}${s.arrive !== null ? `, arriving at ${showTime(s.arrive)}` : ''}.`,
      ...(ahead.length ? [`The plan: ${someOf(ahead.map((r) => `${r.title}${r.time ? ` at ${r.time}` : ''}`), 4)}.`] : []),
      ...(late ? [`${late.title} ${late.warning === 'late' ? 'ends after you are due aboard' : 'ends close to when you are due aboard'}.`] : []),
      ...(s.aboard !== null ? [`Be aboard by ${showTime(s.aboard)}, ship’s time.`] : []),
    ],
    ...(rows.length ? { panel: { title: s.place, rows: rows.map((r) => [r.title, r.past ? '✓' : r.time]) } } : {}),
    choices: [OPEN_TRAVEL],
  }
}
function tellTrip({ words }, { data, now }) {
  const today = todayKey(now)
  const trips = data.travel?.trips ?? []
  const named = words ? matching(words, trips.filter((t) => !['cancelled', 'completed'].includes(t.status) && (t.endDate ?? t.startDate ?? '9') >= today)) : []
  const trip = named[0] ?? nextTrip(trips, today)
  if (!trip) return { say: ['No trip is planned.'], choices: [OPEN_TRAVEL] }
  if (!trip.startDate) return { say: [`${trip.name} has no dates yet.`], choices: [OPEN_TRAVEL] }
  const days = daysBetween(today, trip.startDate)
  const long = trip.endDate ? daysBetween(trip.startDate, trip.endDate) + 1 : null
  if (days <= 0) return { say: [`You are on ${trip.name} now${trip.endDate ? `, until ${fromDateKey(trip.endDate).toLocaleDateString('en-US', { weekday: 'long' })}` : ''}.`], choices: [OPEN_TRAVEL] }
  return { say: [`${trip.name} is ${sayDay(trip.startDate, today)}${days > 1 ? `, in ${days} days` : ''}.`, ...(long > 1 ? [`It lasts ${long} days.`] : [])], choices: [OPEN_TRAVEL] }
}

export const LIFE = [
  {
    // Only while a recipe is being read out.
    id: 'cook-on',
    group: 'Life',
    examples: [],
    changes: false,
    hear: (t, { cook, data }) => {
      const recipe = cook && kitchen(data).items.find((r) => r.id === cook.id)
      if (!recipe) return null
      if (/^(?:next|next (?:step|one|please)|what's (?:the )?next(?: step)?|continue|go on|carry on|done|ok|okay|ready|(?:the )?first step|start|and then|then what)$/.test(t)) return { recipe, step: cook.step + 1 }
      if (/^(?:back|go back|previous|(?:the )?(?:previous|last) (?:step|one)|one back)$/.test(t)) return { recipe, step: Math.max(0, cook.step - 1) }
      if (/^(?:repeat|repeat (?:that|it)|again|say (?:that|it) again|what was that|what|which step)$/.test(t)) return { recipe, step: Math.max(0, cook.step) }
      const n = t.match(/^(?:go to |read )?step (\S+)$/)
      if (n && numberOf(n[1])) return { recipe, step: numberOf(n[1]) - 1 }
      return /^(?:(?:what are |read (?:me )?|repeat )?the )?ingredients(?: again)?$|^what do i need$/.test(t) ? { recipe, ingredients: true } : null
    },
    run: ({ recipe, step, ingredients }, { cook }) => (ingredients ? tellIngredients(recipe, cook.step) : cookStep(recipe, step)),
  },
  {
    id: 'grocery-add',
    group: 'Life',
    examples: ['Add milk and eggs to my groceries'],
    changes: true,
    hear: (_, { said }) => {
      const m = said.match(new RegExp(`^(?:add|put|get) (.+?) (?:to|on|onto) (?:my |the |our )?${LIST}$`, 'i')) ?? said.match(/^(?:we|i) (?:need|are out of|'re out of|'m out of|ran out of) (?:to (?:buy|get) |more )?(.+)$/i) ?? said.match(/^(?:we're|i'm) out of (.+)$/i)
      // ("I need a haircut" and "we need to talk" aren't shopping.)
      return m && !/^(?:to|help|time|rest|sleep|you)\b/i.test(m[1]) && !(/^(?:we|i) need an? /i.test(said) && !/list$/i.test(said)) ? { words: m[1] } : null
    },
    run: ({ words }, ctx) => {
      const recipe = words.match(/^(?:the |all (?:the )?)?ingredients (?:for|of) (?:the |my )?(.+)$|^(?:the )?(.+?) ingredients$|^(?:everything|what i need) for (?:the |my )?(.+)$/i)
      if (recipe) return withRecipe(plainWords(recipe[1] ?? recipe[2] ?? recipe[3]), ctx, (r) => buyFor(r, ctx))
      const open = groceryItems(ctx.data).filter((g) => !g.done)
      const all = things(words)
      const fresh = all.filter((w) => !open.some((g) => plainWords(g.text) === plainWords(w)))
      if (!fresh.length) return { say: [`${someOf(all.map(asTitle))} ${all.length === 1 ? 'is' : 'are'} already on your grocery list.`] }
      return { say: [`${someOf(fresh.map(asTitle))} ${fresh.length === 1 ? 'is' : 'are'} on your grocery list.`], change: { make: inKitchen((k) => ({ grocery: fresh.reduce((g, w) => addGroceryItem(g, asTitle(w)), k.grocery) })), back: `${someOf(fresh.map(asTitle))} ${fresh.length === 1 ? 'is' : 'are'} off the list.` } }
    },
  },
  {
    id: 'grocery-tick',
    group: 'Life',
    examples: ['I got the milk'],
    changes: true,
    hear: (t, { said, data }) => {
      const words = said.match(new RegExp(`^(?:check|tick|cross|mark) (?:off )?(.+?) (?:off|on|from) (?:my |the |our )?(?:${LIST}|list)$`, 'i'))?.[1] ?? said.match(/^i(?:'ve)? (?:got|bought|have|picked up|grabbed) (?:the |some )?(.+)$/i)?.[1]
      if (!words) return null
      const open = groceryItems(data).filter((g) => !g.done)
      const found = things(words).map((w) => matching(w, open, (g) => g.text))
      if (found.every((f) => f.length === 1)) return { items: found.map((f) => f[0]) }
      return new RegExp(LIST).test(t) ? { words, found: found.flat() } : null
    },
    run: ({ items, words, found }) => (items ? tickGroceries(items) : withOne(found, { label: (g) => g.text, run: (g) => tickGroceries([g]), none: { say: [`I can’t find “${words}” on your grocery list.`] } })),
  },
  {
    id: 'grocery-list',
    group: 'Life',
    examples: ['What’s on my grocery list?'],
    changes: false,
    hear: (t) => (new RegExp(`^(?:what(?:'s| is|s)? (?:left )?(?:on|in) |read(?: me)? |show(?: me)? )(?:my |the |our )?${LIST}$|^what (?:do (?:i|we) need(?: to (?:buy|get))?(?: (?:at|from) the store)?|groceries do (?:i|we) need|should i (?:buy|get)(?: at the store)?)$`).test(t) ? {} : null),
    run: (_, { data }) => {
      const list = groceryItems(data)
      const open = list.filter((g) => !g.done)
      if (!open.length) return { say: [list.length ? 'Everything on your grocery list is ticked off.' : 'Your grocery list is empty.'] }
      return { say: [`${plural(open.length, 'thing')}: ${someOf(open.map((g) => g.text.replace(/\s*\([^)]*\)/g, '')), 8)}.`], panel: { title: 'Groceries', groups: groceryGroups(open).map((a) => ({ id: a.id, title: a.label, rows: a.items.map((g) => [g.text, '']) })) }, choices: [OPEN_RECIPES] }
    },
  },
  {
    id: 'meal-set',
    group: 'Life',
    examples: ['Plan tacos for dinner Friday'],
    changes: true,
    days: true,
    hear: (_, { said }) => {
      const meal = '(breakfast|lunch|dinner|supper|(?:a |my )?snacks?)'
      const idOf = (w) => (/^(?:dinner|supper)$/i.test(w) ? 'dinner' : /snack/i.test(w) ? 'snack' : w.toLowerCase())
      const a = said.match(new RegExp(`^(?:plan|have|we're having|i'm having|we'll have|i'll have|make|put|add|we are having) (.+?) (?:for|on the meal plan for|down for) (?:my |our )?${meal}(?: (.+))?$`, 'i'))
      if (a) return { food: a[1], meal: idOf(a[2]), words: a[3] ?? '' }
      const tonight = said.match(/^(?:we're having|i'm having|i'll make|we'll have|i'm making|i'm cooking|we are having) (.+?) (tonight)$/i)
      if (tonight) return { food: tonight[1], meal: 'dinner', words: tonight[2] }
      const b = said.match(new RegExp(`^(?:set|make|change) (.*?)'?s? ?${meal} ?(.*?) (?:to|as) (.+)$`, 'i'))
      return b ? { food: b[4], meal: idOf(b[2]), words: b[1] || b[3] } : null
    },
    run: planMeal,
  },
  {
    id: 'meal',
    group: 'Life',
    examples: ['What’s for dinner?'],
    changes: false,
    days: true,
    hear: (t, { said }) => {
      const m = said.match(/^what(?:'s| is| are|s)?(?: we| i)?(?: (?:planned|having|eating|cooking|making))? (?:for |should i (?:cook|make) ?(?:for )?|we ?|i ?)?(?:my |tonight's |today's |having for )?(breakfast|lunch|dinner|supper|snacks?)\b ?(.*)$/i)
      if (m && /^(?:$|(?:tonight|today|tomorrow|on |this |for )|\S+day)/i.test(m[2])) return { meal: mealIn(m[1].toLowerCase()), words: m[2] }
      return /^what (?:am i|are we|should i|should we) (?:eating|cooking|having|eat|cook|have|make)(?: for dinner)?(?: tonight| today)?$/.test(t) ? { meal: 'dinner', words: '' } : null
    },
    run: tellMeal,
  },
  {
    id: 'ingredients',
    group: 'Life',
    examples: ['What’s in the lasagna?'],
    changes: false,
    hear: (t, { data }) => {
      const m = t.match(/^(?:what(?:'s| is| goes) in|what are the ingredients (?:for|in|of)|(?:read (?:me )?)?(?:the )?ingredients (?:for|of|in)|what do i need (?:for|to make)) (?:the |my |a |an )?(.+)$/)
      return m && (/ingredients/.test(t) || matching(m[1], kitchen(data).items).length) ? { words: m[1] } : null
    },
    run: ({ words }, ctx) => withRecipe(words, ctx, (r) => tellIngredients(r)),
  },
  {
    id: 'cook',
    group: 'Life',
    examples: ['Read me the lasagna recipe'],
    changes: false,
    hear: (t, { data }) => {
      const m = t.match(/^(?:read(?: me)?|start|open|show me|walk me through|give me) (?:the |my |a )?(?:recipe (?:for|of) (?:the |my |a )?(.+)|(.*?) ?recipe)$/) ?? t.match(/^(?:how do i (?:make|cook)|help me (?:make|cook)|i'm (?:making|cooking)|cook|start cooking|make) ?(?:the |my |a |some )?(.*)$/)
      if (!m) return null
      const words = m[1] ?? m[2] ?? ''
      return /recipe|start cooking/.test(t) || matching(words, kitchen(data).items).length ? { words } : null
    },
    run: ({ words }, ctx) => withRecipe(words, ctx, startCooking),
  },
  {
    id: 'sleep',
    group: 'Life',
    examples: ['I slept from 11 to 6:30'],
    changes: true,
    hear: (_, { said }) => readSleep(said),
    run: ({ bedtime, wake, minutes }, ctx) => {
      if (!minutes) return logSleep(bedtime, wake, ctx)
      return {
        say: ['What time did you wake up?'],
        reply: (_, next) => {
          const m = next.said.match(new RegExp(`^(?:i woke up |i got up |at |around |about )*${NIGHT.source}$`, 'i'))
          const up = m && clockOf(Number(m[1]), Number(m[2] ?? 0), m[3] ?? 'a')
          if (!up) return null
          const bed = (minutesOf(up) - minutes + 1440) % 1440
          return logSleep(`${String(Math.floor(bed / 60)).padStart(2, '0')}:${String(bed % 60).padStart(2, '0')}`, up, next)
        },
      }
    },
  },
  {
    id: 'health-log',
    group: 'Life',
    examples: ['I ran 2 miles in 19:40', 'I did 40 push-ups', 'My energy is 7'],
    changes: true,
    hear: (t, { said }) => readHealth(t, said),
    run: ({ fields, told }, ctx) => logHealth(fields, told, ctx),
  },
  {
    id: 'health',
    group: 'Life',
    examples: ['How did I sleep?'],
    changes: false,
    hear: (t) =>
      /^how (?:did i sleep|was my sleep|much did i sleep|well did i sleep|am i sleeping)\b.*$/.test(t) ? { what: 'sleep' } : /^(?:what's|what is) my weight$|^how much do i weigh$/.test(t) ? { what: 'weight' } : /^how(?:'s| is| was) my health(?: this week)?$|^how (?:much|far) (?:did|have) i (?:run|ran)(?: this week)?$|^(?:my )?health (?:summary|this week)$/.test(t) ? { what: 'week' } : null,
    run: ({ what }, { data, now }) => {
      const today = todayKey(now)
      const { entries } = data.health ?? normalizeHealth(null)
      const s = healthSummary(entries, today)
      const page = [{ label: 'Open Health', view: 'health' }]
      const hours = (h) => sayMinutes(Math.round(h * 60))
      if (what === 'sleep') return s.lastNight === null ? { say: ['Last night isn’t in your health log yet.', 'You can say “I slept from 11 to 7”.'] } : { say: [`You slept ${hours(s.lastNight)}.`, ...(s.avgSleep ? [`Your average this week is ${hours(s.avgSleep)}.`] : [])], choices: page }
      if (what === 'weight') return s.weight ? { say: [`${s.weight.value} pounds, ${s.weight.date === today ? 'today' : `on ${fromDateKey(s.weight.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}`}.`, ...(s.weight.change ? [`That is ${Math.abs(s.weight.change)} ${s.weight.change < 0 ? 'less' : 'more'} than a month before.`] : [])], choices: page } : { say: ['Your weight isn’t in the health log yet.'], choices: page }
      if (!s.daysLogged) return { say: ['Nothing is in your health log this week.'], choices: page }
      const done = entryFor(entries, today)
      return { say: [`This week: ${listed([s.avgSleep ? `${hours(s.avgSleep)} of sleep a night` : '', s.runs ? `${plural(s.miles, 'mile')} in ${plural(s.runs, 'run')}` : '', s.workouts ? plural(s.workouts, 'workout') : '', s.avgEnergy ? `energy at ${s.avgEnergy}` : ''].filter(Boolean)) || `${plural(s.daysLogged, 'day')} logged`}.`], panel: { title: done ? 'Today' : 'This week', rows: done ? entryHighlights(done).map((x) => [x, '']) : [['Average sleep', formatHours(s.avgSleep)], ['Miles', String(s.miles)], ['Workouts', String(s.workouts)]] }, choices: page }
    },
  },
  {
    id: 'book-progress',
    group: 'Life',
    examples: ['I’m on page 120 of 300'],
    changes: true,
    hear: (_, { said }) => {
      const page = said.match(/^(?:i'm |i am |i got |i read |log |set )?(?:on |up to |at |to )*page (\d{1,4})(?: (?:out )?of (\d{1,4}))?(?: (?:in|of|on) (?:the |my )?(.+))?$/i)
      if (page) return { page: Number(page[1]), pages: page[2] ? Number(page[2]) : null, words: page[3] ?? '' }
      const pct = said.match(/^(?:i'm |i am |i got )?(?:at |up to )?(\d{1,3}) ?(?:%|percent) (?:done |of the way )?(?:through|in|into|of|with|done with) ?(?:the book|my book|it|the |my )?(.*)$/i)
      return pct ? { percent: Number(pct[1]), words: pct[2] } : null
    },
    run: setProgress,
  },
  {
    id: 'book-day',
    group: 'Life',
    examples: ['I read today'],
    changes: true,
    hear: (t) => (/^(?:i (?:just )?read|log (?:my )?reading|i did (?:my|some) reading)(?: (?:my book|a book|some))?(?: (?:for )?\d+ (?:pages?|minutes?|chapters?|hours?))?(?: today| tonight)?$/.test(t) ? {} : null),
    run: (_, { data, now }) => {
      const today = todayKey(now)
      if (books(data).days?.includes(today)) return { say: ['Today is already a reading day.'] }
      return { say: ['Very good.', 'Today counts as a reading day.'], change: { make: (d) => ({ ...d, books: { ...books(d), days: [...(books(d).days ?? []), today] } }), back: 'Today is no longer a reading day.' } }
    },
  },
  {
    id: 'book-now',
    group: 'Life',
    examples: ['What am I reading?'],
    changes: false,
    hear: (t) => (/^what (?:am i reading|book am i (?:on|reading)|should i read next|should i read)$|^(?:what's|what is) my (?:current )?book$/.test(t) ? { next: /should/.test(t) } : null),
    run: ({ next }, { data }) => {
      const now = reading(data)
      const want = books(data).items.filter((b) => b.status === 'want')
      const page = [{ label: 'Open Books', view: 'books' }]
      if (now.length && !next) return { say: [`You are reading ${listed(now.map((b) => `${b.title}${b.progress ? `, at ${b.progress} percent` : ''}`))}.`], choices: page }
      if (!want.length) return { say: [now.length ? `Finish ${now[0].title} first. Nothing else is on your list.` : 'No book is on the go, and none are waiting.'], choices: page }
      return { say: [now.length ? `After ${now[0].title}, there is ${someOf(want.map((b) => b.title))}.` : `No book is on the go. Waiting for you: ${someOf(want.map((b) => b.title))}.`], choices: page }
    },
  },
  {
    id: 'aboard',
    group: 'Life',
    examples: ['When do I need to be back aboard?'],
    changes: false,
    hear: (t) => (/\b(?:aboard|on board|onboard|back (?:to|on) the (?:ship|boat)|all aboard)\b/.test(t) && /^(?:when|what time|how (?:long|much)|do i|is it|all aboard|time)/.test(t) && !/^what time is it/.test(t) ? {} : /^(?:what(?:'s| is) (?:the )?ship(?:'s)? time|what time is it (?:on (?:the ship|board)|aboard))$/.test(t) ? { clock: true } : /^(?:how (?:long|much time) (?:do i have|is left|have i got) (?:left )?(?:in port|ashore|here))$/.test(t) ? {} : null),
    run: tellAboard,
  },
  {
    id: 'port',
    group: 'Life',
    examples: ['What’s the port plan?'],
    changes: false,
    hear: (t) => {
      if (!/\b(?:port|cruise plan|ship today)\b|^where are we(?: today| tomorrow| going tomorrow)?$/.test(t) || !/^(?:what|where|which|show|tell|port|next)/.test(t)) return null
      return { day: /\btomorrow\b/.test(t) ? 'tomorrow' : /\bnext\b/.test(t) ? 'next' : null }
    },
    run: tellPort,
  },
  {
    id: 'trip',
    group: 'Life',
    examples: ['When is my next trip?'],
    changes: false,
    hear: (t, { data }) => {
      const m = t.match(/^(?:when(?:'s| is| do (?:i|we) leave(?: for)?)|how (?:long|many days|much longer)(?: is it)?(?: until| till| to)?|what(?:'s| is)|days until) ?(?:the |my |our )?(?:next )?(.*)$/)
      if (!m) return null
      if (/^(?:trip|cruise|vacation|holiday|travel)$/.test(m[1])) return { words: '' }
      return m[1] && matching(m[1], data.travel?.trips ?? []).length ? { words: m[1] } : null
    },
    run: tellTrip,
  },
]
