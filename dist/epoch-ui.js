import {EPHEMERIS_START, EPHEMERIS_END, loadEphemeris, positionsForDate} from './ephemeris.js';

const DAY=86400000;
export function isSelectableDate(s,lo=EPHEMERIS_START,hi=EPHEMERIS_END){
 if(typeof s!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(s)||s<lo||s>hi)return false;
 const d=new Date(s+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s;
}
export function stepDate(s,n){
 if(!isSelectableDate(s)||!Number.isSafeInteger(n))return '';
 const ms=Date.parse(s+'T00:00:00Z')+n*DAY;
 return ms<Date.parse(EPHEMERIS_START+'T00:00:00Z')||ms>Date.parse(EPHEMERIS_END+'T00:00:00Z')?'':new Date(ms).toISOString().slice(0,10);
}
export function shortDate(s){const p=s.split('-');return p.length===3?p[2]+'.'+p[1]+'.'+p[0]:'';}

/** The calendar only stages an epoch. Explicit Apply or a shared dated view loads
 * the daily data once; inline steps then read one record synchronously. */
export function attachEpochUI({$,openDialog,scene,onApply,onPlay}){
 const dlg=$('epochDialog'),btn=$('epochBtn'),date=$('epochDate'),apply=$('applyEpoch'),undo=$('clearEpoch'),msg=$('epochFeedback');
 const strip=$('epochStrip'),back=$('epochStepBack'),next=$('epochStepForward'),announcement=$('epochStepAnnouncement');
 const play=$('epochPlay'),stride=$('epochStride'),doc=dlg.ownerDocument,host=doc?.defaultView??globalThis;
 let active=null,busy=false,op=0,table=null,keepView=false,playing=false,timer=null;
 // Called by explicit playback only. No interpolation: each date is one exact table row.
 const strideDays=()=>[1,7,30].includes(Number(stride.value))?Number(stride.value):7;
 function syncPlay(){
  play.hidden=!active;play.setAttribute('aria-pressed',String(playing));
  const atEnd=!!active&&active>=EPHEMERIS_END;
  play.setAttribute('aria-disabled',String(!active||atEnd));
  const n=strideDays(),label=atEnd?'Конец таблицы положений':playing?'Пауза: остановить ход времени':'Запустить ход времени, шаг '+n+(n===1?' сутки':' суток');
  play.setAttribute('aria-label',label);play.title=label;
 }
 function pause(note=''){
  if(timer!==null){host.clearTimeout(timer);timer=null;}
  const was=playing;playing=false;syncPlay();
  if(was&&note)announcement.textContent=note;
 }
 function blocked(){return busy||dlg.open||doc?.hidden||doc?.body?.classList?.contains?.('clean-frame')||!!doc?.querySelector?.('dialog[open]');}
 function tick(){
  timer=null;if(!playing||!active||!table||blocked()){pause();return;}
  const iso=stepDate(active,strideDays())||EPHEMERIS_END;
  try{if(iso!==active)show(iso,false);}
  catch{pause('Не удалось показать следующий кадр.');return;}
  if(active>=EPHEMERIS_END){pause('Конец таблицы: '+shortDate(active)+'.');return;}
  schedule();
 }
 function schedule(){
  const reduce=host.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  timer=host.setTimeout(tick,reduce?1600:860);
 }
 play.onclick=()=>{
  if(playing){pause('Пауза: '+shortDate(active)+'.');return;}
  if(!active||!table||blocked()||active>=EPHEMERIS_END)return;
  onPlay?.();playing=true;syncPlay();announcement.textContent='Ход времени запущен.';schedule();
 };
 stride.addEventListener('change',()=>{pause();});
 doc?.addEventListener?.('visibilitychange',()=>{if(doc.hidden)pause();});
 doc?.addEventListener?.('beforetoggle',e=>{if(playing&&e.target?.tagName==='DIALOG'&&e.newState==='open')pause();},true);
 doc?.addEventListener?.('keydown',e=>{if(playing&&e.key==='Escape')pause('Пауза: '+shortDate(active)+'.');},true);
 host.addEventListener?.('pagehide',()=>pause());
 const today=()=>new Date().toISOString().slice(0,10);
 date.min=EPHEMERIS_START;date.max=EPHEMERIS_END;
 $('epochRange').textContent=shortDate(date.min)+' – '+shortDate(date.max);
 function sync(){
  const valid=isSelectableDate(date.value);
  apply.disabled=busy||!valid;$('epochPrev').disabled=busy||!valid||date.value<=date.min;
  $('epochNext').disabled=busy||!valid||date.value>=date.max;
  $('epochToday').disabled=busy||!isSelectableDate(today());
  date.disabled=busy;undo.hidden=!active;undo.disabled=busy;
  date.setAttribute('aria-invalid',String(!!date.value&&!valid));
  apply.textContent=busy?'Загружаем положения…':'Показать на дату';
 }
 function clearMessage(){msg.textContent=date.value&&!isSelectableDate(date.value)?'Выберите день из указанного диапазона.':'';sync();}
 function paint(){
  $('epochChipText').textContent=active?shortDate(active):'Дата';
  btn.dataset.dated=String(!!active);btn.title=active?'Изменить дату: '+shortDate(active)+' · 00:00 UTC':'Положения на выбранную дату';
  btn.setAttribute('aria-label',active?'Дата: '+shortDate(active)+', 00:00 UTC. Изменить дату':'Дата: выбрать положения планет');
  strip.dataset.active=String(!!active);syncPlay();
  back.hidden=next.hidden=!active;back.disabled=!active||active<=date.min;next.disabled=!active||active>=date.max;
  $('positionContext').textContent=active?'JPL Horizons · '+shortDate(active)+' · 00:00 UTC':'Учебная модель · Положения тел условные';
 }
 function open(trigger=btn,preserve=false){
  if(dlg.open)return;pause();
  op++;busy=false;keepView=preserve;const t=today();date.value=active||(isSelectableDate(t)?t:'');
  msg.textContent=active?'Показана дата: '+shortDate(active)+' · 00:00 UTC.':'Сейчас показана учебная схема.';
  sync();openDialog('epochDialog',trigger);btn.setAttribute('aria-expanded','true');
 }
 btn.onclick=()=>open();dlg.addEventListener('close',()=>{op++;busy=false;keepView=false;sync();btn.setAttribute('aria-expanded','false');});
 date.addEventListener('input',clearMessage);date.addEventListener('change',clearMessage);
 for(const [id,n] of [['epochPrev',-1],['epochNext',1]])$(id).onclick=()=>{const v=stepDate(date.value,n);if(v){date.value=v;clearMessage();}};
 $('epochToday').onclick=()=>{const t=today();if(isSelectableDate(t)){date.value=t;clearMessage();}};
 // isFirstOverview is deliberately false on inline steps, from a comparison, and on a shared view.
 function show(iso,isFirstOverview){
  const points=positionsForDate(table,iso);
  if(!scene()?.setEpoch?.(points,iso))throw new Error('epoch rejected');
  active=iso;onApply(iso,points,isFirstOverview);paint();return true;
 }
 function step(n){
  pause();if(!active||!table||busy||dlg.open)return false;
  const iso=stepDate(active,n);if(!iso)return false;
  try{
   show(iso,false);
   announcement.textContent=shortDate(iso)+' · 00:00 UTC';
   // An end-stop just became disabled. Keep keyboard navigation in the instrument.
   if((n<0&&back.disabled)||(n>0&&next.disabled))btn.focus?.({preventScroll:true});
   return true;
  }catch{announcement.textContent='Не удалось перейти на другой день. Выберите дату в календаре.';return false;}
 }
 back.onclick=()=>step(-1);next.onclick=()=>step(1);
 async function commit(){
  const iso=date.value;if(busy||!isSelectableDate(iso)){clearMessage();return false;}
  const token=++op;busy=true;msg.textContent='Читаем локальную таблицу эфемерид…';sync();
  try{
   const pack=table||await loadEphemeris();if(token!==op||!dlg.open)return false;
   table=pack;show(iso,!active&&!keepView);announcement.textContent='';dlg.close();return true;
  }catch{if(token===op)msg.textContent='Не удалось применить дату. Предыдущее положение сохранено; попробуйте ещё раз.';return false;}
  finally{if(token===op){busy=false;sync();}}
 }
 // Apply a validated dated link without opening a dialog or stealing focus.
 async function restoreDate(iso,{preserveView=true}={}){
  if(!isSelectableDate(iso)||dlg.open||busy)return false;pause();
  const token=++op;busy=true;
  try{
   const pack=table||await loadEphemeris();if(token!==op||dlg.open)return false;
   table=pack;return show(iso,!active&&!preserveView);
  }catch{return false;}finally{if(token===op){busy=false;sync();}}
 }
 apply.onclick=commit;date.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();commit();}});
 undo.onclick=()=>{if(busy||!scene()?.setEpoch?.(null,null))return;active=null;onApply(null,null,false);announcement.textContent='';paint();dlg.close();};
 paint();return {get date(){return active;},openForComparison:trigger=>open(trigger,true),restoreDate};
}
