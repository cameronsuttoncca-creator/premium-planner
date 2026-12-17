// The Learning & Education Center, Stage 2 (Step 110): a research-style subject library.
// Computer: three panes — an index tree on the left, the workspace in the middle and a context rail
// on the right. Phone: Desk / Library tabs, a back link on each page and the rail's sections underneath.
import { useEffect, useMemo, useState } from 'react'
import { Modal, ConfirmDialog } from './Modal'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { todayKey } from '../lib/dates'
import { shortDate, longDate, stampDate } from './learningFormat'
import { Status, Panel, RailSection } from './LearningParts'
import { LibraryPage, LibraryRail, SourceRecord, SourceRail, NotePage, NoteRail, NoteTable, SubjectNotes, SubjectReadings, SourceForm, ChaptersForm, ReadingForm, NewNoteForm, ExportView } from './LearningLibrary'
import { CardsPage, CardsRail, ReviewSession, CardForm, FromNotesPage, ImportForm } from './LearningCards'
import { queue as cardQueue } from '../lib/flashcards'
import { ExamsPage, ExamsRail, AttemptView, ResultView, QuestionForm } from './LearningExams'
import { ScoresRail, ScoreForm, OfficialForm, GoalsForm } from './LearningScores'
import { CoursesPage, CourseView, CourseRail, CourseForm } from './LearningCourses'
import { courseOf } from '../lib/courses'
import { AnalyticsPage, AnalyticsRail } from './LearningAnalytics'
import { AiHelpWindow, AskClaude } from './LearningAI'
import { SubjectTimelines, SubjectTrees, AtlasPage, TimelineView, TimelineRail, TreeView, TreeRail, MakeCardsPage, CollectionForm, EventForm, EraForm, PersonForm } from './LearningTimelines'
import { timelineOf, treeOf } from '../lib/timelines'
import { toolsFor } from '../lib/aiHelp'
import { attention } from '../lib/analytics'
import { EMPTY_EXAM, startExam, startAttempt, questionOf } from '../lib/exams'
import { sourceOf, noteOf, notesFor, saveSource, removeSource, logReading, addNote, removeNote, positionText } from '../lib/learningLibrary'
import {
  STATUSES,
  STATUS_LABELS,
  PRIORITIES,
  PRIORITY_LABELS,
  DIFFICULTY_LABELS,
  CATEGORY_COLORS,
  subjectOf,
  topicOf,
  categoryOf,
  topicCode,
  syllabus,
  syllabusGroups,
  neighbours,
  saveCategory,
  removeCategory,
  saveSubject,
  removeSubject,
  addDiscipline,
  renameDiscipline,
  removeDiscipline,
  moveDiscipline,
  saveTopic,
  removeTopic,
  setTopicStatus,
  saveTopicNotes,
  saveSubjectScope,
  addObjective,
  removeObjective,
  toggleObjective,
  logSession,
  removeSession,
  startTimer,
  timerMs,
  pauseTimer,
  resumeTimer,
  stopTimer,
  cancelTimer,
  clock,
  formatMinutes,
  statusCounts,
  timeTotals,
  weeklyMinutes,
  weekNumber,
  subjectSummary,
  activeWorkspaces,
  categoryStatus,
  openObjectives,
  recentTopics,
  timeBySubject,
} from '../lib/learning'

const isMedical = (l, subject) => categoryOf(l, subject?.categoryId)?.code === 'MED'

/** A thin bar split by status: mastered, reviewing, learning, paused. */
function StatusBar({ counts, label }) {
  const total = counts.total || 0
  const w = (n) => `${total ? (n / total) * 100 : 0}%`
  return (
    <div className="lc-sb" role="img" aria-label={label ?? `${counts.ma} mastered, ${counts.re} reviewing, ${counts.le} learning of ${total}`}>
      <i className="lc-sb-ma" style={{ width: w(counts.ma) }} />
      <i className="lc-sb-re" style={{ width: w(counts.re) }} />
      <i className="lc-sb-le" style={{ width: w(counts.le) }} />
      <i className="lc-sb-pa" style={{ width: w(counts.pa) }} />
    </div>
  )
}

export function LearningView({ target, learning, now, update }) {
  const narrow = useNarrowScreen()
  const l = learning
  const initial =
    target?.kind === 'subject'
      ? { kind: 'subject', id: target.id, tab: 'overview' }
      : target?.kind === 'topic' || target?.kind === 'note'
        ? { kind: target.kind, id: target.id }
        : target?.kind === 'source'
          ? { kind: 'source', id: target.id, tab: 'contents' }
          : target?.kind === 'card' || target?.kind === 'cards'
            ? { kind: 'cards', tab: target.kind === 'card' ? 'browse' : 'decks' }
            : target?.kind === 'question' || target?.kind === 'exams'
              ? { kind: 'exams', tab: 'bank' }
              : target?.kind === 'course'
                ? { kind: 'course', id: target.id }
                : target?.kind === 'analytics'
                  ? { kind: 'analytics' }
                  : target?.kind === 'timeline' || target?.kind === 'tree'
                    ? { kind: target.kind, id: target.id }
                    : { kind: 'desk' }
  const [sel, setSel] = useState(initial)
  const [phoneTab, setPhoneTab] = useState(target?.kind === 'analytics' ? 'analytics' : 'desk')
  const [anRange, setAnRange] = useState(6)
  const [form, setForm] = useState(() => (target?.kind === 'card' ? { type: 'card', cardId: target.id } : target?.kind === 'question' ? { type: 'question', questionId: target.id } : null))
  const [noteRev, setNoteRev] = useState(0) // Step 119: reloads a note page after Claude's text is added to it
  const [examCfg, setExamCfg] = useState(EMPTY_EXAM)
  const [confirm, setConfirm] = useState(null)
  const [filter, setFilter] = useState('')
  const [tick, setTick] = useState(() => Date.now())

  // A running timer redraws once a second.
  const running = !!l.timer && !l.timer.pausedAt
  useEffect(() => {
    if (!running) return undefined
    const id = setInterval(() => setTick(Date.now()), 1000)
    return () => clearInterval(id)
  }, [running])

  // If what's open is deleted, go back to the desk (or its subject).
  const subject = sel.kind === 'subject' ? subjectOf(l, sel.id) : null
  const topic = sel.kind === 'topic' ? topicOf(l, sel.id) : null
  const source = sel.kind === 'source' ? sourceOf(l, sel.id) : null
  const note = sel.kind === 'note' ? noteOf(l, sel.id) : null
  const course = sel.kind === 'course' ? courseOf(l, sel.id) : null
  const timeline = sel.kind === 'timeline' ? timelineOf(l, sel.id) : null
  const tree = sel.kind === 'tree' ? treeOf(l, sel.id) : null
  const madeFrom = sel.kind === 'makeCards' ? (sel.src.kind === 'timeline' ? timelineOf(l, sel.src.id) : treeOf(l, sel.src.id)) : null
  const gone =
    (sel.kind === 'subject' && !subject) ||
    (sel.kind === 'topic' && !topic) ||
    (sel.kind === 'source' && !source) ||
    (sel.kind === 'note' && !note) ||
    (sel.kind === 'course' && !course) ||
    (sel.kind === 'timeline' && !timeline) ||
    (sel.kind === 'tree' && !tree) ||
    (sel.kind === 'makeCards' && !madeFrom)
  const view = gone ? { kind: sel.kind === 'source' ? 'library' : sel.kind === 'course' ? 'courses' : ['timeline', 'tree', 'makeCards'].includes(sel.kind) ? 'atlas' : 'desk' } : sel

  const open = (next) => {
    setSel(next)
    if (narrow) window.scrollTo?.(0, 0)
  }
  const openSubject = (id, tab = 'overview') => open({ kind: 'subject', id, tab })
  const openTopic = (id) => open({ kind: 'topic', id })
  const openSource = (id, tab = 'contents') => open({ kind: 'source', id, tab })
  const openNote = (id) => open({ kind: 'note', id })
  const openLibrary = () => open({ kind: 'library' })
  const openCards = (tab = 'decks') => open({ kind: 'cards', tab })
  const startReview = (deck) => open({ kind: 'review', deck, n: Date.now() })
  const openFromNotes = (subjectId) => open({ kind: 'fromNotes', subjectId })
  const openExams = (tab = 'bank') => open({ kind: 'exams', tab })
  const openResult = (id) => open({ kind: 'result', id })
  const openCourses = () => open({ kind: 'courses' })
  const hasCourses = (l.courses ?? []).length > 0 // Batch 3 (item 10): the Courses tab shows once you've made one
  const openCourse = (id) => open({ kind: 'course', id })
  const openTimeline = (id) => open({ kind: 'timeline', id })
  const openTree = (id) => open({ kind: 'tree', id })
  const openAtlas = () => open({ kind: 'atlas' })
  const openMakeCards = (src) => open({ kind: 'makeCards', src })
  // Start an exam from settings (or, with null, go back to the one in progress).
  const startCfg = (cfg) => {
    if (cfg) update((x) => (x.attempt ? x : startExam(x, cfg, new Date())))
    open({ kind: 'attempt' })
  }
  const act = (fn) => update((x) => fn(x))
  // Step 118: an attention item's button — practise a weak topic, review a deck, open a subject or course.
  const onAttention = (t) => {
    if (t.kind === 'practice') {
      const questions = t.questionIds.map((id) => questionOf(l, id)).filter(Boolean)
      if (!l.attempt && questions.length) act((x) => startAttempt(x, { name: t.name, mode: 'practice', questions }, new Date()))
      startCfg(null)
    } else if (t.kind === 'review') startReview(t.deck)
    else if (t.kind === 'course') openCourse(t.id)
    else if (t.kind === 'subject') openSubject(t.id)
    else if (t.kind === 'scores') open({ kind: 'exams', tab: 'scores' })
  }
  // Step 147: links from the Scores tab's "Review next" — a note, a review of a topic's deck, or a saved exam.
  const scoreLinks = {
    openResult: (id) => openResult(id),
    open: (k) => {
      if (k.kind === 'note') openNote(k.id)
      else if (k.kind === 'deck') startReview({ topicId: k.topicId })
      else if (k.kind === 'exam') {
        const e = (l.exams ?? []).find((x) => x.id === k.id)
        if (e && !l.attempt) startCfg(e)
      }
    },
  }
  // A course item opens what it points at: the book, the note, a review of the deck, or the exam.
  const openCourseItem = (c) => (it) => {
    if (it.kind === 'reading' && it.sourceId) openSource(it.sourceId)
    else if (it.kind === 'notes' && it.noteId) openNote(it.noteId)
    else if (it.kind === 'deck') startReview(it.topicId ? { topicId: it.topicId } : { subjectId: c.subjectId })
    else if (it.kind === 'exam') {
      const e = (l.exams ?? []).find((x) => x.id === it.examId)
      if (l.attempt) startCfg(null)
      else if (e) startCfg(e)
    }
  }
  const nowDate = now ?? new Date()

  const timerBar = l.timer && <TimerBar l={l} tick={tick} onOpen={openTopic} onSubject={openSubject} act={act} />

  let main
  let rail
  if (view.kind === 'subject') {
    main = (
      <SubjectWorkspace
        l={l}
        subject={subject}
        tab={view.tab ?? 'overview'}
        setTab={(tab) => setSel({ ...view, tab })}
        now={nowDate}
        openTopic={openTopic}
        openNote={openNote}
        openSource={openSource}
        openTimeline={openTimeline}
        openTree={openTree}
        openDesk={() => open({ kind: 'desk' })}
        setForm={setForm}
        setConfirm={setConfirm}
        act={act}
      />
    )
    rail = <SubjectRail l={l} subject={subject} now={nowDate} />
  } else if (view.kind === 'topic') {
    main = <TopicEntry l={l} topic={topic} now={nowDate} openTopic={openTopic} openSubject={openSubject} openNote={openNote} openDesk={() => open({ kind: 'desk' })} setForm={setForm} setConfirm={setConfirm} act={act} />
    rail = <TopicRail l={l} topic={topic} openTopic={openTopic} />
  } else if (view.kind === 'source') {
    main = (
      <SourceRecord
        l={l}
        source={source}
        now={nowDate}
        tab={view.tab ?? 'contents'}
        setTab={(tab) => setSel({ ...view, tab })}
        openLibrary={openLibrary}
        openTopic={openTopic}
        openNote={openNote}
        setForm={setForm}
        setConfirm={setConfirm}
        act={act}
        onRemove={() => {
          act((x) => removeSource(x, source.id))
          openLibrary()
        }}
      />
    )
    rail = <SourceRail l={l} source={source} now={nowDate} openSubject={openSubject} />
  } else if (view.kind === 'note') {
    main = (
      <NotePage
        key={`${note.id}:${noteRev}`}
        l={l}
        note={note}
        narrow={narrow}
        openSubject={openSubject}
        openTopic={openTopic}
        openSource={openSource}
        setForm={setForm}
        setConfirm={setConfirm}
        act={act}
        onRemove={() => {
          act((x) => removeNote(x, note.id))
          openSubject(note.subjectId, 'notes')
        }}
      />
    )
    rail = <NoteRail l={l} note={note} />
  } else if (view.kind === 'attempt' && l.attempt) {
    main = <AttemptView l={l} narrow={narrow} act={act} onFinished={(id) => (id ? openResult(id) : openExams())} onLeave={() => openExams()} />
    rail = null
  } else if (view.kind === 'result' && (l.results ?? []).some((r) => r.id === view.id)) {
    main = <ResultView key={view.id} l={l} resultId={view.id} narrow={narrow} openExams={openExams} act={act} setForm={setForm} onStarted={() => open({ kind: 'attempt' })} setConfirm={setConfirm} />
    rail = narrow ? null : <ExamsRail l={l} now={nowDate} startCfg={startCfg} openResult={openResult} act={act} />
  } else if (['exams', 'attempt', 'result'].includes(view.kind) || (narrow && phoneTab === 'exams')) {
    const tab = view.kind === 'exams' ? view.tab ?? 'bank' : 'bank'
    main = (
      <ExamsPage
        l={l}
        now={nowDate}
        narrow={narrow}
        tab={tab}
        setTab={(t) => (view.kind === 'exams' ? setSel({ ...view, tab: t }) : open({ kind: 'exams', tab: t }))}
        openDesk={() => open({ kind: 'desk' })}
        setForm={setForm}
        openResult={openResult}
        startCfg={startCfg}
        act={act}
        cfg={examCfg}
        setCfg={setExamCfg}
        scoreLinks={scoreLinks}
      />
    )
    rail = narrow ? null : tab === 'scores' ? <ScoresRail l={l} setForm={setForm} links={scoreLinks} /> : <ExamsRail l={l} now={nowDate} startCfg={startCfg} openResult={openResult} act={act} />
  } else if (view.kind === 'review') {
    main = <ReviewSession key={view.n} l={l} deck={view.deck} now={nowDate} paused={!!form || !!confirm} act={act} onEnd={() => openCards()} setForm={setForm} />
    rail = null
  } else if (view.kind === 'fromNotes') {
    main = <FromNotesPage l={l} subjectId={view.subjectId} narrow={narrow} openCards={() => openCards()} openNote={openNote} act={act} />
    rail = narrow ? null : <CardsRail l={l} now={nowDate} startReview={startReview} openFromNotes={openFromNotes} />
  } else if (view.kind === 'cards' || (narrow && phoneTab === 'cards')) {
    const tab = view.kind === 'cards' ? view.tab ?? 'decks' : 'decks'
    main = <CardsPage l={l} now={nowDate} narrow={narrow} tab={tab} setTab={(t) => (view.kind === 'cards' ? setSel({ ...view, tab: t }) : open({ kind: 'cards', tab: t }))} openDesk={() => open({ kind: 'desk' })} startReview={startReview} setForm={setForm} openFromNotes={openFromNotes} />
    rail = <CardsRail l={l} now={nowDate} startReview={startReview} openFromNotes={openFromNotes} />
  } else if (view.kind === 'timeline') {
    const nav = { openDesk: () => open({ kind: 'desk' }), openSubject, openAtlas, openMakeCards, setForm, setConfirm, act }
    main = <TimelineView key={view.id} l={l} view={view} narrow={narrow} setView={setSel} {...nav} />
    rail = narrow ? null : <TimelineRail l={l} view={view} setView={setSel} setForm={setForm} openTopic={openTopic} openNote={openNote} />
  } else if (view.kind === 'tree') {
    const nav = { openDesk: () => open({ kind: 'desk' }), openSubject, openAtlas, openMakeCards, setForm, setConfirm, act }
    main = <TreeView key={view.id} l={l} view={view} narrow={narrow} setView={setSel} {...nav} />
    rail = narrow ? null : <TreeRail l={l} view={view} setView={setSel} setForm={setForm} openTopic={openTopic} openNote={openNote} />
  } else if (view.kind === 'makeCards') {
    main = <MakeCardsPage key={`${view.src.kind}:${view.src.id}`} l={l} src={view.src} narrow={narrow} back={() => open({ kind: view.src.kind, id: view.src.id })} openCards={() => openCards()} act={act} />
    rail = null
  } else if (view.kind === 'atlas' || (narrow && phoneTab === 'atlas')) {
    main = <AtlasPage l={l} narrow={narrow} openDesk={() => open({ kind: 'desk' })} openTimeline={openTimeline} openTree={openTree} setForm={setForm} />
    rail = null
  } else if (view.kind === 'course') {
    main = <CourseView key={view.id} l={l} courseId={view.id} now={nowDate} narrow={narrow} openDesk={() => open({ kind: 'desk' })} openCourses={openCourses} onOpenItem={openCourseItem(course)} setForm={setForm} setConfirm={setConfirm} act={act} />
    rail = narrow ? null : <CourseRail l={l} course={course} now={nowDate} onOpenItem={openCourseItem(course)} />
  } else if (view.kind === 'courses' || (narrow && phoneTab === 'courses')) {
    main = <CoursesPage l={l} now={nowDate} narrow={narrow} openDesk={() => open({ kind: 'desk' })} openCourse={openCourse} setForm={setForm} />
    rail = null
  } else if (view.kind === 'analytics' || (narrow && phoneTab === 'analytics')) {
    main = <AnalyticsPage l={l} now={nowDate} narrow={narrow} range={anRange} setRange={setAnRange} onAction={onAttention} openSubject={openSubject} />
    rail = narrow ? null : <AnalyticsRail l={l} now={nowDate} range={anRange} openSubject={openSubject} />
  } else if (view.kind === 'library' || (narrow && phoneTab === 'reading')) {
    main = <LibraryPage l={l} now={nowDate} narrow={narrow} openSource={openSource} openNote={openNote} openDesk={() => open({ kind: 'desk' })} setForm={setForm} />
    rail = narrow ? null : <LibraryRail l={l} now={nowDate} openSource={openSource} openNote={openNote} setForm={setForm} />
  } else if (narrow && phoneTab === 'library') {
    main = <PhoneLibrary l={l} now={nowDate} openSubject={openSubject} setForm={setForm} />
  } else {
    main = <Desk l={l} now={nowDate} openSubject={openSubject} openTopic={openTopic} setForm={setForm} />
    rail = <DeskRail l={l} now={nowDate} openTopic={openTopic} openSubject={openSubject} act={act} />
  }

  const forms = (
    <>
      {form?.type === 'category' && <CategoryForm l={l} category={form.category} onClose={() => setForm(null)} onSave={(f) => act((x) => saveCategory(x, f))} onDelete={(id) => act((x) => removeCategory(x, id))} />}
      {form?.type === 'subject' && (
        <SubjectForm
          l={l}
          subject={form.subject}
          categoryId={form.categoryId}
          onClose={() => setForm(null)}
          onSave={(f) => {
            let id = null
            update((x) => {
              const r = saveSubject(x, f, new Date())
              id = r.id
              return r.learning
            })
            if (!f.id && id) openSubject(id)
          }}
          onAddCategory={() => setForm({ type: 'category' })}
        />
      )}
      {form?.type === 'topic' && (
        <TopicForm
          l={l}
          topic={form.topic}
          subjectId={form.subjectId}
          parentId={form.parentId}
          disciplineId={form.disciplineId}
          onClose={() => setForm(null)}
          onSave={(f) => {
            let id = null
            update((x) => {
              const r = saveTopic(x, f, new Date())
              id = r.id
              return r.learning
            })
            if (!f.id && id && form.openAfter) openTopic(id)
          }}
        />
      )}
      {form?.type === 'session' && (
        <SessionForm
          l={l}
          subjectId={form.subjectId}
          topicId={form.topicId}
          now={nowDate}
          onClose={() => setForm(null)}
          onLog={(f) => act((x) => logSession(x, f, new Date()))}
          onStart={(s, t) => act((x) => startTimer(x, s, t, new Date()))}
          timerBusy={!!l.timer}
        />
      )}
      {form?.type === 'source' && (
        <SourceForm
          l={l}
          source={form.source}
          subjectId={form.subjectId}
          onClose={() => setForm(null)}
          onSave={(f) => {
            let id = null
            update((x) => {
              const r = saveSource(x, f, new Date())
              id = r.id
              return r.learning
            })
            if (!f.id && id) openSource(id)
          }}
        />
      )}
      {form?.type === 'chapters' && sourceOf(l, form.sourceId) && <ChaptersForm l={l} source={sourceOf(l, form.sourceId)} onClose={() => setForm(null)} act={act} />}
      {form?.type === 'reading' && <ReadingForm l={l} sourceId={form.sourceId} now={nowDate} onClose={() => setForm(null)} onLog={(f) => act((x) => logReading(x, f, new Date()))} />}
      {form?.type === 'newNote' && (
        <NewNoteForm
          l={l}
          subjectId={form.subjectId}
          topicId={form.topicId}
          sourceId={form.sourceId}
          onClose={() => setForm(null)}
          onAdd={(f) => {
            let id = null
            update((x) => {
              const r = addNote(x, f, new Date())
              id = r.id
              return r.learning
            })
            if (id) openNote(id)
          }}
        />
      )}
      {form?.type === 'card' && (form.cardId ? (l.cards ?? []).some((c) => c.id === form.cardId) : true) && (
        <CardForm key={form.cardId ?? 'new'} l={l} cardId={form.cardId} subjectId={form.subjectId} topicId={form.topicId} initial={form.initial} onClose={() => setForm(null)} act={act} setConfirm={setConfirm} />
      )}
      {form?.type === 'question' && (form.questionId ? (l.questions ?? []).some((q) => q.id === form.questionId) : true) && (
        <QuestionForm key={form.questionId ?? 'new'} l={l} questionId={form.questionId} subjectId={form.subjectId} onClose={() => setForm(null)} act={act} setConfirm={setConfirm} />
      )}
      {form?.type === 'course' && (form.courseId ? !!courseOf(l, form.courseId) : true) && <CourseForm key={form.courseId ?? 'new'} l={l} courseId={form.courseId} onClose={() => setForm(null)} onSaved={openCourse} act={act} />}
      {(form?.type === 'timeline' || form?.type === 'tree') && (
        <CollectionForm key={form.type} l={l} kind={form.type} itemId={form.timelineId ?? form.treeId} subjectId={form.subjectId ?? (view.kind === 'subject' ? view.id : undefined)} onClose={() => setForm(null)} act={act} onSaved={(id) => (form.type === 'timeline' ? openTimeline(id) : openTree(id))} />
      )}
      {form?.type === 'event' && timelineOf(l, form.timelineId) && (
        <EventForm key={form.eventId ?? 'new'} l={l} timelineId={form.timelineId} eventId={form.eventId} onClose={() => setForm(null)} act={act} setConfirm={setConfirm} onSaved={(id) => view.kind === 'timeline' && setSel({ ...view, ev: id })} />
      )}
      {form?.type === 'era' && timelineOf(l, form.timelineId) && <EraForm key={form.eraId ?? 'new'} l={l} timelineId={form.timelineId} eraId={form.eraId} onClose={() => setForm(null)} act={act} setConfirm={setConfirm} />}
      {form?.type === 'person' && treeOf(l, form.treeId) && (
        <PersonForm
          key={form.personId ?? 'new'}
          l={l}
          treeId={form.treeId}
          personId={form.personId}
          parents={form.parents}
          partners={form.partners}
          children={form.children}
          onClose={() => setForm(null)}
          act={act}
          setConfirm={setConfirm}
          onSaved={(id) => view.kind === 'tree' && setSel({ ...view, person: id })}
        />
      )}
      {form?.type === 'import' && <ImportForm l={l} onClose={() => setForm(null)} act={act} />}
      {form?.type === 'score' && (form.scoreId ? (l.scores ?? []).some((x) => x.id === form.scoreId) : true) && (
        <ScoreForm key={form.scoreId ?? form.itemId ?? 'new'} l={l} form={form} onClose={() => setForm(null)} act={act} setConfirm={setConfirm} openOfficial={() => setForm({ type: 'official' })} />
      )}
      {form?.type === 'official' && <OfficialForm key={form.officialId ?? 'new'} l={l} officialId={form.officialId} onClose={() => setForm(null)} act={act} setConfirm={setConfirm} />}
      {form?.type === 'goals' && <GoalsForm l={l} onClose={() => setForm(null)} act={act} />}
      {form?.type === 'ai' && (
        <AiHelpWindow
          key={`${form.src.kind}:${form.src.id}`}
          l={l}
          src={form.src}
          tool={form.tool}
          onClose={() => setForm(null)}
          act={act}
          openCards={() => openCards()}
          openExams={openExams}
          onSavedNote={(id, appended) => {
            if (!id) return
            if (appended) setNoteRev((n) => n + 1)
            openNote(id)
          }}
        />
      )}
      {form?.type === 'export' && <ExportView l={l} subjectId={form.subjectId} noteId={form.noteId} onClose={() => setForm(null)} />}
      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.label ?? 'Delete'}
          onConfirm={() => {
            confirm.run()
            setConfirm(null)
          }}
          onCancel={() => setConfirm(null)}
        />
      )}
    </>
  )

  if (narrow) {
    const top = view.kind === 'desk' || (view.kind === 'atlas' && phoneTab === 'atlas') || (view.kind === 'library' && phoneTab === 'reading') || (view.kind === 'cards' && phoneTab === 'cards') || (view.kind === 'exams' && phoneTab === 'exams') || (view.kind === 'courses' && phoneTab === 'courses') || (view.kind === 'analytics' && phoneTab === 'analytics')
    return (
      <div className="view lc-view lc-phone" data-testid="learning-view">
        {top && (
          <header className="view-header lc-ph-head">
            <h1>Learning</h1>
            <div className="lc-seg" role="tablist" aria-label="Learning sections">
              {[
                ['desk', 'Desk'],
                ['library', 'Library'],
                ['reading', 'Reading'],
                ['cards', 'Cards'],
                ['exams', 'Exams'],
                ['courses', 'Courses'],
                ['analytics', 'Analytics'],
                ['atlas', 'Timelines'],
              ]
                .filter(([id]) => id !== 'courses' || hasCourses || phoneTab === 'courses') // Batch 3: hidden until you make a course
                .map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={phoneTab === id}
                  className={phoneTab === id ? 'is-on' : ''}
                  onClick={() => {
                    setPhoneTab(id)
                    if (['cards', 'library', 'exams', 'courses', 'analytics', 'atlas'].includes(view.kind)) setSel({ kind: 'desk' })
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {!hasCourses && phoneTab === 'desk' && (
              <button type="button" className="text-button lc-new-course" onClick={() => setForm({ type: 'course' })} data-testid="learning-index-new-course">
                ＋ Make a course
              </button>
            )}
          </header>
        )}
        {timerBar}
        <div className="lc-ph-main">{main}</div>
        {rail && <div className="lc-ph-rail">{rail}</div>}
        {forms}
      </div>
    )
  }

  return (
    <div className="lc-view lc-desk-layout" data-testid="learning-view">
      <IndexTree l={l} view={view} filter={filter} setFilter={setFilter} open={open} setForm={setForm} />
      <div className="lc-main">
        {timerBar}
        {main}
      </div>
      {rail && <aside className="lc-rail">{rail}</aside>}
      {forms}
    </div>
  )
}

// ---------- The timer ----------

function TimerBar({ l, tick, onOpen, onSubject, act }) {
  const t = l.timer
  const sub = subjectOf(l, t.subjectId)
  const top = t.topicId ? topicOf(l, t.topicId) : null
  const ms = timerMs(t, new Date(tick))
  return (
    <div className="lc-timer" data-testid="learning-timer" role="status">
      <span className={`lc-timer-dot ${t.pausedAt ? 'is-paused' : ''}`} aria-hidden="true" />
      <span className="lc-timer-clock">{clock(ms)}</span>
      <button type="button" className="lc-link lc-timer-what" onClick={() => (top ? onOpen(top.id) : onSubject(sub.id))}>
        {top ? `${topicCode(l, top)} ${top.name}` : sub?.name}
      </button>
      <span className="lc-timer-btns">
        {t.pausedAt ? (
          <button type="button" className="lc-btn" onClick={() => act((x) => resumeTimer(x, new Date()))}>
            Resume
          </button>
        ) : (
          <button type="button" className="lc-btn" onClick={() => act((x) => pauseTimer(x, new Date()))}>
            Pause
          </button>
        )}
        <button type="button" className="lc-btn lc-btn-p" onClick={() => act((x) => stopTimer(x, new Date()))}>
          Stop &amp; save
        </button>
        <button type="button" className="lc-btn lc-btn-q" onClick={() => act((x) => cancelTimer(x))} aria-label="Discard timer">
          Discard
        </button>
      </span>
    </div>
  )
}

// ---------- Index tree (computer) ----------

function IndexTree({ l, view, filter, setFilter, open, setForm }) {
  const hasCourses = (l.courses ?? []).length > 0 // Batch 3 (item 10)
  const q = filter.trim().toLowerCase()
  const attentionCount = useMemo(() => attention(l, new Date()).length, [l])
  const activeSubject = view.kind === 'subject' ? view.id : view.kind === 'topic' ? topicOf(l, view.id)?.subjectId : view.kind === 'note' ? noteOf(l, view.id)?.subjectId : null
  const match = (...x) => !q || x.some((s) => String(s ?? '').toLowerCase().includes(q))
  const topicsBy = useMemo(() => {
    const m = new Map()
    for (const t of l.topics) m.set(t.subjectId, (m.get(t.subjectId) ?? 0) + 1)
    return m
  }, [l.topics])
  return (
    <nav className="lc-idx" aria-label="Subject index" data-testid="learning-index">
      <div className="lc-idx-hd">
        <input className="lc-inp" type="search" placeholder="Filter index…" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter the subject index" />
      </div>
      <button type="button" className={`lc-tr lc-tr-desk ${view.kind === 'desk' ? 'is-on' : ''}`} onClick={() => open({ kind: 'desk' })}>
        Research desk
      </button>
      <button type="button" className={`lc-tr lc-tr-desk ${view.kind === 'library' ? 'is-on' : ''}`} onClick={() => open({ kind: 'library' })} data-testid="learning-index-library">
        Reading library
        <span className="lc-tr-c">{(l.sources ?? []).length || '—'}</span>
      </button>
      <button type="button" className={`lc-tr lc-tr-desk ${['cards', 'review', 'fromNotes'].includes(view.kind) ? 'is-on' : ''}`} onClick={() => open({ kind: 'cards', tab: 'decks' })} data-testid="learning-index-cards">
        Flashcards
        <span className="lc-tr-c">{(l.cards ?? []).length ? `${cardQueue(l, {}, new Date()).length} to do` : '—'}</span>
      </button>
      <button type="button" className={`lc-tr lc-tr-desk ${['exams', 'attempt', 'result'].includes(view.kind) ? 'is-on' : ''}`} onClick={() => open({ kind: 'exams', tab: 'bank' })} data-testid="learning-index-exams">
        Exams
        <span className="lc-tr-c">{l.attempt ? 'in progress' : (l.questions ?? []).length ? `${(l.questions ?? []).length} Qs` : '—'}</span>
      </button>
      {hasCourses || ['courses', 'course'].includes(view.kind) ? (
        <button type="button" className={`lc-tr lc-tr-desk ${['courses', 'course'].includes(view.kind) ? 'is-on' : ''}`} onClick={() => open({ kind: 'courses' })} data-testid="learning-index-courses">
          Courses
          <span className="lc-tr-c">{(l.courses ?? []).length || '—'}</span>
        </button>
      ) : null}
      {['courses', 'course'].includes(view.kind) &&
        (l.courses ?? []).map((c) => (
          <button key={c.id} type="button" className={`lc-tr lc-tr-top lc-tr-src ${view.kind === 'course' && view.id === c.id ? 'is-on' : ''}`} onClick={() => open({ kind: 'course', id: c.id })}>
            <span className="lc-tr-name">{c.name}</span>
            <span className="lc-tr-c">{c.modules.length} mod.</span>
          </button>
        ))}
      <button type="button" className={`lc-tr lc-tr-desk ${['atlas', 'timeline', 'tree', 'makeCards'].includes(view.kind) ? 'is-on' : ''}`} onClick={() => open({ kind: 'atlas' })} data-testid="learning-index-atlas">
        Timelines &amp; trees
        <span className="lc-tr-c">{(l.timelines ?? []).length + (l.trees ?? []).length || '—'}</span>
      </button>
      <button type="button" className={`lc-tr lc-tr-desk ${view.kind === 'analytics' ? 'is-on' : ''}`} onClick={() => open({ kind: 'analytics' })} data-testid="learning-index-analytics">
        Analytics
        <span className="lc-tr-c">{attentionCount ? `${attentionCount} to look at` : '—'}</span>
      </button>
      {(view.kind === 'library' || view.kind === 'source') &&
        (l.sources ?? [])
          .filter((x) => x.status === 'reading' || (view.kind === 'source' && view.id === x.id))
          .map((x) => (
            <button key={x.id} type="button" className={`lc-tr lc-tr-top lc-tr-src ${view.kind === 'source' && view.id === x.id ? 'is-on' : ''}`} onClick={() => open({ kind: 'source', id: x.id, tab: 'contents' })}>
              <span className="lc-code">{x.code}</span>
              <span className="lc-tr-name">{x.title}</span>
              <span className="lc-tr-c">{positionText(x)}</span>
            </button>
          ))}
      {l.categories.map((c) => {
        const subs = l.subjects.filter((s) => s.categoryId === c.id)
        const shown = subs.filter((s) => match(s.name, s.code, c.name) || (q && l.topics.some((t) => t.subjectId === s.id && match(t.name))))
        if (q && !shown.length && !match(c.name)) return null
        return (
          <div key={c.id} className="lc-idx-cat" style={{ '--c': c.color }}>
            <div className="lc-tr lc-tr-cat">
              <span className="lc-sw" aria-hidden="true" />
              <span className="lc-tr-name">{c.name}</span>
              <button type="button" className="lc-tr-edit" onClick={() => setForm({ type: 'category', category: c })} aria-label={`Edit category ${c.name}`}>
                ⋯
              </button>
            </div>
            {shown.map((s) => {
              const isOpen = s.id === activeSubject || (q && l.topics.some((t) => t.subjectId === s.id && match(t.name)))
              return (
                <div key={s.id}>
                  <button type="button" className={`lc-tr lc-tr-sub ${view.kind === 'subject' && view.id === s.id ? 'is-on' : ''}`} onClick={() => open({ kind: 'subject', id: s.id, tab: 'overview' })}>
                    <span className="lc-car" aria-hidden="true">
                      {isOpen ? '▾' : '▸'}
                    </span>
                    <span className="lc-code">{s.code}</span>
                    <span className="lc-tr-name">{s.name}</span>
                    <span className="lc-tr-c">{topicsBy.get(s.id) ?? '—'}</span>
                  </button>
                  {isOpen &&
                    syllabus(l, s.id)
                      .filter((t) => !q || match(t.name) || s.id === activeSubject)
                      .map((t) => (
                        <button key={t.id} type="button" className={`lc-tr lc-tr-top ${t.parentId ? 'is-sub' : ''} ${view.kind === 'topic' && view.id === t.id ? 'is-on' : ''}`} onClick={() => open({ kind: 'topic', id: t.id })}>
                          <span className="lc-code">{topicCode(l, t).split('-')[1]}</span>
                          <span className="lc-tr-name">{t.name}</span>
                          <span className={`lc-dot lc-st-${t.status}`} title={STATUS_LABELS[t.status]} />
                        </button>
                      ))}
                </div>
              )
            })}
          </div>
        )
      })}
      <div className="lc-idx-ft">
        <button type="button" className="lc-link" onClick={() => setForm({ type: 'subject' })}>
          ＋ Subject
        </button>
        <button type="button" className="lc-link" onClick={() => setForm({ type: 'category' })}>
          ＋ Category
        </button>
        {!hasCourses && (
          <button type="button" className="lc-link" onClick={() => setForm({ type: 'course' })} data-testid="learning-index-new-course">
            ＋ Course
          </button>
        )}
        <div className="lc-fa">
          {l.subjects.length} subjects · {l.topics.filter((t) => !t.parentId).length} topics · {l.topics.filter((t) => t.parentId).length} subtopics
        </div>
      </div>
    </nav>
  )
}

// ---------- Research desk ----------

function Desk({ l, now, openSubject, openTopic, setForm }) {
  const totals = timeTotals(l.sessions, now)
  const today = todayKey(now)
  const active = activeWorkspaces(l, now)
  const weeks = weeklyMinutes(l.sessions, now, 12)
  const cats = categoryStatus(l)
  const all = statusCounts(l.topics)
  const learnedPlus = all.le + all.re + all.ma
  const last = [...l.sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))[0]
  const lastSub = last ? subjectOf(l, last.subjectId) : null
  const lastTop = last?.topicId ? topicOf(l, last.topicId) : null
  const activeSubs = l.subjects.filter((s) => s.status === 'le' || s.status === 're').length
  return (
    <div className="lc-desk" data-testid="learning-desk">
      <div className="lc-crumb">Learning › Research desk</div>
      <div className="lc-ttl">
        <div>
          <h1>Research desk</h1>
          <div className="lc-meta">
            {longDate(today)} · Week {weekNumber(today)}
            {last && (
              <>
                {' '}
                · Last session{' '}
                <button type="button" className="lc-link" onClick={() => (lastTop ? openTopic(lastTop.id) : openSubject(lastSub.id))}>
                  {lastTop ? `${topicCode(l, lastTop)} ${lastTop.name}` : lastSub?.name}
                </button>{' '}
                ({shortDate(last.date)})
              </>
            )}
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'session' })}>
            Log session
          </button>
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'subject' })}>
            ＋ Subject
          </button>
          {!l.timer && (
            <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'session', timer: true })}>
              ▶ Study
            </button>
          )}
        </div>
      </div>

      <div className="lc-strip" data-testid="learning-strip">
        <div>
          <b>{l.subjects.length}</b>
          <span>subjects · {activeSubs} active</span>
        </div>
        <div>
          <b>
            {learnedPlus}
            <small> / {all.total}</small>
          </b>
          <span>topics learning or better</span>
        </div>
        <div>
          <b>{formatMinutes(totals.week)}</b>
          <span>this week · {formatMinutes(totals.lastWeek)} last</span>
        </div>
        <div>
          <b>{formatMinutes(totals.year)}</b>
          <span>this year</span>
        </div>
        <div>
          <b>{totals.streak}</b>
          <span>day streak</span>
        </div>
      </div>

      <Panel title="Active workspaces" right={`${active.length} of ${l.subjects.length}`} flush testId="learning-active">
        {active.length === 0 ? (
          <p className="lc-empty">
            Nothing in progress yet. Open a subject from the index, add its topics, then log a session or press ▶ Study.
          </p>
        ) : (
          <div className="lc-tbl-wrap">
            <table className="lc-tbl">
              <thead>
                <tr>
                  <th>Code</th>
                  <th>Subject</th>
                  <th>Status</th>
                  <th className="lc-hide-s">Mastery</th>
                  <th className="r">30 days</th>
                  <th className="r lc-hide-s">Last</th>
                  <th className="lc-hide-s">Next topic</th>
                </tr>
              </thead>
              <tbody>
                {active.map((r) => (
                  <tr key={r.subject.id} className="lc-row" onClick={() => openSubject(r.subject.id)}>
                    <td className="lc-code">{r.subject.code}</td>
                    <td>
                      <button type="button" className="lc-link lc-b" onClick={(e) => (e.stopPropagation(), openSubject(r.subject.id))}>
                        {r.subject.name}
                      </button>
                    </td>
                    <td>
                      <Status s={r.subject.status} />
                    </td>
                    <td className="lc-hide-s">
                      <div className="lc-mast">
                        <StatusBar counts={r.counts} />
                        <span className="lc-n">
                          {r.learned}/{r.topics}
                        </span>
                      </div>
                    </td>
                    <td className="r lc-n">{formatMinutes(r.minutes30)}</td>
                    <td className="r lc-n lc-hide-s">{shortDate(r.last)}</td>
                    <td className="lc-hide-s">{r.next ? `${topicCode(l, r.next)} ${r.next.name}` : <span className="lc-fa">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      <div className="lc-cols lc-c2">
        <Panel title="Study time · 12 weeks" right={`${formatMinutes(weeks.reduce((a, w) => a + w.minutes, 0))} total`} testId="learning-weeks">
          <WeekChart weeks={weeks} />
        </Panel>
        <Panel title="Topic status by category" flush>
          <table className="lc-tbl lc-tbl-tight">
            <thead>
              <tr>
                <th>Category</th>
                <th className="r">Topics</th>
                <th>Progress</th>
                <th className="r">Mastered</th>
              </tr>
            </thead>
            <tbody>
              {cats.map(({ category: c, counts }) => (
                <tr key={c.id}>
                  <td style={{ '--c': c.color }}>
                    <span className="lc-sw" aria-hidden="true" /> {c.name}
                  </td>
                  <td className="r lc-n">{counts.total}</td>
                  <td>
                    <StatusBar counts={counts} />
                  </td>
                  <td className="r lc-n">{counts.ma}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="lc-key">
            <span>
              <i className="lc-sb-ma" /> Mastered
            </span>
            <span>
              <i className="lc-sb-re" /> Reviewing
            </span>
            <span>
              <i className="lc-sb-le" /> Learning
            </span>
            <span>
              <i className="lc-sb-pa" /> Paused
            </span>
          </div>
        </Panel>
      </div>

      <Panel title="Activity log" right={l.log.length ? `latest ${Math.min(12, l.log.length)}` : null} flush testId="learning-log">
        {l.log.length === 0 ? (
          <p className="lc-empty">New subjects, status changes, objectives and study sessions are recorded here.</p>
        ) : (
          <table className="lc-tbl lc-log">
            <tbody>
              {l.log.slice(0, 12).map((e) => (
                <tr key={e.id}>
                  <td className="lc-n lc-fa">{shortDate(stampDate(e.at))}</td>
                  <td>
                    <span className={`lc-tag lc-tag-${e.type}`}>{LOG_TAGS[e.type] ?? e.type}</span>
                  </td>
                  <td>
                    {e.topicId && topicOf(l, e.topicId) ? (
                      <button type="button" className="lc-link" onClick={() => openTopic(e.topicId)}>
                        {e.text}
                      </button>
                    ) : e.subjectId && subjectOf(l, e.subjectId) ? (
                      <button type="button" className="lc-link" onClick={() => openSubject(e.subjectId)}>
                        {e.text}
                      </button>
                    ) : (
                      e.text
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  )
}

const LOG_TAGS = { session: 'SESSION', status: 'STATUS', created: 'NEW', objective: 'OBJECTIVE' }

function WeekChart({ weeks }) {
  const max = Math.max(60, ...weeks.map((w) => w.minutes))
  const W = 360
  const H = 120
  const L0 = 34 // room for the axis label on the left
  const bw = (W - L0) / weeks.length
  return (
    <svg className="lc-chart" viewBox={`0 0 ${W} ${H + 18}`} role="img" aria-label={`Study time for the last ${weeks.length} weeks`}>
      <line x1={L0} x2={W} y1={H} y2={H} className="lc-axis" />
      <line x1={L0} x2={W} y1={H / 2} y2={H / 2} className="lc-grid" />
      <text x="0" y={H / 2 + 3} className="lc-ax-t">
        {formatMinutes(max / 2)}
      </text>
      {weeks.map((w, i) => {
        const h = (w.minutes / max) * (H - 6)
        return (
          <g key={w.start}>
            <rect x={L0 + i * bw + 3} y={H - h} width={bw - 6} height={h} className={i === weeks.length - 1 ? 'lc-bar is-now' : 'lc-bar'}>
              <title>{`Week ${w.week}: ${formatMinutes(w.minutes)}`}</title>
            </rect>
            <text x={L0 + i * bw + bw / 2} y={H + 13} textAnchor="middle" className="lc-ax-t">
              {w.week}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function DeskRail({ l, now, openTopic, openSubject, act }) {
  const objs = openObjectives(l, 8)
  const recent = recentTopics(l, 6)
  const time = timeBySubject(l, now, 30)
  const max = Math.max(1, ...time.map((r) => r.minutes))
  return (
    <>
      <RailSection title="Open objectives">
        {objs.length === 0 ? (
          <p className="lc-fa lc-xs">Objectives you add to topics appear here until you tick them off.</p>
        ) : (
          objs.map(({ topic, objective }) => (
            <div key={objective.id} className="lc-obj">
              <input type="checkbox" checked={false} onChange={() => act((x) => toggleObjective(x, topic.id, objective.id, new Date()))} aria-label={`Done: ${objective.text}`} />
              <span>
                {objective.text}
                <button type="button" className="lc-link lc-xs lc-fa lc-block" onClick={() => openTopic(topic.id)}>
                  {topicCode(l, topic)} {topic.name}
                </button>
              </span>
            </div>
          ))
        )}
      </RailSection>
      <RailSection title="Recently studied">
        {recent.length === 0 ? (
          <p className="lc-fa lc-xs">Topics you log time on appear here.</p>
        ) : (
          recent.map(({ topic, date }) => (
            <button key={topic.id} type="button" className="lc-li" onClick={() => openTopic(topic.id)}>
              <span>
                <span className="lc-code">{topicCode(l, topic)}</span> {topic.name}
              </span>
              <span className="lc-n lc-fa">{shortDate(date)}</span>
            </button>
          ))
        )}
      </RailSection>
      <RailSection title="Time by subject · 30 days">
        {time.length === 0 ? (
          <p className="lc-fa lc-xs">No study logged in the last 30 days.</p>
        ) : (
          time.slice(0, 8).map(({ subject, minutes }) => (
            <button key={subject.id} type="button" className="lc-tbs" onClick={() => openSubject(subject.id)} style={{ '--c': categoryOf(l, subject.categoryId)?.color }}>
              <span className="lc-tbs-top">
                <span>{subject.name}</span>
                <span className="lc-n">{formatMinutes(minutes)}</span>
              </span>
              <span className="lc-tbs-bar">
                <i style={{ width: `${(minutes / max) * 100}%` }} />
              </span>
            </button>
          ))
        )}
      </RailSection>
    </>
  )
}

// ---------- Phone library ----------

function PhoneLibrary({ l, now, openSubject, setForm }) {
  return (
    <div className="lc-plib" data-testid="learning-library">
      {l.categories.map((c) => (
        <section key={c.id} className="lc-plib-cat" style={{ '--c': c.color }}>
          <h3 className="lc-lab">
            <span className="lc-sw" aria-hidden="true" /> {c.name}
          </h3>
          {l.subjects
            .filter((s) => s.categoryId === c.id)
            .map((s) => {
              const r = subjectSummary(l, s.id, now)
              return (
                <button key={s.id} type="button" className="lc-prow" onClick={() => openSubject(s.id)}>
                  <span className="lc-prow-1">
                    <span className="lc-code">{s.code}</span>
                    <b>{s.name}</b>
                  </span>
                  <span className="lc-prow-2">
                    <Status s={s.status} />
                    <span className="lc-fa">
                      {r.learned}/{r.topics} topics{r.last ? ` · ${shortDate(r.last)}` : ''}
                    </span>
                  </span>
                </button>
              )
            })}
        </section>
      ))}
      <div className="lc-plib-add">
        <button type="button" className="lc-btn" onClick={() => setForm({ type: 'subject' })}>
          ＋ Subject
        </button>
        <button type="button" className="lc-btn" onClick={() => setForm({ type: 'category' })}>
          ＋ Category
        </button>
      </div>
    </div>
  )
}

// ---------- Subject workspace ----------

const SUBJECT_TABS = [
  ['overview', 'Overview'],
  ['syllabus', 'Syllabus'],
  ['objectives', 'Objectives'],
  ['notes', 'Notes'],
  ['readings', 'Readings'],
  ['timelines', 'Timelines'],
  ['trees', 'Trees'],
  ['history', 'History'],
]

function SubjectWorkspace({ l, subject: s, tab, setTab, now, openTopic, openNote, openSource, openTimeline, openTree, openDesk, setForm, setConfirm, act }) {
  const cat = categoryOf(l, s.categoryId)
  const sum = subjectSummary(l, s.id, now)
  const sessions = l.sessions.filter((x) => x.subjectId === s.id)
  return (
    <div className="lc-ws" data-testid="learning-subject" style={{ '--c': cat?.color }}>
      <div className="lc-crumb">
        <button type="button" className="lc-link" onClick={openDesk}>
          Learning
        </button>
        <i>›</i>
        {cat?.name}
        <i>›</i>
        {s.name}
      </div>
      <div className="lc-ttl">
        <div>
          <div className="lc-ttl-code">
            <span className="lc-sw" aria-hidden="true" /> <span className="lc-code">{s.code}</span>
          </div>
          <h1>{s.name}</h1>
          <div className="lc-meta">
            <Status s={s.status} /> · {PRIORITY_LABELS[s.priority]} priority · {DIFFICULTY_LABELS[s.difficulty]} · {formatMinutes(sum.minutesAll)} studied
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'subject', subject: s })}>
            Edit
          </button>
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'topic', subjectId: s.id, openAfter: false })}>
            ＋ Topic
          </button>
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'session', subjectId: s.id })}>
            Log session
          </button>
          {!l.timer && (
            <button type="button" className="lc-btn lc-btn-p" onClick={() => act((x) => startTimer(x, s.id, null, new Date()))}>
              ▶ Study
            </button>
          )}
        </div>
      </div>
      <div className="lc-tabs" role="tablist" aria-label="Subject sections">
        {SUBJECT_TABS.map(([id, label]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
            {label}
            {id === 'syllabus' && <small>{sum.topics}</small>}
            {id === 'objectives' && <small>{sum.objectives}</small>}
            {id === 'notes' && <small>{notesFor(l, { subjectId: s.id }).length}</small>}
            {id === 'readings' && <small>{(l.sources ?? []).filter((x) => x.subjectIds.includes(s.id)).length}</small>}
            {id === 'timelines' && <small>{(l.timelines ?? []).filter((x) => x.subjectId === s.id).length}</small>}
            {id === 'trees' && <small>{(l.trees ?? []).filter((x) => x.subjectId === s.id).length}</small>}
            {id === 'history' && <small>{sessions.length}</small>}
          </button>
        ))}
      </div>
      {tab === 'overview' && <SubjectOverview l={l} s={s} sum={sum} now={now} openTopic={openTopic} setTab={setTab} setForm={setForm} act={act} />}
      {tab === 'syllabus' && <SubjectSyllabus l={l} s={s} openTopic={openTopic} setForm={setForm} setConfirm={setConfirm} act={act} />}
      {tab === 'objectives' && <SubjectObjectives l={l} s={s} openTopic={openTopic} act={act} />}
      {tab === 'notes' && <SubjectNotes l={l} s={s} openNote={openNote} setForm={setForm} />}
      {tab === 'readings' && <SubjectReadings l={l} s={s} openSource={openSource} setForm={setForm} />}
      {tab === 'timelines' && <SubjectTimelines l={l} s={s} openTimeline={openTimeline} setForm={setForm} />}
      {tab === 'trees' && <SubjectTrees l={l} s={s} openTree={openTree} setForm={setForm} />}
      {tab === 'history' && <SubjectHistory l={l} s={s} sessions={sessions} openTopic={openTopic} setConfirm={setConfirm} act={act} />}
      <div className="lc-ws-ft">
        <button
          type="button"
          className="lc-link lc-danger"
          onClick={() =>
            setConfirm({
              title: `Delete ${s.name}?`,
              message: `This removes the subject, its ${sum.topics} topics and ${sessions.length} study sessions. It can't be undone.`,
              run: () => {
                act((x) => removeSubject(x, s.id))
                openDesk()
              },
            })
          }
        >
          Delete subject
        </button>
      </div>
    </div>
  )
}

function ScopeEditor({ value, onSave }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(value)
  if (!editing)
    return (
      <div className="lc-scope">
        {value ? <p className="lc-prose">{value}</p> : <p className="lc-fa">No scope statement yet. Describe what this subject covers and what you want to be able to do.</p>}
        <button
          type="button"
          className="lc-link lc-xs"
          onClick={() => {
            setText(value)
            setEditing(true)
          }}
        >
          {value ? 'Edit scope' : '＋ Write scope'}
        </button>
      </div>
    )
  return (
    <div className="lc-scope">
      <textarea className="lc-ta" rows={4} value={text} onChange={(e) => setText(e.target.value)} aria-label="Scope statement" autoFocus />
      <div className="lc-row-btns">
        <button type="button" className="lc-btn lc-btn-p" onClick={() => (onSave(text), setEditing(false))}>
          Save
        </button>
        <button type="button" className="lc-btn" onClick={() => setEditing(false)}>
          Cancel
        </button>
      </div>
    </div>
  )
}

function SubjectOverview({ l, s, sum, now, openTopic, setTab, setForm, act }) {
  const groups = syllabusGroups(l, s.id)
  const weeks = weeklyMinutes(
    l.sessions.filter((x) => x.subjectId === s.id),
    now,
    12,
  )
  return (
    <>
      <Panel title="Scope">
        <ScopeEditor value={s.scope} onSave={(text) => act((x) => saveSubjectScope(x, s.id, text))} />
      </Panel>
      <div className="lc-cols lc-c2">
        <Panel title="Mastery by discipline" right={`${sum.learned}/${sum.topics} learning or better`} flush>
          {sum.topics === 0 ? (
            <p className="lc-empty">
              No topics yet.{' '}
              <button type="button" className="lc-link" onClick={() => setForm({ type: 'topic', subjectId: s.id, openAfter: false })}>
                ＋ Add the first topic
              </button>
            </p>
          ) : (
            <table className="lc-tbl lc-tbl-tight">
              <tbody>
                {groups.map((g) => {
                  const c = statusCounts(g.topics)
                  return (
                    <tr key={g.id ?? 'other'}>
                      <td>{g.name}</td>
                      <td className="r lc-n">{c.total}</td>
                      <td style={{ width: '45%' }}>
                        <StatusBar counts={c} />
                      </td>
                      <td className="r lc-n">{c.ma}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          )}
        </Panel>
        <Panel title="Study time · 12 weeks" right={formatMinutes(sum.minutes30) + ' in 30 days'}>
          <WeekChart weeks={weeks} />
        </Panel>
      </div>
      <Panel
        title="Syllabus"
        right={
          <button type="button" className="lc-link" onClick={() => setTab('syllabus')}>
            Manage ›
          </button>
        }
        flush
      >
        <SyllabusTable l={l} groups={groups} openTopic={openTopic} compact />
      </Panel>
    </>
  )
}

function SyllabusTable({ l, groups, openTopic, compact, onAddTo }) {
  const any = groups.some((g) => g.topics.length)
  if (!any && !onAddTo) return <p className="lc-empty">No topics yet.</p>
  return (
    <div className="lc-tbl-wrap">
      <table className="lc-tbl" data-testid="learning-syllabus">
        <thead>
          <tr>
            <th>Code</th>
            <th>Topic</th>
            <th>Status</th>
            {!compact && <th className="lc-hide-s">Priority</th>}
            <th className="r lc-hide-s">Objectives</th>
            {!compact && <th className="r lc-hide-s">Started</th>}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <SyllabusGroup key={g.id ?? 'other'} l={l} g={g} compact={compact} openTopic={openTopic} onAddTo={onAddTo} cols={compact ? 4 : 6} />
          ))}
        </tbody>
      </table>
    </div>
  )
}

function SyllabusGroup({ l, g, compact, openTopic, onAddTo, cols }) {
  return (
    <>
      <tr>
        <td className="lc-grp" colSpan={cols}>
          {g.name}
          {onAddTo && (
            <button type="button" className="lc-link lc-grp-add" onClick={() => onAddTo(g.id)}>
              ＋ Topic
            </button>
          )}
        </td>
      </tr>
      {g.topics.map((t) => (
        <tr key={t.id} className="lc-row" onClick={() => openTopic(t.id)}>
          <td className={`lc-code ${t.parentId ? 'lc-indent' : ''}`}>{topicCode(l, t)}</td>
          <td className={t.parentId ? 'lc-indent' : ''}>
            <button type="button" className="lc-link" onClick={(e) => (e.stopPropagation(), openTopic(t.id))}>
              {t.name}
            </button>
          </td>
          <td>
            <Status s={t.status} />
          </td>
          {!compact && <td className="lc-hide-s">{PRIORITY_LABELS[t.priority]}</td>}
          <td className="r lc-n lc-hide-s">{t.objectives.length ? `${t.objectives.filter((o) => o.done).length}/${t.objectives.length}` : '—'}</td>
          {!compact && <td className="r lc-n lc-hide-s">{shortDate(t.startDate)}</td>}
        </tr>
      ))}
    </>
  )
}

function SubjectSyllabus({ l, s, openTopic, setForm, setConfirm, act }) {
  const [newDisc, setNewDisc] = useState('')
  const [renaming, setRenaming] = useState(null)
  const groups = syllabusGroups(l, s.id)
  return (
    <>
      <Panel title="Disciplines" right={`${s.disciplines.length}`} testId="learning-disciplines">
        <p className="lc-fa lc-xs">Disciplines are the branches of a subject (for Anatomy: gross anatomy, histology, neuroanatomy). Topics are grouped under them.</p>
        <ul className="lc-disc">
          {s.disciplines.map((d, i) => (
            <li key={d.id}>
              {renaming?.id === d.id ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    act((x) => renameDiscipline(x, s.id, d.id, renaming.name))
                    setRenaming(null)
                  }}
                >
                  <input className="lc-inp" value={renaming.name} onChange={(e) => setRenaming({ ...renaming, name: e.target.value })} aria-label="Discipline name" autoFocus />
                  <button type="submit" className="lc-btn">
                    Save
                  </button>
                </form>
              ) : (
                <>
                  <span className="lc-disc-name">{d.name}</span>
                  <span className="lc-disc-btns">
                    <button type="button" className="lc-icon" disabled={i === 0} onClick={() => act((x) => moveDiscipline(x, s.id, d.id, -1))} aria-label={`Move ${d.name} up`}>
                      ↑
                    </button>
                    <button type="button" className="lc-icon" disabled={i === s.disciplines.length - 1} onClick={() => act((x) => moveDiscipline(x, s.id, d.id, 1))} aria-label={`Move ${d.name} down`}>
                      ↓
                    </button>
                    <button type="button" className="lc-link lc-xs" onClick={() => setRenaming({ id: d.id, name: d.name })}>
                      Rename
                    </button>
                    <button
                      type="button"
                      className="lc-link lc-xs lc-danger"
                      onClick={() =>
                        setConfirm({
                          title: `Remove ${d.name}?`,
                          message: 'Its topics stay, under "Other topics".',
                          label: 'Remove',
                          run: () => act((x) => removeDiscipline(x, s.id, d.id)),
                        })
                      }
                    >
                      Remove
                    </button>
                  </span>
                </>
              )}
            </li>
          ))}
        </ul>
        <form
          className="lc-add-line"
          onSubmit={(e) => {
            e.preventDefault()
            if (!newDisc.trim()) return
            act((x) => addDiscipline(x, s.id, newDisc))
            setNewDisc('')
          }}
        >
          <input className="lc-inp" value={newDisc} onChange={(e) => setNewDisc(e.target.value)} placeholder="New discipline, e.g. Histology" aria-label="New discipline" />
          <button type="submit" className="lc-btn">
            Add
          </button>
        </form>
      </Panel>
      <Panel
        title="Syllabus"
        right={
          <button type="button" className="lc-link" onClick={() => setForm({ type: 'topic', subjectId: s.id, openAfter: false })}>
            ＋ Topic
          </button>
        }
        flush
      >
        <SyllabusTable l={l} groups={groups} openTopic={openTopic} onAddTo={(disciplineId) => setForm({ type: 'topic', subjectId: s.id, disciplineId, openAfter: false })} />
      </Panel>
    </>
  )
}

function SubjectObjectives({ l, s, openTopic, act }) {
  const list = syllabus(l, s.id).filter((t) => t.objectives.length)
  if (!list.length)
    return (
      <Panel title="Learning objectives">
        <p className="lc-fa">Objectives belong to topics: open a topic and add what you should be able to explain or do, e.g. “Name the 8 cranial bones”.</p>
      </Panel>
    )
  return (
    <Panel title="Learning objectives" right={`${list.reduce((a, t) => a + t.objectives.filter((o) => o.done).length, 0)} of ${list.reduce((a, t) => a + t.objectives.length, 0)} met`} flush>
      <table className="lc-tbl">
        <tbody>
          {list.map((t) => (
            <ObjRows key={t.id} l={l} t={t} openTopic={openTopic} act={act} />
          ))}
        </tbody>
      </table>
    </Panel>
  )
}

function ObjRows({ l, t, openTopic, act }) {
  return (
    <>
      <tr>
        <td className="lc-grp" colSpan={3}>
          <button type="button" className="lc-link" onClick={() => openTopic(t.id)}>
            {topicCode(l, t)} {t.name}
          </button>
        </td>
      </tr>
      {t.objectives.map((o) => (
        <tr key={o.id}>
          <td style={{ width: 28 }}>
            <input type="checkbox" checked={o.done} onChange={() => act((x) => toggleObjective(x, t.id, o.id, new Date()))} aria-label={`Done: ${o.text}`} />
          </td>
          <td className={o.done ? 'lc-done' : ''}>{o.text}</td>
          <td className="r lc-n lc-fa">{o.done ? shortDate(o.doneOn) : ''}</td>
        </tr>
      ))}
    </>
  )
}

function SubjectHistory({ l, s, sessions, openTopic, setConfirm, act }) {
  const sorted = [...sessions].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt ?? '').localeCompare(a.createdAt ?? ''))
  const log = l.log.filter((e) => e.subjectId === s.id).slice(0, 30)
  return (
    <div className="lc-cols lc-c2">
      <Panel title="Study sessions" right={formatMinutes(sessions.reduce((a, x) => a + x.minutes, 0))} flush testId="learning-sessions">
        {sorted.length === 0 ? (
          <p className="lc-empty">No sessions yet.</p>
        ) : (
          <table className="lc-tbl lc-tbl-tight">
            <tbody>
              {sorted.map((x) => {
                const t = x.topicId ? topicOf(l, x.topicId) : null
                return (
                  <tr key={x.id}>
                    <td className="lc-n lc-fa">{shortDate(x.date)}</td>
                    <td>
                      {t ? (
                        <button type="button" className="lc-link" onClick={() => openTopic(t.id)}>
                          {topicCode(l, t)} {t.name}
                        </button>
                      ) : (
                        <span className="lc-fa">General</span>
                      )}
                      {x.note && <div className="lc-xs lc-fa">{x.note}</div>}
                    </td>
                    <td className="r lc-n">{formatMinutes(x.minutes)}</td>
                    <td className="r">
                      <button
                        type="button"
                        className="lc-icon"
                        aria-label={`Delete session on ${shortDate(x.date)}`}
                        onClick={() => setConfirm({ title: 'Delete this session?', message: `${formatMinutes(x.minutes)} on ${shortDate(x.date)}.`, run: () => act((y) => removeSession(y, x.id)) })}
                      >
                        ×
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Panel>
      <Panel title="Change log" flush>
        {log.length === 0 ? (
          <p className="lc-empty">Nothing recorded yet.</p>
        ) : (
          <table className="lc-tbl lc-log">
            <tbody>
              {log.map((e) => (
                <tr key={e.id}>
                  <td className="lc-n lc-fa">{shortDate(stampDate(e.at))}</td>
                  <td>
                    <span className={`lc-tag lc-tag-${e.type}`}>{LOG_TAGS[e.type] ?? e.type}</span>
                  </td>
                  <td>{e.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
    </div>
  )
}

function SubjectRail({ l, subject: s, now }) {
  const cat = categoryOf(l, s.categoryId)
  const sum = subjectSummary(l, s.id, now)
  const c = sum.counts
  return (
    <>
      <RailSection title="Details">
        <dl className="lc-dl">
          <dt>Code</dt>
          <dd className="lc-code">{s.code}</dd>
          <dt>Category</dt>
          <dd>{cat?.name}</dd>
          <dt>Started</dt>
          <dd>{longDate(s.startDate)}</dd>
          <dt>Completed</dt>
          <dd>{longDate(s.doneDate)}</dd>
          <dt>Last session</dt>
          <dd>{longDate(sum.last)}</dd>
          <dt>Next topic</dt>
          <dd>{sum.next ? `${topicCode(l, sum.next)} ${sum.next.name}` : '—'}</dd>
        </dl>
      </RailSection>
      <RailSection title="Topic status">
        <StatusBar counts={c} />
        <dl className="lc-dl lc-dl-n">
          {STATUSES.map((st) => (
            <FragmentPair key={st} label={<Status s={st} />} value={c[st]} />
          ))}
        </dl>
      </RailSection>
      <RailSection title="Resources">
        {s.resources.length === 0 ? (
          <p className="lc-fa lc-xs">Add textbooks, websites or lecture links in Edit.</p>
        ) : (
          <ResourceList list={s.resources} />
        )}
      </RailSection>
      {s.notes && (
        <RailSection title="Notes">
          <p className="lc-xs lc-pre">{s.notes}</p>
        </RailSection>
      )}
    </>
  )
}

function FragmentPair({ label, value }) {
  return (
    <>
      <dt>{label}</dt>
      <dd className="lc-n">{value}</dd>
    </>
  )
}

function ResourceList({ list }) {
  return (
    <ul className="lc-res">
      {list.map((r) => (
        <li key={r.id}>
          {r.url ? (
            <a href={r.url} target="_blank" rel="noreferrer noopener">
              {r.label || r.url}
            </a>
          ) : (
            r.label
          )}
        </li>
      ))}
    </ul>
  )
}

// ---------- Topic entry ----------

function TopicEntry({ l, topic: t, now, openTopic, openSubject, openNote, openDesk, setForm, setConfirm, act }) {
  const s = subjectOf(l, t.subjectId)
  const cat = categoryOf(l, s?.categoryId)
  const parent = t.parentId ? topicOf(l, t.parentId) : null
  const { prev, next } = neighbours(l, t.id)
  const kids = l.topics.filter((x) => x.parentId === t.id).sort((a, b) => a.num - b.num)
  const sessions = l.sessions.filter((x) => x.topicId === t.id).sort((a, b) => b.date.localeCompare(a.date))
  const disc = s?.disciplines.find((d) => d.id === (parent ? parent.disciplineId : t.disciplineId))
  const [objText, setObjText] = useState('')
  const [notes, setNotes] = useState(null)
  const minutes = sessions.reduce((a, x) => a + x.minutes, 0)
  void now
  return (
    <div className="lc-entry" data-testid="learning-topic" style={{ '--c': cat?.color }}>
      <div className="lc-crumb">
        <button type="button" className="lc-link" onClick={openDesk}>
          Learning
        </button>
        <i>›</i>
        <button type="button" className="lc-link" onClick={() => openSubject(s.id)}>
          {s.name}
        </button>
        {disc && (
          <>
            <i>›</i>
            {disc.name}
          </>
        )}
        {parent && (
          <>
            <i>›</i>
            <button type="button" className="lc-link" onClick={() => openTopic(parent.id)}>
              {parent.name}
            </button>
          </>
        )}
      </div>
      <div className="lc-ttl">
        <div>
          <div className="lc-ttl-code">
            <span className="lc-sw" aria-hidden="true" /> <span className="lc-code">{topicCode(l, t)}</span>
            <span className="lc-fa lc-xs"> · {parent ? 'Subtopic' : 'Topic'}</span>
          </div>
          <h1>{t.name}</h1>
          {t.summary && <div className="lc-meta">{t.summary}</div>}
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" disabled={!prev} onClick={() => prev && openTopic(prev.id)} aria-label="Previous topic">
            ‹
          </button>
          <button type="button" className="lc-btn" disabled={!next} onClick={() => next && openTopic(next.id)} aria-label="Next topic">
            ›
          </button>
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'topic', topic: t, subjectId: t.subjectId })}>
            Edit
          </button>
          <AskClaude tools={toolsFor({ kind: 'topic' })} onPick={(tool) => setForm({ type: 'ai', src: { kind: 'topic', id: t.id }, tool })} />
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'session', subjectId: t.subjectId, topicId: t.id })}>
            Log session
          </button>
          {!l.timer && (
            <button type="button" className="lc-btn lc-btn-p" onClick={() => act((x) => startTimer(x, t.subjectId, t.id, new Date()))}>
              ▶ Study
            </button>
          )}
        </div>
      </div>

      {isMedical(l, s) && <p className="lc-med" data-testid="learning-med-note">For study only — not medical advice. Check clinical facts against current, authoritative sources.</p>}

      <div className="lc-status-row" role="radiogroup" aria-label="Status">
        {STATUSES.map((st) => (
          <button key={st} type="button" role="radio" aria-checked={t.status === st} className={`lc-st-btn ${t.status === st ? 'is-on' : ''}`} onClick={() => act((x) => setTopicStatus(x, t.id, st, new Date()))}>
            <span className={`lc-dot lc-st-${st}`} /> {STATUS_LABELS[st]}
          </button>
        ))}
      </div>

      <Panel title="Learning objectives" right={t.objectives.length ? `${t.objectives.filter((o) => o.done).length} of ${t.objectives.length} met` : null} testId="learning-objectives">
        {t.objectives.length === 0 && <p className="lc-fa lc-xs">What should you be able to explain or do when you've learned this?</p>}
        {t.objectives.map((o, i) => (
          <div key={o.id} className="lc-obj">
            <input type="checkbox" checked={o.done} onChange={() => act((x) => toggleObjective(x, t.id, o.id, new Date()))} aria-label={`Done: ${o.text}`} />
            <span className={o.done ? 'lc-done' : ''}>
              <span className="lc-fa lc-n">{i + 1}.</span> {o.text}
            </span>
            {o.done && <span className="lc-n lc-fa lc-xs">{shortDate(o.doneOn)}</span>}
            <button type="button" className="lc-icon" onClick={() => act((x) => removeObjective(x, t.id, o.id))} aria-label={`Remove objective: ${o.text}`}>
              ×
            </button>
          </div>
        ))}
        <form
          className="lc-add-line"
          onSubmit={(e) => {
            e.preventDefault()
            if (!objText.trim()) return
            act((x) => addObjective(x, t.id, objText))
            setObjText('')
          }}
        >
          <input className="lc-inp" value={objText} onChange={(e) => setObjText(e.target.value)} placeholder="Add an objective, e.g. Name the 8 cranial bones" aria-label="New objective" />
          <button type="submit" className="lc-btn">
            Add
          </button>
        </form>
      </Panel>

      {!parent && (
        <Panel
          title="Subtopics"
          right={
            <button type="button" className="lc-link" onClick={() => setForm({ type: 'topic', subjectId: t.subjectId, parentId: t.id, openAfter: false })}>
              ＋ Subtopic
            </button>
          }
          flush
        >
          {kids.length === 0 ? (
            <p className="lc-empty">No subtopics.</p>
          ) : (
            <table className="lc-tbl lc-tbl-tight">
              <tbody>
                {kids.map((k) => (
                  <tr key={k.id} className="lc-row" onClick={() => openTopic(k.id)}>
                    <td className="lc-code">{topicCode(l, k)}</td>
                    <td>
                      <button type="button" className="lc-link" onClick={(e) => (e.stopPropagation(), openTopic(k.id))}>
                        {k.name}
                      </button>
                    </td>
                    <td>
                      <Status s={k.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Panel>
      )}

      <Panel
        title="Notes"
        right={
          notes == null ? (
            <button type="button" className="lc-link" onClick={() => setNotes(t.notes)}>
              {t.notes ? 'Edit' : '＋ Write'}
            </button>
          ) : null
        }
        testId="learning-notes"
      >
        {notes == null ? (
          t.notes ? (
            <div className="lc-prose lc-pre">{t.notes}</div>
          ) : (
            <p className="lc-fa lc-xs">Short working notes for this topic. Full study notes are in Study notes below.</p>
          )
        ) : (
          <>
            <textarea className="lc-ta lc-ta-notes" rows={8} value={notes} onChange={(e) => setNotes(e.target.value)} aria-label="Topic notes" autoFocus />
            <div className="lc-row-btns">
              <button type="button" className="lc-btn lc-btn-p" onClick={() => (act((x) => saveTopicNotes(x, t.id, notes)), setNotes(null))}>
                Save notes
              </button>
              <button type="button" className="lc-btn" onClick={() => setNotes(null)}>
                Cancel
              </button>
            </div>
          </>
        )}
      </Panel>

      <Panel
        title="Study notes"
        right={
          <button type="button" className="lc-link" onClick={() => setForm({ type: 'newNote', subjectId: t.subjectId, topicId: t.id })}>
            ＋ Note
          </button>
        }
        flush
        testId="learning-topic-notes"
      >
        <NoteTable l={l} notes={notesFor(l, { topicId: t.id })} openNote={openNote} showTopic={false} empty="No study notes on this topic yet." />
      </Panel>

      <Panel title="Study history" right={sessions.length ? `${sessions.length} · ${formatMinutes(minutes)}` : null} flush>
        {sessions.length === 0 ? (
          <p className="lc-empty">No sessions on this topic yet.</p>
        ) : (
          <table className="lc-tbl lc-tbl-tight">
            <tbody>
              {sessions.map((x) => (
                <tr key={x.id}>
                  <td className="lc-n lc-fa">{shortDate(x.date)}</td>
                  <td>{x.note || <span className="lc-fa">—</span>}</td>
                  <td className="r lc-n">{formatMinutes(x.minutes)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Panel>
      <div className="lc-ws-ft">
        <button
          type="button"
          className="lc-link lc-danger"
          onClick={() =>
            setConfirm({
              title: `Delete ${t.name}?`,
              message: kids.length ? `Its ${kids.length} subtopics are deleted too. Study time stays with the subject.` : 'Study time stays with the subject.',
              run: () => {
                act((x) => removeTopic(x, t.id))
                openSubject(t.subjectId)
              },
            })
          }
        >
          Delete {parent ? 'subtopic' : 'topic'}
        </button>
      </div>
    </div>
  )
}

function TopicRail({ l, topic: t, openTopic }) {
  const siblings = l.topics.filter((x) => x.subjectId === t.subjectId && (x.parentId ?? null) === (t.parentId ?? null) && x.id !== t.id).sort((a, b) => a.num - b.num)
  return (
    <>
      <RailSection title="Details">
        <dl className="lc-dl">
          <dt>Status</dt>
          <dd>
            <Status s={t.status} />
          </dd>
          <dt>Priority</dt>
          <dd>{PRIORITY_LABELS[t.priority]}</dd>
          <dt>Difficulty</dt>
          <dd>{DIFFICULTY_LABELS[t.difficulty]}</dd>
          <dt>Started</dt>
          <dd>{longDate(t.startDate)}</dd>
          <dt>Completed</dt>
          <dd>{longDate(t.doneDate)}</dd>
        </dl>
      </RailSection>
      <RailSection title="Resources">{t.resources.length === 0 ? <p className="lc-fa lc-xs">Add page ranges, websites or videos in Edit.</p> : <ResourceList list={t.resources} />}</RailSection>
      <RailSection title={t.parentId ? 'Other subtopics' : 'Related topics'}>
        {siblings.length === 0 ? (
          <p className="lc-fa lc-xs">None yet.</p>
        ) : (
          siblings.slice(0, 10).map((x) => (
            <button key={x.id} type="button" className="lc-li" onClick={() => openTopic(x.id)}>
              <span>
                <span className="lc-code">{topicCode(l, x)}</span> {x.name}
              </span>
              <span className={`lc-dot lc-st-${x.status}`} title={STATUS_LABELS[x.status]} />
            </button>
          ))
        )}
      </RailSection>
    </>
  )
}

// ---------- Forms ----------

function ResourcesField({ value, onChange }) {
  const set = (i, patch) => onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)))
  return (
    <div className="field">
      <span className="field-label">Resources (optional)</span>
      {value.map((r, i) => (
        <div key={r.id ?? i} className="lc-res-row">
          <input value={r.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="Title, e.g. Gray's Anatomy ch. 3" aria-label={`Resource ${i + 1} title`} />
          <input value={r.url} onChange={(e) => set(i, { url: e.target.value })} placeholder="Link (optional)" aria-label={`Resource ${i + 1} link`} />
          <button type="button" className="lc-icon" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label={`Remove resource ${i + 1}`}>
            ×
          </button>
        </div>
      ))}
      <button type="button" className="lc-link lc-xs" onClick={() => onChange([...value, { id: `new-${value.length}-${Date.now()}`, label: '', url: '' }])}>
        ＋ Add resource
      </button>
    </div>
  )
}

function CommonFields({ f, set }) {
  return (
    <>
      <div className="field-row">
        <label className="field">
          <span className="field-label">Status</span>
          <select value={f.status} onChange={(e) => set({ status: e.target.value })}>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Priority</span>
          <select value={f.priority} onChange={(e) => set({ priority: e.target.value })}>
            {PRIORITIES.map((s) => (
              <option key={s} value={s}>
                {PRIORITY_LABELS[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Difficulty</span>
          <select value={f.difficulty} onChange={(e) => set({ difficulty: Number(e.target.value) })}>
            {[1, 2, 3].map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span className="field-label">Started (optional)</span>
          <input type="date" value={f.startDate ?? ''} onChange={(e) => set({ startDate: e.target.value || null })} />
        </label>
        <label className="field">
          <span className="field-label">Completed (optional)</span>
          <input type="date" value={f.doneDate ?? ''} onChange={(e) => set({ doneDate: e.target.value || null })} />
        </label>
      </div>
    </>
  )
}

function CategoryForm({ l, category, onClose, onSave, onDelete }) {
  const [f, setF] = useState({ id: category?.id, name: category?.name ?? '', code: category?.code ?? '', color: category?.color ?? CATEGORY_COLORS[l.categories.length % CATEGORY_COLORS.length] })
  const used = category ? l.subjects.filter((s) => s.categoryId === category.id).length : 0
  return (
    <Modal title={category ? 'Edit category' : 'New category'} onClose={onClose} width={440}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!f.name.trim()) return
          onSave(f)
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="e.g. Philosophy" autoFocus required />
        </label>
        <label className="field">
          <span className="field-label">Code (optional)</span>
          <input value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} placeholder="Made from the name" maxLength={6} />
        </label>
        <div className="field">
          <span className="field-label">Colour</span>
          <div className="lc-swatches" role="radiogroup" aria-label="Colour">
            {CATEGORY_COLORS.map((c) => (
              <button key={c} type="button" role="radio" aria-checked={f.color === c} aria-label={c} className={f.color === c ? 'is-on' : ''} style={{ background: c }} onClick={() => setF({ ...f, color: c })} />
            ))}
          </div>
        </div>
        <div className="modal-actions">
          {category && (
            <button
              type="button"
              className="button button-danger-ghost form-delete"
              disabled={used > 0}
              title={used ? 'Move or delete its subjects first' : undefined}
              onClick={() => {
                onDelete(category.id)
                onClose()
              }}
            >
              {used ? `Has ${used} subjects` : 'Delete'}
            </button>
          )}
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {category ? 'Save' : 'Add category'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function SubjectForm({ l, subject, categoryId, onClose, onSave, onAddCategory }) {
  const [f, setF] = useState(() =>
    subject
      ? { ...subject, resources: subject.resources.map((r) => ({ ...r })) }
      : { categoryId: categoryId ?? l.categories[0]?.id ?? '', name: '', code: '', scope: '', status: 'ns', priority: 'medium', difficulty: 2, startDate: null, doneDate: null, notes: '', resources: [] },
  )
  const set = (p) => setF((x) => ({ ...x, ...p }))
  if (!l.categories.length)
    return (
      <Modal title="New subject" onClose={onClose} width={420}>
        <p>Add a category first (for example History or Science).</p>
        <div className="modal-actions">
          <button type="button" className="button button-primary" onClick={onAddCategory}>
            Add a category
          </button>
        </div>
      </Modal>
    )
  return (
    <Modal title={subject ? `Edit ${subject.name}` : 'New subject'} onClose={onClose} width={580}>
      <form
        className="form"
        data-testid="learning-subject-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!f.name.trim()) return
          onSave(f)
          onClose()
        }}
      >
        <div className="field-row">
          <label className="field lc-grow">
            <span className="field-label">Name</span>
            <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Neuroscience" autoFocus required />
          </label>
          <label className="field lc-code-field">
            <span className="field-label">Code</span>
            <input value={f.code} onChange={(e) => set({ code: e.target.value.toUpperCase() })} placeholder="Auto" maxLength={6} />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Category</span>
          <select value={f.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
            {l.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Scope (optional)</span>
          <textarea rows={3} value={f.scope} onChange={(e) => set({ scope: e.target.value })} placeholder="What this subject covers and what you want to be able to do" />
        </label>
        <CommonFields f={f} set={set} />
        <ResourcesField value={f.resources} onChange={(resources) => set({ resources })} />
        <label className="field">
          <span className="field-label">Notes (optional)</span>
          <textarea rows={2} value={f.notes} onChange={(e) => set({ notes: e.target.value })} />
        </label>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {subject ? 'Save' : 'Add subject'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function TopicForm({ l, topic, subjectId, parentId, disciplineId, onClose, onSave }) {
  const [f, setF] = useState(() =>
    topic
      ? { ...topic, resources: topic.resources.map((r) => ({ ...r })) }
      : { subjectId, parentId: parentId ?? null, disciplineId: disciplineId ?? null, name: '', summary: '', status: 'ns', priority: 'medium', difficulty: 2, startDate: null, doneDate: null, notes: '', resources: [] },
  )
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const sub = subjectOf(l, f.subjectId)
  const parents = l.topics.filter((t) => t.subjectId === f.subjectId && !t.parentId && t.id !== topic?.id).sort((a, b) => a.num - b.num)
  const hasKids = topic && l.topics.some((t) => t.parentId === topic.id)
  return (
    <Modal title={topic ? `Edit ${topic.name}` : f.parentId ? 'New subtopic' : 'New topic'} onClose={onClose} width={580}>
      <form
        className="form"
        data-testid="learning-topic-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!f.name.trim()) return
          onSave(f)
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">Name</span>
          <input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Skeletal system" autoFocus required />
        </label>
        <label className="field">
          <span className="field-label">One-line summary (optional)</span>
          <input value={f.summary} onChange={(e) => set({ summary: e.target.value })} placeholder="e.g. Bones of the axial and appendicular skeleton" />
        </label>
        <div className="field-row">
          <label className="field">
            <span className="field-label">Subject</span>
            <select value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value, parentId: null, disciplineId: null })}>
              {l.subjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.code} · {s.name}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span className="field-label">Part of</span>
            <select value={f.parentId ?? ''} onChange={(e) => set({ parentId: e.target.value || null })} disabled={hasKids}>
              <option value="">— a main topic —</option>
              {parents.map((t) => (
                <option key={t.id} value={t.id}>
                  {topicCode(l, t)} {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
        {!f.parentId && (sub?.disciplines.length ?? 0) > 0 && (
          <label className="field">
            <span className="field-label">Discipline</span>
            <select value={f.disciplineId ?? ''} onChange={(e) => set({ disciplineId: e.target.value || null })}>
              <option value="">— none —</option>
              {sub.disciplines.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <CommonFields f={f} set={set} />
        <ResourcesField value={f.resources} onChange={(resources) => set({ resources })} />
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary">
            {topic ? 'Save' : 'Add'}
          </button>
        </div>
      </form>
    </Modal>
  )
}

function SessionForm({ l, subjectId, topicId, now, onClose, onLog, onStart, timerBusy }) {
  const [f, setF] = useState({ subjectId: subjectId ?? l.subjects[0]?.id ?? '', topicId: topicId ?? '', date: todayKey(now), minutes: '', note: '' })
  const set = (p) => setF((x) => ({ ...x, ...p }))
  const topics = syllabus(l, f.subjectId)
  const valid = f.subjectId && Number(f.minutes) > 0
  return (
    <Modal title="Study session" onClose={onClose} width={480}>
      <form
        className="form"
        data-testid="learning-session-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (!valid) return
          onLog({ ...f, topicId: f.topicId || null, minutes: Number(f.minutes) })
          onClose()
        }}
      >
        <label className="field">
          <span className="field-label">Subject</span>
          <select value={f.subjectId} onChange={(e) => set({ subjectId: e.target.value, topicId: '' })}>
            {l.subjects.map((s) => (
              <option key={s.id} value={s.id}>
                {s.code} · {s.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span className="field-label">Topic (optional)</span>
          <select value={f.topicId} onChange={(e) => set({ topicId: e.target.value })}>
            <option value="">— whole subject —</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {topicCode(l, t)} {t.name}
              </option>
            ))}
          </select>
        </label>
        {!timerBusy && (
          <div className="lc-start-now">
            <button
              type="button"
              className="button button-primary"
              disabled={!f.subjectId}
              onClick={() => {
                onStart(f.subjectId, f.topicId || null)
                onClose()
              }}
            >
              ▶ Start timer now
            </button>
            <span className="lc-fa lc-xs">or log time you've already spent:</span>
          </div>
        )}
        <div className="field-row">
          <label className="field">
            <span className="field-label">Date</span>
            <input type="date" value={f.date} onChange={(e) => set({ date: e.target.value })} />
          </label>
          <label className="field">
            <span className="field-label">Minutes</span>
            <input type="number" inputMode="numeric" min="1" max="1440" value={f.minutes} onChange={(e) => set({ minutes: e.target.value })} placeholder="45" />
          </label>
        </div>
        <label className="field">
          <span className="field-label">Note (optional)</span>
          <input value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. Read ch. 3, pp. 112–140" />
        </label>
        <div className="modal-actions">
          <button type="button" className="button button-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="button button-primary" disabled={!valid}>
            Log session
          </button>
        </div>
      </form>
    </Modal>
  )
}
