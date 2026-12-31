// 模块外观字段已随数值一起迁入 config/modules.json；此处保留视觉辅助算法。
window.SA = window.SA || {};
const SA = window.SA;

// 视觉辅助函数仍由本文件提供；规则层只读取这些结果，不写入外观字段。
SA.suspPts = (id, ri = 0, rn = 1) => {
  const module = SA.MODULES[id], s = module.susp, fixed = module.contactPts;
  if (fixed) return [fixed.nearRear, fixed.nearFront, fixed.farRear, fixed.farFront];
  if (!s.splay) return s.pts;
  const d = ri < rn / 2 ? -1 : 1;
  return [s.hips[0] + d * s.splay, s.hips[1] - d * s.splay];
};

// 外观阶段：vis 列出换外形的材料等级（默认只有一个造型）。
SA.stageOf = (id, mt = 1) => (SA.MODULES[id].vis || [1]).filter(t => t <= mt).length || 1;

// 已选车载装备的共用像素画笔与机构。正式画面和选稿台均读取本表，动作只由调用方给定。
SA.EquipmentArt = (() => {
  const P = SA.PAL, I = P.iron.slice(0, 4), L = [I[0], I[2], I[3], P.iron[4]];
  const D = P.dark, B = P.brass, W = P.water, T = P.rust;
  // 车木、皮带、发黑的轮箍沿用游戏皮革和烟灰色。材质替换只作用于可锻造件。
  const O = [...P.leather, P.kraft[3]], K = [P.black, P.bg[0], P.bg[3], P.steam[0]];
  const TAU = 2 * Math.PI;
  // 所有边缘都在整数像素落笔。每幅画有独立的上下文，便于同一时间画各档材质及剪影。
  function pen(g) {
    const R = (x, y, w, h, c) => {
      if (w <= 0 || h <= 0) return;
      g.fillStyle = c;
      g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
    };
    const px = (x, y, c) => R(x, y, 1, 1, c);
    function line(x, y, X, Y, w, c) {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(X - x), Math.abs(Y - y)))), m = Math.floor(w / 2);
      for (let i = 0; i <= n; i++) R(x + (X - x) * i / n - m, y + (Y - y) * i / n - m, w, w, c);
    }
    function box(x, y, w, h, r = I) {
      R(x, y, w, h, r[0]); R(x + 1, y + 1, w - 2, h - 2, r[2]);
      R(x + 1, y + h - 2, w - 2, 1, r[1]); R(x + w - 2, y + 1, 1, h - 2, r[1]);
      R(x + 1, y + 1, w - 2, 1, r[3]); R(x + 1, y + 1, 1, h - 2, r[3]);
    }
    function htube(x, y, w, h, r = L) {
      R(x,y,w,h,r[0]); R(x,y+1,w,h-2,r[2]); R(x,y+1,w,1,r[3]); if (h>3) R(x,y+h-2,w,1,r[1]);
    }
    function vtube(x, y, w, h, r = L) {
      R(x,y,w,h,r[0]); R(x+1,y,w-2,h,r[2]); R(x+1,y,1,h,r[3]); if (w>3) R(x+w-2,y,1,h,r[1]);
    }
    // 用相邻扫描线判断边缘，保留左上高光、右下暗面和一像素外轮廓。
    function shape(test, x0, y0, x1, y1, r) {
      for (let y = Math.floor(y0); y < y1; y++) for (let x = Math.floor(x0); x < x1; x++) {
        const X = x + 0.5, Y = y + 0.5;
        if (!test(X, Y)) continue;
        const edge = !test(X-1,Y) || !test(X+1,Y) || !test(X,Y-1) || !test(X,Y+1);
        px(x,y,r[edge ? 0 : !test(X-2,Y) || !test(X,Y-2) ? 3 : !test(X+2,Y) || !test(X,Y+2) ? 1 : 2]);
      }
    }
    function poly(points, r = I) {
      const xs = points.map(a=>a[0]), ys = points.map(a=>a[1]);
      shape((x,y) => {
        let hit = false;
        for (let i=0, j=xs.length-1; i<xs.length; j=i++)
          if ((ys[i]>y)!==(ys[j]>y) && x < (xs[j]-xs[i])*(y-ys[i])/(ys[j]-ys[i])+xs[i]) hit = !hit;
        return hit;
      }, Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys), r);
    }
    const ball = (x,y,r,c=L) => shape((X,Y)=>(X-x)**2+(Y-y)**2<=r*r,x-r,y-r,x+r,y+r,c);
    function disc(x,y,r,c) {
      for (let j = Math.floor(y-r); j < y+r; j++) {
        const a = Math.sqrt(Math.max(0,r*r-(j+.5-y)**2));
        const l = Math.ceil(x-a-.5), b = Math.floor(x+a-.5);
        if (a) R(l,j,b-l+1,1,c);
      }
    }
    function ring(x,y,r,c) {
      for (let i=0,n=Math.ceil(r*8);i<n;i++) px(Math.floor(x+r*Math.cos(TAU*i/n)),Math.floor(y+r*Math.sin(TAU*i/n)),c);
    }
    const rivet = (x,y) => { R(x,y,2,2,P.iron[4]); px(x+1,y+1,P.iron[2]); };
    function gauge(x,y,r,v) {
      disc(x,y,r,B[0]); disc(x,y,r-1,P.steam[2]);
      const a = Math.PI*(.75+1.5*v);
      line(x-1,y,x-.5+(r-1.5)*Math.cos(a),y-.5+(r-1.5)*Math.sin(a),1,D[0]);
    }
    function vents(x,y,w,n) {
      for (let k=0;k<n;k++) { R(x,y+k*3,w,1,D[0]); R(x,y+k*3+1,w,1,L[3]); }
    }
    // 偶数直径，按半齿和四辐的正斜相位跳帧。轮缘透空处不涂底色，侧挂能透出车甲。
    function gear(x,y,r,n,a,c=B) {
      const count = Math.max(4,Math.round(n/4)*4), phase = Math.round(a*count/Math.PI) & 1;
      const diagonal = Math.round(a*4/Math.PI) & 1, d = r>8 ? 2 : 1;
      for (let b=0;b<r;b++) for (let i=0;i<r;i++) {
        const X=i+.5,Y=b+.5,dist=Math.hypot(X,Y);
        if (dist>r || (dist>r-d && Math.cos(Math.atan2(Y,X)*count+phase*Math.PI)<0)) continue;
        if (dist<r-2*d-1 && dist>d+1 && (diagonal ? Math.abs(i-b)>=d : Math.min(i,b)>=d)) continue;
        for (const sx of [-1,1]) for (const sy of [-1,1]) {
          const lit = sx*X + sy*Y;
          px(x+(sx>0?i:-i-1),y+(sy>0?b:-b-1),c[lit<-.7*dist?3:lit>.7*dist?1:2]);
        }
      }
      disc(x,y,Math.max(1,d),I[0]);
    }
    // 斜撑与连杆沿受力线画，按轴线方向把高光偏到上缘或左缘。
    function beam(x,y,X,Y,w,c=I) {
      line(x,y,X,Y,w,c[0]);
      if(w<3) return;
      line(x,y,X,Y,w-2,c[2]);
      const d=Math.floor(w/2)-1, vertical=Math.abs(X-x)<Math.abs(Y-y);
      const dx=vertical?d:0, dy=vertical?0:d;
      line(x-dx,y-dy,X-dx,Y-dy,1,c[3]);
    }
    function stud(x,y,c=B) {
      R(x-1,y-1,3,3,c[0]); R(x-1,y-1,2,2,c[2]); px(x-1,y-1,c[3]);
    }
    function planks(x,y,w,h,c=O) {
      box(x,y,w,h,c);
      for(let a=y+5;a<y+h-2;a+=5) {
        R(x+1,a,w-2,1,c[1]); R(x+2,a+1,Math.floor(w*.55),1,c[3]);
      }
    }
    // 轮圈按半径逐像素刻出明暗面，孔内完全透明。轮轴和轮辐都被轮箍收住。
    function spoke(x,y,r,count,angle,c=O,band=3) {
      x=Math.round(x);y=Math.round(y);
      const end=r-band+1;
      for(let i=0;i<count;i++) {
        const a=angle+i*TAU/count, X=x-.5+end*Math.cos(a), Y=y-.5+end*Math.sin(a);
        if(r>=13) beam(x-.5,y-.5,X,Y,3,c);
        else line(x-.5,y-.5,X,Y,r>8?2:1,c[2]);
      }
      for(let j=-r;j<r;j++) for(let k=-r;k<r;k++) {
        const d=Math.hypot(k+.5,j+.5);
        if(d>r||d<r-band) continue;
        const lit=k+j<-r*.4;
        px(x+k,y+j,d>r-.85?K[0]:d<r-band+.8?c[0]:lit?c[3]:k+j>r*.6?c[1]:c[2]);
      }
      ball(x,y,r>11?4:3,c); disc(x,y,2,K[0]); R(x-1,y-1,2,2,B[2]);px(x-1,y-1,B[3]);
    }
    return {P,I,L,D,B,W,T,O,K,R,px,line,box,poly,disc,ball,ring,htube,vtube,rivet,gauge,gear,vents,beam,stud,planks,spoke};
  }
  return {pen,fitted:{},variants:{}};
})();

(() => {
  const F = SA.EquipmentArt, clamp = x => Math.max(0, Math.min(1, x));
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

  function flash(p,s,cx,cy,end,spread=0,bore=cy,k=state(s).kick) {
    const z=state(s);if(z.shot<0)return;
    const a=aim(p,s,cx,cy), w=7+Math.round(12*z.shot);
    a.poly([[end-k,bore-2],[end+w-k,bore-3-spread],[end+w-3-k,bore],[end+w-k,bore+3+spread],[end-k,bore+2]],p.P.fire);
    a.line(end-k,bore,end+w-5-k,bore,2,p.P.fire[3]);
    for(let i=0;i<3;i++)p.disc(cx-9+i*5-z.shot*2,cy-9-z.shot*(8+i*3),1+z.shot*2,p.P.steam[i%2+1]);
  }
  // 车载 01C。轮轴、炮耳和厚炮床共用一个水平位移。炮管俯仰不改变轮轨接触点。
  // 三秒为一轮。击发后先快速退至止挡，短停，再缓慢复进。轮缘滚距等于炮床行程。
  function travel(q) {
    const back=clamp((q-.48)/.08), forward=clamp((q-.60)/.31);
    return -Math.round(12*(back*(2-back)-forward*forward*(3-2*forward)));
  }
  F.fitted.siege={
    travel,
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
    travel: phase => -state({phase}).kick,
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

(() => {
  const F=SA.EquipmentArt, tau=2*Math.PI;
  const part = (v, a, b) => Math.max(0, Math.min(1, (v-a)/(b-a)));
  const press = s => part(s.phase,.12,.35) * (1-part(s.phase,.64,.88));
  // 水束只供选稿台演示，正式精灵不调用外部效果。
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
      // 正式战斗离轨后交给世界雷实体；样机台自行画完落地段，便于逐帧检查舷门。
      if(s.phase < (s.world ? .55 : .95)) charge(13-Math.round(29*roll),33+Math.round(55*fall*fall));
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

(() => {
  const turn=s=>Math.floor(s.phase*48)*Math.PI/12;
  // 第三轮车载稿保留大小轮和两边皮带。铸铁轴座直接落在车侧安装梁上。
  SA.EquipmentArt.fitted.flywheel={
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
  // 两只汽筒共用一根竖管和短喷口，双鞍座与底梁把喷流反力传给车体。
  SA.EquipmentArt.fitted.booster={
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
  SA.EquipmentArt.fitted.smoke={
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

(() => {
  const F=SA.EquipmentArt;
  const clamp = v => Math.max(0, Math.min(1, v));
  const open = s => clamp(Math.min(s.phase / .38, (1 - s.phase) / .25));
  const hit = s => clamp(1 - Math.abs(s.phase - .52) / .18);
  const heel = s => 42 + Math.round(50 * open(s));
  function coil(p,x,y,w,h,n=6) {
    p.htube(x,y+Math.floor(h/2)-1,w,3,p.K);
    for(let i=0;i<n;i++) {
      const xx=x+i*w/n;
      p.line(xx,y+h-1,xx+w/n*.5,y,2,p.K[0]);
      p.line(xx+w/n*.5,y,xx+w/n,y+h-1,2,p.I[1]);
      p.line(xx+w/n*.5,y,xx+w/n,y+h-2,1,p.L[3]);
    }
  }
  const sparks = (p,s,x,y) => {
    if(s.phase<.47||s.phase>.65) return;
    const q=(s.phase-.47)/.18;
    for(let i=0;i<4;i++) {
      const X=x+2+q*(9+i*3),Y=y+(i-1.5)*q*7;
      p.line(X,Y,X+2,Y-1,1,p.P.steam[i%2+1]);
    }
  };
  function deflect(p,s,x,y) {
    if(s.phase<.32||s.phase>.71) return;
    const before=s.phase<.49, q=before?( .49-s.phase)/.17:(s.phase-.49)/.22;
    const X=x+Math.round(q*(before?21:15)),Y=y-(before?0:Math.round(q*21));
    p.line(X,Y,X+(before?6:-4),Y+(before?0:5),1,p.P.steam[1]);
    p.R(X-1,Y-1,3,2,p.K[0]);p.R(X-1,Y-1,2,1,p.B[3]);
    if(!before) sparks(p,s,x,y);
  }  // 第三轮车载试稿。保留第二轮五稿供对照，只把中选结构收敛成少量连续钢制主体。
  F.fitted.brace = {
    name:'炮尾驻锄',note:'粗钢拖脚伸下，整块宽刃驻锄咬住地面。',
    draw(p,s) {
      const {I,L,K}=p, y=heel(s), q=open(s), x=14+Math.round(3*q);
      // 后侧一体耳座直接接车甲，短套筒始终包住活动拖脚的上端。
      p.box(2,3,19,13,I);
      p.beam(12,12,x,y-8,8,I);
      p.poly([[7,10],[17,10],[19,29],[9,31]],I);
      p.line(10,13,12,27,1,L[3]);
      // 锄刃随拖脚一起落下。全展开时末行是 y=95，静息时仍收在两格高度内。
      p.poly([[x-7,y-8],[x+4,y-6],[x+5,y+4],[x-11,y+4],[x-13,y]],I);
      p.line(x-10,y+2,x+3,y+2,1,L[3]);
      p.ball(12,12,4,K);p.R(11,11,2,2,I[3]);
    }
  };
  F.fitted.slope = {
    name:'一体斜铸甲',note:'整块楔形铸甲向外倾斜，厚边与后侧铸面连续相接。',
    draw(p) {
      const {I,L}=p;
      // 实心截面一次铸成，外廓只有一条斜向迎弹面。底面与背面直接贴合车体。
      p.poly([[3,3],[25,3],[47,41],[47,47],[3,47]],I);
      p.poly([[24,4],[46,41],[46,45],[42,45],[19,4]],Array(4).fill(I[1]));
      p.line(24,5,45,41,1,L[3]);
      p.R(4,44,38,2,I[1]);
      p.R(4,7,2,36,I[1]);
    },
    // 弹着点位于新斜面中段，火花与跳弹轨迹不落进装甲腹部。
    fx(p,s){deflect(p,s,36,24);}
  };
  F.fitted.buffer = {
    name:'铁路双缓冲',note:'两只钢制缓冲头压缩粗簧，再沿导杆复位。',
    draw(p,s) {
      const {I,L,K}=p, x=39-Math.round(hit(s)*8);
      // 单根钢端梁锁在车首，两套同规格的导杆与压簧共同承受正面撞击。
      p.box(3,3,8,43,I);
      for(const y of [13,34]) {
        p.box(9,y-5,5,11,I);
        coil(p,14,y-4,x-16,8,3);
        // 让直导杆贯穿簧圈，轮廓缩小时两端也不会像断开的弹簧。
        p.R(13,y-1,x-14,2,I[2]);
        p.R(13,y-1,x-14,1,I[3]);
        p.box(x-2,y-5,4,11,K);
        p.poly([[x+1,y-7],[x+7,y-5],[x+7,y+5],[x+1,y+7]],I);
        p.R(x+4,y-3,2,6,L[3]);
      }
    },fx(p,s){sparks(p,s,46-Math.round(hit(s)*8),13);}
  };
})();

// 水炮只取制作人选定的 E，其他四稿继续留在样机台供历史查看。
Object.assign(SA.EquipmentArt.variants, {
  siege_cannon:SA.EquipmentArt.fitted.siege,
  scatter_gun:SA.EquipmentArt.fitted.scatter,
  mine_layer:SA.EquipmentArt.fitted.mine,
  water_cannon:SA.EquipmentArt.fitted.water[4],
  flywheel:SA.EquipmentArt.fitted.flywheel,
  reverse_jet:SA.EquipmentArt.fitted.booster,
  smoke_stack:SA.EquipmentArt.fitted.smoke,
  stabilizer:SA.EquipmentArt.fitted.brace,
  slope_armor:SA.EquipmentArt.fitted.slope,
  buffer_armor:SA.EquipmentArt.fitted.buffer
});
