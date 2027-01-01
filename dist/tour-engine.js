import {bodies} from './data.js';

const known = new Set(bodies.map(body => body.id));
const ongoing = new Set(['flying','paused-flight','stop','paused-stop']);
const defaultScheduler = {
  now: () => globalThis.performance.now(),
  setTimeout: (callback, ms) => globalThis.setTimeout(callback, ms),
  clearTimeout: handle => globalThis.clearTimeout(handle)
};

/** Two to nine destinations after the current selection. Visiting a body again
 * is fine after an intervening stop; adjacent identical endpoints are not. */
export function validTour(origin, stops) {
  if (!known.has(origin) || !Array.isArray(stops) || stops.length < 2 || stops.length > 9) return false;
  let previous = origin;
  for (const id of stops) {
    if (!known.has(id) || id === previous) return false;
    previous = id;
  }
  return true;
}

/** Orchestrates the renderer's existing one-leg presentation. Never writes
 * ephemerides, scale, camera coordinates, or the renderer's selected body.
 * The only timer is a cancellable, foreground-only dwell between legs. */
export function createTourEngine({
  scene, onArrival = () => {}, onState = () => {},
  visibilityTarget = globalThis.document, pageTarget = visibilityTarget?.defaultView || globalThis.window,
  motionTarget = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)'),
  hidden = () => !!visibilityTarget?.hidden,
  reduced = () => !!motionTarget?.matches,
  dwellMs = 3500, scheduler = defaultScheduler
}) {
  const fullDwell = Number.isFinite(dwellMs) && dwellMs > 0 ? dwellMs : 3500;
  let s = null, leg = null, timer = null, timerEpoch = 0, due = 0, remaining = 0, disposed = false;
  const active = () => !disposed && ongoing.has(s?.phase);
  const replace = patch => (s = Object.freeze({...s,...patch}));
  function publish(patch) { if (patch) replace(patch); onState(s); }

  function disarm() {
    ++timerEpoch;
    if (timer !== null) scheduler.clearTimeout(timer);
    timer = null;
  }
  function waitReason() { return hidden() ? 'hidden' : reduced() ? 'reduced-motion' : s.manual ? 'manual' : ''; }
  function arm() {
    disarm();
    if (s.phase !== 'stop') return;
    const token = timerEpoch;
    due = scheduler.now() + remaining;
    timer = scheduler.setTimeout(() => {
      if (token !== timerEpoch || s.phase !== 'stop') return;
      timer = null;
      const reason = waitReason();
      if (reason) { remaining = fullDwell; publish({phase:'paused-stop',reason}); }
      else depart(s.index + 1);
    }, remaining);
  }
  function end(phase, reason) {
    const currentLeg = leg;
    leg = null;
    disarm();
    const terminal = replace({phase,reason});
    // Invalidate ownership before cancellation: both renderers report cancelled
    // synchronously and a queued callback from an old leg may still arrive.
    if (currentLeg) {
      try { currentLeg.renderer?.cancelVoyage?.(reason); } catch { /* Context may already be lost. */ }
    }
    if (s === terminal) publish();
  }
  function arrived(reason) {
    const {index,total,destination} = s;
    leg = null;
    disarm();
    remaining = fullDwell;
    const gate = waitReason() || (reason === 'reduced' ? 'reduced-motion' : '');
    const phase = index === total - 1 ? 'complete' : gate ? 'paused-stop' : 'stop';
    const arrivalState = replace({phase,reason:phase === 'paused-stop' ? gate : '',progress:1,lastReached:destination});
    // The renderer has selected this body already. Let the host sync the card
    // before showing the arrival receipt; never issue a second scene.select.
    try { onArrival(destination); } catch { if (s === arrivalState) end('error','selection'); return; }
    if (s !== arrivalState) return;
    if (phase === 'stop') arm();
    publish();
  }
  function depart(index) {
    disarm();
    const source = s.lastReached, destination = s.stops[index];
    const current = {renderer:null};
    leg = current;
    replace({index,source,destination,progress:0,phase:'flying',reason:''});
    let reported = false, ok = false;
    function event(e) {
      if (leg !== current || !e || e.destination !== destination || e.source !== source) return;
      if (e.phase === 'arrived') { reported = true; arrived(e.reason); return; }
      if (e.phase === 'cancelled') { leg = null; reported = true; end('cancelled',e.reason || 'renderer'); return; }
      if (e.phase !== 'playing' && e.phase !== 'paused') return;
      const progress = Number.isFinite(e.progress) ? Math.min(1,Math.max(s.progress,e.progress)) : s.progress;
      const phase = e.phase === 'paused' ? 'paused-flight' : 'flying';
      const reason = phase === 'paused-flight' ? (e.reason || 'user') : '';
      if (reported && s.phase === phase && s.progress === progress && s.reason === reason) return;
      reported = true;
      publish({phase,progress,reason});
    }
    try { current.renderer = scene(); ok = current.renderer?.startVoyage?.(destination,event) === true; }
    catch { if (leg === current) end('error','renderer'); return false; }
    if (!ok) {
      // Refusal means no ownership was acquired (another controller may own
      // the renderer). Do not cancel someone else's single-leg flight.
      if (leg === current) { leg = null; end('error','unavailable'); }
      return false;
    }
    if (leg === current && !reported) publish();
    return true;
  }
  function command(name, ...args) {
    const current = leg;
    if (!current) return false;
    try { return current.renderer?.[name]?.(...args) === true; }
    catch { if (leg === current) end('error','renderer'); return false; }
  }
  function pause(reason = 'user') {
    if (!active()) return false;
    if (s.phase === 'flying') return command('pauseVoyage',reason);
    if (s.phase !== 'stop') return false;
    remaining = Math.max(0,due - scheduler.now());
    disarm(); publish({phase:'paused-stop',reason}); return true;
  }
  function resume() {
    if (!active() || hidden()) return false;
    if (s.phase === 'paused-flight') return command('resumeVoyage');
    if (s.phase !== 'paused-stop') return false;
    if (s.manual || reduced() || s.reason === 'reduced-motion' || s.reason === 'manual') return depart(s.index + 1);
    replace({phase:'stop',reason:''}); arm(); publish(); return true;
  }
  function next() {
    if (!active() || hidden()) return false;
    if (s.phase === 'stop' || s.phase === 'paused-stop') return depart(s.index + 1);
    return command('finishVoyage','skip');
  }
  function cancel(reason = 'user') {
    if (!active()) return false;
    end('cancelled',reason); return true;
  }
  function visibility() { if (hidden()) pause('hidden'); }
  function pagehide() { pause('pagehide'); }
  function motionChanged(event) { if (event.matches) pause('reduced-motion'); }
  // Frozen/bfcached pages need not deliver a visibility event first.
  // Restoring the tab or disabling reduced motion must never auto-resume.
  visibilityTarget?.addEventListener?.('visibilitychange',visibility);
  pageTarget?.addEventListener?.('pagehide',pagehide);
  motionTarget?.addEventListener?.('change',motionChanged);
  return {
    get active() { return active(); },
    get state() { return s; },
    start(origin,stops,options = {}) {
      if (disposed || active() || hidden() || !validTour(origin,stops)) return false;
      s = Object.freeze({origin,stops:Object.freeze([...stops]),total:stops.length,lastReached:origin,manual:options?.manual === true});
      return depart(0);
    },
    pause,resume,next,cancel,
    dispose() {
      if (disposed) return;
      disposed = true;
      visibilityTarget?.removeEventListener?.('visibilitychange',visibility);
      pageTarget?.removeEventListener?.('pagehide',pagehide);
      motionTarget?.removeEventListener?.('change',motionChanged);
      if (ongoing.has(s?.phase)) end('cancelled','disposed');
      else disarm();
    }
  };
}
