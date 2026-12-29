// One metre coordinate system for building walls, stepped profiles and roof ornaments.
// Width runs along the original surveyed building axis. The instance buffer is camera-relative.
const vertex=`#version 300 es
precision highp float;
layout(location=0) in vec4 point;
layout(location=1) in vec4 rect;
layout(location=2) in vec4 levels;
layout(location=3) in vec4 style;
layout(location=4) in vec4 finish;
uniform vec4 screen,turn;
uniform vec2 camera;
uniform bool shadow;
out vec3 local;
flat out vec4 traits;
flat out vec4 paint;
flat out vec4 shape;
flat out vec2 face;
void main(){
  float height=levels.y;
  float angle=levels.z,kind=style.x,roof=style.y;
  bool peak=roof>=2. && height>2.1 && finish.w>=0.;
  float rise=peak?min(min(rect.z,rect.w)*.24,min(4.5,height*.40)):0.;
  vec2 corner=point.xy;
  if(point.z>1.5){
    float length=roof==2.||roof==7.||roof==13.?1.:roof==3.||roof==12.?.52:0.;
    corner*=rect.z>rect.w?vec2(length,0.):vec2(0.,length);
  }
  mat2 axes=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));
  vec2 offset=axes*(corner*rect.zw);
  float floorZ=point.z>1.5?height:point.z*(height-rise);
  vec3 p=vec3(rect.xy+offset,levels.x+floorZ);
  if(shadow){p.xy+=vec2(.71,.38)*p.z;p.z=0.;}
  p*=camera.x;
  float right=p.x*turn.x-p.y*turn.y,away=p.x*turn.y+p.y*turn.x;
  float up=away*turn.z+p.z*turn.w,depth=away*turn.w-p.z*turn.z;
  float w=1.+depth/camera.y;
  gl_Position=vec4(screen.zw*w+2.*vec2(right,up)/screen.xy,w-.10,w);
  vec2 normal=point.w==0.?vec2(0.,-1.):point.w==1.?vec2(1.,0.):point.w==2.?vec2(0.,1.):vec2(-1.,0.);
  face=axes*normal;
  bool along=point.w==0.||point.w==2.;
  float span=along?rect.z:rect.w;
  local=vec3((corner+.5)*rect.zw,floorZ);
  traits=style;paint=finish;
  shape=vec4(span,height-rise,levels.w,point.w);
}`;
const fragment=`#version 300 es
precision highp float;
in vec3 local;
flat in vec4 traits;
flat in vec4 paint;
flat in vec4 shape;
flat in vec2 face;
uniform bool shadow;
uniform int phase;
uniform float fade;
out vec4 colour;
float hash(vec2 p){
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
void main(){
  bool night=phase==1;
  if(shadow){colour=vec4(.022,.039,.060,(night?.22:.35)*fade);return;}
  float kind=traits.x,mat=traits.z,seed=traits.w;
  float side=shape.w;
  bool top=side>=4.;
  vec3 base=mix(vec3(.37,.405,.433),vec3(.78,.736,.643),seed);
  bool glass=mat==3.||kind==18.||kind==5.&&shape.z>10.;
  if(mat==1.||kind==2.)base=mix(vec3(.40,.235,.195),vec3(.69,.451,.32),seed);
  if(mat==4.||mat==2.)base=mix(vec3(.47,.478,.493),vec3(.817,.783,.69),seed);
  if(mat==6.)base=mix(vec3(.296,.34,.362),vec3(.68,.67,.65),seed);
  if(glass)base=mix(vec3(.175,.274,.329),vec3(.535,.602,.624),seed);
  if(paint.r>=0.)base=paint.rgb;
  float key=dot(face,normalize(vec2(-.71,-.38)));
  float lit=.54+.46*max(0.,key)+.09*face.y;
  vec3 sun=phase==0?vec3(1.16,1.0,.815):vec3(1.06,1.05,1.0);
  vec3 wall=base*lit*mix(vec3(.86,.97,1.1),sun,max(key,0.));
  if(top){
    float slope=traits.y>=2.?(.88+.12*key):1.;
    vec3 cap=traits.y>=2.?mix(vec3(.216,.255,.29),vec3(.50,.34,.27),seed):
      mix(base,vec3(.664,.647,.58),.42);
    if(paint.w<0.)cap=base;
    if(traits.y<2.&&paint.w>=0.)cap*=mix(.70,1.,smoothstep(.0,.48,min(local.x,local.y)));
    wall=cap*sun*slope;
    if(night)wall=wall*vec3(.19,.23,.32)+vec3(.007,.012,.021);
  }else{
    if(night)wall=wall*vec3(.19,.245,.33)+vec3(.006,.012,.023);
    float floorCount=max(1.,shape.z);
    if(paint.w>=0.&&shape.x>=2.8&&shape.y>2.2&&kind!=15.){
      float s=side==0.||side==2.?local.x:local.y;
      float columns=max(1.,floor(shape.x/(glass?2.48:3.55)+.5));
      vec2 grid=vec2(s/shape.x,local.z/shape.y)*vec2(columns,floorCount);
      vec2 cell=fract(grid);
      float rand=hash(floor(grid)+vec2(87.*seed+13.*side,seed*149.));
      float row=hash(vec2(floor(grid.y),seed*942.));
      vec2 extent=glass?vec2(.405,.385):vec2(.254,.285);
      vec2 border=abs(cell-vec2(.5,.535))-extent;
      vec2 aa=max(vec2(.01),fwidth(grid)*.46);
      float pane=1.-smoothstep(-aa.x,aa.x,border.x);
      pane*=1.-smoothstep(-aa.y,aa.y,border.y);
      float detail=1.-smoothstep(.54,1.5,max(aa.x,aa.y));
      pane=mix(glass?.57:.28,pane,detail);
      float occupied=step(night?.60:phase==0?.78:.966,.77*rand+.23*row);
      vec3 reflective=mix(vec3(.085,.126,.171),vec3(.308,.408,.475),.31*seed+.36*row+.33*rand);
      if(glass)reflective+=vec3(.085,.10,.11)*max(key,0.);
      vec3 lamp=mix(vec3(.98,.547,.206),vec3(1.,.89,.64),rand);
      vec3 windowColor=night?reflective*.225:reflective;
      float glow=(night?.46:phase==0?.11:.025)*(.5+row);
      windowColor=mix(windowColor,lamp,mix(glow,occupied*(night?.96:.70),detail*.84));
      wall=mix(wall,windowColor,pane);
      if(night)wall+=occupied*lamp*.062;
    }
    wall*=.77+.23*smoothstep(.0,8.,local.z);
  }
  if(paint.w < -1.5)wall=base*1.18;
  float mist=clamp(1.-gl_FragCoord.w,0.,.58);
  wall=mix(wall,night?vec3(.094,.146,.221):vec3(.47,.56,.68),mist*.88);
  colour=vec4(wall,fade);
}`;

function mesh(){
  const corners=[[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]];
  const data=[];
  for(let face=0;face<4;face++){
    const a=corners[face],b=corners[(face+1)%4];
    for(const z of [0,1])for(const [p,t] of [[a,z],[b,z],[b,z+1],[a,z],[b,z+1],[a,z+1]]){
      data.push(...p,t,face+z*4);
    }
  }
  return new Float32Array(data);
}

export function renderer(canvas,redraw){
  const gl=canvas.getContext('webgl2',{alpha:true,premultipliedAlpha:false,depth:true,antialias:true});
  if(!gl)return null;
  const build=()=>{
    const vao=gl.createVertexArray();
    gl.bindVertexArray(vao);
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
    for(const name of ['screen','turn','camera','phase','shadow','fade'])u[name]=gl.getUniformLocation(program,name);
    gl.bindBuffer(gl.ARRAY_BUFFER,gl.createBuffer());
    const unit=mesh();
    gl.bufferData(gl.ARRAY_BUFFER,unit,gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);
    const instances=gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER,instances);
    for(let i=1;i<=4;i++){
      gl.enableVertexAttribArray(i);gl.vertexAttribPointer(i,4,gl.FLOAT,false,64,(i-1)*16);gl.vertexAttribDivisor(i,1);
    }
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
    gl.clearColor(0,0,0,0);
    const landmarks=meshRenderer(gl);
    return (v,data,n,models)=>{
      gl.useProgram(program);gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,instances);gl.enable(gl.CULL_FACE);
      gl.viewport(0,0,canvas.width,canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
      if(!n&&!models.length)return;
      gl.uniform4f(u.screen,v.w,v.h,2*v.cx/v.w-1,1-2*v.cy/v.h);
      gl.uniform4f(u.turn,v.ca,v.sa,v.cp,v.sp);
      gl.uniform2f(u.camera,v.ppm,v.focal);
      gl.uniform1i(u.phase,v.phase);
      gl.uniform1f(u.fade,Math.min(1,v.cityMix*6.5));
      gl.bufferData(gl.ARRAY_BUFFER,data.subarray(0,n*16),gl.DYNAMIC_DRAW);
      if(v.ppm>.19){
        gl.uniform1i(u.shadow,1);
        gl.drawArraysInstanced(gl.TRIANGLES,0,unit.length/4,n);
        gl.clear(gl.DEPTH_BUFFER_BIT);
      }
      gl.uniform1i(u.shadow,0);gl.drawArraysInstanced(gl.TRIANGLES,0,unit.length/4,n);
      if(models.length)landmarks(v,models);
    };
  };
  let paint=build();
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault()});
  canvas.addEventListener('webglcontextrestored',()=>{paint=build();redraw()});
  return (v,data,n,models)=>paint(v,data,n,models);
}

// Static triangles for the game's separate landmark models. Keep only visible models on the GPU.
function meshRenderer(gl){
  const vertexSource=`#version 300 es
    precision highp float;
    layout(location=0) in vec3 point;
    layout(location=1) in vec4 surface;
    uniform vec4 screen,turn;
    uniform vec2 camera,anchor;
    out vec3 metres;
    out vec4 material;
    void main(){
      metres=point;
      vec3 p=vec3(point.xy+anchor,point.z)*camera.x;
      float x=p.x*turn.x-p.y*turn.y,y=p.x*turn.y+p.y*turn.x;
      float up=y*turn.z+p.z*turn.w,depth=y*turn.w-p.z*turn.z;
      float w=1.+depth/camera.y;
      gl_Position=vec4(screen.zw*w+2.*vec2(x,up)/screen.xy,w-.1,w);
      material=surface;
    }`;
  const fragmentSource=`#version 300 es
    precision highp float;
    in vec3 metres;
    in vec4 material;
    uniform int phase;
    uniform float fade;
    out vec4 colour;
    void main(){
      vec3 n=normalize(cross(dFdx(metres),dFdy(metres)));
      float light=max(dot(n,normalize(vec3(-.71,-.38,1.))),0.);
      vec3 tone=material.rgb*(.56+.59*light);
      if(phase==1)tone*=vec3(.22,.28,.40);
      if(phase==0)tone*=vec3(1.09,1.,.89);
      if(material.w>.5)tone=material.rgb*(phase==1?1.33:1.10);
      colour=vec4(tone,fade);
    }`;
  const p=gl.createProgram();
  for(const [type,src] of [[gl.VERTEX_SHADER,vertexSource],[gl.FRAGMENT_SHADER,fragmentSource]]){
    const shader=gl.createShader(type);gl.shaderSource(shader,src);gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(p,shader);gl.deleteShader(shader);
  }
  gl.linkProgram(p);
  if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
  const u={},buffers=new Map();
  for(const k of ['screen','turn','camera','anchor','phase','fade'])u[k]=gl.getUniformLocation(p,k);
  return (v,models)=>{
    gl.useProgram(p);gl.disable(gl.CULL_FACE);
    gl.uniform4f(u.screen,v.w,v.h,2*v.cx/v.w-1,1-2*v.cy/v.h);
    gl.uniform4f(u.turn,v.ca,v.sa,v.cp,v.sp);
    gl.uniform2f(u.camera,v.ppm,v.focal);gl.uniform1i(u.phase,v.phase);
    gl.uniform1f(u.fade,Math.min(1,v.cityMix*6.5));
    for(const [key,item] of buffers){
      if(!models.some(m=>m.tri===key)){
        gl.deleteVertexArray(item.vao);gl.deleteBuffer(item.buffer);buffers.delete(key);
      }
    }
    for(const {x,y,tri} of models){
      if(!buffers.has(tri)){
        const vertices=new Float32Array(tri.length/13*21);
        let at=0;
        for(let j=0;j<tri.length;j+=13)for(let i=j;i<j+9;i+=3){
          vertices[at++]=tri[i];vertices[at++]=tri[i+1];vertices[at++]=tri[i+2];
          for(let k=j+9;k<j+12;k++)vertices[at++]=tri[k]/255;
          vertices[at++]=tri[j+12];
        }
        const vao=gl.createVertexArray(),buffer=gl.createBuffer();
        gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
        gl.bufferData(gl.ARRAY_BUFFER,vertices,gl.STATIC_DRAW);
        gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,28,0);
        gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,4,gl.FLOAT,false,28,12);
        buffers.set(tri,{vao,buffer});
      }
      gl.bindVertexArray(buffers.get(tri).vao);
      gl.uniform2f(u.anchor,x,y);
      gl.drawArrays(gl.TRIANGLES,0,tri.length/13*3);
    }
  };
}
