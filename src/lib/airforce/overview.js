// The figures of the Air Force overview, which the Overview tab and the book's pages (Step 246) both show.

import { CHAPTERS } from './curriculum'
import { titleOf } from './looks'
import { EXAMS, subjectProgress, weakest } from './plan'
import { readyBy, studyPace } from './schedule'
import { LAST_WEEK, onDay, progress } from './workouts'

const byDate = (a, b) => (a.date < b.date ? -1 : 1)
const pct = (n, of) => (of ? Math.round((n / of) * 100) : 0)

export function overview(af, plan, today) {
  const { items, entries } = plan
  const study = entries.filter((e) => e.type === 'study' && !e.part)
  const sessions = entries.filter((e) => e.type === 'workout').sort(byDate)
  const studyDone = study.filter((e) => e.done).length
  const workoutsDone = sessions.filter((e) => e.done).length
  const settled = (id) => af.items[id]?.done || af.items[id]?.skip
  const month = entries.filter((e) => e.date.slice(0, 7) === today.slice(0, 7))
  const monthDone = month.filter((e) => e.done).length
  const open = (list) => list.filter((e) => !e.done && e.date >= today).sort(byDate)
  const nextCheck = sessions.find((e) => !e.done && e.session.kind === 'check')
  const total = studyDone + workoutsDone
  const all = study.length + sessions.length
  const subjects = subjectProgress(af)
  return {
    total,
    all,
    allPct: pct(total, all),
    monthDone,
    monthAll: month.length,
    monthPct: pct(monthDone, month.length),
    studyDone,
    studyAll: study.length,
    studyPct: pct(studyDone, study.length),
    workoutsDone,
    workoutsAll: sessions.length,
    workoutsPct: pct(workoutsDone, sessions.length),
    chapters: CHAPTERS.filter((c) => items.filter((x) => x.chapter === c.n).every((x) => settled(x.id))).length,
    subjects,
    solid: subjects.filter((s) => s.level === 'solid').length,
    weak: weakest(af),
    exams: EXAMS.filter((x) => af.items[x.id]?.done),
    pace: studyPace(af, today),
    state: onDay(progress(af), today, af),
    check: Object.keys(af.checks).sort().at(-1),
    nextCheck,
    nextStudy: open(study),
    nextWorkouts: open(sessions),
    delayed: entries.filter((e) => !e.done && (e.moved || e.late)),
    away: af.breaks.filter((b) => b.end >= today),
    milestones: [
      ...open(study.filter((e) => e.item.kind === 'exam')).slice(0, 2).map((e) => [titleOf(e), e.date]),
      nextCheck && ['Fitness check', nextCheck.date],
      readyBy(af) && ['Ready by', readyBy(af)],
      af.test && ['ASVAB', af.test],
      af.ship && ['Basic Training', af.ship],
      plan.finish && ['Study plan ends', plan.finish],
      plan.end && [`Workout week ${LAST_WEEK} done`, plan.end],
    ]
      .filter((x) => x && x[1] >= today)
      .sort((a, b) => (a[1] < b[1] ? -1 : 1)),
  }
}
