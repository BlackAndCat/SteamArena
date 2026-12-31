// 独立试射台。三行共用真实模块、耳轴、时钟和弹着点，不启动规则、音频或存档。
(() => {
  'use strict';
  const {round, floor, sin, cos, max, min, PI}=Math;
  const W=616,H=174,ground=148, clamp=u=>min(1,max(0,u));
  const ids=SA.FireView.cannons;
  const url=new URL(location.href), rack=document.querySelector('section'), nav=document.querySelector('nav');
  const play=document.querySelector('#play'), slow=document.querySelector('#slow'), cursor=document.querySelector('input');
  const pausePath=play.querySelector('path').getAttribute('d');
  let seed, gun, last=0, time=0, prior=-1, running=true, rate=1, solo=null;
  const art=SA.BattleView.create({constants:{P:SA.PAL,K:SA.K,T:SA.K.BATTLE,M:SA.MODULES,C:SA.K.CELL},
    groundAt:()=>ground,clamp:(v,a,b)=>min(b,max(a,v)),
    sampleRange:(a,b)=>a+(b-a)*((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296)});
  function canvas(w,h) {
    const c=document.createElement('canvas');c.width=w;c.height=h;
    const g=c.getContext('2d');g.imageSmoothingEnabled=false;return g;
  }
  function box(g,x,y,w,h,c) {g.fillStyle=c;g.fillRect(round(x),round(y),round(w),round(h));}
  const tracks=[0,2,4].map(x=>[0,10,5+x,'track',4]);
  const target=SA.SPR.renderVehicle(SA.V.fromCells('',[...tracks,[0,8,5,'water',4],[0,8,7,'boiler',4],
    [0,6,7,'cockpit',4],[0,8,9,'armor_heavy',4],[0,6,9,'armor_heavy',4]]),{key:'plate',t:0,heat:.4,water:.8});
  // 轨面、桥塔和远窗为弹速提供静止参照。高抛镜头只跟标准弧线，三行绝不单独追弹。
  const yard=canvas(2000,720);
  function scenery() {
    const g=yard;
    g.translate(0,540);
    const sky=g.createLinearGradient(0,-440,0,145);
    sky.addColorStop(0,'#101827');sky.addColorStop(.7,'#33374a');sky.addColorStop(1,'#946552');
    box(g,0,-540,2000,720,sky);
    for(let i=0;i<260;i++) box(g,(i*127)%2000,-470+(i*43)%468,1+i%2,1,'#b6a784');
    for(let i=0;i<70;i++){
      const x=i*30, y=82+sin(i*18)*23;
      box(g,x,y,32,90,'#383243');box(g,x+8,y-17,5,24,'#383243');
      box(g,x+7,y-18,7,2,'#262634');
      for(let j=0;j<4;j++)box(g,x+4+j*6,y+5,3,6,j===i%4?'#cb8355':'#211f2f');
    }
    for(let i=0;i<32;i++){
      const x=i*64;
      box(g,x,119,64,41,'#242231');box(g,x,117,63,3,'#171722');
      for(let j=0;j<7;j++)box(g,x+4+j*9,126,5,12,(i+j)%4?'#191927':'#85513b');
      if(i%4===1) {
        box(g,x,-71,10,220,'#222131');box(g,x+3,-71,2,220,'#4a4347');
        box(g,x-8,-63,26,4,'#151828');box(g,x+3,-76,4,4,'#f18852');
      }
    }
    for(let x=0;x<2000;x++){
      box(g,x,-26+27*sin(x*.01227-.78)**2,1,2,'#161925');
      box(g,x,6+Math.abs(x%36-18),1,3,'#181822');
    }
    for(const y of [4,24,ground,ground+14]) {
      box(g,0,y,2000,7,'#161620');box(g,0,y,2000,2,'#695451');
      for(let i=0;i<2000;i+=17)box(g,i,y+3,2,2,'#806153');
    }
    for(let x=84;x<2000;x+=196) {
      box(g,x,27,2,9,'#161725');box(g,x-6,35,14,3,'#181520');box(g,x-4,38,10,2,'#ffd68e');
    }
  }
  scenery();
  // 从实物炮口高度求同高落点。直射先定靶距，高抛取合法低端角，再按真实速度和重力求全程。
  function select(id) {
    const m=SA.MODULES[id], high=m.arc==='high', gravity=m.g*SA.K.GRAVITY;
    const range=m.pellets?min(220,m.range||390):390;
    const a=high?m.elev[0]*PI/180:Math.asin(range*gravity/m.v**2)/2;
    const vx=m.v*cos(a), vy=-m.v*sin(a), duration=-2*vy/gravity;
    const base=ground-48, h=SA.fp(id).h*24;
    const x=116-m.piv[0]-round(SA.barrelLength(m,a)*cos(a)),y=base-h;
    const ox=x+m.piv[0]+SA.barrelLength(m,a)*cos(a),oy=y+m.piv[1]-SA.barrelLength(m,a)*sin(a);
    gun={id,m,x,y,a,ox,oy,vx,vy,gravity,duration,hit:ox+duration*vx};
    prior=-1;time=0;last=0;
    cursor.max=Math.ceil((duration+1.52)*60);
    for(const b of nav.children)b.setAttribute('aria-pressed',b.dataset.gun===id);
    url.searchParams.set('gun',id);history.replaceState(null,'',url);
    draw();
  }
  // 每次回放都用正式动画器从击发那一拍推进。轮床和管束继续走自己的退回、止挡和复进节拍。
  function action(t) {
    const {id,m,ox,oy,a}=gun;
    if(t<0)return;
    if(prior<0||prior>t) {
      seed=140;gun.flare=art.launch(id,ox,oy,-a);
      gun.anim=SA.Dyn.animator();gun.anim.gun(id,m);gun.tick=0;
    }
    while(gun.tick<floor(t*60+1e-8)){gun.anim.step(1/60);gun.tick++}
  }
  function barrel(g,t) {
    const {id,m,a,x,y,anim}=gun;
    const phase=t<0||t>=1.32?0:.48+t/3;
    const recoil=t<0?0:anim.recoilOf(id),motion={k:art.stroke(id,recoil)};
    const workPhase=m.pellets||m.chargeTime?phase:0;
    const back=SA.SPR.barrelBack({id,workPhase},recoil,motion);
    for(const col of [-20,28,76])SA.SPR.drawModule(g,'track',col,ground-48,{mt:4});
    SA.SPR.drawModule(g,'boiler',x-48,ground-96,{mt:4,heat:.32});
    if(m.layer==='side')SA.SPR.drawModule(g,'armor',x,ground-96,{mt:4});
    SA.SPR.drawModule(g,id,x,y,{a:a*180/PI,mt:5,recoil,workPhase,motion});
    return back;
  }
  // 侧视靶架不移动车身，破城炮沿车梁后坐，其他炮沿轴向后坐。
  function exhaust(g,t,back,take) {
    const {a,id,ox,oy}=gun;
    const mx=ox-back*(id==='siege_cannon'?1:cos(a)),my=oy+back*(id==='siege_cannon'?0:sin(a));
    SA.FireView.exhaust(g,gun,t,mx,my,-a,take===2);
  }
  // 甲固定弹心，只改变辉迹。乙把视觉进度轻推再回收，终点附近收紧，首尾和总时长一致。
  function progress(u,take) {
    return take===2?SA.FireView.progress(u):u;
  }
  function position(u,take) {
    const t=gun.duration*progress(clamp(u),take);
    return {x:gun.ox+gun.vx*t,y:gun.oy+(gun.vy+.5*gun.gravity*t)*t};
  }
  function projectile(g,u,take) {
    const {id,ox,oy,duration,vx,vy,gravity,m}=gun;
    const p=position(u,take), vertical=vy+gravity*duration*progress(u,take);
    const sh={...p,originX:ox,originY:oy,vx,vy:vertical,weaponCell:{id},big:m.proj==='shell'};
    const path=[];
    for(let j=4;j>=0;j--)if(u>=j/(60*duration))path.push(position(u-j/(60*duration),take));
    if(take)SA.FireView.streak(g,sh,vx,gravity,u,duration,(1-u)*duration*vx,take===2);
    // 霰弹共用一次炮架动作，从同一炮口按配置扇角分出其余六发。
    if(m.pellets) {
      const elapsed=duration*progress(u,take);
      for(let j=0;j<m.pellets;j++) {
        const offset=m.fan*(2*j/(m.pellets-1)-1);
        if(!offset)continue;
        const a=gun.a+offset*PI/180, vx=m.v*cos(a), vy=-m.v*sin(a);
        const x=ox+elapsed*vx, y=oy+elapsed*(vy+gravity*elapsed*.5);
        if(y<ground&&x<gun.hit)art.round(g,{...sh,x,y,vx,vy:vy+gravity*elapsed},[]);
      }
    }
    art.round(g,sh,path);
  }
  // 靶面只负责标记到达时刻。小口径留几颗短促的钢花，不能给铁砂补炮弹的火核。
  function impact(g,t) {
    const {hit,oy,m,flare}=gun;
    if(m.proj==='shell') {
      if(t<.53)SA.FireView.blast(g,hit,oy,flare*.52,t/.53);
    } else if(t<.18) {
      for(let i=0;i<8;i++) {
        const a=i*.36-1.2,d=t*(160+i*10);
        box(g,hit-d*cos(a),oy+d*sin(a)+t*t*95,4,2,t<.08?'#ffec9e':'#ed912c');
      }
    }
  }
  const rows=[0,1,2].map(take=>{
    const b=document.createElement('button'),g=canvas(W,H);
    b.dataset.take=take;b.append(g.canvas);rack.append(b);
    b.onclick=()=>{
      solo=solo===take?null:take;
      rack.classList.toggle('solo',solo!==null);
      rows.forEach((ctx,i)=>ctx.canvas.parentElement.hidden=solo!==null&&solo!==i);
    };
    return g;
  });
  function draw() {
    const t=time-.42, {duration,hit}=gun;
    action(t);prior=t;
    const u=clamp(t/duration),p=position(u,0);
    const cx=round(max(0,hit-506)*u),cy=round(min(0,p.y-(gun.id==='cannon_giant'?86:65)));
    rows.forEach((g,take)=>{
      g.save();g.translate(-cx,-cy);
      g.drawImage(yard.canvas,0,-540);
      const back=barrel(g,t);
      g.save();g.translate(round(hit),ground);g.scale(-1,1);
      g.drawImage(target,-(target.originX||0)-SA.SPR.PADX-11*24,-(target.originY||0)-SA.K.ROWS*24);
      g.restore();
      if(t>=0) {
        if(!take)art.paint(g,t);
        else exhaust(g,t,back,take);
        if(u<1)projectile(g,u,take);
        else impact(g,t-duration);
      }
      g.restore();
    });
    cursor.value=round(time*60);
  }
  function run(value) {
    running=value;
    play.querySelector('path').setAttribute('d',value?pausePath:'M5 3L21 12L5 21Z');
  }
  for(const id of ids) {
    const b=document.createElement('button'),g=canvas(90,64),fp=SA.fp(id);
    b.dataset.gun=id;b.append(g.canvas);nav.append(b);
    const s=min(1,58/(24*fp.h),85/(SA.MODULES[id].blen+SA.MODULES[id].piv[0]));
    g.scale(s,s);SA.SPR.drawModule(g,id,5/s,32/s-fp.h*12,{mt:5,a:SA.MODULES[id].rest||0});
    b.onclick=()=>{select(id);run(true)};
  }
  play.onclick=()=>run(!running);
  slow.onclick=()=>{rate=rate===1 ? .25 : 1;slow.setAttribute('aria-pressed',rate<1)};
  document.querySelector('#reset').onclick=()=>{time=0;draw();run(true)};
  cursor.oninput=()=>{run(false);time=+cursor.value/60;draw()};
  function tick(now) {
    if(last&&running){time=(time+min(.08,(now-last)/1000)*rate)%(cursor.max/60);draw()}
    last=now;requestAnimationFrame(tick);
  }
  select(ids.includes(url.searchParams.get('gun'))?url.searchParams.get('gun'):'cannon_heavy');
  requestAnimationFrame(tick);
})();
