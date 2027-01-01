// The app's "memory": holds all tasks and settings, and saves every change
// to browser storage automatically.

import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { STORAGE_KEY, clearImportCopy, freeUpSpace, keepImportCopy, loadData, normalizeData, parseBackupText, readImportCopy, saveData } from '../lib/storage'
import { bigStore, checkOtherTabs, onOutsideChange, onWriteResult } from '../lib/bigStore'
import { mergeData } from '../lib/syncMerge'
import { todayKey } from '../lib/dates'
import { normalizeRepeat, withAnchor } from '../lib/repeat'
import { createTask, normalizeSubtasks, setTaskStatus, toggleTaskCompletion, withCompletedOn } from '../lib/tasks'
import { createProject, PROJECT_COLORS, toggleProject } from '../lib/projects'
import * as paceRules from '../lib/ownPace'
import { applyProjectImport } from '../lib/projectFile'
import { newAirforce } from '../lib/airforce'
import { copyFromGoogle, emptyCalendar } from '../lib/calendarEvents'
import { moveTaskTo } from '../lib/planner'
import { rescheduleTask as rescheduleTaskIn } from '../lib/timegrid'
import {
  addCategory as addCategoryTo,
  deleteCategory as deleteCategoryFrom,
  editCategory as editCategoryIn,
  moveCategory as moveCategoryIn,
} from '../lib/categories'
import { normalizeDuration, normalizeTime } from '../lib/time'
import { setChargeOk as chargeOk } from '../lib/chargeAlerts'
import { dropExpired, emptyTrash as emptyTrashOf, putInTrash, restoreFromTrash, takeOut, trashProjectAndTasks, trashTasks } from '../lib/trash'
import * as billRules from '../lib/bills'
import * as dateRules from '../lib/importantDates'
import * as healthRules from '../lib/health'
import * as travelRules from '../lib/travel'
import * as vaultRules from '../lib/moneyVault'
import * as logRules from '../lib/travelLog'
import * as noteRules from '../lib/notes'
import * as bookRules from '../lib/books'
import * as recipeRules from '../lib/recipes'
import * as cardRules from '../lib/cardRewards'
import * as payRules from '../lib/paychecks'
import { applyChoresImport, planChoresImport } from '../lib/chores'
import { isValidDateKey } from '../lib/dates'
import { createHabit, logHabit as logHabitOn, moveHabit as moveHabitIn, normalizeHabit, pastTargets } from '../lib/habits'
import * as budgetRules from '../lib/budget'
import { removeDoubles } from '../lib/doubles'
import * as txRules from '../lib/transactions'
import * as bankRules from '../lib/bankImport'
import * as spendRules from '../lib/tripSpending'
import * as accountRules from '../lib/accountsApp'
import * as planRules from '../lib/moneyPlans'
import { createRoutine, editRoutine as editRoutineIn, toggleRoutineStep as toggleStepOn } from '../lib/routines'

export function usePlannerData() {
  const [initial] = useState(() => {
    // Step 178: nothing usable was saved here, or it was swapped for another copy. Sync then asks
    // which copy to keep instead of treating this device's data as an edit to upload.
    const unsure = bigStore.getItem(STORAGE_KEY) === null || bigStore.startProblem !== null
    const loaded = loadData()
    return { ...loaded, unsure: unsure || loaded.problem !== null }
  })
  const [data, setData] = useState(initial.data)
  const [loadProblem, setLoadProblem] = useState(initial.problem)
  const [saveFailed, setSaveFailed] = useState(false) // false, 'full' (no room) or 'other'
  // Step 121: the copy kept from just before the last import ({ label, at } only; the data is read when undoing).
  const [importCopy, setImportCopy] = useState(() => {
    const c = readImportCopy()
    return c ? { label: c.label, at: c.at } : null
  })
  const firstRun = useRef(true)
  // Step 178: the data as last saved or taken in from another tab (nothing to save while it's unchanged).
  const savedData = useRef(initial.data)
  const fromOtherTab = useRef(null)
  // Step 124: saving to the big store finishes in the background; a failure there shows the red bar too.
  useEffect(() => onWriteResult((ok, key, why) => key === STORAGE_KEY && setSaveFailed(ok ? false : why)), [])

  // Save after every change (skip the very first render — nothing changed yet).
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    savedData.current = data
    if (data === fromOtherTab.current) return // already saved, by the other tab
    setSaveFailed(saveData(data) ? false : 'full')
  }, [data])

  // Step 178: another tab saved a change: show it here at once, keeping anything not saved yet.
  useEffect(() => {
    const stop = onOutsideChange((text) => {
      let next
      try {
        next = parseBackupText(text)
      } catch {
        setLoadProblem('Premium Planner was updated in another tab. Reload this page before changing anything here.')
        return false
      }
      const base = savedData.current
      fromOtherTab.current = next
      flushSync(() => setData((d) => (d === base ? next : mergeData(base, d, next).data)))
      return true
    })
    const onVisible = () => document.visibilityState === 'visible' && checkOtherTabs()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stop()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  /** Step 121: change the data with an import, keeping a copy of how it was just before. */
  const withImportCopy = useCallback((label, apply) => {
    setData((d) => {
      if (keepImportCopy(label, d)) setImportCopy({ label, at: new Date().toISOString() })
      return apply(d)
    })
  }, [])
  /** Put the data back as it was before the last import. */
  const undoImport = useCallback(() => {
    const copy = readImportCopy()
    if (!copy) return false
    setData(copy.data)
    clearImportCopy()
    setImportCopy(null)
    return true
  }, [])
  /** Storage is full: remove the safety copies and try saving again. */
  const retrySave = useCallback(() => {
    freeUpSpace()
    setImportCopy(null)
    setData((d) => ({ ...d }))
  }, [])

  // Step 214: every delete goes through here, so what it takes out lands in the trash. `justDeleted` lets the
  // app offer Undo.
  const [justDeleted, setJustDeleted] = useState(null)
  const trashing = useCallback((kind, remove) => {
    const at = new Date().toISOString()
    setData((d) => putInTrash(d, remove(d), kind, at))
    setJustDeleted({ kind, at })
  }, [])
  const trashFrom = useCallback((kind, id) => trashing(kind, (d) => takeOut(d, kind, id)), [trashing])
  /** Step 265: the changes Claude asked for, and undoing them. */
  const changeForClaude = useCallback((fn) => setData(fn), [])
  /** Step 270: what JARVIS was asked to change, and undoing it. */
  const changeForJarvis = changeForClaude
  /** Step 284: the Month close page's own changes (closeActions in lib/monthClose.js, loaded with the page). */
  const changeForClose = changeForClaude
  const restoreTrash = useCallback((id) => setData((d) => restoreFromTrash(d, id, normalizeData)), [])
  const emptyTrash = useCallback((id = null) => setData((d) => emptyTrashOf(d, id)), [])
  // What has been in the trash for 30 days goes when the app opens, and at midnight if it stays open.
  useEffect(() => {
    const tidy = () => setData((d) => dropExpired(d))
    tidy()
    const t = setInterval(tidy, 3600000)
    return () => clearInterval(t)
  }, [])

  // Step 290: a session whose day went by goes back to "Not scheduled", as soon as the data or the day changes.
  useEffect(() => {
    const keep = () => setData((d) => paceRules.keepOwnPace(d, todayKey()))
    keep()
    const t = setInterval(keep, 60000)
    return () => clearInterval(t)
  }, [data.tasks, data.projects])

  const updateTasks = useCallback((fn) => {
    setData((d) => ({ ...d, tasks: fn(d.tasks) }))
  }, [])

  const addTask = useCallback(
    (fields) => {
      const task = createTask(fields)
      updateTasks((tasks) => [...tasks, task])
      return task
    },
    [updateTasks],
  )

  const editTask = useCallback(
    (id, fields) => {
      updateTasks((tasks) => {
        const edited = tasks.map((t) => {
          if (t.id !== id) return t
          const repeat = normalizeRepeat(fields.repeat)
          const dueDate = fields.dueDate || (repeat ? todayKey() : null)
          // Keep the original "anchor day" (e.g. the 31st) unless the date or repeat was changed.
          const sameSchedule =
            t.repeat &&
            repeat &&
            dueDate === t.dueDate &&
            t.repeat.unit === repeat.unit &&
            t.repeat.interval === repeat.interval &&
            Boolean(t.repeat.fromDone) === Boolean(repeat.fromDone)
          const updated = {
            ...t,
            title: fields.title.trim(),
            notes: (fields.notes ?? '').trim(),
            dueDate,
            priority: fields.priority,
            category: fields.category,
            projectId: fields.projectId || null,
            time: normalizeTime(fields.time),
            duration: normalizeDuration(fields.duration),
            subtasks: normalizeSubtasks(fields.subtasks),
            repeat: sameSchedule ? t.repeat : withAnchor(repeat, dueDate),
            // A completed task's "Completed on" day can be corrected.
            completedAt: t.completed && fields.completedOn ? withCompletedOn(t.completedAt, fields.completedOn) : t.completedAt,
            ...(t.completed && fields.completedOn ? { closedOn: fields.completedOn } : {}),
            updatedAt: new Date().toISOString(),
          }
          return updated
        })
        // Status changes go through the same rules as the quick menu (e.g. cancelling a repeating task).
        return fields.status ? setTaskStatus(edited, id, fields.status, todayKey()) : edited
      })
    },
    [updateTasks],
  )

  const toggleComplete = useCallback(
    (id) => updateTasks((tasks) => toggleTaskCompletion(tasks, id, todayKey())),
    [updateTasks],
  )

  /** Change a task's status (In progress, Waiting, Cancelled, ...). */
  const setStatus = useCallback(
    (id, status) => updateTasks((tasks) => setTaskStatus(tasks, id, status, todayKey())),
    [updateTasks],
  )

  /** Tick or untick one subtask straight from the task list. */
  const toggleSubtask = useCallback(
    (taskId, subtaskId) => {
      updateTasks((tasks) =>
        tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                subtasks: t.subtasks.map((s) => (s.id === subtaskId ? { ...s, done: !s.done } : s)),
                updatedAt: new Date().toISOString(),
              }
            : t,
        ),
      )
    },
    [updateTasks],
  )

  /** Move a task to another day (drag and drop in the Planner). */
  const moveTask = useCallback(
    (id, dateKey) => updateTasks((tasks) => moveTaskTo(tasks, id, dateKey)),
    [updateTasks],
  )

  /** Move a task to a day/time or change its duration (dragging in the Planner's Hours view). */
  const rescheduleTask = useCallback(
    (id, dateKey, changes) => updateTasks((tasks) => rescheduleTaskIn(tasks, id, dateKey, changes)),
    [updateTasks],
  )

  // ---------- Bills (their own list, separate from tasks) ----------
  const updateBills = useCallback((fn) => setData((d) => ({ ...d, bills: fn(d.bills) })), [])
  const changeBill = useCallback(
    (id, fn) => updateBills((bs) => bs.map((b) => (b.id === id ? fn(b) : b))),
    [updateBills],
  )
  const addBill = useCallback((fields) => updateBills((bs) => [...bs, billRules.createBill(fields)]), [updateBills])
  const editBill = useCallback((id, fields) => changeBill(id, (b) => billRules.updateBill(b, fields)), [changeBill])
  const deleteBill = useCallback((id) => trashFrom('bill', id), [trashFrom])
  // Step 102: when money is kept in the app (Settings → Money → App), paying a bill also adds its
  // payment to Transactions (in the bill's budget category), and Undo takes that back out.
  // Batch 1 (item 15): `pay` = { amount, date, account } from the payment panel (all optional).
  const payBill = useCallback((id, pay = {}) => setData((d) => bankRules.payBillIn(d, id, pay, todayKey())), [])
  const undoBillPayment = useCallback((id) => {
    setData((d) => {
      const bill = d.bills.find((b) => b.id === id)
      const last = bill?.payments.at(-1)
      if (!last) return d
      return {
        ...d,
        bills: d.bills.map((b) => (b.id === id ? billRules.undoLastPayment(b) : b)),
        budget: bankRules.undoBillPayment(d.budget, last.id),
      }
    })
  }, [])

  /** Move the chosen Finance tasks into bills (one time). Keeps an untouched copy of the data first. */
  const moveBills = useCallback((taskIds) => {
    setData((d) => {
      try {
        bigStore.setItem('premium-planner:copy-before-bills-move', JSON.stringify(d))
      } catch {
        /* not critical */
      }
      const moved = billRules.applyBillMove(d.tasks, d.bills, taskIds)
      return { ...d, tasks: moved.tasks, bills: moved.bills, settings: { ...d.settings, billsMoved: true } }
    })
  }, [])

  /** Import bills: add amounts to matching bills and add the rest as new bills. */
  const importBills = useCallback(
    (entries) => withImportCopy('Bills', (d) => ({ ...d, bills: billRules.applyBillsImport(d.bills, billRules.planBillsImport(d.bills, entries)) })),
    [withImportCopy],
  )

  // ---------- Important dates (Step 41) ----------
  const updateDates = useCallback((fn) => setData((d) => ({ ...d, dates: fn(d.dates) })), [])
  const changeDate = useCallback(
    (id, fn) => updateDates((ds) => ds.map((x) => (x.id === id ? fn(x) : x))),
    [updateDates],
  )
  const addDate = useCallback((fields) => updateDates((ds) => [...ds, dateRules.createDate(fields)]), [updateDates])
  const editDate = useCallback((id, fields) => changeDate(id, (x) => dateRules.updateDate(x, fields)), [changeDate])
  const deleteDate = useCallback((id) => trashFrom('date', id), [trashFrom])
  const markDateDone = useCallback((id) => changeDate(id, (x) => dateRules.markDone(dateRules.rollDate(x, todayKey()), todayKey())), [changeDate])
  const undoDateDone = useCallback((id) => changeDate(id, (x) => dateRules.undoDone(x)), [changeDate])
  const importDates = useCallback(
    (entries) => withImportCopy('Important dates', (d) => ({ ...d, dates: dateRules.applyDatesImport(d.dates, dateRules.planDatesImport(d.dates, entries)) })),
    [withImportCopy],
  )

  // ---------- Paychecks (Step 85) ----------
  const updatePaychecks = useCallback((fn) => setData((d) => ({ ...d, paychecks: fn(d.paychecks ?? { months: {} }) })), [])
  const mergePaychecks = useCallback(
    (months, opts) => updatePaychecks((pc) => payRules.mergeSheetLog(pc, months, new Date().toISOString(), opts)),
    [updatePaychecks],
  )
  const editPaycheck = useCallback((month, id, fields) => updatePaychecks((pc) => payRules.editCheck(pc, month, id, fields)), [updatePaychecks])
  const addPayLine = useCallback((month, id, fields) => updatePaychecks((pc) => payRules.addLine(pc, month, id, fields)), [updatePaychecks])
  const editPayLine = useCallback(
    (month, id, lineId, fields) => updatePaychecks((pc) => payRules.editLine(pc, month, id, lineId, fields)),
    [updatePaychecks],
  )
  const deletePayLine = useCallback((month, id, lineId) => updatePaychecks((pc) => payRules.deleteLine(pc, month, id, lineId)), [updatePaychecks])
  const planPayMonth = useCallback((month, how) => updatePaychecks((pc) => payRules.planMonth(pc, month, how)), [updatePaychecks])
  const removePayMonth = useCallback((month) => updatePaychecks((pc) => payRules.removeMonth(pc, month)), [updatePaychecks])
  const addPayLines = useCallback((month, id, lines) => updatePaychecks((pc) => payRules.addLines(pc, month, id, lines)), [updatePaychecks])
  const setLeftoverRule = useCallback((rule) => updatePaychecks((pc) => payRules.setLeftoverRule(pc, rule)), [updatePaychecks])

  // ---------- Books (Step 84) ----------
  // Step 135: moments you add to the Life timeline.
  const updateMoments = useCallback((fn) => setData((d) => ({ ...d, moments: fn(d.moments ?? []) })), [])
  const deleteMoment = useCallback((id) => trashFrom('moment', id), [trashFrom])
  // Step 134: your Year in review reflections.
  const updateYearReviews = useCallback((fn) => setData((d) => ({ ...d, yearReviews: fn(d.yearReviews ?? {}) })), [])
  const updateBooks = useCallback((fn) => setData((d) => ({ ...d, books: fn(d.books ?? { items: [], goals: {} }) })), [])
  const addBook = useCallback(
    (fields) =>
      updateBooks((b) => {
        const book = bookRules.createBook(fields, todayKey())
        return bookRules.noteReadingDay({ ...b, items: [...b.items, book] }, null, book.status === 'want' ? null : book, todayKey())
      }),
    [updateBooks],
  )
  const editBook = useCallback(
    (id, fields) =>
      updateBooks((b) => {
        const today = todayKey()
        const before = b.items.find((x) => x.id === id)
        const after = before ? bookRules.updateBook(before, fields, today) : null
        const next = { ...b, items: b.items.map((x) => (x.id === id ? after : x)) }
        return bookRules.noteReadingDay(next, before, after, today)
      }),
    [updateBooks],
  )
  const deleteBook = useCallback((id) => trashFrom('book', id), [trashFrom])
  /** Import books (Step 89), worked out against the latest data. */
  const importBooks = useCallback(
    (file) =>
      withImportCopy('Books', (d) => {
        const b = d.books ?? { items: [], goals: {} }
        return { ...d, books: bookRules.applyBooksImport(b, bookRules.planBooksImport(b, file)) }
      }),
    [withImportCopy],
  )
  const setBookGoal = useCallback(
    (year, n) =>
      updateBooks((b) => {
        const goals = { ...b.goals }
        if (n) goals[year] = n
        else delete goals[year]
        return { ...b, goals }
      }),
    [updateBooks],
  )

  // ---------- Recipes (Step 91) ----------
  // Step 100: "Which card?" rates (saved in the app only).
  const updateCardRewards = useCallback((fn) => setData((d) => ({ ...d, cardRewards: fn(d.cardRewards ?? cardRules.normalizeCardRewards(null)) })), [])
  const setCardRates = useCallback(
    (name, rates, checkedAt) => updateCardRewards((c) => ({ ...cardRules.setCardRates(c, name, rates), checkedAt: checkedAt ?? c.checkedAt })),
    [updateCardRewards],
  )
  const setCardMatching = useCallback((category, id) => updateCardRewards((c) => cardRules.setMatching(c, category, id)), [updateCardRewards])
  const markRatesChecked = useCallback((day) => updateCardRewards((c) => ({ ...c, checkedAt: day })), [updateCardRewards])
  /** Step 286: what you choose on the Card plan (the changes are in lib/cardPlan.js). */
  const changeCardPlan = useCallback((fn) => updateCardRewards((c) => cardRules.normalizeCardRewards(fn(c))), [updateCardRewards])
  const updateRecipes = useCallback((fn) => setData((d) => ({ ...d, recipes: fn(d.recipes ?? recipeRules.normalizeRecipes(null)) })), [])
  const addRecipe = useCallback(
    (fields) => {
      const recipe = recipeRules.createRecipe(fields)
      updateRecipes((r) => ({ ...r, items: [...r.items, recipe] }))
      return recipe
    },
    [updateRecipes],
  )
  const editRecipe = useCallback(
    (id, fields) => updateRecipes((r) => ({ ...r, items: r.items.map((x) => (x.id === id ? recipeRules.updateRecipe(x, fields) : x)) })),
    [updateRecipes],
  )
  const deleteRecipe = useCallback((id) => trashFrom('recipe', id), [trashFrom])
  const setMealPlanCell = useCallback((day, meal, cell) => updateRecipes((r) => ({ ...r, plan: recipeRules.setPlanCell(r.plan, day, meal, cell) })), [updateRecipes])
  const clearMealPlan = useCallback(() => updateRecipes((r) => ({ ...r, plan: recipeRules.clearPlan() })), [updateRecipes])
  const addRecipesToGrocery = useCallback(
    (ids, times = 1) => // `times`: the amounts for more or fewer people than the recipe is written for (Step 245)
      updateRecipes((r) => {
        const picked = ids.map((id) => r.items.find((x) => x.id === id)).filter(Boolean)
        const list = times === 1 ? picked : picked.map((x) => ({ ...x, ingredients: x.ingredients.map((l) => recipeRules.scaleLine(l, times)) }))
        return { ...r, grocery: recipeRules.addToGrocery(r.grocery, list).grocery }
      }),
    [updateRecipes],
  )
  const addGroceryItem = useCallback((t) => updateRecipes((r) => ({ ...r, grocery: recipeRules.addGroceryItem(r.grocery, t) })), [updateRecipes])
  const toggleGroceryItem = useCallback(
    (id) => updateRecipes((r) => ({ ...r, grocery: r.grocery.map((g) => (g.id === id ? { ...g, done: !g.done } : g)) })),
    [updateRecipes],
  )
  const removeGroceryItem = useCallback((id) => updateRecipes((r) => ({ ...r, grocery: r.grocery.filter((g) => g.id !== id) })), [updateRecipes])
  const clearGrocery = useCallback(
    (onlyTicked) => updateRecipes((r) => ({ ...r, grocery: onlyTicked ? r.grocery.filter((g) => !g.done) : [] })),
    [updateRecipes],
  )
  /** Import recipes (Step 91), worked out against the latest data. */
  const importRecipes = useCallback(
    (file) => {
      withImportCopy('Recipes', (d) => d)
      updateRecipes((r) => recipeRules.applyRecipesImport(r, recipeRules.planRecipesImport(r, file), file))
    },
    [withImportCopy, updateRecipes],
  )

  // ---------- Notes (Step 80) ----------
  const updateNotes = useCallback((fn) => setData((d) => ({ ...d, notes: fn(d.notes ?? []) })), [])
  const addNote = useCallback(
    (fields) => {
      const note = noteRules.createNote(fields)
      updateNotes((ns) => [...ns, note])
      return note
    },
    [updateNotes],
  )
  const editNote = useCallback(
    (id, fields) => updateNotes((ns) => ns.map((n) => (n.id === id ? noteRules.updateNote(n, fields) : n))),
    [updateNotes],
  )
  const deleteNote = useCallback((id) => trashFrom('note', id), [trashFrom])
  /** A new note you left empty: gone without a trace (Step 216). */
  const discardNote = useCallback((id) => updateNotes((ns) => ns.filter((n) => n.id !== id)), [updateNotes])
  /** Make a task from a note (its title, text, day and category); the note remembers the task. */
  const makeTaskFromNote = useCallback(
    (note) => {
      const task = createTask(noteRules.noteToTaskFields(note))
      setData((d) => ({
        ...d,
        tasks: [...d.tasks, task],
        notes: (d.notes ?? []).map((n) => (n.id === note.id ? noteRules.updateNote(n, { taskId: task.id }) : n)),
      }))
      return task
    },
    [],
  )

  // ---------- Health log & workout routine (Step 43) ----------
  const updateHealth = useCallback((fn) => setData((d) => ({ ...d, health: fn(d.health) })), [])
  const saveHealthDay = useCallback(
    (date, values) => updateHealth((h) => ({ ...h, entries: healthRules.saveEntry(h.entries, date, values) })),
    [updateHealth],
  )
  const deleteHealthDay = useCallback((id) => trashFrom('health', id), [trashFrom])
  /** Tick or untick the planned workout for a day, keeping the rest of that day's log. */
  const setWorkoutDone = useCallback(
    (date, done) =>
      updateHealth((h) => ({ ...h, entries: healthRules.saveEntry(h.entries, date, { ...healthRules.entryFor(h.entries, date), workoutDone: done }) })),
    [updateHealth],
  )
  const setWorkoutEnabled = useCallback((enabled) => updateHealth((h) => ({ ...h, workout: { ...h.workout, enabled } })), [updateHealth])
  const setWorkoutDay = useCallback(
    (index, day) => updateHealth((h) => ({ ...h, workout: healthRules.setWorkoutDay(h.workout, index, day) })),
    [updateHealth],
  )
  const importWorkout = useCallback(
    (days) => {
      withImportCopy('Workout routine', (d) => d)
      updateHealth((h) => ({ ...h, workout: healthRules.applyWorkoutImport(h.workout, days) }))
    },
    [withImportCopy, updateHealth],
  )

  // ---------- Travel (Step 44) ----------
  // Desktop Dashboard layout (null = back to the starting layout).
  const setDashboard = useCallback((layout) => setData((d) => ({ ...d, dashboard: layout })), [])
  const updateTravel = useCallback((fn) => setData((d) => ({ ...d, travel: fn(d.travel) })), [])
  const addTrip = useCallback((fields) => updateTravel((t) => ({ ...t, trips: [...t.trips, travelRules.createTrip(fields)] })), [updateTravel])
  const editTrip = useCallback(
    (id, fields) => updateTravel((t) => ({ ...t, trips: t.trips.map((x) => (x.id === id ? travelRules.updateTrip(x, fields) : x)) })),
    [updateTravel],
  )
  const deleteTrip = useCallback((id) => trashFrom('trip', id), [trashFrom])
  const addBucketItem = useCallback(
    (fields) => updateTravel((t) => ({ ...t, bucket: [...t.bucket, travelRules.createBucketItem(fields)] })),
    [updateTravel],
  )
  const editBucketItem = useCallback(
    (id, fields) => updateTravel((t) => ({ ...t, bucket: t.bucket.map((x) => (x.id === id ? travelRules.updateBucketItem(x, fields) : x)) })),
    [updateTravel],
  )
  const toggleBucketItem = useCallback(
    (id) => updateTravel((t) => ({ ...t, bucket: t.bucket.map((x) => (x.id === id ? travelRules.toggleBucketDone(x, todayKey()) : x)) })),
    [updateTravel],
  )
  const deleteBucketItem = useCallback((id) => trashFrom('bucket', id), [trashFrom])
  const toggleVisitedState = useCallback((state) => updateTravel((t) => ({ ...t, places: travelRules.toggleState(t.places, state) })), [updateTravel])
  const addVisitedCountry = useCallback((country) => updateTravel((t) => ({ ...t, places: travelRules.addCountry(t.places, country) })), [updateTravel])
  const removeVisitedCountry = useCallback((name) => updateTravel((t) => ({ ...t, places: travelRules.removeCountry(t.places, name) })), [updateTravel])
  // Travel Log (Step 131): places you've been and experiences
  const addStop = useCallback((fields) => updateTravel((t) => logRules.addStop(t, fields)), [updateTravel])
  const addTripToLog = useCallback((stop, exps) => updateTravel((t) => logRules.addTripToLog(t, stop, exps)), [updateTravel])
  const editStop = useCallback((id, fields) => updateTravel((t) => logRules.editStop(t, id, fields)), [updateTravel])
  const deleteStop = useCallback((id) => trashFrom('stop', id), [trashFrom])
  const addExperience = useCallback((fields) => updateTravel((t) => logRules.addExperience(t, fields)), [updateTravel])
  const editExperience = useCallback((id, fields) => updateTravel((t) => logRules.editExperience(t, id, fields)), [updateTravel])
  const deleteExperience = useCallback((id) => trashFrom('experience', id), [trashFrom])
  /** Step 289: where trips start from, and a place put on the Map by hand (the changes are in lib/atlas/saved.js). */
  const changeAtlas = useCallback((fn) => updateTravel((t) => ({ ...t, atlas: fn(t.atlas) })), [updateTravel])
  /** Import travel, worked out against the latest data. */
  const importTravel = useCallback(
    (file) => withImportCopy('Travel', (d) => ({ ...d, travel: travelRules.applyTravelImport(d.travel, travelRules.planTravelImport(d.travel, file)) })),
    [withImportCopy],
  )

  /** The Money Vault (Step 262): older years from a file, and a row's category. */
  const importVault = useCallback((file) => withImportCopy('Older years of money', (d) => ({ ...d, moneyVault: vaultRules.applyVaultImport(d.moneyVault, file) })), [withImportCopy])
  const setVaultCategory = useCallback((row, category, everyOne) => setData((d) => ({ ...d, moneyVault: vaultRules.setVaultCategory(d.moneyVault, row, category, everyOne) })), [])

  /** Import chores (Step 42): a routine's steps and repeating tasks, worked out against the latest data. */
  const importChores = useCallback(
    (file) => withImportCopy('Chores', (d) => ({ ...d, ...applyChoresImport(d, planChoresImport(d, file)) })),
    [withImportCopy],
  )

  const deleteTask = useCallback((id) => trashFrom('task', id), [trashFrom])

  // ---------- Projects ----------
  /** `sessions` (Step 290): the ones to start it with, from a template or another project. */
  const addProject = useCallback((fields, sessions = []) => {
    const project = createProject(fields)
    setData((d) => ({ ...d, projects: [...d.projects, project], tasks: sessions.length ? [...d.tasks, ...paceRules.sessionTasks(sessions, project.id, d.settings.defaultCategory)] : d.tasks }))
    return project
  }, [])

  // Step 290: projects at your own pace (the rules are in lib/ownPace.js).
  const changeProject = useCallback((id, fn) => setData((d) => ({ ...d, projects: d.projects.map((p) => (p.id === id ? fn(p) : p)) })), [])
  const pauseProject = useCallback((id, paused) => changeProject(id, (p) => paceRules.setPaused(p, paused)), [changeProject])
  const addProjectNote = useCallback((id, note) => changeProject(id, (p) => paceRules.addNote(p, note)), [changeProject])
  const editProjectNote = useCallback((id, noteId, text) => changeProject(id, (p) => paceRules.editNote(p, noteId, text)), [changeProject])
  const scheduleSession = useCallback((id, day, time) => updateTasks((tasks) => paceRules.scheduleSession(tasks, id, day, time)), [updateTasks])
  const importProject = useCallback((file) => withImportCopy('Project', (d) => applyProjectImport(d, file)), [withImportCopy])

  const editProject = useCallback((id, fields) => {
    setData((d) => ({
      ...d,
      projects: d.projects.map((p) =>
        p.id === id
          ? {
              ...p,
              ownPace: fields.ownPace === true || undefined,
              paused: (fields.ownPace === true && p.paused) || undefined,
              startedOn: (fields.ownPace === true ? (isValidDateKey(fields.startedOn) ? fields.startedOn : null) : p.startedOn) || undefined,
              name: fields.name.trim(),
              color: PROJECT_COLORS.includes(fields.color) ? fields.color : p.color,
              description: (fields.description ?? '').trim(),
              targetDate: isValidDateKey(fields.targetDate) ? fields.targetDate : null,
              updatedAt: new Date().toISOString(),
            }
          : p,
      ),
    }))
  }, [])

  /** Change the Air Force page (Step 225): `change` gets its data and returns the new one. */
  const updateAirforce = useCallback((change) => {
    setData((d) => ({ ...d, airforce: change(d.airforce ?? newAirforce()) }))
  }, [])

  // Your own calendar events and categories (Step 232).
  const updateCalendar = useCallback((change) => setData((d) => ({ ...d, calendar: change(d.calendar ?? emptyCalendar()) })), [])
  const deleteEvent = useCallback((id) => trashFrom('event', id), [trashFrom])
  const copyGoogleCalendar = useCallback(
    (calendars, entries) => withImportCopy('Google Calendar', (d) => ({ ...d, calendar: copyFromGoogle(d.calendar ?? emptyCalendar(), calendars, entries) })),
    [withImportCopy],
  )

  /** Mark a project complete, or reopen it. */
  const toggleProjectComplete = useCallback((id) => {
    const now = new Date()
    setData((d) => ({
      ...d,
      projects: d.projects.map((p) =>
        p.id === id ? toggleProject(p, now) : p,
      ),
    }))
  }, [])

  /** Delete a project. Its tasks are kept and become "No project". */
  const deleteProject = useCallback((id) => trashFrom('project', id), [trashFrom])
  /** Or along with its open tasks; and several tasks at once (Step 294). */
  const deleteProjectAndTasks = useCallback((id) => {
    const at = new Date().toISOString()
    setData((d) => trashProjectAndTasks(d, id, at))
    setJustDeleted({ kind: 'project', at })
  }, [])
  const deleteTasks = useCallback((ids) => {
    const at = new Date().toISOString()
    setData((d) => trashTasks(d, ids, at))
    setJustDeleted({ kind: 'task', at })
  }, [])

  // ---------- Categories ----------
  const addCategory = useCallback((fields) => {
    setData((d) => ({ ...d, categories: addCategoryTo(d.categories, fields) }))
  }, [])

  const editCategory = useCallback((id, fields) => {
    setData((d) => ({ ...d, categories: editCategoryIn(d.categories, id, fields) }))
  }, [])

  const moveCategory = useCallback((id, direction) => {
    setData((d) => ({ ...d, categories: moveCategoryIn(d.categories, id, direction) }))
  }, [])

  /** Delete a category; its tasks move to `moveTo`. */
  const deleteCategory = useCallback((id, moveTo) => {
    setData((d) => {
      const result = deleteCategoryFrom(d.categories, d.tasks, id, moveTo, d.settings.defaultCategory)
      if (result.categories === d.categories) return d
      // Habits using the deleted category move too.
      const habits = d.habits.map((h) => (h.category === id ? { ...h, category: moveTo } : h))
      const notes = (d.notes ?? []).map((n) => (n.category === id ? { ...n, category: moveTo } : n))
      return { ...d, ...result, habits, notes }
    })
  }, [])

  // ---------- Habits ----------
  const updateHabits = useCallback((fn) => setData((d) => ({ ...d, habits: fn(d.habits) })), [])

  const addHabit = useCallback((fields) => updateHabits((hs) => [...hs, createHabit(fields)]), [updateHabits])

  const editHabit = useCallback(
    (id, fields) =>
      updateHabits((hs) =>
        hs.map((h) => (h.id === id ? normalizeHabit({ ...h, ...fields, id: h.id, log: h.log, createdAt: h.createdAt, was: pastTargets(h, fields, todayKey()) }) ?? h : h)),
      ),
    [updateHabits],
  )

  /** Add an amount (negative to take away) to a habit on a day. */
  const logHabit = useCallback(
    (id, dateKey, amount) => updateHabits((hs) => hs.map((h) => (h.id === id ? logHabitOn(h, dateKey, amount, todayKey()) : h))),
    [updateHabits],
  )

  const toggleHabitArchived = useCallback(
    (id) => updateHabits((hs) => hs.map((h) => (h.id === id ? { ...h, archived: !h.archived } : h))),
    [updateHabits],
  )

  const moveHabit = useCallback((id, direction) => updateHabits((hs) => moveHabitIn(hs, id, direction)), [updateHabits])

  const deleteHabit = useCallback((id) => trashFrom('habit', id), [trashFrom])

  // ---------- Routines ----------
  const updateRoutines = useCallback((fn) => setData((d) => ({ ...d, routines: fn(d.routines) })), [])

  const addRoutine = useCallback((fields) => updateRoutines((rs) => [...rs, createRoutine(fields)]), [updateRoutines])

  const editRoutine = useCallback(
    (id, fields) => updateRoutines((rs) => rs.map((r) => (r.id === id ? editRoutineIn(r, fields) : r))),
    [updateRoutines],
  )

  const toggleRoutineStep = useCallback(
    (id, dateKey, stepId) => updateRoutines((rs) => rs.map((r) => (r.id === id ? toggleStepOn(r, dateKey, stepId) : r))),
    [updateRoutines],
  )

  const deleteRoutine = useCallback((id) => trashFrom('routine', id), [trashFrom])

  // ---------- Budget ----------
  const updateBudget = useCallback((fn) => setData((d) => ({ ...d, budget: fn(d.budget) })), [])

  const setPlanned = useCallback(
    (month, categoryId, amount) => updateBudget((b) => budgetRules.setPlanned(b, month, categoryId, amount, todayKey().slice(0, 7))),
    [updateBudget],
  )

  /** Category changes return an error message (e.g. a duplicate name), or null when saved. */
  // Step 216: `change` runs again on the newest money when something else (a spreadsheet read, a sync, another
  // change) came in since this screen was drawn. Saving the older result would undo that.
  const applyBudgetChange = (change) => {
    const seen = data.budget
    const result = change(seen)
    if (result.budget) updateBudget((b) => (b === seen ? result.budget : change(b).budget ?? b))
    return result.error ?? null
  }
  const addBudgetCategory = (fields) => applyBudgetChange((b) => budgetRules.addBudgetCategory(b, fields))
  const editBudgetCategory = (id, fields) => {
    const change = (b) => budgetRules.editBudgetCategory(b, id, fields)
    const old = data.budget.categories.find((c) => c.id === id)?.name
    // What the Card Guide counts the category as goes by its name too.
    if (old && change(data.budget).budget) setData((d) => ({ ...d, cardRewards: cardRules.renameMatching(d.cardRewards, old, fields.name) }))
    return applyBudgetChange(change)
  }

  const deleteBudgetCategory = useCallback((id) => trashing('budgetCategory', (d) => ({ ...d, budget: budgetRules.deleteBudgetCategory(d.budget, id) })), [trashing])

  /** Replace all transactions with a new import (the CSV is the whole ledger). */
  const importTransactions = useCallback(
    (transactions) => {
      withImportCopy('Transactions', (d) => d)
      updateBudget((b) => budgetRules.replaceTransactions(b, transactions))
    },
    [withImportCopy, updateBudget],
  )

  /** Step 186: take out the extra copies of spreadsheet transactions (undo: Settings → Backups). */
  const removeDoubledTransactions = useCallback(() => withImportCopy('Extra copies', (d) => ({ ...d, budget: removeDoubles(d.budget) })), [withImportCopy])

  /** The live spreadsheet: link it, update its transactions, or unlink it. */
  const connectSheet = useCallback(
    (sheet, transactions) => updateBudget((b) => budgetRules.connectSheet(b, sheet, transactions)),
    [updateBudget],
  )
  const disconnectSheet = useCallback(() => updateBudget((b) => budgetRules.disconnectSheet(b)), [updateBudget])
  const reconnectSheet = useCallback(() => updateBudget((b) => budgetRules.reconnectSheet(b)), [updateBudget])
  const markMoneyCopied = useCallback((when) => updateBudget((b) => budgetRules.markCopied(b, when)), [updateBudget])
  // Step 106: remove the numbers copied from the spreadsheet that only cover past months (reports and year summary).
  /** Step 212: a charge alert (or found subscription) you've dealt with. */
  const setChargeOk = useCallback((id, on) => updateBudget((b) => chargeOk(b, id, on)), [updateBudget])
  /** Step 207: remember how everything is now, for "Undo last import". */
  const keepCopyBefore = useCallback((label) => withImportCopy(label, (d) => d), [withImportCopy])
  const clearSheetCopies = useCallback(() => updateBudget((b) => budgetRules.clearSheetCopies(b)), [updateBudget])
  const replaceFinance = useCallback(
    (finance) => setData((d) => ({ ...d, budget: budgetRules.replaceFinance(d.budget, finance, { keepApp: d.settings.moneySource === 'app' }) })),
    [],
  )

  const importBudgetPlan = useCallback(
    (file) => {
      withImportCopy('Budget plan', (d) => d)
      updateBudget((b) => budgetRules.applyPlanFile(b, file))
    },
    [withImportCopy, updateBudget],
  )

  // Step 103: accounts and the monthly check-in. Add and change return an error message or null.
  const addAccount = (fields) => applyBudgetChange((b) => accountRules.addAccount(b, fields, todayKey()))
  const editAccount = (id, fields) =>
    applyBudgetChange((b) => {
      const r = accountRules.editAccount(b, id, fields, todayKey())
      // Step 194: a loan's new balance goes into the payoff plan too.
      return r.budget && 'balance' in fields ? { ...r, budget: planRules.loansFollowAccounts(r.budget, [id], todayKey()) } : r
    })
  const closeAccount = useCallback((id, closed = true) => updateBudget((b) => accountRules.setClosed(b, id, closed)), [updateBudget])
  const checkInBalances = useCallback((values) => updateBudget((b) => planRules.loansFollowAccounts(accountRules.applyCheckIn(b, values, todayKey()), Object.keys(values), todayKey())), [updateBudget])

  // Step 104: goals, debt, investments and the card rotation kept in the app.
  /** Goals, debts and investments may still be the spreadsheet's until one is changed, so they're taken over first. */
  const trashPlan = (kind, remove) => {
    updateBudget((b) => (b.moneyPlans ? b : { ...b, moneyPlans: planRules.seedMoneyPlans(b, todayKey()) }))
    trashing(kind, (d) => ({ ...d, budget: remove(d.budget) }))
  }
  const moneyPlans = {
    saveGoal: (id, fields) => applyBudgetChange((b) => planRules.saveGoal(b, id, fields, todayKey())),
    deleteGoal: (id) => trashPlan('goal', (b) => planRules.deleteGoal(b, id, todayKey())),
    addToGoal: (id, amount) => updateBudget((b) => planRules.addToGoal(b, id, amount, todayKey())),
    takeSheetDebts: () => updateBudget((b) => planRules.takeSheetDebts(b, todayKey())),
    setDebtPlan: (fields) => updateBudget((b) => planRules.setDebtPlan(b, fields, todayKey())),
    setDebtDetails: (accountId, fields) => updateBudget((b) => planRules.setDebtDetails(b, accountId, fields, todayKey())),
    saveLoan: (id, fields) => applyBudgetChange((b) => planRules.saveLoan(b, id, fields, todayKey())),
    deleteLoan: (id) => trashPlan('loan', (b) => planRules.deleteLoan(b, id, todayKey())),
    setInvestDetails: (accountId, fields) => updateBudget((b) => planRules.setInvestDetails(b, accountId, fields, todayKey())),
    saveHolding: (id, fields) => applyBudgetChange((b) => planRules.saveHolding(b, id, fields, todayKey())),
    deleteHolding: (id) => trashPlan('holding', (b) => planRules.deleteHolding(b, id, todayKey())),
    setRotation: (month, card) => updateBudget((b) => planRules.setRotation(b, month, card, todayKey())),
    setCardRewards: (card, fields) => updateBudget((b) => planRules.setCardRewards(b, card, fields, todayKey())),
  }

  // Step 102: entering money in the app.
  // Batch 1 (item 14): store rules are retired. Rules saved before stay in the data, unused.
  // Step 129: the form's Trip box comes in as fields.trip (a trip id, or null for none; left out = no change).
  const withTrip = (d, before, budget, tripId) => {
    const had = new Set(d.budget.transactions.map((t) => t.id))
    const saved = before ? budget.transactions.find((t) => t.id === before.id) : budget.transactions.find((t) => !had.has(t.id))
    let trips = d.travel.trips
    if (saved && before) trips = spendRules.followKeys(trips, d.budget.transactions, budget.transactions)
    if (saved && tripId !== undefined && saved.type !== 'transfer') trips = spendRules.linkKey(trips, spendRules.txKey(saved, budget.transactions), tripId)
    return trips === d.travel.trips ? { ...d, budget } : { ...d, budget, travel: { ...d.travel, trips } }
  }
  const addTransaction = useCallback(
    ({ trip, ...fields }) => setData((d) => withTrip(d, null, txRules.addTransaction(d.budget, fields), trip)),
    [],
  )
  const editTransaction = useCallback(
    (id, { trip, ...fields }) =>
      setData((d) => withTrip(d, d.budget.transactions.find((t) => t.id === id), txRules.editTransaction(d.budget, id, fields), trip)),
    [],
  )
  const linkTripSpending = useCallback(
    (key, tripId) => updateTravel((t) => ({ ...t, trips: spendRules.linkKey(t.trips, key, tripId) })),
    [updateTravel],
  )
  const dismissTripSpending = useCallback(
    (key, tripId) => updateTravel((t) => ({ ...t, trips: spendRules.dismissKey(t.trips, key, tripId) })),
    [updateTravel],
  )
  const deleteTransaction = useCallback((id) => trashFrom('transaction', id), [trashFrom])
  const addBankTransactions = useCallback(
    (plan, layoutKey, layout) => updateBudget((b) => bankRules.addBankTransactions(b, plan, layoutKey, layout)),
    [updateBudget],
  )

  const updateSettings = useCallback((changes) => {
    setData((d) => ({ ...d, settings: { ...d.settings, ...changes } }))
  }, [])

  /**
   * Replace everything with data from sync. `base` (Step 179) is the data sync started from: anything
   * changed here since then, while it was downloading, is kept.
   */
  const replaceAll = useCallback((newData, base = null) => {
    setData((d) => (base === null || d === base ? newData : mergeData(base, d, newData).data))
  }, [])
  /** Step 121: restoring a backup keeps a copy of the data from just before, so it can be undone. */
  const restoreAll = useCallback((newData) => withImportCopy('Restore from backup', () => newData), [withImportCopy])

  return {
    data,
    startedUnsure: initial.unsure,
    loadProblem,
    dismissLoadProblem: () => setLoadProblem(null),
    saveFailed,
    retrySave,
    importCopy,
    undoImport,
    addTask,
    editTask,
    toggleComplete,
    toggleSubtask,
    setStatus,
    deleteTask,
    moveTask,
    pauseProject,
    addProjectNote,
    editProjectNote,
    scheduleSession,
    importProject,
    rescheduleTask,
    importBills,
    addBill,
    editBill,
    deleteBill,
    justDeleted,
    restoreTrash,
    changeForClaude,
    changeForJarvis,
    changeForClose,
    emptyTrash,
    deleteMoment,
    payBill,
    undoBillPayment,
    moveBills,
    addDate,
    editDate,
    deleteDate,
    updateCalendar,
    deleteEvent,
    copyGoogleCalendar,
    markDateDone,
    undoDateDone,
    importDates,
    importChores,
    addTrip,
    editTrip,
    deleteTrip,
    linkTripSpending,
    dismissTripSpending,
    addBucketItem,
    editBucketItem,
    toggleBucketItem,
    deleteBucketItem,
    toggleVisitedState,
    addVisitedCountry,
    removeVisitedCountry,
    importTravel,
    importVault,
    setVaultCategory,
    addStop,
    addTripToLog,
    editStop,
    deleteStop,
    addExperience,
    editExperience,
    deleteExperience,
    changeAtlas,
    importBooks,
    updateYearReviews,
    updateMoments,
    addRecipe,
    setCardRates,
    markRatesChecked,
    changeCardPlan,
    setCardMatching,
    editRecipe,
    deleteRecipe,
    setMealPlanCell,
    clearMealPlan,
    addRecipesToGrocery,
    addGroceryItem,
    toggleGroceryItem,
    removeGroceryItem,
    clearGrocery,
    importRecipes,
    setDashboard,
    saveHealthDay,
    deleteHealthDay,
    setWorkoutDone,
    setWorkoutEnabled,
    setWorkoutDay,
    importWorkout,
    addProject,
    editProject,
    toggleProjectComplete,
    deleteProject,
    deleteProjectAndTasks,
    deleteTasks,
    updateAirforce,
    addCategory,
    editCategory,
    moveCategory,
    deleteCategory,
    mergePaychecks,
    addPayLines,
    setLeftoverRule,
    editPaycheck,
    planPayMonth,
    removePayMonth,
    addPayLine,
    editPayLine,
    deletePayLine,
    addBook,
    editBook,
    deleteBook,
    setBookGoal,
    addNote,
    editNote,
    deleteNote,
    discardNote,
    makeTaskFromNote,
    addHabit,
    editHabit,
    logHabit,
    toggleHabitArchived,
    moveHabit,
    deleteHabit,
    addRoutine,
    editRoutine,
    toggleRoutineStep,
    deleteRoutine,
    setPlanned,
    addBudgetCategory,
    editBudgetCategory,
    deleteBudgetCategory,
    importTransactions,
    removeDoubledTransactions,
    setChargeOk,
    importBudgetPlan,
    addTransaction,
    editTransaction,
    addAccount,
    editAccount,
    closeAccount,
    checkInBalances,
    moneyPlans,
    deleteTransaction,
    addBankTransactions,
    connectSheet,
    disconnectSheet,
    reconnectSheet,
    markMoneyCopied,
    clearSheetCopies,
    keepCopyBefore,
    replaceFinance,
    updateSettings,
    replaceAll,
    restoreAll,
  }
}
