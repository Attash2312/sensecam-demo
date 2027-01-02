'use strict';
const $=id=>document.getElementById(id);
const phone=$('phone'),drawer=$('drawer'),sample=$('sample'),live=$('live');
// Locally generated illustrative samples only. The original portrait is preserved.
const SCENES=Object.freeze({
 'portrait-cafe':Object.freeze({label:'Café portrait',path:'previews/demo-photo.png',alt:'Generated café portrait in natural light, with colorful flowers and ceramic cup',description:'Original illustrative portrait · warm daylight, skin tones and subtle fabric.',faceGuide:true}),
 'portrait-outdoor':Object.freeze({label:'Outdoor portrait',path:'previews/demo-portrait-outdoor.webp',alt:'Generated outdoor portrait of a fictional adult in natural light',description:'Illustrative outdoor portrait · natural light and soft background.',faceGuide:false}),
 'city-night':Object.freeze({label:'Rainy city',path:'previews/demo-night-city.webp',alt:'Generated rainy nighttime city scene with reflective surfaces and artificial lights',description:'Illustrative night city · bright reflections and deep shadows.',faceGuide:false}),
 'still-life':Object.freeze({label:'Still life',path:'previews/demo-still-life.webp',alt:'Generated daylight still life with objects and textured surfaces',description:'Illustrative still life · color, texture and balanced daylight.',faceGuide:false})
});
const DEFAULT_SCENE='portrait-cafe';
function sceneFor(id){return Object.hasOwn(SCENES,id)?SCENES[id]:SCENES[DEFAULT_SCENE]}
function simulatedMediaRecipe(state,video){return {style:state.style,recipe:{...state.recipe},strength:state.strength,ev:state.ev,video,sceneId:Object.hasOwn(SCENES,state.sceneId)?state.sceneId:DEFAULT_SCENE,source:'illustrative-sample',webcamPreview:!!state.stream}}

// Same recipe defaults and ranges as PhotoPreset. CSS is an approximate preview.
const styles={Natural:{},Rich:{tone:.18,color:.18},Portrait:{tone:-.10,warmth:.08,color:-.06},Warm:{warmth:.22,color:.04},Cinema:{tone:.12,warmth:-.16,color:-.2},Mono:{color:-1,tone:.15}};
const neutral={tone:0,warmth:0,color:0,highlights:0,shadows:0,detail:0,grain:0};
function recipeFilter(recipe,strength=1,ev=0){
 const r={...neutral,...recipe};
 return 'contrast('+(1+r.tone*.25*strength)+') saturate('+Math.max(0,1+r.color*strength)+') sepia('+Math.max(0,r.warmth*.25*strength)+') hue-rotate('+Math.min(0,r.warmth*15*strength)+'deg) brightness('+Math.pow(1.25,ev+(r.shadows+r.highlights)*.18*strength)+')';
}
const state={sceneId:DEFAULT_SCENE,sceneLoading:false,compareEnabled:false,mode:'Photo',lens:'Rear',zoom:1,ev:0,style:'Natural',recipe:{...neutral},strength:1,custom:Object.create(null),favorites:[],burst:1,timer:0,interval:0,crop:'Original',profile:'Auto',flash:'Off',focusLocked:false,pro:false,sound:true,autoTone:true,smart:true,nightBoost:false,grid:false,faces:false,level:false,tilt:0,mirror:true,recording:false,scenario:'Normal',media:[],trash:[],index:0,zoomed:false,connected:true,gestures:false,mappings:{single:'Shutter',double:'Flip',hold:'Timer'},panel:'',stream:null};
let pending=null, timerTicker=null, seriesTicker=null, cameraRequest=0, editItem=null;
function clearTimer(){$('countdown').hidden=true;if(pending)clearTimeout(pending);if(timerTicker)clearInterval(timerTicker);pending=null;timerTicker=null;syncSceneControls();}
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
const status=t=>{const box=$('status');box.textContent=t;box.dataset.idle=String(t==='Ready');};
let fadeFace,sceneRequest=0;
function syncSceneControls(){
 const locked=state.recording||!!pending||!!seriesTicker||!!editItem||state.sceneLoading;
 for(const button of document.querySelectorAll('[data-scene]')){button.disabled=locked;button.setAttribute('aria-pressed',String(button.dataset.scene===state.sceneId));}
}
function syncCompare(){
 const canCompare=!state.stream&&!state.sceneLoading;
 const visible=canCompare&&state.compareEnabled;
 phone.classList.toggle('compare',visible);$('compareUI').hidden=!visible;$('compare').disabled=!canCompare;$('compare').setAttribute('aria-pressed',String(visible));
 $('compare').textContent=visible?'Close comparison':'Compare looks';
}
function setCompare(enabled){state.compareEnabled=!!enabled;syncCompare();}
function updateSceneText(){const v=sceneFor(state.sceneId);$('scene-description').textContent=v.description;sample.alt=v.alt;}
async function selectScene(id,force=false){
 if(!Object.hasOwn(SCENES,id))return false;
 if(!force&&(state.recording||pending||seriesTicker||editItem||state.sceneLoading)){status('Finish current simulated capture or edit before switching subjects.');return false;}
 stopCamera();
 if(state.sceneId===id&&!state.sceneLoading){updateSceneText();syncSceneControls();return true;}
 const previous=state.sceneId,token=++sceneRequest;
 state.sceneId=id;state.sceneLoading=true;updateSceneText();sample.src=sceneFor(id).path;$('beforeSample').src=sceneFor(id).path;syncSceneControls();syncCompare();guides();status('Loading illustrative subject…');
 try{await Promise.all([sample.decode(),$('beforeSample').decode()]);if(token!==sceneRequest)return false;state.sceneLoading=false;refresh();status(sceneFor(id).label+' · illustrative sample');return true;}
 catch{if(token!==sceneRequest)return false;state.sceneId=previous;state.sceneLoading=false;sample.src=sceneFor(previous).path;$('beforeSample').src=sceneFor(previous).path;updateSceneText();refresh();status('Subject unavailable · previous sample restored');return false;}
}
function initScenes(){
 const host=$('scene-choices');for(const [id,item] of Object.entries(SCENES)){const button=document.createElement('button');button.type='button';button.dataset.scene=id;button.textContent=item.label;button.setAttribute('aria-pressed',String(id===state.sceneId));button.onclick=async()=>{if(await selectScene(id)&&state.panel==='presets'&&!editItem)openPanel('presets');};host.append(button)}
 updateSceneText();syncSceneControls();syncCompare();
}

// Reserve a little field of view in the sample for the simulated wide shortcut.
function previewScale(){return state.lens==='Front'?state.zoom:state.zoom<1?1+(state.zoom-.6)*.35:state.zoom+.14;}
function resetLensControls(){
 state.flash='Off';state.focusLocked=false;state.ev=0;
 $('focus').hidden=true;$('focus').classList.remove('locked');$('evBox').hidden=true;
 $('ev').value='0';$('evValue').textContent='0.0';
}

function guides(){
 const level=$('levelGuide'),box=$('faceGuide');
 level.hidden=!state.level;
 level.classList.toggle('straight',Math.abs(state.tilt)<1);
 level.style.setProperty('--tilt',-state.tilt+'deg');
 // The annotated portrait is the only source. Never paint invented faces on webcam frames.
 box.hidden=!state.faces||!sceneFor(state.sceneId).faceGuide||state.sceneLoading||!live.hidden||state.recording||state.pro;
 clearTimeout(fadeFace);
 if(box.hidden)return;
 const w=phone.clientWidth,h=phone.clientHeight,scale=Math.max(w/1122,h/1402)*previewScale();
 Object.assign(box.style,{left:(w/2-177*scale)+'px',top:(h/2-472*scale)+'px',width:354*scale+'px',height:466*scale+'px'});
 fadeFace=setTimeout(()=>box.hidden=true,1600);
}
new ResizeObserver(guides).observe(phone);
function refresh(){phone.dataset.flash=state.flash;
 $('ev').style.setProperty('--ev-progress',((state.ev+2)/4*100)+'%');
 const video=state.mode==='Video';
 for(const panel of ['timer','presets'])document.querySelector('[data-panel='+panel+']').hidden=video;
 $('modes').hidden=state.recording;
 $('gallery').disabled=$('flip').disabled=state.recording;
 $('shutter').setAttribute('aria-label',state.recording?'Stop recording':video?'Record video':state.timer?'Start timer':'Take photo');
 if(state.lens!=='Front')state.lens=state.zoom<1?'Ultra wide':'Rear';
 guides();
 phone.classList.toggle('video',state.mode==='Video');
 $('shutter').querySelector('span').textContent=state.timer&&state.mode!=='Video'?state.timer+'s':'';
 $('zoomReadout').hidden=[.6,1,2,3].includes(state.zoom);
 $('zoomReadout').textContent=state.zoom.toFixed(2)+'×';
 document.querySelector('[data-mode=Night]').hidden=state.pro||state.flash!=='Off'||state.focusLocked||state.ev!==0;
for(const el of document.querySelectorAll('[data-zoom]'))el.hidden=state.lens==='Front'&&+el.dataset.zoom<1;const filter=recipeFilter(state.recipe,state.strength,state.ev);for(const e of [sample,live]){e.style.filter=state.mode==='Video'?recipeFilter(neutral,1,state.ev):filter;e.style.transform='scale('+previewScale()+')'+(state.lens==='Front'&&state.mirror?' scaleX(-1)':'');}document.querySelectorAll('[data-mode]').forEach(b=>b.classList.toggle('active',b.dataset.mode===state.mode));document.querySelectorAll('[data-zoom]').forEach(b=>b.classList.toggle('active',+b.dataset.zoom===state.zoom));phone.classList.toggle('recording',state.recording);$('beforeSample').style.transform=sample.style.transform;$('beforeSample').style.filter=recipeFilter(neutral,1,state.ev);syncSceneControls();syncCompare();}
function mode(m){endZoom();if(state.recording)return;if(pending)clearTimer();if(seriesTicker){clearInterval(seriesTicker);seriesTicker=null;}if(state.mode!==m)state.flash="Off";state.mode=m;status(m);refresh();}
function save(video=false){
 const count=video?1:state.burst;
 const recipe=simulatedMediaRecipe(state,video);
 const add=()=>state.media.unshift({...recipe,id:Date.now()+state.media.length});
 state.burst=1;
 if(!video&&count>1&&state.interval>0){
  let done=1;add();status('Interval · 1 of '+count);
  seriesTicker=setInterval(()=>{
   if(['Permission denied','Low storage'].includes(state.scenario)){clearInterval(seriesTicker);seriesTicker=null;syncSceneControls();return;}
   add();done++;status('Interval · '+done+' of '+count);
   if(done===count){clearInterval(seriesTicker);seriesTicker=null;syncSceneControls();status('Saved '+done+' photos (simulation)');}
  },state.interval*1000);syncSceneControls();
 }else{for(let i=0;i<count;i++)add();status(recipe.webcamPreview?'Illustrative sample saved (simulation); no webcam frame stored':video?'Video saved (simulation)':'Photo saved (simulation)');}
}
function shutter(delay=state.timer){if(state.sceneLoading){status('Wait for the illustrative subject to load');return;}if(pending){clearTimer();status('Timer cancelled');return;}if(seriesTicker){clearInterval(seriesTicker);seriesTicker=null;syncSceneControls();status('Interval cancelled');return;}if(state.scenario==='Permission denied'||state.scenario==='Low storage'){status(state.scenario);return;}if(state.recording){state.recording=false;save(true);refresh();return;}if(state.mode==='Video'){state.recording=true;status('● Recording (simulation)');refresh();return;}if(delay>0){const finish=Date.now()+delay*1000;const tick=()=>{const seconds=Math.max(1,Math.ceil((finish-Date.now())/1000));$('countdown').hidden=false;$('countdown').querySelector('strong').textContent=seconds;status('Timer · '+seconds+'s');};tick();timerTicker=setInterval(tick,250);pending=setTimeout(()=>{clearTimer();if(!['Permission denied','Low storage'].includes(state.scenario))save();},delay*1000);syncSceneControls();return;}save();}
const remoteProfiles={};let remoteProfile='All compatible inputs',remoteEnabled=true;
function event(kind){if(!remoteEnabled){status('Remote shutter disabled');return;}if(!state.connected){status('Bluetooth disconnected');return;}const action=state.mappings[kind];if(action==='Flip')flip();else if(action==='Timer'){if(state.mode!=='Video')shutter(state.timer||3);}else if(action==='Shutter')shutter();else status('Not assigned');}
function flip(){endZoom();if(state.recording)return;clearTimer();resetLensControls();state.zoom=1;state.lens=state.lens==='Rear'?'Front':'Rear';status(state.lens+' camera (simulation)');refresh();}
let panelOpener=null;
function closePanel(){drawer.hidden=true;state.panel='';editItem=null;syncSceneControls();panelOpener?.focus?.({preventScroll:true});panelOpener=null;}
function openPanel(name){if(drawer.hidden)panelOpener=document.activeElement;if(name!=='presets')editItem=null;state.panel=name;drawer.hidden=false;drawer.innerHTML='<button class="close" aria-label="Close panel">×</button><h2>'+name[0].toUpperCase()+name.slice(1)+'</h2><div id="panelBody"></div>';drawer.querySelector('.close').onclick=closePanel;syncSceneControls();const body=$('panelBody');const button=(label,fn)=>{const b=document.createElement('button');b.textContent=label;b.onclick=fn;body.append(b);return b;};const range=(label,min,max,value,step,fn)=>{const l=document.createElement('label');l.textContent=label;const input=document.createElement('input');Object.assign(input,{type:'range',min,max,value,step});input.oninput=()=>fn(+input.value);l.append(input);body.append(l);};if(name==='presets'){
 const choose=n=>{state.style=n;state.recipe={...neutral,...(styles[n]??state.custom[n]?.recipe)};state.strength=state.custom[n]?.strength??1;refresh();openPanel('presets');};
 const tiles=document.createElement('div');tiles.className='recipe-tiles';body.append(tiles);
 for(const n of [...Object.keys(styles),...Object.keys(state.custom)]){
  const tile=button((state.favorites.includes(n)?'★ ':'')+n,()=>choose(n));
  tile.setAttribute('aria-pressed',String(state.style===n));
  const thumb=document.createElement('img');thumb.src=sceneFor(editItem?.sceneId||state.sceneId).path;thumb.alt='';thumb.style.filter=recipeFilter(styles[n]??state.custom[n].recipe,state.custom[n]?.strength??1);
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
 if(editItem)button('Save edited copy',()=>{state.media.unshift({...editItem,id:Date.now(),style:state.style,recipe:{...state.recipe},strength:state.strength,ev:state.ev});editItem=null;state.index=0;openPanel('gallery');status('Edited copy saved (simulation)');});
 button('Reset',()=>choose('Natural'));
}
else if(name==='timer'){for(const n of [0,3,5,10])button(n?n+' seconds':'Off',()=>{clearTimer();state.timer=n;drawer.hidden=true;refresh();});}
else if(name==='scan'){body.textContent='QR scanning is simulated in this browser review.';button('Return to camera',()=>{drawer.hidden=true;});}
else if(name==='tools'){
 const section=label=>{const h=document.createElement('h3');h.textContent=label;body.append(h);};
 section('Quick controls');
 for(const [key,label] of [['autoTone','Auto tone'],['smart','Smart EV'],['nightBoost','Night boost'],['sound','Sound']])button(label+(state[key]?' on':' off'),()=>{state[key]=!state[key];openPanel('tools');});
 section('Photos per shutter press');
if(state.mode!=='Video')for(const count of [1,3,5,10])button(count+' photos',()=>{state.burst=count;if(count>1)state.flash='Off';refresh();status(count+' photos next shutter');});for(const lens of ['Rear','Front','Ultra wide'])button(lens,()=>{if(state.recording)return;endZoom();clearTimer();resetLensControls();state.lens=lens;state.zoom=lens==='Ultra wide' ? .6 : 1;refresh();status(lens+' (simulation)');});if(state.mode!=='Video')for(const n of [0,3,5,10])button(n?'Timer '+n+'s':'Timer off',()=>{clearTimer();state.timer=n;refresh();status(n?'Delay '+n+'s':'Timer off');});
 if(state.burst>1&&state.mode!=='Video')range('Interval seconds',0,10,state.interval,1,v=>{state.interval=v;status(v?'Interval '+v+'s (simulation)':'Instant burst');});
 section('Aspect ratio'); for(const crop of ['Original','4:3','16:9','1:1'])button(crop,()=>{state.crop=crop;status('Saved frame '+crop);phone.dataset.crop=crop;});
 section('Capture modes'); for(const profile of ['Auto','Action','Still life','Night'])button(profile,()=>{state.profile=profile;status(profile+' capture profile');});
 button(state.level?'Level on':'Level off',()=>{state.level=!state.level;guides();openPanel('tools');});
 if(state.level)range('Simulated tilt',-30,30,state.tilt,.5,v=>{state.tilt=v;guides();});
 if(live.hidden&&!state.recording&&!state.pro)button(state.faces?'Face guides on':'Face guides off',()=>{state.faces=!state.faces;guides();openPanel('tools');});
 button(state.grid?'Grid on':'Grid off',()=>{state.grid=!state.grid;phone.classList.toggle('grid',state.grid);openPanel('tools');});
 button('RAW / DNG',()=>status(state.scenario==='Unsupported RAW'?'RAW unsupported':'RAW simulated only'));if(state.pro){range('ISO',100,3200,100,100,v=>status('ISO '+v+' simulated'));range('Shutter denominator',30,1000,60,1,v=>status('1/'+v+' s simulated'));range('White balance Kelvin',2000,10000,5000,100,v=>status(v+' K simulated'));range('Manual focus',0,10,0,.1,v=>status(v+' diopters simulated'));button('Auto exposure',()=>status('Auto exposure simulated'));}}
else if(name==='remote'){
 button(state.connected?'Disconnect':'Connect',()=>{clearTimer();state.connected=!state.connected;openPanel('remote');});
 button(remoteEnabled?'Remote shutter on':'Remote shutter off',()=>{remoteEnabled=!remoteEnabled;clearTimer();openPanel('remote');});
 const profiles=document.createElement('select');
 profiles.setAttribute('aria-label','Simulated input profile');
 for(const name of ['All compatible inputs','Headset A','Remote B'])profiles.add(new Option(name,name));
 profiles.value=remoteProfile;
 profiles.onchange=()=>{
   remoteProfiles[remoteProfile]={...state.mappings};
   remoteProfile=profiles.value;
   state.mappings={...(remoteProfiles[remoteProfile]??{single:'None',double:'None',hold:'None'})};
   clearTimer();openPanel('remote');
 };
 body.append(profiles);
 for(const k of ['single','double','hold']){const l=document.createElement('label');l.textContent=k+' mapping ';const select=document.createElement('select');for(const a of ['None','Shutter','Flip','Timer'])select.add(new Option(a,a));select.value=state.mappings[k];select.onchange=()=>state.mappings[k]=select.value;l.append(select);body.append(l);button('Simulate '+k,()=>event(k));}button(state.gestures?'Disable hand gestures':'Enable hand gestures',()=>{clearTimer();state.gestures=!state.gestures;openPanel('remote');});button('Simulate palm',()=>{if(!state.gestures)return status('Enable gestures first');if(pending){clearTimer();status('Cancelled');return;}const current=state.mode,rec=state.recording;status('Palm · 3s · repeat to cancel');pending=setTimeout(()=>{clearTimer();if(state.gestures&&current===state.mode&&rec===state.recording)shutter(0);},3000);});}

else if(name==='gallery'){if(!state.media.length){body.textContent='No photos yet';button('Trash',()=>openPanel('trash'));return;}state.index=Math.min(state.index,state.media.length-1);state.zoomed=false;const item=state.media[state.index];const pic=document.createElement('img');pic.src=sceneFor(item.sceneId).path;pic.style.filter=item.video?"none":recipeFilter(item.recipe,item.strength,item.ev||0);pic.alt=(item.video?'Simulated clip: ':'Saved illustrative sample: ')+sceneFor(item.sceneId).label;pic.ondblclick=()=>{state.zoomed=!state.zoomed;pic.style.objectFit=state.zoomed?'cover':'contain';pic.style.transform=state.zoomed?'scale(1.2)':'none';};let x=0;pic.onpointerdown=e=>x=e.clientX;pic.onpointerup=e=>{if(Math.abs(e.clientX-x)>30){state.index=Math.max(0,Math.min(state.media.length-1,state.index+(e.clientX<x?1:-1)));openPanel('gallery');}};const sampleNote=document.createElement('p');sampleNote.className='gallery-source-note';sampleNote.textContent=sceneFor(item.sceneId).label+' · illustrative '+(item.video?'clip':'photo')+(item.webcamPreview?' (no webcam frame stored)':'');body.append(pic,sampleNote);button('Previous',()=>{state.index=Math.max(0,state.index-1);openPanel('gallery');});button('Next',()=>{state.index=Math.min(state.media.length-1,state.index+1);openPanel('gallery');});if(item.video){let playing=false;const progress=document.createElement('progress');progress.max=100;progress.value=0;body.append(progress);button('Play / pause (simulation)',()=>{playing=!playing;status(playing?'Playing simulated clip':'Paused');if(playing){const interval=setInterval(()=>{if(!playing||!progress.isConnected||progress.value>=100){clearInterval(interval);playing=false;return;}progress.value+=5;},150);}});}else button('Edit recipe',()=>{editItem=item;selectScene(item.sceneId||DEFAULT_SCENE,true);state.style=item.style;state.recipe={...item.recipe};state.strength=item.strength;state.ev=item.ev||0;$('ev').value=String(state.ev);$('evValue').value=state.ev.toFixed(1);refresh();openPanel('presets');status('Edit original · save a new copy');});button('Share preview',()=>status('Share simulated'));button('Move to trash',()=>{state.trash.push(state.media.splice(state.index,1)[0]);openPanel('gallery');});button('Trash',()=>openPanel('trash'));}
else if(name==='trash'){body.textContent=state.trash.length+' items';button('Restore last',()=>{if(state.trash.length)state.media.unshift(state.trash.pop());openPanel('gallery');});}
else if(name==='settings'){button(state.pro?'Pro controls on':'Pro controls off',()=>{state.pro=!state.pro;if(state.pro&&state.mode==='Night')state.mode='Photo';refresh();openPanel('settings');});button(state.mirror?'Mirror front: on':'Mirror front: off',()=>{state.mirror=!state.mirror;refresh();openPanel('settings');});button('Camera tools',()=>openPanel('tools'));button('Remote setup',()=>openPanel('remote'));button('Gallery',()=>openPanel('gallery'));button('Diagnostics',()=>status('Simulated session · '+state.scenario));}
else if(state.burst>1&&state.mode!=='Video')body.textContent='Flash unavailable during a series';else for(const flash of state.lens==='Front'?['Off','Screen light']:state.mode==='Video'?['Off','Torch']:['Off','Auto','On'])button(flash,()=>{state.flash=flash;if(flash!=='Off'&&state.mode==='Night')state.mode='Photo';refresh();status('Flash '+flash+' (simulation)');drawer.hidden=true;});}
document.querySelectorAll('[data-panel]').forEach(b=>b.onclick=()=>openPanel(b.dataset.panel));document.querySelectorAll('[data-mode]').forEach(b=>b.onclick=()=>mode(b.dataset.mode));const fingers=new Map();
let pinch=null;
const distance=()=>{const [a,b]=[...fingers.values()];return Math.hypot(a.x-b.x,a.y-b.y);};
$('scene').onpointerdown=e=>{
 if(fingers.size>=2)return;
 fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 $('scene').setPointerCapture(e.pointerId);
 if(fingers.size===2)pinch={distance:Math.max(1,distance()),zoom:state.zoom};
};
$('scene').onpointermove=e=>{
 if(!fingers.has(e.pointerId))return;
 fingers.set(e.pointerId,{x:e.clientX,y:e.clientY});
 if(!pinch||fingers.size!==2)return;
 state.zoom=Math.max(state.lens==='Front'?1:.6,Math.min(3,pinch.zoom*distance()/pinch.distance));refresh();
};
$('scene').onpointerup=$('scene').onpointercancel=$('scene').onlostpointercapture=e=>{
 fingers.delete(e.pointerId);if(!fingers.size)setTimeout(()=>{if(!fingers.size)pinch=null;},0);
};
let hold=null;
function endZoom(){fingers.clear();pinch=null;if(hold)clearTimeout(hold.id);hold=null;$('dial').hidden=true;}
for(const b of document.querySelectorAll('[data-zoom]')){
 let suppress=false;
 b.onclick=e=>{if(e.detail&&suppress)return;state.zoom=+b.dataset.zoom;refresh();};
 b.onpointerdown=e=>{
   endZoom();suppress=false;b.setPointerCapture(e.pointerId);
   hold={x:e.clientX,start:state.zoom,id:setTimeout(()=>{suppress=true;$('dial').hidden=false;$('dial').textContent=state.zoom+'×';},500)};
 };
 b.onpointermove=e=>{if(!hold||!b.hasPointerCapture(e.pointerId)||!suppress)return;state.zoom=Math.min(3,Math.max(state.lens==='Front'?1:.6,hold.start+(e.clientX-hold.x)/90));$('dial').textContent=state.zoom.toFixed(2)+'×';refresh();};
 b.onpointerup=b.onpointercancel=b.onlostpointercapture=endZoom;
}
function suspend(){endZoom();clearTimer();state.gestures=false;}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!drawer.hidden){e.preventDefault();closePanel();}});
window.addEventListener('blur',suspend);
document.addEventListener('visibilitychange',()=>{if(document.hidden){suspend();stopCamera();}});
$('countdown').onclick=()=>{clearTimer();status('Timer cancelled');};$('shutter').onclick=()=>shutter();$('flip').onclick=flip;$('gallery').onclick=()=>openPanel('gallery');$('scene').onclick=e=>{if(pinch)return;state.focusLocked=false;refresh();$('focus').classList.remove('locked');const rect=phone.getBoundingClientRect();$('focus').hidden=false;$('focus').style.left=(e.clientX-rect.left)+'px';$('focus').style.top=(e.clientY-rect.top)+'px';$('evBox').hidden=false;status('Focus (simulation)');};$('scene').ondblclick=e=>{state.focusLocked=true;refresh();$('focus').classList.add('locked');status('AF / AE locked (simulation)');};$('ev').oninput=e=>{state.ev=+e.target.value;$('evValue').value=state.ev.toFixed(1);refresh();};$('resetEV').onclick=()=>{$('ev').value=0;$('ev').dispatchEvent(new Event('input'));};$('scenario').onchange=e=>{state.scenario=e.target.value;if(pending&&['Permission denied','Low storage'].includes(state.scenario))clearTimer();if(state.scenario==='Bluetooth disconnected')state.connected=false;if(state.scenario==='Recording interrupted'&&state.recording){state.recording=false;save(true);refresh();}status(state.scenario);};const compactLandscape=window.matchMedia('(orientation: landscape) and (max-height: 500px) and (max-width: 950px)');let landscape=compactLandscape.matches;function resize(){let [w,h]=$('device').value.split(',').map(Number);if(landscape)[w,h]=[h,w];phone.style.setProperty('--w',w);phone.style.setProperty('--h',h);phone.classList.toggle('landscape',landscape);}compactLandscape.addEventListener('change',e=>{landscape=e.matches;resize();});resize();$('device').onchange=resize;$('rotate').onclick=()=>{landscape=!landscape;resize();};$('compare').onclick=()=>setCompare(!state.compareEnabled);$('split').oninput=e=>phone.style.setProperty('--split',e.target.value+'%');
function stopCamera(){cameraRequest++;state.stream?.getTracks().forEach(t=>t.stop());state.stream=null;live.srcObject=null;live.hidden=true;sample.hidden=false;guides();syncCompare();}
$('webcam').onclick=async()=>{let request;try{if(state.sceneLoading||state.recording||pending||seriesTicker){status('Finish current simulated workflow before browser camera');return;}stopCamera();request=cameraRequest;if(!navigator.mediaDevices?.getUserMedia){status('Browser camera unavailable');return;}const stream=await navigator.mediaDevices.getUserMedia({video:true,audio:false});if(request!==cameraRequest){stream.getTracks().forEach(t=>t.stop());return;}state.stream=stream;live.srcObject=state.stream;live.hidden=false;sample.hidden=true;guides();setCompare(false);status('Local browser preview · no audio or webcam frame saved');}catch{if(request===undefined||request===cameraRequest)status('Camera permission denied / unavailable');}};
$('disableCam').onclick=()=>{stopCamera();status('Browser camera stopped');};window.addEventListener('pagehide',stopCamera);initScenes();refresh();
if(new URLSearchParams(location.search).has('test')){
 (async()=>{
 const assert=(v,m)=>{if(!v)throw Error(m);};
 const clickText=t=>{const b=[...drawer.querySelectorAll('button')].find(b=>b.textContent===t);assert(b,'missing '+t);b.click();};
 try{
  openPanel('tools');clickText('Level off');clickText('Face guides off');
  assert(!$('levelGuide').hidden&&!$('faceGuide').hidden,'simulated guides');
  clickText('Level on');clickText('Face guides on');drawer.hidden=true;
  openPanel('flash');clickText('On');assert(document.querySelector('[data-mode=Night]').hidden,'flash excludes night');
  openPanel('flash');clickText('Off');assert(!document.querySelector('[data-mode=Night]').hidden,'night restored');
  assert(!document.querySelector('[data-mode=Pro]'),'Pro is a setting');openPanel('settings');clickText('Pro controls off');assert(state.pro,'Pro enabled');openPanel('tools');assert([...drawer.querySelectorAll('label')].some(e=>e.textContent.includes('ISO')),'Pro tools');openPanel('settings');clickText('Pro controls on');drawer.hidden=true;
  assert(!document.querySelector('[data-mode=Timer]'),'delay independent');
  const mainView=sample.style.transform;
  document.querySelector('[data-zoom=".6"]').click();assert(state.zoom===.6&&sample.style.transform!==mainView,'wide preview');
  document.querySelector('[data-zoom="2"]').click();assert(state.zoom===2,'zoom');
  document.querySelector('[data-zoom="1"]').click();
  document.querySelector('[data-panel=tools]').click();clickText('Timer 5s');
  $('shutter').click();assert(pending&&state.mode==='Photo','photo delay');
  $('shutter').click();assert(!pending,'cancel delay');clickText('Timer off');
  $('shutter').click();assert(state.media.length===1,'photo');
  document.querySelector('[data-mode=Video]').click();$('shutter').click();assert(state.recording,'record');$('shutter').click();assert(state.media[0].video,'video saved');
  $('gallery').click();assert(drawer.querySelector('img'),'gallery');clickText('Next');assert(state.index===1,'next');drawer.querySelector('img').dispatchEvent(new MouseEvent('dblclick'));assert(state.zoomed,'zoom');clickText('Move to trash');assert(state.trash.length===1,'trash');clickText('Trash');clickText('Restore last');assert(state.trash.length===0 && state.media.length===2,'restore');
  document.querySelector('[data-panel=remote]').click();clickText('Simulate double');assert(state.lens==='Front','remote');
  const profileSelect=drawer.querySelector('[aria-label="Simulated input profile"]');
  profileSelect.value='Headset A';profileSelect.dispatchEvent(new Event('change'));
  clickText('Simulate double');assert(state.lens==='Front','unassigned profile');
  const backProfile=drawer.querySelector('[aria-label="Simulated input profile"]');
  backProfile.value='All compatible inputs';backProfile.dispatchEvent(new Event('change'));
  assert(state.mappings.double==='Flip','profile restored');
  clickText('Remote shutter on');clickText('Simulate double');assert(state.lens==='Front','disabled remote');
  clickText('Remote shutter off');clickText('Enable hand gestures');mode('Video');clickText('Simulate palm');assert(pending&&!state.recording,'palm delay');clickText('Simulate palm');assert(!pending,'cancel');shutter();shutter();
  document.querySelector('[data-mode=Photo]').click();document.querySelector('[data-panel=tools]').click();clickText('3 photos');$('shutter').click();assert(state.media.length===6,'burst');
  document.querySelector('[data-panel=presets]').click();clickText('Portrait');assert(state.style==='Portrait','presets');$('compare').click();assert(phone.classList.contains('compare'),'comparison');
  $('scene').click();assert(!$('focus').hidden,'focus');$('ev').value=1;$('ev').dispatchEvent(new Event('input'));assert(state.ev===1,'exposure');$('resetEV').click();assert(state.ev===0,'reset');
  $('rotate').click();assert(phone.classList.contains('landscape'),'rotate');$('scenario').value='Low storage';$('scenario').dispatchEvent(new Event('change'));$('shutter').click();assert(state.media.length===6,'storage gate');
  $('scenario').value='Normal';$('scenario').dispatchEvent(new Event('change'));
  document.querySelector('[data-panel=presets]').click();clickText('Portrait');
  drawer.querySelector('[aria-label="Recipe name"]').value='My recipe';clickText('Save as');assert(state.style==='My recipe','custom save');
  const strength=drawer.querySelector('input[type=range]');strength.value=.5;strength.dispatchEvent(new Event('input'));assert(state.strength===.5&&sample.style.filter.includes('contrast(0.9875)'),'strength interpolation');
  drawer.querySelector('[aria-label="Recipe name"]').value='Renamed';clickText('Rename');assert(state.custom.Renamed&&!state.custom['My recipe'],'rename');clickText('Favorite');assert(state.favorites.includes('Renamed'),'favorite');clickText('Delete recipe');assert(!state.custom.Renamed,'delete');
  mode('Photo');state.timer=.01;shutter();await new Promise(r=>setTimeout(r,40));assert(state.media.length===7,'timer completion');shutter();shutter();await new Promise(r=>setTimeout(r,40));assert(state.media.length===7,'timer cancellation');state.timer=0;
  $('scenario').value='Permission denied';$('scenario').dispatchEvent(new Event('change'));shutter();assert(state.media.length===7,'permission gate');
  $('scenario').value='Normal';$('scenario').dispatchEvent(new Event('change'));mode('Video');shutter();$('scenario').value='Recording interrupted';$('scenario').dispatchEvent(new Event('change'));assert(!state.recording&&state.media[0].video,'interruption');
  $('scenario').value='Unsupported RAW';$('scenario').dispatchEvent(new Event('change'));openPanel('tools');clickText('RAW / DNG');assert($('status').textContent==='RAW unsupported','raw gate');
  $('scenario').value='Bluetooth disconnected';$('scenario').dispatchEvent(new Event('change'));event('single');assert($('status').textContent==='Bluetooth disconnected','remote gate');
  state.index=state.media.findIndex(item=>!item.video);openPanel('gallery');clickText('Edit recipe');clickText('Save edited copy');assert(state.media.length===9,'edited copy');
  $('scenario').value='Normal';$('scenario').dispatchEvent(new Event('change'));mode('Photo');state.burst=3;state.interval=.01;shutter();assert(state.media.length===10,'interval starts with one photo');await new Promise(r=>setTimeout(r,50));assert(state.media.length===12,'interval completes');state.interval=0;
  assert(state.media.every(m=>m.sceneId===DEFAULT_SCENE),'original saved subjects remain pinned');
  closePanel();state.faces=true;assert(await selectScene('city-night'),'night subject decode');assert(sample.src.endsWith(sceneFor('city-night').path)&&$('beforeSample').src.endsWith(sceneFor('city-night').path),'both comparison images pinned');
  assert($('faceGuide').hidden,'no fake face on other scene');setCompare(true);assert(!$('compareUI').hidden&&phone.classList.contains('compare'),'on-image comparison');$('split').value=31;$('split').dispatchEvent(new Event('input'));assert(phone.style.getPropertyValue('--split')==='31%','comparison wipe');
  $('ev').value='1.5';$('ev').dispatchEvent(new Event('input'));shutter();const nightItem=state.media[0];assert(nightItem.sceneId==='city-night'&&nightItem.source==='illustrative-sample'&&nightItem.ev===1.5,'saved scene and nonzero exposure pinned');
  assert(await selectScene('still-life'),'still life decode');const savedEV=state.media[0].ev;const savedStyle=state.media[0].style;$('ev').value=savedEV===1?-1:1;$('ev').dispatchEvent(new Event('input'));state.index=0;openPanel('gallery');assert(drawer.querySelector('img').src.endsWith(sceneFor('city-night').path),'old gallery item independent of selected subject');clickText('Edit recipe');await Promise.all([sample.decode(),$('beforeSample').decode()]);await new Promise(r=>setTimeout(r,0));clickText('Save edited copy');assert(state.media[0].sceneId==='city-night'&&state.media[0].ev===savedEV&&state.media[0].style===savedStyle&&state.ev===savedEV&&Number($('ev').value)===savedEV&&Number($('evValue').value)===savedEV,'edited copy preserves source, exposure and style');closePanel();
  assert(await selectScene('portrait-outdoor'),'alternate portrait decode');assert($('faceGuide').hidden,'alternate portrait guide not fabricated');assert(await selectScene(DEFAULT_SCENE),'original subject restored');assert(sample.src.endsWith(sceneFor(DEFAULT_SCENE).path),'original available');
  assert(phone.getBoundingClientRect().right<=innerWidth+1,'horizontal overflow');
  document.body.dataset.test='passed';
 }catch(e){document.body.dataset.test='failed: '+e.message;}
 })();
}
