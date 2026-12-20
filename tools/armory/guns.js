// 历史机械重绘。外形取自铸炮、木制炮架、滑架与早期手摇排枪，压力驱动是游戏内的改编。
// 这里只登记选稿图，尺寸以 24 像素子格计，炮管围绕同一个耳轴整体转动。
(() => {
  'use strict';
  const F = SA.Foundry, clamp = x => Math.max(0, Math.min(1, x));
  const state = s => ({
    ready: clamp(s.phase / .4),
    kick: s.phase >= .48 && s.phase < .78 ? Math.round(4 * (1 - (s.phase - .48) / .3)) : 0,
    shot: s.phase > .48 && s.phase < .59 ? (s.phase - .48) / .11 : -1
  });

  // 反向采样保留斜置炮管的连续轮廓，金属箍、炮尾球与火焰都共用该坐标。
  function aim(p, s, cx, cy) {
    const angle = -(s.angle || 0), co = Math.cos(angle), sn = Math.sin(angle);
    function surface(test, bounds, ramp) {
      const [x0, y0, x1, y1] = bounds;
      const corners = [[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(([x,y]) => [cx+(x-cx)*co-(y-cy)*sn,cy+(x-cx)*sn+(y-cy)*co]);
      const xs = corners.map(a=>a[0]), ys = corners.map(a=>a[1]);
      for(let y=Math.floor(Math.min(...ys))-1;y<Math.ceil(Math.max(...ys))+1;y++) for(let x=Math.floor(Math.min(...xs))-1;x<Math.ceil(Math.max(...xs))+1;x++) {
        const dx=x+.5-cx, dy=y+.5-cy, X=cx+dx*co+dy*sn, Y=cy-dx*sn+dy*co;
        if(!test(X,Y)) continue;
        let c=ramp;
        if(Array.isArray(ramp)) c=ramp[!test(X-1,Y)||!test(X+1,Y)||!test(X,Y-1)||!test(X,Y+1)?0:!test(X-2,Y)||!test(X,Y-2)?3:!test(X+2,Y)||!test(X,Y+2)?1:2];
        p.px(x,y,c);
      }
    }
    const rect=(x,y,w,h,c)=>surface((X,Y)=>X>=x&&X<x+w&&Y>=y&&Y<y+h,[x,y,x+w,y+h],c);
    const poly=(a,c=p.I)=>{
      const xs=a.map(v=>v[0]),ys=a.map(v=>v[1]);
      surface((X,Y)=>{let inside=false;for(let i=0,j=a.length-1;i<a.length;j=i++)if((ys[i]>Y)!==(ys[j]>Y)&&X<(xs[j]-xs[i])*(Y-ys[i])/(ys[j]-ys[i])+xs[i])inside=!inside;return inside;},[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],c);
    };
    const ball=(x,y,r,c=p.I)=>surface((X,Y)=>(X-x)**2+(Y-y)**2<=r*r,[x-r,y-r,x+r,y+r],c);
    const line=(x,y,X,Y,w,c)=>{
      const n=Math.max(1,Math.ceil(Math.max(Math.abs(X-x),Math.abs(Y-y))));
      for(let i=0;i<=n;i++)rect(x+(X-x)*i/n-w/2,y+(Y-y)*i/n-w/2,w,w,c);
    };
    return {rect,poly,ball,line};
  }

  // 铸炮从厚药室连续收向炮口。箍是局部厚起的铸造加强环，留深黑的炮膛与唇口侧壁。
  function cast(p,a,x,y,end,rear,front,c=p.I,knob=true) {
    a.poly([[x,y-rear+2],[x+4,y-rear],[x+11,y-rear],[end-7,y-front],[end-2,y-front],[end,y-front+2],[end,y+front-1],[end-3,y+front],[end-8,y+front],[x+9,y+rear],[x+3,y+rear]],c);
    // 纵向分出铸炮的顶光、圆腹和下腹暗面。锥度一直收进炮口的加强环。
    a.poly([[x+3,y+1],[end-5,y+1],[end-5,y+front-1],[x+10,y+rear-1],[x+3,y+rear-1]],c[1]);
    a.line(x+7,y-rear+3,end-6,y-front+2,2,c[3]);
    a.line(x+9,y-rear+2,end-10,y-front+1,1,p.L[3]);
    a.line(x+3,y+rear-3,x+10,y+rear-3,1,c[2]);
    if(end-x>45) {
      const seat=x+Math.floor((end-x)*.42), r=Math.round(rear*.64+front*.36);
      a.rect(seat,y-r-1,3,2*r+2,c);a.rect(seat+1,y-r,1,4,p.L[3]);
      a.rect(seat+1,y+2,1,r-3,c[1]);
    }
    a.rect(x+4,y-rear-1,4,rear*2+2,c);
    a.rect(end-7,y-front-1,5,front*2+2,c);
    a.rect(end-3,y-front+2,3,Math.max(2,front*2-4),p.K[0]);
    a.rect(end-4,y-front+2,1,Math.max(2,front*2-4),c[1]);
    a.rect(end-6,y-front,4,1,c[3]);
    if(knob) {a.rect(x-4,y-2,5,4,c);a.ball(x-5,y,3,c);}
  }
  function pin(p,x,y,r=4) {p.ball(x,y,r,p.I);p.disc(x,y,Math.max(1,r-2),p.K[0]);p.stud(x,y,p.B);}
  function rope(p,pts,c=p.O) {for(let i=1;i<pts.length;i++){p.line(...pts[i-1],...pts[i],2,c[0]);p.line(pts[i-1][0],pts[i-1][1]-1,pts[i][0],pts[i][1]-1,1,c[3]);}}
  function bolts(p,points,c=p.K) {for(const [x,y] of points)p.stud(x,y,c);}
  function flash(p,s,cx,cy,end,spread=0,bore=cy,k=state(s).kick) {
    const z=state(s);if(z.shot<0)return;
    const a=aim(p,s,cx,cy), w=7+Math.round(12*z.shot);
    a.poly([[end-k,bore-2],[end+w-k,bore-3-spread],[end+w-3-k,bore],[end+w-k,bore+3+spread],[end-k,bore+2]],p.P.fire);
    a.line(end-k,bore,end+w-5-k,bore,2,p.P.fire[3]);
    for(let i=0;i<3;i++)p.disc(cx-9+i*5-z.shot*2,cy-9-z.shot*(8+i*3),1+z.shot*2,p.P.steam[i%2+1]);
  }

  F.add('siege',[
    {
      // 参考拿破仑战争时期攻城长炮的木制炮架、炮耳和木辐铁箍轮。蒸汽蓄压为游戏改编。
      name:'长身木轮炮',note:'大木轮托住长铸炮，炮耳后坐时拉紧尾索。',
      draw(p,s) {
        const z=state(s), a=aim(p,s,39,18), x=16-z.kick;
        p.planks(3,39,53,6,p.O);p.beam(8,38,37,22,8,p.O);p.beam(31,29,64,42,7,p.O);
        p.planks(28,25,28,8,p.O);p.box(33,22,10,13,p.I);
        p.box(5,39,7,7,p.K);p.box(48,37,8,8,p.K);bolts(p,[[9,42],[52,41]]);
        cast(p,a,x,18,85-z.kick,8,5,p.I);
        // 两道铜饰带与炮尾同时后坐。管壁留暗面，炮口略作外撇。
        a.rect(x+8,10,2,16,p.B[1]);a.rect(x+8,12,2,3,p.B[3]);
        a.rect(76-z.kick,13,2,10,p.B[1]);a.rect(76-z.kick,14,2,3,p.B[3]);
        a.rect(x+17,8,4,20,p.K);a.rect(x+18,9,1,17,p.I[3]);
        rope(p,[[9,29],[11+z.kick,34],[28,34],[37-z.kick,23]]);
        p.spoke(35,34,14,10,0,p.O,3);pin(p,35,34,4);
        p.beam(39,25,60,39,3,p.K);p.box(60,39,8,5,p.O);p.stud(64,40);
      },fx(p,s){flash(p,s,39,18,85);}
    },
    {
      // 舷侧重炮的小木轮、双层滑架与阻退粗缆。借鉴卡隆炮与前装舰炮的甲板炮车。
      name:'舷侧缆索炮',note:'双层木滑架沿铁条后退，粗缆拦住沉重药室。',
      draw(p,s) {
        const z=state(s), a=aim(p,s,42,21), x=20-z.kick;
        p.planks(3,38,65,6);p.box(4,36,62,3,p.K);
        p.planks(10-z.kick,30,51,8);p.poly([[18-z.kick,31],[22-z.kick,18],[47-z.kick,18],[55-z.kick,31]],p.O);
        p.box(27-z.kick,18,18,6,p.K);cast(p,a,x,20,85-z.kick,11,7,p.I);
        a.rect(x+11,7,4,26,p.K);a.rect(x+12,8,1,22,p.I[3]);
        rope(p,[[5,26],[12,30+z.kick],[20,30+z.kick],[29-z.kick,23]]);
        rope(p,[[48-z.kick,26],[59,32],[68,26]]);
        for(const x of [13,57]){p.spoke(x,41,6,6,0,p.O,2);p.stud(x,41,p.K);}
        p.beam(33,29,50,34,3,p.K);p.stud(42-z.kick,24,p.I);
        p.line(63,37,69,37,2,p.B[1]);p.ball(67,35,2,p.K);
      },fx(p,s){flash(p,s,42,21,85,0,20);}
    },
    {
      // 参考 42 厘米伽马重榴弹炮的巨型药室、固定炮床和耳轴架，压缩成游戏三格炮位。
      name:'厚床攻城炮',note:'粗短药室坐进双颊炮架，侧轮扳动升降齿弧。',
      draw(p,s) {
        const z=state(s), a=aim(p,s,43,21), x=13-z.kick;
        p.planks(2,41,68,7,p.O);p.box(5,37,63,7,p.K);
        p.poly([[17,37],[22,18],[32,14],[57,15],[65,38]],p.I);
        p.poly([[24,37],[29,23],[41,21],[50,25],[57,37]],p.K);
        // 短粗的炮管收在厚炮床上方，明暗对比区分后膛和前管。
        cast(p,a,x,18,75-z.kick,13,10,p.I,false);
        a.rect(56-z.kick,6,6,24,p.K); a.rect(57-z.kick,7,2,5,p.I[3]);
        a.poly([[x-4,8],[x+4,5],[x+10,5],[x+10,31],[x+3,31],[x-4,27]],p.K);
        a.rect(x-4,12,3,12,p.I);a.rect(x+4,7,2,20,p.I[3]);
        a.rect(x+22,4,7,27,p.I);a.rect(x+24,6,2,23,p.L[3]);
        p.spoke(51,32,10,8,z.ready*.3,p.K,3);pin(p,43,21,5);
        p.beam(51,32,32,39,3,p.I);bolts(p,[[10,41],[62,41],[23,28],[58,28]],p.I);
        p.box(4,34,17,5,p.O);p.line(8,34,8,31,2,p.K[0]);
      },fx(p,s){flash(p,s,43,21,75,1,18);}
    },
    {
      // 参考固定岸炮的弧形滑轨与低炮床，木枕、铁轨承担整体后坐，外露药室不封装。
      name:'低轨卧式炮',note:'卧式炮身沿双铁轨滑退，后方螺杆缓缓推回。',
      draw(p,s) {
        const z=state(s), a=aim(p,s,44,27), x=18-z.kick;
        for(const x of [3,19,35,51,65])p.planks(x,41,6,7,p.O);
        p.box(1,38,70,5,p.I);p.box(3,35,65,4,p.K);
        p.box(10-z.kick,31,50,5,p.I);p.box(18-z.kick,27,37,6,p.O);
        p.poly([[26-z.kick,30],[29-z.kick,21],[48-z.kick,20],[56-z.kick,31]],p.I);
        cast(p,a,x,25,85-z.kick,8,4,p.I);
        // 岸炮的驻退筒沿滑架固定，细活塞杆只跟随炮尾行进。
        a.rect(26,10,31,6,p.I);a.rect(15-z.kick,11,14,4,p.L);
        a.rect(29,9,3,9,p.K);a.rect(51,9,3,10,p.K);
        a.rect(18-z.kick,11,5,10,p.I);
        a.rect(x+10,13,5,23,p.K);a.rect(x+11,14,1,19,p.L[3]);
        p.htube(3,29,19,6,p.K);p.htube(10,30,17-z.kick,3,p.I);
        p.spoke(11,29,7,6,z.ready*.6,p.O,2);p.stud(11,29,p.I);
        for(let x=26;x<65;x+=7)p.stud(x,40,p.I);
        pin(p,44-z.kick,27,4);p.box(57,33,10,3,p.B);
        rope(p,[[12,36],[17,39],[35,38],[43-z.kick,31]],p.O);
      },fx(p,s){flash(p,s,44,27,85,0,25);}
    },
    {
      // 参考一战英军重榴弹炮的重轮炮架与装填吊臂。吊钩始终拴在绳索末端。
      name:'吊弹榴弹炮',note:'侧吊臂送来炮弹，锻铁轮架承住短粗炮尾。',
      draw(p,s) {
        const z=state(s), a=aim(p,s,44,18), x=27-z.kick;
        p.beam(6,43,39,26,7,p.I);p.beam(32,27,66,41,8,p.O);p.planks(4,40,64,6,p.O);
        p.poly([[32,30],[34,15],[52,14],[63,29]],p.I);
        cast(p,a,x,17,85-z.kick,11,8,p.I,false);
        a.poly([[x-9,7],[x,5],[x+6,8],[x+6,28],[x-7,28],[x-10,23]],p.I);
        a.rect(x-10,12,4,10,p.K);a.rect(x-7,11,1,12,p.L[3]);
        p.beam(7,39,7,7,5,p.K);p.beam(7,7,25,4,4,p.I);p.beam(7,22,24,5,2,p.K);
        const y=10+Math.round(z.ready*4);p.line(24,5,24,y+7,1,p.O[3]);p.line(24,y+7,21,y+9,2,p.K[2]);
        p.ball(24,5,3,p.O);p.box(18,y+7,10,4,p.K);
        p.poly([[18,y+7],[18,y+3],[21,y],[25,y],[28,y+3],[28,y+7]],p.I);
        p.spoke(47,34,14,10,0,p.O,3);pin(p,47,34,4);
        p.spoke(17,39,7,6,0,p.O,2);p.stud(7,35,p.I);p.stud(62,41,p.K);
      },fx(p,s){flash(p,s,44,18,85,1,17);}
    }
  ]);

  // 近距散射机构以真实的短炮、枪束、弹块和叉架区分，蒸汽供能通过低位小泵与管接头拟合。
  function scatterFx(p,s,cx,cy,end,rows) {
    const z=state(s);if(z.shot<0)return;const a=aim(p,s,cx,cy);
    rows.forEach((y,i)=>{
      const len=9+Math.round(z.shot*15), spread=(i-(rows.length-1)/2)*.22;
      a.line(end-z.kick,y,end+len,y+spread*len,1,p.P.steam[2]);
      a.rect(end+len,y+spread*len,2,1,p.B[3]);
    });
  }
  F.add('scatter',[
    {
      // 卡隆炮的短粗铸铁管与矮滑架，炮尾螺杆替代高大复杂的现代炮座。
      name:'短膛卡隆炮',note:'矮木滑床托住短粗膛，后端手轮压住炮尾。',
      draw(p,s){
        const z=state(s),a=aim(p,s,30,10);
        p.planks(1,18,45,6,p.O);p.box(3,17,40,3,p.K);p.poly([[17,18],[21,8],[36,8],[43,18]],p.O);
        cast(p,a,17-z.kick,10,55-z.kick,8,6,p.I);
        p.vtube(12,12,3,9,p.K);p.spoke(12,13,5,4,z.ready*.5,p.O,2);
        p.stud(30-z.kick,12,p.B);bolts(p,[[5,21],[40,21]]);
      },fx(p,s){scatterFx(p,s,30,10,55,[8,10,12]);}
    },
    {
      // Nock 七管齐射枪的紧束枪管与木枪托，扩为车用叉架。枪束共用两个窄箍。
      name:'七管束齐射',note:'七管束被铁箍扎紧，木托后方共用一块闩机。',
      draw(p,s){
        const z=state(s),a=aim(p,s,28,11);
        p.poly([[0,7],[10,8],[14,12],[9,17],[0,14]],p.O);p.beam(13,15,28,19,3,p.O);
        p.box(21,17,13,6,p.O);p.vtube(27,9,4,11,p.K);p.box(25,21,20,3,p.I);
        a.poly([[10-z.kick,7],[20-z.kick,5],[30-z.kick,6],[34-z.kick,13],[20-z.kick,17],[11-z.kick,15]],p.I);
        for(const y of [5,9,13]) {a.rect(23-z.kick,y,32,4,p.I);a.rect(24-z.kick,y+1,28,1,p.I[3]);a.rect(52-z.kick,y+1,3,2,p.K[0]);}
        for(const x of [31,44])a.rect(x-z.kick,4,3,14,p.K);
        a.rect(32-z.kick,5,1,11,p.I[3]);a.rect(45-z.kick,5,1,11,p.I[3]);
        p.spoke(13,14,4,4,z.ready,p.O,2);p.beam(13,14,18,11,2,p.K);p.stud(28,15);
      },fx(p,s){scatterFx(p,s,28,11,55,[6,10,14]);}
    },
    {
      // Reffye 排枪以可抽换的弹块和手摇曲柄识别，长方枪束不画成科幻多管炮。
      name:'弹块手摇炮',note:'木轮车托住密排枪管，手摇曲柄逐孔压下击针。',
      draw(p,s){
        const z=state(s),a=aim(p,s,28,9), turn=z.ready*4;
        p.beam(3,21,27,13,4,p.O);p.beam(29,14,44,21,4,p.O);p.box(18,14,19,4,p.I);
        a.rect(12-z.kick,3,26,12,p.I);a.rect(15-z.kick,4,4,10,p.K);a.rect(16-z.kick,4,1,9,p.L[3]);
        a.rect(34-z.kick,5,21,9,p.I);a.rect(36-z.kick,6,17,1,p.L[3]);
        for(let y=6;y<14;y+=3)a.rect(52-z.kick,y,3,2,p.K[0]);
        a.rect(21-z.kick,1,10,4,p.O);a.rect(24-z.kick,2,4,1,p.B[3]);
        p.spoke(31,18,6,8,0,p.O,2);p.stud(31,18,p.I);
        const x=13+Math.round(4*Math.cos(turn)),y=11+Math.round(4*Math.sin(turn));
        p.beam(13,11,x,y,2,p.K);p.vtube(x,y-1,3,5,p.O);p.stud(13,11,p.B);
        p.box(2,21,43,3,p.O);
      },fx(p,s){scatterFx(p,s,28,9,55,[6,9,12]);}
    },
    {
      // 早期排炮将单管并排绑在木制横梁上，侧视保留三层管影和显眼的斜撑炮架。
      name:'木床排管炮',note:'木横梁捆住三层短管，侧面杠杆同步扣动扳闩。',
      draw(p,s){
        const z=state(s),a=aim(p,s,29,11);
        p.planks(1,20,46,4,p.O);p.beam(7,20,24,9,5,p.O);p.beam(42,20,33,10,5,p.O);
        for(const y of [2,8,14]) {
          a.poly([[17-z.kick,y],[43-z.kick,y],[55-z.kick,y+1],[55-z.kick,y+5],[18-z.kick,y+5]],p.I);
          a.rect(52-z.kick,y+1,3,3,p.K[0]);a.rect(22-z.kick,y+1,23,1,p.L[3]);
        }
        a.rect(22-z.kick,1,4,19,p.O);a.rect(40-z.kick,1,3,19,p.K);
        p.beam(12,10,12+Math.round(z.ready*4),18,3,p.K);p.stud(12,10);p.beam(11,17,26,17,2,p.O);
        bolts(p,[[7,22],[41,22]],p.K);p.stud(29,19,p.I);
      },fx(p,s){scatterFx(p,s,29,11,55,[4,10,16]);}
    },
    {
      // 寨墙与船舷用的旋转小炮有明显的叉形承托和木柄，厚短炮口与长操纵柄形成区别。
      name:'叉架葡萄炮',note:'叉架抱住铸炮耳轴，后方木柄直接改变射界。',
      draw(p,s){
        const z=state(s),a=aim(p,s,32,9);
        p.box(19,20,27,4,p.O);p.vtube(28,8,6,14,p.K);p.poly([[23,17],[23,7],[27,7],[29,13],[35,13],[37,7],[41,7],[41,17]],p.I);
        cast(p,a,23-z.kick,8,55-z.kick,7,7,p.I,false);
        a.poly([[21-z.kick,7],[7-z.kick,10],[3-z.kick,14],[5-z.kick,17],[23-z.kick,12]],p.O);
        a.rect(17-z.kick,6,7,7,p.K);a.rect(18-z.kick,6,1,6,p.L[3]);
        p.spoke(29,19,4,4,z.ready*.4,p.O,2);p.stud(32,11,p.B);
        p.beam(35,17,43,22,3,p.I);p.stud(42,21,p.K);
      },fx(p,s){scatterFx(p,s,32,9,55,[6,9,12]);}
    }
  ]);

  // 车载 01C。轮轴、炮耳和厚炮床共用一个水平位移。炮管俯仰不改变轮轨接触点。
  // 三秒为一轮。击发后先快速退至止挡，短停，再缓慢复进。轮缘滚距等于炮床行程。
  function travel(q) {
    const back=clamp((q-.48)/.08), forward=clamp((q-.60)/.31);
    return -Math.round(12*(back*(2-back)-forward*forward*(3-2*forward)));
  }
  F.fitted.siege={
    name:'厚床攻城炮',note:'滑轨钉在车梁上。开火时大轮带着炮床后坐，稍停后滚回原位。',
    draw(p,s) {
      const {I,L,D,B,box,poly,R,disc,spoke}=p, x=travel(s.phase), a=aim(p,s,42+x,17);
      // 不随炮床移动的工字轨与末端止挡。
      box(1,42,70,6,I); R(3,43,66,1,L[3]); R(3,45,66,2,D[1]);
      box(1,36,6,11,I); box(65,39,6,8,I);
      poly([[20+x,41],[23+x,27],[39+x,17],[56+x,22],[59+x,38],[48+x,41]],D);
      box(18+x,36,26,6,I);
      // 厚尾膛和短炮口靠大块明暗区分，只留一道加固箍。
      a.poly([[14+x,7],[19+x,4],[39+x,4],[65+x,8],[74+x,8],[74+x,26],[65+x,26],[38+x,30],[19+x,30],[14+x,26]],I);
      a.poly([[15+x,19],[71+x,19],[71+x,25],[37+x,29],[19+x,29],[15+x,25]],I[1]);
      a.line(21+x,7,37+x,7,2,L[3]); a.line(37+x,7,68+x,11,2,I[3]);
      a.rect(18+x,3,6,28,D); a.rect(19+x,4,2,23,I[3]);
      a.rect(36+x,2,7,30,L); a.rect(66+x,6,8,22,I); a.rect(72+x,9,4,16,D[0]);
      // 低位承力臂随轮轴走，轴盖是唯一常亮的黄铜色。
      p.beam(42+x,23,53+x,32,8,D);
      disc(53+x,32,10,D[1]); spoke(53+x,32,10,4,x/10,L,3);
      disc(53+x,32,3,D[0]); disc(53+x,32,2,B[2]);
      // 充压刻度完全收在尾膛暗面内。
      a.rect(26+x,22,9,4,D[1]);
      if(s.phase<.48) a.rect(27+x,23,Math.round(7*clamp(s.phase/.44)),2,B[2]);
    },
    fx(p,s) {
      const x=travel(s.phase);
      // 旧炮的炮管在耳轴内滑动，这台的炮管和耳轴固连，火光跟着整个炮床。
      flash(p,s,42+x,17,76+x,1,17,0);
    }
  };

  // 车载 02B。侧视只露出蜂窝管束的三层，后膛由固定在甲板上的短叉座承托。
  F.fitted.scatter={
    name:'七管束齐射',note:'撤掉木枪托，管束共用一副铸钢叉座。开火时底座固定，七道弹迹同时散开。',
    draw(p,s) {
      const {I,L,D,B}=p, a=aim(p,s,22,10), x=-state(s).kick;
      p.box(5,20,32,4,I);
      p.poly([[9,20],[15,9],[25,9],[32,20]],D);
      a.poly([[6+x,6],[11+x,3],[24+x,3],[27+x,6],[27+x,15],[11+x,17],[6+x,14]],I);
      a.rect(9+x,5,4,10,D);
      for(const y of [3,8,13]) {
        a.rect(23+x,y,31,5,I); a.rect(24+x,y+1,27,1,L[3]); a.rect(51+x,y+1,3,3,D[0]);
      }
      for(const u of [25,42]) a.rect(u+x,2,4,17,D);
      p.poly([[13,21],[16,10],[19,7],[23,7],[28,21]],I);
      p.disc(21,12,4,D[0]); p.disc(21,12,2,B[2]);
    },
    fx(p,s) {
      const z=state(s);
      if(z.shot<0) return;
      const a=aim(p,s,22,10), len=Math.round(8+17*z.shot);
      for(let i=-3;i<=3;i++) {
        const y=10+Math.round(i/3)*5, end=10+i*(2+len*.07);
        a.line(54-z.kick,y,54+len,end,1,p.P.steam[1]);
        a.rect(54+len,end,2,1,p.B[3]);
      }
    }
  };
})();
