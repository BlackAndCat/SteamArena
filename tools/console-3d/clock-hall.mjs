// 钟楼四条长廊共用一套墙体与机芯。俯视装成闭合方楼，行进时只展开当前墙和正在转入的邻墙。
import { Masonry, compose, move, size, spin, yaw } from './geometry.mjs';
import { clockBay,clockScale,clockRun,clockOrigin,clockReach } from './deck.mjs';

const {sin,cos,abs,PI}=Math,tau=2*PI,quarter=PI/2;
export const lap=clockRun*4;
const brass=0xb77942,gilt=0xe4ac59,iron=0x22303f,wood=0x67413b;
// 每面保留原来六单位一扇的窗距，加长楼体和内轨。支架、车厢、钟摆继续使用同一把尺。
const floor=-4.9,half=33,windows=11,track=17.25,radius=6.6;
export {half as halfWall};
const straight=track-radius,unit=(2*straight+quarter*radius)/clockRun;

// 外墙保持直角。内侧给长车和吊轮留一段弯轨，用真实弧长过角，车身朝向在接缝两端连续。
export function station(distance){
  const d=distance-clockOrigin,side=Math.floor(d/clockRun+.5);
  const along=(d-side*clockRun)*unit,dir=Math.sign(along);
  const bend=Math.max(0,abs(along)-straight)/radius;
  const x=bend?dir*(straight+radius*sin(bend)):along,z=-straight-radius*cos(bend);
  const a=side*quarter;
  return {x:x*cos(a)-z*sin(a),z:x*sin(a)+z*cos(a),beta:a+dir*bend};
}

// 俯视车架、僚机和吊点各自按有符号里程取位。对战轨道仍读取原来的世界横坐标。
function carriage(distance){
  const {x,z,beta}=station(distance);
  return compose(size(clockScale),move(x,floor,z),yaw(-beta),size(unit));
}

// 轨道的每个截面都用同一个法向。楼板、吊轨和两条铜色护边在直段及圆角处共用端点。
function inspection(camera,groups){
  const walk=new Masonry(),shell=new Masonry(),rail=new Masonry();
  const lift=floor+unit*398;
  const count=360,inner=-1.55,outer=3.95;
  for(let i=0;i<count;i++){
    const a=station(i*lap/count),b=station((i+1)*lap/count);
    function strip(part,from,to,left,right,color){
      const edge=({x,z,beta})=>{
        const at=(y,k)=>[x+sin(beta)*k,y,z-cos(beta)*k];
        return [at(from,left),at(from,right),at(to,right),at(to,left)];
      };
      part.solid(edge(a),edge(b),color);
    }
    strip(walk,floor-.46,floor,inner,outer,i%2?0x425663:0x384653);
    for(const k of [inner,outer-.07]){
      strip(walk,floor,floor+.05,k,k+.07,brass);
      strip(walk,floor-.96,floor-.79,k,k+.07,iron);
    }
    strip(rail,lift,lift+.19,-.15,.15,iron);
    strip(rail,lift+.19,lift+.24,-.15,.15,gilt);
  }
  // 四面共用检修梁和吊轨支架。底层中央留出竖井，能看到机井底部水平啮合的两只齿轮。
  const brace=new Masonry();
  const apron=(y,x)=>[[-x,y,half-x],[x,y,half-x]];
  const ledge=(h,start,end)=>[...apron(h,start),...apron(h,end).reverse()];
  brace.solid(ledge(-10,half,9),ledge(-9.54,half,9),0x27343f);
  brace.solid(ledge(-9.54,9.4,9),ledge(-9.26,9.4,9),brass);
  for(let x=-straight;x<=straight+.01;x+=straight/2){
    brace.box(x-.21,floor-1,x+.21,floor-.48,0,half-track-inner,iron);
    brace.box(x-.15,lift+.24,x+.15,lift+.42,0,half-track+.15,brass);
    brace.beam(x-.75,lift+.25,x,lift+.95,.14,.45,1.1,iron);
  }
  // 楼外的铸铁窗套和拱顶。内侧玻璃背后的承重墙不露出机芯的轴头。
  for(let i=0;i<windows;i++){
    const x=-half+3+6*i;
    brace.box(x-2.26,-3.8,x+2.26,3.3,-1.14,-1.02,0x172937);
    for(let j=-2;j<=2;j++){
      const h=1.4+Math.sqrt(4.4-.72*j*j);
      brace.box(x+.84*j-.37,-3.6,x+.84*j+.37,h,-1.18,-1.14,0x47606b);
    }
    for(const y of [-3.8,-.7,3.28])brace.box(x-2.32,y,x+2.32,y+.15,-1.3,-1.18,brass);
  }
  shell.box(-10,-11.42,10,-11.16,-10,10,0x16232e);
  const layers=[walk.upload(camera,6),shell.upload(camera,0,2,'far'),rail.upload(camera,0,2,'mid')];
  const supports=brace.upload(camera,0,2,'mid');
  const flat=[1,0,0,0,0,0,-1,0,0,1,0,0,0,0,0,1];
  const gears=groups.filter(o=>/^Wheel_East/.test(o.name));
  return ({add,time})=>{
    for(const layer of layers)add(layer,size(clockScale));
    for(let i=0;i<4;i++)add(supports,wallPose(i));
    for(const o of gears){
      const small=o.role==='EastPinion';
      const base=compose(size(clockScale),move(small?-5.43:0,-7.4),flat,spin(time*(small?.15*40/22:-.15)));
      add(o,compose(base,move(...o.origin.map(v=>-v))));
    }
  };
}

const wallPose=i=>compose(size(clockScale),yaw(-i*quarter),move(0,0,-half));

// 八棱包铜角柱封住两面交接处。柱身的暗槽、紧箍和铆钉随实体棱角一起通过画面。
function pier(camera){
  const pillar=new Masonry();
  function band(y,h,r,color){
    const p=(j,k)=>[r*sin((j-.5)*PI/4),k,r*cos((j-.5)*PI/4)];
    for(let j=0;j<8;j++)pillar.face(p(j,y),p(j+1,y),p(j+1,y+h),p(j,y+h),color);
    // 从楼顶和斜下方看都要封口。每个端面由四块共用圆心的扇形铜片拼成。
    for(let j=0;j<8;j+=2){
      pillar.face([0,y+h,0],p(j,y+h),p(j+1,y+h),p(j+2,y+h),color);
      pillar.face([0,y,0],p(j+2,y),p(j+1,y),p(j,y),color);
    }
  }
  band(-11,21.2,.84,iron);
  band(10.2,.18,1.04,brass);
  for(const x of [-.51,0,.51]){
    const z=x?.7:.84;
    pillar.box(x-.064,-10,x+.064,10,z-.09,z+.04,x?brass:gilt);
  }
  for(const y of [-9.7,-4.5,-.5,4.88,9.24]){
    band(y-.13,.94,.91,wood);
    band(y,.61,1.03,brass);
    for(const dy of [-.04,.53])band(y+dy,.12,1.1,gilt);
    pillar.box(-.13,y+.17,.13,y+.43,.95,1.08,iron);
  }
  return pillar.upload(camera,0,2,'far');
}

// 每面十一扇高窗。承重柱、角柱包铜与上下两层检修廊都沿直线延伸，窗与机件分开受光。
function gallery(camera,side){
  const beam=new Masonry(),glass=new Masonry();
  const walls=[0x443039,0x354354,0x573638,0x2e394b];
  const panes=[0xd29a70,0x58a7b8,0xd99962,0x7290ac];
  const span=2*half/windows;
  beam.box(-half,-11,half,10,-1,0,walls[side]);
  for(const y of [-9.6,-4.3,5.6,9.6]){
    beam.box(-half,y-.38,half,y,-1.18,1.42,iron);
    beam.box(-half,y-.12,half,y,-1.24,1.48,brass);
    beam.box(-half,y+.74,half,y+.82,.94,1.12,iron);
  }
  for(let i=0;i<=windows;i++){
    const x=i*span-half,end=i===0||i===windows;
    const l=Math.max(-half,x-(end?.68:.31)),r=Math.min(half,x+(end?.68:.31));
    beam.box(l,-10,r,9.65,-1.34,end?1.72:1.15,iron);
    beam.box(l+.09,-10,r-.09,9.65,end?1.72:1.15,end?1.8:1.23,end?brass:wood);
    for(const y of [-4.12,4.95,8.96]){
      beam.box(l,y,r,y+.46,1.14,1.88,brass);
      beam.box(l+.12,y+.14,r-.12,y+.31,1.88,1.95,gilt);
    }
    if(i===windows)break;
    const cx=x+span/2,w=2.37;
    glass.box(cx-w,-3.9,cx+w,2.3,.01,.07,panes[side]);
    glass.box(cx-w,6.18,cx+w,8.87,.01,.07,panes[side]);
    for(let j=0;j<12;j++){
      const a=j*PI/12,b=(j+1)*PI/12;
      const arch=(t,k)=>[cx+k*cos(t),2.42+k*sin(t)];
      glass.slab([[arch(b,w)[0],2.3],[arch(a,w)[0],2.3],arch(a,w),arch(b,w)],.01,.07,panes[side]);
      beam.slab([arch(a,w),arch(b,w),arch(b,w+.24),arch(a,w+.24)],.08,.44,j===5||j===6?brass:wood);
    }
    for(const y of [-2.5,-.16,2.35,7.47])beam.box(cx-w,y,cx+w,y+.11,.08,.31,iron);
    for(const dx of [-1.55,-.78,0,.78,1.55]){
      const h=2.42+Math.sqrt(w*w-dx*dx);
      beam.box(cx+dx-.047,-3.9,cx+dx+.047,h,.08,.24,wood);
      beam.box(cx+dx-.047,6.18,cx+dx+.047,8.87,.08,.24,wood);
    }
    // 卷扬侧是有横栅的冷色采光窗，传动侧露出斜撑，主钟与双钟后留长竖窗。
    if(side===1)for(const y of [-1.4,1.1,3.3])beam.box(cx-2.1,y,cx+2.1,y+.08,.26,.34,iron);
    if(side===3)for(const s of [-1,1])beam.beam(cx+2.4*s,-3.9,cx-2.4*s,3.7,.18,.33,.55,iron);
  }
  // 窗框和玻璃先在本墙正面合成，左右转角各取自己的墙。
  const printBox={key:'wall'+side,center:[0,-.5,.6],size:[2*half,21]};
  return [beam.upload(camera,0,1,'far'),glass.upload(camera,1,1,'far')].map(o=>({...o,printBox}));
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
  // 横轨也按跨分段，整面接续后仍由相同的三角形投影和受光，避免长斜边换位时闪出亮点。
  for(let u=-clockReach;u<clockReach;u+=clockBay){
    const mid=u+4+clockBay/2,end=u+clockBay;
    rail.box(u,0,end,8,-15,-3,iron);
    rail.box(u,7,end,10,-15,-3,brass);
    rail.box(u,-3,u+11,15,-14,-1,brass);
    rail.beam(u+4,11,mid,145,6,-12,-8,iron);
    rail.beam(end+4,11,mid,145,6,-12,-8,iron);
    rail.box(u,140,end,155,-16,-4,iron);
    rail.box(u,140,end,143,-6,-3,brass);
  }
  const trackBeam=rail.upload(camera,0,2,'mid');
  return ({world,clock,add,addTrack,overhead})=>{
    const {ox,oy,current,length,radius,half}=clock;
    if(overhead)world=compose(carriage(ox-clock.start),move(-ox,clock.floor));
    const pivot=compose(world,move(ox,-oy,14));
    if(!overhead)addTrack(trackBeam,compose(world,move(0,-oy+1,14)));
    add(truck,pivot);
    for(const u of [-39,39])add(wheel,compose(pivot,move(u,20,4),spin(-ox/16)));
    add(rod,compose(pivot,spin(current.angle),size(half,length,1)));
    add(wheel,compose(pivot,move(0,0,8),spin(current.angle),size(.82)));
    const printBox={key:bob.name,center:[-center[12],-center[13],-center[14]],size:[2.04*r,2.04*r]};
    add({...bob,printBox},compose(world,move(current.x,-current.y,23),spin(current.angle+.1388),size(radius/r),center),0,0,2);
  };
}

// 对战镜头沿长廊平移时保持正视。换面时让旧墙的右缘和新墙的左缘
// 共用同一根棱柱，倒车时按相反顺序经过。只收短远墙在镜头里的纵深，不牵动路面。
export function wallViews(distance,side){
  const i=Math.floor(side),t=side-i;
  // 廊道加长后，沿用原来的角速度会让角柱更快扫过屏幕。两端平滑起停，
  // 按两墙的投影宽度之和归一，保持换面时长和柱子经过正中的速度。
  const u=t*t*(3-2*t);
  const angle=quarter*u,s=sin(angle),c=cos(angle),bend=2*s*c;
  const drift=2.38*Math.tanh((distance-clockOrigin-(i+u)*clockRun)/(clockRun*2/3));
  const width=1/(s+c);
  const seam=half*(c-s)*width-drift*(1-bend);
  const stage=compose(move(seam*clockScale,-8.8,-61.5+9*bend),size(width*clockScale,clockScale,.26*clockScale));
  const walls=[[i,compose(stage,yaw(-angle),move(-half)),bend]];
  if(t)walls.push([i+1,compose(stage,yaw(quarter-angle),move(half)),-bend]);
  return walls;
}

export function clockHall(camera,groups){
  const hall=Array.from({length:4},(_,i)=>gallery(camera,i)),swing=pendulum(camera,groups),pillar=pier(camera);
  const parts=hall.map(()=>[]);
  let inspect;
  // 基座在各自的平面墙上定位。表针、啮合轮和卷扬重锤在换面前后共用战斗秒。
  function install(side,pattern,origin,x,y,z,zoom){
    const base=compose(move(x,y,z),size(zoom),move(...origin.map(v=>-v)));
    for(const o of groups)if(pattern.test(o.name))parts[side].push({o:{...o,layer:2},base});
  }
  const dial=(i,x,y,s)=>install(i,/^(Dial|Hands)_/,[-1.9,4.03,-9.35],x,y,2.6,s);
  const west=(i,x,y,s)=>install(i,/^Wheel_West/,[-8.97,2.73,-4.63],x,y,5.37*s,s);
  const east=(i,x,y,s)=>install(i,/^Wheel_East/,[10.68,5.71,-5.6],x,y,4.4*s,s);
  const weights=(i,x,y,s)=>install(i,/^Weight_/,[7.41,3.55,-2.34],x,y,6.5,s);
  dial(0,-1.5,1.94,1.27);west(0,-10.6,-.25,1.12);east(0,10.8,2.36,1.08);
  east(1,2.7,1.1,1.6);west(1,-7.9,-.7,.97);weights(1,-3.45,.12,1.62);
  dial(2,5.45,2.28,.93);dial(2,-6.15,.86,.78);weights(2,-.69,.75,1.72);
  west(3,-2.1,-.28,1.57);east(3,6.47,2.73,1.03);weights(3,-8.21,1.1,1.38);
  for(let i=0;i<4;i++){
    for(const k of [-1,1]){
      const id='Wheel_Rear'+((i+(k+1))%4),o=groups.find(o=>o.name===id);
      install(i,new RegExp('^'+id+'$'),o.origin,k*16.1,k>0?.36:2.16,2.38,1.23);
    }
  }
  const rate={WestDrive:.16,WestPinion:-.32,EastDrive:-.15,EastPinion:.15*40/22,
    Hour:-tau/43200,Minute:-tau/3600,Second:-tau/60};
  const whole=hall.map((_,i)=>[i,wallPose(i)]);
  return frame=>{
    const {add,distance,time,overhead,side}=frame;
    if(overhead){
      inspect??=inspection(camera,groups);
      inspect(frame);
      frame.ring=carriage;
    }
    const cut=overhead?0:3;
    for(const [index,building,bend] of overhead?whole:wallViews(distance,side)){
      const id=(index%4+4)%4;
      const wall=overhead?building:compose(building,size(1,1.46,1));
      for(const o of hall[id])add(o,wall,bend?7:0,bend,cut);
      if(overhead)add(pillar,compose(building,move(half,0,0),yaw(-quarter/2)));
      else if(bend>0){
        const corner=compose(wall,move(half));
        add(pillar,compose(move(corner[12],corner[13],corner[14]+3.8),size(clockScale,1.46*clockScale,clockScale)),0,0,cut);
      }
      for(const {o,base} of parts[id]){
        const [px,py]=o.origin;
        let model=compose(building,base);
        if(o.group==='Wheel'||o.group==='Hands'){
          const speed=rate[o.role]??.096;
          model=compose(model,move(px,py),spin(time*speed),move(-px,-py));
        }else if(o.group==='Weight')model=compose(model,move(0,.8*sin(time*.44+(o.role==='Strike'?PI:0))));
        add(o,model,bend?7:0,bend,overhead&&o.group==='Weight'?4:cut);
      }
    }
    swing(frame);
  };
}
