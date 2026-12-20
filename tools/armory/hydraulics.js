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
  F.add('mine', [
    {name:'棘轮雷鼓',note:'三爪鼓逆转一档，尾爪张开，单雷滚下。',draw(p,s) {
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
    {name:'双闸落井',note:'上闸托住后两枚，底闸抽回让首枚滑出。',draw(p,s) {
      const {B,D,L,I,box,vtube,htube,poly,gear,rivet} = p;
      const z=Math.round(11*press(s)), f=Math.round(14*part(s.phase,.69,.91));
      box(4,2,23,4); vtube(5,6,4,27); vtube(23,6,4,35); box(9,5,14,33,D);
      poly([[24,9],[39,15],[44,40],[23,40]],I);
      vtube(33,12,6,26,B); box(30,19,12,5,L); box(24,38,23,9);
      for (const y of [10,24]) mine(p,16,y+f);
      if (f>9) mine(p,16,10);
      drop(p,s,15,38);
      htube(3,3,26,4,B); htube(21-z,30,13,3,B); htube(7+z,45,22,3,L);
      gear(33,33,9,12,z/6,B); rivet(41,42);
    }},
    {name:'斜轨链仓',note:'三枚沿开口链轨后送，末端导轮逐枚放行。',draw(p,s) {
      const {D,I,L,B,box,gear,poly,rivet} = p;
      const d=part(s.phase,.43,.75);
      poly([[6,36],[42,3],[46,9],[45,41],[32,46],[11,43]],D);
      box(16,40,31,7,I); strut(p,8,30,36,4,5,I);
      strut(p,12,42,44,13,6,L);
      drop(p,s,10,33);
      for(let k=0;k<3;k++) {
        const x=10+(k+1-d)*12, y=33-(k+1-d)*11;
        if(x<=41) mine(p,x,y);
      }
      strut(p,5,40,41,7,3,B); gear(12,39,6,8,d*Math.PI,B);
      gear(37,32,9,12,-d*Math.PI,I); rivet(42,42);
    }},
    {name:'折臂吊架',note:'悬臂越过尾缘，钢索下放，夹钳向两边松开。',draw(p,s) {
      const {I,L,D,B,box,ball,line,gear,poly,htube} = p;
      const lift=Math.round(8*press(s)), spread=s.phase>.42&&s.phase<.71?4:0;
      box(25,39,22,8); poly([[25,39],[32,14],[39,14],[46,40]],I);
      strut(p,36,29,26,5,7,L); strut(p,26,5,8,11,6,B); strut(p,35,31,18,9,4,I);
      line(8,10,8,15+lift,2,D[0]); line(9,10,9,15+lift,1,L[3]);
      ball(26,6,5,B); ball(8,11,4,L); gear(35,30,10,12,lift*.2,B);
      const h=15+lift;
      drop(p,s,10,h+10);
      htube(4,h,12,4,I);
      for(const i of [-1,1]) {
        const x=10+i*(6+spread);
        strut(p,10+i*4,h+2,x,h+6,3,L); line(x,h+6,x,h+12,2,B[2]);
      }
      ball(10,h+2,3,B);
    }},
    {name:'簧板弹射床',note:'尾板下压绷紧板簧，越过死点把雷抛出车尾。',draw(p,s) {
      const {B,D,I,L,box,poly,gear,ball,htube,line} = p;
      const a=part(s.phase,.1,.38)-part(s.phase,.38,.44)*2+part(s.phase,.44,.7);
      const y=31+Math.round(7*a);
      poly([[20,33],[27,6],[46,6],[41,38]],D); mine(p,36,13); mine(p,31,27);
      box(24,3,23,4,B); strut(p,45,9,37,34,4,I);
      box(4,41,41,6); htube(2,39,18,4,L);
      for(let j=0;j<3;j++) line(8+j,40,14+j,y,1,B[2]);
      strut(p,4,y,25,34,5,L); strut(p,25,34,38,34+(31-y),5,B);
      if (s.phase<.43) mine(p,11,y-8); else drop(p,s,11,17,13);
      gear(25,35,8,12,a*.55,B); ball(25,35,3,I);
    }}
  ]);

  // 喷管有连续的缩口、护箍及很细的末段，喷嘴的轴线同时决定水流起点。
  function lance(p,s,x,y,len,w,kind) {
    const {I,L,B,W,poly,ball,line,px,P} = p;
    const c=Math.cos(s.angle), h=Math.sin(s.angle);
    const at=(d,r)=>[Math.round(x+d*c+r*h),Math.round(y-d*h+r*c)];
    function pipe(a,b,u,v,k) {
      poly([at(a,-u),at(b,-v),at(b,v),at(a,u)],k);
      line(...at(a+1,-u+1),...at(b-1,-v+1),1,k[3]);
    }
    pipe(0,len-6,w,2,kind%2?B:L);
    pipe(len-8,len-4,3,3,kind%2?L:B);
    pipe(len-4,len,2,1.5,I); line(...at(len-3,0),...at(len-1,0),1,W[3]);
    if(kind===2 || kind===4) pipe(3,7,w+1,w+1,L);
    ball(x,y,w+1,B); ball(x,y,2,I);
    if(s.phase<.35 || s.phase>.68) return;
    const n=part(s.phase,.35,.39)*part(s.phase,.68,.63), l=Math.round(24*n);
    if(!l) return;
    line(...at(len,0),...at(len+l,0),3,W[1]);
    line(...at(len,0),...at(len+l,-1),1,W[3]);
    line(...at(len,0),...at(len+l,0),1,W[2]);
    for(let j=0;j<8;j++){
      const f=(j*.37+s.phase*13)%1;
      px(...at(len+f*l,(j%2?1:-1)*(2+f*f*4)),j%3?W[3]:P.steam[2]);
    }
  }
  // 透明水位窗，压水期间液位下降。窗沿保留一圈暗色，防止与喷管混在一起。
  function glass(p,x,y,w,h,s) {
    const {W,D,R,box} = p;
    box(x,y,w,h,D);
    const d=Math.round((h-4)*press(s)*.6);
    R(x+1,y+2+d,w-2,h-3-d,W[2]); R(x+1,y+1+d,w-2,2,W[3]); R(x+w-2,y+3+d,1,h-4-d,W[1]);
  }
  F.add('water',[
    {name:'杠杆往复泵',note:'泵杆压下活塞，长枪口送出一股细水。',draw(p,s) {
      const {B,L,vtube,htube,box,ball} = p;
      const y=3+Math.round(4*press(s));
      box(3,19,27,5); htube(6,13,24,6,B); vtube(9,y,4,11);
      box(6,9,11,12,B); glass(p,8,10,7,10,s); strut(p,3,y,21,6,4,L);
      vtube(19,6,5,14); ball(21,6,3,B); ball(11,y+1,2,L);
      lance(p,s,24,13,24,3,0);
    }},
    {name:'高箱水枪',note:'高位方箱向下供水，低置喷嘴由阀轮启闭。',draw(p,s) {
      const {I,B,box,vtube,htube,gear} = p;
      vtube(5,10,5,13); vtube(16,9,5,14); box(1,2,22,13,I);
      htube(0,1,24,4,B); glass(p,4,5,16,8,s); box(3,19,19,5);
      htube(14,15,19,6,B); lance(p,s,28,17,19,3,1); gear(14,17,6,8,press(s)*1.2,B);
    }},
    {name:'盘管水龙',note:'大卷盘放松软管，前端短枪跟着支座俯仰。',draw(p,s) {
      const {D,W,B,I,box,ball,ring,gear,vtube,htube} = p;
      box(3,19,32,5); vtube(28,10,6,11); htube(16,7,17,6,W);
      ball(13,12,12,I); ball(13,12,10,D); ring(13,12,9,W[2]); ring(13,12,7,W[3]);
      gear(13,12,7,8,press(s)*2,B); ball(13,12,3,I);
      lance(p,s,29,10,18,4,2);
    }},
    {name:'对置增压缸',note:'上下两缸交替推水，在锥形泵头汇成一束。',draw(p,s) {
      const {L,B,I,box,htube,poly} = p;
      box(10,20,19,4); poly([[15,2],[23,2],[32,10],[32,15],[23,22],[15,22]],I);
      const d=Math.round(2*press(s)*Math.sin(s.phase*48));
      for(const i of [-1,1]) {
        const y=8+i*5;
        htube(2+i*d,y+1,15,5,L); htube(7,y,16,8,B);
        glass(p,10,y+1,10,6,s); box(2+i*d,y,4,7);
      }
      lance(p,s,27,12,21,4,3);
    }},
    {name:'鹅颈消防栓',note:'立管从底座取水，弯头上抬，顶阀随水压旋转。',draw(p,s) {
      const {B,L,W,htube,vtube,ball,gear} = p;
      htube(1,18,26,6,L); vtube(7,6,11,15,B); glass(p,9,9,7,11,s);
      htube(10,3,19,8,W); ball(12,7,7,B); gear(12,7,6,8,press(s)*3,L);
      vtube(21,7,8,15); htube(17,18,17,5,B);
      lance(p,s,25,8,23,4,4);
    }}
  ]);
})();
