// 高压水炮的离线作用示意。水路只受装甲阻断，逐炉熄火，不改变车辆位置。
// 由展台提供 240×100 原生画布、循环相位和材质；返回总动力比例供界面显示。
(() => {
  const clamp = x => Math.max(0, Math.min(1, x));
  SA.Foundry.quench = (g, phase, mode, mt) => {
    const p = SA.Foundry.pen(g), { P, R, line, box, rivet, gauge } = p;
    const multiple = mode === 'multi', armored = mode === 'armor';
    // 命中后逐渐浇熄一座炉，停水后留出熄火时段，再自动重新点燃。
    const wet = armored ? 0 : phase < .85 ? clamp((phase - .5) / .1) : clamp((1 - phase) / .15);
    const power = 1 - wet / (multiple ? 2 : 1), t = phase * 3;
    const module = (id, x, y, opt = {}) => SA.SPR.drawModule(g, id, x, y, { mt, heat: .8, water: .7, t, ...opt });

    // 四段同型号履带承托相邻的机舱。车身固定，低动力不会产生击退位移。
    for (let i = 0; i < 4; i++) module('track', 48 + i * 48, 52, { phase: 0, connL: i > 0, connR: i < 3, ri: i, rn: 4 });
    box(48, 47, 192, 6);
    for (let x = 54; x < 238; x += 12) rivet(x, 49);

    // 前部水罐与散热器都是非装甲件，示意水束直接穿过这个区域。
    module('radiator', 48, 4);
    if (!armored) module('tank_s', 72, 28);
    line(76, 43, 105, 43, 3, P.brass[1]);
    line(76, 42, 105, 42, 1, P.brass[3]);
    module('boiler', 96, 4, { heat: .8 * (1 - wet) });
    if (multiple) module('boiler', 144, 4);
    else module('water', 144, 4);
    module('cockpit', 192, 4);
    SA.SPR.cockpitCrew(g, 'cockpit', 192, 4, { mt, seed: 0 }, null, { pilot: '你', t });
    if (armored) module('armor', 72, 4);

    // 原炉火精灵仍保留炉门、炉栅和外壳。仅把已浇湿的燃烧室逐行覆为湿煤。
    if (wet > 0) {
      const round = SA.stageOf('boiler', mt) > 1;
      for (let y = 19; y < 40; y++) for (let x = 11; x < 37; x++) {
        const dx = x + .5 - 24, dy = y + .5 - 29;
        if (round && dx * dx + dy * dy > 9 * 9) continue;
        if (y < 40 - wet * 22) continue;
        // 与原图同位的竖栅保留不动，水珠落在煤床的间隙上。
        if (round ? (x % 5 === 1 || Math.abs(dy + 4) < 1) : [14, 15, 20, 21, 26, 27, 32, 33].includes(x) || y === 25 || y === 26) continue;
        R(96 + x, 4 + y, 1, 1, ((x * 3 + y) % 9 === 0) ? P.water[0] : P.dark[(x + y) % 3 === 0 ? 2 : 1]);
      }
      // 灰斗余光随熄火消失，炉门下留下水滴和小水洼。
      if (wet > .8) R(107, 44, 26, 1, P.dark[1]);
      for (let i = 0; i < 5; i++) {
        const y = 38 + ((Math.floor(t * 20) + i * 9) % 18);
        R(104 + i * 7, y, 1, 2, P.water[2]);
      }
      R(105, 51, 28, 1, P.water[1]);
    }

    // 单独的压力表随受击炉供能下降。另一座锅炉仍独立燃烧、保持原有动力。
    gauge(107, 13, 3, .15 + .7 * (1 - wet));
    if (multiple) gauge(155, 13, 3, .85);

    const firing = phase >= .35 && phase < .68;
    if (firing) {
      const target = armored ? 75 : 119;
      const end = Math.round(8 + (target - 8) * clamp((phase - .35) / .15));
      // 两条硬像素水线穿过非装甲件，末端只在目标锅炉或前甲处溅开。
      line(0, 31, end, 31, 3, P.water[1]);
      line(0, 30, end, 30, 1, P.water[3]);
      for (let x = 7; x < end; x += 15) R(x + Math.floor(t * 45) % 9, 33, 4, 1, P.water[2]);
      if (end === target) {
        const frame = Math.floor(t * 14) % 4;
        for (let i = 0; i < 7; i++) {
          const dx = (i % 3) * 3 + frame, dy = (i - 3) * 3;
          line(target, 31, target - dx, 31 + dy, 1, P.water[i % 2 + 2]);
        }
        // 冷水命中热炉的白汽上升。甲板受击时只有向外溅开的水花。
        if (!armored) for (let i = 0; i < 6; i++) {
          const u = (t * 12 + i * 4) % 16;
          R(111 + i * 3 + Math.round(Math.sin(i + u) * 2), 27 - u, 3, 2, P.steam[i % 2 + 1]);
        }
      }
    }
    return power;
  };
})();
