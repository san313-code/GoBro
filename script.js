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
const ground=new T.Mesh(new T.PlaneGeometry(300,300),new T.MeshStandardMaterial({map:tex(512,grassFn,70,70),roughness:1}));
ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);
const pathMat=new T.MeshStandardMaterial({map:tex(256,stoneFn,1,30),roughness:.85});
const path1=new T.Mesh(new T.PlaneGeometry(3.4,100),pathMat);path1.rotation.x=-Math.PI/2;path1.position.y=.015;
const path2=path1.clone();path2.rotation.set(-Math.PI/2,0,Math.PI/2);path2.position.y=.016;
const plaza=new T.Mesh(new T.CircleGeometry(6.5,48),new T.MeshStandardMaterial({map:tex(256,stoneFn,3,3),roughness:.8}));plaza.rotation.x=-Math.PI/2;plaza.position.y=.02;
[path1,path2,plaza].forEach(m=>{m.receiveShadow=true;scene.add(m)});

const cols=[];const addC=(x,z,r)=>cols.push({x,z,r}),addB=(x,z,hw,hd)=>cols.push({x,z,hw,hd});
const gap=(x,z,c)=>c.r!==undefined?Math.hypot(x-c.x,z-c.z)-c.r:Math.hypot(x-clamp(x,c.x-c.hw,c.x+c.hw),z-clamp(z,c.z-c.hd,c.z+c.hd));
const free=(x,z,r)=>Math.abs(x)<43&&Math.abs(z)<43&&cols.every(c=>gap(x,z,c)>r);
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
const inst=(geo,mat,n)=>{const m=new T.InstancedMesh(geo,mat,n);m.castShadow=m.receiveShadow=true;scene.add(m);return m};
const trunk=inst(new T.CylinderGeometry(.18,.28,2,8),new T.MeshStandardMaterial({color:0x5a3f2a,roughness:1}),trees.length);
const fol=[0,1,2].map(()=>inst(new T.ConeGeometry(1,1,9),new T.MeshStandardMaterial({roughness:.9,flatShading:true}),trees.length));
trees.forEach((t,i)=>{dum.rotation.set(0,rnd()*6,0);dum.position.set(t.x,t.s,t.z);dum.scale.set(t.s,t.s,t.s);dum.updateMatrix();trunk.setMatrixAt(i,dum.matrix);
  fol.forEach((f,k)=>{const h=(2.4-.35*k)*t.s,r=(1.7-.45*k)*t.s;dum.position.set(t.x,(1.5+k)*t.s+h/2,t.z);dum.scale.set(r,h,r);dum.updateMatrix();f.setMatrixAt(i,dum.matrix);
    f.setColorAt(i,col.setHSL(.27+rnd()*.07,.45,.2+rnd()*.1))})});
const rocks=[];for(let n=0;n<300&&rocks.length<30;n++){const x=(rnd()-.5)*84,z=(rnd()-.5)*84;if(Math.abs(x)<3||Math.abs(z)<3||Math.hypot(x,z)<8||!free(x,z,1.6))continue;const s=.4+rnd()*.7;rocks.push({x,z,s});addC(x,z,.85*s)}
const rockI=inst(new T.IcosahedronGeometry(1,0),new T.MeshStandardMaterial({roughness:.95,flatShading:true}),rocks.length);
rocks.forEach((r,i)=>{dum.rotation.set(rnd(),rnd()*6,rnd());dum.position.set(r.x,.3*r.s,r.z);dum.scale.set(r.s,r.s*.7,r.s);dum.updateMatrix();rockI.setMatrixAt(i,dum.matrix);rockI.setColorAt(i,col.setHSL(.6,.05,.3+rnd()*.15))});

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
  if(keys.Space&&pos.y<=0.001&&vy===0)vy=7.5;
  vy-=20*dt;pos.y+=vy*dt;if(pos.y<=0){pos.y=0;vy=0}
  pushOut(pos,.45);pos.x=clamp(pos.x,-43,43);pos.z=clamp(pos.z,-43,43);
  const air=pos.y>.02;jp+=((air?1:0)-jp)*damp(10,dt);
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

  // day / night
  dayT+=(dayTarget-dayT)*damp(1.5,dt);
  skyC.copy(nightSky).lerp(daySky,dayT);scene.background.copy(skyC);scene.fog.color.copy(skyC);
  sun.intensity=.1+1.5*dayT;hemi.intensity=.2+.85*dayT;sun.position.set(pos.x+22,38,pos.z+14);sun.target.position.copy(pos);
  winMats.forEach(m=>m.emissiveIntensity=.08+1.5*night);lampMat.emissiveIntensity=.2+2.4*night;stars.material.opacity=night;
  robotMats.forEach(m=>m.envMapIntensity=.25+.9*dayT);mGlow.emissiveIntensity=2.6+1.6*night;eyeLight.intensity=1.1*night;

  // camera: smooth third person, blend to first person
  fp+=(fpT-fp)*damp(5,dt);if(Math.abs(fpT-fp)<.002)fp=fpT;
  camDist+=(camDistT-camDist)*damp(8,dt);
  camTgt.lerp(tmp.set(pos.x,pos.y*.6+1.7,pos.z),damp(12,dt));
  const cp=Math.cos(camPitch),dx=Math.sin(camYaw)*cp,dy=Math.sin(camPitch),dz=Math.cos(camYaw)*cp;
  tpPos.set(camTgt.x+dx*camDist,Math.max(.5,camTgt.y+dy*camDist),camTgt.z+dz*camDist);
  bot.updateMatrixWorld(true);head.getWorldPosition(fpPos);fpPos.x-=dx*-.12;fpPos.z-=dz*-.12;
  const e=fp*fp*(3-2*fp);
  camera.position.lerpVectors(tpPos,fpPos,e);
  tmp2.set(fpPos.x-dx*10,fpPos.y-dy*10,fpPos.z-dz*10);tmp.copy(camTgt).lerp(tmp2,e);camera.lookAt(tmp);
  head.visible=fp<.8;

  // HUD
  const s=`Mode <b>${auto?'Exploring on its own':'Manual control'}</b><br>View <b>${fpT?'First person':'Third person'}</b><br>Time <b>${dayTarget>.5?'Day':dayTarget===0?'Night':'Dusk'}</b>`;
  if(s!==lastStatus){statusEl.innerHTML=s;lastStatus=s}
  const nb=nearBeacon(),p=nb?(nb.on?'Switch the beacon off':'Switch the beacon on'):'';
  if(p!==lastPrompt){lastPrompt=p;promptEl.style.display=p?'block':'none';ptEl.textContent=p}
}
let last=performance.now();
function frame(now){requestAnimationFrame(frame);const dt=Math.min((now-last)/1000,.05);last=now;update(dt);renderer.render(scene,camera)}
requestAnimationFrame(frame);
})();
