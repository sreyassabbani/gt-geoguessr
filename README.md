# gt-geoguessr

A daily location-guessing game for the Georgia Tech campus: see a photo, drop a pin on the campus map, score by distance.

Status: planning. Start with [docs/PLAN.md](docs/PLAN.md); research is in [docs/research/](docs/research/).

- `data/osm/`: campus outline, building footprints, walkways and a campus map file (`campus.pmtiles`), all from OpenStreetMap. © OpenStreetMap contributors, [ODbL](https://www.openstreetmap.org/copyright).
- `scripts/`: data export helpers.
- Secrets go in `.env.local` (gitignored); see `.env.example`.
