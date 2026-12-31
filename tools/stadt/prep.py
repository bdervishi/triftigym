import numpy as np; from scipy import ndimage as nd; from PIL import Image, ImageDraw
Image.MAX_IMAGE_PIXELS=None
d=np.load("mesh.npz"); T,K,B=d["T"],d["K"],d["B"]
alti=np.array(Image.open("alti.tif")).astype(float)-400; print("Gelaende",alti.shape,alti.min(),alti.max())
def ground(x,y): return nd.map_coordinates(alti,[np.clip((1000-y)/2-.5,0,499),np.clip(x/2-.5,0,499)],order=1)
# window: 450 m around the street
cx,cy=290,730; c=T.mean(1); near=(abs(c[:,0]-cx)<290)&(abs(c[:,1]-cy)<270)&(K<2); T,K,B=T[near],K[near],B[near]
n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]); L=np.linalg.norm(n,axis=1); ok=L>1e-4; T,K,B,n=T[ok],K[ok],B[ok],n[ok]/L[ok,None]
A=np.zeros((len(T),3,4),np.float32)  # u along the wall, wall width, height above ground, wall height
seed=((B*2654435761)%1000/1000).astype(np.float32)
for b in np.unique(B):
    ib=np.where(B==b)[0]; w=ib[(K[ib]==1)&(abs(n[ib][:,2])<.2)]
    if not len(w): continue
    ang=np.round(np.arctan2(n[w][:,1],n[w][:,0])/np.radians(4)).astype(int)%90; off=np.round((T[w].mean(1)*np.stack([np.cos(np.radians(ang*4)),np.sin(np.radians(ang*4)),0*ang],1)).sum(1)/.6).astype(int)
    for key in set(zip(ang,off)):
        i=w[(ang==key[0])&(off==key[1])]; a=np.radians(key[0]*4); t=np.array([-np.sin(a),np.cos(a)]); u=T[i][:,:,:2]@t; z=T[i][:,:,2]; mid=T[i][:,:,:2].reshape(-1,2).mean(0); g=float(ground(np.array([mid[0]]),np.array([mid[1]]))[0])
        A[i,:,0]=u-u.min(); A[i,:,1]=np.ptp(u); A[i,:,2]=z-g; A[i,:,3]=z.max()-g
xyz=lambda p: np.stack([p[...,0],p[...,2],-p[...,1]],-1)
out=np.concatenate([xyz(T),np.repeat(xyz(n)[:,None],3,1),A,np.repeat(np.stack([seed,K.astype(np.float32)],1)[:,None],3,1)],2).astype(np.float32); out.reshape(-1,12).tofile("web/haus.bin"); print("Dreiecke",len(T),"Bauten",len(np.unique(B)))
# ground: footprints -> distance to the houses gives pavement and road
S=4; full=d; TT,KK=full["T"],full["K"]; im=Image.new("L",(1000*S,1000*S)); dr=ImageDraw.Draw(im)
for t in TT[KK==2]: dr.polygon([(p[0]*S,(1000-p[1])*S) for p in t],fill=255,outline=255)
dist=nd.gaussian_filter(nd.distance_transform_edt(np.array(im)==0)/S,3)
veg=np.array(Image.open("dop.png").resize((1000*S,1000*S),Image.BOX)).astype(float); green=nd.gaussian_filter(((veg[...,1]-np.maximum(veg[...,0],veg[...,2]))>6).astype(float),3)
Image.fromarray(np.stack([np.clip(dist*16,0,255),np.clip(green*255,0,255),veg.mean(2)],-1).astype(np.uint8)).crop((0,0,2400,2400)).save("web/boden.png")
alti.astype(np.float32).tofile("web/gelaende.bin")
