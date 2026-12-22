// v1.5.0：host 契约测试（VERSION、第 11 个工具 custom_learning_framework、/frameworks 路由、
// request_start mode/frameworkId 归一化、render frameworkId、SKILL 三新节与 whenToUse）。
// 工具/路由层用 stub store，不依赖真实 store 实现；真实 store 集成见 host-v150-store.test.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { apply, buildTools, createHttpHandler, OK_OUTPUT, SKILL_BODY, VERSION } from '../lib/index.js';
import { measureToolChars, measureRegisterToolChars, RENDER_BUDGET, TOTAL_BUDGET, EXPECTED_TOOLS } from './measure-tools.mjs';

const HOST = '127.0.0.1:50416';
const API = '/api/custom-learning';
const FRAMEWORK_TOOL = 'custom_learning_framework';

function makeHarness(store, extra = {}) {
  const broadcasts = [];
  const sessions = [];
  const tools = buildTools({
    store,
    broadcastUpdate: (...args) => broadcasts.push(args),
    onSession: (sid) => sessions.push(sid),
    ...extra,
  });
  return { tools, byName: Object.fromEntries(tools.map((t) => [t.name, t])), broadcasts, sessions };
}

function makeRes() {
  return {
    status: 0,
    headers: {},
    chunks: [],
    ended: false,
    writeHead(s, h = {}) { this.status = s; this.headers = { ...h }; return this; },
    write(c) { this.chunks.push(String(c)); return true; },
    end(c) { if (c != null) this.chunks.push(String(c)); this.ended = true; return this; },
    json() { return JSON.parse(this.chunks.join('')); },
  };
}
const jsonHeaders = (extra = {}) => ({ host: HOST, 'content-type': 'application/json', ...extra });
async function call(handler, { method = 'GET', url = `${API}/state`, headers = {}, body, rawBody } = {}) {
  const req = new Readable({ read() {} });
  req.method = method;
  req.url = url;
  req.headers = { host: HOST, ...headers };
  const payload = rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : null;
  process.nextTick(() => { if (payload != null) req.push(payload); req.push(null); });
  const res = makeRes();
  await handler(req, res);
  return { status: res.status, body: res.json() };
}

const BUILTIN_SAMPLE = {
  id: 'project', name: '项目拆解', icon: '🧭', description: '拆解一个项目', subjectKind: 'project', defaultDepth: 'L2', builtin: true,
};
const USER_SAMPLE = {
  id: 'mine', name: '我的框架', icon: '🧩', description: '自定义教法', subjectKind: 'concept', defaultDepth: 'L3',
  guide: '先讲钩子，再讲直觉。'.repeat(30), stages: [{ name: '钩子', goal: '引起兴趣' }], builtin: false,
};

function makeFrameworkStore() {
  const calls = { list: 0, get: [], save: [], del: [] };
  return {
    calls,
    async listFrameworks() {
      calls.list += 1;
      return [BUILTIN_SAMPLE, { id: 'mine', name: '我的框架', icon: '🧩', description: '自定义教法', subjectKind: 'concept', defaultDepth: 'L3', builtin: false }];
    },
    async getFramework(id) {
      calls.get.push(id);
      if (id === 'project') return { ...BUILTIN_SAMPLE, guide: '项目拆解 guide', stages: [{ name: '钩子', goal: '引起兴趣' }] };
      if (id === 'mine') return { ...USER_SAMPLE };
      return null;
    },
    async saveFramework(raw) {
      calls.save.push(raw);
      if (!raw || !raw.id) throw new Error('框架 id 不合法：需要小写英文/数字');
      if (raw.id === 'project' || raw.id === 'concept' || raw.id === 'book' || raw.id === 'classroom') {
        throw new Error('内置框架不可覆盖，请用新 id（可复制为新框架）');
      }
      return {
        framework: { ...raw, builtin: false, createdAt: '2026-12-21T00:00:00.000Z', updatedAt: '2026-12-21T00:00:00.000Z' },
        warnings: [],
      };
    },
    async deleteFramework(id) {
      calls.del.push(id);
      if (id === 'project' || id === 'concept' || id === 'book' || id === 'classroom') throw new Error('内置框架不可删除');
      return id === 'mine';
    },
  };
}

// ---------------------------------------------------------------------------
// 版本 / 工具清单 / 预算
// ---------------------------------------------------------------------------

test('v1.5.0 行为不回归：VERSION 升到 1.5.2，共 11 个工具，第 11 个是 custom_learning_framework，预算仍 ≤6200', async (t) => {
  assert.equal(VERSION, '1.5.2');
  assert.equal(EXPECTED_TOOLS, 11);
  assert.equal(TOTAL_BUDGET, 6200);
  assert.equal(RENDER_BUDGET, 2400);

  const { tools } = makeHarness({});
  assert.equal(tools.length, 11);
  assert.equal(tools[10].name, FRAMEWORK_TOOL);
  assert.equal(tools[10].output, OK_OUTPUT);
  assert.equal(tools[9].name, 'custom_learning_workbench', 'workbench 仍是第 10 个工具（不挪位）');
  for (const tool of tools) assert.equal(tool.output, OK_OUTPUT, `${tool.name} 应沿用 OK_OUTPUT`);

  const source = await fs.readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
  const m = measureToolChars(source);
  const alt = measureRegisterToolChars(source);
  t.diagnostic(`v1.5.1 tools: name→output=${m.total}, register→output=${alt.total}, framework=${m.tools.find((x) => x.name === FRAMEWORK_TOOL)?.chars}`);
  assert.equal(m.count, 11);
  assert.equal(alt.count, 11);
  assert.ok(m.render <= RENDER_BUDGET, `render ${m.render} > ${RENDER_BUDGET}`);
  assert.ok(m.total <= TOTAL_BUDGET, `total ${m.total} > ${TOTAL_BUDGET}`);
  assert.ok(alt.total <= TOTAL_BUDGET, `register total ${alt.total} > ${TOTAL_BUDGET}`);
  assert.ok(m.tools.find((x) => x.name === FRAMEWORK_TOOL)?.chars > 0);
});

// ---------------------------------------------------------------------------
// custom_learning_framework schema
// ---------------------------------------------------------------------------

test('v1.5.0：framework 参数 schema（action 枚举、id、framework 必填 name/guide、stages 必填 name）', () => {
  const { byName } = makeHarness({});
  const tool = byName[FRAMEWORK_TOOL];
  assert.equal(tool.description, '读取/新建/更新/删除学习框架（教学法模板）；规则见 skill。');
  const p = tool.parameters;
  assert.equal(p.type, 'object');
  assert.deepEqual(p.required, ['action']);
  assert.deepEqual(Object.keys(p.properties), ['action', 'id', 'framework']);
  assert.equal(p.properties.action.type, 'string');
  assert.deepEqual(p.properties.action.enum, ['list', 'get', 'create', 'update', 'delete']);
  assert.equal(p.properties.id.type, 'string');

  const fw = p.properties.framework;
  assert.equal(fw.type, 'object');
  assert.deepEqual(fw.required, ['name', 'guide']);
  assert.deepEqual(Object.keys(fw.properties), ['id', 'name', 'icon', 'description', 'subjectKind', 'defaultDepth', 'guide', 'stages']);
  for (const key of ['id', 'name', 'icon', 'description', 'subjectKind', 'defaultDepth', 'guide']) {
    assert.equal(fw.properties[key].type, 'string');
  }
  assert.equal(fw.properties.stages.type, 'array');
  assert.deepEqual(fw.properties.stages.items.required, ['name']);
  assert.equal(fw.properties.stages.items.properties.name.type, 'string');
  assert.equal(fw.properties.stages.items.properties.goal.type, 'string');
});

// ---------------------------------------------------------------------------
// custom_learning_framework execute
// ---------------------------------------------------------------------------

test('v1.5.0：framework list / get（返回 JSON；缺 id、没有的框架 → ok:false）', async () => {
  const store = makeFrameworkStore();
  const h = makeHarness(store);

  const list = await h.byName[FRAMEWORK_TOOL].execute({ action: 'list' }, { agent: { id: 'sess-fw' } });
  assert.equal(list.ok, true);
  const parsed = JSON.parse(list.text);
  assert.ok(Array.isArray(parsed));
  assert.equal(parsed[0].id, 'project');
  assert.equal(parsed[0].builtin, true);
  assert.equal(parsed[1].builtin, false);
  assert.equal(store.calls.list, 1);

  const got = await h.byName[FRAMEWORK_TOOL].execute({ action: 'get', id: 'mine' }, {});
  assert.equal(got.ok, true);
  const full = JSON.parse(got.text);
  assert.equal(full.id, 'mine');
  assert.equal(full.guide, USER_SAMPLE.guide);
  assert.equal(full.stages[0].name, '钩子');

  const builtin = await h.byName[FRAMEWORK_TOOL].execute({ action: 'get', id: 'project' }, {});
  assert.equal(builtin.ok, true);
  assert.match(JSON.parse(builtin.text).guide, /项目拆解 guide/);

  const missing = await h.byName[FRAMEWORK_TOOL].execute({ action: 'get', id: 'nope' }, {});
  assert.equal(missing.ok, false);
  assert.match(missing.text, /没有这个框架：nope/);

  const noId = await h.byName[FRAMEWORK_TOOL].execute({ action: 'get' }, {});
  assert.equal(noId.ok, false);
  assert.match(noId.text, /缺少框架 id/);
  assert.deepEqual(h.sessions, ['sess-fw']);
  assert.deepEqual(h.broadcasts, []);
});

test('v1.5.0：framework create/update 走 store.saveFramework（可补 args.id），保存后 broadcastUpdate 且无 notify', async () => {
  const store = makeFrameworkStore();
  const h = makeHarness(store);

  // create：framework 缺 id，用 args.id 补上。
  const raw = { name: '论文精读', icon: '📄', description: '论文拆解', subjectKind: 'other', defaultDepth: 'L4', guide: '先读摘要再拆方法。'.repeat(40), stages: [{ name: '摘要', goal: '抓问题' }, { name: '方法', goal: '看证据' }] };
  const created = await h.byName[FRAMEWORK_TOOL].execute({ action: 'create', id: 'paper', framework: raw }, { agent: { id: 'sess-create' } });
  assert.equal(created.ok, true);
  assert.match(created.text, /已保存框架「论文精读」（id=paper）/);
  assert.match(created.text, /开始界面可选/);
  assert.equal(store.calls.save.length, 1);
  assert.equal(store.calls.save[0].id, 'paper');
  assert.equal(store.calls.save[0].name, '论文精读');
  assert.equal(store.calls.save[0].stages.length, 2);
  assert.deepEqual(h.broadcasts, [[]], '保存后广播一次且不带 lessonId/notify');

  // update：framework 自带 id，原样交给 store.saveFramework。
  const updatedRaw = { ...USER_SAMPLE, description: '更新后的说明' };
  const updated = await h.byName[FRAMEWORK_TOOL].execute({ action: 'update', id: 'ignored', framework: updatedRaw }, {});
  assert.equal(updated.ok, true);
  assert.match(updated.text, /已保存框架「我的框架」（id=mine）/);
  assert.equal(store.calls.save[1].id, 'mine');
  assert.equal(store.calls.save[1].description, '更新后的说明');
  assert.equal(h.broadcasts.length, 2);
  assert.deepEqual(h.sessions, ['sess-create']);

  // 缺 framework → ok:false，不写、不广播。
  const noFw = await h.byName[FRAMEWORK_TOOL].execute({ action: 'create', id: 'x' }, {});
  assert.equal(noFw.ok, false);
  assert.equal(store.calls.save.length, 2);
  assert.equal(h.broadcasts.length, 2);

  // 内置 id → store 拒绝，ok:false 且不广播。
  const builtin = await h.byName[FRAMEWORK_TOOL].execute({ action: 'update', framework: { ...USER_SAMPLE, id: 'project' } }, {});
  assert.equal(builtin.ok, false);
  assert.match(builtin.text, /内置框架不可覆盖/);
  assert.equal(h.broadcasts.length, 2);

  // 非法 id（缺 id）→ store 抛错 → ok:false。
  const bad = await h.byName[FRAMEWORK_TOOL].execute({ action: 'create', framework: { name: '无 id', guide: 'g' } }, {});
  assert.equal(bad.ok, false);
  assert.match(bad.text, /框架 id 不合法/);
  assert.equal(h.broadcasts.length, 2);
});

test('v1.5.0：framework delete（用户 true 广播；不存在 ok:false 不广播；内置 throw → ok:false；未知 action）', async () => {
  const store = makeFrameworkStore();
  const h = makeHarness(store);

  const del = await h.byName[FRAMEWORK_TOOL].execute({ action: 'delete', id: 'mine' }, {});
  assert.equal(del.ok, true);
  assert.match(del.text, /已删除框架：mine/);
  assert.deepEqual(store.calls.del, ['mine']);
  assert.deepEqual(h.broadcasts, [[]]);

  const missing = await h.byName[FRAMEWORK_TOOL].execute({ action: 'delete', id: 'nope' }, {});
  assert.equal(missing.ok, false);
  assert.match(missing.text, /没有这个框架：nope/);
  assert.equal(h.broadcasts.length, 1);

  const builtin = await h.byName[FRAMEWORK_TOOL].execute({ action: 'delete', id: 'project' }, {});
  assert.equal(builtin.ok, false);
  assert.match(builtin.text, /内置框架不可删除/);
  assert.equal(h.broadcasts.length, 1);

  const noId = await h.byName[FRAMEWORK_TOOL].execute({ action: 'delete' }, {});
  assert.equal(noId.ok, false);
  assert.match(noId.text, /缺少框架 id/);

  const unknown = await h.byName[FRAMEWORK_TOOL].execute({ action: 'rename', id: 'mine' }, {});
  assert.equal(unknown.ok, false);
  assert.match(unknown.text, /未知 action：rename/);
  assert.equal(h.broadcasts.length, 1);
});

// ---------------------------------------------------------------------------
// custom_learning_request_start：mode / frameworkId 归一化
// ---------------------------------------------------------------------------

test('v1.5.0：request_start 参数与描述（mode 枚举 course|direct|profile、frameworkId、旧字段保留）', () => {
  const { byName } = makeHarness({});
  const tool = byName.custom_learning_request_start;
  assert.match(tool.description, /模式/);
  assert.match(tool.description, /框架/);
  const p = tool.parameters;
  assert.equal(p.type, 'object');
  assert.deepEqual(p.required, ['title']);
  assert.deepEqual(Object.keys(p.properties), ['title', 'projectType', 'hint', 'mode', 'frameworkId']);
  assert.equal(p.properties.title.type, 'string');
  assert.equal(p.properties.projectType.type, 'string');
  assert.equal(p.properties.hint.type, 'string');
  assert.equal(p.properties.mode.type, 'string');
  assert.deepEqual(p.properties.mode.enum, ['course', 'direct', 'profile']);
  assert.equal(p.properties.frameworkId.type, 'string');
});

test('v1.5.0：request_start mode/frameworkId 归一化并写入 pendingStart（保留旧字段）', async () => {
  const pendingStarts = new Map();
  const h = makeHarness({}, { pendingStarts });
  const start = h.byName.custom_learning_request_start;

  // 合法 mode + frameworkId。
  const r1 = await start.execute({ title: '书 · 《人类简史》', projectType: '书籍 · 《人类简史》', hint: '讲书', mode: 'direct', frameworkId: 'book' }, { agent: { id: 'sess-a' } });
  assert.equal(r1.ok, true);
  const first = pendingStarts.get('sess-a');
  assert.equal(first.title, '书 · 《人类简史》');
  assert.equal(first.projectType, '书籍 · 《人类简史》');
  assert.equal(first.hint, '讲书');
  assert.equal(first.mode, 'direct');
  assert.equal(first.frameworkId, 'book');
  assert.equal(first.sessionId, 'sess-a');
  assert.ok(first.id.startsWith('ps-'));
  assert.ok(!Number.isNaN(Date.parse(first.createdAt)));
  assert.deepEqual(h.broadcasts[0], [null, { sessionId: 'sess-a' }]);
  assert.equal(h.broadcasts[0][1].notify, undefined);

  // 缺省 → course / project；无会话写入 __default__ key，不覆盖 sess-a。
  const r2 = await start.execute({ title: '默认开课' }, {});
  assert.equal(r2.ok, true);
  assert.equal(pendingStarts.get('__default__').mode, 'course');
  assert.equal(pendingStarts.get('__default__').frameworkId, 'project');
  assert.equal(pendingStarts.get('__default__').sessionId, '');
  assert.equal(pendingStarts.get('sess-a').title, '书 · 《人类简史》');

  // 非法 mode → course；空 frameworkId → project。
  await start.execute({ title: '非法', mode: 'bogus', frameworkId: '   ' }, {});
  assert.equal(pendingStarts.get('__default__').mode, 'course');
  assert.equal(pendingStarts.get('__default__').frameworkId, 'project');

  // 非字符串 mode / 超长 frameworkId → 回落。
  await start.execute({ title: '非字符串', mode: 123, frameworkId: 'x'.repeat(41) }, {});
  assert.equal(pendingStarts.get('__default__').mode, 'course');
  assert.equal(pendingStarts.get('__default__').frameworkId, 'project');

  // profile 合法；恰好 40 字符的 frameworkId 保留；带空白的 mode 修剪后合法。
  const fw40 = 'f'.repeat(40);
  await start.execute({ title: '边界', mode: ' profile ', frameworkId: fw40 }, {});
  assert.equal(pendingStarts.get('__default__').mode, 'profile');
  assert.equal(pendingStarts.get('__default__').frameworkId, fw40);

  // 空标题失败：不覆盖 pendingStart、不广播。
  const before = pendingStarts.get('sess-a');
  const countBefore = h.broadcasts.length;
  const blank = await start.execute({ title: '   ', mode: 'direct', frameworkId: 'concept' }, {});
  assert.equal(blank.ok, false);
  assert.equal(pendingStarts.get('sess-a'), before);
  assert.equal(h.broadcasts.length, countBefore);
});

// ---------------------------------------------------------------------------
// custom_learning_render：frameworkId schema + 透传
// ---------------------------------------------------------------------------

test('v1.5.0：render 参数新增 frameworkId（string），execute 原样传给 store.saveLesson', async () => {
  const { byName } = makeHarness({});
  const p = byName.custom_learning_render.parameters;
  assert.equal(p.properties.frameworkId.type, 'string');
  assert.ok(!(p.required || []).includes('frameworkId'), 'frameworkId 应可选');

  const calls = [];
  const store = {
    async saveLesson(args) {
      calls.push(args);
      return { lesson: { lessonId: args.lessonId || 'lesson-fw', title: args.title, parentLessonId: null, frameworkId: args.frameworkId || null }, warnings: [] };
    },
  };
  const h = makeHarness(store);
  const args = { title: '概念速学 · 缓存', projectType: '概念 · 缓存', frameworkId: 'concept', depth: 'L2', sections: [{ id: 's1', title: '直觉', content: '缓存就是常用的东西放近一点。' }] };
  const res = await h.byName.custom_learning_render.execute(args, { agent: { id: 'sess-render' } });
  assert.equal(res.ok, true);
  assert.deepEqual(calls, [args]);
  assert.equal(calls[0].frameworkId, 'concept');
  assert.equal(h.broadcasts.length, 1);
  assert.equal(h.broadcasts[0][0], 'lesson-fw');
  assert.equal(h.broadcasts[0][1].sessionId, 'sess-render');
  assert.deepEqual(h.sessions, ['sess-render']);
});

// ---------------------------------------------------------------------------
// HTTP 路由：POST /frameworks、POST /frameworks/delete
// ---------------------------------------------------------------------------

function createRouteFixture() {
  const calls = { get: [], save: [], del: [], broadcast: 0 };
  const store = {
    async getFramework(id) {
      calls.get.push(id);
      if (id === 'mine') return { ...USER_SAMPLE };
      if (id === 'project') return { ...BUILTIN_SAMPLE, guide: '项目拆解 guide', stages: [{ name: '钩子', goal: '引起兴趣' }] };
      return null;
    },
    async saveFramework(fw) {
      calls.save.push(fw);
      if (!fw || !fw.name || !fw.guide) throw new Error('框架无效');
      if (['project', 'concept', 'book', 'classroom'].includes(fw.id)) {
        throw new Error('内置框架不可覆盖，请用新 id（可复制为新框架）');
      }
      return { framework: { ...fw, builtin: false, createdAt: '2026-12-21T00:00:00.000Z', updatedAt: '2026-12-21T00:00:00.000Z' }, warnings: [] };
    },
    async deleteFramework(id) {
      calls.del.push(id);
      if (['project', 'concept', 'book', 'classroom'].includes(id)) throw new Error('内置框架不可删除');
      return id === 'mine';
    },
  };
  const handler = createHttpHandler({ store, broadcastUpdate: () => { calls.broadcast += 1; } });
  return { handler, calls };
}

test('v1.5.0：GET /frameworks?id= 只读返回完整框架（guide/stages）；不存在/缺 id → 200 ok:false', async () => {
  const { handler, calls } = createRouteFixture();

  const mine = await call(handler, { method: 'GET', url: `${API}/frameworks?id=mine` });
  assert.equal(mine.status, 200);
  assert.equal(mine.body.ok, true);
  assert.equal(mine.body.framework.id, 'mine');
  assert.equal(mine.body.framework.guide, USER_SAMPLE.guide);
  assert.deepEqual(mine.body.framework.stages, USER_SAMPLE.stages);

  const builtin = await call(handler, { method: 'GET', url: `${API}/frameworks?id=project` });
  assert.equal(builtin.status, 200);
  assert.equal(builtin.body.ok, true);
  assert.equal(builtin.body.framework.builtin, true);
  assert.match(builtin.body.framework.guide, /项目拆解 guide/);

  const missing = await call(handler, { method: 'GET', url: `${API}/frameworks?id=nope` });
  assert.equal(missing.status, 200);
  assert.equal(missing.body.ok, false);
  assert.match(missing.body.error, /没有这个框架：nope/);

  const noId = await call(handler, { method: 'GET', url: `${API}/frameworks` });
  assert.equal(noId.status, 200);
  assert.equal(noId.body.ok, false);
  assert.match(noId.body.error, /缺少框架 id/);
  assert.deepEqual(calls.get, ['mine', 'project', 'nope']);
  assert.equal(calls.broadcast, 0, '只读路由不广播');
});

test('v1.5.0：POST /frameworks 保存成功返回 framework/warnings 并广播；失败 200 ok:false 不广播', async () => {
  const { handler, calls } = createRouteFixture();
  const framework = { id: 'mine', name: '我的框架', icon: '🧩', description: '自定义', subjectKind: 'concept', defaultDepth: 'L2', guide: '先讲钩子再讲直觉。', stages: [{ name: '钩子', goal: '抓兴趣' }] };
  const ok = await call(handler, { method: 'POST', url: `${API}/frameworks`, headers: jsonHeaders(), body: { framework } });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.ok, true);
  assert.equal(ok.body.framework.id, 'mine');
  assert.equal(ok.body.framework.builtin, false);
  assert.equal(ok.body.framework.name, '我的框架');
  assert.deepEqual(ok.body.warnings, []);
  assert.equal(calls.save.length, 1);
  assert.equal(calls.save[0].id, 'mine');
  assert.equal(calls.broadcast, 1);

  // 内置 id 覆盖 → 200 ok:false + error，不广播。
  const builtin = await call(handler, { method: 'POST', url: `${API}/frameworks`, headers: jsonHeaders(), body: { framework: { ...framework, id: 'project' } } });
  assert.equal(builtin.status, 200);
  assert.equal(builtin.body.ok, false);
  assert.match(builtin.body.error, /内置框架不可覆盖/);
  assert.equal(calls.broadcast, 1);

  // 空 guide → store 拒绝 → ok:false。
  const invalid = await call(handler, { method: 'POST', url: `${API}/frameworks`, headers: jsonHeaders(), body: { framework: { id: 'bad', name: '坏框架', guide: '' } } });
  assert.equal(invalid.status, 200);
  assert.equal(invalid.body.ok, false);
  assert.match(invalid.body.error, /框架无效/);
  assert.equal(calls.broadcast, 1);
  assert.equal(calls.save.length, 3);
});

test('v1.5.0：POST /frameworks/delete 删除成功广播；不存在 deleted:false 不广播；内置 throw → ok:false', async () => {
  const { handler, calls } = createRouteFixture();

  const del = await call(handler, { method: 'POST', url: `${API}/frameworks/delete`, headers: jsonHeaders(), body: { id: 'mine' } });
  assert.equal(del.status, 200);
  assert.deepEqual(del.body, { ok: true, deleted: true });
  assert.equal(calls.broadcast, 1);

  const missing = await call(handler, { method: 'POST', url: `${API}/frameworks/delete`, headers: jsonHeaders(), body: { id: 'absent' } });
  assert.equal(missing.status, 200);
  assert.deepEqual(missing.body, { ok: true, deleted: false });
  assert.equal(calls.broadcast, 1, '未删除不应广播');

  const builtin = await call(handler, { method: 'POST', url: `${API}/frameworks/delete`, headers: jsonHeaders(), body: { id: 'project' } });
  assert.equal(builtin.status, 200);
  assert.equal(builtin.body.ok, false);
  assert.match(builtin.body.error, /内置框架不可删除/);
  assert.equal(calls.broadcast, 1);

  // 仍受来源校验：非 JSON content-type → 415。
  const noCt = await call(handler, { method: 'POST', url: `${API}/frameworks`, headers: { host: HOST }, body: { framework: {} } });
  assert.equal(noCt.status, 415);
  assert.equal(noCt.body.ok, false);
  assert.equal(calls.broadcast, 1);
});

// ---------------------------------------------------------------------------
// SKILL_BODY 三新节 + whenToUse
// ---------------------------------------------------------------------------

function sectionOf(title) {
  const marker = `\n## ${title}\n`;
  const start = SKILL_BODY.indexOf(marker);
  assert.ok(start >= 0, `SKILL_BODY 缺少章节：## ${title}`);
  const rest = SKILL_BODY.slice(start + marker.length);
  const next = rest.indexOf('\n## ');
  return next === -1 ? rest : rest.slice(0, next);
}

test('v1.5.0：SKILL_BODY 含开课模式/学习对象/学习框架与关键措辞，旧章节关键词未丢', () => {
  assert.ok(SKILL_BODY.includes('## 开课模式'));
  assert.ok(SKILL_BODY.includes('## 学习对象'));
  assert.ok(SKILL_BODY.includes('## 学习框架'));
  assert.ok(SKILL_BODY.includes('## 开课深度'));

  const mode = sectionOf('开课模式');
  for (const phrase of ['【画像直答】', '【整理知识地图】', 'custom_learning_read_profile', '直接在对话里回答/讲解', '禁止', 'custom_learning_render', 'custom_learning_workbench', 'custom_learning_propose_profile', 'custom_learning_update_profile', 'quick_note', '不要生成课程、工作台或画像草稿', '不要让用户去右侧看', '信息不足先问一句', '只调用 custom_learning_propose_profile 出草稿', '停下等用户在右侧「知识地图」审核', '只参考画像/直接回答/别用插件/别做成课程', '不调用 custom_learning_request_start']) {
    assert.ok(mode.includes(phrase), `## 开课模式 缺少：${phrase}`);
  }
  const object = sectionOf('学习对象');
  for (const phrase of ['不再假设只有“项目”', '概念：钩子 → 一句话直觉 → 为什么需要 → 核心机制/类比 → 例子与反例 → 常见误区 → 自测', '书：全书/本章地图', '课堂：大纲定位', '项目：现状/方案/注意点', '以前槽点 → 它能帮你干什么 → 3 个直观好处', 'projectType 写成“概念 · XXX”“书籍 · 《XXX》”']) {
    assert.ok(object.includes(phrase), `## 学习对象 缺少：${phrase}`);
  }
  const fw = sectionOf('学习框架');
  for (const phrase of ['framework=<id>', 'custom_learning_framework', 'action=get, id', 'guide 与 stages', '按 guide 的教法、stages 的主题顺序安排 sections', 'defaultDepth 作为未指定深度时的默认', '没有 framework → 按默认 project 规则', 'create/update', '300–600 字', 'stages ≤8 个', '**不要立刻开课**', '内置不能覆盖', '删除只删用户框架']) {
    assert.ok(fw.includes(phrase), `## 学习框架 缺少：${phrase}`);
  }
  const depth = sectionOf('开课深度');
  for (const phrase of ["mode='course'", 'frameworkId 按学习对象猜', '书→book、概念→concept、课堂→classroom、项目/代码→project', '拿不准 project', '画像直答/整理知识地图不调用 request_start']) {
    assert.ok(depth.includes(phrase), `## 开课深度 缺少：${phrase}`);
  }
  // 旧规则不回归。
  for (const phrase of ['## 七条核心铁律', '【开始课程】', '按需展开', '## 工作台', '## 预算', '## 画像读取', '【多途径画像总结】', '画像先审后存']) {
    assert.ok(SKILL_BODY.includes(phrase), `SKILL_BODY 丢了旧关键词：${phrase}`);
  }
});

test('v1.5.0：apply() 注册的 skill whenToUse 增加画像直答/整理知识地图/学习框架/框架/概念/书/课堂，旧触发词保留', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v150-skill-'));
  const captured = { tools: new Map(), skills: [], routes: [] };
  const ctx = {
    effect(fn) { return fn(); },
    tools: { register(def) { captured.tools.set(def.name, def); return () => {}; } },
    skills: { register(def) { captured.skills.push(def); return () => {}; } },
    webServer: { register() { captured.routes.push(1); return () => {}; } },
    get() { return undefined; },
  };
  const root = { inject(_deps, cb) { cb(ctx); }, get() { return undefined; } };
  try {
    apply(root, {
      dataDir: path.join(tmpRoot, 'data'),
      profilePath: path.join(tmpRoot, 'gemini', 'learner-profile.md'),
      notesDir: path.join(tmpRoot, 'gemini', 'notes'),
    });
    assert.equal(captured.tools.size, 11);
    assert.ok(captured.tools.has(FRAMEWORK_TOOL));
    assert.equal(captured.skills.length, 1);
    const skill = captured.skills[0];
    assert.equal(skill.content, SKILL_BODY);
    for (const keyword of ['画像直答', '整理知识地图', '学习框架', '框架', '概念/书/课堂', '定制化学习', '知识地图', '术语点查', '展开模块', '画像精简', '复述', '工作台', '代码辅助理解', '项目验收', '评审视角', '实现对不对', '结果对过程对不对']) {
      assert.ok(skill.whenToUse.includes(keyword), `whenToUse 缺少：${keyword}`);
    }
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
