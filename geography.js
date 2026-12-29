export const rad=Math.PI/180;
export const wrap=x=>((x+180)%360+360)%360-180;
export const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
export async function load(path,binary=false){
  const res=await fetch('atlas/'+path);
  if(!res.ok)throw Error(path+' HTTP '+res.status);
  if(!path.endsWith('.bin'))return res.json();
  const bytes=new Uint8Array(await res.arrayBuffer());
  const data=bytes[0]===31&&bytes[1]===139?
    new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))):
    new Response(bytes);
  return binary?data.arrayBuffer():data.json();
}
function vector(lon,lat){
  const a=lon*rad,b=lat*rad;
  return [Math.cos(b)*Math.cos(a),Math.cos(b)*Math.sin(a),Math.sin(b)];
}
export function basis(v){
  const a=v.lon*rad,b=v.lat*rad;
  const ppm=v.r/6371009;
  const transition=clamp((ppm-.085)/.25,0,1);
  v.cityMix=v.buildings ? transition*transition*(3-2*transition) : 0;
  const turn=(v.heading||0)*v.cityMix*rad,angle=(v.tilt||0)*v.cityMix*rad;
  v.ca=Math.cos(turn);v.sa=Math.sin(turn);
  v.cp=Math.cos(angle);v.sp=Math.sin(angle);
  v.focal=Math.max(v.h*1.98,v.w*1.08);v.ppm=ppm;
  v.east=[-Math.sin(a),Math.cos(a),0];
  v.north=[-Math.cos(a)*Math.sin(b),-Math.sin(a)*Math.sin(b),Math.cos(b)];
  v.front=vector(v.lon,v.lat);
  v.cos=Math.cos(b);v.sin=Math.sin(b);
  // Spherical cap containing all four corners, including polar views.
  const factor=1/Math.max(.18,v.cp-v.sp*v.cy/v.focal);
  const radius=Math.hypot(Math.max(v.cx,v.w-v.cx)*factor*v.cp,Math.max(v.cy,v.h-v.cy)*factor);
  const angular=Math.asin(Math.min(1,radius/v.r));
  v.dy=angular/rad;
  v.dx=v.dy+Math.abs(v.lat)>=90?180:Math.asin(Math.min(1,Math.sin(angular)/v.cos))/rad;
}
export function project(v,lon,lat){
  const a=(lon-v.lon)*rad,b=lat*rad,c=Math.cos(b),s=Math.sin(b),f=c*Math.cos(a);
  if(f*v.cos+s*v.sin<0)return null;
  return plane(v,v.r*c*Math.sin(a),v.r*(s*v.cos-f*v.sin));
}
export function plane(v,east,north,height=0){
  const x=east*v.ca-north*v.sa,y=east*v.sa+north*v.ca;
  const scale=v.focal/Math.max(v.focal*.08,v.focal+y*v.sp-height*v.cp);
  return [v.cx+scale*x,v.cy-scale*(y*v.cp+height*v.sp)];
}
export function unproject(v,x,y){
  const t=v.cy-y;
  const north=t/(v.cp-v.sp*t/v.focal),east=(x-v.cx)*(1+v.sp*north/v.focal);
  return [east*v.ca+north*v.sa,north*v.ca-east*v.sa];
}
export function ground(v,x,y){
  const [u,w]=unproject(v,x,y);
  const a=u/v.r,b=w/v.r;
  if(a*a+b*b>1)return null;
  const z=Math.sqrt(1-a*a-b*b);
  return [wrap(v.lon+Math.atan2(a,z*v.cos-b*v.sin)/rad),Math.asin(clamp(b*v.cos+z*v.sin,-1,1))/rad];
}
export function line(path,v,points){
  let pen=false;
  for(let i=0;i<points.length;i+=2){
    const p=project(v,points[i],points[i+1]);
    if(!p){pen=false;continue}
    if(pen)path.lineTo(p[0],p[1]);else path.moveTo(p[0],p[1]);
    pen=true;
  }
}
// Great-circle interpolation also handles almost antipodal points and date-line crossings.
export function direct(a,b){
  const start=vector(a[1],a[2]),end=vector(b[1],b[2]);
  const dot=clamp(end.reduce((s,n,i)=>s+n*start[i],0),-1,1);
  const angle=Math.acos(dot);
  let tangent=end.map((n,i)=>n-dot*start[i]),norm=Math.hypot(...tangent);
  if(norm<1e-10){tangent=[-Math.sin(a[1]*rad),Math.cos(a[1]*rad),0];norm=1}
  const path=[];
  for(let j=0;j<=192;j++){
    const t=angle*j/192;
    const [x,y,z]=start.map((s,i)=>s*Math.cos(t)+tangent[i]/norm*Math.sin(t));
    path.push(Math.atan2(y,x)/rad,Math.atan2(z,Math.hypot(x,y))/rad);
  }
  return {path,km:angle*6371.009,road:false};
}
let highway;
export async function route(a,b){
  const lo=Math.min(a.id,b.id),hi=Math.max(a.id,b.id);
  if(!(hi<110||lo===110&&hi===111))return direct(a,b);
  highway??=load('routes.bin').catch(err=>{highway=null;throw err});
  const {paths,sections}=await highway;
  const [km,...ids]=paths[lo+','+hi];
  const path=[];
  const reverse=a.id>b.id;
  if(reverse)ids.reverse();
  for(const id of ids){
    const segment=sections[Math.abs(id)];
    if((id<0)!==reverse){
      for(let i=segment.length-2;i>=0;i-=2)path.push(segment[i],segment[i+1]);
    }else path.push(...segment);
  }
  return {path,km,road:true};
}
export function fit(v,path){
  const bounds={top:-90,bottom:90,left:0,right:0};
  let offset=0;
  for(let j=0;j<path.length;j+=2){
    if(j)offset+=wrap(path[j]-path[j-2]);
    bounds.top=Math.max(bounds.top,path[j+1]);bounds.bottom=Math.min(bounds.bottom,path[j+1]);
    bounds.left=Math.min(bounds.left,offset);bounds.right=Math.max(bounds.right,offset);
  }
  const lon=wrap(path[0]+(bounds.left+bounds.right)/2),lat=(bounds.top+bounds.bottom)/2;
  const temp={...v,lon,lat,r:1,cx:0,cy:0};
  basis(temp);
  let dx=.0001,dy=.0001;
  for(let i=0;i<path.length;i+=2){
    const pt=project(temp,path[i],path[i+1]);
    if(!pt)return {lon,lat,z:1};
    dx=Math.max(dx,Math.abs(pt[0]));dy=Math.max(dy,Math.abs(pt[1]));
  }
  const mx=v.compact?v.w*.32:v.w*.27, my=v.compact?v.h*.21:v.h*.31;
  return {lon,lat,z:clamp(Math.min(mx/dx,my/dy)/v.base,.83,1200)};
}

// The wire format stores whole lines with small coordinate deltas.
// Keep a bounding box for each polyline so dragging at street level is cheap.
function decode(buffer){
  const data=new DataView(buffer),lines=[],i32=i=>data.getInt32(i,true),i16=i=>data.getInt16(i,true);
  const coords=new Int32Array(Math.ceil(buffer.byteLength/2));
  let i=0,n=0;
  while(i<buffer.byteLength){
    const rank=data.getUint8(i++),count=data.getUint8(i++),first=n;
    let x=i32(i),y=i32(i+4),l=x,r=x,b=y,t=y;i+=8;
    for(let j=0;j<count;j++){
      if(j){
        const dx=i16(i),dy=i16(i+2);i+=4;
        if(dx===-32768){x=i32(i);y=i32(i+4);i+=8}
        else{x+=dx;y+=dy}
        l=Math.min(l,x);r=Math.max(r,x);b=Math.min(b,y);t=Math.max(t,y);
      }
      coords[n++]=x;coords[n++]=y;
    }
    lines.push(rank,first,n,l,b,r,t);
  }
  const boxes=new Int32Array(lines);
  return {coords,boxes,bytes:coords.byteLength+boxes.byteLength};
}

export function waterways(redraw,warn){
  const areas=new Map(),pending=new Set();
  let index;
  return (v,ctx)=>{
    if(v.z<390||v.moving&&index===undefined)return;
    if(!index){
      index=[];
      load('water/index.json').then(rows=>{index=rows;redraw()}).catch(()=>warn('Local water detail unavailable.'));
    }
    for(const [name,w,s,e,n] of index){
      if(s>v.lat+v.dy||n<v.lat-v.dy||w>v.lon+v.dx||e<v.lon-v.dx)continue;
      if(!areas.has(name)){
        if(!pending.has(name)&&!v.moving){
          pending.add(name);
          load('water/'+name).then(polygons=>{
            if(areas.size>=8)areas.delete(areas.keys().next().value);
            areas.set(name,polygons);pending.delete(name);redraw();
          }).catch(()=>warn('Local water detail unavailable.'));
        }
        continue;
      }
      const path=new Path2D();
      for(const ring of areas.get(name)){line(path,v,ring);path.closePath()}
      ctx.fillStyle=v.phase===1?'#04111e':'#102b43';
      ctx.fill(path,'evenodd');
    }
  };
}

export function networks(redraw,warn){
  const files=new Map(),pending=new Set(),failures=new Set();
  let inventory=[],borders=null,queued=false,used=0,desired=[];
  load('roads/index.json').then(rows=>{inventory=rows;redraw()}).catch(()=>warn('Roads offline. Reload to retry.'));
  function schedule(){
    for(const [name] of desired){
      if(pending.size>=4)break;
      if(files.has(name)||pending.has(name)||failures.has(name))continue;
      pending.add(name);
      load('roads/'+name,true).then(buffer=>{
        if(!desired.some(item=>item[0]===name))return;
        const result=decode(buffer);files.set(name,result);used+=result.bytes;
        for(const [id,obj] of files){
          if(used<66000000)break;
          if(!desired.some(item=>item[0]===id)){used-=obj.bytes;files.delete(id)}
        }
      }).catch(()=>{failures.add(name);warn('Some roads unavailable. Reload to retry.')})
        .finally(()=>{pending.delete(name);redraw()});
    }
  }
  return (v,ctx,layers)=>{
    if(layers.borders){
      if(!queued){
        queued=true;
        load('borders.bin').then(rows=>{borders=rows;redraw()}).catch(()=>warn('Borders unavailable.'));
      }
      if(borders&&v.z<160){
        const edges=new Path2D();
        for(const coords of borders)line(edges,v,coords);
        ctx.save();ctx.setLineDash([4,4]);ctx.lineWidth=1.1;ctx.strokeStyle='#f7f4eaa1';ctx.stroke(edges);ctx.restore();
      }
    }
    if(!layers.road||v.z<9){desired=[];return}
    const kinds=v.z<63?'a':v.z<480?'re':'restw';
    desired=inventory.filter(([name,w,s,e,n])=>kinds.includes(name[0])&&s<=v.lat+v.dy&&n>=v.lat-v.dy
      &&Math.abs(wrap((w+e)*.5-v.lon))<=v.dx+(e-w)*.5);
    if(!v.moving)schedule();
    const local=new Path2D(),main=new Path2D();
    const x1=(v.lon-v.dx)*50000,x2=(v.lon+v.dx)*50000,y1=(v.lat-v.dy)*50000,y2=(v.lat+v.dy)*50000;
    for(const [name] of desired){
      const f=files.get(name);
      if(!f)continue;
      const {boxes:m,coords:p}=f;
      for(let j=0;j<m.length;j+=7){
        if(m[j+4]>y2||m[j+6]<y1)continue;
        if(m[j+3]>x2||m[j+5]<x1){
          if(m[j+3]>x2-18000000&&m[j+5]<x1+18000000)continue;
        }
        const major=m[j]<=2;
        if(!major&&v.z<24)continue;
        const path=major?main:local;
        let pen=false,x0,y0;
        for(let k=m[j+1];k<m[j+2];k+=2){
          const a=(p[k]/50000-v.lon)*rad,b=p[k+1]/50000*rad,c=Math.cos(b);
          const east=v.r*c*Math.sin(a),north=v.r*(Math.sin(b)*v.cos-c*Math.cos(a)*v.sin);
          const right=east*v.ca-north*v.sa,forward=east*v.sa+north*v.ca;
          const scale=v.focal/Math.max(v.focal*.08,v.focal+v.sp*forward);
          const x=v.cx+right*scale,y=v.cy-forward*v.cp*scale;
          if(pen&&(x<0&&x0<0||y<0&&y0<0||x>v.w&&x0>v.w||y>v.h&&y0>v.h))pen=false;
          if(!pen)path.moveTo(x,y);
          else path.lineTo(x,y);
          x0=x;y0=y;pen=true;
        }
      }
    }
    if(v.cityMix>.05){
      const night=v.phase===1;
      ctx.save();ctx.lineJoin='round';ctx.lineCap='round';
      ctx.lineWidth=Math.max(1.25,v.ppm*7.5);ctx.strokeStyle=night?'#293348':'#283038be';ctx.stroke(local);
      ctx.strokeStyle=night?'#c09559a0':'#d6ceba83';ctx.lineWidth=Math.max(.55,v.ppm*.68);ctx.stroke(local);
      ctx.lineWidth=Math.max(2,v.ppm*12.5);ctx.strokeStyle=night?'#403831':'#574d40e0';ctx.stroke(main);
      ctx.lineWidth=Math.max(1,v.ppm*1.45);ctx.strokeStyle=night?'#ffb863ed':'#f7c578aa';ctx.stroke(main);
      ctx.restore();return;
    }
    ctx.lineWidth=clamp(v.z/1100,.8,3);ctx.strokeStyle=v.z<130?'#f8f2db55':'#e3edf695';ctx.stroke(local);
    ctx.lineWidth=clamp(v.z/600,1.25,5);ctx.strokeStyle=v.z<40?'#ffcb7a9e':'#ffc36bb8';ctx.stroke(main);
  };
}
