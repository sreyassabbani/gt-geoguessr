/**
 * Per-device state: player id, streaks, personal bests, settings. All reads
 * and writes are guarded because storage can be missing (private mode, SSR).
 */

const PLAYER_KEY = 'campus-guess-player-id'
const STATS_KEY = 'campus-guess-stats-v1'
const PREFS_KEY = 'campus-guess-prefs-v1'

/** Day #1 of the daily puzzle, in Atlanta time. */
const LAUNCH_DATE = '2026-12-08'

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? { ...fallback, ...(JSON.parse(raw) as T) } : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Storage full or blocked: the game still works, it just forgets.
  }
}

export function getOrCreatePlayerId(): string {
  try {
    const existing = localStorage.getItem(PLAYER_KEY)
    if (existing) return existing
    const created = crypto.randomUUID()
    localStorage.setItem(PLAYER_KEY, created)
    return created
  } catch {
    return crypto.randomUUID()
  }
}

/** Switch this device to an account's canonical playerId after sign-in. */
export function adoptPlayerId(id: string) {
  try {
    localStorage.setItem(PLAYER_KEY, id)
  } catch {
    // Not persisted; the next sign-in re-links.
  }
}

export function atlantaToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
  }).format(now)
}

function dayIndex(date: string) {
  return Math.round(Date.parse(`${date}T12:00:00Z`) / 86_400_000)
}

export function puzzleNumber(date: string) {
  return dayIndex(date) - dayIndex(LAUNCH_DATE) + 1
}

/** Milliseconds until the next Atlanta midnight. */
export function msUntilNextPuzzle(now = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    hour12: false,
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(now)
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0)
  const elapsed =
    ((get('hour') % 24) * 3600 + get('minute') * 60 + get('second')) * 1000
  return 86_400_000 - elapsed
}

export interface PlayerStats {
  played: number
  streak: number
  maxStreak: number
  best: number
  lastDate: string | null
  /** date -> total score, most recent 90 days. */
  history: Record<string, number>
}

const EMPTY_STATS: PlayerStats = {
  played: 0,
  streak: 0,
  maxStreak: 0,
  best: 0,
  lastDate: null,
  history: {},
}

export function loadStats(): PlayerStats {
  return read(STATS_KEY, EMPTY_STATS)
}

/** The streak as of `today`: a streak survives until a whole day is missed. */
export function liveStreak(stats: PlayerStats, today: string): number {
  if (!stats.lastDate) return 0
  const gap = dayIndex(today) - dayIndex(stats.lastDate)
  return gap <= 1 ? stats.streak : 0
}

/** Idempotent: recording the same date twice changes nothing. */
export function recordDaily(date: string, total: number): PlayerStats {
  const stats = loadStats()
  if (date in stats.history) return stats
  const gap = stats.lastDate ? dayIndex(date) - dayIndex(stats.lastDate) : null
  const streak = gap === 1 ? stats.streak + 1 : 1
  const history = Object.fromEntries(
    Object.entries({ ...stats.history, [date]: total })
      .sort(([a], [b]) => b.localeCompare(a))
      .slice(0, 90),
  )
  const next: PlayerStats = {
    played: stats.played + 1,
    streak,
    maxStreak: Math.max(stats.maxStreak, streak),
    best: Math.max(stats.best, total),
    lastDate: date,
    history,
  }
  write(STATS_KEY, next)
  return next
}

export interface Prefs {
  muted: boolean
  seenHowTo: boolean
}

export function loadPrefs(): Prefs {
  return read(PREFS_KEY, { muted: false, seenHowTo: false })
}

export function savePrefs(prefs: Prefs) {
  write(PREFS_KEY, prefs)
}
