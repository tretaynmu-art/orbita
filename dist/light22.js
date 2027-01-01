import {bodies} from './data.js';
const axes = Object.fromEntries(bodies.map(b=>[b.id,b.axis]));
const defaults={grid:'off',names:false,radar:false,marks:70,mode:'atlas',ev:0,stars:100,gloss:100,animate:false,magnetic:false,aurora:false,dust:false};

export function flux22(id,epoch){
 if(id==='sun')return 1;
 const km=epoch?Math.hypot(...epoch[id]):axes[id==='moon'?'earth':id];
 return (axes.earth/km)**2;
}

export function lightPanel(canvas,listen,paint){
 const settings={...defaults};
 const root=canvas.ownerDocument;
 const panel=root?.getElementById('light22'),button=root?.getElementById('open22');
 if(!panel||!button)return settings;
 button.hidden=false;
 const controls=Array.from(panel.querySelectorAll('input,select'));
 try{
  const saved=JSON.parse(localStorage.getItem('orbita.light22'));
  for(const c of controls){
   const key=c.name,v=saved?.[key];
   if(key==='grid'&&['off','ecliptic','equatorial'].includes(v)||c.type==='checkbox'&&typeof v==='boolean'||key==='mode'&&['atlas','science'].includes(v)||
    c.type==='range'&&Number.isFinite(v)&&v>=+c.min&&v<=+c.max)settings[key]=v;
  }
 }catch{}
 function sync(){
  for(const c of controls){
   const v=settings[c.name];
   if(c.type==='checkbox')c.checked=v;
   else c.value=v;
   if(c.type==='range')c.nextElementSibling.textContent=c.name==='ev'?(v>0?'+':'')+v+' EV':v+'%';
  }
  canvas.dataset.light=settings.mode;
  try{localStorage.setItem('orbita.light22',JSON.stringify(settings))}catch{}
 }
 for(const c of controls)listen(c,'input',()=>{
  settings[c.name]=c.type==='checkbox'?c.checked:c.type==='range'?+c.value:c.value;
  sync();paint();
 });
 listen(panel.querySelector('button[type=reset]'),'click',()=>{Object.assign(settings,defaults);sync();paint()});
 listen(canvas,'webglcontextlost',()=>{button.hidden=true;panel.hidePopover?.()});
 listen(button,'click',()=>{
  const {left,bottom}=button.getBoundingClientRect();
  panel.style.left=Math.max(8,Math.min(innerWidth-320,left))+'px';
  panel.style.top=Math.max(8,Math.min(innerHeight-490,bottom+6))+'px';
 });
 sync();return settings;
}

const haze={venus:[1,.73,.38],mars:[.72,.31,.16],jupiter:[.82,.64,.44],saturn:[.97,.78,.51],uranus:[.32,.82,.85],neptune:[.36,.74,.96]};
const winds=['venus','jupiter','saturn','uranus','neptune'];
export function surface22(id,material){
 const compile=material.onBeforeCompile;
 const u=material.userData.light22={gain22:{value:1},gloss22:{value:1},phase22:{value:0},effect22:{value:false}};
 if(id==='moon')Object.assign(u,{horizon22:{value:null},relief22:{value:false},sunLocal22:{value:[0,0,1]}});
 if(id==='venus')u.radar22={value:null};
 material.customProgramCacheKey=()=> 'orbita22-'+id;
 material.onBeforeCompile=function(sh,renderer){
  compile.call(this,sh,renderer);
  Object.assign(sh.uniforms,u);
  const vary='varying vec3 localN22;\n';
  sh.vertexShader=vary+sh.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nlocalN22=normal;');
  let fx='';
  if(id==='moon'){
   sh.fragmentShader='uniform sampler2D horizon22; uniform bool relief22; uniform vec3 sunLocal22;\n'+sh.fragmentShader;
   fx+=`
    #ifdef USE_MAP
    if(relief22){
     vec3 axis22=normalize(localN22);
     vec3 east22=cross(vec3(0.,1.,0.),axis22);
     float bearing22=dot(east22,sunLocal22)/max(length(east22),.001);
     vec3 rim22=texture2D(horizon22,vMapUv).rgb;
     float rise22=mix(rim22.b,bearing22>0.?rim22.r:rim22.g,abs(bearing22));
     float height22=dot(axis22,sunLocal22);
     float occlusion22=smoothstep(-.035,.035,height22-rise22);
     outgoingLight*=mix(.48,1.,occlusion22);
    }
    #endif`;
  }
  // Disc functions approximate airless regolith and scattering cloud decks.
  if(id==='mercury'||id==='mars')fx+=`
   #if NUM_DIR_LIGHTS > 0
    float incidence23=saturate(dot(normal,directionalLights[0].direction));
    float view23=saturate(dot(normal,normalize(vViewPosition)));
    float soil23=1.6/max(.32,incidence23+view23);
    outgoingLight+=reflectedLight.directDiffuse*(min(soil23,2.25)-1.)*${id==='mercury'?'.67':'.32'};
   #endif`;
  if(winds.includes(id))fx+=`
   float path23=1.-saturate(dot(normal,normalize(vViewPosition)));
   outgoingLight*=1.-.39*path23*path23;
  `;
  if(haze[id])fx+=`
   float limb22=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.);
   float lit22=smoothstep(.001,.08,length(reflectedLight.directDiffuse));
   vec3 tint22=vec3(${haze[id].map(x=>x.toFixed(3))});
   outgoingLight+=tint22*lit22*(.046*limb22+.026*limb22*limb22);
  `;
  if(id==='mars')fx+=`
   outgoingLight+=vec3(.025,.065,.13)*limb22*lit22*(1.-smoothstep(.0,.24,length(reflectedLight.directDiffuse)));
   if(effect22){
    float storm22=.52+.17*sin(15.*localN22.y+4.*sin(4.*localN22.x+phase22));
    outgoingLight=mix(outgoingLight,tint22*.44*lit22,storm22);
   }`;
  if(id==='earth')fx+=`
   if(effect22){
    float ribbon22=abs(normalize(localN22).y)-.915-.016*sin(localN22.x*38.+sin(localN22.z*21.+phase22));
    outgoingLight+=vec3(.045,.76,.41)*exp(-160.*abs(ribbon22))*(1.-smoothstep(-.4,.05,daylight22));
   }`;
  sh.fragmentShader=vary+'uniform float gain22,gloss22,phase22; uniform bool effect22;\n'+sh.fragmentShader;
  if(id==='venus'){
   sh.fragmentShader='uniform sampler2D radar22;\n'+sh.fragmentShader;
   fx+=`
    #ifdef USE_MAP
    if(effect22){
     float v22=(vMapUv.y*180.-6.)/164.;
     outgoingLight=(v22>=0.&&v22<=1.)?texture2D(radar22,vec2(vMapUv.x,v22)).rgb:vec3(.009);
    }
    #endif`;
  }
  if(winds.includes(id))sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`
   #ifdef USE_MAP
    vec2 weatherUv22=vMapUv;
    weatherUv22.x+=.009*sin(phase22*.22+localN22.y*32.)-.009*sin(localN22.y*32.);
    vec4 weather23=texture2D(map,weatherUv22);
    ${id==='neptune'||id==='uranus'?`
      float luma23=dot(weather23.rgb,vec3(.2126,.7152,.0722));
      vec3 ice23=${id==='neptune'?'vec3(.35,.68,.80)':'vec3(.40,.73,.77)'};
      weather23.rgb=mix(ice23*clamp(.65+.65*luma23,.65,1.3),weather23.rgb,.26);
    `:''}
    diffuseColor*=weather23;
   #endif`);
  sh.fragmentShader=sh.fragmentShader.replace('#include <opaque_fragment>',`
   ${fx}
   outgoingLight=max(vec3(0.),outgoingLight+(gloss22-1.)*reflectedLight.directSpecular)*gain22;
   // Compress only the shoulder, preserving dark detail.
   vec3 excess22=max(outgoingLight-.72,vec3(0.));
   outgoingLight=min(outgoingLight,vec3(.72))+.28*excess22/(excess22+.28);
   #include <opaque_fragment>`);
 };
}

export function updateLight22(surfaces,settings,epoch,time){
 const exposure=2**settings.ev;
 for(const id in surfaces){
  const s=surfaces[id];
  const u=s.material.userData.light22;
  if(!u)continue;
  u.gain22.value=exposure*(settings.mode==='science'?flux22(id,epoch):1.24);
  u.gloss22.value=settings.gloss/100;
  u.phase22.value=time;
  u.effect22.value=id==='earth'?settings.aurora:id==='venus'?settings.radar&&!!u.radar22.value:settings.dust;
 }
}
