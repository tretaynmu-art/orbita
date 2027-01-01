import {ringFlight22} from './layers/ring-flight22.js';
import {updateSkyGrid22} from './layers/sky-grid22.js';
import {earthMaterial22,updateEarth22,atmosphere22} from './earth22.js';
import {surface22,lightPanel,updateLight22} from './light22.js';
import {addRings22} from './layers/rings22.js';
import {updateSolar22} from './layers/solar22.js';
import * as T from './vendor/three.module.js';
import {OrbitControls} from './vendor/OrbitControls.js';
import {GLTFLoader} from './vendor/GLTFLoader.js';
import {bodies} from './data.js';

import {layoutBody,validEpoch,planetIds as planets} from './scene-coordinates.js';
import {validExposure,meterSky,flatSkyGain,skyTint} from './sky-exposure.js';
import {makeVoyagePath} from './voyage-path.js';
import {applySolarLimb} from './solar-photosphere.js';
import {loadCatalogSky,loadSkyImage,drawFlatSky,skyPath,skyInfo} from './catalog-sky.js';

const data=new Map(bodies.map(b=>[b.id,b])), EAR=data.get('earth'), MOON=data.get('moon');
const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), moonDir=V(.585,.08,.807).normalize();
const clamp=T.MathUtils.clamp;
const rad=Math.PI/180;
function coordAt(id,mode,epoch){const {p,r}=layoutBody(id,mode,epoch);return {p:V(...p),r};}
function epochArgs(first,second){return typeof first==='string'?[second,first]:[first,second];}
function hue(b){return '#'+new T.Color(b.color??'#b5bac5').getHexString();}
function overlay(canvas,cls){
 const el=document.createElement('canvas');el.className=cls;el.setAttribute('aria-hidden','true');
 Object.assign(el.style,{position:'absolute',display:'block',pointerEvents:'none',margin:'0'});canvas.after(el);return el;
}
const matteHud=()=>document.documentElement?.dataset.theme==='dark';
function watchHudTheme(render){
 if(typeof MutationObserver!=='function'||!document.documentElement)return;
 const watcher=new MutationObserver(render);watcher.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']});return watcher;
}
function align(el,canvas,w,h){Object.assign(el.style,{left:canvas.offsetLeft+'px',top:canvas.offsetTop+'px',width:w+'px',height:h+'px'});}
// Editable shapes originate in the Blender master: body shells, ring band,
 // star sphere vertices and orbit polyline arrive through local glTF assets.





const lerp=(a,b,t)=>a+(b-a)*t;
const ease=t=>t*t*t*(t*(t*6-15)+10);
export function createScene(canvas, {onSelect=()=>{},onStatus=()=>{}}={}){
 let renderer;
 try{const ctx=canvas.getContext('webgl2',{alpha:false,antialias:true,powerPreference:'default'});if(!ctx)throw Error('WebGL2');renderer=new T.WebGLRenderer({canvas,context:ctx,antialias:true});}catch{return fallback(canvas,onSelect,onStatus);}
 let sel='earth',view='body',scale='overview',quality='auto',flight=null,voyage=null,raf=0,paused=false,visible=true,lost=false,lastAspect=0,labels=[];
 let epoch=null,epochDay=null,skyKey='',skyOp=0,exposure='atlas';
 const active={api:null},unlisten=[];
 function listen(target,name,fn,opts){if(!target?.addEventListener)return;target.addEventListener(name,fn,opts);unlisten.push(()=>target.removeEventListener?.(name,fn,opts));}
 const tintSky=skyTint();
 function setExposure(p){if(!validExposure(p)||p===exposure)return;exposure=p;canvas.dataset.exposure=p;invalidate();}
 const lights=lightPanel(canvas,listen,invalidate);let phase22=0,previous22=null;
 const coords=(id,mode)=>coordAt(id,mode,epoch);
 const scene=new T.Scene();scene.background=new T.Color(0x040912);
 const camera=new T.PerspectiveCamera(36,1,.005,1500),control=new OrbitControls(camera,canvas);
 control.enablePan=false;control.enableDamping=false;control.rotateSpeed=.67;control.zoomSpeed=.8;
 renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.NoToneMapping;
 const light=new T.PointLight(0xfffaf3,2.55,0,0),bounce=new T.AmbientLight(0xb7cfe5,.115);
 const key=new T.DirectionalLight(0xfffaf3,0);scene.add(light,bounce,key,key.target);
 const pending=new Map(),assets=new Map(),loader=new T.TextureLoader(),modelLoader=new GLTFLoader();
 const groups={},meshes={},orbits={},positions={},current={},surfaces={},cloudNodes={},airNodes={};
 let sky=null,orbitProto=null,labelsVisible=true,autoDpr=1.6,recent=[],prevTime=0,lodBudget='normal',lastCheck=0,failed=false,shadowQuality='';
 const backdrop=document.createElement('img');backdrop.alt='';backdrop.src='./assets/earth-poster.jpg';backdrop.setAttribute('aria-hidden','true');
 Object.assign(backdrop.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'contain',pointerEvents:'none',mixBlendMode:'lighten',maskImage:'radial-gradient(circle closest-side at center, black 84%, transparent 90%)'});canvas.after(backdrop);
 const ink=overlay(canvas,'orbita-map-labels'),inkcx=ink.getContext('2d');
 for(const b of bodies){const g=new T.Group();g.userData.id=b.id;groups[b.id]=g;scene.add(g);}
 function notify(s){onStatus(s);}
 function failure(){if(lost)return;failed=true;notify('Не удалось загрузить часть модели. Нажмите «Повторить».');}
 // The three sampler axes are independent: trilinear minification, linear
 // magnification and anisotropy at grazing angles. Never sharpen with an LOD bias.
 const samples=new Set(),texIntent={},loadedTier={},inflight={};
 const maxAniso=renderer.capabilities.getMaxAnisotropy()||1;
 function filter(t){
  const wanted=Math.min(maxAniso,quality==='low'?2:quality==='ultra'?16:8);
  if(t.anisotropy!==wanted){t.anisotropy=wanted;t.needsUpdate=true;}
 }
 function texture(url,linear){
  if(pending.has(url))return pending.get(url);
  const req=loader.loadAsync(url).then(t=>{
   if(lost){t.dispose();return null;}t.colorSpace=linear?T.NoColorSpace:T.SRGBColorSpace;t.flipY=false;
   // Longitudes repeat, latitudes clamp. The ring image is a finite radial
   // profile, not longitude: wrapping there would bleed its inner edge outward.
   t.wrapS=url.endsWith('saturn-ring.png')?T.ClampToEdgeWrapping:T.RepeatWrapping;
   t.wrapT=T.ClampToEdgeWrapping;t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;
   t.generateMipmaps=true;filter(t);samples.add(t);return t;
  }).catch(()=>{pending.delete(url);failure();return null;});
  pending.set(url,req);return req;
 }
 function asset(k){if(assets.has(k))return assets.get(k);const req=modelLoader.loadAsync('./assets/models/'+k+'.glb').then(g=>g.scene).catch(()=>{assets.delete(k);failure();return null;});assets.set(k,req);return req;}

 // Tier 0 always remains usable while a finer image is being decoded.
 // Sharing one material across Blender LODs preserves the current texture when
 // geometry and colour finish in either order. Direction changes cancel stale swaps.
 const baseWidths={earth:1024,moon:1024,mercury:768,mars:768,jupiter:768};
 const ultraWidths={earth:5400,moon:8192,mercury:8192,mars:8192,venus:4096,saturn:4096,jupiter:3600}; // native sources only; no upscaling
 const mapRoot='./assets/';
 function surfaceMap(id,level=0){
  level=quality==='low'||view!=='body'||sel!==id?0:Math.min(Number(level),quality==='ultra'?2:1);if(level>1&&(!ultraWidths[id]||ultraWidths[id]>(renderer.capabilities.maxTextureSize||4096)))level=1;
  if(texIntent[id]===level||!surfaces[id])return;texIntent[id]=level;
  if(id==='earth')earthLayers();
  const target=surfaces[id].material,ready=()=>!lost&&texIntent[id]===level;
  const url=mapRoot+id+(level===2?'-ultra':level===1?'-high':level===.5?'-mid':'')+'.jpg';
  texture(url,false).then(t=>{if(!ready()||!t)return;const old=target.map;
   // Images stay HTTP/CPU-cached for reversals. Release the old GPU mip chain
   // (an 8K RGBA texture alone uses ~171 MiB with mipmaps) after the swap.
   target.map=t;if(old&&old!==t)old.dispose();target.color.set(0xffffff);target.userData.mapTier=level;target.needsUpdate=true;invalidate();});
  if(level<1){
   target.displacementMap=null;target.bumpMap=null;target.normalMap=null;target.emissiveMap=null;
   if(target.emissive)target.emissive.set(0);target.needsUpdate=true;return;
  }
  if(id==='earth')texture(mapRoot+'earth-night.jpg',true).then(t=>{if(!t||!ready())return;const m=target;m.emissiveMap=t;m.emissive.setRGB(1,.64,.28);m.emissiveIntensity=.62;




   m.needsUpdate=true;invalidate();});
  if(id==='moon'){
   if(!target.userData.light22.horizon22.value)texture('./layers/lunar-horizon.png',true).then(t=>{
    if(!t||!ready())return;
    target.userData.light22.horizon22.value=t;invalidate();
   });
   texture(mapRoot+'moon-height.jpg',true).then(t=>{if(!t||!ready())return;const m=target;
    // Keep the measured displacement span independent of the lighting. The
    // normal map carries slopes from the same DEM; no second bump term.
    m.displacementMap=t;m.displacementScale=22/MOON.radius;m.displacementBias=-11/MOON.radius;
    m.needsUpdate=true;invalidate();});
   texture(mapRoot+'moon-normal.png',true).then(t=>{if(!t||!ready())return;const m=target;
    m.normalMap=t;m.normalScale.set(1,1);m.bumpMap=null;m.needsUpdate=true;invalidate();});
  }
 }
 function earthLayers(){texture('./assets/earth-roughness.jpg',true).then(t=>{if(!t||lost||!surfaces.earth)return;const m=surfaces.earth.material;m.roughness=1;m.roughnessMap=t;m.needsUpdate=true;invalidate();});
  const ultraClouds=texIntent.earth===2;
  texture(ultraClouds?'./assets/earth-clouds-ultra.jpg':'./assets/earth-clouds.jpg',true).then(t=>{if(!t||lost||!cloudNodes.earth||ultraClouds!==(texIntent.earth===2))return;const c=cloudNodes.earth;const old=c.material.alphaMap;if(old&&old!==t)old.dispose();c.material.alphaMap=t;c.material.needsUpdate=true;c.visible=true;invalidate();});}
 function loadBody(id,tier=0,hi=false){
  const compact=quality==='low'||view!=='body'||sel!==id;
  if(loadedTier[id]===tier||loadedTier[id]>tier&&!compact){if(compact||hi>0)surfaceMap(id,compact?0:hi);return Promise.resolve(true);}
  const k=id+(tier?'-ultra':'');
  if(inflight[k])return inflight[k].then(ok=>{if(ok&&hi&&quality!=='low'&&view==='body'&&id===sel)surfaceMap(id,hi);return ok;});
  return inflight[k]=Promise.all([asset(k),texture('./assets/'+id+'.jpg',false)]).then(([root,base])=>{
   if(!root||lost){delete inflight[k];if(!lost&&tier>0&&!current[id])loadBody(id,0,hi);return false;}const stillCompact=quality==='low'||view!=='body'||sel!==id;
   if(tier&&stillCompact){delete inflight[k];if(!current[id])loadBody(id);return false;}
   if(loadedTier[id]>tier&&!stillCompact){delete inflight[k];return true;}
   const node=root;let surf=null;
   node.traverse(o=>{if(!o.isMesh)return;o.userData.id=id;
    const name=o.name.toLowerCase(),anc=o.parent?.name?.toLowerCase()||'';
    if(name.includes('cloud')||anc==='clouds'){const previous=cloudNodes[id];o.material=previous?.material??new T.MeshStandardMaterial({color:0xffffff,transparent:true,opacity:.9,depthWrite:false,roughness:.98});o.visible=!!o.material.alphaMap;cloudNodes[id]=o;}
    else if(name.includes('atmosphere')||anc==='atmosphere'){o.material=airNodes[id]?.material??atmosphere22();airNodes[id]=o;}
    else if(name.includes('rings')||anc==='rings'){
     // Voyager 2 PPS radial normal opacity on a continuous ring band.
     // Angle-dependent transparency and projected shadow in rings22.

     if(!o.userData.ringReady){
      const m=new T.MeshStandardMaterial({color:0xffffff,side:T.DoubleSide,transparent:true,depthWrite:false,roughness:1});
      m.forceSinglePass=true;o.material=m;o.visible=false;o.castShadow=true;o.receiveShadow=true;
      texture('./assets/saturn-ring.png',false).then(t=>{if(lost||!t)return;m.map=t;m.needsUpdate=true;
       o.customDepthMaterial=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:t,side:T.DoubleSide});
       // WebGLShadowMap copies visible alphaTest onto its depth material.
       // Keep this stable shadow-only threshold independent of visible alpha.
       o.customDepthMaterial.onBeforeCompile=sh=>{sh.fragmentShader=sh.fragmentShader.replace('#include <alphatest_fragment>','if(diffuseColor.a < 0.35) discard;');};
       o.visible=true;o.userData.ringReady=true;invalidate();});
     }
    }
    else if(name.includes('surface')||anc==='surface'){surf=o;const previous=surfaces[id]?.material;if(previous){o.material=previous;o.castShadow=id==='saturn';o.receiveShadow=id==='saturn';return;}o.material=id==='sun'?new T.MeshBasicMaterial({color:base?0xffffff:data.get(id).color,map:base}):new T.MeshStandardMaterial({color:base?0xffffff:data.get(id).color,map:base,roughness:id==='earth'?.9:.98});
     if(id==='earth')earthMaterial22(o.material);
     if(id==='sun')applySolarLimb(o.material);
     o.castShadow=id==='saturn';o.receiveShadow=id==='saturn';}
   });
   if(!surf){delete inflight[k];assets.delete(k);failure();return false;}
   if(current[id])groups[id].remove(current[id]);current[id]=node;groups[id].add(node);surfaces[id]=surf;meshes[id]=surf;loadedTier[id]=tier;
   // Export is pole-up. Wrappers apply scientific axial tilts; spins below only choose an illustrative longitude.
   node.rotation.y=id==='earth'?-.22:id==='moon'?Math.atan2(moonDir.z,-moonDir.x):id==='jupiter'?1.0:.25;
   groups[id].rotation.z=id==='moon'?0:-(data.get(id).tilt||0)*rad;
   addRings22(id,node,surf);
   if(id!=='sun'&&!surf.material.userData.light22)surface22(id,surf.material);
   if(id==='earth')earthLayers();if(stillCompact)surfaceMap(id,0);else if(hi)surfaceMap(id,hi);
   if(id===sel){backdrop.style.display='none';if(!failed)notify('3D · вращайте; нажмите на далёкую планету');}
   delete inflight[k];invalidate();return true;
  });
 }
 function releaseSky(obj){obj?.material?.map?.dispose();obj?.material?.dispose();obj?.geometry?.dispose();}
 function refreshCatalog(){
  const limit=renderer.capabilities.maxTextureSize||4096,narrow=canvas.clientWidth<=720;
  const opts={quality,narrow,aniso:maxAniso},key=skyPath(limit,narrow,opts);
  if(skyKey===key||lost)return;skyKey=key;const op=++skyOp;
  loadCatalogSky(T,limit,opts).then(obj=>{
   if(lost||op!==skyOp){releaseSky(obj);return;}
   if(sky){scene.remove(sky);releaseSky(sky);}sky=obj;scene.add(sky);
   const img=sky.material?.map?.image,info=sky.userData.skyInfo;
   if(img){canvas.dataset.skyWidth=String(img.naturalWidth||img.width);canvas.dataset.skySource='panorama';canvas.dataset.skyDetail=info?.detail||'';}
   invalidate();
  }).catch(()=>{/* Remain usable; keep the previous observed sky or a flat dark field. Explicit retry clears key. */});
 }
 function loadEnvironment(wantOrbit=false){
  refreshCatalog();
  if(wantOrbit&&!epoch&&!orbitProto)asset('orbit').then(root=>{if(!root||orbitProto||lost)return;orbitProto=root;
    for(const id of [...planets,'moon']){const o=root.clone(true);o.traverse(l=>{if(l.isLine||l.isMesh){l.material=new T.LineBasicMaterial({color:0x52667c,transparent:true,opacity:.62,depthWrite:false});}});orbits[id]=o;scene.add(o);}
    applyLayout();prep();invalidate();});
 }
 function loadFor(id){for(const key of Object.keys(texIntent))if(key!==id&&texIntent[key]===2)surfaceMap(key,0);const ultra=quality==='ultra';return loadBody(id,ultra?1:0,ultra?2:quality==='high'?1:0);}
 function prefetchView(){if(view==='system'){loadEnvironment(true);for(const id of ['sun',...planets])loadBody(id);}else if(view==='pair'){loadEnvironment(true);loadBody('earth');loadBody('moon');}else {loadFor(sel);loadEnvironment();if(sel==='moon')loadBody('earth');}}
 function retry(){if(!sky)skyKey='';failed=false;delete texIntent[sel];prefetchView();if(sel==='earth'&&surfaces.earth)earthLayers();if(sel==='saturn'){delete loadedTier.saturn;loadFor('saturn');}invalidate();}
 function setLabelsVisible(value){labelsVisible=!!value;ink.style.visibility=labelsVisible?'visible':'hidden';invalidate();}
 function applyLayout(){
  for(const b of bodies){const {p,r}=coords(b.id,scale);positions[b.id]={p,r};groups[b.id].position.copy(p);groups[b.id].scale.setScalar(r);
   if(orbits[b.id]){const o=orbits[b.id],origin=b.id==='moon'?coords('earth',scale).p:V();o.position.copy(origin);o.scale.setScalar(p.distanceTo(origin));
    if(b.id==='moon'){const h=V(moonDir.x,0,moonDir.z).normalize();o.quaternion.setFromUnitVectors(h,moonDir);}
   }
  }
  canvas.dataset.scale=scale;canvas.dataset.epoch=epochDay||'schematic';
 }
 function bounds(){
  const m=positions[sel].r,nearest=sel==='saturn'?(quality==='low'?3.0:2.55):quality==='low'?2.45:quality==='ultra'?1.52:1.82;control.minDistance=view==='body'?m*nearest:.025;
  control.maxDistance=Math.max(positions.neptune.p.length()*5,control.minDistance*100);
 }
 function dirFor(id){if(id==='saturn'){
   const pole=V(Math.sin(data.get(id).tilt*rad),Math.cos(data.get(id).tilt*rad),0);
   const sun=positions[id].p.clone().negate().normalize();
   return sun.addScaledVector(pole,sun.dot(pole)<0?-.64:.64).normalize();
  }if(id==='earth')return V(.02,.18,1).normalize();if(id==='moon')return V(.42,.27,1).normalize();if(id==='sun')return V(.22,.38,1).normalize();
  const sun=positions[id].p.clone().negate().normalize(),perp=V(sun.z,0,-sun.x);
  return sun.multiplyScalar(.63).addScaledVector(perp,.65).add(V(0,.35,0)).normalize();}
 function framing(keepDir,object=sel,perspective=view){
  const {p,r}=positions[object],n=positions.neptune.p.length();
  const k=Math.max(.16,Math.min(camera.aspect,1)),tan=Math.tan(camera.fov*rad/2)*k;
  const previous=camera.position.clone().sub(control.target).normalize();
  let focus,dir,dist;
  if(perspective==='system'){focus=V();dir=keepDir?previous:V(.15,1.28,1).normalize();dist=n/(tan*.87);}
  else if(perspective==='pair'){const e=positions.earth.p,m=positions.moon.p;focus=e.clone().lerp(m,.5);const dv=m.clone().sub(e).normalize();dir=keepDir?previous:V(-dv.z,.47,dv.x).normalize();dist=(e.distanceTo(m)*.51+positions.earth.r)/(tan*.85);}
  else{focus=p.clone();dir=keepDir?previous:dirFor(object);dist=r*({saturn:1.99,jupiter:1.12,uranus:1.36,neptune:1.55}[object]||1)/Math.sin(Math.atan(tan*.72));if(!keepDir){const hd=horizonPose(focus,dir,dist,object,perspective);dir=hd.dir;dist=hd.dist;}}
  return {focus,pos:focus.clone().addScaledVector(dir,dist)};
 }
 function prep(){
  canvas.dataset.view=view;canvas.dataset.selected=sel;
  for(const [id,l] of Object.entries(orbits)){l.visible=!epoch&&(view==='system'?id!=='moon':view==='pair'&&id==='moon');}
  bounds();
 }
 // The horizon uses the same scene positions as the orbit view. Never move or
 // enlarge another planet simply to make it visible. Direction markers are UI.
 function hiddenByBody(id,eye){
  const dst=positions[id].p.clone().sub(eye),len=dst.length();
  if(len<=1e-8)return false;const dir=dst.multiplyScalar(1/len);
  for(const [key,{p,r}] of Object.entries(positions)){if(key===id)continue;
   const q=p.clone().sub(eye),t=q.dot(dir);if(t<=0||t>=len)continue;
   if(q.lengthSq()-t*t < r*r*.99)return true;
  }return false;
 }
 function viewAxes(eye,focus){
  const forward=focus.clone().sub(eye).normalize(),right=forward.clone().cross(V(0,1,0)).normalize();
  if(!right.lengthSq())right.set(1,0,0);
  return {forward,right,up:right.clone().cross(forward).normalize()};
 }
 function sight(id,eye,axes,aspect){
  const {p,r}=positions[id],v=p.clone().sub(eye),z=v.dot(axes.forward),len=v.length(),tan=Math.tan(camera.fov*rad/2);
  const x=v.dot(axes.right)/(Math.max(1e-9,Math.abs(z))*tan*aspect),y=v.dot(axes.up)/(Math.max(1e-9,Math.abs(z))*tan);
  return {id,x,y,z,len,r,hidden:hiddenByBody(id,eye)};
 }
 function horizonPose(focus,dir,dist,object=sel,perspective=view){
  if(perspective!=='body')return {dir,dist};
  const aspect=Math.max(.16,camera.aspect||1),offset=dir.clone(),north=V(0,1,0);
  let best={dir,dist},bestScore=-Infinity;
  // Search camera poses, not planet coordinates. A slightly wider framing is
  // allowed for a world with no visible neighbour in the normal portrait.
  const yaw=[0];for(let a=12;a<180;a+=12)yaw.push(-a,a);yaw.push(180);
  for(const factor of [1,1.28,1.62,2.02]){
   const camDist=dist*factor,bodyR=positions[object].r;
   for(const angle of yaw)for(const lift of [0,.16,-.16,.32,-.32]){
    const d=offset.clone().applyAxisAngle(north,angle*rad);d.y+=lift;d.normalize();
    const eye=focus.clone().addScaledVector(d,camDist),axes=viewAxes(eye,focus);
    if(Object.entries(positions).some(([k,{p,r}])=>k!==object&&eye.distanceTo(p)<r*1.12))continue;
    let count=0;
    for(const id of data.keys())if(id!==object){
     const q=sight(id,eye,axes,aspect);
     const separation=Math.hypot(q.x*aspect,q.y);
     const bodyDisk=bodyR/(camDist*Math.tan(camera.fov*rad/2));
     const otherDisk=q.r/(Math.max(.001,q.len)*Math.tan(camera.fov*rad/2));
     if(q.z>0&&q.len>camDist*.88&&!q.hidden&&Math.abs(q.x)<.80&&Math.abs(q.y)<.82&&separation>bodyDisk*.98&&otherDisk<bodyDisk*.8)count+=1;
    }
    const illumination=object==='sun'?1:d.dot(focus.clone().negate().normalize());
    const portrait=['moon','sun'].includes(object)?0:1;
    const tilt=data.get(object).tilt*rad;
    const opening=Math.abs(d.x*Math.sin(tilt)+d.y*Math.cos(tilt));
    const framingPenalty=portrait*(Math.max(0,.63-illumination)*9+(factor-1)*5
      +(object==='saturn'?Math.max(0,.5-opening)*16:0));
    const score=-framingPenalty+(count?4.7+.65*Math.min(2,count-1):0)-Math.abs(angle)/62-Math.abs(lift)*1.5-(factor-1)*2.1+illumination*1.35-Math.max(0,-illumination)*2.1;
    if(score>bestScore){bestScore=score;best={dir:d,dist:camDist};}
   }
   if(bestScore>4.7&&best.dist===dist)break;
  }return best;
 }
 function loadHorizon(){
  if(view!=='body'&&!voyage||!canvas.dataset.firstFrame||!current[sel]||lost)return;
  const axes=viewAxes(camera.position,control.target),aspect=Math.max(.16,camera.aspect||1);
  // Only low models whose directions intersect the current frustum. Initial
  // selected body is ready first; hidden/offscreen geometry consumes no network.
  for(const id of data.keys()){if(id===sel||current[id]||inflight[id])continue;
   const q=sight(id,camera.position,axes,aspect),pad=Math.min(.45,q.r/Math.max(.001,q.len)*4);
   if(q.z>0&&!q.hidden&&Math.abs(q.x)<1.02+pad&&Math.abs(q.y)<1.02+pad)loadBody(id,0,0);
  }
 }
 function pose(dest){camera.position.copy(dest.pos);control.target.copy(dest.focus);control.update();}
 // The cinematic camera is deliberately separate from the atlas's short framing tween.
 // Body centers/radii come only from the current layout, including the selected JPL date.
 const rideBtn=canvas.ownerDocument?.getElementById('ride22');
 function cancelRide(){if(flight?.ride){flight.ride.dispose();flight=null;invalidate();}}
 listen(rideBtn,'click',()=>{
  if(view!=='body'||sel!=='saturn'||!current.saturn||paused||flight||reducedQuery.matches)return;
  rideBtn.closest('section').hidePopover();
  flight={ride:ringFlight22(groups.saturn,camera,control),start:performance.now(),duration:14000};
  invalidate();
 });
 const reducedQuery=matchMedia('(prefers-reduced-motion: reduce)');
 const opticsRotation=new T.Matrix4(),opticsQuat=new T.Quaternion(),neutral=new T.Quaternion(),opticsForward=V(),north=V(0,1,0);
 function aimAt(pos,body,out){return out.setFromRotationMatrix(opticsRotation.lookAt(pos,body,north));}
 function courseRotation(v,u,out){
  // Fade a fixed LOCAL orientation offset. Interpolating directly from the
  // starting quaternion to a changing target can suddenly choose the other arc
  // when their relative angle crosses 180° and make the scene flicker.
  return aimAt(camera.position,v.to.focus,out).multiply(opticsQuat.copy(v.orient).slerp(neutral,ease(clamp(u/.32,0,1))));
 }
 function emitVoyage(v,phase,reason){
  const progress=phase==='arrived'?1:v.elapsed/v.duration;
  canvas.dataset.voyage=phase;canvas.dataset.voyageProgress=String(Math.round(progress*100));
  v.onEvent({phase,progress,source:v.source,destination:v.destination,...(reason?{reason}:{})});
 }
 function startVoyage(destination,onEvent=()=>{}){
  if(voyage||!data.has(destination)||destination===sel||typeof onEvent!=='function')return false;
  cancelRide();const from={pos:camera.position.clone(),focus:control.target.clone()},to=framing(false,destination,'body');
  // Ring plane and atmosphere are already drawn; keep the observer outside them.
  const obstacles=Object.entries(positions).map(([id,{p,r}])=>({center:p.toArray(),radius:r*(id==='saturn'?2.41:1.08)}));
  const inside=v=>obstacles.some(b=>Math.hypot(v.x-b.center[0],v.y-b.center[1],v.z-b.center[2])<=b.radius);
  if(inside(from.pos))return false;
  if(inside(to.pos)){
   const d=to.pos.distanceTo(to.focus);
   let found=false;for(const axis of [[0,1,.04],[0,-1,.04],[1,.3,0],[-1,.3,0],[0,.3,1],[0,.3,-1]]){
    to.pos.copy(to.focus).addScaledVector(V(...axis).normalize(),d);if(!inside(to.pos)){found=true;break;}
   }if(!found)return false;
  }
  const route=makeVoyagePath({start:from.pos.toArray(),end:to.pos.toArray(),obstacles});
  if(!route)return false;
  const cinematics=!(matchMedia('(prefers-reduced-motion: reduce)').matches||paused);
  const dur=clamp(7500+950*Math.log1p(route.length/Math.max(1e-8,positions[sel].r+positions[destination].r)),8500,18500);
  const v=voyage={source:sel,originalView:view,destination,from,to,route,onEvent,duration:dur,elapsed:0,last:performance.now(),
   orient:aimAt(from.pos,to.focus,new T.Quaternion()).invert().multiply(camera.quaternion),baseFov:camera.fov,initialDistance:Math.max(.00005,from.pos.distanceTo(from.focus)),phase:'playing',lastReport:-Infinity,rejoin:null};
  flight=null;control.enabled=false;view='voyage';prep();backdrop.style.display='none';
  if(!cinematics){finishVoyage('reduced');return true;}
  loadBody(destination);loadEnvironment();emitVoyage(v,'playing');
  if(document.hidden||!visible)pauseVoyage('hidden');else invalidate();
  return true;
 }
 function endVoyage(arrived,reason){
  const v=voyage;if(!v)return false;
  voyage=null;control.enabled=true;camera.fov=v.baseFov;camera.updateProjectionMatrix();pointer=null;canvas.style.cursor='grab';
  sel=arrived?v.destination:v.source;view=arrived?'body':v.originalView;prep();
  if(arrived&&current[v.source]&&v.source!==sel)loadBody(v.source);
  prefetchView();pose(arrived?v.to:v.from);invalidate();
  emitVoyage(v,arrived?'arrived':'cancelled',reason);return true;
 }
 function cancelVoyage(reason='user'){return endVoyage(false,reason);}
 function finishVoyage(reason='user'){return endVoyage(true,reason);}
 function pauseVoyage(reason='user'){
  if(!voyage||voyage.phase!=='playing')return false;
  voyage.phase='paused';voyage.last=null;voyage.rejoin=null;canvas.style.cursor='grab';emitVoyage(voyage,'paused',reason);invalidate();return true;
 }
 function resumeVoyage(){
  if(!voyage||voyage.phase!=='paused'||!visible||document.hidden)return false;
  if(matchMedia('(prefers-reduced-motion: reduce)').matches||paused)return finishVoyage('reduced');
  const v=voyage;
  v.rejoin={offset:courseRotation(v,v.elapsed/v.duration,new T.Quaternion()).invert().multiply(camera.quaternion),fov:camera.fov,at:v.elapsed};v.phase='playing';v.last=performance.now();
  emitVoyage(v,'playing');invalidate();return true;
 }
 function voyageFrame(now){
  const v=voyage;if(!v||v.phase!=='playing')return;
  // No catch-up cuts after throttling or a suspended tab. This clock measures
  // *shown* time, not flight time and certainly not ephemeris time.
  const dt=Math.max(0,Math.min(100,now-(v.last??now)));v.last=now;v.elapsed=Math.min(v.duration,v.elapsed+dt);
  const u=v.elapsed/v.duration;if(u>=1){finishVoyage('complete');return;}
  camera.position.fromArray(v.route.sample(u));
  courseRotation(v,u,camera.quaternion);
  if(v.rejoin){
   const ratio=clamp((v.elapsed-v.rejoin.at)/Math.max(1,Math.min(720,v.duration-v.rejoin.at)),0,1);
   camera.quaternion.multiply(opticsQuat.copy(v.rejoin.offset).slerp(neutral,ease(ratio)));
   camera.fov=lerp(v.rejoin.fov,v.baseFov,ease(ratio));if(ratio>=1)v.rejoin=null;
  }
  const distance=lerp(v.initialDistance,camera.position.distanceTo(v.to.focus),ease(clamp(u/.32,0,1)));
  control.target.copy(camera.position).addScaledVector(opticsForward.set(0,0,-1).applyQuaternion(camera.quaternion),Math.max(.00005,distance));
  if(now-v.lastReport>=140){v.lastReport=now;emitVoyage(v,'playing');}
 }
 // Stationary, horizon-level inspection: rotate the viewing ray, never translate
 // the observer around a faraway target. A resumed flight gently reacquires its subject.
 function lookAround(yaw,pitch){
  if(voyage?.phase!=='paused')return;
  const dir=control.target.clone().sub(camera.position),distance=dir.length(),sph=new T.Spherical().setFromVector3(dir);
  sph.theta+=yaw;sph.phi=clamp(sph.phi+pitch,.012,Math.PI-.012);
  control.target.copy(camera.position).add(dir.setFromSpherical(sph).setLength(distance));camera.lookAt(control.target);invalidate();
 }
 listen(reducedQuery,'change',e=>{if(e.matches){cancelRide();if(flight?.zoom)stop(true);}if(!lost&&e.matches&&voyage)pauseVoyage('reduced');invalidate();});
 function travel(dest,instant=false){cancelRide();
  flight=null;
  if(instant||matchMedia('(prefers-reduced-motion: reduce)').matches||paused){pose(dest);invalidate();return;}
  const focus=control.target.clone(),pos=camera.position.clone(),span=focus.distanceTo(dest.focus),startDist=pos.distanceTo(focus),endDist=dest.pos.distanceTo(dest.focus);
  const a=pos.clone().sub(focus).normalize(),b=dest.pos.clone().sub(dest.focus).normalize(),q=new T.Quaternion().setFromUnitVectors(a,b);
  const whole=Math.max(1e-8,span/Math.max(1e-7,Math.min(startDist,endDist)));
  flight={dest,focus,span,a,q,startDist,endDist,start:performance.now(),path:view==='body'&&sel==='moon'?'lunar':view==='system'?'depart':'normal',duration:clamp(1500+Math.log1p(whole)*260,1650,4900)};
  invalidate();
 }
 function stop(silent=false){cancelRide();if(voyage){if(silent)cancelVoyage('navigation');else pauseVoyage();return;}if(flight){flight=null;bounds();if(!silent)notify('Перелёт остановлен. Камерой можно управлять вручную.');}invalidate();}
 function fly(now){
  if(!flight||paused)return;
  const f=flight,raw=clamp((now-f.start)/f.duration,0,1),t=f.path==='lunar'?ease(clamp((raw-.115)/.885,0,1)):ease(raw);f.progress=raw;
  if(f.zoom){
   camera.position.copy(control.target).addScaledVector(f.axis,Math.exp(lerp(f.from,f.to,ease(raw))));
   control.update();if(raw>=1)flight=null;return;
  }
  if(f.ride){f.ride.at(raw);if(raw>=1)cancelRide();return;}
  if(raw>=1){flight=null;pose(f.dest);return;}
  const dir=f.a.clone().applyQuaternion(new T.Quaternion().identity().slerp(f.q,t));
  const dist=Math.exp(lerp(Math.log(f.startDist),Math.log(f.endDist),t));
  const mid=Math.sin(Math.PI*t),focus=f.focus.clone().lerp(f.dest.focus,t);
  const departure=f.path==='lunar'?Math.sin(Math.PI*raw)**2*(Math.min(f.span,Math.max(f.startDist,f.endDist)*12)*.28):0;
  const pos=focus.clone().addScaledVector(dir,dist+departure+mid*mid*f.span*.20);pos.y+=mid*mid*f.span*.23;
  // Sweep-safe camera: never place the viewer inside a surface.
  for(const {p,r} of Object.values(positions)){const v=pos.clone().sub(p);if(v.length()<r*1.07)pos.copy(p).addScaledVector(v.normalize(),r*1.07);}
  control.target.copy(focus);camera.position.copy(pos);camera.lookAt(focus);
 }
 let dirty22=true;
 function invalidate(){dirty22=true;schedule22();}
 function schedule22(){if(!raf&&!document.hidden&&visible&&!lost)raf=requestAnimationFrame(draw);}
 function projected(p){const v=p.clone().project(camera);return {x:(.5+v.x*.5)*ink.clientWidth,y:(.5-v.y*.5)*ink.clientHeight,z:v.z};}
 let overlayRects=[],overlayStamp=-Infinity;
 function blockedLabel(x,y,width){
  const now=performance.now();
  if(now-overlayStamp>160){
   overlayStamp=now;overlayRects=[];
   const base=canvas.getBoundingClientRect?.();
   if(base&&document.querySelectorAll)for(const el of document.querySelectorAll('[data-scene-occluder],#hero,.scale-control,.view-controls,.mode-tag,.stage-status')){
    if(el.hidden||el.closest?.('[hidden]')||el.classList?.contains('is-hidden')||!el.getBoundingClientRect)continue;
    const rect=el.getBoundingClientRect();if(!rect.width||!rect.height)continue;
    const style=typeof getComputedStyle==='function'?getComputedStyle(el):null;
    if(style&&(style.visibility==='hidden'||style.display==='none'))continue;
    const a=rect.left-base.left-8,b=rect.top-base.top-8,c=rect.right-base.left+8,d=rect.bottom-base.top+8;
    if(c>0&&d>0&&a<base.width&&b<base.height)overlayRects.push({a,b,c,d});
   }
  }
  return overlayRects.some(r=>x<r.c&&x+width>r.a&&y-11<r.d&&y+11>r.b);
 }
 function annotate(){
  const matte=matteHud(),w=ink.clientWidth,h=ink.clientHeight,c=inkcx;c.clearRect(0,0,w,h);labels=[];
  if(!labelsVisible)return;
  if(view==='body'){
   const aspect=Math.max(.16,camera.aspect||1),axes=viewAxes(camera.position,control.target),bodyDist=camera.position.distanceTo(positions[sel].p);
   const proj=projected(positions[sel].p),radius=h*positions[sel].r/(Math.max(.00001,bodyDist)*2*Math.tan(camera.fov*rad/2));
   const candidates=[],outside=[];
   for(const id of data.keys()){if(id===sel)continue;
    const q=sight(id,camera.position,axes,aspect);if(q.hidden)continue;
    const x=(.5+q.x*.5)*w,y=(.5-q.y*.5)*h;
    if(q.z>0&&q.len>bodyDist*.88&&x>=12&&x<=w-12&&y>=22&&y<=h-22&&Math.hypot(x-proj.x,y-proj.y)>radius*.90){
     candidates.push({...q,x,y});
    }else if(q.z>0&&!q.hidden&&(Math.abs(q.x)>1||Math.abs(q.y)>1)){
     outside.push(q);
    }
   }
   c.font='500 12px system-ui, sans-serif';c.textBaseline='middle';
   const avoid=(x,y,width=0)=>blockedLabel(x,y,width);
   const overlap=(x,y,width)=>labels.some(l=>x<l.x+l.w+5&&x+width+5>l.x&&Math.abs(y-l.y)<22);
   candidates.sort((a,b)=>a.len-b.len);
   for(const v of candidates){
    const text=data.get(v.id).name,tw=c.measureText(text).width+14;
    let pick=null;
    for(const dy of [-10,12,-27,28,44,-44]){for(const dx of [11,-tw-11]){
     const x=clamp(v.x+dx,4,w-tw-4),y=clamp(v.y+dy,15,h-15);
     if(!avoid(x,y,tw)&&!overlap(x,y,tw)&&Math.hypot(x+tw/2-proj.x,y-proj.y)>=radius*.95){pick={x,y};break;}
    }if(pick)break;}
    if(!pick)continue;const {x,y}=pick;
    const radiusPx=h*v.r/(Math.max(.00001,v.len)*2*Math.tan(camera.fov*rad/2));
    c.strokeStyle='#7fa2bc';c.lineWidth=.85;c.beginPath();c.moveTo(v.x,v.y);c.lineTo(x,y);c.stroke();
    if(radiusPx<3||!current[v.id]){c.beginPath();c.arc(v.x,v.y,3,0,Math.PI*2);c.stroke();}
    c.fillStyle=matte?'rgba(12,12,12,.90)':'rgba(6,13,23,.84)';c.fillRect(x,y-9,tw,18);c.fillStyle='#d5e0ed';c.fillText(text,x+7,y);
    labels.push({id:v.id,x,y,w:tw,px:v.x,py:v.y});
   }
   // Offscreen markers indicate a direction, not a fictional disk projected
   // inside the scene. Restrict to two nearest angles and clear of UI/planet.
   outside.sort((a,b)=>Math.hypot(a.x,a.y)-Math.hypot(b.x,b.y));
   let offCount=0;
   for(const v of outside){if(offCount>=2)break;const mult=.84/Math.max(Math.abs(v.x),Math.abs(v.y)),px=(.5+v.x*mult*.5)*w,py=(.5-v.y*mult*.5)*h;
    const text=data.get(v.id).name+' · за кадром',tw=c.measureText(text).width+16,y=clamp(py,18,h-20),x=clamp(px-tw/2,4,Math.max(4,w-tw-(y>h*.25&&y<h*.80?78:7)));
    if(avoid(x,y,tw)||overlap(x,y,tw)||Math.hypot(x+tw/2-proj.x,y-proj.y)<radius*1.02)continue;
    c.strokeStyle='#526c82';c.setLineDash([2,3]);c.beginPath();c.moveTo(clamp(px,x,x+tw),y+9);c.lineTo(px,py+10);c.stroke();c.setLineDash([]);
    c.fillStyle=matte?'rgba(12,12,12,.88)':'rgba(6,13,23,.82)';c.fillRect(x,y-9,tw,18);c.fillStyle='#9db5ca';c.fillText(text,x+8,y);
    labels.push({id:v.id,x,y,w:tw,px,py:py+10,offscreen:true});offCount++;
   }
   canvas.dataset.horizon=candidates.map(v=>v.id).join(',');canvas.dataset.horizonLabels=labels.map(l=>l.id).join(',');canvas.dataset.horizonHits=JSON.stringify(labels);
   return;
  }
  delete canvas.dataset.horizon;delete canvas.dataset.horizonLabels;delete canvas.dataset.horizonHits;
  if(flight&&flight.path==='depart'&&(flight.progress||0)<.24)return;
  const ids=view==='pair'?['earth','moon']:voyage?['sun',...planets,'moon']:['sun',...planets];
  const rows=[];c.font='500 12px system-ui, sans-serif';c.textBaseline='middle';
  for(const id of ids){const {p,r}=positions[id],v=projected(p);if(v.z< -1||v.z>1||v.x<0||v.x>w||v.y<0||v.y>h)continue;
   const radiusPx=h*r/(Math.max(.00001,camera.position.distanceTo(p))*2*Math.tan(camera.fov*rad/2));
   rows.push({...v,id,name:data.get(id).name,radiusPx});
  }
  rows.sort((a,b)=>(b.id===sel)-(a.id===sel)||a.y-b.y);
  for(const v of rows){const wid=c.measureText(v.name).width+14;
   let lx=clamp(v.x+Math.max(10,Math.min(28,v.radiusPx+3)),3,Math.max(3,w-wid-3)),ly=clamp(v.y-11,13,h-13);
   let best=Infinity,chosen={x:lx,y:ly};
   for(const side of [1,-1])for(let n=0;n<16;n++){const x=clamp(side===1?lx:v.x-wid-12,3,Math.max(3,w-wid-3)),y=clamp(ly+(n===0?0:Math.ceil(n/2)*18*(n%2?1:-1)),12,h-12);
    const collisions=labels.filter(l=>x<l.x+l.w+3&&x+wid+3>l.x&&Math.abs(y-l.y)<19).length;
    const cost=(collisions+(blockedLabel(x,y,wid)?2:0))*999+Math.abs(y-ly)+(side===-1?7:0);if(cost<best){best=cost;chosen={x,y};}if(best===0)break;}
   if(best>=999&&v.id!==sel)continue;lx=chosen.x;ly=chosen.y;labels.push({x:lx,y:ly,w:wid,id:v.id,px:v.x,py:v.y});
   c.strokeStyle=v.id===sel?'#8cdfff':'#70839c';c.lineWidth=.8;c.beginPath();c.moveTo(v.x,v.y);c.lineTo(clamp(v.x,lx,lx+wid),ly);c.stroke();
   if(v.radiusPx<3){c.beginPath();c.arc(v.x,v.y,3,0,2*Math.PI);c.stroke();}
   c.fillStyle=matte?'rgba(12,12,12,.92)':'rgba(6,13,23,.88)';c.fillRect(lx,ly-8,wid,16);c.fillStyle=v.id===sel?'#bfeeff':'#d5e0ed';c.fillText(v.name,lx+7,ly+.3);
  }
 }
 function draw(now){
  raf=0;if(!visible||document.hidden||lost)return;
  // Only idle weather uses the capped frame rate. Input and camera motion are immediate.
  const weatherOnly=!dirty22&&!flight&&!voyage&&previous22!==null;
  if(weatherOnly&&now-previous22<32){schedule22();return;}
  dirty22=false;
  if(voyage)voyageFrame(now);else fly(now);const far=positions.neptune.p.length(),dist=camera.position.distanceTo(control.target);
  const clearance=voyage?Math.min(...Object.values(positions).map(({p,r})=>camera.position.distanceTo(p)-r)):Infinity;
  camera.near=Math.max(.00005,Math.min(dist*.0005,clearance*.02));camera.far=Math.max(far*4,camera.position.length()+far*2);camera.updateProjectionMatrix();camera.updateMatrixWorld();
  if(sky){sky.position.copy(camera.position);sky.scale.setScalar(camera.far*.77);
   tintSky(sky,lights.stars/100*meterSky(exposure,camera.position,camera.matrixWorld.elements,camera.aspect,Math.tan(camera.fov*rad/2),positions,current));}
  bounce.intensity=view==='system'?.32:view==='body'&&sel==='moon'?.012:.12;
  const detailed=quality!=='low'&&!(quality==='auto'&&lodBudget==='low')&&view==='body';
  const moving22=detailed&&lights.animate&&!(sel==='venus'&&lights.radar)&&!reducedQuery.matches&&!paused&&!flight&&surfaces[sel]&&
   (['venus','sun','jupiter','saturn','uranus','neptune'].includes(sel)||sel==='earth'||sel==='mars'&&lights.dust);
  if(moving22&&previous22!==null)phase22+=clamp((now-previous22)*.001,0,.1);
  previous22=moving22?now:null;
  if(lights.mode==='science')bounce.intensity=.001;
  updateSolar22(groups.sun,surfaces.sun,camera,detailed&&sel==='sun',moving22,now,lights.magnetic);
  updateEarth22(surfaces.earth,cloudNodes.earth,positions.earth.p,camera,detailed&&sel==='earth',epochDay,airNodes.earth,phase22);
  if(rideBtn)rideBtn.hidden=sel!=='saturn'||view!=='body'||!!flight||!current.saturn||reducedQuery.matches;
  const venus=surfaces.venus?.material.userData.light22;
  if(lights.radar&&sel==='venus'&&venus&&!venus.radar22.value&&!venus.radar22.pending){
   venus.radar22.pending=true;
   texture('./layers/magellan.jpg',false).then(t=>{venus.radar22.value=t;invalidate()});
  }
  if(!weatherOnly)updateSkyGrid22(scene,camera,lights.grid,lights.names,lights.marks/100,canvas.clientHeight);
  const lunar=surfaces.moon?.material.userData.light22;
  if(lunar){
   lunar.relief22.value=detailed&&sel==='moon'&&texIntent.moon>=1&&!!lunar.horizon22.value;
   if(lunar.relief22.value){
    const dir=lunar.sunLocal22.value.isVector3?lunar.sunLocal22.value:(lunar.sunLocal22.value=V());
    surfaces.moon.worldToLocal(dir.set(0,0,0)).normalize();
   }
  }
  updateLight22(surfaces,lights,epoch,phase22);
  if(moving22)schedule22();

  for(const [id,orb] of Object.entries(orbits)){const fade=flight&&flight.path==='depart'?clamp(((flight.progress||0)-.36)/.53,0,1):1;
   orb.traverse(o=>{if(o.material){o.material.opacity=(id===sel?.87:.50)*fade;o.material.color.setHex(id===sel?0x8cdfff:0x52667c);}});}
  const useShadow=view==='body'&&sel==='saturn'&&quality!=='low'&&!(quality==='auto'&&lodBudget==='low');
  light.intensity=useShadow?0:2.55;key.intensity=useShadow?2.55:0;key.castShadow=useShadow;
  if(useShadow){const r=positions.saturn.r,ctr=positions.saturn.p;key.position.copy(ctr).addScaledVector(ctr.clone().negate().normalize(),8*r);key.target.position.copy(ctr);const cam=key.shadow.camera;cam.left=cam.bottom=-2.6*r;cam.right=cam.top=2.6*r;cam.near=r*3;cam.far=r*13;cam.updateProjectionMatrix();key.shadow.bias=-.0002;key.shadow.normalBias=r*.001;
   const side=quality==='ultra'?2048:1024;if(key.shadow.mapSize.x!==side){key.shadow.mapSize.set(side,side);key.shadow.map?.dispose();key.shadow.map=null;}renderer.shadowMap.type=T.PCFShadowMap;renderer.shadowMap.enabled=true;}
  else if(renderer.shadowMap)renderer.shadowMap.enabled=false;
  if(view==='body'&&canvas.dataset.firstFrame&&current[sel]&&!flight&&!failed&&(quality==='auto'||quality==='high')){
   // Exact projected diameter of a centred sphere in drawing-buffer pixels
   // (not CSS pixels or camera distance in a particular unit system).
   const r=positions[sel].r,d=Math.max(r*1.001,camera.position.distanceTo(positions[sel].p));
   const disk=h*frameDpr*r/(Math.sqrt((d-r)*(d+r))*Math.tan(camera.fov*rad/2));
   const close=d<r*(sel==='saturn'?8.1:3.85),adequate=quality==='high'||lodBudget!=='low';
   const mid=sel==='earth'||sel==='moon';
   const desired=mid?(disk>730?1:disk>350?.5:0):disk>(baseWidths[sel]||512)*.40?1:0;
   if((adequate||close)&&desired>(texIntent[sel]||0))surfaceMap(sel,desired);
   // Never download a dense model for a thumbnail or while flying past.
   // Both conditions prevent an unzoomed high-DPI phone requesting every LOD.
   if(adequate&&close&&disk>540&&loadedTier[sel]===0&&!inflight[sel+'-ultra'])loadBody(sel,1,Math.max(desired,texIntent[sel]||0));
  }
  if(quality==='auto'&&(flight||voyage?.phase==='playing')){if(prevTime>0){const dt=now-prevTime;if(dt>0&&dt<280){recent.push(dt);if(recent.length>26)recent.shift();}}
   if(recent.length>=20&&now-lastCheck>1150){const cost=[...recent].sort((a,b)=>a-b)[Math.floor(recent.length*.75)];
    const next=cost>36?Math.max(.8,autoDpr-.3):cost<21?Math.min(2.2,autoDpr+.15):autoDpr;
    lodBudget=cost>48?'low':'normal';if(next!==autoDpr){autoDpr=next;resize(false);}lastCheck=now;canvas.dataset.frameP75=cost.toFixed(1);}
   prevTime=now;
  }else prevTime=0;
  const selectedMap=surfaces[sel]?.material?.map;
  if(selectedMap){const values={textureOwner:sel,textureWidth:String(selectedMap.image?.width||0),geometryTier:loadedTier[sel]===1?'detail':'base',anisotropy:String(selectedMap.anisotropy||1),renderScale:frameDpr.toFixed(2)};
   for(const [k,v] of Object.entries(values))if(canvas.dataset[k]!==v)canvas.dataset[k]=v;}
  renderer.render(scene,camera);if(!weatherOnly){annotate();loadHorizon();}
  if(!canvas.dataset.firstFrame&&current[sel]){canvas.dataset.firstFrame=String(performance.now());invalidate();}if(flight&&!paused||voyage?.phase==='playing')invalidate();
 }
 let w=0,h=0,frameDpr=1;
 function resize(first=false){const nw=canvas.clientWidth,nh=canvas.clientHeight;if(!nw||!nh)return;
  w=nw;h=nh;const dpr=window.devicePixelRatio||1;
  // Modest supersampling also benefits DPR=1 desktops in explicit detail
  // modes. Bound the total buffer area on 4K screens instead of forcing 2x.
  const goal=quality==='low'?Math.min(dpr,1):quality==='ultra'?Math.min(2.5,Math.max(dpr,1.5)):quality==='high'?Math.min(2,Math.max(dpr,1.2)):Math.min(dpr,autoDpr);
  const px=frameDpr=Math.min(goal,Math.sqrt((quality==='ultra'?11000000:quality==='low'?2400000:7500000)/(w*h)));
  renderer.setPixelRatio(px);renderer.setSize(w,h,false);align(ink,canvas,w,h);ink.width=Math.round(w*px);ink.height=Math.round(h*px);inkcx.setTransform(px,0,0,px,0,0);
  camera.aspect=w/h;camera.updateProjectionMatrix();
  if(!voyage&&(first||!lastAspect||Math.abs(lastAspect-camera.aspect)>.12)){if(!first)stop(true);pose(framing(!first));}
  lastAspect=camera.aspect;overlayStamp=-Infinity;if(skyKey)refreshCatalog();invalidate();
 }
 listen(control,'change',invalidate);listen(control,'start',()=>{if(!voyage)stop();});
 let pointer=null;
 listen(canvas,'pointerdown',e=>{if(lost||voyage&&pointer)return;
  pointer={x:e.clientX,y:e.clientY,id:e.pointerId};
  if(voyage){if(voyage.phase==='playing')pauseVoyage();pointer.lastX=e.clientX;pointer.lastY=e.clientY;canvas.setPointerCapture?.(e.pointerId);canvas.style.cursor='grabbing';}
 });
 listen(canvas,'pointercancel',()=>{pointer=null;if(voyage)canvas.style.cursor='grab';});
 listen(canvas,'wheel',e=>{if(!lost&&voyage&&e.deltaY){e.preventDefault();zoom(-e.deltaY);}}, {passive:false});
 listen(canvas,'pointermove',e=>{if(lost)return;
  if(voyage){if(pointer&&e.pointerId===pointer.id){
   const f=Math.PI/Math.max(180,canvas.clientHeight),dx=e.clientX-pointer.lastX,dy=e.clientY-pointer.lastY;
   lookAround(dx*f,-dy*f);pointer.lastX=e.clientX;pointer.lastY=e.clientY;
  }return;}if(pointer)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;canvas.style.cursor=labels.some(l=>(x>=l.x&&x<=l.x+l.w&&Math.abs(y-l.y)<11)||Math.hypot(x-l.px,y-l.py)<8)?'pointer':'grab';});
 listen(canvas,'pointerup',e=>{if(voyage){if(pointer&&pointer.id===e.pointerId){pointer=null;canvas.style.cursor='grab';}return;}
  if(lost||!pointer||e.pointerId!==pointer.id||Math.hypot(e.clientX-pointer.x,e.clientY-pointer.y)>6){pointer=null;return;}pointer=null;
  const rc=canvas.getBoundingClientRect(),x=e.clientX-rc.left,y=e.clientY-rc.top;
  for(const l of labels){if((x>=l.x&&x<=l.x+l.w&&Math.abs(y-l.y)<10)||Math.hypot(x-l.px,y-l.py)<8){onSelect(l.id);return;}}
  const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(x/rc.width*2-1,1-y/rc.height*2),camera);
  const hits=ray.intersectObjects(Object.values(surfaces),false);if(hits.length)onSelect(hits[0].object.userData.id);
 });
 listen(canvas,'keydown',e=>{if(lost||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();
  if(voyage){if(voyage.phase==='playing')pauseVoyage();lookAround(e.key==='ArrowRight'?-.115:e.key==='ArrowLeft'?.115:0,e.key==='ArrowDown'?.115:e.key==='ArrowUp'?-.115:0);return;}stop(true);
  const off=camera.position.clone().sub(control.target),sph=new T.Spherical().setFromVector3(off);
  sph.theta+=e.key==='ArrowRight'?.10:e.key==='ArrowLeft'?-.10:0;sph.phi+=e.key==='ArrowDown'?.10:e.key==='ArrowUp'?-.10:0;sph.makeSafe();
  camera.position.copy(control.target).add(off.setFromSpherical(sph));control.update();invalidate();});
 function select(id){if(!data.has(id))return;if(voyage)cancelVoyage('navigation');const prev=sel;sel=id;view='body';if(prev!==id&&surfaces[prev])loadBody(prev);prep();prefetchView();travel(framing(false));if(current[id]){backdrop.style.display='none';notify('3D · вращайте; нажмите на далёкую планету');}}
 function system(){if(voyage)cancelVoyage('navigation');view='system';if(surfaces[sel])loadBody(sel);backdrop.style.display='none';prep();prefetchView();travel(framing(false));}
 function pair(){if(voyage)cancelVoyage('navigation');view='pair';if(surfaces[sel])loadBody(sel);backdrop.style.display='none';prep();prefetchView();travel(framing(false));}
 function setScale(s){if(s!=='real'&&s!=='overview'||scale===s)return;stop(true);scale=s;applyLayout();if(view==='body'&&['moon','earth'].includes(sel)){view='pair';prefetchView();}prep();travel(framing(true),true);}
 function setEpoch(first,second=null){
  const [values,date]=epochArgs(first,second);
  if(values==null?date!=null:!validEpoch(date,values))return false;
  if(voyage)cancelVoyage('date');
  const wasFlying=!!flight,oldFocus=control.target.clone(),offset=camera.position.clone().sub(oldFocus);
  const oldSeparation=positions.earth.p.distanceTo(positions.moon.p);
  stop(true);epoch=values??null;epochDay=date??null;
  applyLayout();prep();labels=[];overlayStamp=-Infinity;
  if(!epoch&&view!=='body')loadEnvironment(true);
  if(wasFlying){pose(framing(false));}
  else{
   const focus=view==='system'?V():view==='pair'?positions.earth.p.clone().lerp(positions.moon.p,.5):positions[sel].p.clone();
   // Follow the target at its new coordinates without a cross-system flight.
   // Preserve the observer's azimuth and zoom (or relative pair framing).
   if(view==='pair'&&oldSeparation>0)offset.multiplyScalar(positions.earth.p.distanceTo(positions.moon.p)/oldSeparation);
   const dest=focus.clone().add(offset);
   const overlaps=Object.values(positions).some(({p,r})=>dest.distanceTo(p)<r*1.08);
   if(overlaps)pose(framing(false));else pose({focus,pos:dest});
  }
  invalidate();return true;
 }
 function setQuality(q){if(!['low','auto','high','ultra'].includes(q))return;quality=q;if(skyKey)refreshCatalog();canvas.dataset.quality=q;for(const t of samples)filter(t);bounds();if(view==='body'){if(q==='auto'&&texIntent[sel]===2)surfaceMap(sel,1);loadFor(sel);}resize();}
 function zoom(d){cancelRide();if(voyage){pauseVoyage();
   // An optical zoom only; a paused observer stays at the same 3D point.
   camera.fov=clamp(camera.fov*Math.pow(.84,Math.sign(d)),18,62);camera.updateProjectionMatrix();invalidate();return;}
  const prior=flight?.zoom?Math.exp(flight.to):null;
  stop(true);const v=camera.position.clone().sub(control.target);
  const len=clamp((prior??v.length())*Math.pow(.77,Math.sign(d)),control.minDistance,control.maxDistance);
  if(!paused&&!reducedQuery.matches&&v.length()>0&&len>0){
   flight={zoom:true,start:performance.now(),duration:230,from:Math.log(v.length()),to:Math.log(len),axis:v.normalize()};
   invalidate();return;
  }
  camera.position.copy(control.target).addScaledVector(v.normalize(),len);control.update();invalidate();}
 function syncFlightClock(){
  if(!flight)return;
  const now=performance.now();
  if(paused||document.hidden||!visible)flight.tPause??=now;
  else if(flight.tPause!=null){flight.start+=now-flight.tPause;flight.tPause=null;}
 }
 function setPaused(b){paused=!!b;if(paused&&voyage)pauseVoyage('motion');syncFlightClock();invalidate();}
 listen(window,'keydown',e=>{if(!lost&&e.key==='Escape')stop();});
 // The planet and sky are unchanged: repaint just the 2D annotations when idle.
 const hudWatch=watchHudTheme(()=>{if(!lost&&visible&&!document.hidden)annotate();});
 const obs=new ResizeObserver(()=>resize());obs.observe(canvas);
 const intersect=new IntersectionObserver(es=>{visible=es[0].isIntersecting;if(!visible&&voyage)pauseVoyage('hidden');syncFlightClock();invalidate();});intersect.observe(canvas);
 listen(document,'visibilitychange',()=>{if(document.hidden&&voyage)pauseVoyage('hidden');syncFlightClock();invalidate();});
 listen(canvas,'webglcontextlost',e=>{
  e.preventDefault();if(lost)return;lost=true;skyOp++;
  // Freeze the old route without firing navigation or starting new GL requests. A
  // callback may immediately start another leg: hand off the public API first.
  cancelRide();const interrupted=voyage;if(interrupted){view=interrupted.originalView;sel=interrupted.source;}voyage=null;flight=null;
  if(raf){globalThis.cancelAnimationFrame?.(raf);raf=0;}
  for(const off of unlisten.splice(0))off();hudWatch?.disconnect();obs.disconnect();intersect.disconnect();control.dispose();
  if(sky){scene.remove(sky);releaseSky(sky);sky=null;}renderer.dispose?.();assets.clear();pending.clear();samples.clear();
  ink.remove();backdrop.remove();canvas.style.cursor='';canvas.style.touchAction='';
  active.api=fallback(canvas,onSelect,onStatus,{selected:sel,view,scale,quality,labelsVisible,epoch,epochDay,exposure,paused,visible});
  onStatus('2D · 3D-контекст потерян; выбор и масштаб сохранены.');
  if(interrupted)emitVoyage(interrupted,'cancelled','context');
 });
 canvas.dataset.renderer='webgl';canvas.dataset.exposure=exposure;canvas.dataset.quality=quality;canvas.dataset.msaa=String(renderer.getContext?.().getContextAttributes?.()?.antialias??true);canvas.style.touchAction='none';applyLayout();prep();resize(true);notify('Загрузка моделей Blender…');loadBody('earth').then(ok=>{if(ok&&!lost)loadEnvironment();});invalidate();
 active.api={startVoyage,pauseVoyage,resumeVoyage,cancelVoyage,finishVoyage,select,system,pair,setEpoch,setScale,setExposure,setQuality,stop,reset:()=>select('earth'),zoom,setPaused,retry,setLabelsVisible};
 return forwardScene(active);
}
// Wrappers retain only the *active* backend, not every function from the orphaned GL scene.
function forwardScene(active){return Object.fromEntries(Object.keys(active.api).map(k=>[k,(...args)=>active.api[k](...args)]));}
function fallback(canvas,onSelect,onStatus,state={}){
 delete canvas.dataset.skySource;delete canvas.dataset.skyWidth;delete canvas.dataset.skyDetail;delete canvas.dataset.textureOwner;delete canvas.dataset.textureWidth;delete canvas.dataset.geometryTier;delete canvas.dataset.anisotropy;delete canvas.dataset.renderScale;delete canvas.dataset.msaa;const cv=overlay(canvas,'orbita-poster'),ctx=cv.getContext('2d');let {selected='earth',view='body',scale='overview',quality='auto',labelsVisible=true,paused=false,visible=true}=state,zoomK=1,boxes=[];
 let {epoch=null,epochDay=null,exposure='atlas'}=state,skyImage=null,skyKey='',skyOp=0,pairZoom=1,mapZoom=1,voyage=null;
 function setExposure(p){if(validExposure(p)&&p!==exposure){exposure=p;draw();}}
 const coords=(id,mode)=>coordAt(id,mode,epoch);
 function setEpoch(first,second=null){const [v,d]=epochArgs(first,second);if(v==null?d!=null:!validEpoch(d,v))return false;cancelVoyage('date');epoch=v??null;epochDay=d??null;draw();return true;}
 const pending=new Map(),cache=new Map(),placeholders=new Map();
 function image(id){
  if(cache.has(id)||pending.has(id))return;const im=new Image();pending.set(id,im);
  im.onload=()=>{ // Posters share Blender's dark studio backdrop. Make it transparent once,
   // retaining an opaque night hemisphere and all bright ring pixels.
   const matte=document.createElement('canvas'),sw=matte.width=im.naturalWidth,sh=matte.height=im.naturalHeight,c=matte.getContext('2d',{willReadFrequently:true});c.drawImage(im,0,0);
   const img=c.getImageData(0,0,sw,sh),d=img.data,bg=[d[0],d[1],d[2]],bodyR=id==='saturn'?.165:.427;
   for(let y=0;y<sh;y++)for(let x=0;x<sw;x++){const i=4*(y*sw+x),rad=Math.hypot((x+.5)/sw-.5,(y+.5)/sh-.5);
    const inside=clamp((bodyR-rad)*Math.min(sw,sh),0,1);
    const diff=Math.max(Math.abs(d[i]-bg[0]),Math.abs(d[i+1]-bg[1]),Math.abs(d[i+2]-bg[2]));
    d[i+3]=255*Math.max(inside,clamp((diff-5)/10,0,1));}
   c.putImageData(img,0,0);cache.set(id,matte);
   // Only the processed portrait is needed now. The decoder source and its
   // temporary shaded-disk placeholder need not remain reachable across a tour.
   pending.delete(id);placeholders.delete(id);im.onload=im.onerror=null;draw();};im.onerror=()=>{pending.delete(id);im.onload=im.onerror=null;onStatus('2D · Не удалось загрузить портрет. Нажмите «Повторить».');};im.src='./assets/'+id+'-poster.jpg';
 }
 function disk(id){
  if(cache.has(id))return cache.get(id);if(placeholders.has(id))return placeholders.get(id);const cv=document.createElement('canvas');cv.width=cv.height=384;const c=cv.getContext('2d');const out=c.createImageData(384,384);
  const a=new T.Color(data.get(id).color).convertLinearToSRGB(),base=[a.r,a.g,a.b].map(n=>255*n);
  for(let y=0;y<384;y++)for(let x=0;x<384;x++){const i=(y*384+x)*4,nx=(x-191.5)/192,ny=(191.5-y)/192,sq=nx*nx+ny*ny;if(sq>1)continue;
   const nz=Math.sqrt(1-sq);
   const light=id==='sun'?1:Math.sqrt(.025+1.12*Math.max(0,-nx*.79+ny*.15+nz*.594));
   for(let j=0;j<3;j++)out.data[i+j]=base[j]*light;
   out.data[i+3]=255*Math.min(1,(1-Math.sqrt(sq))*192+.2);
  }c.putImageData(out,0,0);placeholders.set(id,cv);return cv;
 }
 function draw(){
  const matte=matteHud(),w=canvas.clientWidth,h=canvas.clientHeight;if(!w||!h)return;const dpr=Math.min(devicePixelRatio||1,quality==='low'?1:quality==='ultra'?2.5:2,Math.sqrt((quality==='ultra'?11000000:quality==='low'?2400000:7500000)/(w*h)));
  const pw=Math.max(1,Math.round(w*dpr)),ph=Math.max(1,Math.round(h*dpr)),narrow=w<=720,opts={flat:true,narrow,quality,width:pw,height:ph};
  const key=skyPath(Infinity,narrow,opts);if(key!==skyKey){
   skyKey=key;const op=++skyOp;loadSkyImage(Infinity,opts).then(img=>{
    if(op!==skyOp||!img)return;skyImage=img;const info=skyInfo(img);
    canvas.dataset.skyWidth=String(img.naturalWidth||img.width);canvas.dataset.skySource=info.kind;canvas.dataset.skyDetail=info.detail;draw();
   }).catch(()=>{/* Keep previous scientific field or the dark clear color. */});
  }
  align(cv,canvas,w,h);if(cv.width!==pw)cv.width=pw;if(cv.height!==ph)cv.height=ph;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.fillStyle='#060b14';ctx.fillRect(0,0,w,h);
  if(skyImage)drawFlatSky(ctx,skyImage,w,h);
  if(exposure==='solar'&&!voyage){
   const portraitRadius=Math.min(w,h)*clamp(.34*zoomK,.13,.44);
   const sunPixels=view==='system'?coords('sun',scale).r*mapZoom*Math.min(w*.415,h*.48)/coords('neptune',scale).p.length():0;
   const gain=flatSkyGain(exposure,view,selected,h,portraitRadius,(sunPixels>=.45?sunPixels:0));
   if(gain<1){ctx.fillStyle='rgba(0,0,0,'+(1-Math.pow(gain,1/2.2))+')';ctx.fillRect(0,0,w,h);}
  }
  canvas.dataset.exposure=exposure;
  boxes=[];ctx.font='12px system-ui';ctx.textBaseline='middle';
  if(voyage){drawVoyageMap(w,h);}
  else if(view==='body'){const r=Math.min(w,h)*clamp(.34*zoomK,.13,.44),x=w/2,y=h*.49;
   const img=cache.get(selected);ctx.globalCompositeOperation='source-over';const extent=img?r*1.16:r;ctx.drawImage(img||disk(selected),x-extent,y-extent,2*extent,2*extent);ctx.globalCompositeOperation='source-over';
   // Limited 2D mode: side inset is explicitly a top-down sketch, not a
   // substitute perspective rendering. Same coordinate table, clickable points.
   if(labelsVisible&&w>=520){const ox=14,oy=34,mw=158,mh=112,cx=ox+mw/2,cy=oy+mh*.59,k=42/coords('neptune',scale).p.length();
    ctx.fillStyle=matte?'rgba(12,12,12,.92)':'rgba(6,13,23,.88)';ctx.fillRect(ox,oy,mw,mh);ctx.strokeStyle=matte?'#414141':'#27394b';ctx.strokeRect(ox+.5,oy+.5,mw-1,mh-1);
    ctx.font='11px system-ui';ctx.fillStyle='#b9ccdf';ctx.fillText(epoch?'План · эклиптика J2000':'Дальний план · схема',ox+8,oy+11);
    if(!epoch)for(const id of planets){const d=coords(id,scale).p.length()*k;ctx.strokeStyle='#213246';ctx.beginPath();ctx.ellipse(cx,cy,d,d*.65,0,0,Math.PI*2);ctx.stroke();}
    for(const id of ['sun',...planets]){const p=coords(id,scale).p,lx=cx+p.x*k,ly=cy+p.z*k*(epoch?1:.65);ctx.fillStyle=hue(data.get(id));ctx.beginPath();ctx.arc(lx,ly,id===selected?4:2.4,0,Math.PI*2);ctx.fill();if(id===selected){ctx.strokeStyle='#8cdfff';ctx.beginPath();ctx.arc(lx,ly,6,0,Math.PI*2);ctx.stroke();}boxes.push({id,x:lx,y:ly});}
    ctx.font='12px system-ui';
   }

  }else if(view==='pair'){const e=coords('earth',scale),m=coords('moon',scale),d=m.p.clone().sub(e.p),sep=d.length();
   const dx=epoch?d.x:sep,dy=epoch?d.z:0;
   const xmin=Math.min(-e.r,dx-m.r),xmax=Math.max(e.r,dx+m.r),ymin=Math.min(-e.r,dy-m.r),ymax=Math.max(e.r,dy+m.r);
   const unit=pairZoom*Math.min(w*.77/(xmax-xmin),h*.67/(ymax-ymin)),cx=w/2-(xmin+xmax)*unit/2,cy=h*.47-(ymin+ymax)*unit/2;
   for(const [id,x,y,r] of [['earth',cx,cy,e.r],['moon',cx+dx*unit,cy+dy*unit,m.r]]){if(r*unit>=.45){ctx.save();ctx.beginPath();ctx.arc(x,y,r*unit,0,Math.PI*2);ctx.clip();ctx.fillStyle=hue(data.get(id));ctx.fill();ctx.restore();}ctx.strokeStyle='#9fb4ca';if(r*unit<3){ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.stroke();}
    ctx.fillStyle='#dbe6ef';ctx.textAlign='center';const name=data.get(id).name,tw=ctx.measureText(name).width,tx=clamp(x,tw/2+2,w-tw/2-2),ly=clamp(y+r*unit+17,10,h-10);
    if(labelsVisible){ctx.fillText(name,tx,ly);boxes.push({id,x,y,lx:tx-tw/2,ly,tw});}else boxes.push({id,x,y});}
  }else{
   const max=coords('neptune',scale).p.length(),k=mapZoom*Math.min(w*.415,h*.48)/max,x0=w/2,y0=h/2-.025*h;
   if(!epoch)for(const id of planets){const r=coords(id,scale).p.length()*k;ctx.strokeStyle=id===selected?'#54859c':'#283948';ctx.lineWidth=1;ctx.beginPath();ctx.ellipse(x0,y0,r,r*.75,0,0,Math.PI*2);ctx.stroke();}
   const obj=['sun',...planets].map(id=>{const {p,r}=coords(id,scale);return {id,x:x0+p.x*k,y:y0+p.z*k*(epoch?1:.75),r:r*k};});ctx.textAlign='left';
   const existing=[];for(const {id,x,y,r} of obj.sort((a,b)=>a.y-b.y)){const text=data.get(id).name,tw=ctx.measureText(text).width;
    if(r>=.45){ctx.fillStyle=hue(data.get(id));ctx.beginPath();ctx.arc(x,y,r,0,7);ctx.fill();}
    if(r<3){ctx.strokeStyle='#8296ae';ctx.beginPath();ctx.arc(x,y,3,0,7);ctx.stroke();}
    // Outside the zoomed viewport an object may not leave a floating clickable label.
    if(x<0||x>w||y<0||y>h)continue;
    if(!labelsVisible){boxes.push({id,x,y});continue;}let lx=clamp(x+8,2,w-tw-3),ly=clamp(y-9,9,h-9);let n=0;while(existing.some(a=>Math.abs(a.y-ly)<16&&lx<a.x+a.w+3&&lx+tw>a.x-3)&&n<14){n++;ly=clamp(y+(n%2?1:-1)*Math.ceil(n/2)*16,9,h-9);}
    existing.push({x:lx,y:ly,w:tw});ctx.strokeStyle='#5e7086';ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(lx,ly);ctx.stroke();
    ctx.fillStyle=matte?'#101010':'#080e17';ctx.fillRect(lx,ly-8,tw+3,16);ctx.fillStyle=id===selected?'#8cdfff':'#d7e3ef';ctx.fillText(text,lx+1,ly);boxes.push({id,x,y,lx,ly,tw});}
  }
  ctx.textAlign='left';canvas.dataset.epoch=epochDay||'schematic';canvas.dataset.renderer='2d';canvas.dataset.view=voyage?'voyage':view;canvas.dataset.selected=selected;canvas.dataset.scale=scale;if(!canvas.dataset.firstFrame)canvas.dataset.firstFrame=String(performance.now());
 }
 function select(id){if(!data.has(id))return;cancelVoyage('selection');selected=id;view='body';zoomK=1;image(id);draw();}
 function setScale(s){if(!['overview','real'].includes(s)||scale===s)return;cancelVoyage('scale');scale=s;if(view==='body'&&['earth','moon'].includes(selected)){view='pair';image('moon');}draw();}
 function pair(){cancelVoyage('view');view='pair';image('moon');draw();}
 canvas.addEventListener('click',e=>{if(voyage)return;const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;// A visible label is an explicit choice; nearby marker circles can overlap in real scale.
  let box=null;for(let i=boxes.length-1;i>=0;i--){const b=boxes[i];if(x>=b.lx&&x<=b.lx+b.tw&&Math.abs(y-b.ly)<8){box=b;break;}}
  if(!box){let best=10;for(const b of boxes){const d=Math.hypot(x-b.x,y-b.y);if(d<best){box=b;best=d;}}}if(box)onSelect(box.id);});

 // Explicitly a flat map of simultaneous layout positions, not simulated spacecraft flight.
 function emitVoyage(v,phase,reason){canvas.dataset.voyage=phase;canvas.dataset.voyageProgress=String(Math.round(v.progress*100));v.onEvent({phase,progress:v.progress,source:v.source,destination:v.destination,...(reason?{reason}:{})});}
 function stopFrame(v){if(v.frame!==null){cancelAnimationFrame(v.frame);v.frame=null;}v.stamp=null;}
 function drawVoyageMap(w,h){
  const v=voyage,a=coords(v.source,scale).p,b=coords(v.destination,scale).p,delta=b.clone().sub(a);
  const useY=Math.hypot(delta.x,delta.z)<Math.abs(delta.y)*.25;
  const xy=p=>[p.x,useY?p.y:p.z];
  const [ax,ay]=xy(a),[bx,by]=xy(b),dx=bx-ax,dy=by-ay;
  const k=v.zoom*Math.min(w*.60/Math.max(1e-10,Math.abs(dx)),h*.48/Math.max(1e-10,Math.abs(dy)));
  const x0=w/2+v.panX,y0=h*.50+v.panY,project=p=>{const [x,y]=xy(p);return [x0+(x-(ax+bx)/2)*k,y0+(y-(ay+by)/2)*k];};
  const [x1,y1]=project(a),[x2,y2]=project(b),t=v.progress,fx=x1+(x2-x1)*t,fy=y1+(y2-y1)*t;
  ctx.save();
  // Faint bodies in the same projection, when visible, preserve local context.
  for(const body of bodies){if(body.id===v.source||body.id===v.destination)continue;const [x,y]=project(coords(body.id,scale).p);if(x<12||x>w-12||y<12||y>h-12)continue;if(Math.hypot(x-x1,y-y1)<24||Math.hypot(x-x2,y-y2)<24)continue;ctx.fillStyle=hue(body);ctx.globalAlpha=.55;ctx.beginPath();ctx.arc(x,y,3,0,Math.PI*2);ctx.fill();}
  ctx.globalAlpha=1;
  ctx.strokeStyle='#778ab1';ctx.lineWidth=2;ctx.setLineDash([4,7]);ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(x2,y2);ctx.stroke();ctx.setLineDash([]);
  ctx.strokeStyle='#b8d5ff';ctx.lineWidth=2.5;ctx.beginPath();ctx.moveTo(x1,y1);ctx.lineTo(fx,fy);ctx.stroke();
  for(const [id,x,y] of [[v.source,x1,y1],[v.destination,x2,y2]]){if(x<8||x>w-8||y<8||y>h-8)continue;ctx.fillStyle=matteHud()?'#161616':'#0b1628';ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#7591c1';ctx.lineWidth=1;ctx.beginPath();ctx.arc(x,y,15,0,Math.PI*2);ctx.stroke();ctx.fillStyle=hue(data.get(id));ctx.beginPath();ctx.arc(x,y,9,0,Math.PI*2);ctx.fill();if(labelsVisible){const name=data.get(id).name,tw=ctx.measureText(name).width;ctx.textAlign='center';ctx.fillStyle='#e7efff';ctx.fillText(name,clamp(x,tw/2+4,w-tw/2-4),clamp(y+27,15,h-12));}}
  if(fx>=-20&&fx<=w+20&&fy>=-20&&fy<=h+20){ctx.fillStyle='rgba(141,185,255,.25)';ctx.beginPath();ctx.arc(fx,fy,10,0,Math.PI*2);ctx.fill();ctx.fillStyle='#eef7ff';ctx.beginPath();ctx.arc(fx,fy,4,0,Math.PI*2);ctx.fill();}
  if(labelsVisible){ctx.textAlign='left';ctx.font='12px system-ui';ctx.fillStyle='#c2d0e9';ctx.fillText('2D · Схема пути, не траектория',16,22);}
  ctx.restore();
 }
 function tickVoyage(now){const v=voyage;if(!v||v.phase!=='playing')return;v.frame=null;v.stamp??=now;
  const dt=Math.max(0,Math.min(100,now-v.stamp));v.stamp=now;v.elapsed=Math.min(9000,v.elapsed+dt);v.progress=v.elapsed/9000;
  if(v.progress>=1){finishVoyage();return;}
  if(v.lastPaint===null||now-v.lastPaint>=30){v.lastPaint=now;draw();emitVoyage(v,'playing');}
  if(voyage===v&&v.phase==='playing')v.frame=requestAnimationFrame(tickVoyage);
 }
 function startVoyage(destination,onEvent=()=>{}){
  if(voyage||!data.has(destination)||destination===selected||typeof onEvent!=='function')return false;
  const v=voyage={source:selected,destination,onEvent,originView:view,elapsed:0,progress:0,phase:'playing',frame:null,stamp:null,lastPaint:null,zoom:1,panX:0,panY:0};
  draw();emitVoyage(v,'playing');
  if(paused||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches||typeof requestAnimationFrame!=='function'){finishVoyage('reduced');return true;}
  if(document.hidden||!visible){pauseVoyage('hidden');return true;}
  if(voyage===v&&v.phase==='playing')v.frame=requestAnimationFrame(tickVoyage);return true;
 }
 function pauseVoyage(reason='user'){const v=voyage;if(!v||v.phase!=='playing')return false;stopFrame(v);v.phase='paused';draw();emitVoyage(v,'paused',reason);return true;}
 function resumeVoyage(){const v=voyage;if(!v||v.phase!=='paused')return false;if(document.hidden||!visible)return false;if(paused||globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches)return finishVoyage('reduced');v.phase='playing';v.lastPaint=null;draw();emitVoyage(v,'playing');if(voyage===v&&v.phase==='playing')v.frame=requestAnimationFrame(tickVoyage);return true;}
 function cancelVoyage(reason='user'){const v=voyage;if(!v)return false;stopFrame(v);voyage=null;view=v.originView;draw();emitVoyage(v,'cancelled',reason);return true;}
 function finishVoyage(reason='complete'){const v=voyage;if(!v)return false;stopFrame(v);v.progress=1;voyage=null;selected=v.destination;view='body';zoomK=1;image(selected);draw();emitVoyage(v,'arrived',reason);return true;}
 let dragVoyage=null;
 canvas.addEventListener('pointerdown',e=>{if(!voyage)return;if(voyage.phase==='playing')pauseVoyage('interaction');dragVoyage={id:e.pointerId,x:e.clientX,y:e.clientY};canvas.setPointerCapture?.(e.pointerId);});
 canvas.addEventListener('pointermove',e=>{if(!voyage||voyage.phase!=='paused'||dragVoyage?.id!==e.pointerId)return;voyage.panX=clamp(voyage.panX+e.clientX-dragVoyage.x,-canvas.clientWidth,canvas.clientWidth);voyage.panY=clamp(voyage.panY+e.clientY-dragVoyage.y,-canvas.clientHeight,canvas.clientHeight);dragVoyage.x=e.clientX;dragVoyage.y=e.clientY;draw();});
 function endDrag(e){if(dragVoyage?.id===e.pointerId)dragVoyage=null;}
 canvas.addEventListener('pointerup',endDrag);canvas.addEventListener('pointercancel',endDrag);
 document.addEventListener?.('visibilitychange',()=>{if(document.hidden)pauseVoyage('hidden');});
 globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.addEventListener?.('change',e=>{if(e.matches&&voyage)pauseVoyage('reduced');});
 if(typeof IntersectionObserver==='function')new IntersectionObserver(es=>{visible=!!es[0]?.isIntersecting;if(!visible)pauseVoyage('hidden');}).observe(canvas);
 watchHudTheme(()=>{if(visible&&!document.hidden)draw();});const ro=new ResizeObserver(draw);ro.observe(canvas);canvas.dataset.quality=quality;image(selected);draw();onStatus('2D · WebGL недоступен. Схема и каталог работают без вращения.');
 return {select,setEpoch,setScale,pair,setExposure,setLabelsVisible(v){labelsVisible=!!v;draw();},retry(){if(!skyImage){skyKey='';draw();}image(selected);},system(){cancelVoyage('view');view='system';draw();},setQuality(q){quality=q;canvas.dataset.quality=q;draw();},startVoyage,pauseVoyage,resumeVoyage,cancelVoyage,finishVoyage,stop(){pauseVoyage();},setPaused(b){paused=!!b;if(paused)pauseVoyage('motion');},reset(){select('earth');},zoom(d){const f=Math.pow(1.18,Math.sign(d));if(voyage){pauseVoyage();if(voyage){voyage.zoom=clamp(voyage.zoom*f,.65,3);draw();}return;}if(view==='pair')pairZoom=clamp(pairZoom*f,.5,1.25);else if(view==='system')mapZoom=clamp(mapZoom*f,.5,3);else zoomK=clamp(zoomK*f,.5,1.35);draw();}};
}
