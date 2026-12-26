// 小动物和车手使用同一种像素煤球。只缓存有限姿态的透明贴图，场景负责选位置和时机。
window.SA = window.SA || {};
SA.Animals = (() => {
  const { canvas, body, arm, eyes, level } = SA.Coal.pixels;
  const ink = '#151323', pink = '#e78b7a', red = '#af3d32', gold = '#e8b94f';
  // 从暗面到左上缘光，分色规则和煤球的四档光照一致。
  const fur = {
    coal: ['#151625', '#282839', '#393b53', '#545979'],
    grey: ['#48485e', '#7f829c', '#a3abc3', '#c4cbe0'],
    ivory: ['#b89b90', '#ede1ce', '#fff2de', '#fffaf1'],
    ginger: ['#ac4d29', '#e78b3d', '#ffac55', '#ffd38a'],
    toast: ['#b37953', '#e6b77c', '#f4d497', '#ffe6ae'],
    russet: ['#6e3524', '#ab5730', '#d17841', '#f5aa5e'],
    cocoa: ['#442433', '#694037', '#945942', '#b87a59'],
    taupe: ['#513c4c', '#89665f', '#b68e7f', '#d5a790'],
    lemon: ['#d87e23', '#f8c536', '#ffdb58', '#fff18a'],
  };
  // 图鉴顺序。车间猫复用猫球骨架，只有相应的窝、毛色和姿态不同。
  const cats = {
    ginger:'ginger', soot:'coal', calico:'ivory', tux:'coal', tabby:'grey', siam:'toast', snow:'ivory', tortie:'cocoa',
  };
  const dogs = { shiba:'russet', beagle:'ivory', sheepdog:'grey', puppy:'toast' };
  const workshopCats = {
    box:'ivory', pipe:'toast', nuts:'toast', static:'grey', mirror:'ivory', funnel:'coal',
    pendulum:'ginger', thread:'ivory', tin:'toast', feather:'ivory', plan:'grey', gear:'coal',
  };
  const coats = { ...cats, ...dogs, rabbit:'ivory', mouse:'taupe', squirrel:'russet', duck:'lemon', ...workshopCats,
    hen:'ivory', lamb:'ivory', cow:'ivory', pigeon:'grey', hedgehog:'cocoa', fox:'ginger', derby:'grey', crow:'coal' };
  const cache = new Map();

  // 在身体后面扫出尾巴。用连续小圆留出圆头，移动尾梢时根部仍固定在身后。
  function tail(c, id, p, flick) {
    const d = flick ? 0.18 : 0, { E, L } = c;
    function stroke(points, r, color) {
      for (let i = 1; i < points.length; i++) {
        const [x, y] = points[i - 1], [u, v] = points[i];
        const steps = Math.ceil(Math.hypot(x - u, y - v) * c.R * 1.5);
        for (let j = 0; j <= steps; j++) E(x + (u - x) * j / steps, y + (v - y) * j / steps, r, r, color);
      }
    }
    if (id === 'squirrel' || id === 'shiba') {
      const a = id === 'shiba' ? 0.75 : 1, x = 1.17 + d / 2;
      E(x, -0.23, a * 0.84, a * 0.92, id === 'shiba' ? fur.ivory[1] : p[2]);
      stroke([[0.6,0.6],[x,0.38],[x+0.45*a,-0.04],[x+0.32*a,-0.49],[x,-0.57],[x-0.15,-0.25],[x+0.06,-0.16]], 0.15*a, p[0]);
    } else if (id === 'mouse') {
      stroke([[0.7,0.64],[1.3,0.69],[1.59,0.24],[1.52,-0.2-d],[1.32,-0.17]], 0.088, pink);
    } else if (id === 'fox' || id === 'static') {
      E(1.24,-0.03,0.48,0.8,p[1]); E(1.32,-0.72-d,0.43,0.58,fur.ivory[1]);
      for (let j = -1; j <= 1; j++) L(1.3,-0.9,1.36+j*0.42,-1.56+Math.abs(j)*0.21-d,fur.ivory[1],0.1);
    } else if (id === 'puppy') {
      stroke([[0.8,0.48],[1.25,0.31],[1.48-d,-0.04-d*2]],0.19,p[2]);
    } else if (id === 'ginger') {
      stroke([[0.52,-0.7],[0.16,-1.07],[0.2,-1.25],[0.5,-1.55],[0.31,-1.86],[-0.13,-1.9],[-0.32-d,-1.64]],0.18,p[1]);
      L(0.04,-1.23,0.35,-1.15,p[0]); L(0.01,-2.03,0.06,-1.74,p[0]);
    } else if (['soot','tux','calico','box','funnel','tin','plan','nuts'].includes(id)) {
      const s = ['nuts','tin'].includes(id) ? -1 : 1;
      stroke([[s*0.68,0.51],[s*1.12,0.22],[s*1.27,-0.63],[s*(1.12+d),-1.14],[s*(1.29+d),-1.45]],0.15,id==='nuts'?fur.cocoa[0]:p[1]);
      E(s*(1.29+d),-1.45,0.15,0.17,id==='soot'||id==='funnel'?fur.ivory[1]:fur.coal[1]);
      if (id==='plan'||id==='box') for (const y of [-0.35,-0.68]) L(1.11,y,1.37,y+0.05,fur.coal[1]);
    }
  }

  // 耳廓决定远看时的剪影。长耳、垂耳和尖耳分别以椭圆、折线和三角色块构成。
  function ears(c, id, p, cat, flick) {
    const { E, L } = c;
    for (const s of [-1, 1]) {
      const x = 0.8*s, dy = flick && s < 0 ? 0.14 : 0;
      if (id === 'rabbit') {
        E(x*0.64,-1.19,0.29,s<0?0.94:0.54,p[2]);
        E(x*0.64,-1.29,0.13,s<0?0.65:0.33,pink);
        if (s>0) E(0.86,-1.44+dy,0.39,0.25,p[2]);
      } else if (id === 'mouse') {
        E(x,-0.77,0.48,0.5,p[2]); E(x,-0.77,0.32,0.34,pink);
      } else if (id==='cow' || id==='lamb' || id==='pipe' || id==='beagle' || id==='sheepdog' || (id==='puppy' && s===1)) {
        const long = id==='beagle'||id==='sheepdog';
        const col = id==='beagle'||id==='puppy' ? fur.russet : p;
        E(s*(long?1:0.94),long?-0.14:-0.6,0.33,long?0.71:0.23,col[0]);
        E(s*(long?1:0.94),long?-0.21:-0.66,0.29,long?0.64:0.17,col[1]);
        if (id==='cow') E(s*0.62,-1.02,0.14,0.27,fur.toast[2]);
      } else if (cat || id in dogs || id==='fox' || id==='squirrel') {
        const col = id==='calico' ? (s<0?fur.coal:fur.ginger) : ['siam','nuts','mirror'].includes(id)?fur.cocoa:p;
        const h = (id==='tabby'?0.91:id==='siam'||id==='fox'?1.49:1.3)-dy;
        const tip = s*(id==='tabby'?1.19:0.82);
        for (let j=0;j<=c.R;j++) {
          const f=j/c.R, v=-0.45-(h-0.45)*f;
          const a=0.16*s*(1-f)+tip*f, b=1*s*(1-f)+tip*f;
          L(a,v,b,v,col[1]);
          if (f<0.68) L(a+(b-a)*0.35,v,a+(b-a)*0.76,v,pink);
        }
        if (id==='tortie' && s===1) L(0.74,-1.29,0.97,-1.07,ink);
      }
    }
  }

  // 花色只改变球内像素，统一使用底层煤球光照。不同眼罩、鼻梁和虎斑在小尺寸仍保留大色块。
  function markings(c, id, p) {
    const { E, L } = c;
    if (['ginger','tabby','plan','pipe','pendulum'].includes(id)) {
      for (let j=-1;j<=1;j++) E(j*0.32,id==='pendulum'?0.8:-0.8,0.09,j?0.14:0.2,p[0]);
      for (const s of [-1,1]) L(s*0.78,0.22,s*0.96,0.15,p[0]);
    }
    if (id==='calico'||id==='box'||id==='cow'||id==='thread'||id==='tortie'||id==='tin') {
      const color = id==='cow'||id==='thread'?fur.coal[1]:fur.ginger[1];
      E(-0.41,-0.52,0.4,0.39,id==='tortie'||id==='tin'?color:fur.coal[1]);
      if (id!=='thread') E(0.53,-0.41,0.32,0.42,color);
      E(-0.62,0.36,0.29,0.32,color);
      if (id==='tin'||id==='tortie') E(0.38,0.61,0.25,0.21,fur.coal[1]);
    }
    if (id==='siam'||id==='nuts') E(0,0,0.84,0.61,fur.cocoa[0]);
    if (id==='beagle') for(const s of [-1,1]) E(s*0.5,-0.21,0.42,0.6,fur.russet[1]);
    if (['ginger','tux','shiba','puppy','fox','squirrel'].includes(id)) {
      E(0,0.65,0.62,0.34,fur.ivory[1]);
      if (id!=='ginger') for(const s of [-1,1]) E(s*0.38,0.38,0.45,0.29,fur.ivory[1]);
      if (id==='shiba') for(const s of [-1,1]) E(s*0.39,-0.56,0.12,0.09,fur.toast[3]);
    }
    if (id==='gear') {
      E(0,-0.63,0.29,0.21,fur.ivory[1]); E(0.07,-0.74,0.24,0.17,p[2]);
    }
    if (id==='hedgehog') E(0,0.15,0.83,0.72,fur.toast[2]);
    if (id==='lamb') E(0,0.04,0.76,0.7,fur.taupe[0]);
    if (id==='pigeon'||id==='derby') {
      E(0,0.55,0.78,0.4,'#357370'); E(0,0.75,0.61,0.23,'#675479');
    }
  }

  // 车间猫球的道具层。front=false 画猫后方，front=true 画猫前方；外部最后统一描边。
  // 所有坐标以猫身体半径为单位，保持大小两种像素画布使用同一份结构。
  function workshop(c, id, front, flick) {
    const ink = '#17151c', brass = '#bd883d', gold = '#edc770', copper = '#ac663b', cream = '#f1dfb6';
    const { E, L, Rt: R } = c;
    // 小道具按扫描行填充，边缘自然量化成煤球相同的整数像素。
    const poly = (pts, col) => {
      const lo = Math.min(...pts.map(p => p[1])), hi = Math.max(...pts.map(p => p[1]));
      for (let y = Math.floor(c.Y(lo)); y <= Math.ceil(c.Y(hi)); y++) {
        const v = (y + 0.5 - c.cy) / c.R, xs = [];
        for (let i = 0; i < pts.length; i++) {
          const a = pts[i], b = pts[(i + 1) % pts.length];
          if ((a[1] <= v && b[1] > v) || (b[1] <= v && a[1] > v)) xs.push(a[0] + (v - a[1]) * (b[0] - a[0]) / (b[1] - a[1]));
        }
        xs.sort((a, b) => a - b);
        for (let i = 0; i + 1 < xs.length; i += 2) R(xs[i], (y - c.cy) / c.R, xs[i + 1], (y + 1 - c.cy) / c.R, col);
      }
    };
    const nut = (x, y, r) => {
      const p = Array.from({ length: 6 }, (_, i) => [x + Math.cos(i * Math.PI / 3) * r, y + Math.sin(i * Math.PI / 3) * r * 0.65]);
      poly(p.map(([u, v]) => [u, v + r * 0.32]), '#725127');
      poly(p, gold); E(x, y, r * 0.45, r * 0.3, '#382b23');
      L(x - r * 0.7, y - r * 0.4, x + r * 0.35, y - r * 0.5, cream);
    };

    if (id === 'box') {
      if (!front) {
        R(-1.23, -0.52, 1.24, 1.06, '#805837');
        poly([[0.74, -0.52], [1.36, -0.83], [1.53, -0.3], [1.04, -0.03]], '#bb8753');
      } else {
        // 用四片纸板围住眼睛，洞里直接露出煤球原生双眼。
        R(-1.22, -0.48, -0.7, 1.06, '#bf8d59'); R(0.7, -0.48, 1.19, 1.06, '#9d7045');
        R(-1.22, 0.27, 1.19, 1.06, '#bd8e5b'); R(-1.22, -0.55, 1.19, -0.46, '#cfaa71');
        L(-1.2, 1.06, 1.18, 1.06, '#7d542e');
        L(-1.02, 0.4, -1.02, 0.9, '#d6ac77'); L(0.98, 0.26, 0.98, 0.9, '#714e34');
        poly([[-1.2, -0.59], [-0.2, -0.59], [-0.44, -0.28], [-1.5, -0.25]], '#d1a36a');
        poly([[0, -0.59], [1.15, -0.59], [1.39, -0.29], [0.3, -0.24]], '#be8e57');
      }
    } else if (id === 'pipe') {
      if (!front) {
        // 左侧固定热管，转弯处和地面短接管有接触关系。
        L(-1.4, -1.17, -1.4, 0.4, '#633b2c', 0.22);
        E(-1.1, 0.42, 0.5, 0.43, copper); E(-1.03, 0.33, 0.24, 0.18, '#e2a367');
        L(-1.4, -1.12, -1.4, 0.26, copper, 0.14);
        L(-1.49, -1.06, -1.49, 0.18, '#e5a86e');
        R(-1.66, -1.15, -1.13, -0.99, '#d7a46e'); R(-1.66, -0.34, -1.13, -0.17, brass);
        R(-1.04, 0.54, -0.65, 0.84, '#805235');
      } else {
        L(-1.38, -1.55, -1.48 + (flick ? 0.1 : 0), -1.74, '#d1c5ae');
        L(-1.48 + (flick ? 0.1 : 0), -1.74, -1.38, -1.94, '#d1c5ae');
      }
    } else if (id === 'nuts') {
      if (!front) { nut(-1.13, 0.84, 0.38); nut(1.13, 0.85, 0.38); }
      else { nut(-0.83, 1.02, 0.38); nut(0.83, 1.02, 0.38); nut(0.05, 0.57, 0.47); }
    } else if (id === 'static') {
      if (front) {
        L(-0.62, -1.76, -0.75, -1.98, ink);
        L(-0.12, -1.86, -0.12 + (flick ? 0.08 : 0), -2.12, ink);
        L(0.34, -1.8, 0.43, -2.03, ink);
      }
    } else if (id === 'mirror') {
      if (!front) { R(1.18, 0.2, 1.36, 0.94, brass); E(1.27, 1, 0.43, 0.1, brass); }
      else {
        // 倒影用小白眼和猫耳两个像素簇表达，不引入另一张高清头像。
        E(1.03, 0.14, 0.67, 0.82, '#72512c'); E(1.03, 0.1, 0.58, 0.71, gold);
        E(1.03, 0.12, 0.46, 0.59, '#bda167');
        poly([[0.69, -0.1], [0.73, -0.39], [0.94, -0.12]], '#775d43');
        poly([[1.1, -0.15], [1.34, -0.4], [1.37, -0.02]], '#775d43');
        E(1.04, 0.12, 0.34, 0.38, '#95724d');
        E(0.89, 0.05, 0.13, 0.16, cream); E(1.17, 0.05, 0.13, 0.16, cream);
        E(0.92, 0.06, 0.055, 0.09, ink); E(1.2, 0.06, 0.055, 0.09, ink);
        L(0.69, -0.35, 0.9, -0.48, cream); E(1.55, 0.34, 0.12, 0.13, brass);
      }
    } else if (id === 'funnel') {
      if (front) {
        poly([[-1.11, -0.69], [-0.16, -1.44], [0.1, -1.44], [1.03, -0.72]], copper);
        poly([[-1.11, -0.69], [-0.16, -1.44], [-0.02, -1.43], [-0.3, -0.77]], '#e4a26b');
        R(-0.17, -1.92, 0.05, -1.4, copper); L(-0.14, -1.85, -0.14, -1.46, '#e0a16a');
        L(-1.13, -0.69, 1.06, -0.71, '#e2a86d', 0.05);
        E(-1.04, -0.89, 0.22, 0.2, '#a16a3f'); E(-1.04, -0.89, 0.12, 0.1, ink);
      }
    } else if (id === 'pendulum') {
      if (!front) {
        // 此猫倒躺，尾巴弯成支架，线坠固定在尾尖。
        L(0.76, 0.17, 1.06, -0.62, '#a95f2c', 0.17);
        L(1.06, -0.62, 0.68, -1.39, '#cf8b45', 0.18);
        L(0.68, -1.39, 0.08, -1.56, '#cf8b45', 0.18);
        L(0.08, -1.56, -0.31, -1.49, '#e7ba78', 0.18);
        L(0.77, -1.19, 0.93, -1.25, '#855033', 0.1);
        L(0.32, -1.49, 0.3, -1.66, '#855033', 0.1);
      } else {
        const x = -0.32 + (flick ? 0.11 : -0.06);
        L(-0.31, -1.48, x, -0.94, '#8b7250');
        E(x, -0.91, 0.09, 0.08, gold);
        poly([[x - 0.16, -0.8], [x + 0.16, -0.8], [x, -0.39]], brass);
        L(x - 0.13, -0.78, x, -0.45, gold);
      }
    } else if (id === 'thread') {
      if (!front) {
        R(0.97, -0.13, 1.81, 0.94, '#9d302a');
        for (let x = 1.03; x < 1.8; x += 0.13) L(x, -0.13, x - 0.08, 0.93, '#d75b49');
        E(1.85, 0.39, 0.2, 0.64, '#c79256'); E(1.85, 0.39, 0.07, 0.18, '#553b2e');
        E(0.97, 0.39, 0.13, 0.6, '#855530');
      } else {
        L(-1.1, 0.13, 0.96, 0.71, '#ca453c');
        L(-1.07, 0.82, 0.99, 0.04, '#ca453c');
        L(-1.1, 0.82, -1.24, 1.04, '#ca453c'); L(-1.24, 1.04, 0.23, 1.1, '#ca453c');
      }
    } else if (id === 'tin') {
      if (!front) {
        E(0, 0.47, 1.25, 0.21, '#5a5854'); R(-1.23, 0.48, 1.23, 1.08, '#8e8c81');
      } else {
        R(-1.24, 0.56, 1.24, 1.08, '#aaa598'); R(-1.24, 0.56, 1.24, 0.67, '#d7ccb6');
        L(-1.24, 1.08, 1.24, 1.08, '#65635c'); L(-1.06, 0.75, -1.06, 0.95, '#dcceb5');
        for (const [x, y] of [[-0.74, 0.84], [0.66, 0.7], [0.98, 0.94]]) E(x, y, 0.09, 0.1, '#9b603b');
        R(-0.57, 0.69, 0.58, 0.87, '#77746b'); R(-0.48, 0.7, 0.49, 0.78, '#c6bcaa');
        E(-0.57, 0.73, 0.06, 0.06, brass); E(0.58, 0.73, 0.06, 0.06, brass);
      }
    } else if (id === 'feather') {
      if (front) {
        const dx = flick ? 0.1 : 0;
        E(1.04 + dx, -1.18, 0.44, 0.68, '#426957');
        E(1.04 + dx, -1.19, 0.29, 0.43, brass);
        E(1.04 + dx, -1.2, 0.18, 0.27, '#426f91'); E(1.06 + dx, -1.2, 0.1, 0.17, '#243c61');
        L(0.01, 0.01, 1.25 + dx, -1.85, '#809367');
        for (let j = 0; j < 4; j++) L(0.46 + j * 0.15, -0.57 - j * 0.23, 1.27 + dx, -0.66 - j * 0.24, '#809367');
      }
    } else if (id === 'plan') {
      if (front) {
        // 帐篷左低右高，中间保留三角开口，使煤球双眼继续可见。
        poly([[-1.48, 0.98], [-0.49, -1.3], [0.44, -1.3], [-0.39, -0.82], [-1.12, 1.05]], '#31588c');
        poly([[0.44, -1.3], [1.53, 0.95], [1.13, 1.07], [0.38, -0.67], [-0.39, -0.82]], '#547bb0');
        L(-1.32, 0.88, -0.42, -1.17, '#aec9e2'); L(-0.42, -1.17, 0.38, -1.17, '#aec9e2');
        L(0.4, -1.15, 1.39, 0.88, '#aec9e2');
        L(-1.23, 0.68, -0.84, 0.49, '#86a9d3'); L(0.81, -0.1, 1.11, -0.22, '#aec9e2');
        L(0.67, -0.66, 0.96, -0.78, '#86a9d3');
      }
    } else if (id === 'gear') {
      if (!front) {
        for (let i = 0; i < 12; i++) {
          const a = i * Math.PI / 6, x = Math.cos(a) * 1.54, y = 0.72 + Math.sin(a) * 0.49;
          R(x - 0.19, y - 0.1, x + 0.19, y + 0.17, '#96632b');
          R(x - 0.19, y - 0.14, x + 0.19, y, gold);
        }
        E(0, 0.82, 1.42, 0.33, '#956b34'); E(0, 0.76, 1.39, 0.37, gold);
        E(0, 0.72, 1.03, 0.24, '#513d2b');
      } else {
        // 前半圈压住下沿，留下上半圈的猫窝深度。
        E(0, 0.81, 1.39, 0.29, gold, (nx, ny) => ny > 0.1);
        E(0, 0.81, 1.1, 0.21, '#956b34', (nx, ny) => ny > 0.1);
        L(-0.66, 1.07, 0.62, 1.07, '#f1d98d');
      }
    }
  }

  // 统一计算猫球某一侧小圆球爪的毛色与局部锚点，保证身体静态爪与伸爪动画共用同一图层坐标。
  function pawGeom(id, p, s) {
    const foot = ['tux','beagle','shiba','puppy','sheepdog'].includes(id) ? fur.ivory : id==='siam'||id==='nuts'?fur.cocoa:p;
    const u = s * (id==='pendulum' ? 0.53 : 0.79);
    const v = id==='pendulum' ? -0.75 : id==='tin' ? 0.4 : 0.58;
    return { foot, u, v };
  }

  // 核心帧以脚底为锚。pose='picked'/'thrown' 时脱离道具窝、身子微垂长、画动漫画风 > < 小箭头眼并扑腾小爪。
  // hidePaw=-1|1 时隐藏对应一侧静态圆球爪，改由 paw() 动态图层接管该侧伸爪动作，避免出现“第三只爪子”。
  function sprite(id, r, flick, blink, look, pose = '', hidePaw = 0) {
    const key = [id,r,+flick,+blink,look,pose,hidePaw].join('/');
    if (cache.has(key)) return cache.get(key);
    const c = canvas(5*r, 4*r, r, 2.5*r, 2.5*r), { E, L, Rt } = c;
    const cat = id in cats || id in workshopCats, dog = id in dogs, carried = pose === 'picked' || pose === 'thrown';
    const spooked = pose === 'scared' || pose === 'grumpy';
    const prop = id in workshopCats && !carried && !spooked;
    const p = fur[coats[id]], skin = (_, l) => p[l];
    const asleep = !carried && !spooked && (id === 'gear' || id === 'pipe');
    const watching = !carried && !spooked && (id==='pendulum' || id==='calico');
    const expr = pose === 'scared' ? 'shock' : pose === 'grumpy' ? 'angry'
      : asleep || blink ? 'blink' : watching ? 'shock' : id === 'tabby' ? 'sleepy' : id === 'thread' ? 'angry' : 'normal';
    if (prop) workshop(c, id, false, flick);
    tail(c, id, p, flick);
    if ((id!=='pendulum' && id!=='box') || carried || spooked) ears(c, id, p, cat, flick);
    if (pose === 'scared') {
      // 受惊炸毛：身周立起几撮细毛尖
      for (let j = 0; j < 10; j++) {
        const a = Math.PI * (0.1 + j * 0.8 / 9), x = Math.cos(a), y = -Math.sin(a);
        L(x * 0.86, y * 0.86, x * 1.18, y * 1.18, p[level(x, y)], 0.06);
      }
    }
    if (['snow','feather','sheepdog','lamb','hedgehog'].includes(id)) {
      // 长毛团、羊毛卷和刺猬背刺分别用短绒、半圆和锥形剪影。
      for (let j=0;j<18;j++) {
        const a = Math.PI*j/9, x = Math.cos(a), y = Math.sin(a);
        if (y>0.84) continue;
        if (id==='lamb') E(0.95*x,0.95*y,0.24,0.22,p[level(x,y)]);
        else L(x*0.9,y*0.9,x*1.19+0.1,y*(id==='hedgehog'?1.32:1.12),p[level(x,y)],0.07);
      }
    }
    body(c,'A',p,pose==='picked'?1.12:pose==='thrown'?1.04:pose==='scared'?1.08:pose==='grumpy'?0.94:asleep?(flick?0.98:0.92):1,skin);
    markings(c,id,p);
    if (carried) {
      // 动漫画风两个小箭头眼睛 > < ：深毛色用亮奶白箭头配深边，浅毛色用炭黑箭头配暖白高光
      const darkCoat = ['coal','cocoa'].includes(coats[id]) || id === 'siam' || id === 'nuts';
      const arrowCol = darkCoat ? '#fff6e4' : ink;
      const backCol = darkCoat ? ink : '#fff4de';
      for (const s of [-1, 1]) {
        const ox = s * 0.56, ix = s * 0.16, cy = -0.10, dy = 0.24;
        L(ox, cy - dy + 0.04, ix, cy + 0.04, backCol, 0.12);
        L(ox, cy + dy + 0.04, ix, cy + 0.04, backCol, 0.12);
        L(ox, cy - dy, ix, cy, arrowCol, 0.095);
        L(ox, cy + dy, ix, cy, arrowCol, 0.095);
      }
    } else {
      // 浅色皮毛上给眼白加深色的单像素眼眶。眨眼仍走人物的原生表情。
      if (expr!=='blink') for (const [x,y,rx,ry] of SA.Coal.EYESETS[2]) E(x,y,rx+0.85/r,ry+0.85/r,ink);
      eyes(c,2,expr,look,'ink',(x,y)=>p[level((x-c.cx)/r,(y-c.cy)/r)],watching?[id==='calico'?1:-0.38,-0.9]:null);
    }
    for (const s of [-1,1]) {
      if ((cat || id==='mouse') && (id!=='box' || carried)) {
        L(s*0.81,0.1,s*1.23,0.03,ink); L(s*0.8,0.22,s*1.23,0.29,ink);
      }
      // 正在向 s 侧伸爪拍按钮时，把该侧静态小圆球爪拆层隐藏，由动态 paw() 接管该爪子的运动。
      if (hidePaw && s === hidePaw && !carried && !spooked) continue;
      const { foot, u: baseU, v: baseV } = pawGeom(id, p, s);
      const kick = (carried || spooked) ? ((flick ? s > 0 : s < 0) ? -0.26 : 0.22) : 0;
      const u = carried ? s * 0.88 : baseU;
      const v = carried ? 0.50 + kick : spooked ? 0.54 + kick * 0.7 : baseV;
      E(u,v,0.29,0.26,foot[0]); arm(c,[u,v],(_,l)=>foot[l],false);
    }
    if (dog || id==='fox' || id==='hedgehog') E(0,0.31,0.21,0.15,ink);
    if (id==='rabbit'||id==='mouse'||id==='feather') E(0,0.31,0.115,0.09,pink);
    if (id==='duck'||id==='hen'||id==='pigeon'||id==='derby'||id==='crow') {
      E(0,0.28,id==='duck'?0.4:0.22,0.14,id==='crow'?'#787989':'#df722b');
      if (id==='duck') for (const j of [-1,0,1]) E(j*0.14,-1.09,0.1,j?0.17:0.26,p[2]);
      if (id==='hen') for (const j of [-1,0,1]) E(j*0.18,-0.98,0.15,j?0.19:0.31,red);
      if (id==='derby') {
        Rt(-0.49,-1.72,0.49,-0.8,fur.coal[1]); Rt(-0.49,-1.14,0.49,-0.97,red);
        Rt(-0.72,-0.98,0.72,-0.77,ink); Rt(-0.39,-1.62,-0.26,-1.19,fur.coal[3]); E(0.25,-1.07,0.11,0.1,gold);
      }
    }
    if (id==='cow') {
      E(0,0.44,0.49,0.25,pink); for(const s of [-1,1]) E(0.21*s,0.44,0.07,0.08,ink);
    }
    if (id==='snow'||id==='puppy') {
      Rt(-0.6,0.55,0.6,0.73,red); E(0,0.75,0.22,0.23,ink); E(0,0.73,0.17,0.17,gold); L(0,0.75,0,0.89,ink);
    }
    if (id==='tortie'||id==='mouse'||id==='squirrel') {
      const acorn=id==='squirrel', seed=id==='mouse';
      E(0,0.69,0.33,0.32,seed?fur.cocoa[0]:gold);
      if (acorn) { E(0,0.49,0.39,0.16,fur.cocoa[1]); L(0,0.44,0.05,0.29,ink); }
      else if (seed) L(-0.2,0.84,0.17,0.47,fur.toast[3]);
      else E(0,0.69,0.15,0.16,ink);
    }
    if (id==='sheepdog') for (let i=0;i<5;i++) E(-0.62+i*0.17,-0.45-i*0.1,0.27,0.59,fur.ivory[1]);
    if (id==='tabby'||id==='gear'||id==='siam') {
      E(0.23,0.68,0.78,0.27,id==='siam'?fur.cocoa[0]:p[0]);
      if (id==='tabby') for (let i=-1;i<=1;i++) L(0.24+i*0.35,0.48,0.32+i*0.35,0.89,p[2],0.09);
    }
    if (id==='calico') {
      const y=flick?-1.85:-1.66;
      for (const s of [-1,1]) E(1.21+s*0.12,y,0.12,0.17,gold);
      L(1.21,y,1.21,y+0.13,ink);
    }
    if (prop) workshop(c, id, true, flick);
    if (pose === 'scared') {
      // 惊恐感叹号 !（红边亮黄，一眼可见）
      Rt(-0.18, -2.18, 0.18, -1.48, ink);
      Rt(-0.11, -2.11, 0.11, -1.55, '#ffe15a');
      Rt(-0.16, -1.40, 0.16, -1.16, ink);
      Rt(-0.10, -1.34, 0.10, -1.22, '#ffe15a');
    } else if (pose === 'grumpy') {
      // 不满怒气符号 💢 放在猫脑袋正上方（深边红心，醒目清晰）
      const gx = 0, gy = -1.68;
      L(gx - 0.30, gy - 0.30, gx - 0.08, gy - 0.08, ink, 0.16);
      L(gx + 0.30, gy - 0.30, gx + 0.08, gy - 0.08, ink, 0.16);
      L(gx - 0.30, gy + 0.30, gx - 0.08, gy + 0.08, ink, 0.16);
      L(gx + 0.30, gy + 0.30, gx + 0.08, gy + 0.08, ink, 0.16);
      L(gx - 0.28, gy - 0.28, gx - 0.08, gy - 0.08, '#f04e3c', 0.10);
      L(gx + 0.28, gy - 0.28, gx + 0.08, gy - 0.08, '#f04e3c', 0.10);
      L(gx - 0.28, gy + 0.28, gx - 0.08, gy + 0.08, '#f04e3c', 0.10);
      L(gx + 0.28, gy + 0.28, gx + 0.08, gy + 0.08, '#f04e3c', 0.10);
    }
    c.outline();
    const image = c.toCanvas();
    cache.set(key,image);
    return image;
  }

  // 绘制时仅根据时间挑已有姿态。pose 可选 'picked' / 'thrown'，支持拎起摆动与抛飞压扁缩放；xf.hidePaw 可拆层隐藏指定侧静态爪。
  function paint(g,id,x,y,r,t,look=1,pose='',xf=null) {
    r = Math.round(r);
    const size = Math.max(5, Math.min(19, r));
    const clock = t + id.charCodeAt(0)*0.27 + id.length*0.13;
    const period = pose === 'picked' ? 0.16 : pose === 'thrown' ? 0.22 : (id==='puppy'?0.42:2.4);
    const duty = pose === 'picked' ? 0.08 : pose === 'thrown' ? 0.11 : (id==='puppy'?0.21:0.56);
    const flick = (clock % period) < duty;
    const hidePaw = xf?.hidePaw ? (xf.hidePaw < 0 ? -1 : 1) : 0;
    const image = sprite(id,size,flick,!pose && clock%3.67<0.13,look<0?-1:1,pose,hidePaw);
    g.save();
    g.imageSmoothingEnabled = false;
    if (xf && (xf.angle || (xf.sx != null && xf.sx !== 1) || (xf.sy != null && xf.sy !== 1))) {
      g.translate(Math.round(x), Math.round(y));
      if (xf.angle) g.rotate(xf.angle);
      g.scale(xf.sx || 1, xf.sy || 1);
      g.drawImage(image, Math.round(-2.5*r), Math.round(-3.5*r), 5*r, 4*r);
    } else {
      g.drawImage(image,Math.round(x-2.5*r),Math.round(y-3.5*r),5*r,4*r);
    }
    g.restore();
  }

  // 动态探爪图层：精确从被隐藏的那一侧小圆球爪原位出发，拉出同色小爪去拍目标再收回原位，绝不出现第三只爪。
  function paw(g, id, x, y, tx, ty, reach, r = 27) {
    const p = fur[coats[id]], dir = Math.sign(tx - x) || 1;
    const { foot, u, v } = pawGeom(id, p, dir);
    // 身体球心在 (x, y - r)，与 sprite() 的 (2.5*r, 2.5*r) 锚点完全对齐。
    const sx = x + u * r;
    const sy = (y - r) + v * r;
    const dx = (tx - sx) * reach, dy = (ty - sy) * reach;
    const scale = Math.max(0.65, r / 27);
    const armOut = Math.round(9 * scale), armIn = Math.round(6 * scale);
    const dot = (a, b, w, h, col) => {
      g.fillStyle = col;
      g.fillRect(Math.round(a - w / 2), Math.round(b - h / 2), Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
    };
    const steps = Math.max(6, Math.ceil(Math.hypot(dx, dy) / 2.2));
    for (const edge of [true, false]) {
      for (let i = 0; i <= steps; i++) {
        const f = i / steps;
        const lift = Math.sin(f * Math.PI) * 7 * reach * scale;
        const a = sx + dx * f, b = sy + dy * f - lift;
        dot(a, b, edge ? armOut : armIn, edge ? armOut : armIn, edge ? ink : foot[1]);
        if (!edge) dot(a, b - 1.5 * scale, armIn * 0.55, Math.max(1, 2 * scale), foot[2]);
      }
    }
    // 末端圆球爪（尺寸与身体原本的小圆球爪一致，带粉红肉垫）
    const ex = sx + dx, ey = sy + dy;
    const pw = 14 * scale, ph = 11 * scale;
    for (const [w, h, col] of [
      [pw + 3, ph + 1, ink], [pw, ph + 4, ink],
      [pw, ph - 1, foot[1]], [pw - 3, ph + 1, foot[2]],
    ]) dot(ex, ey, w, h, col);
    for (const i of [-1, 0, 1]) dot(ex + i * 3.2 * scale, ey - 2.2 * scale + Math.abs(i) * 0.9 * scale, 2.4 * scale, 2.4 * scale, pink);
    dot(ex, ey + 1.5 * scale, 4.6 * scale, 3 * scale, pink);
  }
  return { paint, paw, cats: Object.keys(cats), dogs: Object.keys(dogs), workshopCats: Object.keys(workshopCats) };
})();
