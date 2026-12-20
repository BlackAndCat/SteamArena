// 造型与动作的选稿台。读取原版模块作参照，不向模块库、关卡配置或游戏存档写入。
(() => {
  'use strict';
  const F=SA.Foundry, $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
  const letters='ABCDE', key='sa.armory.design.v1';
  const groups=[
    ['siege','蓄压破城炮',3,2,'重炮位','压力升足再开火。看炮尾、承力架和整根炮管的后坐。','cannon_heavy'],
    ['scatter','蒸汽霰弹炮',2,1,'前置炮位','贴近后一次打出一片弹丸。短身宽口，给火力留出扇面。','cannon_m'],
    ['mine','机械布雷器',2,2,'车尾','让追兵压上机械雷。看雷体能否越过车尾，避开履带。','rocket_rack'],
    ['water','高压水炮',2,1,'前置炮位','越过非装甲件，浇熄一座锅炉。装甲能挡水，水束没有推力。','steamjet'],
    ['flywheel','飞轮储能器',2,2,'侧挂','平时存下转动惯量，在起步和急加速时释放。','gyroscope'],
    ['booster','反冲推进器',2,1,'前侧挂','朝前喷汽，借反冲迅速倒车，脱离贴身缠斗。','steamjet'],
    ['smoke','烟幕发生器',1,2,'侧挂','向上排出浓烟，短时遮蔽车身。烟道上方需要留空。','condenser'],
    ['brace','机械支撑脚',1,2,'侧挂','停车后放下撑靴，稳住重炮。切到装车看落点。','piston'],
    ['slope','倾斜附加装甲',2,2,'车头侧挂','让小口径来弹沿斜面弹开。看板面方向和背后的受力支架。','armor_heavy'],
    ['buffer','缓冲撞甲',2,2,'车头侧挂','正面受撞时压缩让位，吸收一部分冲击。复位前难挡第二撞。','bucket']
  ].map(([id,name,w,h,place,desc,old],i)=>({id,name,w:w*24,h:h*24,place,desc,old,no:String(i+1).padStart(2,'0'),variants:F.groups[id],aim:['siege','scatter','water'].includes(id)}));
  const cards=[], dialog=$('#inspect'), review=$('#review');
  let selected={}, mode='paint', mt=1, playing=false, phase=0, last=0, detail, test='single', resume=false;
  try { selected=JSON.parse(localStorage.getItem(key))||{}; } catch { /* 拒绝本地存储时仍可在本页选稿。 */ }
  function canvas(w,h) {
    const cv=document.createElement('canvas');
    cv.width=w; cv.height=h;
    return cv;
  }

  // 先在透明画布上画机械，再走游戏材质处理。热汽、火花和水滴保持原始色阶。
  const ox=24,oy=28;
  function paint(cv,a,n,m,q,angle=0,fx=true) {
    const g=cv.getContext('2d',{willReadFrequently:true}), p=F.pen(g);
    const s={t:q*3,phase:q,mt:m,angle:angle*Math.PI/180}, v=a.variants[n];
    g.clearRect(0,0,cv.width,cv.height);
    g.save(); g.translate(ox,oy); v.draw(p,s); g.restore();
    SA.SPR.decorate(cv,SA.MATS[m],ox,oy,[]);
    if(fx && v.fx) {
      g.save(); g.translate(ox,oy); v.fx(p,s); g.restore();
    }
    return cv;
  }
  function sheet(a) {
    return canvas(ox+a.w+44,oy+a.h+(a.id==='brace'||a.id==='mine'?56:8));
  }
  // 以实物轮廓决定放大倍率。只为运动方向留边，不把透明区域当成实体宽度。
  function frame(a,active=false) {
    const bounds={
      siege:[0,0,86,48],scatter:[0,0,55,24],
      brace:[-13,0,54,96],mine:[-18,0,66,96],smoke:[0,-24,24,72],
      booster:[0,0,78,24],water:[0,-4,74,28],slope:[0,0,70,48],buffer:[0,0,70,48]
    };
    if(active && a.id==='siege') return [-3,-12,102,60];
    if(active && a.id==='scatter') return [0,-21,89,49];
    if(active && a.id==='water') return [0,-13,74,40];
    return (active||a.id==='siege'||a.id==='scatter')?bounds[a.id]||[0,0,a.w,a.h]:[0,0,a.w,a.h];
  }
  // 使用与游戏一致的 48 像素履带，炮位在车头，布雷器在尾部。侧挂件背后能透出车甲。
  function vehicle(cv,img,a,m) {
    const g=cv.getContext('2d'), id=a.id, rear=id==='mine', gun=a.aim;
    g.clearRect(0,0,cv.width,cv.height);
    const mod=(k,x,y,o={})=>SA.SPR.drawModule(g,k,x,y,{mt:m,heat:.6,water:.8,...o});
    const left=20, top=30;
    for(let i=0;i<3;i++) mod('track',left+48*i,top+48,{connL:i>0,connR:i<2,ri:i,rn:3,phase:0});
    const p=F.pen(g);
    p.box(left,top+43,144,5,p.D);
    // 深色侧梁在蓝灰底板上容易与背景混淆，用立筋接通上层承重梁和履带架。
    for(let x=left+6;x<left+144;x+=24) {
      p.box(x,top+49,6,18,p.I);
      p.rivet(x+2,top+55);
    }
    mod('boiler',left+(rear?48:0),top);
    mod('cockpit',left+(rear?96:48),top);
    SA.SPR.cockpitCrew(g,'cockpit',left+(rear?96:48),top,{mt:m,seed:0},null,{pilot:'你'});
    let x=rear?left:left+96, y=top;
    if(id==='siege') {
      // 三格重炮跨出一格，尾闩仍由长梁承托。
      p.box(left+95,top+43,74,5,p.I);
    } else if(gun) {
      mod('plate',x,top+24); mod('plate',x+24,top+24);
    } else if(!rear) {
      mod('armor_heavy',x,top);
      if(id==='brace'||id==='smoke') x+=12;
      if(id==='booster') y+=12;
      if(id==='slope'||id==='buffer') x+=22;
    }
    g.drawImage(img,x-ox,y-oy);
    p.R(1,126,cv.width-2,1,'#76766a');
  }

  // 原寸栏直接裁掉透明外边，不做缩放插值。材质六连排固定在收拢姿态，便于比对。
  function sample(a,n,m) {
    const [x,y,w,h]=frame(a), cv=canvas(w,h);
    cv.getContext('2d').drawImage(paint(sheet(a),a,n,m,0),-ox-x,-oy-y);
    return cv;
  }
  function fit(el,cv,box,cap=7) {
    const [x,y,w,h]=box;
    const scale=Math.max(1,Math.min(cap,Math.floor((el.clientWidth-18)/w),Math.floor((el.clientHeight-12)/h)));
    cv.style.width=cv.width*scale+'px';
    cv.style.height=cv.height*scale+'px';
    cv.style.transform='translate('+Math.round((cv.width/2-x-w/2)*scale)+'px,'+Math.round((cv.height/2-y-h/2)*scale)+'px)';
  }
  function place(el,img,a,active,cap) {
    const [x,y,w,h]=frame(a,active);
    fit(el,img,[x+ox,y+oy,w,h],cap);
  }
  function showCar(el,cv) { fit(el,cv,[0,0,cv.width,cv.height]); }
  function showCard(c,layout) {
    const {a,n,el,img,car}=c, rig=mode==='rig';
    paint(img,a,n,mt,phase,0,mode!=='mask');
    if(rig) vehicle(car,img,a,mt);
    if(!layout) return;
    el.replaceChildren(rig?car:img);
    if(rig) showCar(el,car);
    else place(el,img,a,playing||phase>0,mode==='true'?1:6);
  }
  function redraw() {
    document.body.dataset.mode=mode;
    for(const c of cards) showCard(c,true);
    $('#motion').textContent=playing?'Ⅱ 定格':'▷ 看动作';
    for(const b of all('[data-mode]')) b.setAttribute('aria-pressed',b.dataset.mode===mode);
  }
  // 每件保留一个字母，再点同稿可取消。选稿单只记装备和字母，独立于玩家存档。
  function selection() {
    let count=0;
    for(const a of groups) {
      const set=Number.isInteger(selected[a.id]);
      if(set) count++;
      $('nav a[href="#'+a.id+'"]').classList.toggle('picked',set);
    }
    for(const {a,n,btn,card} of cards) {
      const yes=selected[a.id]===n;
      card.classList.toggle('picked',yes);
      btn.textContent=yes?'✓ 已选 · 取消':'选 '+letters[n];
      btn.setAttribute('aria-pressed',yes);
    }
    $('#list').textContent='选稿单　'+count+' / 10';
    if(detail) $('#pick').textContent=selected[detail.a.id]===detail.n?'✓ 已选 · 取消':'选 '+letters[detail.n];
  }
  function pick({a,n}) {
    if(selected[a.id]===n) delete selected[a.id];
    else selected[a.id]=n;
    try { localStorage.setItem(key,JSON.stringify(selected)); } catch { /* 本机不允许存储时保留当前页的选择。 */ }
    selection();
  }
  function makeRow(a) {
    $('#index').insertAdjacentHTML('beforeend','<a href="#'+a.id+'"><span class="num">'+a.no+'</span>'+a.name+'</a>');
    const row=document.createElement('section');
    row.id=a.id;
    row.innerHTML='<div class="heading"><span class="num">'+a.no+'</span><h2>'+a.name+'</h2><p>'+a.desc+'</p><span class="dimensions">'+a.place+'　'+a.w+' × '+a.h+' px</span></div><div class="tiles"></div>';
    a.variants.forEach((v,n)=>{
      const card=document.createElement('article');
      card.innerHTML='<button class="preview grid" aria-label="放大'+a.name+letters[n]+'"></button><div class="info"><div class="label"><span class="letter">'+letters[n]+'</span><h3>'+v.name+'</h3></div><p>'+v.note+'</p><button></button></div>';
      const c={a,n,card,el:card.querySelector('.preview'),btn:card.querySelector('.info button'),img:sheet(a),car:canvas(226,130)};
      cards.push(c);
      c.el.onclick=()=>open(c);
      c.btn.onclick=()=>pick(c);
      row.querySelector('.tiles').append(card);
    });
    if(a.id==='water') row.append($('#water-test').content.cloneNode(true));
    $('#gallery').append(row);
  }
  for(let i=1;i<=6;i++) $('#metal').add(new Option('T'+i+' · '+SA.MATS[i].name,i));
  groups.forEach(makeRow);
  for(const b of all('[data-mode]')) b.onclick=()=>{
    mode=b.dataset.mode;
    if(mode==='mask'||mode==='true') { playing=false;phase=0; }
    redraw();
  };
  $('#metal').onchange=e=>{mt=Number(e.target.value);redraw();};
  $('#motion').onclick=()=>{playing=!playing;redraw();};
  $('#list').onclick=()=>{
    const notes=groups.map(a=>{
      const n=selected[a.id];
      return a.no+' '+a.name+'　'+(n==null?'待选':letters[n]+' · '+a.variants[n].name);
    });
    $('#review textarea').value=notes.join('\n');
    $('#copy').textContent='复制清单';
    review.showModal();
  };
  $('#copy').onclick=async()=>{
    const t=$('#review textarea');
    t.select();
    try {await navigator.clipboard.writeText(t.value);$('#copy').textContent='已复制';}
    catch { $('#copy').textContent=document.execCommand('copy')?'已复制':'已全选，请手动复制'; }
  };

  // 详情页独立定格，换稿时保留仰角和时相。同一行五稿在同一时刻比较。
  function figure(el,cv,label) {
    const fig=document.createElement('figure'), caption=document.createElement('figcaption');
    caption.textContent=label; fig.append(cv,caption); el.append(fig);
  }
  function renderDetail(layout) {
    const {a,n,img,car,q}=detail;
    const deg=a.aim?Number($('#angle').value):0;
    paint(img,a,n,mt,q,deg);
    vehicle(car,img,a,mt);
    $('#scrub').value=Math.round(q*100);
    $('output').textContent=deg+'°';
    if(layout) {
      place($('#zoom'),img,a,true,10); showCar($('#rig'),car);
    }
  }
  function open(c) {
    const {a,n}=c, v=a.variants[n];
    if(!dialog.open) {resume=playing;playing=false;$('#angle').value=0;}
    detail={a,n,img:sheet(a),car:canvas(226,130),q:detail?.q??phase,run:detail?.run??true};
    $('#inspect h2').textContent=a.no+'　'+a.name+'　'+letters[n]+' · '+v.name;
    $('#note').textContent=v.note+'　'+a.place+'，占 '+(a.w/24)+' × '+(a.h/24)+' 格。';
    $('#zoom').replaceChildren(detail.img);
    $('#rig').replaceChildren(detail.car);
    $('#native').replaceChildren(); $('#metals').replaceChildren();
    figure($('#native'),sample(a,n,mt),'本稿');
    figure($('#native'),SA.SPR.moduleCanvas(a.old,1,mt),SA.MODULES[a.old].name);
    for(let i=1;i<=6;i++) figure($('#metals'),sample(a,n,i),'T'+i+' '+SA.MATS[i].name);
    $('.controls label').hidden=!a.aim;
    $('#run').textContent=detail.run?'Ⅱ 定格':'▷ 播放';
    if(!dialog.open) dialog.showModal();
    renderDetail(true);selection();
  }
  function step(d) { open(cards.find(c=>c.a===detail.a&&c.n===(detail.n+d+5)%5)); }
  $('#prev').onclick=()=>step(-1);
  $('#next').onclick=()=>step(1);
  $('#pick').onclick=()=>pick(detail);
  $('#run').onclick=()=>{detail.run=!detail.run;$('#run').textContent=detail.run?'Ⅱ 定格':'▷ 播放';};
  $('#scrub').oninput=e=>{
    detail.run=false;$('#run').textContent='▷ 播放';detail.q=e.target.value/100;renderDetail(false);
  };
  $('#angle').oninput=()=>renderDetail(false);
  dialog.onclose=()=>{detail=null;playing=resume;};
  for(const b of all('[data-close]')) b.onclick=()=>b.closest('dialog').close();
  for(const d of [dialog,review]) d.onclick=e=>{if(e.target===d)d.close();};
  dialog.onkeydown=e=>{
    if(e.target.tagName==='INPUT') return;
    if(e.key==='ArrowRight'||e.key==='ArrowLeft') step(e.key==='ArrowRight'?1:-1);
  };

  // 水炮原理台单独循环。选中某种来车时重播，从命中前看到整段余火复燃。
  const trial=$('.test canvas'), tg=trial.getContext('2d');
  const water=groups.find(a=>a.id==='water'), pump=sheet(water);
  let start=0;
  const effects={
    single:'水束越过散热片和水罐。唯一的锅炉熄火，车停下，复燃后恢复动力。',
    multi:'前炉被浇灭，后炉继续运转。这辆双炉车仍能行驶。',
    armor:'来水先碰到钢板，在甲面散开。锅炉保持供能。'
  };
  function scene(kind) {
    test=kind; start=performance.now();
    for(const b of all('[data-test]')) b.setAttribute('aria-pressed',b.dataset.test===kind);
    $('#effect').textContent=effects[test];
  }
  for(const b of all('[data-test]')) b.onclick=()=>scene(b.dataset.test);
  function drawTest(t) {
    const q=(t-start)%3000/3000, n=selected.water??0;
    tg.clearRect(0,0,288,100);
    // 试水台跟随已选喷嘴。各自的炮口高度不同，竖向对齐来水轨迹。
    const y=31-[13,17,10,12,8][n], p=F.pen(tg);
    p.box(2,y+24,40,100-y-24,p.D);
    p.vents(10,y+30,23,4);
    tg.drawImage(paint(pump,water,n,mt,q),ox,oy,48,24,0,y,48,24);
    tg.save();tg.translate(48,0);
    const value=Math.round(100*F.quench(tg,q,test,mt))+'%';
    tg.restore();
    $('.output i').style.width=value;$('.output strong').textContent=value;
  }
  // 只刷新视窗中的活动图。其余卡片保留上一帧，切换模式时统一更新。
  const visible=new Set();
  const watcher=new IntersectionObserver(entries=>{
    for(const e of entries) if(e.isIntersecting) visible.add(e.target); else visible.delete(e.target);
  });
  cards.forEach(c=>watcher.observe(c.el));watcher.observe(trial);
  function tick(t) {
    requestAnimationFrame(tick);
    if(t-last<60) return;
    const step=Math.min(.05,(t-last)/3000);
    last=t;
    if(review.open) return;
    if(detail) {
      if(detail.run) {detail.q=(detail.q+step)%1;renderDetail(false);}
      return;
    }
    if(playing) {
      phase=(phase+step)%1;
      for(const c of cards) if(visible.has(c.el)) showCard(c,false);
    }
    if(visible.has(trial)) drawTest(t);
  }
  window.addEventListener('resize',()=>{redraw();if(detail)renderDetail(true);});
  selection(); redraw(); scene(test); drawTest(start); requestAnimationFrame(tick);
})();
