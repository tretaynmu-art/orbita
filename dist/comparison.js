import {SCIENCE_CATALOG,compareBodies} from './science-catalog.js';
import {lightBetween,formatLightTime,formatPairKm} from './light-distance.js';
import {shortDate,isSelectableDate} from './epoch-ui.js';
import {attachLightSignal} from './light-signal.js';

const $=id=>document.getElementById(id);
const number=(n,places=2)=>n.toLocaleString('ru-RU',{maximumFractionDigits:places});
const significant=(n,d=4)=>n.toLocaleString('ru-RU',{maximumSignificantDigits:d});
const tint=(hex,factor)=>'#'+hex.slice(1).match(/../g).map(s=>Math.round(Math.min(255,parseInt(s,16)*factor)).toString(16).padStart(2,'0')).join('');

export function diameterDiagram(r1,r2,maxRadius=34){
 if(![r1,r2,maxRadius].every(n=>Number.isFinite(n)&&n>0))throw new RangeError('Positive radii required');
 const largest=Math.max(r1,r2);return [r1/largest*maxRadius,r2/largest*maxRadius];
}
export function attachComparison(bodies,{onDate}={}){
 const lookup=new Map(bodies.map(b=>[b.id,b])),select=$('referenceBody');
 let active=null,ref='earth',preferredRef='earth',epoch=null,points=null;
 const signal=attachLightSignal($);
 const dateButton=$('lightDateBtn');dateButton.onclick=()=>{signal.pause();onDate?.(dateButton);};
 function drawLight(){
  if(!active)return;
  // Never infer range from drawing units. A reset of the epoch clears the numerical result.
  const dated=isSelectableDate(epoch), result=dated?lightBetween(points,active,ref):null;
  $('lightNames').textContent=lookup.get(active).name+' · '+lookup.get(ref).name;
  $('lightReadout').hidden=!result;$('lightPrompt').hidden=!!result;
  $('lightPrompt').textContent=dated?'Нет координат для этой пары. Попробуйте выбрать другую дату.':'В учебной схеме расстояние условно. Выберите дату для расчёта.';
  $('lightDuration').textContent=result?formatLightTime(result.seconds):'';
  $('lightKm').textContent=result?formatPairKm(result.km):'';
  $('lightWhen').textContent=dated?shortDate(epoch)+' · 00:00 UTC':'';
  $('lightDateLabel').textContent=dated?'Изменить дату':'Выбрать дату';
  signal.setPair(result,lookup.get(active),lookup.get(ref),epoch);
 }

 function draw(){
  const a=lookup.get(active),b=lookup.get(ref),sa=SCIENCE_CATALOG[active],sb=SCIENCE_CATALOG[ref];
  const sizes=diameterDiagram(sa.meanRadiusKm,sb.meanRadiusKm);
  for(const [suffix,side,body,record,index] of [['A','L',a,sa,0],['B','R',b,sb,1]]){
   $('compareDisk'+suffix).setAttribute('r',String(sizes[index]));
   $('cmp'+side+'0').setAttribute('stop-color',tint(body.color,1.25));$('cmp'+side+'1').setAttribute('stop-color',tint(body.color,.78));
   $('name'+suffix).textContent=body.name;$('diam'+suffix).textContent='Ø '+number(2*record.meanRadiusKm,1)+' км';
  }
  const ratio=compareBodies(active,ref).diameterRatio;
  const greater=ratio>=1?a:b,lesser=ratio>=1?b:a;
  const box=$('compareRatio');box.textContent=greater.name+' : '+lesser.name+' ≈ '+significant(Math.max(ratio,1/ratio))+' : 1';
  box.setAttribute('aria-label','Отношение средних диаметров. '+box.textContent);
  box.dataset.ratio=String(ratio);box.dataset.object=active;box.dataset.reference=ref;
  const note=document.querySelector('.compare-note');
  const links=$('compareSources');links.replaceChildren();
  const srcs=new Map();
  for(const [body,record] of [[a,sa],[b,sb]]){
   const item=record.sources[0];
   if(!item||!/^https:\/\//.test(item.url))continue;
   if(!srcs.has(item.url))srcs.set(item.url,{item,names:[]});srcs.get(item.url).names.push(body.name);
  }
  for(const {item,names} of srcs.values()){const link=document.createElement('a');link.textContent=names.join(' / ')+' ↗';link.title=item.title;link.setAttribute('aria-label','Источник размера: '+names.join(' и ')+'. '+item.title);link.href=item.url;link.target='_blank';link.rel='noopener noreferrer';links.append(link);}
  note.textContent='Диски по среднему диаметру; кольца и расстояния на рисунке не показаны.'+(Math.min(...sizes)<.6?' Меньший диск почти неразличим в этой шкале.':'');
  drawLight();
 }
 function showScience(s){
  const exp=Math.floor(Math.log10(s.massKg)),sup=document.createElement('sup');sup.textContent=String(exp);
  $('scienceMass').replaceChildren(significant(s.massKg/10**exp,5)+' × 10',sup,' кг');
  $('scienceDensity').textContent=significant(s.densityGcm3,5)+' г/см³';
  $('scienceEscape').textContent=significant(s.escapeKms,4)+' км/с';
  $('scienceFact').textContent=s.fact;
  const container=$('scienceLinks');container.replaceChildren();let sources=s.sources||[];
  if(sources.length){const tag=document.createElement('span');tag.textContent='Источники';container.append(tag);}
  for(const {title,url} of sources){
   if(!/^https:\/\//.test(url))continue;
   const link=document.createElement('a');link.textContent=title;link.href=url;link.target='_blank';link.rel='noopener noreferrer';container.append(link);
  }
 }
 function setReference(id){
  if(!active||id===active||!lookup.has(id)||!SCIENCE_CATALOG[id])return false;
  preferredRef=ref=id;select.value=id;draw();return true;
 }
 select.addEventListener('change',()=>setReference(select.value));
 return {getReference:()=>ref,setReference,show(id,nextEpoch=null,nextPoints=null){
  if(!lookup.has(id)||!SCIENCE_CATALOG[id])return;
  const refresh=nextEpoch!==epoch||nextPoints!==points;
  epoch=nextEpoch;points=nextPoints;
  if(active===id){if(refresh)drawLight();return;}
  active=id;
  ref=preferredRef!==id?preferredRef:id==='earth'?'moon':'earth';
  select.replaceChildren(...bodies.filter(x=>x.id!==active&&SCIENCE_CATALOG[x.id]).map(x=>new Option(x.name,x.id)));
  select.value=ref;showScience(SCIENCE_CATALOG[id]);draw();
 }};
}
