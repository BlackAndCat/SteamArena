// 共用工作台的行进取景。只按步号读取战斗录下的空间姿态，不在模型页重新跑一场模拟。
import { compose, move, size, spin } from './geometry.mjs';
import { itinerary, routeView } from './travel.mjs';
import { choose } from './mesh.mjs';

const stops={
  channel:['单岔','鲸','礁石','鱼群','东端'],
  tower:['西台','第一平台','正面','东坡','东台'],
  clock:['主钟','卷扬','双钟','传动','归位']
};

// 对齐建模时实机反投影的支点。深海与伦敦塔同为第 91 步，钟楼取第 528 步。
// 所有版本的双车共用支点。轮毂单独按履带实测里程滚动，煤球和钢框跟随各自的车身。
function mountCars(camera){
  const {span,lane,level,field}=camera.view,clock=field==='clock';
  const pixel=span/720,ratio=(clock?.94:1280/1034.119401)*pixel;
  const anchors=clock?[721.8346,117.4744]:[526.3108,262.5926];
  const body=anchors.map(x=>compose(size(1/ratio),move((640-x)*pixel,-level,lane)));
  const initial=clock?[968.5548,561.619]:[0,23];
  const models=camera.model.groups.filter(o=>o.car||o.shadow);
  return (frame,row,start)=>{
    const {cx,cy,k,axes,ring}=frame;
    const cars=body.map((origin,i)=>{
      const j=3+i*4,x=row[j],y=row[j+1],angle=row[j+2],scale=i?row[12]:1,rise=i?row[11]:0;
      const depth=1.4-rise*k*2;
      const where=ring?compose(ring(x-start),move(0,rise,-rise*2)):
        compose(move((x-cx)*k,((cy-y+rise)*k+axes[2][1]*depth)/axes[2][2],depth),size(k));
      return compose(where,spin(-angle),size(scale),origin);
    });
    return models.map(o=>{
      const i=Number(o.role==='wingman');
      let model=cars[i];
      if(o.item.startsWith('Wheel')){
        const [x,y]=o.origin;
        const roll=(initial[i]-row[6+i*4])/12;
        model=compose(model,move(x,y),spin(roll),move(-x,-y));
      }
      return {...o,model};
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
    const frame=view(cam,row[3]-start,clock,step/60,0,0,overhead);
    const cars=place(frame,row,start);
    frame.axes=camera.axes;frame.center=camera.pivot;frame.span=camera.span;
    if(overhead)frame.lightBox={center:[0,0,0],size:[46,34,40]};
    // 分屏的两边读同一场景、同一时刻，仅更换车辆版本、材质和工作台图层开关。
    frame.assembly=(state,model)=>{
      const gallery=frame.groups.filter(o=>state[o.section]&&(o.material!==12||state.glass));
      return gallery.concat(choose(cars,state,model));
    };
    return frame;
  }
  return {at,marks:data.marks,labels:stops[field],end:data.frames.length-1};
}
