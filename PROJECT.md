# Premium Planner: Project Document

_Last updated: December 3, 2026 (after Step 8: Editable categories)_

This is the living record of the project. It is updated at the end of every development session.

---

## 1. Vision

A personal productivity and life-management app: **one place to manage the important areas of life**. It starts small and grows one module at a time. It is inspired by the existing *Premium Planner* Google Sheet, which stays untouched and keeps handling finances for now.

**Guiding priorities:** reliability, simplicity, good organization, expandability, data integrity, ease of use, good design. A small app that works perfectly beats a big app full of broken features.

**Who it's for:** personal use only (one user). There are no accounts or multi-user features.

---

## 2. Decisions made

| # | Decision | Choice | Why |
|---|---|---|---|
| D1 | Type of app | **Web app** (runs in the browser) | Smooth, works on any device, simplest to build and update, free to host |
| D2 | Main device | **Desktop/computer first** | That's where the app will mostly be used; phone layout is basic for now |
| D3 | First module | **Tasks** | Tasks are the foundation for daily planning, goals and routines |
| D4 | Data storage | **Option A: browser storage** (localStorage) | Simple, free, private, no accounts. Can move to an online database later |
| D5 | Look & feel | **Dark navy**, slightly darker than the spreadsheet; one blue accent; status colors from the spreadsheet | Matches the "Command Center" feel of the existing planner |
| D6 | Code storage & history | **GitHub** repository `cameronsuttoncca-creator/premium-planner` (public) | Free backups and full version history of the code. **No personal data is in the code** |
| D7 | Hosting | **GitHub Pages** | Free; publishes automatically when code is saved |
| D8 | Technology | **React** (screens) + **Vite** (build tool) + **Vitest** (automatic tests) | Popular, well-documented, free, and easy to expand |
| D9 | Build order for Version 1 | **1A → 1B → 1C** | Ship a working app sooner; isolate the risky parts |
| D10 | Categories (starting set; editable since Step 8) | Personal, Work, Education, Health & Fitness, Finance, Household, Errands, Travel, Administrative, Air Force Prep, Other | Matches the TASK & TO-DO spreadsheet ("Air Force Prep" kept short) |
| D11 | Project document location | `PROJECT.md` in the GitHub repo | Versioned together with the code |
| D12 | Source of truth for tasks | **The app.** The TASK & TO-DO spreadsheet becomes a read-only record | Avoid two task lists drifting apart |
| D14 | Feature order | Categories → 1B Subtasks → 1C Repeating → Completed history / Critical priority / statuses → Projects → Weekly & Monthly planner → Times & duration | Approved by Cameron |
| D15 | How repeating tasks work | Next copy appears **right away** when completed; next date **sticks to the schedule** (skips past dates); options Daily / Weekly / Monthly / Yearly / Custom "every N days/weeks/months/years" | Approved by Cameron |
| D16 | Imported bills | Each bill is now **one repeating task** (import file v2: 17 tasks: 10 repeating, 5 one-off, 2 completed) | Approved by Cameron |
| D17 | Priorities | **Critical** (bright red + red left edge, always on top), High (orange), Medium (amber), Low (gray) | Approved by Cameron |
| D18 | Statuses | **Not started** (default, no label), **In progress** (blue), **Waiting** (purple, own group at the bottom of Today, not counted as "left"), **Cancelled** (leaves lists, kept on Completed page, can be restored). Spreadsheet's Scheduled/Deferred/Completed are covered by due date / moving the date / the checkbox | Approved by Cameron |
| D19 | Completed page | New sidebar page; finished + cancelled tasks grouped Today / Yesterday / This week / This month / Earlier; kept forever unless deleted | Approved by Cameron |
| D20 | Projects | Each project has a name, color, optional description and target date, and a progress bar. Its page groups tasks Overdue / Today / Upcoming / No due date / Completed. Sidebar "Projects" section with open counts, "+ New project", and completed projects behind a toggle. A task belongs to **at most one** project (chosen in the task form) and shows a project tag. Deleting a project **keeps its tasks** (they become "No project") after a confirmation. Starts with only **Air Force Preparation** and **Personal Finances**; imported spreadsheet finance tasks moved into Personal Finances | Approved by Cameron |
| D21 | Weekly & Monthly planner | One **Planner** page with a Week / Month switch. Weeks start **Monday**. **Drag tasks to another day** in both views. Repeating tasks show **faint preview copies** on future dates (not real tasks; can't be ticked). Completed tasks stay on their day, dimmed and crossed out; overdue tasks stay on their date in red; cancelled tasks are hidden. **Project filter** dropdown | Approved by Cameron |
| D22 | Times & duration | Optional **start time** + optional **duration** (end time worked out, e.g. "9:00 – 10:30 AM · 1h 30m"). Duration quick buttons 15m / 30m / 45m / 1h / 1h 30m / 2h + Custom. Within a day, **timed tasks come first in time order**, then the rest by priority. **Planned time** shown on Today ("2h 15m planned · 1h done") and per day in the Planner. No hour-by-hour grid and no reminders for now | Approved by Cameron |
| D23 | Next features & order | 1 Dashboard → 2 Search + category filter → 3 Editable categories → 4 Habits & routines → 5 Hour-by-hour Week view → 6 Finance modules (bills, budget) → 7 Sync across devices (needs an online service: options and any cost explained and approved first). Each step is discussed before building | Approved by Cameron |
| D24 | Dashboard | **The app opens on the Dashboard** (greeting + today's tasks at the top; Today stays as its own page). Cards: overdue alert, Today (up next, progress, planned time, tick-off list), Your stats (done in the last 7 days, streak, 14-day chart), Bills & payments (Finance tasks, next 14 days, incl. repeat previews), This week (click a day → Planner), Projects (progress + target), Waiting on others. **Fixed layout** | Approved by Cameron |
| D25 | Search + category filter | **Search box at the top of the sidebar**; Enter opens a Search results page that updates as you type. Searches **titles, notes and subtask steps**; results grouped **Open** then **Completed & cancelled**. Press **"/"** to jump to search, Esc clears it. **One shared category filter** on Today, Upcoming, Planner, Completed, project pages and Search, with a **"Showing: X ✕" chip**; resets when the app reopens. The Dashboard and sidebar counts are never filtered | Approved by Cameron |
| D26 | Editable categories | New **Categories** section in Settings: **add, rename, recolor (12 colors), reorder (↑/↓), delete**. Deleting a category with tasks asks **where to move them**. **Finance** could not be deleted (since Step 18 it can). **"Default for new tasks"** choice (the default can't be deleted). At least one category always remains. Categories now live in your saved data (data version 3, automatic upgrade) | Approved by Cameron |
| D27 | Habits & routines | New sidebar page **Habits & Routines** + a Dashboard card. **Habits** have a target **per day, week or month** with an optional unit ("8 glasses per day"); log with **+1 / −1** or a typed amount, for today or **any past day this week**; each shows this period's progress bar, a **streak** (periods in a row hit) and **hit/missed for the last 8 periods**; optional category; **archive** (keeps history) and reorder. **Routines** are a named checklist on **every day or chosen weekdays**, grouped **Morning / Afternoon / Evening / Any time**; steps **reset each day**; a missed day simply passes (never overdue); history "done X of the last 7 days". Routines are **not** counted in Today's tasks or shown in the Planner. Saved data version 4 (automatic upgrade) | Approved by Cameron |
| D28 | Hour-by-hour view | The Planner switch becomes **Week · Hours · Month**. **Hours** shows the week as a time grid (full day; opens around 6 AM, or near the current time this week, with a red **now** line). Each timed task is a block as tall as its duration; tasks with **no duration** are drawn **30 minutes** (task unchanged, labelled "no duration set"). Untimed tasks sit in an **Anytime** strip at the top of each day. Overlaps sit **side by side**. **Drag** a block to another day/time (15-minute steps); **drag its bottom edge** to change the duration; **click an empty slot** to add a task with that day and time; click a block to open it. Repeat previews are faded and can't be dragged; completed tasks are dimmed; routines don't appear. On a **phone**, Hours shows **one day at a time** with day arrows | Approved by Cameron |
| D29 | Bills | *(Replaced by D36 in Step 18.)* Bills stay **Finance tasks** (so Today, Planner, repeats and the Dashboard keep working) with an optional **Amount ($)** and **Autopay** in the task form (shown only for Finance). Ticking a bill = paid; a repeating bill's next copy keeps its amount. New sidebar page **Bills**: this month's **due / paid / still to pay**, **coming up (next 30 days)** with repeat previews, **recurring bills** with an estimated monthly cost, and **paid in the last 3 months**. Dashboard "Bills & payments" shows amounts and a 14-day total. **Import bills** in Settings adds amounts to matching tasks and adds missing bills, after showing a preview. Budget is a separate step (Step 12, discuss first). Amounts are US dollars | Approved by Cameron |
| D30 | Budget | New sidebar page **Budget** (after Bills): pick a month with arrows; totals for **planned, spent, remaining**, plus **income and net**; each budget category shows planned (typed straight into the table), spent, remaining, a progress bar, **last month's spending** and a status (**On track / Near limit (85%+) / Over / Unbudgeted**), grouped **Variable** then **Fixed**. Spending comes from the spreadsheet's **Transactions tab, downloaded as CSV** and brought in with **Import transactions** (each import replaces the last; saved only in this browser). **Expense + Bill** entries count as spending (refunds reduce it), **Income** is income, **transfers are ignored**; app bills are **not** added on top (no double counting). Budget categories are the spreadsheet's **19**, separate from task categories, editable on the page; spending in an unknown category shows as **Unbudgeted**. A month with no plan of its own **copies the month before**. **Import plan** loads planned amounts from a private file. Dashboard gets a **Budget** card. Data version 5 | Approved by Cameron |
| D31 | Sync across devices | Sync through **your own Google Drive**, in a hidden app folder only this app can see (Google permission `drive.appdata` only). **Free**; uses a Google Cloud project Cameron created (Testing mode, Cameron as the only test user). Turned on per device in **Settings → Sync across devices**. Syncs **automatically**: uploads a few seconds after each change; checks Drive when the app opens, when you come back to it, and when the internet returns; works offline and catches up later. If **both** copies changed, or the first time on a device when Drive already has data, it **asks which copy to keep** and downloads the other as a backup file. **Everything** syncs (tasks, projects, categories, habits, routines, bills, budget and transactions). Status line in the sidebar; Sync now / Turn off sync & sign out in Settings. Considered and not chosen: Supabase or Firebase (another company holds the data), backup files only (manual) | Approved by Cameron |
| D32 | Live budget from the spreadsheet | The Budget page reads the spreadsheet's **Transactions tab straight from Google Sheets**, read-only (Google permission `spreadsheets.readonly`; the app can't change any spreadsheet). You **paste the spreadsheet's link once** ("Connect spreadsheet"); the link is saved with your data and syncs, never in the code. Same rules as the CSV import; each refresh replaces the transactions. Refreshes **when the app opens or you come back to it (at most every 10 minutes)** and with **Refresh now**. **Plans stay in the app** (not read live). **One Google sign-in** covers sync and Sheets (works with sync off). CSV import stays as a fallback when no spreadsheet is connected; **Disconnect spreadsheet** keeps the transactions. If reading fails, the **last good transactions are kept** with a message saying what to fix. Free | Approved by Cameron |
| D33 | Install on your phone | The app can be **installed** (home-screen icon named **Planner**, opens full screen, navy colors) and **opens with no internet** after the first visit. Built **without new software**: a small offline helper (`src/service-worker.js`) that build settings fill in with the list of files. A new published version downloads quietly and **waits**: a bar at the bottom says **A new version is ready → Reload**. Settings has an **Install on this device** card: an **Install app** button when Chrome offers it, otherwise **Android steps** (⋮ menu → Add to home screen). Free | Approved by Cameron |
| D34 | Debt & Savings | One **Debt & Savings** menu item with **Debt / Savings** tabs. Numbers are read **live from the spreadsheet's "Debt Payoff Planner" and "Savings Tracker" tabs** (read-only, same connection and refresh as the Budget); the spreadsheet does the math, the app only shows it. Tables are found by **column names**, so moving rows doesn't break it. **Debt:** total debt, debt-free date (with months to go), monthly payment, interest still to pay, strategy and extra payment, one card per loan (priority order), **payoff milestones** timeline. **Savings:** total savings, interest this year, one card per account with **goal progress bar**. **Dashboard card:** total debt, debt-free date, savings. If a tab can't be read, the last numbers are kept with a message. Free | Approved by Cameron |
| D35 | Other Financials (net worth & goals) | The Debt & Savings page is renamed **Other Financials** (Cameron's name) with four tabs: **Net worth, Debt, Savings, Goals** (Net worth first). Read live from the **"Net Worth Tracker"** and **"Financial Goals"** tabs too, same rules as D34. **Net worth:** net worth, what you own, what you owe, debt-to-asset ratio, a **line chart of month-end net worth** (hover/tap or arrow keys for a month's numbers, "Show as table", a $0 line), and an **assets & liabilities breakdown**. **Goals:** saved toward goals, overall progress, number behind schedule, one card per goal with its **status label** (Behind red, Not Funded amber, On Track green), progress bar, still to save, needed a month, target date, on-pace finish. **Dashboard card** (renamed Other Financials) adds a **Net worth** line. Free | Approved by Cameron |
| D36 | Bills separate from tasks | Bills are now **their own list**, shown only on the **Bills** page and the Dashboard **Bills & payments** card (not on Today, Upcoming, the Planner or in task counts). A bill has a name, amount, next due date, repeat, autopay and notes, edited in a **bill form**. Pressing **Paid** records a payment; a repeating bill moves to its next due date, a one-time bill is done. **Undo** takes back a bill's latest payment. **Moving existing bills:** the first time on the Bills page, a **review list** shows open Finance tasks (the ones with an amount are ticked); untick anything that should stay a task, then press Move. Nothing moves until confirmed, and an untouched copy is kept first (`premium-planner:copy-before-bills-move`). Earlier paid copies become each bill's payment history. Names are **tidied** ("Log phone payment" → "Phone"). **Finance** becomes a normal category (can be deleted); tasks no longer have amount/autopay fields. Data version 6 | Approved by Cameron |
| D37 | Phone-first layout | On a phone (narrow screens only; the desktop is unchanged): a **bottom tab bar** with **Home (Dashboard), Today, Planner, Bills** and **More**, which opens the full menu (all other pages, projects, sync status, Settings) as a full-screen list. A slim **top bar** with a **search** button (opens the menu with the search box ready). Each page's main Add button becomes a **round + button** above the tabs (Add task / Add bill / Add habit). **Compact task rows**: tap a task to edit it; the edit/delete/status buttons and the priority label are hidden (priority still shows as the circle's color; delete and status are in the edit form). **Forms fill the screen**, with Cancel/Save at the top; small yes/no questions stay as pop-ups | Approved by Cameron |
| D38 | Phone layout, second pass | Phone only. **Dashboard cards fold**: tap a card's title to fold it to one line or open it; folded at first: Your stats, Budget, Other Financials, Habits & routines, Projects, Waiting on others (Today, Bills & payments and This week stay open); the choice is remembered on that device. **More** leaves out Dashboard, Today, Planner and Bills (they have tabs). **Number tiles** sit side by side (3 across on Bills and Budget, 2 across on Other Financials). **Budget table** shows Category, Planned, Spent and Remaining, with Remaining colored by status (red = over or unbudgeted, amber = near limit); the progress bar, Last month and Status columns are computer-only. Smaller buttons and rows on Budget | Approved by Cameron |
| D39 | Desktop Dashboard balance | Desktop only. **Your stats moved to the left column, under Today**, so the left side no longer leaves a big empty gap under Today. The right column keeps Bills & payments, Budget and Other Financials. The phone layout is unchanged | Approved by Cameron ("Move Your stats left") |
| D40 | Phone-friendly Settings | Phone only (the computer is unchanged). **Settings cards fold** like the Dashboard: Your name stays open; Categories, Sync, Install, Backup and Import bills start folded, and what you open is remembered on that device. **Category rows** show just colour, name and task count; **tapping one opens a full-screen form** with name, colour, Move up / Move down and Delete (Add category uses the same form) | Approved by Cameron ("Tap row to edit", "Fold the cards") |
| D41 | Budget import buttons on a phone | Phone only (the computer still shows the buttons). The Budget page's Import plan / Import transactions / Connect spreadsheet (or Refresh now) buttons are replaced by **one "Import & sync" button**, which opens a full-screen list of the same actions, each with a one-line explanation. The month and numbers move up the page | Approved by Cameron ("One menu button") |
| D42 | Phone: hide Home sections, Week Planner, lighter pop-ups | Phone only (the computer is unchanged). **Home hides sections instead of folding them**: an **Edit Home** button at the bottom opens on/off switches for each section (Today, Bills & payments and This week show at first; the rest are hidden), remembered on that phone. This replaces the fold-down cards from D38 on Home (Settings still folds). **The Planner opens on Week** (the computer still opens on Month). **Every pop-up is a panel that slides up from the bottom** with the page dimmed above it, instead of filling the screen; tap above it, press Cancel or swipe the title down to close. **The add-task form starts short** (Title, Due date, Category) with a **More options** link for the rest; a task that already uses other fields opens with everything shown | Approved by Cameron ("Edit Home switches", "Bottom panel", "Short form + More options", "All phone pop-ups") |
| D43 | Investments and Monthly Report | Both are **read live from the spreadsheet** (read-only), like Net worth, Debt, Savings and Goals. **Investments** is a fifth tab in Other Financials: total, each account (institution, type, balance, "balance updated", contributions this year, notes) and the funds it holds (ticker, name, shares). Balances are the ones typed into the spreadsheet; they don't follow the market. The Dashboard's Other Financials card gains an **Investments** line. **Monthly Report** is its own page (sidebar / More): the spreadsheet's "Monthly Reports" tab shown as cards (income, spending, budget comparison, savings, net worth, debt & investments, insights) with Income, Spending, Net cash flow and Savings rate on top. It shows the month picked on the spreadsheet's Main Dashboard; the values are shown exactly as the spreadsheet shows them. On a phone, report tables become stacked rows | Approved by Cameron ("Tab in Other Financials", "Read the spreadsheet's tab", "Its own page", "Add Investments line") |
| D44 | Phone fixes: More, search, keyboard | Phone only (the computer is unchanged). **More slides up from the bottom** as a panel resting on the tabs, with the page dimmed above (tap the dimmed page, swipe the top down, or tap More again to close). **Search moved out of More into the top bar**: the magnifying glass turns the top bar into a search box with Cancel; results show as you type; Enter hides the keyboard; Cancel or picking a tab closes it and clears it. **Pop-up forms (task, bill, habit, routine, project) no longer jump into the first box**, so the keyboard stays away until you tap a field | Approved by Cameron (option A, "Search in the top bar") |
| D45 | Money tabs from the spreadsheet | All **read live from the spreadsheet** (read-only), like the other finance tabs. **Accounts** is the first tab in Other Financials: the spreadsheet's totals on top (Available cash, Total assets, …), then accounts grouped as Cash & savings, Credit cards, Investments & retirement and Loans, each with its balance, limit and how much is used (cards), and "Updated X days ago" (shown in amber after 30 days). **Credit card rewards** (from Financial Overview) show on each card with their $ value; the **card of the month** is outlined, labelled and first in Credit cards. **Budget has a Month / Year switch**: Year shows income, spending and net so far, a bar chart of income vs spending each month (hover, tap or arrow keys for a month's numbers; Show as table), income by month and by source (Income Tracker) and spending by category per month (Expense Tracker). **Monthly Report has a Month / Year switch**: Year shows the Annual Financial Summary (key figures, wealth snapshot, month by month, this year vs last year, categories). The **Dashboard gains a "Money insights" card**: Emergency cover and Debt payments ÷ income (Financial Overview) plus the spreadsheet's insight lines (Main Dashboard); on a phone it starts hidden (Edit Home), even on a phone that already saved its Home choices. On a phone, the wide month-by-month tables become short lists (totals and averages) | Approved by Cameron ("Tab in Other Financials", "Month / Year switch", "New 'Money insights' card", "Yes, in the Accounts tab") |
| D46 | Desktop redesign, in the style of QuickBooks Online | Computer only (the phone keeps its dark look). Cameron asked for the desktop to look like QuickBooks; it follows the **style** (not an exact copy of their name, logo, colours or screens). **A light page** (white cards on pale grey) with **a dark sidebar**, a blue bar marking the page you're on, **our blue kept** as the highlight colour. **Search moved into a slim white bar along the top** of the page. **The Dashboard is three columns of cards**, each with a small capital-letter title, one big number, one small chart and its link at the bottom: Today and Your stats; **Cash flow** (net, income and spending bars, This month / Last month), **Spending** (total against the plan, a split bar of the biggest categories with a list, This month / Last month), Bills and Other Financials; **Accounts** (available cash and each group with its total), **Income vs spending** (last 6 months, column chart) and Money insights. A split bar was used for spending, not a donut, because amounts are easier to compare that way. Rolled out step by step: colours, sidebar, top bar and Dashboard first, then one page per step. **The light colours were later replaced by dark navy (D57); the layouts stay** | Approved by Cameron ("Light, dark sidebar", "Keep our blue", "Yes, add mini charts", "Dashboard first") |
| D47 | Desktop redesign: Budget page | Computer only (the phone is unchanged). The page uses the full width. The Month / Year switch, month arrows and Edit categories sit on **one row**; the import buttons sit on one row in the header. In the Month view, the **category tables are on the left with compact rows** (about twice as many fit on screen) and **three summary cards are on the right**, staying in view while you scroll: **Month summary** (big "remaining", a spent-vs-planned bar, planned, spent, income and net), **Needs attention** (over budget, then unbudgeted, then near the limit, each with how much) and **Biggest spending** (the Dashboard's split bar and list for the month shown). These replace the number tiles on a computer. On a smaller computer screen (under about 1,360 pixels wide) the three cards sit in a row above the tables so the tables keep their full width | Approved by Cameron ("Tables + side cards", the three recommended cards, "Compact") |
| D48 | Desktop redesign: Bills page | Computer only (the phone is unchanged). Same layout as the Budget page: **the bill lists on the left with compact rows**, and **two cards on the right** that stay in view while you scroll: **This month** (big "still to pay", a paid bar, the month's total and what's paid) and **Next 6 months** (a small column chart of what bills will cost each month, with the average; hover or tab to a month for its total, and how many bills have no amount). These replace the number tiles on a computer. Each upcoming bill also shows **"in X days"** (red when overdue, amber today or tomorrow, blue within a week). On a smaller computer screen the cards sit in a row above the lists | Approved by Cameron ("Like Budget", both recommended cards, "in X days") |
| D49 | Desktop redesign: Planner page | Computer only (the phone is unchanged). **A summary line** above the calendar for the month or week shown: tasks, done, overdue (in red), time planned and repeats coming up. **Month:** one joined white calendar with thin lines between the days, and **the chosen day's tasks in a panel on the right** that stays in view (it was below the calendar), with compact task rows (edit buttons appear on hover). Under about 1,200 pixels wide the panel goes back below the calendar so the days stay wide. **Week:** the same joined look, one column per day. **Hours:** "Anytime" no longer cut off, the top hour label is fully visible when it opens, and a 15-minute task is drawn tall enough to read its name (its real time is unchanged). Both filters are the same size | Approved by Cameron ("Calendar + day panel", "One joined grid", "Yes, a slim summary row") |
| D50 | Desktop redesign: Today page | Computer only (the phone is unchanged). The page uses the full width: **the task lists (Overdue, Today, Waiting, Completed today) on the left with compact rows** (title and details on one line) and **two cards on the right** that stay in view: **Progress** (done out of the total, a bar, how many are left, time planned and done; it replaces the progress bar above the lists) and **Your day** (today's tasks that have a time, in time order, with a red line at the current time; each says how long it takes and whether it's done, under way now or its time has passed; click one to open it). Overdue tasks aren't in Your day, since their time was for another day. On a smaller computer screen the two cards sit side by side above the lists | Approved by Cameron ("Like Budget & Bills", "Progress" and "Your day", "Compact") |
| D51 | Desktop redesign: Upcoming page | Computer only (the phone is unchanged). Same layout as Today: **the lists on the left with compact one-line rows**, and **two cards on the right** that stay in view. **Next 7 days and Later are split by day**: a small heading for each day ("Mon, Dec 7 · 3 tasks"; the year is added for next year), and the date is left off the rows. **At a glance:** tasks due in the next 7 days (tomorrow included), the time planned for them, how many are waiting on others, and how many have no due date. **Next 14 days:** one bar per day from tomorrow showing how many tasks are due, with a dashed line before each Monday; hover or tab to a day to read it under the chart (otherwise it names the busiest day), and **click a day to open that week in the Planner**. Like the lists, it counts real tasks only (not the repeat copies the Planner previews). The cards follow the category filter. On a smaller computer screen the two cards sit side by side above the lists | Approved by Cameron ("Next 14 days" and "At a glance", "Split by day") |
| D52 | Desktop redesign: Completed page | Computer only (the phone is unchanged). Same layout as Today: **the history lists on the left with compact one-line rows**, and **two cards on the right**: **This week** (tasks done in the last 7 days, done today, and the streak of days in a row with something done) and **Last 14 days** (the Dashboard's done-per-day chart). The cards follow the category filter. On a smaller computer screen the cards sit side by side above the lists | Approved by Cameron ("Like Today, with side cards") |
| D53 | Desktop redesign: project pages and Search | Computer only (the phone is unchanged). **Project pages** use the same layout as Today: **the lists on the left with compact one-line rows**, and **two cards on the right**: **Progress** (tasks done out of the total with a bar in the project's colour, open, and overdue in red) and **Target date** (a countdown such as "30 days left", "Today" or "3 days past" in red, with the full date; a project with no target date shows a **Set one** link that opens the project form). These replace the progress bar above the lists. **Search results** use the wider page and the compact rows (no side cards). On a smaller computer screen the project cards sit side by side above the lists | Approved by Cameron ("Like Today, with side cards") |
| D54 | Desktop redesign: Habits & Routines | Computer only (the phone is unchanged). The page uses the full width: **habit cards 2 across on the left** (3 across on a very wide screen) and **today's routines in a white column on the right** that stays in view, with each routine as a light grey box and "Not scheduled today" underneath. Under about 1,200 pixels wide the routines go below the habits so the habit cards keep their width | Approved by Cameron ("Habit grid + routines beside") |
| D55 | Desktop redesign: Other Financials and Monthly Report | Computer only (the phone is unchanged). Both pages **use the full width** instead of a centred column. **Other Financials:** account, loan, savings, goal and investment cards fit **3 across** on a wide screen (each keeps at least 320 pixels). **Monthly Report:** the report's tables sit **2 across**; a table with more than 4 columns or more than 8 rows (for example Income summary, Budget comparison) takes the full width. Under about 1,200 pixels wide the report tables go back to one per row. The number tiles stay on top | Approved by Cameron ("Use the full width") |
| D56 | Desktop redesign: Settings & Backup | Computer only (the phone is unchanged, with its folding cards). **Two columns:** **Categories** (the long card) on the left; **Your name, Sync, Install, Backup and Import bills** on the right, in that order. Under about 1,100 pixels wide it goes back to one column. **This finishes the desktop redesign: every page now has its new layout** | Approved by Cameron ("Two columns") |
| D57 | Desktop back to dark navy | Computer only. Cameron asked to go back to the original blue background. **The computer now uses the same dark navy colours as the phone** (navy page, navy cards, light text), which reverses the light look from D46. **Every new layout from Steps 27–37 is kept** (the Dashboard cards, side cards, compact rows, top search bar). Card shadows were turned off, since they don't show on navy. The phone is unchanged | Approved by Cameron ("All dark navy") |
| D58 | Finished tasks show the date they were due | Phone and computer. A done or cancelled task no longer says "N days overdue" (it can't be late once it's finished). It shows **"Due" and the date** instead, for example "Due Mon, Nov 30", with the year added if it isn't this year. Open tasks are unchanged (Today, Tomorrow, Yesterday, "3 days overdue" or the date) | Approved by Cameron (fix before Subscription History) |
| D59 | Subscription History in Bills | Phone and computer. **A bill can be marked "This is a subscription"** in the bill form, with optional **Category**, **Card or account**, **Started** (free text, like "Jan 2025") and **Cancelled on**. Paid, Undo, due dates and totals work as before. **Price history is automatic:** every payment is in it, and changing a subscription's amount notes the old and new price with the date and % change (a payment and a price change on the same day: the payment counts first). It shows in the bill form, newest first, with rises in red, drops in green and future prices marked Planned. **Bills page:** subscriptions leave **Recurring bills** and get their own **Subscriptions** table (category and card, how often, price, last change, per month, with a monthly and yearly total); cancelled ones move to **Past subscriptions** (ended, started, last price) and stop being due from the day they ended. **Computer:** a **Subscriptions** side card (per month, per year, active count, latest 3 price changes). **Import bills** files can now carry subscription details and past prices; an import adds them to matching bills (cancelled ones too) without doubling prices, and leaves a bill's amount and autopay alone when the file leaves them out. Your real list comes from a **private import file** made from the Subscription History spreadsheet, kept out of the repo. Data version 7 | Approved by Cameron ("A bill marked Subscription", "Automatically", "One-time import file", Subscriptions section, Past subscriptions, side card) |
| D60 | Important Dates | Phone and computer. **A new Important Dates page** (sidebar; on a phone, in More) for renewals, deadlines, birthdays and events, kept apart from tasks. Each date has a **name**, an optional **date** (without one it waits under **Needs a date**), a **category** (type anything; suggestions offered), **Remind me (days before)** (14 to start; 0 = only on the day), **Every year** and notes. Each shows a **countdown** ("In 5 days", amber once its reminder starts; "Today" in blue; "2 days ago" in red). **Done** finishes a one-time date (it moves to **Done**, with Undo); a yearly one moves to the same day next year (the first one after today), and **Undo last Done** in its form puts it back. **Shows up on:** **Today**, in an "Important dates" strip once a date's reminder has started (past ones not yet done too); the **Dashboard**, in an **Important dates** card (next 5; on a computer under Today, on a phone a Home section that shows at first); and the **Planner**, as a starred marker on its day in Month, Week and Hours (Anytime row) and in the day panel; yearly ones repeat in the Planner. The sidebar shows how many are reminding now. On a computer, a **Next up** side card with a big countdown and the numbers. **Settings → Import important dates** brings dates from a file, with a preview first; a matching name (capitals ignored) is updated but keeps your spelling and, if the file has no date, your date. Data version 8 | Approved by Cameron ("Own page + list", Today, Dashboard card, Planner calendar, "Yes, private import file") |
| D61 | Chores | Phone and computer. Chores are **not a new page**: **daily chores** become steps of a **"Daily chores" routine** on Habits & Routines (ticked off each day like any routine), and **weekly and monthly chores** become **repeating tasks in Household**. A new repeat choice, **"Count from when it's done"** (a tick box under Repeat, in the task form): the next copy is due one repeat after the day you finish it, not after the old due date, so a chore done late doesn't come straight back. Such a task says, for example, "Weekly after done". **Settings → Import chores** brings routines and repeating tasks from a file, with a preview first: a routine with the same name (capitals ignored) only gets the steps it doesn't have, and a chore that is already an open task with the same name is skipped, so importing twice adds nothing. An unknown category uses your default one. No data version change | Approved by Cameron ("Routine + repeating tasks", "Yes, private import file") |
| D62 | Health Log and Workout Routine | Phone and computer. **A new Health page** (sidebar; on a phone, in More). **Log a day** (one log per day; every field optional): **sleep** (bedtime and wake time for the night before; hours slept work themselves out), **energy** 1–10, **weight** (lb), **exercise**: run miles and time (typed like 18:30; pace works itself out), push-ups and sit-ups (best single set), plank seconds, effort 1–10, and **notes**. Change the date in the form to log or fix an earlier day (not a future one); tap a logged day to edit or delete it. The page shows **Trends** (sleep, last 14 days, as columns; weight, last 90 days, as a line; hover or tap for each day's value) and a **Last 7 days** card (last night's sleep, average sleep and energy, latest weight with the change over 30 days, runs and miles; side card on a computer, at the top on a phone). **Dashboard**: a **Health** card with the same numbers (on a computer under Important dates; on a phone a Home section that shows at first). **Workout Routine: built in, switched off.** Settings → **Workout routine** has a **Show my workout plan** switch (off to start, so nothing shows as missed), **Edit plan…** (each weekday: focus, run, exercises one per line; a day named "Rest" or with no run and no exercises is a rest day) and **Import workout plan…** (preview first; the days in the file replace those days; the switch doesn't change). When it's on, the Health page shows **Today's workout** with **Mark done** (saved in that day's log; Undo), the log form has a **Did the planned workout** box, and the Health card and Last 7 days count workouts done. Data version 9 | Approved by Cameron ("Built in, switched off", Sleep + Energy & weight + Exercise, own Health page + Dashboard card; plan from the Workout Routine doc) |
| D63 | Travel & Bucket List with trip budgets | Phone and computer. **A new Travel page** (sidebar; on a phone, in More) with three tabs. **Trips:** each trip has a name, destination, start and end dates, status (Idea, Researching, Booked, Completed, Cancelled), who you are travelling with, getting there, staying at, **trip budget**, **cost lines** (category, amount, notes), **planned excursions** (port, name, list price, discount, duration; your cost works itself out), next step and notes, like the Trip Costs sheets. Each trip card shows Budget, Estimated cost (or Final cost once entered) and **Left in budget** (or Over budget) with a bar, and folds open to the cost and excursion tables. Trips are split into Planned (soonest first, then trips with no dates) and Past (completed, cancelled or ended). **Bucket list:** goals with category, priority (High, Medium, Low), status (Not started, In progress, Done), location and notes; tick Done (records the date); totals and percent done; grouped by category, open goals first. **Places:** tap the 50 states you have visited; add countries visited with continent and a territory box; counts of states, countries (territories counted separately, like the sheet) and continents. **Next trip** card (side card on a computer; Dashboard card under Health; a Home section on a phone): countdown, dates, left in budget, plus bucket list and places totals. **Import travel…** in Settings (preview first): a trip with the same name is updated from the file, a bucket goal with the same title is skipped, places are added. Data version 10 | Approved by Cameron (Trips + budgets, Bucket list, Places counts; one Travel page + Dashboard card; budgets like the Trip Costs sheets; private import file) |
| D64 | Transactions list | Phone and computer. The Budget page's switch now has a third choice, **Transactions** (next to Month and Year), using the same month arrows. It lists every transaction in that month, newest first: date, description, **notes** (under the description), category, **account**, type and amount (money in shows in green with a +). On a computer it's a table; on a phone, compact rows (description and amount, then date · category · account). A line on top shows how many transactions and the money in and money out (for what's showing). **Search** looks in the description, category, account and notes; **Category**, **Account** and **Type** filters (the menus list what's used that month); **Clear filters**. On the Month view, **clicking a category name** opens its transactions for that month. **View only:** transactions are still entered in the spreadsheet. The app now keeps each transaction's Account and Notes columns (from the spreadsheet or a CSV file). Data version 11 | Approved by Cameron (tab on the Budget page; keep Account and Notes; search, category & account, type filters and tap a category; view only) |
| D65 | Customisable desktop Dashboard | Computer only (the phone keeps its Home and Edit Home switches). The Dashboard is now a grid of **tiles, 3 columns wide**, in a saved order: Today, Cash flow, Accounts, Important dates, Spending, Income vs spending, Health, Bills & payments, Money insights, Next trip, Other Financials, Your stats, This week (full width), Habits & routines, Projects, Waiting on others. Tiles fill each row left to right; tiles in a row line up at the top, so a short tile beside a tall one leaves space below it. **Edit Dashboard** (top right) turns on editing: each tile gets a bar with **S / M / L** (1, 2 or 3 columns wide; height always fits the content), **← ↑ ↓ →** arrows (left/right swap with the neighbour; up/down move it to the row above or below, nearest its column) and **Hide**; tiles can also be **dragged** onto another tile (drop on its left or right half; top or bottom half for a full-width tile). Cards can't be clicked while editing. A bar on top lists **Hidden tiles** (click one to show it again, at the end), **Reset to default layout** (asks first) and **Done**. The layout is **saved with your data**, so it syncs to other computers and is in backups. A Small Habits & routines tile stacks routines under habits. Data version 12 | Approved by Cameron (drag + arrow buttons; widths of 1, 2 or 3 columns; Hide button + Hidden tiles; synced with your data) |
| D66 | Dashboard tile heights | Computer only. Every tile starts on **Fit** (as tall as its content, as before). In Edit Dashboard, **drag a tile's bottom edge** (a small bar) to set its height; it snaps to 20-pixel steps, between 100 and 1,400 pixels. Each tile's bar also has **− / +** (40 pixels shorter or taller; − greys out at the smallest height) and **Fit**. When a tile is shorter than its content, the content **scrolls inside the tile** and the "Open …" link stays at the bottom. A **Line up rows** switch in the edit bar stretches every Fit tile to the tallest tile in its row (tiles with a set height keep it). Heights and the switch are saved with the layout (synced); Reset clears them. Data version 13 | Approved by Cameron (drag the bottom edge; scroll inside; a Line up rows switch) |
| D67 | Navy & gold look | Phone and computer. Cameron picked a mix of two design mock-ups (a bookkeeping-style layout in private-bank colours) and asked for the colours first. **Settings → Look** has two choices: **Navy & gold** (the new default: cream pages, off-white cards, a navy sidebar, phone top bar and tab bar, a navy highlight colour, gold for small capital-letter labels and the page you're on) and **Dark navy** (the original look, unchanged). **A serif font** (Iowan Old Style / Palatino / Georgia, already on every device, nothing installed) for page titles, card titles and big numbers; lists, buttons, tables and forms keep the usual font. Category labels are darkened a little on cream so they stay readable. The choice is saved with your data, so it syncs. Data version stays 13 (older data simply gets Navy & gold). On a phone the Look card starts folded, and folded Settings cards are slightly slimmer so every title still fits on the first screen. Only colours and fonts changed: no layouts or features | Approved by Cameron ("Switch in Settings", "Computer and phone", "Page titles, card titles and big numbers") |
| D68 | Statement-style Dashboard (computer) | Computer only; the phone's Home is unchanged. Cameron asked for the Dashboard to follow their favourite mock-up. The tile grid is now **4 columns** (sizes Small, Medium, Large and **Full**; on a screen narrower than 1200 px it shows 2 columns). The new starting layout: four **headline cards** (Net worth on navy, Income, Spending, Bills to pay), **Profit & loss** (income and spending bars, the net, and income vs spending lines for the last 6 months), **Where it went** (a ring of spending by category), the **Adviser's note** (its own navy tile: one line from the spreadsheet's Financial insights, a different one each day; at first it sat on top of Goals, and Cameron asked for it to be its own tile) and **Goals**. Row 3 is Bills & payments, Goals and Today until Step 50 replaces them. Every card is still a tile you can move, resize or hide; **Line up rows starts on**. The older tiles (Health, Habits, This week, Projects, Waiting, Your stats, Next trip, Accounts, Important dates, Other Financials, plus Cash flow, Spending by category, Income vs spending and Money insights, which the new cards replace) start in **Hidden tiles**. A layout saved before this step is replaced once by the new one (a layout version mark, so no data version change: it stays 13); Reset brings the new layout back. Net worth change is measured from the last month-end in the Net Worth Tracker that differs from today's figure | Approved by Cameron ("Keep editing", "Hidden but available", "Spreadsheet's insights", "Computer only for now") |
| D69 | Bills this month, Statement and Today's agenda (computer Dashboard) | Computer only. **Bills this month** (2 columns): a ledger-style table of this month's bills, still to pay first (overdue ones from earlier included, and later repeats), each with a status (**Overdue**, **Autopay**, **Due soon** = within 7 days, **Upcoming**), then the ones **Paid** this month; underneath, **Still to pay this month** and **Paid so far**. **Statement**: opening net worth (the last month-end in the Net Worth Tracker that differs from today) + this month's income − this month's spending ± **other changes** (worked out as the difference: interest, balance updates, anything not in your transactions) = **net worth today**. **Today's agenda**: today's tasks (timed ones first, with a tick to finish them), important dates today and bills due today in one list, with a small label each; tasks done today go last. New starting layout (replacing the saved layout once more, as agreed): row 3 is Bills this month, Statement, Today's agenda; **Goals is full width** in row 4 with goals side by side. The old Bills & payments and Today tiles start in Hidden tiles | Approved by Cameron ("Full-width row 4", "Tasks, bills and dates", "Replace it once more") |
| D70 | One-screen computer Dashboard, like the chosen design | Computer only (the phone keeps its Home and Edit Home switches). The Dashboard is now a **fixed layout that never scrolls**: the whole page is drawn at its natural size and **shrunk evenly to fit the window** (wider than 1,180 px it is shown at full size and rows stretch to fill the height). **Edit Dashboard is gone** on the computer (your saved layout stays in your data, unused). A **header row**: "Dashboard", a **month picker** (this month and earlier months with transactions, up to a year; it changes Income, Spending, Profit & loss, Where it went and the Statement), then "Good afternoon, Name · Monday 7 December", a **search icon** (opens Search; "/" does the same) and a **circle with your initial** (opens Settings). Row 1: Net worth, Income, Spending, Bills to pay (still to pay this month; caption counts bills due in the next 14 days). Row 2: Profit & loss (2 columns; line chart of 6 months, last one "so far"), Where it went (ring), and the **Adviser's note stacked above Goals** (3 goals; the first bar gold). Row 3: **Bills to pay** table (statuses **Due soon** = within 7 days, **Scheduled**, **Paid**, **Overdue**; autopay no longer a status), **Statement** ("Opening net worth / November 30", Income, Spending with the number of categories, Loans & balances, Net worth today; whole dollars), **Today's agenda** (up to 5 things in the next 7 days: overdue first, today's routines with their steps, tasks, important dates, bills **not on autopay**, then the next trip's countdown; clicking one opens it). **Sidebar** like the design on every page: serif "Premium Planner", an outlined **+ New** (adds a task), Dashboard, then **Money** (Budget, Bills, Other Financials, Monthly Report), **Planner** (Today, Upcoming, Planner, Habits & Routines, Important Dates, Completed), **Life** (Health, Travel, Settings), then Projects; no icons or counts on a computer (the phone keeps them). Search moves into the Dashboard header (other pages keep the top search bar) | Approved by Cameron ("Fixed layout", "Match it, keep Projects", "Like the picture") |
| D71 | Computer Budget page redesigned like envelope design A | Computer only (the phone keeps its Budget page). A **header row** like the Dashboard's: "Budget", a **month picker** (up to 3 months ahead, back to your first transactions, at least a year), today's date and days left, then **Year**, **All transactions** and **Edit plan** links (each opens its view with a **Back to month** button) and **Import & sync** (the same menu as the phone). A dark **hero**: left to spend this month, of planned / spent so far, **Bills still to come**, **Everyday money left** and **a day for N days** (everyday money left ÷ days left including today, rounded down to the cent), beside a chart of everyday spending against an even pace. **Everyday envelopes** (variable categories with a plan or spending, plus spending with no plan) fill to scale and say Near limit (85%), Over, Untouched or No plan, with the last purchase or where it mostly went (3+ times). **Bills & fixed costs**: one row per fixed category, ticked Paid when its spending covers the plan, when every linked bill is marked paid, or (no plan) when it has spending and nothing still due. **Bills can be linked to a budget category** (new optional "Budget category" in the bill form; data version 14), which puts their names, due days and autopay on the row. **Not planned this month**: a "+" chip per category with no plan; click it and type an amount (Enter or clicking away saves). An **Envelopes / Calendar** switch swaps the main area for a month calendar (Monday first): each day's spending, the daily allowance on days to come, bills on their due days; clicking a day shows just that day on the right. On the right, **This month's spending** by day (the latest 8 days, then "See all") and a **Worth knowing** note. The old tables and side cards are under **Edit plan**. The page scrolls | Approved by Cameron ("A with the calendar switch and the month picker from D"; Link bills; Big, in the main area; Links in the header; Scroll is fine) || D13 | Spreadsheet task import | One-time import of all 25 tasks (Scheduled Date → due date, Description → notes, Task ID + repeat info noted in notes). The import file is kept **out of** the public repo | Personal financial details must never be in public code |
| D72 | Dashboard cards fill their height | Computer Dashboard. Each card's contents now **grow into the space under them** instead of leaving it empty: the **Profit & loss** chart takes all the height left (at least 140 px; with only one month of transactions, a dashed placeholder fills that space), the **Where it went** ring grows (140 to 230 px) and its rows spread out, and the **Statement** rows share the height so "Net worth today" sits at the bottom, level with the Bills total. **Goals** shows **up to 5 goals** (was 3), each with a short line under its bar: "50% saved · by Jun 2027 · Behind" (target date and status from the Financial Goals tab; "Reached" when done). Goals is as tall as 3 goals unless the row has more room; a 4th and 5th show only when they fit fully, so the page never shrinks because of them. Goals spread down the card, at most 28 px apart | Approved by Cameron ("Grow to fill", "More goals + detail") |
| D73 | Dashboard links open the right Other Financials tab | On the computer Dashboard, Goals' **All** opens Other Financials on the **Goals** tab, and the Statement's **month** link (e.g. December) opens it on **Net worth**. The sidebar and other links still open it on Accounts | Asked for by Cameron |
| D74 | Financial Calendar: its own page, reading Google Calendar (read-only) | The calendar left the Budget page (the Envelopes/Calendar switch is gone; a small **Financial Calendar** link took its place) and became its own page under **Money** in the sidebar. Month view only (no week or schedule views, as chosen). It shows each day's spending, bills (paid ✓, autopay ⟳), paydays (income transactions), important dates, and every event from your Google calendars, each in its calendar's colour. Google access is **read-only** (`calendar.readonly`) and added to the one shared Google sign-in; events are kept in memory only (never saved or synced). Tick boxes on the left hide a calendar or layer (remembered in this browser). A day with more than 4 things shows "+N more", which opens the whole day. On a phone, days show dots and the tapped day is listed below | Asked for by Cameron (mock-up A, month view only, read-only, switch removed) |
| D75 | Budget page (computer) trimmed | The header's **All transactions** link is gone: the **All** link beside "This month's spending" opens the same list. Under **Edit plan**, the three cards on the right (Month summary, Needs attention, Biggest spending) are gone, so the category tables use the full width. Replaces part of D47 | Asked for by Cameron |
| D76 | Budget Year view redesigned (design A "Year at a glance") | Same colours as the Budget page. A navy **hero**: what you kept this year (or overspent), earned and spent, savings rate, more/less kept than last year, the average month's spending and the best month, with a **running total** chart of what's been kept (the worst month marked). Then a **tile for each month** (Kept / Overspent / In progress / Nothing yet, income and spending bars); clicking one opens that month. **Where it went** lists categories biggest first with the change from last year (or each one's share when there's no last year), 7 at first, then All. **Where the money came from** (from mock-up C) shows income sources as a ring, with the projected total. The old income/spending bar chart and the three month-by-month tables were replaced. Phone: the same parts in one column, 3 tiles a row | Asked for by Cameron (picked A plus C's income sources from four mock-ups) |
| D77 | Bills page redesigned (design 10 "One screen", plus design 2's table as All bills) | Same colours as the Budget page. Gold links in the header switch between four views. **Overview** is one screen of tiles: a navy **Next up** tile (the first bill to pay, overdue ones first, with Mark paid, and the next four after it), **this month's** still-to-pay and paid with a progress bar, **How they're paid** (autopay vs by hand, and what the by-hand bills still need this month), **This month** (the first 7 of this month's bills with a status each, and See all), **Next 6 months** (this month dark) and **Subscriptions** (cost a month and a year, plus a warning when a saved future price is higher). **All bills** is one table of every bill with this month's status: four totals (due, paid, still to pay, overdue), filter chips (All, To pay, Autopay, Subscriptions, Paid), search, a tick to mark paid (or undo), how often, per month and a total row. **Subscriptions** and **History** (paid in the last 3 months, with Undo) keep their old lists. The old Coming up list, Recurring bills table and right-hand cards were replaced (the table's How often and Per month columns cover Recurring bills). Phone: the same views; tiles in one column, and the table drops the Status, How often and Per month columns | Asked for by Cameron (picked 10 plus 2 from ten mock-ups) |
**Small decisions Claude made (please review; easy to change):**
- Tasks with **no due date** appear in **Upcoming → "No due date"**.
- **Add task** on the Today page pre-fills **today's date**; on Upcoming it pre-fills **tomorrow**.
- Today shows **Overdue** (red) at the top, then **Today**, then **Completed today**, plus a progress bar.
- Within a group, tasks sort by **priority** (High → Low), then by date.
- Upcoming groups: **Tomorrow**, **Next 7 days**, **Later**, **No due date**. Completed tasks are hidden there.
- Completed tasks are kept (not deleted). They currently show only on the day they were completed.
- **Subtasks:** ticking every step does **not** automatically complete the task, and completing a task does not tick its steps. You stay in control.
- **Subtasks:** steps can be ticked straight from the task list (click the ▾ arrow). Adding, renaming and removing steps happens in the Edit form and is only saved when you press Save.
- **Repeating:** a repeating task needs a due date; if none is set, it starts today.
- **Repeating:** the next copy keeps the title, notes, priority, category and steps (steps unticked).
- **Repeating:** monthly on the 31st uses the last day of shorter months, then returns to the 31st.
- **Repeating:** unticking by mistake removes the copy it created, unless you've already changed that copy.
- **Repeating:** to stop, edit the task and choose "Doesn't repeat."
- **Repeating (from when it's done):** with "Count from when it's done" ticked, the next copy is due one repeat after the day you tick it off (finished early or late); weekly ones then land on that weekday, monthly ones on that day of the month.
- **Statuses:** completing a task doesn't change its status; the next copy of a repeating task always starts as Not started.
- **Statuses:** cancelling one occurrence of a repeating task **skips just that one**: the next copy is still created (changed Dec 3 at Cameron's request). Restoring it removes that copy again if untouched. To stop a series, edit the task and choose "Doesn't repeat."
- **Statuses:** Waiting tasks that are due later stay in Upcoming with a Waiting label; only those due today or earlier go in Today's Waiting group.
- **Completed page:** "completed this week" counts the last 7 days including today, and doesn't count cancelled tasks.
- **Subtasks:** in the form, pressing Enter adds a step. A step typed but not yet added is still saved when you press Save.
- **Projects:** progress = completed tasks ÷ all tasks in the project; cancelled tasks don't count.
- **Projects:** **Add task** on a project page pre-fills that project (and no due date).
- **Projects:** a completed project hides its Add task button; it can be reopened at any time. Its tasks are not changed.
- **Projects:** the project tag is hidden on the project's own page (it would repeat on every row).
- **Projects:** the next copy of a repeating task stays in the same project.
- **Projects:** names must be unique (ignoring capital letters).
- **Planner:** dragging a task works exactly like changing its date in the form: for a repeating task, the schedule follows the new day (e.g. a monthly bill moved from the 10th to the 12th repeats on the 12th). Completed tasks and previews can't be dragged.
- **Planner:** previews follow the same rule as completing the task: an overdue repeating task previews from today onward.
- **Planner:** opens on **this month (Month view)** from the sidebar (changed in v0.20.1; it used to open on Week). Clicking a day on the Dashboard's "This week" card opens the **Week** view of that week. Month view shows up to 3 items per day, then "+N more"; click a day to see all of it below the calendar.
- **Planner:** tasks with no due date don't appear (they stay in Upcoming → No due date). The filter also offers "No project".
- **Times:** times show in 12-hour format (AM/PM); the Planner uses a short form ("7:30p"). A duration can be set without a time ("about 30 minutes, whenever").
- **Times:** because timed tasks come first on a day, an untimed Critical task now appears below timed ones (it still leads the untimed tasks and keeps its red edge).
- **Times:** planned time counts tasks with a duration; cancelled tasks don't count. Today's total covers overdue, today, waiting and completed-today tasks. Planner day totals also count repeat previews (they're coming up for real).
- **Times:** repeating copies keep the same time and duration. Older tasks simply have no time or duration (no data upgrade needed).
- **Dashboard:** "Bills & payments" lists unpaid bills from the Bills page due in the next 14 days (overdue ones included); clicking one opens the Bills page. Shows up to 6, then "+N more".
- **Dashboard:** the streak counts days in a row with at least one completed task; it isn't broken until a whole day passes with nothing done.
- **Dashboard:** "Up next" is the earliest timed task today that hasn't finished; while it's happening it shows "Now" with its time range. Waiting tasks are skipped.
- **Dashboard:** today's completed tasks stay in the Today card (dimmed) so a mis-tick can be undone there.
- **Dashboard:** clicking a day in "This week" opens the Planner on that week; the sidebar's Planner opens on this month.
- **Search:** every word you type must appear (in any order); capitals and accents are ignored, and parts of words match ("am" finds "AMEX"). Open results are sorted by due date (undated last); completed & cancelled by most recently closed.
- **Filter:** while a category filter is on, page totals (e.g. Today's progress, project progress) count only that category.
- **Categories:** new categories get the first color no other category uses. Names must be unique (ignoring capitals), up to 40 characters.
- **Categories:** when deleting, "Other" is pre-selected as the place to move tasks (if it exists).
- **Categories:** if the category you're filtering by is deleted, the filter switches off.
- **Bills:** "Due this month" = paid this month + still to pay. "Still to pay" includes overdue bills from earlier months and upcoming copies of repeating bills this month. Bills with no amount are left out of totals (the page says how many).
- **Bills:** a bill counts as paid in the month you pressed **Paid**, not the month it was due. The payment records the bill's amount at that moment.
- **Bills:** the monthly estimate converts other schedules: weekly × 52 ÷ 12, yearly ÷ 12, every 6 months ÷ 6, daily × 365.25 ÷ 12.
- **Bills:** only a bill's **latest** payment can be undone (Undo shows on that one). Undo puts the due date back to the one that payment covered.
- **Bills:** the move review list sorts ticked bills first; "Not now" hides it until the next time the app opens. After moving, it never shows again (bills can still be added by hand).
- **Bills:** editing a bill's amount, autopay or notes keeps its schedule; changing the date or repeat restarts the schedule from the new date.
- **Bills:** "Import bills" matches **unpaid** bills by name (tidied, capitals ignored); paid one-time bills are never changed. New ones are added as bills.
- **Hours view:** dragging a task from the **Anytime** strip onto the grid gives it a time; dragging a block onto the Anytime strip removes its time (its duration is kept). Moving works like editing the date: a repeating task's schedule follows the new day.
- **Hours view:** clicking an empty slot picks the half hour you clicked (e.g. 10:00 or 10:30). Press **Esc** during a drag to cancel it.
- **Hours view:** a block never runs past midnight on the grid (a 11:30 PM task of 2 hours is drawn to midnight; the task itself is unchanged).
- **Hours view:** completed tasks can be unticked from the block but not dragged (same as the Week view).
- **Hours view:** the Planner still opens on the Week view each time.
- **Habits:** a week runs Monday–Sunday; a month is the calendar month. The current period adds to the streak once its target is hit, but doesn't break it until the period is over.
- **Habits:** the history squares show the 8 periods **before** this one; dashed squares are periods before the habit existed. Future days can't be logged.
- **Habits:** typed amounts can be decimals (e.g. 2.5 miles) and can be negative to correct a mistake; a day never goes below 0. The target itself is a whole number (1–10,000).
- **Habits:** deleting asks first and removes the history; archiving keeps it (restore any time from "Show archived habits"). If a habit's category is deleted, the habit moves along with the tasks.
- **Habits:** the Dashboard's +1 always logs for **today**.
- **Routines:** a routine needs at least one step. Editing keeps today's ticks for steps that still exist. Routines not scheduled today are listed under "Not scheduled today" with their next day. History doesn't count today until it's complete, or days before the routine was created.
- **Budget:** Fixed categories (rent, insurance…) are expected to be used in full, so they never show "Near limit", only On track or Over (your spreadsheet shows "Paid in Full" for these).
- **Budget:** spending is matched to budget categories **by name** (capitals ignored), as your spreadsheet spells them. Renaming or deleting a category makes its spending show as Unbudgeted until the names match again.
- **Budget:** changing one month's plan only changes that month (and later months that have no plan of their own, since they copy it). Clearing an amount means $0 planned.
- **Budget:** the import preview shows how many transactions and which dates before anything is replaced; rows with no valid date, amount or type are skipped and counted. Transaction notes and accounts aren't kept.
- **Tests use only made-up names and amounts.** (Step 12 found that a few earlier tests used real subscription names and prices; they were replaced.)
- **Budget:** the Dashboard card lists up to 5 categories needing attention: Over first, then Unbudgeted, then Near limit.
- **Live spreadsheet:** the "last updated" time is kept per device (not synced), so each device refreshes on its own schedule. If the transactions haven't changed, nothing is saved, so sync doesn't upload for nothing.
- **Live spreadsheet:** the tab must be named exactly **Transactions**. While a spreadsheet is connected, the CSV import button is hidden (the next refresh would replace it anyway).
- **Sign-in:** one Google sign-in for both features. With a spreadsheet connected, "Turn off sync" keeps you signed in (the label drops "& sign out").
- **Completed on (added after Step 13, approved by Cameron):** a completed task's edit form shows a **Completed on** date, so a task ticked off on the wrong day can be corrected (it can't be in the future; the time of day is kept). Open tasks don't show it.
- **Sync:** the whole data file syncs at once (not each change separately). The Google sign-in lasts about an hour; it's remembered on this device for that hour (even after closing the app), then the sidebar shows "Sync paused" with a **Sign in** button. Changes made meanwhile are kept and sync after signing in. On phones a notice at the top of the page shows instead.
- **Sync:** if the device's own copy is empty (a new phone), choosing the Drive copy downloads no backup file, since there is nothing to keep.
- **Sync:** "Decide later" closes the which-copy question; sync stays paused until you choose (sidebar **Choose** button or Settings).
- **Sync:** turning sync off keeps everything on the device and in Drive. Turning it on again asks which copy to keep, like a new device.
- **Net worth chart:** one line, no shading; the latest month is labelled; month labels are skipped on narrow screens when they don't fit. Months with no net worth in the spreadsheet are left out. Built by hand with SVG (no chart software), following the chart guide: 2px line, dots with a gap ring, hairline grid, a stronger $0 line.
- **Goals:** totals and overall progress are added up from the goals table; the spreadsheet's summary boxes aren't used. A goal with nothing saved shows $0.00.
- **Debt & Savings:** totals (debt, monthly payment, interest) are added up from the debt table to the cent; the spreadsheet's summary boxes show rounded numbers. Accounts with no balance, no activity and no goal are hidden.
- **Debt & Savings:** the numbers are saved with your data (inside the budget), so they show offline and sync to your other devices. Disconnecting the spreadsheet keeps them, with a note that they aren't updating.
- **Install:** only the app's own files are kept for offline use; Google sign-in, Drive and Sheets always need the internet (sync and spreadsheet refresh catch up when you're back online). Your data was already stored on the device.
- **Install:** the app checks for a new version when it opens and whenever you come back to it.
- **Install:** the icons are drawn from the navy diamond logo by `scripts/make-icons.mjs` (rerun only if the logo changes).
- **Planner:** "Add task" pre-fills today (or the week's Monday when viewing another week); in Month view, the selected day. Each day column has its own "+".

---

## 3. Approved features

### Version 1: Tasks
| Step | Feature | Status |
|---|---|---|
| 1A | Sidebar layout (Today, Upcoming, Settings & Backup) | ✅ Built & tested |
| 1A | Opens on Today with a personal greeting and today's date (since Step 6: opens on the Dashboard) | ✅ Built & tested |
| 1A | Add / edit / complete / un-complete tasks | ✅ Built & tested |
| 1A | Delete with "Are you sure?" confirmation | ✅ Built & tested |
| 1A | Task details: title, due date, priority, category, notes | ✅ Built & tested |
| 1A | Today view: Overdue, Today, Completed today, progress bar | ✅ Built & tested |
| 1A | Upcoming view: Tomorrow / Next 7 days / Later / No due date | ✅ Built & tested |
| 1A | Auto-save in the browser | ✅ Built & tested |
| 1A | Download backup / Restore from backup | ✅ Built & tested |
| — | 11 categories matching the spreadsheet | ✅ Built & tested |
| 1B | Subtasks (checklist inside a task) | ✅ Built & tested |
| 1C | Repeating tasks (daily / weekly / monthly / yearly / custom) | ✅ Built & tested |
| 2 | Completed page (history) | ✅ Built & tested |
| 2 | Critical priority | ✅ Built & tested |
| 2 | Statuses + quick status menu + Waiting group | ✅ Built & tested |
| 3 | Projects (pages, progress, sidebar section, task tag) | ✅ Built & tested |
| 4 | Weekly & Monthly planner (drag to move, repeat previews, project filter) | ✅ Built & tested |
| 5 | Times & duration (start time, duration, time order, planned totals) | ✅ Built & tested |
| 6 | Dashboard (opens first; overview cards, stats chart) | ✅ Built & tested |
| 7 | Search + category filter | ✅ Built & tested |
| 8 | Editable categories | ✅ Built & tested |
| 9 | Habits & routines (own page + Dashboard card) | ✅ Built & tested |
| 10 | Hour-by-hour view (Planner → Hours) | ✅ Built & tested |
| 11 | Bills (amounts, Bills page, Dashboard totals, Import bills) | ✅ Built & tested |
| 12 | Budget (plan vs spent per month, Import transactions, Dashboard card) | ✅ Built & tested |
| 13 | Sync across devices (your own Google Drive, automatic, asks on conflicts) | ✅ Built & tested |
| 14 | Live Google Sheets connection for the budget (read-only, auto-refresh) | ✅ Built & tested |
| 15 | Install on your phone (home-screen icon, works offline, new-version Reload bar) | ✅ Built & tested |
| 16 | Debt & Savings page (live from the spreadsheet, two tabs, milestones, Dashboard card) | ✅ Built & tested |
| 17 | Other Financials: Net worth (chart + breakdown) and Financial Goals tabs; Dashboard net worth | ✅ Built & tested |
| 18 | Bills separate from tasks (bill form, Paid/Undo, move review list) | ✅ Built & tested |
| 19 | Phone-first layout (bottom tabs, More menu, + button, compact rows, full-screen forms) | ✅ Built & tested |
| 20 | Phone layout, second pass (foldable Dashboard cards, compact Budget & number tiles, shorter More menu) | ✅ Built & tested |
| 21 | Phone-friendly Settings (foldable cards, tap a category to edit it full screen) | ✅ Built & tested |
| 22 | Budget import buttons on a phone (one "Import & sync" menu) | ✅ Built & tested |
| 23 | Phone: Edit Home switches, Planner opens on Week, bottom-panel pop-ups, short add-task form | ✅ Built & tested |
| 24 | Investments tab (Other Financials) and Monthly Report page, live from the spreadsheet | ✅ Built & tested |
| 25 | Phone fixes: More slides up, search in the top bar, forms open without the keyboard | ✅ Built & tested |
| 26 | Money tabs from the spreadsheet: Accounts with card rewards, Budget Year view, Report Year view, Money insights (wish list 1–5) | ✅ Built & tested |
| 27 | Desktop redesign, step 1: light page, dark sidebar, top search bar, Dashboard cards with mini charts | ✅ Built & tested |
| 28 | Desktop redesign: Budget page (side cards, compact table rows) | ✅ Built & tested |
| 29 | Desktop redesign: Bills page (This month and Next 6 months cards, "in X days", compact rows) | ✅ Built & tested |
| 30 | Desktop redesign: Planner page (summary line, day panel beside the month, joined calendar, Hours fixes) | ✅ Built & tested |
| 31 | Desktop redesign: Today page (Progress and Your day cards, compact rows) | ✅ Built & tested |
| 32 | Desktop redesign: Upcoming page (split by day, At a glance and Next 14 days cards) | ✅ Built & tested |
| 33 | Desktop redesign: Completed page (This week and Last 14 days cards, compact rows) | ✅ Built & tested |
| 34 | Desktop redesign: project pages (Progress and Target date cards) and Search results (compact rows) | ✅ Built & tested |
| 35 | Desktop redesign: Habits & Routines (habit grid, routines column) | ✅ Built & tested |
| 36 | Desktop redesign: Other Financials and Monthly Report (full width, cards 3 across, report tables 2 across) | ✅ Built & tested |
| 37 | Desktop redesign: Settings & Backup (two columns); the desktop redesign is finished | ✅ Built & tested |
| 38 | Desktop back to dark navy (same colours as the phone), keeping the new layouts | ✅ Built & tested |
| 39 | Finished tasks show "Due" and the date instead of "N days overdue" | ✅ Built & tested |
| 40 | Subscription History in Bills (wish list 17): subscriptions on bills, automatic price history, past subscriptions, side card, import | ✅ Built & tested |
| 41 | Important Dates (wish list 6): own page, countdowns and reminders, on Today, the Dashboard and the Planner, import | ✅ Built & tested |
| 42 | Chores (wish list 7): a Daily chores routine and repeating Household tasks, with a new "repeat from when it's done" choice, import | ✅ Built & tested |
| 43 | Health Log (wish list 8) with Workout Routine (wish list 19, built in but switched off): own page, charts, Dashboard card, plan import | ✅ Built & tested |
| 44 | Travel & Bucket List (wish list 15) with trip budgets (wish list 16): own page with Trips, Bucket list and Places tabs, Next trip card, import | ✅ Built & tested |
| 45 | Transactions list (future idea 23): a Transactions tab on the Budget page with account and notes, search and filters, click a category to see its transactions | ✅ Built & tested |
| 46 | Customisable desktop Dashboard (future idea 22): Edit Dashboard to drag, move with arrows, resize (S/M/L) and hide tiles; Reset; synced | ✅ Built & tested |
| 47 | Dashboard tile heights: drag the bottom edge (or − / +), Fit, scroll inside, Line up rows switch | ✅ Built & tested |
| 48 | Navy & gold look (Settings → Look, with Dark navy kept), serif titles and big numbers, phone and computer | ✅ Built & tested |
| 49 | Statement-style computer Dashboard: 4-column tiles, headline cards (Net worth, Income, Spending, Bills to pay), Profit & loss, Where it went, the Adviser's note (its own tile, 0.51.1), Goals; older tiles start hidden | ✅ Built & tested |
| 50 | Computer Dashboard: Bills this month table (status labels, Still to pay this month), Statement (opening net worth → income → spending → other changes → net worth today), Today's agenda; Goals full width | ✅ Built & tested |
| 51 | One-screen computer Dashboard matching the chosen design: header row with month picker, greeting, search and initial; fit-to-window with no scrolling; Adviser's note above Goals; Bills to pay, Statement, agenda of the week ahead; sidebar grouped Money / Planner / Life with + New | ✅ Built & tested |
| 52 | Computer Budget page like envelope design A: header with month picker and Year / All transactions / Edit plan links, hero with daily allowance and pace chart, everyday envelopes, Bills & fixed costs with linked bills, + chips to plan, Envelopes / Calendar switch, spending by day with a Worth knowing note; bills can be linked to a budget category | ✅ Built & tested |
| 53 | Dashboard cards fill their height: taller Profit & loss chart, bigger Where it went ring, Statement rows spread to the bottom, up to 5 goals with a target-date and status line | ✅ Built & tested |
| 54 | Financial Calendar page (under Money): month view with spending, bills, paydays, important dates and your Google calendars (read-only); the Budget page's calendar switch is replaced by a link | ✅ Built & tested |
| 55 | Budget Year view redesign (design A): kept-this-year hero with a running total, month tiles that open each month, Where it went with the change from last year, Where the money came from | ✅ Built & tested |
| 56 | Bills page redesign (design 10 + design 2's table): Overview tiles (Next up, this month, how they're paid, this month's bills, next 6 months, subscriptions), All bills table with filters, search and ticks, Subscriptions and History views | ✅ Built & tested |
| 57 | Next: ideas discussed but not approved: a phone version of the new Dashboard and Budget page | ⏳ Discuss first |

---

## 4. Project structure (where things live)

```
premium-planner/
├── PROJECT.md              ← this document
├── README.md               ← short intro + commands
├── index.html              ← the single web page the app runs inside
├── scripts/make-icons.mjs  ← draws the home-screen icons from the logo
├── package.json            ← list of building blocks the app uses
├── vite.config.js          ← build settings (also builds the offline helper sw.js)
├── .github/workflows/
│   └── deploy.yml          ← automatic test + publish on every save
├── public/
│   ├── favicon.svg         ← browser tab icon
│   ├── manifest.webmanifest ← tells phones the app's name (Planner), icon and colors
│   └── icons/              ← home-screen icons
├── tests/e2e.mjs           ← browser click-through test (202 checks, including two pretend devices sharing a pretend Google Drive, a pretend Google Sheets, and opening with no internet)
└── src/
    ├── main.jsx            ← starting point
    ├── service-worker.js   ← the offline helper (keeps the app's files so it opens with no internet)
    ├── App.jsx             ← puts the sidebar, screens and pop-ups together
    ├── index.css           ← the whole design system (colors, spacing, layout); the Navy & gold look is the block at the end
    ├── components/         ← visual pieces
    │   ├── Sidebar.jsx     ← left navigation (pages + Projects) and the search box (in the top bar on a computer)
    │   ├── Views.jsx       ← Today, Upcoming, Completed, Settings & Backup screens
    │   ├── TaskItem.jsx    ← one task row + a section of tasks
    │   ├── TaskForm.jsx    ← add / edit pop-up
    │   ├── Planner.jsx     ← Planner page: Week and Month views, drag to move
    │   ├── HoursGrid.jsx   ← Planner's Hours view: time grid, drag to move / resize, click to add
    │   ├── Projects.jsx    ← project page + new/edit project pop-up
    │   ├── StatusMenu.jsx  ← quick status pop-up menu on a task
    │   ├── Subtasks.jsx    ← subtask editor (in the form) + tick-off list
    │   ├── Modal.jsx       ← pop-up window + "Are you sure?" dialog
    │   ├── CategorySettings.jsx ← Categories section in Settings (+ the phone's full-screen category form)
    │   ├── SettingsCard.jsx ← a Settings card that folds on a phone
    │   ├── Filters.jsx     ← the shared category filter + "Showing" chip
    │   ├── Search.jsx      ← Search results page (search box is in Sidebar.jsx)
    │   ├── TabBar.jsx      ← phone only: bottom tabs and the slim top bar
    │   ├── Bills.jsx       ← Bills page, bill form, "move your bills" review list, "Import bills" preview, Subscriptions and Past subscriptions, price history
    │   ├── DeskDashboard.jsx ← the one-screen computer Dashboard (Step 51): header row, month picker, the fixed grid, shrink-to-fit
    │   ├── Transactions.jsx ← the Transactions tab on the Budget page (search, filters, table on a computer, compact rows on a phone)
    │   ├── Travel.jsx      ← Travel page (Trips, Bucket list, Places tabs), trip and goal forms, Next trip card, "Import travel" preview
    │   ├── Health.jsx      ← Health page, log form, sleep and weight charts, Last 7 days card, Today's workout, the Workout routine card in Settings (edit plan, import)
    │   ├── ImportantDates.jsx ← Important Dates page, date form, Next up card, the strip on Today, "Import important dates" preview
    │   ├── Budget.jsx      ← Budget page, import pop-ups, Dashboard budget summary
    │   ├── Sync.jsx        ← sync status line, Settings card, phone notice, "which copy?" pop-up
    │   ├── Finance.jsx     ← Other Financials page (Net worth, Debt, Savings, Goals, Investments tabs) + its Dashboard card
    │   ├── Report.jsx      ← Monthly Report page (the spreadsheet's Monthly Reports tab as cards) and its Year view
    │   ├── NetWorthChart.jsx ← the net worth line chart (hover, keyboard, table view)
    │   ├── DashMoney.jsx   ← computer Dashboard money cards: Cash flow, Spending, Income vs spending, Accounts
    │   ├── DashHeadline.jsx ← computer Dashboard cards (Steps 49–51): headline numbers, Profit & loss, Where it went, the Adviser's note, Goals, Bills to pay, Statement, Today's agenda
    │   ├── UpcomingSide.jsx ← computer Upcoming page's side cards: At a glance, Next 14 days chart
    │   ├── TodaySide.jsx  ← computer Today page's side cards: Progress, Your day timeline
    │   ├── BudgetDesk.jsx  ← the computer Budget page (Step 52): hero, envelopes, Bills & fixed costs, + chips, spending by day, a link to the Financial Calendar
    │   ├── FinancialCalendar.jsx ← the Financial Calendar page (Step 54): month grid, calendar tick boxes, Google connect / API-off notes, the day pop-up and the phone's day list
    │   ├── BudgetYear.jsx  ← Budget's Year view (Step 55): kept-this-year hero with a running total chart, month tiles, Where it went, Where the money came from
    │   ├── Install.jsx     ← "Install on this device" card + "new version is ready" bar
    │   ├── Habits.jsx      ← Habits & Routines page, habit/routine forms, Dashboard summary card
    │   ├── Dashboard.jsx   ← the Dashboard (opening page) and its cards + chart
    │   └── Icons.jsx       ← small icons
    ├── hooks/
    │   ├── usePlannerData.js ← the app's memory; auto-saves every change
    │   ├── useSync.js      ← keeps this device and your Google Drive copy in step
    │   ├── useGoogleAuth.js ← the one Google sign-in shared by sync and the spreadsheet
    │   ├── useGoogleCalendar.js ← reads your Google calendars and a month's events, kept in memory while the app is open (this month read as the app opens, neighbouring months after), 10-minute refresh
    │   ├── useSheets.js    ← reads the spreadsheet's Transactions tab (auto + Refresh now)
    │   ├── useAppInstall.js ← gives screens the install / new-version state
    │   ├── useCategories.js ← gives every screen your category list
    │   ├── useFolds.js     ← phone only: which cards are folded (Settings) or hidden (Home); a section added later starts hidden
    │   ├── settingsFolds.js ← which Settings cards start folded
    │   ├── useNow.js       ← keeps "today" correct (rolls over at midnight)
    │   └── useSubtaskDraft.js ← holds subtask edits until you press Save
    └── lib/                ← rules (no visuals)
        ├── constants.js    ← priorities & statuses
        ├── categories.js   ← category rules (starting 11, add/edit/reorder/delete)
        ├── categories.test.js ← tests for categories & the version 3 upgrade (12 checks)
        ├── bills.js        ← bill rules (Paid/Undo, month totals, this month's bills with a status each, coming up, recurring, paid history, moving from tasks, import, next 6 months, "in X days", subscriptions and price history)
        ├── dashLayout.js   ← old Edit Dashboard layout rules (Steps 46–50; still used to tidy saved layouts, no longer shown) (starting layout, placing tiles in rows, move, nudge, resize, heights, Line up rows, hide/show)
        ├── dashLayout.test.js ← tests for the Dashboard layout (9 checks)
        ├── look.test.js    ← tests for the Look setting (4 checks)
        ├── travel.js       ← travel rules (trip budgets and costs, excursion discounts, countdown, next trip, bucket list totals, states and countries counts, import)
        ├── travel.test.js  ← tests for trips, the bucket list, places and the travel import (9 checks)
        ├── health.js       ← health log rules (one log per day, sleep hours, pace, last 7 days, chart series) and the workout routine (on/off, weekday plans, import)
        ├── health.test.js  ← tests for the health log and workout routine (11 checks)
        ├── chores.js       ← reading a chores import file and working out what it adds (routine steps, repeating tasks)
        ├── chores.test.js  ← tests for the chores import (3 checks)
        ├── importantDates.js ← important date rules (countdown, reminders, Done/Undo, yearly, Planner days, import)
        ├── bills.test.js   ← tests for bills & money (12 checks)
        ├── billsOverview.js ← numbers for the Bills page (Step 56): Next up, autopay vs by hand, the All bills table with filters and search, subscription price rises
        ├── billsOverview.test.js ← tests for them (6 checks)
        ├── money.js        ← reading and showing dollar amounts
        ├── budget.js       ← budget rules (plans, month totals, statuses, CSV + plan import)
        ├── budgetYear.js   ← numbers for the Budget Year view (what was kept, each month, best/worst month, last year, categories, income sources)
        ├── budgetYear.test.js ← tests for them (6 checks)
        ├── budgetDesk.js   ← numbers for the computer Budget page (left to spend, a day's allowance, envelopes, fixed costs and linked bills, pace, calendar, Worth knowing)
        ├── budget.test.js  ← tests for the budget & the version 5 upgrade (16 checks)
        ├── sync.js         ← sync rules (fingerprint, upload / download / ask, status text)
        ├── sync.test.js    ← tests for sync (6 checks)
        ├── googleApi.js    ← Google sign-in (Drive, Sheets and Calendar read-only permissions) and calling Google
        ├── googleCalendar.js ← reading Google Calendar: your calendars, a month's events, which days they fall on
        ├── googleCalendar.test.js ← tests for it (7 checks)
        ├── googleApi.test.js ← tests for the sign-in (2 checks)
        ├── drive.js        ← reading/writing the sync file in Drive
        ├── sheets.js       ← reading tabs from Google Sheets (Transactions and the four Other Financials tabs)
        ├── download.js     ← saves a file to your Downloads folder
        ├── finance.js      ← reads the Net Worth, Debt Payoff, Savings and Financial Goals tabs
        ├── moneyTabs.js    ← reads Account Balances, Financial Overview, Income/Expense Tracker, Annual Financial Summary and Main Dashboard insights
        ├── moneyTabs.test.js ← tests for reading those tabs (11 checks)
        ├── dashMoney.js    ← numbers for those cards (biggest spending categories, recent months, net worth change, goal progress, the day's adviser's note, the Statement)
        ├── dashMoney.test.js ← tests for them (7 checks)
        ├── chart.js        ← small helpers shared by the charts (round-number side labels)
        ├── finance.test.js ← tests for reading those tabs (10 checks)
        ├── appInstall.js   ← starts the offline helper, spots new versions, the Install button
        ├── habits.js       ← habit rules (targets, periods, progress, streaks, history)
        ├── routines.js     ← routine rules (schedules, daily ticks, history)
        ├── habits.test.js  ← tests for habits, routines & the version 4 upgrade (18 checks)
        ├── dates.js        ← date helpers
        ├── tasks.js        ← sorting, grouping & completing rules
        ├── dashboard.js    ← numbers behind the Dashboard cards (up next, streak, today's agenda…)
        ├── dashboard.test.js ← tests for the Dashboard (10 checks)
        ├── planner.js      ← week/month dates, repeat previews, moving tasks
        ├── planner.test.js ← tests for the planner (13 checks)
        ├── upcoming.js     ← Upcoming on a computer: split by day, Next 14 days, At a glance
        ├── timegrid.js     ← Hours view rules (block positions, side-by-side layout, moving & resizing), Today's Your day list
        ├── timegrid.test.js ← tests for the Hours view (9 checks)
        ├── projects.js     ← project rules + the one-time upgrade that added projects
        ├── projects.test.js ← tests for projects & the upgrade (13 checks)
        ├── repeat.js       ← repeating-task date rules (including "from when it's done")
        ├── repeat.test.js  ← automatic tests for repeats (18 checks)
        ├── status.test.js  ← tests for Critical, statuses, history (13 checks)
        ├── time.js         ← time & duration formatting, ordering, planned totals
        ├── time.test.js    ← tests for times & durations (9 checks)
        ├── search.js       ← search matching + category filter rules
        ├── search.test.js  ← tests for search & filter (6 checks)
        ├── storage.js      ← saving, loading, backups, the Look setting
        └── tasks.test.js   ← automatic tests for tasks (20 checks)
```

### How a task is stored
Each task is saved as a small record like this:

```json
{
  "id": "unique-id",
  "title": "Run 2 miles",
  "notes": "Track pace",
  "dueDate": "2026-12-02",
  "priority": "high",
  "category": "air-force",
  "projectId": "proj-air-force",
  "time": "07:00",
  "duration": 45,
  "status": "not-started",
  "cancelledAt": null,
  "completed": false,
  "completedAt": null,
  "createdAt": "2026-12-02T14:00:00.000Z",
  "updatedAt": "2026-12-02T14:00:00.000Z",
  "subtasks": [{ "id": "…", "title": "Stretch", "done": true }],
  "repeat": { "unit": "month", "interval": 1, "anchorDay": 10 },
  "nextTaskId": null
}
```
`repeat` is `null` for one-off tasks. `nextTaskId` remembers the copy created when a repeating task was completed (so unticking can undo it). `projectId` is `null` for "No project". `time` (24-hour "HH:MM") and `duration` (minutes) are `null` when not set. Older tasks may still carry `amount` and `autopay` from before Step 18; they're only used when moving bills out of tasks.

### How a project is stored
```json
{
  "id": "proj-air-force",
  "name": "Air Force Preparation",
  "color": "#7db8ff",
  "description": "",
  "targetDate": null,
  "completed": false,
  "completedAt": null,
  "createdAt": "…",
  "updatedAt": "…"
}
```

### How a habit and a routine are stored
```json
{ "id": "habit-…", "name": "Run", "target": 3, "unit": "", "period": "week",
  "category": "health", "archived": false, "createdAt": "…",
  "log": { "2026-12-01": 1, "2026-12-03": 2 } }

{ "id": "routine-…", "name": "Morning routine", "timeOfDay": "morning",
  "days": [0, 1, 2, 3, 4, 5, 6], "steps": [{ "id": "step-…", "title": "Make bed" }],
  "createdAt": "…", "checks": { "2026-12-03": ["step-…"] } }
```
A habit's `log` holds how much was done each day; periods add the days up. A routine's `days` uses Monday = 0 … Sunday = 6, and `checks` lists the steps ticked on each day.

### How a bill is stored
```json
{ "id": "…", "name": "Phone", "amount": 40, "dueDate": "2026-12-09",
  "repeat": { "unit": "month", "interval": 1, "anchorDay": 9 }, "autopay": true, "notes": "",
  "done": false, "payments": [{ "id": "…", "paidOn": "2026-11-09", "dueDate": "2026-11-09", "amount": 40 }],
  "subscription": null, "createdAt": "…", "updatedAt": "…" }
```
An important date (Step 41) is stored as `{ "id": "…", "title": "Lease ends", "date": "2027-01-14", "category": "Deadline", "remindDays": 30, "yearly": false, "notes": "", "done": false, "doneOn": null, "prevDate": null, "createdAt": "…", "updatedAt": "…" }`. `date` is null for one that needs a date; `prevDate` lets Undo move a yearly one back.
A subscription (Step 40) has `"subscription": { "category": "Music", "account": "Test Card", "started": "Jan 2025", "endedOn": null, "prices": [{ "id": "…", "date": "2026-09-10", "amount": 12.5, "note": "Price changed", "from": 11 }] }`. `prices` holds only price points that aren't payments (imported ones and amount changes); the price history adds the payments when it's shown, so Undo also takes a payment out of the history.
`dueDate` is the next day it's due. `done` is only used for one-time bills that are paid. `settings.billsMoved` remembers that the move from tasks was done.

### How the budget is stored
```json
"budget": {
  "categories": [{ "id": "groceries", "name": "Groceries", "group": "variable" }],
  "plans": { "2026-12": { "gas": 100, "storage": 144 } },
  "transactions": [{ "date": "2026-12-02", "description": "…", "category": "Storage", "type": "bill", "amount": -144 }],
  "importedAt": "…" }
```
Amounts in `transactions` follow the spreadsheet: money out is negative. `type` is income, expense, bill or transfer.

All data carries a `version` number so future upgrades can convert old data safely. **Version 8** (Step 41) added the `dates` list (important dates); older data starts with none (an untouched copy is kept, `premium-planner:copy-before-upgrade-v7`). **Version 7** (Step 40) added optional `subscription` details to bills; older bills simply aren't subscriptions, so nothing needs converting (an untouched copy is still kept, `premium-planner:copy-before-upgrade-v6`). **Version 6** (Step 18) added `bills` and `settings.billsMoved`; older data starts with no bills (the Bills page then offers to move Finance tasks over), with an untouched copy kept (`premium-planner:copy-before-upgrade-v5`). **Version 5** (Step 12) added `budget`; older data starts with the 19 default budget categories and no plans or transactions, with an untouched copy kept (`premium-planner:copy-before-upgrade-v4`). **Version 4** (Step 9) added `habits` and `routines` lists; older data starts with empty lists, with an untouched copy kept (`premium-planner:copy-before-upgrade-v3`). **Version 3** (Step 8) added `categories` (list of `{ id, label, color }`) and `settings.defaultCategory`; older data gets the original 11 automatically, with an untouched copy kept (`premium-planner:copy-before-upgrade-v2`). **Version 2** (Step 3) added projects. When the app first opens data saved as version 1, it upgrades it automatically: it adds the two starter projects, moves tasks imported from the spreadsheet's finance list (category Finance, notes containing "From spreadsheet:") into Personal Finances, and first stores an untouched copy of the old data in the browser (`premium-planner:copy-before-upgrade-v1`).

---

## 5. Safety protections

- **Version history:** every change to the code is saved in GitHub and can be rolled back.
- **Tests before publishing:** the app is only published if the automatic tests pass. Otherwise the last working version stays online.
- **Your data is never silently thrown away:** if saved data is ever damaged, the app keeps a copy aside and shows a warning.
- **Backups:** Download / Restore in Settings. Restoring asks for confirmation first, and invalid files are rejected without changing anything.
- **The original spreadsheet is never modified.**

---

## 6. Completed development stages

| Stage | Date | Summary |
|---|---|---|
| 1 Discovery | Dec 2, 2026 | Reviewed vision; reviewed the Premium Planner spreadsheet (read-only) |
| 2 Planning | Dec 2, 2026 | Version 1 plan approved (decisions D1–D11) |
| 3 Initial app (Step 1A) | Dec 2, 2026 | Tasks with Today/Upcoming, backup, dark navy design |
| 4 Testing (Step 1A) | Dec 2, 2026 | 14 logic tests + 21 browser click-through tests, all passing |
| Step 1B + categories | Dec 2, 2026 | Subtasks and 11 categories; 18 logic tests + 26 browser tests, all passing |
| Step 1C | Dec 2, 2026 | Repeating tasks; 36 logic tests + 34 browser tests, all passing. Import file v2 (bills as repeating tasks) verified in the app |
| Step 2 | Dec 3, 2026 | Completed page, Critical priority, statuses; 45 logic tests + 44 browser tests, all passing |
| Step 3 | Dec 3, 2026 | Projects (data version 2 with automatic upgrade); 62 logic tests + 54 browser tests, all passing |
| Step 4 | Dec 3, 2026 | Weekly & Monthly planner; 75 logic tests + 66 browser tests, all passing |
| Step 5 | Dec 3, 2026 | Times & duration; 84 logic tests + 73 browser tests, all passing. Also fixed a style clash from Step 4 that put an extra box around the Priority buttons |
| Step 6 | Dec 3, 2026 | Dashboard; 93 logic tests + 81 browser tests, all passing |
| Step 7 | Dec 3, 2026 | Search + category filter; 99 logic tests + 90 browser tests, all passing |
| Step 8 | Dec 3, 2026 | Editable categories (data version 3 with automatic upgrade); 111 logic tests + 99 browser tests, all passing |
| Step 9 | Dec 3, 2026 | Habits & routines page + Dashboard card (data version 4 with automatic upgrade); 129 logic tests + 111 browser tests, all passing |
| Step 10 | Dec 3, 2026 | Planner Hours view (time grid, drag to move/resize, click to add, phone single-day); 138 logic tests + 121 browser tests, all passing |
| Step 11 | Dec 3, 2026 | Bills (amount + autopay, Bills page, Dashboard totals, Import bills); 148 logic tests + 129 browser tests, all passing. Private bills import file made from the spreadsheet's Bills and Subscriptions tab (11 bills; kept out of the repo) |
| Step 12 | Dec 3, 2026 | Budget page, Import transactions (CSV) and Import plan, Dashboard Budget card (data version 5 with automatic upgrade); 161 logic tests + 137 browser tests, all passing. Private 2026 plan file made from the spreadsheet's Monthly Budget tab (kept out of the repo) |
| Step 13 | Dec 3, 2026 | Sync across devices through your own Google Drive (Google Cloud project set up by Cameron); 168 logic tests + 144 browser tests, all passing. Tested with a pretend Google; **real sign-in still to be tried by Cameron** |
| Fix: Completed on | Dec 3, 2026 | Completed tasks can have their completion day corrected in the edit form; 170 logic tests + 145 browser tests, all passing |
| Step 14 | Dec 3, 2026 | Live budget from the spreadsheet (read-only, auto-refresh, Refresh now, Disconnect), one shared Google sign-in; 174 logic tests + 150 browser tests, all passing. Tested with a pretend Google; real connection confirmed working by Cameron |
| Step 15 | Dec 3, 2026 | Install on your phone: home-screen icon "Planner", works offline, new-version Reload bar, Install card in Settings; 174 logic tests + 155 browser tests, all passing. Installed on Cameron's Android phone and confirmed working |
| Step 16 | Dec 4, 2026 | Debt & Savings page read live from the spreadsheet (Debt / Savings tabs, payoff milestones, goal progress, Dashboard card); 180 logic tests + 162 browser tests, all passing. Tested with made-up data; **real tabs to be checked by Cameron** |
| Step 17 | Dec 4, 2026 | Other Financials: Net worth tab (chart, breakdown) and Goals tab read live from the spreadsheet; Dashboard shows net worth; 184 logic tests + 165 browser tests, all passing. Tested with made-up data; **real tabs to be checked by Cameron** |
| Step 18 | Dec 4, 2026 | Bills separate from tasks: own list, bill form, Paid/Undo, one-time move review list (with a safety copy), Dashboard card reads bills, Finance is a normal category; 189 logic tests + 167 browser tests, all passing (made-up data only) |
| v0.20.1 | Dec 4, 2026 | The Planner opens on the Month view from the sidebar (the Dashboard's day links still open Week); 167 browser tests passing |
| v0.20.2 | Dec 4, 2026 | **Fix: blank screen after an update.** The offline helper could save the old page together with the new version (the browser reused its 10-minute copy of the page), so about 10 minutes after an update the app opened to a blank screen. It now always downloads fresh files, and a broken saved copy is detected and repaired automatically the next time the app opens. Tested by reproducing the blank screen, then the repair, with a test server that sends GitHub's cache settings |
| Step 19 | Dec 4, 2026 | Phone-first layout: bottom tabs + More menu, top bar with search, round + button, compact task rows, full-screen forms; desktop unchanged; 189 logic tests + 174 browser tests (7 new phone checks), all passing |
| Step 20 | Dec 4, 2026 | Phone layout, second pass: foldable Dashboard cards (Dashboard about 30% shorter), number tiles side by side, Budget table fits a phone with status colors, More menu without the tabbed pages; 189 logic tests + 176 browser tests, all passing |
| v0.22.1 | Dec 4, 2026 | Desktop Dashboard rebalanced: Your stats moved under Today in the left column, removing the empty space under Today (new browser check) |
| Step 21 | Dec 4, 2026 | Phone-friendly Settings: cards fold (page went from about 3 phone screens to 1), category rows open a full-screen edit form (rename, colour, move, delete); 2 new browser checks, 179 in all |
| Step 22 | Dec 4, 2026 | Budget on a phone: the import/sync buttons moved behind one "Import & sync" button with a full-screen list of actions; 1 new browser check, 180 in all |
| Step 23 | Dec 4, 2026 | Phone: Home sections hidden/shown with Edit Home switches; Planner opens on Week; pop-ups slide up from the bottom (swipe down to close); short add-task form with More options; phone checks rewritten, 180 in all |
| Step 24 | Dec 4, 2026 | Investments tab in Other Financials (accounts, holdings, Dashboard line) and a Monthly Report page, both read live from the spreadsheet; phone tabs fit; 9 new logic tests (198), 2 new browser checks plus additions (182) |
| Step 25 | Dec 5, 2026 | Phone fixes: More is a bottom panel, search in the top bar, forms open without the keyboard; phone checks rewritten, 182 in all |
| Step 26 | Dec 5, 2026 | Money tabs: Accounts tab with card rewards and card of the month, Budget Month / Year switch with an income vs spending chart, Monthly Report Year view, Dashboard Money insights card; 11 new logic tests (209), 3 new browser checks plus additions (185) |
| Step 27 | Dec 5, 2026 | Desktop redesign step 1 (QuickBooks style): light page, dark sidebar, search in a top bar, Dashboard as three columns of cards with Cash flow, Spending, Income vs spending and Accounts; phone unchanged; 2 new logic tests (211), desktop browser checks rewritten (185) |
| Step 28 | Dec 5, 2026 | Desktop redesign: Budget page with tables on the left and Month summary, Needs attention and Biggest spending cards on the right (above the tables on smaller screens), compact rows; phone unchanged; Budget browser checks extended (185) |
| Step 29 | Dec 5, 2026 | Desktop redesign: Bills page with the lists on the left and This month and Next 6 months cards on the right (above the lists on smaller screens), "in X days" on each bill, compact rows; phone unchanged; 213 logic checks, 186 browser checks |
| Step 30 | Dec 5, 2026 | Desktop redesign: Planner page with a summary line, the chosen day beside the month calendar (below it on smaller screens), one joined calendar in Month and Week, Hours view fixes (Anytime label, top hour label, readable 15-minute tasks); phone unchanged; 215 logic checks, 188 browser checks |
| Step 31 | Dec 5, 2026 | Desktop redesign: Today page with the lists on the left (compact rows) and Progress and Your day cards on the right (above the lists on smaller screens); phone unchanged; 217 logic checks, 189 browser checks |
| Step 32 | Dec 5, 2026 | Desktop redesign: Upcoming page with the lists split by day (compact rows) and At a glance and Next 14 days cards on the right (above the lists on smaller screens); clicking a day opens the Planner; phone unchanged; 220 logic checks, 190 browser checks |
| Step 33 | Dec 5, 2026 | Desktop redesign: Completed page with compact rows and This week and Last 14 days cards; phone unchanged; 220 logic checks, 191 browser checks |
| Step 34 | Dec 5, 2026 | Desktop redesign: project pages with compact rows and Progress and Target date cards; Search results with compact rows; phone unchanged; 220 logic checks, 191 browser checks |
| Step 35 | Dec 5, 2026 | Desktop redesign: Habits & Routines with habit cards 2 across and today's routines in a column beside them (below on smaller screens); phone unchanged; 220 logic checks, 192 browser checks |
| Step 36 | Dec 5, 2026 | Desktop redesign: Other Financials and Monthly Report use the full width (cards 3 across, short report tables 2 across); phone unchanged; 220 logic checks, 192 browser checks |
| Step 37 | Dec 5, 2026 | Desktop redesign: Settings & Backup in two columns (Categories left, the rest right); the desktop redesign is finished; phone unchanged; 220 logic checks, 192 browser checks |
| Step 38 | Dec 5, 2026 | Desktop back to dark navy like the phone, keeping every new layout; phone unchanged; 220 logic checks, 192 browser checks |
| Step 39 | Dec 5, 2026 | Finished (done or cancelled) tasks show "Due" and the date instead of "N days overdue", on phone and computer; 221 logic checks, 193 browser checks |
| Step 40 | Dec 5, 2026 | Subscription History in Bills: subscriptions on bills with automatic price history, Subscriptions and Past subscriptions lists, Subscriptions side card, import with past prices; data version 7; private import file made from the Subscription History spreadsheet (12 subscriptions, 20 prices; kept out of the repo); 231 logic checks, 197 browser checks |
| Step 41 | Dec 5, 2026 | Important Dates page with countdowns and reminders, shown on Today, the Dashboard and the Planner, plus Import important dates; data version 8; private import file from the Life OS Important Dates tab (3 dates; kept out of the repo); 240 logic checks, 202 browser checks |
| Step 42 | Dec 5, 2026 | Chores: a "Count from when it's done" repeat choice and Settings → Import chores (a routine's new steps and repeating tasks, preview first, nothing added twice); private import file from the Life OS Chores tab (3 daily chores as a "Daily chores" routine, 7 weekly and monthly chores as Household tasks; kept out of the repo); 246 logic checks, 204 browser checks |
| Step 43 | Dec 6, 2026 | Health page (log sleep, energy, weight and exercise; sleep and weight charts; Last 7 days card), Dashboard Health card, Workout Routine built in but switched off (Settings switch, edit plan, import); data version 9; private import file from the Workout Routine doc (7 days; kept out of the repo); a Planner browser test made safe on Sundays at the start of a month; 257 logic checks, 208 browser checks |
| Step 44 | Dec 6, 2026 | Travel page (Trips with budgets, cost lines and excursions like the Trip Costs sheets; Bucket list; Places visited counts), Next trip card on the Dashboard, travel import; data version 10; private import file from the Travel Log, Bucket List and two Trip Costs sheets (2 trips, 21 goals, 8 states, 6 countries; kept out of the repo); 266 logic checks, 213 browser checks |
| Step 45 | Dec 6, 2026 | Transactions tab on the Budget page (month list with account and notes, search, category/account/type filters, click a category to see its transactions; view only); data version 11; 269 logic checks, 214 browser checks |
| Step 46 | Dec 6, 2026 | Customisable desktop Dashboard: tiles in a 3-column grid; Edit Dashboard to drag, move with arrows, resize (Small/Medium/Large) and hide tiles, Hidden tiles, Reset; layout saved with the data (version 12); phone unchanged; 276 logic checks, 215 browser checks |
| Step 47 | Dec 6, 2026 | Dashboard tile heights: drag a tile's bottom edge or use − / + / Fit; content scrolls inside a short tile; Line up rows switch; data version 13; 277 logic checks, 215 browser checks |
| Step 48 | Dec 7, 2026 | Navy & gold look (new default) with a Settings → Look switch back to Dark navy; serif page titles, card titles and big numbers; phone and computer; 281 logic checks, 216 browser checks |
| Step 49 | Dec 7, 2026 | Statement-style computer Dashboard in 4 columns: headline cards, Profit & loss, Where it went, Goals with the adviser's note; older tiles start hidden; 286 logic checks, 216 browser checks |
| Step 49 fix | Dec 7, 2026 | The Adviser's note is its own tile (row 2, beside Where it went); Goals moves to row 3 beside Bills & payments and Today; 286 logic checks, 216 browser checks |
| Step 50 | Dec 7, 2026 | Computer Dashboard: Bills this month table with statuses and Still to pay this month, the Statement, Today's agenda; Goals full width; layout replaced once more; 290 logic checks, 216 browser checks |
| Step 51 | Dec 7, 2026 | One-screen computer Dashboard like the chosen design (header row, month picker, shrink-to-fit, note above Goals, Bills to pay / Statement / agenda); sidebar grouped Money / Planner / Life with + New; Edit Dashboard removed on the computer; 293 logic checks, 216 browser checks |
| Step 52 | Dec 7, 2026 | Computer Budget page redesigned like envelope design A (header with month picker and links, hero with daily allowance and pace chart, envelopes, Bills & fixed costs, + chips, Envelopes / Calendar switch, spending by day, Worth knowing); bills can be linked to a budget category (data v14); 302 logic checks, 217 browser checks |
| Step 53 | Dec 8, 2026 | Dashboard cards fill their height (Profit & loss chart, Where it went ring, Statement rows, up to 5 goals with a target-date and status line); 303 logic checks, 217 browser checks |
| Step 53.1 | Dec 8, 2026 | Dashboard: Goals' All opens the Goals tab; the Statement's month opens Net worth; 303 logic checks, 217 browser checks |
| Step 54 | Dec 8, 2026 | Financial Calendar page under Money (month view; spending, bills, paydays, important dates and Google calendars, read-only); Budget's calendar switch replaced by a link; 310 logic checks, 218 browser checks |
| Step 54.1 | Dec 8, 2026 | Financial Calendar: a long calendar name (like an email address) is cut with "…" inside the Calendars box, with the full name on hover; 310 logic checks, 218 browser checks |
| Step 54.2 | Dec 8, 2026 | Financial Calendar opens without waiting: events are kept in memory while the app is open, this month is read in the background when the app opens, and the months either side after a month shows; 310 logic checks, 218 browser checks |
| Step 54.3 | Dec 8, 2026 | Budget (computer): the header's All transactions link removed (the All link by This month's spending does the same); Edit plan's three side cards removed, tables full width; 310 logic checks, 218 browser checks |
| Step 55 | Dec 8, 2026 | Budget Year view redesigned (design A + C's income sources): kept-this-year hero with a running total, a tile per month that opens it, Where it went with the change from last year, Where the money came from; 316 logic checks, 218 browser checks |
| Step 56 | Dec 8, 2026 | Bills page redesigned (design 10 "One screen" + design 2's table as All bills): Overview tiles, All bills table with filters, search and ticks, Subscriptions and History views; 322 logic checks, 219 browser checks |
| Data import | Dec 2, 2026 | 25 tasks from the TASK & TO-DO spreadsheet converted to an import file and verified in the app |

---

## 7. Outstanding issues & limitations

- **Desktop redesign:** every page has its new layout (Steps 27–37). Colours: Navy & gold by default (Step 48), or Dark navy in Settings → Look.
- **Look:** an older copy of the app doesn't know about the Look setting and would drop it when it syncs, so press Reload on every device after this update. Category colours were picked for the dark look; on cream their labels are darkened automatically, but very pale colours may still look faint. The serif font is whichever the device has (Iowan Old Style on Apple devices, Palatino or Georgia elsewhere), so titles look slightly different on each.
- **Statement Dashboard (Step 49):** your own Dashboard layout was replaced once by the new starting layout (as agreed); bring any older tile back from Edit Dashboard → Hidden tiles. Press Reload on every computer after this update: an older copy of the app doesn't know the new tiles and, if it syncs, the layout starts over again from the new starting one. The four headline cards always show this month (Profit & loss and Where it went have a This month / Last month switch). Bills to pay counts bills due in the next 14 days (Step 50 adds "Still to pay this month"). The adviser's note needs the Main Dashboard's Financial insights lines; Net worth and Goals need the Net Worth Tracker and Financial Goals tabs. Between 761 and 1199 px wide the grid shows 2 columns, and the arrow buttons still move tiles as if there were 4. In edit mode a Small tile's buttons take two lines. Step 50 replaced the saved layout once more (as agreed); the old Bills & payments and Today tiles are in Hidden tiles.
- **Budget Year view (Step 55):** the numbers come from the spreadsheet (Expense Tracker, Income Tracker, Annual Financial Summary), so they're as current as the last refresh. "More kept than last year" and each category's change need the Annual Financial Summary's year-over-year tables; without them those parts are left out (categories show their share instead). Last year's figures are whatever the spreadsheet calls "Prior Year" (if that's a whole year while this year is part-way through, the comparison isn't like-for-like). The year shown is the Annual Financial Summary's year; there's no picker for other years. The month-by-month tables (income by month, spending by category for each month) are gone: open a month to see its categories, or see the spreadsheet. A change of under 5% from last year is shown grey. Clicking a month tile opens it on the Budget page, which uses the app's own transactions (they can differ slightly from the spreadsheet's totals).
- **Bills page (Step 56):** the All bills table shows one row per bill for this month: a weekly bill shows only its next date (its later repeats this month are on the Overview's This month tile). A bill paid this month (with nothing more due this month) shows as Paid, with its next date under it. The Overview's This month tile lists 7 bills; See all opens the full table. A subscription price rise only shows when a future price is saved in its price history. Which view is open isn't remembered: the page opens on Overview. The old Coming up · next 30 days list is gone (Next up shows the next five; the Financial Calendar shows every due date).
- **Financial Calendar (Step 54):** to see Google events, the **Google Calendar API** must be switched on in the app's Google Cloud project (APIs & Services → Library → Google Calendar API → Enable), then press **Connect Google Calendar** once; Google asks again for permission because a new (read-only) one was added. Events are kept in memory while the app is open (never saved), so with no internet after a reload the Google part is empty. This month is read in the background when the app opens (only once you've connected), and the months either side after a month shows; anything older than 10 minutes shows at once and updates quietly (Refresh reads everything again). The very first visit right after the app opens can still wait a moment if the background read hasn't finished. A calendar added in Google shows after Refresh or reloading the app. Which calendars are ticked is remembered only in that browser. Paydays come from income transactions (imported or from the spreadsheet), not from your Income Tracker's expected dates. Month view only. Times are shown in this device's time zone. Events can't be added or changed from the app. A calendar hidden in Google Calendar's own list isn't shown. A long calendar name is cut with "…" in the Calendars box; hover over it (computer) to see it all, or rename the calendar in Google Calendar.
- **Dashboard cards fill their height (Step 53):** how many goals show depends on the window's height (3 on a 900-px-tall window, 4 on a 1080-px one); the rest are on Other Financials → Goals. The goal's line uses the Financial Goals tab's Target Date and Status as written there; a date in another format than 06/01/2027 or 2027-06-01 is shown as it is. Bills to pay and Today's agenda still keep their space under a short list (not part of this change).
- **Budget page on a computer (Step 52):** after this update, data saved by version 14 can't be opened by an older copy of the app, so press Reload on every device before syncing. Bills aren't linked to budget categories yet: pick one in each bill's form (Bills page) to see its name and due day on the Budget page. A fixed-cost row is ticked when its spending covers the plan, or when every bill linked to it is marked Paid on the Bills page; paying only some of its bills leaves it unticked until the spending arrives. Envelopes, the daily allowance and the calendar don't count transfers or income. The "a day" amount is everyday money only (bills still to come are kept apart). Spending with no category match shows as a "No plan" envelope even if it is really a fixed cost. The month picker doesn't reach months before your first transactions (except a year back). Planned amounts are typed under Edit plan or with the + chips; there's no way to change a plan from an envelope itself. The phone keeps the old Budget page. The day-by-day calendar moved to its own Financial Calendar page (Step 54). Since Step 54.3 the computer Budget page no longer shows the month's income and net (they were in the Month summary card under Edit plan); the phone still shows them, and the Dashboard's Profit & loss card shows income against spending.
- **One-screen Dashboard (Step 51):** on a computer the Dashboard can no longer be rearranged (Edit Dashboard is gone; the phone's Edit Home stays). On a small or short window everything shrinks to fit, so text can get small (below about 1,000 × 650 it becomes hard to read). Long lists are cut to fit: Where it went shows the top 4 categories plus Other, Goals the first 3, the agenda 5 things; a month with many bills can push the Bills table tall, which makes the whole page shrink. The month picker doesn't change the Net worth card, Bills to pay, the agenda or Goals (they're always "now"). A past month's Statement needs that month's and the month before's month-end in the Net Worth Tracker. The trip's "From …" comes from a "from Place" in the trip's notes, otherwise its destination. Old Dashboard CSS from Steps 46–50 is still in the stylesheet (unused on the computer).
- **Bills this month, Statement, agenda (Step 50):** "Due soon" means within 7 days; a bill on autopay shows Autopay instead (it pays itself), unless it's overdue. A repeating bill paid this month shows once as Paid and again for any later date this month. The Statement's opening figure is the last month-end in the Net Worth Tracker that differs from today's; if the tracker is a month or more behind, "Other changes" also holds the months in between. Income and spending are this calendar month's transactions. The agenda shows today only: overdue tasks stay in the alert above the cards. Ticking a task in the agenda works like ticking it anywhere else.
- **Dashboard heights:** after this update, data saved by version 13 can't be opened by an older copy of the app, so press Reload on every device before syncing. A set height is in pixels, so the same tile can show a little more or less on a different screen or zoom. Dragging the bottom edge needs a mouse; with a keyboard, use − and +. On a short tile, scroll inside it to see the rest.
- **Desktop Dashboard:** after this update, data saved by version 12 can't be opened by an older copy of the app, so press Reload on every device before syncing. The starting layout puts tiles in rows, so a short tile beside a tall one leaves some empty space below it (the old layout stacked cards in three columns); move or resize tiles to taste. Dragging needs a mouse; with a keyboard, use the arrow buttons. One layout for all computers (synced); the phone's Home is set separately with Edit Home. The Budget summary card stays phone-only.
- **Transactions:** after this update, data saved by version 11 can't be opened by an older copy of the app, so press Reload on every device before syncing. Accounts and notes appear after the next spreadsheet refresh (or the next CSV import); until then they're blank. View only: add or change transactions in the spreadsheet. The list shows one month at a time (search doesn't look across months). Filters reset when you leave the Budget page.
- **Travel:** after this update, data saved by version 10 can't be opened by an older copy of the app, so press Reload on every device before syncing. Importing a trip with the same name replaces that trip's details (budget, costs, excursions) with the file's. Travel History and Experiences from the Travel Log weren't brought over (not chosen). Excursions marked "(cancelled)" still count in the estimate, as in the sheet; remove them in the trip form if you want. Amounts are in dollars only. Countries are typed in (no full list to pick from); only states are tap-to-mark.
- **Health:** after this update, data saved by version 9 can't be opened by an older copy of the app, so press Reload on every device before syncing. One log per day. Sleep is for the night before the day it's logged on; a nap isn't counted. Weight is in pounds and distances in miles. The spreadsheet's Health Log had no days filled in, so there was nothing to bring over. The Workout Routine import has the 7 days from your doc; the doc's "Exercise Variations" and "Additional Glute Exercises" lists aren't in it (add them to a day with Edit plan if you like). There are no reminders to log or to work out.
- **Chores:** there's no separate Chores page; daily chores are on Habits & Routines and the others are tasks in Household. "Count from when it's done" goes by the day you tick the task off, so ticking it a day late or early moves every later copy too. The chores spreadsheet's "Best day" isn't a setting in the app: the first due date is your next best day, and the best day is written in each task's notes. "Take out trash" (best day: before pickup) starts today; move it to the day before pickup. If your Morning routine already has "Make bed", you'll have it in both routines; delete one step if you like.
- **Important dates:** reminders show inside the app only (on Today, the Dashboard, the Planner and the sidebar count). There are no phone notifications, so open the app to see them. A yearly date that is Done moves to next year; to see when it was last done, open it. The Air Force ship date and cruise departure come in without dates; add them when you know them.
- **Subscriptions:** after this update, data saved by version 7 can't be opened by an older copy of the app, so press Reload on every device (phone too) before syncing. Unticking "This is a subscription" removes its category, card and saved price points (its payments stay). Prices are noted only when you change the amount or press Paid; a price that changes on an autopay subscription you never mark Paid isn't recorded. A subscription with no repeat (like Amazon Prime (Mom), which has no due date yet) has no per-month cost, so it doesn't count in the totals until you give it a schedule. In the private import, the end dates of SolutionInn, Travelzoo, Uber One and Instacart+ aren't known, so they use Nov 21, 2026 (the day you confirmed they had ended).
- The Dashboard's Cash flow, Spending and Income vs spending cards use your transactions (as on the Budget page); Accounts uses the spreadsheet's Account Balances tab.
- **Without sync, data lives in one browser.** With sync on, a copy is kept in your Google Drive. Backup files are still a good extra safety net.
- **Monthly Report** shows one month at a time: the month picked on the spreadsheet's Main Dashboard (change it there, then Refresh now). Its **Year view**, the **Accounts** tab, the **Budget Year view** and **Money insights** are read-only too: they need the tab names **Account Balances**, **Financial Overview**, **Income Tracker**, **Expense Tracker**, **Annual Financial Summary** and **Main Dashboard**. Rewards are matched to accounts by the Financial Overview's Ledger Account column. On a phone, per-month spending by category isn't listed (the chart shows the monthly totals). **Investment balances** are the ones typed into the spreadsheet; they don't follow the market.
- Opening the app in **two browser tabs at once** can cause one tab to overwrite the other's changes. Use one tab.
- **Sync sign-in:** Google shows "Google hasn't verified this app" when signing in (normal for a personal app in Testing mode: choose Advanced → Continue). The sign-in lasts about an hour, then needs a click to renew. The sign-in pass is stored in this browser for that hour.
- **Sync is whole-file:** edits on two devices while one is offline can't be merged; you choose one copy (the other is downloaded as a backup file).
- Changes made in the last few seconds before closing the app sync the next time it opens.
- **Other Financials is read-only** (all six tabs). The tab names must stay **Net Worth Tracker**, **Debt Payoff Planner**, **Savings Tracker** and **Financial Goals**. The net worth chart only shows month-ends recorded in the spreadsheet.
- **Debt & Savings is read-only:** change balances, the strategy or the extra payment in the spreadsheet; the app shows the result at the next refresh. It needs the tab names **Debt Payoff Planner** and **Savings Tracker**.
- **Offline:** the app must be opened once with internet on each device before it works offline. Signing in to Google, syncing and refreshing the spreadsheet need the internet.
- **New versions** show up the next time the app checks (a broken saved copy, as in the v0.20.2 fix, is replaced automatically without pressing Reload) (when you open it or come back to it); press **Reload** on the bar to switch.
- **Phone layout:** Which Home sections show and which Settings cards are folded is saved only in that browser. Your earlier fold choices on Home were not carried over: Home starts with Today, Bills & payments and This week (not synced). In the Hours view on a touch screen, starting a swipe on a task block drags the task instead of scrolling; scroll by swiping on the hour labels or empty space.
- **Budget spending is as current as the last refresh** (when the app opens or you come back to it, at most every 10 minutes, or Refresh now). Without a connected spreadsheet, it's as current as your last CSV import.
- The private 2026 budget plan uses the whole-dollar amounts the spreadsheet shows, so a month can be off by about $1 from the spreadsheet's total. Edit any amount on the Budget page.
- Moving and resizing in the Hours view needs a mouse or touch; with a keyboard, change the time in the task's form instead.

---

## 8. Spreadsheet review summary (Premium Planner)

The existing Google Sheet ("My_Finances - 2026 Premium Planner") is a **finance-only system** with 17 tabs:
Main Dashboard, Financial Overview, Transactions (800+ entries), Income/Expense Trackers, Monthly Budget, Bills & Subscriptions, Account Balances, Savings Tracker, Debt Payoff Planner, Investment Tracker, Net Worth Tracker, Monthly Reports, Financial Goals, Annual Summary, Settings & Categories, Guide.

- **Stays in the spreadsheet for now:** all finances.
- **Good future app modules:** Bills due soon, Financial Goals, Budget, Debt payoff, dashboard "insights."
- **Design carried over:** "Command Center" feel, card-style dashboard, status colors (green/amber/red/blue).

---

## 9. Future feature ideas (not approved yet; discuss first)

All features requested from the TASK & TO-DO spreadsheet (order in D14) are now built. Everything below needs discussion first:
- Reminders / notifications
- Goals
- Google Calendar connection
- More finance modules. Debt payoff and savings (Step 16), net worth and goals (Step 17), investments and the monthly report (Step 24), accounts, income/expense year view, annual summary and insights (Step 26) are done.
- Fitness, reading, travel, bucket list, meal planning, studying, Air Force prep tracker

**Approved by Cameron on Dec 5, 2026 (wish list; build one step at a time, details discussed before each step):**

*Phone fixes* (✅ done in Step 25)
- **More menu slides up from the bottom** (option A, like the pop-ups).
- **Search separate from the menu:** its own bar or screen from the top bar, not inside More.
- **The + button opens its form without jumping into the first box,** so the keyboard stays hidden until you tap a field.

*From the finance spreadsheet (My_Finances - 2026 Premium Planner)* (✅ 1–5 done in Step 26)
1. Account Balances
2. Income Tracker (as part of Budget)
3. Expense Tracker (as part of Budget)
4. Annual Financial Summary (a "Year" view of the Monthly Report)
5. Financial Overview / Main Dashboard: only the useful insight lines, on the app's Dashboard

*From Life OS - Dashboard & Trackers and the MY LIFE OPERATING SYSTEM folder*

6. Important Dates (renewals, deadlines, events, "remind me X days before")
7. Chores (using the existing repeating tasks and routines)
8. Health Log (workouts, runs, push-ups, sit-ups, plank, sleep)
9. Life Goals (goals across all areas, with on-track status)

14. Dashboard tiles: Air Force ship-date countdown and enlistment documents ready
15. Travel & Bucket List page (Travel Log & Bucket List + General Bucket List)
16. Trip budgets inside each trip (from the Trip Costs sheets)
17. Subscription History, inside Bills
18. Air Force Prep and Merchant Mariner checklists, as checklist projects
19. Workout Routine, as the weekly plan the Health Log uses

*Added by Cameron on Dec 5, 2026 (not scheduled yet; discuss first):*

22. *(built Dec 6, 2026 as Step 46)* **Customisable desktop Dashboard:** on a computer, hide tiles you don't want, move tiles around and resize them.
23. **Transactions list** *(built Dec 6, 2026 as Step 45)*: on a phone and a computer, see the actual transactions (the ones the Budget already reads from the spreadsheet's Transactions tab or a CSV import) as a list, not only as category totals. Note: today the app doesn't keep each transaction's notes or account, so showing those would need a change.

*Long term:* a **self-sufficient app** that doesn't need the spreadsheets: everything entered and kept in the app, after a one-time import. (Bank auto-import services usually cost money and need an account, so they would need approval.)

**Denied (Dec 6, 2026):** 9 Life Goals (Cameron changed their mind; the Goals tab stays in the spreadsheet only); 14 Air Force Dashboard tiles; 18 Air Force Prep and Merchant Mariner checklists.

**Denied (Dec 5, 2026):** 10 Reviews, 11 Vehicle, 12 Reading & Media (+ Personal Book Tracker), 13 Documents checklist, 20 Cookbook / meal planning, 21 Insurance History; More-menu options B and C; receipts from email (no longer wanted). Also not brought over: Settings & Categories, Guide, PDFs, study guides, resume, Apps Script code.
