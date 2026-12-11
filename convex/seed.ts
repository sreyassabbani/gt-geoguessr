import { v } from 'convex/values'
import { internalMutation } from './_generated/server'

const locationFields = {
  sourceId: v.string(),
  title: v.optional(v.string()),
  capturedYear: v.optional(v.number()),
  lat: v.number(),
  lng: v.number(),
  heading: v.optional(v.number()),
  kind: v.union(v.literal('still'), v.literal('pano')),
  buildingOsmId: v.optional(v.string()),
  buildingName: v.optional(v.string()),
  footprint: v.optional(v.array(v.array(v.array(v.number())))),
  floor: v.optional(v.number()),
  floorCount: v.optional(v.number()),
  imageKey: v.string(),
  source: v.union(
    v.literal('own'),
    v.literal('mapillary'),
    v.literal('commons'),
    v.literal('submission'),
  ),
  author: v.string(),
  license: v.string(),
  creditUrl: v.optional(v.string()),
  difficulty: v.optional(v.number()),
  triage: v.optional(
    v.union(v.literal('good'), v.literal('ok'), v.literal('junk')),
  ),
  status: v.union(
    v.literal('draft'),
    v.literal('verified'),
    v.literal('retired'),
  ),
}

/**
 * Upsert photos from data/photos/manifest.json (via scripts/seed-convex.ts).
 * Rows match on `sourceId`. For rows a reviewer already touched, only the
 * file and credit fields are refreshed, so pin fixes and approvals survive
 * re-seeding. Internal so clients cannot overwrite answers.
 */
export const upsertLocations = internalMutation({
  args: { locations: v.array(v.object(locationFields)) },
  handler: async (ctx, args) => {
    let inserted = 0
    let updated = 0
    for (const loc of args.locations) {
      const existing = await ctx.db
        .query('locations')
        .withIndex('by_sourceId', (q) => q.eq('sourceId', loc.sourceId))
        .unique()
      if (!existing) {
        await ctx.db.insert('locations', loc)
        inserted += 1
        continue
      }
      const credit = {
        imageKey: loc.imageKey,
        author: loc.author,
        license: loc.license,
        creditUrl: loc.creditUrl,
        title: loc.title,
        capturedYear: loc.capturedYear,
      }
      // A reviewed row keeps its pin and name; refresh the footprint only
      // while the reviewer left the building name as seeded.
      const sameBuilding = existing.buildingName === loc.buildingName
      await ctx.db.patch(
        'locations',
        existing._id,
        existing.reviewedAt
          ? sameBuilding
            ? {
                ...credit,
                footprint: loc.footprint,
                buildingOsmId: loc.buildingOsmId,
              }
            : credit
          : loc,
      )
      updated += 1
    }
    return { inserted, updated }
  },
})
