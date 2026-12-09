import { setupConvexAuth } from '@convex-dev/auth/server'
import { setupGoogle } from '@convex-dev/auth/methods/google/server'
import { components, internal } from './_generated/api'

const auth = setupConvexAuth({ component: components.auth })
export const { signOut, refreshSession, isAuthenticated } = auth

// Origins the OAuth flow may send the browser back to after sign-in.
const ALLOWED_ORIGINS = [
  'https://gt-geoguessr.vercel.app',
  'http://localhost:3000',
  'http://localhost:3001',
]

export const { startSignInWithGoogle, completeSignInWithGoogle } = setupGoogle(
  auth,
  {
    component: components.authGoogle,
    allowedRedirectOrigins: ALLOWED_ORIGINS,
  },
).attachUserCallbacks({
  createUser: internal.users.createUserGoogle,
  onSignIn: internal.users.onSignInGoogle,
})
