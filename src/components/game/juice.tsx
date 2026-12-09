import { motion, useReducedMotion } from 'motion/react'
import { Children, useEffect, useRef, useState } from 'react'
import { spring } from '~/lib/springs'
import { sfx } from '~/game/sfx'

/**
 * Animates from the last shown value to `value` (ease-out). A score climbing
 * into place is information (how much you earned), so it is the one number
 * that moves. Ticks softly as it climbs when `ticks` is set.
 */
export function CountUp({
  value,
  duration = 600,
  delay = 0,
  ticks = false,
  className,
}: {
  value: number
  duration?: number
  delay?: number
  ticks?: boolean
  className?: string
}) {
  const [shown, setShown] = useState(value)
  const fromRef = useRef(value)
  const reduce = useReducedMotion()

  useEffect(() => {
    const from = fromRef.current
    if (from === value || reduce) {
      fromRef.current = value
      setShown(value)
      return
    }
    let raf = 0
    let lastTick = 0
    const start = performance.now() + delay
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      const eased = 1 - Math.pow(1 - t, 3)
      setShown(Math.round(from + (value - from) * eased))
      if (ticks && t > 0 && t < 1 && now - lastTick > 60) {
        lastTick = now
        sfx.tick()
      }
      if (t < 1) raf = requestAnimationFrame(step)
      else fromRef.current = value
    }
    raf = requestAnimationFrame(step)
    return () => {
      cancelAnimationFrame(raf)
      fromRef.current = value
    }
  }, [value, duration, delay, ticks, reduce])

  return <span className={className}>{shown.toLocaleString()}</span>
}

/**
 * Fluid Functionalism page reveal. `landing` (read once): children rise 8px
 * from 0.98, 60ms apart, on spring.slow. `product` (app screens): fade only.
 * The stagger is capped at the 4th step so long groups don't trickle in.
 */
export function Reveal({
  variant = 'product',
  className,
  children,
}: {
  variant?: 'landing' | 'product'
  className?: string
  children: React.ReactNode
}) {
  const landing = variant === 'landing'
  return (
    <div className={className}>
      {Children.toArray(children).map((child, i) => (
        <motion.div
          key={i}
          initial={landing ? { opacity: 0, y: 8, scale: 0.98 } : { opacity: 0 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{
            ...(landing ? spring.slow : spring.moderate),
            delay: Math.min(i, 3) * (landing ? 0.06 : 0.04),
          }}
        >
          {child}
        </motion.div>
      ))}
    </div>
  )
}

/** Keyboard shortcut hint. */
export function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="inline-flex h-5 min-w-5 items-center justify-center rounded border border-current/20 px-1 font-sans text-[11px] font-medium opacity-70">
      {children}
    </kbd>
  )
}

/** Five thin bars, one per round, coloured by result. Replaces emoji squares in the UI. */
export function RoundBars({
  colors,
  active,
  className = '',
}: {
  colors: Array<string | null>
  active?: number
  className?: string
}) {
  return (
    <div className={`flex gap-1 ${className}`}>
      {colors.map((c, i) => (
        <span
          key={i}
          className={`h-1 flex-1 rounded-full transition-colors duration-200 ${
            c ? '' : i === active ? 'bg-foreground/70' : 'bg-foreground/15'
          }`}
          style={c ? { background: c } : undefined}
        />
      ))}
    </div>
  )
}
