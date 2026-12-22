"""Real elevation (Copernicus GLO-30), satellite colour (Sentinel-2) and land cover (ESA WorldCover), warped to each map's local metre grid."""
import sys, os, re, math, numpy as np, rasterio, urllib.request, concurrent.futures as cf
from rasterio.vrt import WarpedVRT
from rasterio.transform import from_origin
from rasterio.enums import Resampling as R
import mgrs
from maps_config import *
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
FAR=98304
ENV=dict(AWS_NO_SIGN_REQUEST='YES',GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',CURL_CA_BUNDLE='/root/.ccr/ca-bundle.crt' if os.path.exists('/root/.ccr/ca-bundle.crt') else '',GDAL_HTTP_MAX_RETRY='4',GDAL_HTTP_RETRY_DELAY='1',VSI_CACHE='TRUE')
def crs(la,lo): return f'+proj=aeqd +lat_0={la} +lon_0={lo} +datum=WGS84 +units=m'
def warp(url,c,size,n,res,b=1,nodata=None):
    with rasterio.open(url) as s, WarpedVRT(s,crs=crs(*c),transform=from_origin(-size/2,size/2,size/n,size/n),width=n,height=n,resampling=res,nodata=nodata) as v: return v.read(b)
def degs(c,size):
    dy=size/2/110900*1.02; dx=dy/math.cos(math.radians(c[0]+dy)); return c[0]-dy,c[0]+dy,c[1]-dx,c[1]+dx
def dem(c,size,n,arc,half=0):
    a,b,l,r=degs(c,size); out=None
    cell=size/(n-1) # samples sit on the grid corners
    for la in range(math.floor(a),math.floor(b)+1):
        for lo in range(math.floor(l),math.floor(r)+1):
            nm=f'Copernicus_DSM_COG_{arc}_N{la:02d}_00_E{lo:03d}_00_DEM'; bk='copernicus-dem-30m' if arc==10 else 'copernicus-dem-90m'
            v=warp(f'/vsicurl/https://{bk}.s3.amazonaws.com/{nm}/{nm}.tif',c,size+cell,n,R.cubic,nodata=-9999)
            out=v if out is None else np.where(out<-100,v,out)
    return out
def landcover(c,size,n):
    a,b,l,r=degs(c,size); out=np.zeros((n,n),np.uint8)
    for la in range(math.floor(a/3)*3,math.floor(b/3)*3+1,3):
        for lo in range(math.floor(l/3)*3,math.floor(r/3)*3+1,3):
            v=warp(f'/vsicurl/https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N{la:02d}E{lo:03d}_Map.tif',c,size,n,R.nearest)
            out=np.where(out==0,v,out)
    return out
B='https://sentinel-cogs.s3.us-west-2.amazonaws.com/'
def ls(p): return re.findall(r'<Prefix>([^<]*_L2A/)</Prefix>',urllib.request.urlopen(f'{B}?list-type=2&prefix={p}&delimiter=/').read().decode())
def sentinel(c):
    M=mgrs.MGRS(); dy=SIZE/2/110900; dx=dy/math.cos(math.radians(c[0]))
    tiles={M.toMGRS(c[0]+i*dy,c[1]+j*dx,MGRSPrecision=0) for i in(-1,0,1) for j in(-1,0,1)}
    tiles={t[:2]+b+t[3:] for t in tiles for b in((t[2],'R','S') if 31<c[0]<33 else t[2])}  # near 32 N the two naming schemes disagree on the band
    pre=[f'sentinel-s2-l2a-cogs/{t[:2]}/{t[2]}/{t[3:]}/{y}/{m}/' for t in tiles for y in(2023,2024,2025) for m in(9,10)]
    with cf.ThreadPoolExecutor(12) as ex:
        sc=[s for l in ex.map(ls,pre) for s in l]
        def score(s):
            try:
                with rasterio.Env(**ENV): v=warp('/vsicurl/'+B+s+'SCL.tif',c,SIZE,128,R.nearest)
                return ((v==0).mean()*5+np.isin(v,(8,9,10)).mean()*2+(v==3).mean()+(v==11).mean()*.7+(v==2).mean()*.3,s)
            except Exception as e: return (99,s)
        best=sorted(ex.map(score,sc))
    print('   ',len(sc),'scenes, best',best[:2],flush=True)
    get=lambda u: np.stack([warp('/vsicurl/'+B+u+'TCI.tif',c,SIZE,1638,R.cubic,b) for b in(1,2,3)],-1)
    im=get(best[0][1])
    seen={}; alt=[q for q in best[1:] if q[0]<90 and seen.setdefault(q[1][:28],[]).append(q) is None and len(seen[q[1][:28]])<=4]
    for q in alt:                      # the edge of a swath: fill from the next clearest day, colour-matched
        hole=im.max(-1)<3
        if hole.mean()<.002: break
        o=get(q[1]).astype(float); ok=~hole&(o.max(-1)>3)
        if (o.max(-1)[hole]>3).mean()<.5 or ok.mean()<.2: continue
        k=im[ok].mean(0)/np.maximum(1,o[ok].mean(0)); im[hole]=np.clip(o[hole]*k,0,255).astype(np.uint8)
    return im,best[0][1]
with rasterio.Env(**ENV):
    for k,m in MAPS.items():
        if os.path.exists(f'{OUT}/{k}.npz') or (len(sys.argv)>2 and k not in sys.argv[2:]): continue
        c=m['c']; h=dem(c,SIZE,1025,10); far=dem(c,FAR,513,30); lc=landcover(c,SIZE,1024); flc=landcover(c,FAR,512); img,scene=sentinel(c)
        np.savez_compressed(f'{OUT}/{k}.npz',h=h,far=far,lc=lc,flc=flc,img=img,scene=scene)
        print(k,h.min(),h.max(),far.min(),far.max(),dict(zip(*np.unique(lc,return_counts=True))),flush=True)
