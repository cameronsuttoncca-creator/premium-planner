// The desktop Dashboard's tiles (Step 46): shown in the saved order and widths, and,
// after "Edit Dashboard", moved (drag or arrows), resized (Small / Medium / Large) and
// hidden. Step 47: a tile's height can be set by dragging its bottom edge (or the
// Taller / Shorter buttons); content that doesn't fit scrolls inside the tile. "Line up
// rows" stretches Fit tiles to the tallest tile in their row. The phone's Home doesn't use this.
import { useRef, useState } from 'react'
import {
  COLUMNS,
  MIN_HEIGHT,
  SIZES,
  canNudge,
  hideTile,
  moveTile,
  nudgeTile,
  resizeTile,
  setLineUp,
  setTileHeight,
  showTile,
  snapHeight,
  stepTileHeight,
  tileName,
  visibleTiles,
} from '../lib/dashLayout'
import { ConfirmDialog } from './Modal'

const ARROWS = [
  { dir: 'left', label: 'left', glyph: '←' },
  { dir: 'up', label: 'up', glyph: '↑' },
  { dir: 'down', label: 'down', glyph: '↓' },
  { dir: 'right', label: 'right', glyph: '→' },
]

const HEIGHT_BUTTON_STEP = 40

/** The card, at its set height (content scrolls inside) or as tall as it needs (Fit). */
function Frame({ height, frameRef, children }) {
  return (
    <div ref={frameRef} className={`dash-tile-frame${height ? ' has-height' : ''}`} style={height ? { height } : undefined} data-testid="dash-tile-frame">
      {children}
    </div>
  )
}

/** cards: { [tile id]: the card to show }. */
export function DashTiles({ layout, cards, editing, onChange }) {
  const [dragging, setDragging] = useState(null)
  const dragId = useRef(null) // set at once, so a quick drag still knows which tile it is
  const [drop, setDrop] = useState(null) // { id, after }
  const frames = useRef({}) // tile id → its frame, to know how tall a Fit tile is now
  const resizing = useRef(null) // { id, startY, startHeight } while the bottom edge is dragged
  const [preview, setPreview] = useState(null) // { id, height } while the bottom edge is dragged
  const tiles = visibleTiles(layout)
  const gridClass = `dash-tiles${layout.lineUp ? ' is-lined-up' : ''}`
  const heightOf = (t) => (preview?.id === t.id ? preview.height : t.height)
  const frameRef = (id) => (el) => {
    if (el) frames.current[id] = el
    else delete frames.current[id]
  }

  if (!editing) {
    return (
      <div className={gridClass} data-testid="dash-tiles">
        {tiles.map((t) => (
          <div key={t.id} className="dash-tile" data-tile={t.id} data-size={t.size} style={{ gridColumn: `span ${t.size}` }}>
            <Frame height={t.height}>{cards[t.id]}</Frame>
          </div>
        ))}
      </div>
    )
  }

  // Dragging the bottom edge: the height follows the pointer (snapped) and is saved on release.
  const startResize = (e, t) => {
    e.preventDefault()
    e.stopPropagation()
    const startHeight = frames.current[t.id]?.offsetHeight ?? 200
    resizing.current = { id: t.id, startY: e.clientY, startHeight }
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setPreview({ id: t.id, height: snapHeight(startHeight) })
  }
  const moveResize = (e) => {
    const r = resizing.current
    if (r) setPreview({ id: r.id, height: snapHeight(r.startHeight + e.clientY - r.startY) })
  }
  const endResize = (e, save) => {
    const r = resizing.current
    if (!r) return
    resizing.current = null
    setPreview(null)
    if (save) onChange(setTileHeight(layout, r.id, r.startHeight + e.clientY - r.startY))
  }

  const whereOver = (e, t) => {
    const box = e.currentTarget.getBoundingClientRect()
    // A full-width tile: top half = before, bottom half = after; otherwise left / right half.
    return t.size === COLUMNS ? e.clientY > box.top + box.height / 2 : e.clientX > box.left + box.width / 2
  }
  const endDrag = () => {
    dragId.current = null
    setDragging(null)
    setDrop(null)
  }

  return (
    <div className={`${gridClass} is-editing`} data-testid="dash-tiles">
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
              if (resizing.current) return e.preventDefault()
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
                <span className="dash-height" role="group" aria-label={`${name} height`}>
                  <button
                    type="button"
                    aria-label={`Make ${name} shorter`}
                    title="Shorter"
                    disabled={t.height === MIN_HEIGHT}
                    onClick={() => onChange(stepTileHeight(layout, t.id, frames.current[t.id]?.offsetHeight, -HEIGHT_BUTTON_STEP))}
                  >
                    <span aria-hidden="true">−</span>
                  </button>
                  <button
                    type="button"
                    aria-label={`Make ${name} taller`}
                    title="Taller"
                    onClick={() => onChange(stepTileHeight(layout, t.id, frames.current[t.id]?.offsetHeight, HEIGHT_BUTTON_STEP))}
                  >
                    <span aria-hidden="true">+</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={!t.height}
                    aria-label={`Fit ${name} to its content`}
                    title="Fit: as tall as its content"
                    onClick={() => onChange(setTileHeight(layout, t.id, null))}
                  >
                    Fit
                  </button>
                </span>
                <button type="button" className="button button-ghost button-small dash-hide" aria-label={`Hide ${name}`} onClick={() => onChange(hideTile(layout, t.id))}>
                  Hide
                </button>
              </span>
            </div>
            {/* The card can't be clicked while editing, so a drag never opens a page by mistake. */}
            <div className="dash-tile-body" inert>
              <Frame height={heightOf(t)} frameRef={frameRef(t.id)}>
                {cards[t.id]}
              </Frame>
            </div>
            <div
              className={`dash-resize${preview?.id === t.id ? ' is-active' : ''}`}
              data-testid="dash-resize"
              title="Drag to change the height"
              aria-hidden="true"
              onMouseDown={(e) => e.preventDefault()}
              onPointerDown={(e) => startResize(e, t)}
              onPointerMove={moveResize}
              onPointerUp={(e) => endResize(e, true)}
              onPointerCancel={(e) => endResize(e, false)}
            >
              <span />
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
        <strong>Editing your Dashboard.</strong> Drag a tile to move it, or use its arrows. S, M, L and F make it 1, 2, 3 or 4 columns wide.
        Drag a tile&apos;s bottom edge (or use − and +) to set its height; Fit makes it as tall as its content.
      </div>
      <label className="dash-lineup">
        <input type="checkbox" role="switch" className="switch" checked={!!layout.lineUp} onChange={(e) => onChange(setLineUp(layout, e.target.checked))} />
        Line up rows
      </label>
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
          message="Every tile goes back to its starting place, width and height, the tiles that start hidden are hidden again, and Line up rows turns on."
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
