import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import {
  apply,
  buildTools,
  createHttpHandler,
  buildCompactProfilePrompt,
  parseCompactProfileDraft,
  buildExplainPrompt,
  SKILL_BODY,
  VERSION,
} from '../lib/index.js';
import { BUILTIN_FRAMEWORKS } from '../lib/frameworks.js';
import { formatLessonAsMarkdown } from '../lib/store.js';
import { makeTempStore } from './store-helpers.mjs';

const API = '/api/custom-learning';
const HOST = '127.0.0.1:4321';

function makeReq({ method = 'POST', url = `${API}/profile/ai-compact`, headers = {}, body } = {}) {
  const payload = body == null ? '' : (typeof body === 'string' ? body : JSON.stringify(body));
  const req = Readable.from(payload ? [Buffer.from(payload, 'utf8')] : []);
  req.method = method;
  req.url = url;
  req.headers = {
    host: HOST,
    ...(method === 'POST' ? { 'content-type': 'application/json', origin: `http://${HOST}` } : {}),
    ...headers,
  };
  return req;
}

function makeRes() {
  const out = { status: 0, headers: {}, body: '' };
  let resolveDone;
  const done = new Promise((r) => { resolveDone = r; });
  return {
    out,
    done,
    writeHead(status, headers = {}) {
      out.status = status;
      out.headers = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
    },
    end(chunk = '') {
      out.body += String(chunk);
      resolveDone();
    },
    json() {
      return JSON.parse(out.body || '{}');
    },
  };
}

test('v1.5.4：VERSION=1.5.4，SKILL_BODY 瘦身至 < 7000 且去掉核心死板表述', () => {
  assert.equal(VERSION, '1.5.4');
  assert.ok(SKILL_BODY.length < 7000, `expected SKILL_BODY < 7000, got ${SKILL_BODY.length}`);
  assert.ok(SKILL_BODY.includes('独立后台通道'));
  assert.ok(SKILL_BODY.includes('painPoint 与 highlights 选填'));
  assert.ok(SKILL_BODY.includes('不必硬凑满三个'));
  assert.ok(SKILL_BODY.includes('轻量单点概念且画像已有默认深度'));
  assert.ok(!SKILL_BODY.includes('答案≤200字'));
  assert.ok(!SKILL_BODY.includes('永远先看真实项目文件'));
  assert.ok(!SKILL_BODY.includes('先问用户学到哪'));
});

test('v1.5.4：buildExplainPrompt 放宽硬字数限制且 system < 200', () => {
  const { system, user } = buildExplainPrompt([{ term: '幂等', context: '多次调用结果相同' }]);
  assert.ok(system.includes('JSON'));
  assert.ok(system.length < 200, `system too long: ${system.length}`);
  assert.ok(!system.includes('120 字'));
  assert.ok(!system.includes('不用列表'));
  assert.ok(user.includes('幂等'));
});

test('v1.5.4：4 个内置框架已去剧本化（无强制类比 / 无强制 review / 无盘问考什么）', () => {
  const byId = Object.fromEntries(BUILTIN_FRAMEWORKS.map((f) => [f.id, f]));
  assert.ok(!byId.project.guide.includes('最后用 workbench 的 review 视图'));
  assert.ok(!byId.concept.guide.includes('先给生活类比，再对到正式定义'));
  assert.ok(!byId.concept.guide.includes('逐个解释含义和单位'));
  assert.ok(!byId.classroom.guide.includes('先问用户学到哪、考什么'));
  assert.ok(byId.book.guide.includes('按书的类型'));
});

test('v1.5.4：buildCompactProfilePrompt 与 parseCompactProfileDraft 解析边界', () => {
  const { system, user } = buildCompactProfilePrompt({
    skills: [{ domain: 'C++', level: '入门', notes: '懂循环' }],
    habits: ['先给例子再讲原理'],
    extraSecret: 'ignored',
  });
  assert.ok(system.includes('JSON'));
  assert.ok(user.includes('C++'));
  assert.ok(!user.includes('extraSecret'));

  const clean = parseCompactProfileDraft('{"summary":"合并1条","skills":[{"domain":"C++","level":"熟悉","notes":"循环与指针"}]}');
  assert.deepEqual(clean, {
    summary: '合并1条',
    skills: [{ domain: 'C++', level: '熟悉', notes: '循环与指针' }],
  });

  const fenced = parseCompactProfileDraft('好的，如下：\n```json\n{"summary":"精简完成","habits":["短句分段"]}\n```');
  assert.deepEqual(fenced, { summary: '精简完成', habits: ['短句分段'] });

  assert.equal(parseCompactProfileDraft(''), null);
  assert.equal(parseCompactProfileDraft('纯文本无 JSON'), null);
  assert.equal(parseCompactProfileDraft('[]'), null);
  assert.equal(parseCompactProfileDraft('{"skills":"not-array"}'), null);
  assert.equal(parseCompactProfileDraft('{}'), null);
});

test('v1.5.4.1：parseCompactProfileDraft 更耐模型输出的脏 JSON（尾逗号 / 包裹层 / 字符串里的花括号 / 截断无法解析）', () => {
  // 尾逗号
  const trailing = parseCompactProfileDraft('{"summary":"合并","weaknesses":["并发","回调",],}');
  assert.deepEqual(trailing, { summary: '合并', weaknesses: ['并发', '回调'] });
  // 外面再包一层 draft / profile
  const wrapped = parseCompactProfileDraft('{"draft":{"summary":"包了一层","habits":["先例子"]}}');
  assert.deepEqual(wrapped, { summary: '包了一层', habits: ['先例子'] });
  const wrapped2 = parseCompactProfileDraft('{"profile":{"summary":"profile 层","skills":[{"domain":"Rust"}]}}');
  assert.equal(wrapped2.summary, 'profile 层');
  assert.equal(wrapped2.skills.length, 1);
  // 解释文字里带花括号 + 字符串值里带 } / {
  const prose = parseCompactProfileDraft('整理完了（注意 {不是 JSON} 的部分别管）：\n{"summary":"含 } 和 { 的摘要","habits":["一次别超过 {5} 条"]}\n以上。');
  assert.equal(prose.summary, '含 } 和 { 的摘要');
  assert.deepEqual(prose.habits, ['一次别超过 {5} 条']);
  // 截断的 JSON 仍应判为无法解析（交给上层给出“截断”错误）
  assert.equal(parseCompactProfileDraft('{"summary":"截断","skills":[{"domain":"C++"'), null);
  // 代码块包着且前面有 chatter
  const fenced2 = parseCompactProfileDraft('结果如下：\n```json\n{"summary":"ok","habits":["短句"]}\n```\n请查收。');
  assert.deepEqual(fenced2, { summary: 'ok', habits: ['短句'] });
});

test('v1.5.4：POST /profile/ai-compact 独立通道保存草稿、广播 notify、不污染对话', async (t) => {
  const { store } = await makeTempStore(t);
  await store.updateProfile({ addSkill: { domain: 'JS', level: '熟悉', notes: '基础语法' } });
  await store.updateProfile({ addHabit: '先给例子' });

  let deliverCalls = 0;
  const broadcasts = [];
  const handler = createHttpHandler({
    store,
    deliverToSession: async () => {
      deliverCalls += 1;
      return { ok: true };
    },
    broadcastUpdate: (lessonId, meta) => broadcasts.push({ lessonId, meta }),
    compactProfileWithLlm: async (profile) => {
      assert.equal(profile.skills.length, 1);
      return {
        ok: true,
        draft: {
          summary: '已合并表述',
          skills: [{ domain: 'JS', level: '熟悉', notes: '基础语法' }],
          habits: ['先给例子'],
        },
      };
    },
  });

  const res = makeRes();
  await handler(makeReq({ body: { sessionId: 'sess-iso' } }), res);
  const data = res.json();
  assert.equal(res.out.status, 200);
  assert.equal(data.ok, true);
  assert.equal(data.mode, 'direct');
  assert.equal(deliverCalls, 0, '绝不能把精简指令发到当前对话');
  assert.equal(broadcasts.length, 1);
  assert.equal(broadcasts[0].meta.notify.kind, 'profile-draft');
  assert.equal(broadcasts[0].meta.sessionId, 'sess-iso');
  assert.ok(data.state.profileDraft, '应返回含 draft 的最新 state');
});

test('v1.5.4：POST /profile/ai-compact 空画像、失败、不可用与同源保护', async (t) => {
  const { store } = await makeTempStore(t);
  let llmCalls = 0;
  const emptyHandler = createHttpHandler({
    store,
    compactProfileWithLlm: async () => {
      llmCalls += 1;
      return { ok: true, draft: { summary: 'x' } };
    },
  });
  const emptyRes = makeRes();
  await emptyHandler(makeReq({ body: {} }), emptyRes);
  assert.equal(emptyRes.json().ok, false);
  assert.equal(emptyRes.json().empty, true);
  assert.equal(llmCalls, 0);

  await store.updateProfile({ addSkill: { domain: 'Python', level: '了解', notes: '' } });

  const noLlmHandler = createHttpHandler({ store });
  const noLlmRes = makeRes();
  await noLlmHandler(makeReq({ body: {} }), noLlmRes);
  assert.equal(noLlmRes.json().ok, false);
  assert.equal(noLlmRes.json().fallback, true);

  const failHandler = createHttpHandler({
    store,
    compactProfileWithLlm: async () => ({ ok: false, error: '模拟超时' }),
  });
  const failRes = makeRes();
  await failHandler(makeReq({ body: {} }), failRes);
  assert.equal(failRes.json().ok, false);
  assert.equal(failRes.json().fallback, true);
  assert.equal(failRes.json().error, '模拟超时');
  assert.equal((await store.buildState()).profileDraft, null);

  const badOriginRes = makeRes();
  await failHandler(makeReq({ headers: { origin: 'http://evil.example' }, body: {} }), badOriginRes);
  assert.equal(badOriginRes.out.status, 403);
});

test('v1.5.4：apply() 将 /profile/ai-compact 接到 llm.stream 并暴露 diagnostics.aiCompact', async (t) => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v154-apply-'));
  t.after(() => fs.rm(tmpDir, { recursive: true, force: true }));

  let routeHandler = null;
  let llmOpts = null;
  const services = {
    tools: { register: () => () => {} },
    skills: { register: () => () => {} },
    webServer: {
      register: (def) => {
        routeHandler = def.handler;
        return () => {};
      },
    },
    agentDefaultModel: { currentSelection: () => ({ provider: 'deepseek', model: 'deepseek-chat' }) },
    llm: {
      async resolveModelInfo() { return { reasoning: { efforts: [{ id: 'high', name: 'High' }, { id: 'low', name: 'Low' }] } }; },
      async *stream(opts) {
        llmOpts = opts;
        yield {
          type: 'text-delta',
          text: JSON.stringify({
            summary: '独立通道已精简',
            skills: [{ domain: 'TS', level: '熟悉', notes: '类型系统' }],
          }),
        };
        yield { type: 'finish', reason: { kind: 'stop' } };
      },
    },
  };
  const root = {
    get: (k) => services[k] || null,
    inject: (deps, cb) => {
      const ctx = { effect: (fn) => fn(), get: (k) => services[k] || null };
      for (const d of deps) ctx[d] = services[d];
      cb(ctx);
    },
  };
  apply(root, {
    dataDir: path.join(tmpDir, 'data'),
    profilePath: path.join(tmpDir, 'learner-profile.md'),
    notesDir: path.join(tmpDir, 'notes'),
  });

  // Seed one skill through HTTP (route is /profile)
  const seedRes = makeRes();
  routeHandler(makeReq({ url: `${API}/profile`, body: { addSkill: { domain: 'TS', level: '熟悉', notes: '类型' } } }), seedRes);
  await seedRes.done;
  assert.equal(seedRes.out.status, 200);

  // Diagnostics exposes aiCompact
  const diagRes = makeRes();
  routeHandler(makeReq({ method: 'GET', url: `${API}/diagnostics` }), diagRes);
  await diagRes.done;
  assert.deepEqual(diagRes.json().aiCompact, { available: true, provider: 'deepseek', model: 'deepseek-chat' });

  // Compact via isolated LLM path
  const compactRes = makeRes();
  routeHandler(makeReq({ body: { sessionId: 'sess-1' } }), compactRes);
  await compactRes.done;
  assert.equal(compactRes.json().ok, true);
  assert.equal(llmOpts.purpose, 'custom-learning-profile-compact');
  // v1.5.4.1：要给精简草稿留足输出额度；并把推理档压到最低，防止思考把额度吃光。
  assert.equal(llmOpts.maxTokens, 16000);
  assert.equal(llmOpts.reasoningEffort, 'low');
  assert.equal(compactRes.json().state.profileDraft.summary, '独立通道已精简');
});

test('v1.5.4：最小选填课程、无双图复述与长术语卡保存及导出干净无 undefined', async (t) => {
  const { store } = await makeTempStore(t);
  const tools = buildTools({ store });
  const byName = Object.fromEntries(tools.map((x) => [x.name, x]));

  const rendered = await byName.custom_learning_render.execute({
    lessonId: 'opt-1',
    title: '极简概念课',
    pitch: { whatItDoes: '帮你一眼看懂幂等是什么' },
    overview: { oneLiner: '做一次和做十次一样' },
    sections: [{ id: 's1', title: '直觉', content: '重复点提交按钮不该扣两次钱。' }],
    decisions: [{ title: '用请求 ID 去重', chosen: '客户端带 UUID' }],
    glossary: [{ term: '幂等', intuition: '重复执行结果不变' }],
  }, {});
  assert.equal(rendered.ok, true);

  const restate = await byName.custom_learning_restate.execute({
    lessonId: 'opt-1',
    sectionId: 's1',
    userRestatement: '就是重试也不会出双份结果',
    verdict: 'mastered',
    whatIsRight: ['抓住了重试安全的核心'],
    whatIsMissing: [],
  }, {});
  assert.equal(restate.ok, true);

  const longAnswer = '详'.repeat(350);
  const term = await byName.custom_learning_explain_terms.execute({
    lessonId: 'opt-1',
    items: [{ term: '幂等', answer: longAnswer, sectionId: 's1' }],
  }, {});
  assert.equal(term.ok, true);
  assert.ok(!term.text.includes('截断'), '350 字术语解释不应被截断');

  const lesson = await store.readLesson('opt-1');
  assert.equal(lesson.termNotes[0].answer.length, 350);
  assert.deepEqual(lesson.restateFeedbacks.s1[0].userModelNodes, []);
  const md = formatLessonAsMarkdown(lesson);
  assert.ok(!md.includes('undefined'), '导出的 Markdown 不应含 undefined');
  assert.ok(!md.includes('以前有多烦'));
  assert.ok(!md.includes('为何需要'));
  assert.ok(!md.includes('在哪儿用了'));
});
