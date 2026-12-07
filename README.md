# Premium Planner

A personal productivity and life-management web app, built step by step.

**Current version:** 0.53.0, which is Step 51 (one-screen computer Dashboard like the chosen design: header row with a month picker, greeting, search and your initial; shrinks to fit the window with no scrolling; the Adviser's note above Goals; Bills to pay, Statement and the week's agenda; sidebar grouped Money / Planner / Life with + New; Step 50: computer Dashboard: Bills this month table with statuses and Still to pay this month, the Statement from last month-end to today's net worth, Today's agenda, Goals full width; Step 49: Statement-style computer Dashboard in 4 columns: Net worth, Income, Spending and Bills to pay headline cards, Profit & loss, Where it went, the Adviser's note as its own tile, Goals; Navy & gold look with serif titles, switchable in Settings → Look; Dashboard tile heights: drag a tile's bottom edge, Fit, and Line up rows; Customisable desktop Dashboard: drag, move, resize and hide tiles; Transactions tab on the Budget page: each month's transactions with account and notes, search and filters; Travel page: trips with budgets, costs and excursions, a bucket list and places visited, with a Next trip card; Health page: log sleep, energy, weight and exercise, with charts and a Dashboard card; Workout Routine built in, switched off until you want it; Chores: a Daily chores routine and repeating Household tasks that can count from when they're done; Important Dates with reminders on Today, the Dashboard and the Planner; Subscription History in Bills, with automatic price history; Finished tasks show the date they were due, not "overdue"; Desktop back to dark navy, keeping the new layouts; Desktop redesign finished: Settings in two columns; Desktop redesign: Other Financials and Monthly Report use the full width; Desktop redesign: Habits & Routines with a habit grid and a routines column; Desktop redesign: project pages with Progress and Target date cards, compact Search results; Desktop redesign: Completed with This week and Last 14 days cards; Desktop redesign: Upcoming split by day with At a glance and Next 14 days cards; Desktop redesign: Today with Progress and Your day cards; Desktop redesign: Planner with a summary line and the chosen day beside the calendar; Desktop redesign: Bills page with This month and Next 6 months cards; Desktop redesign: Budget page with side cards and compact rows; Desktop redesign: light page, dark sidebar, search in a top bar, Dashboard cards with mini charts; Money tabs: Accounts with card rewards, Budget and Monthly Report Year views, Money insights on the Dashboard; Phone: More slides up, search in the top bar, forms open without the keyboard; Investments tab and Monthly Report page, live from your spreadsheet; Phone: Edit Home switches, Planner opens on Week, pop-ups slide up from the bottom, short add-task form; Budget on a phone: one "Import & sync" button; Phone-friendly Settings: folding cards, tap a category to edit it; Desktop Dashboard: Your stats moved under Today; Phone layout: foldable Dashboard cards, compact Budget; bottom tabs, + button, compact rows, full-screen forms; Planner opens on Month; Bills separate from tasks: bill form, Paid & Undo, move review list; Other Financials: net worth, debt, savings and goals from your spreadsheet; Install on your phone, works offline; Live budget from your spreadsheet; Completed on date for finished tasks; Sync across devices via your Google Drive; Budget; Planner Hours view; Habits & routines; Dashboard; search & category filter; editable categories; tasks with subtasks, repeating tasks, statuses, Critical priority, times & duration; Today, Upcoming, Completed; Projects; Weekly & Monthly planner).

See **[PROJECT.md](PROJECT.md)** for the full project document: vision, approved features, decisions, progress and next steps.

## Using the app

Open the app's web address (GitHub Pages). Your tasks are saved **only in your browser** on that computer. Use **Settings & Backup → Download backup** regularly.

## For development

These commands need [Node.js](https://nodejs.org) installed.

| Command | What it does |
|---|---|
| `npm install` | Downloads the building blocks the app needs (one time) |
| `npm run dev` | Runs the app locally for development |
| `npm test` | Runs the automatic logic tests |
| `npm run build` | Builds the final version of the app into the `dist` folder |
| `npm run test:e2e` | Clicks through the built app in a real browser (needs Playwright) |

Every push to `main` automatically runs the tests and, if they pass, publishes the app to GitHub Pages (see `.github/workflows/deploy.yml`).
