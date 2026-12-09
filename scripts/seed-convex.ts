/**
 * Push `data/raw/photos/seed-manifest.json` into Convex via `seed:upsertLocations`.
 * Run: `devenv shell -- bun scripts/seed-convex.ts [--prod]`
 */

export {}

const isProd = process.argv.includes('--prod')

interface ManifestEntry {
  lat: number
  lng: number
  kind: 'still' | 'pano'
  buildingName?: string
  imageKey: string
  source: 'own' | 'mapillary' | 'commons' | 'submission'
  author: string
  license: string
  creditUrl?: string
  difficulty?: number
  status: 'draft' | 'verified' | 'retired'
}

const raw: Array<ManifestEntry> = await Bun.file(
  'data/raw/photos/seed-manifest.json',
).json()

const locations = raw.map((r) => ({
  lat: r.lat,
  lng: r.lng,
  kind: r.kind,
  buildingName: r.buildingName,
  imageKey: r.imageKey,
  source: r.source,
  author: r.author,
  license: r.license,
  creditUrl: r.creditUrl,
  difficulty: r.difficulty,
  status: r.status,
}))

const args = ['convex', 'run']
if (isProd) args.push('--prod')
args.push(
  'seed:upsertLocations',
  JSON.stringify({ replaceExisting: true, locations }),
)

const proc = Bun.spawnSync(['bunx', '--bun', ...args], {
  stdout: 'inherit',
  stderr: 'inherit',
})
process.exit(proc.exitCode)
