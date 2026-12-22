"""Sorts the OpenStreetMap file of Lithuania into 10 km squares for the close-up map.
Usage: python tools/fetch_detail.py <lithuania.osm.pbf from download.geofabrik.de> <output folder>
Writes <i>_<j>.jsonl (i, j = LKS94 metres / 10000), one record per line: ["b", tags, rings] building, ["p", highway, points] small road or path,
["t", points] trees, ["a", water|wood|grass|paved|crops|built, rings] area (in every square it touches). Rings and points are x, y, x, y... Needs: osmium, pyproj.
"""
import json, os, sys
from array import array
from collections import Counter, defaultdict
import osmium
from pyproj import Transformer

PBF, OUT = sys.argv[1:3]
CELL = 10000
lks = Transformer.from_crs(4326, 3346, always_xy=True)
PATHS = {"service", "footway", "path", "pedestrian", "steps", "track", "cycleway", "residential", "unclassified", "living_street", "tertiary", "secondary", "primary"}
KEYS = ("natural", "waterway", "landuse", "leisure", "place", "highway", "amenity")
AREAS = {("natural", "water"): "water", ("waterway", "riverbank"): "water", ("landuse", "reservoir"): "water", ("landuse", "basin"): "water", ("natural", "wood"): "wood", ("landuse", "forest"): "wood", ("natural", "scrub"): "wood",
         **{("leisure", v): "grass" for v in ("park", "garden", "pitch", "golf_course", "playground")}, **{("landuse", v): "grass" for v in ("grass", "meadow", "cemetery", "recreation_ground", "village_green", "allotments")}, ("natural", "grassland"): "grass", ("natural", "wetland"): "grass",
         ("place", "square"): "paved", ("highway", "pedestrian"): "paved", ("amenity", "parking"): "paved", ("landuse", "farmland"): "crops", ("landuse", "residential"): "built"}
KEEP = ("building", "building:levels", "height", "amenity")

os.makedirs(OUT, exist_ok=True)
if any(f.endswith(".jsonl") for f in os.listdir(OUT)): sys.exit(f"{OUT} already holds squares; empty it first")
lon, lat, waiting, count = array("d"), array("d"), [], Counter()


def take(nodes):  # remembers the points of one line and returns how many
    n = 0
    for p in nodes:
        q = p.location
        if q.valid(): lon.append(q.lon); lat.append(q.lat); n += 1
    return n


def flush():
    x, y = lks.transform(lon, lat); at, files = 0, defaultdict(list)
    for kind, what, sizes in waiting:
        rings, first = [], at
        for n in sizes: rings.append([round(v, 1) for p in zip(x[at:at + n], y[at:at + n]) for v in p]); at += n
        n = sizes[0]; xs, ys = x[first:first + n], y[first:first + n]
        if kind == "a": cells = [(i, j) for i in range(int(min(xs) // CELL), int(max(xs) // CELL) + 1) for j in range(int(min(ys) // CELL), int(max(ys) // CELL) + 1)]
        elif kind == "p": cells = {(int(a // CELL), int(b // CELL)) for a, b in zip(xs, ys)}
        else: cells = [(int(sum(xs) / n // CELL), int(sum(ys) / n // CELL))]
        line = json.dumps([kind, rings[0]] if kind == "t" else [kind, what, rings[0] if kind == "p" else rings], ensure_ascii=False, separators=(",", ":"))
        for c in cells: files[c].append(line)
    for (i, j), rows in files.items():
        with open(f"{OUT}/{i}_{j}.jsonl", "a", encoding="utf8", newline="\n") as f: f.write("\n".join(rows) + "\n")
    del lon[:], lat[:]; waiting.clear()


def add(kind, what, *lines):
    sizes = [take(p) for p in lines]
    if sizes[0] < (1 if kind == "t" else 2):
        if sum(sizes): del lon[-sum(sizes):], lat[-sum(sizes):]
        return
    waiting.append((kind, what, sizes)); count[kind] += 1
    if len(lon) > 1500000: flush()


wanted = osmium.filter.KeyFilter("building", *KEYS)
for o in osmium.FileProcessor(PBF).with_areas(wanted).with_filter(wanted):
    t = o.tags
    if o.is_node():
        if t.get("natural") == "tree": add("t", None, [o])
    elif o.is_way():
        ref = t.get("ref", "").split(";")[0].strip()
        if t.get("highway") in PATHS and "tunnel" not in t and "indoor" not in t and t.get("area") != "yes" and not (ref.isdigit() or ref[:1] == "A" and ref[1:].isdigit()): add("p", t["highway"], o.nodes)  # numbered roads are in map.json
    elif o.is_area():
        kind = None if "building" in t else next((AREAS[k, t.get(k)] for k in KEYS if (k, t.get(k)) in AREAS), None)
        if "building" in t or kind:
            for ring in o.outer_rings(): add("a" if kind else "b", kind or {k: t[k] for k in KEEP if k in t}, ring, *o.inner_rings(ring))
flush()
print(dict(count), len(os.listdir(OUT)), "squares")
