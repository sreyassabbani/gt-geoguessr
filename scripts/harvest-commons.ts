/**
 * Harvest geotagged Wikimedia Commons photos inside the campus outline.
 *
 *   bun scripts/harvest-commons.ts            # discover + download + convert
 *   bun scripts/harvest-commons.ts --dry-run  # discover only, print the funnel
 *
 * 1. Tiled GeoSearch over the campus box (honours continuation, so no 500 cap).
 * 2. Batch imageinfo: license, author, size, categories, capture date.
 * 3. Filters: inside the OSM campus outline (+20 m), reusable license, long edge
 *    >= 1200 px, and keyword rules that drop sports/people/sign/aerial shots.
 * 4. Viewpoint dedupe: at most 2 photos per ~15 m cell, best-scored first.
 * 5. Download the 1600 px rendition, auto-orient, strip metadata, WebP q80 with
 *    a random filename into public/photos/.
 *
 * Results merge into data/photos/manifest.json keyed by `sourceId`, so reruns
 * keep existing filenames and never touch review decisions (those live in
 * Convex). Hand-checked pages in VERIFIED start as `verified`; everything else
 * lands as `draft` for the /review queue.
 */

import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'
import { loadCampus, metres } from './lib/geo'
import { loadManifest, randomImageKey, saveManifest } from './lib/manifest'
import type { ManifestEntry } from './lib/manifest'

const DRY_RUN = process.argv.includes('--dry-run')
const API = 'https://commons.wikimedia.org/w/api.php'
const UA = 'campus-guess-harvester/0.2 (open-source campus photo game)'
// South, west, north, east: a little larger than the campus outline.
const BOX = { s: 33.7655, w: -84.4125, n: 33.7865, e: -84.3805 }
const TILES = 5

// Pages a person already checked by eye (pin + view). Name overrides the OSM guess.
const VERIFIED: Record<number, { buildingName: string; difficulty: number }> = {
  203483272: { buildingName: 'Eighth Street West Apartments', difficulty: 2 },
  203483275: { buildingName: 'Eighth Street South Apartments', difficulty: 2 },
  203483276: { buildingName: 'Peterson Hall', difficulty: 2 },
  203483277: { buildingName: 'West Village Dining Commons', difficulty: 1 },
  106948840: { buildingName: 'The Kendeda Building', difficulty: 1 },
  82901714: { buildingName: 'Howey Physics Building', difficulty: 1 },
  83847571: { buildingName: 'Ferst Center for the Arts', difficulty: 1 },
  157906556: {
    buildingName: 'Krone Engineered Biosystems Building',
    difficulty: 2,
  },
  2797958: { buildingName: 'Klaus Advanced Computing Building', difficulty: 1 },
  179663047: {
    buildingName: 'Clough Undergraduate Learning Commons',
    difficulty: 1,
  },
  52900882: { buildingName: 'Kessler Campanile', difficulty: 1 },
  149208752: { buildingName: 'Tech Tower', difficulty: 1 },
  108719449: { buildingName: 'John Saylor Coon Building', difficulty: 2 },
  50258193: { buildingName: 'Guggenheim Aerospace Building', difficulty: 2 },
  50258358: { buildingName: 'Old Civil Engineering Building', difficulty: 2 },
  50259548: { buildingName: 'Chi Phi Fraternity', difficulty: 2 },
  52900745: { buildingName: 'Alpha Delta Chi', difficulty: 2 },
  56924096: { buildingName: 'Crum & Forster Building', difficulty: 2 },
  52900853: { buildingName: 'Architecture Building', difficulty: 2 },
  52900964: { buildingName: 'Skiles Classroom Building', difficulty: 1 },
  52900867: { buildingName: 'Van Leer Building', difficulty: 2 },
  52902170: { buildingName: 'Historic Core Walkway', difficulty: 3 },
}

// Title/category/description words that almost always make a bad round.
const REJECT = [
  /\b(football|basketball|baseball|softball|volleyball|soccer|lacrosse|tennis|swim|track and field|athlet|game day|gameday|tailgat|kickoff|touchdown|quarterback|coach|cheerlead|mascot|marching band)\b/,
  /\b(vs\.?|versus)\b/,
  /\b(portrait|headshot|speaker|speech|lecture|panel|conference|ceremony|commencement|graduation|protest|rally|crowd|fans|students? (?:at|in|on))\b/,
  /\b(logo|seal|emblem|map|diagram|chart|poster|screenshot|flyer|document|newspaper|scan)\b/,
  /\b(historical marker|plaque|sign\b|signage|inscription|memorial tablet)\b/,
  /\b(aerial|drone|skyline|panorama from|view from (?:the )?(?:top|roof))\b/,
  /\b(ramblin.? wreck|car show|bus|marta|train|vehicle|truck)\b/,
  /\b(interior|inside|lobby|classroom|laboratory|lab\b|hallway|atrium|auditorium)\b/,
  /\b(18[0-9]{2}|19[0-8][0-9])\b/, // historic photos: campus has changed
]
const LICENSE_OK = /^(cc[ -]by(-sa)?[ -]?[0-9.]*|cc0|public domain|pd\b)/i

interface GeoHit {
  pageid: number
  lat: number
  lon: number
}

async function api(params: Record<string, string>): Promise<any> {
  const url = `${API}?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`
  let status = 0
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } })
    if (res.ok) {
      await Bun.sleep(300) // stay well under Wikimedia's anonymous rate limit
      return res.json()
    }
    status = res.status
    const retryAfter = Number(res.headers.get('retry-after')) || 0
    await Bun.sleep(Math.max(retryAfter * 1000, 2000 * 2 ** attempt))
  }
  throw new Error(`Commons API failed (HTTP ${status}): ${url}`)
}

async function geosearch(): Promise<Map<number, GeoHit>> {
  const hits = new Map<number, GeoHit>()
  const dLat = (BOX.n - BOX.s) / TILES
  const dLng = (BOX.e - BOX.w) / TILES
  for (let i = 0; i < TILES; i += 1) {
    for (let j = 0; j < TILES; j += 1) {
      const s = BOX.s + i * dLat
      const w = BOX.w + j * dLng
      let cont: Record<string, string> = {}
      do {
        const data = await api({
          action: 'query',
          list: 'geosearch',
          gsbbox: `${s + dLat}|${w}|${s}|${w + dLng}`,
          gsnamespace: '6',
          gsprimary: 'all',
          gslimit: '500',
          ...cont,
        })
        for (const h of data.query?.geosearch ?? []) {
          // Keep the first coordinate seen; primary (camera) rows come first.
          if (!hits.has(h.pageid)) hits.set(h.pageid, h)
        }
        cont = data.continue ?? {}
      } while (Object.keys(cont).length > 0)
    }
  }
  return hits
}

function stripHtml(s: string | undefined): string {
  return (s ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

interface Candidate {
  pageid: number
  title: string
  lat: number
  lng: number
  width: number
  height: number
  thumbUrl: string
  pageUrl: string
  author: string
  license: string
  year: number | null
  text: string
  score: number
  reject: string | null
}

async function describe(ids: Array<number>): Promise<Array<Candidate>> {
  const out: Array<Candidate> = []
  for (let i = 0; i < ids.length; i += 50) {
    const batch = ids.slice(i, i + 50)
    const data = await api({
      action: 'query',
      pageids: batch.join('|'),
      prop: 'imageinfo|coordinates|categories',
      iiprop: 'url|size|mime|extmetadata',
      iiurlwidth: '1600',
      iiextmetadatafilter:
        'LicenseShortName|Artist|DateTimeOriginal|ImageDescription',
      coprimary: 'all',
      coprop: 'type',
      colimit: 'max',
      cllimit: 'max',
      clshow: '!hidden',
    })
    for (const p of data.query?.pages ?? []) {
      const ii = p.imageinfo?.[0]
      if (!ii) continue
      // Prefer the camera (primary) coordinate over an object coordinate.
      let coord =
        (p.coordinates ?? []).find((c: any) => c.primary) ?? p.coordinates?.[0]
      // Hand-checked photos without a geotag are pinned to their building.
      const verifiedCoord = VERIFIED[p.pageid]
      if (!coord && verifiedCoord) {
        const b = campus.buildingByName(verifiedCoord.buildingName)
        if (b) {
          const [lon, lat] = campus.centreOf(b)
          coord = { lat, lon }
        }
      }
      if (!coord) continue
      const md = ii.extmetadata ?? {}
      const cats = (p.categories ?? []).map((c: any) =>
        String(c.title).replace(/^Category:/, ''),
      )
      const text = [p.title, stripHtml(md.ImageDescription?.value), ...cats]
        .join(' | ')
        .toLowerCase()
      const yearMatch = /\b(19|20)\d{2}\b/.exec(
        stripHtml(md.DateTimeOriginal?.value),
      )
      out.push({
        pageid: p.pageid,
        title: String(p.title).replace(/^File:/, ''),
        lat: coord.lat,
        lng: coord.lon,
        width: ii.width,
        height: ii.height,
        thumbUrl: ii.thumburl ?? ii.url,
        pageUrl: ii.descriptionurl,
        author: stripHtml(md.Artist?.value) || 'Wikimedia Commons contributor',
        license: stripHtml(md.LicenseShortName?.value),
        year: yearMatch ? Number(yearMatch[0]) : null,
        text,
        score: 0,
        reject:
          ii.mime === 'image/jpeg' || ii.mime === 'image/png'
            ? null
            : `mime ${ii.mime}`,
      })
    }
    await Bun.sleep(200)
  }
  return out
}

const campus = await loadCampus()

console.log('Searching Commons…')
const hits = await geosearch()
console.log(`  ${hits.size} geotagged files in the box`)
// GeoSearch misses verified pages that are untagged or tagged off the box.
const all = await describe([
  ...new Set([...hits.keys(), ...Object.keys(VERIFIED).map(Number)]),
])

const funnel: Record<string, number> = {}
for (const c of all) {
  const verified = VERIFIED[c.pageid]
  if (!c.reject && !verified) {
    if (!campus.onCampus([c.lng, c.lat], 20)) c.reject = 'off campus'
    else if (!LICENSE_OK.test(c.license)) c.reject = `license ${c.license}`
    else if (Math.max(c.width, c.height) < 1200) c.reject = 'too small'
    else {
      const rule = REJECT.find((r) => r.test(c.text))
      if (rule) c.reject = `keyword ${rule.exec(c.text)?.[0]}`
    }
  }
  if (c.reject) {
    const key = c.reject.split(' ')[0] ?? 'unknown'
    funnel[key] = (funnel[key] ?? 0) + 1
    continue
  }
  // Rank: recent, landscape, high-res photos of buildings first.
  const age = c.year ? Math.max(0, 2026 - c.year) : 12
  c.score =
    (verified ? 100 : 0) +
    Math.max(0, 10 - age) +
    (c.width >= c.height ? 4 : 0) +
    Math.min(4, Math.max(c.width, c.height) / 1000)
}

// Viewpoint dedupe: many uploads are bursts from one spot.
const kept: Array<Candidate> = []
for (const c of all
  .filter((x) => !x.reject)
  .sort((a, b) => b.score - a.score)) {
  const near = kept.filter((k) => metres([k.lng, k.lat], [c.lng, c.lat]) < 15)
  if (near.length >= 2 && !VERIFIED[c.pageid]) {
    funnel['duplicate'] = (funnel['duplicate'] ?? 0) + 1
    continue
  }
  kept.push(c)
}

console.log('  rejected:', funnel)
console.log(`  kept ${kept.length} candidates`)

await mkdir('data/raw/photos', { recursive: true })
await Bun.write(
  'data/raw/photos/commons-candidates.json',
  JSON.stringify(
    all.map(({ text: _t, ...rest }) => rest),
    null,
    2,
  ),
)

if (DRY_RUN) process.exit(0)

await mkdir('public/photos', { recursive: true })
const manifest = await loadManifest()
let added = 0

for (const c of kept) {
  const sourceId = `commons:${c.pageid}`
  const existing = manifest.get(sourceId)
  if (
    existing &&
    (await Bun.file(`public/photos/${existing.imageKey}`).exists())
  ) {
    continue
  }
  let res = await fetch(c.thumbUrl, { headers: { 'User-Agent': UA } })
  for (let attempt = 0; res.status === 429 && attempt < 5; attempt += 1) {
    await Bun.sleep(3000 * 2 ** attempt)
    res = await fetch(c.thumbUrl, { headers: { 'User-Agent': UA } })
  }
  if (!res.ok) {
    console.warn(`  ✗ ${c.pageid} HTTP ${res.status}`)
    continue
  }
  const imageKey = existing?.imageKey ?? randomImageKey()
  try {
    // sharp drops EXIF/XMP/IPTC unless asked to keep it.
    await sharp(Buffer.from(await res.arrayBuffer()))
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
    console.warn(`  ✗ ${c.pageid} convert failed: ${String(err)}`)
    continue
  }

  const verified = VERIFIED[c.pageid]
  // A verified name picks the building; otherwise guess the nearest one.
  const named = verified ? campus.buildingByName(verified.buildingName) : null
  const building =
    named && verified
      ? { name: verified.buildingName, osmId: named.osmId }
      : campus.nearestBuilding([c.lng, c.lat])
  const buildingName = verified?.buildingName ?? building?.name
  const entry: ManifestEntry = {
    sourceId,
    lat: c.lat,
    lng: c.lng,
    kind: 'still',
    ...(buildingName !== undefined ? { buildingName } : {}),
    ...(building?.osmId !== undefined ? { buildingOsmId: building.osmId } : {}),
    imageKey,
    source: 'commons',
    author: c.author.slice(0, 120),
    license: c.license,
    creditUrl: c.pageUrl,
    title: c.title,
    ...(c.year != null ? { capturedYear: c.year } : {}),
    ...(verified?.difficulty !== undefined
      ? { difficulty: verified.difficulty }
      : {}),
    status: verified ? 'verified' : 'draft',
  }
  manifest.set(sourceId, entry)
  added += 1
  console.log(`  ✓ ${entry.status.padEnd(8)} ${c.title.slice(0, 70)}`)
  await Bun.sleep(1200)
}

await saveManifest(manifest)
console.log(`\nAdded ${added}; manifest now has ${manifest.size} photos.`)
