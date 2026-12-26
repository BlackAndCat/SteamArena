# Astra 后续审查分级清单

这份清单记录 Gemini 既有改动中尚未完成逐项复核的内容。代码存在不等于效果已经可信，除非条目同时有代码证据、自动化回归和必要的实机观察，否则保持“待复核”状态。

## P0 · 先确认能不能安全运行

这些项目一旦失败会造成崩溃、流程卡死、规则污染或玩家无法继续战斗。每轮修改后优先回归。

- [x] 车间画布坐标缓存先声明，`fit()` 失效后重新获取，避免 `cachedRect` 未定义导致车间首帧或窗口旋转崩溃。
- [x] 铁匠铺免费修车卡的关闭、Esc、背景点击和完成回调各只触发一次，并且修车后能继续出战。`smithyRescue()` 使用幂等回调门，五处接入点和首关回归通过。
- [x] 战役第一关从新档进入、瞄准、开火、命中、结算和回车间完整走通。首关隔离检查模拟了新档、推进和开火，开场输入链路通过。
- [x] 视觉和音频事件不得改变 `js/battle.js` 的随机流、碰撞、弹道、经济、存档和胜负判定。车辆临时字段只挂在战斗对象上，顿帧已改为画面冻结，规则层事件只增加路线元数据与正确归属标记。
- [x] 静音、低音量和音频上下文未启动时，任何声效路径都不得抛异常或绕过用户音量设置。`subBoom` 在静音、主音量、SFX 为零和 45ms 同场节流时短路，Web Audio 一次声部上限为 18，代码级回归通过。
- [x] 场景前景柔化改为 `fastSoften()` 后，发现 rural/qual 仍保留旧的两参数调用，会在首次绘制前景时产生无效画布参数。已在 `js/scenes.js:846,1689-1691` 统一传入尺寸和绘制回调，三种前景首次创建路径通过语法检查。

## P1 · 优先查清并修复明显缺陷

这些项目会让功能表面存在但战斗中不生效，或造成明显的方向、坐标、接口和性能问题。

### 武器手感与音效

- [ ] 对照 `config/modules.json` 的 29 种武器和近战件，逐一确认普通战役主线、`steelImpact`、开场和试驾分支没有提前返回吞掉 STROKE、MELEE_FEEL、抛壳、火花、弹坑、顿帧和低频反馈。
- [x] 武器基础音高已收敛到 0.9～1.1，包含巨炮特殊路径和霰弹机构声。仍需在连续射击与大混战中听感复核。
- [x] 检查 `subBoom` 的节流、SFX 音量、静音和多声部上限，确认不会破音、突然无声或越过音量设置。已将首声时间戳初始化为负无穷，避免音频上下文刚解锁时前 45ms 的第一声低频被节流丢弃，后续仍待实机试听。
- [ ] 检查开火、命中、破坏、脱落、撞击、击毁与画面事件一一对应，不能因同帧合并漏声或重复播报。

### 永久残骸与碾压物理

- [x] 最终炸散残骸保留车辆路线层，残骸绘制按路线层贴地。已补充残骸上限循环淘汰和缓存 LRU。
- [x] 核对敌车镜像后车头、车尾压过残骸时的抬头方向。`drawVehicle()` 在敌车水平镜像前对 `_crushTilt` 取反，车头压上残骸时与玩家车保持同一世界抬头方向，路线层残骸按桥面地面采样。
- [ ] 检查六类残骸的落地高度、旋转、压扁缩放、焦痕、水渍、烟尘、永久留地和被淘汰边界，确认没有悬空、钻地、遮挡关键目标或超出上限。
- [x] 检查 `WRECK_SPR_CACHE` 的命中、淘汰、销毁和不同性能档位切换，缓存上限为 72，命中后更新 LRU 顺序，残骸数量按性能档位循环淘汰。贴图使用带透明留边的逻辑中心锚点，避免炮管和悬挂被裁切。

### UI、输入与移动端

- [ ] 核对商店框架详情、专精升级树、出战徽标、铁匠小卡、武器键装填格、装弹机角标和顶部挑战微条的空值、回调、文案及中英文布局。
- [ ] 覆盖桌面、触屏竖屏、触屏横屏、刘海安全区和极窄屏，检查遮挡、滚动、按钮点击区域、Esc 和返回链路。
- [x] `SA.nav()` 导航时改用 `SA.UI.hideModal()` 清理旧弹窗回调，避免外部跳页后迟到执行上一张战报的 `onDismiss`。
- [x] 车间拖拽、平移、缩放在窗口缩放和手机旋转后重新取坐标。`fit()` 失效缓存，拖拽坐标最多每 250ms 读取一次布局。

### 性能正确性

- [x] 场景纹理上下文不再声明 `willReadFrequently`，近景遮挡框数组改为复用。
- [x] Web Audio 一次性声部结束时主动断开节点和回声发送节点。
- [x] 循环音停止后也主动断开源、低通、增益和声像节点。`js/audio.js:941-949` 增加 `onended` 回收，避免多场切换后旧音频图残留。
- [x] 战斗停止时主动断开卷积回声的 `room/tail` 节点，避免只清空引用而让无源节点继续挂在音频总线上。修改位于 `js/audio.js` 的 `stopEffects()`。
- [x] 多车场景阴影按车辆 `routeLayer` 采样高架地面，避免桥面车辆阴影落到下层地面。修改位于 `js/battle-view.js:2600`。
- [x] 高频开火与场景绘制路径移除 `nearestCar()` 的临时合并/排序数组，并复用多车背景列表，降低连射和多车画面的短生命周期分配。修改位于 `js/battle-view.js:311-330,1380-1390`。
- [x] 伤害飘字的逐帧 `filter/map/[...].sort()` 已改为原地压缩和两个共享缓冲，保留 `B.dmg` 数组身份，不改变伤害合并或避让顺序。修改位于 `js/battle-view.js:810,3531-3540`。
- [x] 喷流索引按武器键复用对象，高抛扇形的基础射线、边界射线和多边形边界数组复用，且不改变采样点、碰撞结果或绘制顺序。修改位于 `js/battle-view.js:807-809,1885-1905,4120-4180`。
- [x] 伤害飘字直接传入原始命中对象和文本值，去掉每次命中都复制的展开对象。只减少表现层临时分配，不改变数字合并键和伤害值。
- [x] 近景遮挡判断框和车间猫球部件矩形已复用，避免每个近景对象、每个编辑器重绘帧新建临时对象。修改位于 `js/scenes.js:2923-2931`、`js/editor.js:3694,3715-3730`。
- [x] 奖励揭晓短音在 `onended` 主动断开振荡器和增益节点，降低反复揭晓时的音频图残留。修改位于 `js/audio.js:1028-1030`。
- [x] 独立工具页抽取 `drawFan()`、场景前景函数时不再依赖未注入的闭包缓冲或 `fastSoften()`，正式战斗仍走共享缓冲和单步柔化。`preview-fan-check.js`、`qualifier-depth-check.js` 已恢复通过。
- [x] `SA.nav()` 在没有 `#modal` 的轻量测试壳或极简页面中安全清理旧弹窗，`hideModal()` 对缺失节点和 `classList` 做空值保护。`cockpit-pip-check.js` 已恢复通过。
- [x] 鱼叉和流体武器的绘制热路径复用活动集合与喷流索引，残骸收链、喷流历史紧缩和最远点扫描不再每帧创建过滤/映射临时数组。
- [x] 高抛影子、瞄准扇形和无散布落点绘制复用筛选数组并移除落点坐标映射临时数组，减少女王/寡妇和高频瞄准路径的短命分配。
- [x] 鱼叉链和水束装备绘制复用双方车辆缓冲，去掉持续武器每帧的 `[B.p, B.e].filter(Boolean)` 分配。
- [x] `drawWorld()` 的 `sideBox()` 临时结果改为复用输出对象，避免多车每帧重复创建边界对象。修改位于 `js/battle-view.js:2613,5172-5182`。
- [x] 修正多车缓存“清零后再取对象”导致的假复用。场景车辆描述保留对象槽位并只截断有效长度，绘制车辆排序项按索引复用，避免多车画面每帧重新分配描述对象。
- [x] 复核 `nearImg` 单图 GPU 缩放、`vignette` 256×144 拉伸、离线柔化首次创建时延和边缘清晰度。近景已实际切到单步低分辨率缓存，绘制阶段 GPU 放大，暗角使用 256×144 缓存。没有实机肉眼结论。
- [x] 复核主画布 `alpha:false`、移动端 DPR 1.5 / PC DPR 2 上限、Zero-GC 紧缩、FPS 稳帧器和编辑器 24 FPS 节流没有破坏透明合成、旋转坐标或交互响应。代码级与现有回归通过，GPU 实机检查因 DevTools Runtime 权限失败，没有实机结论。
- [ ] 继续扫描移动端和 PC 端每帧分配、强制布局、重复贴图创建和未释放的音视频节点。

## P2 · 后续体验调参与长尾优化

这些内容不应阻塞基本流程，安排在 P0/P1 稳定后，以固定场景、固定种子和实机观察为依据处理。

- [ ] 调整顿帧毫秒、残骸弹跳幅度、后坐力、镜头震动、火花密度、雪泥粒子量和低频混音，确保重击有层次且不会连续卡顿。
- [ ] 试听单发、连续射击、近战混战和结算尾声，记录不同设备和音量档位下的刺耳、遮蔽、无声和尾音残留。
- [ ] 比较农村、资质赛、桥面、斜坡、隧道和雪地的前景柔化、暗角、遮挡裁切、DPR 缩放和像素清晰度。
- [ ] 复核车间猫球、拖拽预览、装件闪光、损坏提示和战报折叠在 24 FPS 节流下的主观迟滞。
- [ ] 记录 PC 与真机试玩反馈，再决定是否微调默认性能档位和粒子数量。

## 本轮新增审查记录

- [x] P1，多车碰撞事件曾在 `js/battle.js:1937,1949` 固定写入 `p:true`，2v2 中不包含玩家主车的碰撞会错误走玩家侧音画方向。现按碰撞对是否包含 `B.p` 标记。
- [x] P1，`js/battle.js:2132` 曾把所有撞锤和骑士臂写成玩家侧。现按攻击车 `isP(s)` 标记。
- [x] P1，`js/battle-view.js:6344-6350` 曾用顿帧时间扣减 `step()`，会让碰撞、弹道和资源结算随特效变化。现完整推进规则时钟，只冻结顿帧画面。
- [x] P2，`js/scenes.js:2787-2793` 原先声明单步柔化却仍调用三画布 `soften()`。近景已改用 `fastSoften()`，首次创建只保留低分辨率源图。
- [x] P2，升级树和重装甲改造新增的双语短文案已移入 `config/ui.json` 与 `config/lang-en.json`，i18n 键检查从 1522 项扩展到 1559 项并通过。

## 当前只读回归快照

- 通过：全部 302 个 JS `node --check`、`git diff --check`、`i18n-check`（1580 键）、首关开火、战斗审计、战役音频、近战规则、巨炮、高抛弹道、模拟存档、武器键、赛事经济、工作台改造/会话、加载速度、预览扇形、场景景深和驾驶舱导航检查。
- 全仓 123 个 `*check.js` 中当前 69 个通过，54 个失败。失败按性质分级如下。
  - 环境或已停用工具：`author-content-check.js`、`release-check.js`（`tools/out/release/config` EPERM）、`gpu-check.js`（DevTools Runtime 超时）、`terrain-loading-check.js`（子进程未带 `safe.directory`）、`loading-check.js`（VM 未注入 `URL`）、`evolve-gpu-settle-static-check.js`（缺少真实 trace）。
  - 已停用进化生成器或旧进化基线：`evolve-arena-check.js`、`evolve-boss-diagnostics-check.js`、`evolve-budget-ui-check.js`、`evolve-catalog-check.js`、`evolve-chapters-check.js`、`evolve-check.js`、`evolve-extra-generations-check.js`、`evolve-final-duel-check.js`、`evolve-first-stage-check.js`、`evolve-gpu-heat-f32-check.js`、`evolve-locked-check.js`、`evolve-manual-authority-check.js`、`evolve-memory-check.js`、`evolve-origin-diagnostics-check.js`、`evolve-parallel-validation-check.js`、`evolve-parent-adaptation-check.js`、`evolve-pinned-check.js`、`evolve-precision-sampling-check.js`、`evolve-progress-check.js`、`evolve-progression-check.js`、`evolve-route-check.js`、`evolve-route-continuation-check.js`、`evolve-seed-retention-check.js`、`evolve-selection-check.js`、`evolve-side-host-check.js`、`evolve-stage-rules-check.js`、`evolve-workers-limit-check.js`。这些脚本仍引用已取消的进化流程或旧模块池，未作为视觉优化回归结论。
  - 规则、平衡或旧夹具待专门复核：`ai-rush-check.js`、`ai-style-check.js`、`battle-repair-check.js`、`biped-battle-check.js`、`biped-check.js`、`campaign-replay-check.js`、`challenge-playthrough-check.js`、`direct-fire-check.js`、`evade-replay-check.js`、`heavy-trial-check.js`、`module-family-check.js`、`module-function-check.js`、`opening-comic-check.js`、`opening-state-check.js`、`prologue-plate-check.js`、`queen-pressure-check.js`、`rookie-ai-check.js`、`showpiece-check.js`、`stage-metadata-check.js`、`stage-settlement-check.js`、`stage-stat-multipliers-check.js`、`street-economy-check.js`。它们的失败分别落在 AI 冲锋/规避、双足与高抛炮摆放、商业赛投注、挑战平衡、直射炮友谊赛条目、巨炮试验齐射、模块描述和屋顶判定、序战素材/配置、女王副驾驶选炮、街头赛收益及旧测试注入接口，尚未证明由本轮表现层或性能改动引入。
- 当前没有把上述 54 个失败写成“已修复”或“基线确定”。历史版本对照在当前 Windows 沙盒被 `safe.directory` 权限阻断，因此保留“归因未完全确认”，不擅自修改规则配置、用户专属关卡车或旧测试夹具。

## 验收规则

每个条目完成时记录触发条件、实际影响、修改文件、自动化命令和必要的实机结论。没有实机条件的条目只能标为代码级通过，不能写成手感已验收。任何规则层改动都要额外运行战役模拟和首关开火检查，任何视觉层改动都要运行相关画面回归和 `node --check`。
