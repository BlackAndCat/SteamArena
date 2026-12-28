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
  const scenes = { engine }, decks = { engine: rams };
  function make(id, s) { return scenes[id]?.(s); }
  function paint(a, ter, cam, t, front) { decks[ter.id]?.(a, ter, cam, t, front); }
  return { make, paint };
})();
