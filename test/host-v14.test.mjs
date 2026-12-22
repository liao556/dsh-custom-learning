// v1.4 host：会话绑定（onSessionLesson / sessionLessons）、广播元数据（sessionId + notify）、
// /state 会话作用域与 pendingStart 过滤、apply() wiring（真实 store + 真实 SSE 通道）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { apply, buildTools, createHttpHandler } from '../lib/index.js';

const HOST = '127.0.0.1:50416';
const API = '/api/custom-learning';

function makeReq({ method = 'GET', url = `${API}/state`, headers = {}, body } = {}) {
  const req = new Readable({ read() {} });
  req.method = method;
  req.url = url;
  req.headers = headers;
  const payload = body !== undefined ? JSON.stringify(body) : null;
  process.nextTick(() => { if (payload != null) req.push(payload); req.push(null); });
  return req;
}

function makeRes() {
  return {
    status: 0, headers: {}, chunks: [], ended: false,
    writeHead(s, h = {}) { this.status = s; this.headers = { ...h }; return this; },
    write(c) { this.chunks.push(String(c)); return true; },
    end(c) { if (c != null) this.chunks.push(String(c)); this.ended = true; return this; },
    json() { return JSON.parse(this.chunks.join('')); },
  };
}

async function call(handler, opts = {}) {
  const res = makeRes();
  await handler(makeReq({ headers: { host: HOST, 'content-type': 'application/json', ...(opts.headers || {}) }, ...opts }), res);
  return { status: res.status, body: res.json() };
}

function makeHarness(store, extra = {}) {
  // broadcasts 记录 [lessonId, meta] 两个实参；sessions / lessonLinks 分别验证 onSession / onSessionLesson。
  const broadcasts = [];
  const sessions = [];
  const lessonLinks = [];
  const tools = buildTools({
    store,
    broadcastUpdate: (lessonId, meta) => broadcasts.push([lessonId, meta]),
    onSession: (sid) => sessions.push(sid),
    onSessionLesson: (sid, lid) => lessonLinks.push([sid, lid]),
    pendingStarts: extra.pendingStarts || null,
  });
  return { tools, byName: Object.fromEntries(tools.map((t) => [t.name, t])), broadcasts, sessions, lessonLinks };
}

// ---------------------------------------------------------------------------
// buildTools：五个 AI 结果工具 + 三个用户划词工具 + request_start 的会话/通知元数据
// ---------------------------------------------------------------------------

test('render：成功 saveLesson 后调 onSessionLesson(sid, lessonId)，广播 { sessionId, notify: lesson }', async () => {
  const store = {
    async saveLesson(args) {
      return {
        lesson: { lessonId: args.lessonId || 'l-1', title: args.title, parentLessonId: args.parentLessonId || null },
        warnings: [],
      };
    },
  };
  const h = makeHarness(store);

  const r = await h.byName.custom_learning_render.execute(
    { title: '课程A', lessonId: 'l-1', sections: [{ id: 's1', title: '块', content: '正文'.repeat(20) }] },
    { agent: { id: 'sess-a' } }
  );
  assert.equal(r.ok, true);
  assert.deepEqual(h.broadcasts, [
    ['l-1', { sessionId: 'sess-a', notify: { kind: 'lesson', lessonId: 'l-1', title: '课程A', branch: false } }],
  ]);
  assert.deepEqual(h.lessonLinks, [['sess-a', 'l-1']]);
  assert.deepEqual(h.sessions, ['sess-a']);

  // 分支：lesson 没有 title 时回退 args.title，notify.branch 为 true；sessionId 也支持 exec.sessionId。
  const branch = await h.byName.custom_learning_render.execute(
    { title: '分支课', lessonId: 'l-branch', parentLessonId: 'l-1', branchAnchorQuote: '上下文' },
    { sessionId: 'sess-b' }
  );
  assert.equal(branch.ok, true);
  assert.deepEqual(h.broadcasts[1], [
    'l-branch',
    { sessionId: 'sess-b', notify: { kind: 'lesson', lessonId: 'l-branch', title: '分支课', branch: true } },
  ]);
  assert.deepEqual(h.lessonLinks[1], ['sess-b', 'l-branch']);

  // 无会话：不调 onSessionLesson，meta.sessionId 为 null（客户端按“无归属”处理）。
  const anon = await h.byName.custom_learning_render.execute({ title: '匿名课', lessonId: 'l-anon' }, {});
  assert.equal(anon.ok, true);
  assert.deepEqual(h.broadcasts[2], [
    'l-anon',
    { sessionId: null, notify: { kind: 'lesson', lessonId: 'l-anon', title: '匿名课', branch: false } },
  ]);
  assert.equal(h.lessonLinks.length, 2);
});

test('render：saveLesson 抛错时不广播、不建立会话绑定', async () => {
  const h = makeHarness({ async saveLesson() { throw new Error('磁盘只读'); } });
  await assert.rejects(() => h.byName.custom_learning_render.execute({ title: 'x' }, { agent: { id: 'sess-e' } }), /磁盘只读/);
  assert.deepEqual(h.broadcasts, []);
  assert.deepEqual(h.lessonLinks, []);
  assert.deepEqual(h.sessions, ['sess-e']);
});

test('workbench：成功 saveWorkbench 后 onSessionLesson(sid, args.lessonId)，notify.title 取 lesson.title → workbench.title → ""', async () => {
  const store = {
    async saveWorkbench(lessonId, workbench) {
      if (lessonId === 'wb-1') {
        return { lesson: { title: '课标题', workbench: { title: workbench.title } }, workbench: { title: '视图标题', views: [{ id: 'v1' }], objects: [] }, warnings: [] };
      }
      if (lessonId === 'wb-2') return { workbench: { title: '视图标题', views: [], objects: [] }, warnings: [] };
      if (lessonId === 'wb-3') return { workbench: { views: [], objects: [] }, warnings: [] };
      if (lessonId === 'wb-boom') throw new Error('Lesson not found: wb-boom');
      return {};
    },
  };
  const h = makeHarness(store);

  await h.byName.custom_learning_workbench.execute({ lessonId: 'wb-1', workbench: { title: '视图标题', views: [] } }, { agent: { id: 'sess-wb' } });
  await h.byName.custom_learning_workbench.execute({ lessonId: 'wb-2', workbench: { title: '视图标题', views: [] } }, { sessionId: 'sess-wb2' });
  await h.byName.custom_learning_workbench.execute({ lessonId: 'wb-3', workbench: { views: [] } }, {});

  assert.deepEqual(h.broadcasts, [
    ['wb-1', { sessionId: 'sess-wb', notify: { kind: 'workbench', lessonId: 'wb-1', title: '课标题', targetTab: 'code' } }],
    ['wb-2', { sessionId: 'sess-wb2', notify: { kind: 'workbench', lessonId: 'wb-2', title: '视图标题', targetTab: 'code' } }],
    ['wb-3', { sessionId: null, notify: { kind: 'workbench', lessonId: 'wb-3', title: '', targetTab: 'code' } }],
  ]);
  assert.deepEqual(h.lessonLinks, [['sess-wb', 'wb-1'], ['sess-wb2', 'wb-2']]);

  const fail = await h.byName.custom_learning_workbench.execute({ lessonId: 'wb-boom', workbench: {} }, { agent: { id: 'sess-wb-fail' } });
  assert.equal(fail.ok, false);
  assert.equal(fail.text, '更新工作台失败：Lesson not found: wb-boom');
  assert.equal(h.broadcasts.length, 3);
  assert.equal(h.lessonLinks.length, 2);
  assert.deepEqual(h.sessions, ['sess-wb', 'sess-wb2', 'sess-wb-fail']);
});

test('propose_profile / update_profile：广播 null + { sessionId, notify }（profile-draft / profile），不建立会话课绑定', async () => {
  const calls = [];
  const store = {
    profilePath: 'C:/tmp/cl-test/learner-profile.md',
    async saveProfileDraft(args) { calls.push(['draft', args]); return { id: 'draft-1' }; },
    async updateProfile(args) { calls.push(['profile', args]); return { ok: true }; },
  };
  const h = makeHarness(store);

  await h.byName.custom_learning_propose_profile.execute({ summary: '合并重复项' }, { agent: { id: 'sess-p' } });
  await h.byName.custom_learning_update_profile.execute({ addWeakness: '量化' }, { agent: { id: 'sess-u' } });
  await h.byName.custom_learning_propose_profile.execute({ summary: 'x' }, {});
  await h.byName.custom_learning_update_profile.execute({ addWeakness: 'y' }, {});

  assert.deepEqual(h.broadcasts, [
    [null, { sessionId: 'sess-p', notify: { kind: 'profile-draft' } }],
    [null, { sessionId: 'sess-u', notify: { kind: 'profile' } }],
    [null, { sessionId: null, notify: { kind: 'profile-draft' } }],
    [null, { sessionId: null, notify: { kind: 'profile' } }],
  ]);
  assert.equal(h.lessonLinks.length, 0);
  assert.deepEqual(calls.map((c) => c[0]), ['draft', 'profile', 'draft', 'profile']);
  assert.equal(h.sessions.length, 2);
});

test('propose_profile：saveProfileDraft 抛错时不广播', async () => {
  const h = makeHarness({ async saveProfileDraft() { throw new Error('草稿写入失败'); } });
  const res = await h.byName.custom_learning_propose_profile.execute({}, { agent: { id: 'sess-p' } });
  assert.equal(res.ok, false);
  assert.deepEqual(h.broadcasts, []);
});

test('update_section：广播 args.lessonId + { sessionId, notify: section }，title 取返回的 lesson.title 或 ""', async () => {
  const store = {
    async updateSection(lessonId, section) {
      if (lessonId === 'sec-1') return { lesson: { title: '课程X', sections: [{ id: section.id, title: '新标题' }] }, created: false, warnings: [] };
      if (lessonId === 'sec-2') return { lesson: { sections: [] }, warnings: [] };
      throw new Error('section.content 不能为空');
    },
  };
  const h = makeHarness(store);

  const one = await h.byName.custom_learning_update_section.execute(
    { lessonId: 'sec-1', section: { id: 'sec-2', title: '旧标题', content: '更新后的正文' } },
    { agent: { id: 'sess-s' } }
  );
  assert.equal(one.ok, true);
  assert.equal(one.text, '已更新模块「新标题」');
  await h.byName.custom_learning_update_section.execute(
    { lessonId: 'sec-2', section: { id: 'sec-3', title: '原标题', content: 'x'.repeat(10) } },
    {}
  );
  const fail = await h.byName.custom_learning_update_section.execute(
    { lessonId: 'sec-3', section: { id: 's', title: 't', content: 'c' } },
    { agent: { id: 'sess-fail' } }
  );
  assert.equal(fail.ok, false);
  assert.equal(fail.text, '更新模块失败：section.content 不能为空');

  assert.deepEqual(h.broadcasts, [
    ['sec-1', { sessionId: 'sess-s', notify: { kind: 'section', lessonId: 'sec-1', title: '课程X' } }],
    ['sec-2', { sessionId: null, notify: { kind: 'section', lessonId: 'sec-2', title: '' } }],
  ]);
  assert.equal(h.lessonLinks.length, 0);
  assert.deepEqual(h.sessions, ['sess-s', 'sess-fail']);
});

test('quick_note / restate / explain_terms：原广播加 { sessionId }，不带 notify', async () => {
  const store = {
    async addQuickNote() { return { entry: { quote: '引用文本' } }; },
    async recordRestateFeedback() { return { entry: {} }; },
    async upsertTermNotes() { return { added: 1, updated: 0, warnings: [], lesson: {} }; },
  };
  const h = makeHarness(store);

  await h.byName.custom_learning_quick_note.execute(
    { lessonId: 'lesson-1', sectionId: 'sec-1', sectionTitle: '模块一', quote: 'q', answer: 'a' },
    { agent: { id: 'sess-q' } }
  );
  await h.byName.custom_learning_restate.execute(
    {
      lessonId: 'lesson-2', sectionId: 'sec-2', sectionTitle: '模块二', userRestatement: '我的理解', verdict: 'partial',
      whatIsRight: ['a'], whatIsMissing: ['b'], userModelNodes: [{ label: 'x' }], completeModelNodes: [{ label: 'y', status: 'covered' }],
    },
    { sessionId: 'sess-r' }
  );
  await h.byName.custom_learning_explain_terms.execute(
    { lessonId: 'lesson-3', items: [{ term: 'Token', answer: '模型读的字块', sectionId: 'sec-1' }] },
    { agent: { id: 'sess-t' } }
  );

  assert.deepEqual(h.broadcasts, [
    ['lesson-1', { sessionId: 'sess-q' }],
    ['lesson-2', { sessionId: 'sess-r' }],
    ['lesson-3', { sessionId: 'sess-t' }],
  ]);
  for (const [, meta] of h.broadcasts) {
    assert.deepEqual(Object.keys(meta), ['sessionId'], '划词工具广播只带 sessionId，不带 notify');
  }
  assert.equal(h.lessonLinks.length, 0, '划词工具不建立会话课绑定');
});

test('explain_terms：失败路径不广播（会话仍记录）', async () => {
  const h = makeHarness({ async upsertTermNotes() { throw new Error('items 必须为 1–5 个'); } });
  const res = await h.byName.custom_learning_explain_terms.execute({ lessonId: 'lesson-1', items: [] }, { agent: { id: 'sess-x' } });
  assert.equal(res.ok, false);
  assert.deepEqual(h.broadcasts, []);
  assert.deepEqual(h.sessions, ['sess-x']);
});

test('request_start：pendingStarts Map 按 session 写入（无会话 → __default__），广播 (null, { sessionId })，无 notify', async () => {
  const pendingStarts = new Map();
  const h = makeHarness({}, { pendingStarts });

  const r = await h.byName.custom_learning_request_start.execute(
    { title: '游鲸项目', projectType: 'Go2', hint: '讲解游鲸项目' },
    { agent: { id: 'sess-start' } }
  );
  assert.equal(r.ok, true);
  const started = pendingStarts.get('sess-start');
  assert.equal(started.sessionId, 'sess-start');
  assert.equal(started.title, '游鲸项目');
  assert.equal(started.projectType, 'Go2');
  assert.ok(started.id && started.createdAt);
  assert.deepEqual(h.broadcasts, [[null, { sessionId: 'sess-start' }]]);
  assert.equal('notify' in h.broadcasts[0][1], false);

  // 无会话：写到 __default__ key，sessionId 为空串（不是 undefined/null）。
  const anon = await h.byName.custom_learning_request_start.execute({ title: '匿名开课' }, {});
  assert.equal(anon.ok, true);
  assert.equal(pendingStarts.get('__default__').sessionId, '');
  assert.equal(pendingStarts.get('sess-start').title, '游鲸项目', '匿名开课不能覆盖有会话的 pendingStart');
  assert.deepEqual(h.broadcasts[1], [null, { sessionId: '' }]);

  // 空标题：失败，不覆盖 pendingStart、不广播。
  const before = pendingStarts.get('sess-start');
  const blank = await h.byName.custom_learning_request_start.execute({ title: '   ' }, { agent: { id: 'sess-start' } });
  assert.equal(blank.ok, false);
  assert.equal(pendingStarts.get('sess-start'), before);
  assert.equal(h.broadcasts.length, 2);
});

// ---------------------------------------------------------------------------
// createHttpHandler：GET /state 会话作用域 + pendingStart 过滤
// ---------------------------------------------------------------------------

function makeStateFixture({ linked = {}, pending = null, defaultLessonId = 'default-1', autoCompacted = null } = {}) {
  const calls = { buildState: [], getSessionLesson: [], broadcast: 0 };
  const known = { 'default-1': '默认课', 'l-a': '课A', 'l-b': '课B' };
  const store = {
    async buildState(lessonId) {
      calls.buildState.push(lessonId);
      // 模拟真实 store：preferred 不存在时回落到最近一课（default-1）。
      const id = lessonId && known[lessonId] ? lessonId : defaultLessonId;
      return {
        currentLesson: { lessonId: id, title: known[id] || id },
        lessonsIndex: Object.keys(known).map((k) => ({ lessonId: k })),
        profile: null,
        profileDraft: null,
        ...(autoCompacted ? { autoCompacted } : {}),
      };
    },
  };
  const handler = createHttpHandler({
    store,
    broadcastUpdate: () => { calls.broadcast += 1; },
    getPendingStart: () => pending,
    getSessionLesson: (sid) => { calls.getSessionLesson.push(sid); return linked[sid] || null; },
  });
  return { handler, calls };
}

test('GET /state?sessionId=sid：命中会话链接时 buildState(linked) 并返回该课', async () => {
  const f = makeStateFixture({ linked: { 'sess-a': 'l-a' } });
  const res = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-a` });
  assert.equal(res.status, 200);
  assert.deepEqual(f.calls.buildState, ['l-a']);
  assert.deepEqual(f.calls.getSessionLesson, ['sess-a']);
  assert.equal(res.body.currentLesson.lessonId, 'l-a');
  assert.equal(res.body.currentLesson.title, '课A');
  assert.ok('pendingStart' in res.body);
  assert.equal(res.body.pendingStart, null);
  assert.equal(f.calls.broadcast, 0);
});

test('GET /state?sessionId=new：无链接/空 sid 时 buildState(undefined)，currentLesson 强制为 null（起始页）', async () => {
  const f = makeStateFixture({ linked: { 'sess-a': 'l-a' } });

  const fresh = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-new` });
  assert.deepEqual(f.calls.buildState, [undefined]);
  assert.equal(fresh.body.currentLesson, null, '新会话不能回落到最近一课');

  const empty = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=` });
  assert.deepEqual(f.calls.buildState, [undefined, undefined]);
  assert.equal(empty.body.currentLesson, null, '空 sessionId 也按新会话处理');
  assert.equal(empty.body.lessonsIndex.length, 3, '其它 state 字段照常返回');

  // getSessionLesson 返回空串也视为无链接。
  const f2 = makeStateFixture({ linked: { 'sess-empty': '' } });
  const blank = await call(f2.handler, { method: 'GET', url: `${API}/state?sessionId=sess-empty` });
  assert.equal(blank.body.currentLesson, null);
});

test('GET /state：显式 lessonId 优先于会话链接；store 未能返回该课时 currentLesson 置 null', async () => {
  const f = makeStateFixture({ linked: { 'sess-a': 'l-a' } });

  const pinned = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-a&lessonId=l-b` });
  assert.deepEqual(f.calls.buildState, ['l-b']);
  assert.equal(pinned.body.currentLesson.lessonId, 'l-b', '显式 lessonId 覆盖会话链接');

  const missing = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-a&lessonId=missing` });
  assert.deepEqual(f.calls.buildState, ['l-b', 'missing']);
  assert.equal(missing.body.currentLesson, null, 'store 回落到别的课也不能冒充显式 lessonId');

  const pinnedOk = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-new&lessonId=l-a` });
  assert.equal(pinnedOk.body.currentLesson.lessonId, 'l-a', '新会话显式打开旧课是允许的');
});

test('GET /state 非 sessionScoped：完全保持旧逻辑（buildState(lessonId)、不查链接、不置空 currentLesson）', async () => {
  const f = makeStateFixture({ linked: { 'sess-a': 'l-a' } });

  const plain = await call(f.handler, { method: 'GET', url: `${API}/state` });
  assert.deepEqual(f.calls.buildState, [undefined]);
  assert.equal(plain.body.currentLesson.lessonId, 'default-1', '旧调用仍返回最近一课');
  assert.deepEqual(f.calls.getSessionLesson, [], '非 scoped 不调用 getSessionLesson');

  const withLesson = await call(f.handler, { method: 'GET', url: `${API}/state?lessonId=l-b` });
  assert.deepEqual(f.calls.buildState, [undefined, 'l-b']);
  assert.equal(withLesson.body.currentLesson.lessonId, 'l-b');
  assert.deepEqual(f.calls.getSessionLesson, []);
});

test('GET /state：sessionScoped 下 autoCompacted 仍广播并带 revision', async () => {
  const f = makeStateFixture({ linked: {}, autoCompacted: { before: 10, after: 5 } });
  const res = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-new` });
  assert.equal(f.calls.broadcast, 1);
  assert.equal(res.body.revision, 0);
  assert.deepEqual(res.body.autoCompacted, { before: 10, after: 5 });
  assert.equal(res.body.currentLesson, null);
});

test('GET /state pendingStart：仅在 sessionScoped 且 sid 匹配时返回；空 sid 不返回', async () => {
  const pending = { id: 'ps-a', title: '游鲸项目', projectType: 'Go2', hint: '', createdAt: '2026-12-21T00:00:00.000Z', sessionId: 'sess-a' };
  const f = makeStateFixture({ linked: {}, pending });

  const same = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-a` });
  assert.deepEqual(same.body.pendingStart, pending);
  assert.equal(same.body.pendingStart.sessionId, 'sess-a');

  const other = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-b` });
  assert.equal(other.body.pendingStart, null, '别的会话不能看到 pendingStart');
  assert.ok('pendingStart' in other.body, 'sessionScoped 时字段仍存在（值为 null）');

  const empty = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=` });
  assert.equal(empty.body.pendingStart, null);
  assert.ok('pendingStart' in empty.body);
});

test('GET /state pendingStart：非 sessionScoped 原样返回；无 sessionId 的旧 pendingStart 在 scoped 下不返回', async () => {
  const legacy = { id: 'ps-old', title: '旧待开始', projectType: '', hint: '', createdAt: '2026-12-21T00:00:00.000Z' };
  const f = makeStateFixture({ pending: legacy });

  const plain = await call(f.handler, { method: 'GET', url: `${API}/state` });
  assert.deepEqual(plain.body.pendingStart, legacy, '旧调用原样返回 pendingStart');
  assert.equal(plain.body.currentLesson.lessonId, 'default-1');

  const scoped = await call(f.handler, { method: 'GET', url: `${API}/state?sessionId=sess-a` });
  assert.equal(scoped.body.pendingStart, null, '没有 sessionId 的旧 pendingStart 不属于任何会话');

  const f2 = makeStateFixture({ pending: null });
  const none = await call(f2.handler, { method: 'GET', url: `${API}/state` });
  assert.equal(none.body.pendingStart, null);
  assert.ok('pendingStart' in none.body);
});

// ---------------------------------------------------------------------------
// apply() 端到端：sessionLessons Map + SSE notify/sessionId 合并 + /state 作用域 + pendingStart
// ---------------------------------------------------------------------------

async function createApplyEnv() {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v14-apply-'));
  const dataDir = path.join(tmpRoot, 'data');
  const profilePath = path.join(tmpRoot, 'gemini', 'learner-profile.md');
  const notesDir = path.join(tmpRoot, 'gemini', 'notes');
  const captured = { tools: new Map(), skills: [], routes: [], disposers: [] };
  const ctx = {
    effect(fn) {
      const dispose = fn();
      captured.disposers.push(dispose);
      return dispose;
    },
    tools: {
      register(def) { captured.tools.set(def.name, def); return () => {}; },
    },
    skills: {
      register(def) { captured.skills.push(def); return () => {}; },
    },
    webServer: {
      register(opts) { captured.routes.push(opts); return () => {}; },
    },
    get() { return undefined; },
  };
  const root = {
    inject(_deps, cb) { cb(ctx); },
    get() { return undefined; },
  };
  apply(root, { dataDir, profilePath, notesDir });
  const route = captured.routes[0];

  async function callRoute(opts = {}) {
    const req = makeReq({ headers: { host: HOST, ...(opts.headers || {}) }, ...opts });
    const res = makeRes();
    const done = new Promise((resolve) => {
      const originalEnd = res.end;
      res.end = function patchedEnd(chunk) {
        originalEnd.call(this, chunk);
        resolve();
        return this;
      };
    });
    route.handler(req, res);
    await done;
    return { status: res.status, body: res.json(), res };
  }

  return {
    tmpRoot,
    captured,
    route,
    callRoute,
    async cleanup() {
      for (const dispose of captured.disposers.reverse()) {
        if (typeof dispose === 'function') dispose();
      }
      await fs.rm(tmpRoot, { recursive: true, force: true });
    },
  };
}

function makeSseRes() {
  return {
    status: 0, headers: {}, chunks: [], ended: false,
    writeHead(s, h = {}) { this.status = s; this.headers = { ...h }; return this; },
    write(c) { this.chunks.push(String(c)); return true; },
    end(c) { if (c != null) this.chunks.push(String(c)); this.ended = true; return this; },
  };
}

function parseSseData(res) {
  return res.chunks
    .flatMap((chunk) => String(chunk).split('\n'))
    .filter((line) => line.startsWith('data: '))
    .map((line) => JSON.parse(line.slice(6)));
}

test('apply() 端到端：render/workbench 绑定 sessionLessons；/state 按会话给课；SSE 带 sessionId + notify', async () => {
  const env = await createApplyEnv();
  const sseReq = makeReq({ method: 'GET', url: `${API}/events` });
  const sseRes = makeSseRes();
  try {
    const render = env.captured.tools.get('custom_learning_render');
    const workbench = env.captured.tools.get('custom_learning_workbench');
    const updateSection = env.captured.tools.get('custom_learning_update_section');
    const propose = env.captured.tools.get('custom_learning_propose_profile');
    const updateProfile = env.captured.tools.get('custom_learning_update_profile');
    const start = env.captured.tools.get('custom_learning_request_start');

    env.route.handler(sseReq, sseRes);
    assert.equal(sseRes.status, 200);
    assert.equal(parseSseData(sseRes)[0].hello, true, 'SSE 先发 hello');

    // 会话 A 上开课 l-a；会话 B 上开课 l-b。
    const ra = await render.execute({ title: '课A', lessonId: 'l-a', sections: [{ id: 's1', title: '块', content: '正文内容'.repeat(20) }] }, { agent: { id: 'sess-A' } });
    assert.equal(ra.ok, true);
    const rb = await render.execute({ title: '课B', lessonId: 'l-b', sections: [{ id: 's1', title: '块', content: '正文内容'.repeat(20) }] }, { agent: { id: 'sess-B' } });
    assert.equal(rb.ok, true);

    const eventsAfterRender = parseSseData(sseRes).filter((e) => !e.hello);
    assert.equal(eventsAfterRender.length, 2);
    assert.equal(eventsAfterRender[0].lessonId, 'l-a');
    assert.equal(eventsAfterRender[0].sessionId, 'sess-A');
    assert.deepEqual(eventsAfterRender[0].notify, { kind: 'lesson', lessonId: 'l-a', title: '课A', branch: false });
    assert.equal(typeof eventsAfterRender[0].revision, 'number');
    assert.equal(typeof eventsAfterRender[0].at, 'number');
    assert.equal(eventsAfterRender[1].lessonId, 'l-b');
    assert.equal(eventsAfterRender[1].sessionId, 'sess-B');
    assert.deepEqual(eventsAfterRender[1].notify, { kind: 'lesson', lessonId: 'l-b', title: '课B', branch: false });

    // 会话 A 看回自己的课，新会话看起始页，旧调用仍回落最近一课（l-b）。
    const stateA = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-A` });
    assert.equal(stateA.body.currentLesson.lessonId, 'l-a');
    const stateNew = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-new` });
    assert.equal(stateNew.body.currentLesson, null);
    assert.ok('pendingStart' in stateNew.body);
    const stateLegacy = await env.callRoute({ method: 'GET', url: `${API}/state` });
    assert.equal(stateLegacy.body.currentLesson.lessonId, 'l-b', '旧调用仍返回最近一课');

    // 会话 A 在 l-a 上写工作台：onSessionLesson 仍指向 l-a；SSE notify kind=workbench。
    const wb = await workbench.execute(
      { lessonId: 'l-a', workbench: { title: '课A验收', views: [{ id: 'v-flow', kind: 'flow', title: '流程', steps: [{ id: 's1', label: '读输入' }] }] } },
      { agent: { id: 'sess-A' } }
    );
    assert.equal(wb.ok, true);
    const evWb = parseSseData(sseRes).filter((e) => !e.hello).at(-1);
    assert.equal(evWb.lessonId, 'l-a');
    assert.equal(evWb.sessionId, 'sess-A');
    assert.deepEqual(evWb.notify, { kind: 'workbench', lessonId: 'l-a', title: '课A', targetTab: 'code' });

    // update_section：notify kind=section，title 取返回 lesson.title。
    const sec = await updateSection.execute(
      { lessonId: 'l-a', section: { id: 's2', title: '新块', content: '新模块正文内容，用来验证按需展开写回。' } },
      { agent: { id: 'sess-A' } }
    );
    assert.equal(sec.ok, true);
    const evSec = parseSseData(sseRes).filter((e) => !e.hello).at(-1);
    assert.equal(evSec.lessonId, 'l-a');
    assert.equal(evSec.sessionId, 'sess-A');
    assert.deepEqual(evSec.notify, { kind: 'section', lessonId: 'l-a', title: '课A' });

    // 画像两工具：lessonId=null，sessionId 沿用，notify kind=profile-draft / profile。
    await propose.execute({ summary: '画像精简草稿' }, { agent: { id: 'sess-A' } });
    const evDraft = parseSseData(sseRes).filter((e) => !e.hello).at(-1);
    assert.equal(evDraft.lessonId, null);
    assert.equal(evDraft.sessionId, 'sess-A');
    assert.deepEqual(evDraft.notify, { kind: 'profile-draft' });

    await updateProfile.execute({ addWeakness: '量化' }, { agent: { id: 'sess-A' } });
    const evProfile = parseSseData(sseRes).filter((e) => !e.hello).at(-1);
    assert.equal(evProfile.lessonId, null);
    assert.equal(evProfile.sessionId, 'sess-A');
    assert.deepEqual(evProfile.notify, { kind: 'profile' });

    // request_start：pendingStart 带 sessionId；/state 只给本会话；SSE 带 sessionId 无 notify。
    const started = await start.execute({ title: '新开课', projectType: '插件', hint: 'h' }, { agent: { id: 'sess-A' } });
    assert.equal(started.ok, true);
    const evStart = parseSseData(sseRes).filter((e) => !e.hello).at(-1);
    assert.equal(evStart.lessonId, null);
    assert.equal(evStart.sessionId, 'sess-A');
    assert.equal('notify' in evStart, false);

    const pendingA = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-A` });
    assert.equal(pendingA.body.pendingStart.title, '新开课');
    assert.equal(pendingA.body.pendingStart.sessionId, 'sess-A');
    const pendingB = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-B` });
    assert.equal(pendingB.body.pendingStart, null);
    const pendingEmpty = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=` });
    assert.equal(pendingEmpty.body.pendingStart, null);
    const pendingLegacy = await env.callRoute({ method: 'GET', url: `${API}/state` });
    assert.equal(pendingLegacy.body.pendingStart.title, '新开课');

    // 显式 lessonId：会话 B 也能临时打开 l-a；不存在的课不会冒充。
    const pinned = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-B&lessonId=l-a` });
    assert.equal(pinned.body.currentLesson.lessonId, 'l-a');
    const missing = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-B&lessonId=no-such-lesson` });
    assert.equal(missing.body.currentLesson, null);

    // 会话 A 在写工作台后仍绑定 l-a（未被别的课覆盖）；会话 B 仍绑定 l-b。
    const stateA2 = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-A` });
    assert.equal(stateA2.body.currentLesson.lessonId, 'l-a');
    const stateB = await env.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-B` });
    assert.equal(stateB.body.currentLesson.lessonId, 'l-b', '会话 A 的操作不影响会话 B 绑定的课');
  } finally {
    sseReq.emit('close');
    await env.cleanup();
  }
});
