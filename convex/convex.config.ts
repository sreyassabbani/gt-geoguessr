import { defineApp } from 'convex/server'
import { v } from 'convex/values'

const app = defineApp({
  env: {
    // Shared secret for the /review photo queue. Unset = review API disabled.
    ADMIN_KEY: v.optional(v.string()),
  },
})

export default app
