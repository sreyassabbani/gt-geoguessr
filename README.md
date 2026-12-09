# gt-geoguessr

A daily location-guessing game for the Georgia Tech campus: see a photo, drop a pin on the campus map, score by distance.

Status: playable (daily, practice, sign-in, leaderboards) and preparing for launch in January 2027. Open work is in [GitHub issues](https://github.com/sreyassabbani/gt-geoguessr/issues), with launch blockers under the [Launch milestone](https://github.com/sreyassabbani/gt-geoguessr/milestone/1). [docs/PLAN.md](docs/PLAN.md) has the bet, key decisions and risks; research is in [docs/research/](docs/research/).

## Stack

TanStack Start + shadcn/ui + [mapcn](https://mapcn.dev) on the front end, [Convex](https://convex.dev) for the backend (project `gt-geoguessr` in the Shenanigans team), and Bun for packages, scripts and tests.

## Develop

The toolchain (Bun, Node) comes from devenv: run commands as `devenv shell -- <cmd>`, or enter `devenv shell` first.

```sh
bun install
bun run dev        # Convex dev deployment + web app on http://localhost:3000
bun run dev:web    # web app only
bun test           # unit tests (scoring, share card)
bun run format     # format the project with Bun
bun run lint       # typecheck + formatting check + eslint
bun run build      # production build
bun scripts/build-map-data.ts   # regenerate public/geo/*.json from data/osm/
bun scripts/harvest-commons.ts  # pull new Commons photos into data/photos/manifest.json
bun scripts/harvest-mapillary.ts --limit 400  # pull on-foot Mapillary photos (needs MAPILLARY_CLIENT_TOKEN)
bun scripts/check-locations.ts  # audit manifest coordinates against OSM footprints (--fix to repair)
bun scripts/seed-convex.ts      # upsert the manifest into Convex (add --prod for prod)
```

Photos: see [docs/photo-pipeline.md](docs/photo-pipeline.md). Set `ADMIN_KEY` on a deployment (`bunx convex env set ADMIN_KEY <secret>`) to use the `/review` queue.

Harvested photos land as drafts; approve them in `/review` before they enter the daily pool. The Mapillary harvester needs a free client token from [mapillary.com/dashboard/developers](https://www.mapillary.com/dashboard/developers) in `.env.local`.

### Sign-in

Accounts use [Convex Auth](https://labs.convex.dev/auth) with Google. Playing never requires an account; signing in links the device's player id so streaks and leaderboard entries follow you.

1. In Google Cloud Console, create an OAuth client (Web application).
2. Add the authorized redirect URI `<CONVEX_SITE_URL>/oauth/google/callback` (the `.convex.site` URL of each deployment).
3. Set the credentials on each deployment:
   ```sh
   bunx convex env set AUTH_GOOGLE_CLIENT_ID <id>
   bunx convex env set AUTH_GOOGLE_CLIENT_SECRET <secret>
   ```
   The dev deployment has placeholder values so it deploys; prod needs real ones before `convex deploy`.
4. Allowed return origins are listed in `convex/auth.ts`.

The first `bun run dev` asks Convex to configure a dev deployment and writes `CONVEX_DEPLOYMENT` and `VITE_CONVEX_URL` to `.env.local`. Collaborators need to be members of the Shenanigans Convex team.

## Layout

- `src/routes/`: `/` is the game (home, `?mode=daily`, `?mode=practice`); `/review` is the photo triage queue.
- `src/components/game/`, `src/game/`: game UI, tiers, local streaks/stats, sound.
- `src/components/ui/`: vendored shadcn and mapcn components (excluded from lint).
- `convex/`: schema and server functions. `convex/lib/scoring.ts` is the scoring formula.
- `data/osm/`: campus outline, building footprints, walkways and `campus.pmtiles` from OpenStreetMap. © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
- `public/geo/`: geometry-only copies of those layers for the player-facing map.
- `scripts/`: data helpers.
- Secrets go in `.env.local` (gitignored); see `.env.example`.
