// White-light pedagogical model; illustrative broadband coefficients, not radiometry.
// Intensity I(mu)/I(1) decreases toward the apparent edge, where mu is cos(view angle).
// Apply in linear light before Three's output colour transform.
export const SOLAR_LIMB_COEFFICIENTS=Object.freeze([0.49,0.15]);
export function solarLimbIntensity(mu){const x=1-Math.max(0,Math.min(1,mu));return 1-.49*x-.15*x*x;}
export function applySolarLimb(material){
 material.onBeforeCompile=shader=>{
  shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 solarNormal; varying vec3 solarView;')
   .replace('#include <project_vertex>','#include <project_vertex>\nsolarNormal=normalMatrix*normal; solarView=-mvPosition.xyz;');
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 solarNormal; varying vec3 solarView;')
   .replace('#include <opaque_fragment>','float solarX=1.0-clamp(dot(normalize(solarNormal), normalize(solarView)),0.0,1.0);\noutgoingLight *= 1.0-0.49*solarX-0.15*solarX*solarX;\n#include <opaque_fragment>');
 };
 material.customProgramCacheKey=()=> 'orbita16-solar-limb';material.needsUpdate=true;return material;
}
