// 第二轮火焰仅供冲击样机使用。局部两像素网格按时间直接求值，倒拖、慢放不依赖之前画了几帧。
(() => {
  'use strict';
  const { sin, cos, min, max, round, floor, exp, sqrt, abs, PI } = Math;
  const clamp = n => min(1, max(0, n));
  const fract = n => n - floor(n);
  const rand = n => fract(sin(19.93*n+35.11)*18431.3);
  const tile = document.createElement('canvas'), w = tile.width = 216, h = tile.height = 117;
  const pen = tile.getContext('2d'), raster = pen.createImageData(w,h);
  const heat = new Float32Array(w*h), soot = new Float32Array(w*h);
  const palette = list => list.map(c=>[c>>16,(c>>8)&255,c&255]);
  const hot = palette([0x651628,0xb6281e,0xea3812,0xff6611,0xff9c13,0xffcc25,0xffeb68,0xfff8be,0xfffff0]);
  const oil = palette([0x421929,0x921629,0xd42b19,0xf34a10,0xff7910,0xffaa1c,0xffdb4b,0xffee8a,0xfffada]);
  const ash = palette([0x191823,0x25202d,0x392936,0x503640,0x71433c,0x9b5136,0xc86835]);

  // 按每一股涡流的局部轴积累热量。边缘被相邻火舌卷入，内侧保留较冷的月牙缺口。
  function curl(map, x, y, a, b, angle, power, roll = 0) {
    if (a < 1 || b < 1 || power <= 0) return;
    const ca = cos(angle), sa = sin(angle);
    const dx = abs(a*ca) + abs(b*sa), dy = abs(a*sa) + abs(b*ca);
    const l = max(0,floor((x-dx)/2)), r = min(w,1+floor((x+dx)/2));
    const end = min(h,1+floor((y+dy)/2));
    for (let j = max(0,floor((y-dy)/2)); j < end; j++) {
      let u = ((l*2-x)*ca+(j*2-y)*sa)/a, v = ((j*2-y)*ca-(l*2-x)*sa)/b;
      for (let i=l; i<r; i++,u+=2*ca/a,v-=2*sa/b) {
        const k = v + roll*(u*u-.32);
        const q = 1-u*u-k*k;
        if (q <= 0) continue;
        const n = j*w+i;
        const lobe = q * power;
        map[n] = max(map[n],lobe) + min(map[n],lobe)*.052;
      }
    }
  }

  // 反光先照亮来火一侧的钢板、轮架和铆钉，再由火舌盖住接触面。
  function light(g,x,y,r,alpha) {
    if (alpha<=0) return;
    g.save();
    g.globalCompositeOperation='lighter';
    const glow = g.createRadialGradient(x,y,0,x,y,r);
    glow.addColorStop(0,'#ff9b35'); glow.addColorStop(.46,'#e6470a'); glow.addColorStop(1,'#f9350000');
    g.globalAlpha=clamp(alpha);
    g.fillStyle=glow; g.fillRect(x-r,y-r,2*r,2*r);
    g.restore();
  }

  // 烟和燃烧面分层，烟的受光边朝向热源；少量连续色带让暗部也能看清卷动方向。
  function stamp(g, t, ground, rich) {
    const p = raster.data, colors = rich ? oil : hot;
    p.fill(0);
    for (let j=1; j*2<ground; j++) {
      for (let i=1; i<w-1; i++) {
        const n=j*w+i;
        if (!heat[n] && !soot[n]) continue;
        const f = sin(i*.47+j*.32+t*12) + .66*sin(i*.71-j*.27-t*18) + .29*cos(i*1.6+j*.9+t*22);
        const u = n + round(f*1.7) + w*round(sin(i*.26+j*.39+t*15)+.55*f);
        if (u<w || u>=heat.length-w) continue;
        const q = heat[u]*(1+f*.2), s = soot[u];
        const burning = q>.105;
        if (!burning && s<.11) continue;
        const tone = clamp(.17+s*.29+(soot[u-w]-soot[u+w])*.95 + q + f*.055);
        const col = burning ? colors[min(8,floor(q*(rich?3.55:4.28)))] : ash[floor(tone*6)];
        p[4*n]=col[0]; p[4*n+1]=col[1]; p[4*n+2]=col[2];
        p[4*n+3]=burning ? 255*clamp(.5+q*1.5) : 225*clamp(1.65*s);
      }
    }
    pen.putImageData(raster,0,0);
    g.drawImage(tile,0,0,w*2,h*2);
    soot.fill(0); heat.fill(0);
  }

  // 火星按各自的出射速度和重力穿过烟层。
  function sparks(g,x,y,t,ground,jet,up) {
    for (let i=0; i<52; i++) {
      const life=.37+.58*rand(i+58), birth=rand(i+371)*(jet?1.3:.17), age=t-birth;
      if (age<0 || age>=life) continue;
      const speed=(jet?84:170)+rand(i+8)*(jet?136:300);
      const a = (rand(i)-.5)*(up?1.5:3.8)-PI*.5;
      const vx = cos(a)*speed, vy=sin(a)*speed*(up?1.1:.67);
      const pos = s => [round(x+vx*(1-exp(-2.9*s))/2.9),round(y+vy*s+(jet?118:260)*s*s)];
      const [px,py] = pos(age);
      if (py>=ground) continue;
      const [tx,ty] = pos(max(0,age-.038));
      g.globalAlpha=clamp(2-2*age/life);
      g.fillStyle=age>.5 || i%3 ? '#ff8a21':'#fff592';
      const steps=max(1,abs(px-tx),abs(py-ty));
      for (let k=0;k<=steps;k+=2) g.fillRect(round(px+(tx-px)*k/steps),round(py+(ty-py)*k/steps),2,2);
    }
    g.globalAlpha=1;
  }
  // 三股火在不同时刻张开，中路先到，外侧回卷。沿装甲棱边形成上翻、下折及少量贴地的燃料。
  function flame(g,take,t,ox,y,x,top,ground) {
    const rich=take===2, age=t-.22, path=x-ox;
    for (let i=0;i<42;i++) {
      const d=i/41, time=t-d*.22, wave=time*22;
      if (time<0 || time>1.34) continue;
      const spread=sin(d*PI)*((rich?15:21)+7*cos(wave*.6)) + d*8;
      const px=ox+path*d, py=y-11*d*d+d*9*sin(wave+i*.10);
      for (let k=-1;k<=1;k++) {
        const arrival=time-abs(k)*d*.02;
        if (arrival<0 || arrival>1.32) continue;
        const a=wave+k*3.5+i*.2;
        const r=(3+d*(rich?14:8))*(1+.19*cos(a));
        const offset=py+k*spread+d*(7*sin(a)+5*cos(a*1.7));
        curl(heat,px,offset,8+12*d,r,k*cos(d*PI)*.41,(k?1.03:1.52)-.31*d,.25*sin(a));
        if (i%4===2) curl(heat,px+8*d,offset-r*.6,11*d,r*.69,-.79,1.26,k*.7);
      }
    }
    const feed=clamp(age*11)*clamp((1.85-t)*3);
    for (let i=0; i<(rich?23:18); i++) {
      const f=fract(age*1.9+rand(i)), v=age-f/1.9;
      if (v<0 || v>1.39) continue;
      const climb=i%4!==0, dx=rand(i+67), scale=rand(309+i);
      const u=climb ? x-22+dx*32+f*f*(rich?76:44)+f*28*sin(f*8+i*.86) : x-16-(dx-.55)*f*128;
      const py=climb ? y-(y-top+29+57*scale)*f : min(ground-4,y+84*f);
      const r=(rich?26:21)*(1.3-f*.84)*(.72+.44*scale)*clamp((1-f)*7);
      const angle=climb ? -1.8+1.6*f : 1.4;
      curl(soot,u-9,py-12,1.4*r,1.1*r,angle,(rich?1.3:.63)*clamp(f*4),.4);
      curl(heat,u,py,1.49*r,r,angle,(1.29-.72*f)*feed,.68*sin(i+f*6));
      curl(heat,u+r*.6,py-r*.7,r*1.77,r*.42,angle+.26,1.03*feed,-.76);
    }
    // 对着钢板的那股燃料会沿板面挤开，绕过上端和履带的接缝再受热抬升。
    for(let i=0; i<24; i++) {
      const f=fract(age*1.62+rand(88+i));
      if (f>age*1.62 || !feed) continue;
      const edge=i%2 ? top : ground-44;
      const a=rand(i+13), u=x-8+(40+46*a)*f, k=sin(PI*f);
      const v=edge+(y-edge)*(1-f)**4-k*(rich?15:8)*sin(6*f+i);
      const r=(rich?15:12)*sqrt(k);
      curl(heat,u,v,r*1.73,r*.79,-f*.64,feed*(1.19-.33*f),.78*cos(i+f*4));
      curl(heat,u+3,v-f*r,r*1.22,r*.46,-1.36+.34*sin(i),feed*.82,-.62);
    }
    // 暗部让出喷口和受击板缝；少量飞溅的燃料晚于主火熄灭。
    for(let i=0;i<13;i++) {
      const f=age-.06*i, u=x+rand(i)*91-34;
      if (f<0) continue;
      const r=(11+rand(i+35)*18)*clamp((2.16-t)*2);
      const v=(i%3 ? top:ground) - r*(.41+.27*sin(21*f+i));
      curl(heat,u,v,r*.55,r,-.55+.37*sin(i+f*13),1.15*clamp(f*5),.55);
    }
    // 停喷后留下随上升气流散开的余烟。起焰前保持原车光照。
    for (let i=0; i<12; i++) {
      const f=clamp((t-1.38-rand(i)*.22)/.92);
      const r=(rich?24:16)*sin(f*PI);
      curl(soot,x+rand(92+i)*70-15+f*28,y-93*f-41*rand(i),r,r*1.4,.42,.65,.46);
    }
    light(g,x,y,134,feed*.46);
    if (t<1.32) light(g,ox,y,48,.29);
    stamp(g,t,ground,rich);
    sparks(g,x,y,age,ground,true,false);
  }
  // 炮弹从破口向两侧抛出热气，蜘蛛由足端向上撕开。热核、烟壳、冲击锋各用不同的速度。
  function blast(g,spider,take,t,x,y,ground) {
    const rich=take===2, shock=1-exp(-15*t), q=clamp(1-t/.46);
    light(g,x,y,148,.71*q*q);
    if (t<.48) {
      g.save();
      g.beginPath();g.rect(0,0,432,ground);g.clip();
      // 冲击锋只在波头画实，向两翼衰减，避免一整圈亮边追着爆心。
      for (let i=0;i<18;i++) {
        const angle=i*PI/9, edge=abs(cos(angle))**3;
        g.globalAlpha=q*q*(.12+.83*edge);
        g.lineWidth=1+q*4*edge;g.strokeStyle='#fff2ad';
        g.beginPath();g.ellipse(x,y,160*shock,(spider?16:42)*shock,0,angle-.16,angle+.16);g.stroke();
      }
      for (let i=0;i<38;i++) {
        const a=rand(i+52)*2*PI, u=shock*(75+rand(4+i)*117);
        g.globalAlpha=q*q;
        g.save(); g.translate(x,y); g.scale(1,spider ? .36 : .76); g.rotate(a);
        g.fillStyle=i%4 ? '#ffaf39' : '#fffbcc';
        g.fillRect(u,0,-q*q*(12+34*rand(i)),1+i%3); g.restore();
      }
      g.restore();
    }
    for (let i=0; i<(rich?21:16); i++) {
      const a=rand((rich?60:72)+i)*2*PI, start=rand(i)*.09;
      const f=t-start;
      if (f<0) continue;
      const push=1-exp(-f*(rich?8:13)), end=rand(45+i), k=.46+end*.54;
      const extent=spider?(rich?53:37):(rich?69:97);
      const u=x+cos(a)*extent*k*push+f*22;
      const v=y+(sin(a)*(spider?69:39)-(spider?69:3))*push*k-f*(42+34*end);
      const r=(rich?35:24)*(.63+.47*rand(44+i))*sqrt(push);
      const twist=cos(3*a+f*8)*.65;
      const burn=clamp(1-f*(rich?1.77:2.6)+.38*rand(i+5));
      const smoke=clamp(f*10)*clamp((1.62-f)*1.34);
      curl(soot,u,v-6,r*1.58,r*1.36,a,smoke,.33*twist);
      curl(soot,u+r*.83,v-r,r*.9,r*.8,a+.4,smoke*.84);
      curl(heat,u,v,r*1.32,r,a,burn*1.49,twist*.83);
      curl(heat,u+.63*r*cos(a),v+.57*r*sin(a),r*.94,r*.41,a-.48,burn*1.52,-.69);
    }
    // 在主焰之前拱起的黑烟随冲击外翻，近处露出破口的余火。
    for (let i=0; i<12; i++) {
      const a=rand(350+i)*PI, f=max(0,t-.06), d=1-exp(-6*f);
      const u=x+cos(a)*d*(spider?54:97), v=y-d*(spider?118:47)*sin(a)-f*29;
      const radius=(14+rand(i+8)*18)*d;
      const fade=clamp(1.45-f);
      curl(soot,u,v,radius*1.33,radius,0,fade,.39);
      curl(heat,u,v+radius*.45,radius*.85,radius*.51,a-.5,clamp(1.18-f*1.8),.9);
    }
    // 爆心拖出尖锐的碎焰和缺口，随后被暗烟分开。地面尘浪更晚到达。
    for (let i=0;i<15;i++) {
      const a=spider ? (rand(i)-.5)*1.28-PI/2 : PI*(i%2)+(rand(37+i)-.5)*.71;
      const length=(54+rand(i+12)*89)*shock;
      curl(heat,x+cos(a)*length*.5,y+sin(a)*length*.5,length*.54,3+12*q,a,q*q*1.77,.6*cos(i));
      const dx=(i%2?1:-1)*(1-exp(-5*t))*(52+rand(i)*110);
      curl(soot,x+dx,ground-2-12*t,28,(7+11*rand(i))*shock,.11*sin(i),clamp(t*10)*clamp(1.2-t),.63);
    }
    curl(heat,x,y-shock*(spider?34:3),shock*(spider?29:71),shock*(spider?62:34),0,2.15*q*q);
    stamp(g,t,ground,rich);
    sparks(g,x,y,t,ground,false,spider);
    if (t>.09) {
      // 脚爪从爆心中翻出，甲板屑晚于白闪。散架计时从冲击帧开始。
      if (spider || t>.17) SA.ImpactSamples.fragments(g,spider?'flank_spider':'sentry',spider?2:1,t-.045,x,y,ground);
    }
  }
  SA.ImpactFire = { flame, blast };
})();
