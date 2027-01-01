import * as T from '../vendor/three.module.js';

// IAU-CSN, RA and Dec (J2000), degrees rounded to 0.001°. Fixed directions,
// no proper motion. Connecting strokes illustrate asterisms, not boundaries.
// https://github.com/mirandadam/iau-starnames/blob/master/catalog_data/IAU-CSN.txt
const stars = [
  [88.793,7.407,'Бетельгейзе'],[81.283,6.35,'Беллатрикс'],[83.002,-.299],
  [84.053,-1.202,'Альнилам'],[85.19,-1.943],[78.634,-8.202,'Ригель'],[86.939,-9.67,'Саиф'],
  [165.932,61.751,'Дубхе'],[165.46,56.382,'Мерак'],[178.458,53.695],[183.857,57.033],
  [193.507,55.96,'Алиот'],[200.981,54.925,'Мицар'],[206.885,49.313,'Алькаид'],
  [186.65,-63.099,'Акрукс'],[187.791,-57.113,'Гакрукс'],[183.786,-58.749],[191.93,-59.689],
  [346.19,15.205,'Маркаб'],[345.944,28.083,'Шеат'],[2.097,29.09,'Альферац'],[3.309,15.184,'Альгениб'],
  [101.287,-16.716,'Сириус'],[279.235,38.784,'Вега'],[297.696,8.868,'Альтаир'],
  [310.358,45.28,'Денеб'],[37.955,89.264,'Полярная'],[213.915,19.182,'Арктур'],
  [247.352,-26.432,'Антарес'],[68.98,16.509,'Альдебаран'],[116.329,28.026,'Поллукс'],
  [201.298,-11.161,'Спика'],[114.825,5.225,'Процион'],[95.988,-52.696,'Канопус'],
  [79.172,45.998,'Капелла'],[219.902,-60.834,'Ригил Кентаврус'],[344.413,-29.622,'Фомальгаут'],
  [152.093,11.967,'Регул'],[24.429,-57.237,'Ахернар'],[210.956,-60.373,'Хадар']
];
const strokes=[[0,1,2,3,4,0],[2,5,6,4],[7,8,9,10,7],[10,11,12,13],[14,15],[16,17],[18,19,20,21,18]];
const rad=Math.PI/180, tilt=-84381.448/3600*rad, layers=new WeakMap();
// Inverse of models/prepare_sky19.py. +X at u=.5, north +Y, east toward -Z.
function direction(lon,lat){
  return new T.Vector3().setFromSphericalCoords(1,(90-lat)*rad,(90+lon)*rad);
}
function lines(points,color){
  const obj=new T.LineSegments(new T.BufferGeometry().setFromPoints(points),
    new T.LineBasicMaterial({color,transparent:true,depthWrite:false,toneMapped:false}));
  obj.renderOrder=-950;
  return obj;
}
function gridLines(){
  const p=[];
  for(let lon=0;lon<360;lon+=15)
    for(let i=-90;i<90;i+=3)p.push(direction(lon,i),direction(lon,i+3));
  for(let lat=-75;lat<=75;lat+=15)
    for(let i=0;i<360;i+=3)p.push(direction(i,lat),direction(i+3,lat));
  return lines(p,0x88cbea);
}
function caption(text,heading){
  const c=document.createElement('canvas');
  c.width=256;c.height=40;
  const g=c.getContext('2d');
  g.font=heading?'bold 20px Arial':'24px Arial';
  g.textAlign='center';g.textBaseline='middle';
  g.lineWidth=5;g.strokeStyle='#071125';g.strokeText(text,128,20);
  g.fillStyle=heading?'#ffd69b':'#e5f4ff';g.fillText(text,128,20);
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(new T.SpriteMaterial({map,transparent:true,toneMapped:false,
    depthWrite:false,sizeAttenuation:false}));
  sprite.center.set(.5,-.15);
  sprite.renderOrder=-940;
  sprite.userData.width=g.measureText(text).width*.5+8;
  return sprite;
}
function starLayer(){
  const layer=new T.Group(), dirs=stars.map(([a,b])=>direction(a,b)), p=[];
  for(const s of strokes)for(let i=1;i<s.length;i++)p.push(dirs[s[i-1]],dirs[s[i]]);
  layer.add(lines(p,0x9bdffc));
  for(const [a,b,name] of [...stars,[84,10,'ОРИОН'],[182,61,'БОЛЬШОЙ КОВШ'],
    [188,-65,'ЮЖНЫЙ КРЕСТ'],[354,22,'КВАДРАТ ПЕГАСА']]){
    if(!name)continue;
    const tag=caption(name,name===name.toUpperCase());
    tag.position.copy(direction(a,b));layer.add(tag);
    tag.userData.direction=tag.position.clone().applyAxisAngle(xAxis,tilt);
  }
  layer.rotation.x=tilt;
  return layer;
}

const xAxis=new T.Vector3(1,0,0);
export function updateSkyGrid22(scene,camera,grid,showStars,opacity=.7,height=720){
  const showGrid=grid==='ecliptic'||grid==='equatorial';
  let layer=layers.get(scene);
  if(!(showGrid||showStars)||opacity<=0){
    if(layer?.parent)scene.remove(layer);
    return;
  }
  if(!layer){
    layer=new T.Group();layers.set(scene,layer);
  }
  if(!layer.parent)scene.add(layer);
  layer.position.copy(camera.position);layer.scale.setScalar(camera.far*.7);
  if(showGrid){
    if(!layer.grid)layer.grid=gridLines();
    if(!layer.grid.parent)layer.add(layer.grid);
    layer.grid.rotation.x=grid==='equatorial'?tilt:0;
    layer.grid.material.opacity=.35*opacity;
  }else if(layer.grid?.parent)layer.remove(layer.grid);
  if(!showStars){if(layer.stars?.parent)layer.remove(layer.stars);return;}
  if(!layer.stars){
    layer.stars=starLayer();
    layer.layout={boxes:new Float32Array(layer.stars.children.length*3),
      pt:new T.Vector3(),view:new T.Matrix4(),projection:new T.Matrix4()};
  }
  if(!layer.stars.parent)layer.add(layer.stars);
  // The sky is at infinity. Position cancels out; the renderer handles
  // matrixWorld once. A stationary camera needs no per-frame label layout.
  const cache=layer.layout;
  if(cache.height===height && cache.opacity===opacity && cache.far===camera.far &&
    cache.view.equals(camera.matrixWorldInverse) && cache.projection.equals(camera.projectionMatrix))return;
  cache.height=height;cache.opacity=opacity;cache.far=camera.far;
  cache.view.copy(camera.matrixWorldInverse);cache.projection.copy(camera.projectionMatrix);
  const {boxes,pt}=cache, k=2*Math.tan(camera.fov*rad*.5)/Math.max(1,height)/layer.scale.x;
  let count=0;
  const children=layer.stars.children;
  labels:for(let i=0;i<children.length;i++){
    const tag=children[i];
    if(!tag.isSprite){tag.material.opacity=.73*opacity;continue;}
    pt.copy(tag.userData.direction).transformDirection(camera.matrixWorldInverse);
    tag.visible=false;
    if(pt.z>=0)continue;
    pt.applyMatrix4(camera.projectionMatrix);
    if(Math.abs(pt.x)>1||Math.abs(pt.y)>1)continue;
    const x=pt.x*height*camera.aspect*.5,y=pt.y*height*.5,w=tag.userData.width*.5;
    for(let j=0;j<count;j+=3)
      if(Math.abs(x-boxes[j])<w+boxes[j+2]&&Math.abs(y-boxes[j+1])<19)continue labels;
    boxes[count++]=x;boxes[count++]=y;boxes[count++]=w;
    tag.visible=true;tag.material.opacity=opacity;
    tag.scale.set(128*k,20*k,1/layer.scale.x);
  }
}
