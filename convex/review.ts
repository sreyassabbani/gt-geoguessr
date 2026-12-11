import { ConvexError, v } from 'convex/values'
import { env, mutation, query } from './_generated/server'

/**
 * Photo review queue for the /review route. Every call carries the shared
 * ADMIN_KEY (set with `bunx convex env set ADMIN_KEY ...`); without it set on
 * the deployment, the whole API refuses.
 */
function assertAdmin(adminKey: string) {
  if (!env.ADMIN_KEY || adminKey !== env.ADMIN_KEY) {
    throw new ConvexError('Not authorized to review photos.')
  }
}

const triageValidator = v.union(
  v.literal('good'),
  v.literal('ok'),
  v.literal('junk'),
)
// Queue order: best candidates first, ungraded before known junk.
const TRIAGE_ORDER = { good: 0, ok: 1, none: 2, junk: 3 } as const

const statusValidator = v.union(
  v.literal('draft'),
  v.literal('verified'),
  v.literal('retired'),
)

export const counts = query({
  args: { adminKey: v.string() },
  handler: async (ctx, args) => {
    assertAdmin(args.adminKey)
    const out = { draft: 0, verified: 0, retired: 0 }
    for (const status of ['draft', 'verified', 'retired'] as const) {
      const rows = await ctx.db
        .query('locations')
        .withIndex('by_status', (q) => q.eq('status', status))
        .take(5000)
      out[status] = rows.length
    }
    return out
  },
})

export const list = query({
  args: { adminKey: v.string(), status: statusValidator },
  handler: async (ctx, args) => {
    assertAdmin(args.adminKey)
    const rows = await ctx.db
      .query('locations')
      .withIndex('by_status', (q) => q.eq('status', args.status))
      .take(1000)
    const rank = (t: 'good' | 'ok' | 'junk' | undefined) =>
      TRIAGE_ORDER[t ?? 'none']
    rows.sort((a, b) => rank(a.triage) - rank(b.triage))
    return rows.map((r) => ({
      _id: r._id,
      triage: r.triage ?? null,
      sourceId: r.sourceId ?? null,
      title: r.title ?? null,
      capturedYear: r.capturedYear ?? null,
      lat: r.lat,
      lng: r.lng,
      imageUrl: `/photos/${r.imageKey}`,
      buildingName: r.buildingName ?? null,
      difficulty: r.difficulty ?? null,
      floor: r.floor ?? null,
      floorCount: r.floorCount ?? null,
      author: r.author,
      license: r.license,
      creditUrl: r.creditUrl ?? null,
      status: r.status,
    }))
  },
})

export const decide = mutation({
  args: {
    adminKey: v.string(),
    id: v.id('locations'),
    status: statusValidator,
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    buildingName: v.optional(v.string()),
    difficulty: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertAdmin(args.adminKey)
    const { adminKey: _key, id, buildingName, ...fields } = args
    const loc = await ctx.db.get('locations', id)
    if (!loc) throw new Error('Location not found.')
    await ctx.db.patch('locations', id, {
      ...fields,
      ...nameFields(loc.buildingName, buildingName),
      reviewedAt: Date.now(),
    })
    return null
  },
})

/**
 * Patch for a name change. An empty name clears it. A renamed building no
 * longer matches the seeded footprint, so the photo scores against its pin
 * until the seeder resolves the new name.
 */
function nameFields(current: string | undefined, next: string | undefined) {
  if (next === undefined) return {}
  const name = next.trim() || undefined
  if (name === current) return {}
  return { buildingName: name, footprint: undefined, buildingOsmId: undefined }
}

/** Fixes a photo's building name without reviewing it (keeps status). */
export const rename = mutation({
  args: {
    adminKey: v.string(),
    id: v.id('locations'),
    buildingName: v.string(),
  },
  handler: async (ctx, args) => {
    assertAdmin(args.adminKey)
    const loc = await ctx.db.get('locations', args.id)
    if (!loc) throw new Error('Location not found.')
    await ctx.db.patch(
      'locations',
      args.id,
      nameFields(loc.buildingName, args.buildingName),
    )
    return null
  },
})

/**
 * Moves every draft with the given triage grade to `status` in one go,
 * keeping each photo's harvested pin, building and difficulty. Returns how
 * many rows changed.
 */
export const bulkDecide = mutation({
  args: {
    adminKey: v.string(),
    triage: triageValidator,
    status: statusValidator,
  },
  handler: async (ctx, args) => {
    assertAdmin(args.adminKey)
    const drafts = await ctx.db
      .query('locations')
      .withIndex('by_status', (q) => q.eq('status', 'draft'))
      .take(2000)
    const now = Date.now()
    let changed = 0
    for (const row of drafts) {
      if (row.triage !== args.triage) continue
      await ctx.db.patch('locations', row._id, {
        status: args.status,
        reviewedAt: now,
      })
      changed += 1
    }
    return changed
  },
})
