// 只在后台挂载。这里的标签与内部方案号不会出现在玩家的画面、存档或语言包里。
import { Camera, readCast, canStabilize } from './render.mjs';
import { fields, parts, kitParts } from './mesh.mjs';

const icons={
  scene:'M2 17V7l10-4 10 4v10l-10 4zM2 17l6-7 5 5 3-3 6 5M12 3v4',
  car:'M4 11V6h7v5m0-3h6v3m0-2h5M3 12h16a4 4 0 0 1 0 8H5a4 4 0 0 1-2-8ZM6 16h.1m5 0h.1m5 0h.1',
  part:'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5m-9 5v10M8 5l9 5',
  driver:'M4 13a8 8 0 1 0 16 0 8 8 0 1 0-16 0M7 11a2 2 0 1 0 4 0 2 2 0 1 0-4 0m7 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M12 5V3l3-1',
  reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
  expand:'M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5',
  back:'M2 13a10 6 0 1 1 4 4M2 18v-5h5M12 8v8',
  front:'M3 6h18v12H3zM12 4v4m0 8v4M1 12h4m14 0h4',
  pane:'M3 5h18v14H3zM12 2v20M6 12h3m6 0h3',
  minus:'M5 12h14', plus:'M5 12h14M12 5v14',
  orbit:'M2 13a10 5 0 1 0 10-5M2 13l-1-5m1 5 5-2M8 6c4-6 9-3 9 6s-5 13-9 7',
  pan:'M12 2v20M2 12h20M9 5l3-3 3 3m-6 14 3 3 3-3M5 9l-3 3 3 3m14-6 3 3-3 3',
  glass:'M5 3h14v18H5zM8 11l5-5m-4 9 7-7',
  frame:'M2 19V7l10-4 10 4v12M6 19v-6a6 6 0 0 1 12 0v6',
  eye:'M1 12q11-16 22 0-11 16-22 0ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z'
};
const num=n=>String(n).padStart(2,'0');
const svg=id=>'<svg aria-hidden="true" viewBox="0 0 24 24"><path d="'+icons[id]+'"/></svg>';
const url=file=>new URL(file,import.meta.url).href;
const modelList=[[-1,'无车'],[0,'2D 纸片'],[1,'3D 旧版'],[2,'3D 浮雕'],[3,'3D 精雕'],[4,'3D 钢框']];
const styleList=[[0,'白模'],[1,'原色'],[2,'原画'],[5,'旧精度'],[3,'村庄'],[4,'版画']];
const scopeList=[['scene','场景'],['car','车辆'],['part','3D 组件'],['driver','驾驶员']];
const sceneNames=['宽拱','单岔','双岔','伦敦塔','钟摆厅'];
const roleNames=['双车','主车','僚机'];
const roles=['both','player','wingman'];
const routes=[null,'channel',null,'tower','clock'];
// 按画面短边的实际采样行数排刻度。低档留足微调空间，高档包含原尺寸和双倍尺寸。
const resolutions=[16,18,20,22,24,27,30,32,36,40,45,48,54,60,64,72,80,90,96,108,120,132,144,160,
  180,192,216,240,256,270,288,320,360,384,405,432,480,512,540,576,640,675,720,768,800,864,900,960,1024,1080,1200,1296,1440,0];

// 左键旋转、右键或换挡平移、滚轮围绕指针缩放。两指的中点平移与间距缩放同时生效。
function gestures(canvas, camera, state, redraw) {
  const touches=new Map();
  let last;
  const sample=()=>{
    const [a,b]=touches.values();
    return !b?a:{x:(a.x+b.x)/2,y:(a.y+b.y)/2,d:Math.hypot(a.x-b.x,a.y-b.y)};
  };
  const update=e=>touches.set(e.pointerId,{x:e.clientX,y:e.clientY});
  canvas.oncontextmenu=e=>e.preventDefault();
  canvas.onpointerdown=e=>{
    if(!camera.model)return;
    canvas.setPointerCapture(e.pointerId);update(e);last=sample();canvas.focus({preventScroll:true});
  };
  canvas.onpointermove=e=>{
    if(!touches.has(e.pointerId))return;
    update(e);
    const cur=sample(),rect=canvas.getBoundingClientRect();
    const dx=(cur.x-last.x)/rect.height,dy=(cur.y-last.y)/rect.height;
    if(touches.size>1||state.pan||e.buttons!==1||e.shiftKey)camera.pan(dx,dy);
    // 横拖时相机反向绕行，近侧表面跟手。屏幕纵轴向下，俯仰已经同向。
    else camera.orbit(-dx*153,dy*127);
    if(cur.d && last.d)camera.magnify(cur.d/last.d,(cur.x-rect.left-rect.width/2)/rect.height,(cur.y-rect.top)/rect.height-.5);
    last=cur;redraw();
  };
  const end=e=>{touches.delete(e.pointerId);last=sample();};
  canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=end;
  canvas.onwheel=e=>{
    if(!camera.model)return;
    e.preventDefault();
    const r=canvas.getBoundingClientRect();
    camera.magnify(Math.exp(-Math.sign(e.deltaY)*.13),(e.clientX-r.left-r.width/2)/r.height,(e.clientY-r.top)/r.height-.5);
    redraw();
  };
  canvas.ondblclick=()=>{if(camera.model){camera.home(state);redraw();}};
  canvas.onkeydown=e=>{
    const o={ArrowLeft:[7,0],ArrowRight:[-7,0],ArrowDown:[0,5],ArrowUp:[0,-5]};
    if(!camera.model)return;
    if(o[e.key])camera.orbit(...o[e.key]);
    else if(e.key==='Home')camera.home(state);
    else if(['-','+','='].includes(e.key))camera.magnify(e.key==='-'?.8:1.25);
    else return;
    e.preventDefault();redraw();
  };
}

export async function mount(parent,route,signal) {
  // 仅存外观和驾驶位对应表。姓名与缩略原图现读正式人物库，开发页不另写人物资料。
  const cast=await readCast(signal);
  if(signal.aborted)return;
  const codes=new Map(cast.gallery.map(ch=>[ch.id,ch]));
  const pilots=new Map(SA.Coal.CAST.map(ch=>[ch.id,ch]));
  const flights=new Set(Object.values(cast.flight));
  const category=k=>flights.has(k)?'air':pilots.has(k)?'cast':k.startsWith('crew')?'crew':'street';
  const pools=[['cast','阵容'],['street','街景'],['crew','车手'],['air','飞行帽']];
  const images=new Map();
  const driverName=k=>pilots.get(k)?.name||(k===cast.drivers.player?'主驾':k===cast.drivers.wingman?'僚驾':k===cast.stoker?'司炉':
    pools.find(p=>p[0]===category(k))[1]+' '+num([...codes.keys()].filter(v=>category(v)===category(k)).indexOf(k)+1));
  const driver=codes.has(route[2])?route[2]:cast.drivers.player;
  const old=route.includes('fine'),print=route.includes('print'),steady=route.includes('steady')||print;
  const crisp=print||route.includes('ink');
  // 三景行进默认与实战共用固定侧视。钟楼旧素铜对比地址回到原浮雕盘，显式指定的历史画笔仍可复看。
  const clockRoute=route[0]==='5'&&route[1]==='route';
  const compare=route.includes('compare')&&!(clockRoute&&route.includes('quiet'));
  const pin=route[1]==='route'&&(compare||route.includes('pin'));
  const proof=route.includes('proof'),fixed=pin||proof||compare||route.includes('fixed')||
    route[1]==='route'&&!steady&&!crisp||
    ['car','part'].includes(route[1])&&!old&&!route.includes('color');
  const resolution=Number(route.find(t=>/^px[0-9]+$/.test(t))?.slice(2));
  const state={index:fields[Number(route[0])-1]?Number(route[0])-1:1,
    scope:['car','part','driver'].includes(route[1])?route[1]:'scene',frame:route[1]==='full'?'full':'battle',
    overhead:false,stable:!crisp&&!fixed,crisp,fixed,pin,leftStable:print,leftCrisp:proof,leftFixed:compare,
    driver,pool:category(driver),seat:route.includes('wingman')||driver===cast.drivers.wingman?'wingman':'player',hd:route.includes('hd'),
    part:parts.includes(route[2])?route[2]:'cannon',role:roles.includes(route[2])?route[2]:'player',
    shell:route[1]==='full',glass:true,far:true,mid:true,deck:true,detail:true,pan:false,
    style:route[1]==='full'&&!route.includes('color')?1:2,model:4,
    split:route.includes('paper')||route.includes('color')||old||steady||proof||compare,divider:.5,rows:resolutions.includes(resolution)?resolution:null,
    leftStyle:old?5:route.includes('color')?1:2,leftModel:route.includes('color')||old||steady||proof||compare?4:0};
  if(routes[state.index]&&route[1]==='route'){
    state.frame='route';
    state.overhead=state.index===4&&route.includes('top');
  }
  const inKit=()=>state.scope==='part'&&kitParts.includes(state.part);
  const root=document.createElement('section');root.className='sa-model';
  const link=document.createElement('link');link.rel='stylesheet';link.href=url('desk.css');
  parent.append(link,root);
  const buttons=(key,list,icon=false)=>list.map(([v,label])=>'<button type="button" data-key="'+key+'" data-choice="'+v+'">'+
    (icon?svg(v):'')+label+'</button>').join('');
  const action=(key,title,shape=key)=>'<button type="button" data-action="'+key+'" aria-label="'+title+'" title="'+title+'">'+svg(shape)+'</button>';
  const row=(key,list,cls='')=>'<div class="md-row '+cls+'">'+buttons(key,list)+'</div>';
  // 画布上不叠调试数字。所有开关、相机信息及分屏把手均在工作台的 DOM 内。
  root.innerHTML=`
    <div class="md-top">
      <div class="md-tabs">${buttons('scope',scopeList,true)}</div>
      <div class="md-spacer"></div>
      <div class="md-layout">${buttons('frame',[['battle','对战镜头'],['full','完整场景'],['route','沿途行进']])}</div>
      <button type="button" class="md-hd" data-action="hd" title="2560 × 1440" aria-label="双倍分辨率">2×</button>
      ${action('expand','全屏')}
    </div>
    <div class="md-body">
      <div class="md-stage">
        <div class="md-screen">
          <div class="md-view">
            <canvas tabindex="0" width="1280" height="720" aria-label="3D 建模"></canvas>
            <div class="md-rule" hidden><button type="button" role="slider" aria-label="对比分界" aria-valuemin="0" aria-valuemax="100" tabindex="0">↔</button></div>
            <div class="md-load" hidden><i></i></div>
          </div>
        </div>
        <div class="md-strip">
          ${action('orbit','拖动旋转')}${action('pan','平移')}${action('front','正视')}${action('back','背面')}${action('reset','重置镜头')}
          <div class="md-grain">
            <i class="md-tag">B</i><strong>像素精度</strong>
            <small>16 px</small>
            <input type="range" min="0" max="${resolutions.length-1}" step="1" aria-label="像素精度">
            <small>3D</small>
            <span></span>
            <button type="button" data-action="auto" title="恢复按对象取样">自动</button>
          </div>
          <output></output>
          ${action('minus','缩小')}${action('plus','放大')}
        </div>
        <section class="md-travel" hidden>
          <div class="md-row">
            <button type="button" data-action="play"></button>
            <button type="button" data-action="prev" aria-label="前一步">−1</button>
            <div class="md-distance"><input type="range" min="0" step="1" aria-label="实车姿态采样"><div></div></div>
            <button type="button" data-action="next" aria-label="后一步">+1</button>
            <time></time>
          </div>
          <div class="md-row md-stops"></div>
        </section>
        <nav class="md-reel"></nav>
      </div>
      <aside class="md-settings">
        <header><b class="md-name"></b><span class="md-step"></span></header>
        <section class="md-ride" hidden>
          <div class="md-row"><button type="button" data-action="overhead">环廊俯视</button></div>
          <div class="md-row"><a target="_blank" rel="noopener">履带试驾</a><a target="_blank" rel="noopener">四足试驾</a></div>
        </section>
        <section class="md-cast">
          ${row('pool',pools)}
          <div class="md-row md-seats">${buttons('driver',[[cast.drivers.player,'主驾'],[cast.drivers.wingman,'僚驾'],[cast.stoker,'司炉']])}</div>
        </section>
        <section class="md-helm" hidden>${row('seat',[['player','主驾'],['wingman','僚驾']])}</section>
        <section class="md-layer">
          <div class="md-label">场景<i class="md-tag">B</i><button type="button" class="md-stable" data-action="stable">F06</button><button type="button" class="md-stable" data-action="crisp">F07</button></div>
          <div class="md-row md-layers">${['shell','glass','far','mid','deck','detail'].map((k,i)=>'<button type="button" data-action="'+k+'">'+svg(['frame','glass'][i]||'eye')+'<span>'+['近侧','玻璃','后景','中景','路面',''][i]+'</span></button>').join('')}</div>
        </section>
        <section class="md-right">
          <div class="md-label"><i class="md-tag">B</i><span class="md-kind">车辆</span><button type="button" class="md-stable" data-action="fixed">F08</button><button type="button" class="md-stable" data-action="pin">F09</button></div>
          ${row('model',modelList,'md-models')}
          <div class="md-label">渲染</div>
          ${row('style',styleList.slice(0,2),'md-raw')}
          <div class="md-label md-pixel">像素</div>
          ${row('style',styleList.slice(2),'md-ink')}
        </section>
        <section>
          <button class="md-split" type="button" data-action="split">${svg('pane')}<span>对比</span><i></i></button>
          <div class="md-left">
            <div class="md-label"><i class="md-tag">A</i><span class="md-kind">车辆</span></div>
            ${row('leftModel',modelList,'md-models')}
            <div class="md-label">渲染</div>
            ${row('leftStyle',styleList.slice(0,2),'md-raw')}
            <div class="md-label md-pixel">像素</div>
            ${row('leftStyle',styleList.slice(2),'md-ink')}
          </div>
        </section>
      </aside>
    </div>`;
  const find=s=>root.querySelector(s), canvas=find('canvas');
  const camera=new Camera(canvas,cast);
  // 只在打开钟楼回放链接时定位一次。换场再回到钟楼，仍照常从头播放。
  let corner=route[2]==='corner'?Number(route[3]):0;
  let task,raf=0,loading=false;
  let motion,step=0,playing=false,lastTime=0;
  const trip=find('.md-travel'),range=trip.querySelector('input'),play=find('[data-action="play"]');
  const moving=()=>state.scope==='scene'&&state.frame==='route';
  const timeLabel=i=>Math.floor(i/3600)+':'+num(Math.floor(i/60)%60)+'.'+num(Math.floor(i%60*100/60));
  // 拖动即暂停，继续时从选中的固定步开始。后台页不可见的时间不补播。
  function pauseAt(i){
    playing=false;lastTime=0;
    step=Math.max(0,Math.min(motion.end,i));
    redraw();
  }
  range.onpointerdown=()=>pauseAt(+range.value);
  range.oninput=()=>pauseAt(+range.value);
  document.addEventListener('visibilitychange',()=>{lastTime=0;},{signal});
  const divider=find('.md-rule'),knob=find('.md-rule button'),reel=find('.md-reel');
  const grainInput=find('.md-grain input'),grainValue=find('.md-grain span'),auto=find('[data-action="auto"]');
  grainInput.oninput=()=>{
    state.rows=resolutions[grainInput.valueAsNumber];
    redraw();
  };
  // 只有手调才锁定格距。自动时用本次实际采样行数，保留旧精度供对照。
  let grainKey;
  function showGrain(){
    const adaptive=state.rows===null, rows=adaptive?camera.autoRows:state.rows;
    // 行进中画布逐帧更新，精度和分屏没有变化时不反复改写滑块与辅助读数。
    const key=[rows,adaptive,state.split,state.stable,state.crisp,state.fixed,state.pin,state.frame,state.overhead,state.style,state.model,state.scope,state.index].join('/');
    if(key===grainKey)return;
    grainKey=key;
    const canSettle=canStabilize(state);
    for(const b of root.querySelectorAll('.md-stable')){
      if(b.dataset.action==='pin'){
        b.hidden=state.index!==4||state.frame!=='route'||state.scope!=='scene';
        b.disabled=state.style!==2||state.rows===0||state.overhead;
        continue;
      }
      b.disabled=b.dataset.action==='fixed'?state.style!==2||state.rows===0||state.scope==='driver'||
        state.scope!=='scene'&&state.model===0:!canSettle;
    }
    root.dataset.fixed=state.fixed&&state.style===2&&state.rows!==0&&state.scope!=='driver'?'yes':'no';
    root.dataset.stable=canSettle&&(state.stable||state.crisp)?'yes':'no';
    // 隔离试驾沿用正式车辆和镜头。仅钟楼 F09 随开关带入当前尺上的行数，其他方案保留场地默认精度。
    const field=routes[state.index];
    if(field)for(const [i,a] of [...root.querySelectorAll('.md-ride a')].entries()){
      const clock=field==='clock'&&state.frame==='route'&&state.pin&&state.style===2;
      const mode=!canSettle?'':clock?'&steady=4&px='+rows:
        state.fixed&&state.style===2?'&steady=3':state.crisp?'&steady=2':state.stable?'&steady=1':'';
      a.href=url('../../index.html?feel='+(i+1)+'&terrain='+field+'&convoy=1&scene3d=1'+mode);
    }
    auto.setAttribute('aria-pressed',String(adaptive));
    if(rows===undefined){grainValue.textContent='—';return;}
    grainInput.value=rows?resolutions.findIndex(n=>n>=rows):resolutions.length-1;
    grainValue.textContent=rows?(adaptive&&state.style===5?'≈':'')+rows+' px':'无滤镜';
    grainInput.title=rows?Math.round(rows*16/9)+' × '+rows+' px':'无滤镜';
    grainInput.setAttribute('aria-valuetext',(state.split?'B · ':'')+(adaptive?'自动 · ':'')+grainInput.title);
  }
  // 切到其他后台页时，组件只释放自己拥有的句柄。
  signal.addEventListener('abort',()=>{
    task?.abort();cancelAnimationFrame(raf);camera.close();
  },{once:true});

  const output=find('output');
  function paint(now){
    raf=0;
    if(loading||signal.aborted||!camera.model)return;
    if(moving()&&motion){
      if(playing){
        if(!lastTime)lastTime=now;
        // 浏览器时间戳在 16.6 和 16.7 毫秒间交替，用最近的固定步避免重复一帧后连跳两步。
        const elapsed=Math.round((now-lastTime)*.06);
        if(elapsed>0){
          step=Math.min(step+elapsed,motion.end);
          lastTime+=elapsed*1000/60;
        }
        if(step===motion.end)playing=false;
        else redraw();
      }
      const label=playing?'暂停':step===motion.end?'重看':'播放';
      if(play.textContent!==label)play.textContent=label;
      if(+range.value!==step)range.value=step;
      trip.querySelector('time').textContent=timeLabel(step);
      find('.md-step').textContent='F '+step;
      const current=motion.marks.findLastIndex(f=>step>=f);
      if(trip.dataset.stop!==String(current)){
        trip.dataset.stop=current;
        for(const [i,b] of [...find('.md-stops').children].entries())b.setAttribute('aria-current',String(i===current));
      }
      state.travel=motion.at(step,state.overhead);
    }else state.travel=null;
    camera.draw(state);
    showGrain();
    const readout=Math.round(camera.yaw)+'°  /  '+Math.round(camera.pitch)+'°   ·   '+Math.round(camera.zoom*100)+'%';
    if(output.textContent!==readout)output.textContent=readout;
    const ready=state.scope==='driver'?state.driver:fields[state.index];
    if(root.dataset.ready!==ready)root.dataset.ready=ready;
  }
  function redraw(){if(!raf)raf=requestAnimationFrame(paint);}
  function update(){
    const portrait=state.scope==='driver';
    const field=routes[state.index],scene=state.scope==='scene';
    find('.md-ride').hidden=!scene||!field;
    find('[data-action="overhead"]').hidden=!moving()||field!=='clock';
    trip.hidden=!moving()||!motion||loading;
    find('[data-action="shell"]').hidden=moving();
    for(const b of reel.querySelectorAll('[data-key="index"]'))b.hidden=moving()&&!routes[b.dataset.choice];
    root.dataset.scope=state.scope;
    root.dataset.kit=inKit()?'yes':'no';
    root.dataset.hd=state.hd?'yes':'no';
    find('.md-helm').hidden=state.scope!=='part'||state.part!=='helmet';
    for(const span of root.querySelectorAll('.md-kind'))span.textContent=portrait?'驾驶员':'车辆';
    root.dataset.split=state.split?'yes':'no';
    root.dataset.pan=state.pan?'yes':'no';
    for(const b of root.querySelectorAll('[data-key],[data-action]')){
      const k=b.dataset.key,action=b.dataset.action;
      if(k){
        // 只看原车纸片时保留源图色值。进入三维或返回整场后仍用刚才选的滤镜。
        const paperOnly=state.scope!=='scene' &&
          ((k==='style' && state.model===0)||(k==='leftStyle' && state.leftModel===0));
        const active=paperOnly?1:state[k];
        b.disabled=paperOnly&&Number(b.dataset.choice)!==1;
        b.setAttribute('aria-pressed',String(String(active)===b.dataset.choice));
        if(k==='model'||k==='leftModel'){
          const value=Number(b.dataset.choice);
          b.hidden=portrait?![0,4].includes(value):value===-1&&state.scope!=='scene';
          if(inKit()&&value===1)b.hidden=true;
          if(value===4)b.textContent=portrait?'3D 模型':'3D 钢框';
        }
      }else if(action in state || action==='orbit'){
        const pin=state.pin&&field==='clock'&&moving()&&!state.overhead;
        const active=action==='orbit'?!state.pan:action==='fixed'?state.fixed&&!pin:action==='pin'?pin:state[action];
        b.setAttribute('aria-pressed',String(active));
        if(action==='glass')b.disabled=state.index===3||moving()&&state.index===4;
      }
    }
    divider.hidden=!state.split;
    divider.style.left=100*state.divider+'%';
    knob.setAttribute('aria-valuenow',String(Math.round(100*state.divider)));
    find('.md-name').textContent=state.scope==='scene'?num(state.index+1)+'  '+sceneNames[state.index]:
      state.scope==='car'?roleNames[roles.indexOf(state.role)]:portrait?driverName(state.driver):SA.MODULES[state.part].name;
    find('.md-step').textContent=portrait?num([...codes.keys()].indexOf(state.driver)+1)+' / '+codes.size:camera.view?'F '+camera.view.step:'';
    find('[data-action="detail"] span').textContent=state.index<3?'鱼群':state.index===3?'渡鸦':'摆锤与针';
    redraw();
  }
  function thumbnails(){
    const scene=state.scope==='scene',car=state.scope==='car';
    const portrait=state.scope==='driver';
    const items=scene?fields:car?roles:portrait?[...codes.keys()].filter(k=>category(k)===state.pool):parts;
    reel.replaceChildren();
    for(const [i,key] of items.entries()){
      const b=document.createElement('button');
      b.type='button';b.dataset.key=scene?'index':car?'role':portrait?'driver':'part';b.dataset.choice=scene?i:key;
      const label=scene?sceneNames[i]:car?roleNames[i]:portrait?driverName(key):SA.MODULES[key].name;
      b.title=label;b.setAttribute('aria-label',label);
      if(scene||car){
        const image=new Image();image.alt='';image.src=url('thumb/'+key+'.png');b.append(image);
      }else if(portrait){
        if(!images.has(key))images.set(key,SA.Coal.draw(pilots.get(key)||codes.get(key),{size:'bust',h:112,cy:66}));
        b.append(images.get(key));
      }else b.append(SA.SPR.moduleCanvas(key,1,key==='cannon'?2:1));
      const tag=document.createElement('span');
      tag.textContent=scene?num(i+1):label;b.append(tag);reel.append(b);
    }
    if(portrait||state.scope==='part')requestAnimationFrame(reveal);
  }
  function reveal(){
    const selected=reel.querySelector('[data-choice="'+(state.scope==='part'?state.part:state.driver)+'"]');
    if(selected)reel.scrollLeft+=selected.getBoundingClientRect().x-reel.getBoundingClientRect().x-(reel.clientWidth-selected.clientWidth)/2;
  }
  reel.onwheel=e=>{
    if(reel.scrollWidth>reel.clientWidth&&Math.abs(e.deltaY)>Math.abs(e.deltaX)){
      reel.scrollLeft+=e.deltaY;e.preventDefault();
    }
  };

  async function load(keepModel=false){
    task?.abort();const next=task=new AbortController();
    loading=true;delete root.dataset.ready;find('.md-load').hidden=false;trip.hidden=true;
    try{
      if(!keepModel){
        motion=null;
        await camera.load(state.index,next.signal,inKit()?'kit':state.scope==='driver');
      }
      if(next.signal.aborted)return;
      if(moving()&&!motion){
        const {openMotion}=await import('./motion.mjs');
        if(next.signal.aborted)return;
        const sample=await openMotion(camera,next.signal);
        if(next.signal.aborted)return;
        motion=sample;
        step=lastTime=0;playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
        if(motion.corners[corner-1])step=motion.corners[corner-1][0]-60;
        corner=0;
        range.max=motion.end;
        const marks=find('.md-stops'),ticks=find('.md-distance div');
        marks.replaceChildren();ticks.replaceChildren();delete trip.dataset.stop;
        motion.marks.forEach((frame,i)=>{
          const b=document.createElement('button');b.type='button';
          b.dataset.mark=frame;b.textContent=motion.labels[i]+' '+timeLabel(frame).slice(0,4);
          b.title='F '+frame+' · '+timeLabel(frame);
          marks.append(b);
          const tick=document.createElement('i');
          tick.style.left=frame*100/motion.end+'%';
          ticks.append(tick);
        });
        // 铜色区间标在开发侧进度条下方。点击先停在动作前一秒，逐步和拖动走同一条实录。
        for(const [begin,end] of motion.corners){
          const strip=document.createElement('button');
          strip.type='button';strip.dataset.mark=begin-60;
          strip.title=timeLabel(begin)+' – '+timeLabel(end);
          strip.setAttribute('aria-label',strip.title);
          strip.style.left=begin*100/motion.end+'%';
          strip.style.width=(end-begin)*100/motion.end+'%';
          ticks.append(strip);
        }
      }
      camera.focus(state);loading=false;
      find('.md-load').hidden=true;update();
    }catch(error){
      if(!next.signal.aborted){find('.md-load').textContent=error.message;throw error;}
    }
  }
  const locate=x=>{state.divider=Math.min(1,Math.max(0,x));update();};
  divider.onpointerdown=e=>{
    divider.setPointerCapture(e.pointerId);
    divider.onpointermove=event=>{
      const box=canvas.getBoundingClientRect();locate((event.clientX-box.left)/box.width);
    };
  };
  divider.onlostpointercapture=()=>{divider.onpointermove=null;};
  knob.onkeydown=e=>{
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){locate(state.divider+(e.key==='ArrowRight'?.015:-.015));e.preventDefault();}
    if(e.key==='Home'||e.key==='End'){locate(e.key==='Home'?0:1);e.preventDefault();}
  };
  gestures(canvas,camera,state,redraw);
  // 内嵌窗口、移动端及部分浏览器不授予原生全屏时，只铺满当前后台视口。
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape')root.classList.remove('md-wide');
  },{signal});
  root.onclick=async e=>{
    const b=e.target.closest('button');
    if(!b||b===knob)return;
    const {key,choice,action}=b.dataset;
    if(b.dataset.mark){pauseAt(+b.dataset.mark);return;}
    if(action==='play'){
      if(step===motion.end)step=0;
      playing=!playing;lastTime=0;redraw();return;
    }
    if(action==='prev'||action==='next'){pauseAt(step+(action==='prev'?-1:1));return;}
    if(action==='overhead'){
      state.overhead=!state.overhead;camera.home(state);update();return;
    }
    if(action==='expand'){
      if(document.fullscreenElement===root)await document.exitFullscreen();
      else if(root.classList.contains('md-wide'))root.classList.remove('md-wide');
      else if(!document.fullscreenEnabled)root.classList.add('md-wide');
      else try{await root.requestFullscreen();}catch{root.classList.add('md-wide');}
      return;
    }
    if(key){
      const previous=state.scope,wasKit=inKit();
      state[key]=typeof state[key]==='number'?Number(choice):choice;
      if(key==='index'){
        state.overhead=false;
        if(!routes[state.index]&&state.frame==='route')state.frame='battle';
        update();await load();return;
      }
      if(key==='scope'){
        if(previous!==choice){
          state.rows=null;
          if(choice==='car'||choice==='part'){
            state.fixed=true;state.stable=state.crisp=false;
          }
        }
        if(state.frame==='route'){state.frame='battle';state.overhead=false;playing=false;}
        // 两位实车车手与各自的座舱双向定位，其他人物不替换试驾队伍。
        if(previous==='driver'&&cast.drivers[state.seat]===state.driver){
          if(choice==='part')state.part='helmet';
          if(choice==='car')state.role=state.seat;
        }
        if(state.scope==='driver'){
          if(previous==='part'&&state.part==='helmet'||previous==='car'&&state.role!=='both'){
            // 从整车点进车手时同步座位，继续拆看部件才会命中同一辆车的驾驶舱。
            if(previous==='car')state.seat=state.role;
            state.driver=cast.drivers[state.seat];
            state.pool=category(state.driver);
          }
          if(previous!=='driver'){state.model=4;state.leftModel=0;state.leftStyle=2;}
        }
        if(state.scope!=='scene'){
          if(state.model<0)state.model=4;
          if(state.leftModel<0)state.leftModel=0;
        }
        thumbnails();
      }
      if(key==='part')reveal();
      // 新器件没有旧版网格。进入独立库时从旧车稿切回精雕，纸片和浮雕选择保留。
      if(inKit()){
        if(state.model===1)state.model=3;
        if(state.leftModel===1)state.leftModel=3;
      }
      if(wasKit!==inKit()||(previous==='driver')!==(state.scope==='driver')){update();await load();return;}
      if(key==='pool'){
        state.driver=[...codes.keys()].find(k=>category(k)===choice);thumbnails();
      }
      if(key==='driver'){
        if(category(choice)!==state.pool){state.pool=category(choice);thumbnails();}
        reveal();
      }
      if(key==='driver'||key==='pool'){
        if(state.driver===cast.drivers.player)state.seat='player';
        if(state.driver===cast.drivers.wingman)state.seat='wingman';
      }
      if(key==='frame'){
        state.shell=choice==='full';state.overhead=false;lastTime=0;
        // 三张深海静稿进入同一条单岔路线，行进模式的卷片只列可沿途取景的场地。
        if(choice==='route'&&!routes[state.index]){state.index=1;update();await load();return;}
        if(choice==='route'&&!motion){update();await load(!loading&&!!camera.model);return;}
        if(choice!=='route')playing=false;
      }
      if(['scope','frame','role','part','driver','pool','seat'].includes(key)&&camera.model&&!loading)camera.focus(state);
    }else if(action==='auto')state.rows=null;
    else if(action==='pin'){
      state.pin=!state.pin;state.fixed=true;state.stable=state.crisp=false;
      if(state.pin)camera.home(state);
    }
    else if(['stable','crisp','fixed'].includes(action)){
      // 画笔互斥。切入固定侧视时回正，仍可手动旋转看原模型。
      state[action]=action==='fixed'&&state.pin&&moving()&&state.index===4||!state[action];
      state.pin=false;
      for(const k of ['stable','crisp','fixed'])if(action!==k)state[k]=false;
      if(state.fixed&&!loading&&camera.model&&state.scope!=='scene')camera.home(state);
    }
    else if(action==='split'){
      if(!state.split){
        state.leftFixed=state.fixed&&(state.pin||state.scope==='car'||state.scope==='part');
        state.leftCrisp=state.fixed&&!state.leftFixed;
      }
      if(!state.split && state.leftModel===state.model && state.leftStyle===state.style && !state.fixed && !(canStabilize(state)&&(state.stable||state.crisp)))state.leftStyle=state.style===1?2:1;
      state.split=!state.split;
    }else if(action==='orbit'||action==='pan')state.pan=action==='pan';
    else if(['far','mid','glass','shell','deck','detail','hd'].includes(action))state[action]=!state[action];
    else if(camera.model){
      if(action==='reset')camera.home(state);
      if(action==='front'||action==='back')camera.face(state,action==='back');
      if(action==='minus'||action==='plus')camera.magnify(action==='plus'?1.25:.8);
    }
    update();
  };
  thumbnails();update();await load();
}
