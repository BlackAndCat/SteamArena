// 后台构建标记：规则、数据、存档和检查工具的版本由 astra 维护。
window.SA = window.SA || {};
SA.BUILD_SYS = '2026-09-30 overnight-diagnostics+rootcause-economy+tanks3x+bigwater3x+stage-editor+stage-workshop+evolve-cache+evolve-workers+evolve-progress+selected-view+gpu-benchmark+module-family+giant-indirect+armor-merge+module-display-check+replay-settlement+native-vm+boss-reference+gpu-heat+gpu-interval+first-stage-preview+track-chain+stage-limits+four-core+efficiency+evolve-arena+prologue-plate+evolve-eta+economy60-reward+chapter-generation+manual-prologue+pressure2+leg-unique+side-loot+story-data+surrender-api+tiny-starter+special-weapons+audit-correctness+campaign-visibility+removed-modes+page-overrides+page-file-autosave+rookie-prologue-ai-r1+all-stage-manual+fresh-stage-start';
SA.BUILD_SYS += '+engineering-units-v1'; // 马力、质量、给水与机组热量的统一工程单位。
SA.BUILD_SYS += '+module-property-workbench'; // 模块文字与玩法属性工作台。
SA.BUILD_SYS += '+home-text-api'; // 院子闲谈与人物提示的动态默认文案接口。
SA.BUILD_SYS += '+explicit-water-only'; // 开局储水只取模块明确配置的容量。
SA.BUILD_SYS += '+cooling-water-final'; // 锅炉供能独立于储水，储水只用于冷却。
SA.BUILD_SYS += '+module-editor-save'; // 模块工作台记住文件授权并支持 Ctrl/Cmd+S 保存。
SA.BUILD_SYS += '+stage-car-name-workbench'; // 关卡车工作台恢复像素车间并分别保存关卡名与车名。
SA.BUILD_SYS += '+page-versions-canvas-hover'; // 页面历史版本、画布文字和悬浮内容编辑。
SA.BUILD_SYS += '+opening-story-editor'; // 标题与开场演出直达剧情编排，试播不推进存档。
SA.BUILD_SYS += '+yard-chat-data'; // 院子闲谈支持章节继承、成套对答、权重冷却和全局时间。
SA.BUILD_SYS += '+page-startup-version-fix'; // 页面旧草稿版本恢复与首屏覆盖应用。
SA.BUILD_SYS += '+page-two-versions'; // 页面原始版与编辑版固定两版，旧历史文案合入编辑稿。
SA.BUILD_SYS += '+first-stage-tank-reward'; // 首关小水罐实物奖励与旧档一次性补发。
SA.BUILD_SYS += '+stage-workbench-full-modules'; // 关卡车工作台显示正式注册的全部非退役模组。
SA.BUILD_SYS += '+end-armor-chapter-bounds'; // 底盘端部挂甲减速与序章、第二章场地边界。
SA.BUILD_SYS += '+arena-edit-first-open'; // 出战黑板首开与切关使用同一页面编辑路径。
SA.BUILD_SYS += '+stage-reward-quantity-settlement'; // 关卡固定物品数量与金币、胜后修理配置。
SA.BUILD_SYS += '+yard-click-text-workbench'; // 院子工作台可分别编辑并保存三个人物的点击对话。
SA.BUILD_SYS += '+high-arc-near-targets'; // 四种高抛炮支持前方近目标并补偿坡地俯仰。
SA.BUILD_SYS += '+shop-unlock-melee-wreck'; // 商店按解锁售卖，近战可持续冲击并分摊残骸伤害。
SA.BUILD_SYS += '+release-boundary-v1'; // 发行版只读正式文案并限制开放章节与开发入口。
SA.BUILD_SYS += '+player-restart-save'; // 玩家重开正式进度，设计模式保持隔离。
SA.BUILD_SYS += '+author-source-release'; // HTTP 作者保存直写正式源文件，发行包读取当前正式内容。
SA.BUILD_SYS += '+release-git-bytes'; // 发行包禁用 Git 换行转换，保持索引与资源哈希对应的原始字节。
SA.BUILD_SYS += '+config-single-source'; // 模块、战役、关卡、规则与文案从配置文件统一加载。
SA.BUILD_SYS += '+rookie-free-repair'; // 教学 AI 与前三关全结果自动免修。
SA.BUILD_SYS += '+wreck-chassis-grind'; // 撞击件顶进已毁底盘：不弹回，限速艰涩深入，按节拍减弱反震（用户授权 Opus 改）。
SA.BUILD_SYS += '+centered-starter-shift-vehicle'; // 初始车居中，并支持 Shift 拖动已装模块整体横移。
SA.BUILD_SYS += '+crew-clearance-heat-water-shop-progress'; // 驾驶员分摊、高抛净空、产热储水及商店进度门槛。
SA.BUILD_SYS += '+campaign-layout-3-five-stages'; // 关卡布局 3：主线新增大铁壶、棉花包、圣堂侍从、四号样车「攻城臼炮」、寿辰前夜，第三～五章末关顺延一位（用户授权 Opus 改）。
SA.BUILD_SYS += '+rush-contact-repeat'; // 纯近战短撤再撞；混合武装撞后游走开火再冲锋。
SA.BUILD_SYS += '+single-weapon-reload'; // 每名驾驶员同一时间只装填一门炮，开局全部满装。
SA.BUILD_SYS += '+campaign-layout-4-trim'; // 关卡布局 4：只留序章三关和第一章前三关，每章只记计划关数（3/7/6/6/6/6），没做完的章节打完已有的关就停在章内（用户要求 Opus 改）。
SA.BUILD_SYS += '+progress-priority-mortar-spread-melee-recoil'; // 逐门优先装填、臼炮可调散布与近战反震。
SA.BUILD_SYS += '+stage-create-shortcuts'; // 控制台从关卡工作台或战役地图新增计划关卡，保存时登记稳定编号。
SA.BUILD_SYS += '+cockpit-pip-rules'; // 驾驶舱禁售；双人舱装车与首次剧情共用实际装配判定。
SA.BUILD_SYS += '+stage-create-budget-rollback'; // 新建关卡同时登记逐关预算（按设计稿序号每关 ×1.2），三份文件任一写失败都回滚；检查跳过占位空关。
SA.BUILD_SYS += '+evolve-route-after'; // 进化擂台按真实原点车预演后续主线计划关，并支持工作台交接。
SA.BUILD_SYS += '+side-mount-host-rules'; // 侧挂完整承托于装甲，装弹机只增强兼容宿主武器。
SA.BUILD_SYS += '+side-lines-martha'; // 支线系统（SA.Side，content.json SIDE_LINES）：拦路关 / 打完某主线关开放；支线战斗照常带回战损，首胜发固定奖励并缴获，赢过以后按重打；「玛莎的复仇」两关（用户要求 Opus 改）。

SA.BUILD_SYS += '+workbench-session-v1'; // 工作台按正式关卡或候选车目标隔离草稿与保存；移除旧关卡缓存回灌。
SA.BUILD_SYS += '+ai-styles-15'; // 十五种性格、统一等级目录及固定样本行为验收。
SA.BUILD_SYS += '+evolve-progression-diversity-v1'; // 逐关强度、解锁约束和形态多样性进化筛选。
SA.BUILD_SYS += '+armor-speed-cache'; // 装甲罚速随损毁刷新，避免逐帧重复遍历车身。
SA.BUILD_SYS += '+evolve-f32-heat-split-duel'; // 进化预热使用近似 f32 热量预测，最终复测按双向种子对并行拆包。
SA.BUILD_SYS += '+stage-stat-multipliers-no-zero-text'; // 关卡敌车四项倍率与零伤害数字过滤。

// 原点车出战失败时报告本关范围、违规部件与具体位置。
SA.BUILD_SYS += '+stage-deploy-diagnostics';
SA.BUILD_SYS += '+manual-stage-full-grid'; // 手工关卡车编辑、出战、进化席位与原点车统一使用完整 8×6 范围。
SA.BUILD_SYS += '+evolve-route-continue-diagnostics'; // 未达标候选保留并作临时参考继续后续关，运行完成与筛选达标分别报告。
SA.BUILD_SYS += '+stage-create-preserve-preview-rule'; // 新关首次保存复用已有预演预算，缺规则才补行，事务失败仍完整回滚。
SA.BUILD_SYS += '+evolve-authoritative-stage-record'; // 用户显式关卡奖励与历史解锁优先，旧预设不得重新注入已删除模块。
SA.BUILD_SYS += '+tool-budget-warnings'; // 工作台与擂台显示实际造价和生成预算，超限只提示不禁用手工席位。
SA.BUILD_SYS += '+evolve-required-reward-fallback'; // 多奖励随机构筑耗尽后用最简武器布局补齐奖励，并按真实章节定位失败。

SA.BUILD_SYS += '+evolve-budget-pressure-v1'; // 强度90%＋节约10%、预算指数罚及参考胜率罚，合法新变体向预算靠近。
SA.BUILD_SYS += '+full-workshop-grid'; // 新旧玩家车、关卡车与全部候选统一开放8×6大格，其他规则不变。
SA.BUILD_SYS += '+mail-load-6000'; // 仅锁甲骑士腿实例的最终承重固定6000kg，普通双足和其它变体保留原值。
SA.BUILD_SYS += '+biped-actions-knights-v1'; // 双足蹲跳、腿挂件、轻重腿与骑士机制；输入和外观由视觉层接入。
SA.BUILD_SYS += '+harpoon-ai-inward-pull'; // 鱼叉按质量向内收绳，AI 优先有效牵引并及时恢复其他火力。
SA.BUILD_SYS += '+harpoon-power-overload'; // 鱼叉材料决定强度，向外拉扯的富余动力超限后累计断绳风险。
SA.BUILD_SYS += '+knight-waist-exclusive-refit'; // 骑士腰胯侧挂、双足专属、功能改造与腿部承重换速。
SA.BUILD_SYS += '+ai-design-chapters-4-5'; // 第四、五章直接设计候选；工作台种子保留专项改造，新关草稿采用明确缴获提案。
SA.BUILD_SYS += '+release-through-ch2-05'; // 正式发布开放到第二章第五关，序章与第一章一并开放。
SA.BUILD_SYS += '+route-r1'; // 持续出征局、长地形、接力遭遇与隔离无画面模拟；资源和结算待 R2。
SA.BUILD_SYS += '+route-fuel-monitor-speed2'; // 基础底盘双倍速度、正式路线配置、实际煤水补给与热煤终止及节奏监控。
SA.BUILD_SYS += '+route-tuner'; // 正式后台可编辑出征节奏，预览节点时间并监控真实模拟，保存时校验路线数据。
SA.BUILD_SYS += '+route-r2-mobs'; // 出征起伏地形、小机械规则、下坡超速与上坡掉速、金属结算与最远纪录（用户授权 Opus 改，docs/expedition-fun.md §9）。
SA.BUILD_SYS += '+route-drive-through-pickups'; // 出征拾取开过去就捡（用户定），货物清单、被打爆丢一半、物资与遗迹件折算制作物资、难民记人数。
SA.BUILD_SYS += '+route-difficulty-director'; // 出发趟数与战力预算、真实胜率选敌、强度导演、轻度难度调整及过热全货返营。

// 并行预载启动配置和脚本，并在独立后台线程预热精确匹配的出征计划。
SA.BUILD_SYS += '+parallel-startup+route-preload';
SA.BUILD_SYS += '+impact-notify'; // 模块中弹、打中木箱时发只通知的 impact 事件（中弹声分子弹 / 炮弹），不改状态。

// 出征先开地图，后台完成真实敌车规划；地形按镜头可见块生成并复用。
SA.BUILD_SYS += '+route-map-first';
SA.BUILD_SYS += '+route-span-rubble-terrain'; // 出征地形：架空桥（span）、碎砖坡（rubble），r2 高度 ×1.7（用户要求），镜头过桥往下看。
SA.BUILD_SYS += '+i18n-en'; // 独立语言配置、英文文案、一键切换及按语言隔离作者保存。
SA.BUILD_SYS += '+i18n-flag-picker'; // 显示当前语言国旗，展开后明确选择目标语言并标记当前项。

// 出征返院取消静止等待；累计第二敌车送散热片；模块使用制作物资。
SA.BUILD_SYS += '+fast-yard-return+route-material-crafting';
// 共享温控水冷：低温停水、中温开阀、高温衰减，预测与认证 GPU 同步。
SA.BUILD_SYS += '+thermostatic-water-v1';
SA.BUILD_SYS += '+ai-jet-tension-impact-crew-v1'; // 可用选炮、近距喷射、真实受拉断绳、单次撞击与多人装填上限。
SA.BUILD_SYS += '+boss-challenges-v3'; // 独立进度，十五关首胜实物赠装，取消出征。
SA.BUILD_SYS += '+full-roster-v1'; // 六组手工挑战、额外挑战、分阶段动作与首胜保底。
SA.BUILD_SYS += '+text-checks-v2'; // 覆盖无开场剧情、精简免修提示和模块属性。
SA.BUILD_SYS += '+early-refit-impact-v3'; // 新档首件与旧档兼容、固定实时节奏、承重脱落与分层受击。
SA.BUILD_SYS += '+trial-roof-splash-v1'; // 双场试驾使用临时蓝图和固定种子，范围受损先核对命中时的顶甲。
SA.BUILD_SYS += '+trial-heavy-pierce-v2'; // 第二场重炮受转动惯性影响，击碎主体后按每件实际护甲逐层衰减。
SA.BUILD_SYS += '+trial-arena-v10'; // 仅双场试驾按主体判定、清除残架、记录飞掠和终结奖励。
SA.BUILD_SYS += '+trial-bounce-source-v12'; // 双场试驾的跳弹通知携带武器与射手，穿深、伤害和抽样不变。
SA.BUILD_SYS += '+chassis-support-v3'; // 底架被彻底清空后，摘下失去最后一个支点的部件。
SA.BUILD_SYS += '+campaign-audio-events'; // 开发版主线向声音层通知近失与跳弹弹源，不改变命中或破坏判定。
SA.BUILD_SYS += '+queen-opening-v1'; // 女王号序战、散件起步、乡野首胜与投降等待。
SA.BUILD_SYS += '+queen-lesson-v2'; // 实操教学完成才推进，贴边装填，保留举旗退场时间。
SA.BUILD_SYS += '+queen-load-v3'; // 巨炮五秒装填、幸存者钻出与退场时长。
SA.BUILD_SYS += '+pc-first-shot-v1'; // 桌面序战松手发射，乡野首战等待机枪首发。
SA.BUILD_SYS += '+pc-second-shot-v2'; // 桌面序战等第二发实弹，乡野机枪与小炮按实弹阶段推进教学。
SA.BUILD_SYS += '+park-biped'; // 封存双足旧车与专属件，按原场次换装履带和四足并更新首胜奖励。
SA.BUILD_SYS += '+loadout-mix'; // 分散固定对手的常规武器，按用途调整动力、冷却和挂件组合。
SA.BUILD_SYS += '+loadout-roles'; // 按接敌方式重配固定对手，差分机的同组侧炮按炮位接力。
SA.BUILD_SYS += '+uniform-ai-chassis'; // 同车对手统一底盘材质和腿型，不改工作台原稿与玩家蓝图。
SA.BUILD_SYS += '+load-speed-shop'; // 载重和供能分开限速，第四胜开放商店，升旗期间保留战场。
SA.BUILD_SYS += '+promotion-economy'; // 六次晋级逐档开放材料，统一战斗时限、武器价格和关卡奖金。
SA.BUILD_SYS += '+weapon-pricing'; // 武器分档定价，固定溢价不计入材料和维修成本。
SA.BUILD_SYS += '+armory-live'; // 十件车载装备、商店分批开放和独立锅炉熄火。
SA.BUILD_SYS += '+crown-nine'; // 冠军赛、独立可选胜场、商业复赛和旧进度迁移。
SA.BUILD_SYS += '+playtest-dec21'; // 海选实物、超额动力与装填、按装车顺序分配武器键、白旗结算。
SA.BUILD_SYS += '+entry-heat'; // 车间水冷教学和按实际热负荷预演。
SA.BUILD_SYS += '+league-pace'; // 海选整备金、晋级实物与商店分流，可选对手和赛季名单随胜场揭晓。
SA.BUILD_SYS += '+qualifier-tuning'; // 海选冲撞、首组可选对手、高抛炮供能与赛前维修存档。
SA.BUILD_SYS += '+dock-tuning'; // 码头晋级前的商业赛、精英赛与多炮齐射压力。
SA.BUILD_SYS += '+claim-repair'; // 没有维修按钮的战役胜利战报随结算领取关卡免修。
SA.BUILD_SYS += '+dry-cooling'; // 默认对手冷却水用尽后按自然散热速度调整复火间隔。
SA.BUILD_SYS += '+late-drive'; // 双方失能时保留蓄汽反击、贴身撞锤和可恢复的驱动。
SA.BUILD_SYS += '+jet-return'; // 喷射车过热短撤，水冷恢复后重新接敌。
SA.BUILD_SYS += '+steel-round'; // 钢材阶段的烟囱、公爵和棉花包首胜实物。
SA.BUILD_SYS += '+crew-groups'; // 按可用武器型号统计出战分工，区分炮组和装填人数。
SA.BUILD_SYS += '+crew-heat'; // 副驾驶暂停高温击发，手操和装填不受影响。
SA.BUILD_SYS += '+clock-score'; // 有画面的战斗也把超时裁决的原始分数交给战报。
