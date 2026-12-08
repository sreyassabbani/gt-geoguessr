"""Export campus layers from osmtogeojson-converted OSM API responses.

Usage: python3 scripts/export_campus_osm.py boundary.geojson bbox.geojson
Requires Shapely 2. The two inputs come from relation/3341535/full and map.
"""

import json
import sys
from collections import Counter
from pathlib import Path

from shapely.geometry import mapping, shape

boundary_file, extract_file = map(Path, sys.argv[1:])
features = json.loads(extract_file.read_text())["features"]
boundary = next(
    feature for feature in json.loads(boundary_file.read_text())["features"]
    if feature["id"] == "relation/3341535"
)
campus = shape(boundary["geometry"])
assert campus.is_valid and campus.geom_type == "MultiPolygon"

buildings = []
paths = []
path_types = {"footway", "pedestrian", "path", "steps", "corridor"}
for feature in features:
    tags = feature["properties"]
    geometry = shape(feature["geometry"])
    if tags.get("tainted") or not geometry.is_valid:
        continue
    if tags.get("building") not in (None, "no") and campus.covers(geometry):
        buildings.append(feature)
    if (feature["id"].startswith("way/") and tags.get("highway") in path_types
            and geometry.intersects(campus)):
        if geometry.geom_type == "Polygon":
            clipped = geometry.intersection(campus)
            if clipped.area == 0:
                continue
        else:
            clipped = geometry.intersection(campus)
            if clipped.length == 0:
                continue
        paths.append({**feature, "geometry": mapping(clipped)})

output = Path("data/osm")
output.mkdir(parents=True, exist_ok=True)
for name, layer in [
    ("campus_boundary", [boundary]), ("buildings", buildings), ("paths", paths)
]:
    filename = output / f"{name}.geojson"
    filename.write_text(json.dumps({
        "type": "FeatureCollection",
        "attribution": "© OpenStreetMap contributors, ODbL 1.0",
        "license": "https://www.openstreetmap.org/copyright",
        "features": layer,
    }, ensure_ascii=False, separators=(",", ":")) + "\n")

print("Boundary bounds", campus.bounds)
print("Boundary components and holes", len(campus.geoms), sum(len(p.interiors) for p in campus.geoms))
print("Buildings, named", len(buildings), sum(bool(f["properties"].get("name")) for f in buildings))
print("Building geometries", Counter(f["geometry"]["type"] for f in buildings))
print("Paths", Counter(f["properties"]["highway"] for f in paths))
