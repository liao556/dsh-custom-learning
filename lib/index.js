import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore, normalizeText, normalizeTerm } from './store.js';

export const name = 'dsh-custom-learning';
export const VERSION = '1.5.5';
export const CONFLICT_MESSAGE = '画像内容已变化，请重新预览';

export const SKILL_BODY = [
  '# 定制化学习（Custom Learning · DeepSeek Harness 版）',
  '',
  '把零基础读者先当“客户”看懂价值，再当“学生”每次吸收一小块；结合真实知识地图、平实人话（禁用复合自嗨类比）、分步图解、轻重划词追问、学习树与费曼复述检验。',
  '',
  '## 七条核心铁律',
  '',
  '1. **先实测，不盲讲**：涉及具体项目代码、文档或对话产物时，先核对真实材料再讲，不凭空臆测；再按「画像读取」调用 custom_learning_read_profile。',
  '2. **先当客户，再当学生**：面向新手或工具/项目课，默认先写简短的 pitch（零文件名、零术语、零类比；可用“以前槽点 → 它能帮你干什么 → 直观好处”，好处 1–4 个真的，凑不出就少写，别换皮凑数；概念/书/课堂也可用反常识问题或场景切入；painPoint 与 highlights 选填）。L3/L4 或用户已熟该领域时可精简或跳过 pitch。',
  '3. **禁用“内行自嗨式复合类比”**：以读者一听就懂为准，绝不在一个比喻里强行堆砌多个零件一一对应技术架构。直白人话能说透就直接说；优先借用户画像里真正会的东西搭桥；确实抽象再用一句日常话或小例子点透，长短合适就好，别硬凑字数。',
  '4. **控制单块信息量**：每个 section.content 一般 80–160 字（短卡片好读）；内容多可略长或分点，别为凑字数注水或硬删。短句分段，默认「逐块精读」一次看 1 张卡。',
  '5. **一次只长出一块**：overview 与核心模块按需配 visualSteps（2–5 步，够用就好；不需要图解时可不配，别硬加），必填 id、nodeLabel、caption，有需要再补 nodeDetail / connectorLabel。',
  '6. **一轻一重两种追问 + 复述闭环**：',
  '   - 小词卡壳（【划词秒懂·轻追问】）：不跳页，用简短的直白人话解释（一般 1–3 句，够清楚就停），调用 custom_learning_quick_note 原地贴批注。',
  '   - 大疑惑（【划词开分支·重追问】）：跳过 pitch，只把圈出的点拆透（短句，适合图解时配 visualSteps），调用 custom_learning_render 传入 parentLessonId 与 branchAnchorQuote 长出学习树分支。',
  '   - 复述检验（【费曼复述检验】）：诊断用户复述，调用 custom_learning_restate 给出说对了什么、漏了哪块；有明显多环节或结构漏项时再传 userModelNodes / completeModelNodes 画双图对比，简单概念直接精准反馈即可。',
  '7. **画像先审后存**：收到自述、B 站视频或课件/项目路径（【多途径画像总结】）时，先总结成增量草稿请用户审核，用户明确确认后才调用 custom_learning_update_profile 写入！',
  '',
  '## 模块展开',
  '收到 `【展开模块】`：只调用 custom_learning_update_section 写回这一块（一般 80–160 字，内容多可略长或分点，按需配 visualSteps / keyPoints），不要动其它模块，不要在聊天里复述正文。',
  '',
  '## 术语点查',
  '收到 `【术语点查】`：结合每条语境，用简明直白的中文解释（一般 1–3 句，复杂词可略展开；词≤40字、答案≤400字、语境≤160字）；一次调用 custom_learning_explain_terms 写回（sectionId/parentId 原样带回）；不重讲课程、不重读画像、不生成额外子词、聊天里不复述答案。',
  '',
  '## 画像精简',
  '客户端点「让 AI 精简草稿」默认走独立后台通道，不占当前对话上下文。如在对话中收到 `【画像精简】`：读画像（可带 topic）→ 只调用 custom_learning_propose_profile 出草稿（合并同类项、压缩表述、不删事实、不改来源、缺省分类=不动；有证据的 habits 增量每条≤40字、不确定不写）；不要直接调用 custom_learning_update_profile，等用户在右侧「知识地图」确认。',
  '',
  '## 画像推断',
  '收到 `【画像推断】` 时：',
  '- 只有用户**本人组织语言**发出的内容（提问、解释、复述、纠正 AI、操作/反馈）才算能力证据；粘贴/转发的文档、代码、课件、别人的话只能标 `basis:"pasted"`，不算能力证据；AI 输出、工具结果、日志不入证据。',
  '- 问过≠不会、没问过≠会；标「掌握/熟练」需至少 1 条本人能力证据或用户确认；自述标待确认；每条给 `confidence`（low/medium/high）、`evidence`（本人原话≤60字）、`basis`（self/pasted/ai），只做增量。',
  '- 可带 `habits`（string[]，≤40 字、具体可执行偏好，有证据或反复出现才写，不确定不写），审核后才生效；只调用 `custom_learning_propose_profile` 出草稿，不调用 `custom_learning_update_profile`。',
  '',
  '## 预算',
  'render 的 budget 默认 standard；块数上限（只警告不裁剪）：lean——sections≤4、storySteps≤2、不带三张附加表；standard——sections≤6、storySteps≤3、glossary≤5（principlesTable 与 decisions 按需选，不必都写也不必互斥）；deep——sections≤10、glossary≤10。默认生成完整 content；只有用户要求“按需展开/省 token 版”时才只给 sections 的 id、title、summary（≤60 字、不写 content，用户点「展开这块」后再用 custom_learning_update_section 补正文）；title 尽量短（十几字以内，以说清为准）。分支默认 ≤5 块、不带附加表。',
  '',
  '## 开课模式',
  '三种模式：',
  '- `【画像直答】`：先调一次 custom_learning_read_profile（可传 topic/limit）→ **直接在对话里回答/讲解**，按 habits、defaultDepth、defaultStepMode 与薄弱点组织（冲突以当次要求为准）；**禁止**调用 render / workbench / propose_profile / update_profile / quick_note 等写插件数据的工具，不生成课程/工作台/草稿、不让用户去右侧看；信息不足先问一句。',
  '- `【整理知识地图】`：先 read_profile → 只调 custom_learning_propose_profile 出草稿（有证据才写，标 confidence/evidence/basis），停下等右侧「知识地图」审核；不 render、不 update_profile、不开课。',
  '- 用户明确说“只参考画像/直接回答/别用插件/别做成课程”→ 不调 request_start，按画像直答回答。其余开课走「开课深度」。',
  '',
  '## 学习对象',
  '支持项目/代码、概念、课堂/教材、书/章节、论文、技能等。下面是常见起手式，不是必须依次，可合并、跳过、重排：',
  '- 概念：钩子 → 一句话直觉 → 为什么需要 → 机制/例子（抽象时再用类比） → 反例/误区 → 按需自测；',
  '- 书：地图 → 主线 → 按书型拆论点/脉络/洞见 → 关键概念 → 按需行动或延伸；',
  '- 课堂：大纲定位 → 逐节要点 → 案例/例题与易错 → 按需复习自测；',
  '- 项目：现状/方案/注意点（按需用工作台）。',
  '文案少用“项目”，称“内容/主题”；projectType 写成“概念 · XXX”“书籍 · 《XXX》”“课堂 · XXX”（项目写项目类型）。',
  '',
  '## 学习框架',
  '带 `framework=<id>` 时：先调用 `custom_learning_framework`（action=get, id）读 guide 与 stages，把它当默认起手式而非硬模具（素材有更顺的骨架可合并、跳过、重排，开头一句说明即可；别为凑 stage 造空节）；defaultDepth 作未指定深度时的默认。没有 framework → 按默认 project 规则。',
  '用户说“帮我建/改一个…框架/模板/教学法”：用 `custom_learning_framework` create/update 写入（id 英文小写，guide 写具体可执行、不必卡字数，stages≤8），完成后告诉用户可在开始界面选，**不要立刻开课**；改内置须用新 id 复制（内置不能覆盖）；删除只删用户框架。',
  '',
  '## 开课深度',
  '大项目、整本书或范围较大的新主课且用户未指定深度时：先调用 custom_learning_request_start（title、projectType、hint≤100字、mode=\'course\'、frameworkId 按对象猜：书→book、概念→concept、课堂→classroom、项目/代码→project，拿不准 project），聊天里只说一句“请在右侧「定制化学习」选择讲解深度后点「开始生成」”，停下等用户点开始。',
  '若用户明确说“直接讲 / 用 Lx 讲”、或只是轻量单点概念且画像已有默认深度，可直接调用 custom_learning_render。收到 `【开始课程】` 时按消息里的 depth 与“按需展开版”要求直接 render，不要再调 request_start。分支、模块展开、查词、复述不走 request_start。若用户说“先给画像审核，随后再讲”，只出草稿等审核。',
  '',
  '## 工作台',
  '「代码辅助理解」与「项目验收」是两个独立模块（右侧两标签）；验收与补测试可选，【生成代码辅助理解】不动 review，补测试只在要求时做。',
  '触发词：「用工作台 / 代码辅助理解 / 项目验收 / 评审视角 / 实现对不对 / 结果对过程对不对」或收到 `【生成代码辅助理解】` / `【生成项目验收】` / `【项目验收·补测试】`（旧 `【生成工作台】`、`【工作台·补测试】` 兼容）；默认不自动生成。',
  '源码核对（开发者窗口判断）：本窗口刚写/改且上下文有细节 → 直接用上下文，只对记不清/改动点定点核对；否则才读关键文件/接口/测试。未知量级写「待确认」。所有视图共用 objects（kind: ui/api/service/function/file/table/store/external，files 带真实路径）。',
  '无源码时走「机制参考（非源码还原）」：`workbench.basis=\'reference\'` 并在 title/question 明示；objects 不填 files、不编路径/接口/调用；未知写「待确认」；只引用真实来源；验收只按资料给 verdict（证据不足 unverified），testIdea 写人工确认方法，不谎称跑过测试。完全没材料 → 先向用户要。有可读源码时 `basis=\'code\'`（默认）。',
  '结构：流程 / 数据 / 依赖 是「代码辅助理解」的三个常用视角（kind: flow/data/deps），按代码真正复杂的地方选 1–3 个最有价值的视角画，不必硬凑满三个；验收（kind: review）独立在「项目验收」。同视角可多视图（title 写清对象/版本），总 views≤6：',
  '- flow：有序 steps，label 短动词短语，detail 1–2 句人话，坑放 risk（可带 reads/writes）。',
  '- data：entities 优先表/数组/缓冲区级；op 尽量写 where+scope+scale（不知道写「待确认」，别硬编）与 risk。',
  '- deps：nodes+edges（calls/reads/writes/depends/affects），只留真正影响关系。',
  '- review：rows 写 requirement/result/process/verdict/testIdea——**结果对但过程不对必须标 risk 并写 testIdea**，没证据标 unverified，ok 需结果与过程都有依据。',
  '调 `custom_learning_workbench` 按 id 合并（上限：objects≤30、views≤6、steps≤24、entities≤16、edges≤60、rows≤20）。',
  '消息：`【生成代码辅助理解】` 只更新 flow/data/deps；`【生成项目验收】` 只更新 review；`【项目验收·补测试】` 转成测试/验证要求（有环境就跑，无环境给人工步骤）再更新对应行；旧 `【生成工作台】` 同时更新两模块。',
  '',
  '## 画像读取',
  '主课开始时读一次即可；分支、查词、复述、展开都不重复读。支持 topic 过滤与 limit（默认 20，1–50），返回含 habits 与 usageStats。',
  '',
  '## 接受习惯',
  '`read_profile` 返回的 `habits` 是用户认可的接受习惯——讲解、分支、复述反馈、画像直答都要照它调整表达（冲突以 defaultDepth/defaultStepMode 或当次要求为准）；`usageStats` 只作参考。',
  '',
  '## 聊天框回复原则',
  '调用 custom_learning_render 后简短引导（一般 2–4 句，够了就停），别把整篇课程在聊天框里刷两遍。提醒右侧未开可点「+」→「定制化学习」。',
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
}, ['whatItDoes']);
const OVERVIEW = obj({
  oneLiner: str, visualSteps: arr(VSTEP), storySteps: arr(str), firstPrinciples: arr(str),
}, ['oneLiner']);
const PRINCIPLE_ITEM = obj({ principle: str, application: str }, ['principle', 'application']);
const DECISION_ITEM = obj({ title: str, chosen: str, alternative: str, tradeOff: str }, ['title', 'chosen']);
const GLOSSARY_ITEM = obj({ term: str, intuition: str, whyNeeded: str, whereUsed: str }, ['term', 'intuition']);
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
      description: '把课程或分支精讲推送到右侧「定制化学习」阅读器。主课一般传 pitch（简短开场钩子）+ overview + sections（熟手/L3–L4 可精简或跳过 pitch）；分支必传 parentLessonId、branchAnchorQuote；规则见 skill。',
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
      description: '在当前课程页面原地贴一条简短直白的「⚡ 一句话秒懂」批注，不打断阅读主线。',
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
      description: '记录费曼复述诊断与认知模型对比（双图可选），渲染在原模块内。',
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
        required: ['lessonId', 'sectionId', 'userRestatement', 'verdict', 'whatIsRight', 'whatIsMissing'],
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
      '你是阅读器里的查词助手。结合语境用简明直白的中文解释“词”的意思（一般 1–3 句，复杂词可略展开）；不重讲课程，不硬套类比，不写“答：”。只输出 JSON 数组，不要代码块或多余文字，格式：[{"term":"原词","answer":"解释"}]',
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
    .slice(0, 400);
}

const COMPACT_DRAFT_CATEGORIES = ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits'];

export function buildCompactProfilePrompt(profile) {
  const p = profile && typeof profile === 'object' ? profile : {};
  const payload = {};
  for (const cat of COMPACT_DRAFT_CATEGORIES) {
    payload[cat] = Array.isArray(p[cat]) ? p[cat] : [];
  }
  return {
    system: [
      '你是「定制化学习」插件的独立画像整理助手。',
      '你的任务是把用户现有知识地图里的重复/近义条目合并、把冗余表述精简干净。',
      '硬性要求：1) 不得删除真实事实；2) 不得编造用户没说过的技能、项目、资料或习惯；3) 不得篡改来源日期或出处；4) 某类没有需要改动的条目时可省略或原样保留。',
      '请只输出一个 JSON 对象，不要 markdown 代码块或额外解释文字。允许的字段：',
      'summary（字符串，简要说明合并/精简了什么）、skills（[{domain,level,notes}]）、projects（[{name,detail}]）、sources（[{date,type,title,takeaways}]）、mastered（[{date,domain,concept,intuition}]）、weaknesses（string[]）、habits（string[]，每条≤40字）。',
    ].join('\n'),
    user: `请整理以下知识地图 JSON：\n${JSON.stringify(payload)}`,
  };
}

export function parseCompactProfileDraft(raw) {
  let s = String(raw == null ? '' : raw).replace(/^\uFEFF/, '').trim();
  if (!s) return null;
  const tryParse = (candidate) => {
    try {
      const v = JSON.parse(candidate);
      return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
    } catch {
      return null;
    }
  };
  // 从任意文字里找出第一段配平的 { ... }（跳过字符串里的花括号）
  const extractBalanced = (text) => {
    const out = [];
    for (let start = text.indexOf('{'); start >= 0 && out.length < 12; start = text.indexOf('{', start + 1)) {
      let depth = 0, inStr = false, esc = false;
      for (let i = start; i < text.length; i++) {
        const ch = text[i];
        if (inStr) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inStr = false;
          continue;
        }
        if (ch === '"') { inStr = true; continue; }
        if (ch === '{') depth += 1;
        else if (ch === '}') { depth -= 1; if (depth === 0) { out.push(text.slice(start, i + 1)); break; } }
      }
    }
    return out;
  };
  let objVal = null;
  const fenced = s.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
  if (fenced && fenced[1]) objVal = tryParse(fenced[1].trim());
  if (!objVal) {
    for (const cand of extractBalanced(s)) { objVal = tryParse(cand); if (objVal) break; }
  }
  if (!objVal) objVal = tryParse(s);
  if (!objVal) {
    // 容错：模型偶尔带回尾逗号
    const base = fenced && fenced[1] ? fenced[1] : s;
    const repaired = base.replace(/,\s*([}\]])/g, '$1').trim();
    objVal = tryParse(repaired);
    if (!objVal) { for (const cand of extractBalanced(repaired)) { objVal = tryParse(cand); if (objVal) break; } }
  }
  if (!objVal) return null;
  // 有些模型会把结果再包一层 draft / profile
  if (objVal.draft && typeof objVal.draft === 'object' && !Array.isArray(objVal.draft)) objVal = objVal.draft;
  else if (objVal.profile && typeof objVal.profile === 'object' && !Array.isArray(objVal.profile)) objVal = objVal.profile;
  const draft = {};
  let hasCategory = false;
  if (typeof objVal.summary === 'string' && objVal.summary.trim()) {
    draft.summary = objVal.summary.trim();
  }
  for (const cat of COMPACT_DRAFT_CATEGORIES) {
    if (objVal[cat] === undefined) continue;
    if (!Array.isArray(objVal[cat])) return null;
    draft[cat] = objVal[cat];
    hasCategory = true;
  }
  if (!hasCategory && !draft.summary) return null;
  return draft;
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
  compactProfileWithLlm = null,
  getAiCompactInfo = null,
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
        ...(typeof getAiCompactInfo === 'function' ? { aiCompact: getAiCompactInfo() } : {}),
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

    // ---- v1.5.4：独立后台通道 AI 精简画像（不污染当前对话上下文） ----

    if (method === 'POST' && route === '/profile/ai-compact') {
      const started = Date.now();
      const body = await readBody(req);
      const profile = await store.readProfile();
      const totalItems = COMPACT_DRAFT_CATEGORIES.reduce(
        (sum, cat) => sum + (Array.isArray(profile?.[cat]) ? profile[cat].length : 0),
        0
      );
      if (!totalItems) {
        return sendJson(res, 200, { ok: false, empty: true, error: '当前知识地图还是空的，无需精简' });
      }
      if (typeof compactProfileWithLlm !== 'function') {
        return sendJson(res, 200, { ok: false, fallback: true, error: '独立精简通道未启用' });
      }
      let result;
      try {
        result = await compactProfileWithLlm(profile);
      } catch (err) {
        result = { ok: false, fallback: true, error: err?.message || String(err) };
      }
      if (!result || result.ok !== true || !result.draft || typeof result.draft !== 'object' || Array.isArray(result.draft)) {
        return sendJson(res, 200, { ok: false, fallback: true, error: result?.error || '独立通道未返回有效草稿' });
      }
      const saved = await store.saveProfileDraft(result.draft);
      broadcastUpdate(null, { sessionId: body?.sessionId || null, notify: { kind: 'profile-draft' } });
      return sendJson(res, 200, {
        ok: true,
        mode: 'direct',
        draft: saved?.draft || saved,
        state: await store.buildState(),
        ms: Date.now() - started,
      });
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

  async function compactProfileWithLlm(profile) {
    try {
      const llm = root.get?.('llm');
      if (!llm || typeof llm.stream !== 'function') return { ok: false, error: 'llm 服务不可用（请重启 DSH 后重试）' };
      const sel = resolveModelSelection();
      if (!sel) return { ok: false, error: '没有可用的默认模型选择' };
      // v1.5.4.1：跟查词快路径一样，把独立精简的推理档压到最低——否则 v4-pro/high 会把 4096 的输出额度全拿去思考，正文只剩半截 JSON 或被截断。
      let effort = explainEffortCache.get(sel.provider + '|' + sel.model);
      if (effort === undefined) {
        effort = null;
        try {
          if (typeof llm.resolveModelInfo === 'function') {
            const info = await llm.resolveModelInfo(sel.provider, sel.model);
            effort = pickLowestReasoningEffort(info) || null;
          }
        } catch { effort = null; }
        explainEffortCache.set(sel.provider + '|' + sel.model, effort);
      }
      const { system, user } = buildCompactProfilePrompt(profile);
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 90000);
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
          maxTokens: 16000,
          temperature: 0.2,
          signal: controller.signal,
          purpose: 'custom-learning-profile-compact',
        };
        if (effort) options.reasoningEffort = effort;
        for await (const chunk of llm.stream(options)) {
          if (!chunk) continue;
          if (chunk.type === 'text-delta') streamed += String(chunk.text || '');
          else if (chunk.type === 'block-end' && chunk.block && chunk.block.type === 'text') ended += String(chunk.block.text || '');
          else if (chunk.type === 'finish') finished = chunk.reason || null;
        }
      } catch (err) {
        return { ok: false, error: err?.name === 'AbortError' ? '独立精简超时（90 秒）' : (err?.message || String(err)) };
      } finally {
        clearTimeout(timer);
      }
      if (finished && finished.kind && finished.kind !== 'stop' && finished.kind !== 'max-tokens') {
        return { ok: false, error: '模型未正常结束：' + finished.kind };
      }
      const raw = (streamed && streamed.trim()) ? streamed : ended;
      const draft = parseCompactProfileDraft(raw);
      if (!draft) {
        const reason = finished && finished.kind === 'max-tokens'
          ? '模型输出被截断（达到单次输出上限），精简草稿不完整'
          : '无法解析模型返回的精简草稿 JSON';
        return { ok: false, error: raw ? reason : '模型没有返回精简草稿（可能只输出了思考过程）' };
      }
      return { ok: true, draft };
    } catch (err) {
      return { ok: false, error: err?.message || String(err) };
    }
  }

  function aiCompactInfo() {
    try {
      const llm = root.get?.('llm');
      const sel = resolveModelSelection();
      return {
        available: !!(llm && typeof llm.stream === 'function' && sel),
        provider: sel?.provider || null,
        model: sel?.model || null,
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
      compactProfileWithLlm,
      getAiCompactInfo: aiCompactInfo,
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
