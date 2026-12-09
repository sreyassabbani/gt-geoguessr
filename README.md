# gt-geoguessr

A daily location-guessing game for the Georgia Tech campus: see a photo, drop a pin on the campus map, score by distance.

Status: planning and scaffold. Start with [docs/PLAN.md](docs/PLAN.md); research is in [docs/research/](docs/research/).

## Stack

TanStack Start + shadcn/ui + [mapcn](https://mapcn.dev) on the front end, [Convex](https://convex.dev) for the backend (project `gt-geoguessr` in the Shenanigans team), and Bun for packages, scripts and tests.

## Develop

The toolchain (Bun, Node) comes from devenv: run commands as `devenv shell -- <cmd>`, or enter `devenv shell` first.

```sh
bun install
bun run dev        # Convex dev deployment + web app on http://localhost:3000
bun run dev:web    # web app only
bun test           # unit tests (scoring)
bun run lint       # typecheck + eslint
bun run build      # production build
bun scripts/build-map-data.ts   # regenerate public/geo/*.json from data/osm/
bun scripts/harvest-commons.ts  # pull new Commons photos into data/photos/manifest.json
bun scripts/seed-convex.ts      # upsert the manifest into Convex (add --prod for prod)
```

Photos: see [docs/photo-pipeline.md](docs/photo-pipeline.md). Set `ADMIN_KEY` on a deployment (`bunx convex env set ADMIN_KEY <secret>`) to use the `/review` queue.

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
