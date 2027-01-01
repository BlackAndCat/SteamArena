// 共用工作台的模型相机。静态比稿按需重画，行进视图只读取这一帧的构件和镜头。
import {basis, bounds, fit, matrix, choose, openMesh, fields, overview} from './mesh.mjs';
import { clockPrint } from './clock-print.mjs';
import { makePlates,vehicleRows,referenceRows } from './plate.mjs';
import * as paint from './paint.mjs';
import { clockScale,clockExtent } from './deck.mjs';

const width=1280, height=720, sunSize=2048;
const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
const colorSets=['iron','dark','leather','brass','fire','water','glass','rust','steam','bg'];
// 把游戏原色及局部场景底色排成一张最近色查找表。各部件和场景均走这张表。
function book() {
  const source=[...colorSets.flatMap(k=>SA.PAL[k]),SA.PAL.white,SA.PAL.black,
    // 正式试驾中直接绘制、没有列在公共色表中的旧木板、熟铁和磨亮的边条。
    '#5f4e3f','#453831','#c19e69','#d4b37e','#201f1d','#32312f','#524338',
    '#151516','#282420','#413631','#493f38','#574735','#73604b','#81674d','#ae8854','#c69958',
    '#373532','#4d4b47','#67655f','#817768','#aa9376','#d8c6a8','#f7e1b4','#c1b49c','#867d85',
    '#192d3b','#254456','#2a505c','#37767b','#479395','#6cb7aa','#99cebd','#ccdfcb',
    '#245767','#2c6976','#317f8b','#4d9aa0','#6aaeb2','#78c3bf','#9bd8cc','#6c5960',
    '#48414c','#54444c','#946154','#ad7861','#c18b68','#bd9c8a','#deb899','#ece0c7'];
  const colors=source.map(hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)));
  const pixels=new Uint8Array(32**3*4);
  for(let i=0;i<32**3;i++){
    const r=(i&31)*8+4,g=(i>>5&31)*8+4,b=(i>>10)*8+4;
    let best=Infinity, chosen;
    for(const c of colors){
      const s=2*(r-c[0])**2+3*(g-c[1])**2+2*(b-c[2])**2;
      if(s<best){best=s;chosen=c;}
    }
    pixels.set(chosen,4*i);pixels[4*i+3]=255;
  }
  return pixels;
}

// 旧的场景调用只传画布，工作台还能直接复用驾驶员页已读取的同一份外观表。
export const readCast=signal=>fetch(new URL('./models/cast.json',import.meta.url),{signal}).then(r=>r.json());

// 共用台场景的工作侧可单独试用。原色、白模、旧精度、纸片独照与单件沿用原画笔。
export const canStabilize=s=>s.scope==='scene'&&s.style>=2&&s.style!==5&&s.rows!==0;

export class Camera {
  constructor(canvas,cast) {
    this.canvas=canvas;
    this.cast=cast;
    this.gl=canvas.getContext('webgl2',{alpha:true,preserveDrawingBuffer:true,antialias:false});
    if(!this.gl)throw Error('WebGL 2');
    const g=this.gl;
    this.release=[];
    this.routeRelease=[];
    // 所有着色器只在进入视图时编译。记录实际编译消息，不能用空画布掩盖错误。
    const program=(vertex,fragment)=>{
      const prg=g.createProgram();
      for(const [stage,src] of [[g.VERTEX_SHADER,vertex],[g.FRAGMENT_SHADER,fragment]]){
        const sh=g.createShader(stage);g.shaderSource(sh,src);g.compileShader(sh);
        if(!g.getShaderParameter(sh,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(sh));
        g.attachShader(prg,sh);g.deleteShader(sh);
      }
      g.linkProgram(prg);
      if(!g.getProgramParameter(prg,g.LINK_STATUS))throw Error(g.getProgramInfoLog(prg));
      this.release.push(()=>g.deleteProgram(prg));
      const loc={};
      for(let i=0;i<g.getProgramParameter(prg,g.ACTIVE_UNIFORMS);i++){
        const {name}=g.getActiveUniform(prg,i);loc[name]=g.getUniformLocation(prg,name);
      }
      return {prg,loc};
    };
    this.depthPass=program(paint.vertex,paint.shadow);
    this.stage=program(paint.vertex,paint.material);
    this.sky=program(paint.quad,paint.sky);
    this.print=program(paint.quad,paint.print);
    this.makeClock=()=>clockPrint(this,program);
    this.makePlates=()=>makePlates(this,program);
    // 一张日照深度图，一张带颜色、法线及深度的画面。不同分辨率在后处理时按真实遮挡采样。
    const tex=(target=g.TEXTURE_2D,filter=g.NEAREST)=>{
      const t=g.createTexture();
      g.bindTexture(target,t);
      for(const key of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.texParameteri(target,key,filter);
      for(const key of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.texParameteri(target,key,g.CLAMP_TO_EDGE);
      this.release.push(()=>g.deleteTexture(t));return t;
    };
    const fb=(shadow,ratio=1,output=false)=>{
      const handle=g.createFramebuffer();
      g.bindFramebuffer(g.FRAMEBUFFER,handle);
      this.release.push(()=>g.deleteFramebuffer(handle));
      const add=(attachment,format)=>{
        const t=tex(g.TEXTURE_2D,shadow?g.LINEAR:g.NEAREST);
        g.texStorage2D(g.TEXTURE_2D,1,format,shadow?sunSize:width*ratio,shadow?sunSize:height*ratio);
        g.framebufferTexture2D(g.FRAMEBUFFER,attachment,g.TEXTURE_2D,t,0);
        return t;
      };
      const z=output?null:add(g.DEPTH_ATTACHMENT,g.DEPTH_COMPONENT24);
      let color,norm;
      if(shadow){
        g.texParameteri(g.TEXTURE_2D,g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE);
        g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
      }else if(output){
        color=add(g.COLOR_ATTACHMENT0,g.RGBA8);
      }else{
        color=add(g.COLOR_ATTACHMENT0,g.RGBA8);
        norm=add(g.COLOR_ATTACHMENT1,g.RGBA8);
        g.drawBuffers([g.COLOR_ATTACHMENT0,g.COLOR_ATTACHMENT1]);
      }
      if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('FBO');
      return {handle,z,color,norm};
    };
    this.sun=fb(true);this.image=fb(false);
    // 按需创建双倍缓冲。近看齿轮只需加密色格，远看时还要让小轮从四个真实样点取色。
    this.dense=()=>this.large??={image:fb(false,2),print:fb(false,2,true)};
    g.bindFramebuffer(g.FRAMEBUFFER,null);
    const lut=tex(g.TEXTURE_3D);
    g.texParameteri(g.TEXTURE_3D,g.TEXTURE_WRAP_R,g.CLAMP_TO_EDGE);
    g.texImage3D(g.TEXTURE_3D,0,g.RGBA8,32,32,32,0,g.RGBA,g.UNSIGNED_BYTE,book());
    const set=(shader,k,i,texture,target=g.TEXTURE_2D)=>{
      g.useProgram(shader.prg);
      g.activeTexture(g.TEXTURE0+i);g.bindTexture(target,texture);g.uniform1i(shader.loc[k],i);
    };
    set(this.stage,'atlas',0,this.sun.z);
    set(this.print,'palette',4,lut,g.TEXTURE_3D);
    // 同一张颜色图可按原画最近邻取色，也可在跨格处按面积混色。深度、法线和分层始终最近邻。
    const linear=g.createSampler();
    for(const key of [g.TEXTURE_MIN_FILTER,g.TEXTURE_MAG_FILTER])g.samplerParameteri(linear,key,g.LINEAR);
    for(const key of [g.TEXTURE_WRAP_S,g.TEXTURE_WRAP_T])g.samplerParameteri(linear,key,g.CLAMP_TO_EDGE);
    g.bindSampler(5,linear);
    this.release.push(()=>g.deleteSampler(linear));
    // 钢框版只把原画颜色投到实体近侧。背面、圆管端面和通孔仍由真实几何决定。
    const enamel=tex();
    set(this.stage,'enamel',6,enamel);
    g.texImage2D(g.TEXTURE_2D,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,null);
    this.projectInk=part=>{
      const loc=this.stage.loc.draft;
      if(!part){g.uniform4f(loc,0,0,0,0);return;}
      g.activeTexture(g.TEXTURE6);g.bindTexture(g.TEXTURE_2D,enamel);
      if(this.draftPart!==part){
        const cv=SA.SPR.moduleCanvas(part), w=cv.width,h=cv.height;
        const data=cv.getContext('2d').getImageData(0,0,w,h).data;
        let l=w,t=h,r=0,b=0;
        for(let i=0;i<w*h;i++)if(data[4*i+3]>=96){
          const x=i%w,y=Math.floor(i/w);
          l=Math.min(x,l);t=Math.min(y,t);r=Math.max(x,r);b=Math.max(y,b);
        }
        this.draftRect=[(l+r+1)/2,(t+b+1)/2,w,h];
        g.texImage2D(g.TEXTURE_2D,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,cv);
        this.draftPart=part;
      }
      g.uniform4fv(loc,this.draftRect);
    };
    this.source=image=>{
      set(this.print,'exposure',1,image.color);
      set(this.print,'soft',5,image.color);
      set(this.print,'surface',2,image.norm);
      set(this.print,'zbuffer',3,image.z);
    };
    this.settings=fetch(new URL('./models/views.json',import.meta.url)).then(r=>r.json());
  }

  async load(index,signal,driver=false,include) {
    const view=(await this.settings)[fields[index]];
    if(!include&&!this.coats){
      // 煤球体色按正式画笔取色，手和衣物继续用各自面色。每台相机只需准备一次。
      const {gallery}=this.cast||await readCast(signal);
      const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
      this.coats=new Map(gallery.map(ch=>{
        const tint=SA.Coal.TINT[ch.tint||'slate'].c[2];
        return [ch.id,[[...rgb(tint),ch.skin??1],[...rgb(ch.grad||tint),ch.sq||1]]];
      }));
    }
    const model=await openMesh(this.gl,driver==='kit'?'kit':driver?'cast':index,signal,include);
    if(signal.aborted){model.dispose();return;}
    this.clearRoute();
    this.model?.dispose();
    this.plates?.clear();
    this.clock?.clear();
    this.model=model;this.view=view;this.index=index;this.shadowKey=null;
    // 五景和隔离试驾都采用精度尺的 960 行。只提高场景取样，保留正式镜头坐标和车辆独立精度。
    this.sceneRows=960;
  }
  // 行进视图另有可复用的路面、圈梁和直轨。同一模型内切镜头时保留，真正换景后再释放。
  clearRoute(){
    for(const fn of this.routeRelease)fn();
    this.routeRelease=[];
  }
  close(){
    this.clearRoute();
    this.model?.dispose();
    for(const dispose of this.release)dispose();
    this.release=[];
  }

  // 正式固定步反投影的镜头不受场景外壳大小影响。观察整车或部件则以所有候选外包框共用焦点。
  focus(state) {
    const variants=state.scope==='driver'?[0,4]:[0,1,2,4];
    const pieces=state.scope==='scene'?this.model.groups:variants.flatMap(m=>choose(this.model.groups,state,m));
    this.bbox=bounds(pieces);
    this.home(state);
  }
  home(state) {
    if(state.scope==='scene'&&state.frame==='route'){
      this.full=false;this.zoom=1;
      this.yaw=state.overhead?-16:0;
      this.pitch=state.overhead?72:this.view.pitch;
      this.pivot=[0,0,0];this.fixed=state.overhead?clockExtent*clockScale:this.view.span;
      return;
    }
    const battle=state.scope==='scene' && state.frame==='battle';
    // 整车、单件和驾驶员统一从正侧面打开。手动转动仍可核查背面和结构。
    this.full=state.scope==='scene' && !battle;
    this.yaw=this.full?-34:0;
    this.pitch=battle?this.view.pitch:this.full?25:0;
    this.pivot=battle?[0,this.view.eye,0]:this.bbox.center.slice();
    this.fixed=battle?this.view.span:0;
    this.zoom=1;
  }
  // 正背视图重新收齐上一次平移出去的部位。回到对战镜头时仍以原取景为准。
  face(state,rear) {
    this.home(state);
    this.yaw=rear?180:0;this.pitch=0;
  }
  get axes(){return basis(this.yaw,this.pitch);}
  get crop(){
    return this.full?overview(this.view.outline,this.axes,this.bbox.center,this.pivot):
      {center:this.pivot,span:this.fixed||fit(this.bbox.size,this.axes)};
  }
  get span(){return this.crop.span/this.zoom;}
  pan(dx,dy){
    const [r,u]=this.axes,s=this.span;
    this.pivot=this.pivot.map((v,i)=>v+s*(dy*u[i]-dx*r[i]));
  }
  magnify(factor,x=0,y=0){
    const before=this.zoom;
    this.zoom=Math.max(.28,Math.min(24,this.zoom*factor));
    this.pan(x*(1-this.zoom/before),y*(1-this.zoom/before));
  }
  orbit(dx,dy){
    this.yaw=(this.yaw+dx+540)%360-180;
    this.pitch=Math.max(-89,Math.min(89,this.pitch+dy));
  }

  drawMeshes(prg,groups) {
    const g=this.gl,u=prg.loc;
    for(const o of groups){
      g.uniform3fv(u.origin,o.origin);
      g.uniformMatrix4fv(u.model,false,o.model||identity);
      g.uniform2f(u.motion,o.motion||0,o.time||0);
      g.uniform1i(u.cut,o.cut||0);
      if(o.belt){
        g.uniform4fv(u.belt,o.belt);
        g.uniform1fv(u['lift[0]'],o.lift);
      }
      if(prg===this.stage){
        const body=o.material===13&&o.name.endsWith('_Body');
        if(body){
          const [tint,grad]=this.coats.get(o.name.split('_').at(-2));
          g.uniform4fv(u.coatTint,tint);g.uniform4fv(u.coatEnd,grad);
        }
        g.uniform1i(u.kind,body?16:o.material);
        g.uniform1i(u.layer,o.layer);
        g.uniform1i(u.paper,o.variant===0);
        if(o.car){
          g.uniform1i(u.boiler,o.part==='boiler');
          g.uniform1i(u.kit,o.role==='kit');
        }
        if(o.joints)g.uniform2fv(u.joints,o.joints);
      }
      g.bindVertexArray(o.vao);
      const i=o.indices;
      g.drawElements(g.TRIANGLES,i.count,i.type,i.offset);
    }
    g.bindVertexArray(null);
  }

  render(state, model, style, x, end, channel=0, rows=null, stable=false, crisp=false, fixed=false, pin=false) {
    if(end<=x)return;
    if(state.scope!=='scene'&&model===0)style=1;
    // 最右档直接走原色材料管线。白模仍展示白模，不留调色板、排线或像素描边。
    if(rows===0 && style>=2)style=1;
    const g=this.gl;
    const travel=state.travel;
    const selected=travel?.assembly?travel.assembly(state,model):travel?travel.groups:choose(this.model.groups,state,model);
    const glass=selected.filter(o=>o.material===12);
    const side=fixed&&model>0&&state.scope!=='driver'&&(state.scope!=='scene'||
      !state.overhead&&state.frame!=='full'&&this.yaw===0&&this.pitch===this.view.pitch);
    // F08 的静态支点位于车道中心，行进支点已包含僚机升高量和坡度。两者均不改桥面投影。
    let flat=identity;
    if(side&&!travel&&state.scope==='scene'){
      flat=identity.slice();flat[9]=Math.tan(this.pitch*Math.PI/180);flat[13]=flat[9]*this.view.lane;
    }
    const opaque=selected.filter(o=>o.material!==12);
    const solid=side?opaque.map(o=>o.car?{...o,model:o.flat||flat}:o):opaque;
    const studio=state.scope!=='scene'||(travel?state.overhead===true:state.frame!=='battle');
    const room=Math.max(0,this.index-2);
    const camera=travel?.axes||this.axes, frame=travel||this.crop, span=frame.span/(travel?1:this.zoom);
    const raw=Math.min(8,1+.74*Math.max(0,(state.scope==='driver'?29:this.view.pixel)/span-1));
    const fine=style===2;
    if(style===5)style=2;
    // 原网格最近看时每格 8 像素。精细原画改成 3 像素，整车小件缩到亚像素后进行双倍光栅化。
    const factor=this.canvas.width/width;
    const dense=rows===null?!travel&&fine&&raw<3.5:rows>height;
    const ratio=dense?2:factor;
    const scale=rows?height/rows:travel?1:fine?Math.max(.5,raw*.40):Math.floor(raw+.41);
    const image=ratio===1?this.image:this.dense().image;
    const resolve=ratio>factor;
    const w=width*ratio,h=height*ratio;
    const sun=basis(-42,room===1?39:49);
    const scene=state.scope==='scene';
    const lightBox=travel?.lightBox||(scene?this.bbox:bounds(solid));
    if(!solid.length && !scene)throw Error('GLB '+state.part);
    const extent=fit(lightBox.size,sun,1);
    const lightProjection=matrix(lightBox.center,sun,extent,1);
    const key=travel?selected:[state.scope,state.role,state.part,state.seat,state.driver,model,state.shell,state.far,state.mid,state.deck,state.detail,side].join('/');
    // 环绕观察与换滤镜时光源固定在世界中，既消除阴影游动，也避免重复提交相同几何。
    if(key!==this.shadowKey){
      g.bindFramebuffer(g.FRAMEBUFFER,this.sun.handle);
      g.viewport(0,0,sunSize,sunSize);g.enable(g.DEPTH_TEST);g.depthMask(true);
      g.clear(g.DEPTH_BUFFER_BIT);
      g.useProgram(this.depthPass.prg);
      g.uniformMatrix4fv(this.depthPass.loc.projection,false,lightProjection);
      g.enable(g.POLYGON_OFFSET_FILL);g.polygonOffset(1.2,2.);
      this.drawMeshes(this.depthPass,solid.filter(m=>!m.shadow));
      g.disable(g.POLYGON_OFFSET_FILL);
      this.shadowKey=key;
    }
    const use=program=>{
      const u=program.loc;
      g.useProgram(program.prg);
      g.uniform1i(u.style,style);
      g.uniform1i(u.studio,studio);
      if(u.stable)g.uniform1i(u.stable,stable||crisp||fixed);
      if(u.locked)g.uniform1i(u.locked,fixed);
      if(u.crisp)g.uniform1i(u.crisp,crisp);
      if(u.elapsed)g.uniform1f(u.elapsed,travel?.time||0);
      if(u.room)g.uniform1i(u.room,room);
      return u;
    };
    // 只在钟楼正侧行进和同页试驾启用。俯视、主动转动镜头和白模保留三维原件。
    const pinned=pin&&fixed&&room===2&&travel&&!state.overhead&&
      (!travel.assembly||this.yaw===0&&this.pitch===this.view.pitch);
    if(pinned&&!this.clock)this.clock=this.makeClock();
    const layers=pinned?this.clock.prepare(solid,rows):null;
    if(side&&!this.plates)this.plates=this.makePlates();
    const plates=side&&channel!==2?this.plates.prepare(state,model,rows,solid):null;
    g.bindFramebuffer(g.FRAMEBUFFER,image.handle);g.viewport(0,0,w,h);
    g.drawBuffers([g.COLOR_ATTACHMENT0,g.COLOR_ATTACHMENT1]);
    g.clear(g.DEPTH_BUFFER_BIT);g.disable(g.DEPTH_TEST);
    use(this.sky);g.drawArrays(g.TRIANGLES,0,3);
    const sceneProgram=use(this.stage);
    // 仅对战侧后方的钟楼半剖使用纵深透视。转向俯视时连续回到真实比例，便于检查四壁接缝。
    const lens=128*Math.max(0,camera[2][2])**4/20;
    g.uniform1f(sceneProgram.hallLens,lens);
    this.projectInk(model===4&&solid[0]?.role==='kit'?state.part:null);
    g.uniform2f(sceneProgram.size,w,h);
    // 纹理按最终出片的像素格预滤。工作台 2 倍图和手调档的格宽都以当前缓冲为准。
    const gridHeight=rows??0;
    const footprint=style<2?1:2*(gridHeight?h/gridHeight:ratio);
    g.uniform1f(sceneProgram.footprint,travel?footprint:0);
    const grounded=travel?.contact && !state.overhead && model>=0;
    g.uniform1i(sceneProgram.grounded,grounded?1:0);
    if(grounded)g.uniform4fv(sceneProgram['contact[0]'],travel.contact);
    g.enable(g.DEPTH_TEST);
    g.uniform3fv(sceneProgram.light,sun[2]);g.uniform3fv(sceneProgram.eye,camera[2]);
    const projection=matrix(frame.center,camera,span);
    g.uniformMatrix4fv(sceneProgram.projection,false,projection);
    g.uniformMatrix4fv(sceneProgram.lightProjection,false,lightProjection);
    // 实机同帧试装单独取无车底图时，保留阳光投影及路面接触暗部。
    // 车壳只在制片时着色，日照投影仍取自完整三维模型。拆底图时连履带也不提交。
    const live=layers?layers.rest:solid;
    const visible=channel===2?live.filter(m=>!m.car):side?live.filter(m=>!m.car||travel&&m.part==='track'):live;
    this.drawMeshes(this.stage,visible);
    if(layers)this.clock.draw(layers.pieces,projection,lens);
    if(plates)this.plates.draw(plates,projection,lightProjection,w,h,scene);
    // 玻璃只改变已有像素的颜色，窗口后方真正的深度、材料标志与法线仍可用于描边。
    if(glass.length){
      g.useProgram(this.stage.prg);
      g.drawBuffers([g.COLOR_ATTACHMENT0,g.NONE]);
      g.enable(g.BLEND);g.blendFunc(g.SRC_ALPHA,g.ONE_MINUS_SRC_ALPHA);g.depthMask(false);
      this.drawMeshes(this.stage,glass);
      g.depthMask(true);g.disable(g.BLEND);
    }
    g.disable(g.DEPTH_TEST);
    g.bindFramebuffer(g.FRAMEBUFFER,resolve?this.large.print.handle:null);
    this.source(image);
    const screen=use(this.print);
    g.uniform1i(screen.pinned,!!pinned);
    g.uniform1i(screen.paper,model===0);
    g.uniform2f(screen.size,w,h);
    g.uniform1f(screen.scale,scale*ratio);
    g.uniform1i(screen.moving,travel?1:0);
    g.uniform2f(screen.grid,Math.round(gridHeight*width/height),gridHeight);
    g.uniform1f(screen.pitch,ratio);
    g.uniform1i(screen.channel,channel);
    g.enable(g.SCISSOR_TEST);g.scissor(x*ratio,0,(end-x)*ratio,h);
    g.drawArrays(g.TRIANGLES,0,3);
    g.disable(g.SCISSOR_TEST);
    if(resolve){
      // 仅回读分屏自己的区域，A 与 B 各自渲染的像素不跨过分界线。
      g.bindFramebuffer(g.DRAW_FRAMEBUFFER,null);
      // 最近邻在两个源格正中时会受裁剪矩形的舍入影响。固定整幅映射，只在目标侧裁切。
      g.enable(g.SCISSOR_TEST);g.scissor(x,0,end-x,height);
      // F09 在高精度下合并同一显示像素内的四个子样本，避免转动的斜边只取右下角。
      g.blitFramebuffer(0,0,w,h,0,0,width,height,g.COLOR_BUFFER_BIT,fixed&&!pinned?g.NEAREST:g.LINEAR);
      g.disable(g.SCISSOR_TEST);
      g.bindFramebuffer(g.READ_FRAMEBUFFER,null);
    }
    this.triangles=selected.reduce((s,t)=>s+t.indices.count/3,0);
    // 旧精度保留原有格距。其余预设与手动拖至同一刻度使用完全相同的采样。
    return rows??(style<2?0:Math.round(h/Math.max(1,Math.floor(scale*ratio+.41))));
  }

  draw(state,channel=0) {
    if(!this.model)return;
    const factor=state.hd?2:1;
    if(this.canvas.width!==width*factor){
      this.canvas.width=width*factor;this.canvas.height=height*factor;
    }
    const x=state.split?Math.round(width*state.divider):0;
    const preset=state.scope==='scene'?this.sceneRows:state.scope==='driver'?90:vehicleRows;
    const automatic=(model,style)=>style<2||style===5||model===0&&state.scope!=='scene'?null:preset;
    if(x){
      // 车与单件可在同一正侧投影上核对原 144 行与新 480 行。场景始终按原自动精度作参考。
      const detail=state.leftFixed&&state.leftStyle===2&&state.leftModel>0&&['car','part'].includes(state.scope);
      const left=detail?referenceRows:automatic(state.leftModel,state.leftStyle);
      this.render(state,state.leftModel,state.leftStyle,0,x,channel,left,state.leftStable&&state.scope==='scene'&&left>0,state.leftCrisp&&state.scope==='scene'&&left>0,state.leftFixed&&state.leftStyle===2&&left>0&&state.scope!=='driver');
    }
    // 精度只传给工作侧，即使两侧是相同模型或把分界拖到最左，参考侧也不受影响。
    const rows=state.rows??automatic(state.model,state.style);
    const enabled=canStabilize(state);
    this.autoRows=this.render(state,state.model,state.style,x,width,channel,rows,enabled&&state.stable,enabled&&state.crisp,state.fixed&&state.style===2&&rows>0&&state.scope!=='driver',state.pin);
  }
}
