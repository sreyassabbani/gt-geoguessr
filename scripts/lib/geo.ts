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
    const pi = ring[i]
    const pj = ring[j]
    if (!pi || !pj) continue
    const [xi, yi] = pi
    const [xj, yj] = pj
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

function inPolygon(p: LngLat, poly: PolygonCoords): boolean {
  const outer = poly[0]
  if (!outer || !inRing(p, outer)) return false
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
    if (!a || !b) continue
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
  const osm = (await Bun.file('data/osm/buildings.geojson').json()) as {
    features: Array<Feature>
  }
  // Hand-traced buildings OSM doesn't have yet (see the file's note).
  const overrides = (await Bun.file('data/osm/overrides.geojson').json()) as {
    features: Array<Feature>
  }
  const buildings = { features: [...osm.features, ...overrides.features] }
  const campusPolys = boundary.features.flatMap(polygonsOf)
  const named = buildings.features
    .filter((f) => f.properties['name'])
    .map((f) => ({
      name: f.properties['loc_name'] ?? f.properties['name']!,
      aliases: [
        f.properties['name'],
        f.properties['loc_name'],
        f.properties['alt_name'],
        f.properties['short_name'],
      ].filter((n): n is string => !!n),
      osmId: (f as unknown as { id?: string }).id,
      levels: Number(f.properties['building:levels']) || undefined,
      polys: polygonsOf(f),
    }))

  type Building = (typeof named)[number]

  /** True when the point is inside the campus outline, or within `bufferM` of it. */
  function onCampus(p: LngLat, bufferM = 0): boolean {
    if (campusPolys.some((poly) => inPolygon(p, poly))) return true
    if (bufferM <= 0) return false
    return campusPolys.some((poly) =>
      poly[0] ? distToRing(p, poly[0]) <= bufferM : false,
    )
  }

  /** The building the point is inside, else the closest named one within `maxM`. */
  function nearestBuilding(p: LngLat, maxM = 60) {
    let best: { name: string; osmId?: string; distM: number } | null = null
    for (const b of named) {
      if (b.polys.some((poly) => inPolygon(p, poly))) {
        return {
          name: b.name,
          ...(b.osmId !== undefined ? { osmId: b.osmId } : {}),
          distM: 0,
        }
      }
      const d = Math.min(
        ...b.polys.map((poly) => (poly[0] ? distToRing(p, poly[0]) : Infinity)),
      )
      if (d <= maxM && (!best || d < best.distM)) {
        best = {
          name: b.name,
          ...(b.osmId !== undefined ? { osmId: b.osmId } : {}),
          distM: d,
        }
      }
    }
    return best
  }

  const STOP = new Set([
    'the',
    'building',
    'hall',
    'of',
    'for',
    'and',
    'center',
    'centre',
  ])
  const tokens = (s: string) =>
    new Set(
      s
        .toLowerCase()
        .replace(/&/g, ' and ')
        .replace(/\([^)]*\)/g, ' ')
        .split(/[^a-z0-9]+/)
        .filter((t) => t && !STOP.has(t)),
    )
  const subset = (a: Set<string>, b: Set<string>) =>
    a.size > 0 && [...a].every((t) => b.has(t))

  /**
   * The OSM building a human-written name refers to. Matches when every
   * significant word of one name appears in the other ("Guggenheim Aerospace"
   * ~ "Daniel Guggenheim School of Aerospace Engineering"), preferring the
   * tightest match. Same-named parts (West Village's two wings) are merged.
   */
  function buildingByName(name: string): Building | null {
    const want = tokens(name)
    // Parenthesised aliases count too: "Evans Administration Building (Tech Tower)".
    let best: { b: Building; extra: number } | null = null
    for (const b of named) {
      for (const alias of b.aliases) {
        const variants = [
          alias,
          ...(alias.match(/\(([^)]+)\)/g) ?? []).map((m) => m.slice(1, -1)),
        ]
        for (const v of variants) {
          const have = tokens(v)
          if (!(subset(want, have) || subset(have, want))) continue
          const extra = Math.abs(have.size - want.size)
          if (!best || extra < best.extra) best = { b, extra }
        }
      }
    }
    if (!best) return null
    const parts = named.filter((b) => b.name === best.b.name)
    return { ...best.b, polys: parts.flatMap((p) => p.polys) }
  }

  /** 0 inside the footprint, else metres to its outline. */
  function distanceTo(p: LngLat, b: Building): number {
    if (b.polys.some((poly) => inPolygon(p, poly))) return 0
    return Math.min(
      ...b.polys.map((poly) => (poly[0] ? distToRing(p, poly[0]) : Infinity)),
    )
  }

  /** Area-weighted-ish centre of the outer ring (vertex mean; fine for snapping). */
  function centreOf(b: Building): LngLat {
    const ring = b.polys[0]?.[0]
    if (!ring) return [0, 0]
    const pts = ring.slice(0, -1)
    return [
      pts.reduce((s, p) => s + p[0], 0) / pts.length,
      pts.reduce((s, p) => s + p[1], 0) / pts.length,
    ]
  }

  return { onCampus, nearestBuilding, buildingByName, distanceTo, centreOf }
}
