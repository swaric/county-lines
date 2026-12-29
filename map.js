import {makeEarth} from './earth.js?v=city1';
import {cityLayer} from './cities.js?v=2';
import {rad,wrap,clamp,basis,ground,unproject,line,route,fit,networks,direct,waterways} from './geography.js?v=city1';
import {places,coords,readPlaces,matches,markers,heading,subtype,display} from './places.js?v=city1';

const $=id=>document.getElementById(id);
const canvas=$('globe'),overlay=$('overlay'),ctx=overlay.getContext('2d');
const streets=$('surface').getContext('2d'),city=$('city');
const search=$('search'),results=$('results'),card=$('card');
const home={lon:-96,lat:35,z:1};
const v={...home,phase:0,heading:20,tilt:53};
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const layers={};
let frame=0,flight=null,hover=null,hits=[],selected=null,from=null,journey=null,token=0;
let noticeTimer,ready=false,waiting=false,activity,dragging=false;
function notice(text,ms=2600){
  clearTimeout(noticeTimer);
  $('notice').textContent=text;$('notice').hidden=!text;
  if(ms)noticeTimer=setTimeout(()=>$('notice').hidden=true,ms);
}
function redraw(){
  if(!frame)frame=requestAnimationFrame(render);
}
const drawCity=cityLayer(city,redraw,notice);
const drawWorld=makeEarth(canvas,redraw,notice),drawLines=networks(redraw,notice),drawWater=waterways(redraw,notice);
function layout(){
  const w=canvas.clientWidth,h=canvas.clientHeight;
  const compact=w<=800||h<=630,px=Math.min(2,devicePixelRatio||1,Math.sqrt(4500000/(w*h)));
  v.compact=compact;v.w=w;v.h=h;v.px=px;
  v.base=compact?Math.min(.456*w,.375*h):Math.min(.395*w,.405*h);
  v.cx=w*(compact ? .5 : .55);
  v.cy=h*(compact&&h>540?selected ? .435 : .521:.51);
  v.r=v.base*v.z;
  for(const c of [canvas,overlay,city,streets.canvas]){
    if(c.width!==Math.round(w*px))c.width=Math.round(w*px);
    if(c.height!==Math.round(h*px))c.height=Math.round(h*px);
  }
  ctx.setTransform(px,0,0,px,0,0);
  streets.setTransform(px,0,0,px,0,0);
  v.buildings=layers.buildings;
  basis(v);
}
function render(time){
  frame=0;
  if(flight){
    const {begin,end,start,duration,arch}=flight;
    const t=clamp((time-start)/duration,0,1),u=t*t*(3-2*t);
    v.lon=wrap(begin.lon+wrap(end.lon-begin.lon)*u);v.lat=begin.lat+(end.lat-begin.lat)*u;
    v.z=Math.max(.76,Math.exp(Math.log(begin.z)*(1-u)+Math.log(end.z)*u-arch*Math.sin(Math.PI*u)));
    if(t>=1){Object.assign(v,end);flight=null}else redraw();
  }
  v.moving=!!(flight||dragging||activity);
  layout();
  drawWorld(v);
  ctx.clearRect(0,0,v.w,v.h);
  streets.clearRect(0,0,v.w,v.h);
  drawWater(v,streets);
  drawLines(v,streets,layers);
  drawCity(v);
  $('camera').hidden=v.cityMix<.04;
  const gesture=$('gesture');
  const tip=v.cityMix>.04?'Drag to pan · Right-drag to rotate':'Drag to rotate';
  if(gesture.textContent!==tip)gesture.textContent=tip;
  $('north').querySelector('svg').style.transform='rotate('+(-v.heading*v.cityMix)+'deg)';
  $('picks').hidden=!!selected||v.z>1.4;
  if(!v.moving)updateHash();
  if(journey){
    const path=new Path2D();
    line(path,v,journey.path);
    ctx.save();ctx.lineJoin='round';ctx.lineCap='round';ctx.lineWidth=7;
    ctx.strokeStyle='#081221dc';ctx.stroke(path);
    if(!journey.road)ctx.setLineDash([8,7]);
    ctx.strokeStyle='#ffc55b';ctx.lineWidth=3.8;ctx.stroke(path);ctx.restore();
  }
  const panels=['.query','.tools','#camera',card.hidden?'#picks':'#card'];
  v.obstacles=panels.map(sel=>document.querySelector(sel).getBoundingClientRect())
    .filter(b=>b.width>0).map(b=>[b.left-6,b.top-6,b.right+6,b.bottom+6]);
  hits=markers(v,ctx,layers,[selected,from],hover);
  $('touch-hint').hidden=!!selected||v.z>1.2;
  if(selected&&!journey){
    const nearby=v.ppm>.25&&layers.buildings;
    if(!from){
      const info=nearby?coords(v.lon,v.lat,4):coords(selected[1],selected[2],4);
      if($('info').textContent!==info)$('info').textContent=info;
    }
    card.classList.toggle('browse',!nearby&&!from);
    $('locate').querySelector('span').textContent=nearby?'Zoom out':'View in 3D';
  }
  $('coords').textContent=coords(v.lon,v.lat,v.cityMix>.10?4:2);
  const milesPerPixel=3958.76/v.r;
  const distance=milesPerPixel*(v.compact?79:104),power=10**Math.floor(Math.log10(distance));
  const step=[1,2,3,5,7.5,10].find(n=>n*power>=distance*.77)*power;
  $('scale').textContent=step<.2?Math.round(step*5280)+' ft':Number(step.toPrecision(2))+' mi';
  $('scale').style.width=Math.round(step/milesPerPixel)+'px';
}
function fly(target,ms=850){
  const end={lon:wrap(target.lon),lat:clamp(target.lat,-90,90),z:clamp(target.z,.76,46000)};
  const span=Math.max(Math.abs(wrap(end.lon-v.lon))*v.cos,Math.abs(end.lat-v.lat));
  const arch=ms<450?0:Math.max(0,Math.log(Math.sqrt(v.z*end.z)*span/130));
  if(reduced.matches||ms===0){Object.assign(v,end);flight=null}
  else flight={begin:{lon:v.lon,lat:v.lat,z:v.z},end,start:performance.now(),duration:ms,arch};
  hover=null;redraw();
}
function zoom(factor,x=v.cx,y=v.cy,instant=false){
  const z=clamp((!instant&&flight?.duration===260?flight.end.z:v.z)*factor,.76,46000);
  const dest={...v,r:v.base*z};basis(dest);
  const a=ground(v,x,y),b=ground(dest,x,y);
  let lon=v.lon,lat=v.lat;
  if(a&&b){lon+=wrap(a[0]-b[0]);lat+=a[1]-b[1]}
  fly({lon,lat,z},instant?0:260);
  if(instant)v.r=v.base*v.z;
}
function markActivity(){
  clearTimeout(activity);activity=setTimeout(()=>{activity=null;redraw()},145);
}
function closeSearch(){
  results.hidden=true;search.value='';search.blur();lookup=[];cursor=-1;
}
function closeLayers(){
  $('layers').hidden=true;$('layer-button').setAttribute('aria-expanded','false');
}
function updateHash(){
  const id=from&&selected!==from?from.id+'/'+selected.id:selected?.id;
  if(id===undefined&&openingHash&&!ready&&!selected&&location.hash===openingHash&&token===0)return;
  const hash=id===undefined?'':'#'+id+(v.ppm>.25&&v.buildings&&!from?'.city':'');
  if(location.hash!==hash)history.replaceState(null,'',location.pathname+location.search+hash);
}
function describe(){
  card.classList.remove('browse');
  card.classList.toggle('routing',!!from);
  card.hidden=!selected;$('picks').hidden=!!selected;
  search.placeholder=from&&!journey?'Find a destination':'Find a city, airport or port';
  if(!selected)return;
  const p=selected;
  $('kind').textContent=from?'Route origin':subtype(p);
  $('title').textContent=heading(p);
  $('info').textContent=from?'Select a second marker or search for a destination.':coords(p[1],p[2],4);
  $('start').querySelector('span').textContent=from?'Cancel route':'Start route';
  $('locate').querySelector('span').textContent='View in 3D';
  if(journey){
    $('kind').textContent=journey.road?'Highway route':'Direct distance';
    $('title').textContent=display(from)+' → '+display(p);
    const units=n=>n.toLocaleString('en-US',{maximumFractionDigits:n<10?2:0});
    $('info').textContent=units(journey.km*.621371)+' mi  /  '+units(journey.km)+' km'+(journey.road?' by road':' across the globe');
    $('start').querySelector('span').textContent='End route';
    $('locate').querySelector('span').textContent='Fit route';
  }
}
function clear(){
  token++;selected=null;from=null;journey=null;waiting=false;
  closeSearch();closeLayers();notice('');describe();updateHash();redraw();
}
function reset(){
  clear();v.heading=20;v.tilt=53;$('pitch').value=53;fly(home);
}
function focusPoint(p,zoomLevel){
  fly({lon:p[1],lat:p[2],z:zoomLevel??(p[3]==='hub'||p[3]==='district'?28:72)});
}
const downtown={
  1:[-73.98625,40.74974,-22],21:[-83.0468,42.331,28],108:[-80.19145,25.77195,-18],
  0:[-122.4001,37.7914,24],20:[-87.6324,41.883,-18],73:[-118.2555,34.0492,26]
};
function dive(p){
  const [lon,lat,heading]=downtown[p.id]||[p[1],p[2],20];
  layers.buildings=true;
  document.querySelector('[data-layer="buildings"]').setAttribute('aria-pressed','true');
  look(heading,p.id===1?57:53);
  const ppm=p.id===1?Math.min(v.h*.00099,v.w<740?v.w/640:v.w/1650):
    Math.min(v.h*.00082,v.w<740?v.w/795:v.w/1920);
  fly({lon,lat,z:6371009*ppm/v.base},920);
}
async function choose(p,initial=false,cityView=false){
  if(!p)return;
  closeSearch();closeLayers();
  if(from&&selected===from&&p===from){notice('Choose a different destination.');return}
  const thisToken=++token;
  if(journey||waiting){from=null;journey=null;waiting=false}
  selected=p;describe();updateHash();layout();
  if(!from){if(cityView)dive(p);else focusPoint(p);return}
  waiting=true;notice('Tracing route…',0);
  const origin=from;
  let result;
  try{result=await route(origin,p)}catch{
    if(thisToken!==token)return;
    result=direct(origin,p);result.fallback=true;
  }
  if(thisToken!==token)return;
  waiting=false;journey=result;describe();
  notice(result.fallback?'Highway data unavailable. Showing direct distance.':'');
  fly(fit(v,journey.path),initial?650:920);
}
$('start').onclick=()=>{
  if(!selected)return;
  token++;waiting=false;notice('');
  if(from){from=null;journey=null;focusPoint(selected)}
  else{from=selected;fly({lon:selected[1],lat:selected[2],z:2.35});search.focus({preventScroll:true})}
  describe();updateHash();redraw();
};
$('dismiss').onclick=clear;
$('locate').onclick=()=>{
  if(journey)fly(fit(v,journey.path));
  else if(selected){if(v.ppm>.25&&layers.buildings)focusPoint(selected,50);else dive(selected)}
};
$('reset').onclick=reset;
$('zoom-in').onclick=()=>zoom(2);
$('zoom-out').onclick=()=>zoom(.5);
$('daynight').onclick=()=>{
  v.phase=(v.phase+1)%3;
  const next=['night','day','twilight'][v.phase];
  $('daynight').querySelector('use').setAttribute('href','#'+next);
  $('daynight').title='Switch to '+next;
  $('daynight').setAttribute('aria-label','Switch to '+next);
  notice(['Dusk','Night','Day'][v.phase],1250);redraw();
};
$('layer-button').onclick=()=>{
  const open=$('layers').hidden;
  $('layers').hidden=!open;$('layer-button').setAttribute('aria-expanded',String(open));
};
for(const btn of document.querySelectorAll('[data-layer]')){
  const key=btn.dataset.layer;
  layers[key]=btn.getAttribute('aria-pressed')==='true';
  btn.onclick=()=>{
    layers[key]=!layers[key];btn.setAttribute('aria-pressed',String(layers[key]));
    if(key==='road'&&layers.road&&v.z<9)notice('Zoom in to see roads.');
    if(key==='borders'&&layers[key]&&v.z>=160)notice('Zoom out to see general borders.');
    redraw();
  };
}
for(const btn of document.querySelectorAll('[data-pin]'))btn.onclick=()=>choose(places[btn.dataset.pin],false,true);
function look(angle,pitch){
  v.heading=wrap(angle);v.tilt=clamp(pitch,0,63);
  $('pitch').value=Math.round(v.tilt);hover=null;redraw();
}
$('turn-left').onclick=()=>look(v.heading-25,v.tilt);
$('turn-right').onclick=()=>look(v.heading+25,v.tilt);
$('north').onclick=()=>look(0,v.tilt);
$('pitch').oninput=e=>look(v.heading,e.target.valueAsNumber);
$('help').onclick=()=>$('guide').showModal();
$('credits').onclick=()=>$('sources').showModal();
for(const d of document.querySelectorAll('dialog')){
  d.onclick=e=>{if(e.target===d&&(e.clientX<d.offsetLeft||e.clientX>d.offsetLeft+d.offsetWidth||e.clientY<d.offsetTop||e.clientY>d.offsetTop+d.offsetHeight))d.close()};
}
let cursor=-1,lookup=[];
function find(){
  cursor=-1;lookup=matches(search.value,from);
  results.replaceChildren();results.hidden=false;
  for(const p of lookup){
    const btn=document.createElement('button'),small=document.createElement('small');
    small.textContent=subtype(p);btn.append(heading(p),small);btn.onclick=()=>choose(p);results.append(btn);
  }
  if(!lookup.length){
    const msg=document.createElement('p');
    msg.textContent=ready?'No matches. Try a shorter name or airport code.':'Loading world locations…';
    results.append(msg);
  }
}
search.oninput=find;search.onfocus=()=>{closeLayers();if(!from||search.value)find()};
search.onclick=()=>{if(results.hidden)find()};
search.onkeydown=e=>{
  if(e.key==='Enter'){e.preventDefault();if(results.hidden)find();else choose(lookup[Math.max(cursor,0)]);return}
  if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return;
  if(results.hidden)find();
  e.preventDefault();
  if(!lookup.length)return;
  cursor=(cursor+(e.key==='ArrowDown'?1:cursor===-1?0:-1)+lookup.length)%lookup.length;
  [...results.children].forEach((el,i)=>{
    el.classList.toggle('active',i===cursor);
    if(i===cursor)el.scrollIntoView({block:'nearest'});
  });
};
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('.finder'))closeSearch();
  if(!e.target.closest('.tools'))closeLayers();
});
document.addEventListener('keydown',e=>{
  if(document.querySelector('dialog[open]')||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.key==='Escape'){
    if(!results.hidden||document.activeElement===search)closeSearch();
    else if(!$('layers').hidden)closeLayers();else clear();
    return;
  }
  if(e.target===search||e.target===$('pitch'))return;
  if(v.cityMix&&['q','e','n'].includes(e.key.toLowerCase())){
    const key=e.key.toLowerCase();
    look(key==='n'?0:v.heading+(key==='q'?-12:12),v.tilt);return;
  }
  if(e.key==='/'){e.preventDefault();search.focus();return}
  if(['+','='].includes(e.key))zoom(2);
  else if(e.key==='-'||e.key==='_')zoom(.5);
  else if(e.key==='Home')reset();
  else if(e.key.startsWith('Arrow')){
    const sign=e.key==='ArrowLeft'||e.key==='ArrowDown'?-1:1;
    const angle=sign*67/v.r/rad;
    const vertical=e.key==='ArrowDown'||e.key==='ArrowUp';
    if(v.cityMix){
      const p=ground(v,v.cx+(vertical?0:sign*67),v.cy-(vertical?sign*67:0));
      if(p)fly({lon:p[0],lat:p[1],z:v.z},0);
    }else fly({lon:v.lon+(vertical?0:angle/Math.max(.15,v.cos)),lat:v.lat+(vertical?angle:0),z:v.z},0);
    markActivity();
  }else return;
  e.preventDefault();
});
const pointers=new Map();
let moved=false,previousTap=null;
function hit(x,y){
  return hits.find(h=>x>=h.x&&x<=h.r&&y>=h.y&&y<=h.b)?.p;
}
function pair(){
  const [p,q]=pointers.values();
  return [Math.hypot(p.x-q.x,p.y-q.y),(p.x+q.x)*.5,(p.y+q.y)*.5,Math.atan2(q.y-p.y,q.x-p.x)/rad];
}
canvas.oncontextmenu=e=>{if(v.cityMix)e.preventDefault()};
canvas.onpointerdown=e=>{
  if(e.button!==0&&!(e.button===2&&v.cityMix))return;
  flight=null;
  if(!pointers.size)moved=false;
  canvas.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId,{x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,orbit:v.cityMix>0&&(e.button===2||e.shiftKey)});
  canvas.style.cursor='grabbing';
  dragging=true;hover=null;
};
canvas.onpointermove=e=>{
  const prev=pointers.get(e.pointerId),x=e.clientX,y=e.clientY;
  if(!prev){
    if(e.pointerType!=='mouse')return;
    const target=hit(x,y);
    if(hover!==target){hover=target;redraw()}
    canvas.style.cursor=target?'pointer':'grab';return;
  }
  if(!moved&&pointers.size===1&&Math.hypot(prev.sx-x,prev.sy-y)<4)return;
  moved=true;
  if(pointers.size===2){
    const [last,,,initial]=pair();prev.x=x;prev.y=y;
    const [dist,cx,cy,angle]=pair();
    if(last>4&&dist>4){
      zoom(dist/last,cx,cy,true);
      if(v.cityMix>.10)look(v.heading-wrap(angle-initial),v.tilt);
    }
  }else if(prev.orbit){
    look(v.heading-(x-prev.x)*.34,v.tilt+(y-prev.y)*.23);
    prev.x=x;prev.y=y;
  }else if(v.cityMix){
    const a=ground(v,prev.x,prev.y),b=ground(v,x,y);
    if(a&&b){v.lon=wrap(v.lon+wrap(a[0]-b[0]));v.lat=clamp(v.lat+a[1]-b[1],-90,90)}
    prev.x=x;prev.y=y;
  }else{
    const lon=wrap(v.lon-(x-prev.x)/(v.r*rad*Math.max(.09,v.cos)));
    const lat=clamp(v.lat+(y-prev.y)/(v.r*rad),-90,90);
    v.lon=lon;v.lat=lat;prev.x=x;prev.y=y;
  }
  basis(v);redraw();
};
function finish(e){
  if(!pointers.delete(e.pointerId))return;
  if(!pointers.size){
    dragging=false;canvas.style.cursor='grab';
    if(!moved&&e.type==='pointerup'){
      const x=e.clientX,y=e.clientY,p=hit(x,y),now=performance.now();
      if(p){choose(p);previousTap=null}
      else if(previousTap&&now-previousTap.t<370&&Math.hypot(x-previousTap.x,y-previousTap.y)<22){
        zoom(2.5,x,y);previousTap=null;
      }else previousTap={x,y,t:now};
    }
  }
  redraw();
}
canvas.onpointercancel=canvas.onlostpointercapture=canvas.onpointerup=finish;
canvas.addEventListener('wheel',e=>{
  e.preventDefault();markActivity();
  const d=e.deltaY*(e.deltaMode===1?16:e.deltaMode===2?v.h:1);
  zoom(Math.exp(clamp(-d*(e.ctrlKey ? .009 : .0022),-1,1)),e.clientX,e.clientY,true);
  basis(v);
},{passive:false});

function openLink(){
  const cityView=location.hash.endsWith('.city');
  const ids=location.hash.slice(1).replace(/\.city$/,'').split('/');
  if(ids.some(k=>!/^\d{1,6}$/.test(k)||!places[k])||ids.length>2)return;
  if(ids.length===2&&ids[0]!==ids[1])from=places[ids[0]];
  choose(places[ids.at(-1)],true,cityView);
}
const openingHash=location.hash;
readPlaces(all=>{
  ready=all;
  if(!all)notice('');
  if(!results.hidden)find();
  if(openingHash===location.hash&&openingHash&&!selected)openLink();
  redraw();
},notice);
window.addEventListener('hashchange',()=>{from=null;journey=null;if(location.hash)openLink();else reset()});
window.addEventListener('resize',redraw);
document.fonts.ready.then(redraw);
redraw();
