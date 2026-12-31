# 蒸汽竞技场音效设计与真实感验收工作流

**`tools/audio-orchestra.html` 是全游戏长期唯一的统一音频试听台。** 新增任何音效、音乐或场景声景，一律按清单直接接入[同一页](../tools/audio-orchestra.html)。严禁新建试听库或零散试听页，包括临时比稿页。这里统一承载 15 秒实战 A/B、非战斗与 UI／短曲衔接、全游戏音乐墙和单音对照。旧地形乐入口已移除，旧分轨、重炮、巨炮、本机战争参考和前三批素材预听均退役，兼容书签仅跳转。早期素材处理页只保留无控件的离线导出接口。开发导航与历史实验记录不再承担播放职责。

从[新增音效与音乐接入指南](#orchestra-add)开始制作，交付时用[试听位置与听评时点](#orchestra-listen)复验。
<a id="audio-gate"></a>

## 声音准入与四项工程门槛

**严禁用低质纯合成音敷衍任何新功能、工坊新作或补做的旧声效（Zero Plastic Synth Gate）。** 纯噪声爆点、无受力变化的电子蜂鸣、简单变调循环不能占位交付。程序可依据实录和动作处理有明确用途的辅助层。已有差评的声音在重做和制作人真耳复验前仍不合格。优先交可播放的测试资产和试听台入口，不能只交配方、波形图或事件接线。

**先读元数据。** 逐文件核对描述、格式、采样率、声道数和总时长。任何试听、分析或载入模型的单段必须严格短于 30 秒。达到 30 秒先按时间切分，逐段处理。音乐、循环录制、混音回放和多人盲听同样执行。仅需核对资源时不播放。

| 与[协作规则](collab.md#gates)同步 | 进入下一步前要拿到的证据 |
|---|---|
| 架构和 UI 先过审 | [统一指挥](combat-control-and-skills.md)和[火炮闭环](ordnance-and-feedback.md)先由制作人确定交互、布局和规则。声音可在统一试听台的开发环境试作，业务接线等批准。按实际受理、出膛、命中和终结发声，不让一次按键替代真实执行 |
| 主观视效先比稿（Prototype-First） | 化学第二视图、方盒剪影转身、猛烈火焰、炮弹高冲击爆炸、自爆蜘蛛和动态剪影远景，先在 `tools/*-lab.html` 多方案比较。画面选稿先固定同一音轨或静音，声音选稿固定同一画面，最后联看联听 |
| 正规音频先过听评 | 实录参考和许可 → 分层制样 → 去电子感预检 → 测试资产接入[试听台](../tools/audio-orchestra.html) → 制作人真耳验收 → 正式事件和配乐混音复验。候选、选定与可发行分开记 |
| 数值平衡最后开启 | 不靠增加伤害、延长技能、改射速或削减兵数腾出听觉空间。系统、缺陷、视效和正规音效都验收后才统一做 P3，节奏改变后重新复听密集交火 |

### 优先送听的事件

以下是待制样和重验清单。按声源动作分轨，再按同一场交火合听。

| 组别 | 首批资产和对照条件 | 听评重点 |
|---|---|---|
| 火炮与子母弹 | 直射和高抛分别拆出出膛、后坐回座、空中过渡与落点。另制 `rivetstorm` 母弹分裂、碎弹散开和短促次级命中 | 一次扣发和数枚子弹能分开听。反应装甲动作不能冒充分裂，每枚子弹不可重放母炮 |
| 穿透与内部破坏 | 同甲面挡停、跳弹、连续穿板、甲后机件撕裂与失撑脱落。分别留单发与兵列接车的回放 | 能听出穿过去还是停住，薄件不能与厚甲同重。连击没有固定节拍的电子铃音 |
| 爆炸与场景破坏 | 炮弹阻停爆、末目标穿出爆、锅炉连锁用不同来源。比较土石起坑、木箱和掩体破裂、梁板垮落及重轻碎屑落地 | 爆点、气压、空间尾声和随后砸落有先后。无破口不响垮塌，同一爆源不能按受体数重播 |
| 自爆蜘蛛与小兵 | 蜘蛛贴地起爆、机壳解体与落地碎响。小兵单体、成群、空中坠地和落水各保留现场对照 | 闭眼能辨一次近身引爆和远处连爆。残骸按实际触地或入水收尾，普通退场不响击毁 |
| 猛烈喷火 | 阀门打开、窄口喷出、持续燃烧、近甲冲刷、贴地扩散和停喷余焰。单喷与增压双喷同场比较 | 连续段无接缝、马达蜂鸣或固定拍点。停喷能听出压力退去，热雾残留不能让喷口持续响 |
| 坡上四足与工坊新作 | 优先重做坡上四足的劣质纯合成音。对照轻重落足、坡面承重、推石、滑动、断节与复位。逐包复听重甲子母炮、蜂群和后续作品的武器、底盘与破坏 | 落足跟接地，负载变化有实物依据。换包、失驱、暂停和重赛后无旧循环残留，不能用已解码代替质感验收 |

### 从素材到可采用版本

1. **选源。** 用第 2 节的近场实录、材料动作与空间参考定位缺口。核对[来源与许可](../audio/LICENSES.md)，分清仅供本机参考、允许加工与允许随包发布。来源不清的录音和衍生混音不得进发行包，工坊示例同样留凭据。
2. **做可比的短样。** 分开动作起音、主体重量、材质响应、空间反射和尾声。对齐同一动作起点，保存原增益与等响副本。按第 3 节检查蜂鸣、长窄带、重复采样、白噪堆叠、爆音、截尾和循环。疑点逐层静音复核，明确故障先退回。
3. **先送听再接线。** 试听台逐项提供真实可播放文件、原版与候选、单发和连续、带场景与单听。记录版本、源件、动作、实听设备及不适时点。不能播放、缺同场对照或未经制作人真耳选择，状态只能是待补或待听。试听入口沿用已有授权内容，新文字、名称与翻译另候制作人定稿。
4. **接同一事件验整场。** 选定后用相同种子和固定 1 倍速，依次听纯战斗、加入环境和人群、加入配乐与胜负短曲。近处受击和迫近威胁优先，密集小声部按来源限并发，强声退让后须能恢复。检查多车连射、最后一击、暂停续播、静音、离场和换包。核对峰值、声部起止、尾声与音乐遮蔽，耳机和普通扬声器分别记录。混音退步回到对应层，不能靠整体放大。

<a id="orchestra"></a>

## 全游戏声音共用标尺 · 2026-12-31 候选

**保护获选原件，主线与唯一试听台共用七轨混音。** 声音要像同一座维多利亚竞技场里的冷铁、黄铜、木架和带压蒸汽。用真实撞击交代接触，用有重量的低中频和受力变化交代尺度。程序只补压力、远近和空间，不能拿正弦蜂鸣、白噪爆点或变调循环替代实录主体。出膛、碰撞、破裂、落件分别跟实际动作，最后一击先听清，再交给人群和短曲。新声音在唯一试听台比较，制作人真耳选定后才进入主线。

### 盘点与保护

- 基线 `565e10d` 的现役矩阵为 56 件、321 个材料档、19 种投射武器、6,099 组直击、14 个履带与四足变体、12 类杂兵、62 个场地样本。1,652 行按用途分成 969 项复用候选、590 项必换或重验、82 项缺专层、11 项刻意不叠声。旧版的 1,747 / 1,039 含已封存内容，不再运行。未发通知、复用既有层、需要新层和刻意留白要逐项区分。
- 171 个非配乐发行键覆盖 313 个文件、11 路程序环境、六种材质各三路响应和车间猫。另核程序汽笛、铃、列车风、低频、奖励四声及分镜耳压。五个工坊示例 26 件、15 条短声按包核对，保留公开协议与原隔离上限。109 个本机参考键的 139 个文件只供本地对照，严禁随包或用其波形制成新发行素材。另有 10 条历史音效对照，仅作参照。
- 车间、标题、赛程、商店、战后与转场共查 `ui.click/switch/confirm/error` 的 8 个变体和 `war.ui` 的 21 组。后者包含前四类以及 open、close、pick、install、remove、move、pay、sell、repair、reward、board、lever、save、equip、upgrade、medal、page。另查回车间的门轨、猫爪代按和叫声、银行与押退、战报揭晓四音和试射、换人翻页、切组、倒计时、升旗与终场。成功反馈只跟执行结果，同一次操作优先结果声，快速切页、重绘、重试与取消不能补播。保留奖章三拍、奖励四音及全部原触发。
- 制作人确认既有 13 首和新增 10 首同为自有 Lyria 4 作品。23 份源均有 Google LLC、C2PA、trainedAlgorithmicMedia 和 SynthID 字段，未验签。永久保留 `audio/music/*.mp3` 原件和标签、两批 81 + 40 个获选分片及 12 条短曲。保护检查按 Git 对象核对，无需载入长源。游戏和试听台共用获选分片。两批均按阶段、场地、情绪和播放历史编排。
- 已淘汰 23 首地形曲、16 首比稿和两份旧配乐对照。`mechanical-waltz.wav` 来源待制作人确认，原件留档，退出轮换、试听和发行。12 首 `cue.*` 的 call / muster、victory / crown、ledger、built、league、defeat、draw、qualified、rank、champion 保留触发和互斥。首次达成不能重播，晋级等优先替代普通战报，未达留场条件不追加凯旋。领奖四音归 UI。

### 四层、七条总线与测量

以下值用于候选制作和复测，单位为 LUFS 与 dBTP。测的是**单件声音应用固定校准增益后、距离与动态闪避前**的双声道结果。机械负载、前后景、远近和连击保留动态差别，避免把同一增益在素材、旧音量表和总线重复相乘。

| 层级与总线 | 单件目标 ± 容差 | 真峰值上限 | 同时声部上限 | 同类最小间隔 | 主要用途 |
|---|---:|---:|---:|---:|---|
| L1 `focus` | −18 ± 2 | −2 | 4 | 45 ms | 玩家主炮、重穿甲、阻停或末敌爆心、贴地爆、终结 |
| L2 `feedback` | −23 ± 2 | −4 | 8 | 55 ms | 撞甲、跳弹、装填就绪、断链、派修、技能与战斗信号 |
| L2 `ui` | −25 ± 2 | −6 | 4 | 45 ms | 标题、装拆、交易、赛程、翻页、转场、奖励及间插小声 |
| L3 `crowd` | −27 ± 2 | −6 | 10 | 90 ms | 履带、四足、喷流、群体、碎件与人群反应 |
| L4 `ambience` | −33 ± 2 | −9 | 2 | 250 ms | 当前地形、车间或院子底声，换场可短暂重叠 |
| L4 `music` | −24 ± 1 | −4 | 2 | 按换曲 | 23 首核心长配乐及新候选 |
| L4 `stinger` | −22 ± 1.5 | −3 | 1 | 同事件一次 | 全部开场、胜负和阶段乐句 |

- 每份输入先取文件描述、容器、编码、采样率、声道、总时长。单段严格小于 30 秒，长源先按时间切分，建议每段 20 秒，含重叠、尾响和减速后的实际试听也要小于 30 秒。禁止整曲解码、试听或传入模型。保留源起止时间与各片头，逐片处理。长曲用同一个校准增益，合并去重后的能量块统计，禁止逐片拉平或平均分贝。
- 采用 BS.1770 K 加权、400 ms 分块、100 ms 步长、−70 LUFS 绝对门和相对低 10 LU 的二次门。短于 400 ms 的单次动作只在测量副本尾补零到 400 ms 并标注。单声道以等功率居中测量。真峰值至少四倍带限过采样，记录算法、最大声道与时点，编码后重新解码验收。脉冲响应只检验返回声与混合结果。旧原件保留原测值和对照，不改写为达标。
- 新制干声优先 48 kHz PCM 16 / 24 位 WAV，点声源可单声道，环境、音乐与成片双声道。长曲分片可用 48 kHz Ogg Opus，原件格式不动。验证首尾点击、跨片相位与循环、单声道折叠、连续满幅、非有限值、蜂鸣、窄带及白噪爆点。有意钟鸣和乐器泛音也要列时间点与依据，预警与实听结论分开。
- 四层先分轨再回同一主输出。15 秒同场回放和 UI 连段分别以 −19 ± 2 LUFS 为试听参考，A/B 差不超过 0.5 LU，只用全段一个补偿量。音乐墙按原层目标。主输出真峰值不高于 −1 dBTP，零削波。用过采样真峰值检测和限幅保护，普通压缩、样本钳位或只有离线测峰均不能替代实时保护。总音量、音效、界面、音乐和静音沿用原设置，禁止更改系统音量。

### 空间、闪避和过渡

- `open` 以短而稀的远反射为主。默认用于露天、冰河、战壕、桥面、栈桥和未列出的场地。`hall` 用稍晚、宽的钢梁或看台尾声，用于 yard、parade、clock、tower、crystal、engine、pumphouse、artery、retort、foundry 和车间。`tunnel` 用密集早反射和暗尾，用于 mine、tunnel、pithead、channel、karst、hoist、deep 与生成隧道。按实际地图选择，其他生成场去掉 `generated:` 后归类。界面与乐曲保持干声，空间返回跟随源轨静音与暂停，不额外复制爆心。
- 闪避数据为 `{trigger, targetsDb, attackMs, holdMs, releaseMs}`。焦点重击用 `focus → {music:-3,crowd:-4,ambience:-3}, 12/100/360`。短曲用 `stinger → {music:-7,crowd:-2,ambience:-2}, 45/曲长/500`。相遇按各轨最深一次处理，续触发延长保持，不能反复相乘或提前恢复。短曲收尾后平滑还原。换曲约 1.2 秒等功率交叉，曲内接缝按实测节拍与零交叉决定。暂停、静音、离场、失败回退或换包后不能漏声。
- 同类按声源与动作合并，近处、真实结果与高优先级先保留。不能把炮口、撞甲和一次爆心误合成同一事件，不能按受体数重复爆炸。持续声按实物启停，不能用高频重播代替。所有随机变体、场地播放历史、声部计数均在表现层，严禁写入战斗对象、规则随机流和存档。
- 验收单逐项附版本、可复现命令、原件与分层许可、源片区间、增益、响度、真峰值、预警处置、声部上限、生命周期、同种子战报、仍需真耳判断的时间点。以同轨三场 15 秒实战、界面与短曲衔接、音乐墙做整体验收。允许单独静音、独奏与不停表切换新旧版。技术通过与制作人选定分栏。

<a id="orchestra-listen"></a>

### 开发试听与选曲

仓库根运行 `python -B tools/serve.py`，在同一浏览器打开[试听台](http://localhost:5173/tools/audio-orchestra.html)。链接只定位，点卡片起声。播放时按 **A** 切旧版、**B** 切候选，**Esc** 停止。两侧共用时钟，以 35 毫秒淡变切换，按重播回到起点。换卡、离页和失焦都会停声。试听页不写入玩家存档。

**2027-01-01 · 12 张待听实战卡**　A 使用制作人已选的七轨，B 在同一份实战上换入待听声。两侧各自管理轮换、距离、混响和闪避，共用场地、曲目和时钟。每卡 15 秒，先用 B 播放，在同一段重播时按 A 对照。下列时点从卡片开头计，单击链接只定位。

| 直达 | 听评时点 |
|---|---|
| [重炮](http://localhost:5173/tools/audio-orchestra.html#heavy) · [中炮](http://localhost:5173/tools/audio-orchestra.html#medium) | 重炮 4.50 秒出膛，4.83 秒挖冰，7.33 秒重车沉没。中炮 2.87 秒出膛，3.30 秒触冰。两发均未收到引爆通知 |
| [流冰河](http://localhost:5173/tools/audio-orchestra.html#floe) · [渠道](http://localhost:5173/tools/audio-orchestra.html#channel) | 流冰河 3.08 秒挖损、5.78 秒开裂、5.92 秒塌陷、6.42 秒沉没。渠道 5.60 秒破窗出水，8.72、11.65 秒两发先切过水面，再在水底引爆 |
| [温室](http://localhost:5173/tools/audio-orchestra.html#crystal) · [栏杆](http://localhost:5173/tools/audio-orchestra.html#rail) | 2.17 秒臼炮、2.67 秒玻璃整跨爆碎。栏杆在 9.00 与 13.65 秒断裂，13.52 秒另有一发重炮 |
| [木箱](http://localhost:5173/tools/audio-orchestra.html#crates) · [砖墙](http://localhost:5173/tools/audio-orchestra.html#retort) | 驾车在 2.15、3.17 秒压碎两箱。固定砖墙第五次命中才毁于 8.40 秒，开场散砖沿用原声 |
| [锅口与残件](http://localhost:5173/tools/audio-orchestra.html#cauldron) · [锅壁与重甲](http://localhost:5173/tools/audio-orchestra.html#armor) | 5.32 秒灌口，5.65 秒轮架触地，9.40 秒击毙步兵，9.78 秒碎片落地。第二场 0.85 秒先听我车重甲中弹，2.78 秒炮弹擦过锅壁 |
| [交叉火力](http://localhost:5173/tools/audio-orchestra.html#sentry) · [双联机枪](http://localhost:5173/tools/audio-orchestra.html#skirmish) | 0.85 秒步兵和哨炮同时打中同一格重甲，11.40 秒开始喷汽实扣。双联机枪在 0.38、0.65 秒打中哨炮，0.92 秒击毁，1.25 秒残架落地 |

[第二十一批](../audio/LICENSES.md)共 70 键 89 个短样。27 键在上述实战中实际取声，其余按单音区听评。只比较同种动作，有些键只开放 B。[锅沿破口](http://localhost:5173/tools/audio-orchestra.html#sfx/mob.pot-rim)保留原爆心时使用，[整组灌口](http://localhost:5173/tools/audio-orchestra.html#sfx/mob.pot-breach)含爆心，二者互斥。实战卡用后者。近、中、远阻停爆声按相对我车中心的水平距离分档，分界为 250、650 世界单位，仅用于听评。下列原六卡继续保留旧混音对照。

- 先连听 [露天 dover](http://localhost:5173/tools/audio-orchestra.html#open)、[厅堂 parade](http://localhost:5173/tools/audio-orchestra.html#hall)、[地下 pithead](http://localhost:5173/tools/audio-orchestra.html#tunnel)。每场取种子 20261230、履带主车 8 与四足僚机 1 的真实 900 步。先听四足承重、履带、连射与落件。再对准露天 9.58 秒的穿出爆心，厅堂 7.47 秒的阻停与 12.55 秒的穿出，地下 4.85 秒重炮和 7.48 秒的阻停，比较炮声能否穿过人群与配乐。听不清时可独奏或静音。L1 为焦点、L2 为反馈、L3 为群声、L4 为音乐和底声，UI 与短曲各自独立。
- 再听 [标题、车间与赛程](http://localhost:5173/tools/audio-orchestra.html#garage)。第 3 和 8.5 秒交接主曲。听第 4.83 秒装上、5.98 秒拆下、9.8 秒翻页、12.4 秒拉杆，0.1 秒后进入号令。对照 [胜利收束](http://localhost:5173/tools/audio-orchestra.html#cue.victory) 与 [落败收束](http://localhost:5173/tools/audio-orchestra.html#cue.defeat)，两张卡分别在第 7.83 和 7.61 秒插入短曲，第 11 秒回车间。只在胜利卡听揭晓四音。实战中，短曲最早在最后一击起音 0.34 秒后进入。每卡 15 秒，两侧只各加一份固定等响补偿，目标 −19 LUFS。
- 旧侧只在试听台使用原声对照，不补播原本缺少的声音。新侧运行与[普通入口](http://localhost:5173/)相同的混音和动作路由，可按清单加载待审样本。两侧均不请求本机战争参考库。实战对比卡限定 15 秒，游玩时配乐按分片连续回环，工坊持续声跟随实物和会话。每次检查前先核对音频头。
- [音乐墙](http://localhost:5173/tools/audio-orchestra.html#music)单独听曲。配乐每首 15 秒，12 条短曲各听完整乐句（1.51～4.92 秒）。单曲不做 A/B 或分轨。卡片保留原曲名与场景键，完整适用范围见[编排清单](../tools/audio-orchestra/music.json)。墙上用 `preview.gainDb` 取代全曲校准量，禁止叠加。
- [单音对照](http://localhost:5173/tools/audio-orchestra.html#sfx)按层分组。点[界面点击](http://localhost:5173/tools/audio-orchestra.html#sfx/ui.click)后，再点同一键换变体，[指定第二个变体](http://localhost:5173/tools/audio-orchestra.html#sfx/ui.click/1)或用重播保留当前选择。397 键、683 个变体中，164 键有 362 个同动作的旧干声。数量不等时两侧各自轮换。没有匹配旧声的键仅播新声，不拿其他动作代替。

下表列 23 首曲目的代表用途。188 个池共 738 个关联，每池至少 3 首，每首至少覆盖 4 个池且有首选场景。覆盖 34 场战役、13 场支线、12 场突围及压力场、锦标赛轮次和其他模式。候选引擎先取具体场次，按幕、地形与空间兜底。首入遵循编排，跨池避开刚播放的曲子，同池再排除上次选择，余下优先最久未听者。序战与车间分别首选 Grand Exhibition 和 Clockwork Workshop，`stage.1,2` 与 `stage.1,6` 分别首选 The Soot Widow 与 Salvo at Docks。

| 代表场景 | Lyria 4 · 既有 13 首 | Lyria 4 · 新增 10 首 |
|---|---|---|
| 标题、初次装配 | [Sunlit Shed](http://localhost:5173/tools/audio-orchestra.html#music/Sunlit%20Shed)、[Clockwork Workshop](http://localhost:5173/tools/audio-orchestra.html#music/Clockwork%20Workshop) | [Victorian Steam Workshop](http://localhost:5173/tools/audio-orchestra.html#music/Victorian%20Steam%20Workshop) |
| 车间、赛程与准备 | [Clockwork Tea](http://localhost:5173/tools/audio-orchestra.html#music/Clockwork%20Tea)、[Blueprint Daydream](http://localhost:5173/tools/audio-orchestra.html#music/Blueprint%20Daydream)、[Brass & Ragtime](http://localhost:5173/tools/audio-orchestra.html#music/Brass%20%26%20Ragtime)、[Rain on the Iron Roof](http://localhost:5173/tools/audio-orchestra.html#music/Rain%20on%20the%20Iron%20Roof) | 车间与赛程也可轮到标题新曲 |
| 街头、战役与钢梁厅堂 | [Backyard Rumble](http://localhost:5173/tools/audio-orchestra.html#music/Backyard%20Rumble)、[Brass Alley](http://localhost:5173/tools/audio-orchestra.html#music/Brass%20Alley)、[Loom & Steam](http://localhost:5173/tools/audio-orchestra.html#music/Loom%20%26%20Steam) | [Difference Engine](http://localhost:5173/tools/audio-orchestra.html#music/Difference%20Engine)、[Crystal Palace](http://localhost:5173/tools/audio-orchestra.html#music/Crystal%20Palace) |
| 序战、强敌与锦标赛 | [Grand Exhibition](http://localhost:5173/tools/audio-orchestra.html#music/Grand%20Exhibition)、[Iron Clash](http://localhost:5173/tools/audio-orchestra.html#music/Iron%20Clash)、[The Soot Widow](http://localhost:5173/tools/audio-orchestra.html#music/The%20Soot%20Widow) | [Clockwork Citadel](http://localhost:5173/tools/audio-orchestra.html#music/Clockwork%20Citadel)、[Iron Advance](http://localhost:5173/tools/audio-orchestra.html#music/Iron%20Advance) |
| 水岸、冰河、战壕与突围 | [Salvo at Docks](http://localhost:5173/tools/audio-orchestra.html#music/Salvo%20at%20Docks) | [Skybridge Skirmish](http://localhost:5173/tools/audio-orchestra.html#music/Skybridge%20Skirmish)、[Frozen Iron Currents](http://localhost:5173/tools/audio-orchestra.html#music/Frozen%20Iron%20Currents)、[Iron Trenches](http://localhost:5173/tools/audio-orchestra.html#music/Iron%20Trenches) |
| 矿井与地下 | [Iron Clash](http://localhost:5173/tools/audio-orchestra.html#music/Iron%20Clash) | [Abyssal Shaft](http://localhost:5173/tools/audio-orchestra.html#music/Abyssal%20Shaft)、[Submerged Iron](http://localhost:5173/tools/audio-orchestra.html#music/Submerged%20Iron) |

12 条短曲仍按原事件互斥，依次可听开战 [call](http://localhost:5173/tools/audio-orchestra.html#music/cue.call)、[muster](http://localhost:5173/tools/audio-orchestra.html#music/cue.muster)，胜负 [victory](http://localhost:5173/tools/audio-orchestra.html#music/cue.victory)、[crown](http://localhost:5173/tools/audio-orchestra.html#music/cue.crown)、[defeat](http://localhost:5173/tools/audio-orchestra.html#music/cue.defeat)、[draw](http://localhost:5173/tools/audio-orchestra.html#music/cue.draw)，进程 [ledger](http://localhost:5173/tools/audio-orchestra.html#music/cue.ledger)、[built](http://localhost:5173/tools/audio-orchestra.html#music/cue.built)、[league](http://localhost:5173/tools/audio-orchestra.html#music/cue.league)，晋级和最终名次 [qualified](http://localhost:5173/tools/audio-orchestra.html#music/cue.qualified)、[rank](http://localhost:5173/tools/audio-orchestra.html#music/cue.rank)、[champion](http://localhost:5173/tools/audio-orchestra.html#music/cue.champion)。奖励四音另归 UI。

[许可与预算](../audio/LICENSES.md)按路径去重。121 份 48 kHz 双声道 Ogg Opus 共 34,866,399 字节，12 首短曲 9,199,248 字节。加 527 件音效，发行音频 660 件、112,324,733 字节。另加 7 张回退图，发行媒体 667 件、112,977,986 字节。第二十批 219 件中 214 件随包，另 5 件仅供工坊示例。两份运行清单与限峰脚本另计，原始 MP3、本机参考库和试听工具不随包。

<a id="orchestra-add"></a>

## 日后新增音效与音乐分步接入指南（How-To Add SOP）

从仓库根执行下列 PowerShell 命令。用 Python 3.11 以上、Node.js 和支持 AudioWorklet 的近期 Chrome / Chromium。浏览器回归复用项目的临时静音环境。生产和复验脚本全部位于 [tools/audio-orchestra/](../tools/audio-orchestra/)，无需上次会话的 `tools/out/` 交接目录。先在项目 Python 环境检查依赖，缺少时执行 `python -m pip install numpy scipy imageio-ffmpeg`。FFmpeg 需含 `libopus`。源路径由命令行传入，示例路径和新增键请换成已获准的实际输入。

```powershell
python -B -X utf8 -c "import numpy, scipy, imageio_ffmpeg as f; print(numpy.__version__, scipy.__version__, f.get_ffmpeg_exe())"
python -B -X utf8 tools/audio-orchestra/build.py --help
```

**先查授权和源头，再处理声音。** 在 [audio/LICENSES.md](../audio/LICENSES.md) 登记日期、作者或权利人、作品或录音编号、原始发布页与许可版本、授权依据、可加工与可分发范围。逐层写明原件、取样起止秒、处理、成品路径、键或曲名、批次和字节数。先核描述、格式、采样率、声道与总时长。每次读入、切片、分析、试听和传给模型的音频都须严格 `<30 秒`，恰好 30 秒也不允许。长源只寻址读取短窗，禁止直接整曲解码、预载、拼接成长缓冲或把原件 URL 交给浏览器。保持原件与其来源标签不动。无凭据的声音只登记待核，不做发行衍生品。

### 一、接入一条新音效

1. **选动作、定总线。** 先用 `node tools/sound-matrix.js` 查动作和已有键。使用实录分层完成的单条 PCM WAV（16 / 24 / 32 位，单声道或双声道，环境底声须双声道）。短于 400 ms 的动作只在响度测量副本补零。按[共用标尺](#orchestra)选择下表的一行，按应用一次校准后的双声道结果验收。

| 用途 | `--bus` | LUFS | 真峰上限 dBTP |
|---|---|---:|---:|
| L1 焦点冲击 | `focus` | −18 ± 2 | −2 |
| L2 关键战斗反馈 | `feedback` | −23 ± 2 | −4 |
| L2 界面、车间和间插 | `ui` | −25 ± 2 | −6 |
| L3 机械、兵群和落件 | `crowd` | −27 ± 2 | −6 |
| L4 环境底声 | `ambience` | −33 ± 2 | −9 |

2. **生产并登记。** 新键首条不用 `--append`。给已有键增补变体时，明确传 `--append`，总线必须相同。下面两条分别演示两种用法。`build.py sfx` 重采样到 48 kHz，先试固定增益，必要时左右联动限峰。成品为 `sfx/<键中点改为连字符>-<零基序号>.wav` 的 PCM16，回读复测后更新 `sfx.json` 和 `headers.json`。重名、越界、削波或无法兼顾响度与真峰时，修正干声后重试，不覆盖原件。

```powershell
python -B -X utf8 tools/audio-orchestra/build.py sfx "../stems/latch.wav" --key ui.latch --bus ui
python -B -X utf8 tools/audio-orchestra/build.py sfx "../stems/click-next.wav" --key ui.click --bus ui --append
```

3. **核对 [sfx.json](../tools/audio-orchestra/sfx.json) 的 Schema。** 根对象的 `version` 为整数 `1`，另有以下三个映射。路径均相对仓库根，使用正斜杠，不写盘符、外链、上级路径、`tools/out/` 或本机参考录音。

| 字段 | 类型和约束 |
|---|---|
| `sounds[key]` | `{bus, variants}`。`key` 为区分大小写的事件键，新键由英文字母起始，各段可含英文字母、数字、下划线、连字符，用点隔开。保留 `cue.*` 给短曲。`bus` 取上表字符串，`ui.*` 和 `war.ui.*` 必须走 `ui`。`variants` 为非空数组 |
| `sounds[key].variants[i]` | `{file, gainDb, duration, lufs, dbtp}`。`file` 是真实短件路径，其余为有限数。`duration` 为秒且 `0 < duration < 30`。`gainDb` 是解码后固定补偿，生产脚本已烘入则为 0。`lufs` 和 `dbtp` 为应用该增益后的实测。复用同一文件的不同用途逐项复测 |
| `originals[key]` | 有同键旧干声时才填非空 `[{file, gainDb}]`。按原发行变体顺序引用，等响时保留峰值余量。新键没有旧音就省略该项，单音台只开放 B。不得引用本机战争库 |
| `impulses[key]` | 空间脉冲响应的路径字符串数组，单独验头和解码，不进入 `sounds` 或单音台 |

4. **接表现事件。** 在[单音区](http://localhost:5173/tools/audio-orchestra.html#sfx)先按键、变体核听，制作人选定后再接相应业务事件。已有键增补变体通常不改触发。新键只加清单可供单听，不会自动产生战斗或 UI 事件。

   - 战斗在 [js/audio-actions.js](../js/audio-actions.js) 的 `names` 预载。瞬时动作接 `event(type, d)`，例如 `pod.land` 只在真实落地时调用 `sound('pod.land', d.x)`。动作变化用 `tick(vehicles)`，碰撞与爆心用 `contact`，碎片用 `pieces / land`。`sound(name, x, vol, source, priority)` 把世界坐标换成声像，`source` 标识同一声源便于节流。沿用 `js/battle-audio.js` 的现有通知与 `dispose()`，不写战斗对象，不取规则随机数。
   - UI 在既有操作成功分支接 `SA.Audio.play(key)`，加载阶段用 `SA.Audio.load([key])`。车间组合动作沿用 [js/war-audio.js](../js/war-audio.js) 的 `bindUI / ui`，按优先级合并一次操作。新增键及追加变体默认带 `auditionOnly: true`，主线只加载获选变体。持续声用 `loop(name, key, options)`、`setLoop(key, options)` 和 `stop(key)` 管理同一实例。暂停、离场和换包要回收。开发试听台完成登记后只显示清单键，不增加玩家文字。

### 二、接入一首新音乐

1. **确认母带。** 以制作人提供的原文件名去掉扩展名作为 `id` 与 `name`，不得改写曲名。同名原件不覆盖。输入支持 PCM16 / 24 / 32 WAV，或本项目 Lyria 导出的 48 kHz 双声道、192 kb/s、每帧 576 字节的固定帧 MP3。可变码率、Xing 等不支持的封装会拒绝。换用获准的 PCM 母带，禁止为绕过检查先解完整首。
2. **指定独立文件前缀和已有曲池。** `--slug` 以小写英文字母开头，后续只用小写英文字母、数字与连字符，不能占用 `legacy-` 或 `lyria4-`。`--scenes` 至少两个不同的已有池。下例取第 2 片内偏移 2 秒为试听起点，适用于该片剩余至少 15 秒的长曲。可省略 `--preview` 使用自动选窗。

```powershell
python -B -X utf8 tools/audio-orchestra/build.py music "../masters/原曲名.mp3" --slug workshop-take --scenes garage arena --preview 1 2
```

3. **复核切片与测量。** [slice_music.py](../tools/audio-orchestra/slice_music.py) 先报源头，再按 20 秒寻址，末片保留实际长度。MP3 含预热的输入窗也小于 21 秒，FFmpeg 仅从管道接收短片。输出 `music/<slug>-01.ogg` 起的 48 kHz 双声道 Ogg Opus，112 kb/s 约束可变码率，统一预留 8 dB。保留已选旧批次的不等长片，不按片号推断全曲时间。逐片回读，由 [meter.py](../tools/audio-orchestra/meter.py) 跨片保持 BS.1770 滤波状态，汇总能量块，双门重算响度，至少四倍过采样验真峰并检查接缝。全曲共用一个 `gainDb`，从目标减实测起算，受峰值余量约束。禁止逐片归一、平均 LUFS 或再叠加 8 dB。音乐目标 −24 ± 1 LUFS、≤ −4 dBTP，短曲目标 −22 ± 1.5 LUFS、≤ −3 dBTP。
4. **复核 [music.json](../tools/audio-orchestra/music.json) 的 Schema。** 根对象 `version: 1`。`tracks[]` 每行的时长和位置均为秒，数值必须有限。

| 字段 | 类型和约束 |
|---|---|
| `id, name, group, bus` | 原曲名或短曲键，`id` 唯一。`legacy`、`lyria4` 为已选两批，`music` 为新增长曲候选，三者均走 `music` 总线。`cue` 组走 `stinger` 总线 |
| `parts[]` | 按播放顺序排列的非空 `{file, duration}` 数组，路径相对仓库根，时长与文件头一致。长曲为短 Ogg，短曲为单个 `audio/music/cue-*.wav` |
| `gainDb, lufs, dbtp, scenes[]` | 一个固定增益及补偿后整曲实测。`scenes` 是按曲池顺序反查的字符串数组，重排时只编辑 `pools` 再执行 `pack`。短曲只列自己的事件键 |
| `preview` | `{part, offset, duration, gainDb, lufs, dbtp}`。`part` 为零基片号，偏移从该片起算，试听窗完全落在一片内，长曲最多 15 秒。墙上使用独立的试听增益与测量值，不能与全曲增益叠加 |
| `loop` | 长曲用全曲秒数 `{start, end, fade}`，短曲为 `null`。满足 `0 ≤ start < end ≤ 总长`，交叉长度为正且小于循环跨度一半和 15 秒。默认首尾交叉至多 1.2 秒，可在生产命令末加 `--loop 起秒 止秒 淡变秒`。按节拍和实测接缝选择，复核交叉后的峰值 |
| `pools{} / pins{}` | `pools[场景键]` 是按首选顺序排的长曲 ID 数组，至少 3 个不同 ID。只追加的新曲先进入轮换。`pins` 核对指定场景首选，`garage.first` 对应 `garage`。按上述轮换规则，取消或解码失败不占历史，暂停续播不重复计数 |
| `startSeconds{} / overrides{}` | 前者按曲名设全曲起播秒，后者按场景再按曲名覆盖。例 `overrides["stage.2,0"]["Clockwork Tea"] = 41`。从真实片长换算片内位置 |
| `events{} / archive[]` | `events.victory` 等映射到 `cue.victory` 等短曲键，短曲不进长曲池。`archive` 的 `{file, source, status}` 只记待核原件，禁止进入播放头表、曲池和发行 |

5. **验收上墙与预算。** `build.py music` 自动写入 `tracks`、各目标池、反查场景和 `headers.json`。刷新[音乐墙](http://localhost:5173/tools/audio-orchestra.html#music)即可按原名试听，直链用 `#music/` 加 `encodeURIComponent(id)`。同一短曲的单曲直链 `#music/cue.victory` 与衔接卡 `#cue.victory` 分开。无需添加 HTML 或新播放器。检查新曲所有场景可达，主线及各赛制首选相邻不重复。新曲默认带 `auditionOnly: true`，制作人批准后才解除该标记并更新媒体白名单与数量断言。`js/audio-lab.js` 读取 `music.json` 的曲池和起点。原生媒体兼容表在 `js/audio.js` 的 `scores` 和 `fieldScores`、`js/battle-audio.js` 的 `campaignTrack` 与 `js/main.js` 的 `WORKSHOP_TRACKS`。发行登记及缺件反例分别在 `tools/release-media-audit.js`、`tools/release-media-check.js`。不得自动放行候选、原始 MP3 或整个 `tools/` 目录。

**普通启动与回环。** 制作人已实听通过七轨。开发与发行共用一个入口，每首只保留当前片与预排的下一片，按解码实际帧长接续，在清单回环区间交叠。原 24 秒截断已解除。持续声跟随实物启停，复验末段、回环、暂停续播、切场、静音和卸载。AI 与自动化的每个读取、切片、分析和试听窗口始终严格短于 30 秒，长时序使用元数据和虚拟时钟检验。

### 三、两条生产流程共用的入库检查

1. **打包。** 每次生产已自动执行 [build.py](../tools/audio-orchestra/build.py) 的 `pack`。手改曲序、复用原件或更换授权版本后也必须重跑。它重建 `scenes`，核实目录与短件一一对应，按真实容器生成 [headers.json](../tools/audio-orchestra/headers.json)。每个路径映射到 `{format, rate, channels, seconds, bytes}`，分别是编码、Hz、声道数、实际秒数与字节数。不得手填头表、拼接长音轨或引用本机私有库。
2. **校验和预算。** 以下均在仓库根执行，任一步非零即停查。`--out` 只放可再生的验收数据。无需 `--overlay`。检查 `audit.json` 零错误、`songs.json` 的片缝和 `wrap`、`effects.json` 的校准及频谱预警。主输出真峰 ≤ −1 dBTP、零削波。试听卡 −19 ± 2 LUFS，两侧差 ≤ 0.5 LU。七轨声部上限分别为 4 / 8 / 4 / 10 / 2 / 2 / 1，现场另限 18 个声源。限幅前瞻 160 帧，起限 −2.4 dBTP。

```powershell
$qa = 'tools/out/audio-orchestra/recheck'
python -B -X utf8 tools/audio-orchestra/build.py pack
if ($LASTEXITCODE) { throw '打包失败' }
python -B -X utf8 tools/audio-orchestra/audit.py --out "$qa/audit"
if ($LASTEXITCODE) { throw '音频体检失败' }
foreach ($test in 'audio-orchestra-check','audio-orchestra/rotation','audio-actions-check','audio-load-check','campaign-audio-check','terrain-sound-check','release-media-check','runtime-contract-check','i18n-check','first-stage-fix-check') {
    node "tools/$test.js"
    if ($LASTEXITCODE) { throw $test }
}
node tools/release-media-audit.js --json > "$qa/media.json"
if ($LASTEXITCODE) { throw '媒体白名单异常' }
```

按 `media.json` 的 `whitelist` 逐项确认发行路径，`summary.releaseAudio` 和 `summary.release` 分别是发行音频和媒体预算。核对 `issues`、`previewMissing`、`summary.review`，按路径去重，1 MiB = 1,048,576 字节。开发件、原件和本机参考库分列。同步更新许可台账与[看板](board-astra.md)的计数和未压缩字节数。

3. **回放和等响。** 新实战声景在 `capture.js` 登记同种子、地形、车辆与真实事件，重采 900 步。非战斗和短曲序列在 `playback.js` 的 `cards(music)` 按清单键与原业务时点编排，复用同一页和时钟。以下命令产生候选回放并与当前数据比对。若确因改了场景、分派或首选曲导致差异，先核对两侧战斗事实一致及实际曲目，再复制到 `tools/audio-orchestra/replays.json`。运行 `calibrate`，核对 `calibration.json` 的 `raw / final / delta`，整卡各侧只允许一份固定补偿。仅在确认需要更新时把输出的 `levels.json` 复制到清单目录。两者都不能直接用未核对的结果覆盖基线。

```powershell
node -e "const p='tools/audio-orchestra/',fs=require('node:fs'),v=require('node:child_process').execFileSync(process.execPath,[p+'capture.js'],{maxBuffer:4000000});fs.writeFileSync(process.argv[1],v);require('node:assert').equal(v.toString().trimEnd(),fs.readFileSync(p+'replays.json','utf8').trimEnd())" "$qa/replays.json"
if ($LASTEXITCODE) { throw '核对原三场实际回放与入库版本' }
node -e "const p='tools/audio-orchestra/',fs=require('node:fs'),v=require('node:child_process').execFileSync(process.execPath,[p+'capture.js','--impact'],{maxBuffer:4000000});fs.writeFileSync(process.argv[1],v);require('node:assert').equal(v.toString().trimEnd(),fs.readFileSync(p+'impact-replays.json','utf8').trimEnd())" "$qa/impact-replays.json"
if ($LASTEXITCODE) { throw '核对实际回放与入库版本' }
python -B -X utf8 tools/audio-orchestra/verify.py calibrate --out "$qa/calibrate"
if ($LASTEXITCODE) { throw '检查等响校准' }
```

4. **逐件和整体验收。** [verify.py](../tools/audio-orchestra/verify.py) 使用与游戏主线相同的混音图。逐项检查无自动起音、无断链、无尾音泄漏。`coverage` 看实际授予的声部，`listen` 看整卡和拆轨，`transitions` 看切换和静音窗，`wall` 逐曲复测，`singles` 逐键逐变体渲染。有本机参考库时再执行 `node tools/campaign-audio-check.js --installed`。

```powershell
foreach ($case in 'smoke','links','controls','interface','coverage','alignment','route','listen','transitions','wall','singles') {
    python -B -X utf8 tools/audio-orchestra/verify.py $case --out "$qa/$case"
    if ($LASTEXITCODE) { throw $case }
}
python -B -X utf8 tools/serve.py
```

在[唯一试听台](http://localhost:5173/tools/audio-orchestra.html)按[听评时点](#orchestra-listen)实听。频谱预警回到具体素材复听，尤其巨炮 1.24～2.52 秒、履带 2.28～3.80 秒和排汽 0.58 秒。记录耳机与普通音箱上的时点和取舍。最后按[放行检查](ARCHITECTURE.md#checks)运行改动 JS 语法、首关实射、34 关战役、突围和同种子音画开关战报对照。涉及混音或生命周期时运行 `python -B tools/gauntlet-horde-browser-check.py`，核对普通入口的实际限峰节点和十二图压力窗口。软件通过和制作人真耳选定分开登记。

## 既有听评与制作方法

下文保留第六版 Alpha 的失败诊断与 [Beta 6 A 的历史选稿及接入验证](#女王巨炮从-alpha-到选定-a-的复盘)。所述旧试听实验、机器私有路径和旧控件仅作溯源，不再是制作或交付入口。新对照统一用[单音](../tools/audio-orchestra.html#sfx)与[实战声景](../tools/audio-orchestra.html#open)。历史 A 与本机参考混音 B 的版本要区分。后者由 [war-audio.js](../js/war-audio.js) 管理，发行构建不启用。

**拿掉画面、名字和额外响度，听者还会把它当成这台机器发出的声音吗？**

收到“像蜜蜂”“像电子琴”这类反馈，先定位哪一段、哪一层暴露了合成痕迹。虚拟引擎可能需要持续音高，金属也可以鸣响。问题在于听到的音高、力度和消失方式是否有一个可信的物理原因。

- 用户说“模糊”“听不清”“太远”时，先查[本项目的听感翻译](#模糊在本项目里通常指什么)。其他描述按[模糊反馈入口](#从一句模糊反馈开始)建立对照，不要求用户先学术语。
- 手头有一条糟糕的候选，从[巨炮诊断](#1-先定位第六版-alpha-为什么像电子音)开始。
- 手头有很多好录音，从[建立参考组](#2-用参考库建立听觉标尺)和[交付前预检](#3-交付前先在本地筛掉明显问题)开始。
- 要决定下一版做法，查看[创作路线](#5-从声音的成因选择做法)。要决定能否采用，查看[盲听与判定](#4-如何盲听如何决定交不交)。
- 公开研究和实务证据附在对应判断旁。诊断分组、排查次序和记录格式可按声源调整，顶部四项门槛始终执行。经确认的差评、实际听过什么、哪些还没测，都要如实保留。

## 1. 先定位第六版 Alpha 为什么像电子音

### 已知事实与待验证问题

本例依据用户在本地试听中选定的参数截图和对两版声音的直接反馈。版本号仅指这次试听台的迭代，和游戏构建号无关。

第五版的价值在于用户认可的**声音关系**。先听见巨炮出膛，随后有强而阴沉的持续耳压，较轻的高频感让看台和机械声变远，炮尾仍能听见。记住当时的对照条件，炮声 01、输入增益 5×、持续耳鸣 93%、高频与环境模糊 23%、低频震荡 35%、延迟 0.9 秒、持续 8 秒。这些数值只描述那一次混音。输入增益经过压缩后，听感不会按倍数增加。

第六版 Alpha 沿用参数，用户仍听出明显的电子感、细小的“叮叮”和蜂鸣。说明同一滑块位置没有保住音色。**把 Alpha 保留为已知反例**，用来检验今后的筛选方法能否发现这类缺陷。第五版是偏好参照，来源为整理过的游戏音效，不能据此认定它是现场原录音。后来的 Beta 已获不同程度认可，不能把 Alpha 的失败结论套给整个第六版。

下面的时间与频率来自本地合成器 `tools/out/steam-cannon/synth.mjs` 的代码设定，按 01 型列举。它们是下一轮消融测试的线索，还没有证据证明用户听到的声音来自其中某个频率。消融指每次只拿掉或换掉一项，再听缺陷是否随之消失。

| 听到的现象 | 优先查什么 | 能推翻猜测的对照 |
| --- | --- | --- |
| 刚开火就有连续几声“叮” | 单听主炮。`discharge` 约在 45、176、310 毫秒重复激发同组钢架振型。查每次是否像同一把小铃铛 | 暂时只去掉回座模态，保留气爆与反射。若仍响，单听反射、独立的装填与命中事件 |
| 约 0.9 秒后有可哼出的细线 | `sensation` 的高频层含一条约 2.64 kHz 向 2.32 kHz 下滑的正弦和窄带噪声 | 保持战场低通不动，仅静掉高频发声。若蜂鸣还在，转查持续耳压和现场机械层 |
| 低处有“小马达”或蜜蜂振翅 | 持续耳压里有约 116 到 97 Hz 的扫频、随动的 2.37 倍频分量和规律起伏。窄带噪声本身也可能显调 | 保留噪声底，只撤掉有音高的分量。若问题仍在，再比较有无规律调制、左右声道及单声道折叠 |
| 单听都可以，叠起来突然很假 | 对齐出膛，查重复的第二个爆点、近远声的先后、两层相互拍动，以及压缩后尾声是否被一起抬高 | 用相同监听响度分别听合成前、压缩后和场景内输出。只在最后出现，先查事件触发、声部竞争与混音 |
| 听得出是炮，却像玩具 | 对比开头是否缺乏突变、炮身是否很快掏空、声尾能否让人想象一个有尺度的场地 | 同一炮口换两种场地响应；同一场地只换炮口。哪一次改变了距离或体量感，就先处理哪一项 |

**旧实验有两个容易误判的地方。** 第五版是参照，第六版是程序版。当时的“只听耳鸣”除了两层耳鸣，还保留低频震荡与风压。要听其中一层，先把低频与另一层调到零再重播。“完整混音”里的高频滑块同时改变高频声和环境低通。直接把它拉到零会改变两个变量，只凭这次对照不能判断是哪一个起作用。后续实验可用以下四个条件分辨，界面尚无独立开关时就记为未测。

| 同一回放，主炮与持续耳压均保持 | 不做环境低通 | 做环境低通 |
| --- | --- | --- |
| 不加高频声 | 听本底是否已经有蜂鸣 | 单靠环境变闷能否表达受震 |
| 加高频声 | 高频本身是否像提示音 | 两者合用是否更有压迫感，还是只增加疲劳 |

如果单靠场景退远已经有效，就允许高频声非常短，甚至省掉。若只有几次回座听起来像铃声，下一版只验证这一项。不要让炮声、耳鸣、响度和空间同时变化，以致下一次仍说不清改善来自哪里。

## 2. 用参考库建立听觉标尺

### 本机音效试听与模块对照

普通入口只需随仓素材。`tools/out/war-sfx-pack/` 的原录音与剪辑混音限本机使用，尚未核实再分发许可。生成脚本列出各层源文件和处理参数。混音输出 `audio/generated/war/` 由 Git 忽略，普通启动、发行和统一试听台均不读取该目录。

1. 本机具备两套参考库时，在项目根目录运行 `python tools/build-war-reference-audio.py`。脚本先核对每条 WAV 的格式、采样率、声道数和时长，拒绝达到 30 秒的文件。战争参考库单次取样最长 3 秒，环境循环最长取 9 秒。片段做起音对齐、声部分层、衰减、短时响度配平和立体声反射。
2. 启动 `python -B tools/serve.py`。用[单音对照](http://localhost:5173/tools/audio-orchestra.html#sfx)按清单键核对，名称与声源追踪查 `node tools/sound-matrix.js` 的开发输出。本机参考库不向试听台提供波形。
3. [直接进游戏](http://localhost:5173/)即可使用混音。[原声音效对照](http://localhost:5173/tools/audio-orchestra.html#sfx)留在统一试听台。车间与院子环境在标题页预载，切页后只保留当前一条。出战时按双方实装模块预载；机枪和机炮按每次真实开火选取变体。直击在 `impact` 按目标 ID 发声，即使装甲挡住且未扣血也能响；跳弹在 `ricochet` 发声，后续 `impact` 跳过。
4. 本机运行 `node tools/campaign-audio-check.js --installed` 核验历史参考库的注册、路径、格式和时长，并复验短曲和事件分派。缺少任一分轨会报出文件路径。无参考库的环境省略 `--installed`，只检查仓库短曲和静默分派。

**女王巨炮**　制作人此前在两份历史成片中选定 B · 重低轰鸣。两者从 0.90 秒起沿用第十七批分轨的 8 秒双耳耳鸣，车毁另在实际终结时触发。[统一页巨炮干声](http://localhost:5173/tools/audio-orchestra.html#sfx/trial.queen.blast)用于比较随仓原声和七轨用声。历史成片仅作本机参考。

**[界面和车间](http://localhost:5173/tools/audio-orchestra.html#garage)**　按钮、切换、确认、受阻、面板开合、库存选取、装拆、移位、付款、出售、修理和奖励各有独立短声。菜单使用界面音量，同一操作优先反馈实际结果。奖励保留原来的四声提示。

点选和拖起模块时响提链声；拆回库存再响拔销、滑扣。返回车间单独叠门轨和回弹声。车间猫有三种短合成叫声，空闲时可探爪按可见按钮，只播放按压动画与对应界面音效；不派发点击或调用按钮业务。奖章落座分三拍，倒计时最后五秒跟随计时鼓逐秒敲铃，裁决再敲一次重音。海选使用稀疏座次，观众与看台底声降至普通赛场的 32%。

**[人声](http://localhost:5173/tools/audio-orchestra.html#sfx/trial.venue.rural.win)和[环境](http://localhost:5173/tools/audio-orchestra.html#sfx/war.amb.rural)**　乡野、后巷、纺织厂、大赛场分别重混观众的破件反应和胜负喝彩，沿用原触发和冷却。环境独立做成 8 秒交叉淡化循环，按场地只开一条，随战斗暂停和离场停止。检查接缝用限定时长的场景回放。

**破坏与运动**：小水罐用玻璃敲击和铜箍共振，水箱强调铜壁和水击。碎玻璃与泼水只用于直接打破储水件。失去支承只响散件，锅炉破壁和实际殉爆分别发声。按真实弹道、装填进度、冷却量和底盘运动触发机械短声。按声音矩阵定位受击和摧毁键，再到统一页比对。

### 2026-12-24 游戏音效与短旋律制作记录

以 `index.html` 当前可用玩法和本机混音为准。按用途计组，变体、同一音源的多次触发和不同音量不重复算。排除双足系列、独立样机、未接入主页面的出征模式、长配乐和角色对白。

- `js/war-audio.js` 共 109 组、139 条本机音频，含巨炮 A 对照。57 件模块都有受击、破坏映射，20 件火力模块都有发射映射。另有原游戏的车毁、发动机、鱼叉收链、广播、猫叫等声音。试听卡数包含连射示例和历史成片。
- [短旋律](http://localhost:5173/tools/audio-orchestra.html#music)按 1～5 顺序为开战号令 1.59 秒、低弦备战 1.89 秒、齐奏报捷 2.97 秒、双句凯旋 4.49 秒、结算落款 1.66 秒。保留第 3 首原文件，另四首重新编曲。当时另有四首本机原曲对照，现已退役。前两首分别用于普通和首领出战，拉杆到位后立即接号令，短曲结束才开始战役配乐。错过拉杆时不补播，跳过徽章也不重复。中间两首用于玩家取胜且留场至少 5 秒的对战；最后一首用于普通胜利战报。女王序战单独编排。领奖四音共 0.75 秒，归界面提示。
- 重建短曲：在装有 NumPy 和 SciPy 的 Python 环境先运行 `python tools/build-arena-cues.py --fetch`，再运行 `python tools/build-arena-cues.py`。原始单音逐条检查 WAV 元数据，拒绝达到 30 秒的文件，只缓存每条前 3 秒。生成器禁止写入 `cue-victory.wav`，`node tools/campaign-audio-check.js` 检查其 SHA256 和全部短曲格式。

**新增 16 组本机音效**（含 2 条环境循环）：

| 优先次序 | 组数 | 用途及触发 |
| --- | ---: | --- |
| 先做 · 战斗 | 4 | 准星首次收紧到位、水冷耗尽时的空管抽气、白旗升起的旗杆与布声、计时归零的终场铃。水罐被击毁时已有破碎声，避免重复。 |
| 先做 · 整备 | 3 | 车间炉火与远处敲铁循环、赛程黑板滑落、出战拉杆推到底。战报背后静默重绘时跳过黑板声。 |
| 随后 · 机械 | 3 | 稳定支架落锁、飞轮释放储能、连续喷火结束时阀门熄火。对应 `braced`、`wheelBoost` 和实际喷射结束。 |
| 随后 · 车间 | 3 | 蓝图保存或覆盖、整车按图换装、材质或耐久升级。只在成功后响，批量操作合并为一次。 |
| 随后 · 赛程与剧情 | 3 | 赛程院子远景循环、奖章落座、剧情换人时翻页。翻页替换原轻点击，不逐字发声。 |

**新增 7 首短旋律**：

| 试听键 | 曲名 | 时长与触发 |
| --- | --- | --- |
| 6 | 败下阵来 | 2.03 秒，低铜管下行两音，战败时替换降调 `ui.error`，避开女王序战。 |
| 7 | 不分高下 | 1.51 秒，平局战报，巴松与单簧管各答一句。 |
| 8 | 第一辆车 | 2.04 秒，鼓边敲击接木管上行，新档首车首次达到出战条件。 |
| 9 | 赛程揭幕 | 2.89 秒，小鼓引入圆号主题，首次打开正式赛程。 |
| 0 | 冲出海选 | 3.13 秒，重现赛程主题并补完末句，海选最后一签首次过关。 |
| Q | 授勋 | 2.82 秒，主赛晋级，铜管与钟琴应答。 |
| W | 捧杯时刻 | 4.92 秒，完整铜管齐奏与定音鼓，主线夺冠和锦标赛捧杯共用。 |

晋级、出线、捧杯优先替换当次 `cue.ledger`，同一战报只用一首。普通领奖保留现有短提示。重试、回看、重复渲染不重播首次达成旋律。

**复用**：武器切组使用 `war.ui.switch`，银行借还与下注退注使用钱币声。13 场支线均指定 `suburb`，复用纺织厂环境，场外战不加观众。友谊赛复用普通开场及胜利短曲。计时判胜仅留场 2.6 秒，跳过凯旋，保留战报乐句。

### 先按用途选，再按声音选

| 参考角色 | 如何选择 | 能回答的问题 |
| --- | --- | --- |
| 物理参照 | 有采录说明、距离和空间可辨的现场录音，尽量来自不同事件或录音批次 | 这种物体实际如何起响、持续、衰减 |
| 风格参照 | 用户认可的成品、第五版、游戏中已接受的相邻音效 | 希望玩家注意什么，允许多大夸张 |
| 反例 | 已被指出蜂鸣、过薄、过亮、像玩具的具体版本和反馈时间点 | 判断方法能否识别已知失败 |
| 留出样本 | 同类、之前没有参与调音或设置判断条件的录音与反例 | 方法能否应付没见过的声音 |

拿到库先记下来源、处理历史、许可、声源动作、材料、空间、距离、听者位置和是否带音乐或混音。未知就写未知。将同一发炮的多支麦克风、裁切版和变调版归为一组，别让同一事件同时出现在调试组和留出组。若只有游戏成品，结论只能到“接近目标风格”，不能把对库的相似度叫作现场真实性。

巨炮优先找近处直达声、同一武器在开阔地与围合空间的差别、旁观距离和远处回响。把来袭呼啸、炮弹落点、开火后受震的主观听觉分开归类。DICE 团队会分别考虑距离、环境与速度，并让同一场地的强声共享可辨的空间特征。实地观察坦克从建筑后驶出时，频率变化和响度变化都值得记。[BOOM 对 DICE 的爆炸录音访谈](https://www.boomlibrary.com/blog/interview-dice/) · [DICE 的现场观察](https://www.dice.se/in-the-dice-news-blog/lets-push-immersive-sound-design)

### 一条录音怎么读

1. **先闭眼写动作。** 用一句话描述谁动了、碰到什么、离多远、在哪里停下。先别告诉听者文件名。再带画面复听，检查声音本身与画面暗示各贡献了多少。
2. **找同一物理起点。** 波形上标第一处可靠直达声为 T0，保留前置机械声的相对位置。另标最大冲击、主体转弱、第一次可辨反射、尾声与底噪交界。不同音源不要一律按最大峰对齐，也不要拉伸到相同长度。
3. **开两张频谱图。** 例如 48 kHz 下先用 512 点 Hann 窗找短促冲击，再用 4096 或 8192 点窗追踪窄带线，约覆盖 11、85、171 毫秒。固定比较双方的频轴、颜色范围和增益。长窗会把相邻瞬态抹开，短窗分不开很近的音高。可以在 Audacity 的多视图里同时看波形与声谱。[Audacity 频谱视图](https://manual.audacityteam.org/man/spectrogram_view.html) · [分析窗说明](https://manual.audacityteam.org/man/spectrogram_settings.html)
4. **按事件画变化，少看整段平均。** 主炮和参照各取起音、主体、反射与尾声，记低频能量何时建立、中频多久散开、高频何时退出。用同一张图看左右两声道，再听单声道折叠。听到规律起伏就量间隔，看到细线就追踪它跟不跟真实动作一起停。
5. **把听感转成可检验的描述。** 比如“前沿够快，回座后仍有一条能跟着哼的音，比同距离参考延续得久”。接着说清楚下一次只改什么、什么现象出现就放弃这个猜测。避免只留下“更重”“再加三倍”或一串均衡器数值。

## 3. 交付前先在本地筛掉明显问题

本节是后续评测方案，当前没有一套已经验证过的自动真假分类器。**机器先负责找可疑段落、排除技术故障、缩短待听名单。没有实际听辨能力时，不能写“真实感已通过”。**

### 同一条候选留三份观察对象

- **分轨**用来确定谁在发出异常音，至少区分物理声源、场地、耳内效果。
- **合成后、总线前**的版本用来查叠层、相位和重复触发。固定输入增益与起点。
- **游戏最终输出**用来查压缩、场景退让、遮挡、连发抢声和提前停播。用相同场地、镜头、操作、回放种子和音量做对照。

取不到某一级就标记缺失。不要拿单声道炮口文件与经过压缩、带人群和双耳效果的成品直接算距离。每次保留一份原增益结果查电平，另用等响副本判断音色。

### 可解释的筛查表

| 要查的风险 | 具体怎么比较 | 报告什么，哪些情况要例外 |
| --- | --- | --- |
| 突然爆音、缺头、断尾 | 检查非有限数、连续满幅、边界突跳、起音偏移、回放实际起止、静音与重复声源。测最终输出真峰值时注明所用算法 | 写故障所在时间和声道。正常限幅与明确设计的硬切需结合事件判断，样本峰值不能冒充真峰值 |
| 合成的“叮”拖得太长 | 在长窗逐帧跟随局部谱峰，用峰相对邻域中位数的分贝差、连续时间、频率漂移描述它。排除接近噪底的帧，再回短窗找激发时刻 | 报出“何时开始、中心频率、比附近高多少、持续多久、对应哪个动作”。钟、金属和刻意耳鸣允许显著窄带，比较对象要同类 |
| 蜂鸣、固定颤动、马达循环 | 同时看显著谱线间距、分频段能量包络的自相关、相邻次击的相似度。对持续引擎另对照转速和负载 | 连续多个周期且与动作无关才值得怀疑。履带随轮速重复可能正确；同一钉死的节拍跨越加速、停车才可疑 |
| 撒一层白噪声就当作爆炸 | 比较每段频谱平坦度、子带峰谷差、低中高频衰减先后及起音强度。查看每层是否同时起、同时停 | 平坦度低可能有音高，也可能只是带宽窄。高平坦度不代表自然。缺少某段结构比单个数值更有解释力 |
| 重量被音量伪装 | 对比起音与主体的峰均比、低频建立、相对初始能量下降所需时间、反射先后。等响后再听小扬声器和单声道 | 若只能靠极低频或更响才胜出，回查炮身中低频、材质和空间。声尾已被底噪淹没时，不强算衰减时间 |
| 多发变成重复采样或抽吸 | 连续触发时比较相邻包络、重复的微小杂声、总线前后波形、声部被抢占与恢复时刻 | 写明是源重复、触发重复，还是总线把背景反复压扁。解决方法各不相同 |

这些量各自只回答一个问题。频谱平坦度可帮助观察能量集中程度，谱对比反映子带峰谷差，起音检测标出变化。音高显著性算法甚至可能对纯音给出较低值，不能单独用来排除刺耳的细线。[librosa 平坦度](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_flatness.html) · [librosa 谱对比](https://librosa.org/doc/0.11.0/generated/librosa.feature.spectral_contrast.html) · [Essentia 起音检测](https://essentia.upf.edu/reference/std_OnsetDetection.html) · [Essentia 音高显著性](https://essentia.upf.edu/reference/std_PitchSalience.html)

### 怎么把库里的很多声音变成有用的对照

1. **先看好样本之间能差多远。** 每个同类组分别统计上述特征，按起音、主体、尾声分开列中位数、四分位范围和散点。对每条参考轮流拿掉其整个录音事件，用剩余参考评价它。这样能看到正常录音也会偏离多少。组太小就直接并排展示，不估计普遍阈值。
2. **再放入已知反例。** 用同一设置检查第六版 Alpha 能否被标出，给出可复查的时间段。再换其他已知好录音，看是否把正常金属声也全判坏。若只会区分响度、采样率、压缩格式或同一批素材的底噪，重做分组。用 Alpha 调过的方法，还要在独立留出组报告漏报和误报的条数。
3. **最后查新候选。** 每个异常都列最接近的两条同类参考、最明显的差异、可能原因、能反证它的一次对照。把指标相近却听起来很差的样本加入反例库，保留原始评价。不要按一个综合分从高到低直接交付。
4. **用实际失败决定是否拦截。** 缺层、意外截断、重复触发、确认失真等直接退回。若能重复定位到已知反例的同类问题，先做消融再决定。若筛查连已知反例都抓不住，就暂停用它自动放行，转到盲听。只剩未解释的离群值时，标出时间点交给听者，不擅自判好坏。

### 怎样把“像蜜蜂”变成能复查的预警

以下数字只用于演示，不代表对第六版 Alpha 的实测结果。

1. 只取主炮的有效尾声，逐帧找高于左右两侧噪声底的峰。相邻帧里频率接近的峰连成轨迹，允许它缓慢下滑。记录最长轨迹的起止、相对邻域的突出程度，以及占有效尾声的比例。把窗口、步长、噪底估法和允许漂移写在结果旁，比较各条时保持一致。
2. 假设候选有一条细线占尾声的 70%，而同场景参考各自只占 6%～18%。回到对应时间检查能否听出一条连续的音，随后只撤下疑似振荡器，再测再听。若线消失而蜂鸣仍在，放弃这项归因，转查周期调制或其他声部。若频谱更干净却让整门炮失去材质，同样不能直接采用。
3. 对照强度相近的正常金属长鸣也做一次。若它也被标成异常，检查是不是把警报器、金属壳和炮尾分在了一组。上面的比例只演示如何读差异，不能复制成“超过多少就是假”的规则。

FAD 原始做法比较两组嵌入分布。环境声研究在不同嵌入下得到的听感相关性相差很大。CLAP 擅长语义检索，能把“炮击”排在前面，仍可能把电子玩具炮选进来。因此它们可辅助从大库找候选，不适合作为一条炮声的合格证。[FAD 原始论文](https://www.isca-archive.org/interspeech_2019/kilgour19_interspeech.html) · [Tailleur 等的环境声评估](https://arxiv.org/abs/2403.17508) · [CLAP 原始论文](https://arxiv.org/abs/2206.04769)

## 4. 如何盲听，如何决定交不交

### 先把“更响”和“更真”分开

选择对应事件和相似长度的上下文，保留原始起音和尾部。先用同一有效区间的响度测量粗调，再由听者小音量交替试听，微调到主观接近，随后固定监听增益。只对整段施加一个补偿增益，记下差值。别把每一小段分别拉齐，那会抹掉要判断的冲击和衰减。另做一轮按实际游戏增益播放，验证真正进游戏时会不会刺耳或淹没其他信息。

ITU 的小损伤听评规范提供了主观调平、固定增益的做法。EBU 也指出，基于三秒短时值的响度范围在短内容中数据不足。不要拿同峰值、同 RMS 或整段同 LUFS 当作已经等响，也不要把广播节目响度目标直接套到一发炮上。[ITU-R BS.1116-3 第 7.2.2 节](https://www.itu.int/rec/R-REC-BS.1116-3-201502-I/en) · [EBU R 128 S1](https://tech.ebu.ch/files/live/sites/tech/files/shared/r/r128s1.pdf)

### 一轮可以直接执行的小型听测

选两条来源独立、视角相近的可信录音，一条已认可的风格参照，一条已知反例，加一两条候选。可按手头资料缩减。混入一份重复片段帮助观察同一个人前后判断是否稳定。随机编号并隐藏来源、波形、版本号和制作方式。由不看映射的人先给意见，最后才揭晓编号。不要提前提示“小蜜蜂”，先收自由描述。

| 轮次 | 怎么听、怎么问 | 结果怎么用 |
| --- | --- | --- |
| 无画面辨认 | 每段先单听一次。“发生了什么？物体多大、什么材质、离你多远？”允许不知道 | 记录第一反应。把巨炮听成小弹簧枪，是事件或尺度问题 |
| 等响成对比较 | 候选分别对可信录音、第五版和第六版 Alpha。轮换左右顺序。“哪段更像真实事件？哪段更重？你会把哪段放进游戏？”允许相近或无法判断 | 三个答案分开统计。候选可以比现场声更合适，也可能比反例更响却一样假 |
| 定位与复核 | 再听并标出最出戏的一刻，描述声音。换掉怀疑层，按原响度复听；换另一条参考或另一发重复 | 同一问题跨顺序、跨样本再现，且去掉某层就消失，才有较强的因果线索 |
| 带画面与连续场景 | 同一回放先单发，再在真实交火密度下听，比较耳机、普通扬声器与单声道。检查听者能否辨认开火、命中、破坏和下一次威胁 | 单发自然但多发疲劳，回查变体、并发和监听退让。记录是否想主动调低音量或关闭某层 |

可选用五档自然度记录单段感受，1 表示“立刻听出人为音调或不可信动作”，3 表示“认得声源，但有一处出戏”，5 表示“动作、材料和距离始终可信”。另记重量感、刺耳感和游戏适配，任何一项都能单独提出问题。听者少时保留每人的选择、分歧、重复片段一致性和原话。不能用平均分掩盖反复出现的尖响，也别因为某人不喜欢参考样本就删掉他的意见。

环境声研究把事件辨认、成对真实感偏好和单段自然度分开。脚步合成研究还把单步组成行走序列供人判断。这里借用这些思路与隐藏对照，属于项目小试。不同发射事件本来就能听出差别，能区分 A 与 B 并不能告诉我们哪段更真实；小样本里没听出差别也不能宣称以假乱真。[Okamoto 等，§3.1](https://arxiv.org/abs/1908.10055) · [Comunità 等的脚步听测](https://arxiv.org/abs/2110.09605) · [ITU-R BS.1534-3 的 MUSHRA 适用范围](https://www.itu.int/rec/R-REC-BS.1534)

### 交付决定

| 状态 | 依据与下一步 |
| --- | --- |
| 退回重做 | 有可复现的故障，或听者反复在相同位置指出铃音、蜂鸣、物体尺度错误等关键缺陷。保留时间点和对照，不把它当成升级版提交 |
| 只可作为待听样本 | 技术预检通过，但没有真人听评、声音组不可比、反例没被识别，或盲听明显分歧。交代缺口，只送最有信息量的一组短对照，说明要判断什么 |
| 可推荐试用 | 有人实际听过。相对反例的关键缺陷已经消失或减轻，面对认可参照能说出具体优劣，回到真实战斗仍清楚且可耐受。保留不利反馈与未覆盖设备 |
| 已确认采用 | 项目负责人明确认可相应版本及使用场景，来源许可、触发、停止与回归验证也已落实。若只认可参数关系，就只记录参数关系 |

**助手不能听时的责任。** 先完成能做的筛选、分段证据和反例复核，说明实际执行了哪些检查。没有听觉输入就不代填自然度，不把“无削波、可解码、能播完”写成“厚重真实”。如已有明确差评，默认继续判为不合格，直到有新的对照证据。

## 5. 从声音的成因选择做法

先选一个最难骗人的细节，做能回答这个问题的最小对照。若移除一层后没人觉得少了什么，就先留空。若连续几轮都在修同一种假音，换声源或换模型比继续叠层更有价值。Farnell 将声音设计组织为物理过程、分析、建模和实现，这里把它用作提问顺序。[MIT Press《Designing Sound》](https://mitpress.mit.edu/9780262288835/designing-sound/)

| 想解决的问题 | 优先尝试 | 什么时候换路 |
| --- | --- | --- |
| 缺真实表面、摩擦、松动、重量 | 自录安全道具或使用许可清楚的单项拟音。跟动作画面做一次，改变接触方式再做一次 | 素材总带固定空间、无法贴合动作时，换更干净的源或只用很短的接触细节 |
| 需要随受力、材料、转速、距离连续变化 | 以实录动作为依据重组录音，程序辅助层一次只映射一个有因果关系的变量 | 调参数只能得到同一电子乐器的不同音符时，回到激励声、材料阻尼和噪声残留 |
| 真实主体已经成立，变体或交互不足 | 保留主体，用程序改变强弱、运动、空间响应或听者状态 | 单发自然但组合出戏时，先去掉重复的起音、回声和互相矛盾的透视 |
| 缺一项难以取得的细节 | 可让 AI 只提议一个短促声层，与自录、合成候选同场盲听 | 夹带音高、音乐、背景、第二次动作或固定混响，无法隔离就淘汰。先确认来源和使用条件 |

### 冲击、钢材、木材和破裂

先听**动作如何注入能量、物体如何回应、能量如何消失**。重击钢板可以从短促的接触声出发，让同一激励带动板件共振，分别控制各频段衰减。若听成钢琴音，先比较去掉长音、只留受冲击激发的窄带噪声、换实录接触头三种差异。若木箱只剩闷响，找断裂的先后和碎片落地，而非给同一声降调。

分析时可以把相对稳定的谱峰和剩余噪声分开观察。只重建最亮的几根线，容易漏掉触感和空气声。Serra 与 Smith 的频谱建模区分可跟踪分量与随机残留。Aramaki 等用时变滤波塑造撞击衰减，并演示了怎样让少量共振融入噪声主体。论文对象主要是物体撞击，不能据此指定巨炮一定要有几根共振线。[频谱建模原文摘要](https://mtg.upf.edu/node/251) · [撞击声动态滤波论文](https://kronland.fr/wp-content/uploads/2006/03/Analysis-Synthesis-of-Impact-Sounds-by-Real-Time-Dynamic-Filtering.pdf) · [作者的材料与感知演示](https://kronland.fr/publications/a-percussive-sound-synthetizer-based-on-physical-and-perceptual-attributes/)

录拟音时可以拿薄板与厚件、悬空与固定、轻敲与拖擦对照。画面表现的是卡扣解锁，就让一次真实的阻力释放决定节奏。PlatinumGames 的拟音记录展示了如何对画面挑选道具和接触面，让拟音师与监听人员现场修正动作。这个做法可迁移到回座、装填和履带松紧。[PlatinumGames 拟音制作记录](https://www.platinumgames.com/official-blog/article/9720)

### 巨炮与爆炸

- **先只听炮本身。** 没有耳鸣、人群退让和画面，是否还像一门有口径、有后坐力的炮？若仅像一团低频风，比较起音瞬态和中频压力；若像一声小鞭炮，比较爆点后是否马上失去支撑。
- **再听它在哪里。** 同一门炮在近处、对面看台和露天远处应有不同的直达声、反射与细节。录音已有强回声时，先关掉额外混响验证。把场地反射、炮身回座、远处落弹分开标记，防止一个动作听成三次发射。
- **最后听人的反应。** 如果主炮本身仍像小玩具，暂时不做耳鸣。只有裸炮通过，再试场景退让、持续耳压、高频感和听觉恢复。通过哪种组合就用哪种组合。

爆炸合成研究曾分别建模冲击、空气与低沉轰鸣，并发现原模型初击与短时高频不足。这是一个具体模型的不足，不能由此推出所有爆炸都要增加高频。[Zong 等的爆炸合成模型](https://aes.org/publications/elibrary-page/?id=22417) · [作者公开稿](https://www.eecs.qmul.ac.uk/~josh/documents/2024/A_Machine_learning_method_to_evaluate_and_improve_sound_effects_synthesis_model_design__doc.pdf)

另一次音效听测中，听者还指出碎片、背景和回响会影响可信度。这里应追问“画面里有什么会振动或落下”，不要为了真实感给每发炮都撒碎片。该会议作者稿注明完整稿未经全文同行评审，且筛除了部分对库样本评分较低的听者，结果只作设计线索。[Garcia、Zong 与 Reiss 的听测及开放反馈，第 3–4 页](https://joshreiss.github.io/documents/2024/Garcia2024Discerning.pdf#page=3)

### 持续听觉、空间与信息优先级

将**发声物、外部场景、听者状态**分别控制。耳鸣出现时，让看台、机械和环境反射逐渐失去清晰度，主炮和耳内声可保留直达细节。关键命中、下一次攻击和必要操作提示要逐项决定是否受影响。用同一条时间曲线协调听感，但在诊断时保留分开验证的办法。耳鸣可以表现为压迫、带宽收窄、空气感或短暂的高频感，不必依赖长时间可哼唱的纯音。

从业团队有用播放数量上限、侧链和动态低通处理特殊攻击的案例。距离混音也可在近处细节与远处低通、反射之间平滑过渡。这里的耳压设计是项目推论，不能由这两个实例反推出其他游戏的实际耳鸣算法。[Double Stallion 的总线混音实例](https://www.audiokinetic.com/download/documents/customer_profiles/AK_C_PROFILE_BAMF_ENG_WEB.pdf#page=4) · [Wwise Project Adventure 距离混音示例](https://www.audiokinetic.com/download/documents/WwiseProjectAdventure_en.pdf#page=97)

试听从舒适的小音量开始，不要求听者用增大音量找细节。出现不适立即停止。若将模拟耳鸣用于玩家版本，建议提供关闭选项、记住选择，并确认关闭后临场反馈仍成立。ITU-T H.872 第 9.3.3 节专门讨论这类选项。这是设计建议，当前文档没有添加设置或改动玩家界面。[ITU-T H.872 标准与免费全文入口](https://www.itu.int/rec/T-REC-H.872-202410-I/en)

### 引擎、履带与蒸汽

引擎先听动力负载，履带先听接地节奏，泄压先听阀门开闭与气流如何枯竭。试一次“同车速但负载不同”和一次“同负载换地面”。若听者只能感到整体升调，补的是新的受力或接触证据。对循环声重点检查接缝、固定的咔嗒、两台车同步起伏、突然停车后的残留。某种规律与机器运动一致时应保留。

Epic 的 City Sample 以加减速录音做玩家车辆颗粒重合成，其他车辆也用循环、过滤噪声和次谐波随速度调制。可借鉴之处是根据交互需求选复杂度，小型项目不必搬入整套工具。[Epic City Sample 的 Vehicle Audio](https://dev.epicgames.com/documentation/unreal-engine/city-sample-project-unreal-engine-demonstration?lang=en-US)

### 如果考虑 AI，先写清缺的是什么

例如只缺回座的一瞬，可以描述“厚钢滑块在负载下滑动一次，碰到止挡后短促回弹，近距离、干声、无持续音高、无音乐和爆炸”。将不同生成结果匿名放进同一组，和普通道具拟音一起做单听与连续触发测试。若真正缺的是场地透视、耳鸣何时出现或玩法同步，优先处理事件和混音，换生成模型未必有帮助。

ElevenLabs 的官方说明给出时长与循环控制，也建议把复杂事件分开生成再组合。FolAI 研究分别控制动作时间与声音语义。能生成一段“像炮”的声音并不能保证回座、命中和听觉恢复都会与游戏同步。[官方音效说明](https://elevenlabs.io/docs/eleven-creative/playground/sound-effects) · [分事件描述建议](https://elevenlabs.io/docs/help-center/product/core-capabilities/sound-effects/how-do-i-prompt-for-sound-effects) · [FolAI 研究](https://arxiv.org/abs/2412.15023)

已有素材只在许可范围内使用。学习时记录发声关系与可验证特征，保留来源；不把来源不明的波形、切片或衍生素材混进原创资产，也不擅自上传参考库。采用生成候选时记录工具、模型、日期、输入来源和当时条款。项目已有音源按 [音效来源与授权](../audio/LICENSES.md) 逐批核对。

## 6. 回到项目，留下可复核的决定

先核对[巨炮单音](../tools/audio-orchestra.html#sfx/trial.queen.blast)，需要新增同场回放时也接在统一页。本地第五、六版在 `tools/out/` 下，属于未入库的调试材料，其他检出目录可能没有。若缺原对照，标明缺口，不把游戏原版冒充第五版。新声音在[前期体验计划 §5](early-game-plan.md)的实际场景再听一次，特别是固定 1 倍速下单发与连续交火的区别。

### “模糊”在本项目里通常指什么

**默认先查两件事。声音有没有贴近听者的主体？能不能听出它发生的那一下，以及紧接着发生了什么？** 能听见一片很响的声音，仍可能听不出人、材料或动作。优先按下面的历史语境排查，不要求用户再解释“模糊”。表中的原因都是待验证的猜测。

| 用户说过的情形 | 翻译成要解决的问题 | 先做的听辨对照 |
| --- | --- | --- |
| “沉闷，很遥远，很模糊”，希望出膛、锅炉爆炸像在耳旁 | 远处扩散盖住近处直达声，或只有低沉的体积，缺少第一下和紧随的破裂 | 保留低频重量，先减远反射，再单换近场爆裂。等响比较，不能靠更响获胜 |
| “分不清哪个是开炮出膛的一瞬间”，炮口调过仍闷 | 时间轮廓不清，开头和尾巴挤成一片，或只剩很窄的一声点击 | 分开听首响、随后一小段爆裂、低沉炮尾。用已选 Beta 6 A 对照，检查爆点后有没有立刻塌回闷轰 |
| 车架“太模糊、太远”，可以有一点钢铁撕裂的刺感 | 为了去刺把材质也磨掉了。近处钢材绷断需要短促粗糙的边缘 | 只恢复断裂瞬间，长鸣和连续刮擦仍收住。闭眼能否认出钢架在受力撕开 |
| 胜利人声“模糊得快听不出来，让人没有感觉” | 听得到场馆却找不到身边正在欢呼的人，或胜利这一刻跟平时底噪没有明显区别 | 先听前排一两人的起嗓、气息和喊声，再开群体、掌声与配乐。能否听出有人先叫好，周围跟着沸腾，且听得出赢了 |
| 欢呼 A “人声太清晰了，让人有一种不适感”，喜欢 B 和 C | 希望听清大家在庆祝，同时给单个嗓音留距离。优先检查是否有一人正对听者、起得太早或独占前景 | 先把最突出的领喊移到侧面、退后半步，让其他人自然接上。保持群体的起势和亮度，再与两侧接声 B、全场爆发 C 比较。不要把整片人声重新滤闷 |

还有三种近似反馈需要分开处理。耳鸣压到很低时“95% 也听不清”，先单听再合听，查遮盖与前后景比例。碎石“结束太快”要查最后一声可辨回弹，不能只查文件长度。用户明确要求高频耳鸣把人群和机械“模糊掉”时，这是有意的听觉变化，保留主炮和持续耳压，检查外界随后能否恢复。三者都不能套用全局提亮。

**听到“贴耳、脆、像 ASMR”时保留的边界**是近、直接、细节清楚。别加电子叮声、长啸或持续刺耳的高频。炮口靠短爆裂，人声靠自然起嗓、气流和音高变化。给人声套炮口的瞬态或把左右声道拉到极端，都要与原始真人干声复核。

**下一次接到反馈就按这个顺序做。** 先单听原始近声，再听处理后的同一条，最后放回带音乐和战斗声的输出。原声已经糊就换录音或片段。处理后才糊就逐个旁路低通、混响、压缩和淡出。回游戏才糊就先查触发时机、遮盖、分组增益和结算截尾。留一份原增益和一份响度匹配的对照，听者只需指出哪一版更近、更能听出动作。把选中项和仍嫌刺耳的位置记回这张表，尚未选择的版本保持候选状态。

### 实例 · 胜利时听得到看台，却听不清人

以首轮试听时的露天看台强力终结为例。单听人浪，能辨出一片人群涌起和退下，很难跟住其中某个人的一声叫好。放回配乐、钢板断裂与爆炸后，连这片人浪也不突出。先分别排查素材与游戏时序。当时乡野场获胜事件只排入几下掌声。若这里听不见叫好，先查有没有触发人声，调均衡无法补出缺席的声部。

| 核对点 | 本次找到的证据 | 试验怎样改 |
| --- | --- | --- |
| 前排在哪里 | [制作脚本](../tools/heavy-foley.py)中 `qual-wave` 的三层都是球场区段，制作时各层低通约 2.87～3.67 kHz | 从未经这轮低通的真人原录音中取喊声，分开安排起嗓和回应，给远看台留出位置 |
| 人声为什么退后 | [战斗分派](../js/battle-audio.js)对露天观众另设 3.3～5.1 kHz 低通。启用配乐时，[音频引擎](../js/audio.js)给这组人声乘 0.26，音效总线还在 2.2 kHz 附近衰减 2.7 dB | 只调整候选胜利人声的前后景，保留其他事件、音乐和总线。不要移除女王巨炮的听觉模糊 |
| 第一声有多少时间 | 首轮试听时主线判胜留场 1.28 秒。强胜首声通常等 0.13～0.26 秒才开始，当时的 `endIn` 在剩余 0.96 秒时开始衰减。这样从起声到开始收声只剩约 60～190 毫秒，后续仍有衰减尾声 | 固定一次判胜，用前一秒就能听出情绪的素材，再检查完整长声。先保住最后一击的辨识度，禁止把迟到的应答硬挤在同一帧 |

体育游戏中把底声、事件反应和可辨个体分别处理的经验见 [Jeff Macpherson 访谈](https://designingsound.org/2013/02/25/spectral-analysis-interview-with-jeff-macpherson/) 和 [EA Sports 录音报道](https://www.mixonline.com/recording/built-games-376058)。本次按这个思路做了三种候选。A 让前排男声领喊，B 让两侧不同的人错开接声，C 让全场迅速涌起，近处仍能听到独立呼喊。它们用来选方向，不能用一次偏好判断究竟是哪一层起了作用。

首轮人声对照已退役。单听取 4.2 秒，各段约 −18 LUFS，比较近感和人群规模。现场样片按同一组战斗事件和同一段配乐离线渲染，保留当时的 1.28 秒留场。旧版沿用原增益和退场曲线，候选同时改变起声、音量和收尾。现场比较包含响度差异，需结合单听判断。

**用户认可 B、C，觉得 A 的人声太清晰，听着不舒服。** 第二轮曾按场地试听。乡野用几位旁观者错开的笑声和叫好，后巷借 B 的左右应答，兰开夏纺织厂试低声部齐喝与厂房短反射，大赛场保留 C 的完整胜利人声。先辨认破件与判胜两次不同反应，再单听前排是否过分突出。第二轮按工作区的玩家胜利举旗演出保留 5.5 秒，原版对照也用相同时间。比较不同轮次时先核对留场时间。四场与乡野两种顺序均待选，未替换游戏原声。

乡野①先笑再起哄，②先叫好再笑。听第一声像是觉得好玩，还是已认出谁赢了，再判断哪种更适合结算。新增的 CC0 笑声取自 craigsmith 的 [Two Men Laughing](https://freesound.org/people/craigsmith/sounds/480783/) 和 [Men Laughing Heartily](https://freesound.org/people/craigsmith/sounds/480806/)。人物身份由场景和表演传达，录音者没有把他们标为农民。分场还复用授权表里的 `480774`、`677411`、`39972` 和 `829452` 等录音。

候选的真人素材来自 [项目授权表](../audio/LICENSES.md)第十、十一批的 `274510`、`346685`、`324892`、`198320`、`829453`、`528799`，另用 [craigsmith 的小群体拍手与欢呼 480738](https://freesound.org/people/craigsmith/sounds/480738/) 中避开对白的片段，均为 CC0。旧版按原触发使用项目成品。后续若采用，按选中版实际取材补登成品来源。

### 人声分支 · 叽叽喳喳地瞎乐

**适用场景。** 乡野场边只有三五个、至多五六个看客。有人没弄明白出了什么事，见旁边的人乐了，也高高兴兴跟两声。街头赛可以挑一小撮围观者这样应和，给沿街两侧的叫好留位置。**大赛场不使用这一支**，包括远处底声和偶发点缀。仍按全场人浪设计，近排也不混入这组卡通笑声。

**听感边界。** 乡野①②的真人哄笑太近、太密。③把四个人的笑声变尖变短，用户听着又有点“邪恶”。保留小个子、鸟儿般轻巧的音色，先听笑声在回应什么。试让一位圆声惊叹，一位接上短短的含糊音节，另两位边应边笑。给每句留气口，避免所有人轮流干笑、独自在结尾补一声尖笑，或用贴耳鼻音和一片掌声填满空隙。

**如何复核。** 先等响、隐去版本听两段，记下更像“一起看热闹”“对着输家笑”还是“听不清在干什么”。再放回同一段破件、击毁和音乐，听反应有没有被炮尾盖住，人数是否像场边几位熟人。若仍像嘲弄，先单独撤掉最突出的那一声，再试改接声时机，别只用升调解决。

[有声笑与听者情绪研究](https://pubmed.ncbi.nlm.nih.gov/11437310/)支持先试带旋律起伏的笑声。[共同发笑的跨文化听辨研究](https://pmc.ncbi.nlm.nih.gov/articles/PMC4855576/)考察了听者如何从短笑判断两人是否熟识。[动画配音师 Marc Silk 的访谈](https://www.slinkyproductions.co.uk/backlight/01-voiceover-character-voices-with-voice-artist-marc-silk/)演示了按情境区分群体中不同角色的反应。上述资料用于设计试听，不能据此给“可爱”定一个音高，或替听者判定成品是否友善。

**年龄感。** 用户听过④后觉得“太小孩了”，想要更像几个青少年结伴看热闹。保留憨厚、好奇和互相接话的感觉。先让一两个人能用饱满的嗓音把欢呼喊完，穿插有高低差的笑声，留一小句叽喳。等响回听时，若每个人都像在捏着嗓子说话，先减小各自的升调幅度，再检查笑句是否剪得太短。猫、狗、牛与人声分轨，单独听过再合听，避免动物叫声盖住人物反应或跟着人声带到街头。

**④的本机对照。** 历史记录采用乡野③、④等响盲听。④把四条 CC0 录音分别剪辑、变调、安排方位，用 [Luckybastard 的元音](https://freesound.org/people/Luckybastard/sounds/252046/)做惊叹，[Rocotilos 的欢呼](https://freesound.org/people/Rocotilos/sounds/341488/)做应和，[geoken1222 的拟声](https://freesound.org/people/geoken1222/sounds/554809/)做叽喳插话，[IENBA 的轻笑](https://freesound.org/people/IENBA/sounds/652991/)穿插其间。街头示例只在第一次破件后插入短回应。

**⑤到⑥的定稿。** 用户指出⑤约两秒处第三个人的“嘿嘿哈”听着吓人。⑥保留四位看客和前两声的距离感，把突出的连笑换成一声短欢呼，再由旁人轻声应和。用户试听后选定⑥。遇到类似反馈，先按时间定位到具体的人，单独换掉那句，再放回整段检查还能否听出同伴在一起看热闹。

**实装。** 乡野一场最多一声短吠，玩家获胜后留场时再听见猫叫和远处的牛声。后巷只在破件时穿插叽喳声，纺织厂用工友齐喝，大赛场保留 C 版人浪。四场分轨和素材来源见[音频授权第十八批](../audio/LICENSES.md)。

### 从一句模糊反馈开始

用户负责描述感受和选择，声音设计者负责把描述变成可听的试验。先记原话、具体事件、最不满意的一刻和已经认可的部分。例如“脆生生直接进耳朵，但不要叮叮当当”同时约束了距离、起音和音色，单独增加高频无法覆盖这些要求。

1. **复述目标并锁住认可项。** 写下“开火当刻最有压力，后面转成低沉扩散，持续耳压仍清楚”，同时记录“电子叮声、长蜂鸣、遥远的闷轰”为反例。用户已经认可主炮时，下一轮耳压实验保持该炮口不变。
2. **把形容词拆成少量可听选择。** “闷”可能来自直达声弱、短时爆裂被滤掉、反射过多、炮尾盖住起音或压缩。先做“近而干／远而散”“短爆裂／拖长轰鸣”等两种短片，让用户指出更接近哪一段。每组只检验一个判断，允许两者都不合适。非专业听者对描述词的理解存在差异，成对反义词能帮助澄清，仍需用声音核对。[Holmgren 等的声音描述词研究](https://dael.euracoustics.org/confs/fa2025/data/articles/000522.pdf#page=1)
3. **带着问题查资料、听素材。** 例如检索武器近场直达声与晚期反射的分层，或爆炸瞬态处理。优先读作者、团队访谈和工具文档，记下它支持哪个猜测、适用条件及怎样推翻。随后在库里找同类近声、远声、`body`、`crack` 和反例，先听再量。来源不明、带强混响或其他事件的样本只承担适合的参考角色。[《Singularity》音频团队访谈](https://designingsound.org/2010/08/03/exclusive-interview-with-the-audio-team-of-singularity/) · [爆炸瞬态处理实例](https://designingsound.org/2013/01/21/transient-enhancement-with-explosions/)
4. **做最小对照并返回场景。** 保存分轨、总线前版本和最终输出，检查原增益与等响副本。先用短片定位，再听完整动作；有条件时隐藏编号和顺序。最终检查以真实开火与命中帧为准，包括人群、机械、耳鸣和碎件尾声。游戏音效访谈中的分层、碎片尾声和场景内反复监听可作实践依据。[Rob Bridgett 访谈](https://designingsound.org/2009/11/30/rob-bridgett-special-tips-for-sound-designers-plus-readers-interview/)
5. **用反馈收敛，并保留退回条件。** 用户只需指出“更像哪一发、哪一瞬不舒服”。开发者记录被保留和被否定的差异。若加强起音后出现“锵”，先去掉长金属鸣响再比较；若几轮仍修同一种假音，换声源或重做该层。出现疼痛、疲劳、关键事件被盖住或已认可项退步，就停止该候选并回到上个通过版本。

这些步骤按问题取舍，不要求每次完整执行一次研究项目。技术故障直接修复，单层缺陷先消融，只有判断不清时才扩大素材或听测范围。公开建议为试验提供线索，用户对具体小样的反馈决定本项目的风格方向。

例如，同一句“还是闷”至少有三种解释。先用同一发炮做下面的短对照，听者没听出改善就换一个解释。每次只让听者回答一个听得出的差别。

| 怀疑哪里出错 | 固定其他条件后的对照 | 只问听者一句 |
| --- | --- | --- |
| 爆点被炮尾淹没 | 保持第一下不动，一份只收短后面的低沉轰鸣 | 哪一发更容易指出出膛的瞬间？ |
| 有爆点，却缺少空气接着炸开的细节 | 保持首响和低频不动，只换后面一小段宽频破裂声 | 哪一发听起来更像一整声爆炸？ |
| 距离太远 | 保持直达声，先去掉长反射，再逐步加回 | 哪一发更靠近你？ |

### 女王巨炮从 Alpha 到选定 A 的复盘

本次按命名版本统计。第六大版经历一个被否定的 Alpha，以及 Beta 1 至 Beta 6 六个阶段。其中从 Beta 3 到 Beta 6 的四个阶段集中修正出膛压力与近感。Beta 6 A/B 在这个阶段内做了四轮内部渲染。它们不能相加成用户退回次数，也不能推断每轮都做过正式盲听。

| 阶段与原话要点 | 暴露的问题 | 后续做法与反馈边界 |
| --- | --- | --- |
| 早期“耳鸣太早”“成了主体”，压低后又“95% 也听不清” | 发声先后、层级与绝对电平混在一起调 | 主炮完整保留，持续耳压成为主炮之下最强陪衬，高频兼顾外界模糊；锁定延迟、时长与比例后再处理音色 |
| 第六版 Alpha“电子音太重”“小蜜蜂” | 沿用参数却丢掉声音的真实触感 | 保留反例，转向真实接触与爆裂细节，检查可哼唱的音高、规律调制及重复激发 |
| Beta 1“真正沉重起来了”，电子叮声明显减少 | 主炮方向获认可，持续耳压缺“精巧细致阴沉” | 保留炮声，单独研究持续耳压，并开始补足小车命中、锅炉与钢架破坏 |
| Beta 2 至 Beta 3“整体不错”，想要更近的爆破、更长泄压和撕裂 | 长度、近感和锋利程度尚未分开 | 延长真实动作过程并加强爆破；用户随后指出撕裂和碎件刺耳，不能把这一阶段整体写成通过 |
| Beta 4“撕裂太模糊、太远”，碎件结束太快 | 全段收高频使近处材质丢失，文件长度也未等于可听落地过程 | 恢复钢材绷断的短促锋利，安排大块先落、小块渐稀和末次回弹，避免长时间尖鸣 |
| Beta 5 炮口“还是很沉闷”，要求多听库内开火声 | 只修极短前沿，随后很快回到闷轰，难听清完整爆裂动作 | 重新筛选并审听近场爆裂，区分直达、气浪、重量与炮尾，另做 Beta 6 A/B |
| Beta 6 用户选择 A，认为“脆响很不错”“整体质感都可以” | 风格选择已明确，需要验证正式接入保持同一效果 | A 用于序战女王巨炮，B 保留对照。认可范围是这一版及场景，设备覆盖和长期疲劳仍按实际检查记录 |

检索记录覆盖 797 项相关候选，其中包含分轨及部分非炮声；实际审听记录覆盖库内 33 条火炮或相关声层，以及 24 条公开 CC0 爆响样本。数量说明筛选范围，不能代替听觉判断，也不能写成“听完几千条”。

A 的制作把短促直达爆点、稍后展开的爆裂气浪、中低频重量和短空间响应分开控制，再于约 0.86 秒接回此前自制炮尾。它使用双声道微时差与声压差增强贴耳感，未制作 Atmos。内部试验曾出现长机械“锵”声，撤下长鸣后留下短裂响。Beta 6 的 B 将爆裂与扩散拉长，它与女王对照页沿用的旧 B「闷响回声」是两套候选，记录时必须写完整版本。

取耳机版开头 1.44 秒，各自按整段响度补偿至约 −18 LUFS。以双声道中任一侧首次超过本段峰值 8% 前约 0.5 毫秒为起点，得到以下对照。数值为双声道均方根电平（dBFS），仅描述这两条短片。

| 起音后的片段 | Beta 5 | Beta 6 A | 用来核对的听感 |
| --- | ---: | ---: | --- |
| 0～12 毫秒，全频 | −19.9 | −12.8 | 第一下能否单独辨认 |
| 70～155 毫秒，4.8～14 kHz | −49.3 | −28.4 | 爆开后能否听见空气撕开的延续 |
| 155～300 毫秒，1.4～4.8 kHz | −36.3 | −27.1 | 转入低沉前还有没有破裂质感 |
| 155～300 毫秒，全频 | −17.5 | −17.8 | 后段总电平是否也一起变大 |

这组结果支持“第一下更强，随后仍有爆裂细节，整段轰鸣没有一起推大”的工程解释。用户明确选了 A，具体是哪项变化导致偏好仍属推断，本轮未用正式盲测证明因果。不要把这些数字当作所有巨炮的频率或电平配方。

**接入核对。** 采用 A 的双耳立体声版本，沿用 5× 输入、93% 持续耳压、23% 高频与模糊、35% 低频震荡，耳鸣从第 0.9 秒起持续 8 秒。炮口和耳压共用一条 8.90 秒录音，车毁按实际命中另起一条 4.99 秒录音。开发试听台按 1 回放。一次 48 kHz 浏览器总线录制中，出膛与命中各触发一次，间隔约 6.68 秒，车毁后留场约 5.18 秒。对齐后取起音附近约 133 毫秒，与 A 原混音的波形相关系数超过 0.99。该检查用来排除接错版本、漏声与截断，不能保证每副耳机听感相同。暂停续播和缺轨回退由 `node tools/campaign-audio-check.js` 复核，重播、切档、停止与静音另在浏览器检查。

参考库与制作来源分别记账。整理的 `war-sfx-pack` 用于学习与对照，选定成品不直接使用其中的原版耳鸣或炮击波形。A 的新爆裂层使用 rubberduck 发布的 [CC0 爆响素材](https://opengameart.org/content/25-cc0-bang-firework-sfx) 与项目已有合法音源，持续耳压按项目程序制作；车毁沿用此前自制组合。具体素材、作者、加工与许可见 [音效来源与授权](../audio/LICENSES.md)，不要把“经过加工”写成“全部独立录制”。后续换源仍逐条核对许可。

### 把本例迁移到其他声音

| 模糊反馈 | 先做哪组对照 | 保住什么 |
| --- | --- | --- |
| 钢架“有一点刺，但很近” | 短绷断与长鸣分开，只改变绷断的锋利程度；对比干声和反射 | 材料近感与受力动作，单独淘汰持续刺耳 |
| 落石“稀里哗啦，大的先掉、小的一点点” | 比较大块着地、碎块散落、稀疏末响的次序与密度，先不加总音量 | 可辨的落地过程，不能只延长静音尾部 |
| 耳压“微妙、阴沉，但要很强” | 主炮不变，只对比持续层的纹理、显现时间与外界模糊；高频发声另测 | 主炮主体、耳压可辨与场景信息优先级 |
| 引擎“像小电机，没负载” | 同速度下比较负载与摩擦层，单独听持续音高 | 动力变化和机械接触，避免全声一起升调 |

接入时看[战斗音效事件](../js/battle-audio.js)是否只触发一次、[音频引擎](../js/audio.js)如何组织总线与声部，再检查暂停、恢复、快速重播、离场和静音。程序检查能验证这些行为。巨炮弹道正确不能证明开火声真实，战役模拟通过不能证明听起来舒服。开发与提交按[协作规则](collab.md)执行。

**每轮只留一张决定记录，写进已有任务或评审信息即可。** 无需另建报告。

| 项目 | 最少写清什么 |
| --- | --- |
| 要验证的判断 | 希望听者听到什么、最怕听成什么；本轮唯一变量和不变项 |
| 对照与条件 | 真实参考、风格参照、反例、候选编号；场地、视角、回放、监听设备、响度补偿 |
| 技术检查 | 实测声部、异常时间段、与同组差异、反例是否抓到、留出组误报与漏报；没测就写未测 |
| 真人听测 | 人数、隐藏顺序、逐项选择与分歧、第一反应原话和时间点；分开记录无画面与实战 |
| 决定 | 退回、待听、推荐试用或确认采用；剩余风险、下一次只改什么，什么结果会改变判断 |

可直接把下面的验收卡放进已有任务记录。未执行的项目填写“未测”，不要预填通过。

```text
版本、文件与使用场景
用户原话、最不满意的时间点、已认可的不变项
本轮判断、唯一改动、能推翻判断的对照
参考与反例、来源许可、输入增益与响度补偿、监听设备
实际听到的事件和异常时间点，分轨／总线前／游戏输出是否齐全
触发次数、命中同步、完整尾声、暂停恢复、重播、静音与离场
用户逐项反馈、是否隐藏编号、分歧与未测条件
决定与采用范围、退回条件、下一轮需要回答的一个问题
```

**本案例保留第五版作风格参照、Alpha 作失败反例、Beta 6 A 作已选风格基线。** 后续只改尚未认可的部分，发现主炮退步就回退相应修改。是否采用 AI，取决于缺少的具体声层与同场对照结果；生成方式本身不能证明真实感。
