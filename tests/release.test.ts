import { describe, expect, test } from 'bun:test'
import {
  bumpSemver,
  formatChangelog,
  isVersionStrictlyGreater,
  validateReleaseManifest,
} from '../scripts/lib/release'

describe('release helpers', () => {
  test('bumpSemver increments patch, minor, and major versions', () => {
    expect(bumpSemver('0.1.0', 'patch')).toBe('0.1.1')
    expect(bumpSemver('0.1.5', 'minor')).toBe('0.2.0')
    expect(bumpSemver('1.4.2', 'major')).toBe('2.0.0')
  })

  test('isVersionStrictlyGreater compares semver numerically', () => {
    expect(isVersionStrictlyGreater('0.1.10', '0.1.2')).toBe(true)
    expect(isVersionStrictlyGreater('0.2.0', '0.1.9')).toBe(true)
    expect(isVersionStrictlyGreater('0.1.0', '0.1.0')).toBe(false)
  })

  test('validateReleaseManifest enforces prepending one increasing version', () => {
    const prev = {
      releases: [{ version: '0.1.0', date: '2026-12-09', notes: ['Init'] }],
    }
    const next = {
      releases: [
        { version: '0.1.1', date: '2026-12-10', notes: ['Fix'] },
        ...prev.releases,
      ],
    }
    expect(validateReleaseManifest(next, prev)).toBe('0.1.1')
    expect(() => validateReleaseManifest(prev, prev)).toThrow()
  })

  test('formatChangelog renders markdown sections', () => {
    const md = formatChangelog({
      releases: [
        { version: '0.1.0', date: '2026-12-09', notes: ['Initial release'] },
      ],
    })
    expect(md).toContain('## v0.1.0 (2026-12-09)')
    expect(md).toContain('- Initial release')
  })
})
