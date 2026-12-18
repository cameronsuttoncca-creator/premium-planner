// Step 149: the Learning center's eight header tabs and which pages light each one up.

/** [id, label, view kinds that light it up]. The id is also the view kind of the tab's front page. */
export const LEARNING_TABS = [
  ['desk', 'Overview', ['desk']],
  ['subjects', 'Subjects', ['subjects', 'subject', 'topic', 'note']],
  ['library', 'Reading', ['library', 'source']],
  ['cards', 'Flashcards', ['cards', 'review', 'fromNotes']],
  ['exams', 'Exams', ['exams', 'attempt', 'result']],
  ['courses', 'Courses', ['courses', 'course']],
  ['atlas', 'Timelines', ['atlas', 'timeline', 'tree', 'makeCards']],
  ['analytics', 'Progress', ['analytics']],
]

/** The tab a view belongs to. */
export const tabForKind = (kind) => LEARNING_TABS.find(([, , kinds]) => kinds.includes(kind))?.[0] ?? 'desk'
