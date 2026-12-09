import { ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
import { msUntilNextPuzzle, puzzleNumber } from '~/game/local'
import { tierFor } from '~/game/tiers'
import { LogoMark } from './Logo'
import { Reveal, RoundBars } from './juice'
import type { PlayerStats } from '~/game/local'

export type DailyStatus =
  | { kind: 'loading' }
  | { kind: 'fresh' }
  | { kind: 'partial'; done: number; total: number; score: number }
  | { kind: 'done'; score: number; max: number; points: Array<number> }

export function useCountdown() {
  const [ms, setMs] = useState<number | null>(null)
  useEffect(() => {
    const tick = () => setMs(msUntilNextPuzzle())
    tick()
    const id = window.setInterval(tick, 1000)
    return () => window.clearInterval(id)
  }, [])
  if (ms === null) return '--:--:--'
  const s = Math.floor(ms / 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`
}

export function HomeScreen({
  date,
  status,
  stats,
  streak,
  onPlayDaily,
  onPractice,
  onLeaderboard,
}: {
  date: string | null
  status: DailyStatus
  stats: PlayerStats
  streak: number
  onPlayDaily: () => void
  onPractice: () => void
  onLeaderboard: () => void
}) {
  const countdown = useCountdown()
  const n = date ? puzzleNumber(date) : null

  const cta =
    status.kind === 'loading'
      ? 'Loading'
      : status.kind === 'fresh'
        ? `Play daily #${n}`
        : status.kind === 'partial'
          ? `Continue · ${status.done} of ${status.total}`
          : 'See your result'

  return (
    <div className="relative flex min-h-0 flex-1 flex-col items-center justify-center overflow-y-auto px-6 pb-16">
      <Reveal
        variant="landing"
        className="flex w-full max-w-sm flex-col text-center"
      >
        <div className="flex justify-center">
          <LogoMark size={56} />
        </div>

        <div className="mt-6">
          <h1 className="text-[32px] leading-[1.15] font-semibold text-balance">
            How well do you know Georgia Tech?
          </h1>
          <p className="text-muted-foreground mt-3 text-[15px] leading-relaxed text-balance">
            Five photos from around campus every day. Drop a pin where each one
            was taken.
          </p>
        </div>

        <div className="mt-8 flex w-full flex-col gap-2">
          <button
            type="button"
            onClick={onPlayDaily}
            disabled={status.kind === 'loading'}
            className="bg-primary text-primary-foreground flex h-11 items-center justify-center gap-2 rounded-xl text-[15px] font-semibold transition-[filter] duration-75 hover:brightness-110 active:brightness-95 disabled:opacity-50"
          >
            {cta}
            <ArrowRight className="size-4" />
          </button>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onPractice}
              className="hover:bg-hover text-muted-foreground hover:text-foreground h-11 rounded-xl text-[15px] font-medium transition-colors duration-75"
            >
              Practice
            </button>
            <button
              type="button"
              onClick={onLeaderboard}
              className="hover:bg-hover text-muted-foreground hover:text-foreground h-11 rounded-xl text-[15px] font-medium transition-colors duration-75"
            >
              Leaderboard
            </button>
          </div>
        </div>

        <div className="text-muted-foreground mt-6 w-full space-y-3 text-[13px]">
          {status.kind === 'done' && (
            <div className="space-y-2">
              <p>
                Today{' '}
                <span className="text-foreground font-semibold tabular-nums">
                  {status.score.toLocaleString()}
                </span>
              </p>
              <RoundBars
                className="mx-auto w-32"
                colors={status.points.map((p) => tierFor(p).color)}
              />
            </div>
          )}
          <p className="tabular-nums">
            {status.kind === 'done' ? 'Next puzzle in ' : 'New puzzle in '}
            <span className="text-foreground">{countdown}</span>
          </p>
          {stats.played > 0 && (
            <p className="tabular-nums">
              {stats.played} played · {streak} day streak · best{' '}
              {stats.best.toLocaleString()}
            </p>
          )}
        </div>
      </Reveal>
    </div>
  )
}
