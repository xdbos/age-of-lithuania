"""Downloads ESA WorldCover 2021 and resamples it to LKS94 for build_map.py, into ./src."""
import os
os.makedirs("src", exist_ok=True)
import numpy as np, rasterio
from rasterio.warp import reproject, Resampling
from rasterio.transform import from_origin
from concurrent.futures import ThreadPoolExecutor
# ESA WorldCover 2021 -> LKS94 grid, 100 m
W,S,E,N=300000,5970000,682000,6260000; R=100
w,h=(E-W)//R,(N-S)//R
T=from_origin(W,N,R,R)
def one(t):
    u=f"https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{t}_Map.tif"
    o=np.zeros((h,w),'uint8')
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CPL_VSIL_CURL_ALLOWED_EXTENSIONS='.tif'):
        with rasterio.open('/vsicurl/'+u,overview_level=2) as d:
            a=d.read(1); reproject(a,o,src_transform=d.transform,src_crs=d.crs,dst_transform=T,dst_crs='EPSG:3346',resampling=Resampling.mode,src_nodata=0,dst_nodata=0)
    print(t,a.shape,flush=True); return o
out=np.zeros((h,w),'uint8')
with ThreadPoolExecutor(3) as p:
    for o in p.map(one,["N51E018","N51E021","N51E024","N54E018","N54E021","N54E024"]): out=np.where(o>0,o,out)
np.save('src/land.npy',out); print(out.shape,dict(zip(*np.unique(out,return_counts=True))))

# The same at 20 m around each city, as the share of every land class per cell.
import numpy as np, rasterio
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.windows import from_bounds
from rasterio.transform import from_origin
from pyproj import Transformer
from concurrent.futures import ThreadPoolExecutor
C=dict(vilnius=(54.60,25.10,54.80,25.42),kaunas=(54.84,23.77,54.98,24.06),klaipeda=(55.60,21.07,55.79,21.26),siauliai=(55.87,23.20,55.98,23.42),panevezys=(55.69,24.28,55.78,24.45),alytus=(54.36,23.97,54.44,24.12),druskininkai=(53.99,23.92,54.05,24.06))
tr=Transformer.from_crs(4326,3346,always_xy=True)
def go(k):
    s,w,n,e=C[k]; x0,y0=tr.transform(w,s); x1,y1=tr.transform(e,n)
    x0,y0=[int(v//100*100) for v in (x0,y0)]; x1,y1=[int(v//100*100+100) for v in (x1,y1)]
    R=20; W,H=(x1-x0)//R,(y1-y0)//R; T=from_origin(x0,y1,R,R); out=np.zeros((7,H,W),'float32'); cls=[10,30,40,50,60,80,90]
    ll=transform_bounds('EPSG:3346','EPSG:4326',x0,y0,x1,y1)
    tiles={(int(a//3*3),int(b//3*3)) for a in (ll[0],ll[2]) for b in (ll[1],ll[3])}
    with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
        for lo,la in tiles:
            with rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{la:02}E{lo:03}_Map.tif') as d:
                win=from_bounds(*ll,d.transform).intersection(rasterio.windows.Window(0,0,d.width,d.height)).round_offsets().round_lengths(); a=d.read(1,window=win); t=d.window_transform(win)
                for i,c in enumerate(cls):
                    o=np.zeros((H,W),'float32'); reproject((a==c).astype('float32'),o,src_transform=t,src_crs=d.crs,dst_transform=T,dst_crs='EPSG:3346',resampling=Resampling.average); out[i]+=o
    np.savez_compressed(f'src/land_{k}.npz',a=(out.clip(0,1)*255).astype('uint8'),box=(x0,y0,x1,y1)); print(k,W,H,flush=True)
with ThreadPoolExecutor(3) as p: list(p.map(go,C))

# Heights at 100 m, from the Copernicus 30 m elevation model. Open sea has no files and stays at 0.
def high(t):
    n=f"Copernicus_DSM_COG_10_N{t[0]:02}_00_E{t[1]:03}_00_DEM"; o=np.full((h,w),np.nan,'float32')
    try:
        with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR'):
            with rasterio.open(f"/vsicurl/https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif",overview_level=0) as d:
                reproject(d.read(1),o,src_transform=d.transform,src_crs=d.crs,dst_transform=T100,dst_crs='EPSG:3346',resampling=Resampling.bilinear,dst_nodata=np.nan)
    except rasterio.errors.RasterioIOError as e: print(t,'no file:',str(e)[:80],flush=True)
    return o
w,h,T100=(682000-300000)//100,(6260000-5970000)//100,from_origin(300000,6260000,100,100)
heights=np.full((h,w),np.nan,'float32')
with ThreadPoolExecutor(6) as p:
    for o in p.map(high,[(la,lo) for la in range(53,57) for lo in range(20,28)]): heights=np.where(np.isnan(heights),o,heights)
np.save('src/heights.npy',np.nan_to_num(heights)); print('heights',np.nanmin(heights),np.nanmax(heights),'missing',float(np.isnan(heights).mean()))
