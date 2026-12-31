import pickle,re,numpy as np,gzip,collections
P=pickle.load(open("a.pkl","rb"))+pickle.load(open("b.pkl","rb")); O=np.array([2682000,1247000,400.])
surf=re.compile(rb"<bldg:(RoofSurface|WallSurface|GroundSurface|ClosureSurface|OuterFloorSurface|OuterCeilingSurface)\b.*?</bldg:\1>",re.S); pl=re.compile(rb"<gml:posList[^>]*>([^<]+)<")
T=[];K=[];B=[];cnt=collections.Counter(); art=collections.Counter()
for i,p in enumerate(P):
    a=re.search(rb'OBJEKTART">\s*<gen:value>([^<]+)',p); art[a[1].decode() if a else "?"]+=1
    for m in surf.finditer(p):
        for q in pl.finditer(m[0]):
            v=np.fromstring(q[1].decode(),sep=" ").reshape(-1,3)-O; v=v[:-1]
            k={b"RoofSurface":0,b"WallSurface":1}.get(m[1],2)
            for j in range(1,len(v)-1): T.append((v[0],v[j],v[j+1])); K.append(k); B.append(i)
            cnt[m[1].decode(),len(v)]+=1
T=np.array(T);K=np.array(K);B=np.array(B); print(len(P),"Bauten",T.shape,np.bincount(K)); print(cnt.most_common(8)); print(art.most_common(8))
np.savez("mesh.npz",T=T,K=K,B=B)
use=K<2; t=T[use]; q=np.round(t.reshape(-1,3)*20).astype(np.int32); u,ix=np.unique(q,axis=0,return_inverse=True); ix=ix.reshape(-1); 
g=len(gzip.compress(u.astype(np.int16).tobytes(),9))+len(gzip.compress(ix.astype(np.uint32).tobytes(),9)); print("ohne Boden:",use.sum(),"Dreiecke,",len(u),"Punkte, gzip ~",round(g/1e6,2),"MB")
import sys
