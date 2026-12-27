'use strict';
const $=id=>document.getElementById(id);
const phone=$('phone'),drawer=$('drawer'),sample=$('sample'),live=$('live');
// Same recipe defaults and ranges as PhotoPreset. CSS is an approximate preview.
const styles={Natural:{},Rich:{tone:.18,color:.18},Portrait:{tone:-.10,warmth:.08,color:-.06},Warm:{warmth:.22,color:.04},Cinema:{tone:.12,warmth:-.16,color:-.2},Mono:{color:-1,tone:.15}};
const neutral={tone:0,warmth:0,color:0,highlights:0,shadows:0,detail:0,grain:0};
function recipeFilter(recipe,strength=1,ev=0){
 const r={...neutral,...recipe};
 return 'contrast('+(1+r.tone*.25*strength)+') saturate('+Math.max(0,1+r.color*strength)+') sepia('+Math.max(0,r.warmth*.25*strength)+') hue-rotate('+Math.min(0,r.warmth*15*strength)+'deg) brightness('+Math.pow(1.25,ev+(r.shadows+r.highlights)*.18*strength)+')';
}
const state={mode:'Photo',lens:'Rear',zoom:1,ev:0,style:'Natural',recipe:{...neutral},strength:1,custom:Object.create(null),favorites:[],burst:1,timer:3,interval:0,crop:'Original',profile:'Auto',flash:'Off',focusLocked:false,grid:false,mirror:true,recording:false,scenario:'Normal',media:[],trash:[],index:0,zoomed:false,connected:true,gestures:false,mappings:{single:'Shutter',double:'Flip',hold:'Timer'},panel:'',stream:null};
let pending=null, timerTicker=null, seriesTicker=null, cameraRequest=0, editItem=null;
function clearTimer(){if(pending)clearTimeout(pending);if(timerTicker)clearInterval(timerTicker);pending=null;timerTicker=null;}
const testMode=new URLSearchParams(location.search).has('test');
function persistRecipes(){
 if(testMode)return;
 try{localStorage.setItem('sensecam.demo.recipes',JSON.stringify({custom:state.custom,favorites:state.favorites}));}catch{}
}
if(!testMode){
 try{
  const saved=JSON.parse(localStorage.getItem('sensecam.demo.recipes')??'{}');
  if(saved.custom&&typeof saved.custom==='object'){
   for(const [name,entry] of Object.entries(saved.custom).slice(0,50)){
    if(!name||Object.hasOwn(styles,name)||!entry?.recipe)continue;
    const recipe={...neutral};
    for(const key of Object.keys(recipe))if(Number.isFinite(entry.recipe[key]))recipe[key]=Math.max(['detail','grain'].includes(key)?0:-1,Math.min(1,entry.recipe[key]));
    state.custom[name]={recipe,strength:Number.isFinite(entry.strength)?Math.max(0,Math.min(1,entry.strength)):1};
   }
  }
  state.favorites=Array.isArray(saved.favorites)?saved.favorites.filter(n=>Object.hasOwn(styles,n)||Object.hasOwn(state.custom,n)):[];
 }catch{}
}
const status=t=>$('status').textContent=t;
function refresh(){const filter=recipeFilter(state.recipe,state.strength,state.ev);for(const e of [sample,live]){e.style.filter=state.mode==='Video'?recipeFilter(neutral,1,state.ev):filter;e.style.transform='scale('+Math.max(1,state.zoom)+')'+(state.lens==='Front'&&state.mirror?' scaleX(-1)':'');}document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===state.mode));document.querySelectorAll('[data-zoom]').forEach(b=>b.classList.toggle('active',+b.dataset.zoom===state.zoom));phone.classList.toggle('recording',state.recording);$('beforeSample').style.transform=sample.style.transform;$('beforeSample').style.filter=recipeFilter(neutral,1,state.ev);}
function mode(m){if(state.recording)return;if(pending)clearTimer();if(seriesTicker){clearInterval(seriesTicker);seriesTicker=null;}state.mode=m;status(m);refresh();}
function save(video=false){
 const count=video?1:state.burst;
 const recipe={style:state.style,recipe:{...state.recipe},strength:state.strength,video};
 const add=()=>state.media.unshift({...recipe,id:Date.now()+state.media.length});
 state.burst=1;
 if(!video&&count>1&&state.interval>0){
  let done=1;add();status('Interval · 1 of '+count);
  seriesTicker=setInterval(()=>{
   if(['Permission denied','Low storage'].includes(state.scenario)){clearInterval(seriesTicker);seriesTicker=null;return;}
   add();done++;status('Interval · '+done+' of '+count);
   if(done===count){clearInterval(seriesTicker);seriesTicker=null;status('Saved '+done+' photos (simulation)');}
  },state.interval*1000);
 }else{for(let i=0;i<count;i++)add();status(video?'Video saved (simulation)':'Photo saved (simulation)');}
}
function shutter(){if(seriesTicker){clearInterval(seriesTicker);seriesTicker=null;status('Interval cancelled');return;}if(state.scenario==='Permission denied'||state.scenario==='Low storage'){status(state.scenario);return;}if(state.recording){state.recording=false;save(true);refresh();return;}if(state.mode==='Video'){state.recording=true;status('● Recording (simulation)');refresh();return;}if(state.mode==='Timer'){if(pending){clearTimer();status('Timer cancelled');return;}const finish=Date.now()+state.timer*1000;const tick=()=>status('Timer · '+Math.max(1,Math.ceil((finish-Date.now())/1000))+'s · tap to cancel');tick();timerTicker=setInterval(tick,250);pending=setTimeout(()=>{clearTimer();if(!['Permission denied','Low storage'].includes(state.scenario))save();},state.timer*1000);return;}save();}
function event(kind){if(!state.connected){status('Bluetooth disconnected');return;}const action=state.mappings[kind];if(action==='Flip')flip();else if(action==='Timer'){mode('Timer');shutter();}else shutter();}
function flip(){if(state.recording)return;state.lens=state.lens==='Rear'?'Front':'Rear';status(state.lens+' camera (simulation)');refresh();}
function openPanel(name){if(name!=='presets')editItem=null;state.panel=name;drawer.hidden=false;drawer.innerHTML='<button class="close" aria-label="Close panel">×</button><h2>'+name[0].toUpperCase()+name.slice(1)+'</h2><div id="panelBody"></div>';drawer.querySelector('.close').onclick=()=>{drawer.hidden=true;state.panel='';editItem=null;};const body=$('panelBody');const button=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;body.append(b);return b;};const range=(label,min,max,value,step,fn)=>{const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');Object.assign(input,{type:'range',min,max,value,step});input.oninput=()=>fn(+input.value);l.append(input);body.append(l);};if(name==='presets'){
 const choose=n=>{state.style=n;state.recipe={...neutral,...(styles[n]??state.custom[n]?.recipe)};state.strength=state.custom[n]?.strength??1;refresh();openPanel('presets');};
 const tiles=document.createElement('div');tiles.className='recipe-tiles';body.append(tiles);
 for(const n of [...Object.keys(styles),...Object.keys(state.custom)]){
  const tile=button((state.favorites.includes(n)?'★ ':'')+n,()=>choose(n));
  tile.setAttribute('aria-pressed',String(state.style===n));
  const thumb=document.createElement('img');thumb.src=sample.src;thumb.alt='';thumb.style.filter=recipeFilter(styles[n]??state.custom[n].recipe,state.custom[n]?.strength??1);
  tile.prepend(thumb);tiles.append(tile);
 }
 range('Strength',0,1,state.strength,.05,v=>{state.strength=v;refresh();});
 for(const key of Object.keys(neutral))range(key[0].toUpperCase()+key.slice(1),['detail','grain'].includes(key)?0:-1,1,state.recipe[key],.05,v=>{state.recipe[key]=v;refresh();});
 const note=document.createElement('p');note.textContent='Detail and grain are simulated export settings.';body.append(note);
 const input=document.createElement('input');input.placeholder='Recipe name';input.setAttribute('aria-label','Recipe name');input.maxLength=32;body.append(input);
 button('Save as',()=>{const n=input.value.trim();if(!n||Object.hasOwn(styles,n)||Object.hasOwn(state.custom,n))return status('Choose a unique name');if(Object.keys(state.custom).length>=50)return status('50 saved recipes');state.custom[n]={recipe:{...state.recipe},strength:state.strength};persistRecipes();choose(n);});
 button('Favorite',()=>{state.favorites=state.favorites.includes(state.style)?state.favorites.filter(n=>n!==state.style):[...state.favorites,state.style];persistRecipes();openPanel('presets');});
 if(Object.hasOwn(state.custom,state.style)){
  button('Rename',()=>{const n=input.value.trim(),old=state.style;if(!n||Object.hasOwn(styles,n)||Object.hasOwn(state.custom,n))return status('Choose a unique name');state.custom[n]={recipe:{...state.recipe},strength:state.strength};delete state.custom[old];state.favorites=state.favorites.map(x=>x===old?n:x);persistRecipes();choose(n);});
  button('Delete recipe',()=>{delete state.custom[state.style];state.favorites=state.favorites.filter(n=>n!==state.style);persistRecipes();choose('Natural');});
 }
 if(editItem)button('Save edited copy',()=>{state.media.unshift({...editItem,id:Date.now(),style:state.style,recipe:{...state.recipe},strength:state.strength});editItem=null;state.index=0;openPanel('gallery');status('Edited copy saved (simulation)');});
 button('Reset',()=>choose('Natural'));
}
else if(name==='tools'){for(const count of [1,3,5,10])button(count+' photos',()=>{state.burst=count;status(count+' photos next shutter');});for(const lens of ['Rear','Front','Ultra wide'])button(lens,()=>{state.lens=lens;refresh();status(lens+' (simulation)');});range('Timer seconds',1,10,state.timer,1,v=>{state.timer=v;document.querySelector('[data-mode=Timer]').textContent=v+'s Timer';});
 range('Interval seconds',0,10,state.interval,1,v=>{state.interval=v;status(v?'Interval '+v+'s (simulation)':'Instant burst');});
 for(const crop of ['Original','4:3','16:9','1:1'])button(crop,()=>{state.crop=crop;status('Saved frame '+crop);phone.dataset.crop=crop;});
 for(const profile of ['Auto','Action','Still life','Night'])button(profile,()=>{state.profile=profile;status(profile+' capture profile');});
 button(state.grid?'Grid on':'Grid off',()=>{state.grid=!state.grid;phone.classList.toggle('grid',state.grid);openPanel('tools');});
 button('RAW / DNG',()=>status(state.scenario==='Unsupported RAW'?'RAW unsupported':'RAW simulated only'));if(state.mode==='Pro'){range('ISO',100,3200,100,100,v=>status('ISO '+v+' simulated'));range('Shutter denominator',30,1000,60,1,v=>status('1/'+v+' s simulated'));range('White balance Kelvin',2000,10000,5000,100,v=>status(v+' K simulated'));range('Manual focus',0,10,0,.1,v=>status(v+' diopters simulated'));button('Auto exposure',()=>status('Auto exposure simulated'));}}
else if(name==='remote'){button(state.connected?'Disconnect':'Connect',()=>{state.connected=!state.connected;openPanel('remote');});for(const k of ['single','double','hold']){const l=document.createElement('label');l.textContent=k+' mapping ';const select=document.createElement('select');for(const a of ['Shutter','Flip','Timer'])select.add(new Option(a,a));select.value=state.mappings[k];select.onchange=()=>state.mappings[k]=select.value;l.append(select);body.append(l);button('Simulate '+k,()=>event(k));}button(state.gestures?'Disable hand gestures':'Enable hand gestures',()=>{state.gestures=!state.gestures;openPanel('remote');});button('Simulate palm',()=>{if(state.gestures){mode('Timer');shutter();}else status('Enable gestures first');});button('Simulate victory',()=>{if(state.gestures){mode('Video');shutter();}else status('Enable gestures first');});button('Troubleshoot',()=>status('Check delivered media events and mapping'));}
else if(name==='gallery'){if(!state.media.length){body.textContent='No photos yet';button('Trash',()=>openPanel('trash'));return;}state.index=Math.min(state.index,state.media.length-1);state.zoomed=false;const item=state.media[state.index];const pic=document.createElement('img');pic.src=sample.src;pic.style.filter=item.video?"none":recipeFilter(item.recipe,item.strength);pic.alt=item.video?'Simulated video':'Saved sample photo';pic.ondblclick=()=>{state.zoomed=!state.zoomed;pic.style.objectFit=state.zoomed?'cover':'contain';pic.style.transform=state.zoomed?'scale(1.2)':'none';};let x=0;pic.onpointerdown=e=>x=e.clientX;pic.onpointerup=e=>{if(Math.abs(e.clientX-x)>30){state.index=Math.max(0,Math.min(state.media.length-1,state.index+(e.clientX<x?1:-1)));openPanel('gallery');}};body.append(pic);button('Previous',()=>{state.index=Math.max(0,state.index-1);openPanel('gallery');});button('Next',()=>{state.index=Math.min(state.media.length-1,state.index+1);openPanel('gallery');});if(item.video){let playing=false;const progress=document.createElement('progress');progress.max=100;progress.value=0;body.append(progress);button('Play / pause (simulation)',()=>{playing=!playing;status(playing?'Playing simulated clip':'Paused');if(playing){const interval=setInterval(()=>{if(!playing||!progress.isConnected||progress.value>=100){clearInterval(interval);playing=false;return;}progress.value+=5;},150);}});}else button('Edit recipe',()=>{editItem=item;state.style=item.style;state.recipe={...item.recipe};state.strength=item.strength;openPanel('presets');status('Edit original · save a new copy');});button('Share preview',()=>status('Share simulated'));button('Move to trash',()=>{state.trash.push(state.media.splice(state.index,1)[0]);openPanel('gallery');});button('Trash',()=>openPanel('trash'));}
else if(name==='trash'){body.textContent=state.trash.length+' items';button('Restore last',()=>{if(state.trash.length)state.media.unshift(state.trash.pop());openPanel('gallery');});}
else if(name==='settings'){button(state.mirror?'Mirror front: on':'Mirror front: off',()=>{state.mirror=!state.mirror;refresh();openPanel('settings');});button('Camera tools',()=>openPanel('tools'));button('Remote setup',()=>openPanel('remote'));button('Gallery',()=>openPanel('gallery'));button('Diagnostics',()=>status('Simulated session · '+state.scenario));}
else for(const flash of ['Off','Auto','On','Torch'])button(flash,()=>{state.flash=flash;status('Flash '+flash+' (simulation)');drawer.hidden=true;});}
document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>openPanel(b.dataset.panel));document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>mode(b.dataset.mode));document.querySelectorAll('[data-zoom]').forEach(b=>b.onclick=()=>{state.zoom=+b.dataset.zoom;refresh();});$('shutter').onclick=shutter;$('flip').onclick=flip;$('gallery').onclick=()=>openPanel('gallery');$('scene').onclick=e=>{state.focusLocked=false;$('focus').classList.remove('locked');const rect=phone.getBoundingClientRect();$('focus').hidden=false;$('focus').style.left=(e.clientX-rect.left)+'px';$('focus').style.top=(e.clientY-rect.top)+'px';$('evBox').hidden=false;status('Focus (simulation)');};$('scene').ondblclick=e=>{state.focusLocked=true;$('focus').classList.add('locked');status('AF / AE locked (simulation)');};$('ev').oninput=e=>{state.ev=+e.target.value;$('evValue').value=state.ev.toFixed(1);refresh();};$('resetEV').onclick=()=>{$('ev').value=0;$('ev').dispatchEvent(new Event('input'));};$('scenario').onchange=e=>{state.scenario=e.target.value;if(pending&&['Permission denied','Low storage'].includes(state.scenario))clearTimer();if(state.scenario==='Bluetooth disconnected')state.connected=false;if(state.scenario==='Recording interrupted'&&state.recording){state.recording=false;save(true);refresh();}status(state.scenario);};let landscape=false;function resize(){let [w,h]=$('device').value.split(',').map(Number);if(landscape)[w,h]=[h,w];phone.style.setProperty('--w',w);phone.style.setProperty('--h',h);phone.classList.toggle('landscape',landscape);}$('device').onchange=resize;$('rotate').onclick=()=>{landscape=!landscape;resize();};$('compare').onclick=()=>phone.classList.toggle('compare');$('split').oninput=e=>phone.style.setProperty('--split',e.target.value+'%');function stopCamera(){cameraRequest++;$('compare').disabled=false;state.stream?.getTracks().forEach(t=>t.stop());state.stream=null;live.srcObject=null;live.hidden=true;sample.hidden=false;}$('webcam').onclick=async()=>{try{stopCamera();const request=cameraRequest;const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});if(request!==cameraRequest){stream.getTracks().forEach(t=>t.stop());return;}state.stream=stream;live.srcObject=state.stream;live.hidden=false;sample.hidden=true;phone.classList.remove('compare');$('compare').disabled=true;status('Browser camera enabled');}catch{status('Camera permission denied / unavailable');}};$('disableCam').onclick=stopCamera;window.addEventListener('pagehide',stopCamera);refresh();
if(new URLSearchParams(location.search).has('test')){
 (async()=>{
 const assert=(v,m)=>{if(!v)throw Error(m);};
 const clickText=t=>{const b=[...drawer.querySelectorAll('button')].find(b=>b.textContent===t);assert(b,'missing '+t);b.click();};
 try{
  $('shutter').click();assert(state.media.length===1,'photo');
  document.querySelector('[data-mode=Video]').click();$('shutter').click();assert(state.recording,'record');$('shutter').click();assert(state.media[0].video,'video saved');
  $('gallery').click();assert(drawer.querySelector('img'),'gallery');clickText('Next');assert(state.index===1,'next');drawer.querySelector('img').dispatchEvent(new MouseEvent('dblclick'));assert(state.zoomed,'zoom');clickText('Move to trash');assert(state.trash.length===1,'trash');clickText('Trash');clickText('Restore last');assert(state.trash.length===0 && state.media.length===2,'restore');
  document.querySelector('[data-panel=remote]').click();clickText('Simulate double');assert(state.lens==='Front','remote');clickText('Enable hand gestures');clickText('Simulate victory');assert(state.recording,'victory');clickText('Simulate victory');assert(!state.recording,'victory stop');
  document.querySelector('[data-mode=Photo]').click();document.querySelector('[data-panel=tools]').click();clickText('3 photos');$('shutter').click();assert(state.media.length===6,'burst');
  document.querySelector('[data-panel=presets]').click();clickText('Portrait');assert(state.style==='Portrait','presets');$('compare').click();assert(phone.classList.contains('compare'),'comparison');
  $('scene').click();assert(!$('focus').hidden,'focus');$('ev').value=1;$('ev').dispatchEvent(new Event('input'));assert(state.ev===1,'exposure');$('resetEV').click();assert(state.ev===0,'reset');
  $('rotate').click();assert(phone.classList.contains('landscape'),'rotate');$('scenario').value='Low storage';$('scenario').dispatchEvent(new Event('change'));$('shutter').click();assert(state.media.length===6,'storage gate');
  $('scenario').value='Normal';$('scenario').dispatchEvent(new Event('change'));
  document.querySelector('[data-panel=presets]').click();clickText('Portrait');
  drawer.querySelector('[aria-label="Recipe name"]').value='My recipe';clickText('Save as');assert(state.style==='My recipe','custom save');
  const strength=drawer.querySelector('input[type=range]');strength.value=.5;strength.dispatchEvent(new Event('input'));assert(state.strength===.5&&sample.style.filter.includes('contrast(0.9875)'),'strength interpolation');
  drawer.querySelector('[aria-label="Recipe name"]').value='Renamed';clickText('Rename');assert(state.custom.Renamed&&!state.custom['My recipe'],'rename');clickText('Favorite');assert(state.favorites.includes('Renamed'),'favorite');clickText('Delete recipe');assert(!state.custom.Renamed,'delete');
  mode('Timer');state.timer=.01;shutter();await new Promise(r=>setTimeout(r,40));assert(state.media.length===7,'timer completion');shutter();shutter();await new Promise(r=>setTimeout(r,40));assert(state.media.length===7,'timer cancellation');
  $('scenario').value='Permission denied';$('scenario').dispatchEvent(new Event('change'));shutter();assert(state.media.length===7,'permission gate');
  $('scenario').value='Normal';$('scenario').dispatchEvent(new Event('change'));mode('Video');shutter();$('scenario').value='Recording interrupted';$('scenario').dispatchEvent(new Event('change'));assert(!state.recording&&state.media[0].video,'interruption');
  $('scenario').value='Unsupported RAW';$('scenario').dispatchEvent(new Event('change'));openPanel('tools');clickText('RAW / DNG');assert($('status').textContent==='RAW unsupported','raw gate');
  $('scenario').value='Bluetooth disconnected';$('scenario').dispatchEvent(new Event('change'));event('single');assert($('status').textContent==='Bluetooth disconnected','remote gate');
  state.index=state.media.findIndex(item=>!item.video);openPanel('gallery');clickText('Edit recipe');clickText('Save edited copy');assert(state.media.length===9,'edited copy');
  $('scenario').value='Normal';$('scenario').dispatchEvent(new Event('change'));mode('Photo');state.burst=3;state.interval=.01;shutter();assert(state.media.length===10,'interval starts with one photo');await new Promise(r=>setTimeout(r,50));assert(state.media.length===12,'interval completes');state.interval=0;
  assert(phone.getBoundingClientRect().right<=innerWidth+1,'horizontal overflow');
  document.body.dataset.test='passed';
 }catch(e){document.body.dataset.test='failed: '+e.message;}
 })();
}
