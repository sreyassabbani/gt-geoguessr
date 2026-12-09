import { v } from 'convex/values'
import { getAuthUserId } from '@convex-dev/auth/server'
import { mutation, query } from './_generated/server'
import type { QueryCtx } from './_generated/server'
import type { Doc } from './_generated/dataModel'

const LEADERBOARD_SIZE = 25

function previousDate(date: string, days = 1): string {
  return new Date(Date.parse(`${date}T12:00:00Z`) - days * 86_400_000)
    .toISOString()
    .slice(0, 10)
}

/** "Ada Lovelace" -> "Ada L." Full names stay off the public board. */
function publicName(name: string | undefined): string {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean)
  const first = parts[0]
  if (!first) return 'Player'
  const last = parts[parts.length - 1]
  return parts.length === 1 || !last ? first : `${first} ${last.charAt(0)}.`
}

async function displayNameFor(ctx: QueryCtx, playerId: string) {
  const link = await ctx.db
    .query('playerLinks')
    .withIndex('by_playerId', (q) => q.eq('playerId', playerId))
    .first()
  if (!link) return { name: `Guest ${playerId.slice(-4)}`, signedIn: false }
  const user = await ctx.db.get('users', link.userId)
  return { name: publicName(user?.name), signedIn: true }
}

/**
 * Called after sign-in with this device's anonymous playerId. Links it to the
 * user and returns the account's canonical playerId (its first linked one),
 * which the device should adopt so progress follows the account.
 */
export const linkPlayer = mutation({
  args: { playerId: v.string() },
  handler: async (ctx, args) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) throw new Error('Sign in first.')

    const first = await ctx.db
      .query('playerLinks')
      .withIndex('by_userId', (q) => q.eq('userId', userId))
      .first()
    const existing = await ctx.db
      .query('playerLinks')
      .withIndex('by_playerId', (q) => q.eq('playerId', args.playerId))
      .first()
    // A device id already claimed by another account stays with that account.
    if (!existing) {
      await ctx.db.insert('playerLinks', { playerId: args.playerId, userId })
    }
    return { playerId: first?.playerId ?? args.playerId }
  },
})

/**
 * Streak and totals from finished dailies. `today` is the client's Atlanta
 * date (queries can't read the clock). A streak survives until a day is
 * missed, so it still counts if today isn't played yet.
 */
export const getStats = query({
  args: { playerId: v.string(), today: v.string() },
  handler: async (ctx, args) => {
    const results = await ctx.db
      .query('dailyResults')
      .withIndex('by_player_and_date', (q) => q.eq('playerId', args.playerId))
      .order('desc')
      .take(400)
    const dates = new Set(results.map((r) => r.date))

    let streak = 0
    let day = dates.has(args.today) ? args.today : previousDate(args.today)
    while (dates.has(day)) {
      streak += 1
      day = previousDate(day)
    }

    let best = 0
    let run = 0
    let prev: string | null = null
    for (const r of [...results].reverse()) {
      run = prev !== null && previousDate(r.date) === prev ? run + 1 : 1
      best = Math.max(best, run)
      prev = r.date
    }

    return {
      played: results.length,
      streak,
      bestStreak: best,
      bestScore: results.reduce((m, r) => Math.max(m, r.total), 0),
      average: results.length
        ? Math.round(results.reduce((s, r) => s + r.total, 0) / results.length)
        : 0,
    }
  },
})

async function rowsFor(
  ctx: QueryCtx,
  rows: Array<Pick<Doc<'dailyResults'>, 'playerId' | 'total'>>,
  me?: string,
) {
  return await Promise.all(
    rows.map(async (r, i) => ({
      rank: i + 1,
      total: r.total,
      me: r.playerId === me,
      ...(await displayNameFor(ctx, r.playerId)),
    })),
  )
}

/** Today's top scores, plus where this player landed. */
export const daily = query({
  args: { date: v.string(), playerId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const top = await ctx.db
      .query('dailyResults')
      .withIndex('by_date_and_total', (q) => q.eq('date', args.date))
      .order('desc')
      .take(LEADERBOARD_SIZE)

    let mine: { rank: number; total: number } | null = null
    if (args.playerId) {
      const playerId = args.playerId
      const own = await ctx.db
        .query('dailyResults')
        .withIndex('by_player_and_date', (q) =>
          q.eq('playerId', playerId).eq('date', args.date),
        )
        .unique()
      if (own) {
        const above = await ctx.db
          .query('dailyResults')
          .withIndex('by_date_and_total', (q) =>
            q.eq('date', args.date).gt('total', own.total),
          )
          .take(10_000)
        mine = { rank: above.length + 1, total: own.total }
      }
    }

    return { rows: await rowsFor(ctx, top, args.playerId), mine }
  },
})

/** Sum of the last 7 dailies ending `endDate`. Bounded scan; fine at campus scale. */
export const weekly = query({
  args: { endDate: v.string(), playerId: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const totals = new Map<string, number>()
    for (let i = 0; i < 7; i += 1) {
      const date = previousDate(args.endDate, i)
      const rows = await ctx.db
        .query('dailyResults')
        .withIndex('by_date_and_total', (q) => q.eq('date', date))
        .take(5000)
      for (const r of rows)
        totals.set(r.playerId, (totals.get(r.playerId) ?? 0) + r.total)
    }
    const ranked = [...totals.entries()]
      .map(([playerId, total]) => ({ playerId, total }))
      .sort((a, b) => b.total - a.total)
    const myIndex = args.playerId
      ? ranked.findIndex((r) => r.playerId === args.playerId)
      : -1
    const mine = myIndex >= 0 ? ranked[myIndex] : undefined
    return {
      rows: await rowsFor(
        ctx,
        ranked.slice(0, LEADERBOARD_SIZE),
        args.playerId,
      ),
      mine: mine ? { rank: myIndex + 1, total: mine.total } : null,
    }
  },
})
