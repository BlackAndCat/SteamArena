// 与 Blender 相同的右手坐标，Y 向上，Z 朝观察者。变换用列主序，先作用最右侧矩阵。
const {cos,sin,hypot}=Math;
export const move=(x=0,y=0,z=0)=>[1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1];
export const size=(x,y=x,z=x)=>[x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1];
export const yaw=a=>[cos(a),0,-sin(a),0,0,1,0,0,sin(a),0,cos(a),0,0,0,0,1];
export const spin=a=>[cos(a),sin(a),0,0,-sin(a),cos(a),0,0,0,0,1,0,0,0,0,1];

export function compose(...matrices){
  return matrices.reduce((a,b)=>{
    const m=new Float32Array(16);
    for(let i=0;i<16;i+=4)for(let j=0;j<4;j++)
      m[i+j]=a[j]*b[i]+a[j+4]*b[i+1]+a[j+8]*b[i+2]+a[j+12]*b[i+3];
    return m;
  });
}

// 车道、券石和闭合圈梁在进场时一次生成。一次提交整段，运动中不逐砖建缓冲。
const pigments=new Map();
function pigment(hex){
  if(!pigments.has(hex))pigments.set(hex,[16,8,0].map(k=>{
    const c=(hex>>k&255)/255;
    return c<=.04045?c/12.92:((c+.055)/1.055)**2.4;
  }));
  return pigments.get(hex);
}
function normal(a,b,c){
  const u=b[0]-a[0],v=b[1]-a[1],w=b[2]-a[2],x=c[0]-a[0],y=c[1]-a[1],z=c[2]-a[2];
  const p=v*z-w*y,q=w*x-u*z,r=u*y-v*x,h=hypot(p,q,r);
  return h?[p/h,q/h,r/h]:null;
}

export class Masonry {
  points=[];
  indices=[];
  face(a,b,c,d,color){
    const n=normal(a,b,c);
    if(!n)return;
    const col=pigment(color),base=this.points.length/9;
    for(const v of [a,b,c,d])this.points.push(...v,...n,...col);
    this.indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  // 两道同序四边形围成实心构件。用于坡道、拱腹、径向楔块和弧形屋架。
  solid(a,b,color){
    this.face(...a,color);this.face(...b,color);
    for(let i=0;i<4;i++){
      const j=(i+1)%4;
      this.face(a[i],a[j],b[j],b[i],color);
    }
  }
  // 四个断面点沿深度挤出，两侧和背面都能从工作台的自由镜头检查。
  slab(outline,z0,z1,color){
    const cap=z=>outline.map(([x,y])=>[x,y,z]);
    this.solid(cap(z0),cap(z1),color);
  }
  box(l,b,r,t,z0,z1,color){
    this.slab([[l,b],[r,b],[r,t],[l,t]],z0,z1,color);
  }
  beam(x,y,u,v,w,z0,z1,color){
    const k=w*.5/hypot(u-x,v-y),dx=(v-y)*k,dy=(x-u)*k;
    this.slab([[x-dx,y-dy],[u-dx,v-dy],[u+dx,v+dy],[x+dx,y+dy]],z0,z1,color);
  }
  // 与模型共用位置、法线、面色三个顶点槽。几何的寿命由持有它的相机管理。
  upload(camera,material=0,layer=2,section='deck'){
    const g=camera.gl,vao=g.createVertexArray(),buffer=g.createBuffer(),elements=g.createBuffer();
    g.bindVertexArray(vao);
    g.bindBuffer(g.ARRAY_BUFFER,buffer);
    g.bufferData(g.ARRAY_BUFFER,new Float32Array(this.points),g.STATIC_DRAW);
    for(let i=0;i<3;i++){
      g.enableVertexAttribArray(i);
      g.vertexAttribPointer(i,3,g.FLOAT,false,36,i*12);
    }
    g.bindBuffer(g.ELEMENT_ARRAY_BUFFER,elements);
    g.bufferData(g.ELEMENT_ARRAY_BUFFER,new Uint32Array(this.indices),g.STATIC_DRAW);
    g.bindVertexArray(null);
    camera.routeRelease.push(()=>{g.deleteVertexArray(vao);g.deleteBuffer(buffer);g.deleteBuffer(elements);});
    return {origin:[0,0,0],vao,material,layer,section,indices:{type:g.UNSIGNED_INT,offset:0,count:this.indices.length}};
  }
}
