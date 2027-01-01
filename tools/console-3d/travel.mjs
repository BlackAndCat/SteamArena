// 同一条渲染通路供正式隔离试驾和模型页使用。这里不驱动车辆、不推进战斗，也不写入存档。
import { Camera } from './render.mjs';
import { basis, openMesh } from './mesh.mjs';
import { compose, size, move } from './geometry.mjs';
import { makeDeck,clockRun,clockOrigin } from './deck.mjs';
import { channel, tower } from './vistas.mjs';

export const fieldIndex={channel:1,tower:3,clock:4};
export const trolley={length:3.125,radius:2.25,trolley:227};

// 以连续的实车里程划分长廊，向左经过零点也能逐面折返。保留二维场的
// 贴边等待和转角时长，两侧各留八像素回差，避免后坐或轻微挤压往返换面。
export function clockCorners(b,canDrive){
  const start=b.p.pivX;
  let side=0,waiting=0,turn=0,elapsed=0;
  return dt=>{
    if(!turn){
      const car=b.p,x=car.pivX-start-clockOrigin-side*clockRun;
      const dir=Math.sign(car.dir);
      const pushing=dir*x>=clockRun/2+8&&!b.ending&&!car.tip&&!car.airDuration&&!car.support?.air&&canDrive(car)?dir:0;
      if(waiting!==pushing){waiting=pushing;elapsed=0;}
      if(!waiting||(elapsed+=dt)<.48)return side;
      turn=waiting;
      elapsed=waiting=0;
    }else elapsed+=dt;
    // 一旦越过棱柱就走完这一次换面，途中松键、停车或反按都不留下半面。
    if(elapsed>=1.05-1e-8){
      side+=turn;
      turn=elapsed=0;
    }
    return side+turn*elapsed/1.05;
  };
}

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
  return (cam,distance,clock,time,shx=0,shy=0,overhead=false,side=0)=>{
    const groups=[],cx=cam.x+cam.w/2-shx,cy=cam.y+cam.h/2-shy,k=cam.z*span/720;
    // 车体、负重轮和桥面共用同一斜投影。Z 为零时对齐战场坐标，向后每两单位升高一像素。
    const world=compose(size(k,k/c,k),move(-cx,cy));
    const road=world.slice();
    world[9]=s*k/c;
    road[9]=(s-.5)*k/c;
    const add=(o,model,motion,t,cut)=>groups.push({...o,model,motion,time:t,cut});
    // 只重定位重复的钢板和吊轨。以完整六跨为周期，原点放在离镜头最近的一跨组上。
    // 静态构件依旧使用战场坐标采样纹理和轮影，跨过正负里程分界也不改变可见部分。
    const offset=clock?Math.round(cx/clockRun)*clockRun:0;
    const addTrack=clock?(o,model)=>groups.push({...o,model,origin:[offset,0,0],motion:8}):add;
    const frame={add,addTrack,cx,cy,k,axes,span,time,world,distance,clock,w:cam.w,overhead,side};
    scenery(frame);
    if(!overhead)for(const section of deck)addTrack(section,road);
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
  return {deck:true,sweep:field==='clock'?trolley:null,rollers,create(b,reduced,canDrive){
    // 只有显式带入工作台候选的三维隔离试驾才开启。正常试驾沿用原场景画笔。
    const params=new URLSearchParams(location.search),mode=params.get('steady');
    // 旧素铜试驾链接也回到原浮雕盘，忽略当时随稿附带的低精度。
    const fixed=mode==='3'||field==='clock'&&mode==='5';
    const pin=field==='clock'&&mode==='4',rows=Number(params.get('px'));
    const state={scope:'scene',frame:'battle',model:-1,style:2,stable:mode==='1',crisp:mode==='2',
      fixed:fixed||pin,pin,rows:pin&&Number.isInteger(rows)&&rows>=16&&rows<=1440?rows:null};
    const first=b.p.pivX,ter=b.ter,work=ter.works.clock;
    const advance=work&&clockCorners(b,canDrive);
    let side=0;
    view??=routeView(camera,route,ter,SA.GauntletView.lanePose(b)?.depth||138);
    // 正式车身本来就是二维，三维试驾另用 drawShell 在后面补一层顶盖和端板。
    // 只在固定侧视隔离试驾借用这支画笔，掉头、装车、受损和悬挂仍由正式实现绘制。
    const gallery=field==='channel'?SA.TerrainTransit.openGallery(ter):null;
    const shell=SA.TurnView.drawShell;
    const flatSide=()=>{};
    if(state.fixed&&SA.S.previewOnly)SA.TurnView.drawShell=flatSide;
    return {
      deck:true,fx:{shadow:.49,vig:.23},
      tick:advance?dt=>{side=advance(dt);}:null,
      dispose(){
        if(SA.TurnView.drawShell===flatSide)SA.TurnView.drawShell=shell;
        gallery?.();
      },
      paint(ctx,cam,face,time,shx,shy){
        const draw=wall=>{
          state.travel=view(cam,b.p.pivX-first,work,time,shx,shy,false,wall);
          camera.draw(state);
          ctx.drawImage(canvas,0,0,ctx.canvas.width,ctx.canvas.height);
        };
        ctx.save();ctx.resetTransform();ctx.imageSmoothingEnabled=false;
        // 减少动态时沿用二维换面的淡化，两个取景共享当步桥面和摆锤，车辆仍只画一次。
        if(reduced&&!Number.isInteger(side)){
          draw(Math.floor(side));
          ctx.globalAlpha=side-Math.floor(side);
          draw(Math.ceil(side));
        }else draw(side);
        ctx.restore();
      }
    };
  }};
}
