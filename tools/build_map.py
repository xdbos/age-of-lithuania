"""Turns the raw downloads into public/data. Usage: python tools/build_map.py <folder with raw files>

Raw files: Copernicus heights (heights.npy), OpenStreetMap extracts from Overpass (border, roads, rivers, places, city_<name>.json) and
ESA WorldCover 2021 resampled to LKS94 (land.npy at 100 m, land_<name>.npz at 20 m, land_wide.npy at 200 m).
Needs: numpy, pillow, pyproj, rasterio. All output coordinates are LKS94 metres.
"""
import json, math, sys
from collections import defaultdict
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from pyproj import Transformer

SRC, OUT = sys.argv[1], "public/data"
W, S, E, N = 300000, 5970000, 682000, 6260000
CITIES = {"vilnius": "Vilnius", "kaunas": "Kaunas", "klaipeda": "Klaipėda", "siauliai": "Šiauliai", "panevezys": "Panevėžys", "alytus": "Alytus", "druskininkai": "Druskininkai"}
lks = Transformer.from_crs(4326, 3346, always_xy=True)
load = lambda n: json.load(open(f"{SRC}/{n}.json", encoding="utf8"))["elements"]


def project(geom):
    x, y = lks.transform([p["lon"] for p in geom], [p["lat"] for p in geom])
    return list(zip(x, y))


def simplify(p, tol):
    if len(p) < 3: return p
    keep, stack = {0, len(p) - 1}, [(0, len(p) - 1)]
    a = np.array(p)
    while stack:
        i, j = stack.pop()
        if j - i < 2: continue
        d = a[j] - a[i]; v = a[i + 1:j] - a[i]; L = math.hypot(*d)
        dist = abs(d[0] * v[:, 1] - d[1] * v[:, 0]) / L if L > 1e-6 else np.hypot(v[:, 0], v[:, 1])
        k = int(dist.argmax())
        if dist[k] > tol: k += i + 1; keep.add(k); stack += [(i, k), (k, j)]
    return [p[i] for i in sorted(keep)]


def chain(ways):
    """Joins ways that share end points into long lines, always taking the straightest continuation."""
    key = lambda q: (round(q[0]), round(q[1]))
    for oneway in (True, False):
        group = [w["pts"] for w in ways if w["one"] == oneway]
        ends = defaultdict(list)
        for i, p in enumerate(group):
            ends[key(p[0])].append((i, False))
            if not oneway: ends[key(p[-1])].append((i, True))
        used = set()

        def extend(line):
            while True:
                tail, best = line[-1], None
                d0 = math.atan2(tail[1] - line[-2][1], tail[0] - line[-2][0])
                for i, rev in ends[key(tail)]:
                    if i in used: continue
                    p = group[i][::-1] if rev else group[i]
                    turn = abs((math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]) - d0 + math.pi) % (2 * math.pi) - math.pi)
                    if turn < 1.9 and (best is None or turn < best[0]): best = (turn, i, p)
                if not best: return line
                used.add(best[1]); line = line + best[2][1:]

        starts = {key(p[-1]) for p in group}
        for i in sorted(range(len(group)), key=lambda i: key(group[i][0]) in starts):  # begin at real starts first
            if i in used: continue
            used.add(i); line = extend(list(group[i]))
            if not oneway: line = extend(line[::-1])
            yield oneway, line


def pack(p):  # first point absolute, then deltas
    q = [(round(x), round(y)) for x, y in p]
    q = [q[0]] + [b for a, b in zip(q, q[1:]) if a != b]
    return [c for a, b in zip([(0, 0)] + q, q) for c in (b[0] - a[0], b[1] - a[1])]


def lines(elements, level, tol):
    groups = defaultdict(list)
    for e in elements:
        t, pts = e["tags"], project(e["geometry"])
        if len(pts) < 2: continue
        one = t.get("oneway") in ("yes", "1", "-1") or t["highway"].startswith("motorway") or t.get("junction") == "roundabout"
        if t.get("oneway") == "-1": pts = pts[::-1]
        ref, lv = level(t)
        if lv is not None: groups[ref, lv].append({"pts": pts, "one": one})
    out = []
    for (ref, lv), ways in groups.items():
        for one, line in chain(ways):
            q = pack(simplify(line, tol))
            if len(q) > 3: out.append([ref, lv, int(one), q])
    return out


def road_level(t):
    ref = t["ref"].split(";")[0].strip()
    if ref.startswith("A") and ref[1:].isdigit(): return ref, 0
    if ref.isdigit(): return ref, 1 if len(ref) == 3 else 2
    return ref, None


def street_level(t):
    if "ref" in t and road_level(t)[1] is not None and not t["highway"].endswith("_link"): return "", None  # already a numbered road
    return "", {"motorway": 3, "trunk": 3, "primary": 3, "secondary": 4, "tertiary": 5}.get(t["highway"].split("_")[0], 6 if not t["highway"].endswith("_link") else 5)


def burn_rivers(water, box, res, widths):
    im = Image.new("L", (water.shape[1] * 2, water.shape[0] * 2)); d = ImageDraw.Draw(im)
    for e in rivers:
        w = widths(e["tags"]["name"]) * 2 / res
        d.line([((x - box[0]) * 2 / res, (box[3] - y) * 2 / res) for x, y in e["pts"]], fill=255, width=max(1, round(w)), joint="curve")
    return np.maximum(water, np.asarray(im.resize((water.shape[1], water.shape[0]), Image.BOX)))


def save_land(name, panels):  # panels stacked vertically in one grey image: forest, crops, water, built-up, inside
    Image.fromarray(np.vstack(panels).astype("uint8")).save(f"{OUT}/{name}.webp", quality=82, method=6)


rivers = load("rivers")
for r in rivers: r["pts"] = project(r["geometry"])

# --- country land cover, 200 m -------------------------------------------------
land = np.load(f"{SRC}/land.npy")
half = lambda m: m.reshape(m.shape[0] // 2, 2, m.shape[1] // 2, 2).mean((1, 3)) * 255
box = (W, S, E, N)
water = burn_rivers(half(land == 80), box, 200, lambda n: 300 if n == "Nemunas" else 230 if n == "Neris" else 150)
PAD, WEST = 150, 350  # cells; more on the sea side
mask = Image.new("L", (land.shape[1] // 2 + WEST + PAD, land.shape[0] // 2 + 2 * PAD)); d = ImageDraw.Draw(mask)
rel = next(e for e in load("border") if e["type"] == "relation")
segs = [project(m["geometry"]) for m in rel["members"] if m["type"] == "way" and m["role"] == "outer"]
ring = segs.pop(0)
while segs:
    near = lambda q: math.hypot(q[0] - ring[-1][0], q[1] - ring[-1][1])
    i = min(range(len(segs)), key=lambda i: min(near(segs[i][0]), near(segs[i][-1])))
    s = segs.pop(i); ring += s if near(s[0]) <= near(s[-1]) else s[::-1]
d.polygon([((x - W) / 200 + WEST, (N - y) / 200 + PAD) for x, y in ring], fill=255)
pad = lambda m: np.pad(m, ((PAD, PAD), (WEST, PAD)), mode="edge")  # room for the fog of war around the border
row, col = np.mgrid[0:mask.height, 0:mask.width]
y, x = N + (PAD - row) * 200, W + (col - WEST) * 200
wobble = .10 * np.sin(x / 9000 + y / 14000) + .07 * np.sin(y / 5200 - x / 11000)
sea = (pad(water) > 127) & (x < 322000) & (np.abs((322000 - x) / 72000) ** 3 + np.abs((y - 6188000) / 57000) ** 3 + wobble < 1)  # open water off the coast, so arriving ships can be seen
mask = Image.fromarray(np.maximum(np.asarray(mask), sea * 255).astype("uint8"))
inside = np.asarray(mask, "float32") / 255
fog = np.asarray(mask.filter(ImageFilter.GaussianBlur(38)), "float32") / 255
inside = np.where(inside > .5, 1, np.clip(fog * 1.6, 0, .8)) * 255  # 1 inside, then a ramp that fades into the dark
inside = np.asarray(Image.fromarray(inside.astype("uint8")).filter(ImageFilter.GaussianBlur(2)))
wide = np.load(f"{SRC}/land_wide.npy").astype("float32")  # the lands around, from fetch_land_wide.py
def framed(m, rim):
    rim = rim.copy(); rim[PAD:PAD + m.shape[0], WEST:WEST + m.shape[1]] = m; return rim
save_land("land", [framed(half(land == 10), wide[0]), framed(half(land == 40), wide[1]), framed(water, wide[2]), framed(half(land == 50), wide[0] * 0), inside])

# --- hills: how much each slope faces the light, 128 = flat. Light comes from the right, like on the sprites. ---
def blur(a, s):
    k = np.exp(-.5 * (np.arange(-3 * s, 3 * s + 1) / s) ** 2); k /= k.sum(); r = len(k) // 2
    for ax in (0, 1):
        p = np.pad(a, [(r, r) if i == ax else (0, 0) for i in (0, 1)], mode="edge"); n = a.shape[ax]
        a = sum(w * np.take(p, range(i, i + n), axis=ax) for i, w in enumerate(k)).astype("float32")
    return a
ground_h = np.load(f"{SRC}/heights.npy") - 13 * blur((land == 10).astype("float32"), 1)  # the model includes treetops
def facing(a): gy, gx = np.gradient(a, 100); return -(gx * .87 - gy * .5)
slope = facing(blur(ground_h, 2)) * 9 + facing(blur(ground_h, 8)) * 38
shade = (np.tanh(slope) * 127 + 128).reshape(land.shape[0] // 2, 2, land.shape[1] // 2, 2).mean((1, 3))
Image.fromarray(np.pad(shade, ((PAD, PAD), (WEST, PAD)), constant_values=128).astype("uint8")).save(f"{OUT}/hills.webp", quality=85, method=6)

# --- cities --------------------------------------------------------------------
cities = []
for key, name in CITIES.items():
    z = np.load(f"{SRC}/land_{key}.npz"); a, b = z["a"].astype("float32"), [int(v) for v in z["box"]]
    built = np.asarray(Image.fromarray(a[3].astype("uint8")).filter(ImageFilter.GaussianBlur(2.2)), "float32") * 1.5
    save_land(f"land_{key}", [a[0], a[2], burn_rivers(a[5], b, 20, lambda n: 30), built.clip(0, 255)])
    streets = lines(load(f"city_{key}"), street_level, 1.5)  # streets must fit between the real buildings
    cities.append({"key": key, "name": name, "box": b, "size": [a.shape[2], a.shape[1]], "streets": streets})
    print(key, len(streets), "streets")

towns = []
for e in load("places"):
    x, y = lks.transform(e["lon"], e["lat"])
    towns.append([e["tags"].get("name", ""), round(x), round(y), int("".join(c for c in e["tags"].get("population", "0") if c.isdigit()) or 0)])
towns = sorted((t for t in towns if t[0]), key=lambda t: -t[3])[:110]
roads = lines(load("roads"), road_level, 2)
print(len(roads), "road lines", sum(len(r[3]) // 2 for r in roads), "points")
json.dump({"box": [W - WEST * 200, S - PAD * 200, E + PAD * 200, N + PAD * 200], "size": [inside.shape[1], inside.shape[0]], "roads": roads, "cities": cities, "towns": towns}, open(f"{OUT}/map.json", "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))
