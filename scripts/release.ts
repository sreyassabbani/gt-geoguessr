#!/usr/bin/env bun
import { execFileSync } from 'node:child_process'
import { bumpSemver, formatChangelog } from './lib/release'
import type { BumpKind, ReleasesManifest } from './lib/release'

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const bump: BumpKind = args.includes('--major')
  ? 'major'
  : args.includes('--minor')
    ? 'minor'
    : 'patch'

function git(...gitArgs: Array<string>): string {
  return execFileSync('git', gitArgs, { encoding: 'utf8' }).trim()
}

function fail(message: string): never {
  console.error(`release: ${message}`)
  process.exit(1)
}

if (git('branch', '--show-current') !== 'main') {
  fail('run from the main branch')
}
if (!dryRun && git('status', '--porcelain')) {
  fail('refusing to run with uncommitted changes')
}
if (!dryRun) {
  execFileSync('git', ['fetch', 'origin', 'main', '--tags'], {
    stdio: 'inherit',
  })
}

const local = git('rev-parse', 'main')
const remote = dryRun
  ? git('ls-remote', 'origin', 'refs/heads/main').split(/\s+/)[0]
  : git('rev-parse', 'origin/main')

if (!remote) fail('could not resolve origin/main')
if (local !== remote) {
  fail(
    `local main (${local.slice(0, 7)}) is out of sync with origin/main (${remote.slice(0, 7)})`,
  )
}

const manifest = (await Bun.file('releases.json').json()) as ReleasesManifest
const prevVersion = manifest.releases.at(0)?.version ?? '0.0.0'
const nextVersion = bumpSemver(prevVersion, bump)
const tag = `v${nextVersion}`

const existingTag = execFileSync('git', ['tag', '--list', tag], {
  encoding: 'utf8',
}).trim()
if (existingTag === tag) {
  fail(`${tag} already exists`)
}

let range = 'HEAD'
try {
  const prevTag = execFileSync(
    'git',
    ['describe', '--tags', '--abbrev=0', '--match', 'v*'],
    { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] },
  ).trim()
  range = `${prevTag}..HEAD`
} catch {
  // No previous release tag yet; include commits from HEAD.
}

const notes = git('log', range, '--no-merges', '--format=%s')
  .split('\n')
  .map((line) => line.trim())
  .filter((line) => line.length > 0 && !line.startsWith('release: '))

const today = new Date().toISOString().slice(0, 10)
const nextManifest: ReleasesManifest = {
  releases: [
    {
      version: nextVersion,
      date: today,
      notes: notes.length > 0 ? notes : ['Maintenance release'],
    },
    ...manifest.releases,
  ],
}

if (dryRun) {
  console.log(`release: dry run for ${tag} (${today})`)
  for (const note of nextManifest.releases[0]?.notes ?? []) {
    console.log(`  - ${note}`)
  }
  process.exit(0)
}

const pkg = (await Bun.file('package.json').json()) as Record<string, unknown>
pkg['version'] = nextVersion

await Bun.write('releases.json', `${JSON.stringify(nextManifest, null, 2)}\n`)
await Bun.write('package.json', `${JSON.stringify(pkg, null, 2)}\n`)
await Bun.write('CHANGELOG.md', formatChangelog(nextManifest))

execFileSync('git', ['add', 'releases.json', 'package.json', 'CHANGELOG.md'], {
  stdio: 'inherit',
})
execFileSync(
  'git',
  ['commit', '-m', `release: ${tag}`, '-m', `Release-Base: ${local}`],
  { stdio: 'inherit' },
)
execFileSync('git', ['push', 'origin', 'HEAD:refs/heads/main'], {
  stdio: 'inherit',
})

console.log(
  `\nPublished release commit for ${tag} to main. GitHub Actions will tag and deploy it.`,
)
