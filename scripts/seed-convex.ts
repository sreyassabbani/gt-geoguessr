/**
 * Push data/photos/manifest.json into Convex via seed:upsertLocations.
 * Run: bun scripts/seed-convex.ts [--prod]
 *
 * Sent in chunks: `convex run` passes args on the command line, and Windows
 * caps a command line near 32k characters.
 */

import { loadManifest } from './lib/manifest'

const isProd = process.argv.includes('--prod')
const rows = [...(await loadManifest()).values()]
const CHUNK = 40

for (let i = 0; i < rows.length; i += CHUNK) {
  const locations = rows.slice(i, i + CHUNK)
  const args = ['convex', 'run']
  if (isProd) args.push('--prod')
  args.push('seed:upsertLocations', JSON.stringify({ locations }))
  // Node runs the CLI directly: `bun x` panics on very long arguments on Windows.
  const proc = Bun.spawnSync(['node', 'node_modules/convex/bin/main.js', ...args.slice(1)], {
    stdout: 'pipe',
    stderr: 'inherit',
  })
  if (proc.exitCode !== 0) process.exit(proc.exitCode ?? 1)
  console.log(`rows ${i + 1}-${i + locations.length}: ${proc.stdout.toString().trim()}`)
}
