// Step 151 (Direction A, "five rooms"): the Learning center's five header tabs and which pages light each one up.

/** [id, label, view kinds that light it up]. The id is also the view kind of the tab's front page. */
export const LEARNING_TABS = [
  ['desk', 'Today', ['desk']],
  ['subjects', 'Subjects', ['subjects', 'subject', 'topic', 'courses', 'course']],
  ['library', 'Library', ['library', 'source', 'note', 'atlas', 'timeline', 'tree', 'makeCards']],
  ['practice', 'Practice', ['practice', 'cards', 'review', 'fromNotes', 'exams', 'attempt', 'result']],
  ['analytics', 'Progress', ['analytics']],
]

/** The tab a view belongs to. */
export const tabForKind = (kind) => LEARNING_TABS.find(([, , kinds]) => kinds.includes(kind))?.[0] ?? 'desk'

// A subject has three tabs (four with timelines or family trees). Old tab names from links elsewhere map onto them.
const OLD_SUBJECT_TABS = { overview: 'topics', syllabus: 'topics', objectives: 'topics', history: 'topics', readings: 'notes', timelines: 'atlas', trees: 'atlas' }
export const subjectTab = (tab) => OLD_SUBJECT_TABS[tab] ?? tab ?? 'topics'
