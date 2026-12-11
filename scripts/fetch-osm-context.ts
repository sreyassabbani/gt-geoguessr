#!/usr/bin/env bun
// Fetch the map's context layers from OpenStreetMap (via Overpass): streets,
// green space (lawns, fields, parks, woods) and parking. They make the guess
// map readable around buildings; build-map-data.ts strips them to geometry.
// Usage: bun scripts/fetch-osm-context.ts   (then bun scripts/build-map-data.ts)

export {}

type LngLat = [number, number]
type Element = {
  type: 'way'
  id: number
  tags?: Record<string, string>
  geometry?: Array<{ lat: number; lon: number }>
}

const boundary = (await Bun.file('data/osm/campus_boundary.geojson').json())
  .features[0].geometry.coordinates as Array<Array<Array<LngLat>>>
const points = boundary.flat(2)
const PAD = 0.002 // ~200 m, so streets along the campus edge are included
const s = Math.min(...points.map((p) => p[1])) - PAD
const w = Math.min(...points.map((p) => p[0])) - PAD
const n = Math.max(...points.map((p) => p[1])) + PAD
const e = Math.max(...points.map((p) => p[0])) + PAD
const bbox = `${s},${w},${n},${e}`

const STREETS =
  'motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|living_street|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link'
const query = `[out:json][timeout:120];
(
  way["highway"~"^(${STREETS})$"](${bbox});
  way["leisure"~"^(park|pitch|track|garden|stadium)$"](${bbox});
  way["landuse"~"^(grass|recreation_ground|meadow|forest)$"](${bbox});
  way["natural"~"^(wood|scrub)$"](${bbox});
  way["amenity"="parking"]["parking"!~"^(multi-storey|underground)$"](${bbox});
);
out tags geom;`

// The public endpoints are often at capacity: back off, alternating mirrors.
const ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
]
async function overpass(): Promise<{ elements: Array<Element> }> {
  let wait = 5_000
  for (let attempt = 0; attempt < 6; attempt++) {
    const url = ENDPOINTS[attempt % ENDPOINTS.length] ?? ENDPOINTS[0]!
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'User-Agent': 'campus-guess-map/1.0',
      },
      body: new URLSearchParams({ data: query }),
    }).catch(() => null)
    if (res?.ok) return (await res.json()) as { elements: Array<Element> }
    console.warn(`${url}: ${res?.status ?? 'network error'}; retrying`)
    await Bun.sleep(wait)
    wait *= 2
  }
  throw new Error('Overpass unavailable; try again later.')
}
const { elements } = await overpass()

const roads: Array<unknown> = []
const green: Array<unknown> = []
const parking: Array<unknown> = []
for (const el of elements) {
  const tags = el.tags ?? {}
  const coords: Array<LngLat> = (el.geometry ?? []).map((g) => [g.lon, g.lat])
  if (coords.length < 2) continue
  const first = coords[0]
  const last = coords[coords.length - 1]
  const closed =
    coords.length >= 4 &&
    !!first &&
    !!last &&
    first[0] === last[0] &&
    first[1] === last[1]
  const feature = (geometry: unknown, props: Record<string, string>) => ({
    type: 'Feature',
    id: `way/${el.id}`,
    properties: props,
    geometry,
  })
  if (tags['highway']) {
    // A closed pedestrian-area street is still drawn as a line.
    roads.push(
      feature(
        { type: 'LineString', coordinates: coords },
        { highway: tags['highway'] },
      ),
    )
  } else if (!closed) {
    continue
  } else if (tags['amenity'] === 'parking') {
    parking.push(
      feature({ type: 'Polygon', coordinates: [coords] }, { amenity: 'parking' }),
    )
  } else {
    const kind =
      tags['leisure'] ?? tags['landuse'] ?? tags['natural'] ?? 'green'
    green.push(feature({ type: 'Polygon', coordinates: [coords] }, { kind }))
  }
}

for (const [name, features] of [
  ['roads', roads],
  ['green', green],
  ['parking', parking],
] as const) {
  await Bun.write(
    `data/osm/${name}.geojson`,
    JSON.stringify({
      type: 'FeatureCollection',
      attribution: '© OpenStreetMap contributors, ODbL 1.0',
      license: 'https://www.openstreetmap.org/copyright',
      features,
    }) + '\n',
  )
  console.log(`${name}: ${features.length} features`)
}
