# 音效来源与授权

## 全游戏长配乐 · 制作人自有 Lyria 4 曲库

2026-12-31 制作人确认，以下 **23 首全部是制作人自有的 Google Lyria 4 作品**，统一作为本项目长配乐。`legacy` 和 `lyria4` 只标识导入批次。保留全部原件和已选分片，游戏与[统一试听台](../tools/audio-orchestra.html#music)共用同一套分片。[音乐清单](../tools/audio-orchestra/music.json)逐首记录原名、片序、增益、试听窗、循环和适用曲池。

- 既有 13 首的原始 MP3 永久保留在 `audio/music/`。12 月 17 日 9 首，12 月 27 日 4 首。其中 Clockwork Workshop 和 Iron Clash 使用延长版。按本次决定将 81 个 `legacy-XX-YY.ogg` 纳入本项目游戏曲库，保留原有不打包源 MP3 的约定。
- 12 月 29 日的 10 首由制作人提供并确认可加工、随游戏分发。原件保留在制作人处，项目使用 40 个 `lyria4-XX-YY.ogg`。全部 121 片在 `tools/audio-orchestra/music/`，序号从 01 起，只有获选分片进入发行白名单。此处仅登记本项目使用，不推定可以单独出售或另作采样授权。
- 23 份源文件均为 48 kHz 双声道 192 kb/s MP3，容器含 Google LLC、C2PA、trainedAlgorithmicMedia 和 SynthID 字段。字段检查未验签。源标签保持原样，不宣称二次编码保留认证或水印。分片采用 48 kHz 双声道 Ogg Opus、112 kb/s 约束可变码率，统一预留 8 dB，不加入其他音源。下文录音及单音许可不适用于这 23 首。

|曲组与序号|原文件名|片数|
|---|---|---:|
|legacy-01|Backyard Rumble.mp3|4|
|legacy-02|Brass Alley.mp3|5|
|legacy-03|Clockwork Tea.mp3|5|
|legacy-04|Clockwork Workshop.mp3|4|
|legacy-05|Grand Exhibition.mp3|7|
|legacy-06|Iron Clash.mp3|5|
|legacy-07|Loom & Steam.mp3|5|
|legacy-08|Salvo at Docks.mp3|6|
|legacy-09|The Soot Widow.mp3|5|
|legacy-10|Blueprint Daydream.mp3|9|
|legacy-11|Brass & Ragtime.mp3|8|
|legacy-12|Rain on the Iron Roof.mp3|9|
|legacy-13|Sunlit Shed.mp3|9|
|lyria4-01|Victorian Steam Workshop.mp3|4|
|lyria4-02|Clockwork Citadel.mp3|4|
|lyria4-03|Crystal Palace.mp3|4|
|lyria4-04|Difference Engine.mp3|4|
|lyria4-05|Skybridge Skirmish.mp3|4|
|lyria4-06|Iron Advance.mp3|4|
|lyria4-07|Abyssal Shaft.mp3|4|
|lyria4-08|Submerged Iron.mp3|4|
|lyria4-09|Frozen Iron Currents.mp3|4|
|lyria4-10|Iron Trenches.mp3|4|

**容量与边界**

长曲两批分片分别为 22,977,052 和 11,889,347 字节，共 34,866,399 字节。加 12 首短曲 9,199,248 字节，游戏配乐合计 44,065,647 字节。原 13 首 MP3 共 39,248,508 字节，另 10 首仓外母带共 20,305,472 字节，均不重复计包。开发清单、试听台、未选稿与下列存档也不入包。用 `node tools/release-media-audit.js --json` 逐件核算，选用、测量和许可分别复核。

## 竞技场短曲

`music/cue-*.wav` 为本项目编排的 48 kHz、24 位立体声短曲。乐器单音来自 Versilian Studios / Sam Gossner 与 Simon Dalzell 的 [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE)，采样按 [CC0 1.0](https://github.com/sgossner/VSCO-2-CE/blob/440300901dfe9275fd84e0b7763af1f8443ae62e/LICENSE) 提供。

2026-12-24 保留 `victory` 原录音。`call`、`muster`、`crown`、`ledger` 重新编排，新增 `built`、`league`、`defeat`、`draw`、`qualified`、`rank`、`champion`。这 11 首的乐谱、单音路径和混音参数见 [生成脚本](../tools/build-arena-cues.py)。战争参考库及 `generated/war/` 的本机混音未用于短曲，再分发许可尚未核实，不随仓库分发。

## 存档与退役记录

- `audio/music/mechanical-waltz.wav`（2,304,044 字节）能追溯至 `329a42a` 的车间接入，尚无可核实的生成平台、作者授权或制作人保留意向。只在 `music.json.archive` 登记，原件保留，待制作人确认。禁止据此套用 Lyria 或 VSCO 许可，不上墙、不轮换、不进发行包。
- 制作人已淘汰原 23 首地形主题和 16 首备稿（`26807c2`，原登记为 VSCO CC0 乐器及项目合成声部）及 `a88199f` 未选的两条配乐对照。已移除相关音频和独立入口。未查到可将其或其他在库音乐归为 Suno / Udio 的可靠记录。10 件历史**音效**对照仍独立留档，不计入游戏音乐或发行包。

## 音效录音

前三批 WAV 由 `tools/audio-prep.js` 和 `node tools/audio-export.mjs` 解码、混成单声道、剪辑并重采样到 22.05 kHz。第一批全是 **CC0**，第二、三批有 **Mixkit**，授权见下。第四至第六批为 32 kHz 的分层混音，独立制作方法和逐项来源见对应小节。

2026-10-06 经用户同意下载（`49eb83a:docs/feel-audio-plan.md` §3.1）。原始素材放在 `tools/out/audio-src/`，不进仓库；要重新生成，按下表重新下载、解压到同一目录即可。

| 来源 | 作者 | 下载 | 用到的文件 → 本目录 |
|---|---|---|---|
| Impact Sounds 1.0 | Kenney（kenney.nl） | https://kenney.nl/assets/impact-sounds | `impactMining`、`impactPlate_heavy`、`impactPlate_light_001～004`、`impactMetal_light / medium / heavy` → `crush-rock-*`、`crush-plate-*`、`hit-*`（以前的 `impactWood_heavy`、`impactPlank_medium`、`impactTin_medium`、`impactPunch_heavy` 已不用） |
| Sci-fi Sounds | Kenney | https://kenney.nl/assets/sci-fi-sounds | `explosionCrunch_000～004`（只取开头一小段）→ `crush-wood-*`、`crush-machine-*`、`ram-thud-*`、`track-thunk-0 / 2 / 3`、`track-roll-0`；`lowFrequency_explosion` 已不用 |
| RPG Audio | Kenney | https://kenney.nl/assets/rpg-audio | `handleCoins`、`handleCoins2`、`metalLatch`、`metalClick`、`chop` → `scrap-pickup-*`、`chain-*`、`crush-splinter-0` |
| UI Audio | Kenney | https://kenney.nl/assets/ui-audio | `click1～3`、`switch2 / 3 / 7` → `ui-click-*`、`ui-switch-*` |
| Interface Sounds | Kenney | https://kenney.nl/assets/interface-sounds | `confirmation_001`、`error_001` → `ui-confirm-0`、`ui-error-0` |
| Cannon fire | Thimras（OpenGameArt） | https://opengameart.org/content/cannon-fire | `cannon_fire_0.ogg` → `cannon-fire-0` |
| Battle at sea | Thimras（OpenGameArt） | https://opengameart.org/node/136787 | `cannon_hit_1`、`cannon_hit_cannon_1`、`cannon_hit_ship_short` → `cannon-hit-*` |
| 25 CC0 bang / firework SFX | rubberduck（OpenGameArt） | https://opengameart.org/node/92774 | `cannon_01～03` → `cannon-fire-1～3`；`shot_01～03`、`bang_01` → `gun-shot-*` |
| Steam release sounds | bart（OpenGameArt） | https://opengameart.org/content/steam-release-sounds | `steam hisses - Marker #1～3` → `steam-hiss-*` |

### 第二批：做游戏用的音效（2026-10-09 经用户同意下载）

用户觉得第一批不够好，要游戏化的枪炮、履带、发动机声。原始文件放在 `tools/out/audio-src/game2/`（Mixkit 和 Freesound 公开的试听版 mp3）。

- **Mixkit**（mixkit.co）：Mixkit Sound Effects Free License——可以用在商业游戏里，**不用署名**；不能把音效原样转卖或单独分发（放进游戏里用没问题）。
- **Freesound**：下面列出的都是 **CC0**。

| 来源 | 编号 / 作者 | 地址 | → 本目录 |
|---|---|---|---|
| Mixkit | 2809 Explosion in battle、2800 Bomb explosion in battle、1694 Short explosion、1687 Dramatic metal explosion impact | https://mixkit.co/free-sound-effects/explosion/ | `boom-0～3` |
| Mixkit | 2777 Massive explosion in battle、2782 Epic impact afar explosion | 同上 | `boom-big-0～1` |
| Freesound（CC0） | 127845 Tank fire Mixed（GaryQ）、162455 Cannonball（Kastenfrosch） | https://freesound.org/s/127845/、https://freesound.org/s/162455/ | `cannon-fire-0～1` |
| Mixkit | 1700 Gun explosion with long echo、2773 War explosions | https://mixkit.co/free-sound-effects/war/ | `cannon-fire-2～3` |
| Mixkit + Freesound（CC0） | Mixkit 1662 Game gun shot、Freesound 165390 Classic Gunshot（ShawnyBoy） | https://mixkit.co/free-sound-effects/gun/、https://freesound.org/s/165390/ | `cannon-small-0～1` |
| Mixkit | 2758 Explosive impact from afar、2801 Dense bomb impact、2186 Blast hit with echo | https://mixkit.co/free-sound-effects/explosion/ | `cannon-hit-0～2` |
| Freesound（CC0） | 165394 Heavy Machine Gun（ShawnyBoy）、380349 Machine Gun（fennelliott），各切两发单发 | https://freesound.org/s/165394/、https://freesound.org/s/380349/ | `gun-shot-0～3` |
| Freesound（CC0） | 396324 HeavyMachineGun（SuperPhat），切三发单发 | https://freesound.org/s/396324/ | `gun-heavy-0～2` |
| Mixkit | 2753 Tank engine working（0.6 s 起 4 s 做成循环） | https://mixkit.co/free-sound-effects/engine/ | `engine-idle-0` |
| Mixkit | 1628 Old train departure（37.55 s 起 1.9 s，10 下蒸汽喷吐做成循环） | https://mixkit.co/free-sound-effects/train/ | `engine-run-0` |
| Mixkit | 2858 Gear metallic lock sound、2857 Gear fast lock tap、2757 Metal tank gear shift（切短） | https://mixkit.co/free-sound-effects/metal/、/engine/ | `track-clank-0～2`、`track-thunk-1` |
| Mixkit + Kenney | Mixkit 2980 Factory metal hard hit、833 Metal hammer hit、783 Submarine metal impact；Kenney impactMetal_heavy_000 | https://mixkit.co/free-sound-effects/metal/ | `hit-metal-heavy-0～3` |

### 第三批：中弹声（2026-10-09 经用户同意下载）

用户：打在钢板上的声音像金属敲击，不像真的中弹。一发打在车上改成两层同时放：闷响层 + 很短的金属「嘣」层（切掉嗡嗡响的尾音）；炮弹另有带炸裂感的重击；跳弹换成真的弹飞声。

| 来源 | 编号 / 作者 | 地址 | → 本目录 |
|---|---|---|---|
| Mixkit | 2655 Fast impact blow、2150 Impact of a blow、2299 Short bass hit、2143 Hard and quick punch（各切 0.2～0.35 s） | https://mixkit.co/free-sound-effects/hit/、/impact/ | `hit-thud-0～3` |
| Mixkit | 2765 Sword strikes armor、2795 Heavy sword smashes metal（只留最脆的头） | https://mixkit.co/free-sound-effects/hit/ | `hit-ping-0～1` |
| Mixkit | 1687 Dramatic metal explosion impact、3046 Golem stomp、2795 Heavy sword smashes metal | https://mixkit.co/free-sound-effects/impact/ | `hit-shell-0～2` |
| Freesound（CC0） | 30932 bullet ricochet（aust_paul），切三个变体 | https://freesound.org/s/30932/ | `hit-ricochet-0～2` |

第一批里被第二批替换掉的（`boom`、`cannon-fire`、`cannon-hit`、`gun-shot`、`hit-metal-heavy` 的旧素材）不再使用，上表第一批对应的行只作历史记录。

第四批重新制作了 `gun-shot-0～3`、`hit-ping-0～1`、`hit-ricochet-0～2` 和 `cannon-fire-0、2、3`。上表对应条目只记录被替换的旧音源，`cannon-fire-1` 原录音仍在使用。

前三批名字和文件的对应以 `tools/audio-prep.js` 的 `MAP` 为准。游戏里按名字播放（`js/audio.js` 的 `BANK`）。

2026-10-09 改：撞碎小东西原来用敲木头 / 敲锡罐 / 拳击声，听着像敲门；换成 Kenney 爆炸碎裂声的开头（上表 Sci-fi Sounds 那行），履带加了低沉的「咚」和滚动循环。没有新下载。

### 第四批 · 竞技场分层音效（2026-12-15）

下表七项的作者发布页逐项核对为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。在作者享有权利的范围内可商用、剪辑、变调、混合和随游戏分发，不要求署名或同许可发布。保留作者、附件和具体用料供追溯，不表示作者为游戏背书。

| 录音与作者 | 附件及取用文件 | 产物编号（省略 .wav） |
|---|---|---|
| [68 Workshop Sounds](https://opengameart.org/content/68-workshop-sounds) · bart | `workshop.7z` 的 `workshop - *.wav`，车库实录。ratchet1、ratchet2、quiet scrape、low / lower / dull hammering、metal hammering、metal hammering 2、metal / loud / tool clatter、thuds | 除 hit-ricochet 外其余十组均有，逐层切点见脚本 `w/` |
| [33 Metal Clang Sounds (Cast Iron Pans)](https://opengameart.org/content/33-metal-clang-sounds-cast-iron-pans) · bart | `cast_iron_clangs.7z` 的 `cast iron clangs - Marker #*.wav`，编号 28、7、15、9、2 | 依次为 mechanism-lock-0，cannon-light-0 和 impact-punch-1，impact-tear-0，impact-fall-0，impact-fall-1 |
| [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) · rubberduck | `100-CC0-SFX_0.zip` 的 `slam_01/02/03/05/06.ogg` | 01 用于 cannon-heavy-0、impact-punch-0、impact-tear-0，02 用于 impact-fall-1，03 用于 impact-tear-1，05 用于 mechanism-lock-1，06 用于 impact-punch-1 |
| [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) · rubberduck | `25-CC0-bang-sfx.zip` 的 `cannon_01.ogg`、`bang_09.ogg`、`cannon_04.ogg`，烟花录音 | 依次为 cannon-heavy-0、cannon-heavy-1、cannon-light-1 |
| [Mechanical Sounds](https://opengameart.org/content/mechanical-sounds) · BMacZero（Brian MacIntosh） | `mechanical2.wav`、`lightclunk1.wav` | 依次为 mechanism-feed-0、mechanism-lock-0 |
| [Classic Gunshot](https://freesound.org/s/165390/) · ShawnyBoy | 本目录第二批 `cannon-small-1.wav` | cannon-light-0、1 |
| [Cannonball](https://freesound.org/s/162455/) · Kastenfrosch | 本目录第二批 `cannon-fire-1.wav` | cannon-heavy-0、1 |

中炮、连发和短促命中沿用表内相同作者、附件与 CC0 许可。中炮 1 号保留 Kastenfrosch 的原录音，其他三条对应如下。

| 产物 | 项目内 CC0 母带 | rubberduck 的录音 | bart 的录音 |
|---|---|---|---|
| `cannon-fire-0` | ShawnyBoy 的 cannon-small-1 与 Kastenfrosch 的 cannon-fire-1 | cannon_04 | lower hammering |
| `cannon-fire-2` | Kastenfrosch 的 cannon-fire-1 | bang_09、slam_01 | lower hammering、metal clatter |
| `cannon-fire-3` | Kastenfrosch 的 cannon-fire-1 | bang_04 | low hammering、铸铁 15 |

| 产物 | 来自 rubberduck 的 `25-CC0-bang-sfx.zip` | 来自 bart 的车库或铸铁录音 |
|---|---|---|
| `gun-shot-0～3` | `cannon_03/04.ogg`、`bang_02/04/05.ogg`、`shot_01/02/03.ogg` | dull hammering、铸铁 7 |
| `hit-ricochet-0～2` | `cannon_03.ogg` | 铸铁 2、7、9、15 |
| `hit-ping-0～1` | 无 | metal hammering 2、铸铁 15、2 |

重新制作时将取用的车库 WAV 放在素材根目录的 `workshop/`，铸铁 WAV 放在 `iron/`，两套 rubberduck 的 OGG 和两条 BMacZero 的 WAV 直接放在素材根目录，保留上表两条项目内母带。在装有 NumPy、SciPy、SoundFile 的 Python 环境运行 `python tools/arena-foley.py <素材根目录>`。如需重制前三批，请最后运行本脚本，以免旧版覆盖同名文件。除连发、短促命中与中炮的 12 条外，另输出 `mechanism-feed`、`mechanism-lock`、`cannon-light`、`cannon-heavy`、`impact-punch`、`impact-tear`、`impact-fall` 各 0、1 两条。全部 26 条均为单声道 16 位 PCM。无需联网，原始录音包不入库。

本批未混入 Mixkit。原 `cannon-fire-0` 的 [GaryQ 原页](https://freesound.org/s/127845/) 标为 CC0，但提及的混音上游没有完整清单，已替换。其他旧有 Mixkit 录音按 [Sound Effects Free License](https://www.mixkit.co/license/modal/sfxFree/) 及[使用条款](https://mixkit.co/terms/) 仅作为游戏的一部分使用，可商用、修改，无强制署名，不得另作音效库、独立音频或素材源文件再分发。

### 第五批 · 第二场重炮试驾（2026-12-16）

本批取用本地音频集中标明 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 的开放录音。下表链接对应各自发布页，剪辑点、变速和混音见 `tools/heavy-foley.py`。游戏内只在第二场新版及其视听对照中预载，不收录第三方商业游戏的原声音轨。

| 作者及来源 | 用途 |
|---|---|
| t-man95 · [553240](https://freesound.org/s/553240/) | 取现场的一次短促爆响，避开观众说话声 |
| craigsmith · [675605](https://freesound.org/s/675605/)、[675606](https://freesound.org/s/675606/)、[675611](https://freesound.org/s/675611/) | 开火、近处爆响和场地余声 |
| craigsmith · [675469](https://freesound.org/s/675469/)、[675475](https://freesound.org/s/675475/) | 金属挤压、撕裂和回弹 |
| Profispiesser · [583308](https://freesound.org/s/583308/) | 金属冲击与低频余振 |
| kyles · [453351](https://freesound.org/s/453351/)、[453435](https://freesound.org/s/453435/) | 薄钢板、列车摩擦 |
| actioncircus · [385192](https://freesound.org/s/385192/)，FartMuffin · [571421](https://freesound.org/s/571421/) | 厚钢门、链网振动，分段剪作传动和装填拟音 |
| rubberduck · [100 CC0 SFX](https://opengameart.org/content/100-cc0-sfx) | `100-CC0-SFX_0.zip` 中的 `explosion.ogg`，用于落点爆响 |
| kyles · [637500](https://freesound.org/people/kyles/sounds/637500/)、Tom_Kaszuba · [659601](https://freesound.org/people/Tom_Kaszuba/sounds/659601/)、christerljung · [849062](https://freesound.org/people/christerljung/sounds/849062/) | 工程机械、锅炉和轨道滚动，叠加程序生成的轴鸣与齿音，制成装填传动循环 |

重制用法为 `python tools/heavy-foley.py <录音目录>`。沿用试听集的 MP3 预览版本。553240、453351、637500、659601 和 849062 位于 `sources/<编号>.mp3`，675606、675611、453435、571421 位于 `close/shelf/public/<编号>_*.mp3`，其余编号位于 `close/<编号>.mp3`。压缩包也放在 `close/shelf/public/`。输出为 32 kHz 单声道 16 位 PCM，共 14 条，包含 `trial-blast`、`trial-burst`、`trial-split` 各两条和 `trial-slew`、`trial-haul`、`trial-press`、`trial-crush`、`trial-open`、`trial-feed`、`trial-seat`、`trial-lock` 各一条。原始素材不入库。

### 第六批 · 两场试驾分档音效（2026-12-16）

`trial-field-*.wav` 沿用第五批表中的开放实录，另取 Richard27 的 [Debris Falling on Tank 1](https://freesound.org/people/Richard27/sounds/530209/)（[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)）中碎物连续砸在钢板上的不同起音，用于分档撞甲、贯穿和落件。原始预览文件放在 `sources/530209.mp3`。没有使用商业游戏音轨。

按第五批的命令运行 `tools/heavy-foley.py`，第六批另输出 27 条 32 kHz 单声道 16 位 PCM。开火 8 条用现场爆响、近声和自然反射，重炮沿用第五批开火声。车体接触 10 条和撕裂、擦过、贯穿、落件各 2 条取自碎物、薄钢板、车体挤压、围栏和场地回声。装填底声 1 条只用工程机械、列车、钢轨与锅炉录音。逐层编号、切点与混音参数见脚本。

### 第七批 · 两场试驾车体受击、履带和场地响应（2026-12-17）

车体主撞击、金属反弹和履带取自下列 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) 录音。第五批表中的车体碰撞、形变、低频余振、场地爆响和轨道滚动用于叠层。没有使用商业游戏音轨。

| 作者及来源 | 复现用的本地文件 | 用途 |
|---|---|---|
| harrisonlace · [Metal Impact Medium Bang Resonate x17](https://freesound.org/people/harrisonlace/sounds/798843/) | [高音质预览](https://cdn.freesound.org/previews/798/798843_9839964-hq.mp3) 存为 `sources/798843.mp3` | 车身不同落点的撞击与空腔共鸣 |
| Nox_Sound · [Foley Impact Metal Long Mono](https://freesound.org/people/Nox_Sound/sounds/569555/) | [高音质预览](https://cdn.freesound.org/previews/569/569555_9250976-hq.mp3) 存为 `sources/569555.mp3` | 短撞击与大块金属的连续回弹 |
| greatmganga · [t26_moving_01.wav](https://freesound.org/people/greatmganga/sounds/329800/) | `sources/329800.mp3` | 实车行驶的低频滚动 |
| cognito perceptu · [tracked vehicle.wav](https://freesound.org/people/cognito%20perceptu/sounds/121531/) | `close/121531.mp3` | 链节滚过轮组的机械声 |

按第五批命令重制，另输出 `trial-yard-*.wav` 共 18 条 32 kHz 16 位 PCM。四档车体受击共 10 条，穿透、擦过、撕裂各 2 条，履带循环 1 条。另 1 条双声道的 `trial-yard-space-0.wav` 是脚本计算的场地脉冲响应，用于卷积，未采样外部混响或游戏原声。

### 第八批 · 两场试驾钢板受击和露天看台（2026-12-17）

下列录音均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。另沿用第五批的 675469、675475、583308 和第七批的 798843、569555 叠加车体形变与低频余振。未使用商业游戏音轨。

| 作者及来源 | 复现用的本地文件 | 用途 |
|---|---|---|
| dslrguide · [Metal Hit 2](https://freesound.org/people/dslrguide/sounds/321482/) | [高音质预览](https://cdn.freesound.org/previews/321/321482_5485024-hq.mp3) 存为 `sources/321482.mp3` | 手推车金属侧板的短促形变 |
| kmyers1316 · [Kicking_Dumpster.wav](https://freesound.org/people/kmyers1316/sounds/344592/) | [高音质预览](https://cdn.freesound.org/previews/344/344592_6125852-hq.mp3) 存为 `sources/344592.mp3` | 金属箱壳受力的第一声 |
| ldezem · [Anvil - Lokomo 125 kg - Hammer on 6mm steel 1 time short](https://freesound.org/people/ldezem/sounds/386130/) | [高音质预览](https://cdn.freesound.org/previews/386/386130_1655965-hq.mp3) 存为 `sources/386130.mp3` | 只取钢板短击开头的 56 至 89 毫秒，去掉持续的高音 |
| breiti · [Metal Sheet Cabinet Hit against 50cmx50cmx200cm hollow Part 1](https://freesound.org/people/breiti/sounds/342976/) | [高音质预览](https://cdn.freesound.org/previews/342/342976_567141-hq.mp3) 存为 `sources/342976.mp3` | 柜体板壳的低中频共振 |
| eguobyte · [Large_crowd_from_above_stereo.wav](https://freesound.org/people/eguobyte/sounds/360699/) | [高音质预览](https://cdn.freesound.org/previews/360/360699_3471835-hq.mp3) 存为 `sources/360699.mp3` | 高处录制的大厅群声，取听不清个别谈话的片段 |
| itmightgetloud · [Millerntor Stadium Crowd Reaction General Ambience 01](https://freesound.org/people/itmightgetloud/sounds/829454/) | [高音质预览](https://cdn.freesound.org/previews/829/829454_3625328-hq.mp3) 存为 `sources/829454.mp3` | 球场观众席的环境声 |
| itmightgetloud · [Millerntor Stadium Crowd Reaction Excited 01](https://freesound.org/people/itmightgetloud/sounds/829453/) | [高音质预览](https://cdn.freesound.org/previews/829/829453_3625328-hq.mp3) 存为 `sources/829453.mp3` | 破坏发生后两组有延迟的看台反应 |

按第五批命令重制，另输出 `trial-stand-*.wav` 共 18 条 16 位 PCM。四档受击共 10 条、贯穿与擦甲各 2 条，均为 32 kHz 单声道。双声道的看台底声 1 条为 22.05 kHz，集体反应 2 条与场地响应 1 条为 32 kHz。`trial-stand-space-0.wav` 由脚本计算，表示看台两侧错时到达的四组反射。

### 第九批 · 两场试驾车体冲撞、撞甲与撕裂（2026-12-17）

下列录音均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。另沿用第五批的 675469、675475、583308，第七批的 569555 和第八批的 386130。四档撞甲保留本脚本生成的第八批同编号起音，截取前 101 至 152 毫秒并逐渐淡出。未使用商业游戏音轨。

| 作者及来源 | 复现用的本地文件 | 用途 |
|---|---|---|
| kyles · [叉车拆解校车、卡车录音](https://freesound.org/people/kyles/sounds/451665/) | [高音质预览](https://cdn.freesound.org/previews/451/451665_612689-hq.mp3) 存为 `sources/451665.mp3` | 车架撞击、钣金挤弯和接缝脱开 |
| kyles · [machine hydraulic metal cutter close crunch2.flac](https://freesound.org/people/kyles/sounds/453304/) | [高音质预览](https://cdn.freesound.org/previews/453/453304_612689-hq.mp3) 存为 `sources/453304.mp3` | 液压剪切断金属的短裂口与擦甲 |
| craigsmith · [Car body crushed by machine](https://freesound.org/people/craigsmith/sounds/675480/) | [高音质预览](https://cdn.freesound.org/previews/675/675480_2524442-hq.mp3) 存为 `sources/675480.mp3` | 车体被压溃时的低中频形变 |
| craigsmith · [S35-22 Steel girders wrench and tear](https://freesound.org/people/craigsmith/sounds/675486/) | [高音质预览](https://cdn.freesound.org/previews/675/675486_2524442-hq.mp3) 存为 `sources/675486.mp3` | 部件断开后钢梁扭曲撕裂的尾声 |

按第五批命令重制，另输出 `trial-steel-*.wav` 共 20 条 32 kHz 单声道 16 位 PCM。四档撞甲共 10 条，擦甲、贯穿、轻碰、重撞和撕裂各 2 条。

### 第十批 · 两场试驾看台分级反应与礼炮（2026-12-17）

以下实录均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。看台聊天沿用第八批。将球场的多次自然起落分别剪成破件惊呼、掠顶叹声与连破欢呼，终结时另叠近处掌声。

| 作者及来源 | 复现用的本地文件 | 用途 |
|---|---|---|
| itmightgetloud · [Millerntor Stadium Crowd Reaction Chance Missed 01](https://freesound.org/people/itmightgetloud/sounds/829452/) | [高音质预览](https://cdn.freesound.org/previews/829/829452_3625328-hq.mp3) 存为 `sources/829452.mp3` | 破件惊呼、险失叹声、多人欢呼 |
| D.jones · [19 Football Crowd - Reaction To Goal](https://freesound.org/people/D.jones/sounds/528799/) | [高音质预览](https://cdn.freesound.org/previews/528/528799_11431915-hq.mp3) 存为 `sources/528799.mp3` | 连破与获胜的远处人群 |
| schafferdavid · [applauses.wav](https://freesound.org/people/schafferdavid/sounds/198320/) | [高音质预览](https://cdn.freesound.org/previews/198/198320_98337-hq.mp3) 存为 `sources/198320.mp3` | 近处掌声与呼喊 |
| MrAuralization · [远处烟花录音](https://freesound.org/people/MrAuralization/sounds/213238/) | [高音质预览](https://cdn.freesound.org/previews/213/213238_2843367-hq.mp3) 存为 `sources/213238.mp3` | 看台外的礼炮 |

按第五批命令重制，新增 `trial-crowd-*.wav` 共 9 条 16 位 PCM。惊呼、掠顶、连破各 2 条，终结 1 条，均为 22.05 kHz 双声道。礼炮 2 条为 32 kHz 单声道。

### 第十一批 · 两场试驾的后巷与看台人群（2026-12-17）

以下录音均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。另复用第八批球场录音 `829453` 及第十批的 `198320`、`528799`、`829452`。按第五批命令重制。街头的近人分别剪辑、滤波和淡入淡出，游戏中按位置分开播放。看台以不同录音区段错开起势，分层合成立体声。

| 作者及来源 | 复现用的本地文件 | 用途 |
|---|---|---|
| bubbled · [Amsterdam Atmos · de Pijp](https://freesound.org/people/bubbled/sounds/486617/) | [高音质预览](https://cdn.freesound.org/previews/486/486617_5920212-hq.mp3) 存为 `sources/486617.mp3` | 后巷露台闲谈 |
| bvaudio · [Walla Beer Garden](https://freesound.org/people/bvaudio/sounds/677411/) | [高音质预览](https://cdn.freesound.org/previews/677/677411_2883167-hq.mp3) 存为 `sources/677411.mp3` | 户外人群底声 |
| craigsmith · [R27-20-Small Crowd Gasps](https://freesound.org/people/craigsmith/sounds/480774/) | [高音质预览](https://cdn.freesound.org/previews/480/480774_2524442-hq.mp3) 存为 `sources/480774.mp3` | 近处吸气与惊呼 |
| HowardV · [small crowd gasp shock surprise](https://freesound.org/people/HowardV/sounds/264376/) | [高音质预览](https://cdn.freesound.org/previews/264/264376_1654262-hq.mp3) 存为 `sources/264376.mp3` | 后巷擦顶时的集体惊呼 |
| Freesound 已注销用户 · [Crowd Cheer](https://freesound.org/people/deleted_user_2104797/sounds/324892/) | [高音质预览](https://cdn.freesound.org/previews/324/324892_2104797-hq.mp3) 存为 `sources/324892.mp3` | 小群欢呼和拍手 |
| Freesound 已注销用户 · [Crowd Boo](https://freesound.org/people/deleted_user_2104797/sounds/324893/) | [高音质预览](https://cdn.freesound.org/previews/324/324893_2104797-hq.mp3) 存为 `sources/324893.mp3` | 几组不同的起哄与拖长音 |
| Freesound 已注销用户 · [Crowd laugh](https://freesound.org/people/deleted_user_2104797/sounds/324894/) | [高音质预览](https://cdn.freesound.org/previews/324/324894_2104797-hq.mp3) 存为 `sources/324894.mp3` | 零散笑声 |
| Freesound 已注销用户 · [Crowd Cheer](https://freesound.org/people/deleted_user_2104797/sounds/346685/) | [高音质预览](https://cdn.freesound.org/previews/346/346685_2104797-hq.mp3) 存为 `sources/346685.mp3` | 街边呼喊、接声与长欢呼 |
| jbeetle · [3 Men Cheering](https://freesound.org/people/jbeetle/sounds/274510/) | [高音质预览](https://cdn.freesound.org/previews/274/274510_3029356-hq.mp3) 存为 `sources/274510.mp3` | 近处男声叫好 |
| fauxpress · [wolf_whistle](https://freesound.org/people/fauxpress/sounds/42197/) | [高音质预览](https://cdn.freesound.org/previews/42/42197_317797-hq.mp3) 存为 `sources/42197.mp3` | 近处短哨 |
| 1211514 · [whistle](https://freesound.org/people/1211514/sounds/468003/) | [高音质预览](https://cdn.freesound.org/previews/468/468003_9897869-hq.mp3) 存为 `sources/468003.mp3` | 隔开的两声口哨 |
| Ev-Dawg · [Crowd Cheering and Applause](https://freesound.org/people/Ev-Dawg/sounds/360620/) | [高音质预览](https://cdn.freesound.org/previews/360/360620_1772601-hq.mp3) 存为 `sources/360620.mp3` | 后巷掌声、零星口哨 |
| mglennsound · [AF Crowd Boo Hiss Nat end 2](https://freesound.org/people/mglennsound/sounds/678540/) | [高音质预览](https://cdn.freesound.org/previews/678/678540_14787385-hq.mp3) 存为 `sources/678540.mp3` | 远看台分区嘘声 |
| facemusic · [voetbalstad](https://freesound.org/people/facemusic/sounds/39972/) | [高音质预览](https://cdn.freesound.org/previews/39/39972_402676-hq.mp3) 存为 `sources/39972.mp3` | 球场集体惊叹和后排掌声 |
| Sadiquecat · [Synced applause edited 1](https://freesound.org/people/Sadiquecat/sounds/777709/) | [高音质预览](https://cdn.freesound.org/previews/777/777709_5287430-hq.mp3) 存为 `sources/777709.mp3` | 罕见齐声助威下的合拍掌声 |

新增 33 条 16 位 PCM。`trial-crowd-alley-*.wav` 包含 20 条 32 kHz 单声道反应和 1 条 22.05 kHz 立体声聊天循环。`trial-crowd-qual-*.wav` 包含 12 条 22.05 kHz 立体声反应。

### 第十二批 · 两场试驾的枪炮撞甲与撞车惊呼（2026-12-17）

以下两条实录均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。按第五批命令重制。枪弹保留真弹击钢起音并截去靶板长鸣，炮弹以钢板、车架和形变录音合成。没有使用商业游戏的音轨。

| 作者及来源 | 复现用的本地文件 | 用途 |
|---|---|---|
| vumseplutten1709 · [novasound400.wav](https://freesound.org/people/vumseplutten1709/sounds/372185/) | [高音质预览](https://cdn.freesound.org/previews/372/372185_3406193-hq.mp3) 存为 `sources/372185.mp3` | 高速弹击中 1 厘米厚钢板的短促起音 |
| Stereo Surgeon · [Metal Sheet Hit](https://freesound.org/people/Stereo%20Surgeon/sounds/262516/) | [高音质预览](https://cdn.freesound.org/previews/262/262516_2297168-hq.mp3) 存为 `sources/262516.mp3` | 钢制工具敲击钢板的脆口 |

另复用前批次的 `321482`、`386130`、`451665`、`530209`、`569555`、`583308`、`675480` 制作金属撞击，`480774`、`264376`、`829452`、`39972` 制作两处观众的短惊呼。新增 14 条 16 位 PCM。枪弹 `trial-steel-bullet-*` 6 条、炮弹 `trial-steel-shell-*` 4 条、后巷 `trial-crowd-alley-intake-*` 2 条均为 32 kHz 单声道，露天场 `trial-crowd-qual-intake-*` 2 条为 22.05 kHz 立体声。

### 第十三批 · 两场试驾的递进惊呼（2026-12-17）

从前两组场地实录中另取起声，按第五批命令重制。后巷用 `346685`、`324892` 的近人欢叫，露天场用 `39972`、`829452`、`829453` 的分区人声，来源和授权见第十、十一批。新增 6 条 16 位 PCM。后巷 `trial-crowd-alley-rise-*` 3 条为 32 kHz 单声道，露天场 `trial-crowd-qual-rise-*` 3 条为 22.05 kHz 立体声。

### 第十四批 · 两场试驾的钢履带和蒸汽机（2026-12-17）

以下两段均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，按第五批命令重制。

| 作者及来源 | 复现用的本地文件 | 用途 |
|---|---|---|
| Bansemer · [Steam Tractor](https://freesound.org/people/Bansemer/sounds/206088/) | [高音质预览](https://cdn.freesound.org/previews/206/206088_341440-hq.mp3) 存为 `sources/206088.mp3` | 早期蒸汽拖拉机行驶时的连杆和车体颤动 |
| birdOfTheNorth · [single steam train chuff](https://freesound.org/people/birdOfTheNorth/sounds/623817/) | [高音质预览](https://cdn.freesound.org/previews/623/623817_12923717-hq.mp3) 存为 `sources/623817.mp3` | 蒸汽机车的单次排汽 |

复用前批次的 `121531`、`329800`、`453435`、`385192`、`571421`，录音位置及许可见第五、七批。新增 `trial-track-roll-*` 滚压循环 1 条、`trial-track-link-*` 链板过轮 5 条、`trial-track-chuff-*` 做功排汽 4 条，均为 32 kHz 单声道 16 位 PCM。

### 第十五批 · 两场试驾的老式柴油机启动声（2026-12-17）

下列实录均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。按第五批命令重制。

| 作者及来源 | 复现用的本地文件 | 用途 |
|---|---|---|
| eZZin · [Tractor start.m4a](https://freesound.org/people/eZZin/sounds/561724/) | [高音质预览](https://cdn.freesound.org/previews/561/561724_2175308-hq.mp3) 存为 `sources/561724.mp3` | 老式 Volvo BM 柴油装载机冷启动的逐次爆燃和机械敲击 |
| roboroo · [Diesel_engine_Startup](https://freesound.org/people/roboroo/sounds/436786/) | [高音质预览](https://cdn.freesound.org/previews/436/436786_3206727-hq.mp3) 存为 `sources/436786.mp3` | 柴油拖拉机启动瞬间的低频震动 |

复用第五批 `385192` 的短促金属回响，新增 `trial-track-knock-*` 6 条 32 kHz 单声道 16 位 PCM。按行程单独播放，各拍之间没有连续发动机底声。

### 第十六批 · 两场试驾分档点火与怠速（2026-12-17）

按第五批命令重制。复用第十五批的 `561724` 和 `436786` 柴油机实录，以及第五批的 `385192` 金属回敲，均为 CC0。低档 `trial-track-low-*` 和高档 `trial-track-high-*` 各 6 条，中档沿用 `trial-track-knock-*`。怠速 `trial-track-idle-0` 从 `561724` 的运转声截取低频和轻微的气门节拍。新增 13 条 32 kHz 单声道 16 位 PCM。

### 第十七批 · 序战女王巨炮与击毁

两条成品为 48 kHz 双声道 16 位 PCM。外部录音均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。参考库只用于听辨和测量，成品没有取用其中的波形。

| 成品 | 来源与加工 |
|---|---|
| `trial-queen-blast-0.wav`（8.90 秒） | Beta 6 A 耳机版。取 rubberduck 的 [25 CC0 bang / firework SFX](https://opengameart.org/content/25-cc0-bang-firework-sfx) 中 `cannon_02/03/05`、`shot_02`、`bang_05/06`，结合第五批 `trial-blast-0/1` 和第十二批 `trial-steel-bullet-2` 的短起音，分带、错时并生成短反射，接回 Beta 4 炮尾。持续耳压、高频、震荡和风压由项目用噪声、滤波、包络和场地响应制作。保留总线压缩前的半幅混音。 |
| `trial-queen-wreck-0.wav`（4.99 秒） | Beta 5 击毁混音。复用本表的 `trial-steel-*`、`trial-field-*`、`trial-yard-*`、`trial-burst-*`、`trial-track-link-*` 和 `steam-hiss-*` 等，分层制作撞甲、撕裂、锅炉爆炸与泄压。落石取自 themightyglider 的 [Moving Boulder](https://opengameart.org/content/moving-boulder)（`boulder_drop_0`、`move_boulder_0`）和 [Breaking Rock](https://opengameart.org/content/breaking-rock)（`rock_break_0`），按大块到小块错开落地与回弹。 |

### 第十八批 · 四场地欢呼与乡野动物

十条成品均为 48 kHz 双声道 16 位 PCM。下列新增实录均为 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。其余实录的作者、来源和授权见第八、十、十一批。

| 作者及来源 | 用途 |
|---|---|
| Luckybastard · [ooh aah.wav（252046）](https://freesound.org/people/Luckybastard/sounds/252046/) | 乡野的惊叹与应声、街边插话 |
| Rocotilos · [Woo Hoo（341488）](https://freesound.org/people/Rocotilos/sounds/341488/) | 乡野第三位看客的短欢呼 |
| geoken1222 · [Gibberish voice（554809）](https://freesound.org/people/geoken1222/sounds/554809/) | 乡野及街边的短叽喳声 |
| IENBA · [Girl Giggle（652991）](https://freesound.org/people/IENBA/sounds/652991/) | 乡野与街边的轻笑 |
| Sadiquecat · [Joyful - Wouhouh（801291）](https://freesound.org/people/Sadiquecat/sounds/801291/) | 乡野看客的欢呼 |
| craigsmith · [小群拍手与欢呼（480738）](https://freesound.org/people/craigsmith/sounds/480738/) | 后巷、纺织厂及大赛场的掌声层，取无对白片段 |
| JovianSounds · [Single Dog Bark (King Charles Spaniel)（502655）](https://freesound.org/people/JovianSounds/sounds/502655/) | 乡野篱笆边的一声短吠 |
| Sadiquecat · [Adult female cat - Perran Meow 2（814891）](https://freesound.org/people/Sadiquecat/sounds/814891/) | 乡野左侧的猫叫 |
| spurioustransients · [Cow moo #8（513565）](https://freesound.org/people/spurioustransients/sounds/513565/) | 乡野远处田地的牛叫 |

| 成品 | 来源与加工 |
|---|---|
| `trial-venue-rural-react-0.wav`、`trial-venue-rural-win-0.wav` | 采用乡野第六版。反应声取 `252046`；胜利声取 `252046`、`801291`、`341488`、`554809`、`652991`。按四位看客的方位剪辑、变调、调整短句时长和接声，加入场外短反射。保留第五版反应声的前 0.522 秒、胜利声的前 0.741 秒，后续改为短欢呼、轻笑和应声。第五版的 `611480` 连笑与 `818916` 短笑未进入这两条成品。 |
| `trial-venue-rural-dog-0.wav` | 从乡野第五版的独立动物轨裁出 `502655` 的短吠及其反射，保留原音高，滤去低频噪声并淡入淡出。 |
| `trial-venue-rural-pasture-0.wav` | 从同一独立动物轨裁出 `814891` 的猫叫与 `513565` 的牛叫及其反射，保留两者先后间隔与远近关系，保留原音高。 |
| `trial-venue-alley-react-0.wav`、`trial-venue-alley-win-0.wav` | 反应声采用第五版街边插话，先以第十一批 `346685`、`324892` 制作短反应与散拍，再接 `554809`、`252046`、`652991` 的小群体应答。胜利声采用已选的两侧接声方向，取 `346685`、`324892`、`480738` 和第十一批 `677411`，剪辑、轻微变速、左右错开并加短墙面反射。 |
| `trial-venue-suburb-react-0.wav`、`trial-venue-suburb-win-0.wav` | 兰开夏纺织厂独立配音。反应声取第十一批 `480774`、`346685` 及 `480738`；胜利声取第十一批 `39972`、`346685`、`677411`、第十批 `528799` 及 `480738`。低声部齐喝、工友接声与掌声分层，加入厂房短反射。 |
| `trial-venue-qual-react-0.wav`、`trial-venue-qual-win-0.wav` | 反应声取第八批 `829453`、第十一批 `324892` 和第十批 `829452`。胜利声采用已选 C 版，取第十一批 `346685`、`274510`、`324892`、第八批 `829453`、第十批 `528799` 及 `480738`，把前排独立呼喊与全场人浪错时分层，控制峰值并淡出。 |

各场地的人声成品仅包含观众声及对应反射。乡野猫、狗、牛使用独立成品，由场地调度；大赛场不混入小群体卡通人声分支。没有加入参考库波形、试听片内的炮声或配乐。

### 第十九批 · 12 月 28 日小炮与喷流的来源补证

12 月 31 日复核。旧试听 `a88199f`、正式接入 `329a42a`。用本机留存的 `arena-foley-1228/foley.cjs`（文件 SHA-256 `39e9faeab14b228e6d987bbbf76738160cd17671e619049e654a9f3928ac01e8`）在临时目录重制，26 个源件先验 WAV 头，15 个 32 kHz 立体声 16 位 PCM 结果与当时的样本逐字节相同。以下五件再与现役逐字节比对。取材均可回查本页 CC0 声源，另有该脚本自行产生的程序层。历史制样脚本不随游戏分发。

| 现役文件 | 对应旧样 | 录音、分层与依据 |
|---|---|---|
| `cannon-eject-0.wav` | `cannon-c` | 第十二批 `trial-steel-bullet-2`，第六批 `trial-field-fire-light-0`，第二批 ShawnyBoy 的 [165390](https://freesound.org/s/165390/)（`cannon-small-1`），第五批 `trial-blast-0`，第四批 `mechanism-feed-0`、`mechanism-lock-1`、`hit-ping-0`。程序薄壳回弹与短反射。未使用 `cannon-small-0`。 |
| `jet-fire-0.wav` | `fire-c` | 第四批 `mechanism-lock-0` 与第六批 `trial-field-fire-mg-2` 起音，分带气流、火团与火星由程序生成。 |
| `jet-fire-hit-0.wav` | `fire-hit-c` | 第六批 `trial-field-glance-1`、`trial-field-debris-1`，第九批 `trial-steel-glance-1` 及第四批 `impact-punch-1`。另有热胀振动、气流与火星。 |
| `jet-steam-0.wav` | `steam-c` | 第四批 `mechanism-feed-1`、`mechanism-lock-0`，第一批 `steam-hiss-0/1/2`，另有程序气流和变压哨音。 |
| `jet-steam-hit-0.wav` | `steam-hit-b` | 第七批 `trial-yard-hit-light-1`，第四批 `impact-punch-1`，第六批 `trial-field-debris-1`，另有程序水滴、气流与受压板鸣。 |

来源核实和听感验收分别记录。以上不涉及本机战争参考库，也不覆盖工坊示例的音源。

### 第二十批 · 全游戏音效与工坊示例 · 2026-12-31

本批经制作人实听通过，其中 214 件用于主线，5 件仅供工坊示例。发行清单按[媒体审计](../tools/release-media-audit.js)逐件核对。表中作者的发布页均明确标注 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)。许可证明允许取用、剪辑与混合，不证明每条素材都由实物现场采集，也不表示作者推荐本游戏。保留作者与附件名便于复核。新文件均位于 `tools/audio-orchestra/sfx/`，为 48 kHz、16 位 PCM WAV。共 219 件新文件，另按原路径引用 219 件仓内短音频。各键、变体和校准增益见[试听台清单](../tools/audio-orchestra/sfx.json)。按动作截取、重采样、滤波、错时、交叉淡化与峰值校准，清单中固定增益只应用一次。未发布独立音源包。

| 作者与授权页 | 附件 | 取材和加工 |
|---|---|---|
| [StarNinjas](https://opengameart.org/users/starninjas) · [翻书实录](https://opengameart.org/content/10-book-page-flips) | `book_flips_-_starninjas.zip` | `book_flip.1/5/7.ogg`。裁去翻动前的等待，分别取轻翻、压印前铺纸、旗面与伞布 |
| rubberduck · [木与金属](https://opengameart.org/content/100-cc0-metal-and-wood-sfx) | `100-CC0-wood-metal-SFX.zip` | `keys_01/04`、`lock_open_01`、`hammer_01/02`、`metal_close_01`、`metal_hit_02`、`metal_sheet_03`、`metal_spring_02`、`metal_falling_02`、`tools_04`、`wood_breaking_01/02`、`wood_close_01`、`wood_cracking_03`、`wood_hit_01`、`wood_hammer_02`、`wood_falling_04`、`wood_squeak_02`。分别处理机件、紧固、工具、木架、碎片与界面拟音 |
| rubberduck · [水与飞溅](https://opengameart.org/content/40-cc0-water-splash-slime-sfx) | `water-splash-slime-sfx.zip` | `loop_water_01/03`、`splash_02/06/09/13`、`bubble_01`，只取水声部分，处理水面、喷射、触水与冷却 |
| IgnasD · [冰裂](https://opengameart.org/content/ice-breakingshattering) | `IceShatters_0.zip` | `IceShatters/LedasLuzta.ogg` 和 `LedasLuzta4.ogg`，作为冰层碎片，叠加木材受力、水声与风 |
| Till Behrend，TinyWorlds 代发 · [玻璃破裂](https://opengameart.org/content/glass-break) | `glass_breaking.wav` | 分开短触击与整片散裂，配合舱板、金属与水花 |
| TinyWorlds · [锅内沸腾](https://opengameart.org/content/boiling-water-loops) | `cooking_without_cover_01_0.ogg` | 锅内烹煮实录，分段制作水冷、阀口、喷流、环境 |
| themightyglider · [碎石](https://opengameart.org/content/breaking-rock)、[滚石](https://opengameart.org/content/moving-boulder) | `rock_break_0.ogg`、`move_boulder_0.ogg`、`boulder_drop_0.ogg` | 沿用第十七批的三个素材，原页注明上游 SoundCollectah 109360、IDLauncher 513236、magnuswaker 522099。分别处理载重、推石、爆心和坠地 |
| AntumDeluge · [壁炉](https://opengameart.org/content/fire-crackling)、[自行车转铃](https://opengameart.org/content/rotating-bicycle-bell) | `fire-1.wav`、`bicycle-1.wav` | 壁炉裂响用于车间、铸造与喷火，转铃补短促起音 |
| PWL · [钟声](https://opengameart.org/content/bell-dingschimes) | `bell_ding2.wav` | 原主峰约 962 Hz，按既有音高制作四音和警铃。警铃含实物转铃，四音节拍沿用原件 |
| Bashar3A · [风声](https://opengameart.org/content/mild-wind-background-noise) | `wind background noise 2.wav` | 原件 44.5096 秒，44.1 kHz 双声道浮点。只从 3 秒处定位切出 12 秒，然后在短件上制作穿行风与环境层 |

仓内材料按原批次追溯。第一批 Kenney 铜币只与其他实体操作层混合，bart 排汽声只做气流质感层。第二批用 SuperPhat 连发和保留的 Kastenfrosch 炮声。第四至十六批按每件最终来源核对车库、钢板、近爆、看台、实车和蒸汽机车实录。第十七批巨炮只给副本做峰值包络与增益处理，保持原双声道、全长和 0.9 秒耳压时序。第十八批选定人群保留，车间猫截自乡野 `trial-venue-rural-pasture-0.wav` 前段的 814891，避开后段牛叫。第十九批保留小炮退壳的既有录音与辅助层，旧喷流四件只作对照。

本次没有把本机战争参考库、Mixkit、原工坊包、音乐或历史对照的波形加入新文件。原有 Mixkit 条目仍受原游戏内使用条件限制。示例 15 声仅配官方候选映射，旧波形权属仍待核实。原序战、选定人声和历史音效对照全保留。本批素材许可不等于已获制作人听评或默认切换批准。

### 第二十一批 · 炮击、冰水、掩体与杂兵 · 2027-01-01

制作人已在[统一试听台](../tools/audio-orchestra.html)听评通过本批全部短件。89 个 `sfx/review-*.wav` 共 7,187,502 字节，均为 48 kHz 单声道 PCM16，单件 0.120～2.564 秒。70 个声音键全部进入七轨播放和发行文件表，保留交接时的文件名、波形和增益。源件遵循 [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)，保留上游归属。未使用本机战争参考库、Mixkit、配乐或权属待核的示例包波形。

| 范围 | 来源与定位 | 加工与复验 |
|---|---|---|
| 炮击、落点、冰水与掩体 32 件 | [39 件短源表](../tools/audio-orchestra/impact-sources.json)列出描述、短源路径、头信息及 SHA-256。仓内 16 件沿用第五、六、七、九、十九批的炮声、金属、弹壳和机件。另 23 件沿用第二十批 rubberduck 的木、金属和水、IgnasD 的冰、Till Behrend 的玻璃、themightyglider 的碎石与滚石。原始附件名和许可链接见上表 | [逐层配方](../tools/audio-orchestra/impact.py)按原生瞬态选取 190 层，逐一变速、带通、调整起落沿和错时。数字切点及延时以秒计。按每件所属轨整件校准，量化后回读 |
| 杂兵与锅车 57 件 | [交接原表](../tools/audio-orchestra/mob-sources.json)保留 27 件仓内短源、许可链接、描述、切点、头信息和 SHA-256，归属见第一、四、五、六、九、十二、十四、二十批。交接清单 SHA-256 为 `0cd3de796f647064449db291ab86fe37085ce21350afa206e9149e9b28fb4acd` | 187 层，切点以毫秒计。成品按原清单 `cues` 键加 `mob.` 前缀，`alternatives` 三件归到主键的第二变体。交接文件改名入库，字节不变。`appliedDb` 已烘入，播放补偿为 0 |

所有入库 WAV 的文件名、实测响度、真峰、时长与变体归属在[声音清单](../tools/audio-orchestra/sfx.json)。许可、自动检查与制作人听评各自登记。获选七轨和配乐沿用原决定。
