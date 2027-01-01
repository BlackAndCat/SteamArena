// 同一条渲染通路供正式隔离试驾和模型页使用。这里不驱动车辆、不推进战斗，也不写入存档。
import { Camera } from './render.mjs';
import { basis, openMesh } from './mesh.mjs';
import { compose, size, move } from './geometry.mjs';
import { makeDeck } from './deck.mjs';
import { channel, tower } from './vistas.mjs';

export const fieldIndex={channel:1,tower:3,clock:4};
export const trolley={length:3.125,radius:2.25,trolley:227};

// 履带每节两轴。规则每轴在第 13、37 列取样，画笔的轮心在第 12、36 列。
// 把真实路面转回车架坐标，向前后各多取一格，保证端轮还没压到阶角时轮缘就能碰到它。
export function rollers(car,ter,base,angle,SA){
  const c=Math.cos(angle),s=Math.sin(angle),points=car.support.points;
  const radius=15,dir=car.facing;
  const ox=car.x+SA.SPR.PADX+(dir<0?SA.K.COLS*SA.K.CELL:0)-car.pivX;
  const local=(x,y)=>{
    const dx=x-car.pivX,dy=y-base;
    return [dx*c+dy*s,dx*s-dy*c];
  };
  const lo=points[0].x-24,hi=points.at(-1).x+24;
  const contour=[local(lo,ter.at(lo))];
  for(const p of ter.points)if(p.x>lo && p.x<hi)contour.push(local(p.x,p.y));
  contour.push(local(hi,ter.at(hi)));
  const gnd={},lift=[],weight=[];
  const axles=points.filter(p=>p.index>=0);
  // 台阶角也会分走一部分载荷。每个承重点只投影一次，按最近轮分配给履带的接触影。
  const loads=points.filter(p=>p.load).map(p=>[local(p.x,p.y)[0],p.load]);
  for(const wheel of axles){
    const x=ox+dir*(wheel.local-1);
    let h=-SA.MODULES.track.susp.down,load=0;
    // 求圆与各段的公切点。切点越过端点时由凸角托轮，深沟里悬挂只伸到自身限位。
    for(let i=1;i<contour.length;i++){
      const [a,y]=contour[i],[b,v]=contour[i-1];
      if(a<x-radius||b>x+radius||a<=b)continue;
      const m=(y-v)/(a-b);
      const u=Math.max(b,Math.min(a,x+radius*m/Math.hypot(1,m)));
      h=Math.max(h,v+m*(u-b)+Math.sqrt(Math.max(0,radius*radius-(u-x)**2))-radius);
    }
    for(const [u,w] of loads)if(Math.abs(u-x)<=12)load+=w;
    (gnd[wheel.key]??=[])[wheel.index]=-h;
    lift.push(h);weight.push(Math.min(1,load*axles.length));
  }
  return {gnd,lift,weight};
}

// 深海的鲸、直轨和栏杆从宽拱稿取。转场只搬动已上传的缓冲，不会沿途下载新的车或建筑。
export async function itinerary(camera,field,signal){
  const groups=camera.model.groups;
  if(field==='channel'){
    const wide=await openMesh(camera.gl,0,signal,o=>/^(Rail_Through|Fence_|Window_Bay|Whale_|Fish_)/.test(o.name));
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
    // 车体、负重轮和桥面共用同一斜投影。Z 为零时对齐战场坐标，向后每两单位升高一像素。
    const world=compose(size(k,k/c,k),move(-cx,cy));
    const road=world.slice();
    world[9]=s*k/c;
    road[9]=(s-.5)*k/c;
    const add=(o,model,motion,t,cut)=>groups.push({...o,model,motion,time:t,cut});
    const frame={add,cx,cy,k,axes,span,time,world,distance,clock,w:cam.w,overhead};
    scenery(frame);
    if(!overhead)for(const section of deck)add(section,road);
    return {axes,center:[0,0,0],span,lightBox,time,groups,ring:frame.ring,road,cx,cy,k};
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
  return {deck:true,sweep:field==='clock'?trolley:null,rollers,create(b){
    // 只有显式带入工作台候选的三维隔离试驾才开启。正常试驾沿用原场景画笔。
    const stable=new URLSearchParams(location.search).get('steady')==='1';
    const state={scope:'scene',frame:'battle',model:-1,style:2,stable};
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
