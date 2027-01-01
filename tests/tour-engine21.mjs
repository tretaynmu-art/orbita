import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createTourEngine,validTour} from '../dist/tour-engine.js';
import {bodies} from '../dist/data.js';

function setup(options={}) {
  const x = {now:0, serial:0, timers:new Map(), log:[], visits:[], states:[], reduced:false, hidden:false, selected:'earth'};
  const listeners = new Set();
  x.visibility = {
    addEventListener(name,fn){assert.equal(name,'visibilitychange');listeners.add(fn);},
    removeEventListener(name,fn){assert.equal(name,'visibilitychange');listeners.delete(fn);}
  };
  x.show = visible => {x.hidden = !visible; for(const h of listeners) h();};
  x.listening = () => listeners.size;
  x.scheduler = {
    now:()=>x.now,
    setTimeout(fn,dt){ x.timers.set(++x.serial,{fn,at:x.now+dt}); return x.serial; },
    clearTimeout(id){x.timers.delete(id);}
  };
  x.advance = dt => {
    const end = x.now + dt;
    for(;;) {
      const first = [...x.timers.entries()].sort((a,b)=>a[1].at-b[1].at)[0];
      if(!first || first[1].at>end) break;
      x.now=first[1].at;x.timers.delete(first[0]);first[1].fn();
    }
    x.now=end;
  };
  x.scene = {
    startVoyage(destination,callback){
      x.log.push(destination);
      if(x.busy||x.refuse)return false;
      const t=x.busy={destination,source:x.selected,callback,progress:0};
      x.event=(phase,reason)=>t.callback({source:t.source,destination:t.destination,progress:t.progress,phase,reason});
      if(!x.noReport)x.event('playing');
      if(x.immediate)this.finishVoyage(x.immediateReason);
      return true;
    },
    pauseVoyage(reason){if(!x.busy)return false;x.event('paused',reason);return true;},
    resumeVoyage(){if(!x.busy||x.hidden)return false;if(x.reduced)return this.finishVoyage('reduced');x.event('playing');return true;},
    finishVoyage(reason){if(!x.busy)return false;const b=x.busy;x.busy=null;x.selected=b.destination;b.progress=1;x.event('arrived',reason);return true;},
    cancelVoyage(reason){if(!x.busy)return false;x.busy=null;x.event('cancelled',reason);return true;}
  };
  x.engine=createTourEngine({scene:()=>x.scene, hidden:()=>x.hidden,reduced:()=>x.reduced,visibilityTarget:x.visibility,dwellMs:3500,scheduler:x.scheduler,
    onArrival:id=>x.visits.push(id),onState:s=>x.states.push(s),...options});
  return x;
}
const trip=['saturn','earth','moon','sun'];
test('tour validation: all 810 valid two-stop combinations, origin exclusion, revisits, bounds and holes',()=>{
 let n=0;
 for(const {id:a} of bodies)for(const {id:b} of bodies)for(const {id:c} of bodies){const good=a!==b&&b!==c;assert.equal(validTour(a,[b,c]),good);n+=+good;}
 assert.equal(n,810);
 for(const a of [null,'moon','',['moon'],[],new Array(2),['moon',''],['moon','pluto'],['earth','moon'],['moon','moon'],Array(10).fill('moon')])assert.equal(validTour('earth',a),false);
 assert.equal(validTour('pluto',['moon','sun']),false);
 assert.equal(validTour('earth',['moon','earth','moon','earth','moon','earth','moon','earth','moon']),true);
});
test('start rejects invalid/busy route; snapshots and itinerary are immutable',()=>{
 const x=setup(), e=x.engine, stops=trip.slice();
 assert.equal(e.state,null);assert.equal(e.next(),false);assert.equal(e.start('earth',['moon']),false);assert.equal(e.state,null);
 assert.ok(e.start('earth',stops));stops[0]='mars';assert.deepEqual(e.state.stops,trip);
 assert.ok(Object.isFrozen(e.state)&&Object.isFrozen(e.state.stops));assert.equal(e.start('earth',['moon','sun']),false);
 assert.equal(e.state.source,'earth');assert.equal(e.state.origin,'earth');assert.equal(e.state.index,0);assert.equal(e.state.total,4);
});
test('four-stop film uses existing renderer, references actual prior stop and never calls date/scale/selection',()=>{
 const x=setup(),e=x.engine;for(const k of ['setEpoch','setScale','select'])x.scene[k]=()=>assert.fail(k);
 assert.ok(e.start('earth',trip));
 trip.forEach((destination,i)=>{
   assert.equal(e.state.index,i);assert.equal(e.state.destination,destination);
   assert.equal(e.state.source,i?trip[i-1]:'earth');assert.equal(x.selected,e.state.source);
   x.busy.progress=.42;x.event('playing');assert.equal(e.state.progress,.42);
   assert.ok(x.scene.finishVoyage());assert.equal(e.state.lastReached,destination);assert.equal(e.state.progress,1);
   if(i<3){assert.equal(e.state.phase,'stop');assert.equal(x.timers.size,1);x.advance(3499);assert.equal(e.state.index,i);x.advance(1);assert.equal(x.timers.size,0);}
 });
 assert.equal(e.state.phase,'complete');assert.equal(x.selected,'sun');assert.deepEqual(x.visits,trip);assert.deepEqual(x.log,trip);
 assert.equal(e.active,false);assert.equal(x.timers.size,0);assert.equal(e.next(),false);
});
test('pause/resume preserves a partially consumed dwell, repeat pause does not consume any time',()=>{
 const x=setup(),e=x.engine;e.start('earth',trip);e.next();x.advance(1100);e.pause();assert.equal(e.state.phase,'paused-stop');assert.equal(e.state.reason,'user');
 assert.equal(e.pause(),false);x.advance(15000);assert.equal(x.timers.size,0);e.resume();x.advance(2399);assert.equal(e.state.index,0);x.advance(1);assert.equal(e.state.index,1);
});
test('pause/resume flight, renderer-reported progress is monotonic, invalid and duplicate samples ignored',()=>{
 const x=setup(),e=x.engine;e.start('earth',trip);x.busy.progress=.4;x.event('playing');
 const before=x.states.length;
 for(const p of [NaN,.2,undefined,.4,Infinity]){x.busy.progress=p;x.event('playing');}
 assert.equal(x.states.length,before);e.pause('dialog');assert.equal(e.state.phase,'paused-flight');assert.equal(e.state.reason,'dialog');
 e.resume();assert.equal(e.state.phase,'flying');assert.equal(e.state.progress,.4);e.next();assert.equal(e.state.phase,'stop');
});
test('hidden flight and stop pause; never restart on visibility alone; refuse hidden start, next and resume',()=>{
 const x=setup(),e=x.engine;x.show(false);assert.equal(e.start('earth',trip),false);
 x.show(true);e.start('earth',trip);x.show(false);assert.equal(e.state.phase,'paused-flight');assert.equal(e.resume(),false);assert.equal(e.next(),false);x.show(true);assert.equal(e.state.phase,'paused-flight');
 e.resume();e.next();x.advance(900);x.show(false);assert.equal(e.state.phase,'paused-stop');assert.equal(e.state.reason,'hidden');x.advance(9999);x.show(true);assert.equal(e.state.phase,'paused-stop');e.resume();x.advance(2599);assert.equal(e.state.index,0);x.advance(1);assert.equal(e.state.index,1);
});
test('late hidden status without visibility event cannot autoplay another leg',()=>{
 const x=setup(),e=x.engine;e.start('earth',trip);e.next();x.hidden=true;x.advance(40000);
 assert.deepEqual(x.log,['saturn']);assert.equal(e.state.phase,'paused-stop');assert.equal(e.state.reason,'hidden');
});
test('manual stop remains until explicit action; action advances one leg even on instantaneous renderer',()=>{
 const x=setup(),e=x.engine;x.immediate=true;assert.ok(e.start('earth',trip,{manual:true}));
 assert.deepEqual(x.visits,['saturn']);assert.equal(e.state.reason,'manual');assert.equal(x.timers.size,0);x.advance(90000);
 e.resume();assert.equal(e.state.index,1);e.next();assert.equal(e.state.index,2);e.next();assert.deepEqual(x.visits,trip);assert.equal(e.state.phase,'complete');
});
test('reduced motion & scene motion pause: no recursive scene starts, per-stop explicit advancement',()=>{
 for(const mode of ['os','renderer']){
   const x=setup(),e=x.engine;x.immediate=true;if(mode==='os')x.reduced=true;else x.immediateReason='reduced';
   e.start('earth',trip);x.advance(90000);assert.equal(e.state.phase,'paused-stop');assert.equal(e.state.reason,'reduced-motion');assert.deepEqual(x.log,['saturn']);
   for(let i=1;i<trip.length;i++){assert.ok(e.resume());assert.deepEqual(x.log,trip.slice(0,i+1));assert.equal(x.timers.size,0);}
   assert.equal(e.state.phase,'complete');
 }
});
test('turning on reduced motion during a dwell prevents the upcoming automatic leg',()=>{
 const x=setup(),e=x.engine;e.start('earth',trip);e.next();x.reduced=true;x.advance(3500);
 assert.equal(e.state.phase,'paused-stop');assert.equal(e.state.reason,'reduced-motion');assert.equal(x.log.length,1);e.next();assert.equal(x.log.length,2);
});
test('skip means arrive at this stop; next while dwelling departs, cancelling the old timeout',()=>{
 const x=setup(),e=x.engine;e.start('earth',trip);assert.ok(e.next());assert.equal(e.state.index,0);assert.equal(e.state.phase,'stop');
 const old=[...x.timers.values()][0].fn;assert.ok(e.next());assert.equal(e.state.phase,'flying');assert.equal(x.timers.size,0);old();assert.equal(e.state.index,1);
});
test('cancel restores previous reached selection; ignore stale same-pair callbacks after restart',()=>{
 const x=setup(),e=x.engine;e.start('earth',trip);const stale=x.event;e.cancel('navigation');assert.equal(e.state.reason,'navigation');assert.equal(x.busy,null);assert.equal(e.state.lastReached,'earth');
 e.start('earth',trip);stale('arrived');assert.equal(e.state.phase,'flying');assert.deepEqual(x.visits,[]);e.next();e.next();e.cancel();assert.equal(x.selected,'saturn');assert.equal(e.state.lastReached,'saturn');x.advance(99000);assert.deepEqual(x.visits,['saturn']);
});
test('cancel during dwell removes the only timer; new tour cannot be advanced by old callback',()=>{
 const x=setup(),e=x.engine;e.start('earth',trip);e.next();const old=[...x.timers.values()][0].fn;e.cancel();assert.equal(x.timers.size,0);assert.ok(e.start('saturn',['earth','moon']));old();assert.equal(e.state.phase,'flying');assert.equal(e.state.index,0);assert.equal(e.state.destination,'earth');
});
test('external renderer cancellation ends route & discards late duplicate arrival',()=>{
 const x=setup(),e=x.engine;e.start('earth',trip);x.scene.cancelVoyage('context');assert.equal(e.state.phase,'cancelled');assert.equal(e.state.reason,'context');
 x.event('arrived');assert.deepEqual(x.visits,[]);assert.equal(x.timers.size,0);
});
test('renderer refusal on first or later leg retains prior selection without cancelling a foreign flight',()=>{
 const x=setup(),e=x.engine;let cancelCalls=0;x.scene.cancelVoyage=()=>{cancelCalls++;return false;};x.refuse=true;
 assert.equal(e.start('earth',trip),false);assert.equal(e.state.phase,'error');assert.equal(cancelCalls,0);x.refuse=false;
 e.start('earth',trip);e.next();x.refuse=true;x.advance(3500);assert.equal(e.state.phase,'error');assert.equal(e.state.lastReached,'saturn');assert.equal(x.timers.size,0);assert.equal(cancelCalls,0);
});
test('missing renderer or exception covered; can restart after failure',()=>{
 let x=setup({scene:()=>null});assert.equal(x.engine.start('earth',trip),false);assert.equal(x.engine.state.phase,'error');
 x=setup();x.scene.startVoyage=()=>{throw Error('lost context');};assert.equal(x.engine.start('earth',trip),false);assert.equal(x.engine.state.reason,'renderer');
 x=setup();x.engine.start('earth',trip);x.scene.resumeVoyage=()=>{throw Error('renderer');};x.engine.pause();assert.equal(x.engine.resume(),false);assert.equal(x.engine.state.phase,'error');assert.equal(x.busy,null);
});
test('silent start accepted; wrong pair and duplicate terminal reports ignored',()=>{
 const x=setup(),e=x.engine;x.noReport=true;e.start('earth',trip);assert.equal(x.states.length,1);x.busy.callback({phase:'arrived',source:'mars',destination:'saturn'});assert.equal(e.state.phase,'flying');
 x.busy.callback({phase:'arrived',source:'earth',destination:'moon'});assert.equal(e.state.phase,'flying');e.next();x.event('arrived');assert.deepEqual(x.visits,['saturn']);
});
test('reentrant cancellation from host arrival never arms a stale dwell; failed host selection is terminal',()=>{
 let x=setup({onArrival:()=>x.engine.cancel('navigation')});x.engine.start('earth',trip);x.engine.next();assert.equal(x.engine.state.phase,'cancelled');assert.equal(x.timers.size,0);
 x=setup({onArrival:()=>{throw Error('card');}});x.engine.start('earth',trip);x.engine.next();assert.equal(x.engine.state.phase,'error');assert.equal(x.engine.state.reason,'selection');assert.equal(x.timers.size,0);
});
test('dispose cleans listeners, cancels owned flight/dwell and permanently rejects work',()=>{
 for(const inDwell of [true,false]){
   const x=setup(),e=x.engine;e.start('earth',trip);if(inDwell)e.next();const stale=x.event;e.dispose();assert.equal(e.state.phase,'cancelled');assert.equal(e.state.reason,'disposed');
   assert.equal(x.listening(),0);assert.equal(x.timers.size,0);assert.equal(x.busy,null);assert.equal(e.active,false);stale('arrived');assert.equal(e.state.phase,'cancelled');
   e.dispose();assert.equal(e.start(x.selected,['moon','sun']),false);assert.equal(e.next(),false);
 }
});
test('pagehide freezes a dwell even without document visibilitychange, and cleans up listener',()=>{
 const target=new EventTarget(), x=setup({pageTarget:target}),e=x.engine;e.start('earth',trip);e.next();x.advance(400);target.dispatchEvent(new Event('pagehide'));
 assert.equal(e.state.phase,'paused-stop');assert.equal(e.state.reason,'pagehide');assert.equal(x.timers.size,0);x.advance(10000);target.dispatchEvent(new Event('pageshow'));assert.equal(e.state.phase,'paused-stop');
 e.resume();x.advance(3099);assert.equal(x.log.length,1);x.advance(1);assert.equal(x.log.length,2);
 target.dispatchEvent(new Event('pagehide'));assert.equal(e.state.phase,'paused-flight');e.dispose();target.dispatchEvent(new Event('pagehide'));assert.equal(e.state.reason,'disposed');
});
test('new reduced-motion preference immediately disarms dwell; turning it off never moves the camera',()=>{
 const target=new EventTarget(), x=setup({motionTarget:target}),e=x.engine;const change=val=>{x.reduced=val;target.dispatchEvent(Object.assign(new Event('change'),{matches:val}));};
 e.start('earth',trip);e.next();change(true);assert.equal(e.state.phase,'paused-stop');assert.equal(e.state.reason,'reduced-motion');assert.equal(x.timers.size,0);
 change(false);x.advance(10000);assert.equal(x.log.length,1);e.next();change(true);assert.equal(e.state.phase,'paused-flight');e.dispose();change(false);assert.equal(e.state.reason,'disposed');
});
