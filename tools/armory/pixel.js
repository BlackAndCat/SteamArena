// 选稿专用像素工具。沿用旧「辅助四件」的坐标和色阶，原生 24 像素一格，不注册正式模块。
SA.Foundry = (() => {
  const groups = {}, P = SA.PAL, I = P.iron.slice(0, 4), L = [I[0], I[2], I[3], P.iron[4]];
  const D = P.dark, B = P.brass, W = P.water, T = P.rust;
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
    return {P,I,L,D,B,W,T,R,px,line,box,poly,disc,ball,ring,htube,vtube,rivet,gauge,gear,vents};
  }
  return { groups, pen, add(id, variants) { groups[id] = variants; } };
})();
