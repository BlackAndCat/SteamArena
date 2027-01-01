// 钟楼剖面。内壁、楼板和机件都在同一条闭合椭圆上，驱动量是实车的有符号位移。
import { Masonry, compose, move, size, spin, yaw } from './geometry.mjs';
import { clockBay,clockScale } from './deck.mjs';

const {sin,cos,atan2,hypot,PI}=Math,tau=2*PI;
const rx=21.6,rz=16.8,n=256;
export const lap=clockBay*16;
const brass=0xb77942,gilt=0xe4ac59,iron=0x22303f,wood=0x67413b;
const onRing=(a,y,inset=0)=>[(rx-inset)*sin(a),y,-(rz-inset)*cos(a)];
const normal=a=>atan2(rz*sin(a),rx*cos(a));
const floor=-4.9,track=10.9;

// 墙和内轨用同一椭圆参数。沿真实里程匀速改变相位，消除每个转角的二次加速。
// 在俯视图按内轨实长还原每格尺寸，放大塔身后车辆、短摆和滑轮仍共用一把尺。
let perimeter=0;
for(let i=1;i<=n;i++){
  const [x,,z]=onRing((i-1)*tau/n,0,track),[u,,v]=onRing(i*tau/n,0,track);
  perimeter+=hypot(x-u,z-v);
}
const unit=perimeter/lap;
export function station(distance){
  const a=((distance%lap)+lap)%lap/lap*tau;
  const [x,,z]=onRing(a);
  return {a,x,z,beta:normal(a)};
}

// 俯视时按所在里程的内轨切线还原每辆车和滑轮的位置。对战时这段近景展开到战斗坐标系。
function carriage(distance){
  const {a}=station(distance);
  const tangent=atan2((rz-track)*sin(a),(rx-track)*cos(a));
  return compose(size(clockScale),move(...onRing(a,floor,track)),yaw(-tangent),size(unit));
}

// 同一截面延续到下一段。外圈砖墙、两道检修层和黄铜轨都在末段接回第一段。
function sections(build){
  for(let i=0;i<n;i++){
    const a=i*tau/n,b=(i+1)*tau/n,side=Math.round(i*4/n)%4;
    function ring(part,from,to,inner,outer,color){
      const face=t=>[onRing(t,from,inner),onRing(t,from,outer),onRing(t,to,outer),onRing(t,to,inner)];
      part.solid(face(a),face(b),color);
    }
    build(ring,i,side,b);
  }
}

// 俯视独有的楼壳、检修道和竖井。首次切到整楼才建缓冲，实机对战不花这份内存。
function inspection(camera,groups){
  const walk=new Masonry(),shell=new Masonry(),rail=new Masonry();
  sections((ring,i)=>{
    ring(shell,-11.6,-9.9,-1.72,-.55,iron);
    ring(shell,8.3,8.55,-1.5,1.02,brass);
    ring(shell,8.55,8.8,-1.14,.7,iron);
    for(const y of [-9.98,-4.35,3.9,7.64]){
      ring(shell,y,y+.41,-1.4,-.98,iron);
      ring(shell,y+.38,y+.5,-1.46,-1,brass);
    }
    if(i%8===0){
      ring(shell,-9.9,8.38,-1.76,-1,iron);
      ring(shell,-9.6,8.14,-1.82,-1.76,brass);
      for(const y of [-9.88,-4.44,4.36,7.83])ring(shell,y,y+.47,-1.94,-1.37,gilt);
    }else{
      ring(shell,-3.46,3.58,-1.08,-1,wood);
      if(i%8>1&&i%8<7){
        const cap=1.3+1.65*Math.sqrt(1-((i%8-4)/2.51)**2);
        ring(shell,-2.73,cap,-1.17,-1.1,i%2?0x30515a:0x567680);
        ring(shell,cap,cap+.15,-1.22,-1.09,brass);
        ring(shell,-2.87,-2.73,-1.22,-1.09,brass);
        ring(shell,.33,.45,-1.21,-1.09,iron);
      }
    }
    ring(shell,-10,-9.54,0,12.6,0x27343f);
    ring(shell,-9.54,-9.26,12.1,12.68,brass);
    // 内侧悬桥有连续的回车道和吊车轨。俯视展开整圈，战斗镜头按同一条车道逐像素贴合前景。
    ring(walk,floor-.46,floor,track-2.6,track+1,i%2?0x425663:0x384653);
    for(const edge of [track-2.6,track+.93]){
      ring(walk,floor,floor+.05,edge,edge+.07,brass);
      ring(walk,floor-.96,floor-.79,edge,edge+.07,iron);
    }
    const lift=floor+unit*398;
    ring(rail,lift,lift+.19,track-.15,track+.15,iron);
    ring(rail,lift+.19,lift+.24,track-.15,track+.15,gilt);
    if(i%8===0){
      ring(walk,floor-1,floor-.48,2.6,track+1,iron);
      ring(rail,lift+.24,lift+.42,1,track+.15,brass);
    }
  });
  // 机井下方横放同一套四十齿主轮和二十二齿小轮，转轴向下插入承座，驾驶层上方留空。
  shell.box(-9.2,-11.42,9.2,-11.16,-4.5,4.5,0x16232e);
  const layers=[walk.upload(camera,6),shell.upload(camera,0,2,'far'),rail.upload(camera,0,2,'mid')];
  const flat=[1,0,0,0,0,0,-1,0,0,1,0,0,0,0,0,1];
  const gears=groups.filter(o=>/^Wheel_East/.test(o.name));
  return ({add,time})=>{
    for(const layer of layers)add(layer,size(clockScale));
    for(const o of gears){
      const small=o.role==='EastPinion';
      const base=compose(size(clockScale),move(small?-5.43:0,-7.4),flat,spin(time*(small?.15*40/22:-.15)));
      add(o,compose(base,move(...o.origin.map(v=>-v))));
    }
  };
}

function gallery(camera){
  const beam=new Masonry(),glass=new Masonry();
  const walls=[0x443039,0x354354,0x573638,0x2e394b];
  const panes=[0xd29a70,0x78a7ac,0xc9855b,0x849591];
  sections((ring,i,side,b)=>{
    ring(beam,-11,8.4,-1,0,walls[side]);
    // 透光窗按拱顶收口。窗框和横梁从楼板收脚，转过斜角时能看见柱子的厚度。
    if(i%8!==0){
      const h=2.1+2.3*Math.sqrt(1-((i%8-4)/3.51)**2);
      ring(glass,-2.38,h,.01,.08,panes[side]);
      ring(beam,h,h+.17,.08,.23,brass);
      ring(glass,5.6,6.68,.01,.08,panes[side]);
    }
    for(const y of [-2.5,-.16,2.1,5.11])ring(beam,y,y+.13,.09,.25,iron);
    for(const y of [-8.2,-3.8,7.5]){
      ring(beam,y-.48,y,0,3.4,iron);
      ring(beam,y-.13,y,3.4,3.49,brass);
      ring(beam,y+1,y+1.08,3.23,3.32,brass);
      if(i%2===0)ring(beam,y,y+1,3.23,3.32,iron);
    }
    if(i%8===0){
      ring(beam,-10,8.4,0,1.05,iron);
      ring(beam,-10,8.4,1.05,1.16,brass);
      for(const y of [-4.1,4.8,7.3])ring(beam,y,y+.31,.5,1.46,wood);
    }else{
      const t=b-.003;
      const post=v=>[onRing(v,-2.5,.13),onRing(v,-2.5,.32),onRing(v,4.26,.32),onRing(v,4.26,.13)];
      beam.solid(post(t),post(b),iron);
    }
  });
  return [beam.upload(camera,0,1,'far'),glass.upload(camera,1,1,'far')];
}

// 吊车与卷轮均以战场像素建造。轮缘接触横轨，轮辐按实际行程转动，杆宽取机关截面。
function tackle(camera){
  const truck=new Masonry(),wheel=new Masonry(),rod=new Masonry();
  truck.box(-60,-4,60,7,-13,1,iron);
  truck.box(-57,5,57,9,-10,2,brass);
  for(const x of [-39,39]){
    truck.beam(0,0,x,17,13,-14,1,wood);
    truck.beam(0,0,x,17,4,1,3,brass);
    truck.box(x-9,-8,x+9,18,-13,-5,iron);
  }
  for(let i=0;i<24;i++){
    const a=i*tau/24,b=(i+1)*tau/24;
    const p=(t,r)=>[cos(t)*r,sin(t)*r];
    const arc=(r,s,z,color)=>wheel.slab([p(a,r),p(a,s),p(b,s),p(b,r)],0,z,color);
    arc(11,16,7,iron);arc(11.5,14.7,8,gilt);
    arc(.01,6,10,brass);arc(.01,3,12,gilt);
    if(i%6===0)wheel.beam(0,0,...p(a,12),3,2,5,brass);
  }
  rod.box(-1,-1,1,0,0,3,wood);
  for(const j of [-1,1])rod.box(j*.8-.15,-1,j*.8+.15,0,3,5,gilt);
  return [truck,wheel,rod].map(o=>o.upload(camera,7,2,'detail'));
}

// 模型的原摆杆在倾斜取景下生成。倒推这一帧的摆心，保留原盘缘、浮雕和铆钉。
function pendulum(camera,groups){
  const bob=groups.find(o=>o.name==='Pendulum_Brass'),[truck,wheel,rod]=tackle(camera);
  const scale=camera.view.span/720,c=cos(camera.view.pitch*PI/180);
  const [x,y,z]=bob.origin,r=203.0402*scale;
  const center=move(-x+112.3701*scale,-y+804.3493*scale/c,-z);
  const rail=new Masonry();
  rail.box(-4000,0,4000,8,-15,-3,iron);
  rail.box(-4000,7,4000,10,-15,-3,brass);
  for(let u=-4000;u<4000;u+=clockBay){
    const mid=u+4+clockBay/2,end=u+clockBay;
    rail.box(u,-3,u+11,15,-14,-1,brass);
    rail.beam(u+4,11,mid,145,6,-12,-8,iron);
    rail.beam(end+4,11,mid,145,6,-12,-8,iron);
    rail.box(u,140,end,155,-16,-4,iron);
    rail.box(u,140,end,143,-6,-3,brass);
  }
  const trackBeam=rail.upload(camera,0,2,'mid');
  return ({world,clock,add,overhead})=>{
    const {ox,oy,current,length,radius,half}=clock;
    if(overhead)world=compose(carriage(ox-clock.start),move(-ox,clock.floor));
    const pivot=compose(world,move(ox,-oy,14));
    if(!overhead)add(trackBeam,compose(world,move(0,-oy+1,14)));
    add(truck,pivot);
    for(const u of [-39,39])add(wheel,compose(pivot,move(u,20,4),spin(-ox/16)));
    add(rod,compose(pivot,spin(current.angle),size(half,length,1)));
    add(wheel,compose(pivot,move(0,0,8),spin(current.angle),size(.82)));
    add(bob,compose(world,move(current.x,-current.y,23),spin(current.angle+.1388),size(radius/r),center),0,0,2);
  };
}

export function clockHall(camera,groups){
  const hall=gallery(camera),swing=pendulum(camera,groups),parts=[];
  let inspect;
  // 基座沿切线安放。表盘带独立时分秒针，啮合轮以各自齿数反向，卷扬重锤错相升降。
  function install(angle,pattern,origin,x,y,z,zoom){
    const base=compose(move(...onRing(angle,0)),yaw(-normal(angle)),move(x,y,z),size(zoom),move(...origin.map(v=>-v)));
    // 表盘和细针按齿轮的精度取样，后方成排窗棂保留远景网格。图层开关仍按原构件分类。
    for(const o of groups)if(pattern.test(o.name))parts.push({o:{...o,layer:2},base});
  }
  const dial=(a,x,y,s)=>install(a,/^(Dial|Hands)_/,[-1.9,4.03,-9.35],x,y,2.6,s);
  const west=(a,x,y,s)=>install(a,/^Wheel_West/,[-8.97,2.73,-4.63],x,y,5.4,s);
  const east=(a,x,y,s)=>install(a,/^Wheel_East/,[10.68,5.71,-5.6],x,y,5.4,s);
  const weights=(a,x,y,s)=>install(a,/^Weight_/,[7.41,3.55,-2.34],x,y,6.5,s);
  dial(0,-1.5,1.94,1.13);west(0,-8.7,-.25,.97);east(0,9,2.36,.85);
  east(PI/2,1.8,1.1,1.18);west(PI/2,-5.9,-.7,.69);weights(PI/2,-2.65,.12,1.44);
  dial(PI,3.58,2.28,.74);dial(PI,-4.66,.86,.59);weights(PI,-.69,.75,1.72);
  west(PI*1.5,-1.8,-.28,1.24);east(PI*1.5,5.46,2.73,.77);weights(PI*1.5,-6.21,1.1,1.18);
  for(let i=0;i<4;i++){
    const id='Wheel_Rear'+i,o=groups.find(o=>o.name===id);
    install((i+.5)*PI/2,new RegExp('^'+id+'$'),o.origin,0,.75,2.38,1.21);
  }
  const rate={WestDrive:.16,WestPinion:-.32,EastDrive:-.15,EastPinion:.15*40/22,
    Hour:-tau/43200,Minute:-tau/3600,Second:-tau/60};
  return frame=>{
    const {add,distance,time,overhead}=frame,{beta,x,z}=station(distance);
    const offset=x*cos(beta)+z*sin(beta);
    // 半剖位置在房间中线，远侧机件全部留在最后一道车道以外。
    const building=overhead?size(clockScale):compose(move(0,0,-14),size(clockScale),move(-offset,-2.82),yaw(beta));
    if(overhead){
      inspect??=inspection(camera,groups);
      inspect(frame);
      frame.ring=carriage;
    }
    const cut=overhead?0:3;
    const wall=overhead?building:compose(building,size(1,1.46,1));
    for(const o of hall)add(o,wall,0,0,cut);
    for(const {o,base} of parts){
      const [px,py]=o.origin;
      let model=compose(building,base);
      if(o.group==='Wheel'||o.group==='Hands'){
        const speed=rate[o.role]??.096;
        model=compose(model,move(px,py),spin(time*speed),move(-px,-py));
      }else if(o.group==='Weight')model=compose(model,move(0,.8*sin(time*.44+(o.role==='Strike'?PI:0))));
      add(o,model,0,0,overhead&&o.group==='Weight'?4:cut);
    }
    swing(frame);
  };
}
