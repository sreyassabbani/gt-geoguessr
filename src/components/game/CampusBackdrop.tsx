import { useEffect, useState } from 'react'
import { motion } from 'motion/react'
import { spring } from '~/lib/springs'

type Ring = Array<[number, number]>

// Same extent as the guess map, projected flat (fine at campus scale).
const W = -84.4074
const E = -84.3858
const S = 33.7685
const N = 33.7836
const KX = Math.cos((33.776 * Math.PI) / 180)
const WIDTH = 1000
const HEIGHT = Math.round((WIDTH * (N - S)) / ((E - W) * KX))

function project([lng, lat]: [number, number]) {
  return [((lng - W) / (E - W)) * WIDTH, ((N - lat) / (N - S)) * HEIGHT]
}

function toPath(rings: Array<Ring>) {
  return rings
    .map(
      (r) =>
        'M' +
        r
          .map((p) =>
            project(p)
              .map((n) => n.toFixed(1))
              .join(','),
          )
          .join('L') +
        'Z',
    )
    .join('')
}

/**
 * Darkened campus footprints behind the home screen, drawn from the same OSM
 * buildings as the game map. Decorative: it shows campus without naming
 * anything, and fades in once rather than animating per building.
 */
export function CampusBackdrop() {
  const [d, setD] = useState<string | null>(null)

  useEffect(() => {
    let alive = true
    void fetch('/geo/buildings.json')
      .then((r) => r.json())
      .then(
        (fc: {
          features: Array<{
            geometry:
              | { type: 'Polygon'; coordinates: Array<Ring> }
              | { type: 'MultiPolygon'; coordinates: Array<Array<Ring>> }
          }>
        }) => {
          if (!alive) return
          setD(
            fc.features
              .map((f) =>
                f.geometry.type === 'Polygon'
                  ? toPath(f.geometry.coordinates)
                  : f.geometry.coordinates.map(toPath).join(''),
              )
              .join(''),
          )
        },
      )
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [])

  if (!d) return null
  return (
    <motion.svg
      viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={spring.slow}
      className="pointer-events-none absolute inset-0 h-full w-full [mask-image:radial-gradient(ellipse_at_center,black_15%,transparent_72%)]"
    >
      <path
        d={d}
        fill="var(--primary)"
        fillOpacity={0.06}
        stroke="var(--primary)"
        strokeOpacity={0.18}
        strokeWidth={0.6}
      />
    </motion.svg>
  )
}
