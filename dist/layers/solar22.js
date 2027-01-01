// Illustrative active regions, not observations. The SDO archive is independent.
import * as T from '../vendor/three.module.js';

const states = new WeakMap();
// One tiled 64 KiB R8 volume shared by the disk and the corona. Hardware
// trilinear filtering replaces eight procedural hashes per noise evaluation.
function volume() {
  const data = new Uint8Array(64*64*16);
  let seed=21731;
  for(let i=0;i<data.length;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    data[i]=seed>>>24;
  }
  const t=new T.Data3DTexture(data,64,64,16);
  t.format=T.RedFormat;
  t.minFilter=t.magFilter=T.LinearFilter;
  t.wrapS=t.wrapT=t.wrapR=T.RepeatWrapping;
  t.needsUpdate=true;
  return {value:t};
}
const noise = `
uniform highp sampler3D solarVolume;
float solarNoise(vec3 p) {
  vec3 f=fract(p);
  return texture(solarVolume,(floor(p)+f*f*(3.-2.*f)+.5)/vec3(64.,64.,16.)).r;
}`;

function granules(material, clock, enabled, map) {
  const compile = material.onBeforeCompile.bind(material);
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '-granules22';
  material.onBeforeCompile = (sh, renderer) => {
    compile(sh, renderer);
    sh.uniforms.solarTime = clock;
    sh.uniforms.solarVolume = map;
    sh.uniforms.solarDetailed = enabled;
    sh.vertexShader = 'varying vec3 solarLocal;\n' + sh.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\nsolarLocal=normal;');
    sh.fragmentShader = 'varying vec3 solarLocal;uniform float solarTime;uniform bool solarDetailed;\n' + noise +
      sh.fragmentShader.replace('#include <map_fragment>', `
      #include <map_fragment>
      vec3 cell = normalize(solarLocal)*146.;
      float detail = 1.-smoothstep(.65,1.75,length(fwidth(cell)));
      if(solarDetailed && detail>0.){
        float a=solarNoise(cell);
        float b=solarNoise(cell*1.35);
        float grain=mix(a,b,.5+.48*sin(.76*solarTime+6.*b));
        diffuseColor.rgb *= 1.+detail*.29*(grain-.53);
      }`);
  };
  material.needsUpdate = true;
}

// Draw the back of a volume around the Sun. Derive altitude from ray impact
// in local radii, even when the observer flies inside the shell.
function makeHalo(clock,map) {
  const material = new T.ShaderMaterial({
    uniforms: { solarTime: clock, solarVolume:map }, side:T.BackSide, transparent:true,
    depthWrite:false, blending:T.AdditiveBlending,
    vertexShader:`
      varying vec3 localPos, eye;
      void main(){
        localPos=position;
        eye=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec3 localPos, eye;
      uniform float solarTime;
      ${noise}
      void main(){
        vec3 ray=normalize(localPos-eye);
        float approach=-dot(eye,ray);
        if(approach<=0.)discard;
        vec3 tangent=eye+approach*ray;
        float d=length(tangent);
        if(d<.995 || d>1.62)discard;
        float h=max(0.,d-1.);
        vec3 n=tangent/d;
        float warp=solarNoise(n*6.+h*1.7);
        float plume=solarNoise(n*24.+warp+h);
        float flow=h*6.-solarTime*.19;
        float strand=solarNoise(n*110.+warp*3.+flow);
        float ripple=.92+.08*sin(flow*5.+warp*7.+plume);
        float outer=exp(-h*(6.8+5.*warp))*(.16+1.25*plume*plume)*(.45+strand)*ripple;
        vec3 col=vec3(.52,.38,.26)*outer+
          vec3(1.,.51,.19)*exp(-h*34.)*(.25+.3*plume)+
          vec3(.82,.14,.026)*exp(-h*125.)*(.23+strand);
        gl_FragColor=vec4(col,1.-smoothstep(.38,.62,h));
        #include <colorspace_fragment>
      }`
  });
  return new T.Mesh(new T.SphereGeometry(1.65,64,32),material);
}

// Along-arc plasma flow on anchored ribbons. The local tangent follows both
// the rising apex and a lateral wave. Only the optional field uses lines.
function bundles(clock, field) {
  const points=[], paths=[], axes=[], tangents=[], indices=[];
  const sites=field ? 14 : 6;
  const segments=field ? 32 : 48;
  for(let i=0;i<sites;i++){
    const lat=.44*Math.cos(i*2.7), lon=1.72+i*2.4;
    const n=new T.Vector3(Math.sin(lon)*Math.cos(lat),Math.sin(lat),Math.cos(lon)*Math.cos(lat));
    const u=new T.Vector3(Math.cos(lon),0,-Math.sin(lon)).applyAxisAngle(n,i*.87+1.05);
    const v=n.clone().cross(u);
    const count=field ? 6 : 11;
    for(let j=0;j<count;j++){
      const size=(field?.23:.077)*(1+.4*Math.cos(5*i))*(.52+.48*j/count);
      for(let k=0;k<=segments;k++){
        const t=k/segments,a=Math.PI*t,s=Math.sin(a),c=Math.cos(a);
        const p=n.clone().multiplyScalar(.99+size*s)
          .addScaledVector(u,size*.69*c)
          .addScaledVector(v,size*(.21*Math.sin(2*a+i)+.078*Math.sin(j+5*a)));
        const idx=points.length/3;
        if(field){
          points.push(p.x,p.y,p.z);
          if(k)indices.push(idx-1,idx);
          continue;
        }
        const tangent=n.clone().multiplyScalar(c).addScaledVector(u,-.69*s)
          .addScaledVector(v,.42*Math.cos(2*a+i)+.39*Math.cos(j+5*a));
        for(let side=-1;side<=1;side+=2){
          points.push(p.x,p.y,p.z);
          tangents.push(tangent.x,tangent.y,tangent.z);
          axes.push(v.x,v.y,v.z);
          paths.push(a,i*4.3+j*.26,size,side);
        }
        if(k)indices.push(idx-2,idx-1,idx,idx,idx-1,idx+1);
      }
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  geometry.setIndex(indices);
  if(field)return new T.LineSegments(geometry,new T.LineBasicMaterial({
    color:0x0594de,opacity:.79,transparent:true,depthWrite:false,toneMapped:false
  }));
  geometry.setAttribute('pathInfo',new T.Float32BufferAttribute(paths,4));
  geometry.setAttribute('lateral',new T.Float32BufferAttribute(axes,3));
  geometry.setAttribute('arcTangent',new T.Float32BufferAttribute(tangents,3));
  const material=new T.ShaderMaterial({
    transparent:true, depthWrite:false, side:T.DoubleSide, blending:T.AdditiveBlending,
    uniforms:{solarTime:clock},
    vertexShader:`
      attribute vec4 pathInfo;
      attribute vec3 lateral,arcTangent;
      varying vec3 plasma;
      uniform float solarTime;
      void main(){
        float a=pathInfo.x, seed=pathInfo.y, radius=pathInfo.z;
        float s=sin(a), c=cos(a);
        float flow=solarTime*(1.55+.24*cos(seed))-a*3.4+seed;
        float lift=.14*sin(solarTime*.52+seed-a*.63);
        float sway=.077*sin(flow);
        vec3 radial=normalize(position);
        vec3 p=position+radius*s*s*(radial*lift+lateral*sway);
        vec3 dir=arcTangent+2.*s*c*(radial*lift+lateral*sway)-
          s*s*(.0882*cos(solarTime*.52+seed-a*.63)*radial+.2618*cos(flow)*lateral);
        vec3 eye=(inverse(modelViewMatrix)*vec4(0.,0.,0.,1.)).xyz;
        vec3 ray=normalize(p-eye);
        vec3 across=cross(ray,dir);
        float pulse=pow(.5+.5*cos(flow),4.);
        p+=across/max(length(across),.02)*pathInfo.w*(.0075+.002*pulse);
        // Fade towards the bright photosphere instead of drawing white
        // streaks across the disk when an active region faces the camera.
        float limb=smoothstep(.988,1.012,length(cross(eye,ray)));
        plasma=vec3(pathInfo.w,pulse,limb*min(1.,s*4.));
        gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`varying vec3 plasma; void main(){
      float r2=plasma.x*plasma.x;
      float profile=.72*exp(-20.*r2)+.28*exp(-4.*r2);
      gl_FragColor=vec4(1.,.17+.18*plasma.y,.053,plasma.z*profile*(.22+.42*plasma.y));
    }`
  });
  material.forceSinglePass=true;
  return new T.Mesh(geometry,material);
}

export function updateSolar22(group,surface,camera,enabled,animate,now,magnetic=false){
  if(!group || !surface)return;
  let state=states.get(group);
  if(!enabled){
    if(state?.enabled.value){
      state.enabled.value=false;
      state.last=null;
      group.remove(state.effects);
    }
    return;
  }
  if(!state){
    const clock={value:0}, map=volume(), effects=new T.Group();
    effects.add(makeHalo(clock,map),bundles(clock,false));
    state={clock,effects,enabled:{value:false},last:null};
    granules(surface.material,clock,state.enabled,map);
    states.set(group,state);
  }
  if(!state.enabled.value){
    state.enabled.value=true;
    group.add(state.effects);
  }
  if(magnetic && !state.field){
    state.field=bundles(state.clock,true);
    state.effects.add(state.field);
  }
  if(state.field)state.field.visible=magnetic;
  if(animate && Number.isFinite(now)){
    if(state.last!==null)state.clock.value+=Math.max(0,Math.min(.1,(now-state.last)/1000));
    state.last=now;
  }else state.last=null;
}
