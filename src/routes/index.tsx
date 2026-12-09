import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useMutation, useQuery } from 'convex/react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { ChevronLeft, Flame, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { DailySummary } from '~/components/game/DailySummary'
import { HomeScreen } from '~/components/game/HomeScreen'
import { RoundStage } from '~/components/game/RoundStage'
import { CountUp, RoundBars } from '~/components/game/juice'
import { Wordmark } from '~/components/game/Logo'
import { CampusBackdrop } from '~/components/game/CampusBackdrop'
import { AccountButton, usePlayerLink } from '~/components/game/Account'
import { Leaderboard } from '~/components/game/Leaderboard'
import { spring } from '~/lib/springs'
import {
  atlantaToday,
  getOrCreatePlayerId,
  liveStreak,
  loadPrefs,
  loadStats,
  recordDaily,
  savePrefs,
} from '~/game/local'
import { setMuted } from '~/game/sfx'
import { tierFor } from '~/game/tiers'
import { api } from '../../convex/_generated/api'
import type { DailyStatus } from '~/components/game/HomeScreen'
import type {
  GuessResult,
  Hint,
  RevealAnswer,
} from '~/components/game/RoundStage'
import type { PlayerStats } from '~/game/local'
import type { Id } from '../../convex/_generated/dataModel'
import type { LngLat } from '../../convex/lib/scoring'

type Mode = 'home' | 'daily' | 'practice' | 'leaderboard'

export const Route = createFileRoute('/')({
  validateSearch: (search: Record<string, unknown>): { mode?: Mode } =>
    search['mode'] === 'daily' ||
    search['mode'] === 'practice' ||
    search['mode'] === 'leaderboard'
      ? { mode: search['mode'] }
      : {},
  component: CampusGuessPage,
})

function CampusGuessPage() {
  const { mode = 'home' } = Route.useSearch()
  const navigate = useNavigate({ from: '/' })
  const go = useCallback(
    (next: Mode) =>
      void navigate({ search: next === 'home' ? {} : { mode: next } }),
    [navigate],
  )

  const [playerId, setPlayerId] = useState<string | null>(null)
  const [today, setToday] = useState<string | null>(null)
  const [stats, setStats] = useState<PlayerStats>(() => ({
    played: 0,
    streak: 0,
    maxStreak: 0,
    best: 0,
    lastDate: null,
    history: {},
  }))
  const [muted, setMutedState] = useState(false)

  useEffect(() => {
    setPlayerId(getOrCreatePlayerId())
    setToday(atlantaToday())
    setStats(loadStats())
    const prefs = loadPrefs()
    setMutedState(prefs.muted)
    setMuted(prefs.muted)
  }, [])

  const toggleMute = () => {
    const next = !muted
    setMutedState(next)
    setMuted(next)
    savePrefs({ ...loadPrefs(), muted: next })
  }

  usePlayerLink(playerId, setPlayerId)
  const daily = useDaily(playerId, today)
  // Server stats follow the account across devices; local stats cover play
  // from before results were recorded server-side. Take the better of each.
  const serverStats = useQuery(
    api.account.getStats,
    playerId && today ? { playerId, today } : 'skip',
  )
  const localStreak = today ? liveStreak(stats, today) : 0
  const streak = Math.max(localStreak, serverStats?.streak ?? 0)
  const shownStats: PlayerStats = serverStats
    ? {
        ...stats,
        played: Math.max(stats.played, serverStats.played),
        maxStreak: Math.max(stats.maxStreak, serverStats.bestStreak),
        best: Math.max(stats.best, serverStats.bestScore),
      }
    : stats

  // Lock in the streak the moment the fifth guess lands.
  useEffect(() => {
    if (today && daily.complete) setStats(recordDaily(today, daily.total))
  }, [today, daily.complete, daily.total])

  const muteButton = (
    <button
      type="button"
      onClick={toggleMute}
      aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
      className="text-muted-foreground hover:text-foreground hover:bg-hover flex size-8 items-center justify-center rounded-lg transition-colors duration-75"
    >
      {muted ? <VolumeX className="size-4" /> : <Volume2 className="size-4" />}
    </button>
  )

  return (
    <MotionConfig reducedMotion="user">
      <main className="bg-background text-foreground relative h-dvh overflow-hidden">
        {/* Screens crossfade (product reveal: fade only, no travel). */}
        <AnimatePresence initial={false}>
          <motion.div
            key={mode}
            className="absolute inset-0 flex flex-col"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: spring.moderate.exit }}
            transition={spring.moderate}
          >
            {mode === 'home' && (
              <>
                <CampusBackdrop />
                <header className="relative flex shrink-0 items-center justify-between px-5 py-4">
                  <Wordmark />
                  <div className="flex items-center gap-1">
                    {streak > 0 && (
                      <span
                        title={`${streak} day streak`}
                        className="text-muted-foreground flex items-center gap-1 px-2 text-[13px] tabular-nums"
                      >
                        <Flame className="size-3.5 text-orange-400" />
                        {streak}
                      </span>
                    )}
                    {muteButton}
                    <AccountButton />
                  </div>
                </header>
                <HomeScreen
                  date={today}
                  status={daily.status}
                  stats={shownStats}
                  streak={streak}
                  onPlayDaily={() => go('daily')}
                  onPractice={() => go('practice')}
                  onLeaderboard={() => go('leaderboard')}
                />
                <footer className="text-muted-foreground/70 relative shrink-0 px-5 py-4 text-center text-[11px]">
                  Made by students · Not an official Georgia Tech site · Map ©
                  OpenStreetMap
                </footer>
              </>
            )}

            {mode === 'daily' && playerId && today && (
              <DailyMode
                playerId={playerId}
                date={today}
                daily={daily}
                streak={streak}
                muteButton={muteButton}
                onHome={() => go('home')}
                onPractice={() => go('practice')}
                onLeaderboard={() => go('leaderboard')}
              />
            )}

            {mode === 'leaderboard' && today && (
              <Leaderboard
                date={today}
                playerId={playerId}
                onBack={() => go('home')}
              />
            )}

            {mode === 'practice' && playerId && (
              <PracticeMode
                playerId={playerId}
                muteButton={muteButton}
                onHome={() => go('home')}
              />
            )}
          </motion.div>
        </AnimatePresence>
      </main>
    </MotionConfig>
  )
}

/* ---------------------------------------------------------------- daily */

function useDaily(playerId: string | null, date: string | null) {
  const state = useQuery(
    api.game.getDailyState,
    playerId && date ? { playerId, date } : 'skip',
  )
  const ensureDaily = useMutation(api.game.ensureDailyChallenge)
  const ensuredRef = useRef<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!date || !state || state.ready || ensuredRef.current === date) return
    ensuredRef.current = date
    ensureDaily({ date }).catch((err: unknown) =>
      setError(err instanceof Error ? err.message : String(err)),
    )
  }, [date, state, ensureDaily])

  const rounds = useMemo(() => (state?.ready ? state.rounds : []), [state])
  const done = rounds.filter((r) => r.guess !== null).length
  const total = rounds.reduce(
    (s, r) => s + (r.guess ? r.guess.points + r.guess.floorBonus : 0),
    0,
  )
  const complete = rounds.length > 0 && done === rounds.length

  const status: DailyStatus = !state?.ready
    ? { kind: 'loading' }
    : complete
      ? {
          kind: 'done',
          score: total,
          max: rounds.length * 5000,
          points: rounds.map((r) => r.guess?.points ?? 0),
        }
      : done > 0
        ? { kind: 'partial', done, total: rounds.length, score: total }
        : { kind: 'fresh' }

  return { rounds, done, total, complete, status, error }
}

type Daily = ReturnType<typeof useDaily>

function DailyMode({
  playerId,
  date,
  daily,
  streak,
  muteButton,
  onHome,
  onPractice,
  onLeaderboard,
}: {
  playerId: string
  date: string
  daily: Daily
  streak: number
  muteButton: React.ReactNode
  onHome: () => void
  onPractice: () => void
  onLeaderboard: () => void
}) {
  const submitGuess = useMutation(api.game.submitGuess)
  const requestHint = useMutation(api.game.requestDailyHint)
  const { rounds, complete, total } = daily
  const [selected, setSelected] = useState<number | null>(null)
  const [showSummary, setShowSummary] = useState(complete)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const firstOpen = rounds.find((r) => r.guess === null)
  const activeIndex =
    selected ?? (firstOpen ? firstOpen.round : Math.max(0, rounds.length - 1))
  const active = rounds.at(activeIndex) ?? null

  const handleSubmit = useCallback(
    async (pin: LngLat, floor: number | undefined) => {
      if (!active || submitting) return
      setSelected(active.round) // stay on this round for the reveal
      setSubmitting(true)
      setError(null)
      try {
        await submitGuess({
          playerId,
          date,
          round: active.round,
          lng: pin[0],
          lat: pin[1],
          ...(floor !== undefined ? { floor } : {}),
        })
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setSubmitting(false)
      }
    },
    [active, submitting, submitGuess, playerId, date],
  )

  const handleNext = useCallback(() => {
    const open = rounds.find((r) => r.guess === null)
    if (open) setSelected(open.round)
    else setShowSummary(true)
  }, [rounds])

  if (!active) {
    return (
      <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
        {daily.error
          ? `Couldn't load today's puzzle: ${daily.error}`
          : 'Loading puzzle…'}
      </div>
    )
  }

  if (showSummary && complete) {
    return (
      <DailySummary
        date={date}
        playerId={playerId}
        rounds={rounds}
        totalScore={total}
        streak={streak}
        onReviewRound={(r) => {
          setSelected(r)
          setShowSummary(false)
        }}
        onPractice={onPractice}
        onLeaderboard={onLeaderboard}
        onHome={onHome}
      />
    )
  }

  const remaining = rounds.filter((r) => r.guess === null).length

  return (
    <RoundStage
      key={`daily-${date}-${active.round}`}
      roundKey={`daily-${date}-${active.round}`}
      imageUrl={active.imageUrl}
      floorCount={active.floorCount}
      guess={active.guess}
      answer={active.answer}
      crowd={active.crowd}
      submitting={submitting}
      error={error}
      onSubmit={(pin, floor) => void handleSubmit(pin, floor)}
      nextLabel={remaining === 0 ? 'See results' : 'Next photo'}
      onNext={handleNext}
      hint={active.hint}
      onHint={() => {
        setError(null)
        requestHint({ playerId, date, round: active.round }).catch(
          (err: unknown) =>
            setError(err instanceof Error ? err.message : String(err)),
        )
      }}
      hud={
        <div className="flex items-center justify-between gap-3">
          <HudButton onClick={onHome} label="Home">
            <ChevronLeft className="size-5" />
          </HudButton>
          <div className="flex w-40 flex-col items-center gap-1.5">
            <p className="text-[13px] font-medium text-white/85 tabular-nums">
              Round {active.round + 1} of {rounds.length}
            </p>
            <RoundBars
              className="w-full"
              active={active.round}
              colors={rounds.map((r) =>
                r.guess ? tierFor(r.guess.points).color : null,
              )}
            />
          </div>
          <div className="flex items-center gap-1">
            <CountUp
              value={total}
              delay={700}
              className="min-w-12 text-right text-[15px] font-semibold text-white tabular-nums"
            />
            {muteButton}
          </div>
        </div>
      }
    />
  )
}

function HudButton({
  onClick,
  label,
  children,
}: {
  onClick: () => void
  label: string
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="flex size-8 items-center justify-center rounded-lg bg-black/40 text-white/80 transition-colors duration-75 hover:text-white"
    >
      {children}
    </button>
  )
}

/* ------------------------------------------------------------- practice */

interface PracticeRound {
  locationId: Id<'locations'>
  imageUrl: string
  floorCount: number | null
  difficulty: number
  guess: GuessResult | null
  answer: RevealAnswer | null
  hint: Hint | null
}

function PracticeMode({
  playerId,
  muteButton,
  onHome,
}: {
  playerId: string
  muteButton: React.ReactNode
  onHome: () => void
}) {
  const startPractice = useMutation(api.game.startPracticeRound)
  const submitPractice = useMutation(api.game.submitPracticeGuess)
  const requestPracticeHint = useMutation(api.game.requestPracticeHint)

  const [round, setRound] = useState<PracticeRound | null>(null)
  const [count, setCount] = useState(0)
  const [allowance, setAllowance] = useState<{
    used: number
    limit: number
  } | null>(null)
  const [capped, setCapped] = useState(false)
  const [seen, setSeen] = useState<Array<Id<'locations'>>>([])
  const [session, setSession] = useState({
    total: 0,
    played: 0,
    combo: 0,
    bestCombo: 0,
  })
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const startedRef = useRef(false)

  const loadNext = useCallback(
    async (exclude: Array<Id<'locations'>>) => {
      setError(null)
      try {
        const next = await startPractice({
          playerId,
          excludeLocationIds: exclude,
        })
        if (next.limitReached) {
          setCapped(true)
          return
        }
        setAllowance({ used: next.used, limit: next.limit })
        // Keep the "don't repeat" window just under the pool size.
        const window = Math.max(1, Math.min(60, next.poolSize - 3))
        setSeen((prev) => [...prev, next.locationId].slice(-window))
        setRound({
          locationId: next.locationId,
          imageUrl: next.imageUrl,
          floorCount: next.floorCount,
          difficulty: next.difficulty,
          guess: null,
          answer: null,
          hint: null,
        })
        setCount((c) => c + 1)
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err))
      }
    },
    [startPractice, playerId],
  )

  useEffect(() => {
    if (startedRef.current) return
    startedRef.current = true
    void loadNext([])
  }, [loadNext])

  const handleSubmit = useCallback(
    async (pin: LngLat, floor: number | undefined) => {
      if (!round || submitting) return
      setSubmitting(true)
      try {
        const result = await submitPractice({
          playerId,
          locationId: round.locationId,
          lng: pin[0],
          lat: pin[1],
          ...(floor !== undefined ? { floor } : {}),
          usedHint: round.hint !== null,
        })
        setRound((prev) =>
          prev ? { ...prev, guess: result.guess, answer: result.answer } : prev,
        )
        const pts = result.guess.points + result.guess.floorBonus
        setSession((s) => {
          const combo = result.guess.points >= 4000 ? s.combo + 1 : 0
          return {
            total: s.total + pts,
            played: s.played + 1,
            combo,
            bestCombo: Math.max(s.bestCombo, combo),
          }
        })
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setSubmitting(false)
      }
    },
    [round, submitting, submitPractice, playerId],
  )

  const lastRound = allowance !== null && allowance.used >= allowance.limit

  if (capped) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 px-6 text-center">
        <p className="text-[20px] font-semibold">That's today's practice</p>
        <p className="text-muted-foreground max-w-xs text-[15px] text-balance">
          {session.played > 0
            ? `${session.played} photos, avg ${Math.round(session.total / session.played).toLocaleString()}. `
            : ''}
          New practice photos unlock tomorrow with the next daily.
        </p>
        <button
          type="button"
          onClick={onHome}
          className="bg-primary text-primary-foreground h-11 rounded-xl px-6 text-[15px] font-semibold"
        >
          Back home
        </button>
      </div>
    )
  }

  if (!round) {
    return (
      <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
        {error
          ? `Couldn't start practice: ${error}`
          : 'Finding a spot on campus…'}
      </div>
    )
  }

  const avg = session.played ? Math.round(session.total / session.played) : 0

  return (
    <RoundStage
      key={`practice-${count}`}
      roundKey={`practice-${count}`}
      imageUrl={round.imageUrl}
      floorCount={round.floorCount}
      guess={round.guess}
      answer={round.answer}
      submitting={submitting}
      error={error}
      onSubmit={(pin, floor) => void handleSubmit(pin, floor)}
      nextLabel={lastRound ? 'Finish' : 'Next photo'}
      onNext={() => (lastRound ? setCapped(true) : void loadNext(seen))}
      hint={round.hint}
      onHint={() => {
        const id = round.locationId
        requestPracticeHint({ playerId, locationId: id })
          .then((h) =>
            setRound((prev) =>
              prev && prev.locationId === id ? { ...prev, hint: h } : prev,
            ),
          )
          .catch((err: unknown) =>
            setError(err instanceof Error ? err.message : String(err)),
          )
      }}
      hud={
        <div className="flex items-center justify-between gap-3">
          <HudButton onClick={onHome} label="Home">
            <ChevronLeft className="size-5" />
          </HudButton>
          <p className="text-[13px] font-medium text-white/85 tabular-nums">
            Practice ·{' '}
            {allowance ? `${allowance.used} of ${allowance.limit}` : count}
            {session.played > 0 && (
              <span className="text-white/60">
                {' '}
                · avg {avg.toLocaleString()}
              </span>
            )}
            {session.combo >= 2 && (
              <span className="text-orange-300">
                {' '}
                · {session.combo} in a row
              </span>
            )}
          </p>
          <div className="flex items-center gap-1">
            {!round.guess && !lastRound && (
              <HudButton
                onClick={() => void loadNext(seen)}
                label="Skip photo (uses one of today's photos)"
              >
                <SkipForward className="size-4" />
              </HudButton>
            )}
            {muteButton}
          </div>
        </div>
      }
    />
  )
}
