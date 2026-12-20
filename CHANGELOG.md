# 变更记录

## v1.2.1（2026-12-21）

修复：从对话里说“讲解 X 项目”时不会出现深度选择（只有阅读器空状态的按钮有表单）。

- 新工具 `custom_learning_request_start`（title / projectType / hint）：新开主课且用户没指定深度时，AI 必须先调用它而不是直接 `custom_learning_render`；阅读器收到后把「准备开始新课程 · 请选择讲解深度」面板推到最上方（当前有课也显示，并自动切到阅读器标签），选 L1–L4 + 按需展开 →「开始生成」后客户端发 `【开始课程】…depth=Lx…` 消息，AI 再按该深度 render；「取消」清掉待开课状态。
- `/state` 增加 `pendingStart`；新增 `POST /start-dismiss`；主课 render 成功后自动清 pendingStart。
- 用户原话已指定深度（如“用 L3 讲…”）或 `【开始课程】` 消息时直接 render，不经过 request_start；分支/重写/模块展开不走此流程；用户说“先给画像审核，随后再讲”时只出画像草稿、等审核。
- 工具定义总字符：9 个工具 4500（name→output；register 口径 4650 左右），总预算由 4500 调到 4700；新增 `test/host-start-prompt.test.mjs`。
- 测试：144 / 144。

## v1.2.0（2026-12-21）

依据双系统 Go2 测试反馈包（`custom-learning_反馈包_20261221.zip`）实现。

### 新功能

- **版本历史**：`saveLesson` 在覆盖已有课程且正文有变化前，把旧版完整快照存入 `lessons/.history/<lessonId>/<versionId>.json`（每课保留最近 20 版；notes/术语卡不计入签名，加注释不产生版本）；`GET /lessons/versions`、`POST /lessons/versions/restore`；恢复前当前版先存档。
- **阅读器版本面板**：头部 `🕘 版本` 列出历史版本并可恢复；点深度 pill 时，若存在该深度的历史版本则即时切回（不重新生成），否则确认后生成新版（旧版自动存档）。
- **开课选深度**：空状态选 L1–L4（仅本次）+「按需展开版」；消息模板带 `depth=`，skill 约定按用户指定 depth。
- **fileLinks 可点**：新增 `POST /file/read`（只读、256 KB 上限、绝对路径/`file://`/相对 cwd）；点击文件按钮弹出源码查看层（标题、完整路径、复制路径、Esc 关闭）。
- **分支导航**：头部 `🌿 分支` 多级可折叠分支树、常显面包屑、`◀ ▶` 兄弟切换、返回主课；「从「原句」分叉」/ banner 可跳回父课对应模块并高亮定位。
- **画像导出/导入**：`GET /profile/export`、`POST /profile/import/preview`、`POST /profile/import/apply`；浏览器下载/上传 JSON bundle（技能/项目/来源/已掌握/待补/历史/偏好/设置/草稿备份）；预览新增/跳过条数；合并（只补缺）或覆盖（整份替换）；应用前写快照，可撤销；hash 冲突返回 409。
- **从对话推断画像 V1**：知识地图页按钮发固定【画像推断】指令；`custom_learning_propose_profile` 条目新增仅草稿字段 `confidence / evidence / basis`；草稿预览显示来源徽章与证据原话；应用时剥离，profile 格式不变。
- **导出改进**：`settings.exportDir`（默认 `~/Documents/custom-learning-notes`，无 Documents 用 `~/custom-learning-notes`）；md 文件名稳定为 `<标题>.md`，重复导出覆盖；`POST /open-export-folder` + 导出操作条「📂 打开文件夹」。
- **课程包**：`POST /lesson/export-package`、`/lesson/import-package/preview`、`/lesson/import-package/apply`；JSON 含完整 lesson（备注/术语卡）；导入预览；冲突可选复制为新 id 或覆盖（先归档）；缺失 parent 置空；白名单清洗 + 2 MB 上限。
- 版本号 1.1.0 → 1.2.0；新增 HTTP 接口汇总：`GET /lessons/versions`、`POST /lessons/versions/restore`、`POST /file/read`、`POST /open-export-folder`、`GET /profile/export`、`POST /profile/import/preview|apply`、`POST /lesson/export-package`、`POST /lesson/import-package/preview|apply`；`settings` 增加 `exportDir`。

### 测试 / 验证

- `node --test test/*.test.mjs` → **142 / 142**（新增 `host-v12`、`store-v12-history`、`store-v12-transfer` 等）。
- 真实 host + store + 无头 Edge 冒烟 → **118 / 118**。
- 性能对比 → PASS（`buildState` 等 7 项无回归；`/state` 12357 → 12374 B；工具定义 4237 → 4261 字符）。
- v1 兼容检查 → **30 / 30**（含旧 store 忽略 v1.2 的 history/exportDir 等新字段）。
- 回退：`releases/v1.1.0/`、`releases/v1.0.0-original/`，或 git tag `v1.1.0` / 本版 `v1.2.0`。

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
