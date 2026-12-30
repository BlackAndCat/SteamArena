# 蒸汽竞技场 MOD 格式 v1

在游戏源码根目录使用 Node.js 运行下列命令。只需一个 MOD 目录，无需安装依赖、启动服务器、运行 Steam 或加载作者脚本。

```sh
node tools/mod-validate.js modding/examples/brassworks
node tools/mod-play.js modding/examples/brassworks duel scout
node tools/mod-play.js modding/examples/brassworks advance scout
node tools/mod-validate.js --catalog
```

`mod-validate.js <目录>` 读取并校验一个包，核对依赖、车辆和场地。成功时输出 `ok`、`id`、`version`。加 `--catalog` 时无需指定目录，返回当前版本的 `parts`、`hulls`、`terrains`、`fields` 和 `messages`。先查目录，再选零件、车体和场地。

`mod-play.js <目录> <关卡 ID> <玩家蓝图 ID>` 每次从磁盘重新挂载整个包。两个 ID 分别取自同一份 `mod.json` 的 `stages[].id` 和 `blueprints[].id`。对手由关卡的 `enemy` 决定。种子固定为 48。只含配色或语言的包可以单独校验，演练还需可出战的蓝图、对手和关卡。

成功时，标准输出为一个 JSON 对象，字段如下。命令行只报告模拟结果，不绘制涂装或切换界面语言。

| 字段 | 含义 |
|---|---|
| `ok`、`mod`、`stageId`、`playerId`、`seed` | 挂载和模拟是否成功，以及本局实际使用的包、关卡、玩家蓝图和种子 |
| `winner` | `p` 表示玩家胜，`e` 表示对手胜，`draw` 表示平局，`open` 表示突围模拟结束时仍未决出胜负 |
| `seconds` | 模拟经过的秒数 |
| `shots.player`、`shots.enemy` | 双方扣动扳机时排定的弹数。一轮连发会计入整轮，终局时可能还有弹没离膛。子弹分裂不另计开火 |
| `spawned` | 杂兵生成数，普通单挑为 0 |

命令完成返回 0，战败也算完成。内容错误返回 1，标准错误输出诊断数组。参数数量错误返回 2，并打印用法。

[官方示例](examples/brassworks/mod.json)包含两辆起步车。复制整个 `brassworks` 目录，修改 `mod.json` 里的包 ID。试把 `brass_mg.damageScale` 从 2 改成 1，重新校验、运行同一场 `duel scout`，比较敌车开火和战斗用时。双方使用同一套正式规则，`scout` 用原装机枪。`guard` 使用 `rocket` 框架，锅炉单独指定了涂装，派生机枪使用零件定义里的涂装。该枪耐久为原来的 1.5 倍，初始单发伤害为原来的 2 倍，`reloadScale` 为 1，装填时间保持原值。修改后的数据仅属于本包。样例没有附带剧情、作者工具、翻译原稿或可执行代码。

## 在浏览器里看效果

在源码根目录运行 `python tools/serve.py`，打开[独立试验场](http://localhost:5173/tools/mod-lab.html)。单击画布开始或重播，同时允许浏览器发声。默认使用 [ironworks](examples/ironworks/mod.json) 的 `duel` 关卡和 `anvil` 蓝图。把自己的整个包目录拖入画布，试验场会取 `stages[0]` 和 `blueprints[0]`。试其他组合可调整数组顺序，或通过上面的命令行指定两个 ID。需使用支持目录拖入的 Chromium 系浏览器。试验场不向游戏主存档写入内容。加载失败时保留已接受的预览，诊断见浏览器开发者工具的控制台。只拖 `mod.json` 会漏掉它引用的文件。

## 目录与版本

根目录放 `mod.json`，按需加 `textures/` 和 `sounds/`。两者都只放一层文件。文本使用 UTF-8 无 BOM，JSON 不含注释、尾逗号和重复键。清单最多 2 MiB，两个资源目录合计最多 64 MiB。每个资源文件恰好登记一次，可在同包多处复用。不要混入编辑器备份、预览图、链接或脚本。

[清单 Schema](mod-v1.schema.json) 与[像素图 Schema](texture-v1.schema.json) 采用 JSON Schema 2020-12，可在编辑器里关联文件名。清单不用写 `$schema`。Schema 检查字段、类型、数值和效果分支。命令行还核对文件、重名、引用、跨字段关系、占格与实际出战条件。媒体最终能否解码请在目标浏览器中验证。

- 必填 `formatVersion`（数字 1）、`id`、`version`。版本号由三段 0～99999 的十进制整数构成，例如 `1.0.0`，不补前导零。更新包时保留原 ID。
- 包 ID、表内 ID 和文件名主体长 1～48 个字符，以小写英文字母开头，其余可用小写英文字母、数字、下划线、短横线。ID 禁用 `constructor`、`prototype` 和 `__proto__`。文件名另禁用 `con`、`prn`、`aux`、`nul`、`com1` 至 `com9`、`lpt1` 至 `lpt9`。扩展名小写，路径用 `/`。文件名主体可以与 ID 不同。
- 至少提交一张非空表，其余直接省略。每行都有同表唯一的 `id`。所有引用在包内或公开的官方目录里解析，包与包之间互不依赖。下表用 `?` 标记可选字段，实际键名不带问号。未列出的字段不接受。数值必须有限，数字和布尔值都不加引号。

| 表 | 最多条数 | 除 `id` 外的字段 |
|---|---:|---|
| `parts` | 256 | `template`、`stats?`、`hpScale?`、`damageScale?`、`reloadScale?`、`paint?`、`projectile?`、`explosion?`、`sounds?`、`effects?` |
| `materials` | 128 | `colors` |
| `textures` | 128 | `file`、`frames?`、`fps?` |
| `sounds` | 128 | `file`、`volume?`、`loop?` |
| `paints` | 256 | `texture`、`material?` |
| `blueprints` | 128 | `hull?`、`cells` |
| `enemies` | 256 | `blueprint`、`style` |
| `stages` | 256 | `terrain`、`enemy`、`wave?` |
| `waves` | 128 | `troop`、`support`、`phases` |
| `languages` | 64 | `locale`、`messages` |

## 从模板派生零件

先从 `--catalog` 中选 `template: true` 的官方型号。兼容的原型有装甲、机枪、火炮、臼炮、锅炉、储水罐、冷凝器、散热器与压力室。新 ID 须避开全部官方型号。不能以另一个派生件作模板。只想装饰普通零件时，直接给蓝图的安装点加 `paint` 即可。

下面是一条可放进 `parts` 的记录。它沿用小炮的占格、炮座和火控，基础伤害先改成 40，再乘 1.5，得到 60。未指定的属性保留模板默认值。

```json
{
  "id": "fork_cannon",
  "template": "cannon_s",
  "stats": { "damage": 40, "reload": 2.5, "gravity": 0.55, "burst": 2, "burstGap": 0.15 },
  "damageScale": 1.5,
  "projectile": { "color": "#ffc765", "radius": 4, "trail": 24 },
  "effects": [
    { "kind": "impulse", "force": 60 },
    { "kind": "split", "count": 3, "spread": 40, "damageScale": 0.25 }
  ]
}
```

`hpScale`、`damageScale` 和 `reloadScale` 的范围均为 0.01～1000，默认 1。先覆盖 `stats` 的绝对值，再乘对应倍率。只挂涂装、图片或音效时保留原炮口、弹道、连发时机和判定。`reloadScale` 乘的是时间，填 0.5 就把装填时间减半。伤害和装填倍率只用于炮械。实际伤害还受命中位置、护甲、弹种等规则影响。

### 通用属性

`stats` 中每项都可省略，以下范围两端都允许。长度按战斗世界像素算，1 子格为 24 像素。时间按战斗秒算。

| 字段 | 范围 | 含义 |
|---|---|---|
| `width`、`height` | 整数 1～16、1～12 | 横向与纵向占格，允许只改一轴。未提供贴图时沿用模板画笔 |
| `weight` | 0.01～1000000 | 单件总干重，单位 kg。填写后替代原来的面积和自身重量合计，车上储水另计 |
| `hp` | 1～10000000 | 基础耐久。使用 `hpScale` 时按倍率结果取整，最低为 1 |
| `armor`、`ricochet` | 0～1000000、0～1 | 护甲厚度和跳弹概率。0.25 表示 25%，可用于功能件和炮械 |
| `power`、`supply` | 各 0～1000000 | 消耗和提供的轴功率，单位 kW |
| `water` | 0～1000000 | 储水量，单位 L。满水出战时每升约增加 1 kg |
| `cooling`、`dryCooling` | 各 0～1000000 | 湿冷和干冷的额定散热功率，单位 kW |

### 炮械属性

下列 `stats` 字段、`projectile`、`explosion` 和 `effects` 仅用于炮械。换模板时需一并检查这些字段。

| 字段 | 范围 | 含义 |
|---|---|---|
| `damage`、`penetration` | 各 0～1000000 | 单发伤害与穿深。穿深参与装甲判定，穿甲成功也不保证贯穿整车或击中后排 |
| `speed` | 1～20000 | 出膛初速，单位为世界像素/秒 |
| `gravity` | −100～100 | 无量纲重力系数。`cannon_s` 为 1，`mg_s` 为 0.27，0 表示无重力，负值使弹道向上弯 |
| `burst`、`burstGap` | 整数 1～32、0～30 | 每轮发数与相邻两发间隔秒数 |
| `spread` | 0～180 | 基础散布角，单位为度。车身晃动、聚焦和环境仍影响实际散布 |
| `recoil` | 0～10000 | 后坐冲量参数。车重和支撑会影响实际后移与抬头 |
| `heat` | 0～1000000 | 武器产热，单位 kJ。显示层每 50 kJ 折为 1 点热量 |
| `reload` | 0.01～3600 | 基础装填秒数。供能不足或装填人员不足仍会拖慢射击 |
| `blastRadius` | 0～2048 | 伤害溅射半径，0 关闭溅射。爆炸画面的大小另用 `explosion.radius` |

### 命中效果与先后顺序

`effects` 可放 1～5 条效果，每种最多一次，按数组顺序处理。先灼烧再冷却，冷却会抵消前面的灼烧。反过来排，后加的灼烧仍可生效。各行的参数只属于该种效果，除 `burn.heat` 外均必填。

| `kind` | 参数 | 作用 |
|---|---|---|
| `burn` | `damage` 0～1000000，`duration` 0.01～600，`heat?` 0～1000000 | 每秒造成伤害并加入热量（kJ/s）。重复命中同一模块会刷新持续时间。省略 `heat` 时其数值取 `damage` |
| `cool` | `amount` 0～1000000 | 按 kJ 冷却目标并抵消灼烧 |
| `impulse` | `force` −1000000～1000000 | 对目标施加与后坐同量纲的冲量，负值反向 |
| `split` | `count` 整数 2～32，`spread` 0～360，`damageScale` 0.01～1000 | 按给定角度和伤害倍率生成一代子弹。不能嵌套 `effects` 或让子弹继续分裂 |
| `terrain` | `radius` 1～2048，`depth` −2048～2048 | 半径和深度都按世界像素算。正深度下凹，负深度隆起，需场地支持地形变化 |

### 连发和效果的运行边界

显式设置连发数量或间隔时，每颗弹在离膛当步取当前炮口。分裂弹在下一个固定步进入飞行，保留母弹的其他命中效果。整场以 2048 枚为扩展火力的在途容量，排队中的连发也占用容量。余量不足一整轮时保留装填，分裂只补到余量上限。连续命中同一件会刷新灼烧。打掉该件、熄火或换车后，原火焰不再扣血。

## 蓝图与实际出战条件

每辆车的 `blueprints[].cells` 包含 1～384 个安装点。复制 `brassworks` 示例的四件车即可试装。换成上面的小炮时，把对应机枪的安装点改为下列记录。

```json
{ "row": 8, "col": 8, "part": "fork_cannon", "facing": 1, "group": 1, "autoDefend": false }
```

- `row` 取 0～11，`col` 取 0～15。原点在左上角，向下增加行号，向右增加列号。每件填左上角锚点。按修改后的宽高检查整件是否越界或与同层零件重叠。主体层与侧挂层由模板决定。
- `part` 可引用目录中的开放零件或本包派生件。可选 `paint` 引用本包涂装，优先于零件定义。火控件可选 `facing`（1 向前，-1 向后）、`group`（整数 1～3）、`autoDefend`（布尔值）。默认朝前，未编组时按型号和朝向分组。同组号的前后炮分开操作。后炮默认自动防卫，前炮默认关闭。
- 可选 `hull` 引用目录中的车体，填写后还要通过该车体的严格检查。省略时按底盘承重。车辆不继承本机付费扩格、材料或技能。不能写入库存、强化、唯一身份、购买、退库或解锁字段。这里用完整的安装点对象，不接收分享码字符串或工作台数字元组。
- 数值在范围内只表示零件定义有效。装入蓝图后，宿主还要核对底盘、支撑、驾驶舱、锅炉、满水承重和射界。改大零件后可先查相邻锚点，再按干重加储水核算整车负重。需要更高射速时，同时检查供能和散热。只交零件表可先校验参数，加入蓝图后再做出战检查。

## 纹理、涂装与声音

`textures[].file` 选 `textures/<名称>.json`、`.png` 或 `.webp`。`sounds[].file` 选 `sounds/<名称>.ogg`、`.wav` 或 `.mp3`。清单只写包内文件路径。脚本、HTML、SVG、外部 URL、绝对路径和跨目录引用都会被拒绝。

### 像素图和帧图

- [像素图示例](examples/brassworks/textures/bands.json)只含 `rows`。从上到下给 1～256 行，每行 1～256 个等宽字符，文件最多 64 KiB。`.` 为透明，`0`～`9`、`a`～`f` 为从零开始的颜色索引。至少有一个可见像素。`materials[].colors` 按顺序提供 1～16 个 `#RRGGBB` 颜色。像素图的 `paints` 行须同时引用 `texture` 和 `material`，颜色表须覆盖所有索引。像素图不填 `frames` 与 `fps`。
- PNG 和 WebP 使用单张图片。需要动画时，把各帧从左到右等宽排成一行，填 `frames`（整数 1～256，默认 1）与 `fps`（每秒 0.1～240 帧，默认 12）。图宽须能被帧数整除。例如 `ironworks` 的 `shot.png` 宽 192、高 16，分 8 帧后每帧宽 24、高 16。不要直接使用动画 WebP。彩色图片的 `paints` 行只需提供 `id` 和 `texture`，可省去 `material`。
- 每张 PNG 或 WebP 最多 8 MiB，单边最多 8192 像素，整图最多 16777216 像素。单包二进制图片总计最多 33554432 像素。帧图按完整图幅计算。
- `parts[].projectile` 可用 `texture`、`color`、`radius`（0.1～256）、`trail`（0～2048）。`parts[].explosion` 可用 `texture`、`color`、`radius`（0～2048）、`shake`（0～128）、`hitStop`（0～2 秒）。这些字段均可省略。颜色为 `#RRGGBB`，纹理直接引用 PNG 或 WebP 的 ID。半径和尾迹长度按世界像素计，震动与顿帧仅控制表现。

### 音效

每条声音声明可设置 `volume`（0～1，默认 1）和 `loop`（布尔值，默认 `false`）。WAV 可用 8、16、24 或 32 位 PCM 以及 32 位浮点。Ogg 只接收单逻辑流 Vorbis 或 Opus。MP3 使用稳定的采样率和声道数。单文件最多 8 MiB，时长须大于 0 且不超过 29 秒，1 或 2 声道，采样率 8000～96000 Hz。单包总量最多 300 声道秒，一段 10 秒的立体声音效占 20 声道秒。

`parts[].sounds` 将事件映射到 `sounds[].id`。可只指定需要的事件。`fire` 和 `flight` 分别对应实际离膛的母弹、开始飞行的所有弹丸。分裂后每颗子弹可触发飞行音，不再播放开火音。`hit` 与 `explode` 随有效弹着触发。只有飞行音可循环，弹着、离场或包卸载都会停止。`interact` 在装有该声音的零件被命中时触发，非炮械也能使用。

同一页面最多同时播放 24 路自定义声音，满载时略过新声，不中断战斗。同一输出的声音先混合，再把高峰平滑限制在满幅的 90% 以内。分裂、速射或群体爆炸建议降低单个事件的 `volume`，给连续命中留出响度层次。无画面命令行不播放音频。

## 对手、关卡和突围

`enemies[].blueprint` 引用本包蓝图。必填行为 `style` 可选 `rookie`、`clumsy`、`misjudge`、`hesitant`、`wander`、`turtle`、`rush`、`kite`、`evade`、`counter`、`burst`、`sniper`、`assassin`、`disruptor`、`veteran`。`stages[].terrain` 引用公开场地，`enemy` 引用本包对手。省略 `wave` 时单挑。填本包波次 ID 时，场地必须在 `fields` 中，敌车作为突围压轴车。

- `troop` 为主力种类。`support` 含 1～11 项，每项有唯一的 `kind` 和整数 `weight`（1～1000000），权重决定支援池内的相对抽取概率。主力和支援均可选 `soldier`、`crawler`、`sentry`、`barrel`、`mortar_cart`、`steam_imp`、`flank_spider`、`cauldron`、`gyro_drone`、`paratroop_pod`、`sapper_hound`。封闭场地 `karst` 和 `channel` 不支持 `gyro_drone` 与 `paratroop_pod`。
- `phases` 恰好三项。第一项 `progress` 为 0，后两项严格递增，最高 1。每项填写整数基础预算 `budget`（1～128）、整数小队规模 `minPack` 和 `maxPack`（1～128，均不大于预算）、基础间隔秒数 `minGap` 和 `maxGap`（0.01～600）。下限不能大于上限。
- 基础预算与间隔供调度器使用。实际出兵还受幕次、推进距离、在场单位、弹药负载、场地和补给时机影响。调度器决定屏外出生位置及增援时机。不能自填战役奖励和通关进度。

## 社区语言

每个 `locale` 在包内唯一。用两到三个小写字母的语言码，可加四字母书写系统和两字母或三数字地区，例如 `en`、`zh-TW`、`zh-Hant-TW`。每组 `messages` 包含 1～16384 个带 `key` 和 `value` 的对象。`key` 从目录的 `messages` 中选择，组内唯一，长 1～100 个字符，以英文字母开头，其余允许英文字母、数字和下划线。`value` 为 1～4096 个字符的非空单行纯文本，不含尖括号、控制字符、双向文本控制符或额外花括号。目录里 `parameters` 列出的 `{{0}}` 等编号和次数须完全保留，可按语序调换。示例沿用已有英文单位。未覆盖的键回退到当前游戏语言，原文和本机偏好保持不变。

## 定位错误

先看首条诊断，修正后再校验。假设第一个派生零件的第二条效果是分裂，误把 `count` 写成 33，批量挂载时可以看到下列结构。

```json
{
  "mod": "brassworks",
  "file": "mod.json",
  "path": "$.parts[0].effects[1].count",
  "expected": "2～32",
  "reason": "数值越界",
  "sourceIndex": 0
}
```

`mod` 是包 ID，无法读取时为 `?`。批量挂载时，`sourceIndex` 标明原始输入中的包序号。`file` 指向出错文件，`path` 从该文件的 `$` 起算，所有下标都从零开始。语法错误若有行列信息，会附在 `reason` 中，行列从 1 起算。整车承重或缺件会定位到 `cells`，能确定位置的碰撞会定位到具体安装点，帧宽不可整除则定位到 `frames`。

缺少字段或类型错误时，`expected` 给出该项的取值或格式。拼错字段名时会列出该对象支持的字段。若素材缺失、损坏或解码失败，且能在清单中找到声明，`declaredAt` 会同时指出 `mod.json` 里的引用。遇到下面的诊断，先核对第二张贴图的文件名，再检查素材能否正常解码。

```json
{
  "mod": "ironworks",
  "file": "textures/metal.webp",
  "path": "$",
  "declaredAt": "$.textures[1].file",
  "expected": "Uint8Array 原始字节",
  "reason": "资源缺失或类型错误"
}
```

单包失败时整包不生效。一次最多挂载 32 个包，按 ID 排序处理。同名的合格包全部隔离，损坏的包不会挤掉同名好包。有画面的会话总计最多同时解码 67108864 像素和 600 声道秒。超出余量的包单独拒绝。更新或移除内容后重新挂载。演练只使用独立车辆副本，不参与主线结算、奖励、成就或云同步。上述命令和试验场均在本地运行，不上传或订阅 Steam 创意工坊内容。
