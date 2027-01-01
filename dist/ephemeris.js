// Direct geometric NASA/JPL Horizons positions. One row per UTC midnight.
// Public functions return kilometres in the right-handed ecliptic J2000 frame.
// Read the compact local asset only on demand; never extrapolate or simulate dates.
export const EPHEMERIS_START='2025-01-01', EPHEMERIS_END='2028-12-31';
export const EPHEMERIS_TARGETS=Object.freeze(['mercury','venus','earth','mars','jupiter','saturn','uranus','neptune','moonRelative']);
const DAY=86400000, FIRST=Date.parse(EPHEMERIS_START+'T00:00:00Z'), DAYS=1+(Date.parse(EPHEMERIS_END+'T00:00:00Z')-FIRST)/DAY;
let pending;
export function decodeEphemeris(buffer){
  if (!(buffer instanceof ArrayBuffer)||buffer.byteLength!==16+DAYS*EPHEMERIS_TARGETS.length*24)throw new Error('Неверный размер таблицы Horizons');
  const view=new DataView(buffer);
  if (String.fromCharCode(...new Uint8Array(buffer,0,8))!=='ORBHOR16'||view.getUint32(8,true)!==DAYS||view.getUint32(12,true)!==EPHEMERIS_TARGETS.length)throw new Error('Неизвестный формат таблицы Horizons');
  return view;
}
export function loadEphemeris(){
  if(!pending) pending=fetch('./assets/horizons16.bin').then(async response=>{
    if(!response.ok)throw new Error('Не удалось загрузить таблицу Horizons');
    return decodeEphemeris(await response.arrayBuffer());
  }).catch(err=>{pending=undefined;throw err;});
  return pending;
}
export function positionsForDate(data,date){
  if (typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw new RangeError('Требуется календарная дата ГГГГ-ММ-ДД');
  const ms=Date.parse(date+'T00:00:00Z'), index=(ms-FIRST)/DAY;
  if (!Number.isInteger(index)||index<0||index>=DAYS||new Date(ms).toISOString().slice(0,10)!==date)throw new RangeError('Дата вне таблицы Horizons');
  if (!(data instanceof DataView)||data.byteLength!==16+DAYS*EPHEMERIS_TARGETS.length*24)throw new Error('Таблица Horizons не загружена');
  const out={sun:[0,0,0]};
  let offset=16+index*EPHEMERIS_TARGETS.length*24;
  for (const key of EPHEMERIS_TARGETS){
    const vector=[data.getFloat64(offset,true),data.getFloat64(offset+8,true),data.getFloat64(offset+16,true)];
    if(!vector.every(Number.isFinite))throw new Error('Повреждён вектор Horizons');
    out[key]=vector; offset+=24;
  }
  out.moon=out.earth.map((v,i)=>v+out.moonRelative[i]);
  return out;
}
