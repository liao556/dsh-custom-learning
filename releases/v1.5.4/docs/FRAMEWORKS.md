# 学习框架（Frameworks）

v1.5.0 起，「定制化学习」不只会拆项目：开始界面可以选一个**学习框架**——它是一份「怎么教、按什么顺序讲」的教学法模板。框架=数据，不用改代码就能新建/复制/改。

## 内置框架

| id | 名称 | 适合 | 默认深度 |
|---|---|---|---|
| `project` | 🧭 项目拆解 | 一个项目 / 一段代码 / 一个作品 | L2 |
| `concept` | 💡 概念速学 | 一个概念、原理、术语 | L2 |
| `book` | 📖 书/章节精读 | 一本书、一个章节、一篇长文 | L2 |
| `classroom` | 🏫 课堂/教材伴学 | 一堂课、教材一节、一次分享 | L2 |

内置框架只读：可在开始界面选；想改就「复制为新框架」得到一份用户框架。

## 怎么新建一个框架（3 种方式）

1. **管理界面**：开始界面 →「🧩 管理框架」→「＋ 新建框架」或对内置框架点「复制为新框架」，填表保存。
2. **让 AI 帮你建**：直接在对话里说「帮我建一个讲英语单词的框架：每天只学 5 个词、先例句后词根…」。AI 会调用 `custom_learning_framework`（create/update）写进数据目录；建好后在开始界面就能选。
3. **手写 JSON**：把文件放到 `<dataDir>/frameworks/<id>.json`（Windows 默认 `C:\Users\<你>\.dsh\custom-learning-data\frameworks\`），刷新即出现。也可以把别人的框架文件拷进来 / 改文件后保存。

## 字段

```jsonc
{
  "schemaVersion": 1,
  "id": "my-framework",          // 必填；小写 a-z、0-9、-、_，≤40；不能与内置同名
  "name": "我的框架",             // 必填，≤30 字
  "icon": "🧩",                   // ≤8 字（emoji）
  "description": "一句话说清它适合什么",   // ≤80 字
  "subjectKind": "other",         // project | concept | book | classroom | other
  "defaultDepth": "L2",           // L1 | L2 | L3 | L4（用户没选深度时的默认）
  "guide": "…教学法说明…",         // 必填，≤6000 字；AI 生成时会读到它
  "stages": [                      // ≤8 个；对应课程 sections 的主题顺序
    { "name": "开场钩子", "goal": "让零基础的人 30 秒看懂它解决什么" },
    { "name": "核心机制", "goal": "用大白话和一个例子讲清它怎么运作" }
  ]
}
```

- `guide` 写给你想教的 AI 看：怎么开场、主线怎么拆、每块侧重什么、要不要例子/反例/误区、术语怎么处理、要不要自测。写具体、可执行即可，不必卡字数（≤6000 字）。
- `stages[i].name` 会成为该课的 section 标题思路（≤20 字），`goal` 说明这一块要达到什么（≤80 字）。
- 没写 `stages` 也能用——AI 会按 `guide` 自由组织。
- 框架只管**教学法与结构指导**（教什么、按什么顺序、用什么方式）；它不改变界面渲染、不改工具集。要加全新界面或交互，需要 fork 本插件（`README.md`、`versions/*-CONTRACT.md`、`test/` 里有完整契约与回归测试可参考）。

## 框架怎么被用起来

- 开始界面选好框架后点「🚀 开始学习」→ 发给 AI 的消息里带 `framework=<id>` → AI 先调 `custom_learning_framework`（action=`get`）读这份框架，再按 `guide` 与 `stages` 调用 `custom_learning_render` 生成课程。
- 聊天里触发开课（`custom_learning_request_start`）时，AI 会按对象猜一个框架（书→book、概念→concept、课堂→classroom、项目/代码→project），你可以在开课弹层里改。
- 想改框架：管理界面编辑（仅用户框架）；或对话里让 AI 改（`custom_learning_framework` update）；或直接改数据目录的 JSON 文件。
- 删除框架：管理界面删除（内置不可删）。

## AI 工具 `custom_learning_framework`

| action | 参数 | 作用 |
|---|---|---|
| `list` | — | 列出全部框架摘要（内置+用户） |
| `get` | `id` | 读完整框架（含 guide / stages） |
| `create` / `update` | `framework`（或 `id` + `framework`） | 保存用户框架；内置 id 不能覆盖 |
| `delete` | `id` | 删除用户框架 |

## 备份与分享

框架就是 `frameworks/<id>.json` 文件，拷给别人 / 存进网盘即可；导入同理放回去。框架不随课程包/画像导出。

## 限制（第一版）

- 不能自定义新的界面渲染（pitch/overview/sections 的结构、工作台、项目验收等仍由插件决定）。
- 不随课程包/画像导出；没有版本历史（想留旧版就先复制成新 id）。
- 用户框架 id 一旦保存后不可改名（改名=复制新 id + 删除旧 id）。
