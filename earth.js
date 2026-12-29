// Orthographic globe. Both renderers use the same east/north/front basis as the map overlays.
const vertex = `#version 300 es
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(p*2.-1.,0.,1.);
}`;
const fragment = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec3 east,north,front;
uniform vec2 centre;
uniform float radius,density,zoom;
uniform int phase;
uniform vec4 turn;
uniform float focus;
uniform sampler2D day,lamps,heights;
uniform sampler2DArray detail;
uniform int slots[128];
out vec4 colour;
float hash(vec2 p){
  vec3 t=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  t+=dot(t,t.yzx+33.33);
  return fract((t.x+t.y)*t.z);
}
void main(){
  vec2 pixel=gl_FragCoord.xy;
  vec2 screen=pixel-centre;
  float away=screen.y/max(.03,turn.z-screen.y*turn.w/focus);
  float right=screen.x*(1.+turn.w*away/focus);
  vec2 q=vec2(right*turn.x+away*turn.y,away*turn.x-right*turn.y)/radius;
  float d=length(q),outside=(d-1.)*radius/density;
  vec3 haze=vec3(.18,.54,.92);
  if(d>1.){
    vec2 p=pixel/density;
    vec2 tile=floor(p/8.);
    float star=hash(tile);
    float point=length(mod(p,8.)-vec2(hash(tile+1.),hash(tile-2.))*8.);
    vec3 sky=vec3(.015,.031,.052)+vec3(.019,.033,.056)*exp(-2.*(d-1.));
    sky+=smoothstep(.86,1.,star)*(.16+.52*hash(tile+3.))*exp(-point*point*2.);
    sky+=haze*(.67*exp(-outside*.5)+.18*exp(-outside*.086)+.07*exp(-outside*.014));
    colour=vec4(sky,1.);
    return;
  }
  float z=sqrt(max(0.,1.-dot(q,q)));
  vec3 n=normalize(q.x*east+q.y*north+z*front);
  vec2 uv=vec2(.5+atan(n.y,n.x)/6.283185307,.5-asin(clamp(n.z,-1.,1.))/3.141592654);
  vec3 earth=texture(day,uv).rgb;
  if(zoom>3.){
    vec2 cell=clamp(uv*vec2(16.,8.),vec2(0.),vec2(15.999999,7.999999));
    int slot=slots[int(cell.x)+16*int(cell.y)];
    if(slot>=0)earth=mix(earth,texture(detail,vec3(fract(cell),float(slot))).rgb,smoothstep(3.,5.,zoom));
  }
  vec2 du=vec2(1./2160.,0.),dv=vec2(0.,1./1080.);
  float altitude=texture(heights,uv).r;
  float ridge=texture(heights,uv+du).r-texture(heights,uv-du).r
             +texture(heights,uv+dv).r-texture(heights,uv-dv).r;
  float relief=clamp(1.+ridge*1.7,.60,1.43);
  float sun=phase==1?0.:phase==2?1.:1.-smoothstep(-.12,.56,q.x-.24*q.y-.16*z);
  float lights=texture(lamps,uv).r;
  vec3 lit=pow(earth,vec3(.89)) * vec3(1.04,1.08,1.04)*relief;
  lit+=vec3(.018,.046,.083)+altitude*vec3(.045,.026,.011);
  vec3 dark=vec3(.008,.029,.066)+earth*vec3(.080,.145,.23)*relief;
  dark+=vec3(1.,.59,.215)*pow(lights,1.47)+vec3(.30,.37,.30)*pow(lights,5.);
  vec3 globe=mix(dark,lit,sun);
  globe+=vec3(.22,.093,.021)*(1.-abs(sun-.50)*2.)*z;
  float local=smoothstep(36.,410.,zoom);
  globe=mix(globe,mix(vec3(.031,.065,.105),lit*.35+vec3(.061,.095,.128),sun),local*.83);
  if(zoom>1000.){
    vec3 localBase=phase==1?vec3(.04,.072,.11):mix(vec3(.206,.244,.227),vec3(.267,.294,.283),earth.g);
    globe=mix(globe,localBase,smoothstep(1000.,5400.,zoom)*.69);
  }
  globe*=.68+.32*sqrt(z);
  globe+=haze*(.38*pow(1.-z,2.2)+.49*pow(1.-z,10.))+vec3(.41,.33,.25)*exp(outside*.92);
  colour=vec4(globe,1.);
}`;

function img(url){
  return new Promise((resolve,reject)=>{
    const picture=new Image();
    picture.onload=()=>resolve(picture);
    picture.onerror=reject;
    picture.src='atlas/'+url;
  });
}

function webgl(canvas,gl,redraw,warn){
  const program=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
    const shader=gl.createShader(type);
    gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const u={};
  for(const key of 'east north front centre radius density zoom phase slots turn focus'.split(' '))u[key]=gl.getUniformLocation(program,key);
  const D=gl.TEXTURE_2D,A=gl.TEXTURE_2D_ARRAY;
  const images=['day','lamps','heights','detail'].map((name,i)=>{
    gl.uniform1i(gl.getUniformLocation(program,name),i);
    const tex=gl.createTexture(),target=i===3?A:D;
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(target,tex);
    gl.texParameteri(target,gl.TEXTURE_WRAP_S,target===D?gl.REPEAT:gl.CLAMP_TO_EDGE);
    gl.texParameteri(target,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    gl.texParameteri(target,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
    gl.texParameteri(target,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
    if(target===D)gl.texImage2D(D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
    else gl.texImage3D(A,0,gl.RGBA,1,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
    return tex;
  });
  function upload(i,pic){
    gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(D,images[i]);
    gl.texImage2D(D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,pic);redraw();
  }
  let ready=false;
  img('day-mini.webp').then(p=>{if(!ready)upload(0,p)}).catch(()=>{});
  img('day.webp').then(p=>{ready=true;upload(0,p)}).catch(()=>warn('Showing lower resolution imagery.'));
  img('lights.png').then(p=>upload(1,p)).catch(()=>warn('Night lights unavailable.'));
  img('relief.png').then(p=>upload(2,p)).catch(()=>warn('Terrain shading unavailable.'));
  const slots=new Int32Array(128).fill(-1), cache=new Map(),pending=new Set(),failed=new Set(),limit=12;
  let allocated=false,wanted=[];
  function tiles(v){
    if(v.z<3.12){wanted=[];return}
    const tx=(v.lon+180)/22.5-.5,ty=(90-v.lat)/22.5-.5;
    const cos=Math.max(.07,Math.cos(v.lat*Math.PI/180));
    const near=[];
    for(let id=0;id<128;id++){
      const x=id%16,y=id>>4,dx=Math.abs(tx-x),dy=Math.abs(ty-y);
      const across=Math.min(dx,16-dx)*cos;
      if((across-.5*cos)*.38*v.r>v.w*.75||(dy-.5)*.38*v.r>v.h*.72)continue;
      near.push([id,across*across+dy*dy]);
    }
    wanted=near.sort((a,b)=>a[1]-b[1]).slice(0,limit).map(t=>t[0]);
    if(!allocated){
      gl.activeTexture(gl.TEXTURE3);
      gl.texImage3D(A,0,gl.RGBA,1024,1024,limit,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      allocated=true;
    }
    for(const id of wanted){
      if(pending.size>=4)break;
      if(cache.has(id)||pending.has(id)||failed.has(id))continue;
      pending.add(id);
      img('tiles/'+(id%16)+'-'+(id>>4)+'.webp').then(p=>{
        if(!wanted.includes(id))return;
        let slot=cache.size;
        if(slot>=limit){
          const old=[...cache.keys()].find(k=>!wanted.includes(k));
          slot=cache.get(old);cache.delete(old);slots[old]=-1;
        }
        gl.activeTexture(gl.TEXTURE3);
        gl.texSubImage3D(A,0,0,0,slot,1024,1024,1,gl.RGBA,gl.UNSIGNED_BYTE,p);
        cache.set(id,slot);slots[id]=slot;
      }).catch(()=>{warn('Some imagery is at lower resolution.');failed.add(id)})
        .finally(()=>{pending.delete(id);redraw()});
    }
  }
  return v=>{
    if(!v.moving)tiles(v);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.uniform2f(u.centre,v.cx*v.px,(v.h-v.cy)*v.px);
    gl.uniform4f(u.turn,v.ca,v.sa,v.cp,v.sp);
    gl.uniform1f(u.focus,v.focal*v.px);
    gl.uniform1f(u.radius,v.r*v.px);gl.uniform1f(u.density,v.px);
    gl.uniform1f(u.zoom,v.z);gl.uniform1i(u.phase,v.phase);
    gl.uniform3fv(u.east,v.east);gl.uniform3fv(u.north,v.north);gl.uniform3fv(u.front,v.front);
    gl.uniform1iv(u.slots,slots);
    gl.drawArrays(gl.TRIANGLES,0,3);
  };
}

// Render the same sphere at a lower resolution when hardware acceleration is disabled.
function software(canvas,redraw,warn){
  const ctx=canvas.getContext('2d'),flat=document.createElement('canvas'),src=flat.getContext('2d');
  let day,night;
  function read(p){
    flat.width=2048;flat.height=1024;src.drawImage(p,0,0,2048,1024);
    return src.getImageData(0,0,2048,1024).data;
  }
  img('day.webp').then(p=>{day=read(p);redraw()}).catch(()=>warn('Imagery unavailable. Reload to retry.'));
  img('lights.png').then(p=>{night=read(p);redraw()}).catch(()=>warn('Lights unavailable.'));
  return v=>{
    if(!day)return;
    const s=Math.min(1,(v.moving?360:920)/Math.max(v.w,v.h));
    const w=Math.ceil(v.w*s),h=Math.ceil(v.h*s),frame=ctx.createImageData(w,h),out=frame.data;
    const {east:E,north:N,front:F}=v;
    for(let j=0;j<h;j++)for(let i=0;i<w;i++){
      const sy=v.cy-j/s,forward=sy/(v.cp-v.sp*sy/v.focal);
      const right=(i/s-v.cx)*(1+v.sp*forward/v.focal);
      const a=(right*v.ca+forward*v.sa)/v.r,b=(forward*v.ca-right*v.sa)/v.r,d=1-a*a-b*b;
      if(d<0)continue;
      const z=Math.sqrt(d),k=(j*w+i)*4;
      const u=Math.atan2(E[1]*a+N[1]*b+F[1]*z,E[0]*a+N[0]*b+F[0]*z);
      const t=Math.asin(Math.max(-1,Math.min(1,N[2]*b+F[2]*z)));
      const p=4*((Math.floor(1024+u*1024/Math.PI)&2047)+2048*Math.min(1023,Math.floor(512-t*1024/Math.PI)));
      const sun=v.phase===1?0:v.phase===2?1:Math.min(1,Math.max(0,1.1-1.8*(a-.24*b)));
      const lamp=(night?.[p]||0)*(1-sun);
      out[k]=day[p]*(.12+sun)+lamp+7;
      out[k+1]=day[p+1]*(.18+sun)+lamp*.73+15;
      out[k+2]=day[p+2]*(.24+sun)+lamp*.36+28;
      out[k+3]=255;
    }
    flat.width=w;flat.height=h;src.putImageData(frame,0,0);
    ctx.clearRect(0,0,canvas.width,canvas.height);ctx.drawImage(flat,0,0,canvas.width,canvas.height);
  };
}

export function makeEarth(canvas,redraw,warn){
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,powerPreference:'low-power'});
  if(!gl)return software(canvas,redraw,warn);
  let render;
  const setup=()=>{render=webgl(canvas,gl,redraw,warn);redraw()};
  canvas.addEventListener('webglcontextlost',e=>{e.preventDefault();warn('Restoring map graphics…')});
  canvas.addEventListener('webglcontextrestored',setup);
  setup();
  return v=>render(v);
}
