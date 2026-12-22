// Pictures in the Learning center (Step 133): choosing or pasting a picture, drawing labelled boxes on a
// diagram, showing a picture or diagram card, and a full-screen zoom.
import { useEffect, useRef, useState } from 'react'
import { useBack } from '../hooks/useBack'
import { shrinkImage, bytesText, dataBytes } from '../lib/cardImages'

/**
 * "Choose a picture" button plus paste (Ctrl/⌘ V anywhere while this is shown). Shrinks the picture before
 * handing it on as { data, w, h }.
 */
export function PicturePicker({ onPicked, label = 'Choose a picture', compact = false }) {
  const input = useRef(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pickedRef = useRef(onPicked)
  useEffect(() => {
    pickedRef.current = onPicked
  })
  const take = async (file) => {
    if (!file) return
    setBusy(true)
    setError('')
    try {
      pickedRef.current(await shrinkImage(file))
    } catch (e) {
      setError(e.message || 'That picture couldn’t be used.')
    } finally {
      setBusy(false)
    }
  }
  const takeRef = useRef(take)
  useEffect(() => {
    takeRef.current = take
  })
  useEffect(() => {
    const onPaste = (e) => {
      const item = [...(e.clipboardData?.items ?? [])].find((i) => i.kind === 'file' && i.type.startsWith('image/'))
      if (!item) return
      e.preventDefault()
      takeRef.current(item.getAsFile())
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])
  return (
    <div className={`lc-pic-pick${compact ? ' is-compact' : ''}`}>
      <button type="button" className="lc-btn" onClick={() => input.current?.click()} disabled={busy}>
        ▣ {busy ? 'Shrinking…' : label}
      </button>
      <span className="lc-fa lc-xs">or paste one (Ctrl V)</span>
      <input ref={input} type="file" accept="image/*" hidden aria-label="Picture file" onChange={(e) => {
          take(e.target.files?.[0])
          e.target.value = ''
        }} />
      {error && (
        <span className="field-error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}

/** A picture filling its box at its own shape, with anything layered on top (boxes). */
function Frame({ pic, children, onClick, className = '', alt, innerRef, ...rest }) {
  return (
    <div ref={innerRef} className={`lc-pic ${className}`} style={{ aspectRatio: `${pic.w} / ${pic.h}`, '--ar': pic.w / pic.h }} onClick={onClick} {...rest}>
      <img src={pic.data} alt={alt} draggable={false} />
      {children}
    </div>
  )
}

const boxStyle = (b) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` })

/**
 * Draw labelled boxes on a picture. Drag on the picture to draw a box; click a box to pick it.
 * `boxes` are [{ id, x, y, w, h, label }] in 0–1 parts of the picture.
 */
export function DiagramEditor({ pic, boxes, setBoxes, picked, setPicked }) {
  const frame = useRef(null)
  const [drag, setDrag] = useState(null)
  const at = (e) => {
    const r = frame.current.getBoundingClientRect()
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) }
  }
  const down = (e) => {
    if (e.button !== 0 || e.target.closest('.lc-dg-box')) return
    e.preventDefault()
    frame.current.setPointerCapture?.(e.pointerId)
    const p = at(e)
    setDrag({ from: p, to: p })
  }
  const move = (e) => drag && setDrag((d) => ({ ...d, to: at(e) }))
  const up = () => {
    if (!drag) return
    const { from, to } = drag
    setDrag(null)
    const b = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), w: Math.abs(to.x - from.x), h: Math.abs(to.y - from.y) }
    if (b.w < 0.015 || b.h < 0.015) return // a click, not a box
    const id = `box-${Date.now().toString(36)}`
    setBoxes([...boxes, { id, ...b, label: '' }])
    setPicked(id)
  }
  const live = drag && { x: Math.min(drag.from.x, drag.to.x), y: Math.min(drag.from.y, drag.to.y), w: Math.abs(drag.to.x - drag.from.x), h: Math.abs(drag.to.y - drag.from.y) }
  return (
    <Frame pic={pic} innerRef={frame} className="lc-dg-ed" alt="Diagram — drag to draw a box" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setDrag(null)} data-testid="diagram-editor">
      {boxes.map((b, i) => (
        <button
          key={b.id}
          type="button"
          className={`lc-dg-box${picked === b.id ? ' is-picked' : ''}${b.label ? '' : ' is-empty'}`}
          style={boxStyle(b)}
          onClick={() => setPicked(b.id)}
          aria-label={`Box ${i + 1}${b.label ? `: ${b.label}` : ' (not named yet)'}`}
          aria-pressed={picked === b.id}
        >
          <span>{i + 1}</span>
        </button>
      ))}
      {live && <i className="lc-dg-live" style={boxStyle(live)} />}
    </Frame>
  )
}

/** Toolbar for the diagram editor. */
export function DiagramTools({ boxes, setBoxes, picked, setPicked, hideAll, setHideAll, onReplace, history }) {
  const add = () => {
    const n = boxes.length
    const id = `box-${Date.now().toString(36)}`
    setBoxes([...boxes, { id, x: 0.08 + ((n * 0.12) % 0.7), y: 0.08 + ((n * 0.1) % 0.75), w: 0.2, h: 0.1, label: '' }])
    setPicked(id)
  }
  return (
    <div className="lc-dg-tools" role="toolbar" aria-label="Diagram tools">
      {onReplace}
      <button type="button" className="lc-btn" onClick={add}>
        ＋ Add box
      </button>
      <button type="button" className="lc-btn" disabled={!history.length} onClick={history.undo}>
        Undo
      </button>
      <button
        type="button"
        className="lc-btn"
        disabled={!picked}
        onClick={() => {
          setBoxes(boxes.filter((b) => b.id !== picked))
          setPicked(null)
        }}
      >
        Delete box
      </button>
      <span className="lc-seg lc-seg-sm" role="radiogroup" aria-label="When asking">
        {[
          [true, 'Hide all, ask one'],
          [false, 'Hide one'],
        ].map(([v, t]) => (
          <button key={t} type="button" role="radio" aria-checked={hideAll === v} className={hideAll === v ? 'is-on' : ''} onClick={() => setHideAll(v)}>
            {t}
          </button>
        ))}
      </span>
    </div>
  )
}

/** Names for each box, in drawing order. */
export function BoxNames({ boxes, setBoxes, picked, setPicked }) {
  if (!boxes.length) return <p className="lc-fa lc-xs">Drag across a part of the picture to draw a box over it (or press ＋ Add box). Each box becomes one card.</p>
  return (
    <ol className="lc-dg-names">
      {boxes.map((b, i) => (
        <li key={b.id} className={picked === b.id ? 'is-picked' : ''}>
          <span className="lc-dg-num">{i + 1}</span>
          <input
            type="text"
            value={b.label}
            placeholder="Name this part"
            aria-label={`Box ${i + 1} name`}
            onFocus={() => setPicked(b.id)}
            onChange={(e) => setBoxes(boxes.map((x) => (x.id === b.id ? { ...x, label: e.target.value } : x)), true)}
          />
        </li>
      ))}
    </ol>
  )
}

/** Full-screen picture. Click or double-tap to zoom in and out; pinch works too. Escape closes. */
export function ZoomView({ pic, alt, onClose, children }) {
  useBack(true, onClose)
  const [big, setBig] = useState(false)
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])
  return (
    <div className="lc-zoom" role="dialog" aria-modal="true" aria-label="Picture, zoomed" data-testid="picture-zoom">
      <div className="lc-zoom-bar">
        <span className="lc-xs">{big ? 'Click to fit' : 'Click to zoom · pinch on a phone'}</span>
        <button type="button" className="lc-zoom-x" onClick={onClose} autoFocus aria-label="Close picture">
          ✕
        </button>
      </div>
      <div className={`lc-zoom-scroll${big ? ' is-big' : ''}`}>
        <Frame pic={pic} alt={alt} className="lc-zoom-pic" onClick={() => setBig((b) => !b)}>
          {children}
        </Frame>
      </div>
    </div>
  )
}

/**
 * A picture or diagram card's picture. On a diagram the asked box is gold ("?") until the answer shows, then
 * green with its name; with hideAll the other boxes are covered grey, otherwise only outlined.
 */
export function CardPicture({ card, pic, reveal, onZoom }) {
  if (!pic) return <p className="lc-fa lc-xs">This card’s picture is missing.</p>
  const boxes = card.type === 'diagram' ? card.boxes ?? [] : []
  const layer = boxes.map((b, i) => {
    const asked = b.id === card.box
    const cls = asked ? (reveal ? 'is-answer' : 'is-asked') : card.hideAll ? 'is-covered' : 'is-other'
    return (
      <span key={b.id} className={`lc-dg-mark ${cls}`} style={boxStyle(b)}>
        {asked ? (reveal ? b.label : '?') : card.hideAll ? '' : i + 1}
      </span>
    )
  })
  return (
    <div className="lc-fc-pic">
      <Frame pic={pic} alt={card.type === 'diagram' ? 'Diagram with the asked part marked' : 'Card picture'} className="lc-fc-frame">
        {layer}
      </Frame>
      {onZoom && (
        <button type="button" className="lc-link lc-xs lc-fc-zoom" onClick={() => onZoom(layer)}>
          ⤢ Zoom
        </button>
      )}
    </div>
  )
}

/** A small preview of a chosen picture, with its size. */
export function PicturePreview({ pic, children }) {
  return (
    <div className="lc-pic-prev">
      <Frame pic={pic} alt="Chosen picture" />
      <span className="lc-fa lc-xs">
        {pic.w} × {pic.h} · {bytesText(dataBytes(pic.data))}
      </span>
      {children}
    </div>
  )
}
