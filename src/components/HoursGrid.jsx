// The Planner's "Hours" view: days across the top, hours down the side, and each
// timed task drawn as a block as tall as its duration.
// - Drag a block to another day or time (snaps to 15 minutes).
// - Drag a block's bottom edge to change its duration.
// - Click an empty slot to add a task at that day and time.
// - Tasks with no time sit in the "Anytime" strip at the top of each day.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { getPriority } from '../lib/constants'
import { fromDateKey } from '../lib/dates'
import { describeRepeat } from '../lib/repeat'
import { isOpen } from '../lib/tasks'
import { formatDuration, formatTime, formatTimeRange, plannedTime } from '../lib/time'
import {
  DAY_MINUTES,
  DEFAULT_START_HOUR,
  SHOWN_DURATION,
  SNAP,
  blockSpan,
  hourLabel,
  layoutDay,
  snap,
  toClock,
  toMinutes,
} from '../lib/timegrid'
import { CheckIcon, PlusIcon, RepeatIcon } from './Icons'

export const HOUR_HEIGHT = 48 // pixels per hour
const WHOLE_DAY = { from: 0, to: DAY_MINUTES, px: HOUR_HEIGHT / 60 } // the minutes drawn, and the pixels each one is tall
const WAKING = { from: 6 * 60, to: 22 * 60 } // in the Heirloom nothing scrolls: these hours share the height of the page
const FOLD = 44 // pixels: the gap at the book's spine, so no day lies across it
const MOST_ANYTIME = 4
const MIN_BLOCK = 20 // pixels: a 15-minute block is drawn a little taller so its name can be read
const DRAG_THRESHOLD = 4 // pixels the pointer must move before it counts as a drag

const fmt = (key, options) => fromDateKey(key).toLocaleDateString(undefined, options)
const longDay = (key) => fmt(key, { weekday: 'long', month: 'long', day: 'numeric' })
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))
const timeText = (task) => (task.duration ? formatTimeRange(task.time, task.duration) : formatTime(task.time))

/** The minute under the pointer inside a day column. */
function minuteAt(col, clientY, { from, px }) {
  return from + (clientY - col.getBoundingClientRect().top) / px
}

/** The hours the book shows: the waking ones, and further out when a task or the present is earlier or later. */
function bookHours(dayKeys, days, nowMin) {
  const spans = dayKeys.flatMap((key) => [...days[key].tasks, ...days[key].previews.map((p) => p.task)]).filter((t) => t.time).map(blockSpan)
  if (nowMin !== null) spans.push({ start: nowMin, end: nowMin })
  return {
    from: Math.min(WAKING.from, ...spans.map((s) => Math.floor(s.start / 60) * 60)),
    to: Math.max(WAKING.to, ...spans.map((s) => Math.min(DAY_MINUTES, Math.ceil((s.end + 1) / 60) * 60))),
  }
}

/** What the pointer is over while dragging: a day column, an "Anytime" strip, or nothing. */
function dropTargetAt(x, y) {
  for (const el of document.elementsFromPoint(x, y)) {
    if (el.dataset?.hourCol) return { col: el, day: el.dataset.hourCol }
    if (el.dataset?.anytime) return { anytime: true, day: el.dataset.anytime }
  }
  return null
}

export function HoursGrid({ dayKeys, days, markers, today, now, onToggle, onEdit, onAdd, onReschedule, book = false }) {
  const scrollRef = useRef(null)
  const dragRef = useRef(null)
  const suppressClick = useRef(false)
  const stopListening = useRef(null) // removes the page-wide mouse listeners of a drag
  const [drag, setDrag] = useState(null)
  const [hover, setHover] = useState(null) // { day, start } of the empty slot under the mouse
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const nowRef = useRef(nowMin)
  useEffect(() => {
    nowRef.current = nowMin
  }, [nowMin])
  const showsToday = dayKeys.includes(today)
  const [allHours, setAllHours] = useState(false)
  const [allAnytime, setAllAnytime] = useState(false)
  const [tall, setTall] = useState(520) // pixels there are for the hours, in the book
  const shown = book ? (allHours ? { from: 0, to: DAY_MINUTES } : bookHours(dayKeys, days, showsToday ? nowMin : null)) : null
  const scale = book ? { ...shown, px: tall / (shown.to - shown.from) } : WHOLE_DAY
  // In the book the hours take what is left of the page under the "Anytime" strips.
  useLayoutEffect(() => {
    const body = scrollRef.current?.querySelector('.hours-body')
    const page = book && body?.closest('.main')
    if (!page) return undefined
    const measure = () => setTall(Math.max(220, Math.floor(page.getBoundingClientRect().bottom - 58 - body.getBoundingClientRect().top)))
    measure()
    const sized = new ResizeObserver(measure)
    sized.observe(page)
    sized.observe(scrollRef.current.querySelector('.hours-top'))
    return () => sized.disconnect()
  }, [book])
  const rangeKey = dayKeys.join()

  // Open scrolled to 6 AM, or near the current time when today is shown.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || book) return
    // Start on a whole hour, a little above its line, so that hour's label isn't half hidden.
    const hour = showsToday ? Math.max(0, Math.floor((nowRef.current - 120) / 60)) : DEFAULT_START_HOUR
    el.scrollTop = Math.max(0, hour * HOUR_HEIGHT - 10)
  }, [rangeKey, showsToday, book])

  const update = (next) => {
    dragRef.current = next
    setDrag(next)
  }

  useEffect(() => () => stopListening.current?.(), [])

  // Esc cancels a drag.
  useEffect(() => {
    if (!drag) return
    const onKey = (e) => {
      if (e.key === 'Escape') {
        suppressClick.current = true
        setTimeout(() => (suppressClick.current = false), 0)
        stopListening.current?.()
        dragRef.current = null
        setDrag(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drag])

  /** Start dragging a task (a block, or a chip from the Anytime strip). */
  const startDrag = (e, task, mode) => {
    if (e.button !== 0 || !isOpen(task)) return
    e.stopPropagation()
    const col = e.currentTarget.closest('[data-hour-col]')
    const span = task.time ? blockSpan(task) : null
    // Follow the pointer anywhere on the page until it's released. (Not "capturing" it,
    // so a plain click still reaches the block's buttons.)
    stopListening.current?.()
    const onMove = (ev) => moveDrag(ev)
    const onUp = (ev) => {
      stop()
      endDrag(ev)
    }
    const onCancel = () => {
      stop()
      update(null)
    }
    const stop = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onCancel)
      stopListening.current = null
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onCancel)
    stopListening.current = stop
    update({
      id: task.id,
      task,
      mode, // 'move' | 'resize'
      pointerId: e.pointerId,
      x0: e.clientX,
      y0: e.clientY,
      moved: false,
      // where in the block it was grabbed, so the block doesn't jump under the pointer
      offset: col && span ? minuteAt(col, e.clientY, scale) - span.start : 0,
      length: span ? span.end - span.start : task.duration || SHOWN_DURATION,
      target: null,
    })
  }

  const moveDrag = (e) => {
    const d = dragRef.current
    if (!d || e.pointerId !== d.pointerId) return
    const moved = d.moved || Math.hypot(e.clientX - d.x0, e.clientY - d.y0) > DRAG_THRESHOLD
    if (!moved) return

    // Scroll the grid when dragging near its top or bottom edge.
    const sc = scrollRef.current
    const box = sc.getBoundingClientRect()
    if (e.clientY < box.top + 40) sc.scrollTop -= 10
    else if (e.clientY > box.bottom - 30) sc.scrollTop += 10

    let target = null
    if (d.mode === 'resize') {
      const col = sc.querySelector(`[data-hour-col="${d.task.dueDate}"]`)
      const start = toMinutes(d.task.time)
      const end = snap(minuteAt(col, e.clientY, scale))
      target = { day: d.task.dueDate, start, duration: clamp(end - start, SNAP, DAY_MINUTES - start) }
    } else {
      const hit = dropTargetAt(e.clientX, e.clientY)
      if (hit?.anytime) target = { day: hit.day, anytime: true }
      else if (hit) {
        const start = clamp(snap(minuteAt(hit.col, e.clientY, scale) - d.offset), 0, DAY_MINUTES - SNAP)
        target = { day: hit.day, start }
      }
    }
    update({ ...d, moved: true, target })
  }

  const endDrag = (e) => {
    const d = dragRef.current
    if (!d || e.pointerId !== d.pointerId) return
    update(null)
    if (!d.moved) return
    // The browser sends a "click" after a drag; ignore it so the task form doesn't open.
    suppressClick.current = true
    setTimeout(() => (suppressClick.current = false), 0)
    const t = d.target
    if (!t) return
    if (d.mode === 'resize') onReschedule(d.id, t.day, { duration: t.duration })
    else if (t.anytime) onReschedule(d.id, t.day, { time: null })
    else onReschedule(d.id, t.day, { time: toClock(t.start) })
  }

  const clickThrough = (fn) => (e) => {
    e.stopPropagation()
    if (suppressClick.current) {
      suppressClick.current = false
      return
    }
    fn()
  }

  const dragHandlers = (task, mode = 'move') =>
    isOpen(task)
      ? { onPointerDown: (e) => startDrag(e, task, mode) }
      : {}

  const dragging = drag?.moved ? drag : null
  // In the book Sunday to Wednesday fill the left page and the rest the right one, with the fold between them.
  const spread = book && dayKeys.length === 7
  const cols = spread ? `56px repeat(4, calc((50% - ${56 + FOLD / 2}px) / 4)) ${FOLD}px repeat(3, minmax(0, 1fr))` : `${dayKeys.length > 1 ? 64 : 56}px repeat(${dayKeys.length}, minmax(0, 1fr))`
  const laid = (draw) => dayKeys.flatMap((key, i) => (spread && i === 4 ? [<div key="fold" className="hours-fold" aria-hidden="true" />, draw(key)] : [draw(key)]))

  return (
    <div className={`hours ${dragging ? 'is-dragging' : ''}`} data-testid="hours-grid">
      <div className="hours-scroll" ref={scrollRef}>
        <div className="hours-top" style={{ gridTemplateColumns: cols }}>
          <div className="hours-corner">
            {book && (
              <button type="button" className="text-button" onClick={() => setAllHours(!allHours)} aria-pressed={allHours} title={allHours ? 'Show the waking hours only' : 'Show all 24 hours'}>
                {allHours ? 'Fewer' : '24 h'}
              </button>
            )}
          </div>
          {laid((key) => {
            const day = days[key]
            const planned = plannedTime([...day.tasks, ...day.previews.map((p) => p.task)]).planned
            return (
              <header
                key={key}
                className={`hours-day-head ${key === today ? 'is-today' : ''} ${key < today ? 'is-past' : ''}`}
              >
                <span className="day-name">{fmt(key, { weekday: 'short' })}</span>
                <span className="day-num">{Number(key.slice(8))}</span>
                <button
                  type="button"
                  className="icon-button day-add"
                  onClick={() => onAdd(key)}
                  aria-label={`Add task on ${longDay(key)}`}
                  title="Add task on this day"
                >
                  <PlusIcon size={14} />
                </button>
                {planned > 0 && <span className="hours-planned">{formatDuration(planned)}</span>}
              </header>
            )
          })}
          <div className="hours-anytime-label">Anytime</div>
          {laid((key) => {
            const day = days[key]
            const items = [
              ...day.tasks.filter((t) => !t.time).map((t) => ({ id: t.id, task: t })),
              ...day.previews.filter((p) => !p.task.time).map((p) => ({ id: p.id, preview: p })),
            ]
            const over = book && !allAnytime && items.length > MOST_ANYTIME ? items.length - MOST_ANYTIME + 1 : 0
            const isDrop = dragging?.target?.anytime && dragging.target.day === key
            return (
              <ul
                key={key}
                className={`hours-anytime ${isDrop ? 'is-drop' : ''}`}
                data-anytime={key}
                aria-label={`Anytime on ${longDay(key)}`}
              >
                {markers?.(key)}
                {items.slice(0, items.length - over).map(({ id, task, preview }) => {
                  const t = task ?? preview.task
                  const prio = getPriority(t.priority)
                  if (preview) {
                    return (
                      <li
                        key={id}
                        className="month-chip anytime-chip is-preview"
                        style={{ '--prio': prio.color }}
                        data-testid="anytime-preview"
                        title={`Preview: "${t.title}" repeats ${describeRepeat(t.repeat).toLowerCase()}.`}
                      >
                        <RepeatIcon size={11} />
                        <span className="plan-text">
                          <span className="visually-hidden">Preview: </span>
                          {t.title}
                        </span>
                      </li>
                    )
                  }
                  return (
                    <li
                      key={id}
                      className={[
                        'month-chip anytime-chip',
                        t.completed && 'is-done',
                        isOpen(t) && t.dueDate < today && 'is-overdue',
                        dragging?.id === t.id && 'is-dragging',
                      ]
                        .filter(Boolean)
                        .join(' ')}
                      style={{ '--prio': prio.color }}
                      data-testid="anytime-item"
                      {...dragHandlers(t)}
                    >
                      <button type="button" onClick={clickThrough(() => onEdit(t))} title={t.title}>
                        <span className="chip-dot" />
                        <span className="plan-text">{t.title}</span>
                      </button>
                    </li>
                  )
                })}
                {(over > 0 || (book && allAnytime && items.length > MOST_ANYTIME)) && (
                  <li>
                    <button type="button" className="text-button hours-more" onClick={() => setAllAnytime(!allAnytime)}>
                      {over > 0 ? `${over} more` : 'Fewer'}
                    </button>
                  </li>
                )}
              </ul>
            )
          })}
        </div>

        <div className="hours-body" style={{ gridTemplateColumns: cols, height: (scale.to - scale.from) * scale.px }}>
          <div className="hours-gutter" aria-hidden="true">
            {Array.from({ length: (scale.to - scale.from) / 60 - 1 }, (_, i) => scale.from / 60 + i + 1).map((h) => (
              <span key={h} className="hour-label" style={{ top: (h * 60 - scale.from) * scale.px }}>
                {hourLabel(h)}
              </span>
            ))}
          </div>
          {laid((key) => (
            <DayColumn
              key={key}
              dayKey={key}
              day={days[key]}
              today={today}
              nowMin={nowMin}
              scale={scale}
              drag={dragging}
              hover={!drag && hover?.day === key ? hover : null}
              setHover={setHover}
              onAdd={onAdd}
              onToggle={onToggle}
              onEdit={onEdit}
              dragHandlers={dragHandlers}
              clickThrough={clickThrough}
              wasDrag={() => suppressClick.current}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

function DayColumn({ dayKey, day, today, nowMin, scale, drag, hover, setHover, onAdd, onToggle, onEdit, dragHandlers, clickThrough, wasDrag }) {
  const blocks = [
    ...day.tasks.filter((t) => t.time).map((t) => ({ id: t.id, task: t, ...blockSpan(t) })),
    ...day.previews.filter((p) => p.task.time).map((p) => ({ id: p.id, preview: p, ...blockSpan(p.task) })),
  ]
  const layout = layoutDay(blocks)
  const { px } = scale
  const at = (minute) => (minute - scale.from) * px
  const ghost = drag && !drag.target?.anytime && drag.target?.day === dayKey && drag.mode === 'move' ? drag : null

  // Only a press AND release on empty space adds a task (not pressing a block and letting go beside it).
  const pressedEmpty = useRef(false)
  const slotAt = (e) => clamp(Math.floor(minuteAt(e.currentTarget, e.clientY, scale) / 30) * 30, 0, DAY_MINUTES - 30)
  const onEmpty = (e) => e.target === e.currentTarget

  return (
    <div
      className={`hour-col ${dayKey === today ? 'is-today' : ''} ${dayKey < today ? 'is-past' : ''}`}
      data-hour-col={dayKey}
      data-testid="hour-col"
      style={{ '--hour': `${60 * px}px` }}
      onPointerDown={(e) => (pressedEmpty.current = onEmpty(e))}
      onClick={(e) => {
        if (onEmpty(e) && pressedEmpty.current && !wasDrag()) onAdd(dayKey, toClock(slotAt(e)))
        pressedEmpty.current = false
      }}
      onMouseMove={(e) => {
        if (!onEmpty(e)) return setHover((h) => (h?.day === dayKey ? null : h))
        const start = slotAt(e)
        setHover((h) => (h?.day === dayKey && h.start === start ? h : { day: dayKey, start }))
      }}
      onMouseLeave={() => setHover((h) => (h?.day === dayKey ? null : h))}
    >
      {hover && (
        <div className="hour-slot-hover" style={{ top: at(hover.start), height: 30 * px }} aria-hidden="true">
          <PlusIcon size={12} /> {formatTime(toClock(hover.start))}
        </div>
      )}

      {blocks.map((b) => {
        const { col, cols } = layout[b.id]
        const t = b.task ?? b.preview.task
        const resizing = drag?.mode === 'resize' && drag.id === b.id && drag.target
        const end = resizing ? b.start + drag.target.duration : b.end
        const height = Math.max((end - b.start) * px, MIN_BLOCK) - 2
        const style = {
          top: at(b.start) + 1,
          height,
          left: `calc(${(col / cols) * 100}% + 2px)`,
          width: `calc(${100 / cols}% - 4px)`,
          '--prio': getPriority(t.priority).color,
        }
        const compact = height < 34

        if (b.preview) {
          return (
            <div
              key={b.id}
              className={`hour-block is-preview ${compact ? 'is-compact' : ''}`}
              style={style}
              data-testid="hour-preview"
              title={`Preview: "${t.title}" repeats ${describeRepeat(t.repeat).toLowerCase()}. It becomes a real task when the current one is done.`}
            >
              <span className="hour-title">
                <RepeatIcon size={11} /> <span className="visually-hidden">Preview: </span>
                {t.title}
              </span>
              {!compact && <span className="hour-time">{timeText(t)}</span>}
            </div>
          )
        }

        const open = isOpen(t)
        const shownTask = resizing ? { ...t, duration: drag.target.duration } : t
        return (
          <div
            key={b.id}
            className={[
              'hour-block',
              t.completed && 'is-done',
              open && t.dueDate < today && 'is-overdue',
              open && t.priority === 'critical' && 'is-critical',
              compact && 'is-compact',
              drag?.id === t.id && drag.mode === 'move' && 'is-dragging',
              resizing && 'is-resizing',
            ]
              .filter(Boolean)
              .join(' ')}
            style={style}
            data-testid="hour-block"
            {...dragHandlers(t)}
          >
            <div className="hour-block-row">
              {height >= 20 && (
                <button
                  type="button"
                  className="check check-small"
                  style={{ '--ring': getPriority(t.priority).color }}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggle(t.id)
                  }}
                  aria-label={t.completed ? `Mark "${t.title}" as not done` : `Mark "${t.title}" as done`}
                  aria-pressed={t.completed}
                >
                  <CheckIcon size={10} />
                </button>
              )}
              <button
                type="button"
                className="hour-title"
                onClick={clickThrough(() => onEdit(t))}
                aria-label={`${t.title}, ${timeText(shownTask)}${b.noDuration ? ', no duration set' : ''}`}
              >
                {t.title}
                {compact && <span className="hour-time-inline">{formatTime(t.time)}</span>}
              </button>
            </div>
            {!compact && (
              <span className="hour-time">
                {timeText(shownTask)}
                {b.noDuration && !resizing && <span className="hour-note"> · no duration set</span>}
                {t.repeat && <RepeatIcon size={11} />}
              </span>
            )}
            {open && (
              <div
                className="hour-resize"
                aria-hidden="true"
                title="Drag to change how long it takes"
                {...dragHandlers(t, 'resize')}
              />
            )}
          </div>
        )
      })}

      {ghost && (
        <div
          className="hour-ghost"
          style={{ top: at(ghost.target.start) + 1, height: Math.max(ghost.length * px, MIN_BLOCK) - 2 }}
          data-testid="hour-ghost"
          aria-hidden="true"
        >
          {formatTime(toClock(ghost.target.start))} · {ghost.task.title}
        </div>
      )}

      {dayKey === today && (
        <div className="now-line" style={{ top: at(nowMin) }} aria-hidden="true" data-testid="now-line" />
      )}
    </div>
  )
}
