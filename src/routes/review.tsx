import { createFileRoute } from '@tanstack/react-router'
import { useMutation, useQuery } from 'convex/react'
import { Check, ExternalLink, SkipForward, Undo2, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Map, MapMarker, MarkerContent } from '~/components/ui/map'
import { CampusLayers, GuessPin } from '~/components/game/GuessMap'
import { Kbd } from '~/components/game/juice'
import { api } from '../../convex/_generated/api'
import type { Id } from '../../convex/_generated/dataModel'

export const Route = createFileRoute('/review')({
  head: () => ({ meta: [{ title: 'Photo review · Campus Guess' }] }),
  component: ReviewPage,
})

type Status = 'draft' | 'verified' | 'retired'
const KEY_STORAGE = 'campus-guess-admin-key'

/**
 * Triage harvested photos into playable rounds. Approve (A), retire (R),
 * skip (S); drag the pin to where the camera stood; 1-3 sets difficulty.
 * Drafts are pre-graded (good / ok / junk) and listed best first; the header
 * can approve every Good or retire every Junk in one click.
 */
function ReviewPage() {
  const [adminKey, setAdminKey] = useState<string | null>(null)
  const [draftKey, setDraftKey] = useState('')

  useEffect(() => {
    try {
      setAdminKey(localStorage.getItem(KEY_STORAGE))
    } catch {
      setAdminKey(null)
    }
  }, [])

  if (!adminKey) {
    return (
      <main className="flex h-dvh items-center justify-center p-6">
        <form
          className="border-border bg-card w-full max-w-sm space-y-3 rounded-2xl border p-6"
          onSubmit={(e) => {
            e.preventDefault()
            try {
              localStorage.setItem(KEY_STORAGE, draftKey)
            } catch {
              // Session-only if storage is blocked.
            }
            setAdminKey(draftKey)
          }}
        >
          <h1 className="text-xl font-semibold">Photo review</h1>
          <p className="text-muted-foreground text-sm">
            Enter the deployment's <code>ADMIN_KEY</code> (
            <code>bunx convex env get ADMIN_KEY</code>).
          </p>
          <input
            type="password"
            value={draftKey}
            onChange={(e) => setDraftKey(e.target.value)}
            className="border-input bg-background w-full rounded-lg border px-3 py-2 text-sm"
            placeholder="Admin key"
            autoFocus
          />
          <button
            type="submit"
            className="bg-primary text-primary-foreground h-10 w-full rounded-lg text-sm font-bold"
          >
            Open queue
          </button>
        </form>
      </main>
    )
  }

  return (
    <Queue
      adminKey={adminKey}
      onSignOut={() => {
        try {
          localStorage.removeItem(KEY_STORAGE)
        } catch {
          // ignore
        }
        setAdminKey(null)
      }}
    />
  )
}

function Queue({
  adminKey,
  onSignOut,
}: {
  adminKey: string
  onSignOut: () => void
}) {
  const [status, setStatus] = useState<Status>('draft')
  const counts = useQuery(api.review.counts, { adminKey })
  const rows = useQuery(api.review.list, { adminKey, status })
  const decide = useMutation(api.review.decide)
  const bulkDecide = useMutation(api.review.bulkDecide)
  const [bulkBusy, setBulkBusy] = useState(false)

  const [index, setIndex] = useState(0)
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [history, setHistory] = useState<
    Array<{ id: Id<'locations'>; prev: Status }>
  >([])

  const queue = useMemo(
    () => (rows ?? []).filter((r) => !skipped.has(r._id)),
    [rows, skipped],
  )
  const item = queue.at(Math.min(index, Math.max(0, queue.length - 1))) ?? null

  const [pin, setPin] = useState<[number, number] | null>(null)
  const [name, setName] = useState('')
  const [difficulty, setDifficulty] = useState(2)

  useEffect(() => {
    if (!item) return
    setPin([item.lng, item.lat])
    setName(item.buildingName ?? '')
    setDifficulty(item.difficulty ?? 2)
  }, [item?._id])

  const act = async (next: Status) => {
    if (!item || !pin) return
    setHistory((h) => [...h, { id: item._id, prev: item.status }])
    await decide({
      adminKey,
      id: item._id,
      status: next,
      lng: pin[0],
      lat: pin[1],
      // An emptied field clears the name, so the photo scores against its pin.
      buildingName: name.trim(),
      difficulty,
    })
  }

  const triageCounts = useMemo(() => {
    const c = { good: 0, ok: 0, junk: 0 }
    for (const r of rows ?? []) if (r.triage) c[r.triage] += 1
    return c
  }, [rows])

  const bulk = async (triage: 'good' | 'junk', next: Status) => {
    const n = triageCounts[triage]
    const verb = next === 'verified' ? 'Approve' : 'Retire'
    if (!window.confirm(`${verb} all ${n} “${triage}” drafts?`)) return
    setBulkBusy(true)
    try {
      await bulkDecide({ adminKey, triage, status: next })
      setIndex(0)
    } finally {
      setBulkBusy(false)
    }
  }

  const undo = async () => {
    const last = history.at(-1)
    if (!last) return
    setHistory((h) => h.slice(0, -1))
    await decide({ adminKey, id: last.id, status: last.prev })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.key === 'a') void act('verified')
      else if (e.key === 'r') void act('retired')
      else if (e.key === 'd') void act('draft')
      else if (e.key === 's' && item)
        setSkipped((s) => new Set(s).add(item._id))
      else if (e.key === 'z') void undo()
      else if (['1', '2', '3'].includes(e.key)) setDifficulty(Number(e.key))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  if (counts === undefined || rows === undefined) {
    return (
      <main className="text-muted-foreground flex h-dvh items-center justify-center text-sm">
        Loading queue… (wrong key?{' '}
        <button className="underline" onClick={onSignOut}>
          re-enter
        </button>
        )
      </main>
    )
  }

  return (
    <main className="flex h-dvh flex-col">
      <header className="border-border flex items-center justify-between gap-3 border-b px-4 py-2.5">
        <div className="flex items-center gap-1">
          {(['draft', 'verified', 'retired'] as const).map((s) => (
            <button
              key={s}
              onClick={() => {
                setStatus(s)
                setIndex(0)
                setSkipped(new Set())
              }}
              className={`rounded-lg px-3 py-1.5 text-sm font-medium capitalize ${
                status === s
                  ? 'bg-primary text-primary-foreground'
                  : 'hover:bg-muted'
              }`}
            >
              {s} <span className="opacity-60 tabular-nums">{counts[s]}</span>
            </button>
          ))}
        </div>
        {status === 'draft' &&
          (triageCounts.good > 0 || triageCounts.junk > 0) && (
            <div className="flex items-center gap-2">
              <button
                disabled={bulkBusy || triageCounts.good === 0}
                onClick={() => void bulk('good', 'verified')}
                className="rounded-lg bg-emerald-500/90 px-3 py-1.5 text-xs font-bold text-black disabled:opacity-40"
              >
                Approve all Good{' '}
                <span className="tabular-nums">{triageCounts.good}</span>
              </button>
              <button
                disabled={bulkBusy || triageCounts.junk === 0}
                onClick={() => void bulk('junk', 'retired')}
                className="bg-destructive/80 rounded-lg px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
              >
                Retire all Junk{' '}
                <span className="tabular-nums">{triageCounts.junk}</span>
              </button>
            </div>
          )}
        <div className="text-muted-foreground hidden items-center gap-3 text-xs md:flex">
          <span>
            <Kbd>A</Kbd> approve
          </span>
          <span>
            <Kbd>R</Kbd> retire
          </span>
          <span>
            <Kbd>S</Kbd> skip
          </span>
          <span>
            <Kbd>1</Kbd>–<Kbd>3</Kbd> difficulty
          </span>
          <span>
            <Kbd>Z</Kbd> undo
          </span>
        </div>
        <button
          onClick={onSignOut}
          className="text-muted-foreground text-xs underline"
        >
          Sign out
        </button>
      </header>

      {!item ? (
        <div className="text-muted-foreground flex flex-1 items-center justify-center text-sm">
          Nothing left in “{status}”.
        </div>
      ) : (
        <div className="grid min-h-0 flex-1 md:grid-cols-[1.4fr_1fr]">
          <div className="bg-stage relative min-h-0">
            {item.triage && (
              <span
                className={`absolute top-3 left-3 rounded-md px-2 py-0.5 text-xs font-bold uppercase ${
                  {
                    good: 'bg-emerald-500 text-black',
                    ok: 'bg-amber-400 text-black',
                    junk: 'bg-destructive text-white',
                  }[item.triage]
                }`}
              >
                {item.triage}
              </span>
            )}
            <img
              src={item.imageUrl}
              alt=""
              className="h-full w-full object-contain"
            />
          </div>
          <div className="border-border flex min-h-0 flex-col border-l">
            <div className="relative min-h-[260px] flex-1">
              <Map
                key={item._id}
                blank
                theme="dark"
                center={[item.lng, item.lat]}
                zoom={17}
                className="bg-[var(--map-bg)]"
              >
                <CampusLayers />
                {pin && (
                  <MapMarker
                    longitude={pin[0]}
                    latitude={pin[1]}
                    draggable
                    anchor="bottom"
                    onDragEnd={({ lng, lat }) => setPin([lng, lat])}
                  >
                    <MarkerContent>
                      <GuessPin />
                    </MarkerContent>
                  </MapMarker>
                )}
              </Map>
              <p className="pointer-events-none absolute top-2 left-2 rounded bg-black/60 px-2 py-1 text-[11px] text-white/80">
                Drag the pin to where the camera stood
              </p>
            </div>
            <div className="space-y-3 p-4">
              <div>
                <p
                  className="truncate text-sm font-medium"
                  title={item.title ?? ''}
                >
                  {item.title ?? item.sourceId}
                </p>
                <p className="text-muted-foreground text-xs">
                  {item.capturedYear ?? 'year?'} · {item.author} ·{' '}
                  {item.license}
                  {item.creditUrl && (
                    <a
                      href={item.creditUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="ml-1 inline-flex items-center gap-0.5 underline"
                    >
                      source <ExternalLink className="size-3" />
                    </a>
                  )}
                </p>
              </div>
              <label className="block">
                <span className="text-muted-foreground text-xs">
                  Name shown on reveal
                </span>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="border-input bg-background mt-1 w-full rounded-lg border px-3 py-1.5 text-sm"
                />
              </label>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground text-xs">
                  Difficulty
                </span>
                {[1, 2, 3].map((d) => (
                  <button
                    key={d}
                    onClick={() => setDifficulty(d)}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                      difficulty === d
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted'
                    }`}
                  >
                    {d} · {['Landmark', 'Familiar', 'Deep cut'][d - 1]}
                  </button>
                ))}
              </div>
              <div className="grid grid-cols-4 gap-2">
                <button
                  onClick={() => void act('verified')}
                  className="col-span-2 flex h-11 items-center justify-center gap-1.5 rounded-xl bg-emerald-500/90 text-sm font-bold text-black"
                >
                  <Check className="size-4" /> Approve
                </button>
                <button
                  onClick={() => void act('retired')}
                  className="bg-destructive/80 flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-bold text-white"
                >
                  <X className="size-4" /> Retire
                </button>
                <button
                  onClick={() => setSkipped((s) => new Set(s).add(item._id))}
                  className="bg-muted flex h-11 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold"
                >
                  <SkipForward className="size-4" /> Skip
                </button>
              </div>
              <button
                onClick={() => void undo()}
                disabled={history.length === 0}
                className="text-muted-foreground flex items-center gap-1 text-xs disabled:opacity-40"
              >
                <Undo2 className="size-3" /> Undo last decision
              </button>
              <p className="text-muted-foreground text-xs tabular-nums">
                {queue.length} left in this view
              </p>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
