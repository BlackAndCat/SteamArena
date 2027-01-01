// 同一条渲染通路供正式隔离试驾和模型页使用。这里不驱动车辆、不推进战斗，也不写入存档。
import { Camera } from './render.mjs';
import { basis, openMesh } from './mesh.mjs';
import { compose, size, move } from './geometry.mjs';
import { makeDeck } from './deck.mjs';
import { channel, tower } from './vistas.mjs';

export const fieldIndex={channel:1,tower:3,clock:4};
export const trolley={length:3.125,radius:2.25,trolley:227};

// 深海的鲸、直轨和栏杆从宽拱稿取。转场只搬动已上传的缓冲，不会沿途下载新的车或建筑。
export async function itinerary(camera,field,signal){
  const groups=camera.model.groups;
  if(field==='channel'){
    const wide=await openMesh(camera.gl,0,signal,o=>/^(Rail_Through|Fence_|Whale_|Fish_)/.test(o.name));
    if(signal.aborted){wide.dispose();signal.throwIfAborted();}
    camera.routeRelease.push(wide.dispose);
    return channel(camera,groups,wide.groups);
  }
  if(field==='tower')return tower(groups);
  const { clockHall }=await import('./clock-hall.mjs');
  signal.throwIfAborted();
  return clockHall(camera,groups);
}

export function routeView(camera,scenery,ter,depth){
  const deck=makeDeck(camera,ter,depth);
  const {pitch,span}=camera.view,axes=basis(0,pitch),[,s,c]=axes[2];
  const lightBox={center:[0,0,-9],size:[34,24,37]};
  return (cam,distance,clock,time,shx=0,shy=0,overhead=false)=>{
    const groups=[],cx=cam.x+cam.w/2-shx,cy=cam.y+cam.h/2-shy,k=cam.z*span/720;
    // 正交镜头反投影战场坐标。Z 为零处严格经过车轮，深度方向的斜投影只影响展宽的车道。
    const world=compose(size(k,k/c,k),move(-cx,cy));
    const road=world.slice();
    world[9]=s*k/c;
    road[9]=(s-.5)*k/c;
    const add=(o,model,motion,t,cut)=>groups.push({...o,model,motion,time:t,cut});
    const frame={add,cx,cy,k,axes,span,time,world,distance,clock,w:cam.w,overhead};
    scenery(frame);
    if(!overhead)for(const section of deck)add(section,road);
    return {axes,center:[0,0,0],span,lightBox,time,groups,ring:frame.ring,cx,cy,k};
  };
}

export async function loadScene(field){
  const canvas=document.createElement('canvas'),signal=new AbortController().signal;
  const camera=new Camera(canvas);
  let route;
  try{
    // 实机的车由战斗画笔随受击状态绘制。同行程无关的四套展车、剖视外壳与静态桥面不占显存。
    await camera.load(fieldIndex[field],signal,false,o=>!o.car&&!o.shadow&&!/^(Cut|Walk|Frame)$/.test(o.group));
    route=await itinerary(camera,field,signal);
  }catch(error){
    camera.close();
    throw error;
  }
  // 同页重试会用原签位重新开局。静态桥面与模型跟随这张试驾票，原局只释放自己的舷窗缓存。
  // 浏览器临时收起页面后仍可能从历史缓存恢复，此时保留上下文。
  let view;
  window.addEventListener('pagehide',event=>{if(!event.persisted)camera.close();});
  return {deck:true,sweep:field==='clock'?trolley:null,create(b){
    const state={scope:'scene',frame:'battle',model:-1,style:2};
    const first=b.p.pivX,ter=b.ter,work=ter.works.clock;
    view??=routeView(camera,route,ter,SA.GauntletView.lanePose(b)?.depth||138);
    return {
      deck:true,fx:{shadow:.49,vig:.23},
      dispose:field==='channel'?SA.TerrainTransit.openGallery(ter):null,
      paint(ctx,cam,face,time,shx,shy){
        state.travel=view(cam,b.p.pivX-first,work,time,shx,shy);
        camera.draw(state);
        ctx.save();ctx.resetTransform();ctx.imageSmoothingEnabled=false;
        ctx.drawImage(canvas,0,0,ctx.canvas.width,ctx.canvas.height);
        ctx.restore();
      }
    };
  }};
}
