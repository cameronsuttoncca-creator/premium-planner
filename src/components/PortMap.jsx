// A port's map (Step 261). It is drawn from a file that comes with the app, so it works with no signal. The phone's
// own GPS puts you on it when you ask; where you are is never saved or sent anywhere.

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { isOn, loadMap, spotOn } from '../lib/ports'

const ZOOMS = [1, 1.6, 2.6, 4]
const NO_PLACE = {
  1: 'Your phone isn’t letting the planner see where you are. You can allow location for it in your phone’s settings.',
  2: 'Your phone can’t find where you are yet. Try again outside.',
  3: 'Finding you is taking a while. Try again outside, with a clear view of the sky.',
}

export function PortMap({ port, tall = false }) {
  const [map, setMap] = useState(null)
  const [failed, setFailed] = useState(false)
  const [zoom, setZoom] = useState(0)
  const [finding, setFinding] = useState(false)
  const [me, setMe] = useState(null)
  const [note, setNote] = useState('')
  const frame = useRef(null)
  const middle = useRef(null) // what to keep in the middle while zooming, as shares of the map
  useEffect(() => {
    let here = true
    loadMap(port.id).then((m) => here && setMap(m), () => here && setFailed(true)) // prettier-ignore
    return () => (here = false)
  }, [port.id])

  useEffect(() => {
    if (!finding || !map) return undefined
    if (!navigator.geolocation) {
      setNote('This device can’t show where you are.')
      setFinding(false)
      return undefined
    }
    setNote('Looking for you…')
    let first = true
    const watch = navigator.geolocation.watchPosition(
      ({ coords }) => {
        const spot = spotOn(map, coords.longitude, coords.latitude)
        if (!isOn(spot)) {
          setMe(null)
          setNote('You’re not on this map right now.')
          return
        }
        setMe({ ...spot, near: Math.round(coords.accuracy) })
        setNote(coords.accuracy > 60 ? `You’re within about ${Math.round(coords.accuracy * 3.28084 / 10) * 10} feet of the dot.` : '')
        if (first) {
          middle.current = [spot.left / 100, spot.top / 100]
          setZoom((z) => Math.max(z, 1))
        }
        first = false
      },
      (e) => {
        setNote(NO_PLACE[e.code] ?? NO_PLACE[2])
        setMe(null)
        if (e.code === 1) setFinding(false)
      },
      { enableHighAccuracy: true, timeout: 60000, maximumAge: 15000 },
    )
    return () => navigator.geolocation.clearWatch(watch)
  }, [finding, map])

  const step = (by) => {
    const f = frame.current
    middle.current = [(f.scrollLeft + f.clientWidth / 2) / f.scrollWidth, (f.scrollTop + f.clientHeight / 2) / f.scrollHeight]
    setZoom((z) => Math.min(ZOOMS.length - 1, Math.max(0, z + by)))
  }
  useLayoutEffect(() => {
    const f = frame.current
    if (!f || !map) return
    const [x, y] = middle.current ?? [0.5, 0.5]
    f.scrollLeft = x * f.scrollWidth - f.clientWidth / 2
    f.scrollTop = y * f.scrollHeight - f.clientHeight / 2
  }, [zoom, map, me === null]) // eslint-disable-line react-hooks/exhaustive-deps

  if (failed) return <p className="vg-empty">The map couldn’t be opened. Close the planner and open it again.</p>
  const L = map?.layers
  return (
    <figure className={`vg-map ${tall ? 'is-tall' : ''}`} data-testid="port-map">
      <div className="vg-map-frame" ref={frame} tabIndex={0} role="group" aria-label={`Map of ${port.name}. Scroll to move around it.`}>
        {map && (
          <div className="vg-map-sheet" style={{ width: `${ZOOMS[zoom] * 100}%`, aspectRatio: `${map.width} / ${map.height}` }}>
            <svg viewBox={`0 0 ${map.width} ${map.height}`} aria-hidden="true">
              <path className="m-land" d={L.land} />
              <path className="m-green" d={L.green} />
              <path className="m-sand" d={L.sand} />
              <path className="m-water" d={L.water} />
              <path className="m-pier" d={L.pier} />
              <path className="m-pier-line" d={L.pierLine} />
              <path className="m-path" d={L.path} />
              <path className="m-street" d={L.street} />
              <path className="m-road" d={L.road} />
              <path className="m-building" d={L.building} />
            </svg>
            <ul className="vg-pins" aria-label="Places on the map">
              {port.pins.map(([name, lon, lat, kind]) => {
                const spot = spotOn(map, lon, lat)
                return (
                  <li key={name} className={`vg-pin ${kind ? `is-${kind}` : ''} ${spot.left + name.length * 2.2 > 96 ? 'is-left' : ''}`} style={{ left: `${spot.left}%`, top: `${spot.top}%` }}>
                    <span>{name}</span>
                  </li>
                )
              })}
            </ul>
            {me && <span className="vg-me" style={{ left: `${me.left}%`, top: `${me.top}%` }} role="img" aria-label="You are here" data-testid="map-me" />}
          </div>
        )}
      </div>
      <div className="vg-map-tools">
        <button type="button" className="vg-pill" aria-pressed={finding} onClick={() => (setFinding(!finding), setMe(null), setNote(''))}>
          {finding ? 'Stop showing me' : 'Show where I am'}
        </button>
        <span>
          <button type="button" className="vg-round" onClick={() => step(-1)} disabled={zoom === 0} aria-label="Zoom out">
            −
          </button>
          <button type="button" className="vg-round" onClick={() => step(1)} disabled={zoom === ZOOMS.length - 1} aria-label="Zoom in">
            +
          </button>
        </span>
      </div>
      {note && (
        <p className="vg-note" role="status">
          {note}
        </p>
      )}
      <figcaption className="vg-credit">Saved on this device. Map data © OpenStreetMap contributors.</figcaption>
    </figure>
  )
}
