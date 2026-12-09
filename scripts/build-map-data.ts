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

const [boundary = [], buildings = [], paths = []] = await Promise.all(
  ['campus_boundary.geojson', 'buildings.geojson', 'paths.geojson'].map(read),
)

const layers = {
  boundary: boundary.map(strip('boundary')).filter(Boolean),
  buildings: buildings.map(strip('building')).filter(Boolean),
  paths: paths.map(strip('path')).filter(Boolean),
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
