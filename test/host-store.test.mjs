// 真实 store + 临时目录的集成测试：不触碰 ~/.dsh/custom-learning-data、~/.gemini/custom-learning。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { createStore } from '../lib/store.js';
import { apply, buildTools, createHttpHandler, OK_OUTPUT, SKILL_BODY, VERSION, CONFLICT_MESSAGE } from '../lib/index.js';

const HOST = '127.0.0.1:50416';
const TOOL_NAMES = [
  'custom_learning_render',
  'custom_learning_quick_note',
  'custom_learning_restate',
  'custom_learning_read_profile',
  'custom_learning_update_profile',
  'custom_learning_explain_terms',
  'custom_learning_update_section',
  'custom_learning_propose_profile',
  'custom_learning_request_start',
  'custom_learning_workbench',
  'custom_learning_framework',
];

function makeReq({ method = 'GET', url = '/api/custom-learning/state', headers = {}, body, rawBody } = {}) {
  const req = new Readable({ read() {} });
  req.method = method;
  req.url = url;
  req.headers = headers;
  const payload = rawBody !== undefined ? rawBody : body !== undefined ? JSON.stringify(body) : null;
  process.nextTick(() => {
    if (payload != null) req.push(payload);
    req.push(null);
  });
  return req;
}

function makeRes() {
  return {
    status: 0,
    headers: {},
    chunks: [],
    ended: false,
    writeHead(status, headers = {}) {
      this.status = status;
      this.headers = { ...headers };
      return this;
    },
    write(chunk) {
      this.chunks.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk));
      return true;
    },
    end(chunk) {
      if (chunk != null) this.chunks.push(Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk));
      this.ended = true;
      return this;
    },
    get body() {
      return this.chunks.join('');
    },
    json() {
      return JSON.parse(this.body);
    },
  };
}

async function createRealFixture() {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-host-'));
  const dataDir = path.join(tmpRoot, 'data');
  const profilePath = path.join(tmpRoot, 'gemini', 'learner-profile.md');
  const notesDir = path.join(tmpRoot, 'gemini', 'notes');
  const store = createStore({ dataDir, profilePath, notesDir });

  let revision = 0;
  const broadcasts = [];
  const sessions = [];
  const broadcastUpdate = (lessonId) => {
    revision += 1;
    broadcasts.push(lessonId);
  };
  const tools = buildTools({ store, broadcastUpdate, onSession: (sid) => sessions.push(sid) });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));

  const handler = createHttpHandler({
    store,
    broadcastUpdate,
    deliverToSession: async (sid, text) => ({ ok: true, mode: 'followup', sessionId: sid, text }),
    getRevision: () => revision,
    getLastSessionId: () => 'sess-http',
    sseClients: new Set(),
    version: VERSION,
  });

  async function http({ method = 'POST', route, body, headers = {} } = {}) {
    const req = makeReq({
      method,
      url: `/api/custom-learning${route}`,
      headers: {
        host: HOST,
        ...(method === 'GET' ? {} : { 'content-type': 'application/json' }),
        ...headers,
      },
      ...(body !== undefined ? { body } : {}),
    });
    const res = makeRes();
    await handler(req, res);
    return { status: res.status, headers: res.headers, body: res.body, json: () => JSON.parse(res.body) };
  }

  return {
    tmpRoot,
    dataDir,
    profilePath,
    notesDir,
    store,
    byName,
    handler,
    http,
    broadcasts,
    sessions,
    revision: () => revision,
    cleanup: () => fs.rm(tmpRoot, { recursive: true, force: true }),
  };
}

function createApplyMock() {
  const captured = { tools: new Map(), skills: [], routes: [], disposers: [] };
  const ctx = {
    effect(fn) {
      const dispose = fn();
      captured.disposers.push(dispose);
      return dispose;
    },
    tools: {
      register(def) {
        captured.tools.set(def.name, def);
        return () => captured.tools.delete(def.name);
      },
    },
    skills: {
      register(def) {
        captured.skills.push(def);
        return () => {};
      },
    },
    webServer: {
      register(opts) {
        captured.routes.push(opts);
        return () => {
          captured.routes.length = 0;
        };
      },
    },
    get() {
      return undefined;
    },
  };
  const root = {
    inject(_deps, cb) {
      cb(ctx);
    },
    get() {
      return undefined;
    },
  };
  return { root, captured };
}

async function callRoute(routeHandler, opts = {}) {
  const req = makeReq(opts);
  const res = makeRes();
  const done = new Promise((resolve) => {
    const originalEnd = res.end;
    res.end = function patchedEnd(chunk) {
      originalEnd.call(this, chunk);
      resolve();
      return this;
    };
  });
  routeHandler(req, res);
  await done;
  return { status: res.status, headers: res.headers, body: res.body, json: () => JSON.parse(res.body) };
}

// ---------------------------------------------------------------------------
// apply()：工具 / skill / 路由注册与真实数据落盘
// ---------------------------------------------------------------------------

test('apply()：注册 11 个工具、skill、路由；工具写入临时目录并反映到 /state', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-apply-'));
  const dataDir = path.join(tmpRoot, 'data');
  const profilePath = path.join(tmpRoot, 'gemini', 'learner-profile.md');
  const notesDir = path.join(tmpRoot, 'gemini', 'notes');
  try {
    const { root, captured } = createApplyMock();
    apply(root, { dataDir, profilePath, notesDir });

    assert.deepEqual([...captured.tools.keys()], TOOL_NAMES);
    for (const [toolName, def] of captured.tools) {
      assert.equal(def.output, OK_OUTPUT, `${toolName} 应沿用 OK_OUTPUT`);
    }
    assert.equal(captured.skills.length, 1);
    assert.equal(captured.skills[0].name, 'custom-learning');
    assert.equal(captured.skills[0].content, SKILL_BODY);
    assert.equal(captured.routes.length, 1);
    assert.equal(captured.routes[0].kind, 'prefix');
    assert.equal(captured.routes[0].path, '/api/custom-learning');

    const render = captured.tools.get('custom_learning_render');
    const rendered = await render.execute(
      {
        title: '应用级课程',
        lessonId: 'app-lesson',
        sections: [{ id: 's1', title: '块一', content: '这是一段足够长的课程正文，用来验证真实 store 写入与读取。'.repeat(2) }],
      },
      { agent: { id: 'sess-apply' } }
    );
    assert.equal(rendered.ok, true);
    assert.match(rendered.text, /《应用级课程》/);

    // 落盘到临时数据目录（index.json 仍为数组）
    const lessonFile = JSON.parse(await fs.readFile(path.join(dataDir, 'lessons', 'app-lesson.json'), 'utf8'));
    assert.equal(lessonFile.lessonId, 'app-lesson');
    assert.equal(lessonFile.schemaVersion, 2);
    const indexFile = JSON.parse(await fs.readFile(path.join(dataDir, 'index.json'), 'utf8'));
    assert.ok(Array.isArray(indexFile));
    assert.equal(indexFile[0].lessonId, 'app-lesson');
    assert.equal(indexFile[0].termNoteCount, 0);

    const route = captured.routes[0];
    const stateRes = await callRoute(route.handler, { method: 'GET', url: '/api/custom-learning/state', headers: { host: HOST } });
    assert.equal(stateRes.status, 200);
    const state = stateRes.json();
    assert.equal(state.ok, true);
    assert.equal(state.revision, 1);
    assert.equal(state.currentLesson.lessonId, 'app-lesson');
    assert.equal(state.lessonsIndex[0].lessonId, 'app-lesson');
    assert.equal(state.profilePath, profilePath);
    assert.ok(state.settings);
    assert.ok(state.profileStats);
    assert.deepEqual(state.snapshots, []);
    assert.equal(state.profileDraft, null);
    assert.equal(state.autoCompacted, null);

    const diag = await callRoute(route.handler, { method: 'GET', url: '/api/custom-learning/diagnostics', headers: { host: HOST } });
    assert.equal(diag.status, 200);
    assert.equal(diag.json().lastSessionId, 'sess-apply');
    assert.equal(diag.json().version, VERSION);
    assert.equal(diag.json().revision, 1);

    // 展开模块（update_section）写回后 /state 可见
    const updateSection = captured.tools.get('custom_learning_update_section');
    const updated = await updateSection.execute(
      { lessonId: 'app-lesson', section: { id: 's2', title: '新块', content: '新模块正文内容，用来验证按需展开写回。' } },
      {}
    );
    assert.equal(updated.ok, true);
    assert.equal(updated.text, '已更新模块「新块」');

    const state2 = (await callRoute(route.handler, { method: 'GET', url: '/api/custom-learning/state?lessonId=app-lesson', headers: { host: HOST } })).json();
    assert.equal(state2.revision, 2);
    assert.equal(state2.currentLesson.sections.length, 2);
    assert.equal(state2.currentLesson.sections[1].id, 's2');

    // 清理注册
    for (const dispose of captured.disposers.reverse()) {
      if (typeof dispose === 'function') dispose();
    }
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// render / update_section（真实 store 的 budget warnings 与展开）
// ---------------------------------------------------------------------------

test('真实 store：render 的 budget warnings、summary-only 模块与 update_section 截断', async () => {
  const f = await createRealFixture();
  try {
    const sections = (n) => Array.from({ length: n }, (_, i) => ({ id: `s${i + 1}`, title: `块${i + 1}`, content: '正文内容'.repeat(20) }));

    const standard = await f.byName.custom_learning_render.execute({ title: '标准课', lessonId: 'std-1', sections: sections(5) }, {});
    assert.equal(standard.ok, true);
    assert.ok(!standard.text.includes('提示：'), 'standard 预算 5 块不应有 warning');

    // lean 预算 5 块超上限：返回文本应带上 store 的 warning（措辞不写死）
    const lean = await f.byName.custom_learning_render.execute(
      { title: '精简课', lessonId: 'lean-1', budget: 'lean', sections: sections(5) },
      {}
    );
    assert.equal(lean.ok, true);
    assert.ok(lean.text.includes('提示：'), 'lean 预算超限应带 warnings');
    assert.ok(lean.text.length > standard.text.length, '带 warning 的文本应长于无 warning 文本');
    assert.match(lean.text, /lean/, 'warning 应指明 lean 预算');
    assert.match(lean.text, /sections/, 'warning 应指出 sections 超限');

    // 只有 summary 的模块（按需展开）：content 缺失也允许保存
    const lazy = await f.byName.custom_learning_render.execute(
      { title: '按需展开课', lessonId: 'lazy-1', sections: [{ id: 's1', title: '待展开', summary: '先看个大概' }] },
      {}
    );
    assert.equal(lazy.ok, true);
    const before = await f.store.readLesson('lazy-1');
    assert.equal(before.sections[0].summary, '先看个大概');
    assert.ok(!before.sections[0].content);

    // 展开这一块
    const expanded = await f.byName.custom_learning_update_section.execute(
      {
        lessonId: 'lazy-1',
        section: {
          id: 's1',
          title: '待展开',
          content: '展开后的正文内容。'.repeat(12),
          visualSteps: [{ id: 'v1', nodeLabel: '节点一', caption: '说明' }],
          keyPoints: ['要点一'],
        },
      },
      {}
    );
    assert.equal(expanded.ok, true);
    assert.equal(expanded.text, '已更新模块「待展开」');
    const after = await f.store.readLesson('lazy-1');
    assert.ok(after.sections[0].content.startsWith('展开后的正文内容。'));
    assert.equal(after.sections[0].visualSteps.length, 1);
    assert.deepEqual(after.sections[0].keyPoints, ['要点一']);

    // 1200 字不再截断；超过 2000 字截断并给 warning
    const okLong = await f.byName.custom_learning_update_section.execute(
      { lessonId: 'lazy-1', section: { id: 's1', title: '待展开', content: '长'.repeat(1200) } },
      {}
    );
    assert.equal(okLong.ok, true);
    assert.ok(!okLong.text.includes('截断'), '1200 字不应被截断');
    assert.equal([...(await f.store.readLesson('lazy-1')).sections[0].content].length, 1200);

    const truncated = await f.byName.custom_learning_update_section.execute(
      { lessonId: 'lazy-1', section: { id: 's1', title: '待展开', content: '长'.repeat(2050) } },
      {}
    );
    assert.equal(truncated.ok, true);
    assert.ok(truncated.text.startsWith('已更新模块「待展开」'));
    assert.match(truncated.text, /截断/, '超 2000 字应带截断 warning');
    const stored = await f.store.readLesson('lazy-1');
    assert.equal([...stored.sections[0].content].length, 2000);

    // 不存在的 lesson → 工具返回 ok:false（不抛出）
    const missing = await f.byName.custom_learning_update_section.execute(
      { lessonId: 'no-such-lesson', section: { id: 's1', title: '块', content: '正文' } },
      {}
    );
    assert.equal(missing.ok, false);
    assert.match(missing.text, /^更新模块失败：/);
  } finally {
    await f.cleanup();
  }
});

// ---------------------------------------------------------------------------
// explain_terms（真实 store）
// ---------------------------------------------------------------------------

test('真实 store：explain_terms 写回术语卡、父卡继承 sectionId、命中更新与截断 warning', async () => {
  const f = await createRealFixture();
  try {
    await f.byName.custom_learning_render.execute(
      {
        title: '术语课',
        lessonId: 'terms-1',
        sections: [
          { id: 'sec-1', title: '块一', content: '上下文窗口有限。'.repeat(10) },
          { id: 'sec-2', title: '块二', content: 'Token 是字块。'.repeat(10) },
        ],
      },
      {}
    );

    const t1 = await f.byName.custom_learning_explain_terms.execute(
      { lessonId: 'terms-1', items: [{ term: '上下文窗口', answer: '模型一次能处理的字数上限', context: '窗口有限', sectionId: 'sec-1' }] },
      {}
    );
    assert.equal(t1.ok, true);
    assert.equal(t1.text, '已保存术语卡 1 张（更新 0）');
    let lesson = await f.store.readLesson('terms-1');
    assert.equal(lesson.termNotes.length, 1);
    const parent = lesson.termNotes[0];
    assert.equal(parent.depth, 0);
    assert.equal(parent.sectionId, 'sec-1');
    assert.equal(parent.parentId, null);

    // 子卡：只传 parentId，server 从父卡继承 sectionId
    const t2 = await f.byName.custom_learning_explain_terms.execute(
      { lessonId: 'terms-1', items: [{ term: 'Token', answer: '模型读的字块', context: '字块', parentId: parent.id }] },
      {}
    );
    assert.equal(t2.ok, true);
    assert.equal(t2.text, '已保存术语卡 1 张（更新 0）');
    lesson = await f.store.readLesson('terms-1');
    const child = lesson.termNotes.find((n) => n.term === 'Token');
    assert.ok(child);
    assert.equal(child.depth, 1);
    assert.equal(child.parentId, parent.id);
    assert.equal(child.sectionId, 'sec-1');

    // 同词命中：更新 answer、hits++、保留 id
    const t3 = await f.byName.custom_learning_explain_terms.execute(
      { lessonId: 'terms-1', items: [{ term: ' 上下文窗口 ', answer: '更新后的解释', context: '窗口', sectionId: 'sec-1' }] },
      {}
    );
    assert.equal(t3.ok, true);
    assert.equal(t3.text, '已保存术语卡 0 张（更新 1）');
    lesson = await f.store.readLesson('terms-1');
    assert.equal(lesson.termNotes.length, 2);
    const hit = lesson.termNotes.find((n) => n.id === parent.id);
    assert.equal(hit.answer, '更新后的解释');
    assert.equal(hit.hits, 2);
    const index = JSON.parse(await fs.readFile(path.join(f.dataDir, 'index.json'), 'utf8'));
    assert.equal(index[0].termNoteCount, 2);

    // 超长 answer → 截断 warning 文本带出
    const t4 = await f.byName.custom_learning_explain_terms.execute(
      { lessonId: 'terms-1', items: [{ term: '新词', answer: '长'.repeat(420), context: '语境', sectionId: 'sec-1' }] },
      {}
    );
    assert.equal(t4.ok, true);
    assert.ok(t4.text.startsWith('已保存术语卡 1 张（更新 0）'));
    assert.ok(t4.text.length > '已保存术语卡 1 张（更新 0）'.length, '超长 answer 应带 warning');
    assert.match(t4.text, /截断/, 'warning 应说明截断');

    // 空 items（绕过 schema 校验直接调用 execute）→ 整体错误返回 ok:false
    const t5 = await f.byName.custom_learning_explain_terms.execute({ lessonId: 'terms-1', items: [] }, {});
    assert.equal(t5.ok, false);
    assert.equal(t5.text, '保存术语卡失败：items 必须是 1–5 个术语卡');

    // 不存在的 lesson → ok:false
    const t6 = await f.byName.custom_learning_explain_terms.execute(
      { lessonId: 'missing-lesson', items: [{ term: '词', answer: '解释', context: '', sectionId: 'sec-1' }] },
      {}
    );
    assert.equal(t6.ok, false);
    assert.match(t6.text, /^保存术语卡失败：Lesson not found: missing-lesson/);
  } finally {
    await f.cleanup();
  }
});

// ---------------------------------------------------------------------------
// update_profile replace* / read_profile（真实 store）
// ---------------------------------------------------------------------------

test('真实 store：update_profile 的 replace* 先存快照；read_profile 精简 JSON 遵守 limit/topic', async () => {
  const f = await createRealFixture();
  try {
    const up1 = await f.byName.custom_learning_update_profile.execute(
      { addSkill: { domain: 'AI', level: '了解', notes: '基础' }, addProject: { name: 'Demo', detail: '拆卡片' }, addWeakness: '量化' },
      { agent: { id: 'sess-up' } }
    );
    assert.equal(up1.ok, true);
    assert.equal(up1.text, `已安全更新个人知识地图：${f.profilePath}`);

    const read1 = JSON.parse((await f.byName.custom_learning_read_profile.execute({}, {})).text);
    assert.equal(read1.defaultDepth, 'L2 原理通俗版');
    assert.equal(read1.counts.skills, 1);
    assert.equal(read1.counts.projects, 1);
    assert.equal(read1.skills[0].domain, 'AI');
    assert.equal(read1.projects[0].name, 'Demo');
    assert.deepEqual(read1.weaknesses, ['量化']);
    assert.equal(read1.archiveFile, f.store.archivePath);
    assert.deepEqual(read1.archiveCounts, { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, habits: 0, history: 0 });
    assert.deepEqual(read1.truncated, { skills: false, projects: false, sources: false, mastered: false, weaknesses: false, habits: false, history: false });

    // replace*：整类替换并先存快照
    const manySkills = Array.from({ length: 25 }, (_, i) => ({
      domain: `领域${i + 1}`,
      level: '熟悉',
      notes: i === 0 ? '上下文窗口专项' : `说明 ${i + 1}`,
    }));
    const up2 = await f.byName.custom_learning_update_profile.execute(
      {
        replaceSkills: manySkills,
        replaceProjects: [{ name: '新项目', detail: '整类替换' }],
        replaceSources: [{ date: '2026-01-01', type: '视频', title: '上下文科普', takeaways: '窗口有限' }],
        replaceMastered: [{ date: '2026-01-02', domain: 'AI', concept: 'Token', intuition: '字块' }],
      },
      {}
    );
    assert.equal(up2.ok, true);
    const stateAfterReplace = await f.store.buildState();
    assert.ok(stateAfterReplace.snapshots.length >= 1, 'replace* 应先存快照');
    const parsedProfile = await f.store.readProfile();
    assert.equal(parsedProfile.skills.length, 25);
    assert.equal(parsedProfile.projects[0].name, '新项目');
    assert.equal(parsedProfile.sources[0].title, '上下文科普');
    assert.equal(parsedProfile.mastered[0].concept, 'Token');
    assert.deepEqual(parsedProfile.weaknesses, ['量化']);

    const read2 = JSON.parse((await f.byName.custom_learning_read_profile.execute({}, {})).text);
    assert.equal(read2.counts.skills, 25);
    assert.equal(read2.skills.length, 20);
    assert.equal(read2.truncated.skills, true);
    assert.equal(read2.truncated.projects, false);
    assert.equal(read2.sources.length, 1);
    assert.equal(read2.mastered.length, 1);
    assert.equal(read2.archiveFile, f.store.archivePath);

    // topic 过滤后再截断；counts 仍为完整档案计数
    const read3 = JSON.parse((await f.byName.custom_learning_read_profile.execute({ topic: '上下文', limit: 5 }, {})).text);
    assert.equal(read3.counts.skills, 25);
    assert.equal(read3.skills.length, 1);
    assert.equal(read3.skills[0].domain, '领域1');
    assert.equal(read3.sources.length, 1);
    assert.equal(read3.projects.length, 0);
    assert.equal(read3.truncated.skills, false);

    const read4 = JSON.parse((await f.byName.custom_learning_read_profile.execute({ topic: '不存在的关键词xyz' }, {})).text);
    for (const cat of ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits', 'history']) {
      assert.equal(read4[cat].length, 0, `${cat} 应被 topic 过滤为空`);
    }
    assert.equal(read4.counts.skills, 25);

    // /profile 路由仍走 store.updateProfile
    const prof = await f.http({ route: '/profile', body: { addWeakness: '注意力机制' } });
    assert.equal(prof.status, 200);
    assert.equal(prof.json().ok, true);
    const read5 = JSON.parse((await f.byName.custom_learning_read_profile.execute({}, {})).text);
    assert.deepEqual(read5.weaknesses, ['量化', '注意力机制']);
  } finally {
    await f.cleanup();
  }
});

// ---------------------------------------------------------------------------
// propose_profile / draft apply & discard（真实 store + HTTP）
// ---------------------------------------------------------------------------

test('真实 store：propose_profile 只写草稿；/profile/draft/apply 与 /discard 生效并广播', async () => {
  const f = await createRealFixture();
  try {
    await f.byName.custom_learning_update_profile.execute(
      { addSkill: { domain: 'AI', level: '了解', notes: '基础' }, addWeakness: '量化' },
      {}
    );
    const broadcastsBeforePropose = f.broadcasts.length;

    const proposed = await f.byName.custom_learning_propose_profile.execute(
      {
        summary: '合并重复项',
        skills: [{ domain: 'AI', level: '熟练', notes: '基础+进阶' }],
        weaknesses: ['量化', '注意力'],
      },
      { agent: { id: 'sess-propose' } }
    );
    assert.equal(proposed.ok, true);
    assert.equal(proposed.text, '已生成画像精简草稿，请在右侧「知识地图」预览并确认。');
    assert.equal(f.broadcasts.length, broadcastsBeforePropose + 1, 'propose_profile 应广播一次');

    const draftFile = path.join(f.dataDir, 'profile-draft.json');
    const draft = JSON.parse(await fs.readFile(draftFile, 'utf8'));
    assert.equal(draft.summary, '合并重复项');
    assert.equal(draft.skills.length, 1);
    assert.equal(draft.weaknesses.length, 2);
    // 只写草稿，档案未动
    const before = await f.store.readProfile();
    assert.equal(before.skills[0].level, '了解');
    assert.deepEqual(before.weaknesses, ['量化']);

    const b0 = f.broadcasts.length;
    const applied = await f.http({ route: '/profile/draft/apply', body: {} });
    assert.equal(applied.status, 200);
    const aj = applied.json();
    assert.equal(aj.ok, true);
    assert.equal(aj.profileDraft, null);
    assert.equal(aj.profile.skills[0].level, '熟练');
    assert.deepEqual(aj.profile.weaknesses, ['量化', '注意力']);
    assert.equal(aj.profileStats.counts.skills, 1);
    assert.ok(aj.snapshots.length >= 1, '应用草稿前应存快照');
    assert.equal(f.broadcasts.length, b0 + 1);
    await assert.rejects(fs.access(draftFile), '草稿文件应被删除');
    assert.equal((await f.store.readProfile()).skills[0].level, '熟练');

    // 再次生成草稿后放弃
    await f.byName.custom_learning_propose_profile.execute(
      { summary: '再压一次', skills: [{ domain: 'AI', level: '了解', notes: 'x' }] },
      {}
    );
    assert.ok(await f.store.readProfileDraft());
    const b1 = f.broadcasts.length;
    const discarded = await f.http({ route: '/profile/draft/discard', body: {} });
    assert.equal(discarded.status, 200);
    assert.equal(discarded.json().ok, true);
    assert.equal(discarded.json().profileDraft, null);
    assert.equal(f.broadcasts.length, b1 + 1);
    assert.equal((await f.store.readProfile()).skills[0].level, '熟练', 'discard 不应改档案');
    await assert.rejects(fs.access(draftFile));

    // 没有草稿时 apply → 500
    const noDraft = await f.http({ route: '/profile/draft/apply', body: {} });
    assert.equal(noDraft.status, 500);
    assert.equal(noDraft.json().ok, false);
    assert.equal(f.broadcasts.length, b1 + 1);
  } finally {
    await f.cleanup();
  }
});

// ---------------------------------------------------------------------------
// compact / restore-snapshot / CONFLICT（真实 store + HTTP）
// ---------------------------------------------------------------------------

test('真实 store：/profile/compact preview→apply→CONFLICT→restore-snapshot 全流程', async () => {
  const f = await createRealFixture();
  try {
    const initialSkills = [
      { domain: 'AI', level: '了解', notes: '基础' },
      { domain: 'ai', level: '精通', notes: '进阶' },
      { domain: 'Python', level: '熟悉', notes: '脚本' },
    ];
    await f.store.updateProfile({ replaceSkills: initialSkills });
    const snapshotsBefore = (await f.store.listSnapshots()).length;

    const preview = await f.http({ route: '/profile/compact', body: { mode: 'preview' } });
    assert.equal(preview.status, 200);
    const pj = preview.json();
    assert.equal(pj.ok, true);
    assert.equal(pj.mode, 'preview');
    assert.match(pj.hash, /^[0-9a-f]{64}$/);
    assert.equal(pj.stats.beforeCounts.skills, 3);
    assert.equal(pj.stats.afterCounts.skills, 2);
    assert.equal(pj.stats.merged.skills, 1);
    assert.equal((await f.store.listSnapshots()).length, snapshotsBefore, 'preview 不应写快照');
    assert.equal(f.broadcasts.length, 0);

    const applied = await f.http({ route: '/profile/compact', body: { mode: 'apply', hash: pj.hash } });
    assert.equal(applied.status, 200);
    const aj = applied.json();
    assert.equal(aj.ok, true);
    assert.equal(aj.mode, 'apply');
    assert.equal(aj.hash, pj.hash);
    assert.ok(aj.snapshot);
    assert.equal(aj.stats.afterCounts.skills, 2);
    assert.equal(f.broadcasts.length, 1);

    const profileAfter = await f.store.readProfile();
    assert.equal(profileAfter.skills.length, 2);
    const merged = profileAfter.skills.find((s) => s.domain.toLowerCase() === 'ai');
    assert.ok(merged);
    assert.equal(merged.level, '精通');
    assert.match(merged.notes, /基础/);
    assert.match(merged.notes, /进阶/);
    const snaps = await f.store.listSnapshots();
    assert.ok(snaps.some((s) => s.name === aj.snapshot));

    // CONFLICT：预览后档案被改，旧 hash 不可 apply
    const preview2 = await f.http({ route: '/profile/compact', body: { mode: 'preview' } });
    const hash2 = preview2.json().hash;
    await f.store.updateProfile({ addWeakness: '并发改动' });
    const broadcastsBeforeConflict = f.broadcasts.length;
    const conflict = await f.http({ route: '/profile/compact', body: { mode: 'apply', hash: hash2 } });
    assert.equal(conflict.status, 409);
    assert.deepEqual(conflict.json(), { ok: false, error: 'CONFLICT', message: CONFLICT_MESSAGE });
    assert.equal(conflict.json().message, '画像内容已变化，请重新预览');
    assert.equal(f.broadcasts.length, broadcastsBeforeConflict);
    assert.equal((await f.store.readProfile()).skills.length, 2, 'CONFLICT 不应改档案');

    // 撤销：恢复到 apply 前的快照（3 个技能）；覆盖前应另存一份备份快照
    const snapshotsBeforeRestore = (await f.store.listSnapshots()).length;
    const broadcastsBeforeRestore = f.broadcasts.length;
    const restored = await f.http({ route: '/profile/restore-snapshot', body: { snapshot: aj.snapshot } });
    assert.equal(restored.status, 200);
    const rj = restored.json();
    assert.equal(rj.ok, true);
    assert.equal(rj.profile.skills.length, 3);
    assert.equal(rj.profileStats.counts.skills, 3);
    assert.equal(rj.profileStats.counts.weaknesses, 0);
    assert.ok(rj.snapshots.length > snapshotsBeforeRestore, '覆盖前应另存一份备份快照');
    assert.equal(f.broadcasts.length, broadcastsBeforeRestore + 1);

    // 非法快照名 → 500，不广播
    const bad = await f.http({ route: '/profile/restore-snapshot', body: { snapshot: '../evil.md' } });
    assert.equal(bad.status, 500);
    assert.equal(bad.json().ok, false);
    assert.equal(f.broadcasts.length, broadcastsBeforeRestore + 1);
  } finally {
    await f.cleanup();
  }
});

// ---------------------------------------------------------------------------
// /settings、/state 自动整理、/delete-lesson + /restore-lesson（真实 store）
// ---------------------------------------------------------------------------

test('真实 store：POST /settings 持久化并广播；/state 暴露新字段', async () => {
  const f = await createRealFixture();
  try {
    const res = await f.http({ route: '/settings', body: { autoCompact: false, compactThresholds: { skills: 5, projects: 7 } } });
    assert.equal(res.status, 200);
    const sj = res.json();
    assert.equal(sj.ok, true);
    assert.equal(sj.settings.autoCompact, false);
    assert.equal(sj.settings.compactThresholds.skills, 5);
    assert.equal(sj.settings.compactThresholds.projects, 7);
    assert.equal(sj.settings.compactThresholds.history, 50, '未指定的阈值保持默认');
    const persisted = await f.store.readSettings();
    assert.equal(persisted.autoCompact, false);
    assert.equal(persisted.compactThresholds.skills, 5);
    assert.equal(f.broadcasts.length, 1);

    const state = (await f.http({ method: 'GET', route: '/state' })).json();
    for (const key of ['currentLesson', 'lessonsIndex', 'profile', 'profilePath', 'settings', 'profileStats', 'profileDraft', 'snapshots', 'autoCompacted']) {
      assert.ok(key in state, `/state 应包含 ${key}`);
    }
    assert.equal(state.settings.autoCompact, false);
    assert.equal(state.autoCompacted, null);
    assert.equal(state.revision, 1);
  } finally {
    await f.cleanup();
  }
});

test('真实 store：/state 触发自动整理并带回 autoCompacted；24h 内不重复', async () => {
  const f = await createRealFixture();
  try {
    await f.store.updateProfile({
      replaceSkills: [
        { domain: 'A', level: '了解', notes: '' },
        { domain: 'B', level: '了解', notes: '' },
        { domain: 'C', level: '了解', notes: '' },
        { domain: 'D', level: '了解', notes: '' },
      ],
    });
    await f.store.updateSettings({ autoCompact: true, compactThresholds: { skills: 2 } });
    const snapshotsBefore = (await f.store.listSnapshots()).length;
    assert.equal(f.broadcasts.length, 0);

    const res = await f.http({ method: 'GET', route: '/state' });
    assert.equal(res.status, 200);
    const sj = res.json();
    assert.equal(sj.ok, true);
    assert.ok(sj.autoCompacted, '超阈值且 24h 内未整理时应自动整理');
    assert.equal(sj.profile.skills.length, 2);
    assert.equal(sj.autoCompacted.archived.skills, 2);
    assert.equal(sj.revision, 1);
    assert.equal(f.broadcasts.length, 1);
    assert.ok(sj.settings.profileAutoCompactAt);
    assert.equal(sj.snapshots.length, snapshotsBefore + 1);

    const res2 = await f.http({ method: 'GET', route: '/state' });
    const sj2 = res2.json();
    assert.equal(sj2.autoCompacted, null);
    assert.equal(sj2.revision, 1);
    assert.equal(f.broadcasts.length, 1);
    assert.equal(sj2.profile.skills.length, 2);
  } finally {
    await f.cleanup();
  }
});

test('真实 store：/delete-lesson 软删除进 .trash → /restore-lesson 恢复；非法 trashId 500', async () => {
  const f = await createRealFixture();
  try {
    await f.byName.custom_learning_render.execute(
      { title: '课程甲', lessonId: 'lesson-a', sections: [{ id: 's1', title: '块', content: '内容'.repeat(50) }] },
      {}
    );
    await f.byName.custom_learning_render.execute(
      { title: '课程乙', lessonId: 'lesson-b', sections: [{ id: 's1', title: '块', content: '内容'.repeat(50) }] },
      {}
    );
    assert.equal(f.broadcasts.length, 2);

    const del = await f.http({ route: '/delete-lesson', body: { lessonId: 'lesson-a' } });
    assert.equal(del.status, 200);
    const dj = del.json();
    assert.equal(dj.ok, true);
    assert.ok(typeof dj.trashId === 'string' && dj.trashId.startsWith('lesson-a.') && dj.trashId.endsWith('.json'));
    assert.ok(!/[\\/]/.test(dj.trashId), 'trashId 只应是 .trash 内文件名');
    assert.equal(f.broadcasts.length, 3);
    assert.deepEqual(dj.lessonsIndex.map((x) => x.lessonId), ['lesson-b']);
    assert.equal(dj.currentLesson.lessonId, 'lesson-b');
    assert.equal(await f.store.readLesson('lesson-a'), null, '软删除后 lessons 目录不再有该课');
    const trashFile = path.join(f.store.trashDir, dj.trashId);
    assert.ok((await fs.stat(trashFile)).isFile(), '回收站里应有该课文件');

    const res = await f.http({ route: '/restore-lesson', body: { trashId: dj.trashId } });
    assert.equal(res.status, 200);
    const rj = res.json();
    assert.equal(rj.ok, true);
    assert.ok(rj.lessonsIndex.some((x) => x.lessonId === 'lesson-a'));
    assert.ok(rj.lessonsIndex.some((x) => x.lessonId === 'lesson-b'));
    const restoredLesson = await f.store.readLesson('lesson-a');
    assert.equal(restoredLesson.title, '课程甲');
    await assert.rejects(fs.access(trashFile), '恢复后回收站文件应被移走');
    assert.equal(f.broadcasts.length, 4);

    // 非法 trashId
    const bad = await f.http({ route: '/restore-lesson', body: { trashId: '../escape.json' } });
    assert.equal(bad.status, 500);
    assert.equal(bad.json().ok, false);
    assert.equal(f.broadcasts.length, 4);

    // 不存在课删 → 500
    const missing = await f.http({ route: '/delete-lesson', body: { lessonId: 'nope' } });
    assert.equal(missing.status, 500);
    assert.equal(f.broadcasts.length, 4);
  } finally {
    await f.cleanup();
  }
});
