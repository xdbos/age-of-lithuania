"""Downloads ESA WorldCover 2021 at 200 m for the lands around Lithuania, shown dimmed as "unscouted lands". Usage: python tools/fetch_land_wide.py <raw folder>
Writes land_wide.npy: share (0-255) of forest, crops and water for the whole picture of build_map.py, rim included. Needs: numpy, rasterio.
"""
import sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np, rasterio
from rasterio.transform import from_origin
from rasterio.warp import Resampling, reproject

W, N, w, h = 230000, 6290000, 2410, 1750
TILES = [(la, lo) for la in (51, 54) for lo in (18, 21, 24, 27)]


def read(tile):
    try: d = rasterio.open("/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{:02}E{:03}_Map.tif".format(*tile), overview_level=3)
    except rasterio.errors.RasterioIOError as e:
        if "404" in str(e): return None  # open sea has no picture
        raise
    with d: return d.read(1), d.transform, d.crs


with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN="EMPTY_DIR"), ThreadPoolExecutor(4) as pool: parts = [p for p in pool.map(read, TILES) if p]
out = np.zeros((4, h, w), "float32")
for a, transform, crs in parts:
    for i, wanted in enumerate((a == 10, a == 40, a == 80, a > 0)):
        part = np.zeros((h, w), "float32"); reproject(wanted.astype("float32"), part, src_transform=transform, src_crs=crs, dst_transform=from_origin(W, N, 200, 200), dst_crs="EPSG:3346", resampling=Resampling.average); out[i] = np.maximum(out[i], part)
out[2] = np.maximum(out[2], out[3] < .5)  # nothing mapped is open sea
np.save(f"{sys.argv[1]}/land_wide.npy", (out[:3].clip(0, 1) * 255).astype("uint8")); print(len(parts), "tiles", out.mean((1, 2)))
