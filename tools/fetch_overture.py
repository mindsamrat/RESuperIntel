import sys,os,re,urllib.request,pyarrow.parquet as pq,pyarrow as pa,pyarrow.compute as pc,io,concurrent.futures as cf
REL,theme,typ=sys.argv[1:4]
B=(72.785,18.890,72.885,19.075)
H="https://overturemaps-us-west-2.s3.amazonaws.com/"
def get(u,r=None):
    for i in range(6):
        try:
            return urllib.request.urlopen(urllib.request.Request(u,headers={'Range':r} if r else {}),timeout=90).read()
        except Exception as e: err=e
    raise err
keys=[];tok=''
while True:
    x=get(f"{H}?list-type=2&prefix={REL}theme={theme}/type={typ}/"+tok).decode()
    keys+=re.findall(r'<Key>([^<]*)</Key><LastModified>[^<]*</LastModified>.*?<Size>(\d+)</Size>',x)
    m=re.search(r'<NextContinuationToken>([^<]*)<',x)
    if not m:break
    import urllib.parse;tok='&continuation-token='+urllib.parse.quote(m[1],safe='')
print(len(keys),'files')
class F(io.RawIOBase):
    def __init__(s,k,n): s.u=H+k;s.n=n;s.p=0;s.c={}
    def seekable(s):return True
    def readable(s):return True
    def tell(s):return s.p
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.n+o;return s.p
    def read(s,n=-1):
        if n is None or n<0:n=s.n-s.p
        if n==0:return b''
        d=get(s.u,f'bytes={s.p}-{s.p+n-1}');s.p+=len(d);return d
def one(kn):
    k,n=kn;f=pq.ParquetFile(F(k,int(n)));md=f.metadata;out=[]
    idx={md.schema.column(i).path:i for i in range(md.num_columns)}
    rgs=[]
    for g in range(md.num_row_groups):
        rg=md.row_group(g);s=lambda c:rg.column(idx['bbox.'+c]).statistics
        if s('xmin').min<=B[2] and s('xmax').max>=B[0] and s('ymin').min<=B[3] and s('ymax').max>=B[1]: rgs.append(g)
    for g in rgs:
        t=f.read_row_group(g);b=t['bbox'].combine_chunks()
        m=pc.and_(pc.and_(pc.less_equal(b.field('xmin'),B[2]),pc.greater_equal(b.field('xmax'),B[0])),pc.and_(pc.less_equal(b.field('ymin'),B[3]),pc.greater_equal(b.field('ymax'),B[1])))
        t=t.filter(m)
        if t.num_rows:out.append(t)
    return out
with cf.ThreadPoolExecutor(24) as ex: r=[t for l in ex.map(one,keys) for t in l]
t=pa.concat_tables(r,promote_options='permissive');pq.write_table(t,f'osm/{typ}.parquet');print(typ,t.num_rows)
