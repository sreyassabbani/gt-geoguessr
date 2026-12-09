# Plan: campus guessing game for Georgia Tech

Drafted 2026-12-08, revised the same day after owner review. Built from the research reports in [`research/`](research/); every number below is sourced there.

## The bet

A free daily puzzle: five photos from around the GT campus, drop a pin for each, get a score and a shareable result. No sign-in to play.

GT has had three attempts and none is alive today:

| Prior attempt | What happened |
|---|---|
| [GTGuessr](https://devpost.com/software/gtguessr) (2023 hackathon, [MIT code](https://github.com/ZenithO-o/gt-guessr)) | Own 360° photos, 5 random rounds. Repo untouched since March 2023, demo URL dead. |
| [GeoTech-er](https://devpost.com/software/geotech-er) | Hackathon stills game, no confirmed deployment. |
| Free Street View clone | Creator says it shut down when Google API credits ran out ([r/gatech](https://www.reddit.com/r/gatech/comments/1ntw6h6/)). |
| 250-location GeoGuessr map | Exists, but needs GeoGuessr Pro ($6.99/mo); the launch thread complained about the paywall. |

Elsewhere the daily format works when launched at term start: MacGuessr passed 3,000 plays after a Reddit post, and Guess Cornell got thousands of plays after spreading on Sidechat (Nov 2026). The audience here is about 58,300 students (21,320 undergrads, about 4,180 new first-years a year), 225,000+ living alumni, and an r/gatech with about 62k members.

What we do differently: it's free and stays up (no metered Google imagery), it works well on phones, the photos are well chosen, and it becomes a daily habit. Gimmicks are not the pitch.

## Key decisions

1. **Imagery is ours, not Google's.** Street View is metered after 5,000 panorama loads/month ($14 per 1,000 after that). Its terms forbid showing it next to a non-Google map, and coverage of pedestrian-only paths is unverified. That's what killed the last free GT clone. Sources in priority order:
   - **Our own photos.** Phone stills for the MVP, then 360° panoramas (Insta360 X5, about $550, or a borrowed camera) for v1. This is the only source that covers walkways, courtyards and interiors with exact pins.
   - **Mapillary**, as a second source of still photos. Its coverage tiles show 7,692 images inside the campus boundary. 2,726 of them were taken on foot (63 sequences over 71 blocks of about 100 m), and about 1,740 of those are from 2022–2024. Only 33 are 360° (5 sequences), so it's useful for stills, not panoramas. Images are CC BY-SA: credit each one, and any edited copy (crops, blurs) must also be CC BY-SA. Note that the image search API returned 0 results everywhere today, so the counts come from the coverage tiles.
   - **Wikimedia Commons** as a seed pool. 575 geotagged files in the campus box, 96% CC BY/BY-SA, about 23% look playable (7 of 30 sampled). Expect about 100 candidates, each needing its pin checked by hand.
   - **Player submissions** after launch: invite-only contributors first, then open to all with crowd review (see Phase 4). CC BY 4.0 grant.
   - **Not worth it:** KartaView (174 of its 191 campus images are dashcam frames along the Connector / Williams St), Panoramax (0 images), Flickr (API now needs paid Pro).
2. **Guess map uses [mapcn](https://mapcn.dev)** (MIT, shadcn-style components on MapLibre GL). Its `Map` component, used with `blank`, has no labels at all. We draw our own exported OSM layers on it with `MapGeoJSON`: the campus outline, 289 building footprints and 1,669 walkway segments in [`data/osm/`](../data/osm/). `MapMarker` shows the pins and `MapRoute` draws the guess-to-answer line on the reveal. mapcn's default CARTO basemap has labels, so it's kept out of guess mode; an optional backdrop can come later from `campus.pmtiles` via the `styles` prop. Building names appear only on the reveal. Credit: "© OpenStreetMap contributors".
3. **Scoring:** `points = round(5000 × exp(−max(0, d − 25) / 400))`, with `d` in metres, computed on the server. For a photo of a building, `d` is the distance to that building's OSM footprint (0 anywhere on it), so clicking the right building is always full marks.

   | Distance | 0–25 m | 50 m | 100 m | 250 m | 500 m | 1 km |
   |---|---|---|---|---|---|---|
   | Points | 5,000 | 4,697 | 4,145 | 2,849 | 1,525 | 437 |

   **Floor is a pick, not a mode.** When a location is inside a multi-floor building, the guess panel also shows a floor picker. The right floor adds +500 on top of the distance score. Outdoor rounds have no picker. Floor counts can't come from OSM alone: only 74 of its 289 campus buildings are tagged with `building:levels`. GT Facilities' layer has `FLOORCOUNT` for 241 buildings, so ask for reuse permission, or enter the floor counts by hand for the buildings we actually shoot.
4. **Stack: TanStack Start + Convex, all on Bun.**
   - **App:** TanStack Start (React, Vite, file-based routes, SSR) with Tailwind + shadcn/ui, plus mapcn for the map. mapcn loads MapLibre only in the browser, so SSR is safe.
   - **Bun everywhere:**
     - Bun is the package manager (`bun.lock`), runs the dev server (`bun --bun vite dev`) and runs the tests (`bun test`).
     - Data and ingest scripts are Bun TypeScript. They use `Bun.file`/`Bun.write` for file I/O, `Bun.Glob` to walk photo folders, `Bun.CryptoHasher` for SHA-256 duplicate checks and `Bun.$` for shelling out.
     - Node and Python aren't needed for anything new. `scripts/export_campus_osm.py` is a one-off that has already run.
     - The toolchain comes from the repo's devenv (`devenv shell -- bun …`).
   - **Backend:** Convex project `gt-geoguessr` under the **Shenanigans** team. Tables hold locations, daily challenges, guesses and submissions. The answer coordinates and the scoring live only in a Convex mutation (`submitGuess`), so queries never return a round's answer before it's guessed.
   - **Photos are not served from Convex storage.** The free plan includes only 1 GB of file egress per month, which 1,000 daily players would use up in about a day. Processed WebP photos ship as static assets with the web deploy. Convex file storage is only for staging player submissions.
   - **Hosting:** Cloudflare Workers, an official TanStack Start hosting partner. Netlify is the fallback, since Convex documents it. Convex ships with `bunx convex deploy --cmd 'bun run build' --cmd-url-env-var-name VITE_CONVEX_URL`.
   - **Convex free plan:** 1M function calls/month, 0.5 GB database, 1 GB/month database I/O, 1 GB file storage. When a limit is hit, writes fail rather than bill.
   - **Players:** no account for the daily. A random device ID enforces one scored guess per round. Accounts (Convex Auth with Google) come in v1 for leaderboards.
5. **Anti-cheat basics:** answer coordinates never reach the client before the guess. Image filenames are random and all EXIF/GPS is stripped. One scored guess per round per player.

## Phases

### Phase 0: unblock (this week)
- [x] Invite rebanto (sent 2026-12-08, pending acceptance).
- [x] Mapillary client token saved in `.env.local` and campus coverage measured (above).
- [x] Create the Convex project (`shenanigans/gt-geoguessr`, schema pushed) and scaffold TanStack Start + shadcn/ui + mapcn on Bun, with a map-and-scoring demo at `/`.
- [ ] Pick a name and visual identity without GT marks (no "Georgia Tech"/"GT"/Buzz/Yellow Jacket logos in the name or logo). Email [GT Licensing](https://licensing.gatech.edu/licensed-vendors) to confirm that describing the game as being "about the Georgia Tech campus" is fine.
- [ ] Read GT's [filming and photography policy](https://policylibrary.gatech.edu/campus-use-facilities/filming-and-photography-campus) and confirm what students may shoot and publish, especially building interiors (this decides how many floor-pick rounds we get).
- [ ] Optional: email GT Facilities GIS for reuse terms on their ArcGIS building layer. It has building numbers and floor counts, but its license field is blank.

### Phase 1: content pilot (about 1 week, parallel with Phase 2)
- [ ] Shoot 40–60 phone photos on planned walking loops (GPS on, note the spot), spread across East/West campus, Tech Square, Tech Green, the Eco-Commons, the Home Park edge, a few interiors (for floor picks) and a few hard ones.
- [ ] Pull candidate on-foot Mapillary frames from 2022 or later, plus Commons images. Keep the best 20–30 and store full credit for each. For images that need blurring, prefer CC BY/CC0 sources, since an edited CC BY-SA image must also be released CC BY-SA.
- [ ] Ingest script (`bun scripts/ingest.ts`): read GPS, strip metadata, resize to WebP with a random filename, and write a Convex `locations` row (lat, lng, building, floor, source, author, license, credit_url, difficulty). Add a tiny admin route to drag-correct each pin on the mapcn map.
- [ ] Target: 50 verified locations, enough for about 10 days of dailies plus practice. We need about 150/month in steady state.

### Phase 2: MVP game (about 2 weeks)
- [ ] Daily challenge: 5 locations per Atlanta calendar day, picked on the server and the same for everyone.
- [ ] Round UI: full-screen photo, then an expandable mapcn guess map with a floor picker when the location is indoors, then the reveal (`MapRoute` line, distance, points, floor result, building name, photo credit).
- [ ] `submitGuess` Convex mutation: the only code that reads the answers.
- [ ] Share card: copyable result such as `Campus Guess #12 · 18,450 🟩🟩🟨🟧🟩`. Streaks kept on the device.
- [ ] Practice mode: endless random rounds from past dailies.
- [ ] Basic analytics: completions, share clicks, next-day return.

### Phase 3: launch (first week of spring classes, January 2027)
- [ ] Soft launch to friends, then post on r/gatech with a playable link. Share in class Discords/GroupMes, and pitch the Technique.
- [ ] Success bar: at least 500 completed dailies in week 1 and at least 25% next-day return. Below that, rethink format or content before building v1.

### Phase 4: v1 (spring semester)
- [ ] 360° panoramas: time a 30-stop trial first, then 300–500 stops (estimated 29–83 person-hours) viewed in Pannellum or Photo Sphere Viewer. Blur faces and plates, then review each panorama by hand.
- [ ] Accounts (Convex Auth) and a daily/weekly leaderboard. Maybe dorm-vs-dorm, if launch data shows people care about leaderboards.
- [ ] Player submissions, in two stages. Build them only if launch passes the success bar *and* the photo pool (about 490 harvested drafts plus our own shots) is actually running low. The upload pipeline (CC BY 4.0 checkbox, metadata strip, duplicate check) is in [photos.md](research/photos.md#contributor-flow-and-hosting).
  - **Stage A: invite-only.** 5–10 trusted contributors (photo club, Technique photographers, friends). Photos are taken in the app's own camera, so each one arrives with a live GPS fix, its accuracy radius and a compass heading. A coverage map shows campus gaps as bounties to go shoot. Photo-library uploads are only a fallback with a manual pin, since iOS Safari can strip GPS from them depending on the iOS version and the picker's Location option.
  - **Pin trust.** Auto-accept outdoor camera pins with accuracy ≤ 10 m. Check indoor, weak-fix and manual pins by hand.
  - **Allowed places.** Outdoors and public interiors only. Block pins inside residence halls and research labs (GTRI and other export-controlled spaces). Suggest face and plate blurs. Nothing is public until a person approves it.
  - **Stage B: open to any signed-in player.** New photos play first, unranked, in a "Fresh" practice queue, and the guesses do the reviewing. Starting rule after 20 guesses: median guess within 100 m of the pin → promote to the daily pool; guesses bunched together but far from the pin → an admin rechecks the pin; guesses scattered → retire as too vague. Tune the numbers on the first batch. Players get a Report button with reasons (wrong pin, too vague, person in shot, inappropriate) instead of up/downvotes. Each contributor gets one appeal to an admin per rejected photo.
  - **Before Stage B.** Register a DMCA agent with the Copyright Office and add a takedown contact to the footer. Google sign-in doesn't prove someone is at GT, so if Stage B should be GT-only, verify a gatech.edu address first.
  - **Credit.** Show "📸 by <name>" on the reveal, and tell contributors when their photo is in a daily.

### Later, only if the daily sticks
- Orientation landmark pack pitched to FASET / Week of Welcome.
- Head-to-head or party multiplayer.
- Unlisted custom packs: anyone builds a 5-photo challenge and shares the link with a dorm floor, club or FASET group. Never listed publicly, with a Report button. Good packs can feed the main pool.

Dropped after review: the "then vs now" archive pack, major/class-year leaderboards, and floor guessing as a separate mode.

## Data model (first cut, Convex)

```ts
locations:        { lat, lng, heading?, kind: "still" | "pano", buildingOsmId?, floor?, floorCount?,
                    imageKey, source: "own" | "mapillary" | "commons" | "submission",
                    author, license, creditUrl, difficulty, status: "draft" | "verified" | "retired" }
dailyChallenges:  { date /* YYYY-MM-DD America/New_York */, locationIds: Id<"locations">[] }   // index by date
guesses:          { playerId, date, round, lat, lng, floor?, distanceM, points, floorBonus }  // unique (playerId, date, round)
submissions:      { userId, storageId, lat, lng, pinSource: "exif" | "manual", licenseVersion,
                    reviewStatus, reviewerNote }
```

## Suggested split for two people

- **Content & data:** photo walks, Mapillary/Commons vetting, ingest script, pin-check admin route, licensing manifest, GT emails.
- **Game & infra:** TanStack Start app, mapcn guess map, `submitGuess` + daily selection in Convex, share card, deploy.

Swap halfway so both know the whole system.

## Risks

| Risk | Mitigation |
|---|---|
| GT trademark complaint | No GT marks in name or logo. Email Licensing before launch. |
| Photo policy / privacy | Confirm the policy in Phase 0. Shoot public outdoor spaces first. Blur faces and plates. Takedown contact in the footer. |
| Content treadmill (150 locations/mo) | Repeat locations after 60+ days, practice mode, Mapillary stills as filler, submissions in v1. |
| Answers shared on Reddit/Discord | Accept it for the daily; leaderboards count only each player's first submission. |
| Pin accuracy (Commons/Mapillary) | Every location verified by hand on the admin map before `status=verified`. |
| Bad or unsafe player photos | Invite-only first. In-app capture, banned places (residence halls, research labs), human approval before anything is public, then the Fresh queue and Report button once it's open to all. |
| Convex free-plan caps | Writes fail at the cap instead of billing. Watch the dashboard; Starter is pay-as-you-go if we outgrow it. |
| mapcn/MapLibre under SSR | Render the map client-only. |

## Research index

- [market.md](research/market.md): competitors, audience, launch channels, risks
- [imagery.md](research/imagery.md): Street View pricing and terms, Mapillary/KartaView/Panoramax, 360° capture
- [photos.md](research/photos.md): Commons inventory, Flickr/Openverse/Archives, submission pipeline, image hosting
- [geodata.md](research/geodata.md): OSM exports, GT Facilities GIS, guess-map options, scoring, stack (written before the switch to mapcn, TanStack Start and Convex)
- [accounts.md](research/accounts.md): sign-up status and steps, Google Maps cost safety
