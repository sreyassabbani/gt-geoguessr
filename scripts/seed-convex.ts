/**
 * Push data/photos/manifest.json into Convex via seed:upsertLocations.
 * Run: bun scripts/seed-convex.ts [--prod]
 *
 * Each photo with a building name gets that building's OSM footprint, so a
 * building photo is scored against the building, not the camera position.
 *
 * Sent in size-capped chunks: `convex run` passes args on the command line,
 * and Windows caps a command line near 32k characters.
 */

import { loadCampus } from './lib/geo'
import { loadManifest } from './lib/manifest'

const isProd = process.argv.includes('--prod')
const MAX_CHARS = 24_000
// A footprint further than this from the camera is a bad name match.
const MAX_FOOTPRINT_M = 150

const campus = await loadCampus()
const round6 = (n: number) => Math.round(n * 1e6) / 1e6

const rows = [...(await loadManifest()).values()].map((row) => {
  const b = row.buildingName ? campus.buildingByName(row.buildingName) : null
  if (!b || campus.distanceTo([row.lng, row.lat], b) > MAX_FOOTPRINT_M)
    return row
  return {
    ...row,
    buildingOsmId: b.osmId,
    footprint: b.polys.map((poly) =>
      (poly[0] ?? []).map(([lng, lat]) => [round6(lng), round6(lat)]),
    ),
  }
})

const chunks: Array<typeof rows> = [[]]
for (const row of rows) {
  let cur = chunks[chunks.length - 1]
  if (!cur) {
    cur = []
    chunks.push(cur)
  }
  if (cur.length > 0 && JSON.stringify([...cur, row]).length > MAX_CHARS) {
    chunks.push([row])
  } else cur.push(row)
}

let done = 0
for (const locations of chunks) {
  const args = ['run']
  if (isProd) args.push('--prod')
  args.push('seed:upsertLocations', JSON.stringify({ locations }))
  // Node runs the CLI directly: `bun x` panics on very long arguments on Windows.
  const proc = Bun.spawnSync(
    ['node', 'node_modules/convex/bin/main.js', ...args],
    {
      stdout: 'pipe',
      stderr: 'inherit',
    },
  )
  if (proc.exitCode !== 0) process.exit(proc.exitCode ?? 1)
  console.log(
    `rows ${done + 1}-${done + locations.length}: ${proc.stdout.toString().trim()}`,
  )
  done += locations.length
}
console.log(
  `${rows.filter((r) => 'footprint' in r).length} of ${rows.length} rows scored against a building footprint.`,
)
