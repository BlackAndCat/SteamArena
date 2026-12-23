// 冠军赛绶带奖章。图形按 40×40 的整像素绘制，进度和展示尺寸由调用方决定。
window.SA = window.SA || {};

SA.Medals = (() => {
  const P = SA.PAL;
  // 章框从暗边到抛光高光。绶带、珐琅底与浮雕各自配色，外形取逐行半宽。
  const copper = ['#381913', '#843f29', '#c16b3f', '#f2a365', '#ffda9b'];
  const silver = [P.iron[0], P.iron[2], '#8797a7', '#c4d2d6', P.white];
  const gold = [...P.brass, '#fff4b2'];
  const round = [4, 6, 8, 9, 10, 11, 12, 12, 13, 13, 13, 14, 14, 14, 14, 14, 14, 13, 13, 13, 12, 12, 11, 10, 9, 8, 6, 4];

  // 只画左半，行末贴着中线。右半的金属压暗一级，保留左上来光。
  const ribbon = [
    '###########', '#h*hmmhhhmhh', '#o*boomommmm', '##boooooobbb',
    '#vavvvaoo', '#Lavvaahh', '#LavaLahh', '#LavaLahh', '#Lavvaahh',
    '#avvaahm', '#vvvaam', '#bvvao', '#baao', '#bbbb',
  ];
  const designs = {
    // 煤灰寡妇。铜胎上的八条煤黑细腿，背部红斑收成花苞。
    6: {
      rim: copper, silk: ['#65232c', '#ba3542', '#f46650'], enamel: '#ecb875', shape: round,
      top: 16, relief: [
        'kkkk', 'ksskk', 'k.kkrRR', 'k..krRrY', 'kk.kkRrr', 'kkkkkrk',
        'kk..kkkkk', 'kkkkkkk', 'kkkss', 'kkkkkkk', 'kk..kkkk', 'k..kkkRk',
        'k.kk.kkk', 'kk..kk', 'k.....', 'k.....', 'k....', 'k....',
      ],
    },
    // 码头齐射。八角舷窗与两侧系缆耳，蓝釉里嵌银锚。
    10: {
      rim: silver, silk: ['#174466', '#2377a0', '#68bfce'], enamel: '#163857',
      shape: [8, 9, 10, 11, 12, 13, 14, 14, 14, 14, 14, 14, 15, 15, 15, 15, 14, 14, 14, 14, 14, 14, 13, 12, 11, 10, 9, 8],
      top: 15, relief: [
        'hh', 'h*m', 'hm.', 'hm.', 'ohh', 'mh', 'b*hhhh', 'bmmmmo', 'h', 'h',
        'h......h', 'hh.....h', 'h*hh...h', 'o*m....h', 'hh...hh', 'ohhhh*', 'oohhh', 'omh', 'o',
      ],
    },
    // 黄铜公爵。礼帽缠一圈黄铜，帽檐下留出煤球的眼睛和翘起的胡梢。
    16: {
      rim: gold, silk: ['#145049', '#24836c', '#65bf8c'], enamel: '#365b50',
      shape: [4, 7, 9, 10, 11, 12, 12, 13, 13, 14, 16, 16, 16, 15, 15, 16, 16, 16, 14, 13, 13, 12, 12, 11, 10, 9, 7, 4],
      top: 15, relief: [
        'kkkkk', 'kssddd', 'ksdkkk', 'ksdkkk', 'kddkkk', 'kkdkkk', 'k*hhhG', 'kmmomG',
        'kkddddddd', 'dssssssss', 'kkkkkkk', 'kkWWkk', 'kkWWkk', 'h..kkdkkk', 'ohkkkhhhm', 'mhhh**hh', 'omhhmmo', 'ooo..',
      ],
    },
    // 铁甲圣堂。铁盾下缘收尖，尖塔间留出三道透着炉火的长窗。
    22: {
      rim: silver, silk: ['#611b23', '#992738', '#e65846'], enamel: '#5f2631',
      shape: [14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 14, 13, 13, 12, 12, 11, 10, 9, 8, 7, 6, 5, 4, 2, 1],
      top: 15, relief: [
        'Y', 'YG', 'G', 'h', '*m', 'hhm', 'G....hhm', 'h...hhhm', 'hm..h*hhm',
        'hhm.hmmhb', 'hmmohmYYb', 'hYbohmYYb', 'hGbohmGGb', 'hGbohmGGb', 'hmmmmmm', 'ohhhh', 'omm', 'o',
      ],
    },
    // 差分机。齿圈包住一枚黄铜齿轮和蓝绿玻璃轴心。
    28: {
      rim: copper, silk: ['#18444d', '#26868e', '#63dfc3'], enamel: '#13333c',
      shape: [3, 3, 9, 10, 11, 11, 11, 13, 14, 14, 13, 13, 16, 16, 16, 16, 13, 13, 14, 14, 13, 11, 11, 11, 10, 9, 3, 3],
      top: 15, relief: [
        'YY', 'YG', 'YY..YGG', 'YGYYYYG', 'YGGGGGG', 'YGGg..', 'YGGg...', 'YGg..TT',
        'YYGYGg.TWt', 'YGGGGg.Ttt', 'ggGGGg.ttt', 'GGg..tt', 'GGGg...', 'gGGg..', 'GGGGGGG', 'GgggGGG', 'gg..gGG', 'Gg', 'gg',
      ],
    },
    // 维多利亚女王号。双翼托起镶红宝石的王冠，紫绶带配金扣。
    34: {
      rim: gold, silk: ['#512654', '#8e4482', '#d978bc'], enamel: '#47224c', shape: round,
      top: 14, relief: [
        'h', '*m', 'm', 'hhh', 'hhmo', 'hhRro', 'hhRRrrh', '*..hRrrrh', 'hh.hRrrrhh',
        'mhhrRrrrhh', 'omhRrrrhh', 'hmmrrrhh', 'hWhhWhh', 'hmmmmTt', 'hRRhTtt', 'hrohhtt', 'oohhho', '*hhhhh', 'ommmm',
      ],
    },
    // 大奖赛。蓝绶带、八角金框和一只双耳金杯，杯腹镶红石，底座留两级台阶。
    tour: {
      rim: gold, silk: ['#192d63', '#3058a2', '#6db8dc'], enamel: '#182b4b',
      shape: [8, 9, 10, 11, 12, 13, 14, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 15, 14, 13, 12, 11, 10, 9, 8],
      top: 15, relief: [
        '*hhhhhh', 'h*mmmmm', 'o*hhhm', 'h*hhm*YGGG', 'h..om*YGGG', 'm..om*YGGY',
        'h..gm*YGRr', 'm..gmhYGrR', 'oh..mhYGG', 'omhhmGGG', 'ommmGGG', 'ohmG',
        'hm', 'h*Y', 'om', 'hm', '*hhh', 'h*YYYY', 'ommmmm', 'ggggggg',
      ],
    },
  };

  // 从绶带到浮雕逐层覆盖。字符只标记色阶，点号保留已画好的底层。
  function paint({ rim, silk, enamel, shape, top, relief }, wings) {
    const pixels = Array.from({ length: 40 }, () => Array(40));
    const colors = {
      '#': P.dark[0], b: rim[0], o: rim[1], m: rim[2], h: rim[3], '*': rim[4],
      v: silk[0], a: silk[1], L: silk[2], k: P.dark[0], d: P.dark[2], s: P.iron[2],
      g: gold[1], G: gold[2], Y: gold[3], W: P.white, R: '#ff684a', r: '#b32238',
      T: P.water[3], t: P.water[2],
    };
    const shadow = { '*': 'h', h: 'm', m: 'o', L: 'a', Y: 'G' };
    function stamp(y0, rows) {
      rows.forEach((row, i) => {
        const line = pixels[y0 + i];
        for (let j = 0; j < row.length; j++) {
          const c = row[j], x = 20 - row.length + j;
          if (c === '.') continue;
          line[x] = colors[c];
          line[39 - x] = colors[shadow[c] || c];
        }
      });
    }
    stamp(0, ribbon);
    if (wings) stamp(8, [
      '##..................', '#*h##...............', '#h*hh###............', '#mh*hhhh####........',
      '#omhhhhhmmmm###.....', '.#ommmmooooooo#.....', '.#*hhhhhhmmooo#.....', '.#ohhhhmmoooo#......',
      '..#ommmmoooo#.......', '..#hhh*hhmm#........', '..#ohhhhmm#.........', '...#ommmoo#.........',
      '...#hhhmmo#.........', '....#ohhmo#.........', '....#ommo#..........', '.....###............',
    ]);
    // 每次向内收一像素。用相邻行约束斜面，保证盾尖和齿根也有完整的包边。
    const lit = [P.dark[0], rim[4], rim[2], rim[0], enamel];
    const dim = [P.dark[0], rim[1], rim[3], rim[0], enamel];
    let widths = shape;
    for (let layer = 0; layer < 5; layer++) {
      widths.forEach((w, i) => {
        const line = pixels[11 + i];
        for (let x = 20 - w; x < 20 + w; x++) {
          line[x] = (x + i < 33 ? lit : dim)[layer];
        }
      });
      widths = widths.map((w, i) => Math.max(0, Math.min(w - 1, widths[i - 1] || 0, widths[i + 1] || 0)));
    }
    stamp(top, relief);
    return pixels;
  }

  // 把相邻的同色像素合成短横线。凹槽只用外轮廓，上沿压黑，下沿留出切边。
  function strokes(pixels, earned) {
    const lines = [];
    pixels.forEach((row, y) => row.forEach((color, x) => {
      if (!earned) {
        color = !pixels[y - 1]?.[x] || !row[x - 1] ? '#0a120f'
          : !pixels[y + 1]?.[x] || !row[x + 1] ? '#3c5045' : '#101a16';
      }
      const last = lines[lines.length - 1];
      if (last && last.y === y && last.x + last.w === x && last.color === color) last.w++;
      else lines.push({ x, y, w: 1, color });
    }));
    return lines;
  }

  const badges = {};
  for (const [number, design] of Object.entries(designs)) {
    const pixels = paint(design, number === '34');
    badges[number] = { medal: strokes(pixels, true), slot: strokes(pixels, false) };
  }

  // 原点在左上角。奖章以 x = 20 为中线，不清空背景，也不改变外部绘制状态。
  function draw(ctx, number, earned = true) {
    const badge = badges[number];
    if (!badge) return;
    ctx.save();
    for (const line of earned ? badge.medal : badge.slot) {
      ctx.fillStyle = line.color;
      ctx.fillRect(line.x, line.y, line.w, 1);
    }
    ctx.restore();
  }

  return { draw };
})();
