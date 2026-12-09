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
      .take(500)
    return rows.map((r) => ({
      _id: r._id,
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
    const { adminKey: _key, id, ...fields } = args
    const loc = await ctx.db.get('locations', id)
    if (!loc) throw new Error('Location not found.')
    // A renamed building no longer matches the seeded footprint; fall back to
    // scoring against the pin until the seeder resolves the new name.
    const renamed =
      fields.buildingName !== undefined &&
      fields.buildingName !== loc.buildingName
    await ctx.db.patch('locations', id, {
      ...fields,
      ...(renamed ? { footprint: undefined, buildingOsmId: undefined } : {}),
      reviewedAt: Date.now(),
    })
    return null
  },
})
