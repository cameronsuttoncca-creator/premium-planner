// Runs the made-up bank's days through the feed, one after the other, keeping every step to look at.
import { bankSays, dayNo, DAYS, madeUpBudget, YOU, ZONE } from './madeUpBank'
import { compareBalances, takeIn } from './feed'
import { readReport } from './simplefin'

/** [{ day, report, news, you, budget, balances }], one for each day. */
export function runStory() {
  let budget = YOU[0][1](madeUpBudget())
  const days = []
  for (let n = 1; n <= DAYS; n++) {
    const day = dayNo(n)
    const report = readReport(bankSays(n), { zone: ZONE, today: day })
    const taken = takeIn(budget, report, day)
    budget = taken.budget
    const you = n === 1 ? YOU[0][0] : (YOU[n]?.[0] ?? null)
    if (n > 1 && YOU[n]) budget = YOU[n][1](budget)
    days.push({ day, report, news: taken.news, you, budget, balances: compareBalances(budget, report, day) })
  }
  return days
}
