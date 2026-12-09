// The campus boundary from data/osm/campus_boundary.geojson, simplified
// (Douglas–Peucker, 0.7 px) and drawn in a 64 × 59 box. A pin sits where the
// historic core is, so the mark reads "a place on this campus".
const CAMPUS_PATH =
  'M51.1 27.5L52.1 27.5L53.1 32.2L59.9 32.3L60 24.2L51.6 23.5L51.8 25.4L49.1 25.3L47.9 11.4L39.5 11.2L39.5 7.1L35.8 5.9L35.8 4L32.8 4.8L32.7 11.2L16.8 11.2L16.8 9.6L13.9 9.6L13 8.6L13.2 11.2L4.4 11.2L4.8 23L7.6 27.3L5.6 30.2L9.2 35.9L20.3 41.7L23 40.3L23.7 38.4L32.1 40.1L35.8 44.9L37.6 44.9L37.4 47L47.1 47.2L47.6 54.9L50.7 54.9L50.8 34.8L49.4 27.4Z'

export function LogoMark({ size = 28 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={(size * 59) / 64}
      viewBox="0 0 64 59"
      aria-hidden
      className="shrink-0"
    >
      <path
        d={CAMPUS_PATH}
        fill="var(--primary)"
        fillOpacity={0.14}
        stroke="var(--primary)"
        strokeWidth={3}
        strokeLinejoin="round"
      />
      {/* pin */}
      <path
        d="M36 33.5c0 0 7-7.2 7-12.2a7 7 0 1 0-14 0c0 5 7 12.2 7 12.2Z"
        fill="var(--primary)"
      />
      <circle cx="36" cy="21.3" r="2.6" fill="var(--background)" />
    </svg>
  )
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[15px] leading-none font-semibold">
        Campus Guess
      </span>
    </span>
  )
}
