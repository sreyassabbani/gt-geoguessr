import { describe, expect, test } from 'bun:test'
import { distanceM, floorBonus, pointsForDistance } from '../convex/lib/scoring'

describe('pointsForDistance', () => {
  test.each([
    [0, 5000],
    [15, 5000],
    [25, 5000],
    [50, 4697],
    [100, 4145],
    [250, 2849],
    [500, 1525],
    [1000, 437],
    [2000, 36],
  ])('%d m -> %d points', (d, expected) => {
    expect(pointsForDistance(d)).toBe(expected)
  })
})

describe('distanceM', () => {
  test('is zero for the same point', () => {
    expect(distanceM([-84.3963, 33.7756], [-84.3963, 33.7756])).toBe(0)
  })

  test('one thousandth of a degree of latitude is about 111 m', () => {
    expect(distanceM([-84.3963, 33.7756], [-84.3963, 33.7766])).toBeCloseTo(
      111.2,
      0,
    )
  })
})

describe('floorBonus', () => {
  test('only pays out for the exact floor of an indoor location', () => {
    expect(floorBonus(2, 2)).toBe(500)
    expect(floorBonus(2, 3)).toBe(0)
    expect(floorBonus(undefined, 1)).toBe(0)
  })
})
