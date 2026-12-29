// 12 月 29 日主仓战斗画布。归档只保存合并前留下的十二份校样，试驾统一先选本机主仓。
const EXHIBIT = {
  sources: {
    a:   { label: '地形 A · 场地与镜头', port: 5275, folder: 'SteamArena-terrain-20261227-1544' },
    b:   { label: '地形 B · 通行与机关', port: 5287, folder: 'SteamArena-stairs-20261228-1837' },
    art: { label: '审美 · 材质与动态', port: 5288, folder: 'SteamArena-terrain-art-20261228-1840' },
    d:   { label: '破坏 · 承重与伤害', port: 5198, folder: 'SteamArena-TerrainDamage-20261228-0914' },
    main: { label: '主仓 · 当前游戏', port: 0 },
  },
  scenes: [
    {
      id: 'channel', title: '海底隧道', status: '地标', sound: '《深蓝穹廊》 · 深海水压',
      archive: { sources: ['a', 'b', 'art', 'd'], caption: '地形 B 留存的合测回放 · 1 倍速 · 10.2 秒' },
      replay: '破窗喷水、警灯与落闸 · 主仓定点实录 · 约 8 秒，无声',
      done: '承压管延至 92 格，外壳收直。常规镜头下管体占画高约九成，圆窗可打破，漏水会触发隔舱闸。',
      proof: '原来零发的火箭车在 40 局中全部开火并伤敌，合计 410 次齐射。',
      open: '两组火箭车仍然全败。33 号在平地也输了 20 局，需换更多对手再判断地形影响。',
    },
    {
      id: 'parade', title: '皇家大理石广场', status: '扩展', sound: '《石阶飞泉》 · 庭院风声',
      done: '白石地板在双狮喷泉前。两层错缝石阶加深到 116 像素，近处加了花槽，留住原有的灯柱和栏杆。',
      proof: '两组新栏座能挡低射，击碎后射线通过。两种底盘都能驶回。',
      open: '昨夜的十二张校样漏了这张。请在这里看白石铺地，旧厂院未换地面。',
    },
    {
      id: 'pithead', title: '深渊矿井', status: '地标', sound: '《井灯渐远》 · 矿井回声',
      archive: { sources: ['d', 'a'], caption: '炮击打穿冷壳后露出热渣 · 破坏版静帧', still: true },
      replay: '货台托起车辆再落回原位 · 主仓定点实录 · 约 8 秒，无声',
      done: '两段长缓坡接四格平台，最陡处约 13°，原来约 35.5°。货台外增设地锚，重车能把炉底冷壳压穿。',
      proof: '16 趟升降台、4 组原倾覆点和 8 局旧种子复测通过。',
      open: '选重履带按住 D，轮下裂纹会扩宽、分叉，约 5 秒后露出热渣。想试升降台，选普通履带或四足。',
    },
    {
      id: 'floe', title: '流冰河', status: '扩展', sound: '《冰下暗流》 · 冰层低鸣',
      archive: { sources: ['art', 'd', 'a'], caption: '履带压裂薄冰 · 离屏合测 · 1 倍速 · 3 秒' },
      replay: '重履带压裂薄冰、塌陷与沉没 · 主仓定点实录 · 约 8 秒，无声',
      done: '两岸加了系缆木桩，冰下露出水层。薄冰受压会分三次扩裂并发声，接着才塌陷。',
      proof: '实录里约 6.93 吨的履带车压上薄冰，0.95 秒初裂，约 2.02 秒塌陷。',
      open: '实录有炮击。选 6.72 吨重履带，按住 D 约 2 秒，不开火也能压穿第一块薄冰。',
    },
    {
      id: 'cutwater', title: '断桥水道', status: '扩展', sound: '《红券暗汐》 · 桥下水流',
      archive: { sources: ['art', 'a', 'd'], caption: '断桥两岸先后坍塌 · 离屏合测 · 1 倍速 · 3 秒' },
      done: '断桥下方能看见真实河床。两岸砖券独立承重，炸断一边后，大砖先落水，碎屑随后沉下。',
      proof: '浏览器复测落梁，另两处弹坑连续 48 帧复用原贴图。',
      open: '从另一岸打掉支座，观察新落脚面、水花和沉没线。',
    },
    {
      id: 'pumphouse', title: '泰晤士泵站', status: '地标', sound: '《砖拱回水》 · 泵房回水',
      archive: { sources: ['a', 'art', 'b'], caption: '开阀、注水与撤离坡 · 离屏合测 · 1 倍速 · 5.55 秒' },
      done: '砖拱下的两条水渠共用潮线。左右岸与中间的平台会在涨水后露出水面。',
      proof: '水位联动和双向通行检查通过。潮水按 25 秒一轮涨落。',
      open: '在渠底等预警响起，再找最近的干台撤离。',
    },
    {
      id: 'clock', title: '大本钟', status: '地标', sound: '《铜摆过桥》 · 钟楼机械',
      archive: { sources: ['b'], caption: '高车收膝避摆 · 地形 B 离屏回放 · 1 倍速 · 4 秒' },
      done: '摆锤横扫桥面。高车仅在收膝确实能避开时减速，空心车顶按还在的部件判断。',
      proof: '原车 50 局都结算。被摆锤抛开后，最长约 17.8 秒才重新交火。',
      open: '复看被抛出射程后的回追时间，再决定是否调整避摆。',
    },
    {
      id: 'tower', title: '伦敦巨塔', status: '地标', sound: '《石阶下行》 · 高处风声',
      archive: { sources: ['b'], caption: '石阶与平台转角 · 地形 B 离屏回放 · 1 倍速 · 8.4 秒' },
      done: '四跑石阶以三座平台相连，共 52 级，落差 624 像素。桥拱、塔楼和彩窗分层绘制。',
      proof: '原车 50 局都能结算。5、6 号车逆坡牵引不足，仍能交火。',
      open: '换四足试上坡和倒车，观察弱动力车辆能否找到射位。',
    },
    {
      id: 'crystal', title: '水晶宫', status: '地标', sound: '《温室天光》 · 温室回响',
      archive: { sources: ['a', 'art', 'd'], caption: '玻璃厅与下沉步道 · 离屏合测 · 1 倍速 · 5.55 秒' },
      done: '玻璃屋顶与脚下六块玻璃分别承重。车轮向前碾过碎玻璃才磨损，停车、倒退都不扣血。',
      proof: '屋面穿射、破板和碎片磨损通过。每向前碾过 24 像素扣 2 点。',
      open: '暖管热伤和荆棘缠绕尚属设想，当前试驾只看玻璃。',
    },
    {
      id: 'engine', title: '差分机', status: '地标', sound: '《进位齿列》 · 机芯传动',
      archive: { sources: ['a', 'art', 'b'], caption: '齿轮机座升程 · 离屏合测 · 1 倍速 · 5.55 秒' },
      done: '十五根主轴从固定底座中伸出，中央依次托起一道高墙，两翼形成短暂的踏步。',
      proof: '升降与跨缝检查通过，支承、预瞄与弹丸共用机柱上缘。',
      open: '在机柱升到最高时向对岸开火，看脚下台阶如何改变射界。',
    },
    {
      id: 'balance', title: '配重铁桥', status: '地标', sound: '《雾中支点》 · 桥面风声',
      archive: { sources: ['a'], caption: '桥面倾转与油缸 · 12 月 29 日早间在制静帧', still: true },
      done: '整根桥臂随两车重量与位置倾转。止挡跟随斜面，车到低端后可以开回支点。',
      proof: '两种底盘在两端都能停住、回驶，未触发换面。',
      open: '桥身、轴座与油缸的细节仍待审看，重点看桥面倾到极限时的连接。',
    },
    {
      id: 'artery', title: '热力大动脉', status: '地标', sound: '《铜管余压》 · 管道低鸣',
      done: '检修坡通向总管阀台，两个不同高度的铁墩挡住低射。阀台的压杆与盾面联动。',
      proof: '两座铁墩均通过实弹拦截、击碎与重新通弹检查。',
      open: '从阀台低处开火，留意盾面升起和蒸汽消散的时机。',
    },
    {
      id: 'mooring', title: '飞艇栈桥', status: '地标', sound: '《缆外流云》 · 高空强风',
      done: '六只气囊分列两侧，两副悬锚挂在中间。锚链和锚身可分别受弹，阵风会推动车体。',
      proof: '两端限位在强风下有效，轻车可能被风推回场内，仍能主动回驶。',
      open: '顺风和逆风各试一次，看吊索和车辆的受力方向。',
    },
    {
      id: 'express', title: '装甲火车', status: '地标', sound: '《披甲夜车》 · 列车节拍',
      done: '两端接长车厢，煤斗压低车顶通道。列车龙门的预警随车道延长重新对齐。',
      proof: '列车接缝、龙门通过和固定尽头检查通过。',
      open: '退到最后的车厢再驶回，观察龙门与两块发热踏板。',
    },
    {
      id: 'dover', title: '多佛白崖', status: '扩展', sound: '《白潮线》 · 近海潮声',
      archive: { sources: ['art', 'a'], caption: '白垩断层、远岬与海岸线 · 离屏合测静帧', still: true },
      done: '白垩断面、远岬和海水分层。浅滩有水雷、铁丝和随坡落下的岩块。',
      proof: '潮位、落料与两端回驶检查通过。',
      open: '换一边看涨潮后的水雷浮标、车轮和白垩岸线。',
    },
    {
      id: 'escarpment', title: '断崖', status: '扩展', sound: '《越过崖缘》 · 崖顶长风',
      done: '长斜坡从高台穿过两组露岩，一直延伸到低处的回车台。坡上还有一座火药设施。',
      proof: '两侧固定边通过履带、四足试车，坡地可双向回驶。',
      open: '从高处俯射，再退到坡后看岩块如何遮住炮线。',
    },
    {
      id: 'hoist', title: '卷扬巨构', status: '扩展', sound: '《绷索悬铁》 · 卷扬回响',
      done: '两条不等高的坡道在拱顶会合。配重垂在通道上，闸座旁留出一处射口。',
      proof: '升降机构与场界检查通过，左右止挡各有回车空间。',
      open: '比较高车和低车从配重下方穿过的空隙。',
    },
    {
      id: 'railway', title: '山地铁路', status: '扩展', sound: '《青谷横桁》 · 铁轨低响',
      done: '谷底悬桥有一道断轨，铁丝架在缺口两侧，水鹤和油罐布在桥心。',
      proof: '断轨、挂网和两端固定边都经过检查。',
      open: '从坡上加速驶入桥心，看断轨和油污怎样影响落脚。',
    },
    {
      id: 'karst', title: '溶洞', status: '扩展', sound: '《石乳回青》 · 洞穴回声',
      done: '两个高洞厅之间收紧成石喉，底部留有浅水沟。头顶起伏同时限制高抛弹道。',
      proof: '洞顶碰撞与两端回驶检查通过。',
      open: '在石喉两边轮换直射和迫击炮，比较可用射线。',
    },
    {
      id: 'ford', title: '涉水滩', status: '扩展', sound: '《双滩踏石》 · 浅滩流水',
      done: '两处浅滩的深度不同，中间砾石脊能让履带离水。滩地向两侧延伸到干岸。',
      proof: '浅水、地表切换与两种底盘的限位检查通过。',
      open: '让履带和四足分别从浅水爬上砾石脊。',
    },
    {
      id: 'salient', title: '战壕与弹坑', status: '扩展', sound: '《泥线以下》 · 低沉风声',
      done: '两条窄沟和一处积水弹坑错开，沙袋、铁丝、废铁和拒马分布在坡脚。',
      proof: '沟槽与障碍检查通过，两种底盘都能从尽头驶回。',
      open: '观察铁丝缠住履带的时机，再从另一侧越沟。',
    },
    {
      id: 'retort', title: '工业废墟', status: '扩展', sound: '《残炉余压》 · 厂房炉声',
      done: '裂解厂的厚闸分开两处集液槽。焦油、废气和交替喷汽各有自己的范围。',
      proof: '机关与气流检查通过，闸外两端都能固定停车。',
      open: '在闸前等一次喷汽结束，找风箱一侧的通路。',
    },
    {
      id: 'hadrian', title: '哈德良长城', status: '扩展', sound: '《草海戍风》 · 旷野风声',
      done: '残墙错落出射窗，胸墙后能避开直射。炮位保留，旁边的一段陡坡已拉长。',
      proof: '重履带跨坡复测和两端回驶通过。',
      open: '对照炮位两边的高度差，观察车顶何时越过残墙。',
    },
    {
      id: 'spur', title: '干土单峰', status: '试验场', sound: '山脊强风 · 试驾无配乐',
      done: '干土单峰试验场。驶上中央凸起，比较坡顶两侧的视野与车身倾角。',
      proof: '履带和四足均能在左右固定边停住，再驶回场内。',
      open: '与下一场盆地对照，听山脊风声的变化。',
    },
    {
      id: 'basin', title: '干土盆地', status: '试验场', sound: '谷内弱风 · 试驾无配乐',
      done: '干土盆地试验场。两车由坡肩下行，在谷底会合，再沿对侧上坡。',
      proof: '履带和四足均能在左右固定边停住，再驶回场内。',
      open: '与单峰场对照，看低处车辆的可用炮线。',
    },
    {
      id: 'logging', title: '林场', status: '基础短场', sound: '林木风声 · 试驾无配乐',
      archive: { sources: ['art', 'd'], caption: '实弹形成的积水弹坑 · 浏览器画布静帧', still: true },
      done: '基础林场保留原有短场规则。弹坑用侧剖表现，坑沿跟随真实接地线，坑底保留积水。',
      proof: '重开缓存与试驾环境声路由通过，正式战役沿用原有声音。',
      open: '切到昨夜校样查看实弹轰出的积水坑，或在主仓自己试射。',
    },
  ],
};

// 静帧、机关实录和昨夜对照共用地图编号。旧副本只供自行启动后比对，主仓无需跨端口。
for (const scene of EXHIBIT.scenes) {
  const base = 'terrain-exhibit/current/' + scene.id;
  scene.poster = base + '.webp';
  scene.caption = '主仓开场画面 · 履带试驾';
  scene.sources = ['main', ...(scene.archive?.sources || [])];
  if (scene.replay) scene.replay = { asset: base + '.webm', caption: scene.replay };
  if (scene.archive) {
    const old = 'terrain-exhibit/' + scene.id;
    scene.archive.poster = old + '.webp';
    scene.archive.asset = scene.archive.still ? scene.archive.poster : old + '.webm';
  }
}
for (const source of Object.values(EXHIBIT.sources)) {
  source.command = source.port
    ? `python -B "Z:/AI/CodexTemp/${source.folder}/tools/serve.py" ${source.port}`
    : 'python -B tools/serve.py';
}
