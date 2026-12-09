import { v } from 'convex/values'
import { vGoogleProfile } from '@convex-dev/auth/methods/google/server'
import { getAuthUserId } from '@convex-dev/auth/server'
import { internalMutation, query } from './_generated/server'

const googleMethod = v.object({
  name: v.literal('google'),
  profile: vGoogleProfile,
})

/** First Google sign-in: create the app user. */
export const createUserGoogle = internalMutation({
  args: { method: googleMethod },
  returns: v.id('users'),
  handler: async (ctx, { method }) => {
    return await ctx.db.insert('users', {
      ...(method.profile.name !== undefined
        ? { name: method.profile.name }
        : {}),
      ...(method.profile.picture !== undefined
        ? { image: method.profile.picture }
        : {}),
      ...(method.profile.emailVerified && method.profile.email !== undefined
        ? { email: method.profile.email }
        : {}),
    })
  },
})

/** Every Google sign-in: keep name and avatar current. */
export const onSignInGoogle = internalMutation({
  args: { method: googleMethod, userId: v.id('users') },
  returns: v.null(),
  handler: async (ctx, { method, userId }) => {
    await ctx.db.patch('users', userId, {
      name: method.profile.name,
      image: method.profile.picture,
    })
    return null
  },
})

/** The signed-in user, or null. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getAuthUserId(ctx)
    if (!userId) return null
    const user = await ctx.db.get('users', userId)
    if (!user) return null
    return { id: user._id, name: user.name ?? null, image: user.image ?? null }
  },
})
