// 12 月 28 日晚至 29 日早的开发校样。静态文件随后台保存，试驾则运行所选目录的当前代码。
// 来源按场景推荐顺序排列，合测画面不能对应到某一个完整副本，保留主仓作为对照。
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
      id: 'channel', title: '海底隧道', status: '分版实装', sources: ['a', 'b', 'art', 'd'],
      caption: '地形 B 留存的合测回放 · 1 倍速 · 10.2 秒',
      done: 'A 把九扇承压圆窗连入一条铆铁巨管。B 按车上还在的部件判断能否过闸，破坏版处理夹伤和喷水，审美版重画破窗与水面。',
      proof: '升降闸试跑 1,360 趟，横移误撞梁侧从 16 次降到 0。',
      open: '隧道顶挡住高抛弹道。40 局火箭架未发射，低角方案仍在试验。',
    },
    {
      id: 'cutwater', title: '断桥水道', status: '局部合测', sources: ['art', 'a', 'd'],
      caption: '断桥两岸先后坍塌 · 离屏合测 · 1 倍速 · 3 秒',
      done: 'A 补全军港船台和桥下支撑，破坏版决定桥段何时塌落。审美版让大块砖先沉，细水滴随后散开。',
      proof: '复核 69 次入水，砖块和飞沫压到岸上的最大距离从 7 像素降到 0。',
      open: '合入后从两岸分别开火，核对落梁、新落脚面和水花是否同一拍发生。',
    },
    {
      id: 'floe', title: '流冰河', status: '局部合测', sources: ['art', 'd', 'a'],
      caption: '履带压裂薄冰 · 离屏合测 · 1 倍速 · 3 秒',
      done: '破坏版修正了冰面承重和浅坑起步。审美版区分厚薄冰、冰下水层与雪岸，补上远处的破冰船。',
      proof: '三张冰场共 1,350 组重四足试跑，倾覆从 426 次降到 0。',
      open: '用正式镜头看薄冰能否提前辨认，破口、气泡和裂纹是否贴住水线。',
    },
    {
      id: 'pumphouse', title: '泰晤士泵站', status: '局部合测', sources: ['a', 'art', 'b'],
      caption: '开阀、注水与撤离坡 · 离屏合测 · 1 倍速 · 5.55 秒',
      done: 'A 留出三处干燥的撤离台，审美版补齐砖拱、阀脚与泄水。看两股水流接上水面时，车还能从哪侧爬出。',
      proof: '接入 B 的落脚算法后，6,656 组轻四足半坡起步试验由 1,015 次翻覆降到 0。',
      open: '将坡面与阀脚放回同一版，换边复核鸣笛后到达干台的时间。',
    },
    {
      id: 'clock', title: '大本钟', status: '通行待验', sources: ['b'],
      caption: '高车收膝避摆 · 地形 B 离屏回放 · 1 倍速 · 4 秒',
      done: 'B 重做钟面、轮辐和桥架。高车只在收膝确实能躲过摆锤时减速，也能识别中空的车顶框架。',
      proof: '五款高车 160 趟中，成功到达由 59 趟增至 140 趟。',
      open: '28 号车仍有 20/32 趟没到达。另需分清车辆在避摆还是双方已无法交火。',
    },
    {
      id: 'tower', title: '伦敦巨塔', status: '通行待验', sources: ['b'],
      caption: '石阶与平台转角 · 地形 B 离屏回放 · 1 倍速 · 8.4 秒',
      done: 'B 把台阶分成四跑，共 52 级、三座平台，落差 624 像素。桥拱、塔楼和彩窗分层绘制。',
      proof: '已复测原装车辆在第一段台阶的起步与倒车蓄冲。',
      open: '5、6 号车的牵引力仍小于坡阻，冲坡也上不去。主仓与 B 版可对照坡度。',
    },
    {
      id: 'crystal', title: '水晶宫', status: '规则待定', sources: ['a', 'art', 'd'],
      caption: '玻璃厅与下沉步道 · 离屏合测 · 1 倍速 · 5.55 秒',
      done: 'A 补了玻璃梁座，审美版重画花窗、暖棚和背板。破坏版已按车辆向前碾过碎玻璃的行程计算磨损。',
      proof: '每向前碾过 24 像素扣 2 点，停车和倒车不磨损。',
      open: '破板后的暖管热伤和荆棘缠绕还在讨论，当前没有接入。',
    },
    {
      id: 'engine', title: '差分机', status: '局部合测', sources: ['a', 'art', 'b'],
      caption: '齿轮机座升程 · 离屏合测 · 1 倍速 · 5.55 秒',
      done: 'A 固定底座，活动机柱各自升降，镜头按实际升程取景。审美版重画了后排传动机构。',
      proof: 'A、B 两套接地分别核过 256 组静置和 768 组跨缝起停。',
      open: '核对最高点时车顶和弹道能否同时入画，低处机柱是否遮住车脚。',
    },
    {
      id: 'pithead', title: '深渊矿井', status: '机制缺项', sources: ['d', 'a'], still: true,
      caption: '炮击打穿冷壳后露出热渣 · 破坏版静帧',
      done: 'A 重画井架、天轨与冷壳剖面。破坏版允许炮火打穿表壳，露出的热渣会伤车。',
      proof: '迫击炮、重炮先后命中可打穿。完整冷壳上停一辆 6.93 吨履带车，四秒后仍未下陷。',
      open: '补验重车自重压穿，另查左岸轻履带在完好坡脚也会翻车的起步点。',
    },
    {
      id: 'balance', title: '配重铁桥', status: '制作中', sources: ['a'], still: true,
      caption: '桥面倾转与油缸 · 12 月 29 日早间在制静帧',
      done: 'A 正在调整桥端护栏、油缸外筒和活塞的相对运动，并给低端车辆留出镜头空间。',
      proof: '临时取景方案试过 448 组静起和 512 组行驶，翻覆前车辆未被裁出画面。',
      open: '还需核对高抛追弹、桥身转角和实机画面。试驾可能与这张校样不同。',
    },
    {
      id: 'dover', title: '多佛白崖', status: '待审画面', sources: ['art', 'a'], still: true,
      caption: '白垩断层、远岬与海岸线 · 离屏合测静帧',
      done: '审美版重新区分近处松散的白垩、远处的海岬和水面，落料跟着真实坡线走。',
      proof: '已对照近岸坡脚与车辆落点，保留左岸合画校样。',
      open: '换到另一岸和手机宽度，检查浅色崖面、车轮和远岬能否分开看清。',
    },
    {
      id: 'logging', title: '林场', status: '基础已合入', sources: ['main', 'art', 'd'], still: true,
      caption: '实弹形成的积水弹坑 · 浏览器画布静帧',
      done: '弹坑改用侧剖，坑沿跟着真实接地线走。去掉了埋在坑里的可见管件，保留土层和积水。',
      proof: '这张校样来自实弹命中后的画布，能对照两侧车辆和坑底深度。',
      open: '与其他地表换场对照，复看连续命中后的坑沿、碎料和底盘倾角。',
    },
  ],
};

// 图像与回放共用地图编号，避免把相邻场景的校样和试驾链接配错。
for (const scene of EXHIBIT.scenes) {
  const base = 'terrain-exhibit/' + scene.id;
  scene.poster = base + '.webp';
  scene.asset = scene.still ? scene.poster : base + '.webm';
  if (!scene.sources.includes('main')) scene.sources.push('main');
}
for (const source of Object.values(EXHIBIT.sources)) {
  source.command = source.port
    ? `python -B "Z:/AI/CodexTemp/${source.folder}/tools/serve.py" ${source.port}`
    : 'python -B tools/serve.py';
}
