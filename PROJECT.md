# Premium Planner: Project Document

_Last updated: December 3, 2026 (Session 1, after Step 2: history, Critical, statuses)_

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
| D10 | Categories | Personal, Work, Education, Health & Fitness, Finance, Household, Errands, Travel, Administrative, Air Force Prep, Other | Matches the TASK & TO-DO spreadsheet ("Air Force Prep" kept short) |
| D11 | Project document location | `PROJECT.md` in the GitHub repo | Versioned together with the code |
| D12 | Source of truth for tasks | **The app.** The TASK & TO-DO spreadsheet becomes a read-only record | Avoid two task lists drifting apart |
| D14 | Feature order | Categories → 1B Subtasks → 1C Repeating → Completed history / Critical priority / statuses → Projects → Weekly & Monthly planner → Times & duration | Approved by Cameron |
| D15 | How repeating tasks work | Next copy appears **right away** when completed; next date **sticks to the schedule** (skips past dates); options Daily / Weekly / Monthly / Yearly / Custom "every N days/weeks/months/years" | Approved by Cameron |
| D16 | Imported bills | Each bill is now **one repeating task** (import file v2: 17 tasks: 10 repeating, 5 one-off, 2 completed) | Approved by Cameron |
| D17 | Priorities | **Critical** (bright red + red left edge, always on top), High (orange), Medium (amber), Low (gray) | Approved by Cameron |
| D18 | Statuses | **Not started** (default, no label), **In progress** (blue), **Waiting** (purple, own group at the bottom of Today, not counted as "left"), **Cancelled** (leaves lists, kept on Completed page, can be restored). Spreadsheet's Scheduled/Deferred/Completed are covered by due date / moving the date / the checkbox | Approved by Cameron |
| D19 | Completed page | New sidebar page; finished + cancelled tasks grouped Today / Yesterday / This week / This month / Earlier; kept forever unless deleted | Approved by Cameron |
| D13 | Spreadsheet task import | One-time import of all 25 tasks (Scheduled Date → due date, Description → notes, Task ID + repeat info noted in notes). The import file is kept **out of** the public repo | Personal financial details must never be in public code |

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
- **Statuses:** completing a task doesn't change its status; the next copy of a repeating task always starts as Not started.
- **Statuses:** cancelling one occurrence of a repeating task **skips just that one**: the next copy is still created (changed Dec 3 at Cameron's request). Restoring it removes that copy again if untouched. To stop a series, edit the task and choose "Doesn't repeat."
- **Statuses:** Waiting tasks that are due later stay in Upcoming with a Waiting label; only those due today or earlier go in Today's Waiting group.
- **Completed page:** "completed this week" counts the last 7 days including today, and doesn't count cancelled tasks.
- **Subtasks:** in the form, pressing Enter adds a step. A step typed but not yet added is still saved when you press Save.

---

## 3. Approved features

### Version 1: Tasks
| Step | Feature | Status |
|---|---|---|
| 1A | Sidebar layout (Today, Upcoming, Settings & Backup) | ✅ Built & tested |
| 1A | Opens on Today with a personal greeting and today's date | ✅ Built & tested |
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
| 3 | Projects | ⏳ Next (discuss first) |

---

## 4. Project structure (where things live)

```
premium-planner/
├── PROJECT.md              ← this document
├── README.md               ← short intro + commands
├── index.html              ← the single web page the app runs inside
├── package.json            ← list of building blocks the app uses
├── vite.config.js          ← build settings
├── .github/workflows/
│   └── deploy.yml          ← automatic test + publish on every save
├── public/favicon.svg      ← browser tab icon
├── tests/e2e.mjs           ← browser click-through test (45 checks)
└── src/
    ├── main.jsx            ← starting point
    ├── App.jsx             ← puts the sidebar, screens and pop-ups together
    ├── index.css           ← the whole design system (colors, spacing, layout)
    ├── components/         ← visual pieces
    │   ├── Sidebar.jsx     ← left navigation
    │   ├── Views.jsx       ← Today, Upcoming, Completed, Settings & Backup screens
    │   ├── TaskItem.jsx    ← one task row + a section of tasks
    │   ├── TaskForm.jsx    ← add / edit pop-up
    │   ├── StatusMenu.jsx  ← quick status pop-up menu on a task
    │   ├── Subtasks.jsx    ← subtask editor (in the form) + tick-off list
    │   ├── Modal.jsx       ← pop-up window + "Are you sure?" dialog
    │   └── Icons.jsx       ← small icons
    ├── hooks/
    │   ├── usePlannerData.js ← the app's memory; auto-saves every change
    │   ├── useNow.js       ← keeps "today" correct (rolls over at midnight)
    │   └── useSubtaskDraft.js ← holds subtask edits until you press Save
    └── lib/                ← rules (no visuals)
        ├── constants.js    ← categories, priorities & statuses (edit here to add one)
        ├── dates.js        ← date helpers
        ├── tasks.js        ← sorting, grouping & completing rules
        ├── repeat.js       ← repeating-task date rules
        ├── repeat.test.js  ← automatic tests for repeats (18 checks)
        ├── status.test.js  ← tests for Critical, statuses, history (13 checks)
        ├── storage.js      ← saving, loading, backups
        └── tasks.test.js   ← automatic tests for tasks (18 checks)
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
`repeat` is `null` for one-off tasks. `nextTaskId` remembers the copy created when a repeating task was completed (so unticking can undo it). All data carries a `version` number so future upgrades can convert old data safely.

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
| Data import | Dec 2, 2026 | 25 tasks from the TASK & TO-DO spreadsheet converted to an import file and verified in the app |

---

## 7. Outstanding issues & limitations

- **Data lives in one browser.** Clearing browser data or switching computers/browsers will not carry tasks over. Use Download backup regularly.
- Opening the app in **two browser tabs at once** can cause one tab to overwrite the other's changes. Use one tab.
- Phone layout works but is basic (desktop is the priority).
- Categories can't yet be edited inside the app; they're edited in `src/lib/constants.js`.

---

## 8. Spreadsheet review summary (Premium Planner)

The existing Google Sheet ("My_Finances - 2026 Premium Planner") is a **finance-only system** with 17 tabs:
Main Dashboard, Financial Overview, Transactions (800+ entries), Income/Expense Trackers, Monthly Budget, Bills & Subscriptions, Account Balances, Savings Tracker, Debt Payoff Planner, Investment Tracker, Net Worth Tracker, Monthly Reports, Financial Goals, Annual Summary, Settings & Categories, Guide.

- **Stays in the spreadsheet for now:** all finances.
- **Good future app modules:** Bills due soon, Financial Goals, Budget, Debt payoff, dashboard "insights."
- **Design carried over:** "Command Center" feel, card-style dashboard, status colors (green/amber/red/blue).

---

## 9. Future feature ideas (not approved yet; discuss first)

**Requested from the TASK & TO-DO spreadsheet (Cameron wants these; order and details to be agreed):**
- Projects (e.g., Personal Finances, Air Force Preparation, Home Organization)
- Scheduled start/end times and estimated duration
- Weekly planner and monthly planner views


The items under "Requested" are approved in principle (order in D14). Everything else needs discussion first:
- Dashboard / home overview
- Search; filter by category
- Editable categories in Settings
- Habit tracker, routines, goals
- Weekly & monthly planner, calendar (possibly Google Calendar)
- Finance modules (bills, budget, goals), possibly reading from the Google Sheet
- Fitness, reading, travel, bucket list, meal planning, studying, Air Force prep tracker
- Online database for multi-device sync
- Better phone layout / install to home screen
