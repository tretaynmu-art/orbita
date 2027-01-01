// Fixed J2000 direction map: real stars and diffuse light, not a nearby wallpaper sphere.
const A='./assets/', old=A+'sky-svs2020-ecl.webp', tiny=A+'sky-svs2020-ecl-small.webp', dir=A+'sky19/';
const paths={pan8:dir+'sky-8k.webp',pan4:dir+'sky-4k.webp',fieldHD:dir+'field-hd.webp',fieldSmall:dir+'field-small.webp'};
const pending=new Map(), warmed=new Map(), metadata=new WeakMap();
const finiteSize=(n,fallback)=>Number.isFinite(n)&&n>0?n:fallback;
function budget(o){
 const nav=globalThis.navigator||{};
 const mem=o.memory??nav.deviceMemory,save=o.saveData??nav.connection?.saveData;
 return {low:!!save||o.quality==='low'||(Number.isFinite(mem)&&mem<=2),mem};
}
export function skyCandidates(maxTex=Infinity,narrow=globalThis.innerWidth<=720,o={}){
 const {low,mem}=budget(o),q=o.quality||'auto',weak=Number.isFinite(mem)&&mem<8;
 const list=[];
 if(o.flat){
  // The fallback never needs a complete celestial sphere. Desktop uses the finer
  // true field even at DPR=1. High-density phones may also use it if needed.
  if(!low&&(!narrow||o.width>1350||o.height>960))list.push(paths.fieldHD);
  list.push(paths.fieldSmall);
 }else{
  if(!low&&maxTex>=8192&&!narrow&&!weak&&q==='ultra')list.push(paths.pan8);
  if(!low&&maxTex>=4096&&(!narrow||q==='high'||q==='ultra'))list.push(paths.pan4);
 }
 if(!low&&maxTex>=3072)list.push(old);
 list.push(tiny);
 return list;
}
export function skyPath(maxTex,narrow,o={}){return skyCandidates(maxTex,narrow,o)[0];}
// Keep one decoded 4K panorama across Ultra -> Auto. Other maps remain weak.
let autoSky22;
function request(path){
 if(path===paths.pan4&&autoSky22)return Promise.resolve(autoSky22);
 const warm=warmed.get(path)?.deref();if(warm)return Promise.resolve(warm);
 if(pending.has(path))return pending.get(path);
 const result=new Promise((resolve,reject)=>{
  const im=new Image();im.decoding='async';im.onload=()=>{
   im.onload=null;im.onerror=null;const field=path===paths.fieldHD||path===paths.fieldSmall;
   if(path===paths.pan4)autoSky22=im;
   metadata.set(im,{kind:field?'field':'panorama',detail:path===paths.pan8?'8K':path===paths.pan4?'4K':path===paths.fieldHD?'HD':path===paths.fieldSmall?'compact':path===old?'3K':'economy',path});
   if(typeof WeakRef==='function')warmed.set(path,new WeakRef(im));resolve(im);
  };
  im.onerror=()=>{im.onload=null;im.onerror=null;reject(new Error('Каталожное небо не загрузилось'));};im.src=path;
 });
 pending.set(path,result);result.then(()=>pending.delete(path),()=>pending.delete(path));return result;
}
export function skyInfo(image){return metadata.get(image)||{kind:'panorama',detail:'legacy'};}
export async function loadSkyImage(maxTex=Infinity,o={}){
 for(const path of skyCandidates(maxTex,o.narrow,o)){try{return await request(path);}catch{/* Lower, real map. */}}
 throw new Error('Недоступны карты звёздного неба.');
}
export async function loadCatalogSky(T,maxTex=Infinity,o={}){
 const img=await loadSkyImage(maxTex,o);
 const tex=new T.Texture(img);tex.colorSpace=T.SRGBColorSpace;tex.wrapS=T.RepeatWrapping;tex.wrapT=T.ClampToEdgeWrapping;
 // Mipmaps prevent moving stars from shimmering. Linear magnification does
 // not pretend an enlarged texel contains more data than the source.
 tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearMipmapLinearFilter;tex.generateMipmaps=true;
 tex.anisotropy=Math.min(4,finiteSize(o.aniso,1));tex.needsUpdate=true;
 const mat=new T.MeshBasicMaterial({map:tex,color:0xffffff,side:T.BackSide,depthTest:false,depthWrite:false,toneMapped:false,fog:false});
 const mesh=new T.Mesh(new T.SphereGeometry(1,96,48),mat);
 mesh.name='sky-catalog-svs2020';mesh.renderOrder=-1000;mesh.frustumCulled=false;mesh.userData.skyInfo=skyInfo(img);
 mesh.raycast=()=>{}; // background cannot be selected in place of a body
 return mesh;
}
// Static fallback context only: a fixed partial panorama, not a local observer sky.
export function flatSkyCrop(iw,ih,w,h,field=false){
 if(![iw,ih,w,h].every(n=>Number.isFinite(n)&&n>0))return null;
 const width=Math.min(iw*(field?1:.45),ih*(field?1:.64)*w/h),height=width*h/w;
 return {x:(field?.5:.245)*iw-width/2,y:(field?.5:.53)*ih-height/2,width,height};
}
export function drawFlatSky(ctx,img,w,h){
 const crop=flatSkyCrop(img.naturalWidth||img.width,img.naturalHeight||img.height,w,h,skyInfo(img).kind==='field');
 if(crop){ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';ctx.drawImage(img,crop.x,crop.y,crop.width,crop.height,0,0,w,h);}
}
