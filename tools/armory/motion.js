// 工厂飞轮。轮缘、辐条和偏心销同步，A 保留原来的四辐立轮，另留首轮原图在对照栏。
(() => {
  const turn=s=>Math.floor(s.phase*48)*Math.PI/12;
  // 第一轮立轮曲柄的静息原图，沿用当时的四角安装耳和轮圈绘法。
  function previous(p) {
    const {box,line,disc,I,D,B,htube,rivet,ring}=p;
    box(3,7,42,3,D);box(3,38,42,3,D);
    box(0,3,5,9,D);box(0,36,5,9,D);box(43,3,5,9,I);box(43,36,5,9,I);
    rivet(1,6);rivet(1,39);rivet(44,6);rivet(44,39);
    box(4,39,40,7,I); box(5,3,8,8,D);
    line(9,8,21,26,4,D[2]);line(40,8,28,28,4,D[2]);
    const cx=25,cy=23,radius=19,ramp=B,a=0,count=4,TAU=2*Math.PI;
    ring(cx, cy, radius, ramp[0]);
    ring(cx, cy, radius - 1, ramp[2]);
    ring(cx, cy, radius - 2, ramp[2]);
    ring(cx, cy, radius - 3, ramp[3]);
    for (let k = 0; k < count; k++) {
      const theta = a + k * TAU / count;
      const dx = Math.cos(theta), dy = Math.sin(theta);
      line(cx + dx * 3, cy + dy * 3, cx + dx * (radius - 3), cy + dy * (radius - 3), 3, ramp[1]);
      line(cx + dx * 3 - 1, cy + dy * 3 - 1, cx + dx * (radius - 3) - 1, cy + dy * (radius - 3) - 1, 1, ramp[3]);
    }
    disc(cx, cy, 4, p.D[0]);
    disc(cx, cy, 3, ramp[2]);
    disc(cx - 1, cy - 1, 1, ramp[3]);
    // 轮缘高光只占左上方，不用整圈亮线抢夺主体。
    for (let i = 0; i < 8; i++) {
      const t = Math.PI * (1.08 + i * 0.045);
      p.px(cx + Math.cos(t) * (radius - 1), cy + Math.sin(t) * (radius - 1), ramp[3]);
    }
    line(33,23,35,40,3,I[0]);line(33,23,35,40,1,I[3]);
    disc(33,23,2,B[2]);htube(21,39,19,6,I);box(9,39,10,6,D);
    rivet(10,41);rivet(40,41);
  }
  function crank(p,x,y,r,a,X,Y) {
    const u=x+Math.round(r*Math.cos(a)),v=y+Math.round(r*Math.sin(a));
    p.beam(x,y,u,v,5,p.B);p.beam(u,v,X,Y,4,p.L);
    p.stud(x,y,p.K);p.stud(u,v);p.stud(X,Y);
  }
  SA.Foundry.add('flywheel',[
    {name:'立轮曲柄',note:'四辐主轮敞开，偏心长杆往复牵动右侧立缸。',previous,draw(p,s) {
      const a=turn(s),{K,I,L,B,box,spoke,htube,vtube,beam}=p;
      // 早期立式机。把轴心左移，去掉背板和外框，用大面积轮孔区分实心的棘轮雷鼓。
      box(30,41,17,6,I); beam(37,12,35,42,5,K);
      // 以曲柄销和摇臂轴为圆心取两圆交点。长连杆不会随轮子转动忽长忽短。
      const u=18+6*Math.cos(a),v=21+6*Math.sin(a), d=Math.hypot(u-37,v-12);
      const theta=Math.atan2(v-12,u-37)+Math.acos((d*d+64-400)/(16*d));
      const dx=8*Math.cos(theta),dy=8*Math.sin(theta);
      beam(37-dx,12-dy,42,28,4,L);vtube(38,24,9,18,I);
      htube(36,23,12,4,B);htube(36,37,12,4,K);
      p.planks(2,41,34,6);beam(18,21,10,42,5,I);beam(18,21,26,42,5,I);
      spoke(18,21,18,4,a,B,4);p.ring(18,21,17,I[2]);
      beam(18,21,u,v,5,B);beam(u,v,37+dx,12+dy,4,L);
      beam(37+dx,12+dy,37-dx,12-dy,4,I);
      for(const pos of [[18,21],[u,v],[37,12],[37+dx,12+dy],[37-dx,12-dy]])p.stud(...pos);
    }},
    {name:'摇梁飞轮',note:'高柱托住铸铁摇梁，两端分接活塞和飞轮。',draw(p,s) {
      const {K,I,L,B,O,vtube,htube,box,beam,poly,stud,spoke}=p;
      const a=turn(s),d=Math.round(4*Math.sin(a));
      // 梁式蒸汽机，支柱上下有承台，杠杆下保留大片空隙。
      p.planks(1,41,46,6);vtube(16,8,7,34,I);box(13,37,13,6,I);
      box(13,8,14,5,B);beam(19,36,28,41,4,K);
      vtube(5,9-d,4,23+d,L);vtube(2,23,11,18,B);
      htube(1,22,13,4,I);htube(1,36,13,4,I);
      poly([[3,6-d],[18,2],[24,2],[39,6+d],[39,9+d],[20,8],[3,9-d]],I);
      stud(20,5);stud(6,7-d);
      spoke(34,29,13,6,a,O,3);crank(p,34,29,5,a,37,7+d);
    }},
    {name:'皮带传动轮',note:'长皮带斜跨两轴，带动高处的小线轴。',draw(p,s) {
      const {I,O,B,K,L,box,beam,spoke,line,stud}=p,a=turn(s);
      // 车间天轴，敞开的传动带两条边各有独立去程。
      p.planks(2,41,45,6);beam(38,11,38,42,6,I);beam(38,15,24,41,4,K);
      box(31,38,15,5,I);beam(15,31,10,41,6,I);
      spoke(16,30,15,8,a,I,4);spoke(38,10,8,4,-2*a,B,3);
      line(4,22,32,4,3,O[0]);line(4,21,32,3,1,O[3]);
      line(25,41,45,14,3,O[0]);line(25,40,45,13,1,O[2]);
      const t=(s.phase*4)%1;
      stud(4+t*28,21-t*18,L);stud(38,10);
    }},
    {name:'卧缸机床',note:'卧式长缸推动十字头，横向连杆牵引小飞轮。',draw(p,s) {
      const {I,L,B,O,K,htube,box,beam,spoke,stud}=p,a=turn(s);
      // 科利斯式厂用蒸汽机取其水平缸、阀杆及曲柄。阀箱随行程切换。
      p.planks(1,36,46,9);box(3,42,9,5,I);box(36,42,9,5,I);
      beam(33,23,42,36,6,K);beam(33,23,22,37,6,I);spoke(33,22,14,6,a,I,4);
      htube(1,18,16,16,O);box(2,16,4,20,I);box(13,16,5,20,I);
      p.vtube(7,9,5,12,B);htube(5,9,9,4,K);box(1,33,20,5,I);
      const h=17+Math.round(3*Math.cos(a));
      htube(12,23,h-10,5,L);box(h,20,5,10,B);crank(p,33,22,5,a,h+2,25);
      beam(4,14,14,13+Math.round(2*Math.sin(a)),3,B);stud(4,14);
    }},
    {name:'调速球轮机',note:'调速球随主轴甩开，叉杆提起节流套。',draw(p,s) {
      const {O,B,I,L,K,box,vtube,beam,htube,ball,stud,spoke}=p,a=turn(s);
      const d=Math.round(6*Math.sin(Math.PI*s.phase));
      // 离心调速器与飞轮共轴联动，黑色配重球对称抬起。
      p.planks(1,41,46,6);vtube(29,2,5,40,L);box(23,27,16,14,I);
      htube(24,26,15,4,O);htube(24,37,15,4,B);
      for(const i of [-1,1]) {
        const x=31+i*(6+d),y=17-Math.round(d*.8);
        beam(31,4,x,y,3,B);beam(31,22-d,x,y,3,I);ball(x,y,4,K);p.px(x-2,y-2,L[3]);
      }
      box(27,20-d,9,5,B);ball(31,4,4,I);stud(31,4);
      beam(14,30,12,42,6,K);spoke(14,30,13,5,a,O,3);crank(p,14,30,5,a,30,34);
      p.gear(39,35,7,12,-a,B);stud(39,35);
    }}
  ]);

  // 第三轮车载稿保留大小轮和两边皮带。铸铁轴座直接落在车侧安装梁上。
  SA.Foundry.fitted.flywheel={
    name:'皮带传动轮',note:'大小轮由斜皮带联动，两只轴座直接固定在车侧。',
    draw(p,s) {
      const {I,K,L,B,box,beam,spoke,line,disc,R}=p,a=turn(s);
      box(3,43,43,5,I);beam(37,10,37,43,5,I);beam(16,29,16,43,7,I);
      spoke(16,29,14,4,a,I,3);spoke(37,10,7,4,2*a,I,2);
      // 两条外切带都接在轮缘，留出完整轮孔，取消木架和细碎的活动销。
      line(9,17,34,4,3,K[0]);line(9,16,34,3,1,K[3]);
      line(28,37,43,14,3,K[0]);line(28,36,43,13,1,K[3]);
      disc(16,29,3,K[0]);R(15,28,2,2,B[2]);disc(37,10,2,L[1]);
    }
  };
})();

// 蒸汽排放和舰用发烟方法的时代拟制。喷汽反冲仍为架空车用机关。
// 每款先把供汽、阀杆、管道及安装脚接通，再绘制不参与材质替换的烟汽。
(() => {
  const opened = s => Math.max(0, 1 - Math.abs(s.phase - .5) / .28);
  const turn = s => Math.round(opened(s) * 4) * Math.PI / 8;

  // 白汽从实际管口喷出，短水雾保持中性色，喷流方向统一朝车前。
  function jet(p,s,x,y,wide=1) {
    const q=opened(s);
    if(!q) return;
    for(let i=0;i<9;i++) {
      const u=(s.t*2.1+i/9)%1, xx=x+Math.round(4+u*23*q);
      const yy=y+Math.round(Math.sin(i*2.3)*u*wide*3);
      const c=p.P.steam[u<.28?2:u<.7?1:0];
      p.R(xx,yy,2+Math.round(u*2),1+Math.round(u*2),c);
    }
    p.line(x,y,x+7*q,y,2,p.P.steam[2]);
  }
  // 烟流从暗灰浓芯逐步展开。上方轮廓保留团块，避免白汽与烟幕混同。
  function plume(p,s,x,y,sway=0) {
    if(!s.phase) return;
    const q=Math.sin(Math.PI*s.phase);
    for(let i=0;i<8;i++) {
      const u=(s.t*.57+i/8)%1, r=2+Math.round(u*3*q);
      const xx=x+Math.round(sway*u+Math.sin(i*1.7+u*5)*u*3);
      const yy=y-Math.round(3+u*19*q),c=p.P.steam[u<.5?0:1];
      p.R(xx-r+1,yy-r,2*r-2,2*r,c);
      p.R(xx-r,yy-r+1,2*r,2*r-2,c);
      if(u<.3) p.R(xx-1,yy-1,3,3,p.K[2]);
    }
  }
  function feet(p,a,b,y=20) {
    p.planks(1,y,46,4);
    for(const x of [a,b]) {
      p.box(x,y-4,6,6,p.I);
      p.stud(x+2,y+1,p.K);
    }
  }
  function flange(p,x,y,h=8) {
    p.box(x,y,4,h,p.I);
    p.px(x+1,y+1,p.L[3]);p.px(x+1,y+h-2,p.K[0]);
  }
  // 制造方法取自铆接储汽筒、机车截止阀和十九世纪给水喷射器。
  SA.Foundry.add('booster',[
    {name:'铆罐角阀',note:'卧式汽罐由两道箍抱住，角阀抬杆向前放汽。',draw(p,s) {
      const {I,L,B,K,O,poly,ball,box,htube,vtube,spoke,stud,R}=p;
      feet(p,7,24);
      // 锅炉壳的鼓腹、圆头和外箍，保留大铆接面而没有封闭机匣。
      poly([[4,6],[8,3],[25,3],[29,7],[29,15],[25,19],[7,19],[3,15],[3,9]],I);
      htube(6,5,20,13,L);box(9,3,3,17,K);box(23,3,3,17,I);
      for(const x of [7,15,20]) {p.rivet(x,5);p.rivet(x,15);}
      htube(28,9,16,7,B);flange(p,30,7,11);
      vtube(35,5,5,9,B);vtube(36,2-Math.round(opened(s)),3,6,L);
      spoke(37,4,4,4,turn(s),K,2);
      box(43,8,5,9,I);R(46,10,2,5,K[0]);
      p.gauge(17,10,4,.2+.6*opened(s));
    },fx(p,s){jet(p,s,47,12);}},
    {name:'配重排汽阀',note:'长柄压住锥阀，配重抬起时粗短弯嘴排汽。',draw(p,s) {
      const {I,L,B,K,O,poly,ball,box,htube,vtube,beam,stud,R}=p;
      feet(p,6,31);
      // 安全阀的长杠杆、重锤和裸露阀杆，在实机大小仍能读出支点。
      htube(2,13,34,7,I);flange(p,2,11,11);flange(p,29,11,11);
      poly([[30,8],[34,5],[44,5],[47,8],[47,17],[41,17],[40,12],[34,12]],L);
      R(44,8,4,6,K[0]);vtube(15,8,8,9,B);box(13,13,12,4,I);
      const d=Math.round(3*opened(s));
      beam(8,5,32,5-d,3,K);beam(18,6,18,11,3,L);
      box(3,3,8,8,O);box(4,3,2,8,I);stud(18,5);stud(31,5-d);
      R(21,17,6,1,L[3]);
    },fx(p,s){jet(p,s,47,10,1.3);}},
    {name:'包布弯管',note:'麻布保温管从低处拱起，横置阀轮开启排汽。',draw(p,s) {
      const {I,L,B,K,O,poly,box,htube,vtube,beam,spoke,R,line}=p;
      feet(p,4,32);
      // 蒸汽主管外的浅色包布只包弯段，法兰与短出嘴仍是锻铁。
      poly([[3,19],[3,8],[8,3],[27,3],[34,9],[34,17],[29,20],[24,16],[24,12],[21,9],[13,9],[10,12],[10,19]],O);
      for(const x of [5,10,15,20,25,30]) line(x,5,x+4,9,1,p.P.steam[1]);
      vtube(2,13,10,7,I);htube(27,10,20,8,I);
      flange(p,29,8,12);flange(p,41,9,10);
      box(44,10,4,8,L);R(46,12,2,4,K[0]);
      vtube(35,7,4,7,B);spoke(37,6,5,4,turn(s),K,2);
      p.stud(33,20,K);p.stud(6,21,K);
    },fx(p,s){jet(p,s,47,14);}},
    {name:'双筒汇汽架',note:'两只箍桶各供一路蒸汽，侧边三通阀汇成粗束。',draw(p,s) {
      const {I,L,B,K,O,poly,box,htube,vtube,beam,spoke,stud,R}=p;
      feet(p,6,27);
      // 两个独立卧罐和环抱鞍座，外形取小型蒸汽机械的蓄汽筒。
      for(const y of [3,12]) {
        poly([[3,y+2],[7,y],[25,y],[28,y+2],[28,y+6],[25,y+8],[7,y+8],[3,y+6]],I);
        htube(7,y+1,18,6,L);box(10,y,3,8,K);box(23,y,3,8,I);
        htube(27,y+2,8,4,B);p.px(5,y+3,L[3]);
      }
      vtube(32,5,6,13,B);htube(34,9,13,6,I);flange(p,39,7,10);
      R(46,10,2,4,K[0]);beam(31,19,41,21,3,K);
      spoke(35,11,4,4,turn(s),B,2);stud(29,21,K);
    },fx(p,s){jet(p,s,47,12,1.6);}},
    {name:'锥管注汽座',note:'细长锥管露在木枕上，阀柄转动后收束喷汽。',draw(p,s) {
      const {I,L,B,K,O,poly,box,htube,vtube,beam,spoke,stud,R}=p;
      // Giffard 给水喷射器只作为喷嘴、混合管和接管外形参考。
      // 游戏用它朝外排汽，作用并未声称是原历史机器的车辆推进用途。
      p.planks(1,18,46,6);box(7,14,6,7,I);box(32,15,5,6,I);
      poly([[10,7],[16,5],[22,5],[28,9],[39,10],[46,12],[46,15],[37,17],[28,17],[20,19],[13,17],[10,13]],B);
      htube(2,7,12,10,O);flange(p,3,5,14);flange(p,12,4,16);
      R(20,8,7,1,L[3]);R(33,11,11,1,L[3]);R(44,12,4,4,K[0]);
      vtube(20,1,5,7,I);box(18,0,9,3,B);
      beam(23,4,30,3-Math.round(opened(s)*2),2,K);stud(23,3);
      stud(8,20,K);stud(34,20,K);
    },fx(p,s){jet(p,s,47,14,.65);}}
  ]);

  function base(p,w=22) {
    p.planks(1,42,w,6);
    p.box(2,39,w-2,6,p.I);
    p.stud(4,44,p.K);p.stud(w-2,44,p.K);
  }
  // 烟箱炉门按进气量轻开，叶片移位与浓烟同拍，不增加灯光效果。
  function draft(p,s,x,y,w=10,h=10) {
    p.box(x,y,w,h,p.K);
    const d=Math.round(opened(s)*2);
    p.R(x+2,y+2,w-4,h-4,p.K[1]);
    for(let j=0;j<2;j++) p.R(x+2,y+2+j*3+d,w-4,1,p.I[2]);
    p.stud(x+w-2,y+Math.floor(h/2),p.B);
  }
  SA.Foundry.add('smoke',[
    {name:'斜船烟囱',note:'拉索拴住后倾船烟囱，底部调风门加浓烟流。',draw(p,s) {
      const {I,L,B,K,O,poly,box,beam,vtube,line,R,stud}=p;
      // 十九世纪轮船斜烟囱，铁箍和前后拉索同时接到承台。
      base(p);box(5,31,16,12,I);
      line(8,9,3,40,1,O[1]);line(15,13,22,40,1,K[3]);
      poly([[4,4],[13,2],[21,31],[19,35],[12,35]],I);
      poly([[6,4],[10,4],[18,31],[15,32]],K);
      beam(5,11,15,8,3,B);beam(9,24,19,21,3,K);
      poly([[2,3],[12,0],[15,4],[4,7]],K);
      R(5,3,6,1,p.P.steam[0]);draft(p,s,8,33,11,9);
      stud(3,40);stud(21,40);
    },fx(p,s){plume(p,s,8,2,-3);}},
    {name:'菱罩火星筒',note:'宽菱罩拦住火星，下方拉杆收窄进气口。',draw(p,s) {
      const {I,L,B,K,O,poly,box,beam,vtube,line,R,stud}=p;
      // 早期铁路机车的火星捕集罩，宽肩网罩与细腰烟管形成大剪影差。
      base(p);box(5,32,14,10,I);vtube(8,18,8,18,I);
      poly([[10,2],[14,2],[22,10],[20,16],[15,21],[8,21],[3,16],[1,10]],I);
      poly([[9,5],[14,5],[19,11],[17,16],[7,16],[4,11]],K);
      for(const y of [8,11,14]) R(5,y,14,1,I[2]);
      for(const x of [8,13,17]) R(x,6,1,10,I[1]);
      box(8,0,8,4,K);beam(7,21,17,21,3,B);
      beam(18,24,19,35,2,B);stud(18,25+opened(s)*2);draft(p,s,7,33,10,8);
    },fx(p,s){plume(p,s,12,1,1);}},
    {name:'铸炉长烟管',note:'铸铁小炉托着细长烟管，炉门开合带动调风片。',draw(p,s) {
      const {I,L,B,K,O,poly,box,beam,vtube,htube,R,stud}=p;
      // 田野炊事炉和早期铸铁煤炉，四只短足、炉肩与折沿烟帽。
      base(p);box(4,38,5,6,K);box(15,38,5,6,K);
      poly([[5,23],[9,20],[17,20],[20,24],[20,38],[4,38],[4,27]],I);
      vtube(10,6,6,17,K);vtube(11,5,4,18,I);
      htube(8,5,10,3,B);htube(9,16,9,3,I);
      const y=2-Math.round(opened(s));
      beam(12,y+1,12,6,2,I);poly([[5,y+2],[9,y],[17,y],[20,y+2],[20,y+4],[5,y+4]],K);
      draft(p,s,7,25,10,10);p.R(8,36,9,1,K[0]);
      R(6,22,12,1,L[3]);stud(18,37);
    },fx(p,s){plume(p,s,12,2);}},
    {name:'机车矮烟箱',note:'铆接圆烟箱配短粗烟囱，外置摇柄开闭风门。',draw(p,s) {
      const {I,L,B,K,O,poly,box,beam,vtube,htube,ball,R,stud,ring}=p;
      // 蒸汽机车烟箱侧剖轮廓，圆形检修门和矮烟囱组成宽底低重心。
      base(p);box(4,36,16,7,I);
      poly([[3,23],[6,19],[17,19],[22,24],[22,34],[18,39],[6,39],[2,34]],I);
      ball(12,29,10,I);ball(12,29,8,K);ring(12,29,7,I[2]);
      beam(6,29,18,29,3,I);beam(12,23,12,35,3,I);stud(12,29,B);
      vtube(8,8,9,15,I);htube(6,7,13,4,K);htube(5,4,15,4,I);
      R(8,5,9,2,K[0]);box(8,16,10,4,B);
      const d=Math.round(2*opened(s));beam(19,32,21,20-d,2,B);ball(21,20-d,2,K);
      stud(5,36);stud(18,36);
    },fx(p,s){plume(p,s,12,5,2);}},
    {name:'油桶热烟塔',note:'铁箍油桶沿细管滴油，烟塔上方弯嘴排出浓烟。',draw(p,s) {
      const {I,L,B,K,O,poly,box,beam,vtube,htube,R,stud}=p;
      // 舰用热烟道喷油法的车用拟制。桶、滴油管和高烟箱保持可见。
      base(p);box(3,38,18,5,I);
      poly([[13,10],[17,7],[21,9],[23,14],[23,38],[13,38]],I);
      box(14,16,9,3,K);box(14,31,9,3,I);draft(p,s,15,23,7,8);
      vtube(16,5,6,10,K);htube(11,3,10,6,I);R(11,4,3,4,K[0]);
      poly([[1,23],[4,21],[9,21],[12,24],[12,35],[9,38],[3,38],[1,35]],O);
      box(1,25,11,3,I);box(1,33,11,3,K);
      vtube(5,17,3,7,B);htube(6,17,10,3,B);vtube(13,18,3,9,B);
      const d=Math.round(2*opened(s));beam(8,17,8+d,14,2,K);stud(8+d,14);
      p.R(7,29,3,3,K[0]);p.R(7,29,2,1,L[3]);
    },fx(p,s){plume(p,s,12,5,-2);}}
  ]);

  // 两只汽筒共用一根竖管和短喷口，双鞍座与底梁把喷流反力传给车体。
  SA.Foundry.fitted.booster={
    name:'双筒汇汽架',note:'双汽筒经一根共管向前放汽，底部钢座直接固定在车体。',
    draw(p,s) {
      const {I,L,K,B,box,poly,htube,vtube,beam,disc,R}=p;
      box(2,21,44,3,I);
      for(const x of [8,24]) box(x,5,4,18,K);
      for(const y of [2,12]) {
        poly([[2,y+2],[5,y],[26,y],[29,y+2],[29,y+6],[26,y+8],[5,y+8],[2,y+6]],I);
        R(6,y+2,19,1,I[3]);htube(27,y+2,9,4,L);
      }
      vtube(32,5,5,13,I);htube(35,9,13,6,I);box(43,8,4,8,L);
      R(46,10,2,4,K[0]);
      // 单个短阀柄保持开合可读，铜色只用于这个操作点。
      const valve=38-Math.round(opened(s)*3);
      beam(34,8,valve,5,3,B);disc(valve,5,1.5,B[2]);disc(34,8,2,K[0]);
    },fx(p,s){jet(p,s,47,12,1.6);}
  };

  // 火星罩用宽菱形与细烟管识别，罩内只留两道粗筛缝，原寸下避免网格噪点。
  SA.Foundry.fitted.smoke={
    name:'菱罩火星筒',note:'宽菱罩收住火星，细烟管与铸铁风门座连成整体。',
    draw(p,s) {
      const {I,K,B,poly,box,vtube,htube,R}=p;
      box(2,43,20,5,I);box(6,33,12,11,I);vtube(8,19,8,17,I);
      poly([[9,3],[15,3],[23,11],[20,18],[15,23],[9,23],[3,18],[1,11]],I);
      poly([[9,6],[15,6],[20,12],[17,18],[7,18],[4,12]],K);
      R(6,10,12,2,I[2]);R(6,15,12,2,I[2]);
      htube(8,1,8,4,K);htube(7,22,10,3,B);
      box(8,35,8,6,K);R(10,37+Math.round(opened(s)),4,1,I[2]);
    },fx(p,s){plume(p,s,12,1,1);}
  };
})();
