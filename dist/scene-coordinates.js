import {bodies} from './data.js';

// JPL vectors [X,Y,Z] in ecliptic J2000, km. The map is a proper rotation,
// not a reflection: ecliptic north is +Y, and increasing longitude points
// from +X toward −Z in this Three.js Y-up right-handed scene.
export const planetIds=['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune'];
const angles=[2.5,-2.16,-.76,1.58,2.95,.41,-1.54,2.0];
const spacing=[2.7,4.05,5.65,7.65,10.05,12.85,15.65,18.55];
const sizes=[.155,.32,.4,.24,.84,.69,.50,.475];
const byId=new Map(bodies.map(b=>[b.id,b])),EAR=byId.get('earth'),MOON=byId.get('moon');
const demoMoon=[.585,.08,.807],demoLen=Math.hypot(...demoMoon);
const mul=(v,k)=>v.map(x=>x*k);
export const eclipticToWorld=([x,y,z])=>[x,z,-y];
export function validEpoch(date,v){
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!v)return false;
 const dt=new Date(date+'T00:00:00Z');if(!Number.isFinite(+dt)||dt.toISOString().slice(0,10)!==date)return false;
 for(const id of ['sun',...planetIds,'moon','moonRelative']){
  const a=v[id];if(!a||a.length!==3||!Array.from(a).every(Number.isFinite))return false;
  const n=Math.hypot(...a);if(id==='sun'?n!==0:!(n>0&&n<1e11))return false;
 }
 // Both representations must describe the same lunar position.
 return [0,1,2].every(j=>Math.abs(v.moon[j]-v.earth[j]-v.moonRelative[j])<.1);
}
// Output distances and displayed radii in Earth radii (real), or layout units
// (overview). Compressed radii and distances must never be used as measurements.
export function layoutBody(id,scale,v=null){
 const b=byId.get(id),real=scale==='real',i=planetIds.indexOf(id);
 if(!b)throw RangeError('Unknown body');
 if(id==='sun')return {p:[0,0,0],r:real?b.radius/EAR.radius:1.04};
 if(id==='moon'){
  const e=layoutBody('earth',scale,v),d=real?MOON.axis/EAR.radius:e.r*5.7;
  const local=v?mul(eclipticToWorld(v.moonRelative),d/MOON.axis):mul(demoMoon,d/demoLen);
  return {p:e.p.map((x,j)=>x+local[j]),r:e.r*b.radius/EAR.radius};
 }
 const d=real?b.axis/EAR.radius:spacing[i];
 const p=v?mul(eclipticToWorld(v[id]),d/b.axis):[d*Math.cos(angles[i]),0,d*Math.sin(angles[i])];
 return {p,r:real?b.radius/EAR.radius:sizes[i]};
}
