// Published bulk properties, not instantaneous positions or ephemerides. Local, no network fetch.
// JPL masses: source mantissa × 10^24 kg. Solar density: 1408 kg/m³ = 1.408 g/cm³.
export const SCIENCE_SOURCES=Object.freeze({
 "planets": {
  "title": "JPL SSD · Физические параметры планет",
  "url": "https://ssd.jpl.nasa.gov/planets/phys_par.html"
 },
 "satellites": {
  "title": "JPL SSD · Параметры спутников",
  "url": "https://ssd.jpl.nasa.gov/sats/phys_par/"
 },
 "moon": {
  "title": "NASA NSSDCA · Луна",
  "url": "https://nssdc.gsfc.nasa.gov/planetary/factsheet/moonfact.html"
 },
 "sun": {
  "title": "NASA NSSDCA · Солнце",
  "url": "https://nssdc.gsfc.nasa.gov/planetary/factsheet/sunfact.html"
 },
 "iau": {
  "title": "МАС · Номинальный солнечный радиус (B3)",
  "url": "https://www.iau.org/static/resolutions/IAU2015_English.pdf#page=7"
 }
});
const rows=[
  ["sun",695700,1.408,1.9884e+30,617.6,["sun","iau"],"Справочный радиус Солнца равен 695 700 км. То же число МАС принял как точное по определению для перевода единиц, а не как точный размер фотосферы в каждый момент."],
  ["mercury",2439.4,5.4289,3.30103e+23,4.25,["planets"],"При среднем диаметре лишь в 38 % земного средняя плотность Меркурия составляет около 98 % земной."],
  ["venus",6051.8,5.243,4.86731e+24,10.36,["planets"],"Средний диаметр Венеры составляет около 95 % земного, а масса — около 82 %."],
  ["earth",6371.0084,5.5134,5.97217e+24,11.19,["planets"],"Экваториальный радиус Земли примерно на 7 км больше среднего объёмного. Для сравнения дисков здесь используется именно средний."],
  ["moon",1737.4,3.344,7.346e+22,2.38,["satellites","moon"],"Диаметр Луны составляет примерно 27 % земного, а масса — лишь 1,23 % массы Земли."],
  ["mars",3389.5,3.934,6.41691e+23,5.03,["planets"],"Средний диаметр Марса немного больше половины земного, а масса составляет около 11 % земной."],
  ["jupiter",69911,1.3262,1.898125e+27,60.2,["planets"],"Средний диаметр Юпитера почти в 11 раз больше земного. Экваториальный диаметр ещё больше, поэтому важно сравнивать одинаковые определения."],
  ["saturn",58232,0.6871,5.68317e+26,36.09,["planets"],"Из восьми планет у Сатурна наименьшая средняя плотность: около 0,69 г/см³. Размер диска здесь указан без колец."],
  ["uranus",25362,1.27,8.68099e+25,21.38,["planets"],"Уран немного больше Нептуна по среднему диаметру, но менее массивен: у Нептуна выше средняя плотность."],
  ["neptune",24622,1.638,1.024092e+26,23.56,["planets"],"Нептун примерно в 17 раз массивнее Земли, хотя его средний диаметр больше земного менее чем в четыре раза."]
];
export const SCIENCE_CATALOG=Object.freeze(Object.assign(Object.create(null), Object.fromEntries(rows.map(([id,meanRadiusKm,densityGcm3,massKg,escapeKms,refs,fact])=>[id,Object.freeze({meanRadiusKm,densityGcm3,massKg,escapeKms,sources:Object.freeze(refs.map(ref=>SCIENCE_SOURCES[ref])),fact})]))));
export function compareBodies(id,referenceId='earth') {
 const body=SCIENCE_CATALOG[id], ref=SCIENCE_CATALOG[referenceId];
 if (!body||!ref) return null;
 return {diameterRatio:body.meanRadiusKm/ref.meanRadiusKm,massRatio:body.massKg/ref.massKg,densityRatio:body.densityGcm3/ref.densityGcm3};
}
