// 第三轮试验画笔。所有坐标来自同一试射场，按时间寻址，不从战斗取随机数。
// 先在整数格上画色阶，再一次性映射色板。色块相交时保留亮芯，外描边只走并集的边缘。
(() => {
  'use strict';
  if (new URLSearchParams(location.search).get('revision')!=='3') return;
  const { sin, cos, floor, ceil, round, min, max, abs, PI } = Math;
  const clamp = v => min(1, max(0, v));
  const cycle = v => v - floor(v);
  const tau = 2 * PI;
  const { fire, iron, dark } = SA.PAL;
  // 每行依次为像素间距、动画帧率、外描边、烟影、烟顶、由暗至亮的六个火色。
  // 重复色阶有意合并成一整块。前两稿只取项目现成颜色。
  const styles = [
    [3, 12, null, iron[0], iron[1], fire[1], fire[1], fire[2], fire[2], fire[3], fire[3]],
    [2, 15, fire[0], dark[1], iron[1], fire[0], fire[1], fire[2], fire[2], fire[3], fire[3]],
    [2, 18, null, '#302033','#613147','#941938','#dd2830','#fc5026','#ff9627','#ffda50','#fff4ac'],
    [2, 15, '#190f22','#201727','#472138','#731835','#d71830','#ff4e18','#ffa31a','#ffef5a','#fffbe3'],
    [2, 12, null, '#271f2c','#563142','#792438','#ae2c28','#e64a1a','#ff8924','#ffcd55','#ffe591'],
    [2, 16, '#191623','#272133','#493440','#7d3431','#c94b1d','#ed731c','#ffac30','#ffd66c','#fff0ac'],
    [1, 24, null, '#232237','#4d4153','#a23e22','#ed6315','#ff9b23','#ffe254','#fff4ad','#ffffed'],
    [2, 12, null, '#201928','#4d1a2b','#9f1323','#e6201a','#fa4213','#ff7421','#ffbe25','#fff057'],
    [2, 12, '#451a20','#302232','#64404b','#8b3022','#cc4515','#ff761d','#ffad25','#ffda53','#fff8bf'],
    [1, 24, null, '#231f27','#45333a','#782124','#ac2916','#e44c0f','#fc7e12','#ffbb32','#fff2a0']
  ].map(([step, fps, ...colors]) => {
    // 画布、色阶缓存和色板只分配一次。颜色的字节顺序跟随浏览器的 ImageData。
    const cv = document.createElement('canvas');
    cv.width = 432 / step; cv.height = 234 / step;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(cv.width,cv.height);
    const lut = new Uint32Array(colors.length+1), rgba = new Uint8Array(lut.buffer);
    colors.forEach((c,i) => {
      if (!c) return;
      const v = parseInt(c.slice(1),16);
      rgba.set([v>>16, v>>8&255, v&255, 255],4*(i+1));
    });
    return {step,fps,cv,ctx,img,lut,shade:new Uint8Array(cv.width*cv.height),pixels:new Uint32Array(img.data.buffer)};
  });
  let style, n, step, w, rows, shade, clock, first, last;
  function begin(take, t, ground) {
    n = take;
    style = styles[n-1];
    ({step,shade} = style);
    w = style.cv.width; rows = floor(ground/step);
    clock = floor(t * style.fps + 1e-6) / style.fps;
    first = rows; last = -1;
    shade.fill(0);
  }

  // 整数扫描线。尖端始终落在一个像素内，圆片只充当笔刷，不逐粒描边。
  function dot(x,y,r,c) {
    if (r <= 0 || c <= 0) return;
    x /= step; y /= step; r = max(.72,r/step);
    const a = max(0,ceil(y-r)), b = min(rows-1,floor(y+r));
    first = min(first,a); last = max(last,b);
    for(let j=a;j<=b;j++) {
      const dx = Math.sqrt(r*r-(j-y)*(j-y));
      const end = j*w+min(w-1,floor(x+dx));
      for(let k=j*w+max(0,ceil(x-dx));k<=end;k++) if(shade[k]<c) shade[k]=c;
    }
  }

  // 节点间连续改变笔宽。单色的速度线、飞屑与亮刃也使用同一个像素笔尖。
  function line(x,y,X,Y,r,R,c) {
    const steps = max(1,ceil(max(abs(X-x),abs(Y-y))/max(step,min(r,R)*.7)));
    for(let j=0;j<=steps;j++) {
      const f=j/steps;
      dot(x+(X-x)*f,y+(Y-y)*f,r+(R-r)*f,c);
    }
  }

  // 沿一条折线上色，节点为横向偏移、向外推进量、局部半宽。内焰偏向迎风侧，
  // 比外轮廓收得早。刻意让各处的亮芯断开，避免画成几根等宽的同心管。
  function stroke(x,y,a,width,len,nodes,heat,lean=1) {
    const dx=cos(a),dy=sin(a);
    let u=0,v=0,r=0;
    for(let j=0;j<nodes.length;j+=3) {
      const U=nodes[j]*width*lean,V=nodes[j+1]*len,R=nodes[j+2]*width;
      if(j) {
        const count=ceil(max(abs(V-v),abs(U-u))/max(step,min(r,R)*.65));
        for(let k=0;k<=count;k++) {
          const t=count?k/count:1, f=(j/3-1+t)/(nodes.length/3-1);
          const along=v+(V-v)*t, across=u+(U-u)*t, size=r+(R-r)*t;
          const px=x+along*dx-across*dy, py=y+along*dy+across*dx;
          const darken=floor(f*f*3);
          dot(px,py,size,max(4,heat-4-darken));
          dot(px+dy*size*.15*lean,py-dx*size*.15*lean,size*.74,max(4,heat-2-darken));
          dot(px+dy*size*.28*lean,py-dx*size*.28*lean,size*clamp(.57-f*.65),max(4,heat-darken));
        }
      }
      u=U;v=V;r=R;
    }
  }

  // 细像素稿的两组斜波用和角公式分解。列相位只算一次，逐行移动波峰。
  const columns = fn => Float64Array.from({length:432},(_,i)=>fn(i));
  const sx=columns(i=>sin(i*.18)), cx=columns(i=>cos(i*.18));
  const sy=columns(i=>sin(i*.29)), cy=columns(i=>cos(i*.29)), ripple=columns(()=>0);
  // 分色完成后只描最外圈。网点稿按格交错咬进暗面，细像素稿用顺流波纹错开边缘。
  function finish(g) {
    const {ctx,cv,img,lut,pixels}=style;
    pixels.fill(0);
    if(n===10) for(let i=0;i<w;i++) ripple[i]=sin(i*.55-clock*28);
    const edge=n===10?3:1;
    for(let j=max(0,first-edge);j<=min(rows-1,last+edge);j++) {
      const ax=-j*.13-clock*22, ay=j*.17-clock*19;
      const drift=n===10 ? 2*sin(j*.29+clock*18)+sin(j*.58+clock*25) : 0;
      const X=2*cos(ax), U=2*sin(ax), Y=2*cos(ay), V=2*sin(ay);
      for(let i=1,k=j*w+1;i<w-1;i++,k++) {
        let p=k;
        if(n===10) {
          const x=i+round(drift+sx[i]*X+cx[i]*U);
          const y=j+round(sy[i]*Y+cy[i]*V+ripple[i]);
          if(x<0||x>=w||y<0||y>=rows) continue;
          p=y*w+x;
        }
        let c=shade[p];
        if(!c && lut[1] && (shade[p-1]||shade[p+1]||shade[p-w]||shade[p+w])) c=1;
        if(n===5 && c>=4 && ((i+j)&1)) c=min(c,max(0,shade[p-2],shade[p-w*2]||0),max(3,c-1));
        pixels[k]=lut[c];
      }
    }
    ctx.putImageData(img,0,0);
    g.drawImage(cv,0,0,cv.width*step,cv.height*step);
  }

  // 九号用逐帧造型控制火根、收腰、翻尖和离焰。每两帧错开相邻火苗。
  const cels = [
    [0,0,.85, -.16,.24,.92, .2,.46,.53, .38,.64,.25, .24,.74,0],
    [0,0,.74, -.3,.2,.86, -.13,.47,.69, .41,.69,.26, .5,.87,0],
    [0,0,.86, .06,.22,.88, -.32,.53,.56, .07,.79,.3, .52,1,0],
    [0,0,.94, .34,.27,.75, -.26,.6,.54, -.35,.82,.26, -.04,1.06,0],
    [0,0,.8, .38,.26,.92, .05,.55,.58, -.46,.72,.21, -.54,.94,0],
    [0,0,.77, .04,.33,.81, .36,.5,.6, .05,.65,.21, -.26,.73,0]
  ];

  // 单个燃烧波。喷流、贴甲翻卷、爆心散开使用同一套造型，方向与抛程由事件决定。
  function tongue(x,y,a,r,h,phase,heat,side) {
    if(r<.6||h<1) return;
    const q=sin(phase*tau), s=cos(phase*tau), dx=cos(a),dy=sin(a);
    function brush(nodes,level=heat,scale=1,angle=a) {
      stroke(x,y,angle,r*scale,h,nodes,level,side);
    }
    switch(n) {
      case 1: // 三色大块，明暗交界是一整道斜切面。
        brush([0,0,.84, .12,.31,1, .55*q,.64,.54, .6*s,.96+.08*q,0]);
        break;
      case 2: // 炉火色板。粗短的反向副舌托住主焰，末端拉出细钩。
        brush([0,0,.7, -.58,.26,.69, -.88,.49,.35, -.51+.36*q,.71,0],heat-1);
        brush([0,0,.91, .42,.32,.8, .51+.34*q,.54,.57, .04+.51*q,.78,.26, .33*s,1,0]);
        break;
      case 3: { // 向内回旋的浪头，先推进再沿弧线卷回，中心留空。
        const nodes=[0,0,.82, -.45,.26,.7];
        for(let k=0;k<=12;k++) {
          const f=k/12, b=f*(4.4+.8*s);
          nodes.push(.39-(1.26-f*.48)*cos(b),.62+(.34-.15*f)*sin(b),.52*(1-f));
        }
        brush(nodes);
        break;
      }
      case 4: // 漫画式三角破锋，主刺和副刺错拍伸长。
        brush([0,0,.68, -.78,.28,.57, -1.53,.72+.16*q,0],heat-2);
        brush([0,0,.82, .26,.39,.72, .23+s*.54,1.15+.24*s,0]);
        line(x,y,x+dx*h*.69,y+dy*h*.69,r*.32,0,heat);
        break;
      case 5: // 老式网点。宽肩火苗在上升途中分成两片，点阵只参与明暗交接。
        brush([0,0,1, -.1,.34,.95, -.47,.65,.62, -.34+.4*s,1,0]);
        brush([0,0,.68, .74,.32,.53, .92,.61+.21*q,0],heat-1);
        break;
      case 6: { // 浓烟包火。几个相接的凸面整体外翻，深色间隙从背光面切入。
        for(let k=0;k<4;k++) {
          const f=k/4, d=(.36+.23*f+.09*s)*h;
          const v=side*(k%2?1:-1)*(.54+.18*q)*r;
          const X=x+dx*d-dy*v,Y=y+dy*d+dx*v,R=r*(.97-.38*f);
          dot(X+dx*h*.18,Y+dy*h*.18,R*1.2,2);
          dot(X,Y,R,4);
          dot(X-dx*R*.18,Y-dy*R*.18,R*.8,max(4,heat-3));
          dot(X-dx*R*.38,Y-dy*R*.38,R*.5,max(4,heat-1));
        }
        brush([0,0,.95, .1,.21,.78, .57*q,.55,.39, .3,.73,0]);
        break;
      }
      case 7: // 白热射流，细而快。两条偏离中轴的高光在末端断开。
        brush([0,0,.72, -.24,.22,.59, .24*q,.55,.35, .35*s,1,0]);
        for(const d of [-1,1]) {
          const b=a+d*(.12+.13*s),f=.34+.19*q;
          line(x+cos(b)*h*f,y+sin(b)*h*f,x+cos(b)*h*.87,y+sin(b)*h*.87,r*.095,0,heat);
        }
        break;
      case 8: // 大幅飘带，扁宽反曲的火尾，内外两面反向甩动。
        brush([0,0,.88, -.72,.3,1, -.67+.67*s,.59,.69, .89+.65*s,.78,.38, 1.68+q,.99,0],heat);
        brush([0,0,.54, .57,.18,.47, .86,.33,.24, .53,.5,0],heat-1);
        break;
      case 9: {
        const frame=floor(cycle(phase)*6);
        brush(cels[frame]);
        if(frame>=4) {
          const v=(frame===4?-.53:-.31)*r*side, d=(frame===4?1.06:1.15)*h;
          dot(x+dx*d-dy*v,y+dy*d+dx*v,r*(frame===4?.17:.11),max(4,heat-2));
        }
        break;
      }
      case 10: // 油焰用三条不同频率的小波交织，按流动方向逐级退火。
        for(let k=-1;k<=1;k++) {
          const b=a+k*.27+.08*q;
          brush([0,0,.94, .26*q,.26,.95, -.54*s,.48,.71, .39*q,.66,.34, .82*s,.88+.17*sin(k*4+phase*tau),0],
            heat-abs(k),.7,b);
        }
        break;
    }
  }

  // 烟团的上缘先变灰，下缘保留阴影。一团由几个相连的块面组成，冷却后逐团散开。
  function smoke(x,y,r,p) {
    if(r<1) return;
    dot(x,y,r,2); dot(x-r*.66,y-r*.19,r*.64,2); dot(x+r*.59,y-r*.32,r*.68,2);
    if(n!==1 && n!==4 && n!==8) {
      dot(x-r*.13,y-r*.42,r*.72,3);
      dot(x+r*.48,y-r*.46,r*.46,3);
      dot(x-r*.92,y-r*(.21+.2*sin(p)),r*.34,3);
    }
  }

  // 从喷口到装甲的三支喷流共用飞行时间。截断只沿喷射方向移动，停喷时尾端追上前锋。
  function flame(g,take,t,ox,y,x,top,ground) {
    if(t<0||t>2.5) return;
    begin(take,t,ground);
    const reach=x-ox, head=clamp(t/.22), tail=clamp((t-1.32)/.22);
    // 碰甲和分流沿统一时钟起步，稳定喷射期才按各稿帧率取样。
    const impact=t-.22, fade=clamp((2.08-clock)/.54);
    // 连喷时沿用本稿的动画帧。出膛和停喷仍按实际时刻取样，不能提早碰甲。
    const steady=impact>=.5&&tail===0;
    if(steady&&style.fullFrame===clock) {
      g.drawImage(style.cv,0,0,432,234);
      return;
    }
    style.fullFrame=steady?clock:null;
    const spread=[0,10,21,22,15,16,16,21,18,14,15][n];
    const speed=[0,2,2.5,1.8,3,2,1.5,4,1.7,2,2.9][n];
    const beat=clock*speed, pressure=sin(tau*beat);
    // 贴甲一侧先分出上行主浪和下冲的余火。燃尽时小块脱离火根，明火早于烟影消失。
    if(impact>=0) {
      const rise=clamp(impact/.17), R=rise*fade, cool=floor((1-fade)*4);
      const count=n===10?10:n===6?7:n===1?2:4;
      for(let i=0;i<count;i++) {
        const age=cycle(clock*1.33+i*.37), lift=min(1,impact*2.8,age);
        const size=n===6||n===10?16:7;
        smoke(x-13+i%3*11+lift*34,top-3-lift*62,size*(1-age*.71)*rise*clamp((2.44-t)*3),i+clock*7);
      }
      if(R>0) {
        const height=(y-top+32)*rise*Math.sqrt(fade);
        const tip=x-13+17*rise;
        // 越过甲缘才往车顶拐，贴地的两道火向相反方向卷开。
        line(x-11,y,tip-6,y-height*.65,19*R,12*R,max(4,5-cool));
        const down=clamp((1.91-clock)*4);
        line(x-12,y,x-14,y+(ground-y-5)*rise,16*R*down,8*R*down,max(4,5-cool));
        for(let j=0;j<3;j++) {
          const p=beat*.61+j/3, f=cycle(p), swell=sin(PI*f);
          const X=x-29+18*j+(1-fade)*17+10*f, Y=y-((y-top)*(.3+.74*f)+j*6)*rise-(1-fade)*21;
          tongue(X,Y,-1.83+j*.5+.17*sin(p*tau),R*(8+10*swell),height*(.48+.46*swell)*(.72+.14*j),p,8-cool,j===1?-1:1);
          tongue(x-9-j*6,y+11*rise,1.18+j*.48,R*(12-j)*down,rise*(42-j*4+8*swell),p,8-cool,-1);
        }
        tongue(x-14,y,-1.31+.25*pressure,21*R,(61+9*pressure)*rise*fade,beat,9-cool,1);
        // 从迎击面向后翻出的小火片。先与根部连在一起，越过甲缘后只留下稀疏亮点。
        for(let j=0;j<5;j++) {
          const age=cycle(clock*1.7+j*.38);
          if(age>impact*2) continue;
          const X=x-14+age*(j%2?59:-38)+15*sin(j*7);
          const Y=top+7-age*(62+23*cos(j*13));
          const size=R*(1-age)*(.74+.26*cos(j*4));
          tongue(X,Y,j%2?-.97:-1.83,9*size,25*size,age+j,8-cool-floor(age*3),1);
        }
        if(impact>.12) {
          const f=clamp((impact-.12)/.17);
          for(const d of [-1,1]) {
            tongue(x-13,ground-7,d===1?-.31:-2.88,R*10*f*down,(50+12*d*pressure)*f,beat+d*.21,7-cool,d);
          }
        }
        // 小火星与火尖同方向离开，初速度随造型区别，轨迹可倒放。
        const sparks=n===7?35:n===10?25:n===1?7:15;
        for(let i=0;i<sparks;i++) {
          const f=cycle(clock*(1.1+i%4*.15)+i*.38197);
          if(f>impact*2) continue;
          const dx=sin(33*i+1)*85+14, dy=99+cos(7*i)*27;
          const px=x-14+f*dx,py=top+10-dy*f+30*f*f;
          const len=n===7? .21:.058;
          line(px,py,px+dx*len,py-len*(dy-60*f),min(3,step*1.35)*(1-f)*R,0,8-cool-floor(f*3));
        }
      }
    }
    // 上下两股与主流错峰。紧贴喷口保持窄束，遇甲前重新收拢。
    const shift=n===8?12:n===3?8:n===7?2:5;
    function jetY(lane,u,a) {
      const envelope=sin(PI*u);
      const fork=spread*(1+.34*cos(tau*beat*.67+lane*2))*lane;
      // 二号的两股在途中交换上下位置，四号以直线压入，九号是沿抛物线前进的火簇。
      if(n===2) return y+envelope*fork*sin(tau*(beat*.48-u*.88))-u*u*5;
      if(n===4) return y+lane*(u<.79?u*24:(1-u)*89)+1.5*sin(11*u+beat*5);
      if(n===9) return y+envelope*(fork*.55-9+4*sin(tau*a));
      const flutter=shift*sin(tau*(beat*.54-u*.91))+(lane===0?3:2)*sin(tau*a);
      return y+envelope*(fork+flutter)-u*u*6;
    }
    for(const lane of [-1,1,0]) {
      const main=lane===0;
      const phase=beat+lane*.31;
      let prevX,prevY,prevR;
      for(let i=0;i<=48 && head>tail;i++) {
        const u=tail+(head-tail)*i/48, ripple=phase-u*1.8;
        const swell=.5+.5*cos(tau*ripple);
        const px=ox+u*(reach-7);
        const py=jetY(lane,u,ripple);
        const base=(main?3:2)+u*(main?12:8);
        const r=base*(.62+.58*swell)*(n===9?.31:n===7?.53:n===6||n===8?1.22:1);
        if(i) {
          line(prevX,prevY,px,py,prevR,r,main?6:5);
          line(prevX,prevY,px,py,prevR*.64,r*.64,main?7:6);
          if(swell>.26||u<.23) line(prevX,prevY,px,py,prevR*.31,r*.31,main?9:8);
        }
        prevX=px;prevY=py;prevR=r;
      }
      // 九号用六张轮廓错开起拍，一簇沿射流向外滚动，跨过中段再从上沿挑起。
      if(n===9) {
        for(let j=0;j<5;j++) {
          const f=cycle((clock*6+j+lane*.34)/5);
          if(f>head||f<tail) continue;
          const a=f*1.5+lane*.17;
          const px=ox+(reach-8)*f, py=jetY(lane,f,a);
          const radius=(4+14*f)*clamp((head-f)*18)*(main?1:.67);
          tongue(px,py,main?-.28:lane*.86-.32,radius,min(radius*2.6,(head-f)*reach),a,main?9:8,lane===1?-1:1);
        }
        continue;
      }
      for(let j=0;j<3;j++) {
        const f=cycle((phase+j)/3);
        if(f>head||f<tail) continue;
        const a=phase-1.8*f, wave=sin(a*tau);
        const px=ox+(reach-7)*f, py=jetY(lane,f,a);
        const r=(3+f*12)*(main?1:.87)*clamp((head-f)*15);
        const length=min(n===4?47+43*f:19+32*f,(head-f)*reach);
        tongue(px,py,lane*.45-.22+.3*wave,r,length,a,main?9:8,lane===1?-1:1);
        if(!main&&f>.16) {
          const side=lane*(6+f*13);
          line(px-7,py+side,px+13,py+side-4,r*.15,0,7);
        }
      }
    }
    finish(g);
  }

  // 爆心以白闪起拍，冲击锋先快后慢，中心先露空。炮弹横推，蜘蛛贴地向上撕开。
  function blast(g,spider,take,t,x,y,ground) {
    if(t<0||t>1.5) return;
    begin(take,t,ground);
    style.fullFrame=null;
    const life=[0,.43,.56,.56,.37,.57,.73,.34,.5,.54,.78][n];
    const count=[0,6,8,6,9,8,9,12,5,8,14][n];
    const u=clamp(t/life), expand=1-(1-clamp(t/.32))**3;
    const burn=clamp((1-u)*1.9), heat=9-floor(u*u*5);
    const swell=sin(PI*clamp(.06+u*.94))**.67;
    const size=spider?.87:1;
    // 烟在火团背后错位上浮。火退以后继续向上消散，露出原来的缺口。
    for(let j=0;j<count;j++) {
      const age=clamp((clock-.025-j%3*.026)/(life+.3+.32*sin(j*14)));
      const d=1-(1-age)**5;
      const radius=(n===6||n===10?24:n===7?7:15)*(1+.35*sin(24*j))*sin(PI*age)**.8;
      const X=x+sin(j*8+.6)*d*(spider?47:70)+age*19;
      const Y=y-(spider?33:4)*d+cos(j*13)*d*29-age*(54+24*sin(j*36));
      smoke(X,Y,radius,j+age*8);
    }
    if(u<1) {
      // 尖锋仅在爆发段出现，冷却时由不等宽的火瓣接管轮廓。
      const punch=clamp(1-t/(n===4?.32:.21)), front=1-(1-clamp(t/.17))**3;
      for(const side of [-1,1]) {
        const d=(spider?96:137)*front;
        const Y=spider?ground-4:y;
        line(x+side*d*(1-punch),Y,x+side*d,Y-2,10*punch,0,heat);
        if(n===4||n===7||n===8) {
          line(x,Y+3,x+side*d*.85,Y-17,6*punch,0,7);
          line(x+side*d*.43,Y,x+side*d*1.14,Y+4,3*punch,0,9);
        }
      }
      for(let j=0;j<count;j++) {
        const phase=clock*2+j*.317;
        const a=(spider?-PI+(j+.41)*PI/count:j*tau/count-.13)+.19*sin(12*j+1);
        const depth=.78+.25*sin(j*17+1), move=expand*depth;
        const dx=cos(a)*(spider?50:69),dy=sin(a)*(spider?74:38);
        const X=x+dx*move,Y=y+dy*move-(23+15*cos(j*4))*u*u;
        const angle=Math.atan2(dy-38*u,dx);
        const scale=n===7?.48:n===10?.87:n===8?1.25:1;
        const r=(17+5*cos(j*27))*swell*scale*size;
        const len=(38+16*sin(j*19+3))*(.39+expand*.87)*burn*size;
        tongue(X,Y,angle,r,len,phase,heat-(j%3===1?1:0),j%2?1:-1);
        // 燃烧从内缘先断开，冷却时有些火瓣先脱落，避免等距的放射线和整齐的空心环。
        const f=clamp((u-.12-.09*cos(j*7))*2.7);
        if(f<1) line(x+dx*move*f,y+(Y-y)*f,X,Y,r*.43*(1-f),r*.64,max(4,heat-2));
      }
      // 后起的内焰沿破口翻出。不同起爆相位让亮芯先合并再撕开，喷溅方向服从爆源。
      for(let j=0;j<(n===1?3:6);j++) {
        const age=clamp((u-.055*j)*1.55), side=j%2?-1:1;
        const X=x+side*age*(spider?21:39)*(1+.47*sin(j*8));
        const Y=y-age*(spider?72+27*cos(j*3):8+25*sin(j*5));
        const R=sin(PI*age)**.78*(n===7?7:16);
        const dir=spider?-1.48+side*.31:side===1?-.41:-2.86;
        tongue(X,Y,dir,R,R*2.1,age+j*.14,9-floor(age**2*5),side);
      }
      if(spider) {
        tongue(x,y-60*expand,-1.55,19*swell,74*expand*burn,clock*2,heat,1);
      }
      // 厚焰稿保留背光下的暗红火幕。留出几条向内的缺口，亮团越过暗面后才逐渐熄灭。
      if(n===2||n===6||n===9||n===10) {
        for(let i=0;i<10;i++) {
          const a=(spider?-PI+i*.34:i*.63)+.17*sin(17*i);
          const d=expand*(.61+.14*cos(4*i));
          const X=x+cos(a)*d*(spider?57:81),Y=y+sin(a)*d*(spider?87:44)-29*u;
          const radius=(21+5*sin(34*i))*swell*burn;
          dot(X,Y,radius,4);
          dot(X+.22*radius,Y-.23*radius,.77*radius,max(4,heat-3));
          if(i%2) line(X,Y-radius*.62,X+radius*.78,Y-radius*.35,radius*.24,0,max(4,heat-1));
        }
      }
      const core=(1-clamp(t/(life*.49)))**2;
      for(let j=0;j<7;j++) {
        const a=j*tau/7+.2;
        line(x,y,x+cos(a)*core*78,y+sin(a)*core*54,core*23,0,9);
      }
    }
    // 抛射火屑独立于火瓣，飞到地面以下即由同一条地线裁掉。
    const pieces=n===7?52:n===10?43:n===1?11:27;
    for(let j=0;j<pieces;j++) {
      const age=t/(.67+.29*cos(j*2.33));
      if(age>=1) continue;
      const a=spider?-PI+PI*(j+.1)/pieces:j*tau/pieces;
      const dx=cos(a)*(125+47*sin(j*32+2)), dy=sin(a)*(spider?158:111)-26;
      const f=1-(1-age)**3, tail=max(0,f-(1-age)*(n===7?.25:.095));
      const X=x+dx*f,Y=y+dy*f+age*age*103;
      const R=(j%4?1.45:3.5)*(1-age*.65);
      line(x+dx*tail,y+dy*tail+age*age*103,X,Y,R,0,9-floor(age*4));
      if(j%4===0) dot(X,Y,R*.58,9-floor(age*3));
    }
    finish(g);
  }
  SA.PixelFire = { flame, blast };
})();
