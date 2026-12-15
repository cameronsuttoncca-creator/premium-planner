/** Step 108.3: one tap to link the last spreadsheet again, with no pasting. */
export default function SheetReconnect({ sheets, onOpenBudget, label = 'Connect it on the Budget page' }) {
  if (sheets.lastSheet) {
    const name = sheets.lastSheet.title ? `\u201c${sheets.lastSheet.title}\u201d` : 'your spreadsheet'
    return (
      <button type="button" className="button button-small notice-action" data-testid="sheet-reconnect" onClick={sheets.reconnect}>
        Reconnect {name}
      </button>
    )
  }
  return (
    <button type="button" className="text-button" onClick={onOpenBudget}>
      {label}
    </button>
  )
}
