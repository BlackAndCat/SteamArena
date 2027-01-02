# 蒸汽竞技场

维多利亚蒸汽朋克风格的像素载具构筑与对战游戏。用车间里的实物搭车、编排炮组，在赛场观察挡弹、跳弹、穿透、脱落与热量变化，再按战果改车。首页使用 HTML、CSS、JavaScript、Canvas 2D 和 WebAudio，浏览器预览无需安装依赖或打包。

[协作规则](docs/collab.md) · [当前看板](docs/board-astra.md) · [前期体验](docs/early-game-plan.md) · [架构与改动边界](docs/ARCHITECTURE.md) · [制作 MOD](modding/README.md)

## 启动

在仓库根目录运行下列命令，打开 [游戏首页](http://localhost:5173/)。使用同一份 `main` 开发、编辑、试玩与验收。

```sh
python -B tools/serve.py
```

服务默认只监听本机 `127.0.0.1:5173`，禁止浏览器缓存。可在命令末尾另加端口号。每个浏览器来源拥有独立的本地存储，换端口或在 `localhost` 和 `127.0.0.1` 之间切换会看到不同进度。控制台的 `SA.BUILD` 显示当前规则和画面标记。

- **第一次玩**　序战退场和两句转场结束后，用四件库存搭出首车。桌面用 A/D 或左右键行驶，鼠标瞄准，左键或空格开火。重炮在序战松手发射，机枪按住连射。触屏可同时驾驶与瞄准。
- **继续游戏**　主档只认 `steam_arena_save_v4`，个人蓝图库只认 `steam_arena_blueprints_v2`，分享码只认 `SA3:`。旧测试档和旧码不迁移。读到坏档时保留原件，主动恢复须先完成备份。试驾、自由赛、作者草稿和 MOD 演练均与正式结算隔离。
- **核对语言**　可打开[简体中文](http://localhost:5173/?lang=zh-CN)或[英文](http://localhost:5173/?lang=en)验证。现行语言登记见 [i18n.json](config/i18n.json)。语言偏好独立于游戏进度。
- **试驾双车突围**　[履带过多佛白崖](http://localhost:5173/?feel=1&terrain=dover&convoy=1)或[四足下巨塔长阶](http://localhost:5173/?feel=2&terrain=tower&convoy=1)。用左上原有的编队键让僚机开路、护背或殿后，向右推进看远炮和终点信号。换 `terrain` 可试[全部十二场](docs/ARCHITECTURE.md#突围编队和场地)。试驾不写主档。
- **试装蒸汽回路**　[双喷](http://localhost:5173/?feel=1&terrain=parade&convoy=1&steam=jet)向右开约六秒再喷，观察罐到喷头的冷光。[反装抛射架](http://localhost:5173/?feel=1&terrain=parade&convoy=1&steam=ram)让车停稳，瞄左上方按住开火。第一发出膛就按住 `D` 借力冲锋，松着油门会自动刹车。[多佛热爆](http://localhost:5173/?feel=1&terrain=dover&convoy=1&steam=flash)开火升温后迎敌，观察炉体热爆。车间按 `V` 看装配关系，战斗中不提供剖面。[构筑与结算](docs/ARCHITECTURE.md#蒸汽回路)列出条件和代价。

## 两个独立演示

| 制作人要确认的内容 | 打开方式 |
|---|---|
| 履带反拧、四足换步、车头正面与另一侧轮廓 | [转身样机](http://localhost:5173/tools/turn-lab.html) 会自动轮播两台正式车辆。进入[实战试驾](http://localhost:5173/?feel=1&terrain=quarry)后按 `E` 或点击铜色回转箭头掉头，`A`、`D` 仍向屏幕左、右行驶 |
| 自制装甲、帧动画炮弹、爆炸、声音和波次 | [MOD 试验场](http://localhost:5173/tools/mod-lab.html) 默认载入 `ironworks`。单击画布开始或重播，可在支持目录拖放的 Chromium 浏览器中拖入整个 MOD 目录。加载诊断在开发者控制台 |
| 官方作品手操 | [反应重甲与子母炮](http://localhost:5173/tools/mod-lab.html?pack=rivetstorm&play=1) · [连发炮破甲](http://localhost:5173/tools/mod-lab.html?pack=rivetstorm&stage=forge&player=breaker&play=1) · [坡地四足](http://localhost:5173/tools/mod-lab.html?pack=aurora&play=1) · [蜂群突围](http://localhost:5173/tools/mod-lab.html?pack=swarm&play=1)。`A/D` 行驶、鼠标瞄准开火、`E` 掉头、`G` 全组自动、`Enter` 重开。去掉 `&play=1` 可看自动对战 |

两个页面只加载各自需要的脚本，均不初始化主存档或剧情。离线作者可用 Node.js 直接校验和演练。字段、示例、错误格式与限制以 [MOD v1 公开规范](modding/README.md) 为准。

```sh
node tools/mod-validate.js --catalog
node tools/mod-validate.js modding/examples/ironworks
node tools/mod-play.js modding/examples/ironworks duel anvil
node tools/mod-play.js modding/examples/brassworks advance scout
node tools/mod-play.js modding/examples/rivetstorm duel bastion --report
node tools/mod-play.js modding/examples/aurora rift drift --report
node tools/mod-play.js modding/examples/swarm flight wasp --report
```

## 开发入口

| 工作 | 工具与资料 |
|---|---|
| 找到规则、平台、渲染和存储的责任文件 | [架构与改动边界](docs/ARCHITECTURE.md) 说明依赖次序、数据流、扩展位置与验收门槛 |
| 检查教学、奖励与流程 | [前六场验收](docs/early-game-plan.md) 和[关卡控制台](http://localhost:5173/tools/console.html) |
| 检查组车与场地 | [车间工作台](docs/stage-editor.md) · [精灵图集](http://localhost:5173/tools/spritesheet.html) · [风格对照](http://localhost:5173/tools/style-guide.html) · [地形校样](http://localhost:5173/tools/terrain-exhibit.html) · [悬挂](http://localhost:5173/tools/suspension-lab.html) |
| 查机制与平衡 | [战役关卡检验](http://localhost:5173/tools/sim.html) · 首页开发者面板的试驾场 · [浏览器自动化](docs/html5-game-mcp.md) |
| 编辑正式数据 | [统一文案工作台](http://localhost:5173/tools/module-descriptions.html)（装备、车体、技能、开局的话、爆车发言、战胜/战败小文案）· [模块工作台](http://localhost:5173/tools/module-editor.html) · [配置编辑器](http://localhost:5173/tools/config-editor.html) · [关卡工作台保存边界](docs/stage-editor.md) |
| 核对声音 | [制作与试听流程](docs/sound-design-workflow.md) · [源文件许可](audio/LICENSES.md) |

> **严禁代理自行编写、修改或新增任何玩家可见文字与剧情文案。** 所有语言、标题、数字、素材文字、提示、教学、对白、旁白、字幕及原有触发均受保护。`config/stage-cars.json` 只能由制作人通过工作台操作写入，代理不得手改。详见 [AGENTS.md](AGENTS.md)。

本机作者工具保存会修改正式配置。打开页面不会迁入旧缓存。提交时会核对原始快照，冲突或保存失败时先保留编辑内容，检查文件差异。场次名、车名、奖励与预算各有数据来源，详见工作台说明。用隔离的浏览器资料和临时目录做自动化，避免写入真实配置或玩家档。

## 发售前只读体检

从仓库根目录运行。命令只做审计，没有清理或发布动作。

| 检查 | 命令 | 怎么读结果 |
|---|---|---|
| 原版媒体 | `node tools/release-media-audit.js --json` | `whitelist` 是正式入口的媒体相对路径。`files` 逐项列出字节、登记来源和是否在预取探针中请求。预取覆盖序战、34 关、车间及场地轮换。七轨从 `tools/audio-orchestra/` 读取 `sfx.json` 和 `music.json`，发行时只保留获选清单内容及白名单中的 121 个音乐分片和 214 个新音效。`js/audio-peak.js` 随运行脚本提供。原始 MP3、本机参考库、未选稿和开发工具不随包。仅登记、依赖低频事件的音效及绘图失败回退用的 PNG 都保留 |
| 发行体积 | `node tools/release-media-audit.js` | `release` 为未打包字节。`developmentAndOriginals` 可不进正式包，含开发视频。`optionalExamples` 可单独发给作者，`localOnly` 是未入库的预览混音，不能重复算作仓库瘦身。`review` 须先查明来源。原件和许可证继续保留 |
| 语言接入 | `node tools/locale-audit.js --json` | 核对语言登记、实际回退、占位符、配置指针、教学触发和嵌套对白。`slots` 逐项定位候选，`code` 列嵌字和 CSS 约束。候选数不能直接当翻译工作量，数字差异与裁切需对照原稿、截图核实 |
| 桌面实机 | `python -B tools/desktop-experience-check.py --full` | 临时静音 Chrome 检查中英文、四档桌面尺寸。来函遮挡或跨页、原生编辑失效、弹窗焦点逸出、组合键误动与切窗残留均阻断检查。去掉 `--full` 可快检。加 `--out <仓外目录>` 另存审计 JSON 和截图，默认不写报告 |

媒体审计只看原版入口、官方示例和报告列出的目录，不扫描玩家订阅文件夹。遇到缺件、大小写漂移、链接、容器标识异常或未归类媒体，先查 `issues`，有异常时不交付白名单。容器检查只读文件头尾，播放质量、授权和客户端安装体积另验。全新检出可整组缺少忽略的本机混音。语言与体积两项去掉 `--json` 只打印概要。

## 回归入口

Node.js 直接运行 `tools/` 下的脚本。浏览器专项使用 Python 3 与本机 Chrome。以下命令覆盖最常改动的边界，完整放行要求见[架构文档](docs/ARCHITECTURE.md#checks)与[协作规则](docs/collab.md)。

```sh
node tools/runtime-contract-check.js
node tools/platform-check.js
node tools/save-isolation-check.js
node tools/share-audit-check.js
node tools/i18n-check.js
node tools/locale-audit-check.js
node tools/release-media-check.js
node tools/first-stage-fix-check.js
node tools/boss-challenge-check.js
node tools/challenge-playthrough-check.js
node tools/chassis-motion-check.js
node tools/drive-motion-check.js
node tools/steam-circuit-check.js
python -B tools/steam-circuit-browser-check.py
node tools/battle-visual-effects-check.js
node tools/candidate-catalog-check.js
node tools/mod-check.js
node tools/mod-media-check.js
node tools/mod-runtime-check.js
node tools/mod-mechanics-check.js
node tools/mod-armor-check.js
node tools/mod-report-check.js
python -B tools/mod-media-browser-check.py
python -B tools/mod-lab-check.py
python -B tools/mod-workshop-check.py
python -B tools/turn-lab-check.py
python -B -m unittest tools/test_module_editor.py tools/test_serve_security.py tools/test_browser_probe.py
```

34 关换边对照在修改前执行 `node tools/campaign-baseline.js --write <仓外新文件>`，修改后用相同版本的 Node 执行 `node tools/campaign-baseline.js --compare <同一文件>`。136 局逐项比较完整战报。浏览器另用数值页的同引擎基线。

平衡对照可用 `node tools/fixed-balance.js --quick`，完整换边用 `--standard`，筛选关卡用 `--main-only --stages 21-23,34`。另有 `node tools/ai-style-check.js --benchmark`。固定构筑用来比较同种子改动，首玩难度、等待感、再战意愿和混音舒适度仍需真人记录。

目标为 2027-03-26 在 Steam 正式上架。当前可运行的是浏览器内核、宿主接口和隔离的 MOD 演练。Electron 打包、Steamworks 接入和平台提审留在发行阶段。过期方案与历史构建标记通过 Git 查阅。
