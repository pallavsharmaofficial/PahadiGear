"""Turn the raw downloads into the packs the game loads: public/maps/<id>/"""
import sys, os, json, math, zlib, heapq, collections, numpy as np, pyarrow.parquet as pq
from PIL import Image
from pyproj import Transformer
from shapely import wkb, STRtree, contains_xy, distance, points
from shapely.geometry import box, LineString, Polygon
from shapely.ops import transform as stf
import scipy.sparse as sp, scipy.sparse.linalg as sl
from scipy.ndimage import gaussian_filter, map_coordinates
from maps_config import *
RAW,OUT=sys.argv[1:3]; only=sys.argv[3:]; H=SIZE/2; STEP=8.
T={} if only==['index'] else {k:pq.read_table(f'{RAW}/ov/{k}.parquet').to_pylist() for k in('segment','water','building','land','division')}
name=lambda r:(r['names'] or {}).get('primary')
# class -> width, surface(0 tar,1 gravel,2 dirt/rock,3 stone path), max grade
CL={'trunk':(6.5,0,.11),'primary':(6,0,.12),'secondary':(5.5,0,.12),'tertiary':(4.6,0,.14),'unclassified':(3.8,1,.16),'residential':(3.4,1,.2),'living_street':(3.2,1,.2),'service':(3.4,1,.2),'track':(3.0,2,.22),'unknown':(3.0,2,.22),'path':(2.3,2,.34),'footway':(2.3,3,.32),'pedestrian':(3,3,.25),'bridleway':(2.3,2,.34),'steps':(2.3,3,.4),'cycleway':(2.3,2,.3)}
CN=list(CL)
def pack(a): # row-delta + deflate
    a=a.astype(np.uint16); d=a.copy(); d[:,1:]=a[:,1:]-a[:,:-1]; d=d.astype('<u2')
    b=d.tobytes(); b=np.frombuffer(b,np.uint8).reshape(-1,2); return zlib.compress(b.T.tobytes(),9)
def build(k,m):
    d=np.load(f'{RAW}/ras/{k}.npz'); h=gaussian_filter(d['h'].astype(np.float64),.5); lc=d['lc'].copy(); la,lo=m['c']
    tr=Transformer.from_crs('EPSG:4326',f'+proj=aeqd +lat_0={la} +lon_0={lo} +datum=WGS84',always_xy=True)
    def P(lon,lat): x,y=tr.transform(lon,lat); return x,-np.asarray(y)
    geo=lambda r: stf(lambda x,y,z=None:P(np.asarray(x),np.asarray(y)),wkb.loads(r['geometry']))
    dy=H/110900;dx=dy/math.cos(math.radians(la))
    inb=lambda r:(lambda b:b['xmin']<lo+dx and b['xmax']>lo-dx and b['ymin']<la+dy and b['ymax']>la-dy)(r['bbox'])
    S=lambda x,z:map_coordinates(h,[(np.asarray(z)+H)/16,(np.asarray(x)+H)/16],order=1,mode='nearest')
    clip=box(-H+40,-H+40,H-40,H-40)
    # lakes: flatten and hollow the bed
    lakes=[]; gx,gz=np.meshgrid(np.linspace(-H,H,1025),np.linspace(-H,H,1025))
    for r in T['water']:
        if not inb(r) or r['class'] not in('lake','pond','reservoir'): continue
        g=geo(r)
        if g.geom_type!='Polygon' or g.area<250 or not clip.contains(g): continue
        g=g.simplify(2); x0,z0,x1,z1=g.bounds; s=(slice(int((z0+H)/16)-2,int((z1+H)/16)+4),slice(int((x0+H)/16)-2,int((x1+H)/16)+4))
        ex=np.array(g.exterior.coords); lev=float(np.percentile(S(ex[:,0],ex[:,1]),30)) if g.area<20000 else float(S([g.centroid.x],[g.centroid.y])[0])
        pt=points(gx[s],gz[s]); ins=contains_xy(g,gx[s],gz[s]); ds=distance(g.exterior,pt)
        h[s]=np.where(ins,lev-np.minimum(4,.3+.12*ds),np.where(ds<40,np.maximum(h[s],lev+.25+ds*.02),h[s]))
        lakes.append(dict(n=name(r),y=round(lev,2),p=[int(round(v*10)) for q in ex for v in q[:2]]))
    # roads
    nodes={}; X=[]; Z=[]; roads=[]
    def nid(x,z,key=None):
        key=key or (round(x*2),round(z*2))
        if key not in nodes: nodes[key]=len(X); X.append(x); Z.append(z)
        return nodes[key]
    conn=collections.Counter()
    segs=[]
    for r in T['segment']:
        if not inb(r) or r['subtype']!='road' or r['class'] not in CL: continue
        g=geo(r); segs.append((r,g))
    for r,g in segs:
        if not name(r) and g.length<140 and r['class'] in('footway','steps','service','pedestrian') and len(segs)>4000: continue   # alleys in towns
        keep={c['connector_id']:c['at'] for c in(r['connectors'] or[])}
        L=g.length; cuts=sorted({0.,1.,*keep.values()})
        w,sf,gr=CL[r['class']]
        rs=[s['value'] for s in(r['road_surface'] or[])]
        if any(v in('unpaved','gravel','dirt') for v in rs) and sf<1: sf=1
        if 'paved' in rs and sf in(1,): sf=0
        if (name(r) or '')=='Kaza-Grampoo Road' and k in('rohtang','chandratal'): sf=2; w=4.6   # the notorious unsealed stretch
        if k=='sach' and r['class']=='primary': sf=2; w=4.2; gr=.17
        br=[(f.get('between') or[0,1]) for f in(r['road_flags'] or[]) if 'is_bridge' in(f['values'] or[])]
        tn=[(f.get('between') or [0,1]) for f in(r['road_flags'] or[]) if 'is_tunnel' in(f['values'] or[])] if CN.index(r['class'])<10 else []
        if k=='atal' and name(r)=='Atal Tunnel': w=8.
        ats=[]
        for a,b in zip(cuts[:-1],cuts[1:]):
            n=max(1,round((b-a)*L/STEP)); ats+=[a+(b-a)*i/n for i in range(n)]
        ats.append(1.)
        run=[];runs=[]
        for t in ats:
            p=g.interpolate(t,normalized=True)
            if abs(p.x)<H-40 and abs(p.y)<H-40: run.append((p.x,p.y,any(a-1e-9<=t<=b+1e-9 for a,b in br),any(a-1e-9<=t<=b+1e-9 for a,b in tn)))
            elif run: runs.append(run);run=[]
        if run: runs.append(run)
        for run in runs:
            if len(run)<3: continue
            ids=[nid(x,z) for x,z,_,_ in run]
            roads.append(dict(n=name(r),c=CN.index(r['class']),s=sf,w=w,g=gr,i=ids,b=[q[2] for q in run],t=[q[3] for q in run]))
    X=np.array(X);Z=np.array(Z);N=len(X)
    # waterways
    lines=[STRtree([LineString(np.c_[X[r['i']],Z[r['i']]]) for r in roads])]; tree=lines[0]
    water=[]; fords=[]
    for r in T['water']:
        if not inb(r) or r['class'] not in('stream','river'): continue
        g=geo(r)
        if g.geom_type!='LineString': continue
        g=g.intersection(clip)
        for q in(g.geoms if g.geom_type.startswith('Multi') else[g]):
            if q.is_empty or q.length<60: continue
            big=r['class']=='river'; w=14. if big else 3.
            if name(r) in('Spiti River','Chandra River','Chandra','Alaknanda'): w=22.
            n=max(4,int(q.length/12)); pt=np.array([q.interpolate(i/n,normalized=True).coords[0][:2] for i in range(n+1)])
            water.append(dict(n=name(r),w=w,p=pt,big=big,g=q))
    bridge=np.zeros(N,bool); tun=np.zeros(N,bool); fordn={}
    for r in roads:
        for i,b,t in zip(r['i'],r['b'],r['t']): bridge[i]|=b or t; tun[i]|=t
    for wi,wv in enumerate(water):
        for ri in tree.query(wv['g']):
            it=tree.geometries[ri].intersection(wv['g'])
            for p in(it.geoms if hasattr(it,'geoms') else[it]):
                if p.geom_type!='Point': continue
                ids=np.array(roads[ri]['i']); dd=np.hypot(X[ids]-p.x,Z[ids]-p.y)
                if bridge[ids[dd<26]].any(): continue
                if wv['big'] or (roads[ri]['c']<2 and roads[ri]['s']==0): bridge[ids[dd<wv['w']/2+9]]=True
                else: fords.append((wi,int(ids[dd.argmin()]),p.x,p.y))
    # road heights: least squares on the whole network, smooth and within each class's grade
    dem=S(X,Z)
    for r in roads:                             # a tunnel knows nothing of the mountain above it: straight from portal to portal
        q=np.array(r['i']); t=np.array(r['t'],bool); j=0
        while j<len(q):
            if not t[j]: j+=1; continue
            e1=j
            while e1+1<len(q) and t[e1+1]: e1+=1
            a,b=max(0,j-1),min(len(q)-1,e1+1); dem[q[j:e1+1]]=np.interp(np.arange(j,e1+1),[a,b],[dem[q[a]],dem[q[b]]]) if b>a else dem[q[a]]; j=e1+1
    E={}; gm=np.full(N,.0); lam=np.full(N,60.)
    for r in roads:
        for a,b in zip(r['i'][:-1],r['i'][1:]):
            if a!=b: E[(min(a,b),max(a,b))]=max(r['g'],E.get((min(a,b),max(a,b)),0))
        if r['c']<10: lam[r['i']]=np.maximum(lam[r['i']],2500)
    e=np.array(list(E)); gmax=np.array(list(E.values())); el=np.maximum(.5,np.hypot(X[e[:,0]]-X[e[:,1]],Z[e[:,0]]-Z[e[:,1]])); M=len(e)
    A=sp.csr_matrix((np.r_[1/el,1/el],(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(N,N)); dg=np.asarray(A.sum(1)).ravel(); dg[dg==0]=1
    Lp=(sp.identity(N)-sp.diags(1/dg)@A); W0=sp.diags(np.where(tun,.3,np.where(bridge,1e-4,1.))); base=W0+Lp.T@sp.diags(lam)@Lp
    D=sp.csr_matrix((np.r_[np.ones(M),-np.ones(M)],(np.r_[np.arange(M)]*2 if 0 else np.r_[np.arange(M),np.arange(M)],np.r_[e[:,0],e[:,1]])),(M,N))
    y=sl.spsolve(base.tocsc(),W0@dem); lw=np.zeros(M); tg=np.zeros(M)
    for it in range(14):
        dh=D@y; over=np.abs(dh)>gmax*el*.97; lw=np.where(over,np.maximum(lw*2,20.),lw); tg=np.where(over,np.sign(dh)*gmax*el*.95,np.clip(dh,-gmax*el,gmax*el))
        y=sl.spsolve((base+D.T@sp.diags(lw)@D).tocsc(),W0@dem+D.T@(lw*tg))
    dh=np.abs(D@y)/el
    # water levels: always falling downstream, pinned to the road at fords
    pins=collections.defaultdict(list)
    for wi,i,x,z in fords: pins[wi].append((x,z,y[i]))
    for wi,wv in enumerate(water):
        p=wv['p']; l=S(p[:,0],p[:,1]); l=gaussian_filter(l,2); 
        if l[0]<l[-1]: p=p[::-1]; l=l[::-1]
        l=np.minimum.accumulate(l)-.3
        for x,z,yy in pins[wi]:
            q=np.hypot(p[:,0]-x,p[:,1]-z); t=np.clip(1-(q-9)/40,0,1); l=l*(1-t)+(yy+.16)*t
        wv['p']=p; wv['l']=l
    # route finding on the same network
    cost={(a,b):ln for (a,b),ln in zip(map(tuple,e),el)}; adj=collections.defaultdict(list); cls=np.full(N,99)
    for r in roads: cls[r['i']]=np.minimum(cls[r['i']],r['c'])
    routes=[]
    for rid,rn,kind,pts in ROUTES[k]:
        adj.clear()
        for (a,b),ln in cost.items():
            f=1. if kind=='trek' or max(cls[a],cls[b])<10 else 60.
            adj[a].append((b,ln*f));adj[b].append((a,ln*f))
        full=[]
        ids=[]
        for la1,lo1 in pts:
            x,z=P(lo1,la1); dd=np.hypot(X-x,Z-z)+(0 if kind=='trek' else 1)*np.where(cls<10,0,400); i=int(dd.argmin()); ids.append(i)
            if dd[i]>150: print('    far snap',rid,la1,lo1,round(dd[i]))
        ok=True
        for s,t in zip(ids[:-1],ids[1:]):
            D0={s:0};pv={};pqh=[(0,s)]
            while pqh:
                c0,u=heapq.heappop(pqh)
                if u==t: break
                if c0>D0[u]: continue
                for v,ln in adj[u]:
                    if c0+ln<D0.get(v,1e18): D0[v]=c0+ln;pv[v]=u;heapq.heappush(pqh,(c0+ln,v))
            if t not in pv: ok=False; near=min((np.hypot(X[q]-X[t],Z[q]-Z[t]),q) for q in D0); print('    NO PATH',rid,'closest',round(near[0]),'m'); t=near[1]
            path=[t]
            while path[-1]!=s: path.append(pv[path[-1]])
            full+=path[::-1][1 if full else 0:]
        st=[]                                   # drop out-and-back spurs at via points
        for i in full:
            if len(st)>1 and st[-2]==i: st.pop()
            elif not st or st[-1]!=i: st.append(i)
        full=st
        if kind!='trek':                        # begin and end on the motorable road
            for _ in(0,1):
                bad=[j for j in range(min(250,len(full)-50)) if cls[full[j]]>=10]
                if bad: full=full[bad[-1]+1:]
                full=full[::-1]
        q=np.array(full); ln=float(np.hypot(np.diff(X[q]),np.diff(Z[q])).sum())
        print(f'   {rid}: {ln/1000:.1f} km  {y[q[0]]:.0f} -> {y[q[-1]]:.0f} m  max {y[q].max():.0f}')
        routes.append(dict(id=rid,n=rn,k=kind,len=round(ln),up=[round(float(y[q[0]])),round(float(y[q[-1]])),round(float(y[q].max()))],p=[int(v) for i in q for v in(round(X[i]*10),round(Z[i]*10))]))
    # buildings as rectangles
    B=[]
    rl=tree
    for r in T['building']:
        if not inb(r): continue
        g=geo(r)
        if g.geom_type!='Polygon' or g.area<12 or not clip.contains(g): continue
        i=rl.query_nearest(g)[0]
        q=np.array(g.minimum_rotated_rectangle.exterior.coords)[:4]
        a,b=q[1]-q[0],q[2]-q[1]; L1,L2=np.hypot(*a),np.hypot(*b); c=q.mean(0)
        if rl.geometries[i].distance(g)<roads[i]['w']/2+.7:   # mapped outline spills onto the road: nudge back
            near=np.array(rl.geometries[i].interpolate(rl.geometries[i].project(g.centroid)).coords[0][:2]); v=c-near; n=np.hypot(*v)
            if n<1: continue
            c=near+v/n*(roads[i]['w']/2+1+max(L1,L2)/2)
        ang=math.atan2(a[1],a[0]); u=np.array([math.cos(ang),math.sin(ang)]); v=np.array([-u[1],u[0]])   # nothing may stand on a carriageway
        rect=lambda f: Polygon([c+u*L1*f/2*i+v*L2*f/2*j for i,j in((-1,-1),(1,-1),(1,1),(-1,1))])
        nr=[(rl.geometries[q],roads[q]['w']/2+.8) for q in rl.query(rect(1).buffer(5))]
        for f in(1,.8,.62,.46):
            pg=rect(f)
            if all(l.distance(pg)>=w1 for l,w1 in nr): break
        else: continue
        L1*=f; L2*=f
        if min(L1,L2)<2.2: continue
        ht=r['height'] or (r['num_floors'] or (1 if g.area<45 else 2))*2.9
        B.append((c[0]*2,c[1]*2,L1*10,L2*10,math.atan2(a[1],a[0])*1000,min(ht,14)*10))
    # names on the map
    PL=[];seen=set()
    for t in('division','land'):
        for r in T[t]:
            n=name(r); c=r.get('class') or r.get('subtype')
            if not inb(r) or not n or c in('mountain_range','grassland'): continue
            q=geo(r).centroid
            if abs(q.x)>H-60 or abs(q.y)>H-60 or n in seen: continue
            seen.add(n); PL.append((n,c,round(q.x),round(q.y)))
    pri={'saddle':0,'town':0,'peak':1,'village':1,'glacier':2,'hamlet':3}; PL.sort(key=lambda p:pri.get(p[1],2)); PL=PL[:60]
    o=f'{OUT}/{k}'; os.makedirs(o,exist_ok=True)
    lo_,hi=float(h.min()),float(h.max()); far=d['far'].astype(float); fl,fh=float(far.min()),float(far.max())
    open(o+'/height.bin','wb').write(pack(np.round((h-lo_)/(hi-lo_)*65535)))
    open(o+'/far.bin','wb').write(pack(np.round((far-fl)/(fh-fl)*65535)))
    open(o+'/cover.bin','wb').write(zlib.compress((lc//10).astype(np.uint8).tobytes(),9)); open(o+'/farcover.bin','wb').write(zlib.compress((d['flc']//10).astype(np.uint8).tobytes(),9))
    open(o+'/buildings.bin','wb').write(zlib.compress(np.array(B,'<i2').reshape(-1,6).tobytes(),9))
    im=d['img'].astype(float)/255; 
    Image.fromarray((np.clip(im,0,1)*255).astype(np.uint8)).save(o+'/sat.jpg',quality=80,optimize=True)
    Image.fromarray((np.clip(im,0,1)*255).astype(np.uint8)).resize((420,420),Image.LANCZOS).save(o+'/thumb.jpg',quality=80,optimize=True) if not os.path.exists(o+'/thumb.jpg') else None
    def pr(r):
        q=r['i']; b=[int(bridge[i] and not tun[i]) for i in q]; t=[int(v) for v in r['t']]; o={'c':r['c'],'s':r['s'],'w':r['w'],'p':[int(v) for i in q for v in(round(X[i]*10),round(y[i]*10),round(Z[i]*10))]}
        if r['n']: o['n']=r['n']
        if any(b): o['b']=[i for i,v in enumerate(b) if v]
        if any(t): o['t']=[i for i,v in enumerate(t) if v]
        return o
    meta=dict(id=k,name=m['name'],state=m['state'],lat=la,lon=lo,size=SIZE,h=[lo_,hi],farSize=98304,farH=[fl,fh],classes=CN,scene=str(d['scene']),roads=[pr(r) for r in roads],
      water=[dict({'w':w['w'],'p':[int(v) for (x,z),l in zip(w['p'],w['l']) for v in(round(x*10),round(l*10),round(z*10))]},**({'n':w['n']} if w['n'] else{})) for w in water],lakes=lakes,places=PL,routes=routes,fords=[[round(f[2]),round(f[3])] for f in fords])
    json.dump(meta,open(o+'/map.json','w'),separators=(',',':'),ensure_ascii=False)
    print(k,'nodes',N,'km',round(el.sum()/1000),'bridges',int(bridge.sum()),'fords',len(fords),'lakes',len(lakes),'bld',len(B),'grade p95/max %.2f %.2f'%(np.percentile(dh,95),dh.max()),'|y-dem| p95 %.1f'%np.percentile(abs(y-dem)[~bridge],95),'KB',sum(os.path.getsize(f'{o}/{f}') for f in os.listdir(o))//1024,flush=True)
if only!=['index']:
    for k,m in MAPS.items():
        if not only or k in only: build(k,m)

import glob                                    # what the menu needs: routes with a light outline, and place names
idx={}
for f in glob.glob(OUT+'/*/map.json'):
    q=json.load(open(f)); L=[]
    for r in q['routes']:
        p=np.array(r['p']).reshape(-1,2)/10; g=LineString(p).simplify(12); L.append({**{a:r[a] for a in('id','n','k','len','up')},'q':[int(round(v)) for c in g.coords for v in c]})
    idx[q['id']]=dict(r=L,h=[round(v) for v in q['h']],n=len(q['places']),p=[[p[0],p[1],p[2],p[3]] for p in q['places'] if p[1] in('town','village','peak','saddle')][:16])
json.dump(idx,open(OUT+'/index.json','w'),separators=(',',':'),ensure_ascii=False)
