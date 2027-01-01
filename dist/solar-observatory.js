import {SOLAR_FRAMES,SOLAR_SERIES} from './solar-frames.js';

const channelInfo={
  6173:{label:'Видимая фотосфера',line:'Континуум · вблизи 617,3 нм',color:'#c6d9e8',desc:'Прибор HMI измеряет излучение вблизи спектральной линии железа. Из этих измерений рассчитывают яркость фотосферы. На светлой поверхности заметны группы тёмных пятен. Цвет добавлен при обработке; это не цветная фотография.'},
  171:{label:'Петли короны',line:'Fe IX · 17,1 нм',color:'#f9ce6b',desc:'Яркие дуги хорошо заметны там, где горячая плазма следует вдоль магнитного поля. Свет излучает плазма, а не само поле. Канал особенно чувствителен к плазме около 630 тыс. К.'},
  193:{label:'Горячая корона',line:'Fe XII · 19,3 нм',color:'#f3b77f',desc:'В этом канале выделяются области короны с плазмой около 1,3 млн К. Во время вспышек в него может вносить вклад и гораздо более горячая плазма (Fe XXIV).'},
  304:{label:'Переходная область',line:'He II · 30,4 нм',color:'#fa8c73',desc:'Свечение ионизованного гелия помогает рассмотреть хромосферу и переходную область. Характерная температура около 50 тыс. К; это более холодная плазма, чем в корональных каналах.'}
};
const STEPS=[1,1.5,2,3],clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const stamp=new Intl.DateTimeFormat('ru-RU',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23',timeZone:'UTC'});
export function attachObservatory(){
 const $=id=>document.getElementById(id),lens=$('solarLens'),mount=$('solarImageMount'),bar=$('solarChannels'),hint=$('solarImageHint');
 let frame=null,img=null,zoom=0,dx=0,dy=0,drag=null,failed=false;
 function resetDrag(){if(drag!==null&&lens.hasPointerCapture?.(drag.id))lens.releasePointerCapture(drag.id);drag=null;lens.classList.remove('dragging');}
 function transform(){
   const z=STEPS[zoom],limit=(z-1)/2;dx=clamp(dx,-limit,limit);dy=clamp(dy,-limit,limit);
   if(img)img.style.transform='translate('+100*dx+'%, '+100*dy+'%) scale('+z+')';
   lens.classList.toggle('magnified',!!zoom);$('solarZoomValue').value=String(z).replace('.',',')+'×';
   $('solarZoomOut').disabled=failed||!zoom;$('solarZoomIn').disabled=failed||zoom===STEPS.length-1;$('solarReset').disabled=failed||!zoom;
 }
 function changeZoom(n){const k=clamp(n,0,STEPS.length-1),ratio=STEPS[k]/STEPS[zoom];dx*=ratio;dy*=ratio;zoom=k;if(!zoom)resetDrag();transform();}
 function setFrame(f,force=false,readyImage=null){
   if(frame===f&&!force)return;
   // HMI and AIA browse products have different plate scales. Keep the region only within one instrument.
   if(frame&&((Number(frame.angstrom)>=4000)!==(Number(f.angstrom)>=4000)))changeZoom(0);
   resetDrag();frame=f;failed=false;
   const wave=Number(f.angstrom),v=channelInfo[wave],ink=v.color,instrument=(f.instrument||(wave===6173?'HMI':'AIA')).replace(/^SDO\//,'');
   for(const b of bar.children)b.setAttribute('aria-pressed',String(Number(b.dataset.wave)===wave));
   $('observatoryDialog').style.setProperty('--solar-ink',ink);
   $('solarChannelTitle').textContent=v.label;$('solarLine').textContent=instrument+(wave<1000?' '+wave+' Å':'')+' · '+v.line;$('solarDescription').textContent=v.desc;
   if(f.utc){$('solarTimeLabel').textContent='Время съёмки · UTC';$('solarUTC').dateTime=f.utc;$('solarUTC').textContent=stamp.format(new Date(f.utc))+' UTC';}
   else{const raw=f.archiveTime||'';$('solarTimeLabel').textContent='Метка архива · '+instrument;
     $('solarUTC').dateTime=raw;$('solarUTC').textContent=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(raw)?raw.slice(8,10)+'.'+raw.slice(5,7)+'.'+raw.slice(0,4)+', '+raw.slice(11):raw||'Не указана';}
   $('solarClockNote').textContent=f.utc?'Дата календаря планет не меняет снимок.':'Шкала времени в подписи HMI не указана. Дата календаря планет не меняет снимок.';
   const about=$('solarInstrumentLink');about.href=instrument==='HMI'?'https://sdo.gsfc.nasa.gov/gallery/firstlight/':'https://sdo.gsfc.nasa.gov/data/channels.php';about.textContent=instrument==='HMI'?'Как HMI видит пятна ↗':'О каналах AIA ↗';
   $('solarOriginal').href=f.source;$('solarOriginal').hidden=false;$('solarCredit').textContent=f.credit;
   hint.hidden=false;hint.textContent='Загружаем снимок…';mount.setAttribute('aria-busy','true');
   // A new node for a new frame prevents a late request from reporting stale state.
   const im=readyImage||document.createElement('img');img=im;im.id='solarCapture';im.draggable=false;im.decoding='async';im.alt='Архивный снимок полного диска Солнца, SDO/'+instrument+', '+wave+' Å. '+v.label+'.';
   im.onload=()=>{if(img!==im)return;failed=false;hint.hidden=true;mount.setAttribute('aria-busy','false');transform();};
   im.onerror=()=>{if(img!==im)return;failed=true;im.hidden=true;hint.hidden=false;hint.textContent='Снимок не загрузился. Повторно выберите канал или откройте исходник NASA.';mount.setAttribute('aria-busy','false');transform();};
   mount.replaceChildren(im);transform();if(readyImage)im.onload();else im.src=f.src;
 }
 const views=SOLAR_FRAMES.filter(f=>channelInfo[Number(f.angstrom)]);
 if(!views.length)throw Error('No supported AIA channels');
 for(const f of views){
   const b=document.createElement('button');b.type='button';b.dataset.wave=String(f.angstrom);b.textContent=f.angstrom>=4000?'Видимый':f.angstrom+' Å';b.style.setProperty('--channel-ink',channelInfo[Number(f.angstrom)].color);b.setAttribute('aria-pressed','false');b.setAttribute('aria-label',f.angstrom>=4000?'Видимый свет, '+(f.instrument||(Number(f.angstrom)===6173?'HMI':'AIA')):'Канал '+f.angstrom+' ангстрем');b.onclick=()=>{leaveSequence();setFrame(f,failed);};bar.append(b);
 }
 $('solarZoomIn').onclick=()=>changeZoom(zoom+1);$('solarZoomOut').onclick=()=>changeZoom(zoom-1);$('solarReset').onclick=()=>changeZoom(0);
 lens.addEventListener('keydown',e=>{if(failed||e.ctrlKey||e.altKey||e.metaKey)return;
   switch(e.key){case '+':case '=':changeZoom(zoom+1);break;case '-':changeZoom(zoom-1);break;case 'Home':changeZoom(0);break;
    case 'ArrowLeft':if(!zoom)return;dx+=.12;transform();break;case 'ArrowRight':if(!zoom)return;dx-=.12;transform();break;
    case 'ArrowUp':if(!zoom)return;dy+=.12;transform();break;case 'ArrowDown':if(!zoom)return;dy-=.12;transform();break;default:return;}e.preventDefault();
 });
 lens.addEventListener('pointerdown',e=>{if(failed||!zoom||!e.isPrimary||e.button!==0)return;drag={id:e.pointerId,x:e.clientX,y:e.clientY,a:dx,b:dy};lens.setPointerCapture(e.pointerId);lens.classList.add('dragging');});
 lens.addEventListener('pointermove',e=>{if(!drag||drag.id!==e.pointerId)return;const w=lens.clientWidth,h=lens.clientHeight;if(!w||!h)return;dx=drag.a+(e.clientX-drag.x)/w;dy=drag.b+(e.clientY-drag.y)/h;transform();});
 for(const type of ['pointerup','pointercancel','lostpointercapture'])lens.addEventListener(type,e=>{if(drag?.id===e.pointerId)resetDrag();});
 // This field guide is derived from the three local AIA frames. Do not fetch it on modal entry.
 const guide=$('solarGuide'),art=$('solarGuideArt');let guideImage=null;
 guide.addEventListener('toggle',()=>{
   if(!guide.open||guideImage)return;
   guideImage=document.createElement('img');guideImage.width=960;guideImage.height=1128;guideImage.decoding='async';
   guideImage.alt='Слева вверху: весь диск Солнца в канале 171 Å; рамка отмечает область справа внизу. На трёх увеличениях той же области видны светлые дуги в 171 и 193 Å и более компактная яркая группа в 304 Å.';
   guideImage.onerror=()=>{guideImage=null;art.textContent='Не удалось загрузить карточку. Сам участок можно открыть на снимке.';};
   art.replaceChildren(guideImage);guideImage.src='./assets/solar17/compare-region.webp';
 });
 $('solarVisit').onclick=()=>{
   leaveSequence();
   const base=views.find(f=>Number(f.angstrom)===171);if(!base)return;
   setFrame(base,failed);changeZoom(STEPS.length-1);
   // Exact centre of the visual field in models/prepare_solar_region17.py, on the 1024² AIA browse frame.
   dx=(.5-760/1024)*STEPS[zoom];dy=(.5-630/1024)*STEPS[zoom];transform();
   guide.open=false;lens.focus({preventScroll:true});lens.scrollIntoView({block:'center',inline:'nearest'});
 };
 // Optional, lazy five-frame time series. Only change the picture, timestamp and source
 // together after the requested original is ready. Keep the last good frame on errors.
 const seq=$('solarSequence'),prev=$('seriesPrev'),next=$('seriesNext'),play=$('seriesPlay'),msg=$('seriesMessage'),
       strip=$('seriesStrip'),reduce=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
 let pos=-1,playing=false,waiting=false,timer=null,generation=0,pendingImage=null;
 function syncSequence(){
   prev.disabled=waiting||pos<=0;next.disabled=waiting||pos===SOLAR_SERIES.length-1;
   play.disabled=waiting&&!playing;
   $('seriesPlayText').textContent=playing?'Пауза':pos===SOLAR_SERIES.length-1?'Сначала':'Смотреть';
   $('seriesPlayIcon').textContent=playing?'Ⅱ':'▶';
   $('seriesPosition').textContent=pos<0?'Серия 171 Å':'Кадр '+(pos+1)+' из '+SOLAR_SERIES.length;
   const utc=SOLAR_SERIES[pos]?.utc||'',time=$('seriesTime');
   if(utc)time.dateTime=utc;else time.removeAttribute('datetime');
   time.textContent=utc?utc.slice(11,19)+' UTC':'';
   for(let j=0;j<strip.children.length;j++)strip.children[j].classList.toggle('current',j===pos);
 }
 function stopSequence(){
   generation++;
   if(timer!==null)clearTimeout(timer);timer=null;playing=false;waiting=false;
   // Only clear the still-detached prefetch. Never clear the visible frame:
   // it is the user's last good image even if the next request fails.
   if(pendingImage){const im=pendingImage;pendingImage=null;im.removeAttribute('src');}
   syncSequence();
 }
 function leaveSequence(){stopSequence();seq.open=false;msg.textContent='';}
 function planStep(){
   if(!playing||waiting)return;
   if(!seq.open||document.hidden||pos>=SOLAR_SERIES.length-1){stopSequence();return;}
   const sec=(Date.parse(SOLAR_SERIES[pos+1].utc)-Date.parse(SOLAR_SERIES[pos].utc))/1000;
   // Approximate 600× playback; allow time for slower readers, never autoplay.
   timer=setTimeout(()=>{timer=null;if(playing&&seq.open&&!document.hidden)loadStep(pos+1);else stopSequence();},sec*1000/(reduce?.matches?300:600));
 }
 function loadStep(i){
   if(i<0||i>=SOLAR_SERIES.length||!seq.open)return;
   const f=SOLAR_SERIES[i],ticket=++generation;
   const accept=ready=>{
     if(generation!==ticket||!seq.open)return;
     // A page suspension or modal dismissal may precede the visibility/toggle event.
     if(document.hidden||$('observatoryDialog').open===false){stopSequence();return;}
     pos=i;waiting=false;msg.textContent='';
     if(ready||frame!==f||failed)setFrame(f,true,ready);
     syncSequence();planStep();
   };
   if(f===frame&&!failed&&mount.getAttribute('aria-busy')==='false'){accept(null);return;}
   waiting=true;syncSequence();msg.textContent='Загружаем кадр '+(i+1)+'…';
   const im=document.createElement('img');im.decoding='async';pendingImage=im;
   const release=()=>{if(pendingImage===im)pendingImage=null;};
   im.onload=()=>{release();accept(im);};
   im.onerror=()=>{release();if(generation!==ticket||!seq.open)return;stopSequence();msg.textContent='Кадр не загрузился. Повторите шаг.';};
   im.src=f.src;
 }
 seq.addEventListener('toggle',()=>{
   stopSequence();msg.textContent='';
   if(seq.open){pos=SOLAR_SERIES.indexOf(frame);if(pos!==0)pos=-1;syncSequence();loadStep(0);}
 });
 prev.onclick=()=>{stopSequence();loadStep(pos-1);};
 next.onclick=()=>{stopSequence();loadStep(pos+1);};
 play.onclick=()=>{if(playing){stopSequence();msg.textContent='';return;}
   playing=true;syncSequence();if(pos<0||pos===SOLAR_SERIES.length-1)loadStep(0);else planStep();
 };
 reduce?.addEventListener?.('change',()=>{if(playing){stopSequence();msg.textContent='';}});
 function suspend(){stopSequence();msg.textContent='';resetDrag();}
 document.addEventListener?.('visibilitychange',()=>{if(document.hidden)suspend();});
 globalThis.addEventListener?.('pagehide',suspend);
 $('observatoryDialog').addEventListener('close',()=>{leaveSequence();resetDrag();});
 return {show:()=>setFrame(frame||views[0],failed)};
}
