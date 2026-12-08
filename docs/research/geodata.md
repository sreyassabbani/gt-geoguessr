# Georgia Tech campus geodata

Research date **2026-12-08**. Start with MapLibre GL JS and a self-hosted, unlabeled map from the OSM exports. Use React + TypeScript + Vite on Cloudflare Pages, with a small server-side scoring endpoint and Supabase for Postgres, Auth, and initial image storage.

## OpenStreetMap

The campus is [OSM relation 3341535](https://www.openstreetmap.org/relation/3341535). Its tags are `amenity=university`, `name=Georgia Tech`, and `official_name=Georgia Institute of Technology`. A filter on the exact long string in `name` would miss it. Assembled, its five outer member ways form two polygons, with one interior hole. The boundary extends beyond the supplied box, so the final extract used a padded box. [Full relation response](https://api.openstreetmap.org/api/0.6/relation/3341535/full) · [Padded OSM map response](https://api.openstreetmap.org/api/0.6/map?bbox=-84.409,33.768,-84.385,33.784)

| Export | Count | Coverage |
|---|---:|---|
| [campus_boundary.geojson](../../data/osm/campus_boundary.geojson) | 1 | WGS84 extent −84.4073707, 33.7684637, −84.3858109, 33.7835452 in west/south/east/north order |
| [buildings.geojson](../../data/osm/buildings.geojson) | 289 | 287 polygons, 2 multipolygons. 241 have a nonempty `name` (83.4%). |
| [paths.geojson](../../data/osm/paths.geojson) | 1,669 | 1,349 footways, 279 steps, 33 paths, 8 pedestrian ways. No corridors matched. |

These are counts from the linked OSM responses and the [export script](../../scripts/export_campus_osm.py). Buildings must be fully covered by the campus multipolygon. Pedestrian ways are clipped to it and counted once per OSM way. These are mapped features, so building complexes may have several outlines and path segments are not unique named routes. Invalid or incomplete geometries are excluded. The two Overpass attempts returned a backend error and an access denial respectively. The export used the separate public OSM read API, [osmtogeojson](https://github.com/tyrasd/osmtogeojson), and local geometry filtering. [Overpass instances and usage](https://wiki.openstreetmap.org/wiki/Overpass_API)

Display **© OpenStreetMap contributors** with a link to the copyright page on the guess map and preserve attribution when distributing the data. ODbL share-alike applies when publicly using a derived database. [OSM copyright and license](https://www.openstreetmap.org/copyright) · [Attribution guidelines](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines)

## Official Georgia Tech data

- [Georgia Tech’s interactive map](https://map.gatech.edu/?id=82) runs on Concept3D. Concept3D documents a customer API for CMS locations, search, and wayfinding and offers link/embed integration. A reusable, keyless Concept3D export was not verified. Public web access and the available embed do not establish a data reuse license. [Implementation options](https://help.concept3d.com/hc/en-us/articles/360055935834-Map-Implementation-Options) · [API FAQ](https://help.concept3d.com/hc/en-us/articles/360016590393-Interactive-Map-API-FAQs) · [API usage policy](https://concept3d.com/concept3d-api-usage-policy/)
- GT Infrastructure and Operations publishes a [GIS and Campus Maps directory](https://facilities.gatech.edu/maps) and a [Facilities ArcGIS gallery](https://campus-map-gallery-gtfacilities.hub.arcgis.com/). Its **GT Campus Basemap 2026** building layer returned **241 polygon records** in a keyless ArcGIS JSON query. Fields include `BUILDINGID`, `FACILITYKEY`, `SHORTNAME`, `LONGNAME`, `FLOORCOUNT`, `BLGHEIGHT`, `BLDGAREA`, `BLDGTYPE`, `ACCESSTYPE`, ownership, maintenance, and geometry. It also lists separate sidewalk, pavement, recreation, and boundary layers. [Service](https://services5.arcgis.com/7WaXTZEsI88qiQGw/arcgis/rest/services/GT_Campus2026/FeatureServer) · [Building JSON](https://services5.arcgis.com/7WaXTZEsI88qiQGw/arcgis/rest/services/GT_Campus2026/FeatureServer/1/query?where=1%3D1&outFields=*&outSR=4326&f=json)
- The **Main GT Buildings Footprints** layer returned **224 polygon records**, with `BLDG_NAME`, `Common_Name`, `BLDG_NUM`, `BLDG_CODE`, `Address`, `FLOORCOUNT`, `BLDG_TYPE`, `UNDERGROUND`, and other facilities attributes. For example, building 170 is listed as Global Learning & Conference Center with Global Learning Center as its common name. [Building JSON](https://services5.arcgis.com/7WaXTZEsI88qiQGw/arcgis/rest/services/Main_GT_Buildings_Footprints/FeatureServer/0/query?where=1%3D1&outFields=*&outSR=4326&f=json)
- Both official ArcGIS items are public and have blank license and attribution metadata. Keep the fetched queries and metadata in ignored [data/raw/gt](../../data/raw/gt/) for research. Ask Facilities for written reuse terms before publishing GT geometry or importing its catalog. [2026 item metadata](https://www.arcgis.com/sharing/rest/content/items/fba50a07bf444b7882e93e65e4849554?f=json) · [Footprint item metadata](https://www.arcgis.com/sharing/rest/content/items/e92f54c6ff90460191c443ecc9d1626f?f=json)

## Guess-map options

| Option | Free allowance and first paid price | Label control |
|---|---|---|
| Self-hosted OSM GeoJSON | No map-vendor fee. Serve the exported campus layers as static files. [OSM license](https://www.openstreetmap.org/copyright) | Full control. Draw boundaries, footprints, and paths with MapLibre fill and line layers. Add road geometry or a contextual basemap if the map feels sparse. [MapLibre layers](https://maplibre.org/maplibre-style-spec/layers/) |
| OSM standard raster | A game can make ordinary interactive requests if it follows the policy. Visible attribution, browser Referer or identifiable native User-Agent, cache compliance, and no bulk prefetch/offline use. Best effort, with no SLA. [Tile policy](https://operations.osmfoundation.org/policies/tiles/) | Labels are baked in. |
| Protomaps PMTiles | Free OSM-derived archive. Extract just the campus and host on a static origin with HTTP Range support. Source basemap tops out at z15, so campus footprints and paths can supply close-zoom detail. [Downloads](https://docs.protomaps.com/basemaps/downloads) · [Extract CLI](https://docs.protomaps.com/pmtiles/cli) · [MapLibre integration](https://docs.protomaps.com/pmtiles/maplibre) | Omit text and POI symbol layers. |
| MapTiler Cloud | Free noncommercial tier provides 5,000 sessions or metered API usage with 100,000 requests/month, depending on integration. Flex starts at $30/month with 25,000 sessions and 500,000 requests. [Pricing](https://www.maptiler.com/cloud/pricing/) | Custom vector styles. |
| Stadia Maps | Free noncommercial tier has 200,000 credits/month. Starter is $20/month for 1M credits, then $0.03/1,000 credits. [Pricing and credit rates](https://stadiamaps.com/pricing/) | Custom vector styles. |
| CARTO Basemaps | Current terms offer an issued free key for 5M noncommercial or 1M commercial tile requests/month. Commercial plan starts at $500/month or $5,000/year for 10M. [Basemap terms §§3, 12](https://carto.com/legal/basemap-terms/) | Custom vector styles. |
| Mapbox GL JS | 50,000 web map loads/month free, then $5/1,000 for the first paid band. [Pricing](https://www.mapbox.com/pricing) | Edit symbol layers in Studio. [Style layers](https://docs.mapbox.com/style-spec/reference/layers/) |

The verified [campus PMTiles extract](../../data/osm/campus.pmtiles) contains **18 tiles**, zooms 12–15, and is **844,358 bytes**. It uses the padded campus box and includes context from whole tiles that intersect it. Extracted with `pmtiles extract` and checked with `pmtiles verify`. [Source archive](https://build.protomaps.com/20261208.pmtiles) · [CLI documentation](https://docs.protomaps.com/pmtiles/cli)

Use MapLibre GL JS for a styled vector guess map. Publish geometry-only properties to the player-facing map and omit text/POI layers before the guess. Keep the full named data for authoring and the reveal. Leaflet is a reasonable simpler option for a GeoJSON-only map. [MapLibre style specification](https://maplibre.org/maplibre-style-spec/) · [Leaflet GeoJSON](https://leafletjs.com/examples/geojson/)

## Scoring

Use horizontal WGS84 great-circle distance `d` in metres and compute on the server. Proposed campus curve with a 15 m tolerance and 180 m decay length:

`points = round(5000 × exp(−max(0, d − 15) / 180))`

| Distance | Points |
|---:|---:|
| 0–15 m | 5,000 |
| 25 m | 4,730 |
| 50 m | 4,116 |
| 100 m | 3,118 |
| 250 m | 1,355 |
| 500 m | 338 |
| 1,000 m | 21 |
| 1,500 m | 1 |

Use [Turf distance](https://turfjs.org/docs/api/distance) or the same Haversine calculation in the backend. For indoor rounds, use a verified horizontal capture position and optionally allocate 4,500 points to distance, 300 to the correct building, and 200 to the correct floor in that building. Store canonical floor IDs with display labels such as G, 1, or B1.

## Two-person stack

- **Frontend and hosting.** React + TypeScript + Vite on Cloudflare Pages. Free Pages has 500 builds/month and a 25 MiB per-file limit. Static requests are free, and Pages Functions draw on the Workers Free limit of 100,000 requests/day. Vercel Hobby is personal/noncommercial, with 100 GB fast data transfer and 1M function invocations included. Netlify Free has a shared hard cap of 300 credits/month across deploys, compute, bandwidth, and requests. [Vite](https://vite.dev/guide/) · [Pages limits](https://developers.cloudflare.com/pages/platform/limits/) · [Pages Functions pricing](https://developers.cloudflare.com/pages/functions/pricing/) · [Vercel Hobby](https://vercel.com/docs/plans/hobby) · [Netlify pricing](https://www.netlify.com/pricing/)
- **Database and auth.** Supabase Free combines Postgres and Auth with 500 MB DB, 50,000 monthly active users, 5 GB egress, 5 GB cached egress, 1 GB storage, and an inactivity pause after one week. Use one challenge record per Atlanta calendar date and a unique player/challenge or player/round key to prevent duplicate scores. Firebase Spark offers Firestore with 1 GiB storage, 50K reads/day, 20K writes/day, 20K deletes/day, and 10 GiB/month egress. Cloudflare D1 gives 5M rows read/day, 100K written/day, and 5 GB total (500 MB per free DB), with identity handled separately. [Supabase pricing](https://supabase.com/pricing) · [Firebase pricing](https://firebase.google.com/pricing) · [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/)
- **Images.** Start with cacheable WebP images in Supabase Storage. For a larger catalog, R2 Standard includes 10 GB-month, 1M Class A operations/month, 10M Class B/month, and free egress. Use a CDN-backed custom domain for public image delivery when deployed. [Supabase CDN](https://supabase.com/docs/guides/storage/cdn/fundamentals) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/) · [R2 public buckets](https://developers.cloudflare.com/r2/data-access/public-buckets/)
- **GT login.** GT IAM provides campus SSO and GT’s Ivan Allen College describes arranging CAS/SAML for supported apps. Public guidance checked here did not establish self-service eligibility for independent student apps on external hosting. Launch with guest play and Supabase social login for the leaderboard. For GT-only authentication, ask OIT/IAM whether the project can register with a campus sponsor, hosted domain and required identity attributes. Supabase’s built-in SAML SSO is outside its Free tier. [GT IAM](https://iam.gatech.edu/) · [GT CAS/SAML integration guidance](https://webdev.iac.gatech.edu/standards/developer-design-standards/) · [OIT contact](https://oit.gatech.edu/contact-us/) · [Supabase pricing](https://supabase.com/pricing)
- **Anti-cheat.** Keep answer coordinates and the image-to-location index server-side. Send a round ID and opaque randomized image filename. Strip EXIF, GPS, XMP, and other location-bearing metadata during image processing. Accept one server-validated guess per ranked round, compute the score there, and reveal the answer after the accepted submission. Use per-account replay protection and rate limits. A shared daily remains susceptible to players sharing answers outside the app. [Server-side validation](https://cheatsheetseries.owasp.org/cheatsheets/Input_Validation_Cheat_Sheet.html) · [ExifTool metadata documentation](https://exiftool.org/)

## Sources

- [OSM campus relation and member geometry](https://api.openstreetmap.org/api/0.6/relation/3341535/full), [padded area extract](https://api.openstreetmap.org/api/0.6/map?bbox=-84.409,33.768,-84.385,33.784), [ODbL](https://www.openstreetmap.org/copyright)
- [Official interactive map](https://map.gatech.edu/?id=82), [GT Facilities GIS](https://facilities.gatech.edu/maps), [GT Facilities ArcGIS organization](https://gtfacilities.maps.arcgis.com/home/index.html)
- [Protomaps archive and extraction docs](https://docs.protomaps.com/basemaps/downloads), [MapLibre style spec](https://maplibre.org/maplibre-style-spec/)
- Vendor pricing and policy sources are linked in the relevant rows and stack notes.
