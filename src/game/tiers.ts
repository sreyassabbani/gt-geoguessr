import { MAX_POINTS } from '../../convex/lib/scoring'

/**
 * Feedback tiers for a single guess. Thresholds match the share squares in
 * src/lib/share.ts so the emoji grid and the in-game colours agree.
 */
export interface Tier {
  key: 'bullseye' | 'close' | 'warm' | 'cool' | 'lost'
  label: string
  blurb: string
  /** Hex colour; MapLibre paint can't read CSS variables. Mirrors --tier-* in app.css. */
  color: string
}

const TIERS: Array<Tier & { min: number }> = [
  {
    min: 4900,
    key: 'bullseye',
    label: 'Bullseye!',
    blurb: 'You were standing right there.',
    color: '#3ddc97',
  },
  {
    min: 4000,
    key: 'close',
    label: 'So close',
    blurb: 'Right around the corner.',
    color: '#a3e635',
  },
  {
    min: 2500,
    key: 'warm',
    label: 'Warm',
    blurb: 'Right part of campus.',
    color: '#f5c542',
  },
  {
    min: 1000,
    key: 'cool',
    label: 'Lukewarm',
    blurb: 'A few buildings off.',
    color: '#fb923c',
  },
  {
    min: 0,
    key: 'lost',
    label: 'Lost',
    blurb: 'Whole other side of campus.',
    color: '#f87171',
  },
]

export function tierFor(points: number): Tier {
  return TIERS.find((t) => points >= t.min) ?? TIERS[TIERS.length - 1]
}

/** Title for a finished daily, scaled to the number of rounds played. */
export function rankTitle(total: number, rounds: number) {
  const share = total / (rounds * MAX_POINTS)
  if (share >= 0.9)
    return { title: 'Campus Legend', note: 'You could give the tour.' }
  if (share >= 0.72)
    return { title: 'Tour Guide', note: 'Barely a wrong turn.' }
  if (share >= 0.52)
    return { title: 'Upperclassman', note: 'You know your way around.' }
  if (share >= 0.32) return { title: 'Sophomore', note: 'Getting there.' }
  if (share >= 0.12)
    return { title: 'Freshman', note: 'Still finding the dining hall.' }
  return { title: 'Lost Visitor', note: 'Have you tried the campus map?' }
}

export const DIFFICULTY_LABEL: Record<number, string> = {
  1: 'Landmark',
  2: 'Familiar',
  3: 'Deep cut',
}

/** "42 m away", or "On the building" when the guess landed on it. */
export function formatAway(m: number) {
  return m === 0 ? 'On the building' : `${formatDistance(m)} away`
}

export function formatDistance(m: number) {
  if (m < 10) return `${m.toFixed(1)} m`
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`
}
