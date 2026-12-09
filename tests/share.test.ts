import { describe, expect, test } from 'bun:test'
import { SHARE_URL, buildShareText, scoreSquares } from '../src/lib/share'

describe('scoreSquares', () => {
  test('renders one emoji per round at the right threshold', () => {
    expect(scoreSquares([5000, 4000, 2500, 1000, 0])).toBe('🟩🟩🟨🟧🟥')
  })
})

describe('buildShareText', () => {
  const text = buildShareText({
    date: '2026-12-08',
    totalScore: 3887,
    roundPoints: [87, 668, 1173, 1464, 495],
  })

  test('keeps the date, score, five emoji and one canonical link', () => {
    expect(text).toBe(
      'Campus Guess · 2026-12-08 · 3,887/25,000\n🟥🟥🟧🟧🟥\nhttps://gt-geoguessr.vercel.app/',
    )
    expect(text.match(/https:\/\/gt-geoguessr\.vercel\.app\//g)).toHaveLength(1)
    expect(
      [...text].filter((ch) => /\p{Emoji_Presentation}/u.test(ch)),
    ).toHaveLength(5)
  })

  test('does not derive the link from the page origin', () => {
    expect(text).toContain(SHARE_URL)
    expect(text).not.toContain('localhost')
  })
})
