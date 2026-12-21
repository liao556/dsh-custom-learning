# 变更记录

## v1.1.0（2026-12-21）

### 新功能

- **查词 / 术语卡**：工具栏「🔍 查词」开关；选词先弹确认条；术语表与已存术语卡 0 请求直达；未解释词写入术语卡（`termNotes`）；原文词标（青绿虚线）与模块底部「术语卡」chips；卡片内递归解释（最多 3 层）、面包屑、再解释一次、标记已懂、复制；队列最多 5 词一次发。
- **查词快路径**：新增 `POST /api/custom-learning/explain`，服务端用 DSH `llm.stream` 以最小 prompt、最低推理档直出释义并写卡，不经过主会话、不写入会话历史；15 秒超时/失败回落到原【术语点查】消息路径；`GET /diagnostics` 暴露 `fastExplain`。
- **画像整理**：本地确定性整理（合并同类、去重、超阈值条目归档；预览 + 内容 hash 冲突检测 + 快照 + 撤销）；`autoCompact` 自动整理（本地、24h 节流）；AI 精简草稿（`custom_learning_propose_profile` → 差异预览 → 应用/放弃）；`read_profile` 改紧凑 JSON（`topic` / `limit`）；导出时写入学习历史。
- **按需展开**：`sections` 可只给 `id/title/summary`；阅读器显示「展开这块」，由新工具 `custom_learning_update_section` 单独写回；默认仍完整生成，保持 v1 兼容。
- **生成预算**：`custom_learning_render` 新增 `budget: lean | standard | deep`，服务端只给 warning 不裁剪。
- **新工具**：`custom_learning_explain_terms`（1–5 词批量写术语卡）、`custom_learning_update_section`、`custom_learning_propose_profile`；`custom_learning_update_profile` 增 `replaceSkills/replaceProjects/replaceSources/replaceMastered`。
- **统一确认弹窗**：删课、移除画像条目、应用草稿、难度重写、撤销快照、应用整理。
- **软删除**：删除课程进 `lessons/.trash/` + 撤销条（`POST /restore-lesson`），回收站保留最近 100 个。
- **草稿保护**：SSE 更新 / 重绘不再清空正在输入的复述、备注、画像表单。
- **阅读进度**：按 lessonId 存 localStorage，刷新可续读；模式、图解步数、展开状态一并保存。
- **其它 UX**：划词匹配容错（空白/引号归一）；学习树搜索、根节点按更新时间倒序；导出文件名带 `HHmmss`；难度切换先确认；页内「术语卡」chip 兜底。
- **稳定性 / 安全**：所有非 GET 请求校验 `Content-Type: application/json` + `Origin` / `Sec-Fetch-Site`；store 按文件路径串行队列；原子写 tmp+rename；profile 整理前快照（保留 10 份）。

### 省 token / 性能

- 工具定义源码字符：8 个工具合计 **8238 → 4237**（预算 ≤4500）；`custom_learning_render` **4282 → 873**（预算 ≤2400）。
- `SKILL_BODY` 集中规则，工具描述只留「做什么 / 何时用」。
- `read_profile` 输出带 `limit` 截断与 `truncated` 标记，去掉说明性文字。
- 前端：逐块精读只构建当前卡片（懒渲染）；SSE 120ms 合并 + stateSig 跳过无变化重绘；查词/术语卡浮层不触发整页重绘；`window.__clPerf` 探针（`localStorage['cl:perf']='1'` 时记录计时）。
- 后端：`buildState` 合并读取 + 元数据缓存（`settings` / `profile-draft` / `archive` 按 mtime+size、snapshots 成员校验），profile 本体仍每次现读。微基准：`buildState` 0.688 → 0.418 ms，`saveLesson` 9.98 → 8.87 ms，`addQuickNote` 10.2 → 8.83 ms，`/state` 11.8 → 12.4 KB。

### 修复

- `overview` / `pitch` / `principles-table` / `decision-<i>` / `glossary-<i>` 等非 `sections` 卡片的点查此前被 store 校验拒绝——现在与阅读器 scope 对齐；未知 scope 仍拒绝。
- `overview.firstPrinciples` 列表改用 `renderMarked`，词标 / 高亮在该处可见。
- 新增回归测试 `test/store-virtual-scopes.test.mjs`、`test/host-explain.test.mjs`、`test/host-explain-apply.test.mjs`。

### 测试

- `node --test test/*.test.mjs` → **102 / 102**
- 真实 host + store + 无头 Edge 的界面冒烟 → **45 / 45**（未含在仓库内）
- v1 兼容检查 → 28 / 28（原始 v1.0.0 解析新数据 + 新版本读旧数据）

## v1.0.0

初始版本，完整源码见 `releases/v1.0.0-original/`。
