/**
 * Tiny synthesized sound effects (no audio files). Every sound is triggered by
 * a player action, so browsers allow the AudioContext to start.
 */

let ctx: AudioContext | null = null
let muted = false

export function setMuted(value: boolean) {
  muted = value
}

function audio(): AudioContext | null {
  if (muted || typeof window === 'undefined') return null
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

function tone(
  freq: number,
  {
    at = 0,
    dur = 0.12,
    type = 'sine',
    gain = 0.08,
    slideTo,
  }: {
    at?: number
    dur?: number
    type?: OscillatorType
    gain?: number
    slideTo?: number
  } = {},
) {
  const a = audio()
  if (!a) return
  const t0 = a.currentTime + at
  const osc = a.createOscillator()
  const g = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, t0)
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur)
  g.gain.setValueAtTime(0, t0)
  g.gain.linearRampToValueAtTime(gain, t0 + 0.008)
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
  osc.connect(g).connect(a.destination)
  osc.start(t0)
  osc.stop(t0 + dur + 0.02)
}

export const sfx = {
  pin() {
    tone(520, { dur: 0.09, type: 'triangle', slideTo: 340, gain: 0.07 })
  },
  submit() {
    tone(300, { dur: 0.25, type: 'sine', slideTo: 620, gain: 0.05 })
  },
  /** Plays once the reveal settles; pitch rises with the score. */
  result(points: number) {
    if (points >= 4900) {
      ;[660, 830, 990, 1320].forEach((f, i) =>
        tone(f, { at: i * 0.08, dur: 0.3, type: 'triangle', gain: 0.07 }),
      )
    } else if (points >= 2500) {
      tone(520, { dur: 0.18, type: 'triangle' })
      tone(780, { at: 0.1, dur: 0.25, type: 'triangle' })
    } else {
      tone(330, { dur: 0.22, type: 'sine', slideTo: 220, gain: 0.06 })
    }
  },
  tick() {
    tone(1400, { dur: 0.025, type: 'square', gain: 0.012 })
  },
  finish() {
    ;[523, 659, 784, 1047].forEach((f, i) =>
      tone(f, { at: i * 0.11, dur: 0.4, type: 'triangle', gain: 0.06 }),
    )
  },
}
