import {attachEpochUI,shortDate} from './epoch-ui.js';
import {attachVoyageUI} from './voyage-ui.js';
import {bodies} from './data.js';
import {createScene} from './scene.js';
import {attachGraphicsInfo} from './graphics-info.js';
import {attachComparison} from './comparison.js';
import {SCIENCE_CATALOG} from './science-catalog.js';
import {decodeView,makeViewLink} from './view-link.js';

const $ = id=>document.getElementById(id);
const byId = new Map(bodies.map(body=>[body.id,body]));
const planetOrder = ['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune'];
const compare=attachComparison(bodies,{onDate:btn=>epochUI.openForComparison(btn)});
const state = {selected:'earth',scale:'overview',view:'body',quality:'auto',clean:false,epoch:null,points:null};
const format = (n,digits=1)=>n.toLocaleString('ru-RU',{maximumFractionDigits:digits});
const limits = {
  earth:'Blue Marble и облака — исторические мозаики. Ночные огни относятся к 2016 году. Атмосфера и отражение океанов приближены. Это не снимок Земли сегодня.',
  moon:'Цвет и высоты по данным LRO/WAC и LOLA. Мелкие кратеры ограничены разрешением карт и сетки; фаза иллюстративна.',
  mercury:'Монохромная мозаика MESSENGER/MDIS 2012 года. Кратеры читаются по яркости, а не как отдельные трёхмерные углубления.',
  venus:'Вид сверху на облака. Рельеф по радиолокационным данным не показан; рисунок облаков не соответствует текущей погоде.',
  mars:'Цветовая карта по наблюдениям Viking показывает крупные светлые и тёмные области; мелкий рельеф не воспроизведён.',
  jupiter:'Пояса, зоны и вихри на карте Hubble от 27 июня 2019 года. Полярные области дополнены условно. Изображение не отражает сегодняшнюю погоду.',
  saturn:'Прозрачность основных колец в 3D рассчитана по наблюдению Voyager 2: в 1981 году через кольца просвечивала звезда δ Скорпиона. Цвет, освещение и атмосфера реконструированы. 2D-вид и миниатюры остаются иллюстрациями.',
  uranus:'Едва заметные облачные полосы и выраженный наклон оси. Это учебная реконструкция, а не наблюдение текущих облаков.',
  neptune:'Обобщённая облачная структура и цвет. Долгоживущие и кратковременные детали не изображают текущую погоду.',
  sun:'Синтетическая фотосфера в видимом свете: зернистость, пятна с тенью и полутенью, постепенное потемнение к краю. Это не снимок или карта активности Солнца на выбранную дату.'
};
// Observational maps used in this build. Credit links are shown both in Sources and in the body card.
const maps={
  saturn:['Профиль колец Сатурна · Voyager 2/PPS','NASA PDS Ring-Moon Systems Node. По профилю оптической толщины построена 3D-текстура; цвет условный','https://pds-rings.seti.org/voyager/pps/profiles.html'],
  earth:['Ночные огни Земли, 2016','NASA Earth Observatory / Joshua Stevens; Suomi NPP VIIRS / Miguel Román, NASA GSFC','https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/'],
  mercury:['MESSENGER/MDIS, 2012','NASA/Johns Hopkins University Applied Physics Laboratory/Carnegie Institution of Washington','https://science.nasa.gov/photojournal/a-world-view/'],
  mars:['Марс: Viking / USGS','NASA/Jet Propulsion Laboratory & Caltech','https://science.nasa.gov/3d-resources/mars/'],
  jupiter:['Карта Hubble, 27.06.2019','NASA, ESA, A. Simon (Goddard Space Flight Center), and M.H. Wong (University of California, Berkeley)','https://science.nasa.gov/asset/hubble/jupiter-global-map-2019/']
};
function credit(el,id){
  el.replaceChildren();const row=maps[id];if(!row)return;
  const link=document.createElement('a');link.textContent=row[0];link.href=row[2];link.target='_blank';link.rel='noopener noreferrer';
  el.append(link,document.createTextNode(': '+row[1]+'.'));
  if(id==='jupiter'){const lic=document.createElement('a');lic.href='https://creativecommons.org/licenses/by/4.0/';lic.textContent='CC BY 4.0';lic.rel='noopener noreferrer';lic.target='_blank';el.append(' ',lic,document.createTextNode('; размер и полярные области адаптированы.'));}
}
for(const id of Object.keys(maps)){const li=document.createElement('li');credit(li,id);$('mapCredits').append(li);}
const states = ['overview','real'];
const openers = new WeakMap();
let scene=null, voyage=null, pendingClean=false, cleanExplained=false, lastFocus=null, press=null;

function setStatus(message){
  $('status').textContent=message;
  $('retry').hidden=!/не удалось|не загруз|повторить/i.test(message);
  const two=/^2D|WebGL.*недоступен/i.test(message);
  $('space').setAttribute('aria-label',two ? 'Запасной режим: изображение без вращения. Выберите объект из каталога.' : 'Модель Солнечной системы. Стрелки вращают камеру, плюс и минус меняют приближение. Далёкие тела можно выбрать по подписям или каталогу.');
}
function switchScale(mode){
  if(!states.includes(mode)||state.scale===mode)return;
  voyage?.cancel();voyage?.dismissReceipt();state.scale=mode;
  if(state.view==='body'&&['moon','earth'].includes(state.selected))state.view='pair';
  scene?.setScale(mode);paint();
}
function selectBody(id,move=true){
  if(!byId.has(id))return;
  if(move)voyage?.cancel();voyage?.dismissReceipt();
  state.selected=id;state.view='body';paint();if(move)scene?.select(id);
}
function showSystem(){voyage?.cancel();voyage?.dismissReceipt();state.view='system';scene?.system();paint();}
function epochDistance(id){const p=state.points?.[id==='moon'?'moonRelative':id];return p?Math.hypot(...p):null;}
function shortAxis(body){
  if(body.id==='moon'&&state.epoch)return 'До Земли на дату: '+format(epochDistance('moon'),0)+' км';
  return body.id==='sun'?'Звезда класса G2 V':body.id==='moon'?'Среднее расстояние до Земли: '+format(body.axis,0)+' км':'Средний диаметр: '+format(2*SCIENCE_CATALOG[body.id].meanRadiusKm,1)+' км';
}
function drawInspector(id){
  const cv=$('inspectPortrait');if(cv.dataset.bodyId===id)return;
  const tile=$('bodyList').querySelector('[data-body="'+id+'"] img');
  const g=cv.getContext('2d');g.clearRect(0,0,96,96);delete cv.dataset.bodyId;
  if(tile?.complete&&tile.naturalWidth){g.drawImage(tile,0,0,96,96);cv.dataset.bodyId=id;}
}
let lastTitle22='',arrival22;
function paint(){
  const b=byId.get(state.selected),isBody=state.view==='body',isSystem=state.view==='system';
  const n=planetOrder.indexOf(b.id);
  $('modeLabel').textContent=isBody?'Вид объекта':isSystem?'Обзор системы':'Земля и Луна';
  $('objectType').textContent=isBody?(n>=0?'ПЛАНЕТА · '+String(n+1).padStart(2,'0')+' / 08':b.id==='moon'?'ЕСТЕСТВЕННЫЙ СПУТНИК':'ЗВЕЗДА'):(isSystem?(state.epoch?'ПОЛОЖЕНИЯ ПО JPL HORIZONS':'ГЕЛИОЦЕНТРИЧЕСКАЯ СХЕМА'):'ЗЕМЛЯ И ЕЁ СПУТНИК');
  $('headline').textContent=isBody?b.name:isSystem?'Солнечная система':'Земля и Луна';
  const title22=$('headline').textContent;
  if(lastTitle22!==title22){
    arrival22?.cancel();
    if(lastTitle22&&!matchMedia('(prefers-reduced-motion: reduce)').matches)
      arrival22=$('headline').parentElement?.animate?.([{opacity:.55,transform:'translateY(5px)'},{opacity:1,transform:'none'}],{duration:260,easing:'cubic-bezier(.2,.8,.25,1)'});
    lastTitle22=title22;
  }
  $('subtitle').textContent=isBody?shortAxis(b):isSystem?(state.epoch?shortDate(state.epoch)+' · 00:00 UTC':'Солнце и восемь планет'):'Расстояние между центрами: '+(state.epoch?format(epochDistance('moon'),0):'384 400')+' км';
  const isSun=isBody&&b.id==='sun';
  $('observatoryBtn').hidden=!isSun;$('nextStop').hidden=isSun;
  const toEarth=isBody&&b.id==='moon';
  $('nextStop').dataset.go=toEarth?'earth':'moon';
  $('nextStop').getElementsByTagName('span')[0].textContent=toEarth?'К Земле':'К Луне';
  $('nextStop').querySelector('use').setAttribute('href',toEarth?'#i-home':'#i-moon');
  $('system').setAttribute('aria-pressed',String(isSystem));
  $('detailsBtn').querySelector('span').textContent=isBody?'Паспорт':'Паспорт: '+b.name;
  $('detailsBtn').title='Сведения: '+b.name;$('detailsBtn').setAttribute('aria-label','Подробнее: '+b.name);
  drawInspector(b.id);$('inspectClass').textContent=b.id==='moon'?'Спутник Земли':b.id==='sun'?'Звезда':'Планета Солнечной системы';
  $('bodyName').textContent=b.name;$('bodyDesc').textContent=b.description;
  $('diameter').textContent=format(2*SCIENCE_CATALOG[b.id].meanRadiusKm,1)+' км';compare.show(b.id,state.epoch,state.points);
  $('distanceLabel').textContent=b.id==='sun'?'Расстояние до Солнца':state.epoch?(b.id==='moon'?'До Земли на дату':'До Солнца на дату'):(b.id==='moon'?'Среднее расстояние до Земли':'Большая полуось');
  $('distance').textContent=b.id==='sun'?'Не применимо':format(state.epoch?epochDistance(b.id):b.axis,0)+' км';
  $('period').textContent=b.period?format(b.period,3)+' сут.':'Не применимо';
  $('tilt').textContent=format(b.tilt,3)+'°';
  $('facts').replaceChildren(...b.facts.map(f=>Object.assign(document.createElement('li'),{textContent:f})));
  $('bodySource').href=b.source;$('limit').textContent=limits[b.id];credit($('surfaceCredit'),b.id);$('surfaceCredit').hidden=!maps[b.id];
  for(const btn of $('bodyList').querySelectorAll('button'))btn.setAttribute('aria-pressed',String(btn.dataset.body===b.id));
  states.forEach(m=>$(m).setAttribute('aria-pressed',String(state.scale===m)));
  $('scaleNote').textContent=state.scale==='overview'?(state.epoch?'Направления на дату · Масштаб сжат':'Размеры и расстояния условны'):state.view==='pair'?'Радиусы и расстояние в одной шкале':isSystem?'Единая шкала; кольца-маркеры не являются дисками':'Единая шкала; маркеры не являются дисками';
}
function openDialog(id,button){
  if(id!=='voyageDialog')voyage?.pause();
  const el=$(id);if(!el.open){openers.set(el,button||document.activeElement);el.showModal();if(id==='detailsDialog')$('detailsBtn').setAttribute('aria-expanded','true');}
}
function toggleClean(on,opener){
  if(on===state.clean)return;
  if(on)voyage?.pause();
  state.clean=on;
  if(on)lastFocus=opener||document.activeElement;
  document.body.classList.toggle('clean-frame',on);
  for(const el of document.querySelectorAll('.chrome'))el.inert=on;
  $('restore').hidden=!on;scene?.setLabelsVisible?.(!on);
  if(on)$('space').focus({preventScroll:true});
  else if(lastFocus?.isConnected)lastFocus.focus({preventScroll:true});else $('clean').focus({preventScroll:true});
  press=null;
}
function requestClean(){
  if(cleanExplained)toggleClean(true,$('clean'));else openDialog('cleanDialog',$('clean'));
}
const narrow=matchMedia('(max-width:740px)');
const catalog=$('catalog'),catalogButton=$('catalogToggle'),catalogDialog=$('catalogDialog'),finder=$('catalogSearch');
let railOpen=true;
const aliases={sun:'звезда светило star sol',mercury:'каменистая планета земная группа rocky',venus:'каменистая планета земная группа rocky',earth:'каменистая планета земная группа terra земля rocky',moon:'спутник спутник земли луна luna satellite',mars:'каменистая планета земная группа красная планета rocky',jupiter:'газовый гигант планета газовая gas giant',saturn:'газовый гигант планета газовая кольца gas giant',uranus:'ледяной гигант планета ледяная ice giant',neptune:'ледяной гигант планета ледяная ice giant'};
const norm=str=>str.normalize('NFKC').toLocaleLowerCase('ru').replaceAll('ё','е').trim();
function filterCatalog(){
  const q=norm(finder.value),terms=q.split(/\s+/).filter(Boolean);let n=0;
  for(const btn of $('bodyList').querySelectorAll('button')){
    const b=byId.get(btn.dataset.body),haystack=norm([b.name,b.id,aliases[b.id]].join(' '));btn.hidden=!terms.every(t=>haystack.includes(t));
    if(!btn.hidden)n++;
  }
  $('objectCount').textContent=String(n);$('searchClear').hidden=!finder.value;
  $('searchHint').hidden=!q||n===0;$('searchEmpty').hidden=n!==0;$('searchStatus').textContent=q?'Найдено объектов: '+n:'';
}
function syncCatalog(){
  if(!narrow.matches&&catalogDialog.open)catalogDialog.close();
  const mount=narrow.matches?$('catalogMount'):$('railSlot');
  if(catalog.parentElement!==mount)mount.append(catalog);
  $('shell').classList.toggle('rail-closed',!railOpen&&!narrow.matches);
  catalogButton.setAttribute('aria-controls',narrow.matches?'catalogDialog':'catalog');
  if(narrow.matches)catalogButton.setAttribute('aria-haspopup','dialog');else catalogButton.removeAttribute('aria-haspopup');
  catalogButton.setAttribute('aria-expanded',String(narrow.matches?catalogDialog.open:railOpen));
}
function toggleCatalog(focusSearch=false){
  if(narrow.matches){if(!catalogDialog.open)openDialog('catalogDialog',catalogButton);else if(!focusSearch)catalogDialog.close();}
  else railOpen=focusSearch||!railOpen;
  syncCatalog();
  if((!narrow.matches&&railOpen)||(narrow.matches&&catalogDialog.open)){if(focusSearch||narrow.matches)finder.focus({preventScroll:true});}
}
catalogButton.onclick=()=>toggleCatalog();narrow.addEventListener('change',syncCatalog);
finder.addEventListener('input',filterCatalog);
$('searchClear').onclick=()=>{finder.value='';filterCatalog();finder.focus();};
finder.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&finder.value){e.preventDefault();e.stopPropagation();finder.value='';filterCatalog();return;}
  if(['ArrowDown','ArrowUp','Enter'].includes(e.key)){const items=$('bodyList').querySelectorAll('button:not([hidden])'),btn=items[e.key==='ArrowUp'?items.length-1:0];if(btn){e.preventDefault();if(e.key==='Enter')btn.click();else btn.focus();}}
});
$('bodyList').addEventListener('keydown',e=>{
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  const items=[...$('bodyList').querySelectorAll('button:not([hidden])')],i=items.indexOf(e.target);if(i<0)return;
  e.preventDefault();const n=e.key==='Home'?0:e.key==='End'?items.length-1:Math.max(0,Math.min(items.length-1,i+(e.key==='ArrowDown'?1:-1)));items[n].focus();
});
for(const b of bodies){
  const btn=document.createElement('button');btn.className='body-button';btn.type='button';btn.dataset.body=b.id;
  const dot=document.createElement('img');dot.className='planet-dot';dot.width=31;dot.height=31;dot.alt='';dot.addEventListener('load',()=>{if(state.selected===b.id)drawInspector(b.id);},{once:true});dot.src='./assets/ui/'+b.id+'.webp';
  const ordinal=document.createElement('span');ordinal.className='ordinal';ordinal.setAttribute('aria-hidden','true');ordinal.textContent=b.id==='sun'?'✦':b.id==='moon'?'↳':String(planetOrder.indexOf(b.id)+1).padStart(2,'0');
  btn.append(dot,document.createTextNode(b.name),ordinal);btn.onclick=()=>{selectBody(b.id);if(catalogDialog.open){catalogDialog.close();finder.value='';filterCatalog();}};$('bodyList').append(btn);
}
syncCatalog();
const full=$('fullscreenBtn');
if(document.fullscreenEnabled&&document.documentElement.requestFullscreen){full.hidden=false;full.onclick=async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{setStatus('Полноэкранный режим недоступен в этом окне.');}};}
document.addEventListener('fullscreenchange',()=>{const on=!!document.fullscreenElement;full.setAttribute('aria-pressed',String(on));full.title=on?'Выйти из полноэкранного режима':'На весь экран';full.setAttribute('aria-label',full.title);});
for(const dialog of document.querySelectorAll('dialog')){
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{
    if(dialog.id==='detailsDialog')$('detailsBtn').setAttribute('aria-expanded','false');
    if(dialog===catalogDialog)syncCatalog();
    if(dialog.id==='cleanDialog'&&pendingClean){pendingClean=false;return;}
    if(dialog.id==='voyageDialog'&&voyage?.focusAfterClose())return;
    const source=openers.get(dialog);if(source?.isConnected)source.focus({preventScroll:true});
  });
  dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();});
}
$('nextStop').onclick=()=>selectBody($('nextStop').dataset.go);$('system').onclick=showSystem;
$('detailsBtn').onclick=e=>openDialog('detailsDialog',e.currentTarget);
// Load neither the observer code nor the archived images before a user asks for them.
let solarReady=null;
$('observatoryBtn').onclick=async e=>{
  const opener=e.currentTarget,dialog=$('observatoryDialog');openDialog('observatoryDialog',opener);
  opener.setAttribute('aria-expanded','true');
  try{solarReady??=import('./solar-observatory.js').then(m=>m.attachObservatory());
    const observer=await solarReady;if(dialog.open)observer.show();
  }catch{solarReady=null;const hint=$('solarImageHint');hint.hidden=false;hint.textContent='Не удалось открыть архив. Закройте обсерваторию и попробуйте ещё раз.';}
};
$('observatoryDialog').addEventListener('close',()=>$('observatoryBtn').setAttribute('aria-expanded','false'));
$('settingsBtn').onclick=e=>{openDialog('settingsDialog',e.currentTarget);refreshViewLink();};
$('sourcesBtn').onclick=e=>openDialog('sourceDialog',e.currentTarget);
$('clean').onclick=requestClean;$('restore').onclick=()=>toggleClean(false);
$('cleanConfirm').onclick=()=>{pendingClean=true;cleanExplained=true;$('cleanDialog').close();toggleClean(true,$('clean'));};
$('retry').onclick=()=>scene?.retry?.();
for(const mode of states)$(mode).onclick=()=>switchScale(mode);
$('zoomIn').onclick=()=>scene?.zoom(1);$('zoomOut').onclick=()=>scene?.zoom(-1);$('reset').onclick=()=>selectBody('earth');$('stop').onclick=()=>{if(!voyage?.cancel())scene?.stop();};
$('quality').onchange=e=>{state.quality=e.target.value;scene?.setQuality(state.quality)};
function restoreGesture(e){
  if(!state.clean)return;
  if(e.type==='click'){if(!press||!press.dragged){e.stopImmediatePropagation();e.preventDefault();toggleClean(false);}press=null;return;}
  if(e.type==='pointerdown'){press={id:e.pointerId,x:e.clientX,y:e.clientY,dragged:false};return;}
  if(press&&press.id===e.pointerId&&Math.hypot(e.clientX-press.x,e.clientY-press.y)>8)press.dragged=true;
  // Let OrbitControls release captured pointers, including taps ending on the canvas.
}
for(const type of ['pointerdown','pointermove','pointerup','click'])document.addEventListener(type,restoreGesture,true);
document.addEventListener('keydown',e=>{
  const dialog=document.querySelector('dialog[open]');if(dialog||e.ctrlKey||e.altKey||e.metaKey||e.repeat)return;
  if(!state.clean&&(e.key==='/'||e.code==='Slash')&&!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)){e.preventDefault();toggleCatalog(true);return;}
  if(['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)||e.target.isContentEditable)return;
  if(e.code==='KeyH'||e.key==='р'||e.key==='Р'){e.preventDefault();state.clean?toggleClean(false):requestClean();}
  else if(e.key==='Escape'){if(state.clean)toggleClean(false);else if(!voyage?.cancel())scene?.stop();}
  else if(e.target===$('space')&&['+','=','-'].includes(e.key)){e.preventDefault();scene?.zoom(e.key==='-'?-1:1);}
});
paint();
scene=createScene($('space'),{onSelect:id=>{if(!state.clean)selectBody(id)},onStatus:setStatus});

const epochUI=attachEpochUI({$,openDialog,scene:()=>scene,onPlay:()=>voyage?.cancel(),onApply(date,points,first){voyage?.cancel();state.epoch=date;state.points=points;if(first){state.view='system';scene.system();}paint();}});
voyage=attachVoyageUI({$,bodies,getState:()=>state,scene:()=>scene,openDialog,arrive:id=>selectBody(id,false),shortDate,
  pauseTime:()=>{if($('epochPlay').getAttribute('aria-pressed')==='true')$('epochPlay').click();},
  reduced:()=>matchMedia('(prefers-reduced-motion: reduce)').matches});
const exposureSetting=$('skyExposure');
try{if(localStorage.getItem('orbita.skyExposure')==='solar'){exposureSetting.value='solar';scene.setExposure('solar');}}catch{/* Storage optional. */}
exposureSetting.onchange=()=>{scene.setExposure(exposureSetting.value);try{localStorage.setItem('orbita.skyExposure',exposureSetting.value);}catch{}};
attachGraphicsInfo($('graphicsInfo'),$('space'));

// The fragment contains only atlas state, not private account data or permissions.
function refreshViewLink(){
 const link=makeViewLink(location.href,{...state,reference:compare.getReference?.()??$('referenceBody').value});
 $('viewLinkValue').value=link;$('viewLinkStatus').textContent='';return link;
}
$('copyView').onclick=async()=>{
 const link=refreshViewLink();
 try{if(!navigator.clipboard?.writeText)throw Error('clipboard unavailable');await navigator.clipboard.writeText(link);$('viewLinkStatus').textContent='Ссылка скопирована.';}
 catch{$('viewLinkValue').focus();$('viewLinkValue').select();$('viewLinkStatus').textContent='Ссылка выделена. Скопируйте её вручную.';}
};
const sharedView=decodeView(location.hash);
if(sharedView){
 // Select scale first (which may enter pair mode), then apply requested view.
 switchScale(sharedView.scale);selectBody(sharedView.selected);
 if(sharedView.view==='system')showSystem();
 else if(sharedView.view==='pair'){state.view='pair';scene.pair();paint();}
 if(sharedView.reference)compare.setReference?.(sharedView.reference);
 if(sharedView.epoch)epochUI.restoreDate(sharedView.epoch,{preserveView:true}).then(ok=>{
  if(!ok&&!state.epoch)$('positionContext').textContent='Дата ссылки не применена · Положения условные';
 });
}
