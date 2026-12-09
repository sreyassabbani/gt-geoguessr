import { v } from 'convex/values'
import { internalMutation } from './_generated/server'

/**
 * Upsert verified seed locations from `data/raw/photos/seed-manifest.json`
 * via `bunx convex run seed:upsertLocations '{...}'`.
 * Kept internal so public clients cannot overwrite answers or location rows.
 */
export const upsertLocations = internalMutation({
  args: {
    replaceExisting: v.optional(v.boolean()),
    locations: v.array(
      v.object({
        lat: v.number(),
        lng: v.number(),
        heading: v.optional(v.number()),
        kind: v.union(v.literal('still'), v.literal('pano')),
        buildingOsmId: v.optional(v.string()),
        buildingName: v.optional(v.string()),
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
        status: v.union(
          v.literal('draft'),
          v.literal('verified'),
          v.literal('retired'),
        ),
      }),
    ),
  },
  handler: async (ctx, args) => {
    if (args.replaceExisting) {
      const existing = await ctx.db.query('locations').take(500)
      for (const doc of existing) {
        await ctx.db.delete('locations', doc._id)
      }
      const dailies = await ctx.db.query('dailyChallenges').take(500)
      for (const doc of dailies) {
        await ctx.db.delete('dailyChallenges', doc._id)
      }
      const guesses = await ctx.db.query('guesses').take(500)
      for (const doc of guesses) {
        await ctx.db.delete('guesses', doc._id)
      }
    }

    let inserted = 0
    for (const loc of args.locations) {
      await ctx.db.insert('locations', loc)
      inserted += 1
    }
    return { inserted }
  },
})
