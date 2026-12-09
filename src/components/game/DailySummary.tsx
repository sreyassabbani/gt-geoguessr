import { useQuery } from 'convex/react'
import { Check, Share2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { FluidHoverHighlight } from '~/components/fluid-hover-highlight'
import {
  useFluidHover,
  useRegisterFluidHoverItem,
} from '~/hooks/use-fluid-hover'
import { puzzleNumber } from '~/game/local'
import { sfx } from '~/game/sfx'
import { formatAway, rankTitle, tierFor } from '~/game/tiers'
import { buildShareText } from '~/lib/share'
import { api } from '../../../convex/_generated/api'
import { GuessMap } from './GuessMap'
import { useCountdown } from './HomeScreen'
import { CountUp, Reveal, RoundBars } from './juice'
import type { GuessResult, RevealAnswer } from './RoundStage'

interface SummaryRound {
  round: number
  imageUrl: string
  guess: GuessResult | null
  answer: RevealAnswer | null
}

export function DailySummary({
  date,
  playerId,
  rounds,
  totalScore,
  streak,
  onReviewRound,
  onPractice,
  onLeaderboard,
  onHome,
}: {
  date: string
  playerId: string
  rounds: Array<SummaryRound>
  totalScore: number
  streak: number
  onReviewRound: (round: number) => void
  onPractice: () => void
  onLeaderboard: () => void
  onHome: () => void
}) {
  const standing = useQuery(api.game.getDailyStanding, { playerId, date })
  const [copied, setCopied] = useState(false)
  const countdown = useCountdown()
  const max = rounds.length * 5000
  const rank = rankTitle(totalScore, rounds.length)
  const roundPoints = rounds.map((r) => (r.guess ? r.guess.points : 0))

  const played = useRef(false)
  useEffect(() => {
    if (played.current) return
    played.current = true
    const t = window.setTimeout(() => sfx.finish(), 250)
    return () => window.clearTimeout(t)
  }, [])

  const pairs = useMemo(
    () =>
      rounds.flatMap((r, i) =>
        r.guess && r.answer
          ? [
              {
                guess: [r.guess.lng, r.guess.lat] as const,
                answer: [r.answer.lng, r.answer.lat] as const,
                footprint: r.answer.footprint,
                color: tierFor(r.guess.points).color,
                label: `${i + 1}`,
                delay: 300 + i * 200,
              },
            ]
          : [],
      ),
    [rounds],
  )

  const share = async () => {
    const text = buildShareText({ date, totalScore, roundPoints })
    try {
      if (
        'share' in navigator &&
        window.matchMedia('(pointer: coarse)').matches
      ) {
        await navigator.share({ text })
        return
      }
    } catch {
      // Fall through to the clipboard when the share sheet is dismissed.
    }
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const context = [
    rank.title,
    standing === undefined
      ? null
      : standing.beat === null
        ? 'first to finish today'
        : `beat ${standing.beat}% of ${standing.players.toLocaleString()} players`,
    streak > 0 ? `${streak} day streak` : null,
  ].filter(Boolean)

  const listRef = useRef<HTMLOListElement>(null)
  const hover = useFluidHover(listRef, { axis: 'y' })

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto lg:flex-row lg:overflow-hidden">
      <div className="relative h-[40vh] shrink-0 lg:h-auto lg:flex-1">
        <GuessMap
          fitKey={`summary-${date}`}
          pairs={pairs}
          interactive={false}
          revealPadding={{ top: 48, bottom: 48, left: 48, right: 48 }}
        />
      </div>

      <Reveal className="flex w-full flex-col gap-6 p-5 sm:p-6 lg:w-[400px] lg:overflow-y-auto lg:border-l lg:border-white/10">
        <div>
          <p className="text-muted-foreground text-[13px]">
            Daily #{puzzleNumber(date)}
          </p>
          <p className="mt-1 tabular-nums">
            <CountUp
              value={totalScore}
              duration={900}
              className="text-[40px] leading-none font-semibold"
            />
            <span className="text-muted-foreground text-[15px]">
              {' '}
              / {max.toLocaleString()}
            </span>
          </p>
          <p className="text-muted-foreground mt-2 text-[13px]">
            {context.join(' · ')}
          </p>
          <RoundBars
            className="mt-4"
            colors={roundPoints.map((p) => tierFor(p).color)}
          />
        </div>

        <ol ref={listRef} {...hover.handlers} className="relative -mx-2">
          <FluidHoverHighlight hover={hover} className="rounded-lg" />
          {rounds.map((r, i) => (
            <SummaryRow
              key={r.round}
              index={i}
              round={r}
              registerItem={hover.registerItem}
              onClick={() => onReviewRound(r.round)}
            />
          ))}
        </ol>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => void share()}
            className="bg-primary text-primary-foreground flex h-11 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition-[filter] duration-75 hover:brightness-110"
          >
            {copied ? (
              <Check className="size-4" />
            ) : (
              <Share2 className="size-4" />
            )}
            {copied ? 'Copied' : 'Share result'}
          </button>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onLeaderboard}
              className="hover:bg-hover h-10 rounded-xl text-sm font-medium transition-colors duration-75"
            >
              Leaderboard
            </button>
            <button
              type="button"
              onClick={onPractice}
              className="hover:bg-hover h-10 rounded-xl text-sm font-medium transition-colors duration-75"
            >
              Practice
            </button>
            <button
              type="button"
              onClick={onHome}
              className="hover:bg-hover h-10 rounded-xl text-sm font-medium transition-colors duration-75"
            >
              Home
            </button>
          </div>
          <p className="text-muted-foreground mt-1 text-center text-[13px] tabular-nums">
            Next puzzle in <span className="text-foreground">{countdown}</span>
          </p>
        </div>
      </Reveal>
    </div>
  )
}

function SummaryRow({
  index,
  round,
  registerItem,
  onClick,
}: {
  index: number
  round: SummaryRound
  registerItem: ReturnType<typeof useFluidHover>['registerItem']
  onClick: () => void
}) {
  const ref = useRef<HTMLButtonElement>(null)
  useRegisterFluidHoverItem(registerItem, index, ref)
  const pts = round.guess ? round.guess.points + round.guess.floorBonus : 0
  const tier = tierFor(round.guess?.points ?? 0)
  return (
    <li>
      <button
        ref={ref}
        type="button"
        onClick={onClick}
        className="relative flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left"
      >
        <img
          src={round.imageUrl}
          alt=""
          className="size-10 shrink-0 rounded-md object-cover"
        />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">
            {round.answer?.buildingName ?? `Round ${index + 1}`}
          </span>
          <span className="text-muted-foreground text-[13px] tabular-nums">
            {round.guess ? formatAway(round.guess.distanceM) : ''}
          </span>
        </span>
        <span className="flex items-center gap-2 text-sm font-medium tabular-nums">
          <span
            className="size-1.5 rounded-full"
            style={{ background: tier.color }}
          />
          {pts.toLocaleString()}
        </span>
      </button>
    </li>
  )
}
