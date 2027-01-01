// A camera move through a frozen rendering of the atlas; not an orbital trajectory.
// All coordinates, including the protective radii, must use the SAME display scale.
// No Three.js or ephemeris dependencies: scene.js supplies its actual live positions.
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
const vec=v=>v!=null&&v.length===3&&Number.isFinite(v[0])&&Number.isFinite(v[1])&&Number.isFinite(v[2]);
const vcopy=v=>[v[0],v[1],v[2]];
const add=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k,a[2]+b[2]*k];
const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const norm=v=>{const n=Math.hypot(...v);return n?[v[0]/n,v[1]/n,v[2]/n]:[0,0,0];};
const blend=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1]),a[2]+t*(b[2]-a[2])];
function normalTo(dir,hint){
 let n=add(hint,dir,-dot(hint,dir));
 if(Math.hypot(...n)<1e-6){
  const axis=Math.abs(dir[0])<.7?[1,0,0]:[0,0,1];
  n=add(axis,dir,-dot(axis,dir));
 }
 return norm(n);
}
// Full finite segment, rather than a fixed count of samples (a tiny moon can
// fit entirely between samples). Sum residual components instead of subtracting
// two large squared lengths, which can lose small clearances in real-scale mode.
function firstBlock(a,b,spheres){
 const x=b[0]-a[0],y=b[1]-a[1],z=b[2]-a[2],dd=x*x+y*y+z*z;
 let earliest=Infinity,obstacle=null;
 for(const s of spheres){
  const c=s.center,px=c[0]-a[0],py=c[1]-a[1],pz=c[2]-a[2];
  const t=dd?clamp((px*x+py*y+pz*z)/dd,0,1):0;
  if(t>=earliest)continue;
  const dx=px-t*x,dy=py-t*y,dz=pz-t*z;
  if(dx*dx+dy*dy+dz*dz<=s.r2){obstacle=s;earliest=t;}
 }
 return obstacle;
}
const clear=(p,spheres)=>spheres.reduce((n,s)=>Math.min(n,dist(p,s.center)-s.radius),Infinity);
function repair(knots,spheres,hint){
 // A blocked segment gets a skirt around its first sphere. Its two new points
 // lie outside a circumscribing square, in the same half-plane as the segment.
 // Repeat full checks for OTHER spheres, including at the new joins.
 const points=knots.slice();
 for(let i=0,steps=0;i<points.length-1;i++){
  const a=points[i],b=points[i+1],s=firstBlock(a,b,spheres);if(!s)continue;
  if(++steps>30)return null;
  const axis=norm(sub(b,a)),offset=sub(a,s.center),perp=add(offset,axis,-dot(offset,axis));
  const n=Math.hypot(...perp)>1e-7*s.radius?norm(perp):normalTo(axis,hint);
  const r=s.radius*1.40,top=add(s.center,n,r);
  const q=add(top,axis,-r),w=add(top,axis,r);
  // Don't install a knot inside ANOTHER sphere. A bounded fallback will try
  // a different global direction rather than repeatedly repairing the same knot.
  if(clear(q,spheres)<=0||clear(w,spheres)<=0)return null;
  points.splice(i+1,0,q,w);i--;
 }
 // Remove redundant skirt corners but retain the authored, gentle cinematic bow.
 for(let i=1;i<points.length-1;){
  if(points[i]!==knots[1]&&!firstBlock(points[i-1],points[i+1],spheres))points.splice(i,1);
  else i++;
 }
 return points;
}
function makeSegments(points,spheres){
 const pieces=[];let total=0,previous=points[0];
 function line(a,b){const len=dist(a,b);if(len>0){total+=len;pieces.push({a,b,len,end:total});}}
 for(let i=1;i<points.length-1;i++){
  const a=points[i-1],p=points[i],b=points[i+1],left=dist(a,p),right=dist(p,b);
  if(!left||!right)continue;
  // The convex hull of this quadratic stays inside the open ball around
  // the knot with radius its nearest-sphere clearance. Thus rounding cannot
  // cut through a planet, even for near-grazing or very long interplanetary legs.
  const trim=Math.min(.46*left,.46*right,.86*clear(p,spheres));
  if(!(trim>0)){line(previous,p);previous=p;continue;}
  const entry=blend(p,a,trim/left),exit=blend(p,b,trim/right);
  line(previous,entry);
  const lookup=new Float64Array(33);
  let prev=entry;
  const bez=(t)=>blend(blend(entry,p,t),blend(p,exit,t),t);
  for(let k=1;k<lookup.length;k++){const next=bez(k/32);lookup[k]=lookup[k-1]+dist(prev,next);prev=next;}
  const len=lookup[32];
  if(len>0){total+=len;pieces.push({bez,lookup,len,end:total});}
  previous=exit;
 }
 line(previous,points[points.length-1]);
 return {pieces,total};
}
function atDistance(pieces,d){
 let lo=0,hi=pieces.length-1;
 while(lo<hi){const m=(lo+hi)>>1;if(d>pieces[m].end)lo=m+1;else hi=m;}
 const p=pieces[lo],local=clamp(d-(p.end-p.len),0,p.len);
 if(!p.lookup)return blend(p.a,p.b,local/p.len);
 lo=1;hi=32;while(lo<hi){const m=(lo+hi)>>1;if(local>p.lookup[m])lo=m+1;else hi=m;}
 const l=p.lookup[lo-1],step=p.lookup[lo]-l;
 return p.bez((lo-1+(step?(local-l)/step:0))/32);
}
function pacing(length,nearA,nearB){
 // In true-distance mode a body may be a million times smaller than a trip.
 // Spend time where a unit of camera motion has a large on-screen effect.
 // Integrate a speed proportional to local scene clearance, capped in cruise;
 // this is continuous at both joins and reversible when endpoints are swapped.
 const cap=length*.16,a=clamp(nearA,cap*1e-9,cap),b=clamp(nearB,cap*1e-9,cap);
 const x=cap-a,y=cap-b,middle=length-x-y;
 const ta=Math.log(cap/a),tb=Math.log(cap/b),tm=middle/cap,tt=ta+tm+tb;
 return t=>{
  const e=t*t*(3-2*t),s=e*tt;
  if(s<ta)return a*Math.expm1(s);
  if(s<=ta+tm)return x+(s-ta)*cap;
  return length-b*Math.expm1((1-e)*tt);
 };
}
export function makeVoyagePath({start,end,obstacles=[],up=[0,1,0]}={}){
 if(!vec(start)||!vec(end)||!vec(up)||!Array.isArray(obstacles))return null;
 const a=vcopy(start),b=vcopy(end),spheres=[];
 for(const s of obstacles){
  if(!vec(s?.center)||!Number.isFinite(s.radius)||s.radius<0)return null;
  if(s.radius>0)spheres.push({center:vcopy(s.center),radius:s.radius,r2:s.radius*s.radius});
 }
 const nearA=clear(a,spheres),nearB=clear(b,spheres);
 if(nearA<=0||nearB<=0)return null;
 const span=dist(a,b);
 if(!Number.isFinite(span))return null;
 if(!span)return {length:0,sample:()=>a.slice()};
 const dir=norm(sub(b,a)),mid=blend(a,b,.5),hint=normalTo(dir,norm(up));
 const cross=[dir[1]*hint[2]-dir[2]*hint[1],dir[2]*hint[0]-dir[0]*hint[2],dir[0]*hint[1]-dir[1]*hint[0]];
 let knots;
 for(const [orientation,lift] of [[hint,.085],[hint,-.10],[cross,.14],[cross,-.14],[hint,.44],[hint,-.50],[cross,.55],[cross,-.65]]){
  const k=add(mid,orientation,lift*span);
  if(clear(k,spheres)>0&&(knots=repair([a,k,b],spheres,orientation)))break;
 }
 // A densely packed overview may hide every short route. A high bridge around
 // the ENTIRE scene is a conservative last resort; never return an unchecked move.
 if(!knots){
  const axes=[hint,cross,dir,[0,1,0],[1,0,0],[0,0,1]];
  for(const u of axes){for(const sign of [-1,1]){
   const h=spheres.reduce((n,s)=>Math.max(n,sign*dot(sub(s.center,a),u)+s.radius,sign*dot(sub(s.center,b),u)+s.radius),span*.16)+span*.06;
   const q=add(a,u,sign*h),w=add(b,u,sign*h);
   if(clear(q,spheres)>0&&clear(w,spheres)>0&&(knots=repair([a,q,w,b],spheres,u)))break;
  }if(knots)break;}
 }
 if(!knots)return null;
 const {pieces,total}=makeSegments(knots,spheres);
 if(!Number.isFinite(total)||!pieces.length)return null;
 const distanceAt=pacing(total,nearA,nearB);
 return {length:total,sample(t){
  if(!(t>0))return a.slice();
  if(t>=1)return b.slice();
  return atDistance(pieces,distanceAt(t));
 }};
}
