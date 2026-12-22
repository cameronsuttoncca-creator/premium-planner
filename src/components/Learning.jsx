// The Learning & Education Center, Stage 2 (Step 110): a research-style subject library.
// Computer: three panes — an index tree on the left, the workspace in the middle and a context rail
// on the right. Phone: Desk / Library tabs, a back link on each page and the rail's sections underneath.
import { useEffect, useState } from 'react'
import { Modal, ConfirmDialog } from './Modal'
import { useBackTrail } from '../hooks/useBack'
import { useNarrowScreen } from '../hooks/useNarrowScreen'
import { todayKey } from '../lib/dates'
import { shortDate, longDate, stampDate } from './learningFormat'
import { Status, Panel, RailSection } from './LearningParts'
import { LibraryPage, LibraryRail, SourceRecord, SourceRail, NotePage, NoteRail, NoteTable, SubjectNotes, SubjectReadings, SourceForm, ChaptersForm, ReadingForm, NewNoteForm, ExportView } from './LearningLibrary'
import { CardsPage, CardsRail, ReviewSession, CardForm, FromNotesPage, ImportForm } from './LearningCards'
import { ExamsPage, ExamsRail, AttemptView, ResultView, QuestionForm } from './LearningExams'
import { ScoreForm, OfficialForm, GoalsForm } from './LearningScores'
import { ProgressPage } from './LearningProgress'
import { topicPractice } from '../lib/progress'
import { CoursesPage, CourseView, CourseRail, CourseForm, ItemRow } from './LearningCourses'
import { courseOf, courseSummary, focusCourse } from '../lib/courses'
import { LearningHeader, TodayPage, SubjectsPage, StatusBar, WeekChart } from './LearningHome'
import { LibraryHub, PracticePage } from './LearningHubs'
import { tabForKind, subjectTab } from '../lib/learningTabs'
import { AiHelpWindow, AskClaude } from './LearningAI'
import { SubjectTimelines, SubjectTrees, AtlasPage, TimelineView, TimelineRail, TreeView, TreeRail, MakeCardsPage, CollectionForm, EventForm, EraForm, PersonForm } from './LearningTimelines'
import { timelineOf, treeOf } from '../lib/timelines'
import { toolsFor } from '../lib/aiHelp'
import { EMPTY_EXAM, startExam, startAttempt, questionOf } from '../lib/exams'
import { sourceOf, noteOf, notesFor, saveSource, removeSource, logReading, addNote, removeNote } from '../lib/learningLibrary'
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
  subjectSummary,
} from '../lib/learning'

const LOG_TAGS = { session: 'Session', status: 'Status', created: 'New', objective: 'Objective' }

const isMedical = (l, subject) => categoryOf(l, subject?.categoryId)?.code === 'MED'

export function LearningView({ target, learning, now, update }) {
  const narrow = useNarrowScreen()
  const l = learning
  const initial =
    target?.kind === 'subject'
      ? { kind: 'subject', id: target.id, tab: 'topics' }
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
                  : ['subjects', 'library', 'practice'].includes(target?.kind)
                    ? { kind: target.kind } // Step 154: links from the Home Learning room
                  : target?.kind === 'timeline' || target?.kind === 'tree'
                    ? { kind: target.kind, id: target.id }
                    : { kind: 'desk' }
  const [sel, setSel] = useState(initial)
  const [phoneTab, setPhoneTab] = useState(() => (tabForKind(initial.kind) === initial.kind ? initial.kind : 'desk'))
  const [anRange, setAnRange] = useState(6)
  const [form, setForm] = useState(() => (target?.kind === 'card' ? { type: 'card', cardId: target.id } : target?.kind === 'question' ? { type: 'question', questionId: target.id } : null))
  const [noteRev, setNoteRev] = useState(0) // Step 119: reloads a note page after Claude's text is added to it
  const [examCfg, setExamCfg] = useState(EMPTY_EXAM)
  const [confirm, setConfirm] = useState(null)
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
  const view = gone ? { kind: sel.kind === 'source' ? 'library' : sel.kind === 'course' ? 'subjects' : ['timeline', 'tree', 'makeCards'].includes(sel.kind) ? 'atlas' : 'desk' } : sel

  // Step 181: Back goes through what you opened here before it leaves the Learning center.
  useBackTrail(
    {
      key: [view.kind, view.id ?? (view.kind === 'makeCards' ? view.src.id : '')].join(':'),
      level: view.kind === 'desk' ? 'root' : ['attempt', 'review', 'makeCards'].includes(view.kind) ? 'pass' : tabForKind(view.kind) === view.kind ? 'front' : null,
      sel: view,
      phoneTab,
    },
    (was) => {
      setPhoneTab(was.phoneTab)
      open(was.sel)
    },
  )

  const open = (next) => {
    setSel(next)
    if (narrow) window.scrollTo?.(0, 0)
  }
  const openSubject = (id, tab = 'topics') => open({ kind: 'subject', id, tab })
  const openTopic = (id) => open({ kind: 'topic', id })
  const openSource = (id, tab = 'contents') => open({ kind: 'source', id, tab })
  const openNote = (id) => open({ kind: 'note', id })
  const openLibrary = () => open({ kind: 'library' })
  const openCards = (tab = 'decks') => open({ kind: 'cards', tab })
  const startReview = (deck) => open({ kind: 'review', deck, n: Date.now() })
  const openFromNotes = (subjectId) => open({ kind: 'fromNotes', subjectId })
  const openExams = (tab = 'bank') => open({ kind: 'exams', tab })
  const openResult = (id) => open({ kind: 'result', id })
  const openCourse = (id) => open({ kind: 'course', id })
  const openTimeline = (id) => open({ kind: 'timeline', id })
  const openTree = (id) => open({ kind: 'tree', id })
  const openAtlas = () => open({ kind: 'library', lk: 'atlas' })
  const openMakeCards = (src) => open({ kind: 'makeCards', src })
  // Step 151: a header tab (or a Today card's link) opens that tab's front page.
  const go = (id, tab) => {
    if (narrow) setPhoneTab(tabForKind(id))
    open(id === 'cards' ? { kind: 'cards', tab: tab ?? 'decks' } : id === 'exams' ? { kind: 'exams', tab: tab ?? 'bank' } : id === 'library' ? { kind: 'library', lk: tab ?? 'books' } : { kind: id })
  }
  const toSubjects = () => go('subjects')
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
    else if (t.kind === 'scores') {
      // Step 152: scores live on Progress; jump to the goals table.
      go('analytics')
      setTimeout(() => document.getElementById('learning-goals')?.scrollIntoView({ block: 'start' }), 0)
    }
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
        openCourse={openCourse}
        onOpenItem={openCourseItem}
        openDesk={toSubjects}
        setForm={setForm}
        setConfirm={setConfirm}
        act={act}
      />
    )
    rail = <SubjectRail l={l} subject={subject} now={nowDate} act={act} />
  } else if (view.kind === 'topic') {
    main = <TopicEntry l={l} topic={topic} now={nowDate} openTopic={openTopic} openSubject={openSubject} openNote={openNote} openDesk={toSubjects} startReview={startReview} practise={onAttention} setForm={setForm} setConfirm={setConfirm} act={act} />
    rail = <TopicRail l={l} topic={topic} openTopic={openTopic} />
  } else if (view.kind === 'source') {
    main = (
      <SourceRecord
        l={l}
        source={source}
        now={nowDate}
        tab={view.tab ?? 'contents'}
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
  } else if (view.kind === 'practice' || (narrow && phoneTab === 'practice' && view.kind === 'desk')) {
    main = <PracticePage l={l} now={nowDate} narrow={narrow} startReview={startReview} openCards={openCards} openExams={openExams} openFromNotes={openFromNotes} openResult={openResult} startCfg={startCfg} setForm={setForm} />
    rail = null
  } else if (view.kind === 'attempt' && l.attempt) {
    main = <AttemptView l={l} narrow={narrow} act={act} onFinished={(id) => (id ? openResult(id) : openExams())} onLeave={() => openExams()} />
    rail = null
  } else if (view.kind === 'result' && (l.results ?? []).some((r) => r.id === view.id)) {
    main = <ResultView key={view.id} l={l} resultId={view.id} narrow={narrow} openExams={openExams} act={act} setForm={setForm} onStarted={() => open({ kind: 'attempt' })} setConfirm={setConfirm} />
    rail = narrow ? null : <ExamsRail l={l} now={nowDate} startCfg={startCfg} openResult={openResult} act={act} />
  } else if ((['exams', 'attempt', 'result'].includes(view.kind) && !(view.kind === 'exams' && view.tab === 'scores')) || (narrow && phoneTab === 'exams')) {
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
      />
    )
    rail = narrow ? null : <ExamsRail l={l} now={nowDate} startCfg={startCfg} openResult={openResult} act={act} />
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
  } else if (view.kind === 'course') {
    main = <CourseView key={view.id} l={l} courseId={view.id} now={nowDate} narrow={narrow} openDesk={toSubjects} openCourses={() => openSubject(course.subjectId, 'plan')} onOpenItem={openCourseItem(course)} setForm={setForm} setConfirm={setConfirm} act={act} />
    rail = narrow ? null : <CourseRail l={l} course={course} now={nowDate} onOpenItem={openCourseItem(course)} />
  } else if (view.kind === 'courses') {
    main = <CoursesPage l={l} now={nowDate} narrow={narrow} openDesk={() => open({ kind: 'desk' })} openCourse={openCourse} setForm={setForm} />
    rail = null
  } else if (view.kind === 'analytics' || (view.kind === 'exams' && view.tab === 'scores') || (narrow && phoneTab === 'analytics')) {
    main = <ProgressPage l={l} now={nowDate} narrow={narrow} range={anRange} setRange={setAnRange} onAction={onAttention} openSubject={openSubject} openResult={openResult} setForm={setForm} links={scoreLinks} />
    rail = null
  } else if (view.kind === 'library' || view.kind === 'atlas' || (narrow && phoneTab === 'library')) {
    const lk = view.kind === 'atlas' ? 'atlas' : view.lk ?? 'books'
    main = (
      <LibraryHub
        l={l}
        now={nowDate}
        narrow={narrow}
        kind={lk}
        setKind={(k) => setSel({ kind: 'library', lk: k })}
        openSource={openSource}
        openNote={openNote}
        openTimeline={openTimeline}
        openTree={openTree}
        setForm={setForm}
      />
    )
    rail = narrow || lk !== 'books' ? null : <LibraryRail l={l} now={nowDate} openSource={openSource} openNote={openNote} setForm={setForm} />
  } else if (view.kind === 'subjects' || (narrow && phoneTab === 'subjects')) {
    main = <SubjectsPage l={l} now={nowDate} openSubject={openSubject} setForm={setForm} />
    rail = null
  } else {
    const fc = focusCourse(l, nowDate)
    main = (
      <TodayPage
        l={l}
        now={nowDate}
        narrow={narrow}
        go={go}
        openSubject={openSubject}
        openTopic={openTopic}
        openCourse={openCourse}
        openSource={openSource}
        startReview={startReview}
        onAttention={onAttention}
        onOpenItem={fc ? openCourseItem(fc) : () => {}}
        setForm={setForm}
        act={act}
      />
    )
    rail = null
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
      {form?.type === 'course' && (form.courseId ? !!courseOf(l, form.courseId) : true) && <CourseForm key={form.courseId ?? 'new'} l={l} courseId={form.courseId} subjectId={form.subjectId} onClose={() => setForm(null)} onSaved={openCourse} act={act} />}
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
    const top = view.kind === 'desk' || view.kind === phoneTab
    const front = { cards: 'practice', exams: 'practice', courses: 'subjects' }[view.kind]
    return (
      <div className="view lc-view lc-phone" data-testid="learning-view">
        {top && <LearningHeader active={phoneTab} narrow timerOn={!!l.timer} onTab={go} setForm={setForm} />}
        {front && (
          <button type="button" className="lc-link lc-cr-back" onClick={() => go(front)}>
            ‹ {front === 'practice' ? 'Practice' : 'Subjects'}
          </button>
        )}
        {timerBar}
        <div className="lc-ph-main">{main}</div>
        {rail && <div className="lc-ph-rail">{rail}</div>}
        {forms}
      </div>
    )
  }

  return (
    <div className="lc-view lc-desk-layout lc-v2" data-testid="learning-view">
      <LearningHeader active={tabForKind(view.kind)} timerOn={!!l.timer} onTab={go} setForm={setForm} />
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
        {top ? top.name : sub?.name}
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


// ---------- Subject workspace ----------

// Step 151: a subject has three tabs (four when it has timelines or family trees). Old tab names from
// links elsewhere (overview, syllabus, objectives, readings, history, timelines, trees) map onto them.

function SubjectWorkspace({ l, subject: s, tab: rawTab, setTab, now, openTopic, openNote, openSource, openTimeline, openTree, openCourse, onOpenItem, openDesk, setForm, setConfirm, act }) {
  const cat = categoryOf(l, s.categoryId)
  const sum = subjectSummary(l, s.id, now)
  const sessions = l.sessions.filter((x) => x.subjectId === s.id)
  const plans = (l.courses ?? []).filter((c) => c.subjectId === s.id)
  const nTl = (l.timelines ?? []).filter((x) => x.subjectId === s.id).length + (l.trees ?? []).filter((x) => x.subjectId === s.id).length
  const nNotes = notesFor(l, { subjectId: s.id }).length + (l.sources ?? []).filter((x) => x.subjectIds.includes(s.id)).length
  const tabs = [['topics', 'Topics', sum.topics], ['notes', 'Notes & books', nNotes], ['plan', 'Study plan', plans.length || null], ...(nTl ? [['atlas', 'Timelines & trees', nTl]] : [])]
  let tab = subjectTab(rawTab)
  if (!tabs.some(([id]) => id === tab)) tab = 'topics'
  return (
    <div className="lc-ws" data-testid="learning-subject" style={{ '--c': cat?.color }}>
      <div className="lc-crumb">
        <button type="button" className="lc-link" onClick={openDesk}>
          Subjects
        </button>
        <i>›</i>
        {cat?.name}
      </div>
      <div className="lc-ttl">
        <div>
          <h1>
            <span className="lc-sw" aria-hidden="true" /> {s.name}
          </h1>
          <div className="lc-meta">
            <Status s={s.status} /> · {sum.learned} of {sum.topics} topics learning or better · {formatMinutes(sum.minutesAll)} studied
            {sum.last ? ` · last studied ${shortDate(sum.last)}` : ''}
          </div>
        </div>
        <div className="lc-ttl-btns">
          <button type="button" className="lc-btn" onClick={() => setForm({ type: 'subject', subject: s })}>
            Edit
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
        {tabs.map(([id, label, n]) => (
          <button key={id} type="button" role="tab" aria-selected={tab === id} className={tab === id ? 'is-on' : ''} onClick={() => setTab(id)}>
            {label}
            {n != null && <small>{n}</small>}
          </button>
        ))}
      </div>
      {tab === 'topics' && (
        <>
          <SubjectSyllabus l={l} s={s} openTopic={openTopic} setForm={setForm} setConfirm={setConfirm} act={act} />
          {sum.objectives > 0 && <SubjectObjectives l={l} s={s} openTopic={openTopic} act={act} />}
          <details className="lc-fold" data-testid="learning-subject-history">
            <summary>
              Study history <small>{sessions.length} sessions · {formatMinutes(sum.minutesAll)}</small>
            </summary>
            <SubjectHistory l={l} s={s} sessions={sessions} openTopic={openTopic} setConfirm={setConfirm} act={act} />
          </details>
          {!nTl && (
            <p className="lc-fa lc-xs">
              Build a{' '}
              <button type="button" className="lc-link" onClick={() => setForm({ type: 'timeline', subjectId: s.id })}>
                timeline
              </button>{' '}
              or a{' '}
              <button type="button" className="lc-link" onClick={() => setForm({ type: 'tree', subjectId: s.id })}>
                family tree
              </button>{' '}
              for this subject.
            </p>
          )}
        </>
      )}
      {tab === 'notes' && (
        <>
          <SubjectNotes l={l} s={s} openNote={openNote} setForm={setForm} />
          <SubjectReadings l={l} s={s} openSource={openSource} setForm={setForm} />
        </>
      )}
      {tab === 'plan' && <SubjectPlans l={l} s={s} plans={plans} now={now} openCourse={openCourse} onOpenItem={onOpenItem} setForm={setForm} act={act} />}
      {tab === 'atlas' && (
        <>
          <SubjectTimelines l={l} s={s} openTimeline={openTimeline} setForm={setForm} />
          <SubjectTrees l={l} s={s} openTree={openTree} setForm={setForm} />
        </>
      )}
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

/** The subject's study plans: each with its progress and this week's checklist. */
function SubjectPlans({ l, s, plans, now, openCourse, onOpenItem, setForm, act }) {
  if (!plans.length)
    return (
      <Panel title="Study plan">
        <p className="lc-empty">No study plan for {s.name} yet. A plan splits the subject into weeks, each with readings, notes, cards and an exam, with target dates.</p>
        <button type="button" className="lc-btn lc-btn-p" onClick={() => setForm({ type: 'course', subjectId: s.id })} data-testid="learning-new-plan">
          ＋ Study plan
        </button>
      </Panel>
    )
  return (
    <>
      {plans.map((c) => {
        const cs = courseSummary(l, c, now)
        const cur = cs.current
        return (
          <Panel
            key={c.id}
            title={c.name}
            right={
              <button type="button" className="lc-link" onClick={() => openCourse(c.id)}>
                Whole plan ›
              </button>
            }
            testId="learning-subject-plan"
          >
            <div className="lc-fa lc-xs">
              {c.modules.length} weeks · {cs.pct}% done ({cs.itemsDone} of {cs.itemsTotal}) · {cs.status === 'behind' ? `${cs.behind} days behind` : cs.finished ? 'finished' : 'on schedule'}
              {cs.estimate?.courseBy ? ` · at your pace you finish around ${shortDate(cs.estimate.courseBy)}` : ''}
            </div>
            <div className="lc-oc-bar">
              <i style={{ width: `${cs.pct}%` }} />
            </div>
            {cur && (
              <div className="lc-plan-cur">
                <b>{/^week\b/i.test(cur.m.title) ? cur.m.title : `Week ${cur.n} · ${cur.m.title}`}</b>
                <span className="lc-fa lc-xs">
                  {cur.m.target ? ` · target ${shortDate(cur.m.target)}` : ''} · {cur.doneCount} of {cur.items.length}
                </span>
                {cur.items.map((x) => (
                  <ItemRow key={x.it.id} course={c} row={cur} x={x} onOpenItem={onOpenItem(c)} onLogScore={(it) => setForm({ type: 'score', courseId: c.id, itemId: it.id })} act={act} />
                ))}
              </div>
            )}
          </Panel>
        )
      })}
      <button type="button" className="lc-link lc-xs" onClick={() => setForm({ type: 'course', subjectId: s.id })} data-testid="learning-new-plan">
        ＋ Another study plan
      </button>
    </>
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

function SyllabusTable({ l, groups, openTopic, compact, onAddTo }) {
  const any = groups.some((g) => g.topics.length)
  if (!any && !onAddTo) return <p className="lc-empty">No topics yet.</p>
  return (
    <div className="lc-tbl-wrap">
      <table className="lc-tbl" data-testid="learning-syllabus">
        <thead>
          <tr>
            <th className="lc-code" aria-label="Subject" />
            <th>Topic</th>
            <th>Status</th>
            <th className="r lc-hide-s">Objectives</th>
            {!compact && <th className="r lc-hide-s">Started</th>}
          </tr>
        </thead>
        <tbody>
          {groups.map((g) => (
            <SyllabusGroup key={g.id ?? 'other'} l={l} g={g} compact={compact} openTopic={openTopic} onAddTo={onAddTo} cols={compact ? 4 : 5} />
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
      <details className="lc-fold" data-testid="learning-disciplines">
        <summary>
          Sections <small>{s.disciplines.length ? `${s.disciplines.length} · topics are grouped under them` : 'optional: group topics under headings'}</small>
        </summary>
        <p className="lc-fa lc-xs">Sections are the branches of a subject (for Anatomy: gross anatomy, histology, neuroanatomy). Topics are grouped under them.</p>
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
          <input className="lc-inp" value={newDisc} onChange={(e) => setNewDisc(e.target.value)} placeholder="New section, e.g. Histology" aria-label="New discipline" />
          <button type="submit" className="lc-btn">
            Add
          </button>
        </form>
      </details>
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

function ObjRows({ t, openTopic, act }) {
  return (
    <>
      <tr>
        <td className="lc-grp" colSpan={3}>
          <button type="button" className="lc-link" onClick={() => openTopic(t.id)}>
            {t.name}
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
                          {t.name}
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

function SubjectRail({ l, subject: s, now, act }) {
  const sum = subjectSummary(l, s.id, now)
  return (
    <>
      <RailSection title="About" testId="learning-subject-about">
        <ScopeEditor value={s.scope} onSave={(text) => act((x) => saveSubjectScope(x, s.id, text))} />
        <p className="lc-fa lc-xs">
          {s.startDate ? `Started ${longDate(s.startDate)}` : 'Not started'}
          {s.doneDate ? ` · completed ${longDate(s.doneDate)}` : ''}
        </p>
      </RailSection>
      <RailSection title="Up next">
        <p className="lc-xs">{sum.next ? sum.next.name : 'Every topic is underway.'}</p>
      </RailSection>
      <RailSection title="Links">
        {s.resources.length === 0 ? <p className="lc-fa lc-xs">Add websites or lecture links in Edit.</p> : <ResourceList list={s.resources} />}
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

function TopicEntry({ l, topic: t, now, openTopic, openSubject, openNote, openDesk, startReview, practise, setForm, setConfirm, act }) {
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
  const pr = topicPractice(l, t.id, now)
  return (
    <div className="lc-entry" data-testid="learning-topic" style={{ '--c': cat?.color }}>
      <div className="lc-crumb">
        <button type="button" className="lc-link" onClick={openDesk}>
          Subjects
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
            <span className="lc-sw" aria-hidden="true" /> <span className="lc-fa lc-xs">{parent ? 'Subtopic' : 'Topic'}</span>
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

      <div className="lc-topic-grid">
        <Panel title="Practise this topic" testId="learning-topic-practice">
          <div className="lc-tp-row">
            <div className="lc-tp-fig">
              <div>
                <b className="lc-n">{pr.due}</b> <span className="lc-fa">{pr.cards ? `cards due of ${pr.cards}` : 'no flashcards yet'}</span>
              </div>
              {pr.cards > 0 ? (
                <button type="button" className="lc-btn lc-btn-gd" disabled={!pr.due && !pr.fresh} onClick={() => startReview({ topicId: t.id })}>
                  {pr.due || pr.fresh ? 'Review' : 'Nothing due'}
                </button>
              ) : (
                <button type="button" className="lc-link lc-xs" onClick={() => setForm({ type: 'card', subjectId: t.subjectId, topicId: t.id })}>
                  ＋ Card
                </button>
              )}
            </div>
            <div className="lc-tp-fig">
              <div>
                <b className="lc-n">{pr.latest != null ? `${pr.latest}%` : '—'}</b>{' '}
                <span className="lc-fa">{pr.latest != null ? `latest${pr.goal != null ? ` · goal ${pr.goal}%` : ''}` : 'no scores yet'}</span>
              </div>
              {pr.latest != null && pr.goal != null && (
                <span className="lc-tp-bar" aria-hidden="true">
                  <i style={{ width: `${Math.min(100, pr.latest)}%` }} />
                  <em style={{ left: `${Math.min(100, pr.goal)}%` }} />
                </span>
              )}
              {pr.questionIds.length > 0 ? (
                <button type="button" className="lc-btn" disabled={!!l.attempt} onClick={() => practise({ kind: 'practice', questionIds: pr.questionIds, name: `${t.name} practice` })}>
                  Practise {pr.questionIds.length} question{pr.questionIds.length === 1 ? '' : 's'}
                </button>
              ) : (
                <span className="lc-fa lc-xs">No questions on this topic yet.</span>
              )}
            </div>
          </div>
        </Panel>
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
      </div>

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

      <details className="lc-fold" data-testid="learning-topic-history">
        <summary>
          Study history <span className="lc-fa">{sessions.length ? `${sessions.length} session${sessions.length === 1 ? '' : 's'} · ${formatMinutes(minutes)}` : 'none yet'}</span>
        </summary>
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
      </details>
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
      {/* Step 152: priority and difficulty are kept but tucked away. */}
      <details className="lc-fold lc-form-more">
        <summary>Priority and difficulty</summary>
        <div className="field-row">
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
      </details>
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
                  {t.name}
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
                {t.name}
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
