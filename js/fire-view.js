// 比稿选定的像素画笔。画面只读战斗时钟和接触位置，不消费规则随机数。
window.SA = window.SA || {};
SA.FireView = (() => {
  'use strict';
  const { sin, cos, floor, ceil, sqrt, round, min, max, abs, PI } = Math;
  const clamp = v => min(1, max(0, v));
  const tau = 2 * PI;

  // 正式画笔和十稿使用相同的轮廓与扫描线。每张画布独立持有色阶和有效行。
  function pen() {
    let shade, step, w, rows, first, last;
    function begin(buffer, spacing, width, height) {
      shade=buffer; step=spacing; w=width; rows=height;
      first=rows; last=-1;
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

    // 二号用逆向火舌托住尖锋，六号在迎风面叠亮芯，让烟壳沿背光面翻滚。
    function tongue(oil,x,y,a,r,h,phase,heat,side) {
      if(r<.6||h<1) return;
      const q=sin(phase*tau), s=cos(phase*tau);
      function brush(nodes,level=heat) {
        stroke(x,y,a,r,h,nodes,level,side);
      }
      if(!oil) {
        brush([0,0,.7, -.58,.26,.69, -.88,.49,.35, -.51+.36*q,.71,0],heat-1);
        brush([0,0,.91, .42,.32,.8, .51+.34*q,.54,.57, .04+.51*q,.78,.26, .33*s,1,0]);
        return;
      }
      const dx=cos(a),dy=sin(a);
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
    }
    return { begin, dot, line, stroke, tongue, get first(){return first;}, get last(){return last;} };
  }

  // 每个姿态首次可见时才烘焙。后续所有喷头、爆点共用有限帧，不按世界坐标或粒子数扩容。
  const ink=pen(), {dot,line,tongue}=ink;
  const shades=new Uint8Array(160*112);
  const forks=[], jets=[], coats=[], shells=[], spiders=[], smokeFrames=[];
  function frame(cache,index,width,height,oil,paint) {
    if(cache[index]) return cache[index];
    const cv=document.createElement('canvas');
    const w=cv.width=width/2, h=cv.height=height/2;
    const ctx=cv.getContext('2d'), image=ctx.createImageData(w,h);
    const pixels=new Uint32Array(image.data.buffer);
    const colors=oil
      ? ['191623','272133','493440','7d3431','c94b1d','ed731c','ffac30','ffd66c','fff0ac']
      : ['5c1a0e','161a24','2e3647','5c1a0e','b8391b','ef7a21','ef7a21','ffd166','ffd166'];
    const lut=new Uint32Array(10), rgba=new Uint8Array(lut.buffer);
    colors.forEach((c,i)=>{
      const v=parseInt(c,16);
      rgba.set([v>>16,v>>8&255,v&255,255],(i+1)*4);
    });
    ink.begin(shades,2,w,h);
    paint(index);
    for(let j=max(0,ink.first-1);j<=min(h-1,ink.last+1);j++) {
      for(let i=0,k=j*w;i<w;i++,k++) {
        const border=(i&&shades[k-1])||(i<w-1&&shades[k+1])||shades[k-w]||shades[k+w];
        pixels[k]=lut[shades[k]||(border?1:0)];
      }
    }
    ctx.putImageData(image,0,0);
    cache[index]=cv;
    return cv;
  }

  // 喷口沿实弹朝向，三股火在中程交织。相位跨周期连续，主焰的亮芯由喷口向前输送。
  function jetFrame(i) {
    const beat=i/8;
    for(const lane of [-1,1,0]) {
      const main=lane===0, phase=beat+lane*.31;
      function path(u) {
        const fork=21*(1+.34*cos(tau*beat/3+lane*2))*lane;
        return 48+sin(PI*u)*fork*sin(tau*(beat/3-u*.88))-u*u*5;
      }
      for(let j=0;j<=64;j++) {
        const u=j/64, swell=.5+.5*cos(tau*(phase-u*1.8));
        const r=((main?3:2)+u*(main?12:8))*(.62+.58*swell)*clamp((1-u)*7);
        const x=u*192,y=path(u);
        dot(x,y,r,main?6:5);
        dot(x,y,r*.64,main?7:6);
        if(swell>.26||u<.23) dot(x,y,r*.32,main?9:8);
      }
      for(let j=0;j<3;j++) {
        const u=((phase+j+3)%3)/3, a=phase-1.8*u;
        const r=(3+u*12)*(main?1:.87)*clamp((1-u)*9);
        tongue(false,192*u,path(u),lane*.45-.22+.3*sin(a*tau),r,min(19+32*u,(1-u)*192),a,main?9:8,lane===1?-1:1);
      }
    }
  }

  // 短促点射也保留二号的窄根与分叉。直接缩短整条长焰会把中段交叉点挤到喷口。
  function forkFrame(i) {
    const beat=i/8;
    for(const side of [-1,1,0]) {
      const a=beat+side*.36;
      for(let k=0;k<=48;k++) {
        const u=k/48, f=clamp((u-.2)*1.65);
        const x=96*u, y=48+side*f*(23+4*sin(tau*a+u*3))-u*u*2;
        const r=(4+u*(side?5:11))*(.94+.12*cos(tau*a-u*7))*clamp((1-u)*6);
        dot(x,y,r,5);dot(x,y,r*.76,6);dot(x,y,r*.37,8);
      }
      tongue(false,67,47+side*17,side*.28-.08,side?8:12,27,a,side?8:9,side||1);
    }
  }

  // 只截取本帧实际在飞的那一段。停喷后尾端从炮口脱开，反装喷头仍保持热焰向上。
  function jet(g,j,near,far,t) {
    if(far<=near) return;
    const short=far<104;
    const f=short ? frame(forks,floor(t*16)%8,96,96,false,forkFrame)
      : frame(jets,floor(t*16)%24,192,96,false,jetFrame);
    const scale=far/(2*f.width);
    const h=96*clamp(j.cone/10*min(1,far/105)*.67+.33*min(1,far/54));
    g.save();
    g.imageSmoothingEnabled=false;
    g.translate(round(j.ox),round(j.oy));
    g.rotate(j.a);
    if(cos(j.a)<0) g.scale(1,-1);
    g.drawImage(f,near/(2*scale),0,(far-near)/(2*scale),48,near,-h/2,far-near,h);
    g.restore();
  }

  // 撞击的前三拍依次把二号的尖锋交给六号的三团油焰，后续补射只续火，不重播起火。
  function coatFrame(i) {
    const beat=max(0,i-4)/16, rise=clamp((i+1)/4);
    // 收阀后先熄贴地小火，余火离开根部、升起并退到暗红。
    const cool=max(0,i-19);
    if(cool) {
      for(let j=0;j<3;j++) {
        const r=14-cool+j, lift=cool*(3+j);
        tongue(true,61+j*16+lift*.32,137-lift-j*12,-1.65+j*.36,r,34+j*4,beat+j/3,9-ceil(cool/2),j===1?-1:1);
      }
      if(cool<5) tongue(true,75,171,-1.5,12-cool,27,beat,8-cool,1);
      return;
    }
    const x=88,y=140;
    for(let j=0;j<3;j++) {
      const phase=beat+j/3, u=phase%1, swell=sin(PI*u);
      const X=x-29+18*j+10*u, Y=y-(11+27*u+j*6)*rise;
      const oil=i>=j+2;
      tongue(oil,X,Y,-1.83+j*.5+.17*sin(phase*tau),(8+10*swell)*rise,
        (36+35*swell)*(.72+.14*j)*rise,phase,8,j===1?-1:1);
      tongue(oil,x-9-j*6,y+11*rise,1.18+j*.48,(12-j)*rise,rise*(42-j*4+8*swell),phase,8,-1);
    }
    tongue(i>=4,x-14,y,-1.31+.25*sin(tau*beat),21*rise,(61+9*sin(tau*beat))*rise,beat,9,1);
    for(let j=0;j<5;j++) {
      const age=(beat+j*.38)%1;
      const X=x-14+age*(j%2?59:-38)+15*sin(j*7), Y=y-29-age*(62+23*cos(j*13));
      tongue(true,X,Y,j%2?-.97:-1.83,9*(1-age)*rise,25*(1-age)*rise,age+j,8-floor(age*3),1);
    }
    if(i>=2) for(const side of [-1,1]) {
      tongue(true,x-13,y+51,side>0?-.31:-2.88,10*rise,(50+12*side*sin(tau*beat))*rise,beat+side*.21,7,side);
    }
  }
  function coat(g,x,y,dir,age,remaining) {
    const tick=max(0,floor(age*16));
    const i=remaining<.4 ? 20+floor((.4-remaining)*16) : tick<4?tick:4+(tick-4)%16;
    const f=frame(coats,i,192,224,i>=2,coatFrame);
    const fade=clamp(remaining/.47), width=.36+.64*fade;
    g.save();
    g.imageSmoothingEnabled=false;
    g.translate(round(x),round(y-27*(1-fade)));
    g.scale(dir*width,.58+.42*fade);
    g.globalAlpha*=clamp(remaining/.21);
    g.drawImage(f,-88,-140,192,224);
    g.restore();
  }

  // 炮弹先横向挤出冲击锋，蜘蛛从脚下向上掀。亮面由中心向外断开，火团逐瓣变厚后抬升。
  function burstFrame(i,spider) {
    const x=160,y=spider?212:128;
    const u=i/15, expand=1-(1-clamp(u*1.9))**3, punch=clamp(1-u*3);
    const burn=clamp((1-u)*1.9), heat=9-floor(u*u*5);
    const swell=sin(PI*(.06+u*.94))**.67;
    for(const side of [-1,1]) {
      const d=(spider?96:137)*(1-(1-clamp(u*4+.1))**3);
      line(x+side*d*(1-punch),y,x+side*d,y-2,10*punch,0,heat);
    }
    for(let j=0;j<8;j++) {
      const a=(spider?-PI+(j+.41)*PI/8:j*tau/8-.13)+.19*sin(12*j+1);
      const move=expand*(.78+.25*sin(j*17+1));
      const dx=cos(a)*(spider?50:69),dy=sin(a)*(spider?74:38);
      const X=x+dx*move,Y=y+dy*move-(23+15*cos(j*4))*u*u;
      const r=(17+5*cos(j*27))*swell;
      const len=(38+16*sin(j*19+3))*(.39+expand*.87)*burn;
      const oil=i>=3+j%4;
      tongue(oil,X,Y,Math.atan2(dy-38*u,dx),r,len,u+j*.317,heat-(j%3===1?1:0),j%2?1:-1);
      const f=clamp((u-.12-.09*cos(j*7))*2.7);
      if(f<1) line(x+dx*move*f,y+(Y-y)*f,X,Y,r*.43*(1-f),r*.64,max(4,heat-2));
    }
    for(let j=0;j<6;j++) {
      const age=clamp((u-.055*j)*1.55), side=j%2?-1:1;
      const X=x+side*age*(spider?21:39)*(1+.47*sin(j*8));
      const Y=y-age*(spider?72+27*cos(j*3):8+25*sin(j*5));
      const R=sin(PI*age)**.78*16;
      tongue(i>=4,X,Y,spider?-1.48+side*.31:side===1?-.41:-2.86,R,R*2.1,age+j*.14,9-floor(age**2*5),side);
    }
    if(spider) tongue(i>=5,x,y-60*expand,-1.55,19*swell,74*expand*burn,u,heat,1);
    const core=(1-clamp(u/.45))**2;
    for(let j=0;j<7;j++) {
      const a=j*tau/7+.2;
      line(x,y,x+cos(a)*core*78,y+sin(a)*core*54,core*23,0,9);
    }
  }
  function blast(g,x,y,r,age,spider) {
    const i=min(14,floor(age*15));
    const f=frame(spider?spiders:shells,i,320,224,i>=4,k=>burstFrame(k,spider));
    g.save();
    g.imageSmoothingEnabled=false;
    g.translate(round(x),round(y));
    g.scale(r/44,r/44);
    g.globalAlpha*=clamp((1-age)*6);
    g.drawImage(f,-160,spider?-212:-128,320,224);
    g.restore();
  }
  // 烟壳沿同一套暗铁色阶翻起，不覆盖初始火芯。
  function smoke(g,x,y,r,age) {
    const f=frame(smokeFrames,min(7,floor(age*8)),80,80,true,i=>{
      const d=sin(i*.8)*4;
      dot(39,42,23,2); dot(24+d,40,16,2); dot(53,31+d,17,2);
      dot(37-d,32,18,3); dot(54,29+d,10,3); dot(21,38,9,3);
    });
    g.imageSmoothingEnabled=false;
    g.drawImage(f,round(x-r),round(y-r),round(r*2),round(r*2));
  }
  // 已比稿的实物炮种。其余机枪、排炮、喷头与工坊自定义武器沿用各自画笔。
  const cannons=['cannon_s','cannon_m','cannon','cannon_heavy','side_cannon',
    'mg_heavy','scatter_gun','siege_cannon','mortar_s','mortar','cannon_giant'];
  function box(g,x,y,w,h,c) {
    g.fillStyle=c;g.fillRect(round(x),round(y),round(w),round(h));
  }
  // 二号的窄亮根固定在移动炮口，六号的烟脱离后留在原世界坐标。甲沿轴线伸展，乙从制退器两侧排气。
  function exhaust(g,gun,t,mx,my,axis,side=true) {
    if(t>.86)return;
    const {a,ox,oy,flare,automatic}=gun;
    const scale=sqrt(flare/40), cool=t/(.082+.058*scale);
    const s=sin(a),c=cos(a);
    for(let i=0;i<(side?8:5);i++) {
      const u=clamp((t-i%3*.016)/(.48+i%4*.1));
      if(u<=0||u>=1)continue;
      const flow=1-(1-u)**3, dir=i%2?1:-1;
      const dx=scale*(side?7+flow*(16-i*5):flow*(27+i*13));
      const dy=scale*dir*flow*(side?25+i*4:4+i*3);
      g.save();g.globalAlpha=(side ? .91 : .73)*sin(PI*sqrt(u));
      smoke(g,ox+dx*c+dy*s,oy+dy*c-dx*s-42*u*u,(4+flow*(10+i%3*3))*scale,u);
      g.restore();
    }
    // 余火随喷气减速，暗点在烟中上浮。两侧的余火错开一拍，不能跟着复进的管口往回滑。
    for(let i=0;i<12;i++) {
      const u=t/(.21+.085*scale+.09*cos(i*7));
      if(u>=1)continue;
      const dir=i%2?1:-1, f=scale*(1-(1-u)**3);
      const dx=f*(side?22+36*sin(i*8):51+42*sin(i*7)), dy=f*dir*(side?46+14*sin(i*12):7+i*2);
      const px=ox+c*dx+s*dy, py=oy-s*dx+c*dy-22*u*u;
      g.globalAlpha=clamp(2*(1-u));
      box(g,px,py,1+2*(1-u),2,u<.28?'#fff7ac':u<.63?'#ff9f32':'#df5625');
    }
    g.globalAlpha=1;
    if(cool>=1)return;
    const k=1-cool;
    g.save();g.translate(round(mx),round(my));g.rotate(axis);
    const reach=scale*(side?46:85)*k**.63;
    // 甲纵向拉成细长亮束，乙把火锋压短。巨炮的气柱粗，保留口沿和弹头之间的间隙。
    g.save();
    g.scale(1,(side ? .66 : .8)*scale);
    jet(g,{ox:0,oy:0,cone:side?10:6,a:0},0,reach,t);
    g.restore();
    if(side)for(const d of [-1,1]) {
      // 制退器泄流先横喷，尖端向后卷起。压暗最外层，断开的亮瓣仍可读出泄压方向。
      const span=scale*(d===-1?44:36)*k**.55;
      for(let i=0;i<span;i+=2) {
        const f=i/span, r=scale*(3+10*f)*(1-f**5);
        const x=2-span*(.12*f+.32*f*f)+2*sin(i*.54+t*41);
        // 自动操炮只换制退器两侧的喷流边缘，保留原火芯、余烬、烟团与复进时序。
        box(g,x-r,d*i-1,2*r+1,4,automatic?'#206181':'#bb391d');
        box(g,x-r*.8,d*i-1,r*1.55,4,automatic?'#78e4ff':'#ff7820');
        if(f<.84)box(g,x-r*.52,d*i-1,r*1.1,4,f<.42?'#fff6b8':'#ffd552');
        if(f>.39&&f<.88)box(g,x+r+3,d*i,r*.33,2,'#f9a742');
      }
    }
    // 先白后橙。射线均沿炮管发散，留出炮口下缘和滑轨。
    for(let j=-3;j<=3;j++){
      const len=reach*(j===0?1.33:.56+.38*cos(j*9+1));
      for(let x=0;x<len;x+=2) {
        const f=x/len, y=j*f*(side?10:6)*scale;
        box(g,x,y-1,2,f<.62?3:1,f<.44?'#fff9c9':f<.8?'#ffcf60':'#fd792a');
      }
    }
    g.restore();
  }

  // 乙稿在首尾保持同一时刻。仅用于弹体的显示位置和辉迹，绝不写回出膛速度。
  function progress(u) {
    return u+u*(1-u)*(.50*Math.exp(-17*u)+.045-.38*Math.exp(-17*(1-u)));
  }

  // 从当前画出的弹心沿局部抛物线倒采样。只向后延长高光，不能提前点亮命中面。
  function streak(g,p,vx,gravity,u,duration,distance,side=true) {
    const boost=clamp(1-8*u)+clamp(1-distance/86)**2;
    const span=(16+boost*(side?73:94))/max(1,Math.hypot(vx,p.vy))/duration;
    const at=side?progress(u):u;
    for(let i=0;i<48;i++) {
      const f=i/48, q=u-f*span;
      if(q<0)break;
      const dt=((side?progress(q):q)-at)*duration,r=(1-f)*(1.4+boost*2);
      g.globalAlpha=(1-f)*(.48+.52*boost);
      box(g,p.x+vx*dt-1,p.y+dt*(p.vy+gravity*dt*.5)-r,3,1+2*r,f<.45?'#fff1a5':'#ff802a');
    }
    g.globalAlpha=1;
  }
  return { pen, jet, coat, blast, smoke, cannons, exhaust, progress, streak };
})();
