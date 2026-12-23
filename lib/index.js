import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, normalizeText, normalizeTerm } from './store.js';

export const name = 'dsh-custom-learning';
export const VERSION = '1.5.3';
export const CONFLICT_MESSAGE = '画像内容已变化，请重新预览';

export const SKILL_BODY = [
  '# 定制化学习（Custom Learning · DeepSeek Harness 版）',
  '',
  '把什么都不知道的读者先当“客户”，激起兴趣看懂它能干嘛，再当“学生”每次只给一小块；结合真实知识地图、直白人话（禁用复合自嗨类比）、分步图解、轻重划词追问、树状学习地图和费曼复述双图检验。',
  '',
  '## 七条核心铁律',
  '',
  '1. **先实测，不盲讲**：永远先看真实项目文件或对话产物，再按「画像读取」调用 custom_learning_read_profile。',
  '2. **先当客户，再当学生**：主课必须先写 pitch（客户推介页）放在第 1 块：零文件名、零术语、零类比，按“以前槽点 → 它能帮你干什么 → 直观好处”的顺序说清，好处写 1–4 个真的（默认 3 个左右；凑不出 3 个就少写，禁止同一件事换皮凑数）。等用户点下一步后才进入学生讲解。',
  '3. **禁用“内行自嗨式复合类比”**：绝不在一个比喻里堆砌多个修饰语和零件强行一一对应技术架构。能用平实大白话直接说透的直接说人话；优先借用户知识地图里真正会的东西搭桥；确实抽象才为单个小概念举一个日常例子——用一句日常话把抽象说明白，长短合适就好，别硬凑字数。',
  '4. **严控单块信息量**：每个 section.content 一般 80–160 字（短卡片好读）；内容多可以略长或分点，别为凑字数注水，也别硬删。短句分段，一眼扫完不累。阅读器默认以「逐块精读」每次只显示 1 张卡片。',
  '5. **一次只长出一块**：overview 与核心模块尽量配 visualSteps（2–5 步，够用就好；不需要图解时可不配，别硬加），每步包含 id、nodeLabel、nodeDetail、connectorLabel、caption。',
  '6. **一轻一重两种追问 + 复述闭环**：',
  '   - 小词卡壳（【划词秒懂·轻追问】）：不跳页，用简短的直白人话解释（一般 2–3 句，够清楚就停），立即调用 custom_learning_quick_note 原地贴批注。',
  '   - 大疑惑（【划词开分支·重追问】）：跳过 pitch，只把圈出的点拆透（短句 + visualSteps），调用 custom_learning_render 传入 parentLessonId 与 branchAnchorQuote 长出学习树分支。',
  '   - 复述检验（【费曼复述检验】）：诊断用户复述，调用 custom_learning_restate 给出说对了什么、漏了哪块、以及 userModelNodes vs completeModelNodes 双图对比。',
  '7. **画像先审后存**：收到自述、B 站视频或课件/项目路径（【多途径画像总结】）时，先读取总结成增量草稿请用户审核，用户明确确认后才调用 custom_learning_update_profile 写入！',
  '',
  '## 模块展开',
  '收到 `【展开模块】`：只调用 custom_learning_update_section 写回这一块（正文约 80–160 字，内容多可略长或分点；可选 visualSteps≤4、keyPoints≤3），不要动其它模块，不要在聊天里复述正文。',
  '',
  '## 术语点查',
  '收到 `【术语点查】`：只结合每条给的语境，用 1–3 句直白中文解释（词≤40字、答案≤200字、语境≤160字）；一次调用 custom_learning_explain_terms 把全部词写回（sectionId/parentId 原样带回）；不重讲课程、不重读画像、不生成额外子词、聊天里不复述答案。',
  '',
  '## 画像精简',
  '收到 `【画像精简】`：读画像（可带 topic 过滤）→ 只调用 custom_learning_propose_profile 出草稿（合并同类项、压缩表述、不删事实、不改来源、缺省分类=不动；有证据的 habits 增量可写入草稿，每条 ≤40 字、写具体可执行的偏好，不确定不写）；不要直接调用 custom_learning_update_profile，等用户在右侧「知识地图」确认。',
  '',
  '## 画像推断',
  '收到 `【画像推断】` 时：',
  '- 只有用户**本人组织语言**发出的内容（提问、解释、复述、纠正 AI、自己敲的操作/反馈）才可作为能力证据；用户粘贴/转发的文档、代码、课件、别人的话只能标 `basis:"pasted"`，不算能力证据；AI 自己的输出、工具结果、日志不入证据。',
  '- 问过≠不会、没问过≠会；标「掌握/熟练」需至少 1 条本人能力证据或用户确认；用户自述标待确认。',
  '- 每条给 `confidence`（low/medium/high）、`evidence`（本人原话 ≤60 字）、`basis`（self/pasted/ai）；只做增量。',
  '- 可在草稿里带 `habits`（string[]，每条 ≤40 字、写具体可执行的偏好；只写用户明确说过或对话中反复出现的行为偏好，给 evidence 更好；不确定不写）；和其它分类一样只出草稿、审核后才生效。',
  '- 只调用 `custom_learning_propose_profile` 生成草稿，不要调用 `custom_learning_update_profile`、不要写入；等用户在右侧「知识地图」审核。',
  '',
  '## 预算',
  'render 的 budget 默认 standard；块数上限：lean——sections≤4、storySteps≤2、principlesTable/decisions/glossary 必须为空；standard——sections≤6、storySteps≤3、glossary≤5（principlesTable 与 decisions 按内容需要选，不必都写，也别为凑表硬写）；deep——sections≤10、glossary≤10。默认生成完整 content；只有用户明确要求“按需展开/省 token 版”时才只给 sections 的 id、title、summary（≤60 字、不写 content；开场与主线图解照常写，用户点「展开这块」后再用 custom_learning_update_section 补正文）；sections 的 title 尽量短（十几字以内，以说清为准；别为凑字数写得别扭）。分支默认 ≤5 块、不带 principlesTable/decisions/glossary 三张附加表。',
  '',
  '## 开课模式',
  '开始界面有三种模式；消息可能带 `【画像直答】`、`【整理知识地图】` 或用户直接说明，request_start 的 mode 也会带：',
  '- `【画像直答】`：先调用一次 custom_learning_read_profile（可传 topic/limit）→ **直接在对话里回答/讲解**；按画像里的 habits、defaultDepth、defaultStepMode 与薄弱点组织（habits 即接受习惯，照它调整表达；冲突以当次要求为准）；**禁止**调用 custom_learning_render / custom_learning_workbench / custom_learning_propose_profile / custom_learning_update_profile / quick_note 等写插件数据的工具；不要生成课程、工作台或画像草稿，不要让用户去右侧看；回答完可补一句“要的话我可以把它做成课程/项目验收”。信息不足先问一句。',
  '- `【整理知识地图】`：先 read_profile → 只调用 custom_learning_propose_profile 出草稿（skills/projects/sources/mastered/weaknesses/habits 有证据才写，标 confidence/evidence/basis；habits 即接受习惯），停下等用户在右侧「知识地图」审核；不要 render、不要 update_profile、不要开课。',
  '- 用户明确说“只参考画像/直接回答/别用插件/别做成课程”→ 不调用 custom_learning_request_start，直接 read_profile 后按画像直答回答（同上限制）。',
  '- 其余开课走原流程：request_start → 用户选深度/按需展开/框架 → `【开始课程】` 消息 → render。',
  '',
  '## 学习对象',
  '不再假设只有“项目”——项目/代码、概念、课堂/教材、书/章节、论文、技能等都行。先判断学习对象类型，再按其主线组织（下面是常见起手式，不是必须依次；可按素材合并、跳过、重排，合适比齐全重要）：',
  '- 概念：钩子 → 一句话直觉 → 为什么需要 → 核心机制/类比 → 例子与反例 → 常见误区 → 自测；',
  '- 书：全书/本章地图 → 章节主线 → 核心论点与证据 → 关键概念 → 行动/延伸；',
  '- 课堂：大纲定位 → 逐节要点 → 例题/易错 → 复习自测；',
  '- 项目：现状/方案/注意点（沿用原流程与工作台规则）。',
  'pitch 仍是“以前槽点 → 它能帮你干什么 → 直观好处”这几步（好处 1–4 个，不凑数）；开头、标题等文案里少用“项目”，称“内容/主题”；projectType 写成“概念 · XXX”“书籍 · 《XXX》”“课堂 · XXX”（项目仍写项目类型）。',
  '',
  '## 学习框架',
  '开始消息带 `framework=<id>` 时：**先调用 `custom_learning_framework`（action=get, id）** 读它的 guide 与 stages；先按 guide 的教法、stages 的主题顺序起手（这是默认建议、不是硬模具：素材有更顺的骨架时可以合并、跳过、重排，开头一句说明即可；不要为凑 stage 造空节）；defaultDepth 作为未指定深度时的默认；pitch/overview 结构仍按 custom_learning_render 的要求。',
  '没有 framework → 按默认 project 规则。',
  '用户说“帮我建/改一个…框架/模板/教学法”：用 `custom_learning_framework` create/update 写入（id 用英文小写；name/icon/description/guide/stages 写全、guide 写具体、可执行（建议 300–600 字，不必卡字数）、stages ≤8 个 `名称：目标` 行），完成后告诉用户可在开始界面选，**不要立刻开课**；要改内置 → 用新 id 复制一份再改（内置不能覆盖）；删除只删用户框架。',
  '',
  '## 开课深度',
  '新开主课、且用户没有指定讲解深度时：不要直接调用 custom_learning_render。先调用 custom_learning_request_start（title=课程标题，projectType=对象类型，hint=用户原话摘要 ≤100 字，mode=\'course\'，frameworkId 按学习对象猜：书→book、概念→concept、课堂→classroom、项目/代码→project，拿不准 project），聊天里只说一句“请在右侧「定制化学习」选择讲解深度后点「开始生成」”，然后停下等用户点开始。画像直答/整理知识地图不调用 request_start（见「开课模式」）。',
  '用户消息以 `【开始课程】` 开头时：用消息里的 depth 与“按需展开版”要求调用 custom_learning_render（本次 depth 照填；按需展开就只给 sections 的 id/title/summary，≤6 块、不写 content）；不要再调用 request_start。',
  '用户原话里已经明确指定深度（如“用 L3 讲…”“L4 精读”）时，直接按该 depth 调用 custom_learning_render，不需要 request_start；分支（带 parentLessonId）、已有课程重写/模块展开、术语点查、复述都不走 request_start。',
  '若用户说“先给画像审核，随后再讲”，只先生成画像草稿并停下等审核，不要在同一轮继续开课。',
  '',
  '## 工作台',
  '「代码辅助理解」与「项目验收」是两个并列、互相独立的模块（右侧两个独立标签）；项目验收/补测试可选：不要求每次代码辅助理解都生成验收，【生成代码辅助理解】不要生成或改动 review 视图；补测试只在用户要求或收到补测试消息时做。',
  '用户说「用工作台 / 代码辅助理解 / 项目验收 / 评审视角 / 看实现有没有问题 / 实现对不对 / 结果对过程对不对」，或收到 `【生成代码辅助理解】`、`【生成项目验收】`、`【项目验收·补测试】`（旧 `【生成工作台】`、`【工作台·补测试】` 也兼容）时使用；默认不自动为每课生成（省 token）。',
  '生成前先确认真实代码是否可读（开发者窗口判断）：若当前对话就是写/改这份代码的窗口、实现细节还在上下文里，直接用上下文写工作台，不必重新通读，只对记不清或近期改动的点做定点核对；不是本窗口写的或上下文已压缩/过时，才读关键文件/接口/测试。不编造数据量（不知道写「待确认」）。所有视图共用一组 objects（kind: ui/api/service/function/file/table/store/external，files 带真实路径）。',
  '没有真实源码/接口/测试时仍可做「机制参考（非源码还原）」：`workbench.basis=\'reference\'`，并在 title 或 question 明示「机制参考（非源码还原）」；objects 不填 files、不编造文件路径/接口/调用；量级/参数未知写「待确认」；只引用真实来源（视频/文档/用户描述）。有可读源码时 `basis=\'code\'`（默认）。无源码时项目验收只按资料能证明的给 verdict（证据不足 unverified），testIdea 写人工验证/确认方法，不谎称跑过测试。完全没有材料 → 先不生成，回来向用户要资料。',
  '结构：流程 / 数据 / 依赖 是「理解代码」的三个固定视角（kind: flow/data/deps），组成独立模块「代码辅助理解」；验收（kind: review）是单独一块、独立模块「项目验收」（只更新 review）；别把验收写成别的 kind，也别把数据/依赖内容塞进 flow。同一视角可有多个视图（不同硬件版本/场景），view.title 写清具体对象或版本（如「595 版：亮度怎么变成 64 位开关」）；视角名由 kind 决定，界面以「代码辅助理解」（流程/数据/依赖）与「项目验收」（review）为两个独立标签；每个视角建议 1–3 个视图，总 views≤6。',
  '每个 view 只回答一个 review 问题，别把所有东西塞进一张图：',
  '- flow：有序 steps，label 用动词短语（尽量短，如「读一帧特征」「更新亮度缓冲」），detail 用 1–2 句大白话说清怎么做，可带 reads/writes/risk（「坑」放 risk，别混进 detail）。',
  '- data：entities 优先「表 / 数组 / 缓冲区」级，别把每列拆成一个 entity（除非它本身是独立数据）；每条 op 尽量用 where+scope+scale 说清谁、读了/写了什么、多少；scope/scale 能写就写，不知道写「待确认」，别为填满字段硬编；op 带 risk。',
  '- deps：用 nodes+edges（kind calls/reads/writes/depends/affects）看改动影响；只留真正的影响关系（谁依赖谁、谁读谁、谁写谁），边别堆太多。',
  '- review：rows 写 requirement/result/process/verdict/testIdea——**结果对（测试过/界面对）但过程不对（比如全量数据传到前端再切片）必须标 risk 并写 testIdea**，没证据标 unverified，ok 需结果与过程都有依据。',
  '写回调用 `custom_learning_workbench`（按 id 合并）；上限：objects≤30、views≤6、steps≤24、entities≤16、edges≤60、rows≤20。',
  '消息：',
  '- `【生成代码辅助理解】请为《…》（lessonId: …）…只更新 flow / data / deps 视图，不要生成或改动 review 视图…调用 custom_learning_workbench 写回。` → 只生成/更新流程 / 数据 / 依赖三个视角（按上面的开发者窗口规则看真实代码与测试；无源码走机制参考）；不生成或改动 review，也不补测试。',
  '- `【生成项目验收】请为《…》（lessonId: …）…输出 review 视图（需求｜结果等价｜过程等价｜判定｜建议测试）…只更新 review 视图…` → 只生成/更新项目验收（一行一需求：要求｜结果｜过程｜判定｜建议测试）；可读已有代码辅助理解作上下文，不自动补测试。',
  '- `【项目验收·补测试】lessonId=…；发现：…` → 把发现转成一条自动化测试/验证要求，能改代码就跑起来并补进项目（没有源码/测试环境时说明无法运行，只给人工验证步骤），再调用 `custom_learning_workbench` 更新对应行/判定（同 id 合并）。',
  '- 旧 `【生成工作台】` 视为同时要代码辅助理解 + 项目验收（按旧规则生成 flow/data/deps/review 四类）；旧 `【工作台·补测试】` 同【项目验收·补测试】。',
  '',
  '## 画像读取',
  '主课开始时读一次画像即可；分支、术语点查、复述、模块展开都不重复读；可按当前项目传 topic 过滤，limit 控制每类条数（默认 20，范围 1–50）；返回含接受习惯 habits 与自动统计 usageStats（见「接受习惯」）。',
  '',
  '## 接受习惯',
  '`custom_learning_read_profile` 返回里的 `habits` 是用户认可的接受习惯——讲解、分支、复述反馈、画像直答都要照它调整表达（如「先给例子再讲原理」「一次别超过 5 条要点」）；与 defaultDepth/defaultStepMode 或用户当次明确要求冲突时以当次要求为准；`usageStats` 是自动统计（选过的深度、分支、复述、圈注等），只作参考（如绝大多数时候选 L2 就别默认给 L4）。',
  '',
  '## 聊天框回复原则',
  '调用 custom_learning_render 后，聊天框做简短引导（一般 2–4 句，够了就停），不要把整篇课程在聊天框里重复刷两遍。提醒用户如果右侧还没打开，可点右侧栏「+」→「定制化学习」。',
].join('\n');

export const OK_OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['ok', 'text'],
    properties: {
      ok: { type: 'boolean' },
      text: { type: 'string' },
    },
  },
  render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
};

// ---- 共享参数 schema ----
// 工具定义里的 schema 用 str/obj/arr 简写；结构同名共享常量复用，实际 JSON schema 与展开写完全一致。
// 规则性文字集中在 SKILL_BODY，不在这里重复。
const str = { type: 'string' };
const obj = (properties, required) => (required ? { type: 'object', properties, required } : { type: 'object', properties });
const arr = (items) => ({ type: 'array', items });
const VSTEP = obj({ id: str, nodeLabel: str, nodeDetail: str, connectorLabel: str, caption: str, highlight: { type: 'boolean' } }, ['id', 'nodeLabel', 'caption']);
const FILE_LINK = obj({ label: str, uri: str }, ['label', 'uri']);
const SECTION = obj({
  id: str, title: str, badge: str, content: str,
  summary: { type: 'string', description: '无 content 时的占位，≤60 字' },
  analogy: str, visualSteps: arr(VSTEP), keyPoints: arr(str), fileLinks: arr(FILE_LINK),
}, ['id', 'title']);
const SKILL_ITEM = obj({ domain: str, level: str, notes: str }, ['domain', 'level']);
const PROJECT_ITEM = obj({ name: str, detail: str }, ['name']);
const SOURCE_ITEM = obj({ date: str, type: str, title: str, takeaways: str }, ['type', 'title']);
const MASTERED_ITEM = obj({ date: str, domain: str, concept: str, intuition: str }, ['domain', 'concept', 'intuition']);
// 仅 custom_learning_propose_profile 的草稿条目带的能力证据字段；不共享给 update_profile。
const draftItem = (base) =>
  obj({
    ...base.properties,
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    evidence: str,
    basis: { type: 'string', enum: ['self', 'pasted', 'ai'] },
  }, base.required);
const DRAFT_SKILL_ITEM = draftItem(SKILL_ITEM);
const DRAFT_PROJECT_ITEM = draftItem(PROJECT_ITEM);
const DRAFT_SOURCE_ITEM = draftItem(SOURCE_ITEM);
const DRAFT_MASTERED_ITEM = draftItem(MASTERED_ITEM);
const PITCH = obj({
  painPoint: str, whatItDoes: str, ctaLabel: str,
  highlights: arr(obj({ icon: str, title: str, desc: str }, ['title', 'desc'])),
}, ['painPoint', 'whatItDoes', 'highlights']);
const OVERVIEW = obj({
  oneLiner: str, visualSteps: arr(VSTEP), storySteps: arr(str), firstPrinciples: arr(str),
}, ['oneLiner']);
const PRINCIPLE_ITEM = obj({ principle: str, application: str }, ['principle', 'application']);
const DECISION_ITEM = obj({ title: str, chosen: str, alternative: str, tradeOff: str }, ['title', 'chosen', 'alternative', 'tradeOff']);
const GLOSSARY_ITEM = obj({ term: str, intuition: str, whyNeeded: str, whereUsed: str }, ['term', 'intuition', 'whyNeeded', 'whereUsed']);
// 复述双图的节点：用户模型 required=['label']，完整模型 required=['label','status']。
const modelNode = (statuses, requireStatus) =>
  obj({ label: str, detail: str, status: { type: 'string', enum: statuses } }, requireStatus ? ['label', 'status'] : ['label']);
// ---- v1.3：评审工作台（枚举/上限规则写在 SKILL_BODY） ----
const WB_OBJECT = obj({ id: str, label: str, kind: str, detail: str, files: arr(FILE_LINK) }, ['id', 'label']);
const WB_STEP = obj({ id: str, label: str, detail: str, objectId: str, reads: arr(str), writes: arr(str), risk: str }, ['id', 'label']);
const WB_OP = obj({ act: str, where: str, scope: str, scale: str, risk: str }, ['act']);
const WB_ENTITY = obj({ id: str, name: str, store: str, objectId: str, ops: arr(WB_OP) }, ['id', 'name']);
const WB_EDGE = obj({ from: str, to: str, kind: str, label: str }, ['from', 'to']);
const WB_ROW = obj({ id: str, requirement: str, result: str, process: str, verdict: { type: 'string', enum: ['ok', 'risk', 'unverified'] }, testIdea: str, objectId: str }, ['id', 'requirement', 'verdict']);
const WB_VIEW = obj({ id: str, kind: { type: 'string', enum: ['flow', 'data', 'deps', 'review'] }, title: str, question: str, steps: arr(WB_STEP), entities: arr(WB_ENTITY), nodes: arr(str), edges: arr(WB_EDGE), rows: arr(WB_ROW) }, ['id', 'kind']);
const WORKBENCH = obj({ title: str, question: str, focus: str, basis: { type: 'string', enum: ['code', 'reference'] }, objects: arr(WB_OBJECT), views: arr(WB_VIEW) }, ['title', 'views']);
// ---- v1.5：学习框架（教学法模板） ----
const FRAMEWORK_INPUT = obj({
  id: str, name: str, icon: str, description: str, subjectKind: str, defaultDepth: str, guide: str,
  stages: arr(obj({ name: str, goal: str }, ['name'])),
}, ['name', 'guide']);

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

// v1.5.2 B2：请求体默认上限 3 MB；超限 reject 413 PAYLOAD_TOO_LARGE，由 handler 统一映射成 413 JSON。
export const REQUEST_BODY_MAX_BYTES = 3 * 1024 * 1024;
const REQUEST_BODY_TOO_LARGE_MESSAGE = '请求体超过 3 MB 上限';

export function readBody(req, maxBytes = REQUEST_BODY_MAX_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;
    const settle = (fn) => {
      if (settled) return;
      settled = true;
      fn();
    };
    req.on('data', (chunk) => {
      if (settled) return;
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      total += buf.length;
      if (total > maxBytes) {
        settle(() => reject(Object.assign(new Error(REQUEST_BODY_TOO_LARGE_MESSAGE), { statusCode: 413, code: 'PAYLOAD_TOO_LARGE' })));
        try { req.removeAllListeners('data'); } catch {}
        // 先让 handler 把 413 写回客户端，再销毁请求流：同步 destroy() 会立刻断掉 socket，
        // 真实 HTTP 客户端（含 4MB+ 上传）只会看到 ECONNRESET 而拿不到 413。
        const destroyTimer = setTimeout(() => {
          try { req.destroy(); } catch {}
        }, 150);
        if (typeof destroyTimer.unref === 'function') destroyTimer.unref();
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => {
      settle(() => {
        const raw = Buffer.concat(chunks).toString('utf8').trim();
        if (!raw) return resolve({});
        try {
          resolve(JSON.parse(raw));
        } catch (err) {
          reject(new Error('请求体不是合法 JSON'));
        }
      });
    });
    req.on('error', (err) => settle(() => reject(err)));
  });
}

function sessionIdOf(exec) {
  try {
    if (!exec) return null;
    if (typeof exec.agent?.id === 'string' && exec.agent.id) return exec.agent.id;
    if (typeof exec.sessionId === 'string' && exec.sessionId) return exec.sessionId;
    return null;
  } catch {
    return null;
  }
}

function headerEntry(headers, name) {
  if (!headers) return { present: false, value: '' };
  let raw;
  if (Object.prototype.hasOwnProperty.call(headers, name)) raw = headers[name];
  else {
    const key = Object.keys(headers).find((k) => k.toLowerCase() === name);
    if (key !== undefined) raw = headers[key];
  }
  if (raw == null) return { present: false, value: '' };
  const value = Array.isArray(raw) ? raw.join(',') : String(raw);
  return { present: true, value: value.trim() };
}

/**
 * 来源/内容校验（CONTRACT §3.4）。纯函数，便于单元测试与复用。
 * - 所有非 GET：content-type 必须以 application/json 开头（允许 ; charset=），否则 415；
 *   sec-fetch-site 存在且不等于 same-origin → 403；origin 存在时其 host 必须等于 Host，否则 403。
 * - GET /events：sec-fetch-site 存在且为 cross-site → 403。
 * - 无这些头的 curl/测试请求放行。
 */
export function checkRequestSource(req, { route = '' } = {}) {
  const method = String(req?.method || 'GET').toUpperCase();
  const headers = req?.headers || {};

  if (method === 'GET') {
    const fetchSite = headerEntry(headers, 'sec-fetch-site');
    if (route === '/events' && fetchSite.present && fetchSite.value.toLowerCase() === 'cross-site') {
      return { ok: false, status: 403, error: 'cross-site 请求被拒绝' };
    }
    return { ok: true };
  }

  const contentType = headerEntry(headers, 'content-type').value;
  if (!/^application\/json(?:\s*;|$)/i.test(contentType)) {
    return { ok: false, status: 415, error: 'content-type 必须是 application/json' };
  }

  const fetchSite = headerEntry(headers, 'sec-fetch-site');
  if (fetchSite.present && fetchSite.value.toLowerCase() !== 'same-origin') {
    return { ok: false, status: 403, error: 'sec-fetch-site 必须是 same-origin' };
  }

  const origin = headerEntry(headers, 'origin');
  if (origin.present) {
    let originHost = '';
    try {
      originHost = new URL(origin.value).host.toLowerCase();
    } catch {
      originHost = '';
    }
    const reqHost = headerEntry(headers, 'host').value.toLowerCase();
    if (!originHost || !reqHost || originHost !== reqHost) {
      return { ok: false, status: 403, error: 'origin 与 host 不一致' };
    }
  }

  return { ok: true };
}

function isConflictError(err) {
  return err?.code === 'CONFLICT' || /CONFLICT/.test(String(err?.message || ''));
}

// ---- v1.2：只读文件查看 / 导出目录 / 课程包文件名 ----

export const FILE_READ_MAX_BYTES = 256 * 1024;
export const PACKAGE_IMPORT_MAX_CHARS = 2_000_000;
const PACKAGE_TOO_BIG_MESSAGE = '课程包超过 2MB 上限';

function failure(error, message) {
  return message ? { ok: false, error, message } : { ok: false, error };
}

// v1.5.2 B1：/file/read 只能读课程/工作台登记过的文件，敏感路径一律拒绝（target 与 realpath 都查）。
const SENSITIVE_PATH_SEGMENTS = new Set(['.ssh', '.gnupg', '.aws', '.kube', '.azure', '.dsh']);
const SENSITIVE_BASENAME_RE =
  /(?:^id_rsa(?:\.|$)|^id_ed25519|\.(?:pem|key|p12|pfx)$|^cordis\.patch\.yml$|^\.env(?:\.|$)|secret|credential|apikey|api_key|password)/i;

function isSensitiveFilePath(p) {
  if (typeof p !== 'string' || !p.trim()) return false;
  const variants = [p];
  try {
    variants.push(path.resolve(p));
  } catch {
    // 无法解析成绝对路径时只检查原始串
  }
  for (const candidate of variants) {
    if (/[/\\]\.dsh[/\\]/i.test(candidate)) return true;
    const segments = candidate.split(/[\\/]+/).filter(Boolean);
    if (segments.some((seg) => SENSITIVE_PATH_SEGMENTS.has(seg.toLowerCase()))) return true;
    const base = segments.length ? segments[segments.length - 1] : '';
    if (base && SENSITIVE_BASENAME_RE.test(base)) return true;
  }
  return false;
}

async function realpathOrNull(p) {
  try {
    return await fs.realpath(p);
  } catch {
    return null;
  }
}

function fileCompareKey(p) {
  const resolved = path.resolve(p);
  // Windows 文件系统通常大小写不敏感：realpath 的大小写表现随盘符/8.3 名而变，比较前统一小写。
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}

// 登记项（allowed）与请求用同一套解析规则：file:// → fileURLToPath；绝对路径原样；相对路径按 cwd/homeDir 解析。
// 与请求不同，登记项不需要“探测出唯一一个”，两处基准目录解析后都存在时都纳入（realpath 失败的自然跳过）。
function allowedFileCandidates(raw, { cwd = process.cwd(), homeDir = os.homedir() } = {}) {
  if (/^file:/i.test(raw)) {
    try {
      return [fileURLToPath(raw)];
    } catch {
      return [];
    }
  }
  if (path.isAbsolute(raw)) return [raw];
  const candidates = [];
  for (const base of [cwd, homeDir]) {
    if (!base) continue;
    const candidate = path.resolve(base, raw);
    if (!candidates.includes(candidate)) candidates.push(candidate);
  }
  return candidates;
}

/**
 * 只读查看文件：uri 可为 file:// URL、绝对路径或相对路径（依次尝试 cwd、homedir）。
 * v1.5.2：必须命中 allowed（课程/工作台登记过的 uri）且不命中敏感黑名单；先校验再 stat/read。
 * 永不抛出：失败返回 {ok:false, error, message}，错误码含 INVALID_URI / FILE_NOT_ALLOWED / NOT_FOUND / NOT_FILE / TOO_BIG / BINARY 等。
 */
export async function readFileForViewer(uri, { cwd = process.cwd(), homeDir = os.homedir(), allowed = [] } = {}) {
  const raw = typeof uri === 'string' ? uri.trim() : '';
  if (!raw) return failure('INVALID_URI', '缺少 uri');

  let target = raw;
  if (/^file:/i.test(raw)) {
    try {
      target = fileURLToPath(raw);
    } catch {
      return failure('INVALID_URI', `无法解析 file URI：${raw}`);
    }
  } else if (!path.isAbsolute(raw)) {
    target = '';
    for (const base of [cwd, homeDir]) {
      if (!base) continue;
      const candidate = path.resolve(base, raw);
      try {
        await fs.stat(candidate);
        target = candidate;
        break;
      } catch {
        // 继续尝试下一个基准目录
      }
    }
    if (!target) return failure('NOT_FOUND', `找不到文件：${raw}`);
  }

  // 顺序固定：解析 → 黑名单（target 与 realpath）→ 白名单（realpath 对比）→ stat/read。
  const realTarget = await realpathOrNull(target);
  if (isSensitiveFilePath(target) || (realTarget && isSensitiveFilePath(realTarget))) {
    return failure('FILE_NOT_ALLOWED', '出于安全原因不能查看这个文件');
  }
  if (!realTarget) {
    return failure('FILE_NOT_ALLOWED', '只能查看课程/工作台里登记过的文件（先在课件里点开的文件链接）');
  }
  const allowedRealKeys = new Set();
  for (const item of Array.isArray(allowed) ? allowed : []) {
    if (typeof item !== 'string') continue;
    const held = item.trim();
    if (!held) continue;
    for (const candidate of allowedFileCandidates(held, { cwd, homeDir })) {
      const real = await realpathOrNull(candidate);
      if (real) allowedRealKeys.add(fileCompareKey(real));
    }
  }
  if (!allowedRealKeys.has(fileCompareKey(realTarget))) {
    return failure('FILE_NOT_ALLOWED', '只能查看课程/工作台里登记过的文件（先在课件里点开的文件链接）');
  }

  let stat;
  try {
    stat = await fs.stat(target);
  } catch (err) {
    if (err?.code === 'ENOENT' || err?.code === 'ENOTDIR') return failure('NOT_FOUND', `找不到文件：${target}`);
    return failure(err?.code || 'READ_FAILED', `读取失败：${target}（${err?.message || err}）`);
  }
  if (!stat.isFile()) return failure('NOT_FILE', `不是普通文件：${target}`);
  if (stat.size > FILE_READ_MAX_BYTES) return failure('TOO_BIG', `文件超过 256KB 上限：${target}`);

  let buf;
  try {
    buf = await fs.readFile(target);
  } catch (err) {
    if (err?.code === 'ENOENT') return failure('NOT_FOUND', `找不到文件：${target}`);
    return failure(err?.code || 'READ_FAILED', `读取失败：${target}（${err?.message || err}）`);
  }
  if (buf.length > FILE_READ_MAX_BYTES) return failure('TOO_BIG', `文件超过 256KB 上限：${target}`);

  let text;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    return failure('BINARY', `文件不是可显示的文本：${target}`);
  }
  if (text.includes('\u0000')) return failure('BINARY', `文件不是可显示的文本：${target}`);
  let unprintable = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0);
    if ((code < 0x20 && ch !== '\n' && ch !== '\r' && ch !== '\t' && ch !== '\f') || code === 0x7f) unprintable += 1;
  }
  if (unprintable > 0 && unprintable / Math.max(1, text.length) > 0.05) {
    return failure('BINARY', `文件不是可显示的文本：${target}`);
  }
  return { ok: true, path: target, bytes: buf.length, text };
}

export function systemOpener(platform, dir) {
  if (platform === 'win32') return { command: 'explorer.exe', args: [String(dir)] };
  if (platform === 'darwin') return { command: 'open', args: [String(dir)] };
  return { command: 'xdg-open', args: [String(dir)] };
}

export function buildPackageFileName(title, now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const slug =
    String(title || '')
      .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
      .replace(/\s+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || '学习课程';
  return `${slug}-${stamp}.json`;
}

function packageTooBig(pkg) {
  if (pkg == null) return false;
  try {
    return JSON.stringify(pkg).length > PACKAGE_IMPORT_MAX_CHARS;
  } catch {
    return false;
  }
}

function parseLimit(value) {
  if (value == null || value === '') return 20;
  const n = Number(value);
  if (!Number.isFinite(n)) return 20;
  return Math.min(50, Math.max(1, Math.trunc(n)));
}

// v1.5.1：habits（接受习惯）与 store 的画像分类一致，随其它分类一起计数/过滤/截断。
const PROFILE_CATEGORIES = ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits', 'history'];
const HABITS_LIMIT = 20;

// 使用信号（v1.5.1）：缺失/异常时给全 0 兜底，read_profile 永远返回完整形状。
function emptyUsageStats() {
  return { lessons: 0, depths: { L1: 0, L2: 0, L3: 0, L4: 0 }, branches: 0, restates: 0, quickNotes: 0, termNotes: 0, highlights: 0, workbenches: 0 };
}

async function readUsageStats(store) {
  try {
    if (store && typeof store.computeUsageStats === 'function') {
      const raw = await store.computeUsageStats();
      if (raw && typeof raw === 'object') {
        const base = emptyUsageStats();
        const depths = raw.depths && typeof raw.depths === 'object' ? raw.depths : {};
        return { ...base, ...raw, depths: { ...base.depths, ...depths } };
      }
    }
  } catch {
    // 统计失败不能拖垮画像读取；兜底全 0。
  }
  return emptyUsageStats();
}

async function buildProfileReadPayload(store, args = {}) {
  const state = typeof store.buildState === 'function' ? await store.buildState() : null;
  const profile = state?.profile || (await store.readProfile());
  const stats = state?.profileStats || null;

  const limit = parseLimit(args.limit);
  const topic = typeof args.topic === 'string' ? normalizeText(args.topic).toLowerCase() : '';

  const counts = {};
  const archiveCounts = {};
  const truncated = {};
  const lists = {};

  const statCounts = stats?.counts || null;
  const usageStats = await readUsageStats(store);
  for (const cat of PROFILE_CATEGORIES) {
    const full = Array.isArray(profile?.[cat]) ? profile[cat] : [];
    // habits 最多 20 条（store 已截断；stale/导入数据也在这里兜底）。
    const catLimit = cat === 'habits' ? Math.min(limit, HABITS_LIMIT) : limit;
    // 优先用 store.profileStats.counts（与 archiveCounts 同一来源），缺失时按数组长度兜底。
    const statCount = statCounts && Number.isFinite(Number(statCounts[cat])) ? Number(statCounts[cat]) : null;
    counts[cat] = statCount == null ? full.length : statCount;
    archiveCounts[cat] = Number(stats?.archiveCounts?.[cat] || 0);
    const filtered = topic
      ? full.filter((item) => normalizeText(JSON.stringify(item)).toLowerCase().includes(topic))
      : full;
    truncated[cat] = filtered.length > catLimit;
    lists[cat] = filtered.slice(0, catLimit);
  }

  return {
    defaultDepth: profile?.defaultDepth ?? '',
    defaultStepMode: profile?.defaultStepMode ?? '',
    counts,
    archiveCounts,
    skills: lists.skills,
    projects: lists.projects,
    sources: lists.sources,
    mastered: lists.mastered,
    weaknesses: lists.weaknesses,
    habits: lists.habits,
    history: lists.history,
    truncated,
    usageStats,
    archiveFile: store.archivePath || null,
  };
}

// CONTRACT §3.1：'…基础文案…' + warnings.join('；')；无 warning 时保持基础文案不变。
function appendWarnings(base, warnings) {
  const list = Array.isArray(warnings) ? warnings.filter((w) => w != null && String(w).trim()) : [];
  return base + list.join('；');
}

// v1.5.2 B3：pendingStart 按 session 存在 Map 里（key = sessionId || '__default__'），10 分钟未开始自动过期。
export const PENDING_START_TTL_MS = 10 * 60 * 1000;

function pendingStartTime(value) {
  if (!value || typeof value !== 'object') return 0;
  const ts = Date.parse(value.createdAt);
  return Number.isFinite(ts) ? ts : 0;
}

function prunePendingStarts(pendingStarts, nowMs = Date.now()) {
  if (!(pendingStarts instanceof Map)) return;
  for (const [key, value] of pendingStarts) {
    const ts = pendingStartTime(value);
    if (!ts || nowMs - ts > PENDING_START_TTL_MS) pendingStarts.delete(key);
  }
}

/**
 * 导出 11 个工具定义，便于单测直接调用 execute；apply() 会用同一个工厂注册。
 */
export function buildTools({ store, broadcastUpdate = () => {}, onSession = () => {}, onSessionLesson = () => {}, pendingStarts = null } = {}) {
  if (!store) throw new Error('buildTools requires store');
  const noteSession = (exec) => {
    const sid = sessionIdOf(exec);
    if (sid) onSession(sid);
    return sid;
  };
  // 工具定义校验器：真正注册由 apply() 里的 ctx.tools.register 完成。
  const register = (def) => {
    if (!def || typeof def.name !== 'string' || !def.output) throw new Error('invalid tool definition');
    return def;
  };

  return [
    register({
      name: 'custom_learning_render',
      description: '把课程或分支精讲推送到右侧「定制化学习」阅读器。主课必传 pitch（零术语客户推介页）+ overview + sections；分支必传 parentLessonId、branchAnchorQuote；规则见 skill。',
      parameters: {
        type: 'object',
        properties: {
          lessonId: str, parentLessonId: str, branchAnchorQuote: str, branchAnchorSection: str,
          title: str, projectType: str, frameworkId: str,
          depth: { type: 'string', enum: ['L1', 'L2', 'L3', 'L4'] },
          circledPromptSummary: str,
          budget: { type: 'string', enum: ['lean', 'standard', 'deep'], description: '内容预算，默认 standard' },
          pitch: PITCH,
          overview: OVERVIEW,
          sections: arr(SECTION),
          principlesTable: arr(PRINCIPLE_ITEM),
          decisions: arr(DECISION_ITEM),
          glossary: arr(GLOSSARY_ITEM),
        },
        required: ['title'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        const result = await store.saveLesson(args || {});
        const lesson = result?.lesson || result;
        const warnings = Array.isArray(result?.warnings) ? result.warnings : [];
        if (sid) onSessionLesson(sid, lesson.lessonId);
        broadcastUpdate(lesson.lessonId, {
          sessionId: sid,
          notify: {
            kind: 'lesson',
            lessonId: lesson.lessonId,
            title: lesson.title || args?.title || '',
            branch: !!lesson.parentLessonId,
          },
        });
        if (pendingStarts && !lesson.parentLessonId) {
          prunePendingStarts(pendingStarts);
          pendingStarts.delete(sid || '__default__');
        }
        const base = lesson.parentLessonId
          ? `已在右侧「定制化学习」打开分支精讲：《${lesson.title}》（lessonId: ${lesson.lessonId}，父课程: ${lesson.parentLessonId}）。`
          : `已在右侧「定制化学习」打开课程：《${lesson.title}》（lessonId: ${lesson.lessonId}，默认逐块精读）。若面板未展开，请点右侧栏「+」→「定制化学习」。`;
        return { ok: true, text: warnings.length ? `${base}\n提示：${warnings.join('；')}` : base };
      },
    }),
    register({
      name: 'custom_learning_quick_note',
      description: '在当前课程页面原地贴一条 1~3 句的直白「⚡ 一句话秒懂」批注，不打断阅读主线。',
      parameters: {
        type: 'object',
        properties: { lessonId: str, sectionId: str, sectionTitle: str, quote: str, answer: str },
        required: ['lessonId', 'sectionId', 'quote', 'answer'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        const { entry } = await store.addQuickNote(args);
        broadcastUpdate(args.lessonId, { sessionId: sid });
        return { ok: true, text: `已原地贴上秒懂批注：「${entry.quote.slice(0, 24)}」` };
      },
    }),
    register({
      name: 'custom_learning_restate',
      description: '记录费曼复述诊断与「你的认知模型 vs 完整真实模型」双图对比，渲染在原模块内。',
      parameters: {
        type: 'object',
        properties: {
          lessonId: str, sectionId: str, sectionTitle: str, userRestatement: str,
          verdict: { type: 'string', enum: ['mastered', 'partial', 'needs_review'] },
          whatIsRight: arr(str), whatIsMissing: arr(str),
          userModelNodes: arr(modelNode(['correct', 'partial'], false)),
          completeModelNodes: arr(modelNode(['covered', 'missing'], true)),
          suggestedConcept: obj({ domain: str, concept: str, intuition: str }, ['domain', 'concept', 'intuition']),
        },
        required: ['lessonId', 'sectionId', 'userRestatement', 'verdict', 'whatIsRight', 'whatIsMissing', 'userModelNodes', 'completeModelNodes'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        await store.recordRestateFeedback(args);
        broadcastUpdate(args.lessonId, { sessionId: sid });
        return { ok: true, text: `已将复述诊断与双图对比渲染到「${args.sectionTitle || args.sectionId}」（判定：${args.verdict}）。` };
      },
    }),
    register({
      name: 'custom_learning_read_profile',
      description: '读取真实知识地图，返回精简 JSON（含接受习惯 habits 与自动统计 usageStats；topic 过滤、limit 截断，默认 20，1–50）。',
      parameters: { type: 'object', properties: { topic: str, limit: { type: 'number' } } },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        noteSession(exec);
        const payload = await buildProfileReadPayload(store, args || {});
        return { ok: true, text: JSON.stringify(payload) };
      },
    }),
    register({
      name: 'custom_learning_update_profile',
      description: '仅在用户确认后，增量合并或整类替换更新个人知识地图；replace* 先存快照。',
      parameters: {
        type: 'object',
        properties: {
          defaultDepth: str,
          defaultStepMode: { type: 'string', enum: ['step', 'expand'] },
          addSkill: SKILL_ITEM, removeSkillDomain: str, replaceSkills: arr(SKILL_ITEM),
          addProject: PROJECT_ITEM, removeProjectName: str, replaceProjects: arr(PROJECT_ITEM),
          addSource: SOURCE_ITEM, removeSourceTitle: str, replaceSources: arr(SOURCE_ITEM),
          addMastered: MASTERED_ITEM, removeMasteredConcept: str, replaceMastered: arr(MASTERED_ITEM),
          addWeakness: str, removeWeakness: str, addHabit: str, removeHabit: str,
        },
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        await store.updateProfile(args || {});
        broadcastUpdate(null, { sessionId: sid, notify: { kind: 'profile' } });
        return { ok: true, text: `已安全更新个人知识地图：${store.profilePath}` };
      },
    }),
    register({
      name: 'custom_learning_explain_terms',
      description: '把阅读器查词的语境解释写回为可点击术语卡，一次 1–5 个词。',
      parameters: {
        type: 'object',
        properties: {
          lessonId: str,
          items: {
            type: 'array', minItems: 1, maxItems: 5,
            description: 'sectionId 或 parentId 二选一',
            items: obj({ term: str, answer: str, context: str, sectionId: str, parentId: str }, ['term', 'answer']),
          },
        },
        required: ['lessonId', 'items'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        try {
          const result = await store.upsertTermNotes(args.lessonId, args.items);
          broadcastUpdate(args.lessonId, { sessionId: sid });
          const added = Number(result?.added || 0);
          const updated = Number(result?.updated || 0);
          const warnings = Array.isArray(result?.warnings) ? result.warnings : [];
          return { ok: true, text: appendWarnings(`已保存术语卡 ${added} 张（更新 ${updated}）`, warnings) };
        } catch (err) {
          return { ok: false, text: `保存术语卡失败：${err?.message || String(err)}` };
        }
      },
    }),
    register({
      name: 'custom_learning_update_section',
      description: '把某一模块按需展开/更新并写回阅读器（只动这一块）。',
      parameters: {
        type: 'object',
        properties: { lessonId: str, section: { ...SECTION, required: ['id', 'title', 'content'] } },
        required: ['lessonId', 'section'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        try {
          const result = await store.updateSection(args.lessonId, args.section);
          broadcastUpdate(args.lessonId, {
            sessionId: sid,
            notify: {
              kind: 'section',
              lessonId: args.lessonId,
              title: (result?.lesson && result.lesson.title) || '',
            },
          });
          const sectionId = args.section?.id;
          const stored = Array.isArray(result?.lesson?.sections)
            ? result.lesson.sections.find((s) => s.id === sectionId)
            : null;
          const title = stored?.title || args.section?.title || sectionId || '';
          const warnings = Array.isArray(result?.warnings) ? result.warnings : [];
          return { ok: true, text: appendWarnings(`已更新模块「${title}」`, warnings) };
        } catch (err) {
          return { ok: false, text: `更新模块失败：${err?.message || String(err)}` };
        }
      },
    }),
    register({
      name: 'custom_learning_propose_profile',
      description: '生成「知识地图精简草稿」供用户在右侧审核（可含接受习惯 habits）；只写草稿，不改档案。',
      parameters: {
        type: 'object',
        properties: {
          summary: str,
          skills: arr(DRAFT_SKILL_ITEM), projects: arr(DRAFT_PROJECT_ITEM), sources: arr(DRAFT_SOURCE_ITEM),
          mastered: arr(DRAFT_MASTERED_ITEM), weaknesses: arr(str), habits: arr(str),
        },
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        try {
          await store.saveProfileDraft(args || {});
          broadcastUpdate(null, { sessionId: sid, notify: { kind: 'profile-draft' } });
          return { ok: true, text: '已生成画像精简草稿，请在右侧「知识地图」预览并确认。' };
        } catch (err) {
          return { ok: false, text: `生成画像草稿失败：${err?.message || String(err)}` };
        }
      },
    }),
    register({
      name: 'custom_learning_request_start',
      description: '新开主课前调用：把选模式/深度/按需展开/框架推到阅读器，用户点开始后再 render。',
      parameters: {
        type: 'object',
        properties: {
          title: str, projectType: str, hint: str,
          mode: { type: 'string', enum: ['course', 'direct', 'profile'] },
          frameworkId: str,
        },
        required: ['title'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        const title = String(args?.title || '').trim().slice(0, 120);
        if (!title) return { ok: false, text: '缺少课程标题' };
        const rawMode = typeof args?.mode === 'string' ? args.mode.trim() : '';
        const mode = ['course', 'direct', 'profile'].includes(rawMode) ? rawMode : 'course';
        const rawFrameworkId = typeof args?.frameworkId === 'string' ? args.frameworkId.trim() : '';
        const frameworkId = rawFrameworkId && rawFrameworkId.length <= 40 ? rawFrameworkId : 'project';
        if (pendingStarts) {
          prunePendingStarts(pendingStarts);
          pendingStarts.set(sid || '__default__', {
            id: 'ps-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
            title,
            projectType: String(args?.projectType || '').trim().slice(0, 80),
            hint: String(args?.hint || '').trim().slice(0, 160),
            mode,
            frameworkId,
            createdAt: new Date().toISOString(),
            sessionId: sid || '',
          });
        }
        broadcastUpdate(null, { sessionId: sid || '' });
        return { ok: true, text: '已把开课设置推到右侧「定制化学习」：等用户选模式/深度并点「开始生成」后再调用 custom_learning_render；本轮不要生成课程。' };
      },
    }),
    register({
      name: 'custom_learning_workbench',
      description: '为一课挂/更新多视图评审工作台（流程/数据/依赖/验收）；规则见 skill。',
      parameters: { type: 'object', properties: { lessonId: str, workbench: WORKBENCH }, required: ['lessonId', 'workbench'] },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = noteSession(exec);
        // v1.5.2 B4：通知跳哪个 tab 由本次输入的 views 决定（flow/data/deps → 代码辅助理解；只有 review → 项目验收）。
        const inputViews = Array.isArray(args?.workbench?.views) ? args.workbench.views : [];
        const inputKinds = inputViews.map((view) => view && view.kind);
        const targetTab = inputKinds.some((kind) => kind === 'flow' || kind === 'data' || kind === 'deps')
          ? 'code'
          : inputKinds.includes('review')
            ? 'accept'
            : 'code';
        try {
          const r = await store.saveWorkbench(args.lessonId, args.workbench || {});
          if (sid) onSessionLesson(sid, args.lessonId);
          broadcastUpdate(args.lessonId, {
            sessionId: sid,
            notify: {
              kind: 'workbench',
              lessonId: args.lessonId,
              title: (r.lesson && r.lesson.title) || (r.workbench && r.workbench.title) || '',
              targetTab,
            },
          });
          const w = r.workbench || {};
          const warnings = Array.isArray(r.warnings) ? r.warnings : [];
          return {
            ok: true,
            text: `已更新工作台：${(w.views || []).length} 个视图、${(w.objects || []).length} 个对象` + (warnings.length ? `\n提示：${warnings.join('；')}` : ''),
          };
        } catch (err) {
          return { ok: false, text: `更新工作台失败：${err?.message || String(err)}` };
        }
      },
    }),
    register({
      name: 'custom_learning_framework',
      description: '读取/新建/更新/删除学习框架（教学法模板）；规则见 skill。',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', enum: ['list', 'get', 'create', 'update', 'delete'] },
          id: str,
          framework: FRAMEWORK_INPUT,
        },
        required: ['action'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        noteSession(exec);
        const action = typeof args?.action === 'string' ? args.action.trim() : '';
        const id = typeof args?.id === 'string' ? args.id.trim() : '';
        try {
          if (action === 'list') {
            const list = await store.listFrameworks();
            return { ok: true, text: JSON.stringify(list) };
          }
          if (action === 'get') {
            if (!id) return { ok: false, text: '缺少框架 id' };
            const fw = await store.getFramework(id);
            if (!fw) return { ok: false, text: `没有这个框架：${id}` };
            return { ok: true, text: JSON.stringify(fw) };
          }
          if (action === 'create' || action === 'update') {
            const raw = args?.framework && typeof args.framework === 'object' && !Array.isArray(args.framework) ? { ...args.framework } : null;
            if (!raw) return { ok: false, text: '缺少 framework' };
            if (!(typeof raw.id === 'string' ? raw.id.trim() : '') && id) raw.id = id;
            const r = await store.saveFramework(raw);
            const fw = r?.framework || raw;
            broadcastUpdate();
            const warnings = Array.isArray(r?.warnings) && r.warnings.length ? `（提示：${r.warnings.join('；')}）` : '';
            return { ok: true, text: `已保存框架「${fw.name || ''}」（id=${fw.id || raw.id || ''}）${warnings}，开始界面可选。` };
          }
          if (action === 'delete') {
            if (!id) return { ok: false, text: '缺少框架 id' };
            const deleted = await store.deleteFramework(id);
            if (!deleted) return { ok: false, text: `没有这个框架：${id}` };
            broadcastUpdate();
            return { ok: true, text: `已删除框架：${id}` };
          }
          return { ok: false, text: `未知 action：${action || '空'}` };
        } catch (err) {
          return { ok: false, text: `框架操作失败（${action || '未知操作'}）：${err?.message || String(err)}` };
        }
      },
    }),
  ];
}

// ---- 查词直连快路径：不经过主会话、不带会话历史，只用最小 prompt 调模型的低推理档 ----

export function pickLowestReasoningEffort(info) {
  const efforts = Array.isArray(info?.reasoning?.efforts) ? info.reasoning.efforts : [];
  if (!efforts.length) return undefined;
  const rank = (e) => {
    const id = String(e?.id ?? '').trim();
    const s = `${id} ${String(e?.name ?? '')} ${String(e?.description ?? '')}`;
    if (/^(off|none|disabled|no)$/i.test(id)) return 0;
    if (/(off|none|disabled|no[\s_-]?think|关闭|不思考|minimal|最低)/i.test(s)) return 1;
    if (/(low|低)/i.test(s)) return 2;
    if (/(medium|中)/i.test(s)) return 3;
    if (/(high|高)/i.test(s)) return 4;
    if (/(max|最高|极)/i.test(s)) return 5;
    return 3;
  };
  const sorted = efforts.slice().sort((a, b) => rank(a) - rank(b));
  const id = sorted[0]?.id;
  return id == null || id === '' ? undefined : id;
}

export function buildExplainPrompt(items) {
  const lines = items.map((it, i) => `${i + 1}. 词：${it.term}\n   语境：${it.context || '（无）'}`).join('\n');
  return {
    system:
      '你是一个阅读器里的查词助手。只根据给出的语境，用 1–3 句直白中文解释“词”在语境里的意思，总长不超过 120 字；不重讲课程，不硬套类比，不用列表，不写“答：”。只输出 JSON 数组，不要 markdown 代码块或其它文字，格式：[{"term":"原词","answer":"解释"}]',
    user: `请解释下面 ${items.length} 个词：\n${lines}`,
  };
}

function cleanExplainAnswer(raw) {
  return String(raw == null ? '' : raw)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^(答[:：]|解释[:：]|意思[:：])\s*/, '')
    .replace(/^["'“”]+|["'“”]+$/g, '')
    .trim()
    .slice(0, 200);
}

export function parseExplainAnswers(raw, items) {
  let s = String(raw == null ? '' : raw).trim();
  if (!s) return null;
  s = s.replace(/^```(?:json|JSON)?\s*/, '').replace(/```\s*$/, '').trim();
  const tryParse = (candidate) => {
    try {
      const v = JSON.parse(candidate);
      if (Array.isArray(v)) return v;
      if (v && Array.isArray(v.answers)) return v.answers;
      if (v && Array.isArray(v.items)) return v.items;
      return null;
    } catch {
      return null;
    }
  };
  let arr = tryParse(s);
  if (!arr) {
    const a = s.indexOf('[');
    const b = s.lastIndexOf(']');
    if (a >= 0 && b > a) arr = tryParse(s.slice(a, b + 1));
  }
  if (arr) {
    const byTerm = new Map();
    for (const e of arr) {
      if (!e || typeof e !== 'object') continue;
      const t = normalizeTerm(e.term ?? e.word ?? '');
      const ans = cleanExplainAnswer(e.answer ?? e.explain ?? e.a ?? '');
      if (t && ans) byTerm.set(t, ans);
    }
    const out = items.map((it, i) => {
      const hit = byTerm.get(normalizeTerm(it.term));
      if (hit) return hit;
      const e = arr[i];
      if (e && typeof e === 'object' && typeof e.answer === 'string') return cleanExplainAnswer(e.answer);
      return '';
    });
    if (out.every((a) => a)) return out;
    return null;
  }
  // 单个词时允许模型直接回一段话
  if (items.length === 1) {
    const one = cleanExplainAnswer(s);
    if (one) return [one];
  }
  return null;
}

export function validateExplainBody(body) {
  const lessonId = typeof body?.lessonId === 'string' ? body.lessonId.trim() : '';
  const rawItems = Array.isArray(body?.items) ? body.items : null;
  if (!lessonId) return { ok: false, error: '缺少 lessonId' };
  if (!rawItems || rawItems.length < 1 || rawItems.length > 5) return { ok: false, error: 'items 必须是 1–5 个词' };
  const items = [];
  for (const it of rawItems) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) return { ok: false, error: 'items 项格式不正确' };
    const term = String(it.term ?? '').replace(/\s+/g, ' ').trim();
    if (!term || term.length > 40) return { ok: false, error: 'term 必须是 1–40 字' };
    const context = String(it.context ?? '').replace(/\s+/g, ' ').trim().slice(0, 160);
    const parentId = typeof it.parentId === 'string' ? it.parentId.trim() : '';
    const sectionId = typeof it.sectionId === 'string' ? it.sectionId.trim() : '';
    if (!parentId && !sectionId) return { ok: false, error: '每项需要 sectionId 或 parentId' };
    items.push(parentId ? { term, context, parentId } : { term, context, sectionId });
  }
  return { ok: true, lessonId, items };
}

/**
 * 构造 HTTP handler（可脱离 DSH 服务器单测）。apply() 会把它注册到 webServer 的
 * /api/custom-learning 前缀路由上。
 */
export function createHttpHandler({
  store,
  broadcastUpdate = () => {},
  deliverToSession = async () => ({ ok: false, error: '未检测到活跃对话会话' }),
  explainWithLlm = null,
  getFastExplainInfo = null,
  getPendingStart = () => null,
  getSessionLesson = () => null,
  dismissPendingStart = null,
  getRevision = () => 0,
  getLastSessionId = () => null,
  sseClients = new Set(),
  version = VERSION,
  platform = process.platform,
  spawnProcess = spawn,
  cwd = process.cwd(),
  homeDir = os.homedir(),
  now = () => new Date(),
} = {}) {
  if (!store) throw new Error('createHttpHandler requires store');

  async function dispatch(req, res) {
    const url = new URL(req.url, 'http://127.0.0.1');
    const route = url.pathname.replace(/^\/api\/custom-learning/, '') || '/';
    const method = String(req.method || 'GET').toUpperCase();

    const guard = checkRequestSource(req, { route });
    if (!guard.ok) return sendJson(res, guard.status, { ok: false, error: guard.error });

    if (method === 'GET' && route === '/diagnostics') {
      return sendJson(res, 200, {
        ok: true,
        plugin: name,
        version,
        revision: getRevision(),
        lastSessionId: getLastSessionId(),
        profilePath: store.profilePath,
        dataDir: store.dataDir,
        sseClients: sseClients.size,
        ...(typeof getFastExplainInfo === 'function' ? { fastExplain: getFastExplainInfo() } : {}),
      });
    }

    if (method === 'GET' && route === '/state') {
      const lessonId = url.searchParams.get('lessonId') || undefined;
      const sessionScoped = url.searchParams.has('sessionId');
      const sid = url.searchParams.get('sessionId') || '';
      const linked = sessionScoped && sid ? (getSessionLesson(sid) || null) : null;
      const preferred = lessonId || linked || undefined;
      const state = (await store.buildState(preferred)) || {};
      if (sessionScoped) {
        if (!preferred || !state.currentLesson || state.currentLesson.lessonId !== preferred) state.currentLesson = null;
      }
      if (state?.autoCompacted) broadcastUpdate();
      // v1.5.2 B3：sessionScoped 时按 sid 取该会话的 pendingStart（空 sid → null）；非 scoped 保持旧行为取最新一条。
      const ps =
        typeof getPendingStart === 'function'
          ? (sessionScoped ? (sid ? getPendingStart(sid) : null) : getPendingStart()) || null
          : null;
      const pending = ps && (!sessionScoped || (sid && ps.sessionId === sid)) ? ps : null;
      return sendJson(res, 200, { ok: true, revision: getRevision(), ...state, pendingStart: pending });
    }

    if (method === 'GET' && route === '/events') {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        connection: 'keep-alive',
      });
      res.write(`data: ${JSON.stringify({ revision: getRevision(), hello: true })}\n\n`);
      sseClients.add(res);
      const timer = setInterval(() => {
        try {
          res.write(': ping\n\n');
        } catch {
          clearInterval(timer);
          sseClients.delete(res);
        }
      }, 25000);
      if (typeof timer.unref === 'function') timer.unref();
      const cleanup = () => {
        clearInterval(timer);
        sseClients.delete(res);
      };
      req.on('close', cleanup);
      req.on('error', cleanup);
      return;
    }

    if (method === 'POST' && route === '/highlights') {
      const body = await readBody(req);
      const result = await store.saveHighlights({ lessonId: body.lessonId, highlights: body.highlights });
      return sendJson(res, 200, result);
    }

    if (method === 'POST' && route === '/profile') {
      const body = await readBody(req);
      const result = await store.updateProfile(body);
      broadcastUpdate();
      return sendJson(res, 200, result);
    }

    // ---- v1.2：版本历史 ----

    if (method === 'GET' && route === '/lessons/versions') {
      const lessonId = (url.searchParams.get('lessonId') || '').trim();
      if (!lessonId) return sendJson(res, 200, { ok: false, error: '缺少 lessonId' });
      try {
        const versions = await store.listLessonVersions(lessonId);
        return sendJson(res, 200, { ok: true, lessonId, versions: Array.isArray(versions) ? versions : [] });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/lessons/versions/restore') {
      const body = await readBody(req);
      const lessonId = typeof body?.lessonId === 'string' ? body.lessonId.trim() : '';
      const versionId = typeof body?.versionId === 'string' ? body.versionId.trim() : '';
      if (!lessonId || !versionId) return sendJson(res, 200, { ok: false, error: '缺少 lessonId 或 versionId' });
      try {
        const result = await store.restoreLessonVersion(lessonId, versionId);
        broadcastUpdate(lessonId);
        return sendJson(res, 200, { ok: true, ...result, ...(await store.buildState(lessonId)) });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    // ---- v1.2：只读文件查看 / 打开导出文件夹 ----

    if (method === 'POST' && route === '/file/read') {
      const body = await readBody(req);
      let result;
      try {
        // v1.5.2 B1：只允许读取课程/工作台登记过的文件；方法缺失/读取失败时降级为空白名单（全部拒绝）。
        let allowed = [];
        try {
          if (store && typeof store.listFileLinkUris === 'function') {
            const list = await store.listFileLinkUris();
            if (Array.isArray(list)) allowed = list.filter((item) => typeof item === 'string' && item.trim());
          }
        } catch {
          allowed = [];
        }
        result = await readFileForViewer(body?.uri, { cwd, homeDir, allowed });
      } catch (err) {
        result = { ok: false, error: 'READ_FAILED', message: err?.message || String(err) };
      }
      return sendJson(res, 200, result);
    }

    if (method === 'POST' && route === '/open-export-folder') {
      // 只打开 store 解析出的导出目录；请求体里的任何路径都不接受。
      let dir = '';
      try {
        await readBody(req);
        const resolved = store.resolveExportDir;
        if (typeof resolved === 'function') dir = String((await resolved.call(store)) || '').trim();
        else if (typeof resolved === 'string') dir = resolved.trim();
        if (!dir) return sendJson(res, 200, { ok: false, error: '无法解析导出目录' });
        await fs.mkdir(dir, { recursive: true });
        const opener = systemOpener(platform, dir);
        const child = spawnProcess(opener.command, opener.args, { stdio: 'ignore', detached: true });
        try {
          child?.on?.('error', () => {});
        } catch {
          // 某些注入的 spawn 实现可能没有 on；忽略异步错误
        }
        try {
          child?.unref?.();
        } catch {
          // ignore
        }
        return sendJson(res, 200, { ok: true, dir });
      } catch (err) {
        const detail = err?.message || String(err);
        return sendJson(res, 200, { ok: false, error: dir ? `打开导出文件夹失败：${dir}（${detail}）` : detail });
      }
    }

    // ---- v1.2：画像导出 / 导入 ----

    if (method === 'GET' && route === '/profile/export') {
      try {
        const bundle = await store.exportProfileBundle();
        return sendJson(res, 200, { ok: true, ...bundle, pluginVersion: VERSION });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/profile/import/preview') {
      const body = await readBody(req);
      try {
        const result = await store.previewProfileImport(body?.bundle);
        return sendJson(res, 200, { ok: true, ...result });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/profile/import/apply') {
      const body = await readBody(req);
      try {
        const result = await store.applyProfileImport({ bundle: body?.bundle, mode: body?.mode, hash: body?.hash });
        broadcastUpdate();
        return sendJson(res, 200, { ok: true, ...result, ...(await store.buildState()) });
      } catch (err) {
        if (isConflictError(err)) throw err;
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    // ---- v1.2：课程包导出 / 导入 ----

    if (method === 'POST' && route === '/lesson/export-package') {
      const body = await readBody(req);
      const lessonId = typeof body?.lessonId === 'string' ? body.lessonId.trim() : '';
      if (!lessonId) return sendJson(res, 200, { ok: false, error: '缺少 lessonId' });
      try {
        const result = await store.exportLessonPackage(lessonId);
        const fileName = buildPackageFileName(result?.lesson?.title, now());
        return sendJson(res, 200, { ok: true, fileName, ...result });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/lesson/import-package/preview') {
      const body = await readBody(req);
      const pkg = body?.package;
      if (packageTooBig(pkg)) return sendJson(res, 200, { ok: false, error: PACKAGE_TOO_BIG_MESSAGE });
      try {
        const result = await store.previewLessonPackageImport(pkg);
        const summary = result?.summary && typeof result.summary === 'object' ? result.summary : result || {};
        return sendJson(res, 200, { ok: true, ...summary });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/lesson/import-package/apply') {
      const body = await readBody(req);
      const pkg = body?.package;
      if (packageTooBig(pkg)) return sendJson(res, 200, { ok: false, error: PACKAGE_TOO_BIG_MESSAGE });
      try {
        const result = await store.applyLessonPackageImport({ package: pkg, mode: body?.mode });
        const lessonId = result?.lessonId;
        broadcastUpdate(lessonId);
        return sendJson(res, 200, { ok: true, ...result, ...(await store.buildState(lessonId)) });
      } catch (err) {
        if (isConflictError(err)) throw err;
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/export') {
      const body = await readBody(req);
      const result = await store.exportNote(body.lessonId);
      return sendJson(res, 200, result);
    }

    if (method === 'POST' && route === '/delete-lesson') {
      const body = await readBody(req);
      const result = await store.deleteLesson(body.lessonId);
      const trashId = result?.trashId ?? null;
      const state = await store.buildState();
      broadcastUpdate();
      return sendJson(res, 200, { ok: true, trashId, ...state });
    }

    if (method === 'POST' && route === '/restore-lesson') {
      const body = await readBody(req);
      await store.restoreLesson(body.trashId);
      const state = await store.buildState();
      broadcastUpdate();
      return sendJson(res, 200, { ok: true, ...state });
    }

    if (method === 'POST' && route === '/profile/compact') {
      const body = await readBody(req);
      if (body.mode === 'apply') {
        const result = await store.compactProfile({ mode: 'apply', hash: body.hash, reason: 'manual' });
        broadcastUpdate();
        return sendJson(res, 200, { ok: true, ...result });
      }
      const result = await store.compactProfile({ mode: 'preview', reason: 'manual' });
      return sendJson(res, 200, { ok: true, ...result });
    }

    if (method === 'POST' && route === '/profile/restore-snapshot') {
      const body = await readBody(req);
      const result = await store.restoreSnapshot(body.snapshot);
      const state = await store.buildState();
      broadcastUpdate();
      return sendJson(res, 200, { ok: true, ...result, ...state });
    }

    if (method === 'POST' && route === '/profile/draft/apply') {
      await store.applyProfileDraft();
      const state = await store.buildState();
      broadcastUpdate();
      return sendJson(res, 200, { ok: true, ...state });
    }

    if (method === 'POST' && route === '/profile/draft/discard') {
      await store.discardProfileDraft();
      const state = await store.buildState();
      broadcastUpdate();
      return sendJson(res, 200, { ok: true, ...state });
    }

    if (method === 'POST' && route === '/settings') {
      const body = await readBody(req);
      const settings = await store.updateSettings(body || {});
      broadcastUpdate();
      return sendJson(res, 200, { ok: true, settings });
    }

    // ---- v1.5：学习框架（教学法模板）新建/更新/删除 ----

    if (method === 'GET' && route === '/frameworks') {
      // 只读：/state 的 frameworks 是摘要（无 guide/stages），框架管理 UI 复制/编辑时按 id 取完整框架。
      const id = (url.searchParams.get('id') || '').trim();
      if (!id) return sendJson(res, 200, { ok: false, error: '缺少框架 id' });
      try {
        const framework = await store.getFramework(id);
        if (!framework) return sendJson(res, 200, { ok: false, error: `没有这个框架：${id}` });
        return sendJson(res, 200, { ok: true, framework });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/frameworks') {
      const body = await readBody(req);
      try {
        const r = await store.saveFramework(body?.framework);
        broadcastUpdate();
        return sendJson(res, 200, { ok: true, framework: r.framework, warnings: r.warnings || [] });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/frameworks/delete') {
      const body = await readBody(req);
      try {
        const deleted = await store.deleteFramework(body?.id);
        if (deleted) broadcastUpdate();
        return sendJson(res, 200, { ok: true, deleted: !!deleted });
      } catch (err) {
        return sendJson(res, 200, { ok: false, error: err?.message || String(err) });
      }
    }

    if (method === 'POST' && route === '/explain') {
      // 查词快路径：插件服务端直接调模型（不带会话历史、低推理档），成功即写卡；失败返回 fallback 让客户端走原对话路径。
      const started = Date.now();
      const body = await readBody(req);
      const valid = validateExplainBody(body);
      if (!valid.ok) return sendJson(res, 200, { ok: false, fallback: true, error: valid.error });
      if (typeof explainWithLlm !== 'function') {
        return sendJson(res, 200, { ok: false, fallback: true, error: '快路径未启用' });
      }
      let result;
      try {
        result = await explainWithLlm(valid.items);
      } catch (err) {
        result = { ok: false, fallback: true, error: err?.message || String(err) };
      }
      if (!result || result.ok !== true || !Array.isArray(result.answers) || result.answers.length !== valid.items.length) {
        return sendJson(res, 200, { ok: false, fallback: true, error: result?.error || '快路径无结果' });
      }
      const noteItems = valid.items.map((it, i) => ({
        term: it.term,
        answer: String(result.answers[i] ?? ''),
        context: it.context,
        ...(it.parentId ? { parentId: it.parentId } : { sectionId: it.sectionId }),
      }));
      if (noteItems.some((n) => !cleanExplainAnswer(n.answer))) {
        return sendJson(res, 200, { ok: false, fallback: true, error: '快路径返回空答案' });
      }
      const saved = await store.upsertTermNotes(valid.lessonId, noteItems);
      const changed = Number(saved?.added || 0) + Number(saved?.updated || 0);
      if (!changed) {
        const warnings = Array.isArray(saved?.warnings) ? saved.warnings : [];
        return sendJson(res, 200, { ok: false, fallback: true, error: warnings.join('；') || '术语卡未保存' });
      }
      broadcastUpdate(valid.lessonId);
      return sendJson(res, 200, {
        ok: true,
        added: saved.added,
        updated: saved.updated,
        skipped: saved.skipped || 0,
        warnings: saved.warnings || [],
        answers: noteItems.map((n) => cleanExplainAnswer(n.answer)),
        ms: Date.now() - started,
      });
    }

    if (method === 'POST' && route === '/start-dismiss') {
      const body = await readBody(req);
      const dismissed = typeof dismissPendingStart === 'function' ? !!dismissPendingStart(body && body.id) : false;
      if (dismissed) broadcastUpdate();
      return sendJson(res, 200, { ok: true, dismissed });
    }

    if (method === 'POST' && route === '/send-message') {
      const body = await readBody(req);
      const result = await deliverToSession(body.sessionId, body.text);
      return sendJson(res, 200, result);
    }

    return sendJson(res, 404, { ok: false, error: `unknown route: ${method} ${route}` });
  }

  return async function handler(req, res) {
    try {
      return await dispatch(req, res);
    } catch (err) {
      if (err && (err.statusCode === 413 || err.code === 'PAYLOAD_TOO_LARGE')) {
        return sendJson(res, 413, { ok: false, error: 'PAYLOAD_TOO_LARGE', message: '请求体超过 3 MB 上限' });
      }
      if (isConflictError(err)) {
        return sendJson(res, 409, { ok: false, error: 'CONFLICT', message: CONFLICT_MESSAGE });
      }
      return sendJson(res, 500, { ok: false, error: err?.message || String(err) });
    }
  };
}

export function apply(root, config = {}) {
  const store = createStore({
    dataDir: config?.dataDir,
    profilePath: config?.profilePath,
    notesDir: config?.notesDir,
  });

  let revision = 0;
  let lastSessionId = null;
  const pendingStarts = new Map();
  const sessionLessons = new Map();
  // v1.5.2 B5：会话绑定轻持久化到 <dataDir>/session-links.json（{sessionId: lessonId}）。坏文件/失败忽略。
  const sessionLinksPath = store.dataDir ? path.join(store.dataDir, 'session-links.json') : null;
  if (sessionLinksPath) {
    try {
      const parsed = JSON.parse(readFileSync(sessionLinksPath, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const [sid, lid] of Object.entries(parsed)) {
          if (typeof sid === 'string' && sid && typeof lid === 'string' && lid) sessionLessons.set(sid, lid);
        }
      }
    } catch {
      // 首次运行/坏 JSON/无权限：按空 Map 启动，不影响内存内绑定。
    }
  }
  function persistSessionLinks() {
    if (!sessionLinksPath) return;
    try {
      const data = JSON.stringify(Object.fromEntries(sessionLessons), null, 2);
      mkdirSync(path.dirname(sessionLinksPath), { recursive: true });
      const tmp = `${sessionLinksPath}.tmp-${process.pid}`;
      try {
        writeFileSync(tmp, data, 'utf8');
        renameSync(tmp, sessionLinksPath);
      } catch {
        try { unlinkSync(tmp); } catch {}
        writeFileSync(sessionLinksPath, data, 'utf8');
      }
    } catch {
      // 落盘失败只影响重启后的恢复，当前进程内的绑定继续有效。
    }
  }
  const sseClients = new Set();

  function broadcastUpdate(lessonId = null, meta = null) {
    revision += 1;
    const payload = `data: ${JSON.stringify({ revision, lessonId, at: Date.now(), ...(meta && typeof meta === 'object' ? meta : {}) })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  async function deliverToSession(sessionId, text) {
    const sid = sessionId || lastSessionId;
    if (!text || !String(text).trim()) return { ok: false, error: '消息内容为空' };
    const content = [{ type: 'text', text: String(text) }];

    if (sid) {
      try {
        const agent = root.get?.('agents')?.get?.(sid);
        if (typeof agent?.followup === 'function') {
          agent.followup({
            id: randomUUID(),
            role: 'user',
            content,
            source: { kind: 'plugin:' + name },
          });
          return { ok: true, mode: 'followup', sessionId: sid };
        }
      } catch {
        // fall through to sessionController
      }

      try {
        const controller = root.get?.('sessionController');
        if (typeof controller?.prompt === 'function') {
          await controller.prompt(
            { requestId: randomUUID(), sessionId: sid, mode: 'queue', content },
            new AbortController().signal
          );
          return { ok: true, mode: 'prompt', sessionId: sid };
        }
      } catch (err) {
        return { ok: false, error: '自动发送到对话失败：' + (err?.message || String(err)) };
      }
    }

    return { ok: false, error: '未检测到活跃对话会话（请先在左侧发一句消息或手动粘贴发送）' };
  }

  // 查词直连：用 DSH 的 llm 服务调当前模型的最低推理档，只带“词 + 语境”的极短 prompt，不经过主会话、不写入历史。
  const explainEffortCache = new Map();

  function resolveModelSelection() {
    try {
      const svc = root.get?.('agentDefaultModel');
      if (!svc || typeof svc.currentSelection !== 'function') return null;
      const sel = svc.currentSelection();
      if (!sel || typeof sel.provider !== 'string' || typeof sel.model !== 'string') return null;
      if (!sel.provider || !sel.model) return null;
      return sel;
    } catch {
      return null;
    }
  }

  async function explainFast(items) {
    try {
      const llm = root.get?.('llm');
      if (!llm || typeof llm.stream !== 'function') return { ok: false, error: 'llm 服务不可用（请重启 DSH 后重试）' };
      const sel = resolveModelSelection();
      if (!sel) return { ok: false, error: '没有可用的默认模型选择' };
      let effort = explainEffortCache.get(sel.provider + '|' + sel.model);
      if (effort === undefined) {
        effort = null;
        try {
          const info = await llm.resolveModelInfo(sel.provider, sel.model);
          effort = pickLowestReasoningEffort(info) || null;
        } catch {
          effort = null;
        }
        explainEffortCache.set(sel.provider + '|' + sel.model, effort);
      }
      const { system, user } = buildExplainPrompt(items);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      if (typeof timer.unref === 'function') timer.unref();
      let streamed = '';
      let ended = '';
      let finished = null;
      try {
        const options = {
          provider: sel.provider,
          model: sel.model,
          system,
          messages: [{ role: 'user', content: [{ type: 'text', text: user }] }],
          maxTokens: 420,
          temperature: 0.2,
          signal: controller.signal,
          purpose: 'custom-learning-explain',
        };
        if (effort) options.reasoningEffort = effort;
        for await (const chunk of llm.stream(options)) {
          if (!chunk) continue;
          if (chunk.type === 'text-delta') streamed += String(chunk.text || '');
          else if (chunk.type === 'block-end' && chunk.block && chunk.block.type === 'text') ended += String(chunk.block.text || '');
          else if (chunk.type === 'finish') finished = chunk.reason || null;
        }
      } catch (err) {
        return { ok: false, error: err?.name === 'AbortError' ? '查词超时' : (err?.message || String(err)) };
      } finally {
        clearTimeout(timer);
      }
      if (finished && finished.kind && finished.kind !== 'stop' && finished.kind !== 'max-tokens') {
        return { ok: false, error: '模型未正常结束：' + finished.kind };
      }
      const raw = (streamed && streamed.trim()) ? streamed : ended;
      const answers = parseExplainAnswers(raw, items);
      if (!answers) return { ok: false, error: '无法解析模型输出' };
      return { ok: true, answers };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  function fastExplainInfo() {
    try {
      const llm = root.get?.('llm');
      const sel = resolveModelSelection();
      return {
        available: !!(llm && typeof llm.stream === 'function' && sel),
        provider: sel?.provider || null,
        model: sel?.model || null,
        effort: sel ? (explainEffortCache.get(sel.provider + '|' + sel.model) ?? null) : null,
      };
    } catch {
      return { available: false };
    }
  }

  // 1) Register AI Tools
  root.inject(['tools'], (ctx) => {
    const register = (def) => ctx.effect(() => ctx.tools.register(def), `dsh-custom-learning: ${def.name}`);
    for (const def of buildTools({
      store,
      broadcastUpdate,
      onSession: (sid) => { lastSessionId = sid; },
      onSessionLesson: (sid, lid) => {
        if (!sid || !lid) return;
        sessionLessons.set(sid, lid);
        persistSessionLinks();
      },
      pendingStarts,
    })) {
      register(def);
    }
  });

  // 2) Register Built-in Skill
  root.inject(['skills'], (ctx) => {
    try {
      ctx.effect(() =>
        ctx.skills.register({
          name: 'custom-learning',
          description: '通用多领域 AI 项目拆解与定制化教学：先当 30 秒客户看懂，再逐块精读、分步图解、轻重划词追问、学习树地图与费曼复述双图检验。',
          whenToUse: '用户提到「定制化学习」、拆解当前项目、讲清原理、底层逻辑、知识地图、多途径建档、工作台、代码辅助理解、项目验收、评审视角、实现对不对、结果对过程对不对，或收到来自右侧划词阅读器的秒懂/开分支/复述/展开模块/术语点查/画像精简消息时使用；也用于画像直答（只参考画像直接回答）、整理知识地图、学习框架/框架管理，以及概念/书/课堂/论文等非项目学习对象、接受习惯（habits）总结时使用。',
          content: SKILL_BODY,
          source: 'runtime',
          resourceBase: { kind: 'opaque', description: 'dsh-custom-learning 插件内置' },
        }),
        'dsh-custom-learning: custom-learning skill'
      );
    } catch {
      // Optional skill registry failure must not break host plugin
    }
  });

  // 3) Register HTTP + SSE API for the Right-Sidebar Client
  root.inject(['webServer'], (ctx) => {
    const server = ctx.webServer || (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined);
    if (!server || typeof server.register !== 'function') return;

    const handler = createHttpHandler({
      store,
      broadcastUpdate,
      deliverToSession,
      explainWithLlm: explainFast,
      getFastExplainInfo: fastExplainInfo,
      getPendingStart: (sid) => {
        prunePendingStarts(pendingStarts);
        if (sid) return pendingStarts.get(sid) || null;
        // 无 sid 的旧行为：取最新一条（按 createdAt）。
        let latest = null;
        for (const value of pendingStarts.values()) {
          if (!latest || Date.parse(value.createdAt) > Date.parse(latest.createdAt)) latest = value;
        }
        return latest;
      },
      getSessionLesson: (sid) => sessionLessons.get(sid) || null,
      dismissPendingStart: (id) => {
        prunePendingStarts(pendingStarts);
        for (const [key, value] of pendingStarts) {
          if (value && (!id || value.id === id)) {
            pendingStarts.delete(key);
            return true;
          }
        }
        return false;
      },
      getRevision: () => revision,
      getLastSessionId: () => lastSessionId,
      sseClients,
    });

    ctx.effect(() => {
      const disposeRoute = server.register({
        kind: 'prefix',
        path: '/api/custom-learning',
        handler: (req, res) => {
          Promise.resolve(handler(req, res)).catch((err) => {
            try {
              sendJson(res, 500, { ok: false, error: err?.message || String(err) });
            } catch {
              // ignore already closed socket
            }
          });
        },
      });
      return () => {
        for (const res of sseClients) {
          try {
            res.end();
          } catch {
            // ignore
          }
        }
        sseClients.clear();
        if (typeof disposeRoute === 'function') disposeRoute();
      };
    }, 'dsh-custom-learning: /api/custom-learning');
  });
}
