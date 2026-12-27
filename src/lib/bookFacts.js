// Step 242: the short notes beside each chapter in the book's Contents ("4 left today", "$125 left"), and beside a
// page on its chapter's opening. Every figure comes from the same rules as the page it points to. Null: nothing to say.

import { dueCards } from './airforce/cards'
import { billsThisMonth } from './bills'
import { bookYear } from './books'
import { daysBetween, fromDateKey } from './dates'
import { healthLine } from './homeLife'
import { habitsSummary } from './habits'
import { heroFacts, travelPanel } from './lifeDash'
import { remindersFor } from './importantDates'
import { formatMoney } from './money'
import { countOpenInProject, splitProjects } from './projects'
import { DAYS, RECIPE_SECTIONS, cellLabel, inFilter } from './recipes'
import { isOpen } from './tasks'
import { tripDays } from './travel'
import { overviewBand } from './wealthOverview'

const whole = (n) => formatMoney(n, { whole: true })
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Tonight's supper from the meal plan, or null. */
export function supperTonight(recipes, today) {
  const cell = recipes?.plan?.[DAYS[(fromDateKey(today).getDay() + 6) % 7].id]?.dinner
  return cell ? cellLabel(cell, new Map((recipes.items ?? []).map((r) => [r.id, r]))) || null : null
}

/** `data`: your planner, with its habits, dates and money as the pages show them. */
export function bookFacts(data, today) {
  const t = heroFacts({ tasks: data.tasks, habits: data.habits, routines: data.routines, travel: data.travel }, today).tasks
  const active = splitProjects(data.projects).active
  const habits = habitsSummary(data.habits, today)
  const money = overviewBand(data.budget, today)
  const trip = travelPanel(data.travel, today)
  const read = bookYear(data.books?.items ?? [], data.books?.goals ?? {}, today)
  const supper = supperTonight(data.recipes, today)
  const health = healthLine(data.health, today)
  const bills = billsThisMonth(data.bills, today).stillToPay
  const ahead = remindersFor(data.dates, today).length
  const upcoming = data.tasks.filter((x) => isOpen(x) && x.dueDate > today).length
  const recipes = data.recipes?.items?.length ?? 0
  const toBuy = (data.recipes?.grocery ?? []).filter((g) => !g.done).length
  const yearLeft = daysBetween(today, `${today.slice(0, 4)}-12-31`)
  const test = data.airforce?.start && data.airforce.test >= today ? daysBetween(today, data.airforce.test) : null
  const readText = read.goal ? `${read.done} of ${read.goal} read` : read.done ? `${read.done} read` : null
  const left = money.left ? `${whole(money.left.remaining)} left` : null
  const logged = new Set((data.travel?.stops ?? []).map((s) => s.trip.toLowerCase())).size
  const tripLength = trip?.trip ? tripDays(trip.trip) : null
  const due = data.airforce?.start ? dueCards(data.airforce, today).length : 0

  return {
    chapters: {
      days: t.total === 0 ? 'nothing due today' : t.left ? `${t.left} left today` : 'all done today',
      plan: active.length ? `${count(active.length, 'project')} on the go` : null,
      money: left,
      travels: trip?.trip ? `${trip.trip.name}, ${trip.status.label.toLowerCase()}` : null,
      library: readText,
      kitchen: supper ? `${supper} tonight` : recipes ? count(recipes, 'recipe') : null,
      health: health ? `${health.day}: ${health.value.split(' · ')[0].toLowerCase()}` : null,
      airforce: test === null ? null : test === 0 ? 'the test is today' : `${count(test, 'day')} to the test`,
      year: yearLeft ? `${count(yearLeft, 'day')} to go` : 'the last day',
    },
    pages: {
      today: t.left ? `${t.left} left` : null,
      upcoming: upcoming ? `${upcoming} ahead` : null,
      dates: ahead ? count(ahead, 'reminder') : null,
      projects: active.length ? `${active.length} open` : null,
      habits: habits.total ? `${habits.onTrack} of ${habits.total} today` : null,
      notes: data.notes?.length ? count(data.notes.length, 'note') : null,
      dashboard: money.netWorth == null ? null : whole(money.netWorth),
      budget: left,
      bills: bills ? `${whole(bills)} to pay` : null,
      travel: data.travel?.trips?.length ? count(data.travel.trips.length, 'trip') : null,
      'travel@journal': logged ? `${count(logged, 'trip')} written up` : null,
      'travel@places': data.travel?.places?.states?.length ? count(data.travel.places.states.length, 'state') : null,
      'travel@next': trip?.trip ? trip.trip.name : null,
      'travel@days': tripLength ? count(tripLength, 'day') : null,
      'airforce@cards': due ? `${due} to look at` : null,
      books: readText,
      'books@all': data.books?.items?.length ? count(data.books.items.length, 'book') : null,
      ...Object.fromEntries(
        [...RECIPE_SECTIONS.map((s) => s.id), 'favorite'].map((id) => {
          const n = (data.recipes?.items ?? []).filter((r) => inFilter(r, id)).length
          return [id === 'breakfast' ? 'recipes' : `recipes@${id}`, n ? count(n, 'recipe') : null]
        }),
      ),
      'recipes@plan': supper ? `${supper} tonight` : null,
      'recipes@grocery': toBuy ? `${toBuy} to buy` : null,
      health: health?.value.split(' · ')[0] ?? null,
      ...Object.fromEntries(active.map((p) => [`project:${p.id}`, `${countOpenInProject(data.tasks, p.id)} to do`])),
    },
  }
}
