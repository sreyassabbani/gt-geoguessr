/**
 * data/photos/manifest.json is the committed record of every processed photo:
 * which source it came from, where its WebP lives in public/photos/, credit,
 * and its starting pin. Convex holds the live copy (including review edits);
 * this file is what lets any checkout rebuild a deployment's locations table.
 */

export interface ManifestEntry {
  sourceId: string // e.g. commons:12345, mapillary:987, own:IMG_0042
  lat: number
  lng: number
  heading?: number
  kind: 'still' | 'pano'
  buildingName?: string
  buildingOsmId?: string
  floor?: number
  floorCount?: number
  imageKey: string
  source: 'own' | 'mapillary' | 'commons' | 'submission'
  author: string
  license: string
  creditUrl?: string
  title?: string
  capturedYear?: number
  difficulty?: number
  status: 'draft' | 'verified' | 'retired'
  // Pre-review grade: good = clear with a recognizable building, ok = clear
  // but generic, junk = night/blur/glare/through glass/off-topic.
  triage?: 'good' | 'ok' | 'junk'
}

export const MANIFEST_PATH = 'data/photos/manifest.json'

export async function loadManifest(): Promise<Map<string, ManifestEntry>> {
  const file = Bun.file(MANIFEST_PATH)
  const rows: Array<ManifestEntry> = (await file.exists())
    ? await file.json()
    : []
  return new Map(rows.map((r) => [r.sourceId, r]))
}

/**
 * Writes the manifest, keeping rows another harvester saved since this one
 * loaded (the in-memory row wins when both have the same sourceId).
 */
export async function saveManifest(m: Map<string, ManifestEntry>) {
  const onDisk = await loadManifest()
  for (const [id, row] of onDisk) if (!m.has(id)) m.set(id, row)
  const rows = [...m.values()].sort((a, b) =>
    a.sourceId.localeCompare(b.sourceId),
  )
  await Bun.write(MANIFEST_PATH, JSON.stringify(rows, null, 2) + '\n')
}

export function randomImageKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return `${Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')}.webp`
}
