// Step 195: the rows of a file that couldn't be read, so you can see what was left out and type it in.
export function SkippedRows({ rows = [] }) {
  if (!rows.length) return null
  return (
    <details className="skipped-rows" data-testid="skipped-rows">
      <summary>Show the rows left out</summary>
      <ul>
        {rows.map((r, i) => (
          <li key={i}>{r || '(empty)'}</li>
        ))}
      </ul>
    </details>
  )
}
