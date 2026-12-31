// 独立试射台。三行共用真实模块、耳轴、时钟和弹着点，不启动规则、音频或存档。
(() => {
  'use strict';
  const {round, floor, sin, cos, sqrt, max, min, PI}=Math;
  const W=616,H=174,ground=148, clamp=u=>min(1,max(0,u));
  const ids=['cannon_s','cannon_m','cannon','cannon_heavy','side_cannon','knight_cannon',
    'mg_heavy','scatter_gun','siege_cannon','mortar_s','mortar','cannon_giant'];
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
  // 二号的窄亮根固定在移动炮口，六号的烟脱离后留在原世界坐标。甲沿轴线伸展，乙从制退器两侧排气。
  function exhaust(g,t,back,take) {
    if(t>.86)return;
    const {a,id,ox,oy,flare}=gun;
    const side=take===2, scale=sqrt(flare/40), cool=t/(.082+.058*scale);
    const s=sin(a),c=cos(a);
    const mx=ox-back*(id==='siege_cannon'?1:c),my=oy+back*(id==='siege_cannon'?0:s);
    for(let i=0;i<(side?8:5);i++) {
      const u=clamp((t-i%3*.016)/(.48+i%4*.1));
      if(u<=0||u>=1)continue;
      const flow=1-(1-u)**3, dir=i%2?1:-1;
      const dx=scale*(side?7+flow*(16-i*5):flow*(27+i*13));
      const dy=scale*dir*flow*(side?25+i*4:4+i*3);
      g.save();g.globalAlpha=(side ? .91 : .73)*sin(PI*sqrt(u));
      SA.FireView.smoke(g,ox+dx*c+dy*s,oy+dy*c-dx*s-42*u*u,(4+flow*(10+i%3*3))*scale,u);
      g.restore();
    }
    // 余火随喷气减速，暗点在烟中上浮。两侧的余火错开一拍，不能跟着复进的管口往回滑。
    for(let i=0;i<12;i++) {
      const u=t/(.21+.085*scale+.09*cos(i*7));
      if(u>=1)continue;
      const dir=i%2?1:-1, f=scale*(1-(1-u)**3);
      const dx=f*(side?22+36*sin(i*8):51+42*sin(i*7)), dy=f*dir*(side?46+14*sin(i*12):7+i*2);
      const px=ox+c*dx+s*dy, py=oy-s*dx+c*dy-22*u*u;
      g.globalAlpha=clamp(2*(1-u));
      box(g,px,py,1+2*(1-u),2,u<.28?'#fff7ac':u<.63?'#ff9f32':'#df5625');
    }
    g.globalAlpha=1;
    if(cool>=1)return;
    const k=1-cool;
    g.save();g.translate(round(mx),round(my));g.rotate(-a);
    const reach=scale*(side?46:85)*k**.63;
    // 甲纵向拉成细长亮束，乙把火锋压短。巨炮的气柱粗，保留口沿和弹头之间的间隙。
    g.save();
    g.scale(1,(side ? .66 : .8)*scale);
    SA.FireView.jet(g,{ox:0,oy:0,cone:side?10:6,a:0},0,reach,t);
    g.restore();
    if(side)for(const d of [-1,1]) {
      // 制退器泄流先横喷，尖端向后卷起。压暗最外层，断开的亮瓣仍可读出泄压方向。
      const span=scale*(d===-1?44:36)*k**.55;
      for(let i=0;i<span;i+=2) {
        const f=i/span, r=scale*(3+10*f)*(1-f**5);
        const x=2-span*(.12*f+.32*f*f)+2*sin(i*.54+t*41);
        box(g,x-r,d*i-1,2*r+1,4,'#bb391d');
        box(g,x-r*.8,d*i-1,r*1.55,4,'#ff7820');
        if(f<.84)box(g,x-r*.52,d*i-1,r*1.1,4,f<.42?'#fff6b8':'#ffd552');
        if(f>.39&&f<.88)box(g,x+r+3,d*i,r*.33,2,'#f9a742');
      }
    }
    // 先白后橙。射线均沿炮管发散，留出炮口下缘和滑轨。
    for(let j=-3;j<=3;j++){
      const len=reach*(j===0?1.33:.56+.38*cos(j*9+1));
      for(let x=0;x<len;x+=2) {
        const f=x/len, y=j*f*(side?10:6)*scale;
        box(g,x,y-1,2,f<.62?3:1,f<.44?'#fff9c9':f<.8?'#ffcf60':'#fd792a');
      }
    }
    g.restore();
  }
  // 甲固定弹心，只改变辉迹。乙把视觉进度轻推再回收，终点附近收紧，首尾和总时长一致。
  function progress(u,take) {
    if(take!==2)return u;
    return u+u*(1-u)*(.50*Math.exp(-17*u)+.045-.38*Math.exp(-17*(1-u)));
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
    if(take) {
      // 最后几十像素只拉长高光，不能把闪光提前画到靶上。弧线拖尾逐段取历史位置。
      const distance=(1-u)*duration*vx;
      const boost=clamp(1-8*u)+clamp(1-distance/86)**2;
      const span=(16+boost*(take===1?94:73))/Math.hypot(vx,vertical)/duration;
      for(let i=0;i<48;i++) {
        const f=i/48;
        if(f*span>u)break;
        const q=position(u-f*span,take),r=(1-f)*(1.4+boost*2);
        g.globalAlpha=(1-f)*(.48+.52*boost);
        box(g,q.x-1,q.y-r,3,1+2*r,f<.45?'#fff1a5':'#ff802a');
      }
      g.globalAlpha=1;
    }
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
