// Scoring for a campus-sized map (docs/PLAN.md). Shared by Convex functions and the client
// demo; ranked scores must always be computed server-side.

export type LngLat = readonly [lng: number, lat: number]

export const MAX_POINTS = 5000
export const TOLERANCE_M = 15
export const DECAY_M = 180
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

/** 5,000 within 15 m, then exponential decay with a 180 m length scale. */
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
