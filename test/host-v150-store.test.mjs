// v1.5.0：host × 真实 store 集成测试（framework 工具、/frameworks 路由、/state.frameworks、
// request_start → pendingStart、render frameworkId 落盘与摘要）。全部用临时目录，不碰用户数据。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createStore } from '../lib/store.js';
import { buildTools, createHttpHandler, SKILL_BODY } from '../lib/index.js';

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

async function createRealFixture() {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-host-v150-'));
  const dataDir = path.join(tmpRoot, 'data');
  const profilePath = path.join(tmpRoot, 'gemini', 'learner-profile.md');
  const notesDir = path.join(tmpRoot, 'gemini', 'notes');
  const store = createStore({ dataDir, profilePath, notesDir });

  const broadcasts = [];
  const pendingStarts = new Map();
  const broadcastUpdate = (...args) => { broadcasts.push(args); };
  const tools = buildTools({ store, broadcastUpdate, pendingStarts });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

  const handler = createHttpHandler({
    store,
    broadcastUpdate,
    getPendingStart: (sid) => {
      if (sid) return pendingStarts.get(sid) || null;
      let latest = null;
      for (const value of pendingStarts.values()) {
        if (!latest || Date.parse(value.createdAt) > Date.parse(latest.createdAt)) latest = value;
      }
      return latest;
    },
    getRevision: () => broadcasts.length,
  });

  async function http({ method = 'GET', route, body } = {}) {
    const res = makeRes();
    await handler(makeReq({
      method,
      url: `${API}${route}`,
      headers: { host: HOST, ...(method === 'GET' ? {} : { 'content-type': 'application/json' }) },
      ...(body !== undefined ? { body } : {}),
    }), res);
    return { status: res.status, body: res.json() };
  }

  return {
    tmpRoot, dataDir, store, byName, handler, http, broadcasts, pendingStarts,
    cleanup: () => fs.rm(tmpRoot, { recursive: true, force: true }),
  };
}

const GUIDE = '先给一个钩子，再讲一句话直觉，然后说明为什么需要它、核心机制是什么，配一个不超过 15 字的日常类比；接着给正例和反例，点出最常见的误区，最后出 2 道自测题并给答案。每一块控制在 80–160 字，短句分段，别堆术语；pitch 用客户视角，overview 用 3–5 步图解，sections 按阶段顺序推进，defaultDepth 决定深浅。'.repeat(2);

function userFramework(overrides = {}) {
  return {
    id: 'paper',
    name: '论文精读',
    icon: '📄',
    description: '把一篇论文拆到能复述',
    subjectKind: 'other',
    defaultDepth: 'L3',
    guide: GUIDE,
    stages: [
      { name: '摘要', goal: '一句话抓问题和结论' },
      { name: '方法', goal: '看懂证据怎么来' },
      { name: '复述', goal: '用自己的话讲一遍' },
    ],
    ...overrides,
  };
}

test('真实 store：framework 工具 list/get/create/update/delete 全流程（落盘 + buildState.frameworks）', async () => {
  const f = await createRealFixture();
  try {
    const fwTool = f.byName.custom_learning_framework;

    // list：4 个内置，摘要无 guide。
    const list = await fwTool.execute({ action: 'list' }, {});
    assert.equal(list.ok, true);
    const builtin = JSON.parse(list.text);
    assert.deepEqual(builtin.map((x) => x.id), ['project', 'concept', 'book', 'classroom']);
    for (const item of builtin) {
      assert.equal(item.builtin, true);
      assert.equal(typeof item.name, 'string');
      assert.equal('guide' in item, false, 'list 应为摘要（不含 guide）');
    }

    // get 内置：完整 guide 与 stages。
    const gotProject = await fwTool.execute({ action: 'get', id: 'project' }, {});
    assert.equal(gotProject.ok, true);
    const project = JSON.parse(gotProject.text);
    assert.equal(project.id, 'project');
    assert.equal(project.builtin, true);
    assert.equal(project.defaultDepth, 'L2');
    assert.ok(project.guide.length >= 300, `内置 guide 应 ≥300 字，实际 ${project.guide.length}`);
    assert.ok(Array.isArray(project.stages) && project.stages.length >= 4 && project.stages.length <= 8, '内置 stages 应 4–8 个');
    assert.ok(project.stages.every((s) => s.name && s.goal));

    // get 不存在 / 缺 id。
    const missing = await fwTool.execute({ action: 'get', id: 'nope' }, {});
    assert.equal(missing.ok, false);
    assert.match(missing.text, /没有这个框架：nope/);
    assert.equal((await fwTool.execute({ action: 'get' }, {})).ok, false);

    // create：写入用户框架（args.id 补 framework.id）。
    const raw = userFramework();
    delete raw.id;
    const created = await fwTool.execute({ action: 'create', id: 'paper', framework: raw }, { agent: { id: 'sess-fw' } });
    assert.equal(created.ok, true);
    assert.match(created.text, /已保存框架「论文精读」（id=paper）/);
    assert.match(created.text, /开始界面可选/);
    assert.equal(f.broadcasts.length, 1, 'create 保存后广播一次');
    assert.equal(f.broadcasts[0].length, 0, 'framework 广播不带 lessonId/notify');

    const file = JSON.parse(await fs.readFile(path.join(f.dataDir, 'frameworks', 'paper.json'), 'utf8'));
    assert.equal(file.id, 'paper');
    assert.equal(file.name, '论文精读');
    assert.equal(file.builtin, false);
    assert.equal(file.icon, '📄');
    assert.equal(file.subjectKind, 'other');
    assert.equal(file.defaultDepth, 'L3');
    assert.equal(file.guide, GUIDE);
    assert.deepEqual(file.stages, raw.stages);
    assert.ok(!Number.isNaN(Date.parse(file.createdAt)));
    assert.ok(!Number.isNaN(Date.parse(file.updatedAt)));
    const firstCreatedAt = file.createdAt;

    // get 用户框架：完整内容。
    const gotPaper = JSON.parse((await fwTool.execute({ action: 'get', id: 'paper' }, {})).text);
    assert.equal(gotPaper.id, 'paper');
    assert.equal(gotPaper.builtin, false);
    assert.equal(gotPaper.guide, GUIDE);
    assert.deepEqual(gotPaper.stages, raw.stages);

    // list：内置在前 + 用户在后；摘要。
    const list2 = JSON.parse((await fwTool.execute({ action: 'list' }, {})).text);
    assert.deepEqual(list2.map((x) => x.id), ['project', 'concept', 'book', 'classroom', 'paper']);
    assert.equal(list2[4].builtin, false);
    assert.equal('guide' in list2[4], false);

    // buildState().frameworks 反映摘要。
    const built = await f.store.buildState();
    assert.deepEqual(built.frameworks.map((x) => x.id), ['project', 'concept', 'book', 'classroom', 'paper']);
    assert.equal(built.frameworks[4].builtin, false);

    // update：保留 createdAt，更新 updatedAt 与字段。
    await new Promise((r) => setTimeout(r, 5));
    const updatedRaw = userFramework({ description: '更新后的说明', guide: `${GUIDE} 再补一句：每块结尾给一句人话总结。` });
    const updated = await fwTool.execute({ action: 'update', framework: updatedRaw }, {});
    assert.equal(updated.ok, true);
    assert.equal(f.broadcasts.length, 2, 'update 保存后广播一次');
    const file2 = JSON.parse(await fs.readFile(path.join(f.dataDir, 'frameworks', 'paper.json'), 'utf8'));
    assert.equal(file2.createdAt, firstCreatedAt, 'update 保留 createdAt');
    assert.ok(Date.parse(file2.updatedAt) >= Date.parse(firstCreatedAt));
    assert.equal(file2.description, '更新后的说明');
    assert.ok(file2.guide.endsWith('每块结尾给一句人话总结。'));

    // 内置 id 不可覆盖、不可删除；失败不广播、不改文件。
    const overwrite = await fwTool.execute({ action: 'update', framework: userFramework({ id: 'project' }) }, {});
    assert.equal(overwrite.ok, false);
    assert.match(overwrite.text, /内置框架不可覆盖/);
    assert.equal(f.broadcasts.length, 2);
    assert.equal(JSON.parse((await fwTool.execute({ action: 'get', id: 'project' }, {})).text).name, '项目拆解');

    const deleteBuiltin = await fwTool.execute({ action: 'delete', id: 'book' }, {});
    assert.equal(deleteBuiltin.ok, false);
    assert.match(deleteBuiltin.text, /内置框架不可删除/);
    assert.equal(f.broadcasts.length, 2);

    // 非法框架（空 guide）→ ok:false，不落盘、不广播。
    const bad = await fwTool.execute({ action: 'create', id: 'bad', framework: userFramework({ id: 'bad', guide: '' }) }, {});
    assert.equal(bad.ok, false);
    assert.equal(f.broadcasts.length, 2);
    await assert.rejects(() => fs.readFile(path.join(f.dataDir, 'frameworks', 'bad.json'), 'utf8'));

    // delete 用户框架：文件删除 + 广播；再删 → 不存在。
    const del = await fwTool.execute({ action: 'delete', id: 'paper' }, {});
    assert.equal(del.ok, true);
    assert.match(del.text, /已删除框架：paper/);
    assert.equal(f.broadcasts.length, 3);
    await assert.rejects(() => fs.readFile(path.join(f.dataDir, 'frameworks', 'paper.json'), 'utf8'));
    const delAgain = await fwTool.execute({ action: 'delete', id: 'paper' }, {});
    assert.equal(delAgain.ok, false);
    assert.match(delAgain.text, /没有这个框架：paper/);
    assert.equal(f.broadcasts.length, 3);

    const list3 = JSON.parse((await fwTool.execute({ action: 'list' }, {})).text);
    assert.deepEqual(list3.map((x) => x.id), ['project', 'concept', 'book', 'classroom']);
  } finally {
    await f.cleanup();
  }
});

test('真实 store：GET/POST /frameworks 与 /frameworks/delete（/state.frameworks 摘要、错误不广播不落盘）', async () => {
  const f = await createRealFixture();
  try {
    // /state.frameworks 为摘要（4 内置，无 guide）。
    const state = await f.http({ route: '/state' });
    assert.equal(state.status, 200);
    assert.equal(state.body.ok, true);
    assert.equal(state.body.frameworks.length, 4);
    assert.deepEqual(state.body.frameworks.map((x) => x.id), ['project', 'concept', 'book', 'classroom']);
    for (const item of state.body.frameworks) {
      assert.equal(item.builtin, true);
      assert.equal('guide' in item, false);
    }

    // GET /frameworks?id= 返回完整框架（复制/编辑 UI 用）。
    const got = await f.http({ route: '/frameworks?id=project' });
    assert.equal(got.status, 200);
    assert.equal(got.body.ok, true);
    assert.equal(got.body.framework.id, 'project');
    assert.ok(got.body.framework.guide.length >= 300);
    assert.ok(got.body.framework.stages.length >= 4);
    assert.equal(got.body.framework.builtin, true);

    const gotMissing = await f.http({ route: '/frameworks?id=nope' });
    assert.equal(gotMissing.status, 200);
    assert.equal(gotMissing.body.ok, false);
    assert.match(gotMissing.body.error, /没有这个框架：nope/);

    // POST /frameworks：保存用户框架并广播。
    const created = await f.http({ method: 'POST', route: '/frameworks', body: { framework: userFramework({ id: 'notes', name: '笔记法' }) } });
    assert.equal(created.status, 200);
    assert.equal(created.body.ok, true);
    assert.equal(created.body.framework.id, 'notes');
    assert.equal(created.body.framework.name, '笔记法');
    assert.equal(created.body.framework.builtin, false);
    assert.deepEqual(created.body.warnings, []);
    assert.equal(f.broadcasts.length, 1);
    const notesFile = JSON.parse(await fs.readFile(path.join(f.dataDir, 'frameworks', 'notes.json'), 'utf8'));
    assert.equal(notesFile.id, 'notes');
    assert.equal(notesFile.guide, GUIDE);

    // /state 立刻反映（供客户端框架 chips）。
    const state2 = await f.http({ route: '/state' });
    assert.deepEqual(state2.body.frameworks.map((x) => x.id), ['project', 'concept', 'book', 'classroom', 'notes']);
    assert.equal(state2.body.frameworks[4].builtin, false);
    assert.equal('guide' in state2.body.frameworks[4], false);

    // 内置不可覆盖：200 ok:false、不广播、内置内容不变。
    const overwrite = await f.http({ method: 'POST', route: '/frameworks', body: { framework: userFramework({ id: 'project' }) } });
    assert.equal(overwrite.status, 200);
    assert.equal(overwrite.body.ok, false);
    assert.match(overwrite.body.error, /内置框架不可覆盖/);
    assert.equal(f.broadcasts.length, 1);
    const stillBuiltin = await f.store.getFramework('project');
    assert.equal(stillBuiltin.name, '项目拆解');
    assert.equal(stillBuiltin.builtin, true);

    // 非法框架（空 guide）：200 ok:false、不落盘、不广播。
    const invalid = await f.http({ method: 'POST', route: '/frameworks', body: { framework: userFramework({ id: 'bad', guide: '' }) } });
    assert.equal(invalid.status, 200);
    assert.equal(invalid.body.ok, false);
    assert.ok(typeof invalid.body.error === 'string' && invalid.body.error.length > 0);
    assert.equal(f.broadcasts.length, 1);
    await assert.rejects(() => fs.readFile(path.join(f.dataDir, 'frameworks', 'bad.json'), 'utf8'));

    // delete：用户 true + 广播；不存在 false 不广播；内置 throw → ok:false 不广播。
    const del = await f.http({ method: 'POST', route: '/frameworks/delete', body: { id: 'notes' } });
    assert.equal(del.status, 200);
    assert.deepEqual(del.body, { ok: true, deleted: true });
    assert.equal(f.broadcasts.length, 2);
    const state3 = await f.http({ route: '/state' });
    assert.deepEqual(state3.body.frameworks.map((x) => x.id), ['project', 'concept', 'book', 'classroom']);

    const delMissing = await f.http({ method: 'POST', route: '/frameworks/delete', body: { id: 'notes' } });
    assert.equal(delMissing.status, 200);
    assert.deepEqual(delMissing.body, { ok: true, deleted: false });
    assert.equal(f.broadcasts.length, 2);

    const delBuiltin = await f.http({ method: 'POST', route: '/frameworks/delete', body: { id: 'project' } });
    assert.equal(delBuiltin.status, 200);
    assert.equal(delBuiltin.body.ok, false);
    assert.match(delBuiltin.body.error, /内置框架不可删除/);
    assert.equal(f.broadcasts.length, 2);
    assert.ok(await f.store.getFramework('project'));
  } finally {
    await f.cleanup();
  }
});

test('真实 store：request_start mode/frameworkId → pendingStart；render frameworkId 落盘并进摘要', async () => {
  const f = await createRealFixture();
  try {
    const start = f.byName.custom_learning_request_start;
    const render = f.byName.custom_learning_render;

    const r = await start.execute(
      { title: '概念速学 · 缓存一致性', projectType: '概念 · 缓存一致性', hint: '讲讲缓存一致性', mode: 'direct', frameworkId: 'concept' },
      { agent: { id: 'sess-v150' } }
    );
    assert.equal(r.ok, true);
    const pending = f.pendingStarts.get('sess-v150');
    assert.equal(pending.mode, 'direct');
    assert.equal(pending.frameworkId, 'concept');
    assert.equal(pending.sessionId, 'sess-v150');

    // /state 会话作用域带出 pendingStart 的 mode/frameworkId。
    const scoped = await f.http({ route: '/state?sessionId=sess-v150' });
    assert.equal(scoped.status, 200);
    assert.equal(scoped.body.pendingStart.mode, 'direct');
    assert.equal(scoped.body.pendingStart.frameworkId, 'concept');
    const other = await f.http({ route: '/state?sessionId=other' });
    assert.equal(other.body.pendingStart, null);

    // render 带 frameworkId：保存进 lesson，摘要与落盘都有。
    const rendered = await render.execute(
      {
        lessonId: 'lesson-concept',
        title: '概念速学 · 缓存一致性',
        projectType: '概念 · 缓存一致性',
        frameworkId: 'concept',
        depth: 'L2',
        pitch: { painPoint: '以前总说不清', whatItDoes: '把这套机制讲成能复述的课', highlights: [{ icon: '💡', title: '一句话直觉', desc: '先懂再记' }] },
        overview: { oneLiner: '缓存一致性就是让多份副本看起来像一份。' },
        sections: [{ id: 's1', title: '一句话直觉', content: '缓存是常用的东西放近一点；一致性是放多份时别互相打架。' }],
      },
      { agent: { id: 'sess-v150' } }
    );
    assert.equal(rendered.ok, true);
    assert.equal(f.pendingStarts.size, 0, '主课 render 成功后只清本会话的 pendingStart');

    const lessonFile = JSON.parse(await fs.readFile(path.join(f.dataDir, 'lessons', 'lesson-concept.json'), 'utf8'));
    assert.equal(lessonFile.frameworkId, 'concept');
    const state = await f.store.buildState('lesson-concept');
    assert.equal(state.currentLesson.lessonId, 'lesson-concept');
    assert.equal(state.currentLesson.frameworkId, 'concept');
    assert.equal(state.lessonsIndex.find((x) => x.lessonId === 'lesson-concept').frameworkId, 'concept');

    // 不带 frameworkId 的旧式 render：frameworkId 落 null，摘要仍带字段。
    const plain = await render.execute(
      { lessonId: 'lesson-plain', title: '默认项目课', pitch: { painPoint: 'p', whatItDoes: 'w', highlights: [{ title: 't', desc: 'd' }] }, overview: { oneLiner: 'o' }, sections: [{ id: 's1', title: '块', content: '这是一段课程正文，用来验证没有 frameworkId 的旧式 render。'.repeat(2) }] },
      { agent: { id: 'sess-v150' } }
    );
    assert.equal(plain.ok, true);
    const plainState = await f.store.buildState('lesson-plain');
    assert.equal(plainState.currentLesson.frameworkId, null);
    const plainIndex = plainState.lessonsIndex.find((x) => x.lessonId === 'lesson-plain');
    assert.ok(plainIndex, 'lessonsIndex 应含旧式课程');
    assert.equal(plainIndex.frameworkId, null);

    // SKILL 与工具清单同步（工具能读到真实框架供 skill 规则使用）。
    assert.ok(SKILL_BODY.includes('framework=<id>'));
    assert.ok(SKILL_BODY.includes('custom_learning_framework'));
  } finally {
    await f.cleanup();
  }
});
