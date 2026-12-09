import { useConvexAuth, useQuery } from 'convex/react'
import { ChevronLeft } from 'lucide-react'
import { useRef, useState } from 'react'
import { FluidHoverHighlight } from '~/components/fluid-hover-highlight'
import {
  useFluidHover,
  useRegisterFluidHoverItem,
} from '~/hooks/use-fluid-hover'
import { puzzleNumber } from '~/game/local'
import { api } from '../../../convex/_generated/api'
import { GoogleSignInButton } from './Account'
import { Reveal } from './juice'

type Tab = 'today' | 'week'

interface Row {
  rank: number
  total: number
  name: string
  signedIn: boolean
  me: boolean
}

/** Daily and 7-day leaderboards from server-recorded results. */
export function Leaderboard({
  date,
  playerId,
  onBack,
}: {
  date: string
  playerId: string | null
  onBack: () => void
}) {
  const [tab, setTab] = useState<Tab>('today')
  const { isAuthenticated } = useConvexAuth()
  const args = { playerId: playerId ?? undefined }
  const today = useQuery(
    api.account.daily,
    tab === 'today' ? { date, ...args } : 'skip',
  )
  const week = useQuery(
    api.account.weekly,
    tab === 'week' ? { endDate: date, ...args } : 'skip',
  )
  const board = tab === 'today' ? today : week
  const listRef = useRef<HTMLOListElement>(null)
  const hover = useFluidHover(listRef, { axis: 'y' })

  return (
    <div className="flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-5 pt-4 pb-10">
      <div className="w-full max-w-md">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="text-muted-foreground hover:text-foreground hover:bg-hover -ml-2 flex size-8 items-center justify-center rounded-lg"
          >
            <ChevronLeft className="size-5" />
          </button>
          <h1 className="text-[20px] font-semibold">Leaderboard</h1>
        </div>

        <div className="bg-muted/60 mt-4 grid grid-cols-2 gap-1 rounded-lg p-1 text-[13px] font-medium">
          {(['today', 'week'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`h-8 rounded-md transition-colors duration-75 ${
                tab === t
                  ? 'bg-card text-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t === 'today' ? `Daily #${puzzleNumber(date)}` : 'Last 7 days'}
            </button>
          ))}
        </div>

        {!isAuthenticated && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-white/10 px-3 py-2.5">
            <p className="text-muted-foreground text-[13px]">
              Sign in to put your name on the board and keep your streak on
              every device.
            </p>
            <GoogleSignInButton className="text-foreground shrink-0" />
          </div>
        )}

        {board === undefined ? (
          <p className="text-muted-foreground mt-8 text-center text-[13px]">
            Loading…
          </p>
        ) : board.rows.length === 0 ? (
          <p className="text-muted-foreground mt-8 text-center text-[13px]">
            No finished dailies yet. Be the first.
          </p>
        ) : (
          <Reveal variant="product" key={tab}>
            <ol ref={listRef} {...hover.handlers} className="relative mt-4">
              <FluidHoverHighlight hover={hover} className="rounded-lg" />
              {board.rows.map((row, i) => (
                <BoardRow
                  key={row.rank}
                  index={i}
                  row={row}
                  registerItem={hover.registerItem}
                />
              ))}
            </ol>
            {board.mine && !board.rows.some((r) => r.me) && (
              <p className="text-muted-foreground mt-3 px-3 text-[13px] tabular-nums">
                You're #{board.mine.rank} with{' '}
                {board.mine.total.toLocaleString()}
              </p>
            )}
          </Reveal>
        )}
      </div>
    </div>
  )
}

function BoardRow({
  index,
  row,
  registerItem,
}: {
  index: number
  row: Row
  registerItem: ReturnType<typeof useFluidHover>['registerItem']
}) {
  const ref = useRef<HTMLLIElement>(null)
  useRegisterFluidHoverItem(registerItem, index, ref)
  return (
    <li
      ref={ref}
      className="relative flex h-11 items-center gap-3 rounded-lg px-3 text-[14px]"
    >
      <span className="text-muted-foreground w-6 text-right tabular-nums">
        {row.rank}
      </span>
      <span
        className={`min-w-0 flex-1 truncate ${row.me ? 'text-primary font-semibold' : ''} ${row.signedIn ? '' : 'text-muted-foreground'}`}
      >
        {row.name}
        {row.me && ' (you)'}
      </span>
      <span className="font-semibold tabular-nums">
        {row.total.toLocaleString()}
      </span>
    </li>
  )
}
