import { useJournalLook } from '../lib/journalLook'

/**
 * The small line above a page's title: "Wealth · Budget · Saturday, December 26". The Journal look (Step 237)
 * gets it in parts, because it writes the section on the folder's tab and the note beside the title. Every
 * other look gets one line of text.
 */
export function PageEyebrow({ className, section, page, note }) {
  const { shown: journal } = useJournalLook()
  if (!journal) {
    return (
      <p className={className}>
        {`${section} · ${page}${note ? ' · ' : ''}`}
        {note}
      </p>
    )
  }
  return (
    <p className={className}>
      <span className="eb-section">{section}</span>
      <span className="eb-page"> · {page}</span>
      {note && (
        <>
          <span className="eb-dot"> · </span>
          <span className="eb-note">{note}</span>
        </>
      )}
    </p>
  )
}
