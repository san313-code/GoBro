(()=>{
const T=THREE,$=id=>document.getElementById(id);
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),wrap=a=>Math.atan2(Math.sin(a),Math.cos(a));
const damp=(k,dt)=>1-Math.exp(-k*dt);
let seed=11;const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647;

/* ---------- renderer, scene, lights ---------- */
const renderer=new T.WebGLRenderer({antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
renderer.outputEncoding=T.sRGBEncoding;renderer.toneMapping=T.ACESFilmicToneMapping;
const cv=renderer.domElement;document.body.appendChild(cv);
const scene=new T.Scene();scene.background=new T.Color();scene.fog=new T.Fog(0x000000,28,100);
const camera=new T.PerspectiveCamera(62,1,.1,400);
const hemi=new T.HemisphereLight(0xbfd8ff,0x35452b,1);scene.add(hemi);
const sun=new T.DirectionalLight(0xfff1d6,1.4);sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-32,right:32,top:32,bottom:-32,near:1,far:120});
sun.shadow.bias=-.0006;sun.shadow.normalBias=.04;scene.add(sun,sun.target);
const daySky=new T.Color(0x8fc4ff),nightSky=new T.Color(0x070b1c),skyC=new T.Color();
let dayT=.55,dayTarget=.55;

// small procedural sky used only for metal reflections on the robot
const ec=document.createElement('canvas');ec.width=256;ec.height=128;const ex=ec.getContext('2d');
const eg=ex.createLinearGradient(0,0,0,128);eg.addColorStop(0,'#7fb4ff');eg.addColorStop(.5,'#e3ecf8');eg.addColorStop(.52,'#4a5266');eg.addColorStop(1,'#1b2030');
ex.fillStyle=eg;ex.fillRect(0,0,256,128);ex.fillStyle='#fff';ex.fillRect(40,10,34,14);ex.fillRect(150,22,56,8);ex.fillRect(220,14,20,10);
const et=new T.CanvasTexture(ec);et.mapping=T.EquirectangularReflectionMapping;et.encoding=T.sRGBEncoding;
const envTex=new T.PMREMGenerator(renderer).fromEquirectangular(et).texture;

/* ---------- textures ---------- */
function tex(size,fn,rx,ry){const c=document.createElement('canvas');c.width=c.height=size;fn(c.getContext('2d'),size);
  const t=new T.CanvasTexture(c);t.wrapS=t.wrapT=T.RepeatWrapping;t.repeat.set(rx,ry);t.encoding=T.sRGBEncoding;t.anisotropy=8;return t}
const grassFn=(x,s)=>{x.fillStyle='#3d6a3a';x.fillRect(0,0,s,s);for(let i=0;i<6000;i++){x.fillStyle=`hsl(${95+Math.random()*35},${35+Math.random()*20}%,${20+Math.random()*16}%)`;x.fillRect(Math.random()*s,Math.random()*s,2,3+Math.random()*3)}};
const stoneFn=(x,s)=>{x.fillStyle='#868b95';x.fillRect(0,0,s,s);for(let i=0;i<900;i++){x.fillStyle=`rgba(${Math.random()<.5?'255,255,255':'0,0,0'},${Math.random()*.1})`;x.fillRect(Math.random()*s,Math.random()*s,6+Math.random()*14,6+Math.random()*14)}
  x.strokeStyle='rgba(30,34,44,.55)';x.lineWidth=3;for(let i=0;i<=4;i++){x.beginPath();x.moveTo(0,i*s/4);x.lineTo(s,i*s/4);x.moveTo(i*s/4,0);x.lineTo(i*s/4,s);x.stroke()}};

/* ---------- world ---------- */
/* ---------- terrain: procedural height field ---------- */
const sstep=(a,b,x)=>{x=clamp((x-a)/(b-a),0,1);return x*x*(3-2*x)};
const hash=(i,j)=>{const s=Math.sin(i*127.1+j*311.7)*43758.5453;return s-Math.floor(s)};
const vnoise=(x,y)=>{const i=Math.floor(x),j=Math.floor(y),u=x-i,v=y-j,a=u*u*(3-2*u),b=v*v*(3-2*v);return hash(i,j)*(1-a)*(1-b)+hash(i+1,j)*a*(1-b)+hash(i,j+1)*(1-a)*b+hash(i+1,j+1)*a*b};
const fbm=(x,z)=>{let s=0,a=.5,f=.011;for(let o=0;o<5;o++){s+=a*vnoise(x*f,z*f);a*=.5;f*=2.07}return s};
const LAKE={x:-50,z:-46},WATER_Y=-.35;
// flat town core (r<62), rolling hills beyond, ridged mountains far away, a lake basin, occasional rock ledges
function H(x,z){const r=Math.hypot(x,z),n=fbm(x+300,z+300),m=1-Math.abs(2*fbm(z-90,x+40)-1);
  let h=sstep(62,95,r)*n*30+sstep(115,190,r)*(20+m*m*70);
  h+=sstep(.62,.68,fbm(x*1.3+70,z*1.3))*sstep(70,100,r)*7;
  return h-4.4*sstep(16,4,Math.hypot(x-LAKE.x,z-LAKE.z))}
const G=(x,z)=>Math.max(H(x,z),-.9); // walkable height (wading depth is capped)
const soilFn=(x,s)=>{x.fillStyle='#b8b8b8';x.fillRect(0,0,s,s);for(let i=0;i<2500;i++){x.fillStyle=`hsl(0,0%,${55+Math.random()*40}%)`;x.fillRect(Math.random()*s,Math.random()*s,2,2+Math.random()*3)}};
const tg=new T.PlaneGeometry(400,400,200,200);tg.rotateX(-Math.PI/2);
const tp=tg.attributes.position;for(let i=0;i<tp.count;i++)tp.setY(i,H(tp.getX(i),tp.getZ(i)));
tg.computeVertexNormals();
{const tn=tg.attributes.normal,tc=new Float32Array(tp.count*3),c=new T.Color(),c2=new T.Color();
 for(let i=0;i<tp.count;i++){const x=tp.getX(i),z=tp.getZ(i),y=tp.getY(i),sl=1-tn.getY(i),v=.85+.25*vnoise(x*.4,z*.4);
  c.setRGB(.25*v,.5*v,.17*v);                                                          // grass
  c.lerp(c2.setRGB(.5*v,.44*v,.34*v),clamp(sstep(.04,.1,sl)*.5+sstep(8,20,y)*.3,0,1)); // soil on slopes
  c.lerp(c2.setRGB(.46*v,.46*v,.5*v),clamp(sstep(.12,.22,sl)+sstep(32,52,y),0,1));      // rock and cliffs
  c.lerp(c2.setRGB(.9,.93,1),sstep(58,78,y));                                          // snow caps
  const cx=18*Math.sin(z*.05)*sstep(40,90,Math.abs(z));                                // winding dirt path
  c.lerp(c2.setRGB(.55*v,.38*v,.22*v),sstep(2.8,1.2,Math.abs(x-cx))*sstep(30,46,Math.abs(z)));
  if(Math.hypot(x-LAKE.x,z-LAKE.z)<22)c.lerp(c2.setRGB(.72,.64,.42),sstep(.7,-.2,y));  // sandy shore
  tc.set([c.r,c.g,c.b],i*3)}
 tg.setAttribute('color',new T.BufferAttribute(tc,3))}
const ground=new T.Mesh(tg,new T.MeshStandardMaterial({map:tex(256,soilFn,200,200),vertexColors:true,roughness:1}));
ground.receiveShadow=true;scene.add(ground);
const pathMat=new T.MeshStandardMaterial({map:tex(256,stoneFn,1,30),roughness:.85});
const path1=new T.Mesh(new T.PlaneGeometry(3.4,100),pathMat);path1.rotation.x=-Math.PI/2;path1.position.y=.015;
const path2=path1.clone();path2.rotation.set(-Math.PI/2,0,Math.PI/2);path2.position.y=.016;
const plaza=new T.Mesh(new T.CircleGeometry(6.5,48),new T.MeshStandardMaterial({map:tex(256,stoneFn,3,3),roughness:.8}));plaza.rotation.x=-Math.PI/2;plaza.position.y=.02;
[path1,path2,plaza].forEach(m=>{m.receiveShadow=true;scene.add(m)});

const cols=[];const addC=(x,z,r)=>cols.push({x,z,r}),addB=(x,z,hw,hd)=>cols.push({x,z,hw,hd});
const gap=(x,z,c)=>c.r!==undefined?Math.hypot(x-c.x,z-c.z)-c.r:Math.hypot(x-clamp(x,c.x-c.hw,c.x+c.hw),z-clamp(z,c.z-c.hd,c.z+c.hd));
const free=(x,z,r)=>Math.abs(x)<60&&Math.abs(z)<60&&cols.every(c=>gap(x,z,c)>r);
function pushOut(p,r){for(const c of cols){let cx,cz,m;if(c.r!==undefined){cx=c.x;cz=c.z;m=c.r+r}else{cx=clamp(p.x,c.x-c.hw,c.x+c.hw);cz=clamp(p.z,c.z-c.hd,c.z+c.hd);m=r}
  const dx=p.x-cx,dz=p.z-cz,d=Math.hypot(dx,dz);if(d<m){if(d>1e-4){p.x=cx+dx/d*m;p.z=cz+dz/d*m}else p.x=c.x+(c.hw||c.r)+r}}}

// buildings with lit windows
const winMats=[];const tints=[0xffffff,0xdfe6f5,0xf3e7d8,0xd5dcea];
function building(x,z,w,d,h,i){
  const nc=Math.max(2,Math.round(w/1.6)),nr=Math.max(3,Math.round(h/1.8)),lit=[];for(let k=0;k<nc*nr;k++)lit.push(rnd()<.55);
  const mkT=em=>{const c=document.createElement('canvas');c.width=nc*16;c.height=nr*16;const g=c.getContext('2d');g.fillStyle=em?'#000':'#8a93a6';g.fillRect(0,0,c.width,c.height);
    for(let r=0;r<nr;r++)for(let q=0;q<nc;q++){const L=lit[r*nc+q];g.fillStyle=L?'#ffd89a':(em?'#000':'#1b2233');g.fillRect(q*16+3,r*16+4,10,9)}
    const t=new T.CanvasTexture(c);t.encoding=T.sRGBEncoding;t.anisotropy=4;return t};
  const m=new T.MeshStandardMaterial({map:mkT(false),emissiveMap:mkT(true),emissive:0xffffff,emissiveIntensity:.5,color:tints[i%4],roughness:.7,metalness:.15});winMats.push(m);
  const b=new T.Mesh(new T.BoxGeometry(w,h,d),m);b.position.set(x,h/2,z);b.castShadow=b.receiveShadow=true;scene.add(b);
  const roof=new T.Mesh(new T.BoxGeometry(w+.4,.35,d+.4),new T.MeshStandardMaterial({color:0x2a3142,roughness:.6}));roof.position.set(x,h+.17,z);roof.castShadow=true;scene.add(roof);
  addB(x,z,w/2,d/2)}
[[-14,-12,6,6,10],[16,-10,8,6,7],[-19,10,6,8,14],[14,17,7,7,9],[0,-27,12,6,6],[29,2,6,10,12],[-30,-24,8,8,8]].forEach((b,i)=>building(...b,i));

// lamp posts
const lampMat=new T.MeshStandardMaterial({color:0x332200,emissive:0xffc46b,emissiveIntensity:1});const lamps=[];
[[2.6,-9],[-2.6,9],[2.6,-18],[-2.6,18],[-9,2.6],[9,-2.6],[-18,-2.6],[18,2.6]].forEach(([x,z])=>{
  const pm=new T.MeshStandardMaterial({color:0x252b38,metalness:.7,roughness:.4});
  const p=new T.Mesh(new T.CylinderGeometry(.06,.09,3.2,8),pm);p.position.set(x,1.6,z);p.castShadow=true;scene.add(p);
  const bulb=new T.Mesh(new T.SphereGeometry(.2,12,10),lampMat);bulb.position.set(x,3.3,z);scene.add(bulb);
  addC(x,z,.3);lamps.push({look:V(x,3.3,z)})});

// trees (instanced), rocks (instanced)
const trees=[];for(let n=0;n<500&&trees.length<70;n++){const x=(rnd()-.5)*86,z=(rnd()-.5)*86;
  if(Math.abs(x)<3.2||Math.abs(z)<3.2||Math.hypot(x,z)<9||!free(x,z,2.4))continue;const s=.8+rnd()*.8;trees.push({x,z,s});addC(x,z,.55*s)}
const dum=new T.Object3D(),col=new T.Color();
const inst=(geo,mat,n)=>{const m=new T.InstancedMesh(geo,mat,n);m.castShadow=m.receiveShadow=true;m.frustumCulled=false;scene.add(m);return m};
const trunk=inst(new T.CylinderGeometry(.18,.28,2,8),new T.MeshStandardMaterial({color:0x5a3f2a,roughness:1}),trees.length);
const fol=[0,1,2].map(()=>inst(new T.ConeGeometry(1,1,9),new T.MeshStandardMaterial({roughness:.9,flatShading:true}),trees.length));
trees.forEach((t,i)=>{dum.rotation.set(0,rnd()*6,0);dum.position.set(t.x,t.s,t.z);dum.scale.set(t.s,t.s,t.s);dum.updateMatrix();trunk.setMatrixAt(i,dum.matrix);
  fol.forEach((f,k)=>{const h=(2.4-.35*k)*t.s,r=(1.7-.45*k)*t.s;dum.position.set(t.x,(1.5+k)*t.s+h/2,t.z);dum.scale.set(r,h,r);dum.updateMatrix();f.setMatrixAt(i,dum.matrix);
    f.setColorAt(i,col.setHSL(.27+rnd()*.07,.45,.2+rnd()*.1))})});
const rocks=[];for(let n=0;n<300&&rocks.length<30;n++){const x=(rnd()-.5)*84,z=(rnd()-.5)*84;if(Math.abs(x)<3||Math.abs(z)<3||Math.hypot(x,z)<8||!free(x,z,1.6))continue;const s=.4+rnd()*.7;rocks.push({x,z,s});addC(x,z,.85*s)}
const rockI=inst(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.95,flatShading:true}),rocks.length);
rocks.forEach((r,i)=>{dum.rotation.set(rnd(),rnd()*6,rnd());dum.position.set(r.x,.3*r.s,r.z);dum.scale.set(r.s,r.s*.7,r.s);dum.updateMatrix();rockI.setMatrixAt(i,dum.matrix);rockI.setColorAt(i,col.setHSL(.6,.05,.3+rnd()*.15))});


/* ---------- wind shader hook (shared by grass, flowers, foliage) ---------- */
const U={uT:{value:0},uW:{value:.35}};
function windify(m,amp,off){const ua={value:amp},uo={value:off};m.onBeforeCompile=s=>{Object.assign(s.uniforms,{uT:U.uT,uW:U.uW,uA:ua,uO:uo});
  s.vertexShader='uniform float uT,uW,uA,uO;\n'+s.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
  vec4 wq=modelMatrix*instanceMatrix*vec4(transformed,1.0);
  float hh=max(position.y+uO,0.);float ph=uT*1.8+wq.x*.4+wq.z*.3;
  vec3 dsp=vec3(sin(ph),0.,cos(ph*.8))*hh*uA*(.3+uW);
  mvPosition.xyz+=(viewMatrix*vec4(dsp,0.)).xyz;gl_Position=projectionMatrix*mvPosition;`)}}
const R2=(()=>{let s=77;return()=>(s=(s*16807)%2147483647)/2147483647})();
const okSpot=(x,z,r)=>cols.every(c=>gap(x,z,c)>r);
fol.forEach(f=>windify(f.material,.45,.5));

/* ---------- vegetation ---------- */
// grass tufts: 5 crossed blades per instance, thousands drawn in one call
const gp=[];for(let k=0;k<5;k++){const a=k*1.26,c=Math.cos(a),s=Math.sin(a),ox=(R2()-.5)*.3,oz=(R2()-.5)*.3,h=.45+R2()*.35,w=.06;gp.push(ox-c*w,0,oz+s*w,ox+c*w,0,oz-s*w,ox+s*.12,h,oz+c*.12)}
const bladeG=new T.BufferGeometry();bladeG.setAttribute('position',new T.Float32BufferAttribute(gp,3));bladeG.computeVertexNormals();
const grassM=new T.MeshStandardMaterial({roughness:.9,side:T.DoubleSide});windify(grassM,.6,0);
const GMAX=26000,grass=new T.InstancedMesh(bladeG,grassM,GMAX);grass.frustumCulled=false;grass.receiveShadow=true;scene.add(grass);
for(let i=0,n=0;i<GMAX&&n<GMAX*8;n++){const L=R2()<.65?60:100,x=(R2()-.5)*2*L,z=(R2()-.5)*2*L,y=H(x,z);
  if(Math.abs(x)<2.2||Math.abs(z)<2.2||Math.hypot(x,z)<7||y<-.1||y>28||Math.abs(H(x+1,z)-H(x-1,z))>1.1||!okSpot(x,z,.3))continue;
  const s=.8+R2()*.9;dum.rotation.set(0,R2()*6.28,0);dum.position.set(x,y,z);dum.scale.set(s,s*(.8+R2()*.7),s);dum.updateMatrix();
  grass.setMatrixAt(i,dum.matrix);grass.setColorAt(i,col.setHSL(.2+R2()*.12,.55,.22+R2()*.2));i++}

// wildflowers in clusters
const FM=900,flowers=inst(new T.IcosahedronGeometry(.075,0),new T.MeshStandardMaterial({roughness:.6}),FM);windify(flowers.material,.5,.5);
const fpos=[],pal=[0xff5ea8,0xffd84a,0xffffff,0xb48cff,0xff7a59,0x5ad1ff];
for(let c=0;fpos.length<FM&&c<500;c++){const cx=(R2()-.5)*118,cz=(R2()-.5)*118;if(Math.abs(cx)<3||Math.abs(cz)<3||Math.hypot(cx,cz)<9||H(cx,cz)<0||!okSpot(cx,cz,2.5))continue;
  const base=pal[(R2()*6)|0];for(let k=0;k<16&&fpos.length<FM;k++){const x=cx+(R2()-.5)*3.4,z=cz+(R2()-.5)*3.4;if(!okSpot(x,z,.2))continue;const i=fpos.length;fpos.push([x,z]);
    dum.rotation.set(0,0,0);dum.position.set(x,H(x,z)+.42+R2()*.15,z);dum.scale.setScalar(.8+R2()*.8);dum.updateMatrix();flowers.setMatrixAt(i,dum.matrix);flowers.setColorAt(i,col.set(R2()<.8?base:pal[(R2()*6)|0]))}}

// broadleaf oaks (trunk, branches, five foliage clumps each) scattered across hills and meadow
const oaks=[];for(let n=0;n<700&&oaks.length<90;n++){const x=(R2()-.5)*200,z=(R2()-.5)*200;
  if(Math.hypot(x,z)<14||Math.abs(x)<3.5||Math.abs(z)<3.5||H(x,z)<-.1||Math.abs(H(x+1.5,z)-H(x-1.5,z))>1.2||!okSpot(x,z,2.8))continue;const s=.8+R2();oaks.push({x,z,s});addC(x,z,.5*s)}
const bark=new T.MeshStandardMaterial({color:0x4b3624,roughness:1});
const oakT=inst(new T.CylinderGeometry(.2,.36,3.4,8),bark,oaks.length),oakB=inst(new T.CylinderGeometry(.05,.1,1.9,6),bark,oaks.length*2);
const BL=[[0,3.9,0,2.2],[1.3,3.3,.5,1.6],[-1.2,3.4,-.6,1.7],[.3,5,-.3,1.5],[-.6,3.8,1.2,1.4]];
const oakF=BL.map(()=>{const m=inst(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({roughness:.85}),oaks.length);windify(m.material,.4,1);return m});
oaks.forEach((o,i)=>{const y=H(o.x,o.z),ry=R2()*6.28,sx=Math.sin(ry),cx=Math.cos(ry),hue=.2+R2()*.12,l=.2+R2()*.1;
  dum.rotation.set(0,ry,0);dum.position.set(o.x,y+1.7*o.s,o.z);dum.scale.setScalar(o.s);dum.updateMatrix();oakT.setMatrixAt(i,dum.matrix);
  BL.forEach((b,k)=>{dum.position.set(o.x+(b[0]*cx+b[2]*sx)*o.s,y+b[1]*o.s,o.z+(-b[0]*sx+b[2]*cx)*o.s);dum.rotation.set(R2(),R2()*6,R2());dum.scale.set(b[3]*o.s,b[3]*o.s*.8,b[3]*o.s);dum.updateMatrix();oakF[k].setMatrixAt(i,dum.matrix);oakF[k].setColorAt(i,col.setHSL(hue,.5,l+R2()*.06))});
  [0,1].forEach(j=>{dum.position.set(o.x,y+(2.3+j*.5)*o.s,o.z);dum.rotation.set(0,ry+j*3.1,.9);dum.scale.setScalar(o.s);dum.updateMatrix();oakB.setMatrixAt(i*2+j,dum.matrix)})});

// bushes, fallen branches, mossy rocks
const bushes=[];for(let n=0;n<400&&bushes.length<70;n++){const x=(R2()-.5)*116,z=(R2()-.5)*116;if(Math.abs(x)<3||Math.abs(z)<3||Math.hypot(x,z)<8||H(x,z)<-.1||!okSpot(x,z,1.4))continue;bushes.push({x,z,s:.5+R2()*.7});addC(x,z,.7*bushes[bushes.length-1].s)}
const bushI=inst(new T.IcosahedronGeometry(1,1),new T.MeshStandardMaterial({roughness:.9}),bushes.length);windify(bushI.material,.3,1);
bushes.forEach((b,i)=>{dum.rotation.set(0,R2()*6,0);dum.position.set(b.x,H(b.x,b.z)+.45*b.s,b.z);dum.scale.set(b.s,b.s*.75,b.s);dum.updateMatrix();bushI.setMatrixAt(i,dum.matrix);bushI.setColorAt(i,col.setHSL(.24+R2()*.08,.5,.16+R2()*.1))});
const logs=inst(new T.CylinderGeometry(.06,.09,1.9,6),bark,26);
for(let i=0,n=0;i<26&&n<300;n++){const x=(R2()-.5)*110,z=(R2()-.5)*110;if(Math.abs(x)<3||Math.abs(z)<3||Math.hypot(x,z)<8||H(x,z)<0||!okSpot(x,z,1.2))continue;
  dum.rotation.set(0,R2()*6,Math.PI/2);dum.position.set(x,H(x,z)+.1,z);dum.scale.setScalar(.7+R2()*.8);dum.updateMatrix();logs.setMatrixAt(i++,dum.matrix)}
rocks.forEach((r,i)=>rockI.setColorAt(i,R2()<.55?col.setHSL(.27,.35,.2+R2()*.08):col.setHSL(.6,.05,.3+R2()*.15))); // moss or bare stone

/* ---------- water: lake with ripples, fish and splashes ---------- */
const ripple=tex(128,(x,s)=>{x.fillStyle='#808080';x.fillRect(0,0,s,s);for(let i=0;i<40;i++){const px=Math.random()*s,py=Math.random()*s,r=6+Math.random()*14,g=x.createRadialGradient(px,py,0,px,py,r);g.addColorStop(0,'rgba(255,255,255,.5)');g.addColorStop(.6,'rgba(0,0,0,.25)');g.addColorStop(1,'rgba(128,128,128,0)');x.fillStyle=g;x.fillRect(px-r,py-r,2*r,2*r)}},5,5);
const water=new T.Mesh(new T.CircleGeometry(17,48),new T.MeshStandardMaterial({color:0x2f86b0,metalness:.55,roughness:.1,transparent:true,opacity:.72,envMap:envTex,bumpMap:ripple,bumpScale:2.5}));
water.rotation.x=-Math.PI/2;water.position.set(LAKE.x,WATER_Y,LAKE.z);scene.add(water);
const SP=60,spA=new Float32Array(SP*3).fill(-100),spV=[],spL=new Float32Array(SP);for(let i=0;i<SP;i++)spV.push(V());
const spg=new T.BufferGeometry();spg.setAttribute('position',new T.BufferAttribute(spA,3));
const splash=new T.Points(spg,new T.PointsMaterial({color:0xcfeaff,size:.14,transparent:true,opacity:.85,depthWrite:false}));splash.frustumCulled=false;scene.add(splash);let spI=0,spT=0;
const fishM=new T.MeshStandardMaterial({color:0xff9a4d,roughness:.4}),fish=[];
for(let i=0;i<8;i++){const m=new T.Mesh(new T.SphereGeometry(.3,8,6),fishM);m.scale.set(.55,.5,1.4);scene.add(m);fish.push({m,a:R2()*6.28,r:2+R2()*4,s:.3+R2()*.4,d:-1.1-R2()*.6})}

/* ---------- wildlife ---------- */
const birds=[],wingG=new T.BufferGeometry(),birdM=new T.MeshBasicMaterial({color:0x20242c,side:T.DoubleSide,fog:false});
wingG.setAttribute('position',new T.Float32BufferAttribute([0,0,.2,1.1,0,-.1,0,0,-.2],3));
for(let i=0;i<14;i++){const g=new T.Group(),a=new T.Mesh(wingG,birdM),b=new T.Mesh(wingG,birdM);b.scale.x=-1;g.add(a,b);g.scale.setScalar(.7+R2()*.5);scene.add(g);
  birds.push({g,a,b,t:R2()*6.28,r:30+R2()*70,h:22+R2()*22,s:.12+R2()*.12,cx:(R2()-.5)*60,cz:(R2()-.5)*60,ph:R2()*6})}
const wg=new T.PlaneGeometry(.16,.12);wg.rotateX(-Math.PI/2);wg.translate(.08,0,0);
const bfM=[0xffa94d,0x6ad1ff,0xff7ac8,0xfff176].map(c=>new T.MeshBasicMaterial({color:c,side:T.DoubleSide})),flies=[];
for(let i=0;i<28&&fpos.length;i++){const g=new T.Group(),m=bfM[i%4],a=new T.Mesh(wg,m),b=new T.Mesh(wg,m);b.scale.x=-1;g.add(a,b);scene.add(g);const h=fpos[(R2()*fpos.length)|0];flies.push({g,a,b,hx:h[0],hz:h[1],ph:R2()*6,ox:0,oz:0})}
const rabbits=[];for(let i=0;i<6;i++){const g=new T.Group(),m=new T.MeshStandardMaterial({color:i%2?0xb9a58a:0x8a6f55,roughness:1});
  const bd=new T.Mesh(new T.SphereGeometry(.22,10,8),m);bd.scale.set(1,.8,1.4);bd.position.y=.2;const hd=new T.Mesh(new T.SphereGeometry(.13,10,8),m);hd.position.set(0,.36,.28);
  const e1=new T.Mesh(new T.ConeGeometry(.04,.22,6),m);e1.position.set(.05,.55,.26);const e2=e1.clone();e2.position.x=-.05;
  const tl=new T.Mesh(new T.SphereGeometry(.06,8,6),new T.MeshStandardMaterial({color:0xf2eee6}));tl.position.set(0,.28,-.32);
  [bd,hd,e1,e2,tl].forEach(o=>{o.castShadow=true;g.add(o)});scene.add(g);
  let x,z;do{x=(R2()-.5)*80;z=(R2()-.5)*80}while(!okSpot(x,z,.6)||H(x,z)<-.1);g.position.set(x,G(x,z),z);rabbits.push({g,hd,p:g.position,tx:x,tz:z,w:R2()*3,ph:R2()*6})}

/* ---------- clouds, rain, lightning, dust and drifting leaves ---------- */
const ct=tex(128,(x,s)=>{for(let i=0;i<26;i++){const px=s*(.2+.6*Math.random()),py=s*(.35+.3*Math.random()),r=s*(.12+.14*Math.random()),g=x.createRadialGradient(px,py,0,px,py,r);g.addColorStop(0,'rgba(255,255,255,.55)');g.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=g;x.fillRect(0,0,s,s)}},1,1);
const cloudM=new T.SpriteMaterial({map:ct,transparent:true,depthWrite:false,fog:false}),clouds=[];
for(let i=0;i<34;i++){const c=new T.Sprite(cloudM);c.scale.set(60+R2()*60,26+R2()*14,1);c.position.set((R2()-.5)*500,80+R2()*50,(R2()-.5)*500);scene.add(c);clouds.push(c)}
const RMAX=9000,rainA=new Float32Array(RMAX*6),rb=[];for(let i=0;i<RMAX;i++)rb.push(R2()*50-25,R2()*30,R2()*50-25);
const rg=new T.BufferGeometry();rg.setAttribute('position',new T.BufferAttribute(rainA,3));rg.setDrawRange(0,0);
const rain=new T.LineSegments(rg,new T.LineBasicMaterial({color:0xb8d0ea,transparent:true,opacity:.35,depthWrite:false,fog:false}));rain.frustumCulled=false;scene.add(rain);
const boltG=new T.BufferGeometry();boltG.setAttribute('position',new T.BufferAttribute(new Float32Array(30),3));
const bolt=new T.Line(boltG,new T.LineBasicMaterial({color:0xeef4ff,fog:false}));bolt.frustumCulled=false;bolt.visible=false;scene.add(bolt);
function drift(n,size,color){const a=new Float32Array(n*3),b=[];for(let i=0;i<n;i++)b.push(R2()*30,R2()*12,R2()*30);const g=new T.BufferGeometry();g.setAttribute('position',new T.BufferAttribute(a,3));
  const p=new T.Points(g,new T.PointsMaterial({color,size,transparent:true,opacity:0,depthWrite:false}));p.frustumCulled=false;scene.add(p);return{a,b,g,p}}
const dust=drift(220,.07,0xfff4d0),leaves=drift(60,.16,0x9a7b3a);let wo=0;
function driftStep(d,sp,op){const c=camera.position;d.p.visible=op>.01;if(!d.p.visible)return;d.p.material.opacity=op;
  for(let i=0;i<d.b.length/3;i++){d.a[i*3]=c.x+((d.b[i*3]+wo*sp)%30+30)%30-15;d.a[i*3+1]=c.y-5+d.b[i*3+1]+Math.sin(t*.6+i)*.4;d.a[i*3+2]=c.z+((d.b[i*3+2]+wo*sp*.4)%30+30)%30-15}d.g.attributes.position.needsUpdate=true}

/* ---------- environment: weather state, sky, sun, moon, reflections ---------- */
const WX={clear:{c:0,r:0,f:0,w:.35,s:1},cloudy:{c:.8,r:0,f:.12,w:.8,s:.55},rain:{c:1,r:.75,f:.3,w:1.2,s:.3},storm:{c:1,r:1,f:.4,w:2.4,s:.15},fog:{c:.55,r:0,f:1,w:.25,s:.4}};
const wx={c:0,r:0,f:0,w:.35,s:1};let wxName='clear',flash=0,boltT=6,qual='HIGH',wo2=0;
const gray=new T.Color(),warm=new T.Color(1,.55,.28),moon=new T.Color(.55,.68,1),dayC=new T.Color(0xfff1d6),white=new T.Color(1,1,1),dark=new T.Color(.35,.37,.42);
const pm=new T.PMREMGenerator(renderer);let envRT=null,envAt=-9;
function refreshEnv(){const g=ex.createLinearGradient(0,0,0,128),top=skyC.clone().multiplyScalar(.85),hor=skyC.clone().lerp(white,.45*dayT),gr=new T.Color(.29,.32,.4).multiplyScalar(.25+.75*dayT);
  g.addColorStop(0,'#'+top.getHexString());g.addColorStop(.5,'#'+hor.getHexString());g.addColorStop(.52,'#'+gr.getHexString());g.addColorStop(1,'#10131c');
  ex.fillStyle=g;ex.fillRect(0,0,256,128);if(wx.c<.5){ex.fillStyle='rgba(255,255,255,.8)';ex.fillRect(40,10,34,14);ex.fillRect(150,22,56,8)}
  et.needsUpdate=true;const rt=pm.fromEquirectangular(et);robotMats.forEach(m=>m.envMap=rt.texture);water.material.envMap=rt.texture;if(envRT)envRT.dispose();envRT=rt}
function environment(dt){
  const W=WX[wxName],k=damp(.8,dt);for(const p in wx)wx[p]+=(W[p]-wx[p])*k;        // smooth weather transitions
  const k2=4*dayT*(1-dayT)*(1-wx.c*.5),f=clamp(wx.f+k2*.15,0,1);                    // k2 = golden hour, plus morning mist
  if(wxName==='storm'){boltT-=dt;if(boltT<0){flash=1;boltT=2.5+rnd()*7;const a=rnd()*6.28,d=70+rnd()*50,bx=camera.position.x+Math.cos(a)*d,bz=camera.position.z+Math.sin(a)*d,p=boltG.attributes.position;
    for(let i=0;i<10;i++)p.setXYZ(i,bx+(i?(rnd()-.5)*14:0),110-i*12,bz+(i?(rnd()-.5)*14:0));p.needsUpdate=true}}
  flash*=Math.exp(-7*dt);const fl=flash*(.6+.4*Math.sin(t*70));bolt.visible=flash>.35;
  skyC.copy(nightSky).lerp(daySky,dayT).lerp(warm,k2*.55);gray.setRGB(.5,.55,.62).multiplyScalar(.12+.88*dayT);skyC.lerp(gray,wx.c*.75).lerp(white,fl*.6);
  scene.background.copy(skyC);scene.fog.color.copy(skyC).lerp(gray,f*.3);scene.fog.near=60-56*f;scene.fog.far=340-300*f;
  sun.color.copy(moon).lerp(dayC,dayT).lerp(warm,k2*.8);sun.intensity=(.28+1.3*dayT)*(.2+.8*wx.s);
  hemi.intensity=(.22+.85*dayT)*(.65+.35*wx.s)+fl*2.2;sun.position.set(pos.x+22,10+28*dayT,pos.z+14);sun.target.position.copy(pos);
  U.uT.value=t;U.uW.value=wx.w;wo+=wx.w*dt;
  cloudM.opacity=wx.c*.85;cloudM.color.copy(white).lerp(dark,clamp(wx.c*(wx.r+.3),0,.85)).multiplyScalar(.25+.75*dayT+.25*k2).lerp(white,fl*.7);
  const cp=camera.position;clouds.forEach(c=>{c.position.x+=dt*(2+wx.w*3);if(c.position.x-cp.x>250)c.position.x-=500;if(c.position.z-cp.z>250)c.position.z-=500;if(c.position.z-cp.z<-250)c.position.z+=500;if(c.position.x-cp.x<-250)c.position.x+=500});
  if(t-envAt>4){envAt=t;refreshEnv()}                                               // metal + water reflect the current sky
}

/* ---------- per-frame life: water, wildlife, rain, particles ---------- */
function world(dt){
  const night=1-dayT,calm=dayT>.3&&wx.r<.15;ripple.offset.set(t*.012,t*.02);
  if(H(pos.x,pos.z)<WATER_Y&&pos.y<WATER_Y+.4&&curSpeed>.4){spT-=dt;if(spT<=0){spT=.05;for(let k=0;k<4;k++){const i=spI++%SP;spA[i*3]=pos.x+(Math.random()-.5)*.6;spA[i*3+1]=WATER_Y;spA[i*3+2]=pos.z+(Math.random()-.5)*.6;spV[i].set((Math.random()-.5)*2,2+Math.random()*2.5,(Math.random()-.5)*2);spL[i]=1}}}
  for(let i=0;i<SP;i++)if(spL[i]>0){spV[i].y-=9*dt;spA[i*3]+=spV[i].x*dt;spA[i*3+1]+=spV[i].y*dt;spA[i*3+2]+=spV[i].z*dt;spL[i]-=dt*1.6;if(spL[i]<=0)spA[i*3+1]=-100}
  spg.attributes.position.needsUpdate=true;
  const near=Math.hypot(pos.x-LAKE.x,pos.z-LAKE.z)<14;
  fish.forEach(f=>{f.a+=dt*f.s*(near?3:1);const x=LAKE.x+Math.cos(f.a)*f.r,z=LAKE.z+Math.sin(f.a)*f.r;f.m.position.set(x,WATER_Y+f.d,z);f.m.rotation.y=-f.a+Math.sin(t*9+f.r)*.25});
  birds.forEach(b=>{b.t+=dt*b.s;b.g.visible=dayT>.25;b.g.position.set(b.cx+Math.cos(b.t)*b.r,b.h+Math.sin(t*.7+b.ph)*2,b.cz+Math.sin(b.t)*b.r);b.g.rotation.y=-b.t;b.a.rotation.z=Math.sin(t*9+b.ph)*.7;b.b.rotation.z=-b.a.rotation.z});
  flies.forEach(b=>{b.g.visible=calm;if(!calm)return;const d=Math.hypot(b.hx-pos.x,b.hz-pos.z);if(d<4&&d>.01){b.ox+=(b.hx-pos.x)/d*dt*5;b.oz+=(b.hz-pos.z)/d*dt*5}b.ox*=1-dt*.4;b.oz*=1-dt*.4;
    const x=b.hx+Math.sin(t*.8+b.ph)*1.5+b.ox,z=b.hz+Math.cos(t*.7+b.ph)*1.5+b.oz;b.g.position.set(x,G(x,z)+.7+Math.sin(t*1.7+b.ph)*.25,z);b.g.rotation.y=t*.8+b.ph;b.a.rotation.z=Math.sin(t*22+b.ph)*.9;b.b.rotation.z=-b.a.rotation.z});
  rabbits.forEach(r=>{const dx=r.p.x-pos.x,dz=r.p.z-pos.z,d=Math.hypot(dx,dz)||1;let sp=0;
    if(d<5.5){r.tx=clamp(r.p.x+dx/d*8,-58,58);r.tz=clamp(r.p.z+dz/d*8,-58,58);r.w=0;sp=4.2}
    else if(r.w>0)r.w-=dt;else{if(Math.hypot(r.tx-r.p.x,r.tz-r.p.z)<.4){r.w=1+R2()*3;r.tx=clamp(r.p.x+(R2()-.5)*20,-58,58);r.tz=clamp(r.p.z+(R2()-.5)*20,-58,58)}else sp=1.1}
    if(sp){const a=Math.atan2(r.tx-r.p.x,r.tz-r.p.z),nx=r.p.x+Math.sin(a)*sp*dt,nz=r.p.z+Math.cos(a)*sp*dt;if(H(nx,nz)>-.1){r.p.x=nx;r.p.z=nz;pushOut(r.p,.3)}r.g.rotation.y+=wrap(a-r.g.rotation.y)*damp(10,dt)}
    r.p.y=G(r.p.x,r.p.z)+(sp?Math.abs(Math.sin(t*(sp>2?14:8)+r.ph))*(sp>2?.25:.12):0);r.hd.rotation.x=sp?0:Math.sin(t*5+r.ph)*.2});
  const n=Math.floor(Math.min(QS[qual].rain,RMAX)*wx.r),c=camera.position;rain.visible=n>0;
  if(n>0){for(let i=0;i<n;i++){const y=((rb[i*3+1]-t*22)%30+30)%30,x=rb[i*3]+c.x,z=rb[i*3+2]+c.z,yy=y+c.y-8;rainA.set([x,yy,z,x+wx.w*.12,yy+.8,z],i*6)}rg.setDrawRange(0,n*2);rg.attributes.position.needsUpdate=true}
  driftStep(dust,.6,.5*dayT*(1-wx.c)*(1-wx.f));driftStep(leaves,2.2,clamp((wx.w-.6)*.6,0,.9));
}

/* ---------- graphics quality and weather panel ---------- */
const QS={LOW:{pr:1,sh:0,sm:512,g:4000,fl:200,rain:1500,cl:10},MEDIUM:{pr:1.25,sh:1,sm:1024,g:9000,fl:450,rain:3000,cl:18},HIGH:{pr:1.75,sh:1,sm:2048,g:16000,fl:700,rain:5500,cl:26},ULTRA:{pr:2,sh:1,sm:4096,g:26000,fl:900,rain:9000,cl:34}};
const panel=document.createElement('div');panel.id='wx';panel.className='hud';panel.innerHTML='<div>Weather</div><div class="row"></div><div>Graphics</div><div class="row"></div>';document.body.appendChild(panel);
const rows=panel.querySelectorAll('.row'),btn={};
const mkB=(row,key,fn)=>{const b=document.createElement('button');b.textContent=key;b.tabIndex=-1;b.onclick=()=>{fn();b.blur();sync()};row.appendChild(b);btn[key]=b};
function sync(){for(const k in btn)btn[k].classList.toggle('on',k.toLowerCase()===wxName||k===qual)}
Object.keys(WX).forEach(k=>mkB(rows[0],k[0].toUpperCase()+k.slice(1),()=>{wxName=k;boltT=1.5}));
Object.keys(QS).forEach(k=>mkB(rows[1],k,()=>setQ(k)));
function setQ(n){qual=n;const q=QS[n];renderer.setPixelRatio(Math.min(devicePixelRatio||1,q.pr));resize();sun.castShadow=!!q.sh;
  if(sun.shadow.mapSize.x!==q.sm){sun.shadow.mapSize.set(q.sm,q.sm);if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}}
  grass.count=q.g;flowers.count=Math.min(q.fl,fpos.length);clouds.forEach((c,i)=>c.visible=i<q.cl);sync()}
setQ('HIGH');
addEventListener('pagehide',()=>{scene.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)[].concat(o.material).forEach(m=>m.dispose())});if(envRT)envRT.dispose();pm.dispose();renderer.dispose()});

// interactive beacons
const beacons=[];
[[6,6,0xff5ea8],[-7,5,0x5affb4],[-6,-7,0xffc46b],[9,-6,0xb48cff],[4,17,0x5ad1ff],[-22,-2,0xff7a59]].forEach(([x,z,c])=>{
  const g=new T.Group();g.position.set(x,0,z);scene.add(g);
  const ped=new T.Mesh(new T.CylinderGeometry(.5,.7,.9,18),new T.MeshStandardMaterial({color:0x2b3243,metalness:.6,roughness:.4}));ped.position.y=.45;ped.castShadow=ped.receiveShadow=true;g.add(ped);
  const mat=new T.MeshStandardMaterial({color:c,emissive:c,emissiveIntensity:.15,roughness:.3});
  const ring=new T.Mesh(new T.TorusGeometry(.5,.05,8,32),mat);ring.rotation.x=Math.PI/2;ring.position.y=.92;g.add(ring);
  const orb=new T.Mesh(new T.OctahedronGeometry(.36,1),mat);orb.position.y=1.7;orb.castShadow=true;g.add(orb);
  const light=new T.PointLight(c,0,10,2);light.position.y=1.9;g.add(light);
  addC(x,z,.75);beacons.push({g,orb,ring,mat,light,on:false,look:V(x,1.7,z)})});

// stars, fireflies, wisp
const sp=[];for(let i=0;i<500;i++){const a=rnd()*6.283,y=.08+rnd()*.9,r=Math.sqrt(1-y*y);sp.push(r*Math.cos(a)*250,y*250,r*Math.sin(a)*250)}
const sg=new T.BufferGeometry();sg.setAttribute('position',new T.Float32BufferAttribute(sp,3));
const stars=new T.Points(sg,new T.PointsMaterial({size:1.8,sizeAttenuation:false,transparent:true,fog:false,depthWrite:false}));scene.add(stars);
const FF=260,ffBase=[],ffPos=new Float32Array(FF*3);for(let i=0;i<FF;i++)ffBase.push([(rnd()-.5)*84,.6+rnd()*3.4,(rnd()-.5)*84,rnd()*6.28]);
const ffg=new T.BufferGeometry();ffg.setAttribute('position',new T.BufferAttribute(ffPos,3));
const ff=new T.Points(ffg,new T.PointsMaterial({color:0xffd98a,size:.2,transparent:true,opacity:.8,blending:T.AdditiveBlending,depthWrite:false}));scene.add(ff);
const wisp=new T.Mesh(new T.SphereGeometry(.16,12,10),new T.MeshBasicMaterial({color:0xffe0a0}));scene.add(wisp);
const wl=new T.PointLight(0xffc46b,1.4,14,2);wisp.add(wl);

/* ---------- the robot ---------- */
const robotMats=[];
const mk=(c,m,r)=>{const x=new T.MeshStandardMaterial({color:c,metalness:m,roughness:r,envMap:envTex});robotMats.push(x);return x};
const mBody=mk(0xd5dde8,.92,.2),mDark=mk(0x1a2133,.85,.3),mBlue=mk(0x2f6bff,.8,.25);
const mGlow=new T.MeshStandardMaterial({color:0x0b2a40,emissive:0x35c8ff,emissiveIntensity:3});
const part=(p,geo,mat,x=0,y=0,z=0)=>{const m=new T.Mesh(geo,mat);m.position.set(x,y,z);m.castShadow=true;p.add(m);return m};
const grp=(p,x,y,z)=>{const g=new T.Group();g.position.set(x,y,z);p.add(g);return g};
const bot=new T.Group();scene.add(bot);
const body=grp(bot,0,1.05,0);
part(body,new T.SphereGeometry(.27,20,16),mDark);
part(body,new T.CylinderGeometry(.38,.28,.8,28),mBody,0,.5,0).scale.z=.78;
part(body,new T.TorusGeometry(.16,.025,12,32),mGlow,0,.6,.245);
part(body,new T.SphereGeometry(.07,16,12),mGlow,0,.6,.25);
const belt=part(body,new T.TorusGeometry(.31,.04,10,32),mBlue,0,.14,0);belt.rotation.x=Math.PI/2;belt.scale.y=.78;
part(body,new T.CylinderGeometry(.09,.1,.16,12),mDark,0,1,0);
function leg(x){const hip=grp(bot,x,1,0);part(hip,new T.SphereGeometry(.115,14,12),mDark);part(hip,new T.CylinderGeometry(.1,.085,.48,14),mBody,0,-.24,0);
  const knee=grp(hip,0,-.48,0);part(knee,new T.SphereGeometry(.095,14,12),mDark);part(knee,new T.CylinderGeometry(.085,.07,.42,14),mBody,0,-.21,0);part(knee,new T.BoxGeometry(.2,.1,.36),mDark,0,-.46,.07);return{hip,knee}}
function arm(x){const sh=grp(body,x,.85,0);part(sh,new T.SphereGeometry(.13,14,12),mDark);part(sh,new T.CylinderGeometry(.075,.065,.42,14),mBody,0,-.21,0);
  const el=grp(sh,0,-.42,0);part(el,new T.SphereGeometry(.08,14,12),mDark);part(el,new T.CylinderGeometry(.065,.055,.38,14),mBlue,0,-.19,0);part(el,new T.SphereGeometry(.095,14,12),mDark,0,-.42,0);return{sh,el}}
const legL=leg(.22),legR=leg(-.22),armL=arm(.55),armR=arm(-.55);
const head=grp(body,0,1.3,0);
part(head,new T.SphereGeometry(.34,32,24),mBody).scale.set(1,.88,.95);
part(head,new T.SphereGeometry(.3,32,24),mDark,0,0,.12).scale.set(1,.8,.7);
const eyes=grp(head,0,.03,.325);[.12,-.12].forEach(x=>part(eyes,new T.SphereGeometry(.065,16,12),mGlow,x,0,0).scale.set(1.1,1.5,.5));
[.345,-.345].forEach(x=>{const d=part(head,new T.CylinderGeometry(.11,.11,.06,20),mBlue,x,0,0);d.rotation.z=Math.PI/2;const g=part(head,new T.CylinderGeometry(.06,.06,.07,16),mGlow,x*1.01,0,0);g.rotation.z=Math.PI/2});
part(head,new T.CylinderGeometry(.015,.015,.22,8),mDark,0,.42,0);part(head,new T.SphereGeometry(.04,12,10),mGlow,0,.54,0);
const eyeLight=new T.PointLight(0x35c8ff,0,7,2);eyeLight.position.set(0,0,.6);head.add(eyeLight);

/* ---------- state & input ---------- */
const pos=V(0,0,0),lastDir=new T.Vector2(0,1);
let heading=0,turnTo=null,vy=0,curSpeed=0,phase=0,jp=0,waveT=0,lookUp=0,blinkT=3,t=0,idle=0,auto=false;
let headYaw=0,headPitch=0,camYaw=Math.PI,camPitch=.32,camDist=7,camDistT=7,fp=0,fpT=0;
const camTgt=V(0,1.7,0);
const keys={};let drag=false;
addEventListener('keydown',e=>{const k=e.code;keys[k]=true;if(k==='Space'||k.startsWith('Arrow'))e.preventDefault();if(e.repeat)return;
  if(k==='KeyV')fpT=fpT?0:1;if(k==='KeyN'){dayTarget=dayTarget>.5?0:1;lookUp=2.6}if(k==='KeyE')interact()});
addEventListener('keyup',e=>keys[e.code]=false);addEventListener('blur',()=>{for(const k in keys)keys[k]=false;drag=false});
cv.addEventListener('mousedown',()=>{drag=true;cv.style.cursor='grabbing';try{cv.requestPointerLock()}catch(_){}});
addEventListener('mouseup',()=>{drag=false;cv.style.cursor='grab'});
addEventListener('mousemove',e=>{if(drag||document.pointerLockElement===cv){camYaw-=e.movementX*.0026;camPitch=clamp(camPitch+e.movementY*.0022,-1.2,1.3)}});
cv.addEventListener('wheel',e=>{e.preventDefault();if(e.deltaY<0&&camDistT<=2.7&&!fpT)fpT=1;else if(e.deltaY>0&&fpT)fpT=0;else if(!fpT)camDistT=clamp(camDistT+e.deltaY*.008,2.6,16)},{passive:false});
let tx=0,ty=0;cv.addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
cv.addEventListener('touchmove',e=>{const q=e.touches[0];camYaw-=(q.clientX-tx)*.005;camPitch=clamp(camPitch+(q.clientY-ty)*.004,-1.2,1.3);tx=q.clientX;ty=q.clientY},{passive:true});
function resize(){renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}
addEventListener('resize',resize);resize();

function nearBeacon(){let b=null,bd=3.4;for(const o of beacons){const d=Math.hypot(o.g.position.x-pos.x,o.g.position.z-pos.z);if(d<bd){bd=d;b=o}}return b}
function interact(){const b=nearBeacon();if(!b)return false;b.on=!b.on;waveT=1.8;turnTo=Math.atan2(b.g.position.x-pos.x,b.g.position.z-pos.z);return true}

/* ---------- autonomy ---------- */
let target=null,pause=0,autoT=0,stuckT=0;const lp=V();
function pick(){autoT=0;stuckT=0;lp.copy(pos);
  if(rnd()<.55){const b=beacons[(rnd()*beacons.length)|0];target={x:b.g.position.x,z:b.g.position.z,r:2.5,b}}
  else{for(let i=0;i<30;i++){const x=(rnd()-.5)*76,z=(rnd()-.5)*76;if(free(x,z,1.2)){target={x,z,r:1.4};return}}target={x:0,z:0,r:3}}}
function steer(dt){
  if(!target||autoT>16)pick();autoT+=dt;
  const dx=target.x-pos.x,dz=target.z-pos.z,d=Math.hypot(dx,dz);
  if(d<target.r){if(target.b&&!target.b.on){turnTo=Math.atan2(dx,dz);interact()}else turnTo=null;pause=target.b?2.6:1.8;target=null;return null}
  stuckT+=dt;if(stuckT>2){if(pos.distanceTo(lp)<.6)pick();stuckT=0;lp.copy(pos)}
  const base=Math.atan2(dx,dz);
  for(const o of [0,.35,-.35,.7,-.7,1.1,-1.1,1.6,-1.6,2.4]){const a=base+o,sx=Math.sin(a),sz=Math.cos(a);
    if(free(pos.x+sx*2.6,pos.z+sz*2.6,.75)&&free(pos.x+sx*1.3,pos.z+sz*1.3,.75))return{x:sx,z:sz}}
  return{x:Math.sin(base+2.4),z:Math.cos(base+2.4)}}

/* ---------- per-frame update ---------- */
const tmp=V(),tmp2=V(),fpPos=V(),tpPos=V(),statusEl=$('status'),promptEl=$('prompt'),ptEl=$('pt');let lastStatus='',lastPrompt='';
function update(dt){
  t+=dt;
  // input and movement intent
  const ix=(keys.KeyD||keys.ArrowRight?1:0)-(keys.KeyA||keys.ArrowLeft?1:0),iz=(keys.KeyW||keys.ArrowUp?1:0)-(keys.KeyS||keys.ArrowDown?1:0);
  const manual=ix||iz,run=!!(keys.ShiftLeft||keys.ShiftRight);
  if(manual||keys.Space){idle=0;if(auto){auto=false;target=null}}else idle+=dt;
  if(!auto&&idle>6){auto=true;pause=0;target=null}
  let dir=null,speed=0;
  if(manual){const fx=-Math.sin(camYaw),fz=-Math.cos(camYaw),rx=Math.cos(camYaw),rz=-Math.sin(camYaw);
    let x=fx*iz+rx*ix,z=fz*iz+rz*ix;const l=Math.hypot(x,z);dir={x:x/l,z:z/l};speed=run?6.5:3.4;turnTo=null}
  else if(auto){if(pause>0)pause-=dt;else{dir=steer(dt);speed=2.8}}
  if(dir){lastDir.set(dir.x,dir.z);heading+=wrap(Math.atan2(dir.x,dir.z)-heading)*damp(12,dt)}
  else if(turnTo!==null)heading+=wrap(turnTo-heading)*damp(6,dt);
  curSpeed+=(speed-curSpeed)*damp(9,dt);
  if(curSpeed>.02){pos.x+=lastDir.x*curSpeed*dt;pos.z+=lastDir.y*curSpeed*dt}
  // jump
  const gy=G(pos.x,pos.z);if(keys.Space&&pos.y<=gy+0.001&&vy===0)vy=7.5;
  vy-=20*dt;pos.y+=vy*dt;if(pos.y<=gy||(vy<=0&&pos.y-gy<.25)){pos.y=gy;vy=0}
  pushOut(pos,.45);pos.x=clamp(pos.x,-60,60);pos.z=clamp(pos.z,-60,60);
  const air=pos.y>G(pos.x,pos.z)+.02;jp+=((air?1:0)-jp)*damp(10,dt);
  const moveAmt=Math.min(1,curSpeed/2.2),runAmt=clamp((curSpeed-3.4)/3,0,1);
  if(!air)phase+=dt*curSpeed*1.9;

  // pose
  const sw=(.45+.45*runAmt)*moveAmt,h=Math.sin(phase)*sw,k0=1-jp;
  const wk=waveT>0?Math.min(1,waveT*3):0;if(waveT>0)waveT-=dt;
  legL.hip.rotation.x=h*k0-.55*jp;legR.hip.rotation.x=-h*k0-.2*jp;
  legL.knee.rotation.x=(Math.max(0,-Math.cos(phase))*(.7+.5*runAmt)*moveAmt)*k0+.8*jp;
  legR.knee.rotation.x=(Math.max(0,Math.cos(phase))*(.7+.5*runAmt)*moveAmt)*k0+.5*jp;
  const sway=Math.sin(t*1.5)*.03,el=-(.15+.55*runAmt)*moveAmt-.1;
  armL.sh.rotation.x=(-h*1.1+sway)*k0-2.5*jp;armR.sh.rotation.x=(h*1.1-sway)*k0-2.5*jp;
  armL.el.rotation.x=el;armR.el.rotation.x=el;
  armL.sh.rotation.z=.08+.7*jp;armR.sh.rotation.z=-.08-.7*jp;
  if(wk>0){armR.sh.rotation.x+=(-2.5-armR.sh.rotation.x)*wk;armR.sh.rotation.z=-.5+Math.sin(t*14)*.28*wk;armR.el.rotation.x=-.35}
  body.rotation.x=.06*moveAmt+.14*runAmt+(-.12)*jp;body.scale.y=1+Math.sin(t*1.6)*.012;
  bot.position.set(pos.x,pos.y+Math.abs(Math.sin(phase))*.05*moveAmt,pos.z);bot.rotation.y=heading;

  // head: look at things of interest
  let best=null,bd=1e9;
  const consider=(p,max,bias)=>{const d=Math.hypot(p.x-pos.x,p.z-pos.z)+bias;if(d<max&&d<bd){bd=d;best=p}};
  consider(wisp.position,15,-2);beacons.forEach(b=>consider(b.look,10,b.on?0:1.5));lamps.forEach(l=>consider(l.look,7,2));
  if(target&&target.b&&Math.hypot(target.x-pos.x,target.z-pos.z)<12)best=target.b.look;
  let yT,pT,hk=7;
  if(fp>.5){yT=wrap(camYaw+Math.PI-heading);pT=camPitch;hk=14}
  else if(lookUp>0){lookUp-=dt;yT=Math.sin(t*2)*.5;pT=-.5}
  else if(best){const dx=best.x-pos.x,dz=best.z-pos.z;yT=wrap(Math.atan2(dx,dz)-heading);pT=Math.atan2(pos.y+2.35-best.y,Math.hypot(dx,dz))}
  else{yT=Math.sin(t*.45)*.7+Math.sin(t*1.1)*.15;pT=Math.sin(t*.3)*.1}
  headYaw+=(clamp(yT,-1.3,1.3)-headYaw)*damp(hk,dt);headPitch+=(clamp(pT,-.65,.65)-headPitch)*damp(hk,dt);
  head.rotation.set(headPitch,headYaw,0,'YXZ');
  blinkT-=dt;if(blinkT<0)blinkT=2.5+rnd()*3;eyes.scale.y=blinkT<.12?.1:1;

  // beacons, wisp, particles
  const night=1-dayT;
  beacons.forEach((b,i)=>{b.orb.rotation.y+=dt*(b.on?2:.6);b.orb.position.y=1.7+Math.sin(t*1.6+i)*.1;b.ring.rotation.z+=dt*(b.on?2.4:.3);
    b.mat.emissiveIntensity+=((b.on?2.4:.15)-b.mat.emissiveIntensity)*damp(6,dt);b.light.intensity+=((b.on?1.6+1.8*night:0)-b.light.intensity)*damp(6,dt)});
  wisp.position.set(Math.cos(t*.2)*22,2.4+Math.sin(t*1.3)*.4,Math.sin(t*.27)*18);
  for(let i=0;i<FF;i++){const b=ffBase[i];ffPos[i*3]=b[0]+Math.sin(t*.4+b[3])*1.5;ffPos[i*3+1]=b[1]+Math.sin(t*.9+b[3]*2)*.5;ffPos[i*3+2]=b[2]+Math.cos(t*.35+b[3])*1.5}
  ffg.attributes.position.needsUpdate=true;ff.material.opacity=.15+.75*night;

  world(dt);
  // day / night
  dayT+=(dayTarget-dayT)*damp(1.5,dt);
  environment(dt);
  winMats.forEach(m=>m.emissiveIntensity=.08+1.5*night);lampMat.emissiveIntensity=.2+2.4*night;stars.material.opacity=night*(1-wx.c*.9);
  robotMats.forEach(m=>m.envMapIntensity=.25+.9*dayT);mGlow.emissiveIntensity=2.6+1.6*night;eyeLight.intensity=1.1*night;

  // camera: smooth third person, blend to first person
  fp+=(fpT-fp)*damp(5,dt);if(Math.abs(fpT-fp)<.002)fp=fpT;
  camDist+=(camDistT-camDist)*damp(8,dt);
  camTgt.lerp(tmp.set(pos.x,pos.y*.6+1.7,pos.z),damp(12,dt));
  const cp=Math.cos(camPitch),dx=Math.sin(camYaw)*cp,dy=Math.sin(camPitch),dz=Math.cos(camYaw)*cp;
  tpPos.set(camTgt.x+dx*camDist,Math.max(G(camTgt.x+dx*camDist,camTgt.z+dz*camDist)+.5,camTgt.y+dy*camDist),camTgt.z+dz*camDist);
  bot.updateMatrixWorld(true);head.getWorldPosition(fpPos);fpPos.x-=dx*-.12;fpPos.z-=dz*-.12;
  const e=fp*fp*(3-2*fp);
  camera.position.lerpVectors(tpPos,fpPos,e);
  tmp2.set(fpPos.x-dx*10,fpPos.y-dy*10,fpPos.z-dz*10);tmp.copy(camTgt).lerp(tmp2,e);camera.lookAt(tmp);
  head.visible=fp<.8;

  // HUD
  const s=`Mode <b>${auto?'Exploring on its own':'Manual control'}</b><br>View <b>${fpT?'First person':'Third person'}</b><br>Time <b>${dayTarget>.5?'Day':dayTarget===0?'Night':'Dusk'}</b><br>Weather <b>${wxName}</b> · <b>${qual}</b>`;
  if(s!==lastStatus){statusEl.innerHTML=s;lastStatus=s}
  const nb=nearBeacon(),p=nb?(nb.on?'Switch the beacon off':'Switch the beacon on'):'';
  if(p!==lastPrompt){lastPrompt=p;promptEl.style.display=p?'block':'none';ptEl.textContent=p}
}
let last=performance.now();
function frame(now){requestAnimationFrame(frame);const dt=Math.min((now-last)/1000,.05);last=now;update(dt);renderer.render(scene,camera)}
requestAnimationFrame(frame);
})();
