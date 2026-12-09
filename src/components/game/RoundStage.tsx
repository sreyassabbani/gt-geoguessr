import { AnimatePresence, motion } from 'motion/react'
import { ArrowRight, Lightbulb, Maximize2, Minimize2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { spring } from '~/lib/springs'
import { formatAway, formatDistance, tierFor } from '~/game/tiers'
import { sfx } from '~/game/sfx'
import { GuessMap } from './GuessMap'
import { PhotoViewer } from './PhotoViewer'
import { CountUp, Kbd } from './juice'
import type { MotionStyle } from 'motion/react'
import type { Footprint, LngLat } from '../../../convex/lib/scoring'

export interface RevealAnswer {
  /** The point the guess was measured to (nearest wall, or the camera spot). */
  lat: number
  lng: number
  /** The pictured building, highlighted on reveal. */
  footprint: Footprint | null
  floor: number | null
  buildingName: string | null
  source: string
  author: string
  license: string
  creditUrl: string | null
}

export interface GuessResult {
  lat: number
  lng: number
  floor: number | null
  distanceM: number
  points: number
  floorBonus: number
  usedHint?: boolean
}

/** Area hint: the answer is somewhere inside this circle. */
export interface Hint {
  lat: number
  lng: number
  radiusM: number
}

export interface Crowd {
  players: number
  avgPoints: number
}

function useIsDesktop() {
  const [desktop, setDesktop] = useState(true)
  useEffect(() => {
    const q = window.matchMedia('(min-width: 768px)')
    const apply = () => setDesktop(q.matches)
    apply()
    q.addEventListener('change', apply)
    return () => q.removeEventListener('change', apply)
  }, [])
  return desktop
}

/**
 * One round: look at the photo, drop a pin, guess, watch the reveal.
 * Mount with a `key` per round so pin/floor state resets cleanly.
 */
export function RoundStage({
  roundKey,
  imageUrl,
  hud,
  floorCount,
  guess,
  answer,
  crowd,
  submitting,
  error,
  onSubmit,
  nextLabel,
  onNext,
  hint = null,
  onHint,
}: {
  hint?: Hint | null
  /** Ask for the area hint; omit to hide the button. */
  onHint?: () => void
  roundKey: string
  imageUrl: string
  hud: React.ReactNode
  floorCount: number | null
  guess: GuessResult | null
  answer: RevealAnswer | null
  crowd?: Crowd | null
  submitting: boolean
  error: string | null
  onSubmit: (pin: LngLat, floor: number | undefined) => void
  nextLabel: string
  onNext: () => void
}) {
  const desktop = useIsDesktop()
  const [pin, setPin] = useState<LngLat | null>(null)
  const [floor, setFloor] = useState<number | undefined>()
  const [hovered, setHovered] = useState(false)
  const [pinnedLarge, setPinnedLarge] = useState(false)
  const [sheetOpen, setSheetOpen] = useState(false)
  const [showPhoto, setShowPhoto] = useState(false)
  const leaveTimer = useRef<number | undefined>(undefined)

  const revealed = guess !== null && answer !== null
  const needsFloor = floorCount !== null && floorCount > 1
  const canGuess = !!pin && !submitting && (!needsFloor || floor !== undefined)
  const total = revealed ? guess.points + guess.floorBonus : 0
  const tier = revealed ? tierFor(guess.points) : null

  // The result sound lands as the reveal line reaches the answer.
  const playedRef = useRef(false)
  useEffect(() => {
    if (!revealed || playedRef.current) return
    playedRef.current = true
    const t = window.setTimeout(() => sfx.result(guess.points), 900)
    return () => window.clearTimeout(t)
  }, [revealed, guess])

  const placePin = useCallback((p: LngLat) => {
    setPin(p)
    sfx.pin()
  }, [])

  const submit = useCallback(() => {
    if (!pin || !canGuess) return
    sfx.submit()
    onSubmit(pin, floor)
  }, [pin, floor, canGuess, onSubmit])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey) return
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault()
        if (revealed) onNext()
        else if (canGuess) submit()
        else if (!desktop) setSheetOpen(true)
      } else if (
        (e.key === 'h' || e.key === 'H') &&
        !revealed &&
        !hint &&
        onHint
      ) {
        onHint()
      } else if (e.key === 'm' || e.key === 'M') {
        if (desktop) setPinnedLarge((v) => !v)
        else setSheetOpen((v) => !v)
      } else if (e.key === 'Escape') {
        setSheetOpen(false)
        setPinnedLarge(false)
      } else if (needsFloor && /^[1-9]$/.test(e.key) && !revealed) {
        const f = Number(e.key)
        if (f <= floorCount) setFloor(f)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [
    revealed,
    canGuess,
    submit,
    onNext,
    desktop,
    needsFloor,
    floorCount,
    hint,
    onHint,
  ])

  const large = pinnedLarge || hovered

  // Sizes switch instantly; `layout` animates the change as a transform
  // (FLIP), so the map canvas resizes once instead of every frame.
  const dockBox: MotionStyle = revealed
    ? { right: 0, bottom: 0, width: '100%', height: '100%', borderRadius: 0 }
    : desktop
      ? {
          right: 16,
          bottom: 16,
          width: large ? 'min(640px, 52vw)' : 320,
          height: large ? 'min(480px, 64vh)' : 232,
          borderRadius: 14,
        }
      : {
          right: 0,
          bottom: 0,
          width: '100%',
          height: '72%',
          borderRadius: '16px 16px 0 0',
        }

  const sheetHidden = !desktop && !revealed && !sheetOpen
  // Children must share the dock's transition, or their projection runs on
  // the default spring and drifts out of sync with the parent.
  const dockTransition = revealed ? spring.slow : spring.moderate

  return (
    <div className="bg-stage relative h-full w-full overflow-hidden">
      <div className="absolute inset-0">
        <PhotoViewer src={imageUrl} />
      </div>

      {/* HUD */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-[35] bg-gradient-to-b from-black/60 to-transparent px-3 pt-3 pb-8 sm:px-4">
        <div className="pointer-events-auto">{hud}</div>
      </div>

      {/* Map dock */}
      <motion.div
        layout
        transition={dockTransition}
        className="absolute z-30 flex flex-col overflow-hidden border border-white/10 bg-[var(--map-bg)] shadow-2xl shadow-black/50"
        style={dockBox}
        initial={false}
        animate={{ y: sheetHidden ? '105%' : 0 }}
        onMouseEnter={() => {
          window.clearTimeout(leaveTimer.current)
          if (!revealed && desktop) setHovered(true)
        }}
        onMouseLeave={() => {
          leaveTimer.current = window.setTimeout(() => setHovered(false), 300)
        }}
      >
        {!desktop && !revealed && (
          <motion.div
            layout="position"
            transition={dockTransition}
            className="flex items-center justify-between px-4 py-2.5"
          >
            <span className="text-muted-foreground text-[13px]">
              {pin ? 'Drag the pin to adjust' : 'Tap where the photo was taken'}
            </span>
            <button
              type="button"
              aria-label="Back to photo"
              onClick={() => setSheetOpen(false)}
              className="text-muted-foreground hover:text-foreground -mr-1 rounded-md p-1"
            >
              <X className="size-4" />
            </button>
          </motion.div>
        )}

        <motion.div
          layout="position"
          transition={dockTransition}
          className="relative min-h-0 flex-1"
        >
          <GuessMap
            fitKey={
              revealed
                ? `${roundKey}:reveal`
                : hint
                  ? `${roundKey}:hint`
                  : `${roundKey}:guess`
            }
            hint={revealed ? null : hint}
            pin={pin}
            onPin={placePin}
            interactive={!revealed && !submitting}
            showControls={revealed || large || !desktop}
            revealPadding={
              desktop
                ? { top: 100, bottom: 200, left: 80, right: 80 }
                : { top: 90, bottom: 230, left: 40, right: 40 }
            }
            pairs={
              revealed
                ? [
                    {
                      guess: [guess.lng, guess.lat],
                      answer: [answer.lng, answer.lat],
                      footprint: answer.footprint,
                      color: tier!.color,
                      label: formatDistance(guess.distanceM),
                    },
                  ]
                : undefined
            }
          />
          {!revealed && desktop && (
            <button
              type="button"
              onClick={() => setPinnedLarge((v) => !v)}
              title={pinnedLarge ? 'Shrink map (M)' : 'Keep map large (M)'}
              className="absolute top-2 left-2 flex size-7 items-center justify-center rounded-md bg-black/50 text-white/70 hover:text-white"
            >
              {pinnedLarge ? (
                <Minimize2 className="size-3.5" />
              ) : (
                <Maximize2 className="size-3.5" />
              )}
            </button>
          )}
        </motion.div>

        {!revealed && (
          <motion.div
            layout="position"
            transition={dockTransition}
            className="flex flex-col gap-2 border-t border-white/10 p-2"
          >
            {needsFloor && (
              <div className="flex items-center gap-1 overflow-x-auto">
                <span className="text-muted-foreground shrink-0 pr-1 text-[13px]">
                  Floor
                </span>
                {Array.from({ length: floorCount }, (_, i) => i + 1).map(
                  (f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setFloor(f)}
                      className={`size-7 shrink-0 rounded-md text-[13px] tabular-nums transition-colors duration-75 ${
                        floor === f
                          ? 'bg-primary text-primary-foreground font-semibold'
                          : 'hover:bg-hover'
                      }`}
                    >
                      {f}
                    </button>
                  ),
                )}
              </div>
            )}
            <div className="flex gap-2">
              {onHint && (
                <button
                  type="button"
                  onClick={onHint}
                  disabled={!!hint || submitting}
                  title={
                    hint
                      ? 'Hint used: this round scores 75%'
                      : 'Show the area (H) · round scores 75%'
                  }
                  className="text-muted-foreground hover:bg-hover hover:text-foreground disabled:text-primary flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-[13px] font-medium transition-colors duration-75 disabled:hover:bg-transparent"
                >
                  <Lightbulb className="size-4" />
                  {hint ? '75%' : 'Hint'}
                </button>
              )}
              <button
                type="button"
                disabled={!canGuess}
                onClick={submit}
                className="bg-primary text-primary-foreground disabled:bg-muted disabled:text-muted-foreground flex h-9 flex-1 items-center justify-center gap-2 rounded-lg text-sm font-semibold transition-[filter,background-color] duration-75 hover:brightness-110"
              >
                {submitting
                  ? 'Scoring…'
                  : !pin
                    ? 'Place a pin'
                    : needsFloor && floor === undefined
                      ? 'Pick a floor'
                      : 'Guess'}
                {canGuess && desktop && <Kbd>Space</Kbd>}
              </button>
            </div>
          </motion.div>
        )}
      </motion.div>

      {/* Mobile: open the map */}
      <AnimatePresence>
        {sheetHidden && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: spring.fast.exit }}
            transition={spring.fast}
            className="absolute inset-x-0 bottom-0 z-20 bg-gradient-to-t from-black/70 to-transparent p-4 pt-10"
          >
            <button
              type="button"
              onClick={() => setSheetOpen(true)}
              className="bg-primary text-primary-foreground h-11 w-full rounded-xl text-[15px] font-semibold"
            >
              {pin ? 'Review pin' : 'Open map'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Result */}
      <AnimatePresence>
        {revealed && (
          <motion.div
            key="result"
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, transition: spring.slow.exit }}
            transition={{ ...spring.slow, delay: 0.35 }}
            className="absolute inset-x-0 bottom-0 z-40 flex justify-center p-3 sm:p-5"
          >
            <div className="bg-card/95 w-full max-w-lg rounded-2xl border border-white/10 p-3 shadow-2xl shadow-black/50 backdrop-blur">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowPhoto(true)}
                  className="size-12 shrink-0 overflow-hidden rounded-lg"
                  title="View photo"
                >
                  <img
                    src={imageUrl}
                    alt="This round's photo"
                    className="h-full w-full object-cover"
                  />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] font-semibold">
                    {answer.buildingName ?? 'Somewhere on campus'}
                  </p>
                  <p className="text-muted-foreground truncate text-[13px] tabular-nums">
                    {formatAway(guess.distanceM)}
                    {guess.floorBonus > 0 && ' · right floor +500'}
                    {guess.usedHint && ' · hint −25%'}
                    {crowd &&
                      crowd.players > 1 &&
                      ` · avg ${crowd.avgPoints.toLocaleString()}`}
                  </p>
                </div>
                <div className="text-right">
                  <CountUp
                    value={total}
                    delay={700}
                    ticks
                    className="block text-[22px] leading-none font-semibold tabular-nums"
                  />
                  <span
                    className="text-[12px] font-medium"
                    style={{ color: tier!.color }}
                  >
                    {tier!.label}
                  </span>
                </div>
              </div>

              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="text-muted-foreground/80 min-w-0 truncate text-[11px]">
                  {answer.creditUrl ? (
                    <a
                      href={answer.creditUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="hover:text-foreground"
                    >
                      Photo: {answer.author}, {answer.license}
                    </a>
                  ) : (
                    `Photo: ${answer.author}, ${answer.license}`
                  )}
                </p>
                <button
                  type="button"
                  autoFocus
                  onClick={onNext}
                  className="bg-primary text-primary-foreground flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-3.5 text-sm font-semibold transition-[filter] duration-75 hover:brightness-110"
                >
                  {nextLabel}
                  <ArrowRight className="size-4" />
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <div className="bg-destructive/90 absolute top-16 left-1/2 z-50 -translate-x-1/2 rounded-lg px-3 py-1.5 text-[13px] text-white">
          {error}
        </div>
      )}

      <AnimatePresence>
        {showPhoto && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0, transition: spring.moderate.exit }}
            transition={spring.moderate}
            className="absolute inset-0 z-50 bg-black"
          >
            <PhotoViewer src={imageUrl} />
            <button
              type="button"
              onClick={() => setShowPhoto(false)}
              className="absolute top-4 right-4 flex items-center gap-1 rounded-lg bg-black/60 px-3 py-1.5 text-sm text-white"
            >
              <X className="size-4" /> Back to map
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
