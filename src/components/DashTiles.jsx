// The desktop Dashboard's tiles (Step 46): shown in the saved order and widths, and,
// after "Edit Dashboard", moved (drag or arrows), resized (Small / Medium / Large) and
// hidden. The phone's Home doesn't use this.
import { useRef, useState } from 'react'
import { SIZES, canNudge, hideTile, moveTile, nudgeTile, resizeTile, showTile, tileName, visibleTiles } from '../lib/dashLayout'
import { ConfirmDialog } from './Modal'

const ARROWS = [
  { dir: 'left', label: 'left', glyph: '←' },
  { dir: 'up', label: 'up', glyph: '↑' },
  { dir: 'down', label: 'down', glyph: '↓' },
  { dir: 'right', label: 'right', glyph: '→' },
]

/** cards: { [tile id]: the card to show }. */
export function DashTiles({ layout, cards, editing, onChange }) {
  const [dragging, setDragging] = useState(null)
  const dragId = useRef(null) // set at once, so a quick drag still knows which tile it is
  const [drop, setDrop] = useState(null) // { id, after }
  const tiles = visibleTiles(layout)

  if (!editing) {
    return (
      <div className="dash-tiles" data-testid="dash-tiles">
        {tiles.map((t) => (
          <div key={t.id} className="dash-tile" data-tile={t.id} data-size={t.size} style={{ gridColumn: `span ${t.size}` }}>
            {cards[t.id]}
          </div>
        ))}
      </div>
    )
  }

  const whereOver = (e, t) => {
    const box = e.currentTarget.getBoundingClientRect()
    // A full-width tile: top half = before, bottom half = after; otherwise left / right half.
    return t.size === 3 ? e.clientY > box.top + box.height / 2 : e.clientX > box.left + box.width / 2
  }
  const endDrag = () => {
    dragId.current = null
    setDragging(null)
    setDrop(null)
  }

  return (
    <div className="dash-tiles is-editing" data-testid="dash-tiles">
      {tiles.map((t) => {
        const name = tileName(t.id)
        const dropClass = drop?.id === t.id && dragging && dragging !== t.id ? (drop.after ? ' drop-after' : ' drop-before') : ''
        return (
          <div
            key={t.id}
            className={`dash-tile is-editing${dragging === t.id ? ' is-dragging' : ''}${dropClass}`}
            data-tile={t.id}
            data-size={t.size}
            data-testid="dash-tile"
            style={{ gridColumn: `span ${t.size}` }}
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', t.id)
              dragId.current = t.id
              setDragging(t.id)
            }}
            onDragOver={(e) => {
              if (!dragId.current || dragId.current === t.id) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
              const after = whereOver(e, t)
              if (drop?.id !== t.id || drop.after !== after) setDrop({ id: t.id, after })
            }}
            onDrop={(e) => {
              e.preventDefault()
              const id = dragId.current || e.dataTransfer.getData('text/plain')
              if (id && id !== t.id) onChange(moveTile(layout, id, t.id, whereOver(e, t)))
              endDrag()
            }}
            onDragEnd={endDrag}
          >
            <div className="dash-tile-tools" role="group" aria-label={`${name} tile`}>
              <span className="dash-tile-handle" aria-hidden="true" title="Drag to move">
                ⠿
              </span>
              <span className="dash-tile-name">{name}</span>
              <span className="dash-tile-buttons">
                <span className="dash-size" role="group" aria-label={`${name} size`}>
                  {SIZES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      aria-pressed={t.size === s.id}
                      aria-label={s.label}
                      title={`${s.label} (${s.id === 1 ? '1 column' : `${s.id} columns`})`}
                      onClick={() => onChange(resizeTile(layout, t.id, s.id))}
                    >
                      {s.label[0]}
                    </button>
                  ))}
                </span>
                {ARROWS.map((a) => (
                  <button
                    key={a.dir}
                    type="button"
                    className="icon-button dash-arrow"
                    aria-label={`Move ${name} ${a.label}`}
                    disabled={!canNudge(layout, t.id, a.dir)}
                    onClick={() => onChange(nudgeTile(layout, t.id, a.dir))}
                  >
                    <span aria-hidden="true">{a.glyph}</span>
                  </button>
                ))}
                <button type="button" className="button button-ghost button-small dash-hide" aria-label={`Hide ${name}`} onClick={() => onChange(hideTile(layout, t.id))}>
                  Hide
                </button>
              </span>
            </div>
            {/* The card can't be clicked while editing, so a drag never opens a page by mistake. */}
            <div className="dash-tile-body" inert>
              {cards[t.id]}
            </div>
          </div>
        )
      })}
    </div>
  )
}

/** The bar shown while editing: hidden tiles to bring back, Reset and Done. */
export function DashEditBar({ layout, onChange, onReset, onDone }) {
  const [confirmReset, setConfirmReset] = useState(false)
  return (
    <section className="dash-edit-bar" aria-label="Edit Dashboard" data-testid="dash-edit-bar">
      <div className="dash-edit-text">
        <strong>Editing your Dashboard.</strong> Drag a tile to move it, or use its arrows. S, M and L make it 1, 2 or 3 columns wide.
      </div>
      <div className="dash-hidden-tiles" data-testid="dash-hidden-tiles">
        <span className="muted">Hidden tiles:</span>
        {layout.hidden.length === 0 ? (
          <span className="muted">none</span>
        ) : (
          layout.hidden.map((id) => (
            <button key={id} type="button" className="place-chip dash-show-chip" aria-label={`Show ${tileName(id)}`} onClick={() => onChange(showTile(layout, id))}>
              + {tileName(id)}
            </button>
          ))
        )}
      </div>
      <div className="dash-edit-actions">
        <button type="button" className="button button-ghost button-small" onClick={() => setConfirmReset(true)}>
          Reset to default layout
        </button>
        <button type="button" className="button button-primary button-small" onClick={onDone}>
          Done
        </button>
      </div>
      {confirmReset && (
        <ConfirmDialog
          title="Reset the Dashboard?"
          message="Every tile goes back to its starting place and size, and hidden tiles show again."
          confirmLabel="Reset layout"
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => {
            setConfirmReset(false)
            onReset()
          }}
        />
      )}
    </section>
  )
}
