"""Downloads ESA WorldCover 2021 at 20 m for Lithuania, the coarse base of detail_land.py. Usage: python tools/fetch_land20.py <raw folder>
Writes land20.npy and land20_box.npy. Needs: numpy, pillow, rasterio.
"""
import numpy as np, rasterio, sys, time
from rasterio.warp import reproject, Resampling, transform_bounds
from rasterio.windows import from_bounds, Window
from rasterio.transform import from_origin
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
box=(230000,5940000,712000,6290000)
im=np.asarray(Image.open('public/data/land.webp').convert('L')); h=im.shape[0]//5; m=im[4*h:]>225
ys,xs=np.nonzero(m); sq={(int((box[0]+x*200)//10000),int((box[3]-(y+.5)*200)//10000)) for x,y in set(zip((xs//10*10).tolist(),(ys//10*10).tolist()))}
i=[a for a,_ in sq]; j=[b for _,b in sq]; print(im.shape,len(sq),min(i),max(i),min(j),max(j),flush=True)
W,So,E,N=min(i)*10000-2000,min(j)*10000-2000,max(i)*10000+12000,max(j)*10000+12000
out=np.lib.format.open_memmap(sys.argv[1]+'/land20.npy','w+','uint8',((N-So)//20,(E-W)//20)); np.save(sys.argv[1]+'/land20_box.npy',[W,So,E,N])
def go(b):
    x,y=b; w,hh=min(50000,E-x),min(50000,y-So); T=from_origin(x,y,20,20); o=np.zeros((hh//20,w//20),'uint8')
    L=transform_bounds(3346,4326,x-200,y-hh-200,x+w+200,y+200)
    for lo in range(int(L[0]//3*3),int(L[2])+1,3):
        for la in range(int(L[1]//3*3),int(L[3])+1,3):
            for t in range(4):
                try:
                    with rasterio.open(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{la:02}E{lo:03}_Map.tif',overview_level=0) as d:
                        win=from_bounds(*L,d.transform).round_offsets().round_lengths()
                        try: win=win.intersection(Window(0,0,d.width,d.height))
                        except rasterio.errors.WindowError: break
                        a=d.read(1,window=win); p=np.zeros_like(o)
                        reproject(a,p,src_transform=d.window_transform(win),src_crs=d.crs,dst_transform=T,dst_crs='EPSG:3346',resampling=Resampling.mode,src_nodata=0,dst_nodata=0); o[p>0]=p[p>0]
                    break
                except rasterio.errors.RasterioIOError as e:
                    print('retry',lo,la,str(e)[:100],flush=True)
                    if t==3: raise
                    time.sleep(3)
    r,c=(N-y)//20,(x-W)//20; out[r:r+o.shape[0],c:c+o.shape[1]]=o
with rasterio.Env(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_CACHEMAX=200), ThreadPoolExecutor(4) as p:
    for k,_ in enumerate(p.map(go,[(x,y) for y in range(N,So,-50000) for x in range(W,E,50000)])): print(k,end=' ',flush=True)
out.flush(); print('\ndone',out.shape,np.unique(out[::7,::7],return_counts=True))
