import {load,project,wrap} from './geography.js?v=city1';

export const places=[];
const hubs=[],districts=[],towns=[],airports=[],ports=[],cities=[];
const groups={hub:hubs,district:districts,town:towns,airport:airports,port:ports,place:cities};
const types={hub:'US hub',district:'District',town:'Small town',place:'City or town',airport:'Airport',port:'Port'};
const preferred=[21,1,108,0,73,59,3,20,82,110,113,2];
const starting=new Set(preferred.slice(0,11));
const localNames=new Map(),grid=new Map();
function indexPoint(p){
  const name=p[0];
  if(p[3]==='place'){
    if(localNames.get(name)?.some(q=>Math.hypot(wrap(q[1]-p[1])*Math.cos(p[2]*Math.PI/180),q[2]-p[2])<.18)){
      p.secondary=true;
    }
    const id=Math.floor((p[1]+180)/5)*36+Math.min(35,Math.floor((p[2]+90)/5));
    if(!grid.has(id))grid.set(id,[]);
    grid.get(id).push(p);
  }else if(p[3]==='hub'||p[3]==='district'||p[3]==='town'){
    if(!localNames.has(name))localNames.set(name,[]);
    localNames.get(name).push(p);
  }
}
const key=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
export const display=p=>p[0].toLowerCase().replace(/(^|[ .'-])[a-z]/g,s=>s.toUpperCase());
export const subtype=p=>[types[p[3]],p[4],p[3]==='airport'?p[5]:''].filter(Boolean).join(' · ');
export const heading=p=>p[3]==='airport'&&p[5]?p[5]+' · '+display(p):display(p);
export const coords=(lon,lat,n=3)=>Math.abs(lat).toFixed(n)+'°'+(lat<0?'S':'N')+'  '+Math.abs(lon).toFixed(n)+'°'+(lon<0?'W':'E');

function add(rows){
  for(const p of rows){
    const list=groups[p[3]];
    p.id=places.length;p.order=list.length;
    places.push(p);list.push(p);indexPoint(p);
  }
}
export async function readPlaces(refresh,warning){
  const rest=Promise.allSettled([load('towns.json'),load('points.bin')]);
  try{add(await load('hubs.json'))}
  catch{warning('Map data unavailable. Reload to retry.');return}
  hubs.sort((a,b)=>(starting.has(a.id)?preferred.indexOf(a.id):a.id+20)-(starting.has(b.id)?preferred.indexOf(b.id):b.id+20));
  refresh(false);
  const [small,world]=await rest;
  if(small.status==='fulfilled')add(small.value);
  else places.length+=2378;
  if(world.status==='fulfilled')add(world.value);
  if(small.status==='rejected'||world.status==='rejected')warning('Some locations unavailable. Reload to retry.');
  refresh(true);
}
export function matches(value,exclude){
  const term=key(value),choices=[];
  if(!term)return preferred.map(id=>places[id]).filter(p=>p&&p!==exclude).slice(0,7);
  const words=term.split(' ');
  for(const p of places){
    if(!p||p===exclude)continue;
    const name=p.search??=key(p[0]),code=p[3]==='airport'?p[5]:'';
    const ix=name.indexOf(term);
    let score;
    if(name===term)score=0;
    else if(code===term)score=1;
    else if(ix===0)score=5;
    else if(code&&code.startsWith(term))score=7;
    else if(ix>0)score=name[ix-1]===' '?10:16;
    else if(words.length>1&&words.every(w=>name.includes(w)||p[4]===w||code===w))score=name+' '+p[4]===term?0:12;
    else if(p[4]===term)score=20;
    else continue;
    score+=({hub:0,district:.25,place:1.4,town:1.8,airport:1.5,port:2})[p[3]]+Math.min(1,p.order/15000);
    if(choices.length===14&&choices[13].score<=score)continue;
    let k=0;
    while(k<choices.length&&choices[k].score<=score)k++;
    choices.splice(k,0,{p,score});
    if(choices.length>14)choices.pop();
  }
  const result=[];
  for(const {p} of choices){
    if(p[3]==='place'&&result.some(q=>q[0]===p[0]&&Math.abs(p[1]-q[1])<.33&&Math.abs(p[2]-q[2])<.26))continue;
    result.push(p);
  }
  return result.slice(0,8);
}

export function markers(v,ctx,layers,focus,hover){
  const hits=[],boxes=v.obstacles.slice(),dots=[],labels=[],marked=new Set();
  const cell=v.compact?27:26,small=v.compact&&v.w<650;
  const paint=(p,chosen=false)=>{
    if(!p||marked.has(p.id)||!chosen&&p.secondary&&layers.hub)return;
    if(Math.abs(p[2]-v.lat)>v.dy||Math.abs(wrap(p[1]-v.lon))>v.dx)return;
    const pt=project(v,p[1],p[2]);
    if(!pt)return;
    const [x,y]=pt;
    if(x<2||x>v.w-2||y<2||y>v.h-2)return;
    if(!chosen&&Math.hypot(x-v.cx,y-v.cy)>v.r*.985)return;
    const hub=p[3]==='hub'||p[3]==='district',transport=p[3]==='airport'||p[3]==='port';
    if(!chosen&&(y<(v.compact?65:87)||y>v.h-(v.compact?46:70)))return;
    const color=hub?'#ffbe59':transport?p[3]==='airport'?'#9ae5fc':'#72e8c2':'#f1f5fa';
    const spacing=hub?(v.z<1.7?11:cell*.82):cell;
    if(!chosen&&dots.some(d=>(x-d.x)**2+(y-d.y)**2<spacing**2))return;
    if(!chosen&&boxes.some(b=>x>b[0]-2&&x<b[2]+2&&y>b[1]-3&&y<b[3]+3))return;
    const strong=chosen||hub||transport||hover===p;
    const size=chosen?6:strong?3.7:2.3;
    const dot={p,x,y,color,size,chosen,transport,hub};
    marked.add(p.id);dots.push(dot);
    hits.push({x:x-10,y:y-10,r:x+10,b:y+10,p});
    const limit=v.z<2?(small?7:14):v.z<10?(small?13:32):(small?21:62);
    if(!chosen&&labels.length>=limit&&hover!==p)return;
    const text=p[3]==='airport'&&p[5]?p[5]:display(p);
    const px=small?chosen?15:12:chosen?19:strong?16:14;
    const font='600 '+px+'px Barlow, sans-serif';
    ctx.font=font;
    const w=ctx.measureText(text).width,m=small?7:10;
    const side=x>v.cx+v.r*.62||x+w+m>v.w-20||p.id===0&&v.z<1.7?-1:1;
    const options=[[side>0?x+m:x-m-w,y],[side>0?x-m-w:x+m,y],[x-w/2,y-18],[x-w/2,y+18]];
    if(p.id===21&&v.z<1.7)options.unshift([x-w/2,y-19]);
    for(const [a,b] of options){
      const l=a-5,r=a+w+5,t=b-px*.72-3,bt=b+px*.72+3;
      if(l<3||r>v.w-3||t<0||bt>v.h||chosen&&v.obstacles.some(d=>l<d[2]&&r>d[0]&&t<d[3]&&bt>d[1]))continue;
      if(!chosen&&(boxes.some(f=>l<f[2]+10&&r>f[0]-10&&t<f[3]+4&&bt>f[1]-4)||
         dots.some(d=>d!==dot&&d.x>l-4&&d.x<r+4&&d.y>t-4&&d.y<bt+4)))continue;
      boxes.push([l,t,r,bt]);hits.push({x:l,y:t,r,b:bt,p});
      labels.push({text,a,b,font,color:chosen||hover===p?'#ffca70':strong?'#fffaf0':'#dae4ef'});
      break;
    }
  };
  if(v.cityMix>.16&&focus[0]&&!focus[1]){
    if(['hub','district','place','town'].includes(focus[0][3]))marked.add(focus[0].id);
  }
  for(const p of focus)paint(p,true);
  function group(list,count){
    const max=Math.min(list.length,count);
    for(let i=0;i<max&&dots.length<(small?95:330);i++)paint(list[i]);
  }
  if(layers.airport)group(airports,airports.length);
  if(layers.port)group(ports,ports.length);
  if(layers.hub){
    group(hubs,v.z<1.7?11:hubs.length);
    if(v.z>1.4)group(districts,10);
  }
  if(layers.place){
    if(v.z>7)group(towns,towns.length);
    if(v.z<15)group(cities,v.z<1.75?100:v.z<4?420:v.z<9?2600:7342);
    else {
      const nearby=[];
      for(const [id,rows] of grid){
        if(Math.abs(id%36*5-87.5-v.lat)>v.dy+2.5)continue;
        if(Math.abs(wrap(Math.floor(id/36)*5-177.5-v.lon))>v.dx+2.5)continue;
        for(const p of rows){
          if(Math.abs(p[2]-v.lat)<=v.dy&&Math.abs(wrap(p[1]-v.lon))<=v.dx)nearby.push(p);
        }
      }
      nearby.sort((a,b)=>a.order-b.order);
      group(nearby,nearby.length);
    }
  }
  ctx.save();ctx.textBaseline='middle';ctx.lineJoin='round';
  for(const {x,y,color,size,chosen,transport,hub,p} of dots.reverse()){
    ctx.strokeStyle='#08131bdd';ctx.fillStyle=color;ctx.lineWidth=2.8;
    ctx.beginPath();
    if(transport&&!chosen)ctx.rect(x-size,y-size,2*size,2*size);else ctx.arc(x,y,size,0,Math.PI*2);
    ctx.stroke();ctx.fill();
    if(chosen||p===hover||hub&&v.z<2){
      ctx.strokeStyle=color;ctx.globalAlpha=chosen||p===hover ? .93 : .50;
      ctx.lineWidth=1.3;ctx.beginPath();ctx.arc(x,y,size+(chosen?7:4),0,Math.PI*2);ctx.stroke();ctx.globalAlpha=1;
    }
  }
  for(const {text,a,b,font,color} of labels.reverse()){
    ctx.font=font;ctx.lineWidth=3.5;ctx.strokeStyle='#030b16a8';ctx.fillStyle=color;
    ctx.shadowBlur=6;ctx.shadowColor='#02060c';ctx.strokeText(text,a,b);ctx.fillText(text,a,b);
  }
  ctx.restore();
  return hits;
}
