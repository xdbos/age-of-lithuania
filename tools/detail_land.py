"""Draws the 10 m ground pictures used close up, one per 10 km square: exact water, woods and parks from OpenStreetMap over the 20 m land cover.
Usage: python tools/detail_land.py <raw folder> <squares folder> [i_j ...]   (squares from fetch_detail.py; without i_j it makes the whole country)
Raw folder: land20.npy = ESA WorldCover 2021 class codes at 20 m in LKS94, north up, 0 = no data (open sea), and land20_box.npy = its W, S, E, N in metres.
Writes public/data/ground/<i>_<j>.webp (i, j = LKS94 metres / 10000): four grey panels stacked vertically: forest, crops, water, built-up.
"""
import json, os, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

SRC, CELLS = sys.argv[1:3]
OUT, N, QUALITY, SS = "public/data/ground", 1000, 70, 3
RES, PAD = 10000 / N, 1000  # metres; everything is drawn with a margin and cropped, so neighbours match
n = round((10000 + 2 * PAD) / RES)
image = lambda a: Image.fromarray(a.clip(0, 255).astype("uint8"))
smooth = lambda a, r: np.asarray(image(a).filter(ImageFilter.GaussianBlur(r)), "float32")
up = lambda a: np.asarray(image(a).resize((n, n), Image.BICUBIC), "float32")


def cover(areas, W, N_):  # share of every pixel covered by these areas
    size = n * SS; out = Image.new("L", (size, size))
    for rings in areas:
        px = [np.column_stack([(np.array(r[::2]) - W) / RES * SS, (N_ - np.array(r[1::2])) / RES * SS]) for r in rings]
        x0, y0 = np.maximum(px[0].min(0).astype(int) - 1, 0).tolist(); x1, y1 = np.minimum(px[0].max(0).astype(int) + 2, size).tolist()
        if x1 <= x0 or y1 <= y0: continue
        m = Image.new("L", (x1 - x0, y1 - y0)); g = ImageDraw.Draw(m)
        for i, p in enumerate(px):
            if len(p) > 2: g.polygon((p - (x0, y0)).ravel().tolist(), fill=0 if i else 255)
        out.paste(255, (x0, y0), m)
    return np.asarray(out.resize((n, n), Image.BOX), "float32") / 255


def square(ij):
    i, j = ij; W, top = i * 10000 - PAD, (j + 1) * 10000 + PAD
    rows = set()  # an area is listed in every square it touches; the neighbours fill the margin
    for f in (f"{CELLS}/{a}_{b}.jsonl" for a in (i - 1, i, i + 1) for b in (j - 1, j, j + 1)):
        if os.path.exists(f):
            with open(f, encoding="utf8") as h: rows.update(r for r in h if r.startswith('["a"'))
    areas = {k: [] for k in ("water", "wood", "grass", "paved", "crops", "built")}
    for r in rows: _, kind, rings = json.loads(r); areas[kind].append(rings)
    del rows
    wet, wood, grass, paved, fields, homes = (cover(areas.pop(k), W, top) for k in list(areas))

    box = np.load(f"{SRC}/land20_box.npy"); c, r, k = (W - box[0]) // 20, (box[3] - top) // 20, (10000 + 2 * PAD) // 20
    land = np.array(np.load(f"{SRC}/land20.npy", mmap_mode="r")[r:r + k, c:c + k]); share = lambda *v: np.isin(land, v) * 255.
    forest, crops, water, houses = up(smooth(share(10), .6)), up(smooth(share(40), .6)), up(smooth(share(80, 0), .6)), share(50)
    built, town = up(smooth(houses, 4)) * 1.5, ((up(smooth(houses, 10)) / 255 - .04) / .1).clip(0, 1)

    near = np.asarray(image(wet * 255).filter(ImageFilter.MaxFilter(9)), "float32") / 255
    core = image((smooth(water * (1 - wet), 60 / RES) > 235) * 255).filter(ImageFilter.MaxFilter(2 * round(120 / RES) + 1))
    water = np.maximum(wet * 255, water * np.where(np.asarray(core) > 0, 1, (1 - near) * .6))  # the coarse picture only counts where no exact shape is close, or on wide water without a shape: the sea, lakes abroad
    forest = np.maximum(forest * (.95 - .3 * town) * (1 - grass * .6), wood * 230) * (1 - wet)  # below .75 is drawn as thin town trees
    crops = np.maximum(crops, fields * 230 * (1 - forest / 255)) * (1 - grass) * (1 - paved) * (1 - wood) * (1 - wet)
    built = np.maximum(np.maximum(built, homes * 45) * (1 - np.maximum(grass, wood) * .9), paved * 255) * (1 - wet)
    p = round(PAD / RES)
    image(np.concatenate([a[p:-p, p:-p] for a in (forest, crops, water, built)])).save(f"{OUT}/{i}_{j}.webp", quality=QUALITY, method=4)
    return os.path.getsize(f"{OUT}/{i}_{j}.webp")


def visible():  # squares with explored land or sea
    m = json.load(open("public/data/map.json", encoding="utf8")); (W, _, _, top), (w, h) = m["box"], m["size"]
    y, x = np.nonzero(np.asarray(Image.open("public/data/land.webp").convert("L"))[4 * h:] > 225)
    return sorted(set(zip(((W + (x + .5) * 200) // 10000).astype(int).tolist(), ((top - (y + .5) * 200) // 10000).astype(int).tolist())))


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    todo = [tuple(map(int, a.split("_"))) for a in sys.argv[3:]] or visible()
    with Pool(4) as pool: sizes = pool.map(square, todo, chunksize=4)
    print(len(sizes), "squares", round(sum(sizes) / 1e6, 1), "MB")
