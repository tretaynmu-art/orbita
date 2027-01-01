// Run before styles to choose the palette before first paint. No network fonts, UI framework or scene refresh.
(() => {
 'use strict';
 const key='orbita.theme',root=document.documentElement;
 const meta=document.querySelector('meta[name="theme-color"]');
 let button=null,icon=null,theme='light';
 function apply(value){
  theme=value==='dark'?'dark':'light';
  root.dataset.theme=theme;
  root.style.colorScheme=theme;
  if(meta)meta.content=meta.dataset[theme];
  if(!button)return;
  const dark=theme==='dark';
  button.setAttribute('aria-pressed',String(dark));
  button.title=dark?'Включить светлую тему':'Включить тёмную тему';
  icon?.setAttribute('href',dark?'#i-sun-theme':'#i-moon');
 }
 try{apply(window.localStorage.getItem(key));}catch{apply('light');}
 function bind(){
  if(button)return;
  button=document.getElementById('themeToggle');
  if(!button)return;
  icon=button.querySelector('use');
  apply(theme);
  button.disabled=false;
  button.addEventListener('click',()=>{
   apply(theme==='light'?'dark':'light');
   try{window.localStorage.setItem(key,theme);}catch{/* Session-only when storage is disabled/full. */}
  });
 }
 // At 'interactive' the button is parsed, without waiting for the heavier Three.js module graph.
 if(document.readyState==='loading'){
  const ready=()=>{if(document.readyState==='loading')return;document.removeEventListener('readystatechange',ready);bind();};
  document.addEventListener('readystatechange',ready);
 }else bind();
 window.addEventListener('storage',e=>{
  if(e.key!==key&&e.key!==null)return;
  try{if(e.storageArea===window.localStorage)apply(window.localStorage.getItem(key));}catch{}
 });
})();
