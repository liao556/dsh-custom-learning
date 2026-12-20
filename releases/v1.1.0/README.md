# dsh-custom-learning（定制化学习 · DeepSeek Harness 插件）

把 AI 做完的复杂项目拆成 **先当 30 秒客户看懂，再每次只看 1 张短卡片** 的可视化学习体验，融合分步图解、层级划词追问、学习树地图、费曼复述双图检验与多途径个人知识地图。

当前版本 **1.1.0**（基线 1.0.0 的完整快照与回退方式见工作区 `versions/VERSIONS.md`）。

## 安装与生效

```powershell
# 已链接到 C:\Users\Lenovo\.dsh\profiles\desktop\
# 重启 DeepSeek Harness 后，在右侧栏「+」→「定制化学习」即可打开
```

v1.1 新增了服务端工具与 HTTP 路由，升级后需要重启 DeepSeek Harness（必要时刷新页面）才会生效。

## 核心功能

- **先当客户，再当学生**：主课第 1 块固定为零术语推介页（痛点 + 一句话定位 + 3 个亮点），点按钮才进入教学。
- **逐块精读（默认）**：每次只显示 1 张短卡片（80~160 字），顶部进度条 + 底部「上一块 / 下一块」，右上角可一键切「全部展开」。阅读进度按课程保存在浏览器本地，刷新后能接着看。
- **轻重划词**：
  - `⚡ 一句话秒懂`：原地贴短批注，不跳页；
  - `🟡 圈入清单`：标黄暂存底栏（再点一次即可取消勾选）；
  - `🌿 开分支深挖`：在学习树上长出新分支。
- **🔍 查词与术语卡（v1.1 新增）**：
  - 工具栏打开「查词」后选词（或非查词模式下点浮层的「📖 解释」），**先弹确认条**，确认后才会发请求；
  - 已有术语表 / 已存术语卡直接开卡，**0 请求**；没有的才问 AI，并沉淀成可点击的术语卡；
  - 词在原文里留下青绿虚线下划线，刷新后还在；每个模块底部有「📖 术语卡（N）」chips；
  - 术语卡里的新词还能继续解释（最多 3 层，面包屑回退）；卡片里可「再解释一次 / 标记已懂 / 复制」；
  - 「加入队列」最多攒 5 个词，点一次只发一条消息（省 token）；
  - **查词快路径（v1.1）**：插件服务端直接调 DSH 的 `llm.stream`，只发「词 + 语境」的极短 prompt、用当前模型的最低推理档，不经过主对话、不写入会话历史（预期秒级返回）；快路径不可用或超时（15s）会自动回落到原来的主对话消息路径。`GET /api/custom-learning/diagnostics` 的 `fastExplain` 字段可确认是否生效。
- **一键标记「✅ 真的懂了」**：卡片右上角一键加入个人已掌握概念库，再点可撤回。
- **费曼复述双图对比**：点「复述」用自己的话讲一遍，AI 画出你的认知模型 vs 完整模型对比图。
- **多途径知识地图**：支持自由自述、B 站视频链接、本地课件/项目路径，先总结草稿经你审核后再落盘。
- **🧹 画像整理（v1.1 新增）**：
  - 知识地图页顶部显示条数 / 字节数 / 归档数，新增「整理画像」「让 AI 精简（先看草稿）」「撤销上次整理」；
  - 本地整理是确定性规则（合并同类、去重、超阈值条目移入归档，不删事实），先预览再应用，应用前自动写快照；`autoCompact` 默认开启、仅本地、24 小时最多自动一次；
  - AI 精简只生成草稿（`custom_learning_propose_profile`），在右侧看差异、点「应用」才生效；
  - `custom_learning_read_profile` 改为紧凑 JSON，支持 `topic` / `limit`，不再整份塞回上下文。
- **按需展开（可选，省 token）**：用户要求「按需展开版」时，模块只生成 `summary` 占位，点击「展开这块」再单独生成正文；默认仍完整生成，保持对 v1 的兼容。
- **工具描述瘦身**：8 个工具定义源码字符数从 8238 降到 4237（render 从 4282 降到 873），规则集中写在内置 skill。
- **稳定性**：软删除回收站 + 撤销、统一确认弹窗、草稿不丢、难度切换先确认、划词匹配容错、学习树搜索、本地接口来源校验（Origin / Content-Type）。

## 数据位置（路径与格式保持 v1 兼容）

- 个人知识地图：`~/.gemini/custom-learning/learner-profile.md`（与 Antigravity 共用，可用环境变量 `CUSTOM_LEARNING_HOME` 自定义）
- 导出笔记：`~/.gemini/custom-learning/notes/`
- 课程与划词缓存：`~/.dsh/custom-learning-data/`
- v1.1 新增旁路文件（都在 `~/.dsh/custom-learning-data/` 下，不改旧文件结构）：
  - `settings.json`（自动整理等设置）
  - `profile/archive.md`（归档条目）、`profile/snapshots/`（整理前快照，保留 10 份）
  - `profile-draft.json`（AI 精简草稿）
  - `lessons/.trash/`（软删除回收站，保留最近 100 个）

硬约束：`index.json` 仍是数组，profile 仍是同一份 markdown，lesson JSON 只增字段；**最初版 1.0.0 与 Antigravity 仍能直接读 v1.1 的数据**。

## 开发与测试

```powershell
# 全部单测（93 项，临时目录，不碰真实数据）
node --test test/*.test.mjs

# 语法检查
node --check client.js
node --check lib/index.js

# 性能微基准与对比（工作区 scripts/，基线/复测结果在 versions/perf-*.json）
node ..\..\scripts\bench.mjs --plugin <插件目录> --data <数据目录>
```

基准与回退材料在 `C:\Users\Lenovo\Documents\deepseek-harness\default-workspace\versions\`：`perf-baseline.json`、`perf-after.json`、`perf-compare.json`、`compat-after.json`、`VERSIONS.md`、`switch-plugin.ps1`。

## License

MIT
