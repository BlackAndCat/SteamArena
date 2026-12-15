# 蒸汽竞技场开发规则

开工前先读 [协作规则](docs/collab.md)，再看 [当前看板](docs/board-astra.md) 和 [前期体验计划](docs/early-game-plan.md)。协作规则优先于各工具入口和历史材料。

## Astra 的工作边界

- Astra 主责开发、联调和验收，覆盖玩法、数值、关卡与奖励、AI、经济、存档、工具、界面与交互、美术、动画、特效、音效和测试。保持规则与表现分层，使用最新 `origin/main` 中的画面与四足基线，保留他人改动。
- **游戏文字、剧情、对白、翻译、教程及其流程由 Gemini 专管。** Astra 不创作、不改动、不删除、不搬移、不代填。代码或配置混有文字时只改授权的非文字字段。不得通过生成器、编辑器或批量格式化间接改写内容。
- Astra 唯一可以添加的是写给 Gemini 的内部说明，放在对应文字上方的开发备注处，说明用途和需要写清的事实。没有安全备注位置时记在计划的交接表里。不得把说明写成玩家可见内容。详见 [Gemini 入口](GEMINI.md)。
- 用户专属的 `config/stage-cars.json` 只按用户在工作台的操作写入，代理不得手改。
- 先做前六场的物品发放、教学需求交接、固定 1 倍速手感、模块破坏和视听反馈。中后期 Boss 难度最后处理。

## 开发与提交

1. 只用 `main`。开工与提交前检查工作树并执行 `git pull --rebase origin main`，保护未提交内容。遇到不能安全保留的冲突先停下确认。
2. 只暂存自己修改的文件。按内容使用 `sys:`、`vis:`、`doc:`，提交后立即 `git push origin main`。不开分支或 PR，不强推，不改写已推送历史。
3. 修改过的 JS 运行 `node --check`，验证战役首关能开火、`tools/sim.html` 战役关卡检验能跑完。其他检查见 [协作规则 §3](docs/collab.md)。
4. 规则与画面分别更新 `js/build-sys.js`、`js/build-vis.js` 的构建标记，`js/main.js` 负责拼接。纯文档变更不改构建标记。

本地预览运行 `python tools/serve.py`，访问 http://localhost:5173 。结构与调试见 [README](README.md)。
