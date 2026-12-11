import { motion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { spring } from '~/lib/springs'
import {
  Map,
  MapControls,
  MapGeoJSON,
  MapMarker,
  MapRoute,
  MarkerContent,
  useMap,
} from '~/components/ui/map'
import type { Footprint, LngLat } from '../../../convex/lib/scoring'

// Campus outline extent from data/osm/campus_boundary.geojson.
export const CAMPUS_BOUNDS: [[number, number], [number, number]] = [
  [-84.4074, 33.7685],
  [-84.3858, 33.7836],
]
// Padded so the edge of campus can be panned to the middle of the screen.
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [-84.4165, 33.7635],
  [-84.3765, 33.7885],
]

/**
 * The campus base map, bottom to top: outline tint, green space, parking,
 * streets, footpaths, buildings. Geometry only (public/geo/, built by
 * scripts/build-map-data.ts), so nothing on it names a place.
 */
export function CampusLayers() {
  return (
    <>
      <MapGeoJSON
        id="campus-boundary"
        data="/geo/boundary.json"
        fillPaint={{ 'fill-color': '#e3b955', 'fill-opacity': 0.045 }}
        linePaint={{
          'line-color': '#e3b955',
          'line-width': 1.5,
          'line-opacity': 0.45,
          'line-dasharray': [3, 2],
        }}
      />
      <MapGeoJSON
        id="campus-green"
        data="/geo/green.json"
        fillPaint={{ 'fill-color': '#2c4a3a', 'fill-opacity': 0.55 }}
        linePaint={false}
      />
      <MapGeoJSON
        id="campus-parking"
        data="/geo/parking.json"
        fillPaint={{ 'fill-color': '#2a3242', 'fill-opacity': 0.7 }}
        linePaint={false}
      />
      <MapGeoJSON
        id="campus-roads"
        data="/geo/roads.json"
        fillPaint={false}
        linePaint={{
          'line-color': '#3d475a',
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 16, 2.5, 18, 8],
          // Faint when zoomed out so campus, not the street grid, reads first.
          'line-opacity': ['interpolate', ['linear'], ['zoom'], 14, 0.45, 16, 1],
        }}
      />
      <MapGeoJSON
        id="campus-paths"
        data="/geo/paths.json"
        fillPaint={false}
        linePaint={{
          'line-color': '#5b6678',
          'line-width': ['interpolate', ['linear'], ['zoom'], 14, 0.6, 18, 2.4],
        }}
      />
      <MapGeoJSON
        id="campus-buildings"
        data="/geo/buildings.json"
        fillPaint={{ 'fill-color': '#39445a', 'fill-opacity': 0.95 }}
        linePaint={{ 'line-color': '#55627c', 'line-width': 0.8 }}
      />
    </>
  )
}

export interface RevealPair {
  guess: LngLat
  answer: LngLat
  /** Outline of the pictured building, lit up when the answer lands. */
  footprint?: Footprint | null
  color: string
  /** Shown on the line's midpoint, e.g. "42 m". */
  label?: string
  /** Delay before this pair animates in (ms), for staggered summaries. */
  delay?: number
}

/**
 * The label-free campus map: our own OSM outline, footprints and walkways, so
 * there are no names to read off. Guessing drops/drags one pin; revealing
 * animates each guess-to-answer line and pops the true spot in.
 */
export function GuessMap({
  fitKey,
  pin,
  onPin,
  pairs,
  interactive = true,
  showControls = true,
  revealPadding = { top: 90, bottom: 260, left: 60, right: 60 },
  hint = null,
}: {
  /** Area hint circle; the map frames it and shades everything else. */
  hint?: { lat: number; lng: number; radiusM: number } | null
  /** Room to leave around reveal lines for overlays (px). */
  revealPadding?: { top: number; bottom: number; left: number; right: number }
  /** Changing this re-frames the map (new round, or reveal). */
  fitKey: string
  pin?: LngLat | null
  onPin?: (p: LngLat) => void
  pairs?: Array<RevealPair> | undefined
  interactive?: boolean
  showControls?: boolean
}) {
  const revealing = !!pairs && pairs.length > 0
  const hintLat = hint?.lat
  const hintLng = hint?.lng
  const hintR = hint?.radiusM
  const hintData = useMemo(
    () =>
      hintLat !== undefined && hintLng !== undefined && hintR !== undefined
        ? circleFeature({ lat: hintLat, lng: hintLng, radiusM: hintR })
        : null,
    [hintLat, hintLng, hintR],
  )
  return (
    <Map
      blank
      theme="dark"
      bounds={CAMPUS_BOUNDS}
      fitBoundsOptions={{ padding: 16 }}
      minZoom={13.5}
      maxZoom={19}
      maxBounds={MAX_BOUNDS}
      dragRotate={false}
      pitchWithRotate={false}
      touchPitch={false}
      attributionControl={{
        compact: true,
        customAttribution:
          '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap</a>',
      }}
      className="bg-[var(--map-bg)]"
    >
      <CampusLayers />

      {hintData && (
        <MapGeoJSON
          id="hint-area"
          data={hintData}
          fillPaint={{ 'fill-color': '#c9b67a', 'fill-opacity': 0.12 }}
          linePaint={{
            'line-color': '#c9b67a',
            'line-width': 2,
            'line-dasharray': [2, 1.5],
          }}
        />
      )}
      <AutoResize />
      <ClickToGuess
        enabled={interactive && !revealing && !!onPin}
        onGuess={(p) => onPin?.(p)}
      />
      <FitView
        fitKey={fitKey}
        pairs={pairs}
        hint={hint}
        padding={revealPadding}
      />
      {showControls && <MapControls position="top-right" showZoom />}

      {!revealing && pin && (
        <MapMarker
          longitude={pin[0]}
          latitude={pin[1]}
          draggable={interactive}
          anchor="bottom"
          onDragEnd={({ lng, lat }) => onPin?.([lng, lat])}
        >
          <MarkerContent>
            <GuessPin key={`${pin[0]},${pin[1]}`} />
          </MarkerContent>
        </MapMarker>
      )}

      {pairs?.map((p, i) => (
        <AnimatedPair key={`${fitKey}-${i}`} id={`${fitKey}-${i}`} pair={p} />
      ))}
    </Map>
  )
}

/** A 64-gon approximating a circle of `radiusM` metres. */
function circleFeature({
  lat,
  lng,
  radiusM,
}: {
  lat: number
  lng: number
  radiusM: number
}) {
  const ring: Array<[number, number]> = []
  for (let i = 0; i <= 64; i += 1) {
    const a = (i / 64) * 2 * Math.PI
    ring.push([
      lng +
        (radiusM * Math.sin(a)) / (111_320 * Math.cos((lat * Math.PI) / 180)),
      lat + (radiusM * Math.cos(a)) / 111_320,
    ])
  }
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'Polygon' as const, coordinates: [ring] },
  }
}

export function GuessPin({ small = false }: { small?: boolean }) {
  return (
    <motion.div
      initial={{ scale: 0.6, opacity: 0 }}
      animate={{ scale: small ? 0.75 : 1, opacity: 1 }}
      transition={spring.fast}
      className="origin-bottom drop-shadow-[0_3px_4px_rgba(0,0,0,0.45)]"
    >
      <svg width="30" height="40" viewBox="0 0 30 40" aria-hidden>
        <path
          d="M15 39C15 39 28 24.5 28 14.5C28 7.04 22.18 1 15 1C7.82 1 2 7.04 2 14.5C2 24.5 15 39 15 39Z"
          fill="var(--primary)"
          stroke="#1b1f2a"
          strokeWidth="2"
        />
        <circle cx="15" cy="14.5" r="5" fill="#1b1f2a" />
      </svg>
    </motion.div>
  )
}

function AnswerMarker({ color }: { color: string }) {
  return (
    <motion.div
      initial={{ scale: 0.4, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={spring.slow}
      className="relative flex size-6 items-center justify-center"
    >
      <span
        className="animate-ring absolute inset-0 rounded-full"
        style={{ background: color }}
      />
      <span
        className="relative size-4 rounded-full border-[3px] border-white shadow-lg"
        style={{ background: color }}
      />
    </motion.div>
  )
}

function AnimatedPair({ id, pair }: { id: string; pair: RevealPair }) {
  const [t, setT] = useState(0)

  useEffect(() => {
    let raf = 0
    const start = performance.now() + (pair.delay ?? 0) + 250
    const duration = 650
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / duration))
      setT(1 - Math.pow(1 - p, 3))
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [pair.delay])

  const [g, a] = [pair.guess, pair.answer]
  const head: [number, number] = [
    g[0] + (a[0] - g[0]) * t,
    g[1] + (a[1] - g[1]) * t,
  ]
  const mid: [number, number] = [(g[0] + a[0]) / 2, (g[1] + a[1]) / 2]

  return (
    <>
      {t >= 1 && pair.footprint && pair.footprint.length > 0 && (
        <MapGeoJSON
          id={`footprint-${id}`}
          data={{
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'MultiPolygon',
              coordinates: pair.footprint.map((ring) => [
                ring.map(([lng, lat]) => [lng, lat]),
              ]),
            },
          }}
          fillPaint={{ 'fill-color': pair.color, 'fill-opacity': 0.4 }}
          linePaint={{ 'line-color': pair.color, 'line-width': 2 }}
        />
      )}
      {t > 0 && (
        <MapRoute
          id={`route-${id}`}
          coordinates={[[g[0], g[1]], head]}
          color={pair.color}
          width={3}
          opacity={0.95}
          dashArray={[1.5, 1.5]}
          interactive={false}
        />
      )}
      <MapMarker longitude={g[0]} latitude={g[1]} anchor="bottom">
        <MarkerContent>
          <GuessPin small />
        </MarkerContent>
      </MapMarker>
      {t >= 1 && (
        <MapMarker longitude={a[0]} latitude={a[1]}>
          <MarkerContent>
            <AnswerMarker color={pair.color} />
          </MarkerContent>
        </MapMarker>
      )}
      {t >= 1 && pair.label && (
        <MapMarker longitude={mid[0]} latitude={mid[1]}>
          <MarkerContent>
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={spring.moderate}
              className="block rounded-md bg-black/80 px-1.5 py-0.5 text-[11px] font-medium whitespace-nowrap text-white tabular-nums"
            >
              {pair.label}
            </motion.span>
          </MarkerContent>
        </MapMarker>
      )}
    </>
  )
}

/**
 * MapLibre only tracks window resizes. The dock changes size instantly (its
 * motion is a transform), so one resize lands here; redraw in the same tick
 * so the cleared canvas never paints as a blank frame.
 */
function AutoResize() {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded) return
    const ro = new ResizeObserver(() => {
      map.resize()
      map.redraw()
    })
    ro.observe(map.getContainer())
    return () => ro.disconnect()
  }, [map, isLoaded])
  return null
}

function ClickToGuess({
  enabled,
  onGuess,
}: {
  enabled: boolean
  onGuess: (p: LngLat) => void
}) {
  const { map, isLoaded } = useMap()
  const cbRef = useRef(onGuess)
  cbRef.current = onGuess
  useEffect(() => {
    if (!map || !isLoaded) return
    const canvas = map.getCanvas()
    canvas.style.cursor = enabled ? 'crosshair' : ''
    if (!enabled) return
    const handle = (e: { lngLat: { lng: number; lat: number } }) =>
      cbRef.current([e.lngLat.lng, e.lngLat.lat])
    map.on('click', handle)
    return () => {
      map.off('click', handle)
    }
  }, [map, isLoaded, enabled])
  return null
}

function FitView({
  fitKey,
  pairs,
  hint,
  padding,
}: {
  fitKey: string
  pairs?: Array<RevealPair> | undefined
  hint?: { lat: number; lng: number; radiusM: number } | null
  padding: { top: number; bottom: number; left: number; right: number }
}) {
  const { map, isLoaded } = useMap()
  const lastRef = useRef('')
  const latest = useRef({ pairs, padding, hint })
  latest.current = { pairs, padding, hint }

  useEffect(() => {
    if (!map || !isLoaded) return
    const frame = (duration: number) => {
      const { pairs: ps, padding: pad, hint: h } = latest.current
      // The container already has its final size; sync the canvas, then frame.
      map.resize()
      if ((!ps || ps.length === 0) && h) {
        const dLat = (h.radiusM * 1.15) / 111_320
        const dLng = dLat / Math.cos((h.lat * Math.PI) / 180)
        map.fitBounds(
          [
            [h.lng - dLng, h.lat - dLat],
            [h.lng + dLng, h.lat + dLat],
          ],
          { padding: 16, duration },
        )
        return
      }
      if (!ps || ps.length === 0) {
        map.fitBounds(CAMPUS_BOUNDS, { padding: 16, duration: 0 })
        return
      }
      const pts = ps.flatMap((p) => [
        p.guess,
        p.answer,
        ...(p.footprint ?? []).flat(),
      ])
      const lngs = pts.map((p) => p[0])
      const lats = pts.map((p) => p[1])
      map.fitBounds(
        [
          [Math.min(...lngs), Math.min(...lats)],
          [Math.max(...lngs), Math.max(...lats)],
        ],
        { padding: pad, maxZoom: 17.5, duration },
      )
    }
    if (lastRef.current !== fitKey) {
      lastRef.current = fitKey
      frame(700)
    }
    // Re-frame when the viewport changes (rotation, window resize). Dock
    // hover resizes are element-only and keep the player's own view.
    let t = 0
    const onResize = () => {
      window.clearTimeout(t)
      t = window.setTimeout(() => frame(0), 150)
    }
    window.addEventListener('resize', onResize)
    return () => {
      window.clearTimeout(t)
      window.removeEventListener('resize', onResize)
    }
  }, [map, isLoaded, fitKey])

  return null
}
