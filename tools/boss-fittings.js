// 展览室试装车。沿用正式 fromCells 的层、行、列、模块、材质、强化与可选实例属性。
// 主线按 stageRef、额外挑战按场次 ID 对照，只供后台绘制，不写入关卡、奖励或存档。
SA.BOSS_FITTINGS = {
  // 序战和末关共用这一型。巨炮夹在两列护甲内，前置观察舱低一格，两层前炮逐级收进，炮座下方由整排实体托住。
  '5:5': [
    [0,3,5,'cannon_giant',6,0], [0,3,4,'armor',5,0], [0,3,9,'armor',5,0], [0,4,10,'cockpit',5,0], [0,5,3,'armor_heavy',5,0], [0,5,9,'armor',5,0],
    [0,6,10,'cannon_heavy',5,0], [0,7,3,'water_l',5,0], [0,7,6,'boiler_l',5,0], [0,7,9,'armor',5,0], [0,8,10,'armor',5,0], [0,8,11,'cannon_heavy',5,0],
    [0,6,2,'boiler_s',5,0], [0,7,1,'plate',5,0], [0,8,1,'armor_heavy',5,0], [0,9,9,'plate',5,0], [1,8,1,'radiator',5,0],
    [0,10,1,'track',5,0], [0,10,3,'track',5,0], [0,10,5,'track',5,0], [0,10,7,'track',5,0], [0,10,9,'track',5,0], [0,10,11,'track',5,0], [0,10,13,'track',5,0],
  ],
  // 保留第一台高抛车的装配数量，把带测距仪的甲片下移一格，填平舱前的缺口。
  '1:2': [
    [0,6,4,'mortar',1,0], [0,6,7,'armor',1,0], [0,7,6,'plate',1,0], [1,7,6,'rangefinder',1,0],
    [0,8,4,'boiler_s',1,0], [0,8,5,'helmet',1,0], [0,8,6,'tank_tall',1,0], [0,8,7,'armor',1,0], [0,9,5,'tank_s',1,0], [0,10,4,'track',1,0], [0,10,6,'track',1,0],
  ],
  // 绞盘缩短一段履带，前脸仅保留一钩和同口径双炮，突出拉近后齐射。
  '2:2': [
    [0,6,5,'tank_tall',1,0], [0,6,6,'cockpit_pair',1,0], [0,6,7,'armor_heavy',1,0], [0,7,9,'harpoon',2,1],
    [0,8,5,'boiler',2,0], [0,8,7,'boiler_s',2,0], [0,8,8,'water',2,0], [0,8,10,'cannon_m',2,0], [0,9,10,'cannon_m',2,1],
    [0,10,6,'track',1,0], [0,10,8,'track',1,0], [0,10,10,'track',1,0],
  ],
  // 黄铜公爵的探索稿。把公爵测距镜抬到黄铜前甲上，由钩、蒸汽口与撞锤组成紧凑的前脸。
  '2:5': [
    [0,4,6,'pressure_tank',1,0], [0,4,7,'cockpit_pair',1,0], [0,4,8,'armor',1,0], [1,4,8,'boss_lens',5,0],
    [0,6,4,'pressure_chamber',1,0], [0,6,5,'water',1,0], [0,6,7,'armor_heavy',1,0], [0,6,9,'harpoon',3,0], [0,7,9,'steamjet',3,0],
    [0,8,4,'boiler',3,0], [0,8,6,'boiler',3,0], [0,8,8,'water',3,0], [0,8,10,'armor',1,0], [0,8,11,'piston',3,0],
    [0,10,4,'track',1,0], [0,10,6,'track',1,0], [0,10,8,'track',1,0], [0,10,10,'track',1,0],
  ],
  // 火柴的发射架留在后半部，前甲顶住来火，两节同型四足连续承重。
  '3:2': [
    [0,6,3,'rocket_rack',3,0], [0,6,5,'rocket_rack',3,0], [0,6,7,'cockpit_pair',3,0], [0,6,8,'armor',3,0],
    [0,8,3,'water',3,0], [0,8,5,'boiler',3,0], [0,8,7,'boiler_s',3,0], [0,8,8,'armor',3,0], [0,8,9,'armor_heavy',3,0], [0,10,3,'quad',3,0], [0,10,7,'quad',3,0],
  ],
  // 铁甲圣堂改用圣堂重腿。指挥塔下方布置盾、重炮臂与压力核心，后侧为双足背炉。
  '3:5': [
    [0,2,7,'mech_helm',4,0], [0,3,6,'boiler_s',4,0,{refit: 2}], [0,3,7,'tank_tall',4,0], [0,3,8,'armor',4,0], [0,3,9,'armor',4,0],
    [0,5,6,'boiler_s',4,0,{refit: 2}], [0,5,7,'armor_heavy',4,0], [0,5,9,'armor',4,0], [0,7,7,'boss_core',5,0], [0,7,8,'plate',4,0],
    [1,4,9,'knight_cannon',4,0], [1,4,6,'knight_shield',4,0], [0,8,7,'biped',6,0,{look: 'templar',unique: 'biped:templar'}],
  ],
  // 野兔只留甲盔和一条机枪臂，取消牵引与副舱。背炉、增压和跳跃件围绕轻腿布置。
  '4:2': [
    [0,5,7,'mech_helm',4,0], [0,6,7,'boiler_s',4,0,{refit: 1}], [0,6,8,'tank_tall',4,0], [1,6,8,'knight_gun',4,0], [0,8,7,'biped',2,0,{look: 'stilt',unique: 'biped:stilt'}], [1,8,7,'leg_booster',4,0], [1,11,7,'leg_spring',4,0],
  ],
  // 差分机用八列黄铜冷凝器与上方轮列模拟寄存器，下方三座侧炮沿钟表四足排开。前脸不伸出主炮。
  '4:5': [
    [0,5,4,'plate',1,0], [0,5,5,'plate',1,0], [0,5,6,'plate',1,0], [0,5,7,'plate',1,0], [0,5,8,'plate',1,0], [0,5,9,'plate',1,0], [0,5,10,'plate',1,0], [0,5,11,'plate',1,0],
    [1,5,4,'gyroscope',1,0], [1,5,5,'gyroscope',1,0], [1,5,6,'gyroscope',1,0], [1,5,7,'gyroscope',1,0], [1,5,8,'gyroscope',1,0], [1,5,9,'gyroscope',1,0], [1,5,10,'gyroscope',1,0], [1,5,11,'gyroscope',1,0],
    [0,6,4,'condenser',1,0], [0,6,5,'condenser',1,0], [0,6,6,'condenser',1,0], [0,6,7,'condenser',1,0], [0,6,8,'condenser',1,0], [0,6,9,'condenser',1,0], [0,6,10,'condenser',1,0], [0,6,11,'condenser',1,0],
    [0,6,2,'pressure_chamber',4,0], [0,6,3,'tank_tall',4,0], [0,6,12,'tank_tall',4,0], [0,6,13,'pressure_chamber',4,0],
    [0,8,2,'armor_heavy',4,0], [0,8,4,'boiler_s',4,0], [0,8,5,'cockpit_pair',4,0], [0,8,6,'armor_heavy',4,0], [0,8,8,'boiler_s',4,0], [0,8,9,'boiler_s',4,0], [0,8,10,'armor_heavy',4,0], [0,8,12,'boiler_s',4,0], [0,8,13,'armor',4,0],
    [1,8,2,'side_cannon',4,0], [1,8,6,'side_cannon',4,0], [1,8,10,'side_cannon',4,0], [0,10,2,'quad',6,0,{look: 'bigben',unique: 'quad:bigben'}], [0,10,6,'quad',6,0,{look: 'bigben',unique: 'quad:bigben'}], [0,10,10,'quad',6,0,{look: 'bigben',unique: 'quad:bigben'}],
  ],
  // 双足舞者换板簧跑刃，以窄腰、竖直背炉和单剑拉长身段。
  '5:2': [
    [0,3,7,'mech_helm',5,0], [0,4,7,'boiler_s',5,0,{refit: 2}], [0,4,8,'tank_tall',5,0], [0,6,7,'pressure_chamber',5,0], [0,6,8,'tank_tall',5,0],
    [1,4,8,'knight_sword',5,0], [0,8,7,'biped',3,0,{look: 'blade',unique: 'biped:blade'}], [1,8,7,'leg_booster',5,0], [1,11,7,'leg_spring',5,0],
  ],
  // 复仇型延续首战寡妇的高前盾、测距镜与后置高抛。双塔错层，炉膛压低，前端保留专属撞头。
  '5:3': [
    [0,4,5,'mortar',5,0], [0,5,7,'plate',5,0], [1,5,7,'rangefinder',5,0], [0,4,8,'armor_heavy',5,0], [0,6,5,'plate',5,0], [0,6,6,'plate',5,0],
    [0,6,3,'mortar',5,0], [0,6,7,'plate',5,0], [0,6,8,'armor_heavy',5,0], [0,6,10,'armor',5,0],
    [0,7,5,'boiler_l',5,0], [0,8,3,'water',5,0], [0,8,8,'tank_tall',5,0], [0,8,9,'cockpit_pair',5,0], [0,8,10,'armor_heavy',5,0], [0,9,12,'boss_ram',5,0],
    [0,10,2,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}], [0,10,6,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}], [0,10,10,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}],
  ],
  // 重装铲车只保留铲斗，三炉在低处并排，车头用逐层加厚的实心装甲承担撞击。
  'martha.2': [
    [0,6,6,'cockpit',3,0], [0,6,8,'armor_heavy',3,0], [0,7,10,'plate',3,0], [0,7,11,'plate',3,0],
    [0,8,2,'boiler',3,0], [0,8,4,'boiler',3,0], [0,8,6,'boiler',3,0], [0,8,8,'armor_heavy',3,0], [0,8,10,'armor_heavy',3,0],
    [0,10,2,'track',3,0], [0,10,4,'track',3,0], [0,10,6,'track',3,0], [0,10,8,'track',3,0], [0,10,10,'track',3,0], [0,10,12,'bucket',3,0],
  ],
  // 连环掷弹兵保留双高抛，前排放两门小臼炮，炮口朝上，正面封甲。
  'martha.3': [
    [0,6,4,'mortar',3,0], [0,6,6,'mortar',3,0], [0,7,8,'mortar_s',3,0], [0,7,9,'mortar_s',3,0], [0,6,10,'armor',3,0],
    [0,8,2,'water',3,0], [0,8,4,'boiler',3,0], [0,8,6,'boiler',3,0], [0,8,8,'cockpit',3,0], [0,8,10,'armor_heavy',3,0],
    [0,10,2,'quad',3,0,{look: 'gren',unique: 'quad:gren'}], [0,10,6,'quad',3,0,{look: 'gren',unique: 'quad:gren'}], [0,10,10,'quad',3,0,{look: 'gren',unique: 'quad:gren'}],
  ],
  // 半人马只用一节马腿和一个撞角，喷火口压在角根上面，靠轻车体缩短接敌时间。
  'martha.4': [
    [0,6,5,'cockpit_pair',4,0], [0,6,6,'tank_tall',4,0], [0,7,7,'flamer',4,0],
    [0,8,5,'boiler',4,0], [0,8,7,'armor_heavy',4,0], [0,8,9,'spike',4,0], [0,10,5,'quad',5,0,{look: 'centaur',unique: 'quad:centaur'}],
  ],
  // 高跷巡机保留轻腿和单炮，加装腿部增压，取消腕枪，头盔抬高。
  'garden.1': [
    [0,4,7,'mech_helm',2,0], [0,5,7,'boiler_s',2,0,{refit: 1}], [0,5,8,'tank_tall',2,0], [0,7,7,'plate',2,0], [0,7,8,'cannon_s',2,0],
    [0,8,7,'biped',2,0,{look: 'stilt',unique: 'biped:stilt'}], [1,8,7,'leg_booster',2,0], [1,11,7,'leg_spring',2,0],
  ],
  // 修枝机以剑为主，背炉供汽，竖罐供水，短蒸汽管朝工作面。不再挂腕枪。
  'garden.2': [
    [0,4,7,'mech_helm',3,0], [0,5,7,'boiler_s',3,0,{refit: 3}], [0,5,8,'tank_tall',3,0,{refit: 1}], [0,7,7,'steamjet',3,0],
    [1,5,8,'knight_sword',3,0], [0,8,7,'biped',3,0,{look: 'blade',unique: 'biped:blade',refit: 1}], [1,11,7,'leg_spring',3,0],
  ],
  // 螳臂捕虫机只把两节底盘统一为螳螂腿。高膝动作和关节形状另做，便于区分两次变化。
  'garden.3': [
    [0,6,5,'armor',4,0], [0,6,6,'cockpit_pair',4,0], [0,6,7,'harpoon',4,0], [0,7,7,'flamer',4,0],
    [0,8,4,'boiler',4,0], [0,8,6,'water',4,0], [0,8,8,'armor_heavy',4,0], [1,8,8,'side_cannon',4,0],
    [0,10,2,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}], [0,10,6,'quad',4,0,{look: 'mantis',unique: 'quad:mantis'}],
  ],
  // 平行绘图机改作单炮守卫，炮下是前甲，头盔与背炉错开。
  'garden.4': [
    [0,4,7,'mech_helm',4,0], [0,5,6,'boiler_s',4,0,{refit: 2}], [0,5,7,'tank_tall',4,0], [0,5,8,'cannon',4,0],
    [0,7,6,'plate',4,0], [0,7,7,'plate',4,0], [0,7,8,'plate',4,0], [0,7,9,'plate',4,0], [0,8,7,'biped',4,0,{look: 'panto',unique: 'biped:panto'}], [1,11,7,'leg_spring',4,0],
  ],
  // 蒸汽圣骑以第三节同型底盘加长承重面，实心阶梯炮座托住两门重炮，三个锅炉并联。
  'garden.5': [
    [0,4,6,'cockpit',4,0], [0,4,8,'cannon_heavy',4,0], [0,6,4,'boiler',4,0], [0,6,6,'water',4,0], [0,6,8,'armor_heavy',4,0], [0,6,10,'cannon_heavy',4,0],
    [0,8,2,'boiler',4,0], [0,8,4,'water',4,0], [0,8,6,'boiler',4,0], [0,8,8,'pressure_chamber',4,0], [0,8,9,'pressure_chamber',4,0], [0,8,10,'pressure_chamber',4,0], [0,8,11,'armor',4,0], [0,8,12,'armor_heavy',4,0],
    [0,10,2,'quad',4,0,{look: 'knight',unique: 'quad:knight'}], [0,10,6,'quad',4,0,{look: 'knight',unique: 'quad:knight'}], [0,10,10,'quad',4,0,{look: 'knight',unique: 'quad:knight'}],
  ],
  // 步行钟先试小型单舱与轻炮，配一节普通四足。所属挑战仍待决定。
  'deep.1': [
    [0,6,6,'cockpit',4,0], [0,8,5,'boiler_s',4,0], [0,8,6,'tank_tall',4,0], [0,8,7,'cannon_m',4,0], [0,9,7,'plate',4,0], [0,9,8,'plate',4,0], [0,10,5,'quad',5,0],
  ],
  // 潜水钟统一锚链腿，钩索留作牵引，拿掉蒸汽喷口和侧炮，用后置抛射架试形。
  'deep.2': [
    [0,6,4,'rocket_rack',5,0], [0,6,6,'cockpit_pair',5,0], [0,6,7,'armor',5,0], [0,7,8,'harpoon',5,0],
    [0,8,3,'water',5,0], [0,8,5,'boiler',5,0], [0,8,7,'boiler_s',5,0], [0,8,8,'armor_heavy',5,0],
    [0,10,2,'quad',5,0,{look: 'anchor',unique: 'quad:anchor'}], [0,10,6,'quad',5,0,{look: 'anchor',unique: 'quad:anchor'}],
  ],
};
