// 共用工作台的行进取景。只按步号读取战斗录下的空间姿态，不在模型页重新跑一场模拟。
import { compose, move, size, spin } from './geometry.mjs';
import { itinerary, routeView } from './travel.mjs';
import { choose } from './mesh.mjs';
import { clockScale,clockExtent } from './deck.mjs';

const stops={
  channel:['单岔','鲸','礁石','鱼群','东端'],
  tower:['西台','第一平台','正面','东坡','东台'],
  clock:['主钟','卷扬','双钟','传动','归位']
};

// 对齐建模时实机反投影的支点。深海与伦敦塔同为第 91 步，钟楼取第 528 步。
// 所有版本的双车共用支点。轮毂单独按履带实测里程滚动，煤球和钢框跟随各自的车身。
export function mountCars(camera){
  const {span,lane,level,field}=camera.view,clock=field==='clock';
  const pixel=span/720,ratio=(clock?.94:1280/1034.119401)*pixel;
  const anchors=clock?[721.8346,117.4744]:[526.3108,262.5926];
  const c=Math.cos(camera.view.pitch*Math.PI/180);
  // 原画导出时按静态镜头抬高了 Y。还原出每格 24 的车体局部空间再放上路面。
  const body=anchors.map(x=>compose(size(1/ratio,c/ratio,1/ratio),move((640-x)*pixel,-level,lane)));
  // 车厢背板稍向左收，正面仍按原装配图读数。履带沿轴向平行挤出，两排轮子必须同时贴地。
  const flank=move();
  flank[8]=.22;
  const initial=clock?[968.5548,561.619]:[0,23];
  const models=camera.model.groups.filter(o=>o.car);
  // 原有 Foot、Trace 是平地比稿用的整块阴影。行进时直接在接收轮压的石阶、钢板上着色。
  const first=body.map((_,i)=>models.find(o=>o.variant===3&&o.role===(i?'wingman':'player')&&o.item==='Wheel0').origin[0]);
  return (frame,row,start,suspension)=>{
    const {road,ring}=frame;
    const contact=frame.contact=new Float32Array(14*4);
    const cars=body.map((origin,i)=>{
      const j=3+i*4,x=row[j],y=row[j+1],angle=row[j+2],scale=i?row[12]:1,rise=i?row[11]:0;
      const where=ring?compose(ring(x-start),move(0,0,-rise*2)):compose(road,move(x,-y,-rise*2));
      const model=compose(where,spin(-angle),size(scale),origin);
      // 保留两条车道各自的支点高度，去掉车体内部厚度引起的顶面与横切。
      const flat=model.slice();
      flat[9]=flat[10]*Math.tan(camera.view.pitch*Math.PI/180);
      flat[13]+=(flat[9]-model[9])*lane;
      const springs=suspension[i],count=springs.length/2;
      const lift=new Float32Array(8);
      for(let a=0;a<count;a++){
        const dx=(origin[0]*first[i]+origin[12]+a*24)*scale,h=springs[a]*scale;
        const wx=x+dx*Math.cos(angle)+h*Math.sin(angle),wy=y+dx*Math.sin(angle)-h*Math.cos(angle);
        contact.set([wx,wy,-rise*2,springs[count+a]],(i*8+a)*4);
        lift[a]=springs[a]*ratio/c;
      }
      return {model,flat,hull:ring?model:compose(where,spin(-angle),size(scale),flank,origin),
        lift,belt:[first[i],level,ratio,count-1]};
    });
    return models.map(o=>{
      const i=Number(o.role==='wingman');
      const {model,flat,hull,lift,belt}=cars[i];
      if(o.item==='Track')return {...o,model,flat,motion:6,lift,belt};
      if(o.item.startsWith('Wheel')){
        const [x,y]=o.origin;
        const roll=(initial[i]-row[6+i*4])/12,dy=lift[Number(o.item.slice(5))];
        const wheel=compose(model,move(x,y+dy),spin(roll),move(-x,-y));
        const side=wheel.slice();side[9]=flat[9];side[13]+=flat[13]-model[13];
        return {...o,model:wheel,flat:side};
      }
      return {...o,model:hull,flat};
    });
  };
}

// 工作台复用正式图纸工厂。只有查看动作采样才读入这些无界面的规则模块。
export async function openMotion(camera,signal){
  const field=camera.view.field;
  await import('../../js/terrain-fields.js');
  await import('../../js/terrain.js');
  await import('../../js/gauntlet.js');
  const response=await fetch(new URL('./models/'+field+'.motion.gz',import.meta.url),{signal});
  if(!response.ok)throw Error(response.status+' '+response.url);
  const data=await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json();
  signal.throwIfAborted();
  const scenery=await itinerary(camera,field,signal);
  signal.throwIfAborted();
  const ter=SA.Terrain.create(SA.Gauntlet.terrain(field),640,648);
  const view=routeView(camera,scenery,ter,data.depth);
  const place=mountCars(camera),start=data.frames[0][3];
  function at(step,overhead){
    const row=data.frames[step],[x,y,z]=row;
    const cam={x,y,z,w:1280/z,h:720/z};
    const clock=data.mechanism&&{...data.mechanism,start,floor:ter.at(start),ox:row[13],
      current:{angle:row[14],x:row[15],y:row[16]}};
    // 换面进度和轮轴一样取实录的固定步。来回跳转不重算先前按键，也不依赖播放帧率。
    const frame=view(cam,row[3]-start,clock,step/60,0,0,overhead,row[17]);
    const cars=place(frame,row,start,data.suspension[step]);
    frame.axes=camera.axes;frame.center=camera.pivot;frame.span=camera.span;
    if(overhead)frame.lightBox={center:[0,0,0],size:[clockExtent,34,clockExtent].map(v=>v*clockScale)};
    // 分屏的两边读同一场景、同一时刻，仅更换车辆版本、材质和工作台图层开关。
    frame.assembly=(state,model)=>{
      const gallery=frame.groups.filter(o=>state[o.section]&&(o.material!==12||state.glass));
      return gallery.concat(choose(cars,state,model));
    };
    return frame;
  }
  // 地标只列一圈。转角取自实录，回到主钟后进入下一圈的动作同样能回看。
  const corners=data.mechanism?Array.from({length:data.frames.at(-1)[17]},(_,i)=>[
    data.frames.findIndex(row=>row[17]>i)-1,data.frames.findIndex(row=>row[17]>=i+1)
  ]):[];
  return {at,marks:data.marks,labels:stops[field],end:data.frames.length-1,corners};
}
