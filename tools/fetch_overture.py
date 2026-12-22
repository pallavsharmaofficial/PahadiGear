"""Download real roads, water, buildings and places (OpenStreetMap via Overture Maps) for every map."""
import sys, math, os, pyarrow as pa, pyarrow.dataset as ds, pyarrow.fs as pf, pyarrow.compute as pc, pyarrow.parquet as pq
from maps_config import *
REL='2026-12-16.0'; OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
fs=pf.S3FileSystem(anonymous=True,region='us-west-2')
T={'segment':('transportation','segment'),'water':('base','water'),'building':('buildings','building'),'place':('places','place'),'land':('base','land'),'division':('divisions','division')}
def expr():
    e=None
    for m in MAPS.values():
        la,lo=m['c']; dy=SIZE/2/110900; dx=dy/math.cos(math.radians(la))
        x=(pc.field('bbox','xmin')<lo+dx)&(pc.field('bbox','xmax')>lo-dx)&(pc.field('bbox','ymin')<la+dy)&(pc.field('bbox','ymax')>la-dy)
        e=x if e is None else e|x
    return e
for k,(th,ty) in T.items():
    if len(sys.argv)>2 and k not in sys.argv[2:]: continue
    d=ds.dataset(f'overturemaps-us-west-2/release/{REL}/theme={th}/type={ty}',filesystem=fs,format='parquet')
    t=d.to_table(filter=expr()); pq.write_table(t,f'{OUT}/{k}.parquet'); print(k,t.num_rows,flush=True)
