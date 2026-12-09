#!/usr/bin/env bun
import { execFileSync } from 'node:child_process'
import { validateReleaseManifest } from './lib/release'
import type { ReleasesManifest } from './lib/release'

function git(...args: Array<string>): string {
  return execFileSync('git', args, { encoding: 'utf8' }).trim()
}

function requireRelease(
  condition: unknown,
  message: string,
): asserts condition {
  if (!condition) {
    throw new Error(message)
  }
}

const sha = process.argv[2] ?? ''
requireRelease(
  /^[0-9a-f]{40}$/.test(sha),
  'A full release commit SHA is required.',
)
requireRelease(
  git('rev-parse', 'HEAD') === sha,
  'Checkout does not match the release commit.',
)
execFileSync('git', ['merge-base', '--is-ancestor', sha, 'origin/main'])

const parents = git('show', '-s', '--format=%P', sha).split(' ').filter(Boolean)
const parent = parents.at(0)
requireRelease(
  parents.length === 1 && parent !== undefined,
  'A release must be a single-parent commit.',
)

const base = git(
  'show',
  '-s',
  '--format=%(trailers:key=Release-Base,valueonly)',
  sha,
)
requireRelease(base === parent, "Release-Base must match the commit's parent.")

const current = JSON.parse(
  git('show', `${sha}:releases.json`),
) as ReleasesManifest
const previous = JSON.parse(
  git('show', `${parent}:releases.json`),
) as ReleasesManifest
const version = validateReleaseManifest(current, previous)
const tag = `v${version}`

requireRelease(
  git('show', '-s', '--format=%s', sha) === `release: ${tag}`,
  'Release commit subject must match the version.',
)

const allowed = new Set(['releases.json', 'package.json', 'CHANGELOG.md'])
const changed = git('diff-tree', '--no-commit-id', '--name-only', '-r', sha)
  .split('\n')
  .filter(Boolean)
requireRelease(
  changed.includes('releases.json') && changed.every((f) => allowed.has(f)),
  'A release commit may only change releases.json, package.json, and CHANGELOG.md.',
)

process.stdout.write(`${tag}\n`)
