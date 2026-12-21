# dsh-custom-learning（定制化学习 · DeepSeek Harness 插件）

把 AI 做完的复杂项目拆成 **先当 30 秒客户看懂，再每次只看 1 张短卡片** 的可视化学习体验：分步图解、层级划词追问、可点的术语卡、学习树地图、费曼复述双图检验与多途径个人知识地图。

当前版本 **1.1.0**。变更明细见 [CHANGELOG.md](CHANGELOG.md)；最初版 1.0.0 的完整源码保留在 `releases/v1.0.0-original/`。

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
- **稳定性**：软删除回收站 + 撤销、统一确认弹窗、草稿不丢、难度切换先确认、划词匹配容错、学习树搜索、本地接口来源校验（Origin / Content-Type）、写入串行队列。

## 数据位置

- 个人知识地图：`~/.gemini/custom-learning/learner-profile.md`（可用环境变量 `CUSTOM_LEARNING_HOME` 覆盖）
- 导出笔记：`~/.gemini/custom-learning/notes/`
- 课程与缓存：`~/.dsh/custom-learning-data/`
  - `lessons/`、`index.json`（数组）
  - `settings.json`、`profile/archive.md`、`profile/snapshots/`、`profile-draft.json`、`lessons/.trash/`

兼容约束：`index.json` 仍是数组，profile 仍是同一份 markdown，lesson JSON 只增字段；**v1.0.0 仍能直接读 v1.1 的数据**（忽略新增字段）。

## 回退到最初版 1.0.0

仓库带了原始插件源码 `releases/v1.0.0-original/`：

```bash
# 覆盖回 1.0.0（Linux / macOS）
cp -r releases/v1.0.0-original/. ~/.dsh/plugins/dsh-custom-learning/
# 然后重启 DSH
```

注意：v1.0.0 看不到术语卡、归档、回收站；且它在重写课程时会丢掉 v1.1 新增的字段（termNotes 等）。需要完整回滚请同时恢复你自己的数据快照。Windows 上也可以用 Git 切回旧 tag 的源码（见 Releases）。

## 开发与测试

```bash
node --test test/*.test.mjs     # 102 项，全部在临时目录跑，不碰真实数据
node --check client.js
node --check lib/index.js
node test/measure-tools.mjs     # 量工具定义字符数（预算：全 8 个 ≤ 4500，render ≤ 2400）
```

本机性能对比（Windows，快照数据）：`buildState` 0.688 → 0.418 ms，`saveLesson` 9.98 → 8.87 ms，`addQuickNote` 10.2 → 8.83 ms；`/state` 11.8 → 12.4 KB。复测可用外部 `bench.mjs`（未随仓库带上，取决于快照数据）。

## License

MIT，见 [LICENSE](LICENSE)。
