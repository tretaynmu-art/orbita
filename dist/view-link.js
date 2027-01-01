import {isSelectableDate} from './epoch-ui.js';
const IDS=new Set(['sun','mercury','venus','earth','moon','mars','jupiter','saturn','uranus','neptune']);
const SCALES=new Set(['overview','real']),VIEWS=new Set(['body','system','pair']);
export function normaliseView(value){
 if(!value||!IDS.has(value.selected)||!SCALES.has(value.scale)||!VIEWS.has(value.view))return null;
 if(value.view==='pair'&&!['earth','moon'].includes(value.selected))return null;
 if(value.epoch!==null&&!isSelectableDate(value.epoch))return null;
 const reference=IDS.has(value.reference)&&value.reference!==value.selected?value.reference:null;
 return {selected:value.selected,scale:value.scale,view:value.view,epoch:value.epoch,reference};
}
export function encodeView(value){
 const v=normaliseView(value);if(!v)throw new TypeError('Invalid view');
 const p=new URLSearchParams({v:'1',body:v.selected,scale:v.scale,mode:v.view});
 if(v.epoch)p.set('date',v.epoch);if(v.reference)p.set('ref',v.reference);
 return '#'+p.toString();
}
export function decodeView(hash){
 if(typeof hash!=='string'||hash.length>256||!hash.startsWith('#v=1&'))return null;
 const p=new URLSearchParams(hash.slice(1));
 if(p.get('v')!=='1'||[...p.keys()].some(k=>!['v','body','scale','mode','date','ref'].includes(k)||p.getAll(k).length!==1))return null;
 return normaliseView({selected:p.get('body'),scale:p.get('scale'),view:p.get('mode'),epoch:p.get('date'),reference:p.get('ref')});
}
export function makeViewLink(base,value){
 const url=new URL(base);url.search='';url.hash=encodeView(value);return url.href;
}
