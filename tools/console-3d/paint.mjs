// 白桦集市镜头的屏幕空间取样移植到 WebGL2。原版的四向断层、棱面受光及双半径扩散
// 在同一条通路中完成。三种像素出片改变的是取样方法、墨线和色阶，切换时不替换几何。
const base = `#version 300 es
precision highp float;
precision highp int;
`;
export const vertex = base + `
layout(location=0) in vec3 pos;
layout(location=1) in vec3 norm;
layout(location=2) in vec4 pigment;
uniform mat4 projection;
uniform vec3 origin;
uniform mat4 model;
uniform vec2 motion;
uniform int cut;
out vec3 local;
out float edge;
out vec3 world;
out vec3 n;
out vec3 color;
void main(){
  vec3 p=pos;
  float t=motion.y;
  // 运动沿各自的局部骨架传播。鲸尾上下拍水，鱼群前后错拍，水草根部钉在岩床。
  if(motion.x==1.){
    float k=smoothstep(-1.4,4.5,p.x);
    p.y+=k*(.64*sin(t*1.54-p.x*.52)-.2)+.08*sin(t*1.54);
    p.z+=.24*k*sin(t*.77-p.x*.35);
    p.y+=min(p.y+.5,0.)*.24*sin(t*1.54+.5);
  }else if(motion.x==2.){
    p.y+=.18*sin(t*1.9+p.x*1.4)+.15*sin(t*.83+p.z*2.);
    p.z+=.27*sin(t*2.4+p.x*2.2);
  }else if(motion.x==3.){
    p.x+=.09*max(0.,p.y)*sin(t*1.16+p.x*.35+p.y*.62);
  }else if(motion.x==4.){
    p.y+=abs(p.x)*.9*sin(t*6.);
  }else if(motion.x==5.){
    // 同一串的气泡和高光整体循环。逐顶点取余会把越过水面的气泡拉成贯穿窗口的亮线。
    p.y+=mod(t*.57+origin.x+origin.z*.63+8.,21.)-5.;
    p.x+=.084*sin(t*.86+p.y);
  }
  world=(model*vec4(p+origin,1.)).xyz;
  local=p;
  // 主跨在相邻支座中点交接。取原铜盘时只裁掉长摆杆，环廊则从镜头近侧剖开。
  edge=cut==1?p.x+origin.x:cut==2?dot(p.xy,vec2(-.13836,-.98295)):cut==3?world.z+14.:world.y;
  n=mat3(model)*norm;
  color=pigment.rgb;
  gl_Position=projection*vec4(world,1.);
}`;
const section=`
uniform int cut;
in float edge;
void trim(){
  if((cut==1&&abs(edge)>11.6)||(cut==2&&edge<11.)||(cut==3&&edge>-.4)||(cut==4&&edge>7.6))discard;
}`;
export const shadow = base + section + 'void main(){trim();}';
export const quad = base + `
out vec2 uv;
void main(){
  vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(p*2.-1.,0.,1.);uv=p;
}`;
const common=`
uniform int room, style;
uniform bool studio;
uniform float elapsed;
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
float hash(vec2 v){
  vec3 p=fract(v.xyx*vec3(.1031,.103,.0973)); p+=dot(p,p.yzx+31.32);
  return fract((p.x+p.y)*p.z);
}
float shafts(vec2 p){
  float u=p.x-.305*p.y+.026*sin(.56*elapsed+p.y*2.);
  float q=sin(u*21.+sin(u*7.))*.5+.5;
  float r=sin(u*51.+sin(u*26.)+.36)*.5+.5;
  float fine=pow(max(0.,cos(u*214.+sin(77.*u)*1.2)),5.);
  float glow=exp(-8.*(u-.28)*(u-.28));
  return (.21*q*q+.34*r*r*pow(q,.65)+fine*.17*q+.13)*glow*pow(max(1.-p.y,0.),1.3);
}
`;
// 观察模型时换到同一间中性摄影棚。全景不再依赖朝向某个固定机位的远方挡板。
export const sky = base+common+`
in vec2 uv;
layout(location=0) out vec4 albedo;
layout(location=1) out vec4 normal;
// 塔楼背后的低云有平底和朝左上方受光的云头。各自成团，断开塔顶两侧的天际线。
float cloud(vec2 p,vec2 at,vec2 scale){
  vec2 v=(p-at)/scale;
  float r=length((v-vec2(-.44,-.15))*vec2(2.2,2.5));
  r=min(r,length((v-vec2(-.11,-.33))*vec2(2.8,1.62)));
  r=min(r,length((v-vec2(.23,-.22))*vec2(3.,2.25)));
  r=min(r,length((v-vec2(.56,-.06))*vec2(2.4,3.4)));
  return max(r-1.,v.y+.035*sin(v.x*6.));
}
void main(){
  vec2 p=vec2(uv.x,1.-uv.y);
  vec3 c;
  if(studio||style==0){
    float lamp=exp(-3.*dot(p-vec2(.48,.4),p-vec2(.48,.4)));
    c=mix(vec3(.077,.095,.118),vec3(.25,.29,.31),lamp);
    c+=.02*(.5-p.y);
  }else if(room==0){
    c=mix(vec3(.064,.222,.292),vec3(.157,.531,.601),1.-smoothstep(.08,.79,p.y));
    c=mix(c,vec3(.47,.812,.747),1.-smoothstep(-.01,.33,p.y));
    c+=vec3(.46,.56,.39)*shafts(p);
    float a=sin(73.*p.x+2.*sin(184.*p.y+elapsed*.7))+sin(153.*p.y+2.5*cos(41.*p.x+elapsed*.6));
    c+=vec3(.31,.28,.21)*pow(max(0.,1.-abs(a)*1.65),1.8)*(1.-smoothstep(0.,.126,p.y));
  }else if(room==1){
    c=mix(vec3(.54,.648,.706),vec3(.982,.833,.656),smoothstep(0.,.71,p.y));
    p.x+=.038*sin(elapsed*.069);
    float d=min(cloud(p,vec2(.04,.215),vec2(.19,.122)),cloud(p,vec2(.66,.195),vec2(.158,.078)));
    d=min(d,cloud(p,vec2(.98,.113),vec2(.114,.072)));
    d=min(d,cloud(p,vec2(.51,.072),vec2(.077,.029)));
    vec3 pearl=mix(vec3(.96,.859,.731),vec3(.815,.767,.764),smoothstep(.07,.26,p.y));
    c=mix(c,pearl,.77*step(d,0.));
    c+=vec3(.074,.043,.02)*pow(1.-p.x,3.);
  }else c=mix(vec3(.22,.17,.217),vec3(.452,.32,.285),p.y);
  albedo=vec4(c,1.);
  normal=vec4(.5,.5,1.,studio?0.:.2);
}`;
export const material = base+common+section+`
in vec3 world,n,color,local;
uniform mat4 lightProjection;
uniform vec3 light, eye;
uniform highp sampler2DShadow atlas;
uniform int kind, layer;
uniform bool paper;
uniform vec2 size;
uniform vec4 coatTint,coatEnd;
layout(location=0) out vec4 albedo;
layout(location=1) out vec4 normal;
// 对球面上的真实位置求正式四色阶。边界只服从最后的像素网格，避开低模三角形的折线。
vec3 coal(){
  vec3 p=normalize(local*vec3(1.,-1./coatEnd.a,1.));
  float radius=length(p.xy),lit=-dot(p.xy,vec2(.55,.83));
  float d=lit*radius;
  float s=d>.5?.46:d>.18?.30:d>-.45?.16:.02;
  float band=floor(clamp((p.y+.2)/1.1,0.,1.)*3.+.5)/3.;
  vec3 hue=mix(coatTint.rgb,coatEnd.rgb,band);
  if((radius>.86&&lit>.4)||(p.z>0.&&length((p.xy+vec2(.42,.5))/vec2(.13,.11))<1.))return coatTint.rgb;
  return mix(vec3(13.,14.,19.)/255.,hue,s*coatTint.a);
}
float sunlight(vec3 face){
  vec3 sun=(lightProjection*vec4(world,1.)).xyz*.5+.5;
  vec2 unit=1./vec2(textureSize(atlas,0));
  float bias=.000029+.000056*(1.-max(dot(face,light),0.));
  sun.z-=bias;
  float v=0.;
  for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)
    v+=texture(atlas,vec3(sun.xy+vec2(x,y)*unit*.85,sun.z));
  return v/9.;
}
void main(){
  trim();
  vec3 face=normalize(n);
  if(dot(face,eye)<0.)face=-face;
  vec3 paint=mix(12.92*color,1.055*pow(max(color,vec3(0.)),vec3(1./2.4))-.055,step(.0031308,color));
  float up=max(0.,face.y), shade=sunlight(face);
  float lean=max(dot(face,light),0.);
  float natural=lean*(.22+.78*shade);
  float sky=clamp(.55+.4*face.y-.12*face.x,0.,1.);
  float gleam=pow(max(0.,dot(face,normalize(eye+light))),18.)*shade;
  float facing=pow(1.-abs(dot(face,eye)),3.);
  vec3 fill=mix(vec3(.395,.368,.394),vec3(.667,.723,.77),sky);
  vec3 key=vec3(1.,.917,.77);
  bool car=layer==3;
  bool bulb=kind==1||kind==10;
  vec3 c;
  float alpha=1.;
  if(style==0){
    c=vec3(.901,.886,.84)*(.38+.25*sky+.48*natural)+.029*gleam;
    c+=vec3(-.025,.006,.038)*(1.-natural);
  }else{
    c=paint*(fill+key*natural*.71)+vec3(.078,.061,.032)*gleam;
    if(car){
      // 原精灵大色块为木、铁与青绿水面。铜黄只落在小面积外露件，禁用整车泛金和塑料高光。
      c=paint*(mix(vec3(.664,.657,.684),vec3(.841,.871,.9),sky)+key*natural*.47);
      c+=vec3(.028,.022,.016)*gleam;
      // 原画保留材料本色和手绘亮沿。正反两侧补漫反射，凹槽和厚度面依然取真实阴影。
      if(style==2){
        float flank=smoothstep(.45,.95,abs(face.z));
        c=mix(c,paint*(.843+.165*flank+.096*natural),.61);
        c+=vec3(.037,.032,.022)*flank*smoothstep(.57,.78,luma(paint));
      }
      // 煤球网格包含正式四色阶和体色亮沿。原画保留此组颜料，白眼与单色瞳孔始终不叠金属高光。
      if(kind==13)c=style==2?paint:paint*(.8+.17*sky+.21*natural);
      if(kind==14)c=paint;
      if(kind==15)c=style==2?paint*(.88+.12*step(.22,lean)):paint*(.64+.22*sky+.29*natural);
      if(kind==16)c=style==2?coal():coal()*(.8+.17*sky+.21*natural);
      if(paper)c=paint;
    }else if(!studio){
      float depth=-world.z;
      vec2 p=vec2(gl_FragCoord.x/size.x,1.-gl_FragCoord.y/size.y);
      if(room==0){
        float fade=.77*smoothstep(1.,28.,depth);
        vec3 sea=mix(vec3(.062,.236,.302),vec3(.174,.555,.57),smoothstep(-4.,8.,world.y+depth*.085));
        if(kind==3){c*=.687;fade=.24+.475*smoothstep(6.,25.,depth);}
        if(kind==2||kind==4){
          vec2 v=world.xz*2.35+world.y*.86+vec2(.19,.27)*elapsed;
          float a=sin(3.7*v.y+cos(v.x*2.2)*1.8)+sin(4.*v.x+sin(v.y*2.5)*1.18);
          c+=vec3(.05,.126,.109)*step(abs(a),.19)*up;
        }
        c=mix(c,sea,fade);
        c+=vec3(.27,.47,.39)*shafts(p)*smoothstep(0.,8.,depth);
      }else{
        float fog=room==1?.51*smoothstep(3.5,18.2,depth):.23*smoothstep(2.,18.,depth);
        vec3 haze=room==1?vec3(.708,.7,.721):vec3(.437,.378,.428);
        c=mix(c,haze,fog);
        c+=vec3(.05,.024,.012)*sin(world.x*.483+world.z*.13)*up;
      }
      if(kind==17||kind==18){
        // 桥身用战场像素计算砌缝，石阶鼻口和拱券保留各自的整块斜面。
        if(kind==17&&abs(face.z)>.9&&local.z>22.&&local.z<27.){
          vec2 bond=local.xy+vec2(mod(floor(local.y/23.),2.)*33.,0.);
          vec2 gap=mod(bond,vec2(66.,23.));
          c*=.93+.18*hash(floor(bond/vec2(66.,23.)));
          c*=.73+.27*step(1.42,min(gap.x,gap.y));
          c+=vec3(.056,.044,.029)*step(21.8,gap.y);
        }else if(up>.81){
          vec2 q=local.xz;
          float a=sin(q.x*.025+q.y*.013+.83*sin(q.x*.021));
          c*=.91+.17*max(0.,a)+.036*(hash(floor(q*.45))-.5);
          if(kind==17&&q.y<0.){
            float row=mod(q.y+5.,69.);
            c*=.78+.22*step(2.,row);
            c+=vec3(.096,.085,.057)*step(66.5,row);
          }else if(kind==18&&q.y<0.){
            float rail=mod(q.y+6.,128.);
            c*=.68+.32*step(4.,rail);
            c+=vec3(.093,.095,.092)*step(124.,rail);
            if(room==0)c*=vec3(.79,1.07,1.13);
          }
        }
      }else if(kind==5||kind==6){
        float band=pow(max(0.,sin(world.x*1.37+.29*world.z+sin(world.x*.71)*.83)),3.);
        c*=.88+(.21*band+.013*(hash(floor(world.xz*17.))-.5))*up;
        if(room==0)c*=mix(vec3(1.),vec3(.78,1.05,1.1),up);
      }
      if(kind==7)c*=vec3(1.045,.966,.88);
      if(layer==1){
        vec3 mist=room==0?vec3(.134,.37,.416):(room==1?vec3(.616,.58,.6):vec3(.371,.314,.349));
        c=mix(mix(c,vec3(luma(c)),.093),mist,.19+.107*smoothstep(.2,.82,p.y));
      }
    }
    if(bulb)c=paint*(kind==1?1.46:1.08)+vec3(.055,.016,.004);
    if(room==2 && !studio && layer==1){
      // 背光的钟盘隔着烟尘，减弱玻璃透光和黑刻度的反差，铜摆仍留在雾前。
      float low=1.-gl_FragCoord.y/size.y;
      if(bulb)c=paint*vec3(1.067,.948,.89)+vec3(.064,.045,.046);
      c=mix(c,vec3(.475,.331,.36),.24+.19*low);
    }
    if(kind==11)c=paint*.69;
  }
  if(kind==12){
    alpha=style==0?.12:(studio?.181:.049)+facing*.244;
    if(style!=0)c=vec3(.51,.861,.872)+gleam*.45;
  }
  albedo=vec4(c,alpha);
  normal=vec4(face*.5+.5,(paper && style!=0)?.8:kind>=13&&kind<=16?1.:float(layer)*.2);
}`;

// 三条出片法共享最近邻网格、真深度和法线。纸片作为原画标尺，总是保留画笔输出的颜色。
// 远层、中层及近层同一比例缩放。先查可见性再取网格中心，细杆不会突然取错背景。
export const print = base+common+`
uniform highp sampler2D surface, zbuffer, exposure;
uniform highp sampler3D palette;
uniform float scale,pitch;
uniform vec2 grid;
uniform int channel;
in vec2 uv;
out vec4 pixel;
uniform vec2 size;
const vec2 dir[4]=vec2[4](vec2(-1.,0.),vec2(0.,-1.),vec2(1.,0.),vec2(0.,1.));
const float bayer[16]=float[16](0.,8.,2.,10.,12.,4.,14.,6.,3.,11.,1.,9.,15.,7.,13.,5.);
float depth(vec2 p){return texture(zbuffer,p).r*256.;}
vec3 grab(vec2 p){return texture(exposure,p).rgb;}
void main(){
  // 手动精度先统一可见性、轮廓和底色的采样位置。极低分辨率下也不能漏出高清边线。
  bool manual=grid.y>0.;
  vec2 pos=manual?(floor(uv*grid)+.5)/grid:uv;
  vec4 id=texture(surface,pos);
  int part=int(round(5.*id.a));
  bool vehicle=part>2;
  if(channel==1 && !vehicle){pixel=vec4(0.);return;}
  vec3 trueColor=grab(pos);
  if(part==4 || part==0){pixel=vec4(trueColor,1.);return;}
  // 原色与陶土先看材料，不加出片色阶。接缝按实际遮挡做小半径环境阴影。
  if(style<2){
    float ao=0.,z=depth(pos);
    for(int i=0;i<4;i++){
      vec2 delta=dir[i]*pitch/size;
      float d=z-depth(pos+delta*3.);
      ao+=smoothstep(.002,.024,d)*(1.-smoothstep(.06,.42,d));
      d=z-depth(pos+delta*8.);
      ao+=.6*smoothstep(.007,.055,d)*(1.-smoothstep(.10,.62,d));
    }
    pixel=vec4(trueColor*(1.-.058*ao),1.);return;
  }
  float unit=max(1.,floor(scale+.41));
  float level=part==1?4.:(part==2?2.:1.);
  if(studio)level=1.;
  else if(!vehicle)unit=max(unit,pitch);
  float stepPx=max(1.,floor(unit*level*(style==4?1.47:1.)+.5));
  vec2 idx=floor(gl_FragCoord.xy/stepPx);
  vec2 p=(floor((idx+.5)*stepPx)+.5)/size;
  vec2 increment=stepPx/size;
  if(manual){
    // 轮廓按尺上的整格取样，远景内部仍用粗网格，最粗时各层都保留至少 16 行。
    vec2 cells=max(vec2(28.,16.),round(grid/level));
    idx=floor(pos*cells);
    increment=1./cells;
    p=(idx+.5)*increment;
  }
  vec4 surf=texture(surface,p);
  if(abs(surf.a-id.a)>.095){surf=id;p=pos;}
  vec3 baseColor=grab(p);
  vec3 N=surf.xyz*2.-1.;
  float z=depth(p);
  float edge=0.,ridge=0.,facet=0.,crevice=0.,outline=0.;
  float bias=vehicle?.019:.097;
  for(int i=0;i<4;i++){
    vec2 q=p+dir[i]*increment;
    vec4 other=texture(surface,q);
    vec3 M=other.rgb*2.-1.;
    float dz=depth(q)-z;
    if(other.a<.95&&dz>0.)outline=1.;
    edge=max(edge,smoothstep(bias,bias*3.15,dz));
    float crease=smoothstep(.16,.72,1.-dot(N,M));
    float joined=1.-smoothstep(.056,.165,abs(dz));
    ridge=max(ridge,crease*joined*max(N.y-M.y,0.));
    facet=max(facet,crease*joined*max(M.y-N.y,0.));
    crevice+=smoothstep(.015,.09,-dz)*(1.-smoothstep(.19,.63,-dz));
  }
  bool far=part==1;
  vec3 c=baseColor;
  if(style==3){
    // 村庄镜头。断层只向前收一格，暖色的光晕由两圈邻近亮斑构成。
    c+=(c+vec3(.07,.04,.02))*(far?.095:.20)*min(ridge,1.);
    c*=1.-(far?.115:.307)*edge*vec3(.86,1.,.96);
    vec3 bloom=vec3(0.);
    for(int i=0;i<12;i++){
      float a=float(i)*2.39996;
      vec3 s=grab(p+vec2(cos(a),sin(a))*increment*(.85+.53*float(i)));
      bloom+=s*s*s*s;
    }
    c+=vec3(.054,.027,.049)*(1.-c)+bloom*.013*vec3(1.,.82,.55);
    if(!studio){
      float veil=pow(p.y,2.4)*(.32+.68*p.x);
      c+=vec3(1.,.74,.35)*.178*veil;
      c*=1.-.405*dot(p-.5,p-.5);
    }
    c=floor(c*38.+.5)/38.;
  }else{
    float d=(bayer[(int(idx.y)&3)*4+(int(idx.x)&3)]+.5)/16.-.5;
    c*=1.-edge*(far?.078:(style==2?(vehicle?.224:.323):.52))-.042*crevice-.103*facet;
    c+=vec3(.076,.055,.036)*ridge;
    if(style==2){
      // 原画调色板法。量化到正式的冷铁、熟皮、黄铜色组，保留炉芯极少量橙红。
      vec3 ramp=texture(palette,clamp(c+d*(vehicle?.004:.018),0.,1.)).rgb;
      // 车手已按自己的皮肤、衣帽和眼睛色组分档；同一套网格、法线与深度描边不重映射成金属。
      c=part==5?baseColor*(1.-.07*edge):vehicle?ramp:floor(mix(c,ramp,far?.32:.61)*48.+.5)/48.;
      if(part==5&&scale>1.35*pitch&&outline>0.)c=vec3(7.,8.,12.)/255.;
    }else{
      // 版画法。按亮度刻分明暗，阴面有排线。法线改变排线斜向，光处留整块。
      float a=luma(c);
      float hatch=step(mod(idx.x+(N.x>0.?idx.y:-idx.y),4.),.55)*(1.-smoothstep(.18,.49,a));
      float stepped=floor(clamp(a+d*.109-.07*hatch,0.,1.)*8.+.5)/8.;
      vec3 ink=mix(vec3(.071,.08,.118),vec3(.99,.845,.62),stepped);
      c=mix(ink,clamp(c+(stepped-a),0.,1.),.78);
      c=mix(c,texture(palette,clamp(c,0.,1.)).rgb,.44);
    }
  }
  pixel=vec4(c,1.);
}`;
