import {formatLightTime} from './light-distance.js';
export const DEMO_MS=4000;
export function signalProgress(elapsed,seconds){
 const fraction=Math.min(1,Math.max(0,elapsed/DEMO_MS));
 return {fraction,seconds:fraction*seconds};
}
export function attachLightSignal($){
 const el=$('signalDemo'),btn=$('signalPlay'),dot=$('signalDot'),trail=$('signalTrail'),out=$('signalClock'),status=$('signalStatus');
 let current=null,elapsed=0,start=null,frame=null,running=false;
 const cancel=()=>{if(frame!==null&&typeof cancelAnimationFrame==='function')cancelAnimationFrame(frame);frame=null;running=false;start=null;};
 const paint=()=>{const p=signalProgress(elapsed,current?.seconds??0),x=24+252*p.fraction;dot.setAttribute('cx',String(x));trail.setAttribute('x2',String(x));out.textContent=formatLightTime(p.seconds);el.dataset.state=running?'playing':elapsed>=DEMO_MS?'complete':elapsed>0?'paused':'ready';};
 function reset(){cancel();elapsed=0;paint();btn.textContent='Пустить свет';status.textContent='';}
 function finish(){cancel();elapsed=DEMO_MS;paint();btn.textContent='Повторить';status.textContent='Свет достиг второго объекта по условной траектории.';}
 function tick(now){if(!running)return;if(document.hidden){pause();return;}start??=now-elapsed;elapsed=Math.min(DEMO_MS,now-start);paint();if(elapsed>=DEMO_MS){finish();return;}frame=requestAnimationFrame(tick);}
 function pause(){if(!running)return;cancel();paint();el.dataset.state='paused';btn.textContent='Продолжить';status.textContent='Пауза.';}
 btn.onclick=()=>{
  if(!current)return;
  if(running){pause();return;}
  if(elapsed>=DEMO_MS)reset();
  if(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches||typeof requestAnimationFrame!=='function'){finish();return;}
  if(document.hidden)return;
  running=true;start=null;btn.textContent='Пауза';status.textContent='Свет в пути.';paint();frame=requestAnimationFrame(tick);
 };
 document.addEventListener?.('visibilitychange',()=>{if(document.hidden)pause();});
 globalThis.addEventListener?.('pagehide',pause);
 globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.addEventListener?.('change',e=>{if(e.matches&&running)finish();});
 $('detailsDialog').addEventListener?.('close',reset);
 $('sizeCompare').addEventListener?.('toggle',()=>{if(!$('sizeCompare').open)pause();});
 return {pause,setPair(result,a,b,epoch){
  const key=result?epoch+':'+a.id+':'+b.id:'';
  if(current?.key===key)return;
  current=result?{key,seconds:result.seconds}:null;
  el.hidden=!current;
  if(current){$('signalFrom').textContent=a.name;$('signalTo').textContent=b.name;$('signalOrigin').setAttribute('fill',a.color);$('signalDest').setAttribute('fill',b.color);}
  reset();
 }};
}
