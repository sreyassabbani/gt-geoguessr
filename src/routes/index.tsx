import { createFileRoute } from '@tanstack/react-router'
import { useCallback, useEffect, useState } from 'react'
import { Button } from '~/components/ui/button'
import {
  Map,
  MapControls,
  MapGeoJSON,
  MapMarker,
  MapRoute,
  MarkerContent,
  useMap,
} from '~/components/ui/map'
import { distanceM, pointsForDistance } from '../../convex/lib/scoring'
import type { LngLat } from '../../convex/lib/scoring'

export const Route = createFileRoute('/')({
  component: MapDemo,
})

// Campus outline extent from data/osm/campus_boundary.geojson; the map opens fitted to it.
const CAMPUS_BOUNDS: [[number, number], [number, number]] = [
  [-84.4074, 33.7685],
  [-84.3858, 33.7836],
]
// Padded so the edge of campus can be panned to the middle of the screen.
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [-84.4125, 33.7655],
  [-84.3805, 33.7865],
]

type Phase = 'guessing' | 'revealed'

/**
 * Map + scoring demo. There are no photos yet: the "answer" is a random point on a campus
 * footpath. In the real game the answer stays in Convex and `submitGuess` computes the score.
 */
function MapDemo() {
  const [answer, setAnswer] = useState<LngLat | null>(null)
  const [guess, setGuess] = useState<LngLat | null>(null)
  const [phase, setPhase] = useState<Phase>('guessing')

  const nextRound = useCallback(async () => {
    setAnswer(await randomFootpathPoint())
    setGuess(null)
    setPhase('guessing')
  }, [])

  useEffect(() => {
    void nextRound()
  }, [nextRound])

  const placeGuess = useCallback(
    (p: LngLat) => {
      if (phase === 'guessing') setGuess(p)
    },
    [phase],
  )

  const distance = guess && answer ? distanceM(guess, answer) : null

  return (
    <main className="flex h-dvh flex-col">
      <header className="flex items-baseline justify-between gap-4 border-b px-4 py-3">
        <h1 className="text-base font-semibold">Campus Guess</h1>
        <p className="text-muted-foreground text-sm">
          Map demo · no photos yet
        </p>
      </header>

      <div className="relative flex-1">
        <Map
          blank
          bounds={CAMPUS_BOUNDS}
          fitBoundsOptions={{ padding: 16 }}
          minZoom={14}
          maxZoom={19}
          maxBounds={MAX_BOUNDS}
          dragRotate={false}
          pitchWithRotate={false}
          touchPitch={false}
          attributionControl={{
            compact: true,
            customAttribution:
              '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>',
          }}
          className="bg-muted"
        >
          <MapGeoJSON
            id="campus-boundary"
            data="/geo/boundary.json"
            fillPaint={{ 'fill-color': '#22c55e', 'fill-opacity': 0.06 }}
            linePaint={{
              'line-color': '#16a34a',
              'line-width': 1.5,
              'line-opacity': 0.6,
            }}
          />
          <MapGeoJSON
            id="campus-paths"
            data="/geo/paths.json"
            fillPaint={false}
            linePaint={{ 'line-color': '#a3a3a3', 'line-width': 1 }}
          />
          <MapGeoJSON id="campus-buildings" data="/geo/buildings.json" />

          <ClickToGuess onGuess={placeGuess} />
          <MapControls position="top-right" showZoom />

          {guess && (
            <MapMarker
              longitude={guess[0]}
              latitude={guess[1]}
              draggable={phase === 'guessing'}
              onDragEnd={({ lng, lat }) => setGuess([lng, lat])}
            >
              <MarkerContent />
            </MapMarker>
          )}

          {phase === 'revealed' && answer && (
            <>
              {guess && (
                <MapRoute
                  coordinates={[
                    [guess[0], guess[1]],
                    [answer[0], answer[1]],
                  ]}
                  color="#ef4444"
                  width={2.5}
                  dashArray={[2, 2]}
                  interactive={false}
                />
              )}
              <MapMarker longitude={answer[0]} latitude={answer[1]}>
                <MarkerContent>
                  <div className="size-4 rounded-full border-2 border-white bg-red-500 shadow" />
                </MarkerContent>
              </MapMarker>
            </>
          )}
        </Map>
      </div>

      <footer className="border-t px-4 py-3">
        <div className="mx-auto flex max-w-md items-center justify-between gap-3">
          {phase === 'guessing' ? (
            <>
              <p className="text-sm">
                {guess
                  ? 'Drag the pin to adjust, then lock it in.'
                  : 'Tap the map to drop your pin.'}
              </p>
              <Button
                disabled={!guess || !answer}
                onClick={() => setPhase('revealed')}
              >
                Guess
              </Button>
            </>
          ) : (
            <>
              <p className="text-sm tabular-nums">
                <span className="font-semibold">
                  {distance === null
                    ? 0
                    : pointsForDistance(distance).toLocaleString()}{' '}
                  pts
                </span>
                <span className="text-muted-foreground">
                  {' · '}
                  {distance === null ? '—' : formatDistance(distance)} away
                </span>
              </p>
              <Button variant="outline" onClick={() => void nextRound()}>
                Next
              </Button>
            </>
          )}
        </div>
      </footer>
    </main>
  )
}

function ClickToGuess({ onGuess }: { onGuess: (p: LngLat) => void }) {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded) return
    const handle = (e: { lngLat: { lng: number; lat: number } }) =>
      onGuess([e.lngLat.lng, e.lngLat.lat])
    map.on('click', handle)
    map.getCanvas().style.cursor = 'crosshair'
    return () => {
      map.off('click', handle)
    }
  }, [map, isLoaded, onGuess])
  return null
}

let footpathVertices: Promise<Array<LngLat>> | null = null

async function randomFootpathPoint(): Promise<LngLat> {
  footpathVertices ??= fetch('/geo/paths.json')
    .then(
      (r) =>
        r.json() as Promise<{
          features: Array<{ geometry: { type: string; coordinates: unknown } }>
        }>,
    )
    .then((fc) =>
      fc.features.flatMap(({ geometry }) =>
        geometry.type === 'LineString'
          ? (geometry.coordinates as Array<LngLat>)
          : [],
      ),
    )
  const vertices = await footpathVertices
  return vertices[Math.floor(Math.random() * vertices.length)]
}

function formatDistance(m: number) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`
}
