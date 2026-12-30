# 蒸汽竞技场架构与改动边界

适用于 `main` 当前源码与 2027-03-26 Steam 计划。制作人查功能边界用本页，开发排期看[看板](board-astra.md)，实际流程看[前期体验](early-game-plan.md)，外部作者只需 [MOD v1 公开规范](../modding/README.md)。协作与提交以[协作规则](collab.md)为准。

## 先决定改哪里

**玩法优先。** 先看玩家能否看懂一次命中、愿不愿意再试一种装法。远征深化从现役荣誉突围与商业压力赛继续，旧出征和自动进化都已退出运行链。浏览器预览、开发工具和离线模拟共用正式规则。

| 可继续演进 | 首选入口 | 改动时需要守住 |
|---|---|---|
| 零件间的过热、超压、连锁殉爆、后坐推进 | [零件](../js/modules.js)、[战斗步](../js/battle.js)、[命中反应](../js/battle-effects.js) | 用真实零件和施加来源结算，明确先后、终止条件及归因。已有直击、爆风、支撑脱落只算一次 |
| 12 场突围的目标、危机、波次与配合 | [签位与节奏](../js/gauntlet.js)、[杂兵](../js/battle-mobs.js)、`initLongBattle`、`convoyAim` | 增援从画外进场，保留前后夹击、五秒喘息和补给。兵力、弹量、车数和机关一起压测 |
| 僚机与多车协同 | `allies`、`enemies`、`unitId`、`setWingMode` 及 [突围画面](../js/gauntlet-view.js) | 每车有自己的朝向、驾驶席、武器组与接地。阵营只决定敌我，不能拿主车替其他车算受击、渲染或结算 |
| 转身与纵深 | [行驶姿态](../js/dynamics.js)、[车辆绘制](../js/battle-view.js)、[独立转身页](../tools/turn-lab.html) | 先验证轮廓、遮挡和动作。转身耗时、碰撞、射击窗口、输入与跨纵深命中仍待制作人决定 |
| 新场地、新模式 | `challengeEntries`、`createBattle`、`evaluateObjectives`、[地形](../js/terrain.js)与[破坏](../js/terrain-damage.js) | 场地提供几何，模式提供阵容与目标，弹道、碰撞和结算复用现役入口 |
| 创意工坊、玩家素材 | [公开格式](../modding/README.md)、[校验器](../js/mods.js)、[会话](../js/mod-runtime.js) | 每包独立，公开字段、示例、机器契约和可执行检查同时更新 |
| Electron、Steamworks、试玩裁剪 | [平台边界](../js/platform.js)、[引导](../js/bootstrap.js)、[配置](../js/config.js) | 原版核心可独立保护。主进程只向业务提供必需的数据操作，外部包没有系统能力 |

### 冻结区和强制禁令

1. **严禁代理自行编写、修改或新增任何玩家可见文字与剧情文案。** 所有语言、数字、标题、提示、教学、剧情、旁白、素材及原触发都在保护范围内。只修已证实的接口错误。发现正文不符记录在看板，按 [AGENTS.md](../AGENTS.md) 等待制作人明确指定。
2. **`config/stage-cars.json` 是制作人专属原件。** 仅由制作人在[工作台](stage-editor.md)操作写入。代理校验使用只读原件或仓外副本，不按模拟结果自动改车。
3. 保护序战、首车组装、新档前三战加三轮海选、34 个主线关号、13 个额外挑战、4 次主线穿插和固定 1 倍速。首胜、重打、票据、金钱与实物不能重复入账。关号、连续胜场和冠军游标分开计数。
4. 保护底盘接地、防误翻、真实失衡倾覆、溜坡、推滑、碰撞与模块受击反馈。保留放大的杂兵、密集火力与既有像素画、音频资产。不换引擎，不把整张车图做平面拉伸冒充立体转身。
5. 规则随机流、正式存档、发行内容边界和 MOD 的纯数据限制禁止绕行。无关重构必须保持同版本同引擎、同条件的战报一致。若后续玩法明确要改变结果，先约定受影响的场景与新预期，保留其余对照。

## 从启动到结算

```text
index.html → release / orient / platform / config → bootstrap
           → 标题与语言 → 正式读档 → 战斗 → 车间及其他页面
                                       ↘ 独立订阅会话
config/*.json → 现役目录 → 车辆与编队 → 战斗副本 → 战报 → 验签 → 正式保存
                                      ↓
                              事件、姿态与镜头 → 画面 / 声音
MOD 目录 → 数据检查 → 资源解码 → 独立会话 → 同一战斗规则 → 演练战报
```

### 入口和依赖

[index.html](../index.html) 登记脚本及分组。`bootstrap.js` 先按 `data-sa-entry` 运行基础脚本，等宿主就绪，再按标题、`save`、`play`、`workshop` 分组执行。首访可先看到标题和序战，回访、直达试驾和工具页各有实际加载次序。`js/build-sys.js` 与 `js/build-vis.js` 各只记录当前标记，`js/main.js` 拼成 `SA.BUILD`。`SA.RULES_VERSION` 供数值工具识别规则。

- `SA` 是内部命名空间。新增共享服务要在实际消费方之前注册，包括单独打开的工具页。必需服务缺失时让启动或检查明确失败。只在该运行环境确实允许缺席的能力上用可选链。
- [无画面宿主](../tools/game-runtime.js) 为 Node 提供隔离内存和正式规则。`entry.execute` 重放真实 HTML 中的脚本顺序。[契约检查](../tools/runtime-contract-check.js) 覆盖首页分期、数值页、后台、试播与拼装台、两个实验室，核对服务成员、选定接口实参数量与界面模板占位符。动态键和事件仍须跑专项与浏览器。
- 舞台、模块、规则、界面模板和正文从 [config](../config/) 读取。`SA.I18n.locale` 是当前语言。`SA.Config.text` 负责正式模板，`SA.Text` 负责作者覆盖。显式语义绑定优先，页面覆盖用完整页面键和稳定行标识。不得按地址后缀把他页的稿件套到当前页面。

### 状态和内容归属

| 层 | 所有者与数据约束 |
|---|---|
| 正式规则 | [modules.js](../js/modules.js) 读取型号、材料和变体。[vehicle.js](../js/vehicle.js) 负责占格、层、车体、射界、乘员、热预测、承重与支撑。`SA.isActivePart` 排除退役件，封存双足仅留在授权设计和实验场景 |
| 赛程与实物 | [camp.js](../js/camp.js) 按作者关号、联赛配置和手工车合成签位、奖励与解锁。[state.js](../js/state.js) 管理玩家资产、车间操作、票据、蓝图和结算。可买、已有、已装、已领取分开核对 |
| 页面 | `arena.js`、`editor.js`、`blueprints.js`、`camp-ui.js` 调用规则接口。`story.js`、`tutorial.js` 保留已有内容与触发。界面不自行发奖、改票、赋予专精或推导弹着 |
| 战局 | 每次 `deploy` 从 `SA.V.battleCopy` 生成战斗副本。正式出战方才可按条件继承专精。`startState` 与 `beginSimulation` 共享场景、布阵和固定步，主档只接受正式且验签成功的结算 |
| 表现 | `battle-view.js` 接受镜头、姿态和事件，负责输入与绘制。`sprites.js`、`legs.js` 采样像素帧。`battle-audio.js` 与 `audio.js` 管理声音。地形的碰撞与破坏记录由规则更新，美术按实际状态取样 |

### 战斗步和表现时钟

1. 先处理暂停、投降及已定局的留场，再推进场地、签位、杂兵与持续状态。`controlDrivers` 处理玩家输入、僚机和 AI。
2. `advanceVehicles` 和 `resolveContacts` 处理动力、悬挂、障碍与车车接触。`collectMetrics` 只记录结果。镜头和预瞄使用同一套世界坐标。
3. `advanceProjectiles` 与 `resolveImpact` 使用真实扫掠和弹着。先结清原有直击和爆风，再依声明顺序处理效果。地表改变时只重取支撑。刷新目标和复活后由 `evaluateObjectives` 判定胜负。
4. `emit` 发送战斗事实。粒子、飘字、弹迹与声音独立取样，计时器归各自的画笔。`BattleEffects` 只收本局能力，持续伤害按实物跟踪。`ModView` 只消费表现事件，震屏和顿帧不改战斗步长。
5. 正式开战建立本局随机流。离线模拟与分帧预览在 `try/finally` 内借用战局和种子随机源，嵌套或抛错时也要归还。禁止从粒子、音频、素材就绪或绘制次数决定规则随机抽样。GPU 仅供离线工具做已认证的计算，边界不确定时回到 CPU 复算。

### 底盘、朝向与转身

`side` 表示阵营，`spawnSide` 表示入场边，`facing` 是车头的世界方向，只有 +1 和 −1。缺省朝向由出生边确定。编队中的每台车可显式指定朝向。炮位 `facing` 相对车头，乘上车身方向得到世界射向。耳轴、炮口、预瞄、警戒与实弹一起验证。镜像不更改零件坐标、控制权、火控分组或归因。

`SA.Dyn.beginDrive` 记录步前位置，`commitDrive` 取接触和边界修正后的实际位移，按朝向与牵引比例累计。离地、重布车不计入行驶。反向累计到 0.75 像素才确认换向，保留微小余量。四足按固定 16 像素半步取样，支撑期抵消车身位移，停车只收抬脚高度，多节相邻底盘交替。分段地形的真实锁足由接地求解器提供。

入场画面用 `drivePose(car, { offset, speed })` 将相对停靠点的实际偏移叠加到同一里程。偏移归零后还给实战原姿态，不回写物理坐标。履带链节与轮辐沿同一方向连续取帧。真实打滑、空中悬挂和受撞被推仍按物理表现。

[转身样机](../tools/turn-lab.js) 取 `garden.4` 与 `deep.1` 的正式装配，逐件投影像素侧面、补绘前后面，以局部深度遮挡，六秒转过半圈。它不加载战斗或存档。当前没有把转身中间角写入主战斗。以后如接入，应先确定转身支点和占地，再验证朝向切换帧、炮管遮挡、瞄准与碰撞，最后讨论远景火线。

## 存储与平台契约

当前主档和个人蓝图库是两个独立槽。`SA.Platform.storage` 在网页使用本机存储。桌面宿主可只为这两个槽提供同步镜像，其他偏好与作者资料留在本机。

| 数据 | 读取和写入约束 |
|---|---|
| `steam_arena_save_v4` | `formatVersion: 4`。空槽才自动建档。读取与保存核对进度、车体、实物、层和库存。保存前比对最近读取的原串，跨页或云端更新后拒绝覆盖。坏档保留原件，主动重置先写独立备份并逐字回读 |
| `steam_arena_blueprints_v2` | 具名布局配 `name`、`at`。库里存在坏记录时其余可读，原库禁止覆盖。近期记录另存。蓝图只描述装配意图，应用时仍按库存、实物身份、权限和价格执行 |
| `SA3:` | 分享仅接受规范 UTF-8 JSON 的 Base64，使用 `cells[].row / col / part`、允许的身份、火控和车体字段。无库存与改造收益。断链草图可在本地继续修，分享时整张拒绝 |
| 工作台与试车 | 设计槽独立，`SA.CampUI.workbenchTrial` 经本机 `SA.Platform.keys.trial` 向 `#sandbox=workbench` 交接单车副本。核验地形、策略、实物身份和装配往返，损坏时不导入。自由赛进入时隔离内存，离开后还原同一个正式对象。实验室不加载 `SA.S` 与 `SA.Story` |

不读取或迁移旧存档与历史蓝图，旧键由用户自行保留。坏档保护和当前格式的重载校验是现役功能。主档、个人布局、作者关卡车与 MOD 图纸各有独立入口，不能把其中一份直接当成另一份执行。

### 桌面宿主 v1

[platform.js](../js/platform.js) 只认启动前由可信预加载层提供的 `window.SA_STEAM`，协议版本必须为数字 `1`。以下能力可选。网页预览无需桌面桥。

| 操作 | 约定 |
|---|---|
| `ready()` | 启动前完成本地镜像准备和云端冲突处理。应等待的异步结果由引导层接收，不在战斗步中请求网络 |
| `storage.getItem(key)` | 同步返回字符串或 `null`。只转发正式两槽。读取错误不得伪装成空档 |
| `storage.setItem(key, raw)`、`storage.removeItem(key)` | 可信宿主先确认镜像操作，再同步返回 `true`。拒写、异常或误返回 Promise 都不能报告成功 |
| `readConfig(name)` | 仅接受配置名，返回本构建的 JSON 原串。可以在宿主内部解保护。提供此操作后，缺件直接失败，不向网络补取完整内容 |
| `subscriptions()` | 交付包数组，每项只有 `manifest` 原文及 `files` 映射。文本用字符串，二进制用 `Uint8Array`。`SA.workshopReady` 独立返回挂载会话，迟到或失败不阻塞正式开战 |
| `syncProgress(progress)` | 用已持久化的 `chapter`、`stage`、`completed`、`championships` 对齐成就。重复同步须幂等，失败不影响本地存档。后续按已核准的成就清单补事件 |

[平台模拟](../tools/platform-check.js) 覆盖宿主形状、镜像写入、保护配置和进度通知。当前仓库没有 Electron 二进制、Steam SDK、账号鉴权或实机云冲突处理。未来桥接要在主进程校验调用来源、参数和订阅根目录，保持上下文隔离、关闭渲染进程 Node 权限。禁止把通用 IPC、任意文件路径或执行入口暴露给页面。

## MOD v1 边界

**对外稳定的是数据格式。** 对外发布[清单 Schema](../modding/mod-v1.schema.json)、[像素图 Schema](../modding/texture-v1.schema.json)、[官方模板](../modding/examples/)、`mod-validate.js --catalog` 和[制作说明](../modding/README.md)。作者无需接触引擎、`SA`、内部格子数组或脚本加载顺序。`formatVersion` 控制格式，`version` 控制作者自己的内容修订。破坏性变更须使用新格式号。修改公开字段时同步校验定义、生成的 Schema、说明、正反样例与实际行为检查。

1. **可信读盘。** [离线入口](../tools/mod-validate.js) 只在选定目录枚举 `mod.json`、`textures/` 和 `sounds/`，校验目录、文件身份与大小，拒绝链接、越界、特殊文件和额外文件。[浏览器试验场](../tools/mod-lab.js) 只接收用户拖入的目录句柄并核对归属。桌面端须在受控目录完成同等检查，不能信任清单给出的路径。
2. **纯数据检查。** [mods.js](../js/mods.js) 拒绝未知字段、错误类型、重复键、越界和跨包引用，校验火控、尺寸、像素表、波次、文字键与参数。媒体由 [mod-media.js](../js/mod-media.js) 检查格式、字节和解码预算。禁止外部脚本、HTML、SVG、动态求值、远程资源或原生模块。外部文字只进纯文本节点或画布，严禁使用 `innerHTML`。
3. **建车与解码。** [mod-runtime.js](../js/mod-runtime.js) 通过当前交付的官方目录和正式车间规则验证装配。离线 `mount` 检查结构与容器，浏览器 `prepare` 再逐包实际解码位图和 WebAudio。完整合格后再判重。同 ID 的合格包全部隔离，坏包不会顶掉同名好包。`diagnostics` 给出包、文件、字段路径、期望及原因。一个坏包不阻止读取其余有效 `packs`。
4. **作用域。** `SA.PartVariants` 以实物为键绑定派生属性与素材，战斗副本显式传递绑定。`SA.Gauntlet.customPlan` 把作者波次绑定到本局签位。`session.text` 只在指定包和语言查纯文本，缺项回退原语言。原版目录、原稿、经济与主存档不接收 MOD 内容。
5. **运行与释放。** `session.simulate` 返回独立战报，开发预览 `session.preview` 可附着画布。命中支持灼烧、冷却、冲量、分裂和地形变化。数值与表现分别配置。分裂只有一代，扩展火力在途容量 2048 枚，声音并发 24 路。加载失败保留原预览，运行异常摘除出错包，退出时释放位图、声音和句柄。拖入连续换包时只允许最近一次请求接管。

目前可制作装甲、武器、功能件、贴图、涂装、音效、蓝图、对手、场地组合、三段增援和社区语言。关卡选用当前目录的场地，功能件继承指定原型，命中效果从已登记的积木组合。新地形生成算法、AI 行为、全局翻译替换、战役发奖和任意脚本均不属于 v1。浏览器正式战役不会自动启用订阅。可玩挂载由独立实验室和模拟入口验证。

## Steam 交付边界

本页承接制作人的本地 `RELEASE_STRATEGY.md`、`TECH_SECURITY_CHECKLIST.md` 与 `MARKETING_SOP.md`。原始经营、预算和宣发资料保留本机。计划日期变动由制作人更新，看板只记录工程影响。

| 时段 | 工程重点 |
|---|---|
| 至 2027-01-24 功能冻结 | 优先首玩十五分钟、12 场突围、僚机与零件反应。定稿工坊字段和成就清单，验证最小桌面壳。转身先看样机 |
| 01-25 至 02-28 内容封板 | 评估字节码、Electron Fuses、受保护规则和必要的核心保护。接入云档、成就与工坊。完整、Playtest 和 Demo 从同一主线按目标物理裁剪，分别核对包清单、授权和截止策略 |
| 03-01 至 03-03 提审窗口 | 在本机经 Steam 启动，至少运行五分钟，核对初装、离线、退出同步、覆盖更新和坏订阅。预留返修与复审时间，目标 03-26 正式上架 |

发行边界依靠实际交付的资源集合。打包时排除作者工具、调试入口、内部文档、测试和未授权章节、素材及其引用。`SA.RELEASE` 只约束可用接口，不承担物理裁剪。核心规则和官方配置可独立保护，外部格式与模板维持可读。当前提供简体中文和英文，繁体中文仍属发行目标。对外素材取自真实可交付玩法，验证页只供制作人评估。保留授权记录，未经明确同意不外发源码或包体。

<a id="checks"></a>

## 放行检查

在仓外留存修改前后的同条件战报，使用同一引擎分别比较 Node 与 Chrome。两者的浮点路径可能不同，不能混用基线。主循环计时包含规则、绘制提交与仪表，不包含 GPU 执行完成和显示刷新。实际结果与未覆盖项记在[当前看板](board-astra.md)。

| 改动 | 必查 |
|---|---|
| 所有提交 | 改动 JS 逐一 `node --check`，`runtime-contract-check.js`、`i18n-check.js`，检查实际加载、原文、触发、链接及关卡车原字节 |
| 新档和状态 | `opening-state-check.js`、`opening-duel-check.js`、`first-stage-fix-check.js`、`league-rewards-check.js`、`save-isolation-check.js`、`share-audit-check.js`、`platform-check.js`、`release-check.js`，浏览器实际开火、重载和六场衔接 |
| 战斗规则与赛程 | `boss-challenge-check.js`、`challenge-playthrough-check.js`、`tools/sim.html` 的 34 关 136 局、`gauntlet-sim-check.js` 的 1008 局、`gauntlet-horde-check.js` 的 63 局。核对所有战报字段、超时、未决、非数值及同种子音画开关 |
| 车辆和画面 | `chassis-motion-check.js`、`drive-motion-check.js`、`terrain-support-check.js`、`mobs-and-firecontrol-check.js`、`battle-visual-effects-check.js`，实车入场、反向、刹停、坡面和双节锁足，图集、试驾、`turn-lab-check.py` |
| 密集战斗 | `battle-performance-check.py` 四车 80 兵与 `gauntlet-horde-browser-check.py` 12 图五车。P90 须远低于 16.67 ms，单列冷启动、最长帧与工况 |
| MOD 公开协议 | `mod-check.js`、`mod-media-check.js`、`mod-runtime-check.js`、`mod-mechanics-check.js`、`mod-media-browser-check.py`、`mod-lab-check.py`。外部作者只读公开材料构包，覆盖坏包、重名、越界、缺字段、资源、运行异常、异步换包及主档原串 |
| 编辑器与服务 | 用临时副本跑 Python 服务测试与工作台浏览器专项。核对编辑、撤销、断网重试、冲突、跨页和原件保护。提交前另查 Git 暂存路径 |

命令在仓库根目录执行，表中脚本均在 `tools/`。浏览器、触摸模拟、自动解码与数值检查各有证据范围，真人操控、真机触屏、试听及正式 Steam 验收另记。
