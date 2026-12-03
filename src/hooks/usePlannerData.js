// The app's "memory": holds all tasks and settings, and saves every change
// to browser storage automatically.

import { useCallback, useEffect, useRef, useState } from 'react'
import { loadData, saveData } from '../lib/storage'
import { todayKey } from '../lib/dates'
import { normalizeRepeat, withAnchor } from '../lib/repeat'
import { createTask, normalizeSubtasks, setTaskStatus, toggleTaskCompletion } from '../lib/tasks'
import { createProject, PROJECT_COLORS } from '../lib/projects'
import { moveTaskTo } from '../lib/planner'
import {
  addCategory as addCategoryTo,
  deleteCategory as deleteCategoryFrom,
  editCategory as editCategoryIn,
  moveCategory as moveCategoryIn,
} from '../lib/categories'
import { normalizeDuration, normalizeTime } from '../lib/time'
import { isValidDateKey } from '../lib/dates'

export function usePlannerData() {
  const [initial] = useState(() => loadData())
  const [data, setData] = useState(initial.data)
  const [loadProblem, setLoadProblem] = useState(initial.problem)
  const [saveFailed, setSaveFailed] = useState(false)
  const firstRun = useRef(true)

  // Save after every change (skip the very first render — nothing changed yet).
  useEffect(() => {
    if (firstRun.current) {
      firstRun.current = false
      return
    }
    setSaveFailed(!saveData(data))
  }, [data])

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
            t.repeat && repeat && dueDate === t.dueDate && t.repeat.unit === repeat.unit && t.repeat.interval === repeat.interval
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

  const deleteTask = useCallback(
    (id) => updateTasks((tasks) => tasks.filter((t) => t.id !== id)),
    [updateTasks],
  )

  // ---------- Projects ----------
  const addProject = useCallback((fields) => {
    const project = createProject(fields)
    setData((d) => ({ ...d, projects: [...d.projects, project] }))
    return project
  }, [])

  const editProject = useCallback((id, fields) => {
    setData((d) => ({
      ...d,
      projects: d.projects.map((p) =>
        p.id === id
          ? {
              ...p,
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

  /** Mark a project complete, or reopen it. */
  const toggleProjectComplete = useCallback((id) => {
    const stamp = new Date().toISOString()
    setData((d) => ({
      ...d,
      projects: d.projects.map((p) =>
        p.id === id ? { ...p, completed: !p.completed, completedAt: p.completed ? null : stamp, updatedAt: stamp } : p,
      ),
    }))
  }, [])

  /** Delete a project. Its tasks are kept and become "No project". */
  const deleteProject = useCallback((id) => {
    setData((d) => ({
      ...d,
      projects: d.projects.filter((p) => p.id !== id),
      tasks: d.tasks.map((t) => (t.projectId === id ? { ...t, projectId: null } : t)),
    }))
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
    setData((d) => ({ ...d, ...deleteCategoryFrom(d.categories, d.tasks, id, moveTo, d.settings.defaultCategory) }))
  }, [])

  const updateSettings = useCallback((changes) => {
    setData((d) => ({ ...d, settings: { ...d.settings, ...changes } }))
  }, [])

  /** Replace everything with data from a backup file. */
  const replaceAll = useCallback((newData) => {
    setData(newData)
  }, [])

  return {
    data,
    loadProblem,
    dismissLoadProblem: () => setLoadProblem(null),
    saveFailed,
    addTask,
    editTask,
    toggleComplete,
    toggleSubtask,
    setStatus,
    deleteTask,
    moveTask,
    addProject,
    editProject,
    toggleProjectComplete,
    deleteProject,
    addCategory,
    editCategory,
    moveCategory,
    deleteCategory,
    updateSettings,
    replaceAll,
  }
}
