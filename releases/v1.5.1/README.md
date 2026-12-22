# dsh-custom-learning（定制化学习 · DeepSeek Harness 插件）

把 AI 做完的复杂项目拆成 **先当 30 秒客户看懂，再每次只看 1 张短卡片** 的可视化学习体验：分步图解、层级划词追问、可点的术语卡、学习树地图、费曼复述双图检验与多途径个人知识地图。

当前版本 **1.5.1**。变更明细见 [CHANGELOG.md](CHANGELOG.md)；1.0.0、1.1.0、1.2.1、1.3.0、1.3.1 的源码保留在 `releases/v1.0.0-original/`、`releases/v1.1.0/`、`releases/v1.2.1/`、`releases/v1.3.0/`、`releases/v1.3.1/`、`releases/v1.4.0/`、`releases/v1.4.1/`、`releases/v1.5.0/`，也可以用 git tag 切回（v1.1.0 / v1.2.0 / v1.2.1 / v1.3.0 / v1.3.1 / v1.4.0 / v1.4.1 / v1.5.0 / v1.5.1）。

## 环境

- DeepSeek Harness（DSH）桌面版，在 2026-12 的版本上开发与验证。
- Node.js ≥ 20（仅跑测试/基准时需要，DSH 自带运行时）。
- 无第三方依赖。

## 安装（Linux / 双系统 Ubuntu 等）

插件通过 DSH 的 profile 加载。以桌面版 profile `~/.dsh/profiles/desktop` 为例：

```bash
# 1. 克隆到 DSH 插件目录
git clone https://github.com/liao556/dsh-custom-learning.git ~/.dsh/plugins/dsh-custom-learning

# 2. 让 profile 认识它：编辑 ~/.dsh/profiles/desktop/package.json
#    a) dependencies 里加一行（<你> 换成你的 Linux 用户名）：
#       "dsh-custom-learning": "link:/home/<你>/.dsh/plugins/dsh-custom-learning"
#    b) dsh.profile.bundles 数组里加 "dsh-custom-learning"
#    加完大致长这样：
#       {
#         "name": "dsh-profile-desktop", "private": true,
#         "dependencies": { ..., "dsh-custom-learning": "link:/home/<你>/.dsh/plugins/dsh-custom-learning" },
#         "dsh": { "profile": { "bundles": [ "@deepseek-ai/dsh-base", "@deepseek-ai/dsh-web-app", "...", "dsh-custom-learning" ] } }
#       }

# 3. 在 profile 目录安装链接（让 node_modules/dsh-custom-learning 指向插件目录）
cd ~/.dsh/profiles/desktop && pnpm install

# 4. 完全关闭并重新打开 DSH；右侧栏「+」→「定制化学习」即可打开
```

- 如果 Linux 上 DSH 的 profile 目录不叫 `desktop`（如 headless），改对应 profile 的 `package.json` 即可。
- 插件注册了服务端工具与 HTTP 路由：**升级或首次安装后必须重启 DSH**，只刷新页面不够；client 改动刷新页面即生效。
- Windows 上等价写法是 `"dsh-custom-learning": "link:C:/Users/<你>/.dsh/plugins/dsh-custom-learning"`，其余相同。

## 核心功能

- **先当客户，再当学生**：主课第 1 块固定为零术语推介页（痛点 + 一句话定位 + 3 个亮点），点按钮才进入教学。
- **逐块精读**：每次只显示 1 张 80~160 字的卡片，顶部进度条 + 底部「上一块 / 下一块」，可一键切「全部展开」；阅读进度按课程保存在浏览器本地。
- **轻重划词**：`⚡ 一句话秒懂`（原地贴短批注）、`🟡 圈入清单`、`🌿 开分支深挖`（学习树长分支）。
- **🔍 查词与术语卡**：
  - 工具栏打开「查词」后选词，**先弹确认条**，确认后才发请求；术语表 / 已存术语卡命中直接开卡（0 请求）。
  - 词在原文里留下青绿虚线下划线，刷新还在；每个模块底部有「📖 术语卡（N）」chips。
  - 术语卡里的新词还能继续解释（最多 3 层，面包屑回退）；卡片里可「再解释一次 / 标记已懂 / 复制」。
  - 「加入队列」最多攒 5 个词，点一次只发一条请求。
  - **快路径**：服务端直接调 DSH 的 `llm.stream`，只发「词 + 语境」的极短 prompt、用当前默认模型的最低推理档，不经过主对话、不写入会话历史；超时 15 秒或失败自动回落到主对话消息路径。`GET /api/custom-learning/diagnostics` 的 `fastExplain` 字段可确认是否生效。
- **✅ 真的懂了**：卡片右上角一键加入个人已掌握概念库，再点可撤回。
- **费曼复述双图对比**：用自己的话讲一遍，AI 画出「你的认知模型 vs 完整模型」。
- **🧹 画像整理**：知识地图页顶部显示条数 / 字节数 / 归档数；「整理画像」（本地确定性合并、去重、超出阈值的旧条目移入归档，先预览、应用前自动写快照）、「让 AI 精简」（只出草稿，看差异、点应用才生效）、「撤销上次整理」；`autoCompact` 默认开启、仅本地、24 小时最多一次。
- **按需展开（可选，省 token）**：说「按需展开版拆解」时模块只生成 `summary` 占位，点「展开这块」再单独生成正文；默认仍完整生成。
- **稳定性**：软删除回收站 + 撤销、统一确认弹窗、草稿不丢、划词匹配容错、学习树搜索、本地接口来源校验（Origin / Content-Type）、写入串行队列。
- **🕘 版本历史（v1.2）**：整课被重写（切深度/重渲染）前自动把旧版存进 `lessons/.history/<id>/`（每课最近 20 版）；头部「🕘 版本」可查看并恢复；点深度 pill 时，已有该深度版本则即时切回（当前版自动存档），没有才提示确认后重新生成。
- **开课选深度（v1.2，v1.2.1 补全聊天路径）**：阅读器空状态可选 L1–L4 +「按需展开版」；**从对话里说「讲解 X 项目」时也一样**——只要没指定深度，AI 会先调用 `custom_learning_request_start`，阅读器顶部弹出「准备开始新课程 · 请选择讲解深度」面板（当前有课也会显示并自动切到阅读器），选好后点「开始生成」才真正生成；原话已指定深度（如「用 L3 讲…」）则直接生成。
- **📄 fileLinks 可点（v1.2）**：模块下方的「相关文件」按钮点击弹出只读源码查看层（真实文件内容、完整路径、复制路径、Esc 关闭）；绝对路径 / `file://` / 相对当前进程目录均可。
- **🌿 阅读器内分支导航（v1.2）**：头部「🌿 分支」开关（多级、可折叠、当前高亮、直接点击换课）；常显面包屑（祖先可点 + 返回主课）；`◀ 2/5 ▶` 兄弟切换；「从「原句」分叉」可跳回父课对应模块并高亮定位。
- **画像导出 / 导入（v1.2）**：知识地图页「⬇️ 导出画像」下载 JSON bundle（技能/项目/来源/已掌握/待补/历史/偏好/设置/草稿备份）；「⬆️ 导入画像」选文件 → 预览新增/跳过条数 → 选「合并」或「覆盖」→ 应用前自动存快照，可用「撤销上次整理」回退。
- **从对话推断画像 V1（v1.2）**：知识地图页「🧠 从对话推断我的画像」发一条固定指令；规则是只认本人组织语言的证据（粘贴/转发/AI 输出不算），每条带置信度、原话证据、来源徽章；只出草稿，确认前不改档案。
- **导出改进（v1.2）**：md 默认改存 `~/Documents/custom-learning-notes/<标题>.md`（不存在 Documents 时 `~/custom-learning-notes`），可用设置 `exportDir` 改；重复导出覆盖同一文件；导出后操作条有「📂 打开文件夹」。
- **课程包（v1.2）**：学习树页「⬇️ 导出当前课程包」「⬆️ 导入课程包」（JSON，含备注/术语卡）；导入先预览，id 冲突可选「复制为新课」或「覆盖（旧版先归档）」；可完整还原可视化。
- **🧭 代码辅助理解 & ✅ 项目验收（v1.4，按「不要逐行读 AI 代码」那期视频的思路做的）**：右侧栏两个并列的独立标签。**代码辅助理解**按 **流程 / 数据 / 依赖** 三个主视角组织（流程 = 它按什么顺序跑，带读/写/风险；数据 = 读了什么写了什么、范围与量级；依赖 = 矩阵 + 边，改一处会牵连谁；同一视角多个视图用子标签切换），共用一组「业务对象」，点对象聚焦、切视图时研究对象不变。**项目验收**是独立可选模块：结果等价｜过程等价｜判定 ok/risk/unverified｜建议测试 + 发现汇总，把「结果看起来对、过程不对」标成 risk；项目验收里列出的每条发现（流程/数据/验收）都有「🧪 补测试」按钮；代码辅助理解里不放测试按钮。**不打开项目验收、不点补测试，就不会动测试**；两块各有自己的空状态与「让 AI 生成…」按钮，默认不自动生成（省 token）。数据仍在 lesson JSON 的 `workbench` 字段里（随课程包、版本历史、md 导出一起走）。
- **操作体验（v1.4）**：① **启动入口**：聊天输入框下方多了一个「🧭 定制化学习 · 点我打开」按钮（点一下打开/展开右侧本插件）；右侧空状态也有「🚀 开始拆解当前项目」+ 深度选择。② **按对话隔离**：每个对话记自己的课和标签，新对话打开是默认起始页（带启动按钮），切回旧对话恢复它上次的课/标签；旧课程数据不删。③ **结果会弹出来**：AI 生成新课程/分支、更新代码辅助理解、画像草稿、知识地图、模块展开后，右上角弹提示卡（带「查看 →」一键跳转）；你已经在对应页面时不打扰。
- **反馈修复（v1.4.1）**：推介页「以前有多烦」→「以前槽点」；「按需展开版」加说明（只先写好开场和主线图解，后面只列标题+一句话提纲、不写正文，点「展开这块」再补全文）；测试按钮只在「项目验收」（发现列表逐条「🧪 补测试」+ 全部补测试；代码辅助理解里没有测试按钮）；知识地图整理显示触发阈值（技能 30 / 项目 30 / 资料 40 / 已掌握 60 / 薄弱点 20 / 历史 50 / 画像 8 KB，任一超过且每 24 小时最多一次），并加可折叠的「调整阈值」输入 + 保存/恢复默认；无源码项目走「机制参考（非源码还原）」：`workbench.basis: "reference"` + 顶部徽标 + 不编造文件路径/量级；开发者窗口可凭上下文写工作台、不重新通读；章节按钮不再截断，完整显示/换行。
- **多模式 & 学习框架（v1.5.0）**：① 开始界面（空态 + 开课弹层）选三种模式——**🎓 定制化课程 / 💬 画像直答 / 🧠 整理知识地图**；选画像直答时 AI 只读 `read_profile` 后直接在对话里回答（不 render、不生成课程/工作台/草稿、不写插件数据），点「开始学习」才生成课程。② 学的不只“项目”：文案泛化为“内容/主题”，skill 支持概念、课堂、书/章节、论文、技能等对象（`projectType` 写类型，如「书籍 · 《…》」）。③ **学习框架**：内置 🧭 项目拆解 / 💡 概念速学 / 📖 书·章节精读 / 🏫 课堂·教材伴学；开始界面选框架；「🧩 管理框架」可新建/编辑/复制内置/删除（也可把 JSON 放进 `<dataDir>/frameworks/`）；AI 可用新工具 `custom_learning_framework` 读/建/改框架（11 个工具）；`request_start` 带 `mode`/`frameworkId`，`render` 带 `frameworkId` 存进课程；详见 `docs/FRAMEWORKS.md`。
- **接受习惯 · 自动迭代（v1.5.1）**：画像新增分类「接受习惯」（`habits`，字符串列表，每条 ≤40 字、最多 20 条；默认阈值 15，超过自动整理会归档）。知识地图页新增「🧭 接受习惯」卡片：可手动添加/删除，或点「🧭 让 AI 总结我的接受习惯」→ 发【画像推断】让 AI 回顾对话、连同其它增量一起出草稿（草稿预览会出现「接受习惯 当前 N → 草稿 M」），**审核后**才写入。`custom_learning_read_profile` 现在返回 `habits` 与自动统计的 `usageStats`（选过的深度、分支、复述、圈注、划词、工作台）；知识地图页显示「📈 学习信号（自动统计）」一行；skill 要求讲解/复述反馈/画像直答按 habits 与 defaultDepth/defaultStepMode 调整，usageStats 仅作参考。`custom_learning_update_profile` 加 `addHabit`/`removeHabit`；`propose_profile` 加 `habits`。阈值编辑器/显示多第 8 项「接受习惯」。

## 数据位置

- 个人知识地图：`~/.gemini/custom-learning/learner-profile.md`（可用环境变量 `CUSTOM_LEARNING_HOME` 覆盖）
- 导出笔记：`~/.gemini/custom-learning/notes/`
- 课程与缓存：`~/.dsh/custom-learning-data/`
  - `lessons/`、`index.json`（数组）
  - `settings.json`（含 `autoCompact`、`compactThresholds`、`exportDir`）、`profile/archive.md`、`profile/snapshots/`、`profile-draft.json`、`lessons/.trash/`
  - `lessons/.history/<lessonId>/<versionId>.json`（v1.2 版本历史，每课最近 20 版）
- 导出笔记（v1.2 起默认）：`~/Documents/custom-learning-notes/<标题>.md`（可用 `settings.exportDir` 改；旧的 `~/.gemini/custom-learning/notes/` 文件不迁移）

兼容约束：`index.json` 仍是数组，profile 仍是同一份 markdown，lesson JSON 只增字段；**v1.0.0 仍能直接读 v1.1 的数据**（忽略新增字段）。

## 回退到旧版（1.1.0 / 1.0.0）

三种方式任选：

```bash
# 1) 用自带快照覆盖（Linux / macOS）
cp -r releases/v1.1.0/. ~/.dsh/plugins/dsh-custom-learning/     # 回 v1.1.0
cp -r releases/v1.0.0-original/. ~/.dsh/plugins/dsh-custom-learning/  # 回 v1.0.0
# 然后重启 DSH

# 2) 用 git tag 切源码（改完同样重启）
git checkout v1.1.0 -- client.js lib package.json cordis.patch.yml

# 3) 另开目录校验 tag：git worktree add ../cl-v1.1 v1.1.0
```

注意：回退到 1.0.0 看不到术语卡、归档、回收站、版本历史；1.1.0 看不到 v1.2 的版本历史/课程包；旧版在重写课程时会丢掉不认识的字段。要完整回滚请同时恢复你的数据快照。

## 开发与测试

```bash
node --test test/*.test.mjs     # 278 项，全部在临时目录跑，不碰真实数据
node --check client.js
node --check lib/index.js
node test/measure-tools.mjs     # 量工具定义字符数（预算：全 8 个 ≤ 4500，render ≤ 2400）
```

本机性能对比（Windows，快照数据）：`buildState` 0.688 → 0.418 ms，`saveLesson` 9.98 → 8.87 ms，`addQuickNote` 10.2 → 8.83 ms；`/state` 11.8 → 12.4 KB。复测可用外部 `bench.mjs`（未随仓库带上，取决于快照数据）。

## License

MIT，见 [LICENSE](LICENSE)。
