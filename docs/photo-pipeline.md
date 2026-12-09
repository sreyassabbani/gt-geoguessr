# Photo pipeline: getting to hundreds of rounds

The daily needs ~150 fresh locations a month, and practice is only fun with a deep pool. Every source flows through the same three steps:

```
harvest/ingest script ──► data/photos/manifest.json + public/photos/*.webp ──► seed-convex ──► /review ──► verified
       (automated filters)        (committed; stable sourceId → file)             (upsert)     (human: pin, name, difficulty)
```

- **`data/photos/manifest.json`** is committed. It maps each `sourceId` (`commons:<pageid>`, `mapillary:<id>`, `own:<file>`) to its WebP, credit, and starting pin. Any checkout can rebuild a deployment's `locations` table from it. (Before this, the mapping lived in gitignored `data/raw/`, so photos couldn't be re-seeded from a fresh clone.)
- **`bun scripts/seed-convex.ts [--prod]`** upserts by `sourceId`. Rows a reviewer has touched keep their pin, name, status and difficulty. Only file and credit fields refresh.
- **`/review`** is the triage queue, gated by the deployment's `ADMIN_KEY` env var. Keys: `A` approve, `R` retire, `S` skip, `1`–`3` difficulty, `Z` undo. Drag the pin to where the _camera_ stood. A good reviewer clears ~4 photos a minute.
- Only `verified` rows reach the daily and practice. Dailies ramp difficulty across rounds 1→5 and avoid anything used in the previous 21 days.

## Sources, ranked by playable rounds per hour of effort

| #   | Source                 | Status                                                                 | Expected playable              | Notes                                                                                                                                                                                                                                                                                       |
| --- | ---------------------- | ---------------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Phone video walks**  | to build, [#8](https://github.com/sreyassabbani/gt-geoguessr/issues/8) | 300–600 per 2-hour walk        | Walk a route filming at eye level with a GPS logger running. Extract a frame every ~15 m (`ffmpeg` + GPX timestamp interpolation), auto-drop blurry frames (Laplacian variance), dedupe by distance. Exact pins, current campus, any path we choose, consistent quality. Best yield by far. |
| 2   | **Mapillary**          | ✅ `scripts/harvest-mapillary.ts`                                      | 300–500 (449 drafts harvested) | ~2,700 on-foot images inside campus, ~1,740 from 2022–24, CC BY-SA. Pull IDs from coverage vector tiles (the search API returned nothing), fetch `thumb_2048_url` + `computed_geometry` + `compass_angle`, keep one per ~20 m. Needs `MAPILLARY_CLIENT_TOKEN`.                              |
| 3   | **Own phone stills**   | to build, [#8](https://github.com/sreyassabbani/gt-geoguessr/issues/8) | 40–80 per walk                 | Same as (1) but deliberate shots: courtyards, interiors (enables floor-pick rounds), "deep cut" spots. Ingest reads EXIF GPS + heading, strips metadata.                                                                                                                                    |
| 4   | **Wikimedia Commons**  | ✅ `scripts/harvest-commons.ts`                                        | ~50–70 of 103 candidates       | Tiled GeoSearch (703 files in box) → campus outline −465 → keyword/size/license filters −94 → viewpoint dedupe −41 → 103 candidates in the review queue. Older and landmark-heavy, so good for difficulty 1.                                                                                |
| 5   | **Player submissions** | v1, [#3](https://github.com/sreyassabbani/gt-geoguessr/issues/3)       | grows with the audience        | Invite-only in-app camera capture first, then open to all with crowd review. Feeds the same review queue. Doubles as an engagement loop (credit on the reveal).                                                                                                                             |
| 6   | 360° panoramas         | later, [#10](https://github.com/sreyassabbani/gt-geoguessr/issues/10)  | 300–500 stops                  | After launch. Biggest immersion upgrade; viewer swap in `PhotoViewer`.                                                                                                                                                                                                                      |

**Recommendation:** build (1) next ([#8](https://github.com/sreyassabbani/gt-geoguessr/issues/8)). One two-person afternoon of video walks across East, West, Tech Square and the Eco-Commons would put the pool past 500 verified rounds, with full rights (our own footage) and none of the licensing or pin-accuracy issues of third-party photos. Interior shots wait on GT's answer about photography ([#4](https://github.com/sreyassabbani/gt-geoguessr/issues/4)).

## Coverage, not just count

A pool of 500 photos of Tech Tower is one round. Plan walks against a coverage grid: bucket verified pins into ~75 m cells over the campus outline and shoot the empty cells first. Track difficulty mix too (target roughly 30% landmark, 45% familiar, 25% deep cut) so every daily can ramp.

## Content rules the filters and reviewers enforce

- The camera position must be on or beside campus; the pin is where the photographer stood, not the subject.
- Reject: people or vehicles dominating the frame, sports, interiors without a floor plan, plaques/signs that name the place, aerials, pre-1990 photos.
- Readable building names in frame are allowed only at difficulty 1.
- Credit is shown on every reveal; BY-SA edits (crops, blurs) stay BY-SA.
