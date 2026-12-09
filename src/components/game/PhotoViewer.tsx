import { Minus, Plus, Scan } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'

const MAX_ZOOM = 4

interface View {
  scale: number
  x: number
  y: number
}

/**
 * The round photo, shown whole (contain) over a blurred copy of itself so
 * letterboxing never looks empty. Scroll / pinch / double-click to zoom, drag
 * to pan: looking closely at details is the core skill of the game.
 */
export function PhotoViewer({
  src,
  onLoaded,
}: {
  src: string
  onLoaded?: () => void
}) {
  const frameRef = useRef<HTMLDivElement>(null)
  const [loaded, setLoaded] = useState(false)
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 })
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ dist: number; scale: number } | null>(null)

  useEffect(() => {
    setLoaded(false)
    setView({ scale: 1, x: 0, y: 0 })
  }, [src])

  const clamp = useCallback((v: View): View => {
    const el = frameRef.current
    const scale = Math.min(MAX_ZOOM, Math.max(1, v.scale))
    if (!el || scale === 1) return { scale: 1, x: 0, y: 0 }
    const maxX = ((scale - 1) * el.clientWidth) / 2
    const maxY = ((scale - 1) * el.clientHeight) / 2
    return {
      scale,
      x: Math.min(maxX, Math.max(-maxX, v.x)),
      y: Math.min(maxY, Math.max(-maxY, v.y)),
    }
  }, [])

  /** Zoom by `factor` keeping the point under (cx, cy) fixed. */
  const zoomAt = useCallback(
    (factor: number, cx?: number, cy?: number) => {
      setView((v) => {
        const el = frameRef.current
        if (!el) return v
        const rect = el.getBoundingClientRect()
        const px =
          (cx ?? rect.left + rect.width / 2) - rect.left - rect.width / 2
        const py =
          (cy ?? rect.top + rect.height / 2) - rect.top - rect.height / 2
        const scale = Math.min(MAX_ZOOM, Math.max(1, v.scale * factor))
        const k = scale / v.scale
        return clamp({ scale, x: px - (px - v.x) * k, y: py - (py - v.y) * k })
      })
    },
    [clamp],
  )

  useEffect(() => {
    const el = frameRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      zoomAt(Math.exp(-e.deltaY * 0.0015), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [zoomAt])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return
      if (e.key === '+' || e.key === '=') zoomAt(1.4)
      else if (e.key === '-' || e.key === '_') zoomAt(1 / 1.4)
      else if (e.key === '0') setView({ scale: 1, x: 0, y: 0 })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [zoomAt])

  const onPointerDown = (e: React.PointerEvent) => {
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()]
      if (a && b) {
        pinchRef.current = {
          dist: Math.hypot(a.x - b.x, a.y - b.y),
          scale: view.scale,
        }
      }
    }
  }

  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId)
    if (!prev) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.current.size === 2 && pinchRef.current) {
      const [a, b] = [...pointers.current.values()]
      if (!a || !b) return
      const dist = Math.hypot(a.x - b.x, a.y - b.y)
      const target = pinchRef.current.scale * (dist / pinchRef.current.dist)
      zoomAt(target / view.scale, (a.x + b.x) / 2, (a.y + b.y) / 2)
      return
    }
    if (view.scale > 1) {
      setView((v) =>
        clamp({
          ...v,
          x: v.x + e.clientX - prev.x,
          y: v.y + e.clientY - prev.y,
        }),
      )
    }
  }

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId)
    if (pointers.current.size < 2) pinchRef.current = null
  }

  const zoomed = view.scale > 1.01

  return (
    <div
      ref={frameRef}
      className="bg-stage relative h-full w-full touch-none overflow-hidden select-none"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={(e) =>
        zoomed
          ? setView({ scale: 1, x: 0, y: 0 })
          : zoomAt(2.2, e.clientX, e.clientY)
      }
      style={{ cursor: zoomed ? 'grab' : 'zoom-in' }}
    >
      {/* Ambient backdrop from the same photo */}
      <img
        src={src}
        alt=""
        aria-hidden
        className={`absolute inset-0 h-full w-full scale-110 object-cover blur-2xl transition-opacity duration-700 ${
          loaded ? 'opacity-45' : 'opacity-0'
        }`}
        draggable={false}
      />
      {!loaded && (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="border-primary/30 border-t-primary size-8 animate-spin rounded-full border-2" />
        </div>
      )}
      <img
        key={src}
        src={src}
        alt="A spot on campus. Where was this taken?"
        onLoad={() => {
          setLoaded(true)
          onLoaded?.()
        }}
        className={`relative h-full w-full object-contain transition-[opacity,transform] duration-500 ease-out will-change-transform ${
          loaded ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          transitionProperty: pointers.current.size ? 'opacity' : undefined,
        }}
        draggable={false}
      />

      <div
        className="absolute top-1/2 left-3 flex -translate-y-1/2 flex-col gap-1 max-md:hidden"
        onPointerDown={(e) => e.stopPropagation()}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <ZoomButton label="Zoom in (+)" onClick={() => zoomAt(1.5)}>
          <Plus className="size-4" />
        </ZoomButton>
        <ZoomButton label="Zoom out (−)" onClick={() => zoomAt(1 / 1.5)}>
          <Minus className="size-4" />
        </ZoomButton>
        {zoomed && (
          <ZoomButton
            label="Reset zoom (0)"
            onClick={() => setView({ scale: 1, x: 0, y: 0 })}
          >
            <Scan className="size-4" />
          </ZoomButton>
        )}
      </div>
    </div>
  )
}

function ZoomButton({
  label,
  onClick,
  children,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      onClick={onClick}
      className="flex size-9 items-center justify-center rounded-lg border border-white/10 bg-black/45 text-white/85 backdrop-blur transition hover:bg-black/65 hover:text-white"
    >
      {children}
    </button>
  )
}
