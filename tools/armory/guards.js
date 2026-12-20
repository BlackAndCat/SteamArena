// 时代结构选稿。借用十九世纪炮架、铁甲舰和铁路器械的受力方式，尺寸为原生像素。
// 模块属于游戏改编，注释中的原型只说明看得见的结构来源。
(() => {
  const F = SA.Foundry;
  const clamp = v => Math.max(0, Math.min(1, v));
  const open = s => clamp(Math.min(s.phase / .38, (1 - s.phase) / .25));
  const hit = s => clamp(1 - Math.abs(s.phase - .52) / .18);
  const foot = (p,x,y,w) => {
    p.planks(x,y,w,4); p.R(x,y+3,w,1,p.K[0]);
    p.box(x+1,y-2,w-2,3,p.I);
  };
  // 地脚统一落在 y=95，收拢时底缘为45。侧边的固定耳与本体始终相接。
  const heel = s => 42 + Math.round(50 * open(s));
  const attach = (p,y=4,h=39) => {
    p.box(1,y,5,h,p.I);
    p.stud(3,y+3,p.I); p.stud(3,y+h-4,p.I);
  };
  const rope = (p,x,y,X,Y) => {
    p.line(x,y,X,Y,2,p.O[0]); p.line(x,y,X,Y,1,p.O[3]);
  };
  function coil(p,x,y,w,h,n=6) {
    p.htube(x,y+Math.floor(h/2)-1,w,3,p.K);
    for(let i=0;i<n;i++) {
      const xx=x+i*w/n;
      p.line(xx,y+h-1,xx+w/n*.5,y,2,p.K[0]);
      p.line(xx+w/n*.5,y,xx+w/n,y+h-1,2,p.I[1]);
      p.line(xx+w/n*.5,y,xx+w/n,y+h-2,1,p.L[3]);
    }
  }
  const sparks = (p,s,x,y) => {
    if(s.phase<.47||s.phase>.65) return;
    const q=(s.phase-.47)/.18;
    for(let i=0;i<4;i++) {
      const X=x+2+q*(9+i*3),Y=y+(i-1.5)*q*7;
      p.line(X,Y,X+2,Y-1,1,p.P.steam[i%2+1]);
    }
  };
  function deflect(p,s,x,y) {
    if(s.phase<.32||s.phase>.71) return;
    const before=s.phase<.49, q=before?( .49-s.phase)/.17:(s.phase-.49)/.22;
    const X=x+Math.round(q*(before?21:15)),Y=y-(before?0:Math.round(q*21));
    p.line(X,Y,X+(before?6:-4),Y+(before?0:5),1,p.P.steam[1]);
    p.R(X-1,Y-1,3,2,p.K[0]);p.R(X-1,Y-1,2,1,p.B[3]);
    if(!before) sparks(p,s,x,y);
  }

  SA.Foundry.add('brace',[
    {
      // 原型取格里博瓦尔炮架的木制承重侧板和高低螺杆，改成竖直车侧千斤顶。
      name:'木架螺旋顶',note:'两根包铁木柱夹住丝杆，手柄旋下宽厚木靴。',
      draw(p,s) {
        const {O,I,L,K,B}=p, y=heel(s), q=open(s);
        attach(p,3,37);
        p.planks(5,3,6,32);p.planks(17,3,6,32);
        p.box(4,3,19,5,I);p.box(5,29,18,6,I);
        p.vtube(12,8,4,y-7,L);
        for(let z=9;z<y-1;z+=4) p.line(12,z+2,15,z,1,K[0]);
        p.box(9,18,10,7,O);p.stud(13,21,I);
        p.beam(14,21,20,18+Math.round(q*5),3,I);
        p.box(19,15+Math.round(q*5),4,7,O);
        p.box(10,y-5,8,6,I);foot(p,5,y,18);
        for(const z of [8,28]) {p.box(5,z,6,3,K);p.box(17,z,6,3,K);}
      }
    },
    {
      // 原型为十九世纪铁路起道机。粗齿条与棘爪承重，小轮只负责手摇减速。
      name:'棘条起道机',note:'带齿铁柱逐格下移，外侧棘爪卡住抬起的车体。',
      draw(p,s) {
        const {I,L,K,O,B}=p,y=heel(s),q=open(s);
        attach(p,3,35);p.poly([[6,4],[18,4],[23,10],[23,32],[17,37],[5,37]],I);
        p.planks(7,9,7,19);p.box(6,7,9,4,K);p.box(6,26,9,5,K);
        p.vtube(15,9,6,y-7,K);p.R(17,10,2,y-9,L[2]);
        for(let z=12;z<y-2;z+=5) {p.R(15,z,5,2,L[3]);p.R(15,z+2,3,1,K[0]);}
        p.spoke(12,22,8,4,q*2,I,2);p.stud(12,22);
        p.beam(12,22,18,14+Math.round(q*5),3,O);p.box(17,12+Math.round(q*5),4,6,K);
        p.poly([[20,29],[23,29],[22,36],[17,36]],L);p.stud(21,31,I);
        p.box(12,y-5,11,6,I);foot(p,2,y,22);
      }
    },
    {
      // 原型为野战炮后拖脚和驻锄，保留楔形锄板、铁包木尾梁和牵引眼。
      name:'炮尾驻锄',note:'包铁木拖脚向下放出，宽刃驻锄咬住地面。',
      draw(p,s) {
        const {O,I,L,K}=p,y=heel(s),q=open(s),x=14+Math.round(5*q);
        attach(p,3,34);p.planks(5,4,16,12);p.box(5,4,16,3,I);
        p.beam(12,12,x,y-8,9,O);p.beam(9,13,x-3,y-8,2,I);
        for(let z=18;z<y-8;z+=14) p.box(9+Math.round((x-12)*(z-12)/(y-20)),z,8,3,I);
        p.poly([[x-9,y-8],[x+3,y-7],[x+4,y+4],[x-12,y+4],[x-14,y+1]],I);
        p.line(x-11,y+2,x+2,y+2,1,L[3]);p.stud(x-3,y-3,I);
        p.spoke(12,12,5,4,0,K,2);
        rope(p,5,19,x-5,y-8);p.stud(5,19,I);
      }
    },
    {
      // 原型为炮架折叠木撑与营地重木支架。膝部铁铰链承担折叠，木梁保留明显厚度。
      name:'折膝木撑',note:'两段木撑在大铁铰处展开，铁箍脚垫压实地面。',
      draw(p,s) {
        const {O,I,L,K}=p,y=heel(s),q=open(s),kx=15+Math.round(q*14),ky=25+Math.round(q*28);
        attach(p,3,35);p.planks(5,5,15,12);p.box(5,5,15,3,I);
        p.beam(11,14,kx,ky,8,O);p.beam(kx,ky,12,y-1,8,O);
        p.beam(9,14,kx-2,ky,2,I);p.beam(kx-2,ky,10,y-2,2,I);
        p.box(kx-4,ky-5,9,10,I);p.stud(kx,ky,I);p.stud(11,14,I);
        p.beam(5,23,kx,ky,3,K);p.box(7,y-5,11,7,I);foot(p,2,y,21);
        p.R(kx-2,ky-3,2,6,L[3]);
      }
    },
    {
      // 原型为早期迫击炮的双脚与底板，采用手摇卷索收腿，改为可挂在车侧的炮垫。
      name:'双脚炮垫',note:'手摇绳盘放开双脚，两只铁鞋向外张开承重。',
      draw(p,s) {
        const {O,I,L,K}=p,y=heel(s),q=open(s),dx=5+Math.round(q*12);
        attach(p,3,34);p.planks(6,4,17,13);p.box(5,3,18,4,I);
        for(const d of [-1,1]) {
          const x=12+d*dx;
          p.beam(12+d*4,14,x,y-1,5,O);p.beam(12+d*3,15,x,y-1,2,I);
          p.box(x-3,y-6,6,8,I);foot(p,x-6,y,12);
        }
        p.beam(12-dx,y-14,12+dx,y-14,3,K);
        rope(p,12,13,12-dx,y-14);rope(p,12,13,12+dx,y-14);
        p.spoke(15,15,7,4,q*2,O,2);p.stud(15,15,I);
      }
    }
  ]);

  SA.Foundry.add('slope',[
    {
      // 原型为1860年代弗吉尼亚号式斜炮廓，木质厚衬外覆铆接铁板。
      name:'木衬斜炮廓',note:'厚木楔撑住整面斜铁甲，小炮眼藏在装甲折线上。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s));
        p.planks(3,29,40,15);p.poly([[5,7],[22,7],[43-k,41],[8,41]],O);
        // 木衬剖面露出叠合板与贯穿的锻铁拉条。
        for(let y=13;y<39;y+=6) {
          const end=19+Math.round((y-7)*.6);
          p.R(7,y,end-7,1,O[1]);p.R(9,y+1,6,1,O[3]);
        }
        p.beam(9,36,19,13,4,K);p.stud(18,15,I);p.stud(10,34,I);
        p.poly([[18-k,3],[25-k,3],[46-k,39],[46-k,45],[39-k,45],[18-k,9]],I);
        p.beam(20-k,6,42-k,41,3,L);
        for(let i=0;i<5;i++) p.stud(23-k+i*4,11+i*6,I);
        p.poly([[28-k,22],[33-k,22],[37-k,29],[31-k,29]],K);
        p.line(29-k,23,33-k,23,1,L[3]);p.box(2,40,43,6,K);
        p.box(2,8,6,35,I);p.stud(4,12,I);p.stud(4,37,I);
      },fx(p,s){deflect(p,s,35,25);}
    },
    {
      // 原型为早期铁甲舰的层叠船舷和贯穿铁箍，厚板侧缘能看到交错木料。
      name:'铁箍舷墙',note:'船舷式厚木墙包上斜铁箍，交错端木承住来弹。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s)),x=39-k;
        p.poly([[5,4],[21,4],[x,39],[x,46],[5,46]],O);
        for(let y=8;y<44;y+=6) {p.line(7,y,Math.min(x,21+(y-4)*.45),y,1,O[0]);p.stud(10,y+2,K);}
        p.poly([[20-k,1],[27-k,1],[46-k,40],[46-k,47],[39-k,47],[20-k,8]],I);
        for(const y of [9,27,40]) {
          const xx=23-k+Math.round((y-5)*.46);
          p.beam(5,y,xx,y,4,K);p.stud(xx,y,I);
        }
        p.box(2,3,6,44,I);p.stud(4,6,I);p.stud(4,43,I);
        p.beam(23-k,4,43-k,43,1,L);
      },fx(p,s){deflect(p,s,35,25);}
    },
    {
      // 原型为一战战壕盾和炮盾。观察缝与下部折边清楚表达厚钢板，支撑杆接到车甲。
      name:'战壕视孔盾',note:'带窄视孔的钢盾向后倾，底部折边扣住木制撑座。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s));
        p.planks(2,35,37,11);p.box(2,40,39,6,K);
        p.beam(5,37,24,13,5,O);p.beam(5,39,31,32,5,I);
        p.poly([[24-k,2],[34-k,2],[46-k,36],[43-k,45],[36-k,45],[21-k,10]],I);
        p.poly([[27-k,6],[32-k,6],[35-k,14],[29-k,14]],K);
        p.line(28-k,7,32-k,7,1,L[3]);p.line(24-k,4,37-k,38,2,L[3]);
        p.poly([[34-k,35],[44-k,35],[43-k,43],[36-k,43]],L);
        p.stud(27-k,18,I);p.stud(32-k,31,I);p.stud(39-k,39,I);
        p.box(2,11,5,31,I);p.stud(4,15,I);
      },fx(p,s){deflect(p,s,38,26);}
    },
    {
      // 原型取十九世纪临时铁道炮台的铁轨压条和木横枕，以粗重轨头组成斜向护面。
      name:'铁轨枕木甲',note:'斜排旧铁轨压在横枕上，轨头和螺栓形成厚重护面。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s));
        p.planks(3,4,10,41);p.box(2,39,42,7,K);
        p.beam(10,8,40,39,9,O);p.beam(10,31,34,31,8,O);
        for(let i=0;i<4;i++) {
          const x=12+i*6-k,y=3+i*4;
          p.poly([[x,y],[x+5,y],[x+15,38+i*2],[x+13,43+i],[x+9,43+i]],K);
          p.beam(x+2,y+2,x+12,40+i,3,I);
          p.stud(x+6,20+i*4,I);
        }
        p.box(2,5,5,37,I);p.stud(4,9,I);p.stud(4,36,I);
      },fx(p,s){deflect(p,s,38,25);}
    },
    {
      // 原型为军舰舷侧铰接炮门，厚木门与包铁边框通过长铰轴倾斜悬挂。
      name:'铰门护甲帘',note:'包铁木门由顶铰轴斜吊，受击时门底向内轻摆。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s)*2);
        p.planks(2,3,10,43);p.box(2,3,7,43,I);p.beam(7,6,29,6,6,O);
        p.poly([[23,3],[31,3],[45-k,41],[41-k,47],[34-k,47],[20,8]],O);
        p.poly([[26,3],[31,3],[45-k,41],[41-k,47],[38-k,45]],I);
        p.beam(23,6,39-k,43,3,I);
        for(const y of [13,31]) {
          const x=24+Math.round(y*.34)-k;
          p.beam(x-7,y,x+4,y+2,4,K);p.stud(x,y,I);
        }
        p.htube(17,3,16,6,I);p.stud(22,6);p.stud(29,6);
        rope(p,7,30,35-k,39);p.box(3,38,10,7,K);
      },fx(p,s){deflect(p,s,37,27);}
    }
  ]);

  SA.Foundry.add('buffer',[
    {
      // 原型为十九世纪铁路机车端梁、双缓冲头与螺旋挂钩，压簧直接外露。
      name:'铁路双缓冲',note:'端梁伸出两只圆缓冲头，粗压簧收短后把撞头推回。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s)*8),x=40-k;
        p.planks(3,3,9,43);p.box(3,3,9,5,I);p.box(3,40,9,6,I);
        for(const y of [12,34]) {
          p.box(9,y-6,6,13,K);coil(p,15,y-5,x-17,10,5);
          p.htube(11,y-1,x-9,4,L);p.box(x-2,y-7,7,15,I);
          p.poly([[x+2,y-8],[x+7,y-6],[x+7,y+6],[x+2,y+8]],K);
          p.R(x+4,y-4,2,8,L[2]);p.stud(10,y,I);
        }
        p.htube(10,21,14,5,K);p.beam(23,24,24,29,3,I);p.beam(24,29,29,26,3,I);
        p.stud(7,7,I);p.stud(7,42,I);
      },fx(p,s){sparks(p,s,46-Math.round(hit(s)*8),24);}
    },
    {
      // 原型为马车和早期机车的层叠叶片簧，弯曲簧片通过夹箍接在厚木撞梁上。
      name:'叶簧车首梁',note:'五层弓形板簧托住木撞梁，簧片弯曲让出缓冲行程。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s)*8),x=37-k;
        p.planks(3,4,8,40);p.box(2,4,9,5,I);p.box(2,39,9,6,I);
        for(let i=0;i<5;i++) {
          const a=9+i*2,b=x-i;
          p.beam(a,8,b,24,2,I);p.beam(b,24,a,41,2,I);
          p.line(a,8,b,24,1,i%2?L[3]:K[3]);p.line(b,24,a,41,1,i%2?I[3]:K[3]);
        }
        p.box(5,5,14,5,K);p.box(5,38,14,5,K);
        p.planks(x-1,7,10,35);p.box(x-2,7,12,5,I);p.box(x-2,37,12,5,I);
        p.box(x-3,20,12,9,K);p.stud(x+2,24,I);
        p.stud(8,8,I);p.stud(8,40,I);
      },fx(p,s){sparks(p,s,46-Math.round(hit(s)*8),25);}
    },
    {
      // 原型为铁路止挡的枕木斜撑和端梁，改成有导轨行程的车头短缓冲器。
      name:'枕木止挡架',note:'双层木梁沿铁导轨后滑，短粗斜撑和钢箍承住撞击。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s)*7),x=35-k;
        p.box(2,39,44,7,I);p.box(2,4,6,41,I);
        p.beam(7,40,x,11,9,O);p.beam(9,41,x+2,13,3,K);
        p.planks(x-2,5,13,40);p.box(x-3,8,15,5,I);p.box(x-3,34,15,6,I);
        p.beam(7,28,x,28,8,O);p.box(7,24,5,10,K);
        p.htube(8,39,x-2,5,K);p.R(9,39,x-5,1,L[3]);
        p.box(x+1,17,8,14,K);p.R(x+2,18,6,2,I[2]);
        for(const y of [11,36])p.stud(x+3,y,I);
        p.stud(6,42,I);p.stud(6,8,I);
      },fx(p,s){sparks(p,s,46-Math.round(hit(s)*7),24);}
    },
    {
      // 原型为舰船靠球、盘绳护舷和木护梁，软质缓冲物随撞击压扁，外罩铁框限位。
      name:'盘绳护舷盾',note:'粗麻绳盘垫在铁木护梁前，受撞时盘绳压扁卸力。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s)*5),x=35-k;
        p.planks(3,4,9,41);p.box(2,5,11,5,I);p.box(2,39,11,6,I);
        p.beam(9,11,x-2,11,5,I);p.beam(9,39,x-2,39,5,I);
        p.planks(x-5,6,8,39);p.box(x-6,6,9,4,K);p.box(x-6,39,9,5,K);
        p.poly([[x+1,8],[x+8,11],[x+11,20],[x+11,31],[x+7,42],[x+1,45],[x-2,37],[x-2,17]],O);
        for(let y=13;y<40;y+=4) {
          p.beam(x,y,x+8-Math.round(k/2),y,3,O);
          p.line(x+1,y-1,x+7-Math.round(k/2),y-1,1,O[3]);
        }
        rope(p,x+3,9,x+3,43);rope(p,8,12,x+2,17);rope(p,8,38,x+2,35);
        p.stud(7,8,I);p.stud(7,42,I);
      },fx(p,s){sparks(p,s,45-Math.round(hit(s)*5),23);}
    },
    {
      // 原型为一战十八磅炮的缓冲回程机构，保留厚铸耳、外露簧与帆布防尘套。
      name:'炮床回程盾',note:'炮架式回程簧压入铸耳，帆布防尘套随前盾折收。',
      draw(p,s) {
        const {O,I,L,K}=p,k=Math.round(hit(s)*8),x=38-k;
        p.box(2,3,8,42,I);p.planks(3,6,7,35);
        p.htube(7,8,21,8,I);p.box(8,6,6,12,K);p.htube(23,10,x-18,4,L);
        p.beam(8,37,x,37,5,I);coil(p,11,26,x-11,9,6);
        for(let i=0;i<5;i++) {
          const xx=11+i*(x-13)/5;
          p.poly([[xx,19],[xx+3,18],[xx+5,25],[xx+2,25]],O);
        }
        p.beam(10,22,x-1,22,2,K);
        p.poly([[x,4],[x+8,7],[x+8,40],[x+2,46],[x-3,42],[x-3,11]],I);
        p.box(x-2,13,6,7,K);p.box(x-2,32,6,7,K);p.stud(x+1,16,I);p.stud(x+1,35,I);
        p.line(x+5,10,x+5,38,1,L[3]);p.stud(5,7,I);p.stud(5,41,I);
      },fx(p,s){sparks(p,s,45-Math.round(hit(s)*8),23);}
    }
  ]);
  // 第三轮车载试稿。保留第二轮五稿供对照，只把中选结构收敛成少量连续钢制主体。
  F.fitted.brace = {
    name:'炮尾驻锄',note:'粗钢拖脚伸下，整块宽刃驻锄咬住地面。',
    draw(p,s) {
      const {I,L,K}=p, y=heel(s), q=open(s), x=14+Math.round(3*q);
      // 后侧一体耳座直接接车甲，短套筒始终包住活动拖脚的上端。
      p.box(2,3,19,13,I);
      p.beam(12,12,x,y-8,8,I);
      p.poly([[7,10],[17,10],[19,29],[9,31]],I);
      p.line(10,13,12,27,1,L[3]);
      // 锄刃随拖脚一起落下。全展开时末行是 y=95，静息时仍收在两格高度内。
      p.poly([[x-7,y-8],[x+4,y-6],[x+5,y+4],[x-11,y+4],[x-13,y]],I);
      p.line(x-10,y+2,x+3,y+2,1,L[3]);
      p.ball(12,12,4,K);p.R(11,11,2,2,I[3]);
    }
  };
  F.fitted.slope = {
    name:'一体斜铸甲',note:'整块楔形铸甲向外倾斜，厚边与后侧铸面连续相接。',
    draw(p) {
      const {I,L}=p;
      // 实心截面一次铸成，外廓只有一条斜向迎弹面。底面与背面直接贴合车体。
      p.poly([[3,3],[25,3],[47,41],[47,47],[3,47]],I);
      p.poly([[24,4],[46,41],[46,45],[42,45],[19,4]],Array(4).fill(I[1]));
      p.line(24,5,45,41,1,L[3]);
      p.R(4,44,38,2,I[1]);
      p.R(4,7,2,36,I[1]);
    },
    // 弹着点位于新斜面中段，火花与跳弹轨迹不落进装甲腹部。
    fx(p,s){deflect(p,s,36,24);}
  };
  F.fitted.buffer = {
    name:'铁路双缓冲',note:'两只钢制缓冲头压缩粗簧，再沿导杆复位。',
    draw(p,s) {
      const {I,L,K}=p, x=39-Math.round(hit(s)*8);
      // 单根钢端梁锁在车首，两套同规格的导杆与压簧共同承受正面撞击。
      p.box(3,3,8,43,I);
      for(const y of [13,34]) {
        p.box(9,y-5,5,11,I);
        coil(p,14,y-4,x-16,8,3);
        // 让直导杆贯穿簧圈，轮廓缩小时两端也不会像断开的弹簧。
        p.R(13,y-1,x-14,2,I[2]);
        p.R(13,y-1,x-14,1,I[3]);
        p.box(x-2,y-5,4,11,K);
        p.poly([[x+1,y-7],[x+7,y-5],[x+7,y+5],[x+1,y+7]],I);
        p.R(x+4,y-3,2,6,L[3]);
      }
    },fx(p,s){sparks(p,s,46-Math.round(hit(s)*8),13);}
  };
})();
