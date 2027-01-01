import {attachTourPlanner} from './tour-planner.js';
/** Camera-tour controls. Only renderer events own the progress clock; while
 * travelling the ordinary selection remains the departure until arrival. */
export function attachVoyageUI({$,bodies,getState,scene,openDialog,arrive,pauseTime,shortDate,reduced=()=>false}){
  const button=$('voyageBtn'),dialog=$('voyageDialog'),target=$('voyageTarget'),start=$('voyageStart'),
    hud=$('voyageHud'),pauseButton=$('voyagePause'),progress=$('voyageProgress'),hero=$('hero'),
    note=$('voyageAnnounce'),receipt=$('voyageReceipt'),byId=new Map(bodies.map(b=>[b.id,b]));
  const name=id=>byId.get(id)?.name||'',is2d=()=>$('space').dataset.renderer==='2d';
  let trip=null,generation=0,afterClose=null,lastDestination=null;
  function setFocus(el){if(el&&!el.hidden)el.focus?.({preventScroll:true});}
  const tour=attachTourPlanner({$,bodies,getState,scene,arrive,reduced,setFocus});
  function focusAfterClose(){if(!afterClose)return false;const el=afterClose;afterClose=null;setFocus(el);return true;}
  function setPicture(id,body){ const e=$(id);e.src='./assets/ui/'+body+'.webp'; }
  function newTarget(){
    if(!byId.has(target.value))return;
    setPicture('voyageToImage',target.value);$('voyageToName').textContent=name(target.value);
    $('voyagePreviewText').textContent=name(getState().selected)+' → '+name(target.value);
  }
  function open(){
    if(trip||tour.engine.active||dialog.open)return;
    const {selected,epoch}=getState();pauseTime?.();receipt.hidden=true;
    const other=bodies.filter(b=>b.id!==selected);
    target.replaceChildren(...other.map(b=>{const o=document.createElement('option');o.value=b.id;o.textContent=b.name;return o;}));
    target.value=other.some(b=>b.id===lastDestination)?lastDestination:(selected==='earth'?'moon':'earth');
    setPicture('voyageFromImage',selected);$('voyageFromName').textContent=name(selected);newTarget();
    $('voyageDate').textContent=epoch?'Положения на '+shortDate(epoch)+' · 00:00 UTC, JPL Horizons':'Учебное расположение тел · дата не выбрана';
    $('voyageFormat').textContent=is2d()?'2D-схема':'3D-камера';
    $('voyageDescription').textContent=is2d()?'На паузе можно перемещать схему и менять её масштаб. Вращение 3D недоступно.':'На паузе можно вращать камеру и приближать объекты, затем продолжить с того же места.';
    start.textContent=reduced()?'Перейти без анимации':is2d()?'Показать маршрут':'Начать перелёт';
    $('voyageMotion').hidden=!reduced();$('voyageError').textContent='';
    if(tour.multi)tour.open();tour.showMode(tour.multi);
    openDialog('voyageDialog',button);button.setAttribute('aria-expanded','true');setFocus(tour.multi?$('tourPreset'):target);
  }
  function clear(){trip=null;hud.hidden=true;hero.classList.toggle('voyage-active',false);button.hidden=false;}
  function begin(){
    if(trip||tour.engine.active)return;
    if(tour.multi){
      if(!tour.begin()){$('voyageError').textContent='Не удалось начать экскурсию. Проверьте маршрут и попробуйте ещё раз.';return;}
      afterClose=tour.engine.active?pauseButton:button;dialog.close();return;
    }
    tour.resetTransport();
    const source=getState().selected,destination=target.value;
    if(trip||!byId.has(destination)||source===destination)return;
    lastDestination=destination;const token=++generation;
    trip={source,destination,phase:'starting',pct:-1};receipt.hidden=true;note.textContent='';
    $('voyageRoute').textContent=name(source)+' → '+name(destination);
    const onEvent=e=>{
      if(!trip||token!==generation||e.destination!==destination)return;
      const prev=trip.phase;
      if(e.phase==='cancelled'||e.phase==='arrived'){
        const priorFocus=document.activeElement,wasInHud=hud.contains?.(priorFocus),completed=e.phase==='arrived';
        clear();
        if(completed){progress.value=100;$('voyagePercent').textContent='100%';arrive(destination);}
        const message=completed?'Прибытие: '+name(destination):'Перелёт остановлен.';
        note.textContent=message;
        if(completed){receipt.textContent=message;receipt.hidden=false;}
        if(!dialog.open&&wasInHud)setFocus(button);return;
      }
      if(e.phase!=='playing'&&e.phase!=='paused')return;
      trip.phase=e.phase;
      const pct=Math.max(0,Math.min(100,Math.round((Number(e.progress)||0)*100)));
      if(pct!==trip.pct){trip.pct=pct;progress.value=pct;$('voyagePercent').textContent=pct+'%';}
      if(prev===e.phase)return;
      const paused=e.phase==='paused',flat=is2d();hud.hidden=false;button.hidden=true;hero.classList.toggle('voyage-active',true);
      $('voyageState').textContent=(flat?'2D-схема':'Движение камеры')+' · '+(paused?'пауза':'перелёт');
      $('voyageHint').textContent=paused?(flat?'Перетаскивайте схему или меняйте масштаб (+/−).':'Потяните сцену для осмотра или используйте стрелки на ней.'):'Учебный маршрут · не полёт аппарата';
      pauseButton.textContent=paused?'Продолжить':'Пауза';pauseButton.setAttribute('aria-label',paused?'Продолжить перелёт':'Поставить перелёт на паузу');
      note.textContent=paused?(flat?'Пауза. Можно перемещать схему и менять масштаб.':'Пауза. Можно осмотреться.'):(prev==='paused'?'Перелёт продолжен.':'Перелёт: '+name(source)+' → '+name(destination));
    };
    let ok=false;
    try{ok=scene()?.startVoyage?.(destination,onEvent)===true;}catch{/* A lost renderer can refuse a trip. */}
    if(!ok){generation++;clear();$('voyageError').textContent='Не удалось начать перелёт. Выберите другой объект или попробуйте ещё раз.';return;}
    afterClose=trip?pauseButton:button;dialog.close();
  }
  function pause(){if(tour.engine.active)return tour.engine.pause();return trip?.phase==='playing'&&!!scene()?.pauseVoyage?.();}
  function cancel(){if(tour.engine.active)return tour.engine.cancel();return trip?!!scene()?.cancelVoyage?.():false;}
  function dismissReceipt(){receipt.hidden=true;}
  button.onclick=open;start.onclick=begin;target.onchange=newTarget;
  pauseButton.onclick=()=>{if(tour.engine.active){if(tour.engine.state.phase.startsWith('paused-'))tour.engine.resume();else tour.engine.pause();return;}if(trip?.phase==='paused')scene()?.resumeVoyage?.();else pause();};
  $('voyageFinish').onclick=()=>{if(tour.engine.active){tour.engine.next();return;}if(trip)scene()?.finishVoyage?.();};$('voyageCancel').onclick=cancel;
  dialog.addEventListener('close',()=>button.setAttribute('aria-expanded','false'));
  return {pause,cancel,focusAfterClose,dismissReceipt,get active(){return !!trip||tour.engine.active;}};
}
