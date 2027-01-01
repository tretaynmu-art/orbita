import {createTourEngine} from './tour-engine.js';

const PRESETS=Object.freeze({
  highlights:['saturn','earth','moon','sun'],
  inner:['mercury','venus','earth','mars'],
  giants:['jupiter','saturn','uranus','neptune']
});
const MIN=2,MAX=9;
const valid=(origin,stops,ids)=>stops.length>=MIN&&stops.length<=MAX&&stops.every((id,i)=>ids.has(id)&&id!==(i?stops[i-1]:origin));
const make=(tag,cls)=>{const e=document.createElement(tag);if(cls)e.className=cls;return e;};
const opt=(id,label)=>{const e=make('option');e.value=id;e.textContent=label;return e;};

/** Planner and HUD share the ordinary atlas selection. The engine is the sole
 * owner of timers, arrival and camera commands; the DOM is only a projection. */
export function attachTourPlanner({$,bodies,getState,scene,arrive,reduced,setFocus}){
  const byId=new Map(bodies.map(b=>[b.id,b])),name=id=>byId.get(id)?.name||'',
    select=$('tourPreset'),stopsEl=$('tourStops'),addTarget=$('tourAddTarget'),dwell=$('tourDwell'),start=$('voyageStart'),
    hud=$('voyageHud'),pause=$('voyagePause'),next=$('voyageFinish'),cancel=$('voyageCancel'),button=$('voyageBtn'),dialog=$('voyageDialog'),
    receipt=$('voyageReceipt'),note=$('voyageAnnounce'),progress=$('voyageProgress');
  let multi=false,preset='highlights',origin=null,stops=[],renderKey='',shownPct=-1,previousDwell=null;
  select.value=preset;dwell.value='auto';

  function installPreset(key){preset=key;stops=PRESETS[key].filter((id,i)=>i!==0||id!==origin);}
  function open(){
    const current=getState().selected;
    if(current!==origin){
      origin=current;
      if(preset!=='custom')installPreset(preset);
      else if(stops[0]===origin){
        stops=stops.slice(1);
        if(stops.length<MIN)stops.push(bodies.find(b=>b.id!==stops.at(-1)).id);
      }
    }
    if(!stops.length)installPreset('highlights');
    draw();
  }
  function draw(){
    const previousAdd=addTarget.value;
    select.value=preset;$('tourOrigin').textContent=name(origin);$('tourCount').textContent=stops.length+' из '+MAX;
    const rows=stops.map((id,i)=>{
      const row=make('li','tour-row'),marker=make('span','tour-marker'),portrait=make('img'),order=make('small'),pick=make('select');
      marker.setAttribute('aria-hidden','true');order.textContent=String(i+1);marker.append(portrait,order);
      portrait.src='./assets/ui/'+id+'.webp';portrait.alt='';portrait.width=portrait.height=28;
      pick.setAttribute('aria-label','Остановка '+(i+1));
      const prev=i?stops[i-1]:origin,nxt=stops[i+1];
      pick.replaceChildren(...bodies.filter(b=>b.id!==prev&&b.id!==nxt).map(b=>opt(b.id,b.name)));
      pick.value=id;pick.dataset.tourAction='pick';
      pick.onchange=()=>{const dest=pick.value;edit(stops.map((v,k)=>i===k?dest:v),i,'pick','Остановка '+(i+1)+': '+name(dest));};
      row.append(marker,pick);
      for(const [action,glyph,label] of [['up','↑','Переместить выше'],['down','↓','Переместить ниже'],['remove','×','Убрать']]){
        const b=make('button');b.type='button';b.textContent=glyph;b.dataset.tourAction=action;
        b.title=label;b.setAttribute('aria-label',label+': '+name(id)+', остановка '+(i+1));
        const values=[...stops];let index=i;
        if(action==='remove'){values.splice(i,1);index=Math.min(i,values.length-1);}
        else{index=i+(action==='up'?-1:1);if(index>=0&&index<values.length)[values[i],values[index]]=[values[index],values[i]];}
        b.disabled=index<0||index>=values.length||!valid(origin,values,byId);
        b.onclick=()=>{if(!b.disabled)edit(values,index,'pick',action==='remove'?'Остановка убрана: '+name(id):name(id)+': остановка '+(index+1));};
        row.append(b);
      }
      return row;
    });
    stopsEl.replaceChildren(...rows);
    const available=bodies.filter(b=>b.id!==stops.at(-1));
    addTarget.replaceChildren(...available.map(b=>opt(b.id,b.name)));
    addTarget.value=available.some(b=>b.id===previousAdd)?previousAdd:(available.find(b=>!stops.includes(b.id)&&b.id!==origin)||available[0]).id;
    $('tourAdd').disabled=addTarget.disabled=stops.length>=MAX;
  }
  function edit(values,index,focusAction,message){
    if(!valid(origin,values,byId))return;
    stops=[...values];preset='custom';draw();
    const row=stopsEl.children[index],el=row&&Array.from(row.children).find(e=>e.dataset?.tourAction===focusAction);
    if(el)setFocus(el);
    $('tourEditStatus').textContent=message;
  }
  select.onchange=()=>{
    if(select.value in PRESETS)installPreset(select.value);else preset='custom';
    draw();$('tourEditStatus').textContent='Маршрут: '+stops.map(name).join(', ');
  };
  $('tourAdd').onclick=()=>{if(!$('tourAdd').disabled)edit([...stops,addTarget.value],stops.length,'pick','Добавлена остановка: '+name(addTarget.value));};
  function showMode(isTour){
    multi=isTour;
    $('voyageSingle').hidden=multi;$('voyageTour').hidden=!multi;
    $('voyageModeSingle').setAttribute('aria-pressed',String(!multi));$('voyageModeTour').setAttribute('aria-pressed',String(multi));
    dialog.classList.toggle('tour-wide',multi);
    const flat=$('space').dataset.renderer==='2d';
    $('voyageTitle').textContent=multi?'Ваша экскурсия':'Куда летим?';
    $('voyageMotion').hidden=!reduced();
    $('voyageMotion').textContent=multi?'Уменьшение движения: переходы мгновенные. На каждой остановке нажмите «Дальше».':'Включено уменьшение движения: откроется сразу конечный вид.';
    $('tourDwellHint').textContent=reduced()?'При уменьшении движения автопереходы выключены.':'';
    if(reduced()){if(previousDwell===null)previousDwell=dwell.value;dwell.value='manual';dwell.disabled=true;}
    else{if(previousDwell!==null)dwell.value=previousDwell;previousDwell=null;dwell.disabled=false;}
    $('voyageError').textContent='';
    start.textContent=multi?'Начать экскурсию':reduced()?'Перейти без анимации':flat?'Показать маршрут':'Начать перелёт';
  }
  $('voyageModeSingle').onclick=()=>showMode(false);$('voyageModeTour').onclick=()=>{open();showMode(true);};
  function paint(s){
    if(!s)return;
    const {phase,destination,source,total,index,reason}=s,key=[phase,index,destination,reason].join(':'),flat=$('space').dataset.renderer==='2d';
    const terminal=['complete','error','cancelled'].includes(phase),stopped=phase==='stop'||phase==='paused-stop',paused=phase.startsWith('paused-');
    if(terminal){
      const inHud=hud.contains?.(document.activeElement);
      const msg=phase==='complete'?'Экскурсия завершена: '+name(s.lastReached)+'.':phase==='error'?'Экскурсия прервана: не удалось открыть следующий кадр.':'Экскурсия остановлена.';
      hud.hidden=true;button.hidden=false;$('hero').classList.toggle('voyage-active',false);note.textContent=msg;
      receipt.hidden=phase==='cancelled'||dialog.open;if(!receipt.hidden)receipt.textContent=msg;
      if(inHud&&!dialog.open)setFocus(button);renderKey='';return;
    }
    const pct=Math.max(0,Math.min(100,Math.round((index+(stopped?1:s.progress))/total*100)));
    if(pct!==shownPct||renderKey!==key){shownPct=pct;progress.value=pct;$('voyagePercent').textContent=pct+'%';}
    if(key===renderKey)return;renderKey=key;
    const held=phase==='paused-stop'&&['manual','reduced-motion'].includes(reason),count=(index+1)+' / '+total;
    hud.hidden=false;button.hidden=true;$('hero').classList.toggle('voyage-active',true);
    hud.setAttribute('aria-label','Управление экскурсией');progress.setAttribute('aria-label','Ход экскурсии');
    $('voyageState').textContent=(flat?'2D-схема':'3D-камера')+' · '+(stopped?'Остановка ':'Перелёт ')+count+(paused&&!held?' · пауза':'');
    $('voyageRoute').textContent=stopped?name(destination):name(source)+' → '+name(destination);
    $('voyageHint').textContent=stopped?byId.get(destination)?.facts?.[0]||name(destination):paused?(flat?'Перетаскивайте схему или меняйте масштаб.':'Потяните сцену для осмотра или используйте стрелки на ней.'):'Учебный маршрут · не полёт аппарата';
    pause.textContent=held?'Дальше':paused?'Продолжить':'Пауза';
    pause.setAttribute('aria-label',held?'Вылететь к следующей остановке':paused?'Продолжить экскурсию':'Поставить экскурсию на паузу');
    next.textContent=stopped?'Дальше':'К цели';next.title=stopped?'Вылететь к следующей остановке':'Сразу прибыть к текущей цели';
    // Hiding a focused element can synchronously blur it back to the body.
    // Move focus first, and only if this exact control is about to disappear.
    if(held&&document.activeElement===next)setFocus(pause);
    next.setAttribute('aria-label',next.title);next.hidden=held;hud.dataset.held=String(held);
    cancel.title='Завершить экскурсию у последнего посещённого объекта';cancel.textContent='Завершить';
    note.textContent=(stopped?'Остановка '+count+': '+name(destination):'Перелёт '+count+': '+name(source)+' → '+name(destination))+(held?'. Нажмите «Дальше».':paused?'. Пауза.':'');
  }
  const engine=createTourEngine({scene,onArrival:arrive,onState:paint,reduced,hidden:()=>!!document.hidden,dwellMs:3500});
  function begin(){
    origin=getState().selected;
    if(!valid(origin,stops,byId))return false;
    renderKey='';shownPct=-1;receipt.hidden=true;
    return engine.start(origin,[...stops],{manual:dwell.value==='manual'});
  }
  function resetTransport(){
    next.hidden=false;hud.dataset.held='false';hud.setAttribute('aria-label','Управление перелётом');progress.setAttribute('aria-label','Ход учебного перелёта');
    next.textContent='К цели';next.title='Сразу перейти к месту назначения';next.setAttribute('aria-label',next.title);
    cancel.title='Отменить перелёт и вернуть исходный вид';cancel.textContent='Отменить';
  }
  return {engine,begin,open,showMode,resetTransport,get multi(){return multi;}};
}
