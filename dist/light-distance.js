// Inputs are the simultaneous J2000 geometric positions returned by positionsForDate(), in km.
// Deliberately independent of the scene, its compressed coordinates, camera and orbit paths.
const ids = new Set(['sun','mercury','venus','earth','moon','mars','jupiter','saturn','uranus','neptune']);
export const C_KM_S = 299792.458; // Exact SI value, from BIPM's definition of the metre.
const vector = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
export function lightBetween(points, first, second) {
  if (!points || !ids.has(first) || !ids.has(second)) return null;
  const a = points[first], b = points[second];
  if (!vector(a) || !vector(b)) return null;
  let km;
  if ((first === 'earth' && second === 'moon') || (first === 'moon' && second === 'earth')) {
    if (!vector(points.moonRelative)) return null;
    km = Math.hypot(...points.moonRelative); // Use the original Earth-centred vector for this pair.
  } else {
    km = Math.hypot(a[0]-b[0], a[1]-b[1], a[2]-b[2]);
  }
  return Number.isFinite(km) ? {km, seconds: km / C_KM_S} : null;
}
const preciseSeconds = new Intl.NumberFormat('ru-RU', {maximumFractionDigits:2});
const wholeKm = new Intl.NumberFormat('ru-RU', {maximumFractionDigits:0});
export function formatLightTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '';
  if (seconds < 10) return preciseSeconds.format(seconds)+' с';
  const rounded=Math.round(seconds), h=Math.floor(rounded/3600), m=Math.floor(rounded/60)%60, s=rounded%60;
  return (h?h+' ч ':'')+(h||m?m+' мин ':'')+s+' с';
}
export const formatPairKm = km => Number.isFinite(km) && km>=0 ? wholeKm.format(km)+' км' : '';
