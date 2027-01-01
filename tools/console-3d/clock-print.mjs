// 钟楼正侧视。直接取原始网格的局部正面，一次覆盖采样，转角或倒拖只更新各件的矩阵。
// 不读取上一帧，回放和实机共用。吊车、杆、角柱、踏面和接触影仍走原深度通路。
import {compose,move,size} from './geometry.mjs';
import {bounds} from './mesh.mjs';

const bakeVertex=`#version 300 es
layout(location=0) in vec3 pos;
layout(location=1) in vec3 norm;
layout(location=2) in vec4 pigment;
uniform vec3 origin,center;
uniform vec2 span;
out vec3 face,color;
out float edge;
void main(){
  vec3 p=pos+origin-center;
  gl_Position=vec4(2.*p.xy/span,-p.z/32.,1.);
  edge=dot(pos.xy,vec2(-.13836,-.98295));
  face=norm;color=pigment.rgb;
}`;
const bakeFragment=`#version 300 es
precision highp float;
uniform int kind,part;
in vec3 face,color;
in float edge;
out vec4 ink;
void main(){
  // 原摆杆与盘面共用一个网格。沿原来的切口裁开，只让活动吊杆接上去。
  if(part==2&&edge<11.)discard;
  vec3 n=normalize(face);
  if(n.z<0.)n=-n;
  vec3 paint=mix(12.92*color,1.055*pow(max(color,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,color));
  float sun=max(0.,dot(n,vec3(-.44,.75,.49)));
  float band=floor(4.*sun+.5)*.25;
  vec3 c=paint*(vec3(.55,.56,.61)+vec3(.74,.63,.44)*band);
  if(kind==1)c=paint*vec3(1.13,.99,.93)+.04;
  // 高窗、表盘和摆锤各留不同的明度范围。窄铜环的亮度固定，不再随镜面法线闪白。
  if(part==1)c=mix(c,vec3(.39,.318,.32),.78);
  else if(part==2){
    float y=dot(c,vec3(.26,.63,.11));
    vec3 shade=mix(vec3(.22,.123,.137),vec3(.807,.48,.157),clamp((y-.1)*2.1,0.,1.));
    c=mix(shade,vec3(.978,.789,.436),clamp((y-.56)*2.6,0.,1.));
  }else c=mix(c,vec3(.437,.345,.37),kind==1?.33:.34);
  ink=vec4(floor(c*22.+.5)/22.,1.);
}`;
const pieceVertex=`#version 300 es
uniform mat4 pose,projection;
uniform float lens;
out vec2 uv;
out float depth;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  vec4 world=pose*vec4(uv-.5,0.,1.);
  depth=world.z;
  gl_Position=projection*world;
  gl_Position.zw*=1.+max(0.,gl_Position.z)*lens;
}`;
const pieceFragment=`#version 300 es
precision highp float;
uniform highp sampler2D sheet;
uniform float bend,lens;
in vec2 uv;
in float depth;
layout(location=0) out vec4 albedo;
layout(location=1) out vec4 normal;
void main(){
  // 格心保留原色，只在跨过格边的一个显示像素内按覆盖率交接。亚像素运动不跳整格。
  vec2 count=vec2(textureSize(sheet,0)),p=uv*count;
  vec2 d=clamp(fwidth(p),.001,1.);
  vec2 q=p-.5;
  vec2 coord=floor(q)+.5+clamp((fract(q)-.5)/d+.5,0.,1.);
  if(any(greaterThanEqual(uv,vec2(1.)))||(lens>0.&&depth>-14.4))discard;
  vec4 c=texture(sheet,coord/count);
  if(c.a<.01)discard;
  c.rgb*=mix(vec3(1.),bend<0.?vec3(.65,.74,.88):vec3(1.08,1.04,.98),abs(bend));
  albedo=c;
  // 第二附件写入专用标识，避免屏幕网格再次采样到已经上色的物件。
  normal=vec4(0.,0.,0.,1.);
}`;

// 各面共用同一只轮、同一组针和表盘。换精度时释放旧图，缩放、前进和倒拖均不新建纹理。
export function clockPrint(camera,program){
  const g=camera.gl,bake=program(bakeVertex,bakeFragment),piece=program(pieceVertex,pieceFragment);
  const cache=new Map(),target=g.createFramebuffer(),resolve=g.createFramebuffer();
  const color=g.createRenderbuffer(),z=g.createRenderbuffer();
  const samples=Math.min(4,g.getParameter(g.MAX_SAMPLES));
  let rows;
  function clear(){
    for(const {ink} of cache.values())g.deleteTexture(ink);
    cache.clear();
  }
  camera.release.push(()=>{
    clear();g.deleteFramebuffer(target);g.deleteFramebuffer(resolve);
    g.deleteRenderbuffer(color);g.deleteRenderbuffer(z);
  });
  // 按原网格的边界分配纹理，先多重采样，再一次性收成离散色格与透明度。
  function stamp(group,part){
    const first=group[0],{center,size:extent}=first.printBox||bounds(group);
    const span=extent.slice(0,2);
    // 物件本地长度乘格密度。后墙受斜投影压缩，窗格与机件分别取样，不随相机距离切档。
    const scale=rows*(part===2?.018:part===1?.015:.017);
    const [w,h]=span.map((v,i)=>Math.max(2,Math.round(v*scale*(part===1&&i?1.46:1))));
    g.bindFramebuffer(g.FRAMEBUFFER,target);
    for(const [buffer,format,attachment] of [[color,g.RGBA8,g.COLOR_ATTACHMENT0],[z,g.DEPTH_COMPONENT24,g.DEPTH_ATTACHMENT]]){
      g.bindRenderbuffer(g.RENDERBUFFER,buffer);
      g.renderbufferStorageMultisample(g.RENDERBUFFER,samples,format,w,h);
      g.framebufferRenderbuffer(g.FRAMEBUFFER,attachment,g.RENDERBUFFER,buffer);
    }
    g.viewport(0,0,w,h);g.enable(g.DEPTH_TEST);g.depthMask(true);
    g.clearBufferfv(g.COLOR,0,[0,0,0,0]);g.clear(g.DEPTH_BUFFER_BIT);
    g.useProgram(bake.prg);
    g.uniform3fv(bake.loc.center,center);g.uniform2fv(bake.loc.span,span);g.uniform1i(bake.loc.part,part);
    for(const o of group){
      g.uniform1i(bake.loc.kind,o.material);
      g.uniform3fv(bake.loc.origin,o.origin);g.bindVertexArray(o.vao);
      const i=o.indices;
      g.drawElements(g.TRIANGLES,i.count,i.type,i.offset);
    }
    g.bindVertexArray(null);
    const ink=g.createTexture();
    g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_2D,ink);
    g.texStorage2D(g.TEXTURE_2D,1,g.RGBA8,w,h);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
    for(const k of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(g.TEXTURE_2D,k,g.CLAMP_TO_EDGE);
    g.bindFramebuffer(g.DRAW_FRAMEBUFFER,resolve);
    g.framebufferTexture2D(g.DRAW_FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,ink,0);
    g.blitFramebuffer(0,0,w,h,0,0,w,h,g.COLOR_BUFFER_BIT,g.NEAREST);
    // 轴尾伸进墙内。取轮盘所在的平面，保留三针与表盘的原深度顺序。
    const plane=first.group==='Wheel'?first.origin[2]:first.name==='Dial_Axle'?first.hi[2]:center[2];
    return {ink,pose:compose(move(center[0],center[1],plane),size(...span,1))};
  }
  // 镜头切层或同屏比稿只改变投影队列，未入镜的墙不预先分配纹理。
  function prepare(groups,height){
    if(rows!==height){clear();rows=height;}
    const layers=new Map(),rest=[];
    for(const o of groups){
      const part=o.cut===2?2:o.cut===3?(o.layer===1?1:3):0;
      if(!part||(!o.printBox&&!o.name)){rest.push(o);continue;}
      const key=o.printBox?.key||o.name;
      // 转角时两面可同时引用同一轮。分开投影，两面共用一张固定的底色图。
      const id=key+'/'+(o.time<0?1:0);
      if(!layers.has(id))layers.set(id,{part,key,group:[]});
      layers.get(id).group.push(o);
    }
    const pieces=[];
    for(const {part,key,group} of layers.values()){
      if(!cache.has(key))cache.set(key,stamp(group,part));
      const {ink,pose}=cache.get(key),o=group[0];
      pieces.push({ink,pose:compose(o.model,pose),bend:o.time||0,wall:part!==2});
    }
    return {rest,pieces};
  }
  // 在场景的深度缓冲上合成预乘颜色，保留横梁、钢板与吊轨的遮挡。
  function draw(pieces,projection,lens){
    const u=piece.loc;
    g.useProgram(piece.prg);
    g.uniformMatrix4fv(u.projection,false,projection);
    g.uniform1i(u.sheet,7);g.activeTexture(g.TEXTURE7);
    g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE_MINUS_SRC_ALPHA);
    for(const p of pieces){
      g.bindTexture(g.TEXTURE_2D,p.ink);
      g.uniformMatrix4fv(u.pose,false,p.pose);
      g.uniform1f(u.bend,p.bend);g.uniform1f(u.lens,p.wall?lens:0);
      g.drawArrays(g.TRIANGLES,0,3);
    }
    g.disable(g.BLEND);
  }
  return {prepare,draw,clear};
}
