// Earth GLBs, both LODs: pole along +Y, longitude 0 on +X, east towards -Z.
// The cloud and atmosphere shells have radii 1.0016 and 1.012 respectively.
import * as T from './vendor/three.module.js';

// Approximate single scattering. Colour and extinction are tuned for display,
// not radiometric measurements. The same twilight tint applies to both layers.
const sunlight = `
  uniform vec3 earthSun;
  vec3 transmission22(float elevation) {
    vec3 warm=mix(vec3(1.,.26,.075),vec3(1.,.74,.44),smoothstep(-.06,.10,elevation));
    return mix(warm,vec3(1.),smoothstep(.035,.26,elevation));
  }
`;

// Bounded zonal shear, shared by the visible alpha map and its projection.
const winds = `
  uniform float shear22;
  float drift22(float v) {
    float lat = (v-.5)*3.141593;
    return shear22*cos(lat)*cos(4.*lat);
  }
`;

export function earthMaterial22(material) {
  const uniforms = material.userData.earth22 = {
    earthSun: { value: new T.Vector3() },
    cloudPhase: { value: 0 },
    shear22: { value: 0 },
    castClouds: { value: false },
    cloudImage: { value: null }
  };
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    // Project towards the light onto the cloud layer in the local tangent
    // frame. Limit oblique projections close to the terminator and poles.
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${winds}
        uniform vec3 earthSun;
        uniform float cloudPhase;
        uniform bool castClouds;
        varying vec2 cloudUv22;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        cloudUv22 = uv;
        if (castClouds) {
        vec3 local22 = normalize(position);
        float latitudeRadius22 = max(.001,length(local22.xz));
        vec3 east22 = vec3(local22.z,0.,-local22.x) / latitudeRadius22;
        vec3 north22 = cross(local22,east22);
        float travel22 = .0016 / max(.12,dot(normalize(normalMatrix*local22),earthSun));
        vec2 shift22 = vec2(dot(normalize(normalMatrix*east22),earthSun),
                            -dot(normalize(normalMatrix*north22),earthSun));
        cloudUv22 = uv + vec2(cloudPhase,0.) +
          shift22 * travel22 / vec2(6.283185*max(.15,latitudeRadius22),3.141593);
        cloudUv22.x += drift22(cloudUv22.y);
        }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        ${sunlight}
        varying vec2 cloudUv22;
        uniform sampler2D cloudImage;
        uniform bool castClouds;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        // Retain the ocean glint without mirror-bright clipped pixels.
        roughnessFactor = max(.265,roughnessFactor);`)
      .replace('#include <opaque_fragment>', `
        float daylight22 = dot(normal,earthSun);
        float grazing22 = 1. - saturate(dot(normal,normalize(vViewPosition)));
        float rim22 = grazing22*grazing22;
        float twilight22 = smoothstep(-.16,.11,daylight22);
        float shade22 = 1.;
        if (castClouds) {
          float cloud22 = texture2D(cloudImage,cloudUv22).g;
          shade22 -= .46*cloud22*smoothstep(0.,.16,daylight22);
        }
        vec3 direct22 = reflectedLight.directDiffuse + reflectedLight.directSpecular;
        vec3 indirect22 = reflectedLight.indirectDiffuse + reflectedLight.indirectSpecular;
        vec3 sky22 = mix(vec3(.48,.095,.019),vec3(.075,.28,.66),
                        smoothstep(-.02,.16,daylight22));
        outgoingLight = direct22*transmission22(daylight22)*shade22
                      + indirect22*mix(.23,1.,twilight22)
                      + totalEmissiveRadiance*(1.-smoothstep(-.20,.025,daylight22));
        float dusk22=1.-smoothstep(.0,.13,abs(daylight22+.01));
        float forward22=max(0.,-dot(normalize(vViewPosition),earthSun));
        outgoingLight += sky22*(.012+.20*rim22+.43*rim22*rim22)*twilight22;
        outgoingLight += vec3(.19,.035,.005)*dusk22*rim22*forward22;
        #include <opaque_fragment>`);
  };
}

function finishClouds(material, uniforms, gain) {
  material.onBeforeCompile = shader => {
    shader.uniforms.earthSun = uniforms.earthSun;
    shader.uniforms.shear22 = uniforms.shear22;
    shader.uniforms.gain22 = gain;
    shader.vertexShader = winds + shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_ALPHAMAP
        vAlphaMapUv.x += drift22(vAlphaMapUv.y);
      #endif`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float gain22;\n' + sunlight)
      .replace('#include <opaque_fragment>', `
        float elevation22 = dot(normal,earthSun);
        outgoingLight *= transmission22(elevation22) * mix(.07,1.,smoothstep(-.12,.05,elevation22));
        outgoingLight += vec3(.08,.021,.005) * smoothstep(-.11,.01,elevation22)
                         * (1.-smoothstep(.01,.13,elevation22));
        outgoingLight *= gain22;
        vec3 excess22=max(outgoingLight-.72,vec3(0.));
        outgoingLight=min(outgoingLight,vec3(.72))+.28*excess22/(excess22+.28);
        #include <opaque_fragment>`);
  };
  material.needsUpdate = true;
}

export function updateEarth22(surface, clouds, position, camera, detail, epochDay, air, phase22=0) {
  const uniforms = surface?.material.userData.earth22;
  if (!uniforms) return;
  uniforms.earthSun.value.copy(position).negate().transformDirection(camera.matrixWorldInverse);
  // Share the uniform by reference: updateLight22 runs later in this frame.
  const gain = surface.material.userData.light22?.gain22;
  if (air) {
    const u = air.material.uniforms;
    u.toSun = uniforms.earthSun;
    if (gain) u.gain22 = gain;
  }
  const image = clouds?.material.alphaMap;
  uniforms.castClouds.value = !!(detail && image);
  if (!image) return;
  if (!uniforms.cloudImage.value) finishClouds(clouds.material, uniforms, gain ?? {value:1});
  const state = surface.material.userData;
  if (state.epoch22 !== epochDay || state.dayDrift22 === undefined) {
    const days = epochDay ? (Date.parse(epochDay) - Date.UTC(2025,0,1))/86400000 : 0;
    state.epoch22 = epochDay;
    state.dayDrift22 = Number.isFinite(days) ? -(days % 48)/48 : 0;
  }
  uniforms.cloudImage.value = image;
  // The scene owns this illustrative clock, including pause and reduced motion.
  const t = Number.isFinite(phase22) ? phase22 : 0;
  uniforms.shear22.value = .005*Math.sin(t*.14);
  image.offset.x = uniforms.cloudPhase.value = state.dayDrift22 - (t/1500)%1;
}

export function atmosphere22() {
  return new T.ShaderMaterial({
    side: T.BackSide, transparent: true, depthWrite: false,
    blending: T.AdditiveBlending, uniforms: { toSun: {value: new T.Vector3()}, gain22:{value:1} },
    vertexShader: `
      varying vec3 eye22;
      varying vec3 n22;
      void main(){
        vec4 p = modelViewMatrix*vec4(position,1.);
        eye22 = -p.xyz;
        n22 = normalMatrix*normal;
        gl_Position = projectionMatrix*p;
      }`,
    fragmentShader: `
      varying vec3 eye22;
      varying vec3 n22;
      uniform vec3 toSun;
      uniform float gain22;
      void main(){
        vec3 n=normalize(n22), eye=normalize(eye22);
        float chord=clamp(-dot(n,eye),0.,1.);
        vec3 tangent=normalize(n+eye*chord);
        float elevation=dot(tangent,toSun);
        float day=smoothstep(-.15,.095,elevation);
        float mu=dot(eye,toSun);
        float phase=.75*(1.+mu*mu);
        float haze=.033/pow(max(.12,1.12+mu),1.5);
        // chord = sqrt(1 - (1/1.012)^2) at the geometric horizon.
        float c=clamp(chord/.154,0.,1.);
        float density=c*c*(.16+.84*exp2(4.5*(c*c-1.)));
        float altitude=1.-c*c;
        vec3 tint=mix(vec3(1.,.135,.018),vec3(.068,.37,1.),smoothstep(-.03,.15,elevation+altitude*.16));
        vec3 light=(tint*phase+vec3(1.,.79,.60)*haze)*gain22;
        vec3 excess=max(light-.72,vec3(0.));
        gl_FragColor=vec4(min(light,vec3(.72))+.28*excess/(excess+.28),density*(.01+.75*day));
        #include <colorspace_fragment>
      }`
  });
}
