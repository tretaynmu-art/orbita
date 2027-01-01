import * as T from '../vendor/three.module.js';

// This is a fly-by illustration. Grain diameters, vertical spread and elapsed
// orbital time are exaggerated. Radii, camera path and velocities use local units.
function iceField(group, az, side) {
  let seed=22;
  const random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  const xyz=[],properties=[];
  for(let i=0;i<12288;i++){
    // The B and A bands leave the Cassini gap open. The density ripples
    // are illustrative. No individual particles are present in Voyager PPS.
    const inner=random()<.70, base=inner?1.58:2.045, span=inner?.365:.217;
    const u=random(),d=base+span*(u+.004*Math.sin(52*Math.PI*u));
    const a=az+(random()-.5)*2.5;
    const h=(random()+random()+random()-1.5)*.006;
    xyz.push(d*Math.cos(a),side*(.004+h),d*Math.sin(a));
    properties.push(.00048+.0037*random()**4,random(),random()*6.283);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geometry.setAttribute('grain',new T.Float32BufferAttribute(properties,3));
  const uniforms={
    progress:{value:0},fade:{value:0},pixels:{value:480},gain:{value:1},
    sunlight:{value:group.position.clone().negate().normalize().applyQuaternion(group.quaternion.clone().invert())}
  };
  group.traverse(o=>{
    if(o.material?.userData?.light22?.gain22)uniforms.gain=o.material.userData.light22.gain22;
  });
  const mat=new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms,
    vertexShader:`
      attribute vec3 grain;
      uniform float progress,fade,pixels;
      uniform vec3 sunlight;
      varying vec3 sun;
      varying float alpha,phase,reflectance;
      void main(){
        float r=length(position.xz);
        // Prograde differential rotation, angular velocity proportional to r^-1.5.
        float angle=.48*(progress-.5)*pow(1.95/r,1.5);
        float c=cos(angle),s=sin(angle);
        vec3 p=position;
        p.xz=mat2(c,-s,s,c)*position.xz;
        vec4 eye=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*eye;
        float z=-eye.z/length(modelViewMatrix[0].xyz);
        float diameter=grain.x*.5*pixels*projectionMatrix[1][1]/max(.005,z);
        gl_PointSize=clamp(diameter,1.3,36.);
        float night=step(dot(p,sunlight),0.)*(1.-smoothstep(.93,1.03,length(cross(p,sunlight))));
        reflectance=(.55+.45*grain.y)*(1.-.94*night);
        sun=normalize(mat3(modelViewMatrix)*sunlight);
        phase=grain.z+4.*progress*(grain.y-.5);
        alpha=fade*min(1.,diameter*.76)*(1.-smoothstep(.3,1.15,z));
      }`,
    fragmentShader:`
      uniform float gain;
      varying vec3 sun;
      varying float alpha,phase,reflectance;
      void main(){
        vec2 uv=vec2(2.,-2.)*(gl_PointCoord-.5);
        float c=cos(phase),s=sin(phase);
        vec2 q=mat2(c,-s,s,c)*uv;
        float radius=length(q*vec2(1.14,1.0))+.22*abs(q.x*q.y);
        float coverage=1.-smoothstep(.76,1.,radius);
        vec3 normal=normalize(vec3(uv,sqrt(max(.0,1.-dot(uv,uv)))));
        float light=.18+.96*max(0.,dot(normal,sun));
        vec3 ice=mix(vec3(.64,.68,.78),vec3(1.,.91,.73),light);
        gl_FragColor=vec4(ice*light*reflectance*gain,alpha*coverage);
        #include <colorspace_fragment>
      }`
  });
  const grains=new T.Points(geometry,mat);
  const viewport=new T.Vector2();
  grains.onBeforeRender=renderer=>{uniforms.pixels.value=renderer.getDrawingBufferSize(viewport).y;};
  grains.renderOrder=1;
  grains.visible=false;
  group.add(grains);
  return grains;
}

export function ringFlight22(group,camera,control) {
  const pos=camera.position.clone(),q=camera.quaternion.clone();
  const target=control.target.clone(),enabled=control.enabled;
  const local=group.worldToLocal(pos.clone()),r=local.length();
  const az=Math.atan2(local.z,local.x),lat=Math.asin(T.MathUtils.clamp(local.y/r,-1,1));
  const side=lat<0?-1:1,axis=new T.Vector3(0,1,0).applyQuaternion(group.quaternion);
  const eye=new T.Vector3(),turn=new T.Quaternion(),look=new T.Matrix4();
  // Compose the camera heading in the local equator, without crossing the
  // planet or flipping the camera when the observer starts below the rings.
  const back=new T.Vector3(Math.cos(az+.59),side*.122,Math.sin(az+.59)).applyQuaternion(group.quaternion);
  const goal=new T.Quaternion().setFromRotationMatrix(look.lookAt(back,eye,axis));
  const grains=iceField(group,az,side);
  const uniforms=grains.material.uniforms;
  const ease=T.MathUtils.smootherstep;
  control.enabled=false;
  return {
    at(t){
      // Quintic endpoints make both velocity and acceleration continuous.
      // Descend onto A, cross the division, then climb out over B.
      const a=ease(Math.min(t,1-t),0,.365);
      const crossing=ease(t,.245,.755);
      const angle=.34*a*(1-2*ease(t,.13,.87));
      const d=r*Math.pow((2.19-.465*crossing)/r,a);
      const pitch=lat*(1-a)+side*a*(.013+.033*(2*crossing-1)**2);
      eye.set(Math.cos(az+angle)*Math.cos(pitch),Math.sin(pitch),Math.sin(az+angle)*Math.cos(pitch));
      camera.position.copy(group.localToWorld(eye.multiplyScalar(d)));
      camera.quaternion.copy(q).slerp(goal,a).premultiply(turn.setFromAxisAngle(axis,-angle));
      control.target.set(0,0,-d*group.scale.x).applyQuaternion(camera.quaternion).add(camera.position);
      uniforms.progress.value=t;
      uniforms.fade.value=.9*ease(a,.74,1);
      grains.visible=uniforms.fade.value>0;
    },
    dispose(){
      group.remove(grains);grains.geometry.dispose();grains.material.dispose();
      control.enabled=enabled;control.target.copy(target);
      camera.position.copy(pos);camera.quaternion.copy(q);
    }
  };
}
