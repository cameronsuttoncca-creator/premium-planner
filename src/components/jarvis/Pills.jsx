// A row of choices with one picked, for Settings → JARVIS.

export function Pills({ name, label, options, value, onPick }) {
  return (
    <div className="look-pills" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <label key={o.id} className={`look-pill ${value === o.id ? 'is-selected' : ''}`}>
          <input type="radio" name={name} value={o.id} checked={value === o.id} onChange={() => onPick(o.id)} />
          {o.label}
        </label>
      ))}
    </div>
  )
}
