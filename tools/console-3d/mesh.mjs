// 只读 Blender 产出的 GLB。模型均以各自的真实转轴为原点，坐标按 glTF 约定为 Y 向上。
// 不重新三角化和猜测材质，纸片、旧车、铸件与精雕车按自己原有的网格切换。
import { Masonry } from './geometry.mjs';

export const fields = ['01_arcade','02_junction','03_bifurcation','04_tower','05_clock'];
// 试驾中没有装备的型号共用独立的零件库，不向已装车的场景重复塞入这批网格。
export const kitParts = ['quad','cockpit','cockpit_pair','plate','tank_s','tank_tall','copilot','armor',
  'cannon_m','cannon_s','cannon_heavy','cannon_giant','mg','side_cannon','pressure_tank','pressure_chamber',
  'radiator','condenser','rocket_rack','harpoon','flamer','steamjet','boss_core','boss_lens','boss_ram',
  'bucket','spike','piston','mortar_s','periscope','autoloader','rangefinder','gyroscope','mg_s','mg_heavy',
  'boiler_s','boiler_l','water_l','siege_cannon','scatter_gun','mine_layer','water_cannon','flywheel',
  'reverse_jet','smoke_stack','stabilizer','slope_armor','open_frame','buffer_armor'];
export const parts = ['cannon','mg2','mortar','water','boiler','helmet','armor_heavy','track',...kitParts];
const keys = ['Shell','Lamp','Rock','Marine','Kelp','Deck','Steel','Pendulum','Hull','Tread','Beacon','Contact','Window','Coal','Eye','Cloth'];
const models = ['Paper','Old','Relief','Car','Casing'];
const distant = new Set(['Stone','Plant','Coral','Whale','Ray','Bubble','Keep','City','Frame','Dial','Hands']);
const details = new Set(['Fish','Ravens','Ray','Whale','Bubble','Pendulum','Hands']);

// 由现有命名识别模块。轮轴、齿轮与炮身可分件查看，默认仍跟随完整组件。
function classify(node) {
  const name = node.name.replace(/\.\d+$/, '');
  const [group, role] = name.split('_'), variant = models.indexOf(group);
  if(group==='Figure'||group==='Drawing'){
    return {name,role,group,variant:group==='Drawing'?0:4,layer:3,car:true};
  }
  const car = variant >= 0, shadow = group === 'Foot' || group === 'Trace';
  const item = car ? name.slice(group.length + role.length + 2).replace(/_(Barrel|Cap)$/, '') : '';
  const part = role==='kit'?item.split('_Driver_')[0]:/^(Wheel|Track)/.test(item)?'track':parts.find(k=>item.startsWith(k));
  const layer = car || shadow ? 3 : distant.has(group) ? 1 : 2;
  // 开关按实物分组。小鱼和飞鸟保留中景采样密度，远方钟针仍服从钟面本身的网格。
  const section=group==='Cut'?'shell':details.has(group)?'detail':
    group==='Walk'||group==='Rail'||group==='Pier'?'deck':layer===1?'far':'mid';
  return { name, role, variant, part, car, shadow, group, layer, section, item };
}

// 建模文件由项目本地提供，打包 gzip 降低磁盘和首次取景的开销。模型切换时释放已淘汰的缓冲。
export async function openMesh(gl, index, signal, include) {
  const fileName=index==='cast'||index==='kit'?index:fields[index];
  const response = await fetch(new URL('./models/' + fileName + '.glb.gz', import.meta.url), { signal });
  if (!response.ok) throw Error(response.status + ' ' + response.url);
  const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
  const data = await new Response(stream).arrayBuffer();
  signal.throwIfAborted();
  const header = new DataView(data), size = header.getUint32(12, true);
  const file = JSON.parse(new TextDecoder().decode(new Uint8Array(data,20,size)));
  const start = 28 + size, groups = [];
  // 试驾只装本场景会出现的构件。索引和顶点分开压紧，共用同一视图的部件只交给显卡一次。
  const nodes=file.nodes.filter(node=>node.mesh!=null&&(!include||include(classify(node))));
  const used=new Set(),blocks=new Map();
  for(const node of nodes)for(const p of file.meshes[node.mesh].primitives){
    for(const k of [p.indices,...Object.values(p.attributes)])used.add(file.accessors[k].bufferView);
  }
  function upload(target){
    const buffer=gl.createBuffer();
    gl.bindBuffer(target,buffer);
    let cursor=0;
    for(const k of used){
      const v=file.bufferViews[k];
      if(v.target!==target)continue;
      blocks.set(k,cursor);
      cursor+=Math.ceil(v.byteLength/4)*4;
    }
    gl.bufferData(target,cursor,gl.STATIC_DRAW);
    for(const k of used){
      const v=file.bufferViews[k];
      if(v.target===target)gl.bufferSubData(target,blocks.get(k),new Uint8Array(data,start+(v.byteOffset||0),v.byteLength));
    }
    return buffer;
  }
  gl.bindVertexArray(null);
  const gpu=upload(gl.ARRAY_BUFFER),elements=upload(gl.ELEMENT_ARRAY_BUFFER);
  function span(accessor) {
    const a=file.accessors[accessor], v=file.bufferViews[a.bufferView];
    return {type:a.componentType, count:a.count, offset:(a.byteOffset||0)+blocks.get(a.bufferView),
      stride:v.byteStride||0, min:a.min, max:a.max, normalized:!!a.normalized};
  }
  for (const node of nodes) {
    const id=classify(node), origin=node.translation || [0,0,0];
    for (const p of file.meshes[node.mesh].primitives) {
      const vao=gl.createVertexArray();
      gl.bindVertexArray(vao);
      for (const [slot,key,n] of [[0,'POSITION',3],[1,'NORMAL',3],[2,'COLOR_0',4]]) {
        const a=span(p.attributes[key]);
        gl.enableVertexAttribArray(slot);
        gl.vertexAttribPointer(slot,n,a.type,a.normalized,a.stride,a.offset);
      }
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,elements);
      const v=span(p.attributes.POSITION), material=keys.indexOf(file.materials[p.material].name);
      if (material < 0 || node.rotation || node.scale || node.matrix) throw Error(node.name);
      groups.push({...id, origin, vao, material, indices:span(p.indices),
        lo:v.min.map((a,i)=>a+origin[i]),hi:v.max.map((a,i)=>a+origin[i])});
    }
  }
  gl.bindVertexArray(null);
  // 三种火器的远舷在 Blender 原稿里按炮管挖了检修口。沿用二维 hull 的冷铁底色，
  // 在原背板的 26.22–27.41 格深度包一整张铁皮，收在上下横梁和两侧压条以内。
  // 同一景的四座炮位共用一份几何，跟随原钢框的转轴、图层和机位，切换行进时仍保留。
  const shields=groups.filter(o=>o.group==='Casing'&&['cannon','mg2','mortar'].includes(o.part));
  const release=[];
  let plates=[];
  if(shields.length){
    const {lo,hi}=shields[0];
    const x=(hi[0]-lo[0])/2,y=(hi[1]-lo[1])/2,u=x/23.95;
    const sheet=new Masonry();
    sheet.box(u-x,u-y,x-u,y-u,-27.48*u,-26.15*u,0x2e3647);
    const {vao,indices}=sheet.upload({gl,routeRelease:release});
    plates=shields.map(o=>({...o,vao,indices}));
  }
  return {groups:groups.concat(plates),dispose(){
    for(const fn of release)fn();
    for(const p of groups)gl.deleteVertexArray(p.vao);
    gl.deleteBuffer(gpu);gl.deleteBuffer(elements);
  }};
}

export function choose(groups, state, model) {
  return groups.filter(g=>{
    if(state.scope==='driver')return g.role===state.driver && g.variant===(model===0?0:4);
    if(g.car) {
      // 钢框与精雕共用同一套内部机件和转轴。轨道本身不加壳。
      if(g.variant!==model && !(model===4 && g.variant===3))return false;
      if(g.role==='kit')return state.scope==='part'&&g.part===state.part;
      if(state.scope==='scene')return true;
      if(state.scope==='car')return state.role==='both'||g.role===state.role;
      const target=state.part==='helmet'?state.seat||'player':state.part==='mortar'||state.part==='armor_heavy'?'wingman':'player';
      if(g.part!==state.part || g.role!==target)return false;
      // 同类重复件只取一件。锅炉取顶格，双联取朝右的上层。
      if(g.part==='mg2')return g.item==='mg26_11';
      if(g.part==='boiler')return g.item==='boiler6_9';
      return true;
    }
    if(state.scope!=='scene')return false;
    if(g.shadow)return state.deck && model>=0 && (model===1 ? g.group==='Trace' : g.group==='Foot');
    if(!state.glass && g.material===12)return false;
    return state[g.section];
  });
}

export function bounds(groups) {
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for (const g of groups)for(let i=0;i<3;i++){
    lo[i]=Math.min(lo[i],g.lo[i]);hi[i]=Math.max(hi[i],g.hi[i]);
  }
  return {center:lo.map((v,i)=>(v+hi[i])*.5), size:lo.map((v,i)=>hi[i]-v)};
}

export function basis(yaw, pitch) {
  const a=yaw*Math.PI/180,b=pitch*Math.PI/180, x=Math.cos(a),z=Math.sin(a),c=Math.cos(b),s=Math.sin(b);
  return [[x,0,-z],[-z*s,c,-x*s],[z*c,s,x*c]];
}
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
// 转动完整场景时只投影 Blender 提取的凸包。手动平移相对于当前取景中心，分层和换车均不改构图。
export function overview(points,axes,origin,pivot){
  const center=pivot.slice();
  let span=0;
  for(let k=0;k<2;k++){
    let lo=Infinity,hi=-Infinity;
    for(const v of points){
      const q=dot(v,axes[k]);lo=Math.min(lo,q);hi=Math.max(hi,q);
    }
    const shift=(lo+hi)/2-dot(axes[k],origin);
    for(let j=0;j<3;j++)center[j]+=axes[k][j]*shift;
    span=Math.max(span,(hi-lo)*(k?1:9/16));
  }
  return {center,span:span*1.11};
}
// 所有观察方式均用同一正交投影。焦点可平移，旋转时绝不改变零件相对位置。
export function matrix(center, axes, span, aspect=16/9) {
  const result=new Float32Array(16);
  for(let i=0;i<3;i++){
    const k=[2/span/aspect,2/span,-1/128][i];
    for(let j=0;j<3;j++)result[j*4+i]=axes[i][j]*k;
    result[12+i]=-dot(axes[i],center)*k;
  }
  result[15]=1;
  return result;
}
export function fit(size, axes, aspect=16/9) {
  const width=dot(axes[0].map(Math.abs),size), height=dot(axes[1].map(Math.abs),size);
  return Math.max(height,width/aspect)*1.1;
}
