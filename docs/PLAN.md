# Plan: campus guessing game for Georgia Tech

Drafted 2026-12-08, updated 2026-12-09. This doc keeps the bet, the key decisions and the risks. Open work lives in [GitHub issues](https://github.com/sreyassabbani/gt-geoguessr/issues). Research is in [`research/`](research/), where every number below is sourced.

## The bet

A free daily puzzle: five photos from around the GT campus, drop a pin for each, get a score and a shareable result. No sign-in to play.

GT has had three attempts and none is alive today:

| Prior attempt                                                                                                          | What happened                                                                                                              |
| ---------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [GTGuessr](https://devpost.com/software/gtguessr) (2023 hackathon, [MIT code](https://github.com/ZenithO-o/gt-guessr)) | Own 360° photos, 5 random rounds. Repo untouched since March 2023, demo URL dead.                                          |
| [GeoTech-er](https://devpost.com/software/geotech-er)                                                                  | Hackathon stills game, no confirmed deployment.                                                                            |
| Free Street View clone                                                                                                 | Creator says it shut down when Google API credits ran out ([r/gatech](https://www.reddit.com/r/gatech/comments/1ntw6h6/)). |
| 250-location GeoGuessr map                                                                                             | Exists, but needs GeoGuessr Pro ($6.99/mo); the launch thread complained about the paywall.                                |

Elsewhere the daily format works when launched at term start: MacGuessr passed 3,000 plays after a Reddit post, and Guess Cornell got thousands of plays after spreading on Sidechat (Nov 2026). The audience here is about 58,300 students (21,320 undergrads, about 4,180 new first-years a year), 225,000+ living alumni, and an r/gatech with about 62k members.

What we do differently: it's free and stays up (no metered Google imagery), it works well on phones, the photos are well chosen, and it becomes a daily habit. Gimmicks are not the pitch.

## Key decisions

1. **Imagery is ours, not Google's.** Street View is metered after 5,000 panorama loads/month ($14 per 1,000 after that). Its terms forbid showing it next to a non-Google map, and coverage of pedestrian-only paths is unverified. That's what killed the last free GT clone. Sources in priority order:
   - **Our own photos.** Phone stills and video-walk frames ([#8](https://github.com/sreyassabbani/gt-geoguessr/issues/8)), then 360° panoramas (Insta360 X5, about $550, or a borrowed camera) for v1 ([#10](https://github.com/sreyassabbani/gt-geoguessr/issues/10)). This is the only source that covers walkways, courtyards and interiors with exact pins.
   - **Mapillary**, as a second source of still photos. Its coverage tiles show 7,692 images inside the campus boundary. 2,726 of them were taken on foot (63 sequences over 71 blocks of about 100 m), and about 1,740 of those are from 2022–2024. Only 33 are 360° (5 sequences), so it's useful for stills, not panoramas. Images are CC BY-SA: credit each one, and any edited copy (crops, blurs) must also be CC BY-SA. The image search API returned 0 results, so the counts come from the coverage tiles. 449 on-foot frames are harvested as review drafts.
   - **Wikimedia Commons** as a seed pool. 575 geotagged files in the campus box, 96% CC BY/BY-SA, about 23% look playable (7 of 30 sampled). 138 are harvested; each pin is checked by hand in `/review`.
   - **Player submissions** after launch: invite-only contributors first, then open to all with crowd review ([#3](https://github.com/sreyassabbani/gt-geoguessr/issues/3)). CC BY 4.0 grant.
   - **Not worth it:** KartaView (174 of its 191 campus images are dashcam frames along the Connector / Williams St), Panoramax (0 images), Flickr (API now needs paid Pro).
2. **Guess map uses [mapcn](https://mapcn.dev)** (MIT, shadcn-style components on MapLibre GL). Its `Map` component, used with `blank`, has no labels at all. We draw our own exported OSM layers on it with `MapGeoJSON`: the campus outline, 289 building footprints and 1,669 walkway segments in [`data/osm/`](../data/osm/). `MapMarker` shows the pins and `MapRoute` draws the guess-to-answer line on the reveal. mapcn's default CARTO basemap has labels, so it's kept out of guess mode; an optional backdrop can come later from `campus.pmtiles` via the `styles` prop. Building names appear only on the reveal. Credit: "© OpenStreetMap contributors".
3. **Scoring:** `points = round(5000 × exp(−max(0, d − 25) / 400))`, with `d` in metres, computed on the server. For a photo of a building, `d` is the distance to that building's OSM footprint (0 anywhere on it), so clicking the right building is always full marks.

   | Distance | 0–25 m | 50 m  | 100 m | 250 m | 500 m | 1 km |
   | -------- | ------ | ----- | ----- | ----- | ----- | ---- |
   | Points   | 5,000  | 4,697 | 4,145 | 2,849 | 1,525 | 437  |

   **Floor is a pick, not a mode.** When a location is inside a multi-floor building, the guess panel also shows a floor picker. The right floor adds +500 on top of the distance score. Outdoor rounds have no picker. Floor counts can't come from OSM alone: only 74 of its 289 campus buildings are tagged with `building:levels`. GT Facilities' layer has `FLOORCOUNT` for 241 buildings, so ask for reuse permission, or enter the floor counts by hand for the buildings we actually shoot ([#8](https://github.com/sreyassabbani/gt-geoguessr/issues/8)).

4. **Stack: TanStack Start + Convex, all on Bun.**
   - **App:** TanStack Start (React, Vite, file-based routes, SSR) with Tailwind + shadcn/ui, plus mapcn for the map. mapcn loads MapLibre only in the browser, so SSR is safe.
   - **Bun everywhere:**
     - Bun is the package manager (`bun.lock`), runs the production build and runs the tests (`bun test`). The dev server runs Vite under Node, because `bun --bun` crashes Vite 8's SSR transform.
     - Data and ingest scripts are Bun TypeScript. They use `Bun.file`/`Bun.write` for file I/O, `Bun.Glob` to walk photo folders, `Bun.CryptoHasher` for SHA-256 duplicate checks and `Bun.$` for shelling out.
     - Python isn't needed for anything new. `scripts/export_campus_osm.py` is a one-off that has already run.
     - The toolchain comes from the repo's devenv (`devenv shell -- bun …`).
   - **Backend:** Convex project `gt-geoguessr` under the **Shenanigans** team. [`convex/schema.ts`](../convex/schema.ts) is the source of truth for the data model. The answer coordinates and the scoring live only in a Convex mutation (`submitGuess`), so queries never return a round's answer before it's guessed.
   - **Photos are not served from Convex storage.** The free plan includes only 1 GB of file egress per month, which 1,000 daily players would use up in about a day. Processed WebP photos ship as static assets with the web deploy. Convex file storage is only for staging player submissions.
   - **Hosting:** Vercel, through TanStack Start's Nitro adapter, at https://gt-geoguessr.vercel.app. The public URL may change before launch ([#5](https://github.com/sreyassabbani/gt-geoguessr/issues/5)).
   - **Convex free plan:** 1M function calls/month, 0.5 GB database, 1 GB/month database I/O, 1 GB file storage. When a limit is hit, writes fail rather than bill.
   - **Players:** no account needed to play. A random device ID enforces one scored guess per round. Optional Google sign-in (Convex Auth) links that ID so streaks and the daily and weekly leaderboards follow the player.
5. **Anti-cheat basics:** answer coordinates never reach the client before the guess. Image filenames are random and all EXIF/GPS is stripped. One scored guess per round per player.

## Roadmap

### Built

- Campus map data from OSM and the mapcn guess map, with a floor picker for indoor rounds and the guess-to-answer line on the reveal.
- Daily: 5 rounds per Atlanta calendar day, picked on the server and the same for everyone. Difficulty ramps across rounds, and nothing used in the previous 21 days repeats.
- Practice (10 rounds a day) and hints.
- `submitGuess`, the only code that reads answers; scoring runs on the server.
- Share card, plus streaks and stats kept on the device.
- Optional Google sign-in, with daily and weekly leaderboards.
- Commons and Mapillary harvesters, the committed photo manifest, seeding, and the `/review` triage queue.

### Launch: first week of spring classes, January 2027 ([milestone](https://github.com/sreyassabbani/gt-geoguessr/milestone/1))

- [#4](https://github.com/sreyassabbani/gt-geoguessr/issues/4) Get a written answer from GT on publishing campus photos.
- [#5](https://github.com/sreyassabbani/gt-geoguessr/issues/5) Brand check: GT Licensing, public URL, takedown contact.
- [#6](https://github.com/sreyassabbani/gt-geoguessr/issues/6) Production setup: Google sign-in and `ADMIN_KEY` on prod Convex.
- [#7](https://github.com/sreyassabbani/gt-geoguessr/issues/7) Verify 50+ locations in `/review`.
- [#9](https://github.com/sreyassabbani/gt-geoguessr/issues/9) Basic analytics: completions, share clicks, next-day return.
- [#11](https://github.com/sreyassabbani/gt-geoguessr/issues/11) Soft launch, then r/gatech. Success bar: 500 completed dailies in week 1 and 25% next-day return.

### Content, any time

- [#8](https://github.com/sreyassabbani/gt-geoguessr/issues/8) Own photo walks: video frames and stills ingest.

### After launch, if it clears the success bar

- [#3](https://github.com/sreyassabbani/gt-geoguessr/issues/3) Player photo submissions: invite-only camera capture first, then open with crowd review.
- [#10](https://github.com/sreyassabbani/gt-geoguessr/issues/10) 360° panoramas.

### Later, only if the daily sticks

- Orientation landmark pack pitched to FASET / Week of Welcome.
- Head-to-head or party multiplayer.
- Unlisted custom packs: anyone builds a 5-photo challenge and shares the link with a dorm floor, club or FASET group. Never listed publicly, with a Report button. Good packs can feed the main pool.
- Dorm-vs-dorm, if launch data shows people care about leaderboards.

Dropped after review: the "then vs now" archive pack, major/class-year leaderboards, and floor guessing as a separate mode.

## Suggested split for two people

- **Content & data:** review queue ([#7](https://github.com/sreyassabbani/gt-geoguessr/issues/7)), photo walks ([#8](https://github.com/sreyassabbani/gt-geoguessr/issues/8)), GT emails ([#4](https://github.com/sreyassabbani/gt-geoguessr/issues/4), [#5](https://github.com/sreyassabbani/gt-geoguessr/issues/5)).
- **Game & infra:** prod setup ([#6](https://github.com/sreyassabbani/gt-geoguessr/issues/6)), analytics ([#9](https://github.com/sreyassabbani/gt-geoguessr/issues/9)), then submissions ([#3](https://github.com/sreyassabbani/gt-geoguessr/issues/3)) and panoramas ([#10](https://github.com/sreyassabbani/gt-geoguessr/issues/10)).

Swap halfway so both know the whole system.

## Risks

| Risk                                 | Mitigation                                                                                                                                                                                                                                               |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GT trademark complaint               | No GT marks in name or logo. Licensing email and URL check in [#5](https://github.com/sreyassabbani/gt-geoguessr/issues/5).                                                                                                                              |
| Photo policy / privacy               | GT's policy asks for approval and has no student exemption, so get a written answer first ([#4](https://github.com/sreyassabbani/gt-geoguessr/issues/4)). Shoot public outdoor spaces first. Blur faces and plates. Takedown contact in the footer.      |
| Content treadmill (150 locations/mo) | About 570 harvested drafts to review, repeats allowed after 21 days, practice mode, photo walks ([#8](https://github.com/sreyassabbani/gt-geoguessr/issues/8)), submissions after launch ([#3](https://github.com/sreyassabbani/gt-geoguessr/issues/3)). |
| Answers shared on Reddit/Discord     | Accept it for the daily; leaderboards count only each player's first submission.                                                                                                                                                                         |
| Pin accuracy (Commons/Mapillary)     | Every location verified by hand in `/review` before `status=verified`.                                                                                                                                                                                   |
| Bad or unsafe player photos          | Invite-only first, banned places (residence halls, research labs), human approval before anything is public. See [#3](https://github.com/sreyassabbani/gt-geoguessr/issues/3).                                                                           |
| Convex free-plan caps                | Writes fail at the cap instead of billing. Watch the dashboard; Starter is pay-as-you-go if we outgrow it.                                                                                                                                               |
| mapcn/MapLibre under SSR             | Render the map client-only.                                                                                                                                                                                                                              |

## Research index

- [market.md](research/market.md): competitors, audience, launch channels, risks
- [imagery.md](research/imagery.md): Street View pricing and terms, Mapillary/KartaView/Panoramax, 360° capture
- [photos.md](research/photos.md): Commons inventory, Flickr/Openverse/Archives, submission pipeline, image hosting
- [geodata.md](research/geodata.md): OSM exports, GT Facilities GIS, guess-map options, scoring, stack (written before the switch to mapcn, TanStack Start and Convex)
