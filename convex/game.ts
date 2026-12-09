import { v } from 'convex/values'
import { mutation, query } from './_generated/server'
import { floorBonus, pointsForDistance, targetFor } from './lib/scoring'
import type { MutationCtx, QueryCtx } from './_generated/server'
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

// Round-by-round difficulty for a daily: two landmarks to warm up, two
// familiar spots, one deep cut to finish.
const DAILY_DIFFICULTY_MIX = [1, 1, 2, 2, 3]

function pickDailyIds(
  candidates: Array<Doc<'locations'>>,
  date: string,
  count: number,
  recentlyUsed: Set<Id<'locations'>>,
): Array<Id<'locations'>> {
  // Prefer locations not used in recent dailies, but never come up short.
  const fresh = candidates.filter((c) => !recentlyUsed.has(c._id))
  const pool = fresh.length >= count ? fresh : candidates
  // Deterministic per calendar date (FNV-1a) so concurrent ensure calls agree.
  const rank = (loc: Doc<'locations'>) => hashSeed(`${date}:${loc._id}`)
  const ordered = [...pool].sort((a, b) => rank(a) - rank(b))
  const diff = (l: Doc<'locations'>) => l.difficulty ?? DEFAULT_DIFFICULTY

  const picked: Array<Doc<'locations'>> = []
  const taken = new Set<Id<'locations'>>()
  for (const want of DAILY_DIFFICULTY_MIX.slice(0, count)) {
    // Exact difficulty first, then the easier neighbour, then anything.
    const choice =
      ordered.find((l) => !taken.has(l._id) && diff(l) === want) ??
      ordered.find((l) => !taken.has(l._id) && diff(l) === want - 1) ??
      ordered.find((l) => !taken.has(l._id))
    if (!choice) break
    picked.push(choice)
    taken.add(choice._id)
  }
  picked.sort((a, b) => diff(a) - diff(b) || rank(a) - rank(b))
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
    .withIndex('by_date_and_round', (q) =>
      q.eq('date', date).eq('round', round),
    )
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

export const HINT_RADIUS_M = 200
/** Points kept after taking the area hint. */
export const HINT_FACTOR = 0.75

/** Where the photo is "about": the building's middle, or the camera spot. */
function centreOf(loc: Doc<'locations'>): LngLat {
  const ring = footprintOf(loc)?.[0]
  if (!ring || ring.length < 2) return [loc.lng, loc.lat]
  const pts = ring.slice(0, -1)
  return [
    pts.reduce((s, p) => s + p[0], 0) / pts.length,
    pts.reduce((s, p) => s + p[1], 0) / pts.length,
  ]
}

/**
 * A circle that contains the answer but isn't centred on it. Offset is
 * deterministic per seed so a reload shows the same circle.
 */
function hintCircle(loc: Doc<'locations'>, seed: string) {
  const [lng, lat] = centreOf(loc)
  const angle = ((hashSeed(`${seed}:a`) % 3600) / 3600) * 2 * Math.PI
  const dist = ((hashSeed(`${seed}:d`) % 1000) / 1000) * 0.5 * HINT_RADIUS_M
  const dLat = (dist * Math.cos(angle)) / 111_320
  const dLng =
    (dist * Math.sin(angle)) / (111_320 * Math.cos((lat * Math.PI) / 180))
  return { lat: lat + dLat, lng: lng + dLng, radiusM: HINT_RADIUS_M }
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
    const hintRows = await ctx.db
      .query('hints')
      .withIndex('by_player_date_round', (q) =>
        q.eq('playerId', args.playerId).eq('date', args.date),
      )
      .take(ROUNDS_PER_DAILY)
    const hinted = new Set(hintRows.map((h) => h.round))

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
          hint: hinted.has(round)
            ? hintCircle(loc, `${args.date}:${round}`)
            : null,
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
            usedHint: guess.usedHint ?? false,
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
          usedHint: existing.usedHint ?? false,
        },
        answer: publicAnswer(
          loc,
          scoreGuess(loc, [existing.lng, existing.lat], existing.floor).target,
        ),
      }
    }

    const hint = await ctx.db
      .query('hints')
      .withIndex('by_player_date_round', (q) =>
        q
          .eq('playerId', args.playerId)
          .eq('date', args.date)
          .eq('round', args.round),
      )
      .unique()
    const usedHint = hint !== null
    const scored = scoreGuess(loc, [args.lng, args.lat], args.floor)
    const dist = scored.distanceM
    const pts = usedHint
      ? Math.round(scored.points * HINT_FACTOR)
      : scored.points
    const bonus = scored.floorBonus

    await ctx.db.insert('guesses', {
      usedHint,
      playerId: args.playerId,
      date: args.date,
      round: args.round,
      lat: args.lat,
      lng: args.lng,
      ...(args.floor !== undefined ? { floor: args.floor } : {}),
      distanceM: dist,
      points: pts,
      floorBonus: bonus,
    })

    await recordResultIfFinished(ctx, args.playerId, args.date)

    return {
      guess: {
        lat: args.lat,
        lng: args.lng,
        floor: args.floor ?? null,
        distanceM: dist,
        points: pts,
        floorBonus: bonus,
        usedHint,
      },
      answer: publicAnswer(loc, scored.target),
    }
  },
})

/**
 * After a guess: if that was the player's last round of the day, store the
 * day's total for streaks and the leaderboard.
 */
async function recordResultIfFinished(
  ctx: MutationCtx,
  playerId: string,
  date: string,
) {
  const rows = await ctx.db
    .query('guesses')
    .withIndex('by_player_date_round', (q) =>
      q.eq('playerId', playerId).eq('date', date),
    )
    .take(ROUNDS_PER_DAILY)
  if (rows.length < ROUNDS_PER_DAILY) return
  const existing = await ctx.db
    .query('dailyResults')
    .withIndex('by_player_and_date', (q) =>
      q.eq('playerId', playerId).eq('date', date),
    )
    .unique()
  if (existing) return
  await ctx.db.insert('dailyResults', {
    playerId,
    date,
    total: rows.reduce((s, g) => s + g.points + g.floorBonus, 0),
  })
}

/** Practice rounds per player per (Atlanta) day. */
export const PRACTICE_DAILY_LIMIT = 10
// Practice replays photos from past dailies so new photos debut in a daily.
// Until the archive is this big, unused verified photos top it up.
const PRACTICE_MIN_POOL = 30
const PRACTICE_ARCHIVE_DAYS = 90

async function practiceDealt(ctx: QueryCtx, playerId: string, date: string) {
  return await ctx.db
    .query('practiceRounds')
    .withIndex('by_player_date_location', (q) =>
      q.eq('playerId', playerId).eq('date', date),
    )
    .take(PRACTICE_DAILY_LIMIT + 1)
}

/** How much practice this player has left today. */
export const getPracticeAllowance = query({
  args: { playerId: v.string(), date: v.string() },
  handler: async (ctx, args) => {
    const dealt = await practiceDealt(ctx, args.playerId, args.date)
    return {
      used: dealt.length,
      limit: PRACTICE_DAILY_LIMIT,
      remaining: Math.max(0, PRACTICE_DAILY_LIMIT - dealt.length),
    }
  },
})

/**
 * Deals the next Practice photo (no coordinates). Capped per day, never one
 * of today's daily photos, and drawn from past dailies first.
 */
export const startPracticeRound = mutation({
  args: {
    playerId: v.string(),
    excludeLocationIds: v.optional(v.array(v.id('locations'))),
  },
  handler: async (ctx, args) => {
    const date = atlantaDateString()
    const dealt = await practiceDealt(ctx, args.playerId, date)
    if (dealt.length >= PRACTICE_DAILY_LIMIT) {
      return { limitReached: true as const, limit: PRACTICE_DAILY_LIMIT }
    }

    const verified = await ctx.db
      .query('locations')
      .withIndex('by_status', (q) => q.eq('status', 'verified'))
      .take(2000)
    if (verified.length === 0) {
      throw new Error('No verified locations are seeded yet.')
    }

    const today = await ctx.db
      .query('dailyChallenges')
      .withIndex('by_date', (q) => q.eq('date', date))
      .unique()
    const todays = new Set(today?.locationIds ?? [])
    const archive = new Set<Id<'locations'>>()
    for (const d of previousDates(date, PRACTICE_ARCHIVE_DAYS)) {
      const past = await ctx.db
        .query('dailyChallenges')
        .withIndex('by_date', (q) => q.eq('date', d))
        .unique()
      past?.locationIds.forEach((id) => archive.add(id))
    }

    const playable = verified.filter((l) => !todays.has(l._id))
    let pool = playable.filter((l) => archive.has(l._id))
    if (pool.length < PRACTICE_MIN_POOL) pool = playable
    const excluded = new Set([
      ...(args.excludeLocationIds ?? []),
      ...dealt.map((d) => d.locationId),
    ])
    const fresh = pool.filter((l) => !excluded.has(l._id))
    const activePool = fresh.length > 0 ? fresh : pool
    if (activePool.length === 0) {
      throw new Error('No practice photos available yet.')
    }
    const picked = activePool.at(Math.floor(Math.random() * activePool.length))
    if (!picked) {
      throw new Error('No practice photos available yet.')
    }

    await ctx.db.insert('practiceRounds', {
      playerId: args.playerId,
      date,
      locationId: picked._id,
    })

    return {
      limitReached: false as const,
      locationId: picked._id,
      imageUrl: photoUrl(picked.imageKey),
      kind: picked.kind,
      floorCount: picked.floorCount ?? null,
      difficulty: picked.difficulty ?? DEFAULT_DIFFICULTY,
      poolSize: activePool.length,
      used: dealt.length + 1,
      limit: PRACTICE_DAILY_LIMIT,
    }
  },
})

/** Throws unless this location was dealt to this player for practice today. */
async function assertDealt(
  ctx: QueryCtx,
  playerId: string,
  locationId: Id<'locations'>,
) {
  const row = await ctx.db
    .query('practiceRounds')
    .withIndex('by_player_date_location', (q) =>
      q
        .eq('playerId', playerId)
        .eq('date', atlantaDateString())
        .eq('locationId', locationId),
    )
    .first()
  if (!row) throw new Error('That photo was not dealt to you for practice.')
}

/**
 * Scores a Practice mode guess server-side and reveals the answer + credits.
 */
export const submitPracticeGuess = mutation({
  args: {
    playerId: v.string(),
    locationId: v.id('locations'),
    lat: v.number(),
    lng: v.number(),
    floor: v.optional(v.number()),
    usedHint: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await assertDealt(ctx, args.playerId, args.locationId)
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

    const usedHint = args.usedHint ?? false
    const scored = scoreGuess(loc, [args.lng, args.lat], args.floor)
    const dist = scored.distanceM
    const pts = usedHint
      ? Math.round(scored.points * HINT_FACTOR)
      : scored.points
    const bonus = scored.floorBonus

    return {
      guess: {
        lat: args.lat,
        lng: args.lng,
        floor: args.floor ?? null,
        distanceM: dist,
        points: pts,
        floorBonus: bonus,
        usedHint,
      },
      answer: publicAnswer(loc, scored.target),
    }
  },
})

/**
 * Reveal a 200 m circle around a daily round's answer. Recorded server-side,
 * so the round is scored at HINT_FACTOR whatever the client does next.
 */
export const requestDailyHint = mutation({
  args: { playerId: v.string(), date: v.string(), round: v.number() },
  handler: async (ctx, args) => {
    const challenge = await ctx.db
      .query('dailyChallenges')
      .withIndex('by_date', (q) => q.eq('date', args.date))
      .unique()
    const locId = challenge?.locationIds[args.round]
    if (!locId) throw new Error('Round not found in daily challenge.')
    const loc = await ctx.db.get('locations', locId)
    if (!loc) throw new Error('Location not found.')
    const guessed = await ctx.db
      .query('guesses')
      .withIndex('by_player_date_round', (q) =>
        q
          .eq('playerId', args.playerId)
          .eq('date', args.date)
          .eq('round', args.round),
      )
      .unique()
    if (guessed) throw new Error('This round is already scored.')
    const existing = await ctx.db
      .query('hints')
      .withIndex('by_player_date_round', (q) =>
        q
          .eq('playerId', args.playerId)
          .eq('date', args.date)
          .eq('round', args.round),
      )
      .unique()
    if (!existing) {
      await ctx.db.insert('hints', {
        playerId: args.playerId,
        date: args.date,
        round: args.round,
      })
    }
    return hintCircle(loc, `${args.date}:${args.round}`)
  },
})

/** Practice hint: same circle, unranked, so the client reports its use. */
export const requestPracticeHint = mutation({
  args: { playerId: v.string(), locationId: v.id('locations') },
  handler: async (ctx, args) => {
    await assertDealt(ctx, args.playerId, args.locationId)
    const loc = await ctx.db.get('locations', args.locationId)
    if (!loc) throw new Error('Location not found.')
    return hintCircle(loc, `practice:${loc._id}`)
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
      .withIndex('by_date_and_round', (q) => q.eq('date', args.date))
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
