import { defineSchema, defineTable } from 'convex/server'
import { v } from 'convex/values'

// Answer coordinates live only here and are
// read only by server functions; queries sent to players must never return them
// before that player's guess for the round is recorded.
export default defineSchema({
  // App users, created on first sign-in (convex/users.ts). Sessions and
  // provider accounts live in the Convex Auth components, not here.
  users: defineTable({
    name: v.optional(v.string()),
    image: v.optional(v.string()),
    email: v.optional(v.string()),
  }),

  // Every device starts as an anonymous playerId. Signing in links it to the
  // user; the user's first linked playerId is canonical, and other devices
  // adopt it so dailies, streaks and the leaderboard follow the account.
  playerLinks: defineTable({
    playerId: v.string(),
    userId: v.id('users'),
  })
    .index('by_playerId', ['playerId'])
    .index('by_userId', ['userId']),

  // One row per finished daily, written with the 5th guess. Feeds streaks
  // and leaderboards without re-reading every guess.
  dailyResults: defineTable({
    playerId: v.string(),
    date: v.string(),
    total: v.number(),
  })
    .index('by_date_and_total', ['date', 'total'])
    .index('by_player_and_date', ['playerId', 'date']),

  locations: defineTable({
    // Stable origin key (commons:<pageid>, mapillary:<id>, own:<file>) so
    // re-running a harvest updates rows instead of duplicating them.
    sourceId: v.optional(v.string()),
    title: v.optional(v.string()),
    capturedYear: v.optional(v.number()),
    reviewedAt: v.optional(v.number()),
    lat: v.number(),
    lng: v.number(),
    heading: v.optional(v.number()),
    kind: v.union(v.literal('still'), v.literal('pano')),
    buildingOsmId: v.optional(v.string()),
    buildingName: v.optional(v.string()),
    // Outline of the pictured building (rings of [lng, lat]) from OSM. When
    // present, guesses are scored to the building rather than the camera.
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
    // Pre-review grade from a pass over the drafts; orders the /review
    // queue and drives its bulk actions.
    triage: v.optional(
      v.union(v.literal('good'), v.literal('ok'), v.literal('junk')),
    ),
    difficulty: v.optional(v.number()),
    status: v.union(
      v.literal('draft'),
      v.literal('verified'),
      v.literal('retired'),
    ),
  })
    .index('by_status', ['status'])
    .index('by_sourceId', ['sourceId']),

  dailyChallenges: defineTable({
    date: v.string(), // YYYY-MM-DD in America/New_York
    locationIds: v.array(v.id('locations')),
  }).index('by_date', ['date']),

  guesses: defineTable({
    playerId: v.string(),
    date: v.string(),
    round: v.number(),
    lat: v.number(),
    lng: v.number(),
    floor: v.optional(v.number()),
    distanceM: v.number(),
    points: v.number(),
    floorBonus: v.number(),
    // Took the area hint first; points already include the penalty.
    usedHint: v.optional(v.boolean()),
  })
    .index('by_player_date_round', ['playerId', 'date', 'round'])
    .index('by_date_and_round', ['date', 'round']),

  // Practice photos dealt to a player per day: caps practice and lets a
  // practice guess be checked against what was actually dealt.
  practiceRounds: defineTable({
    playerId: v.string(),
    date: v.string(),
    locationId: v.id('locations'),
  }).index('by_player_date_location', ['playerId', 'date', 'locationId']),

  // One row per daily round a player asked for a hint on, so the penalty
  // can't be dodged by reloading.
  hints: defineTable({
    playerId: v.string(),
    date: v.string(),
    round: v.number(),
  }).index('by_player_date_round', ['playerId', 'date', 'round']),

  submissions: defineTable({
    userId: v.string(),
    storageId: v.id('_storage'),
    lat: v.number(),
    lng: v.number(),
    pinSource: v.union(v.literal('exif'), v.literal('manual')),
    licenseVersion: v.string(),
    reviewStatus: v.union(
      v.literal('pending'),
      v.literal('approved'),
      v.literal('rejected'),
    ),
    reviewerNote: v.optional(v.string()),
  }).index('by_review_status', ['reviewStatus']),
})
