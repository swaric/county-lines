import {rad,wrap,clamp,load,plane} from './geography.js?v=city1';
import {renderer} from './architecture.js';

// Brief CDN interruptions should not leave holes in the current view.
async function cityFile(name,binary=false){
  for(const delay of [350,1150]){
    try{return await load('cities/'+name,binary)}
    catch(error){
      if(/ HTTP 4\d\d$/.test(error.message)&&!/ HTTP (408|429)$/.test(error.message))throw error;
      await new Promise(resolve=>setTimeout(resolve,delay));
    }
  }
  return load('cities/'+name,binary);
}

function tile(bytes){
  const h=new Int32Array(bytes,0,2),n=h[0],cells=h[1];
  if(bytes.byteLength!==8+cells*12+n*16)throw Error('Incomplete city tile');
  return {n,grid:new Int32Array(bytes,8,cells*3),planes:new Uint8Array(bytes,8+cells*12)};
}
const R=6371009;
function nearestXY(v,lon,lat){
  const a=wrap(lon-v.lon)*rad,b=lat*rad,c=Math.cos(b);
  return [R*c*Math.sin(a),R*(Math.sin(b)*v.cos-c*Math.cos(a)*v.sin)];
}

function landmarksNear(v,marks){
  const visible=[];
  for(const [lon,lat,heading,width,depth,light,tri] of marks){
    if(Math.abs(lat-v.lat)>v.dy+.012||Math.abs(wrap(lon-v.lon))>v.dx+.018)continue;
    const [x,y]=nearestXY(v,lon,lat),a=heading*rad;
    visible.push({x,y,width,depth,light,tri,a,cs:Math.cos(a),sn:Math.sin(a)});
  }
  return visible;
}
function replaced(models,x,y,w,d,a){
  for(const m of models){
    if(m.light)continue;
    const u=x-m.x,b=y-m.y;
    if(Math.abs(u)+Math.abs(b)>m.width+m.depth+w+d)continue;
    const c=Math.abs(Math.cos(a-m.a)),s=Math.abs(Math.sin(a-m.a));
    if(2*Math.abs(u*m.cs+b*m.sn)<m.width+w*c+d*s&&
       2*Math.abs(b*m.cs-u*m.sn)<m.depth+w*s+d*c)return true;
  }
  return false;
}
function scene(){
  let a=new Float32Array(16*4096),size=0;
  const append=(x,y,w,d,z,h,ang,floors,kind,roof,mat,seed,c=null,mode=0)=>{
    if(size>=a.length){
      const next=new Float32Array(size*2);
      next.set(a);a=next;
    }
    a[size++]=x;a[size++]=y;a[size++]=w;a[size++]=d;
    a[size++]=z;a[size++]=h;a[size++]=ang;a[size++]=floors;
    a[size++]=kind;a[size++]=roof;a[size++]=mat;a[size++]=seed;
    a[size++]=c?c[0]/255:-1;a[size++]=c?c[1]/255:-1;
    a[size++]=c?c[2]/255:-1;a[size++]=mode;
  };
  function stacked(x,y,w,d,h,ang,floors,kind,roof,mat,seed,[tiers,mark]){
    const cs=Math.cos(ang),sn=Math.sin(ang);
    let bottom=0,u=0,b=0;
    const wall=mark?.wall;
    for(const [step,l,r,s,n] of tiers){
      const z=step*3.45;
      if(z<=bottom||z>=h||r<=l||n<=s)continue;
      append(x+u*cs-b*sn,y+u*sn+b*cs,w,d,bottom,z-bottom,ang,(z-bottom)/3.45,kind,1,mat,seed,wall);
      bottom=z;w=r-l;d=n-s;u=(l+r)/2;b=(n+s)/2;
    }
    append(x+u*cs-b*sn,y+u*sn+b*cs,w,d,bottom,h-bottom,ang,Math.max(1,floors-bottom/3.45),kind,roof,mat,seed,wall);
    if(mark)for(const [u,v,z,w,d,h,t,r,g,b,emission] of mark.parts){
      append(x+u*cs-v*sn,y+u*sn+v*cs,w,d,z,h,ang+t*rad,1,0,1,0,seed,[r,g,b],emission?-2:-1);
    }
  }
  return (v,tiles,profiles,models)=>{
    size=0;
    let count=0,landmarks=0;
    const centreX=v.lon*1e6,centreY=v.lat*1e6;
    const margin=v.dy*1e6+7900,across=v.dx*1e6+7900/Math.max(.1,v.cos);
    for(const {n,grid,planes:p} of tiles){
      for(let j=0;j<grid.length;j+=3){
        const x0=grid[j],y0=grid[j+1],end=grid[j+2];
        const dx=Math.abs(x0+4096-centreX);
        if(Math.abs(y0+4096-centreY)>margin+4096||Math.min(dx,360000000-dx)>across+4096)continue;
        for(let i=j?grid[j-1]:0;i<end;i++){
          const lon=x0+p[i]+256*p[i+n],lat=y0+p[i+2*n]+256*p[i+3*n];
          if(Math.abs(lat-centreY)>margin)continue;
          const w=(p[i+4*n]+256*p[i+5*n])*.1,d=(p[i+6*n]+256*p[i+7*n])*.1;
          const h=(p[i+8*n]+256*p[i+9*n])*.1;
          const [x,y]=nearestXY(v,lon/1e6,lat/1e6);
          const f=x*v.sa+y*v.ca,dist=1+v.sp*f*v.ppm/v.focal;
          if(dist<.11)continue;
          const pixels=v.ppm/dist;
          const pad=(w+d)*.62+Math.min(220,h*.86);
          const right=(x*v.ca-y*v.sa)*pixels,top=f*v.cp*pixels;
          if(right+pad*pixels < -v.cx||right-pad*pixels>v.w-v.cx||
             top+pixels*(pad+h)<v.cy-v.h||top-pixels*pad>v.cy)continue;
          if(Math.max(w,d,h)*pixels<1.35)continue;
          const ang=(p[i+10*n]+256*p[i+11*n])*Math.PI/32768;
          const kind=p[i+12*n],roof=p[i+13*n],mat=p[i+14*n],floors=p[i+15*n];
          const seed=((Math.imul(lon,5381)^Math.imul(lat,19391))&65535)/65535;
          const profile=profiles.get(lon)?.get(lat);
          if(!profile?.[1]&&models.length&&replaced(models,x,y,w,d,ang))continue;
          if(profile){
            stacked(x,y,w,d,h,ang,floors,kind,roof,mat,seed,profile);
            if(profile[1])landmarks++;
          }else append(x,y,w,d,0,h,ang,floors,kind,roof,mat,seed);
          count++;
        }
      }
    }
    return {a,count,landmarks,n:size/16};
  };
}

// When WebGL is unavailable, sort the same buildings back-to-front and paint their projected roofs and walls.
function software(canvas){
  const ctx=canvas.getContext('2d');
  return (v,a,n)=>{
    ctx.setTransform(v.px,0,0,v.px,0,0);ctx.clearRect(0,0,v.w,v.h);
    const near=Array.from({length:n},(_,i)=>16*i);
    const depth=i=>v.sa*a[i]+v.ca*a[i+1]-a[i+4];
    near.sort((i,j)=>depth(j)-depth(i));
    function poly(c,pts){
      ctx.fillStyle=c;ctx.beginPath();ctx.moveTo(...pts[0]);
      for(let i=1;i<pts.length;i++)ctx.lineTo(...pts[i]);
      ctx.closePath();ctx.fill();
    }
    const night=v.phase===1;
    ctx.globalAlpha=clamp(v.cityMix*6.5,0,1);
    for(const i of near){
      const cs=Math.cos(a[i+6]),sn=Math.sin(a[i+6]),z=a[i+4],h=a[i+5],w=a[i+2]/2,d=a[i+3]/2;
      const base=[],top=[];
      for(const [u,b] of [[-w,-d],[w,-d],[w,d],[-w,d]]){
        const x=(a[i]+cs*u-sn*b)*v.ppm,y=(a[i+1]+sn*u+cs*b)*v.ppm;
        base.push(plane(v,x,y,z*v.ppm));top.push(plane(v,x,y,(z+h)*v.ppm));
      }
      for(let j=0;j<4;j++){
        const k=(j+1)%4;
        const b=base[j],c=base[k],t=top[k];
        if((c[0]-b[0])*(t[1]-b[1])-(c[1]-b[1])*(t[0]-b[0])<0)
          poly(night?j%2?'#292e39':'#182334':j%2?'#727475':'#a49787',[b,c,t,top[j]]);
      }
      poly(night?'#454858':a[i+9]>1?'#836958':'#c1b9a7',top);
    }
    ctx.globalAlpha=1;
  };
}

export function cityLayer(canvas,redraw,warn){
  const batch=scene(),cache=new Map(),busy=new Set(),failed=new Set(),profiles=new Map();
  let paint,index=null,init=false,queue=[],broken=false,models=[];
  const status=document.getElementById('city-status');
  function update(state,count=0,msg=''){
    canvas.dataset.count=count;canvas.dataset.state=state;
    if(status.textContent!==msg)status.textContent=msg;
    status.hidden=!msg;
  }
  function prepare(){
    init=true;
    if(!paint){
      paint=renderer(canvas,redraw);
      canvas.dataset.renderer=paint?'webgl':'software';
      if(!paint)paint=software(canvas);
    }
    if(canvas.dataset.renderer==='webgl')cityFile('landmarks.bin').then(items=>{
      models=items;redraw();
    }).catch(()=>warn('Some landmark detail is unavailable.'));
    Promise.all([cityFile('index.bin'),cityFile('profiles.bin')]).then(([files,details])=>{
      index=files;
      for(const [x,y,steps,landmark] of details){
        if(!profiles.has(x))profiles.set(x,new Map());
        profiles.get(x).set(y,[steps,landmark]);
      }
    }).catch(()=>{broken=true}).finally(redraw);
  }
  function fetchNext(){
    for(const key of queue){
      if(busy.size>=4)break;
      if(cache.has(key)||busy.has(key)||failed.has(key))continue;
      busy.add(key);
      cityFile(key+'.bin',true).then(bytes=>{
        const data=tile(bytes);
        cache.set(key,data);
        for(const name of cache.keys()){
          if(cache.size<=24)break;
          if(!queue.includes(name))cache.delete(name);
        }
      }).catch(()=>failed.add(key)).finally(()=>{busy.delete(key);redraw()});
    }
  }
  status.onclick=()=>{
    if(!failed.size&&!broken)return;
    failed.clear();
    if(broken){broken=false;init=false}
    redraw();
  };
  return v=>{
    if(!v.cityMix){
      canvas.hidden=true;queue=[];update('off');
      return;
    }
    if(!init)prepare();
    if(broken){update('error',0,'City detail unavailable · Retry');return}
    if(!index){update('loading',0,'Loading buildings…');return}
    canvas.hidden=false;
    const x=v.lon*1e6,y=v.lat*1e6,dy=v.dy*1e6+6100,dx=v.dx*1e6+6100/Math.max(.10,v.cos);
    const wanted=[];
    for(const [id,,,b] of index){
      let best=Infinity;
      for(let j=0;j<b.length;j+=4){
        if(b[j+1]>y+dy||b[j+3]<y-dy)continue;
        const shift=Math.abs(x-(b[j]+b[j+2])*.5);
        const gap=Math.min(shift,360000000-shift)-(b[j+2]-b[j])*.5;
        if(gap<=dx)best=Math.min(best,Math.max(0,gap)*v.cos+Math.max(0,b[j+1]-y,y-b[j+3]));
      }
      if(best!==Infinity)wanted.push([id,best]);
    }
    queue=wanted.sort((a,b)=>a[1]-b[1]).map(o=>o[0]);
    if(!v.moving)fetchNext();
    const loaded=queue.filter(id=>cache.has(id)).map(id=>cache.get(id));
    const nearby=landmarksNear(v,models);
    const {a,n,count,landmarks}=batch(v,loaded,profiles,nearby);
    paint(v,a,n,nearby);
    canvas.dataset.landmarks=landmarks+nearby.length;
    const errors=queue.some(id=>failed.has(id));
    if(errors)update('error',count,'Some buildings unavailable · Retry');
    else if(loaded.length<queue.length)update('loading',count,v.moving?'':'Loading buildings…');
    else if(!count)update('empty',0,v.moving?'':'No mapped buildings here');
    else update('ready',count);
  };
}
