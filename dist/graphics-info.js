// Display renderer facts, not a feature wish list. All queried WebGL state is read-only.
// Images and Blender geometry can resolve separately; the menu preset is not a measurement.
const modes = {auto:'Авто', low:'Эконом', high:'Высокое', ultra:'Ультра'};
const units = new Intl.NumberFormat('ru-RU');
const label = key => Object.hasOwn(modes,key) ? modes[key] : 'Не определено';

export function graphicsReadout(d, requested, caps={}) {
  const request = label(requested);
  const skyWidth=Number(d.skyWidth),skyRow=Number.isSafeInteger(skyWidth)&&skyWidth>0?['Звёздный фон',units.format(skyWidth)+' пикс. ('+(d.skySource==='field'?'фрагмент':'панорама')+')']:null;
  if (d.renderer==='2d') return {
    title:'2D · иллюстрации и схемы',
    rows:[['Выбрано',request],['Отображение',d.view==='body'?'Портрет объекта':'Схема орбит и положений'],...(skyRow?[skyRow]:[])],
    note:'Без WebGL 2 вращение 3D-модели недоступно. Масштаб, выбор объектов и каталог продолжают работать.'
  };
  if(d.renderer!=='webgl') return {title:'Подготовка сцены…',rows:[['Выбрано',request]],note:'Параметры появятся после запуска графики.'};
  const applied = label(d.quality), stamp=!!d.textureOwner && d.textureOwner===d.selected;
  const w=stamp?Number(d.textureWidth):NaN, valid=Number.isSafeInteger(w)&&w>0;
  let aa = caps.antialias===false?'Выкл.':caps.antialias===true?'Сглаживание контекста':'Нет данных';
  if(caps.antialias===true && caps.samples>1) aa='MSAA '+caps.samples+'×';
  const aniso=stamp?Number(d.anisotropy):0;
  const scale=stamp?Number(d.renderScale):0;
  const rows=[['Профиль',request===applied?applied:`${request} → ${applied} сейчас`]];
  if(d.view==='body'){
    rows.push(['Карта цвета',valid?units.format(w)+' пикс. в ширину':'Ожидание карты'],
              ['Сетка (LOD)',stamp&&d.geometryTier==='detail'?'Детальная':stamp&&d.geometryTier==='base'?'Базовая':'Ожидание модели']);
  }
  rows.push(['Фильтрация',aniso>1?'Mipmapping · анизотропия '+aniso+'×':'Mipmapping'],
            ['Сглаживание',aa]);
  if(Number.isFinite(scale)&&scale>0)rows.push(['Масштаб рендера',units.format(scale)+'× от CSS-пикселя']);
  if(skyRow)rows.push(skyRow);
  const material=d.view!=='body'?'Уровень детализации (LOD) зависит от режима обзора.':
    d.selected==='sun'?'Солнце показано без затенения: на его диске нет искусственной ночной стороны.':
    d.selected==='moon'?'В подробном режиме Луны карта высот меняет форму поверхности, а карта нормалей уточняет свет на склонах.':
    d.selected==='earth'?'В модели Земли карта шероховатости задаёт разный блеск океанам и суше.':
    'Материал поверхности (PBR) реагирует на направление света.';
  return {title:'3D · WebGL 2',rows,note:material+(d.quality==='auto'?' В режиме «Авто» разрешение кадра подстраивается во время перелёта.':'')};
}

function readCaps(canvas) {
  // The scene already owns a WebGL2 context; never probe before it has declared itself ready.
  try{
    const gl=canvas.getContext('webgl2');
    if(!gl||gl.isContextLost())return {};
    const antialias=gl.getContextAttributes()?.antialias;
    return {antialias,
      samples:antialias && gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)===null ? gl.getParameter(gl.SAMPLES) : 0};
  }catch{return {};}
}

export function attachGraphicsInfo(panel,canvas) {
  if(!panel||!canvas)return ()=>{};
  const doc=panel.ownerDocument, select=doc.getElementById('quality'),dialog=panel.closest('dialog');
  const el=(tag,cls)=>{const n=doc.createElement(tag);if(cls)n.className=cls;return n};
  const head=el('p','gfx-status'), rows=el('dl','gfx-rows'), note=el('p','gfx-note');
  panel.replaceChildren(head,rows,note);
  let signature='', caps=null, listening=false;
  function update(){
    if(doc.hidden||(dialog&&!dialog.open))return;
    const d=canvas.dataset;
    const requested=select?.value||d.quality||'auto';
    const key=[d.renderer,d.quality,d.selected,d.view,d.textureOwner,d.textureWidth,d.geometryTier,d.anisotropy,d.renderScale,d.skyWidth,d.skySource,d.skyDetail,requested].join('|');
    if(key===signature)return;
    signature=key;
    if(d.renderer==='webgl'){if(!caps)caps=readCaps(canvas);}else caps=null;
    const data=graphicsReadout(d,requested,caps||{});
    head.textContent=data.title;note.textContent=data.note;
    const frag=doc.createDocumentFragment();
    for(const [k,v] of data.rows){const dt=el('dt'),dd=el('dd');dt.textContent=k;dd.textContent=v;frag.append(dt,dd)}
    rows.replaceChildren(frag);
  }
  const obs=new MutationObserver(update),visibility=new MutationObserver(sync);
  function sync(){
    if(!doc.hidden&&(!dialog||dialog.open)){
      if(!listening){obs.observe(canvas,{attributes:true,attributeFilter:['data-renderer','data-quality','data-selected','data-view','data-texture-owner','data-texture-width','data-geometry-tier','data-anisotropy','data-render-scale','data-sky-width','data-sky-source','data-sky-detail']});listening=true;}
      update();
    }else if(listening){obs.disconnect();listening=false;}
  }
  if(dialog)visibility.observe(dialog,{attributes:true,attributeFilter:['open']});
  select?.addEventListener('change',update);doc.addEventListener('visibilitychange',sync);sync();
  return ()=>{obs.disconnect();visibility.disconnect();select?.removeEventListener('change',update);doc.removeEventListener('visibilitychange',sync)};
}
