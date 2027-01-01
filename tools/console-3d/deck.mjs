// 车道直接读战场折点，所有长度在上传之前均为战场像素。立面和接触面共用端点。
import { Masonry } from './geometry.mjs';

const steel=0x34515d,coal=0x1b2e40,copper=0x956540,gold=0xc39a63;
const masonry=[0x5a5559,0x514b51,0x59535a,0x60585a,0x4d4a53];
const stone=[0xb0906e,0x947960,0xa48970,0xa1876b,0x997558];
const iron=[0x3b515a,0x3f575e,0x334953,0x41565b,0x40545c];
export const trackY=296,trackZ=-536;
// 方形钟楼每面从 768 加长到 1080。每两跨一盏灯，六跨恰好接回同一组踏板和吊轨支架。
export const clockBay=180,clockScale=2.6;
export const clockRun=6*clockBay,clockOrigin=124,clockExtent=96;
// 共用工作台可以缩小和旋转取景。保留前后三面完整跨度，沿整面移动这份网格，边缘始终在常规视口外。
export const clockReach=3*clockRun;

// 一个拱洞由两段直墩、连续券石和背墙组成。左右端高差取真实地势，拱肩随台阶一起落低。
function arch(wall,ter,x,pitch){
  const mid=x+pitch/2,r=pitch*.376,h=r*.82;
  const y=-Math.max(ter.at(x),ter.at(x+pitch))-h-43;
  const point=(angle,d)=>[mid+(r+d)*Math.cos(angle),y+(h+d)*Math.sin(angle)];
  for(let i=0;i<19;i++){
    const a=Math.PI*i/19,b=Math.PI*(i+1)/19;
    const p=point(a,0),q=point(b,0),u=point(a,14),v=point(b,14);
    wall.slab([p,q,v,u],-108,36,stone[i%5]);
    wall.slab([p,q,point(b,3),point(a,3)],35,39,0x554239);
    if(i===9)wall.slab([p,q,point(b,21),point(a,21)],32,40,0xc6a279);
    wall.slab([u,v,[v[0],-ter.at(v[0])-16],[u[0],-ter.at(u[0])-16]],-143,25,masonry[i%5]);
  }
  for(const side of [-1,1]){
    const edge=mid+side*pitch/2,post=mid+side*(r+14);
    // 双方相距最远时，西岸地势比东岸高十三格。桥墩一律下到同一河床，不能在镜头里截断。
    const base=-ter.shotBottom-(ter.bounds.right-ter.bounds.left)*9/16;
    wall.slab([[edge,base],[post,base],[post,-ter.at(post)-16],[edge,-ter.at(edge)-16]],-143,25,0x554f54);
    const l=side<0?edge:post;
    for(let j=0;j<23;j++){
      const top=y-j*27;
      wall.box(l,top-26,l+Math.abs(post-edge),top,-126,26,masonry[(j+(side+1))%5]);
      const e=mid+side*r;
      wall.box(Math.min(e,post),top-26,Math.max(e,post),top,-110,36,stone[j%5]);
    }
    wall.box(l,base,l+Math.abs(post-edge),y-620,-126,26,masonry[1]);
    wall.box(Math.min(mid+side*r,post),base,Math.max(mid+side*r,post),y-620,-110,36,stone[1]);
    wall.box(l-5,y-6,l+Math.abs(post-edge)+5,y+4,-124,39,0x99816a);
  }
}

// 悬空车道的前后两排桁架留空，斜撑与铆接竖梁各自在同一支座收脚。
function truss(wall,x,y,u,v){
  for(const z of [-122,26]){
    const back=z<0;
    wall.beam(x,y-119,u,v-119,11,z-7,z+2,back?coal:steel);
    wall.beam(x,y-122,u,v-122,3,z+1,z+3,back?steel:copper);
    wall.beam(x,y-19,(x+u)/2,(y+v)/2-115,8,z-2,z+6,steel);
    wall.beam((x+u)/2,(y+v)/2-115,u,v-19,8,z-2,z+6,steel);
    wall.box(x-6,y-128,x+6,y-16,z,z+9,coal);
    wall.box(x-4,y-118,x+3,y-18,z+9,z+11,steel);
    for(const dy of [25,116]){
      wall.box(x-8,y-dy-5,x+8,y-dy+5,z+10,z+12,steel);
      wall.box(x-2,y-dy-2,x+2,y-dy+2,z+12,z+14,copper);
    }
  }
}

// 每个灯座落在独立的踏面上，灯芯单独使用自发光材质。
function lamp(wall,light,x,y,z){
  wall.box(x-6,y,x+6,y+10,z,z+9,copper);
  wall.box(x-3,y,x+3,y+61,z,z+6,coal);
  wall.box(x-8,y+55,x+8,y+59,z-3,z+9,coal);
  light.box(x-6,y+59,x+6,y+75,z-3,z+9,0xffd193);
  for(const i of [-7,6])wall.box(x+i-1,y+58,x+i+1,y+76,z+8,z+11,coal);
  wall.slab([[x-11,y+75],[x+11,y+75],[x+1,y+84],[x-1,y+84]],z-7,z+13,coal);
  wall.box(x-1,y+80,x+1,y+89,z,z+5,gold);
}

export function makeDeck(camera,ter,depth){
  const tower=ter.id==='tower',sea=ter.id==='channel',clock=ter.id==='clock';
  const left=clock?-clockReach:Math.floor((ter.bounds.left-1400)/360)*360,end=clock?clockReach:ter.bounds.right+1560;
  // 扩宽钟楼后侧的检修道，栏杆、灯柱和地板后缘一起退远。保留前沿和双车原有的承重点。
  const wall=new Masonry(),light=new Masonry(),rear=-depth*2*(clock?1.34:1);
  const slope=Math.sin(camera.view.pitch*Math.PI/180);
  const railY=z=>-trackY+trackZ*slope+z*(.5-slope);
  const bay=clock?clockBay:144;
  // 钟楼全程平地，场地首末点不另外打断同一组循环踏板。
  const steps=new Set(clock?[]:ter.points.map(q=>q.x));
  const part=tower?60:bay/2;
  for(let x=left;x<=end;x+=part)steps.add(x);
  const xs=[...steps].sort((a,b)=>a-b);
  for(let i=1;i<xs.length;i++){
    const x=xs[i-1],u=xs[i],y=-ter.at(x),v=-ter.at(u);
    const band=(a,b,z,w,c)=>wall.slab([[x,y+a],[u,v+a],[u,v+b],[x,y+b]],z,w,c);
    const tile=(tower?stone:iron)[i%(clock?4:5)];
    band(-24,0,rear,28,tile);
    band(-25,-7,25,30,tower?masonry[i%5]:coal);
    band(-5,-2,26,32,tower?0xe1c291:copper);
    band(-22,-19,30,32,tower?0x71605b:steel);
    // 板缝直接画在踏面上。海底上层轨床与支线共享投影角，下层通过斜接板连到洼底。
    if(sea){
      const z=-342;
      const bed=(l,r,h)=>[[l,railY(z)-h,z],[r,railY(z)-h,z],[r,railY(trackZ)-h,trackZ],[l,railY(trackZ)-h,trackZ]];
      wall.solid(bed(x,u,0),bed(x,u,5),steel);
      wall.face([x,y,rear],[u,v,rear],[u,railY(z),z],[x,railY(z),z],tile);
    }
    if(!tower&&u-x>=28){
      wall.box(x+5,y-15,x+9,y-11,30,33,0x897359);
      wall.box(x+3,y-2,x+5,y+1,7,10,0x989884);
    }
  }
  if(tower){
    for(let x=left;x<end;x+=360){
      arch(wall,ter,x,360);
      const foot=x+100;
      lamp(wall,light,foot,-ter.at(foot),rear);
    }
  }else for(let x=left;x<end;x+=bay){
    const y=-ter.at(x),v=-ter.at(x+bay);
    truss(wall,x,y,x+bay,v);
    if(!sea){
      for(const h of [17,38])wall.box(x,y+h,x+bay,y+h+3,rear,rear+4,h===17?coal:copper);
      wall.box(x-2,y,x+2,y+40,rear,rear+4,coal);
      if((x-left)%(bay*2)===0)lamp(wall,light,x,y,rear);
    }
  }
  // 石砌面和铆接面分别以桥体局部坐标着色，避免砖缝或板边随相机移动。
  const deck=[wall.upload(camera,tower?17:18)];
  deck[0].joints=[left,part];
  if(light.indices.length)deck.push(light.upload(camera,1));
  return deck;
}
