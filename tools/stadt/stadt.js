import * as T from "three"; import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
const q=new URLSearchParams(location.search), W=+q.get("w")||1600, H=+q.get("h")||900;
const r=new T.WebGLRenderer({canvas:document.getElementById("c"),antialias:false,preserveDrawingBuffer:true}); r.setSize(W,H); r.shadowMap.enabled=true; r.shadowMap.type=T.PCFShadowMap; r.toneMapping=T.NoToneMapping;
const bin=async f=>new Float32Array(await (await fetch(f)).arrayBuffer()), tex=u=>new Promise(k=>new T.TextureLoader().load(u,k));
const [haus,hoehe,boden]=await Promise.all([bin("haus.bin"),bin("gelaende.bin"),tex("boden.png")]); boden.flipY=false; boden.colorSpace=T.NoColorSpace; boden.anisotropy=8;
const cnv=document.createElement("canvas"); cnv.width=cnv.height=2400; const cx=cnv.getContext("2d",{willReadFrequently:true}); cx.drawImage(boden.image,0,0); const px=cx.getImageData(0,0,2400,2400).data;
const dist=(x,z)=>px[4*((Math.round((1000+z)*4))*2400+Math.round(x*4))]/16;
const g=(x,z)=>{const c=Math.min(498,Math.max(0,x/2-.5)),l=Math.min(498,Math.max(0,(1000+z)/2-.5)),i=c|0,j=l|0,a=c-i,b=l-j,v=(i,j)=>hoehe[j*500+i];return (v(i,j)*(1-a)+v(i+1,j)*a)*(1-b)+(v(i,j+1)*(1-a)+v(i+1,j+1)*a)*b;};
const sun=new T.Vector3(-.70,.155,-.62).normalize(), scene=new T.Scene();
const NOISE=`float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+1.),f.x),f.y);}float fb(vec2 p){return ns(p)*.5+ns(p*2.1)*.25+ns(p*4.3)*.125+ns(p*8.7)*.0625;}`;
const SKY=`vec3 sky(vec3 d){float s=max(dot(d,SUN),0.),y=max(d.y,0.);vec3 c=mix(vec3(1.25,.72,.36),vec3(.42,.52,.66),smoothstep(0.,.42,y));c=mix(c,vec3(.20,.34,.58),smoothstep(.3,1.,y));c+=vec3(1.6,.85,.35)*pow(s,7.)*.55+vec3(3.,1.9,.9)*pow(s,60.)+vec3(40.,28.,16.)*smoothstep(.9994,.9998,s);return mix(c,vec3(.30,.24,.21),smoothstep(0.,-.08,d.y));}`;
const SUNGL=`const vec3 SUN=vec3(${sun.toArray().map(v=>v.toFixed(5)).join(",")});`;
const skyMat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:"varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.);gl_Position=p.xyww;}",fragmentShader:SUNGL+SKY+"varying vec3 d;void main(){gl_FragColor=vec4(min(sky(normalize(d)),vec3(30.)),1.);}"});
const dome=new T.Mesh(new T.SphereGeometry(10,48,24),skyMat); dome.frustumCulled=false; const es=new T.Scene(); es.add(new T.Mesh(dome.geometry,skyMat)); const pm=new T.PMREMGenerator(r); scene.environment=pm.fromScene(es,.02).texture; scene.environmentIntensity=.50; scene.add(dome);
// houses
const G=new T.BufferGeometry(), ib=new T.InterleavedBuffer(haus,12); G.setAttribute("position",new T.InterleavedBufferAttribute(ib,3,0)); G.setAttribute("normal",new T.InterleavedBufferAttribute(ib,3,3)); G.setAttribute("wand",new T.InterleavedBufferAttribute(ib,4,6)); G.setAttribute("art",new T.InterleavedBufferAttribute(ib,2,10));
const hm=new T.MeshStandardMaterial({side:T.DoubleSide,roughness:.9});
hm.onBeforeCompile=s=>{
 s.vertexShader=s.vertexShader.replace("#include <common>","#include <common>\nattribute vec4 wand;attribute vec2 art;varying vec4 vw;varying vec2 va;varying vec3 wp,wn;").replace("#include <begin_vertex>","#include <begin_vertex>\nvw=wand;va=art;wp=position;wn=normal;");
 s.fragmentShader=s.fragmentShader.replace("#include <common>","#include <common>\nvarying vec4 vw;varying vec2 va;varying vec3 wp,wn;"+NOISE+`
 vec3 fc;float fr,fm;vec3 fe;
 float bx(vec2 p,vec2 c,vec2 h){vec2 d=abs(p-c)-h;return max(d.x,d.y);}
 void fassade(){float s=floor(va.x*1000.+.5)/1000.;vec3 P[7];P[0]=vec3(.62,.54,.41);P[1]=vec3(.58,.42,.26);P[2]=vec3(.55,.52,.47);P[3]=vec3(.66,.62,.54);P[4]=vec3(.46,.44,.42);P[5]=vec3(.56,.36,.27);P[6]=vec3(.50,.52,.43);
  int i=int(s*6.99);vec3 base=P[0];for(int k=0;k<7;k++)if(k==i)base=P[k];fe=vec3(0);fm=0.;fr=.92;
  float dirt=fb(wp.xz*.35+wp.y*.5);
  if(va.y<.5){bool ton=fract(s*13.)<.62;vec3 c=ton?vec3(.34,.15,.09):vec3(.17,.17,.18);float row=fract(wp.y*3.2+ns(wp.xz*2.)*.1);fc=c*(.7+.5*dirt)*(ton?.72+.4*smoothstep(0.,.35,row):1.);fr=ton?.85:.55;return;}
  float u=vw.x,w=vw.y,v=vw.z,h=vw.w;fc=base*(.74+.34*dirt)*(.86+.14*smoothstep(0.,3.,v));fc*=1.+.05*(ns(vec2(u*9.,v*9.))-.5);
  if(w<1.7||h<4.){return;}
  vec3 V=normalize(cameraPosition-wp),N=normalize(wn);if(dot(N,V)<0.)N=-N;vec3 t=normalize(vec3(wn.z,0,-wn.x));vec2 par=-vec2(dot(V,t),V.y)/max(dot(V,N),.12);
  float gf=4.1,nf=max(1.,floor((h-gf-.7)/3.15)),fh=(h-gf-.7)/nf,nc=max(1.,floor(w/2.75)),cw=w/nc;
  if(v>h-.55){fc=base*1.12;if(v<h-.42)fc*=.55;return;}
  if(v>gf-.28&&v<gf){fc=base*1.15;if(v<gf-.22)fc*=.5;return;}
  float aa=fwidth(u)+fwidth(v);
  if(v>=gf){vec2 id=vec2(floor(u/cw),floor((v-gf)/fh)),p=vec2(fract(u/cw)*cw-cw*.5,fract((v-gf)/fh)*fh-fh*.52);float rnd=h2(id+s*91.);vec2 hs=vec2(min(.58,cw*.27),min(.92,fh*.33));
   if(id.y>=nf)return;
   float in0=bx(p,vec2(0),hs);
   if(in0<0.){vec2 qv=p+par*.2;float in1=bx(qv,vec2(0),hs);
     if(in1>0.){fc=base*(p.y>hs.y-.5?.45:.8);return;}
     float fram=max(-bx(qv,vec2(0),hs-.07),0.);bool f=bx(qv,vec2(0),hs-.075)>0.||abs(qv.x)<.045||abs(qv.y-hs.y*.42)<.03;
     if(f){fc=vec3(.62,.60,.55);fr=.5;return;}
     vec2 in2=p+par*.9;fc=vec3(.02,.022,.026);fr=.06;fm=0.;float cur=step(hs.x*.45,abs(in2.x))*step(.3,rnd);fc=mix(fc,vec3(.30,.28,.25)*(.6+.4*sin(in2.x*60.)),cur*.55);
     if(rnd>.84)fe=vec3(1.,.55,.22)*(.30+.25*cur);return;}
   if(bx(p,vec2(0),hs+.11)<0.){fc=base*1.22;return;}
   if(bx(p,vec2(0,-hs.y-.16),vec2(hs.x+.2,.06))<0.){fc=base*1.3;return;}
   if(bx(p,vec2(0,-hs.y-.32),vec2(hs.x+.2,.1))<0.)fc*=.68;
   if(fract(s*7.3)<.55&&cw>2.3){float lx=abs(p.x)-(hs.x+.12+.28);if(max(abs(lx)-.27,abs(p.y)-hs.y)<0.){vec3 L=fract(s*3.7)<.4?vec3(.09,.19,.13):fract(s*3.7)<.7?vec3(.24,.10,.07):vec3(.26,.27,.27);fc=L*(.62+.5*smoothstep(.15,.6,fract(p.y*13.)));fr=.6;return;}}
   return;}
  float n2=max(1.,floor(w/4.4)),c2=w/n2,k=floor(u/c2);vec2 p=vec2(fract(u/c2)*c2-c2*.5,v);float rs=h2(vec2(k,s*37.));bool shop=fract(s*5.1)<.72;
  if(!shop){fc=base*.72;if(bx(p,vec2(0,1.9),vec2(.6,.85))<0.){fc=vec3(.03);fr=.08;if(rs>.6)fe=vec3(.9,.5,.2)*.5;}return;}
  vec2 hs=vec2(c2*.5-.32,1.42);
  if(bx(p,vec2(0,3.42),vec2(c2*.5-.2,.28))<0.){vec3 S=rs<.3?vec3(.05,.16,.11):rs<.55?vec3(.30,.05,.04):rs<.8?vec3(.07,.09,.13):vec3(.34,.24,.08);fc=S;fr=.45;return;}
  if(bx(p,vec2(0,1.72),hs)<0.){vec2 z=p+par*.25;if(bx(z,vec2(0,1.72),hs)>0.){fc=vec3(.14);return;}if(abs(z.x)<.04||bx(z,vec2(0,1.72),hs-.07)>0.){fc=vec3(.07);fr=.4;return;}
    vec2 y=p+par*1.6;vec2 gi=vec2(floor(y.x/.27),floor(y.y/.52)),gf2=vec2(fract(y.x/.27),fract(y.y/.52));float rr=h2(gi+floor(rs*50.)),rh=h2(gi*1.7+3.);bool da=gf2.y<.35+.5*rh&&abs(gf2.x-.5)<.3+.16*rr&&gf2.y>.06&&y.y>.5&&y.y<2.6;vec3 ware=mix(vec3(.9,.45,.16),mix(vec3(.25,.42,.36),vec3(.75,.68,.55),rh),step(.45,rr));float li=.16+.5*smoothstep(1.2,3.1,y.y);vec3 innen=vec3(1.,.62,.32)*li*.55;if(da)innen=ware*li*.95;if(gf2.y<.06&&y.y<2.7)innen*=.35;if(rs<.22)innen*=.12;fc=vec3(.02);fr=.05;fe=innen*(.55+.5*rs);return;}
  fc=base*.5;}`)
 .replace("#include <map_fragment>","fassade();diffuseColor.rgb=fc;")
 .replace("#include <roughnessmap_fragment>","float roughnessFactor=fr;")
 .replace("#include <emissivemap_fragment>","totalEmissiveRadiance=fe;");};
const houses=new T.Mesh(G,hm); houses.castShadow=houses.receiveShadow=true; scene.add(houses);
// ground
const gg=new T.PlaneGeometry(600,600,300,300); gg.rotateX(-Math.PI/2); gg.translate(300,0,-700); {const p=gg.attributes.position; for(let i=0;i<p.count;i++)p.setY(i,g(p.getX(i),p.getZ(i))); gg.computeVertexNormals();}
const BOD=`uniform sampler2D bo;varying vec3 wp;`+NOISE+`vec3 gc;float gr;float nass;float kante(float d){return smoothstep(2.9,2.96,d);}
void bodenf(){vec3 b=texture2D(bo,vec2(wp.x/600.,(1000.+wp.z)/600.)).rgb;float d=b.r*15.94;float gruen=smoothstep(.35,.6,b.g);float road=kante(d);vec2 p=mat2(.73,-.68,.68,.73)*wp.xz;float n=fb(p*.55),f=ns(p*38.);
 vec2 sl=p/vec2(.95,.95);vec2 e=abs(fract(sl)-.5);float fuge=smoothstep(.482,.495,max(e.x,e.y));vec3 pf=vec3(.30,.285,.265)*(.72+.35*h2(floor(sl))*.6+.35*n)*(1.-.55*fuge);float gum=smoothstep(.93,.97,ns(p*3.7+9.));pf*=1.-.45*gum;
 float cr=1.-smoothstep(.0,.022,abs(fb(p*.42+3.)-.47));vec3 as=vec3(.085,.083,.085)*(.75+.4*n+.35*(f-.5));as*=1.-.5*cr;float flick=step(.62,ns(p*vec2(.09,.21)+40.));as*=1.-.22*flick;
 gc=mix(pf,as,road);float bord=smoothstep(2.72,2.76,d)*(1.-smoothstep(2.94,2.99,d));gc=mix(gc,vec3(.40,.38,.35)*(.8+.3*f),bord);
 nass=road*smoothstep(.50,.63,fb(p*.21+7.)+.13*(1.-smoothstep(3.,4.4,d)));nass=max(nass,road*.16);gc*=1.-.45*nass;gr=mix(.86,.10,nass);
 gc=mix(gc,vec3(.09,.12,.04)*(.7+.6*f),gruen);nass*=1.-gruen;gr=mix(gr,.95,gruen);}`;
const gm=new T.MeshStandardMaterial(), vs=s=>s.replace("#include <common>","#include <common>\nvarying vec3 wp;").replace("#include <begin_vertex>","#include <begin_vertex>\nwp=position;");
gm.onBeforeCompile=s=>{s.uniforms.bo={value:boden};s.vertexShader=vs(s.vertexShader);s.fragmentShader=s.fragmentShader.replace("#include <common>","#include <common>\n"+BOD).replace("#include <map_fragment>","bodenf();diffuseColor.rgb=gc;").replace("#include <roughnessmap_fragment>","float roughnessFactor=max(gr,.35);");};
const ground=new T.Mesh(gg,gm); ground.receiveShadow=true; scene.add(ground);
// street: axis, trees, lamps, cars, thread
const A=new T.Vector2(+q.get("ax")||345,-(+q.get("ay")||697)), Z=new T.Vector2(+q.get("zx")||237,-(+q.get("zy")||797)), dir=Z.clone().sub(A).normalize(), side=new T.Vector2(-dir.y,dir.x);
const rnd=(()=>{let s=7;return()=>(s=(s*16807)%2147483647)/2147483647;})();
const rand=(t,sgn,want)=>{for(let o=0;o<16;o+=.2){const x=A.x+dir.x*t+side.x*o*sgn,z=A.y+dir.y*t+side.y*o*sgn;if(dist(x,z)<=want)return[x,z,o];}return null;};
const std=(c,ro=.8,me=0,e=0,ei=1)=>new T.MeshStandardMaterial({color:c,roughness:ro,metalness:me,emissive:e,emissiveIntensity:ei});
const add=(geo,mat,sh=true)=>{const m=new T.Mesh(geo,mat);m.castShadow=sh;m.receiveShadow=true;scene.add(m);return m;};
const tree=()=>{const parts=[],up=new T.Vector3(0,1,0);const br=(p,d,l,w,n)=>{const e=p.clone().addScaledVector(d,l),c=new T.CylinderGeometry(w*.66,w,l,n>4?8:4,1,true);c.applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d));c.translate(...p.clone().add(e).multiplyScalar(.5).toArray());parts.push(c);if(n<=0)return;const k=n>4?4:n>2?3:2;for(let i=0;i<k;i++){const a=i*2.4+rnd()*2,s=.42+rnd()*.35,v=new T.Vector3(Math.cos(a)*s,1-.3*s,Math.sin(a)*s).applyQuaternion(new T.Quaternion().setFromUnitVectors(up,d)).normalize();v.y+=.12;br(e,v.normalize(),l*(.62+rnd()*.2),w*.6,n-1);}};br(new T.Vector3(),new T.Vector3(.03,1,.02).normalize(),2.7,.15,6);return mergeGeometries(parts);};
const trees=[tree(),tree()], bark=std(0x2a221c,.95);
for(let t=16,i=0;t<150;t+=15,i++){const p=rand(t,1,3.3);if(p&&p[2]>2.5){const m=add(trees[i%2],bark);m.position.set(p[0],g(p[0],p[1]),p[1]);m.rotation.y=i*2.1;m.scale.setScalar(.92+rnd()*.2);}}
const lamp=mergeGeometries([new T.CylinderGeometry(.05,.08,6.4,8).translate(0,3.2,0),new T.CylinderGeometry(.035,.035,1.5,6).rotateZ(Math.PI/2).translate(.7,6.35,0),new T.BoxGeometry(.62,.09,.2).translate(1.5,6.33,0)]), lm=std(0x23262a,.5,.7);
for(let t=9;t<150;t+=30){const p=rand(t,-1,3.05);if(p){const m=add(lamp,lm);m.position.set(p[0],g(p[0],p[1]),p[1]);m.rotation.y=Math.atan2(side.y,-side.x)+Math.PI;}}
const shape=pts=>{const s=new T.Shape();s.moveTo(...pts[0]);s.splineThru(pts.slice(1).map(p=>new T.Vector2(...p)));return s;};
const poly=pts=>{const s=new T.Shape();pts.forEach((p,i)=>i?s.lineTo(...p):s.moveTo(...p));s.closePath();return s;};
const ext=(s,w,b)=>new T.ExtrudeGeometry(s,{depth:w-2*b,bevelEnabled:true,bevelThickness:b,bevelSize:b,bevelSegments:4,steps:1}).translate(0,0,-(w-2*b)/2);
const body=ext(poly([[-2.0,.38],[-2.08,.62],[-2.0,.86],[-1.75,.93],[1.05,.90],[1.85,.78],[2.02,.62],[2.0,.38]]),1.78,.09), cab=ext(poly([[-1.75,.9],[-1.45,1.36],[-1.1,1.44],[.15,1.44],[.5,1.34],[1.12,.92]]),1.52,.12), roof=ext(poly([[-1.36,1.42],[-1.05,1.50],[.12,1.50],[.36,1.43]]),1.36,.05);
const wh=mergeGeometries([[-1.3,.78],[-1.3,-.78],[1.28,.78],[1.28,-.78]].map(([x,z])=>new T.CylinderGeometry(.33,.33,.22,24).rotateX(Math.PI/2).translate(x,.33,z))), rim=mergeGeometries([[-1.3,.9],[-1.3,-.9],[1.28,.9],[1.28,-.9]].map(([x,z])=>new T.CylinderGeometry(.2,.2,.02,16).rotateX(Math.PI/2).translate(x,.33,z))), tail=mergeGeometries([.62,-.62].map(z=>new T.BoxGeometry(.05,.13,.36).translate(-2.14,.76,z)));
const glass=std(0x0a0d10,.05,.2), rub=std(0x0c0c0c,.9), rims=std(0x8d8f92,.3,.9), red=std(0x300404,.3,0,0xff1a08,1.1), farb=[0x3a3d40,0x0b0d10,0x6b6a66,0x0f2233,0x3d0b09,0x171f18,0x55534f];
for(let t=26,i=0;t<150;t+=5.6+rnd()*.9,i++){if(rnd()<.14)continue;const p=rand(t,-1,4.25);if(!p||p[2]<1.2)continue;const c=new T.Group();[[body,new T.MeshPhysicalMaterial({color:farb[(i*3+1)%7],roughness:.38,metalness:.35,clearcoat:1,clearcoatRoughness:.06})],[cab,glass],[roof,std(farb[(i*3+1)%7],.35,.3)],[wh,rub],[rim,rims],[tail,red]].forEach(([a,b])=>{const m=new T.Mesh(a,b);m.castShadow=m.receiveShadow=true;c.add(m);});c.position.set(p[0],g(p[0],p[1])+.01,p[1]);c.rotation.y=Math.atan2(-dir.y,dir.x)+(rnd()-.5)*.03;scene.add(c);}
// the green thread leads along the street
const pts=[];for(let t=2.5;t<130;t+=5){const o=Math.sin(t*.085)*1.5+.6,x=A.x+dir.x*t+side.x*o,z=A.y+dir.y*t+side.y*o;pts.push(new T.Vector3(x,g(x,z)+.09,z));}
const thread=add(new T.TubeGeometry(new T.CatmullRomCurve3(pts),500,.085,14),std(0x1fae66,.4,0,0x12b765,.62));
const l=new T.DirectionalLight(0xffab60,11), mid=new T.Vector3(A.x+dir.x*60,g(A.x,A.y),A.y+dir.y*60); l.position.copy(mid).addScaledVector(sun,260); l.target.position.copy(mid); l.castShadow=true; l.shadow.mapSize.set(4096,4096); Object.assign(l.shadow.camera,{left:-120,right:120,top:70,bottom:-60,near:1,far:620}); l.shadow.bias=-.0006; l.shadow.normalBias=.06; l.shadow.radius=2.2; scene.add(l,l.target);
const back=+q.get("b")||0, off=+q.get("o")||1.2, cam=new T.PerspectiveCamera(+q.get("f")||48,W/H,.1,900), ex=A.x-dir.x*back+side.x*off, ez=A.y-dir.y*back+side.y*off; cam.position.set(ex,g(ex,ez)+(+q.get("e")||1.75),ez); cam.lookAt(A.x+dir.x*70+side.x*(+q.get("s")||0),g(A.x+dir.x*70,A.y+dir.y*70)+(+q.get("l")||6.5),A.y+dir.y*70+side.y*(+q.get("s")||0)); cam.updateMatrixWorld();
const ss=+q.get("ss")||1.5, w2=W*ss|0,h2=H*ss|0, opt={type:T.HalfFloatType,samples:4}, A1=new T.WebGLRenderTarget(w2,h2,opt); A1.depthTexture=new T.DepthTexture(w2,h2,T.FloatType); const M=new T.WebGLRenderTarget(w2,h2,{type:T.HalfFloatType});
r.setRenderTarget(A1); r.render(scene,cam); const info={dreiecke:r.info.render.triangles,aufrufe:r.info.render.calls};
const wet=new T.ShaderMaterial({uniforms:{bo:{value:boden}},vertexShader:"varying vec3 wp;void main(){wp=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",fragmentShader:BOD+"void main(){bodenf();vec2 p=wp.xz*5.;gl_FragColor=vec4(nass,ns(p)-.5,ns(p+31.)-.5,1.);}"}), black=new T.MeshBasicMaterial({color:0,side:T.DoubleSide});
scene.traverse(o=>{if(o.isMesh){o.material=o===ground?wet:black;if(o===dome)o.visible=false;}}); r.setRenderTarget(M); r.setClearColor(0,1); r.clear(); r.render(scene,cam);
const quad=(f,u,t)=>{const m=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({uniforms:u,vertexShader:"varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}",fragmentShader:f,depthTest:false})),s=new T.Scene();m.frustumCulled=false;s.add(m);r.setRenderTarget(t);r.render(s,cam);};
const U={a:{value:A1.texture},d:{value:A1.depthTexture},m:{value:M.texture},ip:{value:cam.projectionMatrixInverse},pr:{value:cam.projectionMatrix},iv:{value:cam.matrixWorld},vi:{value:cam.matrixWorldInverse},cp:{value:cam.position}};
const COM=`uniform sampler2D a,d,m;uniform mat4 ip,pr,iv,vi;uniform vec3 cp;varying vec2 v;vec3 vp(vec2 u){vec4 p=ip*vec4(vec3(u,texture2D(d,u).r)*2.-1.,1.);return p.xyz/p.w;}`+SUNGL+NOISE+SKY;
const B1=new T.WebGLRenderTarget(w2,h2,{type:T.HalfFloatType});
// wet street mirrors what is on screen, then haze in the light
quad(COM+`void main(){vec3 c=min(texture2D(a,v).rgb,vec3(30.));float z=texture2D(d,v).r;vec4 k=texture2D(m,v);vec3 p=vp(v);vec3 w=(iv*vec4(p,1.)).xyz,V=normalize(w-cp);
 if(z<1.&&k.r>.02){vec3 n=normalize(vec3(k.g*.05,1.,k.b*.05)),R=reflect(V,n);vec3 rv=(vi*vec4(R,0.)).xyz,q=p;float st=.25;vec3 hit=sky(normalize(vec3(R.x,max(R.y,.03),R.z)))*.55;for(int i=0;i<90;i++){q+=rv*st;st*=1.05;vec4 s=pr*vec4(q,1.);vec2 u=s.xy/s.w*.5+.5;if(u.x<0.||u.x>1.||u.y>1.||u.y<0.)break;float zz=vp(u).z;if(q.z<zz-.02&&q.z>zz-1.5-st*1.6){hit=vec3(0);for(int j=-3;j<=3;j++)hit+=min(texture2D(a,u+vec2(0.,float(j)*.0035*st)).rgb,vec3(9.));hit/=7.;break;}}
  float F=mix(.05,1.,pow(1.-max(dot(-V,n),0.),4.2));c=mix(c,hit,clamp(F*k.r*1.05,0.,.93));}
 if(z<1.){float D=length(p),s=max(dot(V,SUN),0.);float f=1.-exp(-D*.0026*exp(-max(w.y-cp.y,0.)*.018));vec3 fogc=mix(vec3(.50,.42,.38),vec3(1.45,.82,.40),pow(s,5.));c=mix(c,fogc,clamp(f,0.,.92));}
 gl_FragColor=vec4(c,z>=1.?1.:0.);}`,U,B1);
const sp=sun.clone().multiplyScalar(500).add(cam.position).project(cam);
const E=new T.WebGLRenderTarget(w2>>1,h2>>1,{type:T.HalfFloatType}); quad(COM+`uniform vec2 sp;void main(){vec2 u=v,s=(sp-v)/90.*.9;vec3 c=vec3(0);float g=1.;u+=s*h2(v*vec2(917.,613.));for(int i=0;i<90;i++){vec4 t=texture2D(a,u);c+=min(t.rgb,vec3(4.))*t.a*g;g*=.975;u+=s;}gl_FragColor=vec4(c/90.,1.);}`,{...U,a:{value:B1.texture},sp:{value:new T.Vector2(sp.x*.5+.5,sp.y*.5+.5)}},E);
const F1=new T.WebGLRenderTarget(w2>>2,h2>>2,{type:T.HalfFloatType}); quad(COM+`void main(){vec3 c=vec3(0);float s=0.;for(int x=-8;x<=8;x++)for(int y=-8;y<=8;y++){float w=exp(-float(x*x+y*y)/30.);c+=max(min(texture2D(a,v+vec2(x,y)*vec2(.0022,.0039)).rgb,vec3(7.))-1.1,0.)*w;s+=w;}gl_FragColor=vec4(c/s,1.);}`,{...U,a:{value:B1.texture}},F1);
quad(COM+`uniform sampler2D e,b;uniform vec2 px;vec3 aces(vec3 x){return clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.);}void main(){vec3 c=vec3(0);for(int x=0;x<2;x++)for(int y=0;y<2;y++)c+=min(texture2D(a,v+(vec2(x,y)-.5)*px).rgb,vec3(6.));c/=4.;c+=texture2D(e,v).rgb*vec3(1.,.70,.42)*.30+texture2D(b,v).rgb*.13;c=aces(c*.62);float l=dot(c,vec3(.3,.59,.11));c=mix(vec3(l),c,1.18);c=mix(c*vec3(.90,.98,1.10),c*vec3(1.05,1.,.94),smoothstep(0.,.55,l));c=pow(c,vec3(1./2.2));vec2 q=v-.5;c*=1.-dot(q,q)*.55;c+=(h2(v*vec2(1931.,1117.))-.5)*.018;gl_FragColor=vec4(c,1.);}`,{...U,a:{value:B1.texture},e:{value:E.texture},b:{value:F1.texture},px:{value:new T.Vector2(1/w2,1/h2)}},null);
window.fertig=info;
