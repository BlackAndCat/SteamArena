// 样机的火焰和爆心共用一张局部热量图。两像素一级，流动噪声只沿喷流和烟柱平移，静止回看不会跳色。
(() => {
  'use strict';
  const { sin, cos, max, min, floor, round, abs, sqrt, PI } = Math;
  const clamp = x => max(0, min(1, x));
  const tile = document.createElement('canvas');
  tile.width = 160; tile.height = 90;
  const pen = tile.getContext('2d'), raster = pen.createImageData(160, 90);
  const noise = Float32Array.from({ length: 4096 }, (_, i) => sin(i * 394.73) * 3135.59 % 1);
  const field = (x, y) => noise[(x & 63) + (y & 63) * 64];
  function grain(x, y) {
    const a = floor(x), b = floor(y), u = x - a, v = y - b;
    return (field(a,b) * (1-u) + field(a+1,b) * u) * (1-v) +
      (field(a,b+1) * (1-u) + field(a+1,b+1) * u) * v;
  }

  // 先积聚连续的热区，最后按热量取离散色阶。过渡带留下透出铆钉和板缝的暗红薄边。
  const colors = [[37,30,39],[71,41,40],[128,39,27],[203,47,18],[250,82,16],
    [255,135,20],[255,184,34],[255,219,76],[255,245,156],[255,255,228]];
  function dot(i, h, smoke) {
    const p = raster.data;
    if (h <= 0) return;
    const rgb = colors[min(9, floor(h * 7))];
    p[i] = rgb[0]; p[i+1] = rgb[1]; p[i+2] = rgb[2];
    p[i+3] = 255 * clamp(h * 2.1) * (1 - smoke * 0.48);
  }
  function paint(g, x, y) {
    pen.putImageData(raster, 0, 0);
    g.drawImage(tile, x, y, 320, 180);
  }
  // 同一股火命中后分两路转弯。甲贴甲回卷，乙分股翻涌；停喷时根部先断，尾焰沿原方向追上。
  function flame(g, take, t, ox, y, x, top, ground) {
    const length = x - ox, reach = t / .22 * length, tail = (t - 1.32) * length / .22;
    const split = take === 2, up = y - top, down = ground - y, age = t - .22;
    const feed = clamp(age * 6) * clamp((1.82 - t) * 3.6);
    raster.data.fill(0);
    for (let j = 0; j < 90; j++) {
      const v = j * 2 - 124;
      if (v >= down) break;
      for (let i = 0; i < 160; i++) {
        const d = i * 2, u = d - length, q = min(1, d / length);
        if (d > reach + 4 || u > 89) continue;
        let h = 0;
        if (d >= tail && u < 12 && abs(v) < 49) {
          const wave = d * .068 - t * 21;
          const curl = 7 * sin(wave) + 4 * sin(1.6 * wave + 2.7);
          const k = v + q * q * 10 - q * curl;
          const r = 5 + q * (split ? 8 : 24);
          const dist = split ? min(abs(k * 1.23), abs(abs(k) - 26 * sin(q*2.5) - 7 * q * sin(wave + 1.2))) : abs(k);
          h = (1.75 - .56 * q - dist / r) * clamp((reach - d + 5) * .07) * clamp((d - tail) * .045);
          if (h > -.5) h += .56 * grain((d - t*380)/13, v/7) + .32 * grain((d-t*270)/4, v/3);
        }
        if (age > 0 && u > -73) {
          // 装甲立面向上卷过棱边，向下只在地面以上摊开。
          const bend = split ? 22 * sin(12*t + v*.085) : -8 * cos(11*t + v*.09);
          const lift = up + v;
          const lip = abs(lift + 5 + 12 * sin(.075*u - 11*t));
          const crown = 1.1 - lip/24 - abs(u - 13 - bend)/55;
          const wall = 1.22 - abs(u + 6 + bend) / 37 - abs(v)/114;
          const bed = 1.18 - (down - v)/22 - abs(u+4) / 80;
          let wrap = max(crown,wall,bed);
          if (u > 0 && lift > 2 && v < down-10) wrap -= u / 24;
          if (wrap > -.6) {
            wrap += .79 * grain((u+bend)/13, v/12 + t*11) + .39 * grain(u/5, v/5 + t*29);
            h = max(h, wrap * feed);
          }
        }
        dot((j*160 + i)*4, h, 0);
      }
    }
    paint(g,ox,y-124);
    if (age > 0) {
      // 余烬和汽雾逐步脱开，不把雾画成仍在驱动的喷口。
      for (let i=0; i<38; i++) {
        const f = (age*1.65 + i*.37)%1, a = i*2.4;
        const px = x-8 + sin(a+f*3)*f*74, py = y - f*(65 + 57*cos(a));
        g.globalAlpha = (1-f) * clamp(age*6) * clamp((2.2-t)*2.4);
        g.fillStyle = t > 1.58 ? '#bfd3d763' : i%2 ? '#ffcc47' : '#ff661a';
        const s = t > 1.58 ? 6+round(f*11) : 2;
        g.fillRect(round(px),round(py),s,s+2);
      }
      g.globalAlpha = 1;
    }
  }

  // 用真实兵种的零件切片。阻力限制远端横飞，重件先落，最后一次触地后静止。
  function fragments(g, kind, variant, t, x, y, ground) {
    const parts = SA.MobArt.DEBRIS[kind], light = kind === 'soldier', spider = kind === 'flank_spider';
    for (let i = 0; i < (light ? 7 : 16); i++) {
      const s = i*2.399, forward = variant === 2, base = ground - (i ? 4 : light ? 11 : 7);
      const vx = light ? (forward ? 232 : 38) + cos(s)*130 : cos(s)*320 + (spider ? 0 : 95);
      const vy = i ? 110 + (1+sin(s)) * (forward ? 142 : 84) : 76;
      if (light && t < .2) {
        const r = t * 380;
        g.fillStyle = i%2 ? '#ffe390' : '#ff9744';
        g.fillRect(round(x+r*cos(s)),round(min(base,y+r*sin(s))),round((.2-t)*33),2);
      }
      const first = (vy + sqrt(vy*vy + 1540*(base-y))) / 770;
      const age = max(0,t-first), rebound = i ? 95 : 38;
      const dy = t < first ? y + (385*t-vy)*t : base + min(0,(385*age-rebound)*age);
      const dx = x + vx * (1 - Math.exp(-2*min(t, first+.22))) / 2;
      const rot = age > .18 ? 0 : floor(t*(12 + i%5));
      const art = SA.MobArt.piece(parts[i%parts.length],rot);
      const side = light && !i ? 22 : i%3 ? 9 : 13;
      g.globalAlpha = i<5 ? 1 : clamp(2.4-t*1.6);
      g.drawImage(art.c,round(dx-side/2),round(dy-side/2),side,side);
    }
    g.globalAlpha = 1;
  }
  function blast(g, spider, take, t, x, y, ground) {
    const high = take === 2, lift = spider ? 10 : ground-y;
    const shock = 1 - Math.exp(-11*t), q = clamp(1-t/.61);
    const size = spider ? .78 : 1, r = size * (12+55*shock);
    const ry = high ? r*1.32 : r*.78, rx = high ? r*.71 : r*1.3;
    // 背光短闪、冲击锋和铆钉拖尾分时展开，蜘蛛的冲击锋从脚下发散。
    if (t < .47) {
      g.save(); g.beginPath(); g.rect(0,0,g.canvas.width,ground); g.clip(); g.translate(x,y);
      g.scale(1,spider ? .32 : .8);
      g.globalAlpha = q*q;
      g.lineWidth = 1+6*q; g.strokeStyle = '#ffcf74';
      g.beginPath();g.arc(0,0,(high?95:147)*shock,0,2*PI);g.stroke();
      for (let i=0;i<42;i++){
        const a = i*2.4, tip = shock * (55+97*(.5+.5*sin(i*17)));
        g.save();g.rotate(a);g.fillStyle = i%3 ? '#ffaf24' : '#ffffd9';
        g.fillRect(tip,0,-(1+q*q*(17+i%7*7)),1+i%3);g.restore();
      }
      g.restore();
    }
    if (t < 1.65) {
      raster.data.fill(0);
      const drift = 55*t + (high ? 21 : 0)*shock;
      for(let j=0;j<90;j++){
        const v = 2*j-168 + lift;
        if(v>lift)break;
        for(let i=0;i<160;i++){
          const u=2*i-160;
          const dx=(u-(spider?0:14)*shock)/rx, dy=(v+drift)/ry;
          const n=grain(u/19-1.8*t,v/18+5*t)+.46*grain(u/6,v/6+7*t);
          const radius=sqrt(dx*dx+dy*dy);
          // 掀板构图沿斜向喷出三条高温破口，低位构图则让尘浪快速追上冲击锋。
          const edge=high ? min(abs(u+v*.36),abs(u-v*.47),abs(u+v*.09+13)) : abs(v-lift+6);
          const jet= 1-edge/13 - (high ? abs(v)/120 : abs(u)/148)/max(.01,shock);
          const thermal=max(1-radius,jet) + .42*n - .04;
          const ash=clamp(1.65-t);
          const h=thermal*(.46*ash+2.35*q*q)+max(0,1-radius*1.8)*q*1.37;
          dot(4*(j*160+i),h,1-q);
        }
      }
      paint(g,x-160,ground-168);
    }
    for (let i = 0; i < 32; i++) {
      const a = (i%2?-1:1) * (45+i*3), f=clamp(t-.02*(i%7));
      g.globalAlpha = .72 * clamp(f*14) * (1-f);
      g.fillStyle = i%3 ? '#b4885f' : '#dab781';
      g.fillRect(round(x+a*(1-Math.exp(-5*f))),ground-2-round((i%7+1)*5*f),11,3+i%4);
    }
    g.globalAlpha = 1;
    if (t>.045) fragments(g,spider?'flank_spider':'sentry',take,t-.045,x,y,ground);
  }
  SA.ImpactSamples = { flame, blast, fragments };
})();
