// A camera viewfinder framing a map pin: "here's a photo, where was it taken?"
// Gold tile so it holds up as a favicon and app icon (public/favicon.svg).
const FRAME =
  'M7 12V8.5A1.5 1.5 0 0 1 8.5 7H12M20 7h3.5A1.5 1.5 0 0 1 25 8.5V12M25 20v3.5a1.5 1.5 0 0 1-1.5 1.5H20M12 25H8.5A1.5 1.5 0 0 1 7 23.5V20'
const PIN = 'M16 22.5s5.2-5 5.2-8.9a5.2 5.2 0 1 0-10.4 0c0 3.9 5.2 8.9 5.2 8.9Z'

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      aria-hidden
      className="shrink-0"
    >
      <rect width="32" height="32" rx="8" fill="var(--primary)" />
      <path
        d={FRAME}
        fill="none"
        stroke="var(--background)"
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <path d={PIN} fill="var(--background)" />
      <circle cx="16" cy="13.6" r="1.9" fill="var(--primary)" />
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark size={26} />
      <span className="text-[15px] leading-none font-semibold">
        Campus Guess
      </span>
    </span>
  )
}
