"""Pull measured data for Mumbai and regrid it to the game's local frame -> <out>/sat.npz
  H,P  building height (m) and presence, 2 m   Google Open Buildings 2.5D Temporal, 2023 (CC BY 4.0)
  C    tree canopy height (m), 2 m             Meta / WRI global canopy height (CC BY 4.0)
  S    true colour, 10 m                       Copernicus Sentinel-2 L2A, 5 Feb 2025
usage: python tools/fetch_satellite.py osm      (needs numpy scipy rasterio pyproj; about a minute)"""
import sys,os,json,math,urllib.request,concurrent.futures as cf
import numpy as np,rasterio
from pyproj import Transformer
from rasterio.windows import from_bounds
from rasterio.enums import Resampling
from rasterio.warp import transform_bounds
from scipy.ndimage import map_coordinates
os.environ.update(GDAL_DISABLE_READDIR_ON_OPEN='EMPTY_DIR',GDAL_HTTP_TIMEOUT='60',GDAL_HTTP_MAX_RETRY='3')
LL=(72.784,18.886,72.888,19.077);LON0,LAT0=72.84778,19.01782;KX=111320*math.cos(math.radians(LAT0));KY=110690.
X0,X1,Z0,Z1=-6600,4000,-6400,14300
G='https://storage.googleapis.com/open-buildings-temporal-data/v1/'
def read(u,bands,res):
    with rasterio.open('/vsicurl/'+u) as d:
        b=transform_bounds('EPSG:4326',d.crs,*LL);b=(max(b[0],d.bounds.left),max(b[1],d.bounds.bottom),min(b[2],d.bounds.right),min(b[3],d.bounds.top))
        H,W=int((b[3]-b[1])/res),int((b[2]-b[0])/res);return d.read(bands,window=from_bounds(*b,d.transform),out_shape=(len(bands),H,W),resampling=Resampling.average),b,str(d.crs)
def grid(res):
    X,Z=np.meshgrid(np.arange(X0+res/2,X1,res),np.arange(Z0+res/2,Z1,res));return X/KX+LON0,LAT0-Z/KY
def sample(parts,band,lon,lat):
    E,N=Transformer.from_crs('EPSG:4326',parts[0][2],always_xy=True).transform(lon,lat);o=np.zeros(lon.shape,np.float32)
    for a,b,_ in parts:
        a=a[band].astype(np.float32);H,W=a.shape;c=(E-b[0])/(b[2]-b[0])*W-.5;r=(b[3]-N)/(b[3]-b[1])*H-.5;m=(c>-.6)&(c<W-.4)&(r>-.6)&(r<H-.4)
        o[m]=map_coordinates(a,[r[m],c[m]],order=1,mode='nearest')
    return o
man=json.load(urllib.request.urlopen(G+'manifests/3b_EPSG_32643_2023_06_30.json',timeout=60));b=transform_bounds('EPSG:4326','EPSG:32643',*LL);U=[]
for s in man['tilesets'][0]['sources']:
    a,d=s['affineTransform'],s['dimensions'];x,y=a['translateX'],a['translateY']
    if x<b[2] and x+d['width']*.5>b[0] and y-d['height']*.5<b[3] and y>b[1]:U.append(G+'geotiffs/3b'+s['uris'][0])
S2='https://sentinel-cogs.s3.us-west-2.amazonaws.com/sentinel-s2-l2a-cogs/43/Q/%s/2025/2/S2B_43Q%s_20250205_0_L2A/TCI.tif'
with cf.ThreadPoolExecutor(6) as ex:
    h=[ex.submit(read,u,[2,3],2) for u in U];c=ex.submit(read,'https://dataforgood-fb-data.s3.amazonaws.com/forests/v1/alsgedi_global_v6_float/chm/123300311.tif',[1],2.4);s=[ex.submit(read,S2%(t,t),[1,2,3],10) for t in('BA','BB')]
    h=[f.result() for f in h];c=[c.result()];s=[f.result() for f in s]
g=grid(2);H=sample(h,0,*g);P=sample(h,1,*g);C=sample(c,0,*g);g=grid(10);S=np.stack([sample(s,i,*g) for i in range(3)],-1)
np.savez(sys.argv[1]+'/sat.npz',H=H.astype(np.float16),P=P.astype(np.float16),C=C.astype(np.float16),S=S.astype(np.uint8));print(H.shape,S.shape,'built',round(float((P>.5).mean()),3))
