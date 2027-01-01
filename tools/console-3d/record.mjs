// 在仓库根目录执行 node tools/console-3d/record.mjs。只有显式 --save 才更新模型页的动作采样。
// 复用正式突围签位、固定步和镜头。这里只导出几何姿态，未挂画笔，也不创建玩家档和声音设备。
import { loadGame } from '../game-runtime.js';
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync,gzipSync } from 'node:zlib';
import { runInContext } from 'node:vm';
import assert from 'node:assert/strict';
import { trolley } from './travel.mjs';
import { lap,station } from './clock-hall.mjs';

const routes={channel:[0,960,1920,2880,3340],tower:[0,760,1370,2130,2800],clock:[0,lap/4,lap/2,lap*.75,lap]};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,[a,b]);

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

function record(field,distances){
  let api;
  const {SA,context}=loadGame({battleView(hooks){api=hooks;}});
  runInContext(readFileSync(new URL('../../js/gauntlet-view.js',import.meta.url),'utf8'),context);
  SA.S.load({preview:true});
  SA.go=()=>{};
  const options=SA.CampUI.convoyTrial(field,false);
  options.trial.scenery={sweep:field==='clock'?trolley:null};
  const b=SA.Battle.debug.startSeeded(options,options.trial.seed);
  const start=b.p.pivX,clock=b.ter.works.clock,marks=[],frames=[];
  let before=clock?.ox;
  const round=x=>Math.round(x*10000)/10000;
  // 记录驾驶支点、贴地倾角及实车传动行程。换位缩放和升高量沿用战场画笔。
  const pose=s=>[s.pivX,api.pivY(s),api.tiltOf(s),s.anim.drive.distance];
  b.keys.right=true;
  b.fireMode='all';
  for(let i=0;i<60*60&&!b.done;i++){
    const {x,y,z}=b.cam, lane=SA.GauntletView.lanePose(b);
    const frame=[x,y,z,...pose(b.p),...pose(b.wingman),lane.rise,lane.scale];
    if(clock){
      const {current,ox,radius,length,oy}=clock;
      frame.push(ox,current.angle,current.x,current.y);
      near(Math.hypot(current.x-ox,current.y-oy),length);
      near(current.ox,ox);
      assert.ok(oy+length+radius<=b.ter.at(ox)-140+1e-6);
      assert.ok(oy-36>=y && current.y+radius<y+b.cam.h);
      assert.ok(current.x-radius>=x && current.x+radius<=x+b.cam.w);
      if(i)checkSwing(clock,b.t,before);
      before=ox;
    }
    assert.ok(frame.every(Number.isFinite));
    frames.push(frame.map(round));
    if(b.p.pivX-start>=distances[marks.length])marks.push(i);
    if(marks.length===distances.length)break;
    api.step(1/60);
  }
  assert.equal(marks.length,distances.length,field);
  const mechanism=clock&&{oy:clock.oy,length:clock.length,radius:clock.radius,half:clock.half};
  return {seed:options.trial.seed,marks,depth:SA.GauntletView.lanePose(b).depth,mechanism,frames};
}

// 同一方向的整圈以及反向绕过零点，四个正面和四个弯道都不能产生位置或朝向突跳。
for(let d=-lap;d<=lap;d++){
  const a=station(d),b=station(d+lap);
  for(const k of ['x','z','beta'])near(a[k],b[k]);
  const prev=station(d-1);
  assert.ok(Math.hypot(a.x-prev.x,a.z-prev.z)<.1);
  assert.ok(Math.cos(a.beta-prev.beta)>.9999);
}
for(const [field,distances] of Object.entries(routes)){
  const data=record(field,distances),file=new URL('./models/'+field+'.motion.gz',import.meta.url);
  if(process.argv.includes('--save'))writeFileSync(file,gzipSync(JSON.stringify(data),{level:9}));
  const stored=JSON.parse(gunzipSync(readFileSync(file)));
  assert.equal(JSON.stringify(stored),JSON.stringify(data),field+' 的固定步采样已变化');
  console.log(field,stored.seed,stored.marks,stored.frames.length);
}
