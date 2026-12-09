/**
 * Ingest curated Wikimedia Commons campus photos from `data/raw/photos/commons_gt.json`,
 * strip all metadata, resize/auto-orient to WebP in `public/photos/<random>.webp`,
 * and emit `data/raw/photos/seed-manifest.json` (gitignored) for seeding Convex.
 *
 * Run: `devenv shell -- bun scripts/ingest-commons.ts`
 */

import { existsSync } from 'node:fs'
import { mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'

interface CommonsRecord {
  pageid: number
  title: string
  lat: number
  lon: number
  license: string
  author: string | null
  url: string
  image_url: string
}

interface SeedSpec {
  pageid: number
  buildingName?: string
  difficulty?: number
}

const CURATED: Array<SeedSpec> = [
  {
    pageid: 203483272,
    buildingName: 'Eighth Street West Apartments',
    difficulty: 2,
  },
  {
    pageid: 203483275,
    buildingName: 'Eighth Street South Apartments',
    difficulty: 2,
  },
  { pageid: 203483276, buildingName: 'Peterson Hall', difficulty: 2 },
  {
    pageid: 203483277,
    buildingName: 'West Village Dining Commons',
    difficulty: 1,
  },
  { pageid: 106948840, buildingName: 'The Kendeda Building', difficulty: 1 },
  { pageid: 82901714, buildingName: 'Howey Physics Building', difficulty: 1 },
  {
    pageid: 83847571,
    buildingName: 'Robert H. Ferst Center for the Arts',
    difficulty: 1,
  },
  {
    pageid: 157906556,
    buildingName: 'Krone Engineered Biosystems Building',
    difficulty: 2,
  },
  {
    pageid: 2797958,
    buildingName: 'Klaus Advanced Computing Building',
    difficulty: 1,
  },
  {
    pageid: 179663047,
    buildingName: 'Clough Undergraduate Learning Commons',
    difficulty: 1,
  },
  { pageid: 52900882, buildingName: 'Kessler Campanile', difficulty: 1 },
  { pageid: 149208752, buildingName: 'Tech Tower', difficulty: 1 },
  {
    pageid: 108719449,
    buildingName: 'John Saylor Coon Building',
    difficulty: 2,
  },
  {
    pageid: 50258193,
    buildingName: 'Guggenheim Aerospace Building',
    difficulty: 2,
  },
  {
    pageid: 50258358,
    buildingName: 'Old Civil Engineering Building',
    difficulty: 2,
  },
  { pageid: 50259548, buildingName: 'Chi Phi Fraternity', difficulty: 2 },
  { pageid: 52900745, buildingName: 'Alpha Delta Chi', difficulty: 2 },
  {
    pageid: 56924096,
    buildingName: 'Crum & Forster Building (Tech Square)',
    difficulty: 2,
  },
  { pageid: 52900853, buildingName: 'Architecture Building', difficulty: 2 },
  {
    pageid: 52900964,
    buildingName: 'Skiles Classroom Building',
    difficulty: 1,
  },
  { pageid: 52900867, buildingName: 'Van Leer Building', difficulty: 2 },
  { pageid: 52902170, buildingName: 'Historic Core Walkway', difficulty: 3 },
]

const USER_AGENT =
  'gt-geoguessr-seed/0.1 (https://github.com/sreyassabbani/gt-geoguessr)'

const commons: Array<CommonsRecord> = await Bun.file(
  'data/raw/photos/commons_gt.json',
).json()
const byId = new Map(commons.map((c) => [c.pageid, c]))

const photosDir = 'public/photos'
const tmpDir = 'data/raw/photos/.tmp-download'
await rm(photosDir, { recursive: true, force: true })
await mkdir(photosDir, { recursive: true })
await mkdir(tmpDir, { recursive: true })

const manifest: Array<{
  lat: number
  lng: number
  kind: 'still'
  buildingName?: string
  imageKey: string
  source: 'commons'
  author: string
  license: string
  creditUrl: string
  difficulty?: number
  status: 'verified'
  commonsPageId: number
}> = []

for (const spec of CURATED) {
  const row = byId.get(spec.pageid)
  if (!row) {
    console.warn(`Skipping missing pageid ${spec.pageid}`)
    continue
  }

  const fileName = row.title.replace(/^File:/, '')
  const rawPath = join(tmpDir, `${spec.pageid}.jpg`)
  if (!existsSync(rawPath) || Bun.file(rawPath).size === 0) {
    // Use Wikimedia Special:FilePath?width=1600 to avoid pulling massive 10k originals while staying fast.
    const downloadUrl = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(fileName)}?width=1600`

    const res = await fetch(downloadUrl, {
      headers: { 'User-Agent': USER_AGENT },
      redirect: 'follow',
    })
    if (!res.ok) {
      console.warn(`Failed ${spec.pageid} (${fileName}): HTTP ${res.status}`)
      continue
    }

    const bytes = await res.arrayBuffer()
    await Bun.write(rawPath, bytes)
    // Polite pause between Wikimedia requests
    await Bun.sleep(250)
  }

  // Random opaque filename so DOM/network URLs never leak building or file names.
  const idBytes = crypto.getRandomValues(new Uint8Array(8))
  const imageKey = `${Array.from(idBytes, (b) => b.toString(16).padStart(2, '0')).join('')}.webp`
  const pngPath = join(tmpDir, `${spec.pageid}.png`)
  const outPath = join(photosDir, imageKey)

  const sipsProc = Bun.spawnSync(
    ['sips', '-Z', '1600', '-s', 'format', 'png', rawPath, '--out', pngPath],
    { stdout: 'pipe', stderr: 'pipe' },
  )
  if (sipsProc.exitCode !== 0) {
    console.warn(
      `sips failed for ${spec.pageid}: ${sipsProc.stderr.toString().trim()}`,
    )
    continue
  }

  const webpProc = Bun.spawnSync(
    [
      'cwebp',
      '-quiet',
      '-q',
      '82',
      '-metadata',
      'none',
      pngPath,
      '-o',
      outPath,
    ],
    { stdout: 'pipe', stderr: 'pipe' },
  )
  if (webpProc.exitCode !== 0) {
    console.warn(
      `cwebp failed for ${spec.pageid}: ${webpProc.stderr.toString().trim()}`,
    )
    continue
  }

  const outSize = Bun.file(outPath).size
  manifest.push({
    lat: row.lat,
    lng: row.lon,
    kind: 'still',
    ...(spec.buildingName !== undefined
      ? { buildingName: spec.buildingName }
      : {}),
    imageKey,
    source: 'commons',
    author: row.author ?? 'Wikimedia Commons contributor',
    license: row.license,
    creditUrl: row.url,
    ...(spec.difficulty !== undefined ? { difficulty: spec.difficulty } : {}),
    status: 'verified',
    commonsPageId: spec.pageid,
  })
  console.log(
    `✓ ${spec.pageid} -> ${imageKey} (${Math.round(outSize / 1024)} KB) — ${spec.buildingName ?? fileName}`,
  )
}

await rm(tmpDir, { recursive: true, force: true })
await Bun.write(
  'data/raw/photos/seed-manifest.json',
  JSON.stringify(manifest, null, 2) + '\n',
)
console.log(`\nWrote ${manifest.length} photos to ${photosDir}/`)
