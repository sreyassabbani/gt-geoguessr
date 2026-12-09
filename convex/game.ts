import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { distanceM, floorBonus, pointsForDistance } from './lib/scoring'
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

function pickDailyIds(
  candidates: Array<Doc<'locations'>>,
  date: string,
  count: number,
): Array<Id<'locations'>> {
  // Deterministic per calendar date using FNV-1a mix so concurrent ensure calls agree.
  const scored = candidates.map((loc) => ({
    id: loc._id,
    rank: hashSeed(`${date}:${loc._id}`),
  }))
  scored.sort((a, b) => a.rank - b.rank)
  return scored.slice(0, count).map((s) => s.id)
}

function publicAnswer(loc: Doc<'locations'>) {
  return {
    lat: loc.lat,
    lng: loc.lng,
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
        if (!guess) {
          return {
            round,
            imageUrl: photoUrl(loc.imageKey),
            kind: loc.kind,
            floorCount: loc.floorCount ?? null,
            guess: null,
            answer: null,
          }
        }
        return {
          round,
          imageUrl: photoUrl(loc.imageKey),
          kind: loc.kind,
          floorCount: loc.floorCount ?? null,
          guess: {
            lat: guess.lat,
            lng: guess.lng,
            floor: guess.floor ?? null,
            distanceM: guess.distanceM,
            points: guess.points,
            floorBonus: guess.floorBonus,
          },
          answer: publicAnswer(loc),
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
      .take(200)

    if (verified.length === 0) {
      throw new Error('No verified locations are seeded yet.')
    }

    const count = Math.min(ROUNDS_PER_DAILY, verified.length)
    const locationIds = pickDailyIds(verified, date, count)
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
        answer: publicAnswer(loc),
      }
    }

    const dist = distanceM([args.lng, args.lat], [loc.lng, loc.lat])
    const pts = pointsForDistance(dist)
    const bonus = floorBonus(loc.floor, args.floor)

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
      answer: publicAnswer(loc),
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
      .take(200)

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

    const dist = distanceM([args.lng, args.lat], [loc.lng, loc.lat])
    const pts = pointsForDistance(dist)
    const bonus = floorBonus(loc.floor, args.floor)

    return {
      guess: {
        lat: args.lat,
        lng: args.lng,
        floor: args.floor ?? null,
        distanceM: dist,
        points: pts,
        floorBonus: bonus,
      },
      answer: publicAnswer(loc),
    }
  },
})
