// The top-level app: puts the sidebar, the current screen, and pop-ups together.

import { useState } from 'react'
import { usePlannerData } from './hooks/usePlannerData'
import { useNow } from './hooks/useNow'
import { todayKey } from './lib/dates'
import { countTodayRemaining, getUpcomingGroups } from './lib/tasks'
import { Sidebar } from './components/Sidebar'
import { CompletedView, TodayView, UpcomingView, SettingsView } from './components/Views'
import { TaskForm } from './components/TaskForm'
import { ConfirmDialog } from './components/Modal'

export default function App() {
  const planner = usePlannerData()
  const { data } = planner
  const now = useNow()
  const today = todayKey(now)

  const [view, setView] = useState('today') // the app always opens on Today
  const [form, setForm] = useState(null) // null | { task } | { defaultDueDate }
  const [toDelete, setToDelete] = useState(null)

  const counts = {
    today: countTodayRemaining(data.tasks, today),
    upcoming: getUpcomingGroups(data.tasks, today).reduce((n, g) => n + g.tasks.length, 0),
  }

  const itemProps = {
    onToggle: planner.toggleComplete,
    onToggleSubtask: planner.toggleSubtask,
    onSetStatus: planner.setStatus,
    onEdit: (task) => setForm({ task }),
    onDelete: (task) => setToDelete(task),
  }
  const onAdd = (defaultDueDate) => setForm({ defaultDueDate })

  return (
    <div className="app">
      <Sidebar view={view} onSelect={setView} counts={counts} />

      <main className="main">
        {planner.loadProblem && (
          <div className="notice tone-danger" role="alert">
            {planner.loadProblem}{' '}
            <button type="button" className="text-button" onClick={planner.dismissLoadProblem}>
              Dismiss
            </button>
          </div>
        )}
        {planner.saveFailed && (
          <div className="notice tone-danger" role="alert">
            Your latest change could not be saved in this browser. Download a backup from Settings to be safe.
          </div>
        )}

        {view === 'today' && (
          <TodayView
            tasks={data.tasks}
            name={data.settings.name}
            now={now}
            onAdd={onAdd}
            onGoToSettings={() => setView('settings')}
            {...itemProps}
          />
        )}
        {view === 'upcoming' && <UpcomingView tasks={data.tasks} now={now} onAdd={onAdd} {...itemProps} />}
        {view === 'completed' && <CompletedView tasks={data.tasks} now={now} {...itemProps} />}
        {view === 'settings' && (
          <SettingsView data={data} onUpdateSettings={planner.updateSettings} onReplaceAll={planner.replaceAll} />
        )}
      </main>

      {form && (
        <TaskForm
          key={form.task?.id ?? 'new'}
          task={form.task}
          defaultDueDate={form.defaultDueDate}
          onClose={() => setForm(null)}
          onSave={(fields) => {
            if (form.task) planner.editTask(form.task.id, fields)
            else planner.addTask(fields)
            setForm(null)
          }}
          onDelete={() => {
            setToDelete(form.task)
            setForm(null)
          }}
        />
      )}

      {toDelete && (
        <ConfirmDialog
          title="Delete task?"
          message={`"${toDelete.title}" will be permanently deleted.`}
          onCancel={() => setToDelete(null)}
          onConfirm={() => {
            planner.deleteTask(toDelete.id)
            setToDelete(null)
          }}
        />
      )}
    </div>
  )
}
