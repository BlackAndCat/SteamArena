// 行进中的长廊与河岸。沿线位置只依赖里程，天气和活动物件只依赖战斗秒。
import { Masonry, compose, move, size, yaw, spin } from './geometry.mjs';
import { trackY,trackZ } from './deck.mjs';

const {sin,cos,abs,PI}=Math;
const bayWidth=960;

// 一簇有叶脊的海带。根部和礁石共用基准，叶尖交给顶点动画随水摆动。
function kelp(camera){
  const fronds=new Masonry();
  for(let i=0;i<13;i++){
    const h=1.35+2.1*(.5+.5*cos(i*5.12)),lean=(i-6)*.23;
    function section(t){
      const x=lean*(.57+t)+.23*sin(7*t+i),y=h*t,z=.42*cos(2*i+t);
      const w=.028+.12*sin(PI*t)**.69;
      return [[x-w,y,z],[x,y,z+.11],[x+w,y,z-.04]];
    }
    for(let j=0;j<9;j++){
      const a=section(j/9),b=section((j+1)/9);
      fronds.face(a[0],a[1],b[1],b[0],i%3?0x3f997c:0x688941);
      fronds.face(a[1],a[2],b[2],b[1],i%3?0x80bf8c:0xd3bc57);
    }
  }
  return fronds.upload(camera,4,2,'far');
}

// 双车远离时会露出拱顶的四根斜拉索。用一根带压条的通长屋脊接住两道绳头，上端压入原场地顶板。
function lintel(camera){
  const rib=new Masonry();
  rib.box(-11.6,13.22,11.6,13.52,6.54,7.01,0x1a3441);
  rib.box(-11.6,13.37,11.6,13.44,7.01,7.04,0xb88948);
  for(const s of [-1,1]){
    for(const x of [5.33,11.24]){
      const foot=x>10?11.76:13.12;
      rib.box(x*s-.10,foot,x*s+.10,14.64,6.68,6.96,0x274755);
      rib.box(x*s-.20,foot,x*s+.20,foot+.23,6.62,7.05,0xad8044);
      rib.box(x*s-.28,13.18,x*s+.28,13.61,6.52,7.08,0x314e58);
    }
  }
  return rib.upload(camera,0,2,'mid');
}

// 主拱统一采用单岔稿的跨度。岔路玻璃为通道留了缺口，直段须从宽拱取整窗、栏杆和直轨。
export function channel(camera,groups,arcade){
  const leaves=kelp(camera),beam=lintel(camera);
  const arch=groups.filter(o=>/^(Arch_(Crown|Seat|Airlocks)|Light_Upper|Wheel_)/.test(o.name));
  const fork=groups.filter(o=>/^(Passage_|Window_(East|Bay)|Rail_|Light_Gate|Pier_Gallery|Fence_)/.test(o.name));
  const straight=arcade.filter(o=>/^(Rail_Through|Fence_)/.test(o.name));
  const pane=arcade.find(o=>o.name==='Window_Bay');
  const glazing=compose(move(0,1.14),size(1,6.59/8.49,1),move(0,-1.14));
  const reef=groups.filter(o=>/^(Stone_Outcrops|Stone_Ridges|Coral_|Plant_[025]|Plant_Ridge|Bubble_)/.test(o.name));
  const whale=arcade.filter(o=>o.group==='Whale');
  const shoal=[...arcade,...groups].filter(o=>o.group==='Fish');
  return ({add,k,cx,cy,w,axes,time})=>{
    const [,s,c]=axes[2],unit=bayWidth/23.2;
    // 以最慢的礁脊计算取景边界。双车相距很远时，拱架已经离屏，窗外的鱼群与石脊仍可能在画内。
    // 工作台拉远或平移时只加宽可见区域，场景里程仍由实车镜头决定。
    // 光从左上方投来。左边刚离屏的拱顶仍能在岩床上投影，按屋脊到礁底的高差向左多留 0.6 跨。
    const half=w/(2*(camera.zoom||1))+bayWidth*.3,look=(camera.pivot?.[0]||0)/k-bayWidth*.3;
    const low=look-half-bayWidth,high=look+half+bayWidth;
    const first=Math.ceil((cx+1056+Math.min(low,low/.74))/bayWidth);
    const last=Math.floor((cx+1056+Math.max(high,high/.74))/bayWidth);
    for(let i=first;i<=last;i++){
      const x=i*bayWidth-1056-cx,kind=(i%6+6)%6;
      const base=compose(move(x*k,(cy-trackY+trackZ*s)*k/c,trackZ*k),size(unit*k,.92*unit*k,unit*k),move(0,-1.14,0));
      // 承压窗与站台固定在轨床上，相邻拱券始终共用一个支座。
      if(abs(x-look)<half+bayWidth*.5){
        add(beam,base);
        for(const o of arch){
          const [px,py]=o.origin;
          const wheel=o.group==='Wheel' && compose(base,move(px,py),spin(time*(o.role==='Drive'?.24:-.48)),move(-px,-py));
          add(o,wheel||base,0,0,1);
        }
        for(const o of kind===0?fork:straight)add(o,base,0,0,1);
        if(kind!==0)add(pane,compose(base,glazing),0,0,1);
      }
      // 窗外共用岩床与珊瑚簇。交错镜像和高差形成浅滩、石脊与开阔海水，回头不会重抽。
      const seed=sin(i*37.12),flip=(i%2?-1:1);
      const bed=compose(base,move(-x*.26/unit,kind===2?1.96:-.23+.37*seed,-1.4),size(flip,1.06+.15*seed,1));
      for(const o of reef){
        if(abs(x*.74-look)>half+bayWidth*(o.name==='Stone_Ridges'?1:.62))continue;
        const bubbles=o.group==='Bubble';
        add(o,bed,bubbles?5:o.group==='Plant'?3:0,time+seed*5);
      }
      // 活物在窗心附近的相对位移最慢。视差有界，远离时退到隔壁拱后，不会挤满留白的礁滩。
      const lag=320*Math.tanh(x/320)/unit;
      if(abs(x-look)>half+bayWidth*.65+Math.max(abs(x)*.10,206))continue;
      // 浅滩留出一段没有鱼群的水域。深处的礁脊慢于近处的叶丛，疏密由跨号决定。
      for(const j of (kind===2||kind===4?[-8,-4,1.6,5.6,9]:[-8.4,8.5])){
        const height=.64+.42*sin(i+j)**2;
        add(leaves,compose(base,move(j-x*.10/unit,.48,-3.2+.74*sin(j)),size(flip*.87,height,1)),3,time+j);
      }
      if(kind===1||kind===5){
        const drift=sin(time*.13+i);
        // 鲸体保持体积，尾鳍和胸鳍有各自的相位。远近两次经过使用相反的游向。
        for(const o of whale){
          const [px,py,pz]=o.origin;
          const body=compose(base,move(-lag*.51+.16-1.46*drift,2.8+.25*cos(time*.42),-7.7),
            yaw(.23*drift),spin(.054*cos(time*.23)),size(kind===1?1.58:-1.49,1.49,1.49),move(-px,-py,-pz));
          add(o,body,1,time*.78);
        }
      }else if(kind===3||kind===0){
        // 同一组低面数鱼群在水深方向交叠。单岔只留两小群，岩滩完全留白。
        const count=kind===3?12:2;
        for(let j=0;j<count;j++){
          const o=shoal[(j*3+2)%shoal.length],[px,py,pz]=o.origin;
          const phase=time*(.16+j%3*.022)+j*9.21,zoom=.86+(j%4)*.16;
          const u=(j%3-1)*4.75+1.34*sin(phase)-lag*(.45+j*.017);
          const v=1.56+(j%4)*.78+.28*cos(phase*1.4)-j*.096;
          const school=compose(base,move(u,v,-5-j*.84),spin(.085*cos(phase)),size(j%4?zoom:-zoom,zoom,zoom),move(-px,-py,-pz));
          add(o,school,2,time*.61+j);
        }
      }
    }
  };
}

// 正交镜头下，拉开 Z 距离不会改变轮廓大小。主堡的视角、平移与桥面分别投影。
// 近处台阶逐像素跟车，隔河主堡只移动行程的 6.5%，城市天际线更慢。
export function tower(groups){
  const keep=groups.filter(o=>o.group==='Keep'&&o.role!=='Quay');
  const streets=groups.filter(o=>o.group==='City');
  const birds=groups.filter(o=>o.group==='Ravens');
  return ({add,cx,cy,time,span})=>{
    const distance=cx-640,scale=span/720;
    const angle=-.195*Math.tanh(distance/1460);
    const castle=compose(move(-distance*.065*scale,(cy-490)*.07*scale,-19),yaw(angle),size(1.59),move(0,-6.57,7.5));
    const city=compose(move(-distance*.021*scale,-6.1,-12),size(1.38));
    for(const o of keep)add(o,castle);
    for(const o of streets)add(o,city);
    for(const [i,o] of birds.entries()){
      const flight=move(2.7*sin(time*.14),.64*cos(time*.34+i*.6),2.5);
      add(o,compose(flight,castle),4,time+i*.5);
    }
  };
}
