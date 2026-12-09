import type { AuthConfig } from 'convex/server'
import { convexAuthProvider } from '@convex-dev/auth/server'

// Accept the access tokens Convex Auth mints (see convex/auth.ts).
export default {
  providers: [convexAuthProvider()],
} satisfies AuthConfig
