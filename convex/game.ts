import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import type { QueryCtx } from './_generated/server'
import { floorBonus, pointsForDistance, targetFor } from './lib/scoring'
import type { Footprint, LngLat } from './lib/scoring'
import type { Doc, Id } from './_generated/dataModel'

const ROUNDS_PER_DAILY = 5

function atlantaDateString(now = Date.now()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
  }).format(now)
}

function hashSeed(input: string): number {
  let h = 2166136261
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

const DEFAULT_DIFFICULTY = 2
const NO_REPEAT_DAYS = 21

function pickDailyIds(
  candidates: Array<Doc<'locations'>>,
  date: string,
  count: number,
  recentlyUsed: Set<Id<'locations'>>,
): Array<Id<'locations'>> {
  // Prefer locations not used in recent dailies, but never come up short.
  const fresh = candidates.filter((c) => !recentlyUsed.has(c._id))
  const pool = fresh.length >= count ? fresh : candidates
  // Deterministic per calendar date using FNV-1a mix so concurrent ensure calls agree.
  const picked = pool
    .map((loc) => ({ loc, rank: hashSeed(`${date}:${loc._id}`) }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, count)
    .map((p) => p.loc)
  // Ramp difficulty across the five rounds: open easy, finish hard.
  picked.sort(
    (a, b) =>
      (a.difficulty ?? DEFAULT_DIFFICULTY) -
        (b.difficulty ?? DEFAULT_DIFFICULTY) ||
      hashSeed(`${date}:${a._id}`) - hashSeed(`${date}:${b._id}`),
  )
  return picked.map((p) => p._id)
}

function previousDates(date: string, days: number): Array<string> {
  const base = Date.parse(`${date}T12:00:00Z`)
  return Array.from({ length: days }, (_, i) =>
    new Date(base - (i + 1) * 86_400_000).toISOString().slice(0, 10),
  )
}

/** How everyone else did on one daily round. */
async function crowdForRound(ctx: QueryCtx, date: string, round: number) {
  const rows = await ctx.db
    .query('guesses')
    .withIndex('by_date_and_round', (q) => q.eq('date', date).eq('round', round))
    .take(2000)
  if (rows.length === 0) return { players: 0, avgPoints: 0 }
  const total = rows.reduce((sum, g) => sum + g.points + g.floorBonus, 0)
  return { players: rows.length, avgPoints: Math.round(total / rows.length) }
}

function footprintOf(loc: Doc<'locations'>): Footprint | null {
  return (loc.footprint as Footprint | undefined) ?? null
}

/** Score a guess against a location: distance to its building, or its point. */
function scoreGuess(
  loc: Doc<'locations'>,
  guess: LngLat,
  guessedFloor: number | undefined,
) {
  const target = targetFor(guess, {
    lat: loc.lat,
    lng: loc.lng,
    footprint: footprintOf(loc),
  })
  return {
    target: target.point,
    distanceM: target.distanceM,
    points: pointsForDistance(target.distanceM),
    floorBonus: floorBonus(loc.floor, guessedFloor),
  }
}

/**
 * The revealed answer. `lat`/`lng` is the point the guess was measured to
 * (nearest wall of the building, or the camera spot), so the reveal line's
 * length matches the scored distance.
 */
function publicAnswer(loc: Doc<'locations'>, target: LngLat) {
  return {
    lat: target[1],
    lng: target[0],
    footprint: footprintOf(loc),
    floor: loc.floor ?? null,
    buildingName: loc.buildingName ?? null,
    source: loc.source,
    author: loc.author,
    license: loc.license,
    creditUrl: loc.creditUrl ?? null,
  }
}

function photoUrl(imageKey: string): string {
  return `/photos/${imageKey}`
}

/**
 * Returns the 5 rounds for `date` and this player's guesses so far.
 * Answer coordinates, building name, and credits are withheld for any round
 * the player has not guessed yet.
 */
export const getDailyState = query({
  args: {
    playerId: v.string(),
    date: v.string(),
  },
  handler: async (ctx, args) => {
    const challenge = await ctx.db
      .query('dailyChallenges')
      .withIndex('by_date', (q) => q.eq('date', args.date))
      .unique()

    if (!challenge) {
      return { ready: false as const, date: args.date, rounds: [] }
    }

    const playerGuesses = await ctx.db
      .query('guesses')
      .withIndex('by_player_date_round', (q) =>
        q.eq('playerId', args.playerId).eq('date', args.date),
      )
      .take(ROUNDS_PER_DAILY)

    const guessByRound = new Map(playerGuesses.map((g) => [g.round, g]))

    const rounds = await Promise.all(
      challenge.locationIds.map(async (locId, round) => {
        const loc = await ctx.db.get('locations', locId)
        if (!loc) return null
        const guess = guessByRound.get(round)
        const base = {
          round,
          imageUrl: photoUrl(loc.imageKey),
          kind: loc.kind,
          floorCount: loc.floorCount ?? null,
          difficulty: loc.difficulty ?? DEFAULT_DIFFICULTY,
        }
        if (!guess) {
          return { ...base, guess: null, answer: null, crowd: null }
        }
        return {
          ...base,
          crowd: await crowdForRound(ctx, args.date, round),
          answer: publicAnswer(
            loc,
            scoreGuess(loc, [guess.lng, guess.lat], guess.floor).target,
          ),
          guess: {
            lat: guess.lat,
            lng: guess.lng,
            floor: guess.floor ?? null,
            distanceM: guess.distanceM,
            points: guess.points,
            floorBonus: guess.floorBonus,
          },
        }
      }),
    )

    return {
      ready: true as const,
      date: args.date,
      rounds: rounds.filter((r) => r !== null),
    }
  },
})

/**
 * Ensures today's daily challenge exists in `dailyChallenges` and returns the
 * Atlanta calendar date string (`YYYY-MM-DD`).
 */
export const ensureDailyChallenge = mutation({
  args: {
    date: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const date = args.date ?? atlantaDateString()
    const existing = await ctx.db
      .query('dailyChallenges')
      .withIndex('by_date', (q) => q.eq('date', date))
      .unique()

    if (existing) {
      return { date, count: existing.locationIds.length }
    }

    const verified = await ctx.db
      .query('locations')
      .withIndex('by_status', (q) => q.eq('status', 'verified'))
      .take(2000)

    if (verified.length === 0) {
      throw new Error('No verified locations are seeded yet.')
    }

    const recentlyUsed = new Set<Id<'locations'>>()
    for (const d of previousDates(date, NO_REPEAT_DAYS)) {
      const past = await ctx.db
        .query('dailyChallenges')
        .withIndex('by_date', (q) => q.eq('date', d))
        .unique()
      past?.locationIds.forEach((id) => recentlyUsed.add(id))
    }

    const count = Math.min(ROUNDS_PER_DAILY, verified.length)
    const locationIds = pickDailyIds(verified, date, count, recentlyUsed)
    await ctx.db.insert('dailyChallenges', { date, locationIds })
    return { date, count }
  },
})

/**
 * Records a player's guess for a daily round, scores it server-side, and returns
 * the revealed answer + credits. Enforces one scored guess per player/date/round.
 */
export const submitGuess = mutation({
  args: {
    playerId: v.string(),
    date: v.string(),
    round: v.number(),
    lat: v.number(),
    lng: v.number(),
    floor: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (
      !Number.isInteger(args.round) ||
      args.round < 0 ||
      args.round >= ROUNDS_PER_DAILY
    ) {
      throw new Error('Invalid round index.')
    }
    if (
      !Number.isFinite(args.lat) ||
      !Number.isFinite(args.lng) ||
      Math.abs(args.lat) > 90 ||
      Math.abs(args.lng) > 180
    ) {
      throw new Error('Invalid coordinates.')
    }

    const challenge = await ctx.db
      .query('dailyChallenges')
      .withIndex('by_date', (q) => q.eq('date', args.date))
      .unique()

    if (!challenge) {
      throw new Error('Daily challenge not found.')
    }

    const locId = challenge.locationIds[args.round]
    if (!locId) {
      throw new Error('Round not found in daily challenge.')
    }

    const loc = await ctx.db.get('locations', locId)
    if (!loc) {
      throw new Error('Location not found.')
    }

    const existing = await ctx.db
      .query('guesses')
      .withIndex('by_player_date_round', (q) =>
        q
          .eq('playerId', args.playerId)
          .eq('date', args.date)
          .eq('round', args.round),
      )
      .unique()

    if (existing) {
      return {
        guess: {
          lat: existing.lat,
          lng: existing.lng,
          floor: existing.floor ?? null,
          distanceM: existing.distanceM,
          points: existing.points,
          floorBonus: existing.floorBonus,
        },
        answer: publicAnswer(
          loc,
          scoreGuess(loc, [existing.lng, existing.lat], existing.floor).target,
        ),
      }
    }

    const scored = scoreGuess(loc, [args.lng, args.lat], args.floor)
    const dist = scored.distanceM
    const pts = scored.points
    const bonus = scored.floorBonus

    await ctx.db.insert('guesses', {
      playerId: args.playerId,
      date: args.date,
      round: args.round,
      lat: args.lat,
      lng: args.lng,
      floor: args.floor,
      distanceM: dist,
      points: pts,
      floorBonus: bonus,
    })

    return {
      guess: {
        lat: args.lat,
        lng: args.lng,
        floor: args.floor ?? null,
        distanceM: dist,
        points: pts,
        floorBonus: bonus,
      },
      answer: publicAnswer(loc, scored.target),
    }
  },
})

/**
 * Picks a random verified location for Practice mode without returning coordinates.
 */
export const startPracticeRound = mutation({
  args: {
    excludeLocationIds: v.optional(v.array(v.id('locations'))),
  },
  handler: async (ctx, args) => {
    const verified = await ctx.db
      .query('locations')
      .withIndex('by_status', (q) => q.eq('status', 'verified'))
      .take(2000)

    if (verified.length === 0) {
      throw new Error('No verified locations are seeded yet.')
    }

    const excluded = new Set(args.excludeLocationIds ?? [])
    const pool = verified.filter((l) => !excluded.has(l._id))
    const activePool = pool.length > 0 ? pool : verified
    const picked = activePool[Math.floor(Math.random() * activePool.length)]

    return {
      locationId: picked._id,
      imageUrl: photoUrl(picked.imageKey),
      kind: picked.kind,
      floorCount: picked.floorCount ?? null,
      difficulty: picked.difficulty ?? DEFAULT_DIFFICULTY,
      poolSize: verified.length,
    }
  },
})

/**
 * Scores a Practice mode guess server-side and reveals the answer + credits.
 */
export const submitPracticeGuess = mutation({
  args: {
    locationId: v.id('locations'),
    lat: v.number(),
    lng: v.number(),
    floor: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    if (
      !Number.isFinite(args.lat) ||
      !Number.isFinite(args.lng) ||
      Math.abs(args.lat) > 90 ||
      Math.abs(args.lng) > 180
    ) {
      throw new Error('Invalid coordinates.')
    }

    const loc = await ctx.db.get('locations', args.locationId)
    if (!loc) {
      throw new Error('Location not found.')
    }

    const scored = scoreGuess(loc, [args.lng, args.lat], args.floor)
    const dist = scored.distanceM
    const pts = scored.points
    const bonus = scored.floorBonus

    return {
      guess: {
        lat: args.lat,
        lng: args.lng,
        floor: args.floor ?? null,
        distanceM: dist,
        points: pts,
        floorBonus: bonus,
      },
      answer: publicAnswer(loc, scored.target),
    }
  },
})

/**
 * Where this player's finished daily ranks among everyone who finished it.
 * Bounded read; fine until a single day passes ~10k guesses.
 */
export const getDailyStanding = query({
  args: { playerId: v.string(), date: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query('guesses')
      .withIndex('by_date', (q) => q.eq('date', args.date))
      .take(10_000)
    const totals = new Map<string, { sum: number; rounds: number }>()
    for (const g of rows) {
      const t = totals.get(g.playerId) ?? { sum: 0, rounds: 0 }
      t.sum += g.points + g.floorBonus
      t.rounds += 1
      totals.set(g.playerId, t)
    }
    const finished = [...totals.entries()].filter(
      ([, t]) => t.rounds >= ROUNDS_PER_DAILY,
    )
    const mine = totals.get(args.playerId)
    if (!mine || mine.rounds < ROUNDS_PER_DAILY) {
      return { players: finished.length, rank: null, beat: null, average: null }
    }
    const below = finished.filter(([, t]) => t.sum < mine.sum).length
    const above = finished.filter(([, t]) => t.sum > mine.sum).length
    const average = Math.round(
      finished.reduce((s, [, t]) => s + t.sum, 0) / finished.length,
    )
    return {
      players: finished.length,
      rank: above + 1,
      // Share of other finishers this player outscored.
      beat:
        finished.length > 1
          ? Math.round((below / (finished.length - 1)) * 100)
          : null,
      average,
    }
  },
})
