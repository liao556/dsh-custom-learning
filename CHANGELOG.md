# 变更记录

## v1.5.5（2026-12-23）

- **精简草稿可看逐条对比**：AI 精简草稿卡片新增「🔍 查看改了什么（逐条对比）→」。点开后弹层按分类（技能 / 项目 / 资料来源 / 已掌握 / 薄弱点 / 接受习惯）列出：
  - **✎ 修改**：同一项字段的「旧值 → 新值」（如 `notes`/`intuition`/`takeaways` 的改写）；
  - **＋ 新增**：草稿里新增的条目（技能/项目/来源/已掌握带草稿证据徽章）；
  - **－ 移除 / 合并掉**：当前有、草稿里没有的条目（含被合并掉的原条目）；
  - 未变条数 + 未出现在草稿里的分类；顶部有总计数与 AI 摘要。只读预览，不改档案；弹层内可直接「应用草稿」，也可关闭 / 点背景 / Esc 退出。所有值走 `esc()` 转义，防注入。
- **画像可带到任何 AI**：知识地图工具栏新增「📋 复制为通用提示词」——把当前画像（偏好 / 技能 / 项目 / 来源 / 已掌握 / 薄弱点 / 接受习惯）转成一段 Markdown 提示词复制到剪贴板；粘贴到网页版 DeepSeek（或其他 AI）的对话开头就能按你的画像回答。**网页版 DeepSeek 不支持导入插件的 JSON bundle**；JSON 只用于 DSH 的定制化学习导入/导出，跨平台请用这段提示词。
- README 同步（版本 1.5.5、回退到 v1.5.4、单测 305、工具预算 5367/5554）；新增 `releases/v1.5.4/` 快照便于回退。
- 单测 **305/305**；`node --check client.js` 通过；未改 host/store/数据结构。

## v1.5.4（2026-12-23）

- **修复（2026-12-23 晚）独立通道精简报「无法解析模型返回的精简草稿 JSON」**：独立调用没有设置推理档，v4-pro/high 时思考 token 会把 `maxTokens: 4096` 的额度吃光，正文只剩半截或为空 → 解析失败。现改为：与查词快路径一致，取当前模型的**最低推理档**（`pickLowestReasoningEffort`，缓存）再调用；`maxTokens` 4096 → **16000**；超时 45s → **90s**；`parseCompactProfileDraft` 更耐脏输出（多处文字里的花括号按配平逐个尝试、`draft`/`profile` 包裹层、尾逗号、代码块前后 chatter、BOM）；输出为空/被截断时给明确错误文案（不再一律说 JSON 解析失败）。新增 `test/host-v154.test.mjs` 解析边界断言；测试 305/305。

真正松绑（消除「前松后紧」与死板填空槽）+ **独立通道 AI 画像精简（不污染当前对话上下文）**。

- **独立通道 AI 精简画像（零上下文污染）**：新增 `POST /api/custom-learning/profile/ai-compact`（纯函数 `buildCompactProfilePrompt` / `parseCompactProfileDraft`），点击「🤖 让 AI 精简草稿」默认走 DSH `llm.stream` 后台独立调用（45s 超时、`maxTokens: 4096`、`purpose: 'custom-learning-profile-compact'`），直出草稿并保存待审核，完全不占用当前聊天窗口上下文；`GET /diagnostics` 暴露 `aiCompact`；若独立通道失败或不可用，自动复制指令到剪贴板并弹窗让用户选择「我去新窗口发」或「改发到当前对话」，**绝不静默污染当前会话**。
- **消除「前松后紧」**：
  - `lib/store.js`：删掉 `standard` 预算下 `principlesTable` 与 `decisions` 不能同时非空的过期互斥警告；`TERM_LIMITS.answer` `200 → 400`（`cleanExplainAnswer` 同步放宽到 400）；`updateSection` 的 `MAX_SECTION_CONTENT` `600 → 2000`，L3/L4 展开不再半句腰斩；`formatLessonAsMarkdown` 同步「以前槽点」并干净跳过空的选填字段。
  - `lib/index.js`：`buildExplainPrompt` 去掉 120 字和“不用列表”硬限制（system 125 字）。
  - `client.js`：同步放松 `buildCodePrompt`（1–3 个最有价值的视角，不必硬凑满三个）、`buildTermMessage`、`buildExpandMessage`、`FW_GUIDE_HINT`、`buildStartMessage`/`buildPromptStartMessage`、`pop-quick`、`pop-branch`、`btn-explain-all` 与费曼复述消息模板。
- **松绑 4 个必填 Schema 槽位 + 前端按值渲染**：
  - `PITCH.required`: `['whatItDoes']`（`painPoint`、`highlights` 可选；无痛点时徽标显示「30 秒开场 · 快速入戏」）。
  - `DECISION_ITEM.required`: `['title', 'chosen']`（`alternative`、`tradeOff` 可选；有值才渲染）。
  - `GLOSSARY_ITEM.required`: `['term', 'intuition']`（`whyNeeded`、`whereUsed` 可选；有值才渲染）。
  - `custom_learning_restate.required`: 去掉 `userModelNodes`/`completeModelNodes` 必填（无节点时不渲染双图对比，标题显示「🗣️ 复述诊断」）。
- **4 个内置框架去剧本化**：`project` 去掉强制调 `workbench` review 与无源码也要求写“改哪”的冲突；`concept` 修正“先给生活类比”与铁律 3 的冲突，去掉逐个解释公式单位的硬命令；`book` 按书型（论证/方法论/叙事/理论）灵活拆解；`classroom` 去掉开课就停下来盘问考什么，并扩展到非应试课程与分享。
- **`SKILL_BODY` 精简松绑**：从 **7913 字瘦身至 5771 字**（上限 8000），铁律 1/2/3/5/6、开课深度（轻量概念且有默认深度可直接开讲）、工作台三视角全部松绑，保留全部安全与正确性硬护栏；工具定义仍 11 个，预算降至 **5367 字符**（register 5554 / 上限 6200）。
- 测试：新增 `test/host-v154.test.mjs`；更新受松绑与版本影响的单测断言。

## v1.5.3（2026-12-23）

按用户反馈：**只松文案**（不动 schema / UI / 数据）——把「建议值」从「硬配额 / 硬顺序」里解放出来，减少八股感。

- **pitch 亮点不再写死 3 个**：1–4 个真的（默认 3 个左右；凑不出就少写，禁止同一件事换皮凑数）。SKILL 铁律 2/学习对象 + 4 个内置框架的 guide/stages 全部同步。
- **去掉「15 字」上限**：铁律 3 的“不超过 15 字的日常例子” → “一句日常话把抽象说明白，长短合适就好，别硬凑字数”。
- **字数范围改为建议**：铁律 4 / 模块展开 / 客户端【展开模块】消息：“80–160 字” → “一般/约 80–160 字（短卡片好读），内容多可略长或分点，别为凑字数注水/硬删”。
- **section title**：“≤14 字短句” → “尽量短（十几字以内，以说清为准；别为凑字数写得别扭）”。
- **visualSteps**：补“够用就好；不需要图解时可不配，别硬加”。
- **预算**：去掉 “principlesTable 与 decisions 不能同时非空” 的排斥 → “按内容需要选，不必都写，也别为凑表硬写”（其它块数上限保留）。
- **学习对象**：4 类主线标注“常见起手式，不是必须依次；可按素材合并、跳过、重排”。
- **学习框架 / stages**：“按 guide、stages 的主题顺序安排 sections” → “先按它起手——默认建议、不是硬模具：素材有更顺的骨架可合并、跳过、重排，开头一句说明，不要为凑 stage 造空节”；4 个 guide 开头都写明“不是硬模具”；用户建框架的 guide 300–600 字改为“建议，不必卡字数”。
- **4 个内置框架 guide/stages 逐个松绑**：项目“每个模块回答三件事”→ 按需要（不必每块套三格）；概念“第一/二/三块”“3–5 步”→ 常见起手式可合并加块、2–5 步；书“3 条行动 / 1 个延伸 / 2–3 题”→ 1–3 条、延伸可选、1–3 题；“每块结尾回扣主线” → 长论证可回扣、不必每块；课堂“每块配 1 例题 / 2–3 道自测”→ 重点块配例题、1–3 道；项目“3–6 步 / 2–3 条底层逻辑”→ 2–6 步 / 1–3 条等。
- **工作台**：flow label “≤12 字” → “尽量短”；data “scope/scale 都要有” → “能写就写，不知道写「待确认」，别为填满字段硬编”。
- **聊天框回复**：“只用 2~3 句话” → “简短引导（一般 2–4 句，够了就停）”。
- README 文案同步（“3 个直观好处”/“80~160 字”等），版本 1.5.3，回退示例改为 v1.5.2。
- 不改数据模型/界面/工具 schema；工具仍 11 个 / 5399 字符；SKILL_BODY 7618 → 7913 字（上限 8000）。
- 测试：单测 **296/296**（+2：skill v1.5.3 松绑断言、frameworks v1.5.3 松绑断言）。回退：tag `v1.5.2` / `releases/v1.5.2/` / `versions/plugin-1.5.2`。

## v1.5.2（2026-12-23）

按 Gemini 对干净 clone 的审查报告修复（安全 / 竞态 / 实测 bug / 新客户体验 / 窄栏）。回退：tag v1.5.1 / releases/v1.5.1 / versions/plugin-1.5.1（数据模型未变，旧版能读；只多一个 session-links.json）。

### 安全 / 健壮性（P0）
- **/file/read 只读白名单**：只能查看已保存课程 `sections[].fileLinks[].uri` 或 `workbench.objects[].files[].uri` 里登记过的文件（store 新 `listFileLinkUris()`，带 index+lesson 文件 mtime/size 缓存）；解析后用 `fs.realpath` 比较真实路径（防 symlink 逃逸）；另加敏感路径黑名单（`.ssh`/`.gnupg`/`.aws`/`.kube`/`.azure`、路径含 `.dsh`、`.env*`、`id_rsa*`/`id_ed25519*`、`*.pem`/`*.key`/`*.p12`/`*.pfx`、`cordis.patch.yml`、名称含 secret/credential/apikey/api_key/password），命中即 `FILE_NOT_ALLOWED`——即使登记过也拒。
- **readBody 流式上限 3 MB**：累计字节超限立即拒绝（`PAYLOAD_TOO_LARGE`），handler 返回 413 JSON（4 MB/8 MB 实测稳定 413；destroy 延后 150ms 让响应先回）。
- **pendingStarts 按 session 隔离**：全局单槽 `pendingStartRef` 换成 `Map(sessionId || __default__)`（10 分钟 TTL）；`request_start` 写本会话、`/state` 读本会话、`render` 主课只清本会话、`/start-dismiss` 按 id 删全表；不再出现 A/B 对话互相抹掉开课弹窗。
- `sessionLessons` 轻持久化：`<dataDir>/session-links.json`（重启 DSH 后旧对话仍能恢复对应课程；坏文件忽略；多实例同 dataDir 后写覆盖先写——已知限制）。

### 功能 bug（P0）
- **只写「项目验收」的通知跳错页**：`custom_learning_workbench` 的 notify 加 `targetTab`（按本次输入 views：有 flow/data/deps → `code`，只有 review → `accept`，否则 `code`）；客户端 `mapNotifyTab(kind, notify)` 优先 targetTab，workbench 文案按 target（`《…》的项目验收已更新` / `《…》的代码辅助理解已更新`），`isOnCorrespondingPage` 对 `accept` 要求当前在 accept 标签（在 code 时 review-only 更新会弹）；「查看 →」直达验收。
- NoticeOverlay：首次未展开（`sidebarRight.mounted` 还没值）不再静默吞通知（只在 `cur` 非空且不等于 notify.sessionId 时忽略）。

### 新客户体验 / 窄栏（P1）
- **空态首屏**：主按钮（🚀 开始学习 / 💬 直接回答 / 🧠 整理知识地图）移到模式卡下方；框架/深度/按需展开收进默认收起的 `<details data-cl="start-advanced">`，一行摘要「当前：🧭 项目拆解 · L2 通俗 · 完整版 — 展开调整」；420×820 首屏即可看到主按钮、无需滚动。无课时隐藏「🔍 查词」。
- **知识地图首屏**：卡片顺序改为 多途径建档 → 我的技能 → 🧭 接受习惯 → 表达偏好 → 项目/资料来源/已掌握/待补课 → 知识地图整理（整卡移到最后）；有草稿/超阈值时顶部显示一行 `profile-attn` 提醒（见下方整理区）。
- **底部托盘按页**：只在「学习画板」显示（不懂清单/导出/分支精讲）；切到代码辅助理解/项目验收/知识地图/学习树即隐藏，回学习画板恢复。
- **项目验收窄栏卡片化**：`renderWbReview` 的 td 加 `data-label`；验收容器 `container-type: inline-size`，`@container (max-width: 560px)` 下隐藏表头、每行变卡片（需求标题在首、其余带标签分块），420px 无横向滚动、补测试按钮可见可点；宽屏保持表格。
- 文案：`接受习惯 N` → `N 条习惯`；代码辅助理解头部旧「评审工作台」可见文案已清理（只剩注释里）。

### 安装 / 文档（P0/P1）
- **新 `scripts/install.mjs`（零依赖，Node ≥20）**：自动找 DSH profile（`$DSH_PROFILE_DIR` → `~/.dsh/profiles/desktop` → `web` → 扫 `profiles/*`；`--profile <dir>` 可指定）；`~/.dsh/plugins/dsh-custom-learning` 与仓库的 junction/symlink（Windows junction / POSIX symlink，错链重建、真目录备份）；改 profile `package.json` 的 `dependencies`（`link:` 路径）与 `dsh.profile.bundles`（备份 `package.json.bak-dsh-custom-learning-<ts>`，2 空格 JSON）；建 `node_modules/dsh-custom-learning` 链接；幂等、`--dry-run`、`--help`、清晰中文报错。**不再需要 pnpm**。`scripts/install-selftest.mjs` 18 项（临时 `--profile` 模拟，不碰真实 `~/.dsh`）。
- **README 重写**（30 秒客户法则）：开头一句话 + 真实示例 **《羽龙一号：羽毛球机器人怎么接住世界冠军的球？》**；「同一节课，有画像 vs 没画像」对照表 + 3 段真实摘录（同项目同深度 L2，空画像版 vs 有画像版：开场、承诺、章节标题的差别）；3 步安装；4 张截图（`docs/images/`，v19 右栏裁剪）；装完怎么用 → 三模式 → 框架/深度 → 功能（划词/术语卡/分支/复述/版本/课程包/工作台/验收/习惯/阈值/通知/会话）→ 数据位置（统一，无矛盾）→ 回退（`releases/` 保留不删）→ 开发/测试。旧的逐版本开发堆叠删掉，改为链接 CHANGELOG。
- `package.json`：`dsh.client.inject` 补 `@deepseek-ai/dsh-client-ui-conversation`（composer.dock）与 `@deepseek-ai/dsh-client-ui-layout`（shell.overlay 槽所属包，参考 DSH decoration 模板声明）。

### 本轮未做（取舍，已记录）
- `releases/` 历史快照不删（用户要求「可回退」优先；建议的 GitHub Releases 迁移以后再做）。
- `client.js` 单文件不拆（后续单独一轮）；两条 SSE 连接未合并（同一 `/events` 两个 EventSource；后续做连接复用）；SKILL_BODY 未精简（现 7618 字，上限 8000）。

### 测试
- 单测 **294/294**（+16：store-v152 5、host-v152 等）；v19 冒烟 **348/348**（真实 host+store+Edge harness；含安全白名单、readBody 413、pendingStarts 隔离、targetTab 跳转、首屏可见性、托盘、窄栏卡片、原 v18 全部回归）；兼容 32/32 ×2；同窗口性能 A/B PASS（buildState 0.430→0.445ms；未验证真实 DSH 面板/真实 symlink/真实重启）。
- 工具 11 个 / 5399 字符（register 5586；预算 6200）。

## v1.5.1（2026-12-21）

Step B of《一些最终想法》：接受习惯（从对话里学）+ 使用信号自动统计 + 审核后生效的自迭代闭环。

- **画像新分类 `habits`**（接受习惯）：`PROFILE_CATEGORIES`/`DRAFT_CATEGORIES` 末尾加入；`DEFAULT_THRESHOLDS.habits = 15`；`emptyProfile().habits=[]`；markdown 新增 `## 接受习惯（AI 从对话里学到的）` 段（空时有占位，parse 跳过）；`cleanEntryList` 字符串分支（trim、≤40 字、去重、最多 20）；`CATEGORY_MERGE.habits`；导入导出/画像包/阈值/归档走既有分类机制；`updateProfile` 增 `addHabit`/`removeHabit`。
- **草稿写入**：`custom_learning_propose_profile` schema 加 `habits: arr(str)`；客户端 `DRAFT_CATS` 加 habits → 草稿预览显示「接受习惯 当前 N → 草稿 M」；`applyProfileDraft` 写回；`custom_learning_update_profile` schema 加 `addHabit`/`removeHabit`。
- **使用信号自动统计（零 token）**：store `computeUsageStats()` 从 `lessonsIndex` 摘要聚合 `{lessons, depths:{L1..L4}, branches, restates, quickNotes, termNotes, highlights, workbenches}`（不读正文）；`buildState().usageStats`；`custom_learning_read_profile` 返回 JSON 带 `usageStats` 与 `habits`。
- **客户端**：知识地图「🧭 接受习惯」卡片（`habit-list` 标签可 × 删除（走现有确认）；`new-habit` + `btn-add-habit` 添加；`btn-infer-habits`「🧭 让 AI 总结我的接受习惯」→ 发 `【画像推断】请先读我的画像与最近学习信号，重点回顾我们最近的对话，总结我的接受习惯…`）；`[data-cl="usage-stats"]`「📈 学习信号（自动统计）：共 N 课 · 深度 L1×a… · 分支 · 复述 · 圈注 · 划词 · 工作台」；`profileStatsText` 与阈值（8 项，含 接受习惯 15）更新。
- **SKILL**：新增接受习惯规则（`read_profile` 返回的 habits 用于调整讲解/分支/复述反馈/画像直答；与 defaultDepth/defaultStepMode 或当次要求冲突时以当次要求为准；usageStats 只参考）；画像推断/画像精简写明 habits 草稿口径（≤40 字、可执行、有证据、不确定不写、审核后生效）；`whenToUse` 加 接受习惯。
- 工具仍 11 个：5399 字符（register 5586；预算 6200）；SKILL 7618 字（上限 8000）。
- 测试：单测 **278/278**（+24：store-v151 9、host-v151 14、skill +1）；v18 冒烟 **313/313**（真实 host+store+Edge harness + 原 v17 全部回归）；兼容 32/32 ×2；同窗口性能 A/B within-noise（buildState 0.422→0.449ms；state +198B）。
- 回退：tag `v1.5.0` / `releases/v1.5.0/` / `versions/plugin-1.5.0`。旧版（≤v1.5.0）不认识 `habits`，其画像重写可能丢掉该分类——回退前备份 profile。

## v1.5.0（2026-12-21）

Step A of《一些最终想法》：开始多模式、学习对象泛化、可再开发的学习框架。

- **三模式**：`reader-empty` 与开课弹层（`renderStartPrompt`）都有 `[data-start-mode]` / `[data-prompt-mode]`：🎓 定制化课程（默认，显示深度/按需展开/框架）、💬 画像直答（隐藏课程选项；发 `【画像直答】…`，AI 只调 `custom_learning_read_profile` 后直接在对话里回答，不 render、不生成课程/工作台/草稿、不写插件数据）、🧠 整理知识地图（发 `【整理知识地图】…`，只读画像 + `propose_profile` 草稿等审核，不开课）。开始按钮文案随模式变（「🚀 开始学习」/「💬 直接回答（带画像）」/「🧠 整理我的知识地图」）。
- **学习对象泛化**：开始页/消息/skill 不再假设只有“项目”（“拆解当前内容（项目 / 概念 / 课堂 / 书…都行）”）；skill 新增 `## 学习对象`（概念/书/课堂/项目各自主线建议）；`projectType` 充当类型（如「书籍 · 《…》」）。
- **学习框架**：新 `lib/frameworks.js`（4 个内置：project 🧭 项目拆解、concept 💡 概念速学、book 📖 书/章节精读、classroom 🏫 课堂/教材伴学；`normalizeFramework`/`summarizeFramework`/`slugFrameworkId`）；store 加 `listFrameworks/getFramework/saveFramework/deleteFramework`（用户框架存 `<dataDir>/frameworks/<id>.json`，内置不可覆盖，坏文件跳过），`buildState` 返回 `frameworks` 摘要；`lesson.frameworkId` 保存/摘要/签名/课程包；新路由 `POST /frameworks`、`POST /frameworks/delete`、`GET /frameworks?id=`（完整框架，编辑/复制用）；新工具 `custom_learning_framework`（list/get/create/update/delete）——共 11 个工具、5303 字符（register 5490；预算 6200，render 891）；`request_start` 加 `mode`/`frameworkId` → pendingStart；`render` 加 `frameworkId`；SKILL 新增 `## 开课模式`、`## 学习框架`（收到 `framework=<id>` 先 `custom_learning_framework get` 再按 guide/stages 写；用户可让 AI 建/改框架）。
- 客户端：开始界面框架 chips `[data-start-framework]` + 说明 + 「🧩 管理框架」；开课弹层框架 chips `[data-prompt-framework]`；框架管理遮罩 `[data-cl="fw-manager"]`（列表/新建/复制内置/编辑/删除/校验错误提示），删除走现有确认模态；保存后选中并刷新 `st.frameworks`（`computeStateSig` 纳入 frameworks）。
- 文档：`docs/FRAMEWORKS.md`（框架 JSON 字段、内置清单、三种新建方式、示例、限制）。回退：tag `v1.4.1` / `releases/v1.4.1/` / `versions/plugin-1.4.1`。
- 测试：单测 **254/254**（215 + 39：frameworks 19、host-v150 等）；v17 冒烟 **283/283**（真实 host+store+Edge harness）；兼容 32/32 ×2；同窗口 A/B 性能 PASS（buildState 0.380→0.437ms within-noise；state +1050B）；工具定义预算 PASS（11 个 / 5303）。

## v1.4.1（2026-12-21）

按用户测试反馈（DOC：7 条）修复：

1. 推介页前缀「以前有多烦：」→「以前槽点：」（client 渲染器 + skill 铁律第 2 条）。
2. 「按需展开版（省 token）」在开课空态表单和开课深度弹层都加了说明 hint：只先写好开场和主线图解；后面的模块只列标题 + 一句话提纲、不写正文，点「展开这块」再让 AI 补全文；`buildStartMessage`/`buildPromptStartMessage` 的指令与 skill `## 预算` 同步说清（不写 content）。
3. **测试按钮只留在项目验收**：`renderWbFlow` / `renderWbData` 的「🧪 补测试」去掉（risk 红条保留）；项目验收的 `wb-risks` 增加发现列表 `[data-cl="wb-findings-list"]`（每条 finding：tag + title + desc + `[data-wb-test="<finding.key>"]` 补测试按钮）+ 保留「全部补测试」；验收行按钮保留；代码辅助理解 root 内没有任何 `data-wb-test`。
4. 知识地图整理：新增 `data-cl="pf-thresholds"` 阈值说明（默认 技能 30 / 项目 30 / 资料 40 / 已掌握 60 / 薄弱点 20 / 历史 50 / 画像 8000 字节=8KB；任一超过即触发；每 24 小时最多自动整理一次）；新增原生 `<details data-cl="pf-thresholds-editor">`（默认收起）的「调整阈值」：7 个数字输入 + `btn-save-thresholds` 保存 + `btn-reset-thresholds` 恢复默认，走 `POST /settings {compactThresholds}`，非法（<1/非整数）toast 拒绝；生效值与 `DEFAULT_THRESHOLDS` 合并显示。**不做**“AI 每次帮你筛需要的画像”——画像 ≤8KB 且主课只读一次，省得少、丢上下文更亏。
5. skill 开发者窗口规则：本窗口刚写/改的代码且上下文有细节 → 直接写工作台、不重新通读，只对记不清/改动点定点核对；否则才读关键文件/接口/测试（代码辅助理解、项目验收同理）。
6. 无代码项目：新增可选字段 `workbench.basis`（`code` 默认 / `reference`）；store `normalizeWorkbench` 归一化、缺失时按 title/question 含「机制参考」「非源码」推断、`saveWorkbench` 合并时显式覆盖/保留旧值/再推断、markdown 加「机制参考（非源码还原）」；host `WORKBENCH` schema 加 basis（enum）；skill 规则：reference 时不挂 files、不编造路径/接口/调用、未知量写「待确认」、只引用真实来源、验收只按资料能证明的判定、完全没材料先不生成；客户端 `wbBasisOf()` + 两模块顶部 `[data-cl="wb-basis-badge"]` 徽标 + 空态文案。
7. `.stage-pill` 去掉 `max-width:150px / ellipsis / nowrap`，完整显示、过长换行、加 `title`；skill 建议 sections.title ≤14 字短句。

- VERSION 1.4.0 → 1.4.1；工具仍 10 个、4748 字符（预算 6200）。
- 测试：单测 **215/215**（+14：store-v141 6、host-v141 5、其它）；v16 冒烟 **216/216**（真实 host+store+Edge harness，含阈值保存/恢复默认、basis 徽标、补测试位置、pill 不截断、原 v15 全部回归）；兼容 32/32 ×2；同窗口性能 A/B PASS（buildState −0.4%，7 项 within-noise）。
- 回退：tag `v1.4.0` / `releases/v1.4.0/` / `versions/plugin-1.4.0`（仅新增可选 basis 字段，v1.4.0 可直接读）。

## v1.4.0（2026-12-21）

按用户反馈：项目验收从工作台里独立出来、可选测试；加启动按钮；新对话回到起始页；AI 完成后明显提示。

- **两个并列独立标签**：右侧栏由 4 个变 5 个 —— 「🧭 代码辅助理解」（原工作台里的多角度理解）与「✅ 项目验收」（原验收）各自独立成标签，互不并列在同一屏；打开代码辅助理解不再看到验收、判定统计、补测试。
  - 代码辅助理解：流程/数据/依赖 三个主标签 + 共享业务对象/聚焦；空态「让 AI 生成代码辅助理解」（消息 `【生成代码辅助理解】…只更新 flow / data / deps 视图`）；刷新按钮 `wb-refresh-code`。
  - 项目验收：独立可选模块；空态「让 AI 生成项目验收」（`【生成项目验收】…只更新 review 视图`）；有验收视图时显示判定计数、发现汇总、补测试（单条 / 全部）；补测试消息 token 改为 `【项目验收·补测试】`。
  - 旧 token 兼容：`【生成工作台】` 视为代码辅助理解 + 项目验收；`【工作台·补测试】` 同项目验收补测试。数据模型（lesson.workbench 的 flow/data/deps/review）不变。
- **启动入口**：`conversation.composer.dock` 槽新增「🧭 定制化学习 · 点我打开」按钮（`data-cl="start-entry"`，点击 `ctx.sidebarRight.openTab("dsh-custom-learning")` 打开/展开本插件）；`exports.inject` 增加 `sidebarRight`。右侧空态文案改为引导「点下面按钮（或在左侧说…）」，按钮「🚀 开始拆解当前项目」（深度/按需展开/知识地图入口不变）。
- **按对话隔离**：`/state` 支持 `sessionId` 作用域（`getSessionLesson` 内存映射，工具 render/workbench 记录 session→lesson；无链接或悬空 → `currentLesson=null`）；`pendingStart` 带 `sessionId` 并按 session 过滤；`buildTools` 的 `noteSession` 返回 sid、新增 `onSessionLesson`；`broadcastUpdate(lessonId, meta)` 带 `sessionId` 与 `notify` 元数据。客户端：ReaderPane 随 `props.sessionId` 重挂载；`loadState` 始终带 `sessionId`；`cl:sessionLesson:<sid>` / `cl:sessionTab:<sid>` 记住每个对话的课与标签；新对话 = reader 起始页（`reader-empty`：启动按钮 + 深度 + 知识地图），旧对话恢复它上次的课与标签；SSE 事件按 session 过滤（别的对话的事件不处理）；`cl:open-target` + `window.__clPendingOpen` 支持从通知/外部切课切标签。
- **结果通知弹窗**：`shell.overlay` 根槽注册 `NoticeOverlay`（`data-cl="notify-stack"` / `notify-item`）；订阅 SSE 的 `notify`：`lesson`（新课程/分支：`《…》已生成` / `分支课《…》已生成`）、`workbench`（代码辅助理解/项目验收已更新）、`profile-draft`（画像草稿已生成）、`profile`（知识地图已更新）、`section`（模块展开）；**只在用户不在对应页面时弹**（已展开本插件且在对应课/标签则不弹；`cl:ui-changed` 后自动移除已在对应页的卡片）；`[data-cl="notify-open"]`「查看 →」写 `window.__clPendingOpen`、`sidebarRight.openTab`、发 `cl:open-target`；`notify-close` 关闭；跨 session 的 notify 忽略。
- 工具数/预算不变（10 个 / 4748 字符，预算 6200）；`VERSION` 1.3.1 → 1.4.0。单测 201/201；新 v15 冒烟 182/182（真实 host+store+Edge + FakeReact/slots/sidebarRight mock）；兼容 32/32 ×2；同窗口 A/B 性能 PASS（buildState −5.5%，7 项 within-noise）。
- 回退：tag `v1.3.1` / `releases/v1.3.1/` / `versions/plugin-1.3.1`（数据模型未变，v1.3.1 可直接读）。

## v1.3.1（2026-12-21）

按用户反馈：工作台视图平铺、标题花，看不出「流程/数据/依赖」，且验收混在一起。数据模型不变，只改 UI 组织 + skill 写法：

- **两大板块**：工作台顶部改为两个切换 —— 「🔎 多角度理解代码」与「✅ 验收」（带风险数徽标）。
  - 多角度理解代码：三个主标签「① 流程 · 按什么顺序跑」「② 数据 · 读了什么、写了什么」「③ 依赖 · 改一处会牵连谁」；视图标题降为具体对象/版本（如「595 版：亮度怎么变成 64 位开关」），kind 徽标 + 标题同显；同一视角多个视图用子切换（仍用 data-wb-view）；没有该视角时给「点右上角让 AI 更新工作台」提示；风险汇总块移到验收板块。
  - 验收：标题「结果对 ≠ 过程对」+ 判定计数（✅ ok / ⚠️ risk / ❓ 未验证）+ wb-risks 发现汇总 + wb-test-all + 验收表格与逐行 [data-wb-test]。
  - 板块/视角/子视图状态按 lesson 存 localStorage（cl:wbSection / cl:wbKind / 既有 cl:wbView / cl:wbFocus）；切板块返回时保持原来的视角与选中对象；对象聚焦跨板块保持。
- **SKILL「工作台」段** 补写法要求：流程/数据/依赖 是理解代码的三个固定视角、验收单独一块；同视角可多视图、title 写具体对象/版本；flow 的 label 用动词短语、detail 1–2 句人话、坑放 risk；data 的 entity 优先表/数组/缓冲区级、别把每列拆成一个 entity，op 用 where/scope/scale 说清；deps 只留真正影响关系。
- 版本号 1.3.0 → 1.3.1；工具数/预算不变（10 个 / 4748 字符，预算 6200）。新增测试/断言：skill 1 条；单测 182/182。
- 验证：v14 冒烟 **111/111**（真实 host+store+Edge；两板块、三 kind 主标签、子视图、空态、持久化、聚焦跨板块、原 v13 全部检查）；兼容 32/32 ×2；同窗口 A/B 性能 PASS（buildState −0.4%，7 项 within-noise）。
- 回退：tag v1.3.0 / releases/v1.3.0（数据模型未变，v1.3.0 可直接读 v1.3.1 数据）。

## v1.3.0（2026-12-21）

借鉴视频《Vibe Coding时代，绝对不要逐行读AI写的代码》的「评审工作台（Workbench Review）」思路：不逐行读，用多维视图理解同一业务对象；区分结果等价与过程等价；把发现变回测试。

### 新功能

- **第 4 个标签「🧭 工作台」**（每课一份可选 `lesson.workbench`）：
  - 四类视图：`flow`（有序步骤 + 读/写 badge + 风险）、`data`（实体/存储 + read/write/create/delete 操作 + 范围/量级/风险）、`deps`（对象依赖矩阵 + 边：calls/reads/writes/depends/affects）、`review`（验收对照：需求｜结果等价｜过程等价｜判定 ok/risk/unverified｜建议测试）。
  - **共享业务对象** `objects`（ui/api/service/function/file/table/store/external + 可选文件链接）；对象条点选聚焦，跨视图/跨标签保持（localStorage `cl:wbFocus:<lessonId>`），命中项高亮；对象详情里的文件按钮复用源码查看层。
  - **风险汇总**：来自 flow 步骤 risk、data 操作 risk、review 非 ok 行；每条有 `[data-wb-test]`「让 AI 补测试」按钮（review 行 / 流程步骤 / 数据操作），另有 `wb-test-all` 一次发全部发现（≤10 条）；消息模板 `【工作台·补测试】…`，让 AI 把发现转成自动化测试/验证要求、补进项目并回写判定。
  - 空状态提供「🧭 让 AI 生成评审工作台」（`【生成工作台】…` 模板）；头部有「🔄 让 AI 更新工作台」；**默认不自动生成**，省 token。
- **新工具 `custom_learning_workbench`**（第 10 个）：`{lessonId, workbench}`；store `saveWorkbench` 按 id 合并（objects/views 同 id 覆盖、新 id 追加），normalize（白名单、截断、上限：30 对象/6 视图/24 步/16 实体/60 边/20 行、悬空引用清理 + warnings）。
- **store 集成**：`normalizeWorkbench` 导出；`workbench` 计入 `contentSignature`（整课重写归档的旧版含它）；`saveLesson` 保留已有 workbench；`summarizeLesson` 增 `hasWorkbench/workbenchViewCount`；课程包导出/导入保留并归一化；`formatLessonAsMarkdown` 增「工作台」段；`saveWorkbench` 不产生历史版本。
- **SKILL**：新增 `## 工作台`（触发/生成规则/结果等价 vs 过程等价/risk·unverified·ok/testIdea/两条消息处理/上限/默认不自动生成），`whenToUse` 加工作台/评审视角/实现对不对/结果对过程对不对。
- 工具定义：10 个 / 4748 字符（name→output；register 口径 4918），预算 4700→6200；render 仍 873。

### 测试 / 验证

- 单测 **181 / 181**（144 旧 + 37 新：store-v13 24、host-v13 13）。
- 分页 fixture 真实 host+store+Edge 冒烟 **69 / 69**（四视图、聚焦跨视图、文件查看、四类补测试消息、空/有切换、持久化、无未捕获错误）。
- 性能对比 PASS（7 项 within-noise；`buildState` 0.357→0.363ms，+1.7%；`/state` 无显著变化）；兼容 **32/32 ×2**（对 v1.0.0 与回退目标 v1.2.1）。
- 新增 HTTP：无（走工具 + 现有 /state、/export、课程包）。回退：tag `v1.2.1` / `releases/v1.2.1/`；注意 v1.2.1 的 `saveLesson` 重写整课会丢掉不认识的 `workbench` 字段（旧版停用后数据仍可读）。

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
