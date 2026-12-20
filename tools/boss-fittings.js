// 展览室试装车。沿用正式 fromCells 的层、行、列、模块、材质、强化与可选实例属性。
// 主线按 stageRef、额外挑战按场次 ID 对照，只供后台绘制，不写入关卡、奖励或存档。
SA.BOSS_FITTINGS = {
  // 舱前加竖甲，双小臼炮贴舱顶。巨炮护墙和炮座一同抬高一格，确保中央巨炮仍是最高点。
  '5:5': [
    [0,2,5,'cannon_giant',6,0], [0,2,4,'armor',5,0], [0,2,9,'armor',5,0], [0,4,10,'cockpit',5,0], [0,5,3,'armor_heavy',5,0], [0,5,9,'armor',5,0],
    [0,3,10,'mortar_s',5,0], [0,3,11,'mortar_s',5,0], [0,4,12,'armor',5,0],
    [0,4,4,'plate',5,0], [0,4,9,'plate',5,0], [0,6,5,'plate',5,0], [0,6,6,'plate',5,0], [0,6,7,'plate',5,0], [0,6,8,'plate',5,0],
    [0,6,10,'cannon_heavy',5,0], [0,7,3,'water_l',5,0], [0,7,6,'boiler_l',5,0], [0,7,9,'armor',5,0], [0,8,10,'armor',5,0], [0,8,11,'cannon_heavy',5,0],
    [0,6,2,'boiler_s',5,0], [0,7,1,'plate',5,0], [0,8,1,'armor_heavy',5,0], [0,9,9,'plate',5,0], [1,8,1,'radiator',5,0],
    [0,10,1,'track',5,0], [0,10,3,'track',5,0], [0,10,5,'track',5,0], [0,10,7,'track',5,0], [0,10,9,'track',5,0], [0,10,11,'track',5,0], [0,10,13,'track',5,0],
  ],
  // 保留第一台高抛车的装配数量，把带测距仪的甲片下移一格，填平舱前的缺口。
  '1:2': [
    [0,6,4,'mortar',1,0], [0,6,7,'armor',1,0], [0,7,6,'plate',1,0], [1,7,6,'rangefinder',1,0],
    [0,8,4,'boiler_s',1,0], [0,8,5,'helmet',1,0], [0,8,6,'tank_tall',1,0], [0,8,7,'armor',1,0], [0,9,5,'tank_s',1,0], [0,10,4,'track',1,0], [0,10,6,'track',1,0],
  ],
  // 鱼叉贴近履带，两门中炮叠在上方。双人舱收至车尾，竖甲补齐炮根，钩与炮的射界都留空。
  '2:2': [
    [0,6,5,'cockpit_pair',1,0], [0,6,6,'tank_tall',1,0], [0,6,7,'armor_heavy',1,0], [0,6,9,'armor',1,0], [0,7,10,'cannon_m',2,1],
    [0,8,5,'boiler',2,0], [0,8,7,'boiler_s',2,0], [0,8,8,'water',2,0], [0,8,10,'cannon_m',2,0], [0,9,10,'harpoon',2,1],
    [0,10,6,'track',1,0], [0,10,8,'track',1,0], [0,10,10,'track',1,0],
  ],
  // 黄铜前甲保留高位测距镜。鱼叉下方分三层布置蒸汽喷口，撞锤仍在最底层。
  '2:5': [
    [0,4,6,'pressure_tank',1,0], [0,4,7,'cockpit_pair',1,0], [0,4,8,'armor',1,0], [1,4,8,'boss_lens',5,0],
    [0,6,4,'pressure_chamber',1,0], [0,6,5,'water',1,0], [0,6,7,'armor_heavy',1,0], [0,4,9,'harpoon',3,0], [0,5,9,'steamjet',3,0], [0,6,9,'steamjet',3,0], [0,7,9,'steamjet',3,0],
    [0,8,4,'boiler',3,0], [0,8,6,'boiler',3,0], [0,8,8,'water',3,0], [0,8,10,'armor',1,0], [0,8,11,'piston',3,0],
    [0,10,4,'track',1,0], [0,10,6,'track',1,0], [0,10,8,'track',1,0], [0,10,10,'track',1,0],
  ],
  // 火柴的发射架留在后半部，前甲顶住来火，两节同型四足连续承重。
  '3:2': [
    [0,6,3,'rocket_rack',3,0], [0,6,5,'rocket_rack',3,0], [0,6,7,'cockpit_pair',3,0], [0,6,8,'armor',3,0],
    [0,8,3,'water',3,0], [0,8,5,'boiler',3,0], [0,8,7,'boiler_s',3,0], [0,8,8,'armor',3,0], [0,8,9,'armor_heavy',3,0], [0,10,3,'quad',3,0], [0,10,7,'quad',3,0],
  ],
  // 铁甲圣堂在履带上竖起阶梯高盾，主炮紧贴盾尖，车长从主炮后的窄缝观察。
  '3:5': [
    [0,6,5,'armor',4,0], [0,6,6,'pressure_chamber',4,0], [0,6,7,'armor',4,0], [0,4,8,'cannon_heavy',4,0], [0,6,11,'armor',4,0], [0,6,8,'armor_heavy',4,0], [0,6,10,'armor',4,0], [0,4,7,'cockpit_pair',4,0], [0,4,6,'armor',4,0],
    [0,8,3,'water',4,0], [0,8,5,'boiler',4,0], [0,8,7,'boiler_s',4,0], [0,8,8,'armor_heavy',4,0], [0,8,10,'armor_heavy',4,0], [0,8,12,'armor',4,0],
    [0,10,3,'track',4,0], [0,10,5,'track',4,0], [0,10,7,'track',4,0], [0,10,9,'track',4,0], [0,10,11,'track',4,0],
  ],
  // 八列轮组加薄钢顶盖，两端加压舱换成竖钢板。三座侧炮仍分别固定在各自的重装甲上。
  '4:5': [
    [0,4,4,'plate',3,0], [0,4,5,'plate',3,0], [0,4,6,'plate',3,0], [0,4,7,'plate',3,0], [0,4,8,'plate',3,0], [0,4,9,'plate',3,0], [0,4,10,'plate',3,0], [0,4,11,'plate',3,0],
    [0,5,3,'plate',3,0], [0,5,12,'plate',3,0],
    [0,5,4,'plate',1,0], [0,5,5,'plate',1,0], [0,5,6,'plate',1,0], [0,5,7,'plate',1,0], [0,5,8,'plate',1,0], [0,5,9,'plate',1,0], [0,5,10,'plate',1,0], [0,5,11,'plate',1,0],
    [1,5,4,'gyroscope',1,0], [1,5,5,'gyroscope',1,0], [1,5,6,'gyroscope',1,0], [1,5,7,'gyroscope',1,0], [1,5,8,'gyroscope',1,0], [1,5,9,'gyroscope',1,0], [1,5,10,'gyroscope',1,0], [1,5,11,'gyroscope',1,0],
    [0,6,4,'condenser',1,0], [0,6,5,'condenser',1,0], [0,6,6,'condenser',1,0], [0,6,7,'condenser',1,0], [0,6,8,'condenser',1,0], [0,6,9,'condenser',1,0], [0,6,10,'condenser',1,0], [0,6,11,'condenser',1,0],
    [0,6,2,'armor',3,0], [0,6,3,'tank_tall',4,0], [0,6,12,'tank_tall',4,0], [0,6,13,'armor',3,0],
    [0,8,2,'armor_heavy',4,0], [0,8,4,'boiler_s',4,0], [0,8,5,'cockpit_pair',4,0], [0,8,6,'armor_heavy',4,0], [0,8,8,'boiler_s',4,0], [0,8,9,'boiler_s',4,0], [0,8,10,'armor_heavy',4,0], [0,8,12,'boiler_s',4,0], [0,8,13,'armor',4,0],
    [1,8,2,'side_cannon',4,0], [1,8,6,'side_cannon',4,0], [1,8,10,'side_cannon',4,0], [0,10,2,'quad',6,0,{look: 'bigben',unique: 'quad:bigben'}], [0,10,6,'quad',6,0,{look: 'bigben',unique: 'quad:bigben'}], [0,10,10,'quad',6,0,{look: 'bigben',unique: 'quad:bigben'}],
  ],
  // 保留复仇型错层高抛与螳螂足，在前盾中段加挂一门侧炮，补足平射。
  '5:3': [
    [0,4,5,'mortar',5,0], [0,5,7,'plate',5,0], [1,5,7,'rangefinder',5,0], [0,4,8,'armor_heavy',5,0], [0,6,5,'plate',5,0], [0,6,6,'plate',5,0],
    [0,6,3,'mortar',5,0], [0,6,7,'plate',5,0], [0,6,8,'armor_heavy',5,0], [0,6,10,'armor',5,0], [1,6,8,'side_cannon',5,0],
    [0,7,5,'boiler_l',5,0], [0,8,3,'water',5,0], [0,8,8,'tank_tall',5,0], [0,8,9,'cockpit_pair',5,0], [0,8,10,'armor_heavy',5,0], [0,9,12,'boss_ram',5,0],
    [0,10,2,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}], [0,10,6,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}], [0,10,10,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}],
  ],
  // 重装铲车只保留铲斗，三炉在低处并排，车头用逐层加厚的实心装甲承担撞击。
  'martha.2': [
    [0,6,6,'cockpit',3,0], [0,6,8,'armor_heavy',3,0], [0,7,10,'plate',3,0], [0,7,11,'plate',3,0],
    [0,8,2,'boiler',3,0], [0,8,4,'boiler',3,0], [0,8,6,'boiler',3,0], [0,8,8,'armor_heavy',3,0], [0,8,10,'armor_heavy',3,0],
    [0,10,2,'track',3,0], [0,10,4,'track',3,0], [0,10,6,'track',3,0], [0,10,8,'track',3,0], [0,10,10,'track',3,0], [0,10,12,'bucket',3,0],
  ],
  // 连环掷弹兵缩为两节底盘，驾驶舱移至尾端。两门小臼炮前只放单格甲片，后方保留两门高抛。
  'martha.3': [
    [0,7,4,'tank_s',3,0], [0,6,5,'mortar',3,0], [0,6,7,'mortar',3,0], [0,7,9,'mortar_s',3,0], [0,7,10,'mortar_s',3,0], [0,7,11,'plate',3,0],
    [0,8,4,'cockpit',3,0], [0,8,6,'boiler',3,0], [0,8,8,'boiler_s',3,0], [0,8,9,'tank_tall',3,0], [0,8,10,'armor_heavy',3,0],
    [0,10,4,'quad',3,0,{look: 'gren',unique: 'quad:gren'}], [0,10,8,'quad',3,0,{look: 'gren',unique: 'quad:gren'}],
  ],
  // 半人马只用一节马腿和一个撞角，喷火口压在角根上面，靠轻车体缩短接敌时间。
  'martha.4': [
    [0,6,5,'cockpit_pair',4,0], [0,6,6,'tank_tall',4,0], [0,7,7,'flamer',4,0],
    [0,8,5,'boiler',4,0], [0,8,7,'armor_heavy',4,0], [0,8,9,'spike',4,0], [0,10,5,'quad',5,0,{look: 'centaur',unique: 'quad:centaur'}],
  ],
  // 螳臂捕虫机只把两节底盘统一为螳螂腿。高膝动作和关节形状另做，便于区分两次变化。
  'garden.3': [
    [0,6,5,'armor',4,0], [0,6,6,'cockpit_pair',4,0], [0,6,7,'harpoon',4,0], [0,7,7,'flamer',4,0],
    [0,8,4,'boiler',4,0], [0,8,6,'water',4,0], [0,8,8,'armor_heavy',4,0], [1,8,8,'side_cannon',4,0],
    [0,10,2,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}], [0,10,6,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}],
  ],
  // 保留前底层重甲并在原位挂一门侧炮。上层炮座改用两块竖甲减重，仍然填实两门重炮下方。
  'garden.5': [
    [0,4,6,'cockpit',4,0], [0,4,8,'cannon_heavy',4,0], [0,6,4,'boiler',4,0], [0,6,6,'water',4,0], [0,6,8,'armor',4,0], [0,6,9,'armor',4,0], [0,6,10,'cannon_heavy',4,0],
    [0,8,2,'boiler',4,0], [0,8,4,'water',4,0], [0,8,6,'boiler',4,0], [0,8,8,'pressure_chamber',4,0], [0,8,9,'pressure_chamber',4,0], [0,8,10,'pressure_chamber',4,0], [0,8,11,'armor',4,0], [0,8,12,'armor_heavy',4,0],
    [1,8,12,'side_cannon',4,0], [0,10,2,'quad',4,0,{look: 'knight',unique: 'quad:knight'}], [0,10,6,'quad',4,0,{look: 'knight',unique: 'quad:knight'}], [0,10,10,'quad',4,0,{look: 'knight',unique: 'quad:knight'}],
  ],
  // 步行钟保留一节四足，把驾驶舱后移，与前方一整块重甲并列。中炮从重甲下沿伸出。
  'deep.1': [
    [0,6,5,'cockpit',4,0], [0,6,7,'armor_heavy',4,0], [0,8,5,'boiler_s',4,0], [0,8,6,'tank_tall',4,0], [0,8,7,'cannon_m',4,0], [0,9,7,'plate',4,0], [0,9,8,'plate',4,0], [0,10,5,'quad',5,0],
  ],
  // 潜水钟保留两节锚链腿和后置抛射架，新增侧炮固定在钩索下方的车头重甲上。
  'deep.2': [
    [0,6,4,'rocket_rack',5,0], [0,6,6,'cockpit_pair',5,0], [0,6,7,'armor',5,0], [0,7,8,'harpoon',5,0],
    [0,8,3,'water',5,0], [0,8,5,'boiler',5,0], [0,8,7,'boiler_s',5,0], [0,8,8,'armor_heavy',5,0], [1,8,8,'side_cannon',5,0],
    [0,10,2,'quad',5,0,{look: 'anchor',unique: 'quad:anchor'}], [0,10,6,'quad',5,0,{look: 'anchor',unique: 'quad:anchor'}],
  ],
};
