# Street-level imagery for Georgia Tech

Checked December 8, 2026. Query bounds in WGS84 are south 33.7690, west −84.4080, north 33.7830, east −84.3860. Counts include nearby blocks inside the rectangle. Raw responses are in [data/raw/imagery](../../data/raw/imagery/).

| Source | Evidence inside the bounds | Cost and reuse |
| --- | --- | --- |
| Google Street View | At least one public roadside panorama at Tech Square. Official car versus Trekker, contributor counts, and interior paths remain unverified. | Metered APIs. Google attribution and map restrictions apply. [GT directions](https://www.scl.gatech.edu/about/visiting) · [Terms](https://cloud.google.com/maps-platform/terms) |
| Mapillary | Count unknown. Image API and tile probes rejected unauthenticated requests. | Free service. CC BY-SA imagery and MIT viewer. [FAQ](https://help.mapillary.com/hc/en-us/articles/8348198426396-Mapillary-FAQ) · [Image license](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data) · [Viewer](https://github.com/mapillary/mapillary-js) |
| KartaView | 191 distinct images returned, zero 360°. Shot May 2016–August 2024. | Public radius lookup succeeded. CC BY-SA 4.0, credit Grab and contributors. [API](https://kartaview.org/doc/faq) · [Terms](https://kartaview.org/terms) |
| Panoramax | Zero images from each of three catalogs. | Public API. License varies by instance. [API](https://docs.panoramax.fr/backend/api/api/) · [Licensing](https://panoramax.gitlab.io/gitlab-profile/backend/install/settings/) |
| Self-capture | Select paths, courtyards and campus landmarks directly. | Budget roughly $550–800 for the camera examples below plus accessories and hosting. Obtain publication rights from contributors. [X5](https://www.techradar.com/cameras/360-cameras/insta360-x5-review) · [Ricoh catalog](https://us.ricoh-imaging.com/collections/theta-cameras) |

## Google Street View

Georgia Tech links a public Street View panorama at [Centergy Parking Garage](https://www.google.com/maps?api=1&map_action=pano&pano=JZ3Uotz8JZIUt5nJ0U_Y5g) via its [Tech Square directions](https://www.scl.gatech.edu/about/visiting). The resolved panorama is at 33.7778468, −84.3899924. One roadside example cannot establish coverage on Tech Walkway, Tech Green, courtyard paths or building interiors. The [keyless metadata probe at 33.7756, −84.3985](https://maps.googleapis.com/maps/api/streetview/metadata?location=33.7756,-84.3985) returned `REQUEST_DENIED`. The public [campus map](https://www.google.com/maps/@33.776,-84.397,16z) can be inspected with Pegman and panorama credits. Google says the credit identifies Google versus an external contributor. Credit alone cannot identify a car versus Trekker. Georgia Tech’s separate YouVisit tour has interactive 360° views, with no game reuse license identified. [Google imagery policy](https://www.google.co.uk/intl/en/streetview/policy/) · [GT tour announcement](https://news.gatech.edu/news/2023/08/15/tech-launches-new-virtual-campus-tour)

US pay-as-you-go, USD per 1,000 events by successive volume tiers after the free cap. Per-SKU monthly caps replaced the $200 monthly credit on March 1, 2025. For standard rows, paid bands end at 100k, 500k, 1M and 5M, with the final rate above 5M. For tiles, bands end at 1M, 5M, 10M and 50M, with the final rate above 50M. [Price schedule](https://developers.google.com/maps/billing-and-pricing/pricing) · [March 2025 change](https://developers.google.com/maps/billing-and-pricing/faq)

| API / SKU | Free per month | Paid rates per 1,000 |
| --- | ---: | --- |
| JS `StreetViewPanorama` / Dynamic Street View | 5,000 | $14 / $11.20 / $8.40 / $4.20 / $1.05 |
| Static Street View / single image at a selected heading | 10,000 | $7 / $5.60 / $4.20 / $2.10 / $0.53 |
| Static API metadata / availability, ID, coordinates and credits | Unlimited | $0, API key required |
| Map Tiles API / Street View Tiles for a custom panorama renderer | 100,000 | $2 / $1.60 / $1.20 / $0.60 / $0.20 |
| JS guess map / Dynamic Maps | 10,000 | $7 / $5.60 / $4.20 / $2.10 / $0.53 |

Dynamic Street View bills per panorama object instantiation. The guess map is separately metered. Tiles are per billable request and a view can require multiple tiles. Metadata is useful for point sampling. Compare returned coordinates with the requested point to avoid counting nearby roads as path coverage. [JS billing FAQ](https://developers.google.com/maps/faq) · [Metadata](https://developers.google.com/maps/documentation/streetview/metadata) · [Tiles](https://developers.google.com/maps/documentation/tile/streetview)

**Terms excerpts and implementation implications**

- Scraping and storage, §3.2.3(a) and (b). Exact excerpts: “export, extract, or otherwise scrape” and “except as expressly permitted”. Google restricts bulk extraction, prefetching and rehosting. The Static API allows retaining panorama IDs, which can still change. The Tiles API specifies cache-header handling and its own policy. [Terms](https://cloud.google.com/maps-platform/terms) · [Static policies](https://developers.google.com/maps/documentation/streetview/policies) · [Tile policies](https://developers.google.com/maps/documentation/tile/policies)
- Guess map, §3.2.3(e). Exact excerpt: “display Street View imagery and non-Google Maps on the same screen”. The JS panorama can render in a standalone container. Pair it with a Google map if the game also presents a guess map. [Terms](https://cloud.google.com/maps-platform/terms) · [Standalone Street View](https://developers.google.com/maps/documentation/javascript/streetview)
- Attribution, §3.2.2(b). Exact excerpt: “will not modify, obscure, or delete such attribution”. Keep logos, copyright and contributor credits visible. For hiding clues, use the documented `addressControl: false` and disable optional navigation via `linksControl` and `clickToGo` where needed. Keep attribution intact, including any location clue present in it. [Terms](https://cloud.google.com/maps-platform/terms) · [Street View options](https://developers.google.com/maps/documentation/javascript/reference/street-view)
- GeoClone and William Tuominiemi’s clone use Google’s Street View and Maps APIs together. OpenStreetGuesser uses a separate open-imagery approach. Repository examples show implementation choices. [GeoClone](https://github.com/SaiPaladugu/geoclone) · [GeoGuessr Clone](https://github.com/WilliamTuominiemi/GeoGuessr-Clone) · [OpenStreetGuesser](https://github.com/louis-e/openstreetguesser)

## Mapillary

The [public campus coverage map](https://www.mapillary.com/app/?lat=33.776&lng=-84.397&z=15) offers a visual check. The [Graph probe](https://graph.mapillary.com/images?bbox=-84.4080,33.7690,-84.3860,33.7830&fields=id,is_pano,captured_at,computed_geometry&limit=100) returned OAuth error 190, and the [campus vector tile probe](https://tiles.mapillary.com/maps/vtp/mly1_public/2/14/4351/6556) returned HTTP 403 with an empty body. Once an app client token exists, run the request below, subdivide into smaller boxes if search fails or saturates, follow pagination, dedupe by ID, and use `is_pano` and `captured_at` for the inventory. For visual verification, check the same tile URL with `?access_token=TOKEN` and inspect routes on interior paths. The reported limits are 10,000 searches/min/app, 60,000 entity calls/min/app and 50,000 tile requests/day. Actual throttling and daily tile quota scope remain unverified. [API documentation](https://www.mapillary.com/developer/api-documentation/) · [Rendered API reference snapshot](https://github.com/survos/mapillary/blob/main/docs/api-contract.md) · [Tile quota discussion](https://forum.mapillary.com/t/50-000-requests-day-rate-limit-scope/10644)

```sh
curl -H "Authorization: OAuth ${MAPILLARY_TOKEN}" \
  'https://graph.mapillary.com/images?bbox=-84.4080,33.7690,-84.3860,33.7830&fields=id,is_pano,captured_at,computed_geometry&limit=100'
```

Images can be used in a game under CC BY-SA, including commercial use. Credit the creator, link the image and license, mark changes, and apply share-alike to distributed adaptations of the images. MapillaryJS is an MIT-licensed WebGL viewer that accepts an access token and image ID. [Attribution instructions](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) · [MapillaryJS](https://github.com/mapillary/mapillary-js)

## KartaView and Panoramax query results

- **KartaView.** The [bbox variant](https://api.kartaview.org/2.0/photo/?bLeft=33.7690,-84.4080&tRight=33.7830,-84.3860&itemsPerPage=100&page=1) returned `Restricted access!`. Twelve successful [500 m radius calls](https://api.kartaview.org/2.0/photo/?lat=33.770&lng=-84.388&radius=500) used latitudes 33.770, 33.776 and 33.782 and longitudes −84.406, −84.400, −84.394 and −84.388. Their circles cover the rectangle and every response reported `hasMoreData: false`. There were 219 rows, 201 unique IDs, and 191 unique images after filtering raw GPS to the exact bounds, across 39 sequences. All 191 report `projection: PLANE` and neither wrap flag is set. Capture dates span 2016-05-14 to 2024-08-23, with five images on the latest date. Treat these as observed API results and screen sequences for repeated views before counting playable locations. The terms permit reuse with CC BY-SA 4.0 and credit to Grab and KartaView contributors. [Terms](https://kartaview.org/terms)
- **Panoramax.** Each search returned zero features from the [federation](https://api.panoramax.xyz/api/search?bbox=-84.4080,33.7690,-84.3860,33.7830&limit=100), [OSM France](https://panoramax.openstreetmap.fr/api/search?bbox=-84.4080,33.7690,-84.3860,33.7830&limit=100), and [IGN](https://panoramax.ign.fr/api/search?bbox=-84.4080,33.7690,-84.3860,33.7830&limit=100). Thus zero 360° results and no capture dates in those catalogs. Other instances can have separate catalogs. OSM France uses CC BY-SA 4.0 and IGN uses Etalab 2.0. Use the returned license link for any future finds. [Instances and licenses](https://wiki.openstreetmap.org/wiki/Panoramax) · [Server license settings](https://panoramax.gitlab.io/gitlab-profile/backend/install/settings/)

## Self-capture

- **Camera.** Use an Insta360 X5 as the baseline ($549.99 US launch price), consider X6 if its replaceable-lens and battery improvements justify $669.99 US standard-bundle pricing, or use a Ricoh Theta X for stills and built-in GPS (about $800 reference retail price). These are reference prices, with live stock and checkout prices unverified. I found no confirmed 360° checkout listing at Georgia Tech in the public Gadgets, Gadgets Pro or XR pages. The library’s general reservation program requires 48 hours’ lead time and lists a three-day maximum loan. [X5 review](https://www.techradar.com/cameras/360-cameras/insta360-x5-review) · [X6 comparison](https://www.techradar.com/cameras/360-cameras/insta360-x6-vs-insta360-x5) · [Ricoh catalog](https://us.ricoh-imaging.com/collections/theta-cameras) · [Theta X GPS](https://www.digitalcameraworld.com/buying-guides/best-360-cameras) · [Gadgets](https://libcal.library.gatech.edu/reserve/gadgets) · [Gadgets Pro](https://libcal.library.gatech.edu/reserve/gadgetspro) · [XR equipment](https://libguides.library.gatech.edu/extended_reality/equipment)
- **Capture and publish.** Walk preplanned loops with a monopod, timer and numbered stops. Sync camera and phone clocks, record a separate phone GPX track and verify pins against the actual stopping points. Export stitched 2:1 equirectangular JPEGs from Insta360 Studio. Retain originals and GPS privately, strip GPS from served assets and keep scoring coordinates server-side. Batch redaction with AGPL-3.0 pii-blur or MIT sgblur with a separate face/plate detector, then review the seam and all viewing angles manually. Validate detector weights and licenses before adopting a pipeline. [GPS export](https://onlinemanual.insta360.com/x5/en-us/operating_tutorials/clips/gps) · [Photo format](https://onlinemanual.insta360.com/x6/en-us/operating-tutorials/file-info/xmp) · [pii-blur](https://github.com/future-mine/pii-blur) · [sgblur](https://github.com/cquest/sgblur)
- **Viewer.** Pannellum (MIT) is the simplest starting point for single-station rounds. Photo Sphere Viewer (MIT) supports a richer plugin ecosystem. Marzipano (Apache-2.0) is an option for multiresolution tiling. [Pannellum](https://github.com/mpetroff/pannellum) · [Photo Sphere Viewer](https://github.com/mistic100/Photo-Sphere-Viewer) · [Marzipano](https://github.com/google/marzipano)
- **Effort estimate.** Budget 3–5 minutes per station for walking and shooting and 2–4 minutes for export, geotag review, privacy QA and curation. That is roughly 25–75 person-hours for 300–500 locations, plus 4–8 hours for setup and reshoots. These are planning assumptions. Time a 30-stop pilot before scheduling the full shoot.

## Recommendation

**MVP rank** is 1. self-capture 30–50 varied stops, 2. curate verified KartaView stills if hardware is delayed, 3. promote Mapillary if a token audit finds good interior coverage, 4. Google if the team chooses a Google guess map and accepts metering, 5. Panoramax for future contributions. Self-capture provides essential pedestrian landmarks and gives the team control over clues, framing and publication. KartaView can support a quick still-image prototype with source credits. [KartaView terms](https://kartaview.org/terms) · [Google terms](https://cloud.google.com/maps-platform/terms)

**v1 rank** is 1. expand self-capture to 300–500 curated stops, 2. fill verified gaps with Mapillary panoramas, 3. use KartaView stills for a separate archival round pool, 4. Google as a Google-map-backed option if coverage proves worthwhile, 5. Panoramax as an optional publishing destination. Keep an image-level attribution and license manifest for externally sourced rounds. [Mapillary license](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data) · [Panoramax licensing](https://panoramax.gitlab.io/gitlab-profile/backend/install/settings/)

## Sources

- Google [global pricing](https://developers.google.com/maps/billing-and-pricing/pricing), [platform terms](https://cloud.google.com/maps-platform/terms), [Static API policy](https://developers.google.com/maps/documentation/streetview/policies), [Tiles policy](https://developers.google.com/maps/documentation/tile/policies), and [GT Tech Square directions](https://www.scl.gatech.edu/about/visiting).
- Mapillary [developer documentation](https://www.mapillary.com/developer/api-documentation/), [image license](https://help.mapillary.com/hc/en-us/articles/115001770409-CC-BY-SA-license-for-open-data), and [viewer](https://github.com/mapillary/mapillary-js).
- KartaView [API documentation](https://kartaview.org/doc) and [terms](https://kartaview.org/terms). Panoramax [API docs](https://docs.panoramax.fr/backend/api/api/) and [instance catalog](https://wiki.openstreetmap.org/wiki/Panoramax).
- Georgia Tech [Gadgets](https://library.gatech.edu/spaces-technology/gadgets), [tour announcement](https://news.gatech.edu/news/2023/08/15/tech-launches-new-virtual-campus-tour), and [XR equipment](https://libguides.library.gatech.edu/extended_reality/equipment). Camera, workflow and viewer references are linked above.

## Update: Mapillary measured with a client token (2026-12-08)

With a client token, the Graph API image search (`/images?bbox=…`) still returned zero rows. It did the same for a small downtown San Francisco box, so the search endpoint itself returns nothing; campus has imagery. The counts below come from decoding the z14 coverage tiles (`tiles.mapillary.com/maps/vtp/mly1_public/2/14/{x}/{y}`, layer `image`) and keeping only points inside the OSM campus polygon (`data/osm/campus_boundary.geojson`). Raw output: `data/raw/imagery/mapillary-campus-images.json` (gitignored).

| Measure | Inside campus polygon |
|---|---:|
| Images | 7,692 in 272 sequences, spread over 142 cells of about 100 m |
| Captured on foot (`foot=true`) | 2,726 in 63 sequences over 71 cells. By year: 2014: 536, 2015: 431, 2018: 17, 2022: 1,204, 2023: 114, 2024: 424 |
| 360° panoramas (`is_pano`) | 33 in 5 sequences / 5 cells (2017: 11, 2025: 22) |
| Capture years (all images) | 2014–2026; largest batches 2014 (1,709), 2019 (1,469), 2022 (1,218) |

Conclusion: Mapillary is a real secondary source of **still** rounds on walkways (CC BY-SA, credit each image), but not of panoramas. It does not change the plan to self-capture 360° imagery.
