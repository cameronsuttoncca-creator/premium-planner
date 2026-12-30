# The bank feed

Turns what a bank reports each day into the planner's transactions, once each. The planner has a page for it
(Wealth, Transactions, Bank feed). **It is switched off: nothing is online, and no real bank or account has been
connected.** Everything it has run on is made up.

- `simplefin.js`, here, asks [SimpleFIN](https://www.simplefin.org/protocol.html) for a report. SimpleFIN is a paid
  service that can read your accounts and can't move money. The app doesn't use this file: asking belongs in a service.
- `../src/lib/bankFeed/` is the planner's side: `report.js` reads the answer, `feed.js` decides what each row is (one we
  know, one you typed, a paid bill, half of a move, or new), `desk.js` is what the page shows and does, and `saved.js`
  is what is kept with your data.
- `madeUpBank.js` and `practice.js` there are the invented bank you can try on the page, twelve days long.
- `npm test` runs the tests, with 1,000 random months.

## What it does with a bank's habits

| The bank | The feed |
|---|---|
| shows a charge as pending, then again under a new number or for another amount (a tip, a gas station's hold) | keeps one transaction, with your name and category |
| sends the same report again, or gives weeks of finished charges new numbers | adds nothing |
| shows what you typed yourself, before or after you typed it | keeps yours and matches it |
| shows a bill you marked paid | matches it to that payment |
| shows money moved between your accounts, once from each side | makes one linked move: not spending, not income |
| has two purchases that really are alike | keeps two |
| never charges a pending hold | takes it out, after four days without it |
| keeps showing one you deleted | leaves it deleted, but adds the next one at that place |
| fails, or wants you to sign in again | says so, and leaves that account as it was |

What you change on a transaction is never overwritten.

## What it can't tell

- The same place and amount two days running, typed by hand a day or two late, can be matched the wrong way round.
  In 1,000 random months made to be hard, it happened a handful of times. `notSeen` lists what you typed that the
  bank hasn't shown after a week, so it is pointed out and not silently counted twice.
- "Dinner" typed for LUNA CANTINA is matched only by the exact amount, within a day, when nothing else fits. Typed
  without the tip, it stays separate until you settle it.
- Some banks are reported to show an overdrawn or overpaid balance with the wrong sign, or to stop for days without
  saying so. The balance check would show that, not mend it.

## Before it could be real

1. The service: keeps the access address as a secret, asks once a day at an odd minute, and hands the report to the
   planner only after your Google sign-in. The planner then gives it to `takeReport` in `desk.js`.
2. A switch on the page. There is none yet, as there is nothing to switch on.
3. One real account for about two weeks, compared with your own records, before the others.
