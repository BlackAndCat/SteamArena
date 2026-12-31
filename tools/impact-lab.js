// 同一个时钟驱动原画和所有候选，拖动或循环回起点时恢复同一批原画粒子。
(() => {
  'use strict';
  const { round, sin, max, min } = Math;
  const width = 432, height = 234, floor = 198, unit = SA.K.CELL;
  const params = new URLSearchParams(location.search);
  const ten = params.get('revision') === '3';
  const single = params.get('revision') === '4';
  if (ten||single) document.querySelector('[data-scene="soldier"]').hidden=true;
  const tabs = [...document.querySelectorAll('nav [data-scene]:not([hidden])')], rack = document.querySelector('section');
  const play = document.querySelector('#play'), slow = document.querySelector('#slow'), cursor = document.querySelector('input');
  const pauseIcon = play.firstChild.firstChild.getAttribute('d');
  const cases = tabs.map(b => b.dataset.scene);
  // 前两轮链接与小兵画笔不变。第三轮只比较三种火焰场景。
  const fireArt = ten ? SA.PixelFire : params.get('revision') === '2' ? SA.ImpactFire : SA.ImpactSamples;
  let mode = cases.includes(params.get('scene')) ? params.get('scene') : cases[0];
  let time = 0, last = 0, rate = 1, running = true, seed, prior = -1, focus = null;

  // 按模块实物的行列和画布原点取景。背景与试验车辆只生成一次。
  function canvas() {
    const c = document.createElement('canvas');
    c.width = width; c.height = height;
    return c;
  }
  const road = canvas(), bg = road.getContext('2d');
  function rect(x,y,w,h,c) { bg.fillStyle=c; bg.fillRect(round(x),round(y),w,h); }
  function yard() {
    const sky = bg.createLinearGradient(0,0,0,floor);
    sky.addColorStop(0,'#242536');sky.addColorStop(.55,'#76605c');sky.addColorStop(1,'#d78656');
    rect(0,0,width,height,sky);
    for (let i=0;i<22;i++) {
      const x=i*22, y=79+25*sin(i*5);
      rect(x,y,24,148,'#4c4146');
      rect(x+4,y-28,6,35,'#51454b');
      rect(x+3,y-27,8,2,'#38313b');
      for(let k=0;k<5;k++)rect(x+2+k*4,y+5,2,7,k%3?'#9e7159':'#332e37');
    }
    for(let i=0;i<10;i++) {
      const x=i*48-16;
      rect(x,117,47,90,'#302b34');rect(x,113,42,4,'#1d1d26');
      for(let j=0;j<6;j++) {
        rect(x+2+j*7,125,5,36,'#201e26');
        for(let k=0;k<4;k++)rect(x+3+j*7,127+k*8,3,6,(i+j*k)%5?'#794c3e':'#d99654');
      }
      rect(x,169,49,25,'#211e25');
      rect(x,178,49,3,'#474049');
    }
    // 悬梁、桁架和斜拉索围出试射口。着地点直接落在轨面上。
    for (let i=0;i<width;i++) {
      rect(i,12+absTriangle(i,28),3,3,'#171720');
      rect(i,30+19*sin(i*.018)**2,1,2,'#211e29');
    }
    for(const y of [6,39,186,207,226]) {
      rect(0,y,width,8,'#17151d');rect(0,y,width,2,'#514551');
      for(let i=0;i<width;i+=13)rect(i,y+3,2,2,'#715449');
    }
    for(const x of [40,360]) {
      rect(x,28,2,36,'#26212a');rect(x-8,62,18,5,'#17171f');
      rect(x-6,67,14,4,'#ffc672');rect(x-4,68,10,4,'#fff3b2');
      const glow=bg.createRadialGradient(x,70,1,x,70,50);
      glow.addColorStop(0,'#ffba5366');glow.addColorStop(1,'#fb972800');
      rect(x-50,20,100,100,glow);
    }
    rect(0,floor,width,38,'#211c23');rect(0,floor,width,2,'#a48a76');rect(0,floor+3,width,4,'#574950');
    for(let i=0;i<width;i+=27) {
      rect(i,floor,2,9,'#17171e');rect(i+1,floor+9,26,2,'#090e18');
      rect(i+6,floor+15,4,4,'#120f14');rect(i+6,floor+15,3,1,'#735d51');
    }
  }
  function absTriangle(x,p) { return Math.abs((x%(2*p))-p); }
  yard();
  function rig(parts,key) {
    const vehicle=SA.V.fromCells('',parts.map(row=>[0,...row,4]));
    return SA.SPR.renderVehicle(vehicle,{key,t:0,heat:.36,water:.9});
  }
  const frame=[[10,4,'track'],[10,6,'track'],[10,8,'track'],[8,4,'water'],[8,6,'boiler'],[6,6,'cockpit']];
  const sprayer=rig([...frame,[8,8,'helmet'],[9,8,'flamer']],'spray');
  const gun=rig([...frame,[8,8,'cannon']],'shell');
  const target=rig([...frame,[8,8,'armor_heavy']],'plate');
  const open=rig(frame,'broken');
  function stamp(g,c,x,dir) {
    g.save();g.translate(x,floor);g.scale(dir,1);
    g.drawImage(c,-(c.originX||0)-SA.SPR.PADX-8*unit,-(c.originY||0)-SA.K.ROWS*unit);
    g.restore();
  }
  // 十稿总览不占用原画的位置。放大后仍能点底片换稿，双框键并排查看同帧原画。
  const compare=document.querySelector('#compare'), detail=document.querySelector('aside');
  let pair=false;
  function show(take) {
    focus=take;
    if(!ten) {
      rack.classList.toggle('solo',focus!=null);
      [...rack.children].forEach((elem,k)=>elem.hidden=focus!=null&&focus!==k);
    } else {
      const zoom=focus!=null;
      document.querySelector('main').classList.toggle('zoom',zoom);
      detail.hidden=compare.hidden=!zoom;
      detail.classList.toggle('pair',pair);
      detail.firstElementChild.hidden=!pair;
      compare.setAttribute('aria-pressed',pair);
      [...rack.children].forEach(b=>b.setAttribute('aria-pressed',+b.dataset.take===focus));
      const url=new URL(location.href);
      url.searchParams.set('scene',mode);
      if(zoom) url.searchParams.set('take',focus);
      else url.searchParams.delete('take');
      history.replaceState(null,'',url);
    }
    draw(time);
  }
  if(single) rack.classList.add('solo');
  const contexts = Array.from({length:single?1:ten?11:3},(_,i)=>{
    const cv=canvas();
    if(!ten||i) {
      const b=document.createElement('button');
      b.dataset.take=i;
      b.append(cv);rack.append(b);
      b.onclick=single?()=>pause(running):()=>show(focus===i?null:i);
    }
    const g=cv.getContext('2d');g.imageSmoothingEnabled=false;
    return g;
  });
  if(ten) {
    document.querySelector('main').classList.add('takes');
    for(let i=0;i<2;i++) {
      const b=document.createElement('button');
      b.append(canvas());b.onclick=()=>show(null);detail.append(b);
    }
    compare.onclick=()=>{pair=!pair;show(focus);};
    document.addEventListener('keydown',e=>{
      if(e.target===cursor||e.metaKey||e.ctrlKey||e.altKey) return;
      if(e.key==='Escape'&&focus) {
        show(null);
      } else if(e.key==='ArrowRight'||e.key==='ArrowLeft') {
        e.preventDefault();
        const next=e.key==='ArrowRight'?(focus||0)%10+1:((focus||1)+8)%10+1;
        show(next);
        rack.children[next-1].focus({preventScroll:true});
      }
    });
  }
  const base=SA.BattleView.create({constants:{P:SA.PAL,K:SA.K,T:SA.K.BATTLE,M:SA.MODULES,C:unit},groundAt:()=>floor,
    clamp:(x,a,b)=>min(b,max(a,x)), sampleRange:(a,b)=>a+(b-a)*((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)});
  function draw(at) {
    const fire=mode==='flame', spider=mode==='spider', soldier=mode==='soldier';
    const t=at-(fire ? .26 : .74), ox=82, x=spider?211:soldier?215:240;
    const y=floor-(fire?59:spider?10:soldier?25:69);
    const kind=spider?'flank_spider':'soldier';
    const jet={ox,oy:y,range:SA.MODULES.flamer.range,cone:SA.MODULES.flamer.cone,a:0};
    if (t>=0 && (prior<0 || prior>t)) {
      seed=140;
      if (!fire) base.reset(spider||soldier?{kind,action:'death',cause:spider?'detonate':'bullet',x,y:floor,id:4,
        dir:spider?1:-1,hitDir:1,sizeScale:1,zoom:spider?1.45:1.5}:null,x,y);
    }
    prior=t;
    contexts.forEach((g,i)=>{
      g.drawImage(road,0,0);
      const kick=t>=0?round(5*Math.exp(-t*14)*sin(t*52)):0;
      if (!spider) stamp(g,fire?sprayer:gun,34,1);
      // 破口是同一轮演示输入。各稿均在相同触点拆掉同一块外甲，不改蓝图和规则。
      const broken=mode==='shell' && t>.09;
      if (!soldier) stamp(g,broken?open:target,288+kick,-1);
      if (broken && t<.58) {
        g.save();g.translate(round(264-t*86),round(min(floor-12,y-155*t+460*t*t)));
        g.rotate(-t*9);g.globalAlpha=min(1,(.58-t)*6);
        g.drawImage(target,(target.originX||0)+SA.SPR.PADX+8*unit,(target.originY||0)+8*unit,48,48,-19,-12,38,24);
        g.restore();
      }
      if (t<0) {
        if (spider||soldier) {
          const art=SA.MobArt.mob(kind,Math.floor(at*12));
          const dx=spider?x+min(0,t+.32)*136:x-t*30;
          g.save();g.translate(round(dx),floor);g.scale(spider?-1.45:1.5,spider?1.45:1.5);
          g.drawImage(art.c,-art.ax,-art.ay);g.restore();
          if(spider&&t>-.32){g.fillStyle='#ff5120';g.fillRect(x-2,floor-29,5,4);}
        }
        if (!fire&&!spider&&t>-.24) {
          const u=(t+.24)/.24, px=round(108+(x-108)*u), py=round(floor-69+(y-floor+69)*u);
          g.fillStyle='#ff9737';g.fillRect(px-19,py-1,20,3);
          g.fillStyle='#fff2b9';g.fillRect(px-5,py-2,8,5);
        }
        return;
      }
      if(i===0) {
        if(fire) {
          const near=max(0,(t-1.32)/.22*(x-ox)), far=min(1,t/.22)*(x-ox);
          SA.FireView.jet(g,jet,near,far,t);
          // 固定靶的甲面在 0.22 秒接火，最后一发在 1.54 秒抵达。
          if(t>=.22&&t<2.16) {
            g.save();g.beginPath();g.rect(0,0,width,floor);g.clip();
            SA.FireView.coat(g,x,y,1,t-.22,min(.62,2.16-t));
            g.restore();
          }
        } else base.paint(g,t);
      } else if(fire) fireArt.flame(g,i,t,ox,y,x,floor-96,floor);
      else if(soldier) SA.ImpactSamples.fragments(g,kind,i,t,x,y,floor);
      else fireArt.blast(g,spider,i,t,x,y,floor);
    });
    if(ten&&focus) {
      if(pair) detail.firstElementChild.firstChild.getContext('2d').drawImage(contexts[0].canvas,0,0);
      detail.lastElementChild.firstChild.getContext('2d').drawImage(contexts[focus].canvas,0,0);
    }
    cursor.value=round(at*60);
  }
  // 播放速度只影响取样时间，切换场景和回放都从同一帧开始。
  function seek(t) { time=t; draw(t); }
  // 单幅复听只由手势启动一次，画面跟随声卡时钟。中途拖帧、换场或退到后台立即停声。
  // 固定靶的喷射短于两段素材的第一段循环，按 js/audio.js 的原帧号交叉接回收阀尾音。
  const listen=document.querySelector('#listen');
  let audio, samples, audition;
  function stopSound() {
    if(!audition) return;
    for(const v of audition.voices) v.stop();
    audition=null;listen.setAttribute('aria-pressed',false);
  }
  listen.onclick=async()=>{
    if(audition) { stopSound(); return; }
    const run=audition={voices:[]};
    listen.setAttribute('aria-pressed',true);
    try {
      audio??=new AudioContext();
      await audio.resume();
      samples??=Promise.all(['jet-fire','jet-fire-hit'].map(async name=>{
        const r=await fetch('../audio/'+name+'-0.wav');
        return audio.decodeAudioData(await r.arrayBuffer());
      }));
      const clips=await samples;
      if(audition!==run) return;
      slow.setAttribute('aria-pressed',false);rate=1;pause(false);seek(0);
      run.start=audio.currentTime;
      clips.forEach((buffer,i)=>{
        const start=run.start+(i ? .48 : .26), end=start+1.32;
        for(const tail of [false,true]) {
          const src=audio.createBufferSource(), out=audio.createGain();
          src.buffer=buffer;src.connect(out).connect(audio.destination);
          out.gain.value=tail?0:.45;
          out.gain.setValueAtTime(out.gain.value,end-.016);
          out.gain.linearRampToValueAtTime(tail ? .45 : 0,end);
          src.start(tail?end-.016:start,tail?(i?63179:64000)/32000:0);
          if(!tail) src.stop(end);
          run.voices.push(src);
        }
      });
    } catch(err) {
      samples=null;
      if(audition===run) stopSound();
      console.error(err);
    }
  };
  document.addEventListener('visibilitychange',()=>{if(document.hidden) stopSound();});
  function pause(value) {
    if(value) stopSound();
    running=!value;
    play.firstChild.firstChild.setAttribute('d',running?pauseIcon:'M5 3L21 12L5 21Z');
  }
  function select(name) {
    stopSound();
    mode=name;prior=-1;
    listen.hidden=!single||mode!=='flame';
    tabs.forEach(b=>b.setAttribute('aria-pressed',b.dataset.scene===mode));
    if(ten) {
      // 直链和换场均保留所选稿号，旧版继续从第一帧起播。
      time=name==='flame' ? .76 : .84;
      show(focus);
    } else seek(0);
  }
  tabs.forEach(b=>b.onclick=()=>{select(b.dataset.scene);pause(false);});
  play.onclick=()=>pause(running);
  slow.onclick=()=>{stopSound();rate=rate === 1 ? .25 : 1;slow.setAttribute('aria-pressed',rate<1);};
  document.querySelector('#reset').onclick=()=>{stopSound();seek(0);pause(false);};
  cursor.oninput=()=>{pause(true);seek(+cursor.value/60);};
  function frameTick(now) {
    if(audition?.start!=null) {
      const elapsed=audio.currentTime-audition.start;
      seek(elapsed%3);
      if(elapsed>=3) stopSound();
    } else if(last&&running)seek((time+min(.08,(now-last)/1000)*rate)%3);
    last=now;requestAnimationFrame(frameTick);
  }
  const take=Number(params.get('take'));
  if(ten&&Number.isInteger(take)&&take>=1&&take<=10) focus=take;
  select(mode);
  requestAnimationFrame(frameTick);
})();
