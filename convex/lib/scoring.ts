// Scoring for a campus-sized map (docs/PLAN.md). Shared by Convex functions and the client
// demo; ranked scores must always be computed server-side.

export type LngLat = readonly [lng: number, lat: number]

export const MAX_POINTS = 5000
export const TOLERANCE_M = 25
export const DECAY_M = 400
export const FLOOR_BONUS = 500

const EARTH_RADIUS_M = 6_371_008.8

/** Great-circle distance in metres between two [lng, lat] points. */
export function distanceM([lng1, lat1]: LngLat, [lng2, lat2]: LngLat): number {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLng = (lng2 - lng1) * rad
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(a)))
}

/**
 * 5,000 within 25 m, then exponential decay with a 400 m length scale.
 * Campus is ~2 km across, so "right area, wrong building" still earns a
 * solid score (250 m ≈ 2,850) while the top tier stays reserved for near-misses.
 */
export function pointsForDistance(d: number): number {
  return Math.round(
    MAX_POINTS * Math.exp(-Math.max(0, d - TOLERANCE_M) / DECAY_M),
  )
}

/** Bonus for picking the right floor; only applies when the location has a floor. */
export function floorBonus(
  answerFloor: number | undefined,
  guessedFloor: number | undefined,
): number {
  return answerFloor !== undefined && guessedFloor === answerFloor
    ? FLOOR_BONUS
    : 0
}

/** A building footprint: one or more closed rings of [lng, lat]. */
export type Footprint = Array<Array<LngLat>>

function insideRing([x, y]: LngLat, ring: ReadonlyArray<LngLat>): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const pi = ring.at(i)
    const pj = ring.at(j)
    if (!pi || !pj) continue
    const [xi, yi] = pi
    const [xj, yj] = pj
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

/** Closest point on a ring's outline (flat projection; fine at campus scale). */
function nearestOnRing(p: LngLat, ring: ReadonlyArray<LngLat>): LngLat {
  const first = ring.at(0)
  if (!first) return p
  const kx = Math.cos((p[1] * Math.PI) / 180)
  let best: LngLat = first
  let bestD = Infinity
  for (let i = 0; i < ring.length - 1; i += 1) {
    const a = ring.at(i)
    const b = ring.at(i + 1)
    if (!a || !b) continue
    const dx = (b[0] - a[0]) * kx
    const dy = b[1] - a[1]
    const len2 = dx * dx + dy * dy
    const t =
      len2 === 0
        ? 0
        : Math.max(
            0,
            Math.min(1, ((p[0] - a[0]) * kx * dx + (p[1] - a[1]) * dy) / len2),
          )
    const q: LngLat = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
    const d = distanceM(p, q)
    if (d < bestD) {
      bestD = d
      best = q
    }
  }
  return best
}

/**
 * Where a guess is measured to. Photos of a building are answered by the
 * building: anywhere on its footprint counts as 0 m, otherwise the distance
 * is to the nearest wall. Photos without a footprint use the camera point.
 */
export function targetFor(
  guess: LngLat,
  answer: { lat: number; lng: number; footprint?: Footprint | null },
): { point: LngLat; distanceM: number } {
  const rings = answer.footprint
  if (!rings || rings.length === 0) {
    const point: LngLat = [answer.lng, answer.lat]
    return { point, distanceM: distanceM(guess, point) }
  }
  if (rings.some((r) => insideRing(guess, r))) {
    return { point: guess, distanceM: 0 }
  }
  let best: { point: LngLat; distanceM: number } | null = null
  for (const r of rings) {
    const q = nearestOnRing(guess, r)
    const d = distanceM(guess, q)
    if (!best || d < best.distanceM) best = { point: q, distanceM: d }
  }
  return best!
}
