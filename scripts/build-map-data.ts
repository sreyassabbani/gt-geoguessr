#!/usr/bin/env bun
// Build the player-facing campus map layer from the OSM exports in data/osm/.
// Geometry only: names and other tags stay out of the client so the guess map gives
// nothing away. Coordinates are rounded to 6 decimals (~0.1 m).
// Usage: bun scripts/build-map-data.ts

type Geometry = { type: string; coordinates: unknown }
type Feature = {
  geometry: Geometry | null
  properties?: Record<string, unknown>
}

const root = new URL('../', import.meta.url)
const read = async (name: string) =>
  (await Bun.file(new URL(`data/osm/${name}`, root)).json())
    .features as Array<Feature>

const round = (c: unknown): unknown =>
  Array.isArray(c)
    ? c.map(round)
    : typeof c === 'number'
      ? Math.round(c * 1e6) / 1e6
      : c

const strip = (kind: string) => (f: Feature) =>
  f.geometry && {
    type: 'Feature',
    properties: { kind },
    geometry: { ...f.geometry, coordinates: round(f.geometry.coordinates) },
  }

const [
  boundary = [],
  buildings = [],
  overrides = [],
  paths = [],
  roads = [],
  green = [],
  parking = [],
] = await Promise.all(
  [
    'campus_boundary.geojson',
    'buildings.geojson',
    // Hand-traced buildings OSM doesn't have yet.
    'overrides.geojson',
    'paths.geojson',
    // Context layers from scripts/fetch-osm-context.ts.
    'roads.geojson',
    'green.geojson',
    'parking.geojson',
  ].map(read),
)

// Context layers stop ~150 m past the campus outline; whole OSM ways would
// otherwise draw the surrounding street grid out to the horizon.
const PAD = 0.0015
const ring = (boundary[0]?.geometry?.coordinates ?? []) as Array<
  Array<Array<[number, number]>>
>
const pts = ring.flat(2)
const box = {
  w: Math.min(...pts.map((p) => p[0])) - PAD,
  e: Math.max(...pts.map((p) => p[0])) + PAD,
  s: Math.min(...pts.map((p) => p[1])) - PAD,
  n: Math.max(...pts.map((p) => p[1])) + PAD,
}
const inBox = ([x, y]: [number, number]) =>
  x >= box.w && x <= box.e && y >= box.s && y <= box.n

/** Liang-Barsky: the part of segment a-b inside the box, or null. */
function clipSegment(
  a: [number, number],
  b: [number, number],
): [[number, number], [number, number]] | null {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  let t0 = 0
  let t1 = 1
  for (const [p, q] of [
    [-dx, a[0] - box.w],
    [dx, box.e - a[0]],
    [-dy, a[1] - box.s],
    [dy, box.n - a[1]],
  ] as const) {
    if (p === 0) {
      if (q < 0) return null
    } else {
      const t = q / p
      if (p < 0) t0 = Math.max(t0, t)
      else t1 = Math.min(t1, t)
      if (t0 > t1) return null
    }
  }
  return [
    [a[0] + t0 * dx, a[1] + t0 * dy],
    [a[0] + t1 * dx, a[1] + t1 * dy],
  ]
}

/** Lines are cut at the box edge; areas are kept if any corner is inside. */
function clip(f: Feature): Feature | null {
  const g = f.geometry
  if (!g) return null
  if (g.type === 'LineString') {
    const line = g.coordinates as Array<[number, number]>
    const runs: Array<Array<[number, number]>> = []
    let run: Array<[number, number]> = []
    for (let i = 1; i < line.length; i++) {
      const seg = clipSegment(line[i - 1]!, line[i]!)
      if (!seg) {
        if (run.length) runs.push(run)
        run = []
        continue
      }
      if (!run.length) run.push(seg[0])
      run.push(seg[1])
      // Leaving the box ends this run.
      if (!inBox(line[i]!)) {
        runs.push(run)
        run = []
      }
    }
    if (run.length) runs.push(run)
    if (!runs.length) return null
    return {
      ...f,
      geometry: { type: 'MultiLineString', coordinates: runs },
    }
  }
  const corners = (g.coordinates as Array<Array<[number, number]>>).flat()
  return corners.some(inBox) ? f : null
}
const clipped = (features: Array<Feature>) =>
  features.map(clip).filter((f): f is Feature => f !== null)

const layers = {
  boundary: boundary.map(strip('boundary')).filter(Boolean),
  buildings: [...buildings, ...overrides]
    .map(strip('building'))
    .filter(Boolean),
  paths: paths.map(strip('path')).filter(Boolean),
  roads: clipped(roads).map(strip('road')).filter(Boolean),
  green: clipped(green).map(strip('green')).filter(Boolean),
  parking: clipped(parking).map(strip('parking')).filter(Boolean),
}

for (const [name, features] of Object.entries(layers)) {
  const out = new URL(`public/geo/${name}.json`, root)
  const bytes = await Bun.write(
    out,
    JSON.stringify({ type: 'FeatureCollection', features }),
  )
  console.log(
    `${name}: ${features.length} features, ${(bytes / 1024).toFixed(0)} KiB`,
  )
}
