# 蒸汽竞技场 MOD 格式 v1

在游戏源码根目录使用 Node.js 运行下列命令。只需一个 MOD 目录，无需安装依赖、启动服务器、运行 Steam 或加载作者脚本。

```sh
node tools/mod-validate.js modding/examples/brassworks
node tools/mod-play.js modding/examples/brassworks duel scout
node tools/mod-play.js modding/examples/brassworks advance scout
node tools/mod-validate.js --catalog
```

`mod-validate.js <目录>` 读取并校验一个包，核对依赖、车辆和场地。成功时输出 `ok`、`id`、`version`。加 `--catalog` 时无需指定目录，返回当前版本的 `parts`、`hulls`、`terrains`、`terrainOptions`、`fields` 和 `messages`。先查目录，再选零件、车体和场地。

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

### 区分排定、离膛和弹着

加 `--report` 时在原结果末尾增加 `report`。例如运行 `node tools/mod-play.js modding/examples/rivetstorm duel bastion --report`。要复核压轴车和各档兵力，可改为 `node tools/mod-play.js modding/examples/swarm flight wasp --report`。

| `report` 内字段 | 口径 |
|---|---|
| `hits.player`、`hits.enemy` | 正式结算的双方命中总数。一次有效弹着可能打中多件或只打中地面 |
| `weapons.player`、`weapons.enemy` | 按零件 ID 汇总。派生件使用包内 ID，原装件用官方 ID。每行的 `launched` 为实际离膛的母弹数，`fragments` 为实际放出的子弹数，`impacts` 为两者的有效弹着总数，含地形。不列没有任何事件的型号 |
| `reactive` | 双方反应层实际吸收伤害的总次数 |
| `peakShots` | 全局每步结束时车弹队列长度的最大值，含待发连射与分裂弹。杂兵弹另算 |
| `gauntlet` | 单挑为 `null`。突围时含下表字段 |

| `report.gauntlet` 内字段 | 口径 |
|---|---|
| `phases` | 按清单顺序放三项。每项 `start` 是调度档首次被观测的秒数，`peakMobs`、`peakShots`、`peakMobShots` 是该档的在场兵、车弹和杂兵弹步末峰值。未进入的档为 `null` |
| `actStarts`、`bossAt` | 三幕分别开始的战斗秒数，以及压轴车实际入场秒数。未到的时间为 `null`。调度档、战斗幕和压轴车由不同条件驱动，不能混用 |
| `seenByKind`、`unseen`、`killsByKind` | 兵种首次观测数、步内生成又移除而未能辨认的差额、正式结算的各兵种击杀数。各兵种首次观测数之和加 `unseen` 应等于 `spawned` |

报告不测贴图、声音、温度或地表高度。验证数值机制时，一次只删掉一种效果，重跑同一关卡与蓝图，再在浏览器里比较弹道和地形。

[官方示例](examples/brassworks/mod.json)包含两辆起步车。复制整个 `brassworks` 目录，修改 `mod.json` 里的包 ID。试把 `brass_mg.damageScale` 从 2 改成 1，重新校验、运行同一场 `duel scout`，比较敌车开火和战斗用时。双方使用同一套正式规则，`scout` 用原装机枪。`guard` 使用 `rocket` 框架，锅炉单独指定了涂装，派生机枪使用零件定义里的涂装。该枪耐久为原来的 1.5 倍，初始单发伤害为原来的 2 倍，`reloadScale` 为 1，装填时间保持原值。修改后的数据仅属于本包。样例没有附带剧情、作者工具、翻译原稿或可执行代码。

## 在浏览器里看效果

在源码根目录运行 `python -B tools/serve.py`，打开[独立试验场](http://localhost:5173/tools/mod-lab.html)。默认载入 [ironworks](examples/ironworks/mod.json) 的 `duel anvil`，单击画布开始或重播，同时解锁声音。下表的手操链接直接交出玩家车的驾驶权。自动对战和手操都只用独立副本，不读取或写入玩家主档。

| 试验包 | 自动对战 | 手操 | 建议先看 |
|---|---|---|---|
| [rivetstorm 清单](examples/rivetstorm/mod.json) | [duel bastion](http://localhost:5173/tools/mod-lab.html?pack=rivetstorm) | [长炮重甲](http://localhost:5173/tools/mod-lab.html?pack=rivetstorm&play=1) | 第一次三连击逐层消耗装药，车头由亮纹变为暗色破甲。查看 `cassette.reactive` 与 `riveter.fragment` |
| 同包换场换车 | [forge breaker](http://localhost:5173/tools/mod-lab.html?pack=rivetstorm&stage=forge&player=breaker) | [低位连发炮](http://localhost:5173/tools/mod-lab.html?pack=rivetstorm&stage=forge&player=breaker&play=1) | 改从另一辆车突破对手反应层，留意高位炮切过前甲的射线 |
| [aurora 清单](examples/aurora/mod.json) | [rift drift](http://localhost:5173/tools/mod-lab.html?pack=aurora) | [四足铲车](http://localhost:5173/tools/mod-lab.html?pack=aurora&play=1) | `flux` 的反向冲量、局部隆起与降温共同改变坡上交战。`kiln` 使用灼烧和击退 |
| [swarm 清单](examples/swarm/mod.json) | [flight wasp](http://localhost:5173/tools/mod-lab.html?pack=swarm) | [三幕蜂群](http://localhost:5173/tools/mod-lab.html?pack=swarm&play=1) | 对照 `brood` 三档兵潮和压轴入场，观察尾炮防卫、顶部对空、三枚分裂弹 |

**手操。** 任一有效操作开局，`Enter` 重开。`A/D` 或左右键按屏幕方向行驶，`W/S` 或上下键请求跳跃和下蹲，动作取决于底盘。鼠标瞄准，左键或空格射击。`E` 掉头，`R` 循环切换通畅的武器组。`F` 让当前组自动射击，`G` 全组自动，`X` 停火，再按同键取消。触屏在画布左侧 28% 区域内操作车体，上方 40% 轻触掉头，下方横拖行驶。另一只手在其余区域按住瞄准开火。手操预览只显示实战画面与准星。

**换包。** `pack` 仅匹配表内三包以及 `brassworks`、`ironworks`。未知值回到 `ironworks`。`stage`、`player` 分别匹配当前官方包的关卡与蓝图 ID，未匹配就取各自第一项。`play=1` 开启手操，去掉就可观察自动对战。查询参数不能指定文件、外部 URL 或脚本。

在支持目录拖放的 Chromium 系浏览器里，把自己的**整个目录**拖入画布。拖入后始终取 `stages[0]` 和 `blueprints[0]`，保留本页手操或自动模式。想试另一组合，可调整数组顺序或用命令行指定两个 ID。加载失败保留已接受的对局，检查开发者工具控制台里的诊断。只拖 `mod.json` 会漏掉它引用的文件。

## 目录与版本

根目录放 `mod.json`，按需加 `textures/` 和 `sounds/`。两者都只放一层文件。文本使用 UTF-8 无 BOM，JSON 不含注释、尾逗号和重复键。清单最多 2 MiB，两个资源目录合计最多 64 MiB。每个资源文件恰好登记一次，可在同包多处复用。不要混入编辑器备份、预览图、链接或脚本。

[清单 Schema](mod-v1.schema.json) 与[像素图 Schema](texture-v1.schema.json) 采用 JSON Schema 2020-12，可在编辑器里关联文件名。清单不用写 `$schema`。Schema 检查字段、类型、数值和效果分支。命令行还核对文件、重名、引用、跨字段关系、占格与实际出战条件。媒体最终能否解码请在目标浏览器中验证。

- 必填 `formatVersion`（数字 1）、`id`、`version`。版本号由三段 0～99999 的十进制整数构成，例如 `1.0.0`，不补前导零。更新包时保留原 ID。
- 包 ID、表内 ID 和文件名主体长 1～48 个字符，以小写英文字母开头，其余可用小写英文字母、数字、下划线、短横线。ID 禁用 `constructor`、`prototype` 和 `__proto__`。文件名另禁用 `con`、`prn`、`aux`、`nul`、`com1` 至 `com9`、`lpt1` 至 `lpt9`。扩展名小写，路径用 `/`。文件名主体可以与 ID 不同。
- 至少提交一张非空表，其余直接省略。每行都有同表唯一的 `id`。所有引用在包内或公开的官方目录里解析，包与包之间互不依赖。下表用 `?` 标记可选字段，实际键名不带问号。未列出的字段不接受。数值必须有限，数字和布尔值都不加引号。

| 表 | 最多条数 | 除 `id` 外的字段 |
|---|---:|---|
| `parts` | 256 | `template`、`stats?`、`hpScale?`、`damageScale?`、`reloadScale?`、`paint?`、`projectile?`、`explosion?`、`sounds?`、`effects?`、`fragment?`、`reactive?` |
| `materials` | 128 | `colors` |
| `textures` | 128 | `file`、`frames?`、`fps?` |
| `sounds` | 128 | `file`、`volume?`、`loop?` |
| `paints` | 256 | `texture`、`material?` |
| `blueprints` | 128 | `hull?`、`cells` |
| `enemies` | 256 | `blueprint`、`style` |
| `stages` | 256 | `terrain`、`enemy`、`wave?` |
| `waves` | 128 | `troop`、`support`、`phases` |
| `languages` | 64 | `locale`、`messages` |

## 查出厂数据和场地

`node tools/mod-validate.js --catalog` 只打印当前版本提供的公开数据。下列各项都用于选型，不要把目录整行粘进 `parts` 或 `stats`。特别要区分目录里的 `template` 布尔值和清单里的原型 ID。

| 目录字段 | 用法 |
|---|---|
| `parts[]` | 通过 `id` 查 `width`、`height`（子格数）和 `layer`（`body` 或 `side`）。仅 `template: true` 的零件允许派生。`fireControl` 表示安装点能设置火控，`reactive` 表示模板允许反应层 |
| `parts[].defaults` | 最低可用材料档的出厂数据，含 `hp`、`weight`、`armor`、`power`、`supply`、`water`、`cooling`、`dryCooling`。底盘另给 `load`（承重 kg）和 `travelSpeed`（基础速度，像素/秒） |
| 火控件的 `defaults` | 提供 `damage`、`heat`、`heatUnit`（`kJ` 或 `kJ/s`）、`reload`、`speed`、`gravity`、`penetration`、`blastRadius`、`burst`、`burstGap`、`spread`、`recoil`。部分原型还给 `elevation.min/max`（度）、`pivot.x/y`（距左上角的像素）、`barrelLength`（像素）。实际射界还受周边零件影响 |
| `hulls`、`terrains`、`fields` | 分别为车体、可用场地和可开突围的场地 ID 列表 |
| `terrainOptions[]` | 每行 `id` 对应一个场地。`wave` 表示可开突围，`airborne` 表示可在波次配置空降单位。`sculpt` 和 `waveSculpt` 分别表示单挑、突围开局存在可塑地面。仍需让效果半径碰到松土，桥墩和刚性平台不能直接挖动 |
| `messages[]` | 社区语言可覆盖的 `key` 及须原样保留的 `parameters` 参数编号 |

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

### 反应装甲与碎弹

`parts[].reactive` 仅支持 `plate`、`armor` 和 `armor_heavy`。下例能独立放入 `parts`，无需图片或声音。改成 `rivetstorm` 的样式时再加入同包的 `paint`、`reactive.spentPaint` 和 `sounds.interact`。

```json
{
  "id": "shield",
  "template": "armor",
  "reactive": {
    "charges": 3,
    "threshold": 14,
    "absorb": 100,
    "explosion": { "radius": 48, "color": "#a8fff1", "hitStop": 0.04 }
  }
}
```

| `reactive` 字段 | 类型与范围 | 作用 |
|---|---|---|
| `charges` | 必填整数 1～65535 | 每件独立的装药次数。一次有效吸收消耗一份，重赛补满 |
| `absorb` | 必填数值 0.01～1000000 | 单次最多抵消的伤害，不会把伤害减成负数 |
| `threshold` | 可选数值 0～1000000，默认 0 | 扣甲后的直击伤害为正且达到门槛时生效。母弹和碎弹各算一次，跳弹、邻件爆风、贯穿余波和灼烧不耗装药 |
| `spentPaint` | 可选的涂装 ID | 最后一份耗尽时切换外观。省略则保持原涂装 |
| `explosion` | 可选对象 | 使用普通爆炸的全部表现字段。省略时为默认半径 32 的火花，`radius: 0` 关掉火球。不会附带额外爆风伤害 |

吸收发生在跳弹判定、固定减伤之后，阵营伤害倍率之前。剩余伤害继续走原有直击与穿透判定。即便全额拦下直击，原弹的爆风、灼烧、冲量和分裂仍按各自规则处理。反应甲的 `sounds.interact` 只在真正消耗装药时播放一次。

只有 `effects` 中包含 `split` 的炮械可加 `parts[].fragment`。下面的对象可直接作为上文 `fork_cannon` 的 `fragment` 值。

```json
{
  "projectile": { "color": "#ffd862", "radius": 2, "trail": 40 },
  "explosion": { "radius": 14, "color": "#f38323" },
  "sounds": {}
}
```

三个字段均可省略。`projectile` 和 `explosion` 使用母弹同名字段的格式。`sounds` 只允许 `flight`、`hit`、`explode` 三个可选的声音 ID。省略一组就沿用母弹该组，继承的无贴图爆炸按原半径的 43% 绘制。写出一组就整组替换，空声音对象表示碎弹静音。碎弹不能再写一组命中效果、额外分裂或触发开火声。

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
- 炮械涂装贴在占格范围内，炮管仍由原型绕耳轴转动。把耳轴附近和射界扫过的区域留透明，避免用一根画死的管子盖住活动炮管。改变宽高时，耳轴和炮管随原型纵横比例缩放，左右反装都要试射。可对照 [breech.png](examples/rivetstorm/textures/breech.png) 和 [flux.png](examples/aurora/textures/flux.png)。

### 音效

每条声音声明可设置 `volume`（0～1，默认 1）和 `loop`（布尔值，默认 `false`）。WAV 可用 8、16、24 或 32 位 PCM 以及 32 位浮点。Ogg 只接收单逻辑流 Vorbis 或 Opus。MP3 使用稳定的采样率和声道数。单文件最多 8 MiB，时长须大于 0 且不超过 29 秒，1 或 2 声道，采样率 8000～96000 Hz。单包总量最多 300 声道秒，一段 10 秒的立体声音效占 20 声道秒。

`parts[].sounds` 将事件映射到 `sounds[].id`。可只指定需要的事件。`fire` 和 `flight` 分别对应实际离膛的母弹、开始飞行的所有弹丸。分裂后每颗子弹可触发飞行音，不再播放开火音。`hit` 与 `explode` 随有效弹着触发。只有飞行音可循环，弹着、离场或包卸载都会停止。普通零件的 `interact` 在被直接命中时触发，非炮械也能使用。反应甲改在实际消耗装药时触发。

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

`mod` 是包 ID，无法读取时为 `?`。批量挂载时，`sourceIndex` 标明原始输入中的包序号。`file` 指向出错文件，`path` 从该文件的 `$` 起算，所有下标都从零开始。语法错误若有行列信息，会附在 `reason` 中，行列从 1 起算。整车承重或缺件会定位到 `cells`，能确定位置的碰撞会定位到具体安装点，帧宽不可整除则定位到 `frames`。占格冲突还给出层、行列、另一件的 ID 和安装点下标。分帧错误包含文件名、实际图宽和所填帧数。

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
