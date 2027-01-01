// F08 用同一套网格生成透明的正侧视像素片。工作台按双车实录合成，战斗按在位机件合成。
// 车身不随路面、缩放或光源重烘，转轮和可变形链板继续随悬挂运动。
import {basis,bounds,choose,fit,matrix,openMesh} from './mesh.mjs';
import {compose,move,size} from './geometry.mjs';

export const vehicleRows=480,referenceRows=144;
// 三景取自不同战斗步。臼炮网格已带入导出当步的仰角和后坐，制片时按耳轴到管口的实测值还原。
export const mortarPose={
  tower:{angle:74.66666,back:0},clock:{angle:72.83481,back:0},channel:{angle:67.32250,back:1}
};
const front=basis(0,0);
const vertex=`#version 300 es
precision highp float;
uniform mat4 pose,projection;
uniform vec2 screen;
out vec2 uv;
void main(){
  vec2 xy=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  uv=xy;
  vec4 anchor=projection*pose[3];
  gl_Position=projection*pose*vec4(xy-.5,0.,1.);
  // 吸附整件的支点。斜坡上的旋转和轮轴位置仍由战斗姿态决定。
  gl_Position.xy+=round(anchor.xy*screen*.5)*2./screen-anchor.xy;
}`;
const fragment=`#version 300 es
precision highp float;
uniform highp sampler2D plate;
uniform highp sampler2DShadow atlas;
uniform mat4 pose,lightProjection;
uniform bool lit;
in vec2 uv;
layout(location=0) out vec4 albedo;
layout(location=1) out vec4 normal;
void main(){
  if(any(greaterThanEqual(uv,vec2(1.))))discard;
  vec4 ink=texture(plate,uv);
  if(ink.a<.5)discard;
  if(lit){
    // 在固定格心读当前的日照。只改变已有色块的受光，阴影不参与二次选色或轮廓判定。
    vec2 count=vec2(textureSize(plate,0));
    vec2 cell=(floor(uv*count)+.5)/count;
    vec3 p=(lightProjection*pose*vec4(cell-.5,0.,1.)).xyz*.5+.5;
    float sun=texture(atlas,p-vec3(0.,0.,.00055));
    ink.rgb*=mix(vec3(.87,.90,.96),vec3(1.03,1.,.97),sun);
  }
  albedo=ink;
  normal=vec4(.5,.5,1.,.7);
}`;

// 工作台按整车制片，实战按可独立损坏的机件制片。两边用同一张原画、钢框网格和硬边色阶。
function bake(camera,hull,axes,projection,step,part){
  const g=camera.gl,u=camera.stage.loc,unit=camera.view.pixel/720;
  g.useProgram(camera.stage.prg);
  g.uniform1i(u.bake,1);g.uniform1i(u.style,2);
  g.uniform3fv(u.eye,axes[2]);g.uniform3fv(u.light,[-.44,.72,.54]);
  g.uniformMatrix4fv(u.projection,false,projection);
  g.uniform2f(u.cell,unit,unit/Math.cos(camera.view.pitch*Math.PI/180));
  g.uniform1f(u.spoke,Math.min(3.2,Math.max(1,2.45*step/unit)));
  camera.projectInk(part);
  // 去掉行进中的世界矩阵。这里只绘制模型原始局部坐标，姿态留到合成时应用。
  camera.drawMeshes(camera.stage,hull.map(o=>({...o,model:null})));
  g.uniform1i(u.bake,0);
}

// 实车会倒装、抬炮、换向、断链和掉件，不能将工作台的两辆完整展车贴在战场上。
// 按六排车身加上下留边的 160 格高度取 480 行。炮管绕自己的耳轴另存，驾驶员留给在位乘员画笔。
export async function battlePlates(camera,signal){
  const g=camera.gl,groups=camera.model.groups,unit=camera.view.pixel/720;
  const mortar=mortarPose[camera.view.field];
  const c=Math.cos(camera.view.pitch*Math.PI/180),scale=vehicleRows/160;
  // 独立库里的整件火器和四足没有分离转轴，保留正式活动机构。只取本次签位能逐件装配的外壳。
  const extras=['plate','armor','cockpit','cockpit_pair','tank_s','tank_tall','boiler_s','bucket'];
  const windows={boiler:[11,19,26,20],water:[8,11,32,29],boiler_s:[5,21,14,20],tank_s:[5,8,14,10],tank_tall:[5,12,14,25]};
  // 三行八列容纳七种车身件、三套炮管与前壳、轮毂、两名乘员和八件独立库外壳。
  const w=56*scale,h=vehicleRows/3,slots=new Map(),columns=8;
  const sheet=document.createElement('canvas');
  sheet.width=camera.canvas.width=columns*w;
  sheet.height=camera.canvas.height=vehicleRows;
  g.bindFramebuffer(g.FRAMEBUFFER,null);
  g.enable(g.DEPTH_TEST);g.depthMask(true);
  g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
  // 独立视口按真实尺寸正投影，撤销建模时为了抵消场景俯角而预拉伸的纵轴。
  function print(key,pieces,offset=0){
    const x=slots.size%columns*w,y=Math.floor(slots.size/columns)*h;
    const center=pieces[0].origin.slice();
    center[0]+=offset*unit;
    g.viewport(x,vehicleRows-y-h,w,h);
    // 独立库按每格 0.075 米建模，没有场景的俯角预拉伸。
    const kit=pieces[0].role==='kit',span=h*(kit ? .075 : unit/c)/scale;
    bake(camera,pieces,front,matrix(center,front,span,(kit?1:c)*w/h),span/h,kit||key==='boiler'?key:null);
    slots.set(key,{x,y,offset});
  }
  for(const part of ['boiler','water','helmet','armor_heavy','cannon','mg2','mortar']){
    const pieces=choose(groups,{scope:'part',part},4).filter(o=>!o.name.includes('_Driver_'));
    const barrel=pieces.filter(o=>o.name.endsWith('_Barrel'));
    if(!barrel.length){print(part,pieces);continue;}
    // 炮管在背板与耳轴、炮床之间运动。前壳以机匣原点定位，不能借用臼炮左右齿轮的偏心轴。
    print(part,pieces.filter(o=>o.group==='Casing'));
    print(part+'_Barrel',barrel,part==='cannon'?16:0);
    print(part+'_Front',pieces.filter(o=>o.group==='Car'&&!o.name.endsWith('_Barrel')));
  }
  print('wheel',groups.filter(o=>o.variant===3&&o.role==='player'&&o.item==='Wheel0'));
  // 驾驶员与座舱分离。换车、离舱和换装时按实际乘员匹配，不能把展车人像留在空座上。
  const drivers=Object.values(camera.cast.drivers).map(id=>camera.cast.gallery.find(ch=>ch.id===id));
  for(const ch of drivers)print(ch.id,groups.filter(o=>o.part==='helmet'&&o.name.includes('_Driver_'+ch.id+'_')));
  const kit=await openMesh(g,'kit',signal,o=>o.variant===3&&extras.includes(o.part)&&!o.name.includes('_Driver_'));
  try{
    for(const part of extras)print(part,kit.groups.filter(o=>o.part===part));
  }finally{kit.dispose();}
  sheet.getContext('2d').drawImage(camera.canvas,0,0);
  function stamp(ctx,key,x,y){
    const p=slots.get(key);
    ctx.drawImage(sheet,p.x,p.y,w,h,x+p.offset-w/scale/2,y-h/scale/2,w/scale,h/scale);
  }
  return {scale,driver(ctx,ch,x,y){
    if(!ch.id.startsWith('crew-'))return false;
    const match=drivers.find(d=>d.tint===(ch.tint||'slate')&&JSON.stringify(d.acc)===JSON.stringify(ch.acc));
    if(match)stamp(ctx,match.id,x,y);
    return !!match;
  },draw(ctx,cell,x,y,o,original){
    const id=cell.id;
    if(o.scale||o.paint||o.armorTrait)return original();
    // 链板和悬挂沿用逐轴求出的形变。铜轮只随实际里程滚动，断链、特殊轮架保留各自的姿态。
    if(id==='track'&&!o.thrown&&!o.look){
      original();
      for(let i=0;i<2;i++){
        ctx.save();ctx.translate(x+12+i*24,y+33+(o.gnd?.[i]||0));
        ctx.rotate(o.phase/12);stamp(ctx,'wheel',0,0);ctx.restore();
      }
      return;
    }
    if(!slots.has(id))return original();
    const {w:cols,h:rows}=SA.fp(cell);
    ctx.save();ctx.translate(x,y);
    if(o.facing===-1&&SA.isGun(id)){ctx.translate(cols*24,0);ctx.scale(-1,1);}
    stamp(ctx,id,cols*12,rows*12);
    if(slots.has(id+'_Barrel')){
      const {piv,rest}=SA.MODULES[id],rad=Math.PI/180;
      ctx.save();
      ctx.translate(...piv);ctx.rotate(-(o.a??rest)*rad);
      ctx.translate((id==='mortar'?mortar.back:0)-SA.SPR.barrelBack(cell,o.recoil,o.motion),0);
      if(id==='mortar')ctx.rotate(mortar.angle*rad);
      stamp(ctx,id+'_Barrel',0,0);
      ctx.restore();
      stamp(ctx,id+'_Front',cols*12,rows*12);
    }
    ctx.restore();
    // 炉火与水位必须保留实时读数。只开内窗，不能盖回旧外壳或遮住铆钉。
    const pane=windows[id];
    if(pane){
      ctx.save();ctx.beginPath();
      ctx.rect(x+pane[0],y+pane[1],pane[2],pane[3]);
      ctx.clip();original();ctx.restore();
    }
  }};
}

// 仅在换物件、换角度或调精度时重建局部格。颜色面与深度面成对释放，避免精度尺拖动时累积显存。
export function makePlates(camera,program){
  const g=camera.gl,shader=program(vertex,fragment),slots=[];
  function clear(){
    for(const s of slots){
      g.deleteTexture(s.ink);g.deleteRenderbuffer(s.depth);g.deleteFramebuffer(s.fb);
    }
    slots.length=0;
  }
  camera.release.push(clear);
  function slot(i,w,h){
    if(!slots[i]){
      const ink=g.createTexture(),depth=g.createRenderbuffer(),fb=g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER,fb);
      g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_2D,ink);
      for(const k of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(g.TEXTURE_2D,k,g.NEAREST);
      g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,ink,0);
      g.bindRenderbuffer(g.RENDERBUFFER,depth);
      g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,depth);
      slots[i]={fb,ink,depth};
    }
    const s=slots[i];
    g.bindFramebuffer(g.FRAMEBUFFER,s.fb);
    if(s.w!==w||s.h!==h){
      g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_2D,s.ink);
      g.texImage2D(g.TEXTURE_2D,0,g.RGBA8,w,h,0,g.RGBA,g.UNSIGNED_BYTE,null);
      g.bindRenderbuffer(g.RENDERBUFFER,s.depth);
      g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT24,w,h);
      if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('F08');
      s.w=w;s.h=h;
    }
    return s;
  }
  function prepare(state,model,rows,solid){
    const scene=state.scope==='scene',travel=state.travel,view=camera.view;
    const axes=scene?front:camera.axes;
    // 钟楼切换场景采样时不能连带重画车壳，车辆和独照使用同一把尺。
    const h=scene?vehicleRows:rows,w=Math.round(h*16/9);
    const roles=scene?['wingman','player']:[state.role];
    const out=[];
    for(const role of roles){
      const parts=solid.filter(o=>o.car&&(!scene||o.role===role));
      const hull=travel?parts.filter(o=>o.part!=='track'):parts;
      if(!hull.length)continue;
      const box=scene?bounds(parts):camera.bbox;
      const span=fit(box.size,axes),center=box.center.slice();
      if(scene)center[2]=-view.lane;
      const key=[camera.index,state.scope,state.part,state.seat,role,model,!!travel,h,...axes[2]].join('/');
      // 双车按各自支点存两张图。单件比稿时两张图分别留给原精度与新精度，拖动分界不反复制片。
      const index=scene?out.length:Number(state.split&&state.leftFixed&&h===referenceRows);
      let s=slots[index];
      if(s?.key!==key){
        s=slot(index,w,h);
        g.enable(g.DEPTH_TEST);g.depthMask(true);g.viewport(0,0,w,h);
        g.clearBufferfv(g.COLOR,0,[0,0,0,0]);g.clear(g.DEPTH_BUFFER_BIT);
        const part=hull[0].role==='kit'&&model===4?state.part:hull.some(o=>o.part==='boiler')?'boiler':null;
        bake(camera,hull,axes,matrix(center,axes,span,w/h),span/h,part);
        s.key=key;
      }
      const plane=scene?move():[...axes[0],0,...axes[1],0,...axes[2],0,0,0,0,1];
      const pose=compose(hull[0].model||move(),move(...center),plane,size(span*w/h,span,1));
      out.push({ink:s.ink,pose});
    }
    return out;
  }
  function draw(plates,projection,lightProjection,w,h,lit){
    const u=shader.loc;
    g.useProgram(shader.prg);g.uniform1i(u.lit,lit);
    g.uniform2f(u.screen,w,h);
    g.uniformMatrix4fv(u.projection,false,projection);
    g.uniformMatrix4fv(u.lightProjection,false,lightProjection);
    g.uniform1i(u.plate,7);g.uniform1i(u.atlas,0);
    for(const p of plates){
      g.uniformMatrix4fv(u.pose,false,p.pose);
      g.activeTexture(g.TEXTURE7);g.bindTexture(g.TEXTURE_2D,p.ink);
      g.drawArrays(g.TRIANGLES,0,3);
    }
  }
  return {prepare,draw,clear};
}
