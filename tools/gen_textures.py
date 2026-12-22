"""Seamless ground textures made from scratch (no downloads): <name>_c.jpg colour, <name>_n.jpg normal.xy + height."""
import numpy as np, sys
from PIL import Image
from scipy.ndimage import gaussian_filter as gf, distance_transform_edt
N=1024; rng=np.random.default_rng(7); OUT=sys.argv[1]
def sp(beta,lo=1,hi=512,seed=None):
    f=np.fft.fftfreq(N)*N; r=np.hypot(*np.meshgrid(f,f)); r[0,0]=1
    s=np.fft.fft2(np.random.default_rng(seed or rng.integers(1e9)).normal(size=(N,N)))*r**(-beta/2)*((r>=lo)&(r<=hi)); x=np.fft.ifft2(s).real; return (x-x.mean())/x.std()
n01=lambda x:(x-x.min())/(x.max()-x.min()+1e-9)
def cells(n,seed): # wrapped Worley: F1, F2, id
    r=np.random.default_rng(seed); p=r.random((n,2))*N; f1=np.full((N,N),1e9);f2=f1.copy();idx=np.zeros((N,N),int); y,x=np.mgrid[:N,:N]
    for i,(a,b) in enumerate(p):
        R=int(3.2*N/np.sqrt(n)); ys=(np.arange(int(a)-R,int(a)+R))%N; xs=(np.arange(int(b)-R,int(b)+R))%N; g=np.ix_(ys,xs); dy=(np.arange(int(a)-R,int(a)+R)-a)[:,None]; dx=(np.arange(int(b)-R,int(b)+R)-b)[None]; d=np.hypot(dy,dx)
        o1,o2=f1[g],f2[g]; m=d<o1; f2[g]=np.where(m,o1,np.minimum(o2,d)); f1[g]=np.where(m,d,o1); q=idx[g]; q[m]=i; idx[g]=q
    s=N/np.sqrt(n); return f1/s,f2/s,idx
def stones(layers,seed): # overlapping pebbles, height map + id
    h=np.zeros((N,N)); ID=np.zeros((N,N))
    r=np.random.default_rng(seed)
    for n,a in layers:
        f1,f2,i=cells(n,int(r.integers(1e9))); keep=r.random(n)<.62; t=np.clip((f2-f1)*2.4,0,1)**.55*a*(.6+.4*r.random(n))[i]*keep[i]; m=t>h; h=np.where(m,t,h); ID=np.where(m,r.random(n)[i],ID)
    return h,ID
def save(name,c,h,st):
    h=n01(h); dx=(np.roll(h,-1,1)-np.roll(h,1,1))*st; dy=(np.roll(h,-1,0)-np.roll(h,1,0))*st; l=1/np.sqrt(dx*dx+dy*dy+1)
    ao=np.clip(1-(gf(h,9,mode='wrap')-h)*1.6,.55,1.12)[...,None]
    Image.fromarray((np.clip(c*ao,0,1)*255).astype(np.uint8)).save(f'{OUT}/{name}_c.jpg',quality=84); Image.fromarray((np.clip(np.stack([-dx*l*.5+.5,-dy*l*.5+.5,h],-1),0,1)*255).astype(np.uint8)).save(f'{OUT}/{name}_n.jpg',quality=88)
col=lambda a,b,t:np.array(a)*(1-t[...,None])+np.array(b)*t[...,None]
# grass: many short blades
h=np.zeros((N,N)); c=np.zeros((N,N,3)); c[:]=(.20,.18,.10); yy,xx=np.mgrid[:N,:N]
for k in range(26000):
    x,y=rng.random(2)*N; a=rng.normal(-1.57,.75); L=rng.uniform(14,40); t=np.linspace(0,1,int(L)); px=(x+np.cos(a)*t*L+rng.normal(0,5)*t*t).astype(int)%N; py=(y+np.sin(a)*t*L).astype(int)%N; z=.25+.75*t*rng.uniform(.5,1)
    dry=rng.random()<.3; q=np.array((.46,.42,.22) if dry else (.24+rng.random()*.1,.36+rng.random()*.12,.12)); m=z>h[py,px]; h[py[m],px[m]]=z[m]; c[py[m],px[m]]=q*(.55+.6*z[m])[:,None]; px=(px+1)%N; h[py[m],px[m]]=z[m]*.9; c[py[m],px[m]]=q*(.5+.5*z[m])[:,None]
save('grass',c,gf(h,.7,mode='wrap'),3)
# rock: broken slabs, no outlines. Facets are tilted planes cut by a warped cell grid; the hard edges come from the light.
def facets(n,seed,tilt):
    f1,f2,i=cells(n,seed); r=np.random.default_rng(seed+9); yy,xx=np.mgrid[:N,:N]; p=np.random.default_rng(seed).random((n,2))*N
    dy=(yy-p[i,0]+N/2)%N-N/2; dx=(xx-p[i,1]+N/2)%N-N/2; s=N/np.sqrt(n); return (dx*r.normal(0,tilt,n)[i]+dy*r.normal(0,tilt,n)[i])/s+r.random(n)[i]*.8, r.random(n)[i]
def warp(x,am,seed): 
    from scipy.ndimage import map_coordinates as mc
    yy,xx=np.mgrid[:N,:N]; return mc(x,[yy+sp(2.6,2,90,seed)*am,xx+sp(2.6,2,90,seed+1)*am],order=1,mode='wrap')
a1,i1=facets(46,5,.55); a2,i2=facets(330,6,.45); a3,i3=facets(2100,8,.4); a1,i1,a2,i2,a3,i3=[warp(q,am,k) for q,am,k in((a1,22,41),(i1,22,41),(a2,9,43),(i2,9,43),(a3,4,45),(i3,4,45))]
h=a1*.9+a2*.42+a3*.16+sp(2.1,2,300)*.16+sp(1.3,60)*.03; h=gf(h,.8,mode='wrap'); big=n01(sp(2.8,1,14)); t=np.clip(.45+(i1-.5)*.22+(i2-.5)*.22+(i3-.5)*.16+(big-.5)*.5+sp(1.2,40)*.05,0,1); c=col((.36,.335,.305),(.60,.56,.505),t); li=np.clip((n01(sp(2.3,3))-.62)*5,0,1)[...,None]; c=c*(1-li*.25)+np.array((.42,.42,.30))*li*.25; save('rock',c,h,4.2)
# gravel / scree
h,i=stones([(260,1.),(900,.72),(3200,.45)],11); base=n01(sp(1.4,20))*.18; c=col((.40,.37,.33),(.64,.60,.55),i)*(.55+.6*h)[...,None]; c=np.where((h>.06)[...,None],c,col((.36,.32,.27),(.48,.43,.36),n01(sp(1.6,8)))); c*=(1+.07*sp(.8,60))[...,None]; save('gravel',c,np.maximum(h,base),4)
# packed dirt with bedded stones
h,i=stones([(420,.7),(2600,.36)],23); g=n01(sp(2.2,3)); gg=sp(1.2,40); base=.42+.2*g+.035*gg; hh=np.maximum(base,h*.95); c=col((.37,.28,.20),(.53,.42,.31),g)*(1+.06*gg)[...,None]; s=h*.95>base; c[s]=(col((.42,.38,.33),(.62,.57,.5),i)*(.6+.55*h)[...,None])[s]; save('dirt',c,hh,3.4)
# old tar: aggregate, patches, cracks
h,i=stones([(9000,.5),(16000,.38)],31); f1,f2,_=cells(26,9); wob=sp(2.2,3)*.05; ck=np.clip((f2-f1+wob*0)*26,0,1); ck=np.maximum(ck,(n01(sp(2,2,30))>.42)*1.); p=n01(sp(2.6,1,20)); c=col((.25,.248,.245),(.40,.392,.375),i*.6+p*.4)*(.75+.5*h)[...,None]*(.45+.55*ck)[...,None]; save('tar',c,h*.4+ck*.5,1.6)
# snow
g=sp(2.7,2); d=sp(1.2,60); h=g*.3+d*.05; c=col((.80,.84,.90),(.95,.965,.985),n01(g+d*.3)); save('snow',c,h,2)
# forest floor: needles and twigs
h=np.zeros((N,N)); c=np.zeros((N,N,3)); c[:]=(.16,.115,.075)
for k in range(30000):
    x,y=rng.random(2)*N; a=rng.random()*6.28; L=rng.uniform(8,30); t=np.arange(int(L)); px=(x+np.cos(a)*t).astype(int)%N; py=(y+np.sin(a)*t).astype(int)%N; z=k/30000*.6+rng.random()*.3; q=np.array([(.40,.25,.13),(.30,.19,.11),(.46,.33,.18),(.22,.24,.11)][rng.integers(4)])*rng.uniform(.6,1.1); h[py,px]=z; c[py,px]=q
h=gf(h,.6,mode='wrap')+n01(sp(2.4,2))*.5; c=np.stack([gf(c[...,j],.6,mode='wrap') for j in range(3)],-1); mo=np.clip(n01(sp(2.4,2,60))*4-2.4,0,1)[...,None]; c=c*(1-mo*.7)+np.array((.17,.22,.08))*mo*.7*(.7+.6*n01(sp(1,40)))[...,None]; save('forest',c,h,3)
