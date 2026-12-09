/**
 * Audits answer pins against OSM. For every photo with a building name, finds
 * that building's footprint and reports how far the camera pin is from it.
 *
 *   bun scripts/check-locations.ts          # audit data/photos/manifest.json
 *   bun scripts/check-locations.ts --fix    # also rewrite buildingOsmId by name
 *
 * The seeder attaches the matched footprint, so a building photo is scored
 * against the building itself. Rows over FAR_M from their building are
 * printed for a human to check in /review.
 */
import { loadCampus } from './lib/geo'
import { loadManifest, saveManifest } from './lib/manifest'

const FAR_M = 120
const fix = process.argv.includes('--fix')
const manifest = await loadManifest()
const campus = await loadCampus()

let matched = 0
let changed = 0
const report: Array<[string, string]> = []
for (const row of manifest.values()) {
  if (!row.buildingName) continue
  const b = campus.buildingByName(row.buildingName)
  if (!b) {
    report.push([row.status, `  no OSM match   ${row.buildingName}`])
    continue
  }
  matched += 1
  const d = campus.distanceTo([row.lng, row.lat], b)
  if (b.osmId !== row.buildingOsmId) {
    report.push([
      row.status,
      `  osm id ${row.buildingOsmId ?? '-'} → ${b.osmId}  ${row.buildingName}`,
    ])
    if (fix) {
      if (b.osmId !== undefined) row.buildingOsmId = b.osmId
      else delete row.buildingOsmId
      changed += 1
    }
  }
  if (d > FAR_M) {
    report.push([
      row.status,
      `  ${Math.round(d)} m from building  ${row.buildingName} | ${row.title}`,
    ])
  }
}
for (const [status, line] of report.sort()) console.log(status.padEnd(9), line)
console.log(`\n${matched} of ${manifest.size} rows matched an OSM building.`)
if (fix) {
  await saveManifest(manifest)
  console.log(`Rewrote ${changed} building ids.`)
}
