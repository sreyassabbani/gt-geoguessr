export const SHARE_URL = 'https://gt-geoguessr.vercel.app/'

/** One emoji per daily round, colored by that round's base points. */
export function scoreSquares(points: Array<number>): string {
  return points
    .map((pts) => {
      if (pts >= 4000) return '🟩'
      if (pts >= 2500) return '🟨'
      if (pts >= 1000) return '🟧'
      return '🟥'
    })
    .join('')
}

/**
 * The text placed on the clipboard after a completed daily round. The link is
 * always the production URL so shares made from a preview deployment still
 * point players at the real game.
 */
export function buildShareText({
  date,
  totalScore,
  roundPoints,
}: {
  date: string
  totalScore: number
  roundPoints: Array<number>
}): string {
  const maxScore = roundPoints.length * 5000
  return `Campus Guess · ${date} · ${totalScore.toLocaleString()}/${maxScore.toLocaleString()}\n${scoreSquares(roundPoints)}\n${SHARE_URL}`
}
