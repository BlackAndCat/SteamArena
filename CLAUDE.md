# 蒸汽竞技场 · 开发入口

开工前阅读 [协作规则](docs/collab.md)、[当前看板](docs/board-astra.md) 和 [前期体验计划](docs/early-game-plan.md)。开发和自动化验证统一使用主仓 `main` 的当前源码。本入口不单独分配工作或文件权限。Git、验证、构建标记遵循协作规则第 3 节。

Astra 统一处理非文本开发和测试，包括教程的触发、交互与呈现。游戏文字、剧情、翻译和教程内容由 [Gemini](GEMINI.md) 维护。Astra 可添加供 Gemini 阅读的开发说明，注明教学用途和需写清的事实，不改动正文。

## HTML5 游戏自动化测试

- 遇到 HTML5 游戏的快速操作、状态读取、战役 / AI 模拟、回归验证或批量动作时，优先调用项目根目录 `.mcp.json` 注册的 `html5-game` MCP；它连接同一个 `tools/html5_game_mcp.py`，不要逐帧重复点击等待。
- 蒸汽竞技场优先使用 `steam_arena_simulate`；其他游戏使用页面的 `window.__HTML5_GAME_MCP__` 适配器配合 `game_step`、`game_action`、`game_state`。用 `/mcp` 或 `claude mcp list` 检查 Claude Code 的连接状态。
