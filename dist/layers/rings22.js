import * as T from '../vendor/three.module.js';
import {bodies} from '../data.js';

// PDS Ring-Moon Systems Node. Radii from centre in kilometres.
// https://pds-rings.seti.org/jupiter/jupiter_tables.html
// https://pds-rings.seti.org/uranus/uranus_tables.html
// https://pds-rings.seti.org/neptune/neptune_tables.html
// Selected bands only. Circular approximation, not an occultation model.
// Thin rings broadened and contrast boosted for visibility at atlas scale.
const bands = {
  jupiter: [[125970,5940,.105]], // Main ring
  uranus: [[44718,10,.23],[45661,11,.19],[48300,7,.21],[51149,96,.41]],
  neptune: [[42000,2000,.052],[53200,100,.19],[55200,4000,.044],[62933,15,.25]]
};

const exposure22 = `
  uniform float gain22;
  vec3 exposeBand(vec3 color) {
    vec3 light=color*gain22;
    vec3 excess=max(light-.72,vec3(0.));
    return min(light,vec3(.72))+.28*excess/(excess+.28);
  }
`;

function faintBands(id, node, surface) {
  if (!bands[id] || node.getObjectByName('faintBands')) return;
  const radius = bodies.find(b => b.id === id).radius;
  const positions = [], opacity = [], indices = [];
  const segments = 256;
  for (const [centre, width, gain] of bands[id]) {
    const base = opacity.length;
    for (let k=0;k<=segments;k++) {
      const angle = k*2*Math.PI/segments;
      const x=Math.cos(angle),z=Math.sin(angle);
      for (let j=-1;j<=1;j++) {
        const r = centre/radius + j*Math.max(.011,width/(2*radius));
        positions.push(r*x,0,r*z);
        opacity.push(j ? 0 : gain);
      }
      if (k === 0) continue;
      const i = base+3*k;
      indices.push(i-3,i-2,i, i,i-2,i+1, i-2,i-1,i+1, i+1,i-1,i+2);
    }
  }
  const geom = new T.BufferGeometry();
  geom.setIndex(indices);
  geom.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geom.setAttribute('density22',new T.Float32BufferAttribute(opacity,1));
  const mat = new T.ShaderMaterial({
    side:T.DoubleSide, transparent:true, depthWrite:false,
    uniforms:{ gain22:{value:1}, tint:{value:new T.Color(id==='jupiter'?0xeac6a0:0xc2d5ea)} },
    vertexShader:`
      attribute float density22;
      varying float trans22;
      void main(){
        trans22=density22;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${exposure22}
      uniform vec3 tint;
      varying float trans22;
      void main(){
        gl_FragColor=vec4(exposeBand(tint),trans22);
        #include <colorspace_fragment>
      }`
  });
  mat.forceSinglePass=true;
  const mesh = new T.Mesh(geom,mat);
  // surface22 runs after addRings22. Bind once the surface has its uniforms.
  mesh.onBeforeRender=()=>{
    const gain=surface?.material.userData.light22?.gain22;
    if(gain) mat.uniforms.gain22=gain;
  };
  mesh.name='faintBands';
  mesh.userData.id=id;
  node.add(mesh);
}

function enhanceBand(material,surface) {
  // The measured alpha is normal opacity. Approximate a longer path at
  // grazing angles and a backlit component on the unilluminated face.
  material.onBeforeCompile = shader => {
    shader.uniforms.gain22=surface.material.userData.light22?.gain22 ?? {value:1};
    shader.fragmentShader = exposure22 + shader.fragmentShader.replace('#include <opaque_fragment>', `
      float incidence22=abs(dot(normal,normalize(vViewPosition)));
      diffuseColor.a = 1.-pow(max(0.,1.-diffuseColor.a),1./max(.17,incidence22));
      float scatter22 = .06 + .16*(1.-incidence22)*(1.-diffuseColor.a);
      outgoingLight = exposeBand(outgoingLight + diffuseColor.rgb * scatter22);
      #include <opaque_fragment>`);
  };
  material.needsUpdate=true;
}

function shadowReceiver(material) {
  const uniforms = material.userData.ringUniforms = {
    ringProfile22:{value:null},
    ringSun22:{value:new T.Vector3()},
    profileLoaded22:{value:false}
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 ringPosition22;')
      .replace('#include <project_vertex>','#include <project_vertex>\nringPosition22=position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec3 ringPosition22;
        uniform sampler2D ringProfile22;
        uniform vec3 ringSun22;
        uniform bool profileLoaded22;`)
      .replace('#include <opaque_fragment>',`
        // Intersection with the equatorial plane in Blender-local units.
        // Map endpoints measured on both GLBs. Fade near equinox where the
        // footprint becomes too thin to resolve at the pixel scale.
        float elev22 = abs(ringSun22.y);
        float t22 = -ringPosition22.y * sign(ringSun22.y)/max(.001,elev22);
        float radius22 = length(ringPosition22.xz+t22*ringSun22.xz);
        float u22 = (radius22-1.236)/(2.26936-1.236);
        if (profileLoaded22) {
          float a22 = texture2D(ringProfile22,vec2(u22,.5)).a;
          float projected22 = 1.-pow(max(0.,1.-a22),1./max(.18,elev22));
          if (t22>0. && u22>=0. && u22<=1.) {
            outgoingLight -= (reflectedLight.directDiffuse+reflectedLight.directSpecular)
                              * projected22 * smoothstep(.001,.025,elev22);
          }
        }
        #include <opaque_fragment>`);
  };
  material.needsUpdate=true;
  return uniforms;
}

export function addRings22(id,node,surface) {
  if (id!=='saturn') return faintBands(id,node,surface);
  const band = node.getObjectByName('rings');
  if (!band || !surface) return;
  const uniforms = surface.material.userData.ringUniforms || shadowReceiver(surface.material);
  enhanceBand(band.material,surface);
  surface.onBeforeRender = () => {
    // Both LODs share a surface material; follow the active model's map.
    const image = band.material.map;
    uniforms.ringProfile22.value=image;
    uniforms.profileLoaded22.value=!!image;
    // Avoid counting the old binary cutoff twice. Saturn still casts its
    // WebGL shadow on the rings; the receiver now uses the full alpha map.
    surface.receiveShadow=!image;
    node.worldToLocal(uniforms.ringSun22.value.set(0,0,0)).normalize();
  };
}
