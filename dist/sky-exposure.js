// Display-only camera metering. No radiance, photometry, or sensor calibration.
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const smooth=x=>x*x*(3-2*x);
export const validExposure=p=>p==='atlas'||p==='solar';

// An 8-stop artistic range in *linear* sky intensity. The screen-space radius
// is in units of half the viewport height, not solar radii or irradiance.
export function skyGain(preset,screenR=0,visible=0){
 if(preset!=='solar'||!Number.isFinite(screenR)||screenR<=0||!Number.isFinite(visible)||visible<=0)return 1;
 return 2**(-8*screenR/(screenR+.022)*clamp(visible,0,1));
}

// Fraction of the solar tangent-plane disk covered by a circular foreground body.
// Normalizing by the solar radius keeps the operation stable at real-scale distances.
export function coveredFraction(separation,sunR,bodyR){
 if(!(sunR>0&&bodyR>0))return 0;
 const d=Math.max(0,separation)/sunR,r=bodyR/sunR;
 if(d>=1+r)return 0;
 if(d<=Math.abs(1-r))return Math.min(1,r*r);
 const a=Math.acos(clamp((d*d+1-r*r)/(2*d),-1,1));
 const b=Math.acos(clamp((d*d+r*r-1)/(2*d*r),-1,1));
 const triangle=.5*Math.sqrt(Math.max(0,(-d+1+r)*(d+1-r)*(d-1+r)*(d+1+r)));
 return clamp((a+r*r*b-triangle)/Math.PI,0,1);
}

export function meterSky(preset,eye,m,aspect,tan,positions,drawn){
 if(preset!=='solar'||!drawn.sun||!positions.sun||!(aspect>0&&tan>0))return 1;
 const {p,r}=positions.sun,dx=p.x-eye.x,dy=p.y-eye.y,dz=p.z-eye.z;
 const distance=Math.hypot(dx,dy,dz),depth=-(m[8]*dx+m[9]*dy+m[10]*dz);
 if(!(depth>0&&r>0&&distance>r))return 1;
 const x=(m[0]*dx+m[1]*dy+m[2]*dz)/(depth*tan),y=(m[4]*dx+m[5]*dy+m[6]*dz)/(depth*tan);
 const sunRad=Math.asin(r/distance),screenR=r/(depth*tan);
 const edge=(half,v)=>smooth(clamp(.5+(half-Math.abs(v))/(2*screenR),0,1));
 const inView=edge(aspect,x)*edge(1,y);
 if(inView<=0)return 1;
 let covered=0;
 for(const id in positions){
  if(id==='sun'||!drawn[id])continue;
  const {p:q,r:rr}=positions[id],bx=q.x-eye.x,by=q.y-eye.y,bz=q.z-eye.z,bl=Math.hypot(bx,by,bz);
  if(!(bl>rr&&bl<distance&&rr>0))continue;
  const dot=dx*bx+dy*by+dz*bz;
  if(dot<=0)continue;
  // atan2 remains accurate when one disk is almost exactly behind the other.
  const angle=Math.atan2(Math.hypot(dy*bz-dz*by,dz*bx-dx*bz,dx*by-dy*bx),dot);
  covered=Math.max(covered,coveredFraction(angle,sunRad,Math.asin(rr/bl)));
  if(covered>=1)return 1;
 }
 return skyGain(preset,screenR,inView*(1-covered));
}

export function flatSkyGain(preset,view,selected,h,portraitRadius,systemSunRadius){
 const r=view==='body'&&selected==='sun'?portraitRadius:view==='system'?systemSunRadius:0;
 return h>0?skyGain(preset,2*r/h,1):1;
}

// Nominal material color is immutable. Repeated frames must not compound dimming.
// Cache by sky root; one stamp / changed meter, no extra geometry or render pass.
export function skyTint(){
 let prior=null,lastGain=-1,colors=[];
 return (root,gain)=>{
  if(root!==prior){prior=root;lastGain=-1;colors=[];root.traverse(o=>{
   if(o.material?.color)colors.push([o.material.color,o.material.color.clone()]);
  });}
  if(Math.abs(gain-lastGain)<1e-6)return;
  for(const [dst,original] of colors)dst.copy(original).multiplyScalar(gain);
  lastGain=gain;
 };
}
