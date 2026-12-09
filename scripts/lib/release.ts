export type BumpKind = 'major' | 'minor' | 'patch'

export interface ReleaseEntry {
  version: string
  date: string
  notes: Array<string>
}

export interface ReleasesManifest {
  releases: Array<ReleaseEntry>
}

const SEMVER_RE = /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/

export function parseSemver(version: string): [number, number, number] {
  const match = SEMVER_RE.exec(version)
  if (!match) {
    throw new Error(`Invalid semver version: "${version}"`)
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

export function bumpSemver(current: string, bump: BumpKind): string {
  const [major, minor, patch] = parseSemver(current)
  if (bump === 'major') return `${major + 1}.0.0`
  if (bump === 'minor') return `${major}.${minor + 1}.0`
  return `${major}.${minor}.${patch + 1}`
}

export function isVersionStrictlyGreater(next: string, prev: string): boolean {
  const a = parseSemver(next)
  const b = parseSemver(prev)
  for (let i = 0; i < 3; i += 1) {
    const ai = a.at(i) ?? 0
    const bi = b.at(i) ?? 0
    if (ai !== bi) return ai > bi
  }
  return false
}

export function formatChangelog(manifest: ReleasesManifest): string {
  const sections = manifest.releases.map((r) => {
    const bullets =
      r.notes.length > 0
        ? r.notes.map((n) => `- ${n}`).join('\n')
        : '- Maintenance release'
    return `## v${r.version} (${r.date})\n\n${bullets}`
  })
  return `# Changelog\n\n${sections.join('\n\n')}\n`
}

export function validateReleaseManifest(
  current: ReleasesManifest,
  previous: ReleasesManifest,
): string {
  const latest = current.releases.at(0)
  const prevLatest = previous.releases.at(0)
  if (!latest) {
    throw new Error('Release manifest must contain at least one release.')
  }
  parseSemver(latest.version)
  if (
    JSON.stringify({ ...current, releases: current.releases.slice(1) }) !==
    JSON.stringify(previous)
  ) {
    throw new Error(
      'A release must prepend exactly one entry and preserve existing releases.',
    )
  }
  if (
    prevLatest &&
    !isVersionStrictlyGreater(latest.version, prevLatest.version)
  ) {
    throw new Error(
      `Release version ${latest.version} must be greater than ${prevLatest.version}.`,
    )
  }
  return latest.version
}
