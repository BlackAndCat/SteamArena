// 车尾布雷器与高压水炮。前者给整颗雷留出下落通道，后者的水窗和阀芯保持语义色。
// 一格 24 像素，所有活动连接点都取整，炮管以耳轴为圆心在原生分辨率上重新描边。
(() => {
  const F = SA.Foundry, tau = 2 * Math.PI;
  const part = (v, a, b) => Math.max(0, Math.min(1, (v-a)/(b-a)));
  const press = s => part(s.phase,.12,.35) * (1-part(s.phase,.64,.88));

  // 雷体为带撞针的扁球。铜腰带和火帽随之落下，投放后才亮起火帽。
  function mine(p, x, y, live = false) {
    const {D,L,B,T,R,ball,htube,px,P} = p;
    x = Math.round(x); y = Math.round(y);
    R(x-1,y-7,2,14,L[0]); R(x-7,y-1,14,2,L[0]);
    for (const i of [-1,1]) for (const j of [-1,1]) R(x+i*5-1,y+j*5-1,2,2,L[2]);
    ball(x,y,6,D); htube(x-6,y-1,12,3,T);
    R(x-2,y-7,4,2,B[1]); R(x-1,y-7,2,1,live ? P.fire[3] : B[3]);
    px(x-3,y-3,L[3]); px(x-2,y-4,L[3]); R(x-1,y-1,2,2,B[3]);
  }
  // 五种卸载路径共享重力段。导轨末端已在车尾之外，避免雷穿过下层履带。
  function drop(p,s,x,y,kick=0) {
    const d = part(s.phase,.43,.71);
    if (s.phase>.94) return;
    // 雷体下缘在 y=95 停稳。投完保留数帧，便于正对着履带检查落点。
    mine(p,x-(x+11)*Math.min(1,d*1.6),y+(89-y)*d*d-kick*4*d*(1-d),d>.01);
  }
  function strut(p,x,y,X,Y,w,c) {
    p.line(x,y,X,Y,w,c[0]); p.line(x,y,X,Y,w-2,c[2]);
    p.line(x,y-1,X,Y-1,1,c[3]);
  }
  // 舰艉的锚雷取凸出的触角、大铆缝和扁系环。投放装置与雷体分别运动。
  function horn(p,x,y,r) {
    const {K,T,B,I,L,beam,ball,R,px,line}=p;
    x=Math.round(x); y=Math.round(y);
    for(const side of [-1,1]) {
      const u=x+side*(r-1);
      beam(x+side*(r-4),y-r+3,u,y-r,3,I);px(u,y-r-1,L[3]);
      R(x+side*r-1,y-3,3,3,K[0]);px(x+side*r-1,y-3,B[2]);
    }
    R(x-1,y-r-2,3,5,I[0]);R(x-1,y-r-2,2,2,B[2]);
    ball(x,y,r,K);
    line(x-r+2,y-3,x-4,y-r+2,1,I[3]);
    R(x-r,y-1,r*2,3,T[0]);R(x-r+1,y-1,r*2-2,1,T[3]);
    for(let i=-r+3;i<r-1;i+=4) px(x+i,y,B[2]);
    R(x-2,y+r-1,4,2,I[0]);R(x-1,y+r-1,2,1,L[2]);
  }
  // 过舷时先让开车架，雷心越过尾缘才加速落地。所有机构共享地平线。
  function release(p,s,x,y,r) {
    const t=part(s.phase,.43,.78);
    if(s.phase<=.94) horn(p,x-(x+12)*Math.min(1,t*2.5),y+(95-r-y)*t*t,r);
  }
  function roller(p,x,y,r,a) {
    p.ball(x,y,r,p.K);p.ring(x,y,r-1,p.I[2]);
    p.line(x-r+2,y,x+r-2,y,1,p.O[3]);p.spoke(x,y,r-1,4,a,p.I,2);
  }
  F.add('mine', [
    {name:'棘轮雷鼓',kept:true,note:'三爪鼓逆转一档，尾爪张开，单雷滚下。',draw(p,s) {
      const {B,I,L,D,box,ball,gear,disc,ring,rivet} = p;
      const d=part(s.phase,.1,.43), a=(1-d)*tau/3;
      box(25,39,22,8); strut(p,34,42,23,21,8,I);
      disc(22,22,19,D[1]); ring(22,22,19,L[3]); ring(22,22,17,B[1]);
      for(let k=0;k<3;k++){
        const b=a+k*tau/3+Math.PI*.78, x=22+Math.round(14*Math.cos(b)), y=22+Math.round(14*Math.sin(b));
        strut(p,22,22,x,y,6,B); ball(x,y,8,I);
        if(k===0 && s.phase>=.43) drop(p,s,x,y);
        else mine(p,x,y);
      }
      gear(22,22,9,12,a,B); ball(22,22,4,L);
      box(39,24,7,18,D); rivet(41,27); rivet(41,37);
    }},
    // 1918 年北海布雷所用的有轮锚箱和甲板轨道。游戏落雷后锚车回收。
    {name:'锚车尾轨',note:'角铁锚车沿双轨后送，到舷边掀开止轮爪。',draw(p,s) {
      const {K,I,L,O,B,box,beam,htube,stud,planks}=p;
      const z=part(s.phase,.14,.43)-part(s.phase,.68,.97), x=22-Math.round(10*z);
      planks(1,39,46,8);htube(0,36,48,5,L);stud(5,43);stud(39,43);
      beam(43,37,43,16,5,I);beam(33,37,43,24,4,K);
      p.vtube(41,9,5,14,O);box(40,7,7,5,I);p.line(x,25,42,18,2,K[0]);
      box(x-11,21,23,12,I);planks(x-8,23,17,7);
      box(x-9,20,4,13,K);box(x+6,20,4,13,K);
      roller(p,x-7,33,5,z*3);roller(p,x+7,33,5,z*3);
      if(s.phase<.43) horn(p,x,13,10); else release(p,s,x,13,10);
      beam(x-10,25,x-10-Math.round(4*z),17+Math.round(6*z),4,B);
      stud(x-10,25);stud(x+8,25);
    }},
    // 木桅起重机，斜拉索受力，吊索从滑轮通到缆鼓。
    {name:'索吊水雷架',note:'斜桁挂一只滑轮，卷筒松缆让悬雷越过尾缘。',draw(p,s) {
      const {O,B,K,I,beam,box,line,stud,planks}=p;
      const z=part(s.phase,.13,.43)-part(s.phase,.57,.88), len=Math.round(z*9);
      planks(21,40,26,8);beam(34,4,34,41,7,O);beam(34,19,44,41,5,I);
      beam(8,9,33,30,5,O);beam(6,8,35,8,5,I);
      line(6,7,34,1,2,K[0]);line(7,6,34,1,1,O[3]);line(34,1,45,37,2,K[0]);
      line(9,6,32,31,1,B[1]);line(9,7,9,16+len,2,K[0]);line(10,7,10,16+len,1,p.L[2]);
      roller(p,9,8,5,len);box(7,14+len,6,4,B);stud(34,8);
      if(s.phase<.43) horn(p,10,25+len,8);else release(p,s,10,34,8);
      roller(p,32,33,9,len*.3);p.htube(21,39,20,4,I);stud(41,42);
    }},
    // 低矮双层木甲板，后门与放行压杆联动。
    {name:'双层舷门',note:'上层存雷，下层尾门放平，木托顺坡滑出。',draw(p,s) {
      const {planks,I,K,O,B,beam,box,stud,htube}=p;
      const z=part(s.phase,.18,.41)-part(s.phase,.72,.93);
      planks(3,40,44,8);beam(42,4,42,41,7,O);beam(23,7,23,41,4,K);
      beam(36,40,43,26,5,I);planks(5,17,37,6);htube(4,21,39,3,I);
      horn(p,14,10,7);horn(p,32,10,7);horn(p,33,32,7);
      release(p,s,14-Math.round(z*4),32,7);
      for(const x of [5,23,42]) {box(x-2,14,5,9,I);stud(x,19);stud(x,43);}
      beam(5,40,5-15*Math.sin(z*1.65),40-14*Math.cos(z*1.65),4,O);
      p.ball(5,40,4,I);stud(5,40,B);
    }},
    // 舰尾抛投装置的架空改装，厚木斗绕下角的销轴翻转。
    {name:'摇篮抛架',note:'铰接木斗抬起内沿，钢缆牵住空斗再回座。',draw(p,s) {
      const {K,I,L,O,B,beam,box,line,poly,stud,planks}=p;
      const z=part(s.phase,.13,.43)-part(s.phase,.62,.94), dy=Math.round(18*z);
      planks(2,39,45,8);beam(41,6,41,40,7,I);beam(28,40,41,22,5,O);
      line(41,7,32-dy*.45,34-dy,2,K[0]);line(42,7,33-dy*.45,34-dy,1,B[2]);
      roller(p,41,7,6,z*4);roller(p,39,35,7,z*4);
      if(s.phase<.43) horn(p,20-dy*.55,21-dy*.4,11); else release(p,s,10,14,11);
      const x=33-Math.round(dy*.45);
      poly([[3,23],[9,27],[x,27-dy],[x+2,36-dy],[9,39],[3,35]],O);
      beam(6,30,x,30-dy,3,I);beam(x-2,34-dy,x-1,24-dy,4,I);
      box(5,34,10,9,K);p.ball(10,35,5,I);stud(10,35);stud(x,30-dy);
    }}
  ]);

  // 皮水带、锥形黄铜水枪和露出的泵头给出用途。仅水位管与出水处使用少量水色。
  function hose(p,points) {
    for(let i=1;i<points.length;i++) {
      p.line(...points[i-1],...points[i],4,p.K[0]);
      p.line(...points[i-1],...points[i],2,p.O[2]);
      p.line(points[i-1][0],points[i-1][1]-1,points[i][0],points[i][1]-1,1,p.O[3]);
    }
  }
  function branch(p,s,x,y,w=3) {
    const {K,L,B,I,W,beam,poly,stud,ball,line,px}=p;
    const len=47-x, c=Math.cos(s.angle), h=Math.sin(s.angle);
    const at=(d,r=0)=>[Math.round(x+d*c+r*h),Math.round(y-d*h+r*c)];
    // 长细水枪逐渐收口，法兰和枪口跟随俯仰，喷口对准试水台的水束。
    poly([at(0,-w),at(5,-w),at(len-4,-2),at(len,-2),at(len,2),at(len-5,2),at(4,w),at(0,w)],B);
    line(...at(3,1-w),...at(len-2,-1),1,B[3]);line(...at(5,w-1),...at(len-3,1),1,B[1]);
    beam(...at(5,-w),...at(5,w),3,I);beam(...at(len-2,-2),...at(len-2,1),3,K);
    ball(x,y,w+1,I);stud(x,y);line(...at(len-1),...at(len),1,W[3]);
  }
  // 从水枪末端独立绘水，剪影和六档对照不会把水滴误识别成金属。
  function jet(p,s) {
    if(s.phase<.35||s.phase>.68) return;
    const c=Math.cos(s.angle),h=Math.sin(s.angle),l=47-this.pivot;
    const at=(d,r=0)=>[Math.round(this.pivot+d*c+r*h),Math.round(this.bore-d*h+r*c)];
    const reach=24*part(s.phase,.35,.39)*part(s.phase,.68,.63);
    p.line(...at(l+1),...at(l+reach),3,p.W[1]);
    p.line(...at(l+1,-1),...at(l+reach,-1),1,p.W[3]);
    p.line(...at(l+1),...at(l+reach),1,p.W[2]);
    for(let i=0;i<8;i++) {
      const d=(i*.37+s.phase*13)%1;
      p.px(...at(l+d*reach,(i%2?1:-1)*(2+d*d*4)),p.W[3]);
    }
  }
  function sight(p,x,y,h,s) {
    p.R(x-1,y-1,4,h+2,p.K[0]);p.R(x,y,2,h,p.W[0]);
    const d=Math.round(press(s)*(h-2));
    p.R(x,y+d,2,h-d,p.W[2]);p.R(x,y+d,2,1,p.W[3]);
  }
  F.add('water',[
    // 梅里韦瑟式蒸汽消防车。小烟道、立式锅炉和木辐轮压缩到一个炮位。
    {name:'立炉消防车',note:'立炉架在木辐轮上，外露小泵把水送入铜枪。',pivot:29,bore:11,fx:jet,draw(p,s) {
      const {O,B,I,K,L,htube,vtube,ball,planks,box,beam,spoke,stud}=p;
      const y=9+Math.round(2*press(s)*Math.sin(12*tau*s.phase));
      planks(1,15,35,6);vtube(7,1,6,8,K);htube(6,0,8,3,I);
      ball(10,10,7,I);vtube(3,8,14,9,I);htube(3,7,14,3,B);htube(3,14,14,3,K);
      sight(p,12,10,4,s);vtube(19,8,6,10,B);
      beam(18,6,25,y,3,K);vtube(23,y,3,17-y,L);stud(23,y);
      htube(20,12,11,5,I);branch(p,s,this.pivot,this.bore);
      spoke(9,18,6,6,0,O,2);spoke(30,19,5,6,0,O,2);
    }},
    // 消防船甲板水炮。沉重的鹅颈转弯接上供水立管，长柄配平枪头。
    {name:'甲板水龙',note:'铸铁弯管从甲板下取水，尾部长柄带动枪头。',pivot:21,bore:8,fx:jet,draw(p,s) {
      const {B,O,K,L,I,vtube,htube,beam,ball,planks,stud}=p;
      planks(8,20,29,4);htube(12,17,21,5,I);
      vtube(15,11,12,9,K);htube(13,14,16,4,B);
      beam(19,16,14,11,7,I);beam(14,11,17,7,7,I);beam(17,7,23,7,7,I);
      const dy=Math.round(16*Math.sin(s.angle));
      beam(3,3+dy,17,6,3,K);beam(2,3+dy,10,4+dy,4,O);
      branch(p,s,this.pivot,this.bore,4);
      const a=press(s)*2; ball(27,16,5,K);p.ring(27,16,4,B[2]);
      for(let i=0;i<3;i++)p.line(27,16,26.5+Math.cos(a+i*tau/3)*4,15.5+Math.sin(a+i*tau/3)*4,1,B[3]);
      stud(27,16);p.R(18,16,3,2,p.W[2]);
    }},
    // 人力往复泵，横杠两边轮流压动泵柱。上方空气室用于平顺出水。
    {name:'双杠手压泵',note:'长杠两端交替起落，两只泵柱共用铜气室。',pivot:32,bore:14,fx:jet,draw(p,s) {
      const {B,I,K,O,L,planks,beam,htube,vtube,stud,ball}=p;
      const d=Math.round(3*Math.sin(tau*s.phase*5)*press(s));
      planks(2,13,31,11);htube(1,12,33,4,I);
      for(const i of [-1,1]) {
        const x=15+i*8;vtube(x-2,6+i*d,4,10-i*d,L);
        vtube(x-2,13,5,10,K);stud(x,19);
      }
      vtube(13,5,5,12,I);beam(2,6-d,28,6+d,4,O);stud(15,6);
      ball(27,11,5,B);vtube(23,10,8,9,B);htube(22,16,11,4,I);
      branch(p,s,this.pivot,this.bore);sight(p,14,16,5,s);
    }},
    // 消防船水带卷盘。皮管沿盘缘绕行，前端留可见的软管弯头。
    {name:'卷带消防枪',note:'盘好的皮水带从上缘引出，跨过木托接上长枪。',pivot:27,bore:9,fx:jet,draw(p,s) {
      const {K,L,B,O,I,beam,ball,disc,ring,stud,planks}=p;
      planks(1,19,35,5);beam(30,19,27,8,6,I);beam(21,21,26,10,4,O);
      hose(p,[[9,4],[18,3],[25,6],[27,9]]);
      ball(11,12,11,K);disc(11,12,9,O[2]);
      for(const r of [3,5,7,9]) ring(11,12,r,O[0]);
      ring(11,12,10,L[2]);
      const a=press(s)*1.8;
      for(let i=0;i<3;i++) beam(11,12,10.5+9*Math.cos(a+i*tau/3),11.5+9*Math.sin(a+i*tau/3),3,I);
      ball(11,12,4,B);stud(11,12,K);sight(p,26,14,4,s);
      branch(p,s,this.pivot,this.bore);
    }},
    // 三缸船泵取自十九世纪消防船的蒸汽泵组。三根柱塞相差三分之一周。
    {name:'三缸船泵',note:'三根柱塞轮流压水，顶上的共管接到喷嘴。',pivot:30,bore:7,fx:jet,draw(p,s) {
      const {I,L,B,O,K,htube,vtube,box,beam,stud}=p;
      box(1,18,32,6,I);htube(2,2,28,5,K);beam(26,4,30,7,5,I);
      // 铸铁机架承担泵头，三根柱塞只传递运动。各曲柄销绕共用曲轴交替起落。
      vtube(1,5,3,15,I);vtube(28,7,4,14,I);htube(2,16,29,4,K);
      for(let j=0;j<3;j++){
        const a=tau*(j/3+s.phase*4),x=6+j*9,d=Math.round(2*Math.cos(a));
        vtube(x-3,5,7,9,I);htube(x-4,6,9,3,B);
        const pin=x+Math.round(2*Math.sin(a));
        beam(x,11,pin,17+d,3,L);beam(x,17,pin,17+d,3,O);stud(pin,17+d);
        if(j===0) sight(p,5,9,4,s);
      }
      stud(3,21,I);stud(29,21,I);
      branch(p,s,this.pivot,this.bore);
    }}
  ]);

  // 03D 只画两层托轨、舷门和四枚雷。先让底层前雷滚出整段舷门，再离轨下落。
  F.fitted.mine={
    name:'双层舷门',note:'四枚雷分两层排放。下层舷门放平，单雷越过车尾落地。',
    draw(p,s) {
      const {I,L,D,B,box,ball,beam,R}=p;
      const gate=part(s.phase,.17,.38)-part(s.phase,.72,.91);
      const roll=part(s.phase,.35,.55), fall=part(s.phase,.55,.8);
      box(40,4,7,43,I); box(3,18,42,5,I); box(2,41,45,7,I);
      // 炉黑雷壳只留一道弧光，黄铜集中在顶部触帽。
      function charge(x,y) {
        R(x-2,y-10,4,4,D[0]); R(x-1,y-10,2,2,B[2]);
        for(const d of [-1,1]) beam(x+4*d,y-4,x+6*d,y-6,3,I);
        ball(x,y,8,D); p.line(x-5,y-2,x-2,y-5,2,L[2]);
        R(x-7,y,14,2,I[2]);
      }
      charge(12,10); charge(31,10); charge(31,33);
      beam(4,42,4-12*Math.sin(gate*1.65),42-12*Math.cos(gate*1.65),4,I);
      p.disc(4,42,3,D[0]); p.disc(4,42,1.5,L[2]);
      if(s.phase<.95) charge(13-Math.round(29*roll),33+Math.round(55*fall*fall));
    }
  };

  // 04 消防船水龙的三种枪口。长锥、短喷筒和束口直管都收在 x=47，
  // 枪口轴线与试水台、喷流共用同一对耳轴坐标，车体以下供水机构留在车内。
  function monitor(p,s,v,kind) {
    const {I,L,B,D,W,poly,line,disc}=p, x=v.pivot,y=v.bore,len=47-x;
    const c=Math.cos(s.angle),h=Math.sin(s.angle);
    const at=(d,r=0)=>[Math.round(x+d*c+r*h),Math.round(y-d*h+r*c)];
    const wide=kind===1?4:2, metal=kind===0?B:L;
    poly([at(0,-4),at(6,-4),at(len-5,-wide),at(len,-wide),at(len,wide),at(len-5,wide),at(6,4),at(0,4)],metal);
    line(...at(4,-3),...at(len-3,1-wide),1,metal[3]);
    p.beam(...at(len-4,-wide),...at(len-4,wide-1),3,kind===0?I:B);
    line(...at(len-1,-wide+1),...at(len-1,wide-1),2,D[0]);
    line(...at(len-1),...at(len),1,W[3]);
    disc(x,y,4,D[0]); disc(x,y,3,I[3]); disc(x,y,2,D[2]);
  }
  // 水窗随出水而降低，浅色水线即使在最低水位仍可见。
  function glass(p,s,x,y,w,h) {
    const cut=Math.round(press(s)*(h-3));
    p.R(x-1,y-1,w+2,h+2,p.D[0]); p.R(x,y,w,h,p.W[0]);
    p.R(x,y+cut,w,h-cut,p.W[2]); p.R(x,y+cut,w,1,p.W[3]);
  }
  F.fitted.water=[
    {name:'鹅颈水龙',note:'从车内接水，粗弯管托起长铜枪。',pivot:18,bore:6,fx:jet,draw(p,s) {
      const {I,L,D,poly,box}=p;
      box(5,19,25,5,I);
      // 弯头的内孔留空，不用管夹和铆钉标注水路。
      poly([[11,20],[11,17],[5,13],[5,7],[10,2],[19,2],[19,10],[13,10],[20,15],[20,20]],I);
      p.line(8,7,11,4,2,L[3]); box(9,17,14,4,D);
      monitor(p,s,this,0); p.disc(18,6,2,p.W[2]);
    }},
    {name:'卧罐短喷炮',note:'卧式蓄水罐贴着车顶，低位短喷筒直接接罐。',pivot:29,bore:11,fx:jet,draw(p,s) {
      const {I,L,D,box,poly}=p;
      box(4,19,27,5,D);
      poly([[1,8],[6,3],[23,3],[30,8],[30,16],[25,21],[6,21],[1,16]],I);
      box(9,1,10,4,L);glass(p,s,7,8,14,8);
      // 两道端箍收住卧罐，水窗留出罐顶的空气层。
      p.vtube(4,5,3,14,D);p.vtube(21,4,4,16,D);p.R(8,8,12,1,D[1]);
      monitor(p,s,this,1);
    }},
    {name:'气室柱泵',note:'立式气室平稳供水，细长水枪从罐腰引出。',pivot:19,bore:13,fx:jet,draw(p,s) {
      const {I,L,D,box,ball,vtube}=p;
      ball(11,9,9,L); vtube(2,8,18,13,I);
      box(1,19,22,5,D);box(2,7,18,4,I);glass(p,s,7,11,6,7);
      monitor(p,s,this,2);
    }},
    {name:'卷盘水枪',note:'供水软管绕成一只大环，枪座与卷盘并排固定。',pivot:26,bore:6,fx:jet,draw(p,s) {
      const {I,L,D,disc,beam,box}=p;
      box(3,20,31,4,I);beam(25,20,26,7,7,I);
      p.htube(11,2,17,7,I);
      disc(11,12,11,D[0]);disc(11,12,9,I[3]);disc(11,12,7,D[1]);
      disc(11,12,5,p.W[1]);disc(11,12,3,D[0]);
      const a=press(s)*1.7;beam(11,12,11+5*Math.cos(a),12+5*Math.sin(a),3,L);
      monitor(p,s,this,0);
    }},
    {name:'双柱压水机',note:'两根柱塞交替压水，水流经底管进入前喷筒。',pivot:30,bore:13,fx:jet,draw(p,s) {
      const {I,L,D,beam,box,vtube}=p;
      box(1,18,33,6,I); vtube(26,11,8,10,D);
      const d=Math.round(3*Math.sin(tau*s.phase*5)*press(s));
      for(const sign of [-1,1]) {
        const x=13+sign*7; vtube(x-2,5+d*sign,4,10-d*sign,L);
        box(x-5,10,10,11,I);glass(p,s,x-2,13,4,5);
      }
      beam(4,5-d,22,5+d,4,I);p.disc(13,5,3,D[0]);p.disc(13,5,1.5,L[3]);
      monitor(p,s,this,1);
    }}
  ];
})();
