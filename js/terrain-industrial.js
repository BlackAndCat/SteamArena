// 工业巨构。背板只烘焙一次，运转中的传动件读战斗时钟，战斗层外形完全取自场内实体。
window.SA = window.SA || {};
SA.TerrainIndustrial = (() => {
  const { pen, brass, steel, rust, plume } = SA.TerrainMachinery;
  const { sin, cos, round, PI } = Math, G = SA.K.CELL * 2;
  const worn = ['#292328', '#433032', '#6d4936', '#986740', '#b99158', '#e8c68b'];
  const iron = ['#10161d', '#1c242c', '#303b43', '#45545a', '#777d77', '#cbc4a8'];

  // 差分机的同轴位轮分层交错，转动时凸齿从狭缝依次掠过。不在滚筒上印字或加读数。
  function engine(s) {
    const { back: b, near: n, width, mix, rnd } = s, a = pen(n.g);
    const rods = [], drums = [];
    function draw() {
      for (let y = 0; y < 570; y += 4) {
        const color = mix('#231e2a', '#856044', y / 570);
        s.skyBand.box(0, y, 1, 4, color); b.box(0, y, width, 4, color);
      }
      // 后排细轴透过铜窗，随镜头有另一层视差。
      for (let x = 0; x < width; x += 56) {
        b.box(x, 0, 13, 570, '#38292b'); b.box(x + 5, 0, 3, 570, '#604132');
        for (let y = 49; y < 570; y += 68) {
          b.box(x + 11, y, 41, 38, '#58372e'); b.box(x + 16, y, 25, 38, '#976441');
          b.box(x + 22, y, 7, 38, '#bf8755'); b.box(x + 11, y + 18, 41, 5, '#503130');
        }
      }
      for (let x = 224; x < width; x += 448) {
        a.wheel(x, 307, 212, x, worn, 62);
        for (const d of [-1, 1]) {
          const u = x + d * 187;
          a.beam(u, 0, u, 820, 61, iron);
          for (let j = 0; j < 3; j++) a.box(u - 22 + j * 16, 0, 7, 820, '#21232a');
          for (const h of [63, 212, 440, 643]) {
            a.plate(u - 39, h, 78, 31, worn); a.plate(u - 34, h + 31, 68, 13, iron);
          }
          rods.push({ x: u, phase: x + d * 1.56 });
        }
        for (let i = -1; i <= 1; i++) {
          const u = x + i * 97, h = i ? 135 : 72, count = i ? 6 : 8;
          a.beam(u, 0, u, 820, 21, worn);
          for (let j = 0; j < count; j++) {
            const v = h + j * 60;
            a.oval(u, v + 45, 44, 7, '#312228');
            a.box(u - 44, v, 88, 45, worn[0]);
            for (let k = -42; k < 42; k += 2) {
              const f = Math.sqrt(1 - k * k / 1800), y = v + round(f * 5);
              const index = Math.max(1, round(2.6 + 1.7 * cos((k + 12) / 17)));
              a.box(u + k, y, 2, 40, worn[index]);
              a.box(u + k, y + 1, 2, 3, worn[index + 1]);
              a.box(u + k, y + 35, 2, 3, worn[index - 1]);
            }
            for (let k = -41; k <= 41; k += 6) a.box(u + k, v + 42, 4, 8, worn[2]);
            drums.push({ x: u, y: v + 11, phase: rnd(700) / 100, dir: (j + i) % 2 ? 1 : -1 });
          }
          for (const v of [h - 17, h + count * 60 - 8]) a.plate(u - 47, v, 94, 16, iron);
        }
        for (const y of [29, 563, 755]) {
          a.beam(x - 224, y, x + 224, y, 24, iron);
          for (const d of [-1, 1]) a.beam(x + d * 185, y, x + d * 66, y + 88, 15, worn);
        }
      }
      n.box(0, 0, width, 820, '#3e302a72');
    }
    function animate(g, t) {
      const p = pen(g);
      // 凸轮先蓄力，越过死点才送进下一齿。相邻滚轮反向，连杆共用同一根偏心轴。
      for (const r of drums) {
        const f = t * 0.67 + r.phase, turn = (Math.floor(f) + Math.min(1, (f % 1) * 3)) * 0.48;
        for (let i = 0; i < 13; i++) {
          const k = i * 2 * PI / 13 + turn * r.dir, w = cos(k);
          if (w < 0.1) continue;
          const x = r.x + sin(k) * 41, y = r.y + w * 4;
          p.box(x - w * 4, y, w * 9, 19, '#42272bb8'); p.box(x - w * 4, y + 19, w * 9, 2, '#cd9f60a8');
        }
      }
      for (const r of rods) {
        const k = r.phase + t * 2.13, x = r.x, y = 287 + sin(k) * 106;
        p.beam(x, y - 161, x, y + 204, 14, worn);
        p.plate(x - 23, y - 23, 46, 52, worn); p.wheel(x, y, 17, k, worn, 12);
      }
      for (let y = 0; y < 820; y += 12) {
        g.globalAlpha = 0.22 + Math.min(0.55, Math.max(0, y - 110) / 680);
        p.box(0, y, width, 12, '#232832');
      }
      g.globalAlpha = 1;
    }
    return { draw, animate, overcast: true };
  }

  // 每根柱单独抬升。顶面不随警告抖动，振动的齿条、松动的销轴和喷口在实际缝隙内侧。
  function rams(a, ter, cam, t, front) {
    if (front) return;
    const { box, rod, plate, bolt, wheel } = a, { cells } = ter.works.motion;
    for (const c of cells) {
      if (c.r.x < cam.x - 60 || c.l.x > cam.x + cam.w + 60) continue;
      const x = c.x, y = round(c.y), l = c.l.x, w = c.r.x - l, h = cam.y + cam.h - y + 80;
      const shake = c.warn ? round(2 * sin(t * 89 + x)) : 0;
      box(l, y, w, h, '#121821'); box(l + 6, y + 7, w - 12, h, '#393836');
      // 旧石砌柱芯上嵌一副铸铁闸板。石块接缝错列，向下被油渍和井道阴影吞没。
      for (let j = 0; j < h / 37; j++) {
        const v = y + 39 + 37 * j;
        for (let k = 0; k < 3; k++) {
          const u = x - 87 + 58 * k + (j % 2 ? 3 : 0), q = sin(x + j * 7 + k * 81);
          box(u, v, 57, 35, q > 0.6 ? '#514c42' : q < -0.4 ? '#373837' : '#47443e');
          box(u, v, 57, 2, '#6c6251'); box(u + 3, v + 32, 54, 3, '#26272a');
        }
        box(x - 86, v, 172, 36, '#121724' + (j > 5 ? '9d' : '4b'));
      }
      for (const d of [-1, 1]) {
        const u = x + d * 70;
        rod(u, y + 5, u, y + h, 28, iron[0]); rod(u, y + 5, u, y + h, 19, iron[2]);
        rod(u - 5, y + 5, u - 5, y + h, 3, iron[4]);
        for (let v = y + 54; v < y + h; v += 29) {
          bolt(u, v, iron); box(u + d * 16 - 4, v + shake, 9, 14, worn[2]);
        }
      }
      plate(x - 46, y + 44, 92, 108, iron);
      if (c.h > 2 * G) {
        // 长行程柱露出较大的减速齿轮，短柱上的双缸连杆则直接推动顶盖。
        wheel(x, y + 97 + shake, 39, c.y / 33, worn, 18);
      } else {
        for (const d of [-1, 1]) {
          const u = x + d * 23;
          a.beam(u, y + 58, u, y + 138, 12, worn);
          plate(u - 12, y + 79 + shake, 25, 55, iron);
          box(u - 9, y + 98 + shake, 19, 8, worn[3]);
        }
        a.beam(x - 28, y + 64 + shake, x + 28, y + 64 + shake, 11, worn);
      }
      for (let j = 0; j < 5; j++) box(x - 28, y + 170 + j * 9, 56, 5, iron[0]);
      plate(l, y + 8, w, 26, iron); box(l, y + 5, w, 6, iron[0]);
      box(l + 2, y, w - 4, 6, '#bea976'); box(l + 3, y, w - 6, 2, '#ffe2a5');
      for (let u = l + 12; u < l + w - 6; u += 13) box(u, y + 2, 3, 4, '#675744');
      for (const d of [-1, 1]) {
        const u = x + d * 82;
        plate(u - 12, y + 4 + shake, 24, 24, brass); box(u - 7, y + 6, 14, 5, '#261c21');
        const vent = u + d * 8;
        if (c.warn || c.phase) plume(a, vent, y + 5, t + (x + 1000) / 97, c.warn ? 140 : 65, 19, d * 21, '#fff8e3', c.warn ? 19 : 11);
        else if (sin(t + x + d) > 0.67) plume(a, vent, y, t, 34, 9, 10, '#b9b7a9', 6);
      }
    }
  }
  // 红砖高架渠。跨中的拱券由逐层缩进的砖带砌出，桥孔留空，能从两道拱下看到山谷与厂区。
  function arch(a, x, y, r, depth, p) {
    const { box, rod } = a;
    for (let j = -r; j < r; j += 2) {
      const h = r - Math.sqrt(r * r - j * j);
      box(x + j, y, 2, h + 28, p[2]);
    }
    for (const d of [-1, 1]) {
      const u = x + d * (r - 12);
      box(u - 12, y + r, 24, depth, p[1]); box(u - 5, y + r + 20, 12, depth, p[2]);
      box(u - 15, y + r + 8, 30, 19, p[3]); box(u - 18, y + r + 12, 36, 6, p[4]);
    }
    for (let j = 0; j < 72; j++) {
      const f = (j + 0.5) * PI / 72, u = cos(f), v = sin(f);
      const X = x + (r - 5) * u, Y = y + r + 19 - (r - 5) * v;
      rod(X + u, Y - v, X - 22 * u, Y + 22 * v, Math.ceil(r * 0.046) + 1, p[j % 4 ? 3 : 2]);
      rod(X - 22 * u, Y + 22 * v, X - 29 * u, Y + 29 * v, Math.ceil(r * 0.046) + 1, p[0]);
    }
    box(x - 9, y + 13, 19, 43, p[4]); box(x - 7, y + 15, 13, 36, p[3]);
    box(x - r, y - 8, 2 * r, 19, p[1]); box(x - r, y - 7, 2 * r, 5, p[4]);
  }
  function artery(s) {
    const { back: b, near: n, width, mix, rnd } = s;
    const p = ['#41474d', '#59494b', '#78514a', '#965f4d', '#b18364'];
    function draw() {
      for (let y = 0; y < 570; y += 5) {
        const c = mix('#738d9a', '#e8ddbe', Math.min(1, y / 378));
        s.skyBand.box(0, y, 1, 5, c); b.box(0, y, width, 5, c);
      }
      for (let j = 0; j < 3; j++) for (let x = 0; x < width; x += 3) {
        const u = 2 * PI * x / width, h = 236 + 50 * j + 62 * sin(2 * u + j) + 26 * sin(7 * u - j) + rnd(7);
        b.box(x, h, 3, 570 - h, ['#acb6b6','#94a4aa','#81929a'][j]);
      }
      for (let x = 8; x < width - 55; x += 32 + rnd(48)) {
        const y = 371 + rnd(74), h = 45 + rnd(176), c = x % 3 ? '#737b7e' : '#767572';
        b.box(x, y, 66, 570 - y, c); b.box(x + 9, y - h, 16, h, c);
        b.box(x + 6, y - h - 7, 22, 8, c); b.box(x + 10, y - h + 16, 14, 5, '#bab9aa');
        for (let j = 0; j < 9; j++) b.box(x + 5 + j * 7, y + 11, 4, 13, j % 4 ? '#c6a773' : '#545a62');
        const drift = 6 + rnd(12), lift = 3 + rnd(6), soot = rnd(3);
        if (soot) for (let j = 0; j < 11; j++) {
          const u = x + 15 + j * drift, v = y - h - 14 - 28 * (1 - Math.exp(-j * 0.51)) - j * lift;
          if (u > width + 40) break;
          b.oval(u, v + rnd(13), 10 + j * 4, 7 + rnd(6) + j * 2, soot === 1 ? '#68717c31' : '#e7e2d549');
        }
      }
      const a = pen(n.g);
      // 两座远岸吊架的桁梁横跨烟囱群。垂下的空钩只在远景，和车道上的阀闸错开。
      for (const [x, y, d] of [[492, 157, -1], [1380, 205, 1]]) {
        const far = pen(b.g), tint = ['#667781','#75848a','#768289','#808987','#969d96'];
        for (const j of [-1, 1]) far.beam(x + j * 38, 517, x + j * 8, y, 11, tint);
        far.beam(x - d * 48, y, x + d * 165, y, 12, tint);
        far.beam(x, y - 55, x, y + 12, 9, tint);
        far.rod(x - d * 42, y, x, y - 55, 3, tint[1]); far.rod(x + d * 158, y, x, y - 55, 3, tint[1]);
        far.rod(x + d * 149, y, x + d * 149, y + 66, 2, tint[0]);
        far.oval(x + d * 149, y + 69, 4, 7, tint[0]);
        for (let k = 0; k < 6; k++) far.rod(x - 11 - 4 * k, y + k * 44, x + 14 + 4 * k, y + 44 + k * 44, 5, tint[1]);
      }
      for (let x = 112; x < width; x += 224) {
        arch(a, x, 358, 112, 377, p);
        a.beam(x - 112, 333, x + 112, 333, 23, p);
        for (let j = -103; j <= 95; j += 18) a.rod(x + j, 295, x + j, 320, 3, p[0]);
        a.rod(x - 112, 295, x + 112, 295, 3, p[0]);
        if ((x - 112) % 672 === 0) {
          a.plate(x - 30, 251, 60, 110, p);
          a.rod(x, 197, x, 251, 24, p[1]); a.plate(x - 21, 185, 42, 13, p);
          a.wheel(x, 290, 21, 0.5, p); s.plumes.push([x, 185]);
        }
      }
      for (let y = 203; y < 820; y += 9) n.box(0, y, width, 9, y < 325 ? '#abc2cb29' : y < 505 ? '#aec2cc61' : '#aec2cca6');
    }
    function animate(g, t) {
      const a = pen(g);
      for (let i = 0; i < 64; i++) {
        const x = ((i * 173 + t * 10) % (width + 352)) - 176;
        a.oval(x, 284 + (i * 71) % 336 + sin(t * 0.52 + i) * 14, 160, 25, '#f0f4ee0e');
      }
    }
    return { draw, animate, overcast: true };
  }
  // 冷凝水珠沿红铜管背向下淌。大管和砖座不随弹坑凹陷，顶部栈道和被掀开的铁皮才读现时剖面。
  function pipeline(a, ter, cam, t, front) {
    if (front) return;
    const { box, rod, bolt, plate, wheel } = a;
    const l = Math.floor(cam.x - 32), r = Math.ceil(cam.x + cam.w + 32);
    const y = Math.round(ter.works.climate.mainY) + 41;
    for (let x = Math.floor((l - 160) / 320) * 320; x < r + 160; x += 320) arch(a, x, y + 105, 160, 620, rust);
    for (let x = Math.floor(l / 80) * 80; x < r; x += 80) {
      const v = ter.at(x);
      if (v < y - 22) {
        a.beam(x, v + 8, x, y + 18, 11, iron);
        a.beam(x, v + 12, x + 80, y + 21, 7, iron);
      }
    }
    box(l, y, r - l, 108, '#201b23');
    for (const [v, h, color] of [[3, 98, '#52282b'], [6, 79, '#70342b'], [10, 60, '#994a32'],
      [12, 38, '#b5623b'], [19, 12, '#d18c59'], [20, 3, '#f5cb86'], [90, 3, '#7e4141']])
      box(l, y + v, r - l, h, color);
    for (let x = Math.floor(l / 14) * 14; x < r; x += 14) {
      const h = sin(x * 3.16);
      box(x, y + 7, 3 + h * 2, 12 + 21 * (h + 1), '#40252a3a');
      box(x, y + 60, 7, 3, '#6a352e');
      if (h > 0.51) box(x + 5, y + (t * 19 + x + 2000) % 85, 2, 4, '#fee1b49e');
    }
    for (let x = Math.floor((l - 50) / 192) * 192; x < r + 50; x += 192) {
      plate(x - 15, y - 6, 30, 120, iron);
      for (const d of [-1, 1]) {
        rod(x + d * 16, y, x + d * 16, y + 107, 6, worn[3]);
        for (let v = 4; v < 108; v += 15) bolt(x + d * 15, y + v, worn);
      }
      if (x % 576 === 0) {
        plate(x - 52, y + 24, 104, 59, iron);
        wheel(x, y + 52, 38, 0.31, rust); wheel(x, y + 52, 12, 0, brass);
      }
    }
    for (let x = l; x < r; x++) {
      const v = round(ter.at(x));
      box(x, v, 1, 21, iron[0]); box(x, v, 1, 3, '#fee3a9');
      box(x, v + 4, 1, 11, x % 8 ? iron[3] : iron[1]); box(x, v + 18, 1, 2, worn[4]);
      if (x % 16 === 0) box(x, v + 9, 3, 3, iron[5]);
    }
  }
  const scenes = { engine, artery }, decks = { engine: rams, artery: pipeline };
  function make(id, s) { return scenes[id]?.(s); }
  function paint(a, ter, cam, t, front) { decks[ter.id]?.(a, ter, cam, t, front); }
  return { make, paint };
})();
