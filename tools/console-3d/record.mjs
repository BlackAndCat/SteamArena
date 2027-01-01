// 在仓库根目录执行 node tools/console-3d/record.mjs。只有显式 --save 才更新模型页的动作采样。
// 复用正式突围签位、固定步和镜头。这里只导出几何姿态，未挂画笔，也不创建玩家档和声音设备。
import { loadGame } from '../game-runtime.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync,gzipSync } from 'node:zlib';
import { runInContext } from 'node:vm';
import assert from 'node:assert/strict';
import { trolley,rollers,fieldIndex,clockCorners } from './travel.mjs';
import { fields } from './mesh.mjs';
import { mortarPose } from './plate.mjs';
import { clockRun,clockOrigin } from './deck.mjs';
import { mountCars } from './motion.mjs';
import { move } from './geometry.mjs';
import { lap,station,wallViews,halfWall } from './clock-hall.mjs';

const routes={channel:[0,960,1920,2880,3340],tower:[0,760,1370,2130,2800],clock:[0,lap/4,lap/2,lap*.75,lap]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,[a,b]);

// 在原始顶点里取最前一圈管口。去重后按炮口中心复核导出姿态，防止换模型后实弹从管壁穿出。
function checkMortar(glb,file,view,length){
  const node=file.nodes.find(n=>n.name.startsWith('Car_wingman_mortar8_14_Barrel'));
  const {angle,back}=mortarPose[view.field],a=angle*Math.PI/180,c=Math.cos(view.pitch*Math.PI/180);
  const points=new Map(),start=28+glb.readUInt32LE(12);
  for(const p of file.meshes[node.mesh].primitives){
    const v=file.accessors[p.attributes.POSITION],block=file.bufferViews[v.bufferView];
    for(let i=0;i<v.count;i++){
      const at=start+(block.byteOffset||0)+(v.byteOffset||0)+i*(block.byteStride||12);
      const x=glb.readFloatLE(at),y=glb.readFloatLE(at+4),z=glb.readFloatLE(at+8);
      points.set([x,y,z].join(),{x,y,d:x*Math.cos(a)+y*Math.sin(a)/c});
    }
  }
  const vertices=[...points.values()],end=Math.max(...vertices.map(p=>p.d));
  const tip=vertices.filter(p=>end-p.d<.00005);
  assert.ok(tip.length>=10);
  const mean=k=>tip.reduce((sum,p)=>sum+p[k],0)/tip.length*720/view.pixel;
  const dx=mean('x')-(length-back)*Math.cos(a),dy=c*mean('y')-(length-back)*Math.sin(a);
  assert.ok(Math.hypot(dx,dy)<.01,[view.field,dx,dy]);
}

// 从实装模型取轮轴，经过工作台同一套装车矩阵再检查。以路面为坐标系，
// 既能查出把整车装到车道外的深度偏移，也能查出车架倾斜后悬挂方向错误。
function checkWheels(field,{ter,bounds},SA){
  const name=fields[fieldIndex[field]];
  const view=JSON.parse(readFileSync(new URL('./models/views.json',import.meta.url)))[name];
  const glb=gunzipSync(readFileSync(new URL('./models/'+name+'.glb.gz',import.meta.url)));
  const file=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
  checkMortar(glb,file,view,SA.MODULES.mortar.blen);
  const groups=[];
  for(const node of file.nodes){
    const match=/^Car_(player|wingman)_(Wheel\d+)/.exec(node.name);
    if(match)groups.push({car:true,variant:3,role:match[1],item:match[2],origin:node.translation});
  }
  assert.equal(groups.length,14);
  const place=mountCars({view,model:{groups}});
  const edge=x=>({x,y:ter.at(x)});
  const path=[edge(bounds.left),...ter.points,edge(bounds.right)];
  return (row,springs)=>{
    // 钟楼两端的平路随车展开，旧图纸尽头之外仍要逐轮核对实际接触。
    path[0]=edge(bounds.left);path[path.length-1]=edge(bounds.right);
    const touching={player:false,wingman:false};
    for(const {model:m,origin:[x,y,z],role} of place({road:move()},row,0,springs)){
      const at=i=>m[i]*x+m[i+4]*y+m[i+8]*z+m[i+12];
      const u=at(0),v=-at(1);
      assert.ok(Math.abs(at(2)+(role==='player'?0:2*row[11]))<.01);
      // 独立用轮心到折线的最短距离验算，不重用装车时求切点的公式。
      // 轮缘连同链板半径 15。跨阶的空轮不要求压下去，每辆车须保有真实支撑。
      let gap=Infinity;
      for(let i=1;i<path.length;i++){
        const a=path[i-1],b=path[i];
        if(u+16<a.x||u-16>b.x)continue;
        const dx=b.x-a.x,dy=b.y-a.y;
        const t=Math.max(0,Math.min(1,((u-a.x)*dx+(v-a.y)*dy)/(dx*dx+dy*dy)));
        gap=Math.min(gap,Math.hypot(u-a.x-t*dx,v-a.y-t*dy)-15);
      }
      assert.ok(gap>-.01,[field,role,u,v,gap]);
      if(gap<.01)touching[role]=true;
    }
    assert.ok(touching.player&&touching.wingman,[field,row[3],row[7]]);
  };
}

// 沿本步的相对运动扫过圆缘和摆杆。两者都要在插值后的金属面接住炮弹，擦过外侧则应放行。
function checkSwing(clock,now,before){
  const {oy,ox,half,radius}=clock;
  const [a,b]=clock.path(now-1/60,1/60);
  near(a.ox,before);near(b.ox,ox);
  near(clock.path(now-1/120,0)[0].ox,(before+ox)/2);
  const dx=b.x-a.x,dy=b.y-a.y;
  const hit=clock.contact(a.x,a.y+radius+17,dx,dy-32,1,[a,b]);
  near(hit.t,.5);
  near(hit.x,(a.x+b.x)/2);near(hit.y,(a.y+b.y)/2+radius);
  assert.equal(clock.contact(a.x,a.y+radius+1.01,dx,dy,1,[a,b]),null);
  // 杆上距吊点十六像素的横截面保持在圆盘外，按两端各自的轴心和角度构造射线。
  const point=(p,u)=>[p.ox+p.cos*u+p.sin*16,oy-p.sin*u+p.cos*16];
  const [x,y]=point(a,-half-5),[u,v]=point(b,-half+3);
  const arm=clock.contact(x,y,u-x,v-y,1,[a,b]);
  near(arm.t,.5);
  const [pose]=arm.swing;
  near(pose.ox,(before+ox)/2);
  const [hx,hy]=point(pose,-half);
  near(hx,arm.x);near(hy,arm.y);
}

// 实录与倒车对照从同一突围签位开局。普通版不挂试装，避免两侧止挡被一起改掉。
function trial(field,scenery=true){
  let api;
  const {SA,context}=loadGame({battleView(hooks){api=hooks;}});
  runInContext(readFileSync(new URL('../../js/gauntlet-view.js',import.meta.url),'utf8'),context);
  SA.S.load({preview:true});
  SA.go=()=>{};
  const options=SA.CampUI.convoyTrial(field,false);
  if(scenery)options.trial.scenery={sweep:field==='clock'?trolley:null};
  const b=SA.Battle.debug.startSeeded(options,options.trial.seed);
  // 三维长桥既不摆炮位，也不调度炮击或让车手躲避一条不存在的火线。旧场的签位不受影响。
  if(field==='tower'){
    assert.equal(b.ter.works.batteries.length,scenery?0:7);
    assert.equal(b.gauntlet.row.crises.includes('barrage'),!scenery);
    assert.ok(SA.Gauntlet.byField(field).crises.includes('barrage'));
  }
  return {SA,api,b,options};
}
trial('tower',false);

function record(field,distances){
  const {SA,api,b,options}=trial(field);
  const contact=checkWheels(field,b,SA);
  const start=b.p.pivX,clock=b.ter.works.clock,marks=[],frames=[],suspension=[];
  const advance=clock&&clockCorners(b,api.canDrive);
  let before=clock?.ox;
  const round=x=>Math.round(x*10000)/10000;
  // 记录驾驶支点、贴地倾角及实车传动行程。换位缩放和升高量沿用战场画笔。
  const pose=s=>[s.pivX,api.pivY(s),api.tiltOf(s),s.anim.drive.distance];
  b.keys.right=true;
  b.fireMode='all';
  for(let i=0;i<60*b.gauntlet.limit&&!b.done;i++){
    const {x,y,z}=b.cam, lane=SA.GauntletView.lanePose(b);
    const frame=[x,y,z,...pose(b.p),...pose(b.wingman),lane.rise,lane.scale];
    if(clock){
      const {current,ox,radius,length,oy}=clock;
      frame.push(ox,current.angle,current.x,current.y,i?advance(1/60):0);
      near(Math.hypot(current.x-ox,current.y-oy),length);
      near(current.ox,ox);
      assert.ok(oy+length+radius<=b.ter.at(ox)-140+1e-6);
      assert.ok(oy-36>=y && current.y+radius<y+b.cam.h);
      assert.ok(current.x-radius>=x && current.x+radius<=x+b.cam.w);
      assert.notEqual(b.p.lastContact?.kind,'wall');
      if(i)checkSwing(clock,b.t,before);
      before=ox;
    }
    assert.ok(frame.every(Number.isFinite));
    frames.push(frame.map(round));
    const wheels=[b.p,b.wingman].map(car=>{
      const {lift,weight}=rollers(car,b.ter,api.pivY(car),api.tiltOf(car),SA);
      for(const point of car.support.points)if(point.load)near(point.y,b.ter.at(point.x));
      return [...lift,...weight];
    });
    assert.equal(wheels[0].length,16);
    assert.equal(wheels[1].length,12);
    assert.ok(wheels.every(row=>row.every(Number.isFinite)));
    suspension.push(wheels.map(row=>row.map(round)));
    contact(frames[i],suspension[i]);
    if(b.p.pivX-start>=distances[marks.length])marks.push(i);
    // 站稳回到主钟后继续录到下一面，实际穿过旧右止挡和一整圈的接缝。
    if(marks.length===distances.length&&(!clock||b.p.pivX-start>=lap+clockRun*5/6))break;
    api.step(1/60);
    if(field==='tower')assert.ok(!b.ter.works.falling.some(p=>p.source==='battery'));
  }
  assert.equal(marks.length,distances.length,field);
  if(clock){
    // 每条廊道都有一段正对墙面的行程。地标处必须已转完，不能在交火停车时卡在半面。
    assert.deepEqual(marks.map(i=>frames[i][17]),[0,1,2,3,4]);
    assert.equal(frames.at(-1)[17],5);
    assert.equal(frames.filter(row=>!Number.isInteger(row[17])).length,5*62);
  }
  const mechanism=clock&&{oy:clock.oy,length:clock.length,radius:clock.radius,half:clock.half};
  return {seed:options.trial.seed,marks,depth:SA.GauntletView.lanePose(b).depth,mechanism,frames,suspension};
}

// 开局一直倒车，穿过原左挡柱和主钟后再过一角，随即反向驶回。沿途核对摆锤、车轮和场界。
// 同签位关闭三维应在左挡柱停下，原图纸也不能被前一局扩大的可行驶区污染。
for(const scenery of [true,false]){
  const {b,api}=trial('clock',scenery);
  const start=b.p.pivX,clock=b.ter.works.clock,advance=clockCorners(b,api.canDrive);
  const turns=[];
  let side=0,edge=b.bounds.left;
  b.keys.left=true;
  b.fireMode='all';
  for(let i=0;i<60*b.gauntlet.limit&&!b.ending;i++){
    const ox=clock.ox;
    api.step(1/60);
    if(!scenery&&b.p.lastContact?.kind==='wall')break;
    assert.notEqual(b.p.lastContact?.kind,'wall');
    assert.ok(Number.isFinite(b.bounds.left+b.bounds.right)&&b.bounds.left<=edge);
    edge=b.bounds.left;
    if(!scenery)continue;
    checkSwing(clock,b.t,ox);
    for(const point of b.p.support.points)if(point.load)near(point.y,b.ter.at(point.x));
    const next=advance(1/60);
    if(next!==side&&Number.isInteger(next))turns.push(next);
    side=next;
    if(start-b.p.pivX>=lap+clockRun*3/4){b.keys.left=false;b.keys.right=true;}
    if(b.keys.right&&b.p.pivX>=start)break;
  }
  if(scenery){
    assert.ok(edge<b.ter.bounds.left-lap&&b.p.pivX>=start);
    assert.deepEqual(turns,[-1,-2,-3,-4,-5,-4,-3,-2,-1,0]);
  }else{
    assert.equal(b.p.lastContact?.kind,'wall');
    near(b.bounds.left,b.ter.bounds.left);
  }
}

// 俯视内轨按实长匀速。接回第一面时位置重合，朝向恰好多一整圈。
for(let d=-lap;d<=lap;d++){
  const a=station(d),b=station(d+lap);
  near(a.x,b.x);near(a.z,b.z);near(b.beta-a.beta,2*Math.PI);
  const prev=station(d-1);
  const delta=Math.hypot(a.x-prev.x,a.z-prev.z);
  assert.ok(delta>.029&&delta<.030&&Math.abs(a.beta-prev.beta)<.007);
}
// 直廊只允许远墙慢速横移，不能边行驶边拐弯。满一圈回到同一位置应得到完全一致的墙体姿态。
assert.ok(clockRun/768>1.39&&clockRun/768<1.41);
for(let d=clockOrigin-clockRun/2;d<=clockOrigin+clockRun/2;d++){
  const [[,wall],other]=wallViews(d,0),[[,last]]=wallViews(d-1,0);
  assert.equal(other,undefined);
  near(wall[2],0);near(wall[8],0);near(wall[14],last[14]);
  const shift=last[12]-wall[12];
  assert.ok(shift>0&&shift<.009,[d,shift]);
  assert.deepEqual(wall,wallViews(d+lap,4)[0][1]);
}
// 开局向两边各试一次。未等满就撤销，停在角上不能自己转。锁定后即使立即反按也要平滑收住。
for(const dir of [-1,1]){
  const p={pivX:0,dir},step=clockCorners({p},car=>car.ready),tick=()=>step(1/60);
  p.pivX=clockOrigin+dir*(clockRun/2+8);
  for(let i=0;i<60;i++)near(tick(),0);
  p.ready=true;
  for(let i=0;i<28;i++)near(tick(),0);
  p.dir=0;near(tick(),0);
  p.dir=dir;
  for(let i=0;i<29;i++)near(tick(),0);
  p.dir=-dir;
  let lastPier;
  for(let i=1;i<=63;i++){
    const phase=tick();
    near(phase,dir*i/63);
    if(i===63)continue;
    // 方盒两面的实际世界坐标必须在柱心处接合，防止帧间产生一条透底的细缝。
    const [[,out],[,into]]=wallViews(p.pivX,phase);
    for(const k of [0,1,2])assert.ok(Math.abs(out[12+k]+halfWall*out[k]-into[12+k]+halfWall*into[k])<.00002);
    // 背景变大后，铜柱单步横移仍不得超过原方楼的 3.3 个场景单位。
    const pier=out[12]+halfWall*out[0];
    if(i>1)assert.ok(Math.abs(pier-lastPier)<3.3);
    lastPier=pier;
  }
  for(let i=0;i<90;i++)near(tick(),dir);
  p.pivX=0;
  for(let i=0;i<92;i++)tick();
  near(tick(),0);
}
for(const [field,distances] of Object.entries(routes)){
  const data=record(field,distances),file=new URL('./models/'+field+'.motion.gz',import.meta.url);
  if(process.argv.includes('--save'))writeFileSync(file,gzipSync(JSON.stringify(data),{level:9}));
  const stored=JSON.parse(gunzipSync(readFileSync(file)));
  assert.equal(JSON.stringify(stored),JSON.stringify(data),field+' 的固定步采样已变化');
  console.log(field,stored.seed,stored.marks,stored.frames.length);
}
