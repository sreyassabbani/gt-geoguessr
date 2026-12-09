import { defineApp } from 'convex/server'
import { v } from 'convex/values'
import auth from '@convex-dev/auth/convex.config'
import authGoogle from '@convex-dev/auth/components/google/convex.config'

const app = defineApp({
  env: {
    // Shared secret for the /review photo queue. Unset = review API disabled.
    ADMIN_KEY: v.optional(v.string()),
    // Google OAuth client (console.cloud.google.com -> Credentials). Redirect
    // URI: <CONVEX_SITE_URL>/oauth/google/callback. See README "Sign-in".
    AUTH_GOOGLE_CLIENT_ID: v.string(),
    AUTH_GOOGLE_CLIENT_SECRET: v.string(),
  },
})

// Convex Auth core: sessions and access tokens (signed with the deployment key).
app.use(auth)
// Google sign-in; serves its OAuth callback under /oauth/google.
app.use(authGoogle, {
  httpPrefix: '/oauth/google',
  env: {
    CLIENT_ID: app.env.AUTH_GOOGLE_CLIENT_ID,
    CLIENT_SECRET: app.env.AUTH_GOOGLE_CLIENT_SECRET,
  },
})

export default app
