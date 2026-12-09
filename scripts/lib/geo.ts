/**
 * Small geometry helpers shared by the photo harvest scripts. Works on raw
 * GeoJSON from data/osm/ so scripts need no GIS dependency.
 */

export type LngLat = [number, number]
type Ring = Array<LngLat>
type PolygonCoords = Array<Ring>

interface Feature {
  properties: Record<string, string | undefined>
  geometry:
    | { type: 'Polygon'; coordinates: PolygonCoords }
    | { type: 'MultiPolygon'; coordinates: Array<PolygonCoords> }
}

function polygonsOf(f: Feature): Array<PolygonCoords> {
  return f.geometry.type === 'Polygon'
    ? [f.geometry.coordinates]
    : f.geometry.coordinates
}

function inRing([x, y]: LngLat, ring: Ring): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function inPolygon(p: LngLat, poly: PolygonCoords): boolean {
  if (!inRing(p, poly[0])) return false
  return !poly.slice(1).some((hole) => inRing(p, hole))
}

/** Metres between two points (equirectangular; fine at campus scale). */
export function metres(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180
  const x = (b[0] - a[0]) * rad * Math.cos(((a[1] + b[1]) / 2) * rad)
  const y = (b[1] - a[1]) * rad
  return Math.sqrt(x * x + y * y) * 6_371_008.8
}

function distToRing(p: LngLat, ring: Ring): number {
  let best = Infinity
  for (let i = 0; i < ring.length - 1; i += 1) {
    const a = ring[i]
    const b = ring[i + 1]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const len2 = dx * dx + dy * dy
    const t =
      len2 === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2),
          )
    best = Math.min(best, metres(p, [a[0] + t * dx, a[1] + t * dy]))
  }
  return best
}

export async function loadCampus() {
  const boundary = (await Bun.file(
    'data/osm/campus_boundary.geojson',
  ).json()) as { features: Array<Feature> }
  const buildings = (await Bun.file('data/osm/buildings.geojson').json()) as {
    features: Array<Feature>
  }
  const campusPolys = boundary.features.flatMap(polygonsOf)
  const named = buildings.features
    .filter((f) => f.properties.name)
    .map((f) => ({
      name: f.properties.loc_name ?? f.properties.name!,
      osmId: (f as unknown as { id?: string }).id,
      levels: Number(f.properties['building:levels']) || undefined,
      polys: polygonsOf(f),
    }))

  /** True when the point is inside the campus outline, or within `bufferM` of it. */
  function onCampus(p: LngLat, bufferM = 0): boolean {
    if (campusPolys.some((poly) => inPolygon(p, poly))) return true
    if (bufferM <= 0) return false
    return campusPolys.some((poly) => distToRing(p, poly[0]) <= bufferM)
  }

  /** The building the point is inside, else the closest named one within `maxM`. */
  function nearestBuilding(p: LngLat, maxM = 60) {
    let best: { name: string; osmId?: string; distM: number } | null = null
    for (const b of named) {
      if (b.polys.some((poly) => inPolygon(p, poly))) {
        return { name: b.name, osmId: b.osmId, distM: 0 }
      }
      const d = Math.min(...b.polys.map((poly) => distToRing(p, poly[0])))
      if (d <= maxM && (!best || d < best.distM)) {
        best = { name: b.name, osmId: b.osmId, distM: d }
      }
    }
    return best
  }

  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9 ]/g, ' ')
      .replace(/\b(the|building|hall|of|for)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()

  /** Named OSM building whose name best matches `name` (exact, then containment). */
  function buildingByName(name: string) {
    const n = norm(name)
    if (!n) return null
    const exact = named.find((b) => norm(b.name) === n)
    if (exact) return exact
    const contains = named.filter((b) => {
      const bn = norm(b.name)
      return bn.length > 2 && (bn.includes(n) || n.includes(bn))
    })
    // Prefer the closest length so "Tech Tower" doesn't match "Tech Square".
    contains.sort(
      (a, b) =>
        Math.abs(norm(a.name).length - n.length) -
        Math.abs(norm(b.name).length - n.length),
    )
    return contains[0] ?? null
  }

  type Building = (typeof named)[number]

  /** 0 inside the footprint, else metres to its outline. */
  function distanceTo(p: LngLat, b: Building): number {
    if (b.polys.some((poly) => inPolygon(p, poly))) return 0
    return Math.min(...b.polys.map((poly) => distToRing(p, poly[0])))
  }

  /** Area-weighted-ish centre of the outer ring (vertex mean; fine for snapping). */
  function centreOf(b: Building): LngLat {
    const ring = b.polys[0][0]
    const pts = ring.slice(0, -1)
    return [
      pts.reduce((s, p) => s + p[0], 0) / pts.length,
      pts.reduce((s, p) => s + p[1], 0) / pts.length,
    ]
  }

  return { onCampus, nearestBuilding, buildingByName, distanceTo, centreOf }
}
