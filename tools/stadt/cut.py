import sys,re,zipfile,pickle
src,out=sys.argv[1:3]; E0,E1,N0,N1=2682000,2683000,1247000,1248000
z=zipfile.ZipFile(src); f=z.open(z.namelist()[0]); buf=b""; keep=[]; n=0; pos=re.compile(rb"<gml:pos(?:List)?[^>]*>\s*([\d.]+)\s+([\d.]+)")
END=re.compile(rb"</(?:core:|)cityObjectMember>")
while True:
    c=f.read(1<<24)
    if not c: break
    buf+=c; parts=END.split(buf); buf=parts.pop()
    for p in parts:
        n+=1; m=pos.search(p)
        if m and E0<=float(m[1])<E1 and N0<=float(m[2])<N1: keep.append(p)
pickle.dump(keep,open(out,"wb")); print(src,n,len(keep),sum(map(len,keep)))
