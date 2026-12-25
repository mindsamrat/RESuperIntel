"""Compile Overture/OSM extracts (tools/fetch_overture.py) and measured rasters (tools/fetch_satellite.py) into public/city.bin.gz.
Local frame: origin = Khodadad Circle (Dadar TT); x east, z south, metres."""
import sys,json,gzip,math,heapq,collections as C,time
import numpy as np,shapely as S,pyarrow.parquet as pq
from shapely import wkb,ops
from shapely.geometry import Polygon,LineString,box
from multiprocessing import Pool
SRC,OUT=sys.argv[1],sys.argv[2]
LON0,LAT0=72.84778,19.01782
KX=111320*math.cos(math.radians(LAT0)); KY=110690.
T=256
t0=time.time()
def log(*a):print(f'[{time.time()-t0:5.1f}]',*a,flush=True)
def proj(g):return S.transform(g,lambda a:np.c_[(a[:,0]-LON0)*KX,-(a[:,1]-LAT0)*KY])
def load(n):
    r=pq.read_table(f'{SRC}/{n}.parquet').to_pylist()
    gs=proj(S.from_wkb([x['geometry'] for x in r]))
    for x,g in zip(r,gs):x['g']=g
    return r
def name(x):return ((x.get('names') or {}).get('primary') or '').strip()
BB=(-6500.,-6300.,3900.,14100.)
CLS={'motorway':0,'trunk':1,'primary':2,'secondary':3,'tertiary':4,'residential':5,'unclassified':5,'living_street':6,'service':7,'unknown':8,'pedestrian':6,'track':8}
W1={0:11,1:10.5,2:9.5,3:8.5,4:7,5:5.5,6:4.5,7:4.2,8:3.2}
W2={0:15,1:14.5,2:13.5,3:11.5,4:9,5:7,6:5,7:4.6,8:3.4}
SW={0:.6,1:2.6,2:2.6,3:2.4,4:2.0,5:1.4,6:0,7:0,8:0}
strings=['']; sidx={'':0}
def sid(s):
    if s not in sidx:sidx[s]=len(strings);strings.append(s)
    return sidx[s]

def rng(rules,key=None):
    out=[]
    for r in rules or []:
        a,b=(r.get('between') or [0,1]); out.append((0 if a is None else a,1 if b is None else b,r))
    return out

def build_graph():
    segs=load('segment')
    # shared connectors
    use=C.Counter(c['connector_id'] for x in segs if x['subtype']=='road' and x['class'] in CLS for c in x['connectors'])
    nodes={};npos=[]
    samples=[];adj=[]           # (x,z), neighbour (idx,dist)
    lvl=[];isb=[]
    pieces=[];rails=[]
    def newsample(p,l,b):
        samples.append(p);adj.append([]);lvl.append(l);isb.append(b);return len(samples)-1
    for x in segs:
        g=x['g']
        if g.geom_type!='LineString' or g.length<1:continue
        if x['subtype']=='rail':
            if x['class'] in('standard_gauge','monorail','narrow_gauge','light_rail'):
                fl=[r['values'] for r in x['rail_flags'] or []]
                if any('is_tunnel' in v for v in fl):continue
                rails.append((1 if x['class']=='monorail' else 0,g))
            continue
        if x['subtype']!='road' or x['class'] not in CLS:continue
        c=CLS[x['class']];L=g.length
        ow=0
        for r in x['access_restrictions'] or []:
            w=r.get('when') or {}
            if r['access_type']=='denied' and w.get('heading') and not w.get('mode') and not w.get('during') and not w.get('using') and not w.get('recognized') and not w.get('vehicle'):
                ow=1 if w['heading']=='backward' else -1
        br=[(a,b) for a,b,r in rng(x['road_flags']) if 'is_bridge' in r['values']]
        tn=[(a,b) for a,b,r in rng(x['road_flags']) if 'is_tunnel' in r['values']]
        lv=[(a,b,r['value']) for a,b,r in rng(x['level_rules'])]
        tn+=[(a,b) for a,b,v in lv if v<0]
        link=x['subclass']=='link' or any('is_link' in r['values'] for a,b,r in rng(x['road_flags']))
        cuts={0.,1.}
        cons={}
        for k in x['connectors']:
            if use[k['connector_id']]>1 or k['at'] in(0,1):cuts.add(k['at']);cons[k['at']]=k['connector_id']
        for a,b in tn:cuts|={a,b}
        cuts=sorted(cuts); 
        nm=sid(name(x))
        for a,b in zip(cuts,cuts[1:]):
            if (b-a)*L<.3 and not(a in cons and b in cons):continue
            m=(a+b)/2
            if any(p<=m<=q for p,q in tn):continue
            ln=ops.substring(g,a,b,normalized=True)
            if ln.geom_type!='LineString':continue
            ln=S.segmentize(ln,10.)
            pts=np.array(ln.coords);d=np.r_[0,np.cumsum(np.hypot(*np.diff(pts,axis=0).T))]
            if ow==-1:pts=pts[::-1]
            f=a+(b-a)*d/max(d[-1],1e-6)
            if ow==-1:f=f[::-1]
            ids=[]
            for i,(p,q) in enumerate(zip(pts,f)):
                inb=any(u-1e-6<=q<=v+1e-6 for u,v in br); le=max([v for u,w,v in lv if u<=q<=w] or [0]); le=max(le,1) if inb else 0
                end=i in(0,len(pts)-1)
                if end:
                    cid=cons.get(a if (i==0)!=(ow==-1) else b) or f"{x['id']}@{q:.6f}"
                    if cid not in nodes:nodes[cid]=(len(npos),newsample(p,le,inb));npos.append(p)
                    k=nodes[cid][1]
                    if not inb: isb[k]=False
                else:k=newsample(p,le,inb)
                ids.append(k)
            for i in range(len(ids)-1):
                q=float(np.hypot(*(pts[i+1]-pts[i])))
                adj[ids[i]].append((ids[i+1],q));adj[ids[i+1]].append((ids[i],q))
            na=nodes[cons.get(a) or f"{x['id']}@{f[0] if ow!=-1 else f[-1]:.6f}"][0];nb=nodes[cons.get(b) or f"{x['id']}@{f[-1] if ow!=-1 else f[0]:.6f}"][0]
            if ow==-1:na,nb=nb,na
            pieces.append(dict(c=c,ow=abs(ow),link=link,nm=nm,ids=ids,pts=pts,a=na,b=nb,br=any(isb[k] for k in ids)))
    log('pieces',len(pieces),'samples',len(samples),'nodes',len(npos),'rails',len(rails))
    n=len(samples);isb_=np.array(isb);lv_=np.array(lvl)
    # distance of bridge samples from ground
    d=np.full(n,1e9);pqh=[]
    for i in range(n):
        if not isb_[i]:d[i]=0
    for i in range(n):
        if isb_[i]:
            for j,w in adj[i]:
                if not isb_[j] and w<d[i]:d[i]=w;heapq.heappush(pqh,(w,i))
    while pqh:
        q,i=heapq.heappop(pqh)
        if q>d[i]:continue
        for j,w in adj[i]:
            if isb_[j] and q+w<d[j]:d[j]=q+w;heapq.heappush(pqh,(q+w,j))
    cap=np.ones(n)
    for p in pieces:
        if 'Sea Link' in strings[p['nm']] and 'Flyover' not in strings[p['nm']]:cap[p['ids']]=2.3
    h=np.where(isb_,np.minimum(6.8*cap*np.maximum(lv_,1),.06*np.minimum(d,1e4)),0.)
    # crossings needing clearance
    lines=[];meta=[]
    for pi,p in enumerate(pieces):
        for i in range(len(p['ids'])-1):lines.append(LineString(p['pts'][i:i+2]));meta.append((p['ids'][i],p['ids'][i+1],p['c']))
    nr=len(lines)
    for k,g in rails:
        if k==0:
            c=np.array(S.segmentize(g,20).coords)
            for i in range(len(c)-1):lines.append(LineString(c[i:i+2]));meta.append((-1,-1,0))
    tree=S.STRtree(lines);bl=[i for i in range(nr) if isb_[meta[i][0]] or isb_[meta[i][1]]]
    qi,ti=tree.query([lines[i] for i in bl],predicate='crosses')
    cons=C.defaultdict(float)
    for q,t in zip(qi,ti):
        a,b,_=meta[bl[q]];u,v,cl=meta[t]
        if u>=0:
            if {a,b}&{u,v}:continue
            lo=max(lv_[u] if isb_[u] else 0,lv_[v] if isb_[v] else 0)
            if lo>=max(lv_[a],lv_[b]) or cl>=8:continue
            need=6.*(lo+1)
        else:need=6.4
        cons[a]=max(cons[a],need);cons[b]=max(cons[b],need)
    pqh=[];hh=h.copy()
    for k,v in cons.items():
        if v>hh[k]:hh[k]=v
    pqh=[(-hh[i],i) for i in range(n) if hh[i]>.05];heapq.heapify(pqh)
    while pqh:
        q,i=heapq.heappop(pqh);q=-q
        if q<hh[i]-1e-9:continue
        for j,w in adj[i]:
            v=q-.068*w
            if v>hh[j]+1e-3 and v>.05:hh[j]=v;heapq.heappush(pqh,(-v,j))
    for _ in range(6):
        h2=hh.copy()
        for i in np.nonzero(hh>0)[0]:
            if adj[i]:
                m=sum(hh[j] for j,_ in adj[i])/len(adj[i]);h2[i]=.5*hh[i]+.5*m
        hh=h2
    hh[hh<.06]=0
    log('elevated samples',int((hh>0).sum()),'max',hh.max(),'crossings',len(cons))
    return pieces,rails,np.array(npos),hh,np.array(samples)

def V(g):
    if g.is_empty or g.is_valid:return g
    return S.union_all(polys(S.make_valid(g)))
def D(a,b):
    try:return V(a.difference(b))
    except Exception:return V(S.difference(V(a.buffer(0)),V(b.buffer(0)),grid_size=.005))
def polys(g):
    if g is None or g.is_empty:return []
    if g.geom_type=='Polygon':return [g]
    if hasattr(g,'geoms'):return [p for q in g.geoms for p in polys(q)]
    return []

def tile_job(k):
    G=GL;bx=box(k[0]*T,k[1]*T,(k[0]+1)*T,(k[1]+1)*T);big=bx.buffer(14,join_style=2)
    qi=G['rt'].query(big)
    land=bx
    w=G['wt'].query(bx)
    if len(w):land=D(bx,S.union_all([G['wg'][i] for i in w]))
    out={}
    road=S.Polygon();walk=S.Polygon()
    if len(qi):
        rg=[G['rg'][i].buffer(G['rw'][i]/2,quad_segs=4) for i in qi]
        road=S.union_all(rg).buffer(2.6,quad_segs=3).buffer(-2.6,quad_segs=3)
        sg=[G['rg'][i].buffer(G['rw'][i]/2+G['rs'][i],quad_segs=3) for i in qi if G['rs'][i]>0]
        if sg:walk=D(S.union_all(sg),road).buffer(-.3,join_style=2).buffer(.3,join_style=2)
        road=road.intersection(big)
    # rail ballast
    qi=G['lt'].query(big)
    rail=V(S.union_all([V(G['lg'][i].buffer(2.7,cap_style=2)) for i in qi]).buffer(1.2).buffer(-1.2)) if len(qi) else S.Polygon()
    rail=D(rail,road)
    walk=D(walk,rail)
    # buildings owned by the tile, trimmed to the roadway
    clip=road.buffer(.5,quad_segs=1); blds=[]
    for i in G['bt'].query(big):
        g=G['bg'][i];c=g.representative_point()
        A=g.area;r=g
        if clip.intersects(g):
            r=D(g,clip);ps=[p for p in polys(r)]
            if not ps:continue
            r=max(ps,key=lambda p:p.area)
            if r.area<max(9,.35*A):continue
            r=r.buffer(-.4,join_style=2).buffer(.4,join_style=2);ps=polys(r)
            if not ps:continue
            r=max(ps,key=lambda p:p.area)
        r=Polygon(r.exterior,[h for h in r.interiors if Polygon(h).area>25]).simplify(.3)
        if r.geom_type!='Polygon' or r.area<8:continue
        blds.append((i,r,bx.contains(c)))
    if blds:
        walk=D(walk,S.union_all([b[1] for b in blds]).buffer(.05))
    clean=lambda g:[p for p in polys(S.set_precision(g.intersection(bx),.03125) if not g.is_empty else g) if p.area>.6]
    walk=walk.intersection(bx);road=road.intersection(bx)
    land=S.union_all([land,road.buffer(3),walk.buffer(.5)]).intersection(bx)
    rest=D(land,S.union_all([road,walk,rail]))
    def layer(t,gs,rest):
        q=t.query(bx)
        if not len(q) or rest.is_empty:return S.Polygon(),rest
        u=S.union_all([gs[i] for i in q]).intersection(rest);return u,D(rest,u)
    sand,rest=layer(G['st'],G['sg'],rest);park,rest=layer(G['pt'],G['pg'],rest)
    L=[road,walk,rest,park,sand,rail.intersection(land)]
    out['L']=[[[np.array(p.exterior.coords)[:-1]]+[np.array(h.coords)[:-1] for h in p.interiors if Polygon(h).area>.3] for p in clean(g)] for g in L]
    # frontage flags
    B=[]
    S.prepare(road)
    maj=S.union_all([G['rg'][i].buffer(G['rw'][i]/2+1) for i in G['rt'].query(big) if G['rc'][i]<=4]) if len(G['rt'].query(big)) else S.Polygon();S.prepare(maj)
    for i,r,own in blds:
        if not own:continue
        r=S.geometry.polygon.orient(r,1.)
        p=np.array(r.exterior.coords);m=(p[1:]+p[:-1])/2;e=p[1:]-p[:-1];l=np.hypot(*e.T)+1e-9
        nrm=np.c_[e[:,1],-e[:,0]]/l[:,None]
        fl=np.zeros(len(m),int)
        for dd in(2.,5.,8.):
            q=S.points(m+nrm*dd);fl=np.maximum(fl,np.where(S.contains(road,q),1,0));fl=np.maximum(fl,np.where(S.contains(maj,q),2,0))
        B.append((i,p[:-1],fl,[np.array(S.geometry.polygon.orient(Polygon(h),1.).exterior.coords)[:-1][::-1] for h in r.interiors],r.area))
    out['B']=B
    return k,out

if __name__=='__main__':
    pieces,rails,npos,hh,samples=build_graph()
    bl=load('building');log('buildings',len(bl))
    bl=[x for x in bl if x['g'].geom_type in('Polygon','MultiPolygon') and not x['is_underground'] and x['class'] not in('storage_tank','roof','bridge')]
    for x in bl:
        if x['g'].geom_type=='MultiPolygon':x['g']=max(x['g'].geoms,key=lambda p:p.area)
        if not x['g'].is_valid:x['g']=max(polys(x['g'].buffer(0)) or [Polygon()],key=lambda p:p.area)
    bg=np.array([x['g'] for x in bl]);bt=S.STRtree(bg);log('b tree')
    # road widths, shrunk where real buildings pinch the street
    rg=[];rw=[];rs=[];rc=[]
    mids=[];own=[]
    for i,p in enumerate(pieces):
        w=(W1 if p['ow'] else W2)[p['c']]
        if p['link']:w=min(w,7.)
        p['w']=w
        for q in p['pts'][1:-1] if len(p['pts'])>2 else [p['pts'].mean(0)]:mids.append(q);own.append(i)
    _,dist=bt.query_nearest(S.points(np.array(mids)),return_distance=True,all_matches=False)
    dd=C.defaultdict(list)
    for o,d in zip(own,dist):dd[o].append(d)
    for i,p in enumerate(pieces):
        if p['br'] or p['c']<=2:mn=.8
        else:mn=.55
        ds=sorted(dd[i]);q=ds[len(ds)//3]
        if q>.3:p['w']=float(np.clip(2*(q-.5),mn*p['w'],p['w']))
    e_runs=[]
    for p in pieces:
        h=hh[p['ids']];p['h']=h;gr=h<=0
        i=0;n=len(h)
        while i<n-1:
            g=gr[i] and gr[i+1];j=i
            while j<n-1 and (gr[j] and gr[j+1])==g:j+=1
            if g and LineString(p['pts'][i:j+1]).length>.05:rg.append(LineString(p['pts'][i:j+1]));rw.append(p['w']);rs.append(SW[p['c']]);rc.append(p['c'])
            i=j
    log('ground runs',len(rg))
    water=[x for x in load('water') if x['g'].geom_type in('Polygon','MultiPolygon') and x['class']!='swimming_pool']
    lu=load('land_use');la=load('land')
    PK={'park','pitch','grass','garden','recreation_ground','golf_course','playground','cemetery','green','fairway','tee','wood','forest','scrub','grassland','wetland','farmland','military_x'}
    P=lambda L,ks:[g for x in L if x['class'] in ks for g in polys(x['g'].buffer(0))]
    pg=P(lu,PK)+P(la,PK);sg=P(la,{'beach','shingle'})+P(lu,{'bunker'})
    wg=[g for x in water for g in polys(x['g'].buffer(0))]
    lg=[S.remove_repeated_points(g,.05) for k,g in rails if k==0]
    GL=dict(rt=S.STRtree(rg),rg=rg,rw=rw,rs=rs,rc=rc,wt=S.STRtree(wg),wg=wg,lt=S.STRtree(lg),lg=lg,bt=bt,bg=bg,st=S.STRtree(sg),sg=sg,pt=S.STRtree(pg),pg=pg)
    keys=[(i,j) for i in range(int(BB[0]//T),int(BB[2]//T)+1) for j in range(int(BB[1]//T),int(BB[3]//T)+1)]
    with Pool(4) as pool:res=dict(pool.imap_unordered(tile_job,keys,chunksize=8))
    log('tiles',len(res))
    # ---- building attributes
    cent=np.array([[g.centroid.x,g.centroid.y] if not g.is_empty else [0,0] for g in bg]);area=S.area(bg)
    cell=C.Counter();small=C.Counter()
    for (x,z),a in zip(cent,area):
        c=(int(x//70),int(z//70));cell[c]+=1
        if a<55:small[c]+=1
    ind=S.union_all(P(lu,{'industrial','railway'}));S.prepare(ind);com=S.union_all(P(lu,{'commercial','retail'}));S.prepare(com)
    ptc=S.points(cent);inI=S.contains(ind,ptc);inC=S.contains(com,ptc)
    # kinds 0 chawl/old 1 rcc apartment 2 apartment balconies 3 painted mid-rise 4 glass office 5 modern tower 6 colonial stone 7 art deco 8 informal 9 mill/industrial
    rs_=np.random.RandomState(7).rand(len(bl),3)
    # measured data (tools/fetch_satellite.py): height, roof colour, canopy
    M=np.load(f'{SRC}/sat.npz');mH,mP,mC,mS=M['H'].astype(np.float32),M['P'].astype(np.float32),M['C'].astype(np.float32),M['S'].astype(np.float32)
    GX,GZ=-6600,-6400
    def inside(g,res):
        a=g.bounds;xs=np.arange(math.floor(a[0]/res)*res+res/2,a[2],res);zs=np.arange(math.floor(a[1]/res)*res+res/2,a[3],res);X,Z=np.meshgrid(xs,zs);X=X.ravel();Z=Z.ravel()
        m=S.contains_xy(g,X,Z) if len(X) else np.zeros(0,bool)
        if m.any():X,Z=X[m],Z[m]
        else:X,Z=np.array([(a[0]+a[2])/2]),np.array([(a[1]+a[3])/2])
        sh=mH.shape if res==2 else mS.shape;return np.clip(((Z-GZ)/res).astype(int),0,sh[0]-1),np.clip(((X-GX)/res).astype(int),0,sh[1]-1)
    msr=np.zeros(len(bl));rgb=np.zeros((len(bl),3));built=np.zeros(mH.shape,bool)
    for i,g in enumerate(bg):
        if g.is_empty:continue
        ix=inside(g,2);built[ix]=True
        if mP[ix].mean()>.12:msr[i]=np.percentile(mH[ix],75)
        rgb[i]=np.median(mS[inside(g,10)],0)
    log('measured',int((msr>0).sum()),'of',len(bl),'over 45 m',int((msr>=45).sum()))
    def attr(i,A):
        x=bl[i];nm=name(x);n=nm.lower();r,r2,r3=rs_[i];z=cent[i][1];c=(int(cent[i][0]//70),int(cent[i][1]//70))
        south=z>6800; lat_mid=2500<z<=6800
        h=x['height'];
        if h and h>330:h=None
        if not h and x['num_floors']:h=x['num_floors']*3.1+.8
        if not h and msr[i]>0:h=max(2.7,float(msr[i]))
        known=bool(h);cl=x['class']
        if not h:
            if small[c]>=22 and A<90:h=3+r*3.4
            elif A<28:h=3+r*1.5
            elif A<70:h=3.3*(1+int(r*2.6))
            elif cl in('industrial','warehouse','train_station') or (inI[i] and A>250):h=6+r*6
            elif any(k in n for k in('tower','heights','residency','sky')) and A>200:h=40+r*45
            elif A<160:h=3.2*(2+int(r*3.2))+.8
            elif A<900:
                h=3.2*(4+int(r*4.2))+.8
                if r2<(.02 if south else .055) and A>330:h=48+r*60
            elif A<3000:
                h=3.2*(3+int(r*5))+.8
                if r2<.04 and not south:h=60+r*80
            else:h=8+r*10
        if small[c]>=22 and A<90 and h<9.5:k=8
        elif cl in('industrial','warehouse') or (inI[i] and A>250 and h<16):k=9
        elif h>=45:k=4 if (inC[i] or cl in('office','commercial')) and r2>.35 else 5
        elif inC[i] and A>500 and r3<.45 and h>14:k=4
        elif south:k=6 if r3<.38 else 7 if r3<.6 else 0 if r3<.75 else 3
        elif lat_mid:k=0 if r3<.38 else 1 if r3<.6 else 2 if r3<.78 else 3
        else:k=7 if r3<.17 else 1 if r3<.45 else 2 if r3<.72 else 3 if r3<.9 else 0
        if 'church' in n or 'cathedral' in n or 'university' in n or 'terminus' in n or 'high court' in n or 'municipal corporation' in n:k=6
        for q,(hh_,kk) in {'gateway of india':(.1,6),'maharaj terminus':(20,6),'taj mahal palace':(24,6),'municipal corporation of greater':(26,6)}.items():
            if q in n:h,k=hh_,kk
        if abs(cent[i][0]+4094)<45 and abs(cent[i][1]-3882)<50: h,k=(2.4 if 'haji ali' in n else 5.5),6  # dargah is modelled by hand
        return h,k,nm if (nm and A>120) else ''
    lay=['road','walk','ground','park','sand','rail']
    bpt=[];bfl=[];boff=[0];bh=[];bk=[];bn=[];bc=[];hpt=[];hoff=[0];hb=[]
    ring_pt=[];ring_off=[0];ring_flag=[]
    tiles=[]
    for k in keys:
        o=res[k];cx,cz=(k[0]+.5)*T,(k[1]+.5)*T
        q=lambda a:np.clip(np.round((a-[cx,cz])*32),-32767,32767).astype(np.int16)
        t=[k[0],k[1],len(bh)]
        for i,p,fl,holes,A in o['B']:
            h,kd,nm=attr(i,A);bpt.append(q(p));bfl+=list(fl);boff.append(boff[-1]+len(p));bh.append(int(h*10));bk.append(kd);bn.append(sid(nm));c5=np.clip(rgb[i],0,255).astype(int)>>3;bc.append(int(c5[0]<<10|c5[1]<<5|c5[2]))
        t.append(len(bh))
        for L in o['L']:
            t.append(len(ring_flag))
            for poly in L:
                for ri,r in enumerate(poly):
                    if len(r)<3:continue
                    ring_pt.append(q(r));ring_off.append(ring_off[-1]+len(r));ring_flag.append(1 if ri else 0)
        t.append(len(ring_flag));tiles.append(t)
    log('b',len(bh),'bpts',boff[-1],'rings',len(ring_flag),'ring pts',ring_off[-1])
    # ---- trees: local maxima of the canopy model, clear of roofs, grouped by tile
    from scipy.ndimage import maximum_filter,gaussian_filter
    cs=gaussian_filter(mC,.6)+np.random.RandomState(3).rand(*mC.shape)*.01
    pk=(cs==maximum_filter(cs,size=3))&(mC>=3.5)&~built&(mP<.45);zi,xi=np.nonzero(pk);tx=GX+xi*2+1.;tz=GZ+zi*2+1.;hgt=mC[zi,xi];ti={(t[0],t[1]):n for n,t in enumerate(tiles)}
    own_=np.array([ti.get((int(a//T),int(b//T)),-1) for a,b in zip(tx,tz)]);o_=np.argsort(own_,kind='stable');o_=o_[own_[o_]>=0];tt=np.array(tiles)[own_[o_]]
    tp=np.round(np.c_[tx[o_]-(tt[:,0]+.5)*T,tz[o_]-(tt[:,1]+.5)*T]*32).astype(np.int16);to=np.searchsorted(own_[o_],np.arange(len(tiles)+1)).astype(np.uint32);log('trees',len(tp))
    from PIL import Image;import io
    bio=io.BytesIO();Image.fromarray(M['S']).save(bio,'WEBP',quality=82,method=6);sat=np.frombuffer(bio.getvalue(),np.uint8);log('ground image',len(sat)/1e3,'kB')
    # ---- graph
    ep=[];eh=[];eo=[0];em=[]
    for p in pieces:
        pts,h=p['pts'],p['h']
        if h.max()<=0 and len(pts)>2:
            pts=np.array(LineString(pts).simplify(.15).coords);h=np.zeros(len(pts))
        ep.append(pts);eh.append(h);eo.append(eo[-1]+len(pts));em.append([p['a'],p['b'],p['c'],round(p['w']*10),p['ow']|(2 if p['br'] else 0)|(4 if p['link'] else 0),p['nm']])
    rp=[];ro=[0];rk=[]
    for k,g in rails:
        c=np.array(g.simplify(.1).coords);rp.append(c);ro.append(ro[-1]+len(c));rk.append(k)
    inf=load('infrastructure')
    def pt(L,ks):return np.array([[x['g'].x,x['g'].y] for x in L if x['class'] in ks and x['g'].geom_type=='Point'],np.float32)
    bs=[x for x in inf if x['class']=='bus_stop']
    KEEP=('restaurant','cafe','coffee','bakery','shop','store','bank','hotel','sweet','pharmacy','market','jewel','clothing','fashion','electronics','book','bar','pub','fast_food','cinema','theat','salon','optic','grocery','supermarket','furniture','hardware','mobile','dairy','ice_cream','dessert','boutique','footwear','gym')
    sh=[]
    for x in load('place'):
        c=((x.get('categories') or {}).get('primary') or '') if 'categories' in x else ''
        c=c or (((x.get('taxonomy') or {}).get('primary')) or '') if 'taxonomy' in x else c
        n=name(x)
        if any(k in c for k in KEEP) and 3<len(n)<27 and (x.get('confidence') or 0)>.45 and not n.lower().startswith(('dr ','dr.','adv')):sh.append((x['g'].x,x['g'].y,sid(n)))
    log('shops',len(sh))
    A={'bpt':np.concatenate(bpt),'bfl':np.array(bfl,np.uint8),'boff':np.array(boff,np.uint32),'bh':np.array(bh,np.uint16),'bk':np.array(bk,np.uint8),'bn':np.array(bn,np.uint32),'bc':np.array(bc,np.uint16),'tp':tp,'th':np.clip(hgt[o_]*8,0,255).astype(np.uint8),'to':to,'sat':sat,
       'rpt':np.concatenate(ring_pt),'roff':np.array(ring_off,np.uint32),'rfl':np.array(ring_flag,np.uint8),'tiles':np.array(tiles,np.int32),
       'np':npos.astype(np.float32),'ep':np.concatenate(ep).astype(np.float32),'eh':np.round(np.concatenate(eh)*100).astype(np.uint16),'eo':np.array(eo,np.uint32),'em':np.array(em,np.int32),
       'lp':np.concatenate(rp).astype(np.float32),'lo':np.array(ro,np.uint32),'lk':np.array(rk,np.uint8),
       'sig':pt(inf,{'traffic_signals'}),'tree':pt(la,{'tree'}),'bus':np.array([[x['g'].x,x['g'].y,sid(name(x))] for x in bs],np.float32),'shop':np.array(sh,np.float32)}
    ty={'int16':'i16','uint8':'u8','uint32':'u32','uint16':'u16','int32':'i32','float32':'f32'}
    head={'tile':T,'lon0':LON0,'lat0':LAT0,'kx':KX,'ky':KY,'arrays':{}};body=b''
    for k,a in A.items():
        b=a.tobytes();head['arrays'][k]=[ty[a.dtype.name],len(body),int(a.size)];body+=b+b'\0'*(-len(b)%4)
    head['strings']=strings
    H=json.dumps(head,ensure_ascii=False,separators=(',',':')).encode();H+=b' '*(-len(H)%4)
    raw=np.uint32(len(H)).tobytes()+H+body
    open(OUT,'wb').write(gzip.compress(raw,9));log('raw',len(raw)/1e6,'gz',len(open(OUT,'rb').read())/1e6)
    print({k:len(a) for k,a in A.items()})
