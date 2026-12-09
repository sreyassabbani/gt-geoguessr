/**
 * Harvest on-foot Mapillary photos of campus into public/photos/ and
 * data/photos/manifest.json as `draft` rows for the /review queue.
 *
 *   MAPILLARY_CLIENT_TOKEN=MLY|... bun scripts/harvest-mapillary.ts [--limit 400] [--dry-run]
 *     [--since 2019] [--max-speed 3] [--spacing 30]
 *
 * A client token is free: mapillary.com/dashboard/developers -> Register app.
 *
 * Mapillary's image search endpoint has returned nothing for this area, so
 * candidates come from the public coverage vector tiles (z14 `image` layer),
 * then each pick is looked up by id for its thumbnail and refined position.
 *
 * Filters, in order:
 *   - not a 360° pano, captured 2019 or later, inside the campus outline
 *   - on foot: the sequence's median speed is under 3 m/s (drops car/bike
 *     dashcam runs along the Connector and North Ave)
 *   - spread out: at most one photo per ~30 m cell, preferring photos that
 *     face a named building within 60 m (better rounds, and the building
 *     becomes the answer footprint)
 *
 * Images are CC BY-SA 4.0; each row credits the uploader and links the image.
 */

import { mkdir } from 'node:fs/promises'
import { VectorTile } from '@mapbox/vector-tile'
import Pbf from 'pbf'
import sharp from 'sharp'
import { loadCampus, metres } from './lib/geo'
import { loadManifest, randomImageKey, saveManifest } from './lib/manifest'
import type { LngLat } from './lib/geo'
import type { ManifestEntry } from './lib/manifest'

const TOKEN =
  process.env['MAPILLARY_CLIENT_TOKEN'] ?? process.env['MAPILLARY_TOKEN']
if (!TOKEN) {
  console.error(
    'Set MAPILLARY_CLIENT_TOKEN in .env.local (free client token from mapillary.com/dashboard/developers).',
  )
  process.exit(1)
}
const DRY_RUN = process.argv.includes('--dry-run')
const limitArg = process.argv.indexOf('--limit')
const LIMIT = limitArg > 0 ? Number(process.argv[limitArg + 1]) : 400
const BOX = { s: 33.7655, w: -84.4125, n: 33.7865, e: -84.3805 }
const Z = 14
function numArg(flag: string, fallback: number) {
  const i = process.argv.indexOf(flag)
  return i > 0 ? Number(process.argv[i + 1]) : fallback
}
const MIN_YEAR = numArg('--since', 2019)
const MAX_WALK_MPS = numArg('--max-speed', 3)
const CELL_M = numArg('--spacing', 30)
const FACING_RANGE_M = 60

const campus = await loadCampus()

/* ------------------------------------------------------------ tiles */

function tileOf(lng: number, lat: number, z: number) {
  const n = 2 ** z
  const x = Math.floor(((lng + 180) / 360) * n)
  const r = (lat * Math.PI) / 180
  const y = Math.floor(
    ((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2) * n,
  )
  return { x, y }
}

interface TileImage {
  id: string
  lng: number
  lat: number
  capturedAt: number
  compass: number
  sequence: string
  isPano: boolean
}

async function fetchTileImages(): Promise<Array<TileImage>> {
  const a = tileOf(BOX.w, BOX.n, Z)
  const b = tileOf(BOX.e, BOX.s, Z)
  const out: Array<TileImage> = []
  for (let x = a.x; x <= b.x; x += 1) {
    for (let y = a.y; y <= b.y; y += 1) {
      const url = `https://tiles.mapillary.com/maps/vtp/mly1_public/2/${Z}/${x}/${y}?access_token=${TOKEN}`
      const res = await fetch(url)
      if (!res.ok) throw new Error(`tile ${Z}/${x}/${y}: HTTP ${res.status}`)
      const tile = new VectorTile(
        new Pbf(new Uint8Array(await res.arrayBuffer())),
      )
      const layer = tile.layers['image']
      if (!layer) continue
      for (let i = 0; i < layer.length; i += 1) {
        const f = layer.feature(i)
        const geo = f.toGeoJSON(x, y, Z)
        if (geo.geometry.type !== 'Point') continue
        const [lng, lat] = geo.geometry.coordinates as [number, number]
        const p = f.properties
        out.push({
          id: String(p['id']),
          lng,
          lat,
          capturedAt: Number(p['captured_at']),
          compass: Number(p['compass_angle'] ?? 0),
          sequence: String(p['sequence_id']),
          isPano: p['is_pano'] === true || p['is_pano'] === 'true',
        })
      }
    }
  }
  return out
}

/* ------------------------------------------------------------ filters */

function walkingSequences(images: Array<TileImage>): Set<string> {
  const bySeq = new Map<string, Array<TileImage>>()
  for (const im of images) {
    const list = bySeq.get(im.sequence) ?? []
    list.push(im)
    bySeq.set(im.sequence, list)
  }
  const walking = new Set<string>()
  for (const [seq, list] of bySeq) {
    list.sort((a, b) => a.capturedAt - b.capturedAt)
    const speeds: Array<number> = []
    for (let i = 1; i < list.length; i += 1) {
      const prev = list[i - 1]
      const cur = list[i]
      if (!prev || !cur) continue
      const dt = (cur.capturedAt - prev.capturedAt) / 1000
      if (dt <= 0 || dt > 120) continue
      speeds.push(metres([prev.lng, prev.lat], [cur.lng, cur.lat]) / dt)
    }
    if (speeds.length === 0) continue
    speeds.sort((a, b) => a - b)
    const median = speeds[Math.floor(speeds.length / 2)]
    if (median !== undefined && median < MAX_WALK_MPS) walking.add(seq)
  }
  return walking
}

/** First named building along the camera's view direction, if any. */
function facedBuilding(p: LngLat, compassDeg: number) {
  const rad = (compassDeg * Math.PI) / 180
  const kx = Math.cos((p[1] * Math.PI) / 180)
  for (let d = 5; d <= FACING_RANGE_M; d += 5) {
    const q: LngLat = [
      p[0] + (d * Math.sin(rad)) / (111_320 * kx),
      p[1] + (d * Math.cos(rad)) / 111_320,
    ]
    const hit = campus.nearestBuilding(q, 0)
    if (hit) return { ...hit, distM: d }
  }
  return null
}

/* ------------------------------------------------------------ main */

console.log('Reading Mapillary coverage tiles…')
const tiles = await fetchTileImages()
console.log(`  ${tiles.length} images in the box`)

const walking = walkingSequences(tiles)
const funnel: Record<string, number> = {}
const bump = (k: string) => (funnel[k] = (funnel[k] ?? 0) + 1)
const manifest = await loadManifest()

const candidates = tiles
  .filter((im) => {
    if (manifest.has(`mapillary:${im.id}`)) return (bump('already have'), false)
    if (im.isPano) return (bump('pano'), false)
    if (new Date(im.capturedAt).getUTCFullYear() < MIN_YEAR)
      return (bump('old'), false)
    if (!campus.onCampus([im.lng, im.lat])) return (bump('off campus'), false)
    if (!walking.has(im.sequence)) return (bump('not on foot'), false)
    return true
  })
  .map((im) => ({ im, facing: facedBuilding([im.lng, im.lat], im.compass) }))
  // Building-facing first, then newest.
  .sort(
    (a, b) =>
      Number(!!b.facing) - Number(!!a.facing) ||
      b.im.capturedAt - a.im.capturedAt,
  )

// Spread picks across campus: one per cell, and stay clear of existing photos.
const existing: Array<LngLat> = [...manifest.values()].map((r) => [
  r.lng,
  r.lat,
])
const picked: typeof candidates = []
for (const c of candidates) {
  if (picked.length >= LIMIT) break
  const p: LngLat = [c.im.lng, c.im.lat]
  if (
    picked.some((k) => metres([k.im.lng, k.im.lat], p) < CELL_M) ||
    existing.some((e) => metres(e, p) < CELL_M / 2)
  ) {
    bump('too close')
    continue
  }
  picked.push(c)
}

console.log('  filtered:', funnel)
console.log(
  `  picked ${picked.length} (${picked.filter((c) => c.facing).length} facing a named building)`,
)
if (DRY_RUN) process.exit(0)

await mkdir('public/photos', { recursive: true })
let added = 0
for (const { im, facing } of picked) {
  const res = await fetch(
    `https://graph.mapillary.com/${im.id}?fields=id,thumb_2048_url,computed_geometry,computed_compass_angle,creator&access_token=${TOKEN}`,
  )
  if (!res.ok) {
    console.warn(`  ✗ ${im.id} HTTP ${res.status}`)
    continue
  }
  const meta = (await res.json()) as {
    thumb_2048_url?: string
    computed_geometry?: { coordinates: [number, number] }
    computed_compass_angle?: number
    creator?: { username?: string }
  }
  if (!meta.thumb_2048_url) continue
  const img = await fetch(meta.thumb_2048_url)
  if (!img.ok) continue
  const imageKey = randomImageKey()
  try {
    await sharp(Buffer.from(await img.arrayBuffer()))
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: 'inside',
        withoutEnlargement: true,
      })
      .webp({ quality: 80 })
      .toFile(`public/photos/${imageKey}`)
  } catch (err) {
    console.warn(`  ✗ ${im.id} convert failed: ${String(err)}`)
    continue
  }
  // Mapillary's SfM-refined position beats the raw GPS when present.
  const [lng, lat] = meta.computed_geometry?.coordinates ?? [im.lng, im.lat]
  const author = meta.creator?.username ?? 'Mapillary contributor'
  const entry: ManifestEntry = {
    sourceId: `mapillary:${im.id}`,
    lat,
    lng,
    heading: meta.computed_compass_angle ?? im.compass,
    kind: 'still',
    ...(facing ? { buildingName: facing.name } : {}),
    ...(facing?.osmId !== undefined ? { buildingOsmId: facing.osmId } : {}),
    imageKey,
    source: 'mapillary',
    author: `${author} (Mapillary)`,
    license: 'CC BY-SA 4.0',
    creditUrl: `https://www.mapillary.com/app/?pKey=${im.id}`,
    capturedYear: new Date(im.capturedAt).getUTCFullYear(),
    // Facing a named building reads as "familiar"; open walkways are harder.
    difficulty: facing ? 2 : 3,
    status: 'draft',
  }
  manifest.set(entry.sourceId, entry)
  added += 1
  if (added % 25 === 0) {
    await saveManifest(manifest)
    console.log(`  … ${added}`)
  }
}

await saveManifest(manifest)
console.log(`\nAdded ${added}; manifest now has ${manifest.size} photos.`)
