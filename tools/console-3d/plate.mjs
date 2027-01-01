// F08 用同一部模型生成有透明孔洞的侧视像素片。每台相机最多保留两辆车，
// 车身不随路面、缩放或光源重烘，行进中的转轮和可变形链板继续走实录骨架。
import {basis,bounds,fit,matrix} from './mesh.mjs';
import {compose,move,size} from './geometry.mjs';

export const vehicleRows=480,referenceRows=144;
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
        const u=camera.stage.loc;
        g.enable(g.DEPTH_TEST);g.depthMask(true);g.viewport(0,0,w,h);
        g.clearBufferfv(g.COLOR,0,[0,0,0,0]);g.clear(g.DEPTH_BUFFER_BIT);
        g.useProgram(camera.stage.prg);
        g.uniform1i(u.bake,1);g.uniform1i(u.style,2);
        g.uniform3fv(u.eye,axes[2]);g.uniform3fv(u.light,[-.44,.72,.54]);
        g.uniformMatrix4fv(u.projection,false,matrix(center,axes,span,w/h));
        const unit=view.pixel/720;
        g.uniform2f(u.cell,unit,unit/Math.cos(view.pitch*Math.PI/180));
        g.uniform1f(u.spoke,Math.min(3.2,Math.max(1,2.45*span/h/unit)));
        camera.projectInk(hull[0].role==='kit'&&model===4?state.part:hull.some(o=>o.part==='boiler')?'boiler':null);
        // 去掉行进中的世界矩阵。这里只绘制模型原始局部坐标，姿态留到合成时应用。
        camera.drawMeshes(camera.stage,hull.map(o=>({...o,model:null})));
        g.uniform1i(u.bake,0);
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
