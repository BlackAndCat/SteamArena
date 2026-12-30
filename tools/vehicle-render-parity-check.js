// 在 tools/spritesheet.html 控制台执行 await import('./vehicle-render-parity-check.js')。
// 用真实浏览器的原生旋转作对照，逐个比较 RGBA，避免固定某台机器的光栅化结果。
(() => {
  'use strict';
  const { SPR, LEGLAB } = SA;
  let images = 0, pixels = 0;
  function sample(id, options, native) {
    // 自定义材质保留原生旋转，回调仍用游戏自己的着色器。每次切换都会清空精灵缓存。
    SPR.setMatPass(native ? SPR.decorate : null);
    let sprite;
    SPR.drawModule({ drawImage: cv => { sprite = cv; } }, id, 0, 0, options);
    const { width, height } = sprite;
    return new Uint32Array(sprite.getContext('2d').getImageData(0, 0, width, height).data.buffer);
  }
  function compare(id, options) {
    const a = sample(id, options, true), b = sample(id, options, false);
    if (a.length !== b.length) throw Error(id + ' 画布尺寸改变');
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) throw Error(`${id} ${JSON.stringify(options)} 第 ${i} 个像素不同，原值 ${a[i]}，现值 ${b[i]}`);
    }
    images++;
    pixels += a.length;
  }
  try {
    // 六档材料轮换改装等级、喷汽与后坐，覆盖极低仰角、最大行程、跨过垂直方向的转身和缓存淘汰。
    for (const id of ['mg', 'mg_s', 'mg_heavy', 'mg2', 'cannon', 'cannon_s', 'cannon_m', 'side_cannon', 'cannon_heavy']) {
      const [lo, hi] = SA.MODULES[id].elev;
      for (let a = lo; a <= hi; a += 2) for (let mt = 1; mt <= 6; mt++) {
        compare(id, { a, mt, up: mt % 4, feed: mt, motion: { k: [0, 2, 4, 6, 8, 10][mt - 1] } });
      }
      for (const a of [8, 10, 36, 54, 72, 88, 90, 104]) compare(id, { a, mt: 4, feed: 3, motion: { k: 7 } });
    }
    // 重炮试驾逐度转动。炮尾可能碰到旋转图层的裁切边，特查切换前后的半透明像素。
    for (let a = -6; a <= 34; a++) for (const k of [6, 7, 8, 9, 10]) compare('cannon_heavy', { motion: { a, k } });
  } finally {
    SPR.setMatPass(null);
  }

  // 让相邻两行的首尾同时接触边界。用显式越界判定检查遮罩描边与多像素倒角的先后顺序。
  const w = 12, h = 8, pen = LEGLAB.Pen(w, h), ramp = ['#110000', '#220000', '#330000', '#440000'];
  const has = (x, y) => x >= 0 && x < w && y >= 0 && y < h && ((x < 5 && y < 6) || (x >= 7 && y >= 3));
  for (const bevel of ['ls', 'l', 's', '']) for (const bw of [1, 3]) {
    pen.rect(0, 0, 5, 6).rect(7, 3, 5, 5).paint(ramp, { bevel, bw });
    pen.flushSprite({ putImageData({ data }) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        let level = -1;
        if (!has(x, y)) {
          for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (has(x + i, y + j)) level = 0;
        } else {
          level = 2;
          for (let i = 1; i <= bw; i++) {
            if (bevel.includes('l') && (!has(x - i, y) || !has(x, y - i))) { level = 3; break; }
            if (bevel.includes('s') && (!has(x + i, y) || !has(x, y + i))) { level = 1; break; }
          }
        }
        const offset = (y * w + x) * 4;
        if (data[offset] !== (level + 1) * 17 || data[offset + 3] !== (level < 0 ? 0 : 255)) throw Error(`遮罩边缘不同，位置 ${x},${y}，倒角 ${bevel} ${bw}`);
      }
    } });
  }
  console.log('炮组像素和腿部遮罩检查通过', { images, pixels });
  return { images, pixels };
})();
