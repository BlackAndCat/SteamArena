// 造型与动作的选稿台。读取原版模块作参照，不向模块库、关卡配置或游戏存档写入。
(() => {
  'use strict';
  const F=SA.Foundry, $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s));
  // 两轮试稿各用旧键。正式陈列固定十件，不能被本机曾选过的其他水炮覆盖。
  const round=new URLSearchParams(location.search).get('round');
  const archive=round==='2'||location.hash==='#pair', live=!archive&&round!=='3';
  const fixed={siege:2,scatter:1,mine:3,water:4,flywheel:2,booster:3,smoke:1,brace:2,slope:1,buffer:0};
  const letters='ABCDE', key='sa.armory.design.'+(archive?'v2':'v3');
  const groups=[
    ['siege','蓄压破城炮',3,2,'重炮位','压力升足再开火。看炮尾、承力架和整根炮管的后坐。','cannon_heavy'],
    ['scatter','蒸汽霰弹炮',2,1,'前置炮位','贴近后一次打出一片弹丸。短身宽口，给火力留出扇面。','cannon_m'],
    ['mine','机械布雷器',2,2,'车尾','让追兵压上机械雷。看雷体能否越过车尾，避开履带。','rocket_rack'],
    ['water','高压水炮',2,1,'前置炮位','越过非装甲件，浇熄一座锅炉。装甲能挡水，水束没有推力。','steamjet'],
    ['flywheel','飞轮储能器',2,2,'侧挂','飞轮旋转储存动能，起步和急加速时释放。','gyroscope'],
    ['booster','反冲推进器',2,1,'前侧挂','朝前喷汽，借反冲迅速倒车，脱离贴身缠斗。','steamjet'],
    ['smoke','烟幕发生器',1,2,'侧挂','向上排出浓烟，短时遮蔽车身。烟道上方需要留空。','condenser'],
    ['brace','机械支撑脚',1,2,'侧挂','停车后放下撑靴，稳住重炮。切到装车看落点。','piston'],
    ['slope','倾斜附加装甲',2,2,'车头侧挂','让小口径来弹沿斜面弹开。看板面方向和背后的受力支架。','armor_heavy'],
    ['buffer','缓冲撞甲',2,2,'车头侧挂','正面受撞时压缩让位，吸收一部分冲击。复位前难挡第二撞。','bucket']
  ].map(([id,name,w,h,place,desc,old],i)=>({id,name,w:w*24,h:h*24,place,desc,old,no:String(i+1).padStart(2,'0'),variants:F.groups[id],aim:['siege','scatter','water'].includes(id)}));
  const cards=[], dialog=$('#inspect'), review=$('#review');
  let selected={}, mode='paint', mt=3, playing=false, phase=0, last=0, detail, test='single', resume=false;
  try { selected=JSON.parse(localStorage.getItem(key))||{}; } catch { /* 拒绝本地存储时仍可在本页选稿。 */ }
  if(archive) {
    $('.round').href='armory.html';
    $('.round').textContent='回到正式装备 →';
    $('#to-water').hidden=true;
  } else {
    for(const a of groups) {
      a.fixed=live||a.id!=='water';
      if(a.fixed) selected[a.id]=fixed[a.id];
      // 保持原本的字母索引，01C、02B 等在大图、原寸和清单上保持一致。
      a.variants=a.id==='water'?F.fitted.water:{[fixed[a.id]]:F.fitted[a.id]};
    }
    $('.eyebrow').textContent='蒸汽竞技场　/　机械工坊　　Ⅲ 期试制';
    $('h1').innerHTML='车载简化稿<span>9 件已选 · 水炮待选</span>';
    $('header p').textContent='每格 24 像素。下方小图按原寸对照，点大图看动作和装车。选稿仅保存在本机。';
    $('#pair').hidden=true;
    $('#index').hidden=true;
    $('#gallery').innerHTML='<section id="rack" class="tiles"></section>';
    if(live) {
      $('.eyebrow').textContent='蒸汽竞技场　/　机械工坊';
      $('h1').innerHTML='车载装备<span>10 件已实装 · 水炮 E</span>';
      $('header p').textContent='每格 24 像素。点开查看原寸、装车与机构动作。';
      $('.round').insertAdjacentHTML('beforebegin','<a class="round" href="armory.html?round=3">　水炮五稿 ↗</a>');
      $('#to-water').href='#pump-test'; $('#to-water').textContent='试水台 ↓';
      $('#review h2').textContent='正式装备清单';
      $('#review p').textContent='编号与字母对应最终采用的车载造型。';
    }
  }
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
      brace:[-13,0,54,96],mine:[-24,0,72,96],smoke:[-4,-27,32,75],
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
    const left=24, top=30;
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
      // 甲片原画顶端空两行，枪座下加跨甲片的承力梁，避免实机尺寸出现透底缝。
      if(!archive) p.box(x+2,top+24,44,4,p.I);
    } else if(!rear) {
      mod('armor_heavy',x,top);
      // 侧装器件压在平整的深色座板上，轮辐与细管不叠在背后的铆钉和亮边上。
      if(!archive && id!=='slope' && id!=='buffer') p.box(x+1,top+1,46,46,p.D);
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
    if($('#pair').open) comparePair();
  }
  // 每件保留一个字母，再点同稿可取消。选稿单只记装备和字母，独立于玩家存档。
  function selection() {
    let count=0;
    for(const a of groups) {
      const set=Number.isInteger(selected[a.id]);
      if(set) count++;
      if(archive) $('nav a[href="#'+a.id+'"]').classList.toggle('picked',set);
    }
    for(const {a,n,btn,card} of cards) {
      if(a.fixed) continue;
      const yes=selected[a.id]===n;
      card.classList.toggle('picked',yes);
      btn.textContent=yes?'✓ 已选 · 取消':'选 '+letters[n];
      btn.setAttribute('aria-pressed',yes);
    }
    $('#list').textContent=(live?'实装清单　':'选稿单　')+count+' / 10';
    if(!archive&&!live) $('h1 span').textContent=selected.water==null?'9 件已选 · 水炮待选':'10 件已选 · 水炮 '+letters[selected.water];
    if(detail) {
      $('#pick').hidden=!!detail.a.fixed;
      $('#pick').textContent=selected[detail.a.id]===detail.n?'✓ 已选 · 取消':'选 '+letters[detail.n];
    }
  }
  function pick({a,n}) {
    if(a.fixed) return;
    if(selected[a.id]===n) delete selected[a.id];
    else selected[a.id]=n;
    try { localStorage.setItem(key,JSON.stringify(selected)); } catch { /* 本机不允许存储时保留当前页的选择。 */ }
    selection();
  }
  // 内部选稿图录。链接只供手动查阅，不远程加载素材，所有图像仍由本地像素代码绘制。
  // 第一项是机构原型，第二项说明取舍，其余是可追溯的图录或史料。
  const sources={
    siege:['拿破仑炮架与一战重榴弹炮',
      '长炮参考法国木辐轮炮架。厚床炮取德国伽马重榴弹炮的固定承座，吊弹款参考一战英军攻城炮的体量。蓄压与车载炮床是游戏改装。',
      ['格里博瓦尔十二磅炮','Canon_de_12_Gribeauval'],['伽马重榴弹炮','42_cm_Gamma_howitzer'],['英军 9.2 英寸榴弹炮','BL_9.2-inch_howitzer']],
    scatter:['卡隆舰炮、齐射枪与手摇排枪',
      '卡隆炮提供短粗的铸铁身管与矮滑架。诺克枪把七根枪管束在一起，法国雷菲排枪以曲柄依次击发。这里借用三种不同构造，改作近距离蒸汽武器。',
      ['卡隆炮图册','Category:Carronades'],['诺克七管枪','https://the-past.com/article/back-to-the-drawing-board-the-nock-volley-gun/'],['雷菲排枪','Mitrailleuse']],
    mine:['1918 年北海布雷作业',
      '当时的锚雷坐在带轮的钢制锚箱上，沿甲板轨道送到舰尾。锚车、尾门和缆鼓取自这套布放方法。改成车尾落雷，锚箱留在车上。',
      ['美海军放雷示意图','File:NH_61113_North_Sea_Mine_Barrage,_Diagram_of_Launch.jpg'],['北海布雷照片','File:80-G-1025353_(32793631510).jpg'],['甲板轨道与锚箱','North_Sea_Mine_Barrage']],
    water:['马拉蒸汽消防机与消防船水炮',
      '立炉和木辐轮参考十九世纪的马拉蒸汽消防机。英国消防船 Fire Queen 原有三缸泵和两组水带卷盘，1900 年把其中一组换成水炮。浇熄对手锅炉是游戏设定。',
      ['1882 年马拉消防机','File:1882_Horse-drawn_Shand,_Mason_%26_Co._steam_fire_engine_pic3.JPG'],['消防泵部件版画','File:Depictions_of_types_of_fire-engines_and_different_parts_ther_Wellcome_V0039401.jpg'],['消防船与水炮','Fireboat']],
    flywheel:['十九世纪厂房传动与泵站摇梁',
      '卧式蒸汽机用曲柄把活塞的往复运动变成连续转动。摇梁机把汽缸和飞轮分放在高柱两侧。立轮款去掉方框，露出四辐轮、偏心销与长连杆。',
      ['1859 年科利斯式卧机','File:1859_Corliss_Steam_Engine_at_British_Engineerium,_Hove.JPG'],['克罗斯内斯泵站摇梁机','File:Alexandra_beam_engine_Crossness_Pumping_Station_London_England_01.jpg']],
    booster:['蒸汽给水喷射器与机车阀组',
      '蒸汽给水喷射器以蒸汽喷嘴、混合段和输送管向锅炉送水。这里借用管节、法兰和启闭阀的样子，向前放汽让车倒退属于架空用途。',
      ['十九世纪吉法尔喷射器插图','https://en.wikipedia.org/wiki/File:Injector_Giffard-02.jpg'],['喷射器结构','Injector']],
    smoke:['蒸汽舰烟囱与炉膛风门',
      '蒸汽舰可借调节进风制造浓烟，也有把油喷入热烟道的办法。车载样机缩小了烟道，分别露出风门、火星捕集罩或供油桶。',
      ['1916 年日德兰海战舰影','File:HMS_Warspite_and_HMS_Malaya_during_the_battle_of_Jutland.jpg'],['舰用发烟方法','Smoke_screen']],
    brace:['火炮高低机与迫击炮座板',
      '木架升降借用了拿破仑时期炮架上的螺杆。双脚与宽底板取自一战斯托克斯迫击炮，改成可沿车侧落下的支撑机构。',
      ['格里博瓦尔炮架','Gribeauval_system'],['斯托克斯迫击炮图册','Category:3_inch_Stokes_Mortar']],
    slope:['1862 年弗吉尼亚号铁甲舰',
      '斜炮廓以厚木背衬托住铁板，外露的是斜面、炮眼和贯穿拉条。此处把舰体的一段改为可拆卸的车首附甲，偏弹只按游戏里的小口径来弹演示。',
      ['斜炮廓结构','Casemate_ironclad'],['弗吉尼亚号','CSS_Virginia']],
    buffer:['铁路缓冲头与野炮回程簧',
      '铁路车辆把缓冲头装在车端，受撞时沿导杆压入。回程盾另取一战野炮的驻退复进机构，让滑杆、板簧或护舷垫显出受力行程。',
      ['铁路车端缓冲器','Buffer_(rail_transport)'],['英军十八磅野炮','QF_18-pounder_gun'],['轨道止挡','Buffer_stop']]
  };
  function reference(id) {
    const [title,note,...items]=sources[id], ref=document.createElement('details');
    ref.className='reference';
    ref.innerHTML='<summary>原型图录<span>'+title+'</span></summary><div><p>'+note+'</p></div>';
    for(const [label,url] of items) {
      const link=document.createElement('a');
      link.href=url.startsWith('https://')?url:(url.includes(':')?'https://commons.wikimedia.org/wiki/':'https://en.wikipedia.org/wiki/')+url;
      link.target='_blank';link.rel='noopener noreferrer';link.textContent=label+' ↗';
      ref.querySelector('div').append(link);
    }
    return ref;
  }
  // 中选稿集中陈列。即便在放大模式，卡片底部也保留两轮原寸。
  function makeCard(a,n,holder) {
    const v=a.variants[n], card=document.createElement('article'), badge=(a.fixed?a.no:'')+letters[n];
    const label=a.fixed?a.name:v.name;
    card.innerHTML='<button class="preview grid" aria-label="放大'+a.name+letters[n]+'"></button><div class="info"><div class="label"><span class="letter">'+badge+'</span><h3>'+label+'</h3></div></div>';
    const info=card.querySelector('.info');
    if(a.fixed) {
      card.id=a.id;
      info.querySelector('.label').insertAdjacentHTML('beforeend','<small>'+v.name+'</small>');
      info.insertAdjacentHTML('beforeend','<div class="originals"><span>上轮</span><span>→</span><span>本轮</span></div>');
    } else {
      info.insertAdjacentHTML('beforeend','<p>'+v.note+'</p><button></button>');
    }
    const c={a,n,card,el:card.querySelector('.preview'),btn:info.querySelector('button'),img:sheet(a),car:canvas(226,130)};
    if(v.kept||v.previous) {
      const stamp=document.createElement('span');
      stamp.className='kept';stamp.textContent=v.previous?'保留改绘':'保留原稿';
      card.querySelector('.label').append(stamp);
    }
    cards.push(c);
    c.el.onclick=()=>open(c);
    if(c.btn) c.btn.onclick=()=>pick(c);
    holder.append(card);
  }
  function makeRow(a) {
    if(a.fixed) return makeCard(a,fixed[a.id],$('#rack'));
    if(archive) $('#index').insertAdjacentHTML('beforeend','<a href="#'+a.id+'"><span class="num">'+a.no+'</span>'+a.name+'</a>');
    const row=document.createElement('section');
    row.id=a.id;
    row.innerHTML='<div class="heading"><span class="num">'+a.no+'</span><h2>'+a.name+'</h2><p>'+a.desc+'</p><span class="dimensions">'+a.place+'　'+a.w+' × '+a.h+' px</span></div><div class="tiles"></div>';
    const holder=row.querySelector('.tiles');
    if(archive) holder.before(reference(a.id));
    else row.querySelector('h2').textContent='高压水炮 · 新五稿';
    a.variants.forEach((v,n)=>makeCard(a,n,holder));
    if(a.id==='water') row.append($('#water-test').content.cloneNode(true));
    $('#gallery').append(row);
  }
  for(let i=1;i<=6;i++) $('#metal').add(new Option('T'+i+' · '+SA.MATS[i].name,i));
  $('#metal').value=mt;
  groups.forEach(makeRow);
  if(live) {
    $('#rack').append($('#water-test').content.cloneNode(true));
    $('.test').id='pump-test';
    $('.test small').textContent='原理演示 · 实战熄火 2.5 秒';
  }
  for(const b of all('[data-mode]')) b.onclick=()=>{
    mode=b.dataset.mode;
    if(mode==='mask'||mode==='true') { playing=false;phase=0; }
    redraw();
  };
  function compareNative() {
    for(const {a,n,card} of cards) if(a.fixed) {
      const strip=card.querySelector('.originals');
      strip.querySelectorAll('canvas').forEach(cv=>cv.remove());
      strip.firstChild.after(sample({...a,variants:F.groups[a.id]},n,mt));
      strip.lastChild.before(sample(a,n,mt));
    }
  }
  compareNative();
  $('#metal').onchange=e=>{mt=Number(e.target.value);compareNative();redraw();};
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
  function comparePair() {
    const row=$('.pair-grid'), mine=groups.find(a=>a.id==='mine'), wheel=groups.find(a=>a.id==='flywheel');
    const old={...wheel,variants:[{draw:wheel.variants[0].previous}]};
    row.replaceChildren();
    figure(row,sample(mine,0,mt),'03A · 保留原稿　实心雷鼓和三枚雷体');
    figure(row,sample(old,0,mt),'05A · 上一版　四角挂耳与外框');
    figure(row,sample(wheel,0,mt),'05A · 本次改绘　开敞立轮与外置摇臂');
  }
  $('#pair').ontoggle=()=>{if($('#pair').open) comparePair();};
  // 从已打开的选稿台跳到对照链接时，浏览器只更新锚点，不会重新加载页面。
  function openPair() {
    if(archive&&location.hash==='#pair') $('#pair').open=true;
  }
  window.addEventListener('hashchange',openPair);
  openPair();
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
    if(a.fixed) figure($('#native'),sample({...a,variants:F.groups[a.id]},n,mt),'上轮');
    figure($('#native'),sample(a,n,mt),'本稿');
    figure($('#native'),SA.SPR.moduleCanvas(a.old,1,mt),SA.MODULES[a.old].name);
    for(let i=1;i<=6;i++) figure($('#metals'),sample(a,n,i),'T'+i+' '+SA.MATS[i].name);
    $('.controls label').hidden=!a.aim;
    $('#run').textContent=detail.run?'Ⅱ 定格':'▷ 播放';
    if(!dialog.open) dialog.showModal();
    renderDetail(true);selection();
  }
  // 正式装备依序翻看，历史选稿在同一品类内翻稿。
  function step(d) {
    const row=cards.filter(c=>detail.a.fixed?c.a.fixed:c.a===detail.a);
    const i=row.findIndex(c=>c.a===detail.a&&c.n===detail.n);
    open(row[(i+d+row.length)%row.length]);
  }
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
    const y=31-water.variants[n].bore, p=F.pen(tg);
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
    // 详情中的十二像素后坐仅持续约四分之一秒，增加采样帧数，避免车轮跳过中间位置。
    if(t-last<(detail?30:60)) return;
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
  // 直接打开破城炮的动作样机，关闭弹窗即可回到总览。
  if(!archive&&location.hash==='#siege') open(cards.find(c=>c.a.id==='siege'));
})();
