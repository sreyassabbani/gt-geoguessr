import { useAuthActions } from '@convex-dev/auth/react'
import {
  useOauth,
  useSignInWithGoogle,
} from '@convex-dev/auth/methods/google/react'
import { useConvexAuth, useMutation, useQuery } from 'convex/react'
import { AnimatePresence, motion } from 'motion/react'
import { LogIn } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { spring } from '~/lib/springs'
import { adoptPlayerId } from '~/game/local'
import { api } from '../../../convex/_generated/api'

/**
 * After sign-in, link this device's anonymous playerId to the account and
 * switch to the account's canonical id, so dailies, streaks and the
 * leaderboard follow the player across devices.
 */
export function usePlayerLink(
  playerId: string | null,
  setPlayerId: (id: string) => void,
) {
  const { isAuthenticated } = useConvexAuth()
  const link = useMutation(api.account.linkPlayer)
  const linked = useRef<string | null>(null)
  useEffect(() => {
    if (!isAuthenticated || !playerId || linked.current === playerId) return
    linked.current = playerId
    link({ playerId })
      .then(({ playerId: canonical }) => {
        if (canonical !== playerId) {
          linked.current = canonical
          adoptPlayerId(canonical)
          setPlayerId(canonical)
        }
      })
      .catch(() => {
        linked.current = null
      })
  }, [isAuthenticated, playerId, link, setPlayerId])
}

export function GoogleSignInButton({ className = '' }: { className?: string }) {
  const { signIn } = useSignInWithGoogle(api.auth)
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => {
        setBusy(true)
        // Navigates to Google on success; only errors come back here.
        void signIn().then((r) => {
          if (r.status === 'error') setBusy(false)
        })
      }}
      className={`text-muted-foreground hover:text-foreground hover:bg-hover flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-75 ${className}`}
    >
      <LogIn className="size-3.5" />
      {busy ? 'Opening Google…' : 'Sign in'}
    </button>
  )
}

/** Header control: "Sign in", or the player's avatar with a sign-out menu. */
export function AccountButton() {
  const { isAuthenticated, isLoading } = useConvexAuth()
  const me = useQuery(api.users.me, isAuthenticated ? {} : 'skip')
  const { signOut } = useAuthActions()
  const { flowError } = useOauth()
  const [open, setOpen] = useState(false)

  if (isLoading) return <div className="size-8" />
  if (!isAuthenticated) {
    return (
      <span className="flex items-center gap-2">
        {flowError && (
          <span className="text-[12px] text-red-300">Sign-in failed</span>
        )}
        <GoogleSignInButton />
      </span>
    )
  }

  const initial = (me?.name ?? '?').trim().charAt(0).toUpperCase()
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Account"
        className="hover:bg-hover flex size-8 items-center justify-center rounded-lg"
      >
        {me?.image ? (
          <img
            src={me.image}
            alt=""
            referrerPolicy="no-referrer"
            className="size-6 rounded-full"
          />
        ) : (
          <span className="bg-primary text-primary-foreground flex size-6 items-center justify-center rounded-full text-[12px] font-semibold">
            {initial}
          </span>
        )}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: spring.fast.exit }}
            transition={spring.fast}
            className="bg-card absolute top-10 right-0 z-50 w-48 rounded-xl border border-white/10 p-1.5 shadow-2xl shadow-black/50"
          >
            <p className="truncate px-2 py-1.5 text-[13px] font-medium">
              {me?.name ?? 'Signed in'}
            </p>
            <p className="text-muted-foreground px-2 pb-1.5 text-[12px]">
              Streak and scores sync to this account.
            </p>
            <button
              type="button"
              onClick={() => {
                setOpen(false)
                void signOut()
              }}
              className="hover:bg-hover w-full rounded-lg px-2 py-1.5 text-left text-[13px]"
            >
              Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
