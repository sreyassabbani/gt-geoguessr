import { createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery } from 'convex/react'
import { Check, Copy, ExternalLink, RotateCcw, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '~/components/ui/button'
import {
  Map,
  MapControls,
  MapGeoJSON,
  MapMarker,
  MapRoute,
  MarkerContent,
  useMap,
} from '~/components/ui/map'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'
import type { LngLat } from '../../convex/lib/scoring'

export const Route = createFileRoute('/')({
  component: CampusGuessPage,
})

// Campus outline extent from data/osm/campus_boundary.geojson; the map opens fitted to it.
const CAMPUS_BOUNDS: [[number, number], [number, number]] = [
  [-84.4074, 33.7685],
  [-84.3858, 33.7836],
]
// Padded so the edge of campus can be panned to the middle of the screen.
const MAX_BOUNDS: [[number, number], [number, number]] = [
  [-84.4125, 33.7655],
  [-84.3805, 33.7865],
]

type GameMode = 'daily' | 'practice'

interface RevealAnswer {
  lat: number
  lng: number
  floor: number | null
  buildingName: string | null
  source: string
  author: string
  license: string
  creditUrl: string | null
}

interface GuessResult {
  lat: number
  lng: number
  floor: number | null
  distanceM: number
  points: number
  floorBonus: number
}

interface PracticeRoundState {
  locationId: Id<'locations'>
  imageUrl: string
  kind: 'still' | 'pano'
  floorCount: number | null
  guess: GuessResult | null
  answer: RevealAnswer | null
}

function atlantaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
  }).format(new Date())
}

function getOrCreatePlayerId(): string {
  const key = 'campus-guess-player-id'
  const existing = localStorage.getItem(key)
  if (existing) return existing
  const created = crypto.randomUUID()
  localStorage.setItem(key, created)
  return created
}

function CampusGuessPage() {
  const [mode, setMode] = useState<GameMode>('daily')
  const [playerId, setPlayerId] = useState<string | null>(null)
  const [today, setToday] = useState<string | null>(null)

  useEffect(() => {
    setPlayerId(getOrCreatePlayerId())
    setToday(atlantaToday())
  }, [])

  return (
    <main className="bg-background text-foreground flex h-dvh flex-col overflow-hidden">
      <header className="flex shrink-0 items-center justify-between gap-3 border-b px-4 py-2.5">
        <div className="flex items-baseline gap-2.5">
          <h1 className="text-base font-semibold tracking-tight">
            Campus Guess
          </h1>
          <span className="text-muted-foreground hidden text-xs sm:inline">
            Georgia Tech
          </span>
        </div>

        <nav
          aria-label="Game mode"
          className="bg-muted flex items-center gap-1 rounded-lg p-0.5"
        >
          <button
            type="button"
            onClick={() => setMode('daily')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              mode === 'daily'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Daily
          </button>
          <button
            type="button"
            onClick={() => setMode('practice')}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              mode === 'practice'
                ? 'bg-background text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            Practice
          </button>
        </nav>
      </header>

      {mode === 'daily' ? (
        <DailyMode
          playerId={playerId}
          date={today}
          onSwitchPractice={() => setMode('practice')}
        />
      ) : (
        <PracticeMode />
      )}
    </main>
  )
}

function DailyMode({
  playerId,
  date,
  onSwitchPractice,
}: {
  playerId: string | null
  date: string | null
  onSwitchPractice: () => void
}) {
  const dailyState = useQuery(
    api.game.getDailyState,
    playerId && date ? { playerId, date } : 'skip',
  )
  const ensureDaily = useMutation(api.game.ensureDailyChallenge)
  const submitGuess = useMutation(api.game.submitGuess)
  const ensuredDateRef = useRef<string | null>(null)

  const [selectedRound, setSelectedRound] = useState<number | null>(null)
  const [showSummary, setShowSummary] = useState(false)
  const [pin, setPin] = useState<LngLat | null>(null)
  const [floorPick, setFloorPick] = useState<number | undefined>(undefined)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!date || !dailyState || dailyState.ready) return
    if (ensuredDateRef.current === date) return
    ensuredDateRef.current = date
    void ensureDaily({ date }).catch((err: unknown) => {
      setError(err instanceof Error ? err.message : String(err))
    })
  }, [date, dailyState, ensureDaily])

  const rounds = dailyState?.ready ? dailyState.rounds : []
  const firstUnanswered = rounds.find((r) => r.guess === null)
  const allComplete = rounds.length > 0 && rounds.every((r) => r.guess !== null)

  const activeRoundIndex = useMemo(() => {
    if (rounds.length === 0) return 0
    if (selectedRound !== null && selectedRound < rounds.length) {
      return selectedRound
    }
    return firstUnanswered ? firstUnanswered.round : rounds.length - 1
  }, [rounds, selectedRound, firstUnanswered])

  const activeRound = rounds.at(activeRoundIndex) ?? null

  useEffect(() => {
    setPin(null)
    setFloorPick(undefined)
    setError(null)
  }, [activeRoundIndex])

  const totalScore = rounds.reduce(
    (sum, r) => sum + (r.guess ? r.guess.points + r.guess.floorBonus : 0),
    0,
  )

  const handleGuess = useCallback(async () => {
    if (!playerId || !date || !activeRound || !pin || submitting) return
    // Stay on the guessed round to show the reveal instead of jumping to the next unanswered round.
    setSelectedRound(activeRound.round)
    setSubmitting(true)
    setError(null)
    try {
      await submitGuess({
        playerId,
        date,
        round: activeRound.round,
        lng: pin[0],
        lat: pin[1],
        floor: floorPick,
      })
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }, [playerId, date, activeRound, pin, floorPick, submitting, submitGuess])

  const handleNext = useCallback(() => {
    const nextUnanswered = rounds.find(
      (r) => r.round > activeRoundIndex && r.guess === null,
    )
    if (nextUnanswered) {
      setSelectedRound(nextUnanswered.round)
      return
    }
    const anyUnanswered = rounds.find((r) => r.guess === null)
    if (anyUnanswered) {
      setSelectedRound(anyUnanswered.round)
      return
    }
    if (activeRoundIndex + 1 < rounds.length) {
      setSelectedRound(activeRoundIndex + 1)
    } else {
      setShowSummary(true)
    }
  }, [rounds, activeRoundIndex])

  if (!playerId || !date || !dailyState || !dailyState.ready) {
    return (
      <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
        {error ? `Failed to load today's puzzle: ${error}` : 'Loading puzzle…'}
      </div>
    )
  }

  if (showSummary && allComplete) {
    return (
      <DailySummary
        date={date}
        rounds={rounds}
        totalScore={totalScore}
        onReviewRound={(round) => {
          setSelectedRound(round)
          setShowSummary(false)
        }}
        onSwitchPractice={onSwitchPractice}
      />
    )
  }

  if (!activeRound) {
    return (
      <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
        No rounds available yet.
      </div>
    )
  }

  const maxPossible = rounds.length * 5000

  return (
    <RoundWorkspace
      roundKey={`daily-${date}-${activeRound.round}`}
      headerStrip={
        <div className="flex items-center justify-between gap-2 border-b px-4 py-1.5 text-xs">
          <div className="flex items-center gap-1.5">
            {rounds.map((r) => {
              const isCurrent = r.round === activeRound.round
              const isDone = r.guess !== null
              return (
                <button
                  key={r.round}
                  type="button"
                  onClick={() => setSelectedRound(r.round)}
                  className={`flex size-6 items-center justify-center rounded-md font-medium tabular-nums transition-colors ${
                    isCurrent
                      ? 'bg-primary text-primary-foreground'
                      : isDone
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-muted text-muted-foreground hover:text-foreground'
                  }`}
                  aria-label={`Round ${r.round + 1}`}
                >
                  {r.round + 1}
                </button>
              )
            })}
          </div>
          <div className="flex items-center gap-3 tabular-nums">
            <span className="font-medium">
              {totalScore.toLocaleString()}
              <span className="text-muted-foreground">
                {' '}
                / {maxPossible.toLocaleString()}
              </span>
            </span>
            {allComplete && (
              <Button
                size="xs"
                variant="outline"
                onClick={() => setShowSummary(true)}
              >
                Summary
              </Button>
            )}
          </div>
        </div>
      }
      imageUrl={activeRound.imageUrl}
      floorCount={activeRound.floorCount}
      floorPick={floorPick}
      onFloorPick={setFloorPick}
      pin={pin}
      onPinChange={setPin}
      guess={activeRound.guess}
      answer={activeRound.answer}
      submitting={submitting}
      error={error}
      onSubmit={() => void handleGuess()}
      nextLabel={
        allComplete && activeRoundIndex === rounds.length - 1
          ? 'View summary'
          : 'Next round'
      }
      onNext={handleNext}
    />
  )
}

function PracticeMode() {
  const startPractice = useMutation(api.game.startPracticeRound)
  const submitPractice = useMutation(api.game.submitPracticeGuess)

  const [round, setRound] = useState<PracticeRoundState | null>(null)
  const [seenIds, setSeenIds] = useState<Array<Id<'locations'>>>([])
  const [roundCounter, setRoundCounter] = useState(0)
  const [pin, setPin] = useState<LngLat | null>(null)
  const [floorPick, setFloorPick] = useState<number | undefined>(undefined)
  const [submitting, setSubmitting] = useState(false)
  const [loadingNext, setLoadingNext] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const initializedRef = useRef(false)

  const loadNext = useCallback(
    async (exclude: Array<Id<'locations'>>) => {
      setLoadingNext(true)
      setError(null)
      try {
        const next = await startPractice({ excludeLocationIds: exclude })
        setRound({
          locationId: next.locationId,
          imageUrl: next.imageUrl,
          kind: next.kind,
          floorCount: next.floorCount,
          guess: null,
          answer: null,
        })
        setSeenIds((prev) => [...prev.slice(-15), next.locationId])
        setRoundCounter((c) => c + 1)
        setPin(null)
        setFloorPick(undefined)
      } catch (err: unknown) {
        setError(err instanceof Error ? err.message : String(err))
      } finally {
        setLoadingNext(false)
      }
    },
    [startPractice],
  )

  useEffect(() => {
    if (initializedRef.current) return
    initializedRef.current = true
    void loadNext([])
  }, [loadNext])

  const handleGuess = useCallback(async () => {
    if (!round || !pin || submitting) return
    setSubmitting(true)
    setError(null)
    try {
      const result = await submitPractice({
        locationId: round.locationId,
        lng: pin[0],
        lat: pin[1],
        floor: floorPick,
      })
      setRound((prev) =>
        prev
          ? {
              ...prev,
              guess: result.guess,
              answer: result.answer,
            }
          : null,
      )
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setSubmitting(false)
    }
  }, [round, pin, floorPick, submitting, submitPractice])

  if (!round) {
    return (
      <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
        {error ? `Could not start practice: ${error}` : 'Loading location…'}
      </div>
    )
  }

  return (
    <RoundWorkspace
      roundKey={`practice-${roundCounter}-${round.locationId}`}
      headerStrip={
        <div className="flex items-center justify-between gap-2 border-b px-4 py-1.5 text-xs">
          <span className="text-muted-foreground flex items-center gap-1.5">
            <Sparkles className="size-3.5" />
            Practice round #{roundCounter}
          </span>
          <Button
            size="xs"
            variant="ghost"
            disabled={loadingNext}
            onClick={() => void loadNext(seenIds)}
          >
            <RotateCcw className="size-3" />
            Skip
          </Button>
        </div>
      }
      imageUrl={round.imageUrl}
      floorCount={round.floorCount}
      floorPick={floorPick}
      onFloorPick={setFloorPick}
      pin={pin}
      onPinChange={setPin}
      guess={round.guess}
      answer={round.answer}
      submitting={submitting || loadingNext}
      error={error}
      onSubmit={() => void handleGuess()}
      nextLabel="Next photo"
      onNext={() => void loadNext(seenIds)}
    />
  )
}

function RoundWorkspace({
  roundKey,
  headerStrip,
  imageUrl,
  floorCount,
  floorPick,
  onFloorPick,
  pin,
  onPinChange,
  guess,
  answer,
  submitting,
  error,
  onSubmit,
  nextLabel,
  onNext,
}: {
  roundKey: string
  headerStrip: React.ReactNode
  imageUrl: string
  floorCount: number | null
  floorPick: number | undefined
  onFloorPick: (floor: number) => void
  pin: LngLat | null
  onPinChange: (pin: LngLat) => void
  guess: GuessResult | null
  answer: RevealAnswer | null
  submitting: boolean
  error: string | null
  onSubmit: () => void
  nextLabel: string
  onNext: () => void
}) {
  const [imageLoaded, setImageLoaded] = useState(false)
  const isRevealed = guess !== null && answer !== null
  const displayPin: LngLat | null = isRevealed ? [guess.lng, guess.lat] : pin

  useEffect(() => {
    setImageLoaded(false)
  }, [imageUrl])

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {headerStrip}

      <div className="grid min-h-0 flex-1 grid-rows-[42%_1fr] md:grid-cols-[1.25fr_1fr] md:grid-rows-1">
        {/* Campus round photo */}
        <div className="relative flex min-h-0 items-center justify-center overflow-hidden bg-neutral-950">
          {!imageLoaded && (
            <div className="absolute inset-0 animate-pulse bg-neutral-900" />
          )}
          <img
            src={imageUrl}
            alt="Campus viewpoint to locate"
            onLoad={() => setImageLoaded(true)}
            className={`h-full w-full object-contain transition-opacity duration-200 ${
              imageLoaded ? 'opacity-100' : 'opacity-0'
            }`}
            draggable={false}
          />
        </div>

        {/* Label-free mapcn guess map */}
        <div className="relative min-h-0 border-t md:border-t-0 md:border-l">
          <Map
            blank
            bounds={CAMPUS_BOUNDS}
            fitBoundsOptions={{ padding: 16 }}
            minZoom={14}
            maxZoom={19}
            maxBounds={MAX_BOUNDS}
            dragRotate={false}
            pitchWithRotate={false}
            touchPitch={false}
            attributionControl={{
              compact: true,
              customAttribution:
                '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>',
            }}
            className="bg-muted"
          >
            <MapGeoJSON
              id="campus-boundary"
              data="/geo/boundary.json"
              fillPaint={{ 'fill-color': '#22c55e', 'fill-opacity': 0.06 }}
              linePaint={{
                'line-color': '#16a34a',
                'line-width': 1.5,
                'line-opacity': 0.6,
              }}
            />
            <MapGeoJSON
              id="campus-paths"
              data="/geo/paths.json"
              fillPaint={false}
              linePaint={{ 'line-color': '#a3a3a3', 'line-width': 1 }}
            />
            <MapGeoJSON id="campus-buildings" data="/geo/buildings.json" />

            <ClickToGuess enabled={!isRevealed} onGuess={onPinChange} />
            <FitRoundBounds
              roundKey={roundKey}
              guess={isRevealed ? [guess.lng, guess.lat] : null}
              answer={isRevealed ? [answer.lng, answer.lat] : null}
            />
            <MapControls position="top-right" showZoom />

            {displayPin && (
              <MapMarker
                longitude={displayPin[0]}
                latitude={displayPin[1]}
                draggable={!isRevealed}
                onDragEnd={({ lng, lat }) => onPinChange([lng, lat])}
              >
                <MarkerContent />
              </MapMarker>
            )}

            {isRevealed && (
              <>
                <MapRoute
                  coordinates={[
                    [guess.lng, guess.lat],
                    [answer.lng, answer.lat],
                  ]}
                  color="#ef4444"
                  width={2.5}
                  dashArray={[2, 2]}
                  interactive={false}
                />
                <MapMarker longitude={answer.lng} latitude={answer.lat}>
                  <MarkerContent>
                    <div className="size-4 rounded-full border-2 border-white bg-red-500 shadow" />
                  </MarkerContent>
                </MapMarker>
              </>
            )}
          </Map>
        </div>
      </div>

      <footer className="shrink-0 border-t px-4 py-2.5">
        {error && (
          <p className="text-destructive mb-1.5 text-center text-xs">{error}</p>
        )}

        {!isRevealed ? (
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-sm">
                {pin
                  ? 'Drag the pin to refine, then submit.'
                  : 'Tap the campus map to drop your pin.'}
              </p>

              {floorCount !== null && floorCount > 1 && (
                <div className="flex items-center gap-1">
                  <span className="text-muted-foreground mr-1 text-xs">
                    Floor:
                  </span>
                  {Array.from({ length: floorCount }, (_, i) => i + 1).map(
                    (f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => onFloorPick(f)}
                        className={`size-7 rounded-md border text-xs font-medium tabular-nums transition-colors ${
                          floorPick === f
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'bg-background hover:bg-muted'
                        }`}
                      >
                        {f}
                      </button>
                    ),
                  )}
                </div>
              )}
            </div>

            <Button
              disabled={
                !pin ||
                submitting ||
                (floorCount !== null && floorCount > 1 && !floorPick)
              }
              onClick={onSubmit}
            >
              {submitting ? 'Scoring…' : 'Guess'}
            </Button>
          </div>
        ) : (
          <div className="mx-auto flex max-w-4xl flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm tabular-nums">
                <span className="font-semibold">
                  {(guess.points + guess.floorBonus).toLocaleString()} pts
                </span>
                {guess.floorBonus > 0 && (
                  <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                    (+{guess.floorBonus} floor)
                  </span>
                )}
                <span className="text-muted-foreground">
                  · {formatDistance(guess.distanceM)} away
                </span>
                {answer.buildingName && (
                  <span className="font-medium">· {answer.buildingName}</span>
                )}
              </div>
              <p className="text-muted-foreground truncate text-xs">
                Photo: {answer.author} · {answer.license}
                {answer.creditUrl && (
                  <>
                    {' · '}
                    <a
                      href={answer.creditUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-0.5 underline underline-offset-2"
                    >
                      Source
                      <ExternalLink className="size-2.5" />
                    </a>
                  </>
                )}
              </p>
            </div>

            <Button variant="outline" onClick={onNext}>
              {nextLabel}
            </Button>
          </div>
        )}
      </footer>
    </div>
  )
}

function DailySummary({
  date,
  rounds,
  totalScore,
  onReviewRound,
  onSwitchPractice,
}: {
  date: string
  rounds: Array<{
    round: number
    guess: GuessResult | null
    answer: RevealAnswer | null
  }>
  totalScore: number
  onReviewRound: (round: number) => void
  onSwitchPractice: () => void
}) {
  const [copied, setCopied] = useState(false)

  const squares = rounds
    .map((r) => {
      const pts = r.guess ? r.guess.points : 0
      if (pts >= 4000) return '🟩'
      if (pts >= 2500) return '🟨'
      if (pts >= 1000) return '🟧'
      return '🟥'
    })
    .join('')

  const shareText = `Campus Guess · ${date} · ${totalScore.toLocaleString()}/${(rounds.length * 5000).toLocaleString()}\n${squares}`

  const handleCopy = () => {
    void navigator.clipboard.writeText(shareText).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    })
  }

  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto p-4">
      <div className="bg-card w-full max-w-md space-y-5 rounded-xl border p-6 shadow-xs">
        <div className="space-y-1 text-center">
          <p className="text-muted-foreground text-xs font-medium tracking-wider uppercase">
            Daily · {date}
          </p>
          <p className="text-3xl font-bold tracking-tight tabular-nums">
            {totalScore.toLocaleString()}
            <span className="text-muted-foreground text-lg font-normal">
              {' '}
              / {(rounds.length * 5000).toLocaleString()}
            </span>
          </p>
          <p className="text-xl tracking-widest">{squares}</p>
        </div>

        <div className="divide-y rounded-lg border">
          {rounds.map((r) => {
            const pts = r.guess ? r.guess.points + r.guess.floorBonus : 0
            return (
              <button
                key={r.round}
                type="button"
                onClick={() => onReviewRound(r.round)}
                className="hover:bg-muted/60 flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    {r.round + 1}.{' '}
                    {r.answer?.buildingName ?? `Round ${r.round + 1}`}
                  </p>
                  <p className="text-muted-foreground text-xs tabular-nums">
                    {r.guess ? `${formatDistance(r.guess.distanceM)} away` : ''}
                  </p>
                </div>
                <span className="shrink-0 font-semibold tabular-nums">
                  {pts.toLocaleString()}
                </span>
              </button>
            )
          })}
        </div>

        <div className="flex gap-2">
          <Button className="flex-1" onClick={handleCopy}>
            {copied ? (
              <Check className="size-4" />
            ) : (
              <Copy className="size-4" />
            )}
            {copied ? 'Copied' : 'Share result'}
          </Button>
          <Button
            variant="outline"
            className="flex-1"
            onClick={onSwitchPractice}
          >
            Play Practice
          </Button>
        </div>
      </div>
    </div>
  )
}

function ClickToGuess({
  enabled,
  onGuess,
}: {
  enabled: boolean
  onGuess: (p: LngLat) => void
}) {
  const { map, isLoaded } = useMap()
  useEffect(() => {
    if (!map || !isLoaded) return
    const canvas = map.getCanvas()
    canvas.style.cursor = enabled ? 'crosshair' : ''
    if (!enabled) return
    const handle = (e: { lngLat: { lng: number; lat: number } }) =>
      onGuess([e.lngLat.lng, e.lngLat.lat])
    map.on('click', handle)
    return () => {
      map.off('click', handle)
    }
  }, [map, isLoaded, enabled, onGuess])
  return null
}

function FitRoundBounds({
  roundKey,
  guess,
  answer,
}: {
  roundKey: string
  guess: LngLat | null
  answer: LngLat | null
}) {
  const { map, isLoaded } = useMap()
  const lastModeRef = useRef<string>('')

  useEffect(() => {
    if (!map || !isLoaded) return
    if (guess && answer) {
      const modeKey = `${roundKey}:revealed`
      if (lastModeRef.current === modeKey) return
      lastModeRef.current = modeKey
      const minLng = Math.min(guess[0], answer[0])
      const maxLng = Math.max(guess[0], answer[0])
      const minLat = Math.min(guess[1], answer[1])
      const maxLat = Math.max(guess[1], answer[1])
      map.fitBounds(
        [
          [minLng, minLat],
          [maxLng, maxLat],
        ],
        { padding: 64, maxZoom: 17.5, duration: 400 },
      )
    } else {
      const modeKey = `${roundKey}:guessing`
      if (lastModeRef.current === modeKey) return
      lastModeRef.current = modeKey
      map.fitBounds(CAMPUS_BOUNDS, { padding: 16, duration: 0 })
    }
  }, [map, isLoaded, roundKey, guess, answer])

  return null
}

function formatDistance(m: number) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2)} km`
}
