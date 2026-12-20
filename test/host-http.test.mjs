import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { checkRequestSource, createHttpHandler, CONFLICT_MESSAGE, VERSION } from '../lib/index.js';

const HOST = '127.0.0.1:50416';
const ORIGIN = `http://${HOST}`;
const API = '/api/custom-learning';

const COMPACT_STATS = {
  beforeCounts: { skills: 2, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
  afterCounts: { skills: 1, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
  beforeBytes: 100,
  afterBytes: 80,
  merged: { skills: 1, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
  archived: { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
  sample: { merged: ['AI'], archived: [] },
};

function jsonHeaders(extra = {}) {
  return { host: HOST, 'content-type': 'application/json', ...extra };
}

function makeReq({ method = 'GET', url = `${API}/state`, headers = {}, body, rawBody } = {}) {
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
  const res = {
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
  return res;
}

async function call(handler, opts = {}) {
  const req = makeReq(opts);
  const res = makeRes();
  await handler(req, res);
  return { req, res, status: res.status, headers: res.headers, body: res.body, json: () => res.json() };
}

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function createFixture() {
  const calls = {
    broadcast: 0,
    buildState: [],
    updateProfile: [],
    saveHighlights: [],
    exportNote: [],
    deleteLesson: [],
    restoreLesson: [],
    compactProfile: [],
    restoreSnapshot: [],
    applyProfileDraft: 0,
    discardProfileDraft: 0,
    updateSettings: [],
    deliver: [],
  };
  const revisionRef = { value: 0 };
  const sseClients = new Set();

  const state = {
    currentLesson: { lessonId: 'lesson-1', title: '课程一' },
    lessonsIndex: [{ lessonId: 'lesson-1', title: '课程一' }],
    profile: { defaultDepth: 'L2 原理通俗版', defaultStepMode: 'step', skills: [], projects: [], sources: [], mastered: [], weaknesses: [], history: [] },
    profilePath: 'C:/tmp/cl-test/learner-profile.md',
    settings: {
      schemaVersion: 1,
      autoCompact: true,
      compactThresholds: { skills: 30, projects: 30, sources: 40, mastered: 60, weaknesses: 20, history: 50, profileBytes: 8000 },
      profileAutoCompactAt: null,
    },
    profileStats: {
      counts: { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
      bytes: 12,
      archiveCounts: { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
      lastCompactAt: null,
      overThreshold: [],
    },
    profileDraft: null,
    snapshots: [],
    autoCompacted: null,
  };

  const store = {
    dataDir: 'C:/tmp/cl-test/data',
    profilePath: 'C:/tmp/cl-test/learner-profile.md',
    archivePath: 'C:/tmp/cl-test/data/profile/archive.md',

    async buildState(lessonId) {
      calls.buildState.push(lessonId);
      return clone(state);
    },
    async updateProfile(args) {
      calls.updateProfile.push(args);
      return { ok: true, profile: clone(state.profile), profilePath: store.profilePath };
    },
    async saveHighlights(payload) {
      calls.saveHighlights.push(payload);
      return { ok: true, count: payload.highlights.length, lessonsIndex: clone(state.lessonsIndex) };
    },
    async exportNote(lessonId) {
      calls.exportNote.push(lessonId);
      return { ok: true, filePath: 'C:/tmp/cl-test/notes/2026-12-20-120000-课程一.md', fileUri: 'file:///C:/tmp/cl-test/notes/a.md' };
    },
    async deleteLesson(lessonId) {
      calls.deleteLesson.push(lessonId);
      const trashId = `${lessonId}.20261220-120000-000.json`;
      state.lessonsIndex = state.lessonsIndex.filter((item) => item.lessonId !== lessonId);
      state.currentLesson = state.lessonsIndex[0] || null;
      return { ...clone(state), trashId };
    },
    async restoreLesson(trashId) {
      calls.restoreLesson.push(trashId);
      const lessonId = String(trashId).split('.')[0];
      state.lessonsIndex = [{ lessonId, title: '课程一' }, ...state.lessonsIndex.filter((item) => item.lessonId !== lessonId)];
      state.currentLesson = { lessonId, title: '课程一' };
      return clone(state);
    },
    async compactProfile(args) {
      calls.compactProfile.push(args);
      if (args.mode === 'apply') {
        return { ok: true, mode: 'apply', hash: args.hash, stats: clone(COMPACT_STATS), snapshot: 'learner-profile-20261220-120000-000.md' };
      }
      return { ok: true, mode: 'preview', hash: 'hash-current', stats: clone(COMPACT_STATS) };
    },
    async restoreSnapshot(name) {
      calls.restoreSnapshot.push(name);
      return {
        beforeCounts: { skills: 2, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
        afterCounts: { skills: 1, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
        beforeBytes: 100,
        afterBytes: 80,
        merged: { skills: 1, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
        archived: { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0 },
        sample: { merged: [], archived: [] },
      };
    },
    async applyProfileDraft() {
      calls.applyProfileDraft += 1;
      state.profileDraft = null;
      state.profile = { ...state.profile, skills: [{ domain: 'AI', level: '熟练', notes: '草稿合并' }] };
      return { ok: true, profile: clone(state.profile), profilePath: store.profilePath, stats: clone(COMPACT_STATS) };
    },
    async discardProfileDraft() {
      calls.discardProfileDraft += 1;
      state.profileDraft = null;
      return { ok: true };
    },
    async updateSettings(patch) {
      calls.updateSettings.push(patch);
      state.settings = { ...state.settings, ...patch };
      return clone(state.settings);
    },
  };

  const broadcastUpdate = (lessonId) => {
    calls.broadcast += 1;
    revisionRef.value += 1;
    const payload = `data: ${JSON.stringify({ revision: revisionRef.value, lessonId: lessonId ?? null, at: 1 })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  };

  const handler = createHttpHandler({
    store,
    broadcastUpdate,
    deliverToSession: async (sessionId, text) => {
      calls.deliver.push([sessionId, text]);
      return { ok: true, mode: 'followup', sessionId: sessionId || 'sess-last' };
    },
    getRevision: () => revisionRef.value,
    getLastSessionId: () => 'sess-last',
    sseClients,
    version: VERSION,
  });

  return { handler, store, state, calls, revisionRef, sseClients, broadcastUpdate };
}

// ---------------------------------------------------------------------------
// checkRequestSource 纯函数
// ---------------------------------------------------------------------------

test('checkRequestSource：非 GET 的 content-type 校验（415）', () => {
  const check = (headers) => checkRequestSource({ method: 'POST', headers }, { route: '/profile' });

  for (const ct of [
    'application/json',
    'application/json; charset=utf-8',
    'application/json;charset=utf-8',
    'application/json ; charset=UTF-8',
    'APPLICATION/JSON',
    ' application/json ',
  ]) {
    const r = check({ host: HOST, 'content-type': ct });
    assert.equal(r.ok, true, `应放行 content-type=${ct}`);
  }

  for (const ct of [undefined, '', 'text/plain', 'text/plain; charset=utf-8', 'application/x-www-form-urlencoded', 'multipart/form-data', 'application/jsonp', 'application/json-patch+json']) {
    const headers = { host: HOST };
    if (ct !== undefined) headers['content-type'] = ct;
    const r = check(headers);
    assert.equal(r.ok, false, `应拦截 content-type=${String(ct)}`);
    assert.equal(r.status, 415, `content-type=${String(ct)} 应返回 415`);
  }

  // 头名大小写不敏感
  assert.equal(check({ Host: HOST, 'Content-Type': 'application/json' }).ok, true);
});

test('checkRequestSource：sec-fetch-site 校验（403）', () => {
  const check = (headers) => checkRequestSource({ method: 'POST', headers }, { route: '/profile' });
  const base = { host: HOST, 'content-type': 'application/json' };

  assert.equal(check(base).ok, true);
  assert.equal(check({ ...base, 'sec-fetch-site': 'same-origin' }).ok, true);
  assert.equal(check({ ...base, 'Sec-Fetch-Site': 'SAME-ORIGIN' }).ok, true);

  for (const site of ['cross-site', 'same-site', 'none', 'cross-site, same-origin', '']) {
    const r = check({ ...base, 'sec-fetch-site': site });
    assert.equal(r.ok, false, `sec-fetch-site=${JSON.stringify(site)} 应拦截`);
    assert.equal(r.status, 403, `sec-fetch-site=${JSON.stringify(site)} 应返回 403`);
  }
});

test('checkRequestSource：origin 与 host 校验（403）', () => {
  const check = (headers) => checkRequestSource({ method: 'POST', headers }, { route: '/profile' });
  const base = { host: HOST, 'content-type': 'application/json' };

  assert.equal(check({ ...base, origin: ORIGIN }).ok, true);
  assert.equal(check({ ...base, Origin: `http://127.0.0.1:50416` }).ok, true);
  assert.equal(check({ ...base, 'sec-fetch-site': 'same-origin', origin: ORIGIN }).ok, true);
  assert.equal(check({ ...base, origin: 'http://127.0.0.1:50416' }).ok, true);

  for (const origin of [
    'http://127.0.0.1:9999',
    'https://evil.example',
    'http://localhost:50416',
    'null',
    'not-a-url',
    '',
  ]) {
    const r = check({ ...base, origin });
    assert.equal(r.ok, false, `origin=${JSON.stringify(origin)} 应拦截`);
    assert.equal(r.status, 403, `origin=${JSON.stringify(origin)} 应返回 403`);
  }

  // origin 存在但缺 host → 403
  const noHost = check({ 'content-type': 'application/json', origin: ORIGIN });
  assert.equal(noHost.ok, false);
  assert.equal(noHost.status, 403);

  // 无 origin 的 curl/测试请求放行
  assert.equal(check(base).ok, true);
});

test('checkRequestSource：GET 只拦 /events 的 cross-site', () => {
  const events = (headers) => checkRequestSource({ method: 'GET', headers }, { route: '/events' });
  const state = (headers) => checkRequestSource({ method: 'GET', headers }, { route: '/state' });

  assert.equal(events({}).ok, true);
  assert.equal(events({ 'sec-fetch-site': 'same-origin' }).ok, true);
  assert.equal(events({ 'sec-fetch-site': 'same-site' }).ok, true);
  assert.equal(events({ 'sec-fetch-site': 'cross-site' }).ok, false);
  assert.equal(events({ 'sec-fetch-site': 'cross-site' }).status, 403);
  assert.equal(events({ 'Sec-Fetch-Site': 'cross-site' }).status, 403);

  // 其它 GET 不做来源拦截；GET 不要求 content-type
  assert.equal(state({ 'sec-fetch-site': 'cross-site' }).ok, true);
  assert.equal(state({ origin: 'https://evil.example' }).ok, true);
  assert.equal(state({ 'content-type': 'text/plain' }).ok, true);
});

// ---------------------------------------------------------------------------
// Handler：来源/内容校验
// ---------------------------------------------------------------------------

test('HTTP：非 GET 来源校验在路由前生效（415/403）', async () => {
  const { handler, calls } = createFixture();
  const url = `${API}/profile/compact`;

  const noCt = await call(handler, { method: 'POST', url, headers: { host: HOST }, body: { mode: 'preview' } });
  assert.equal(noCt.status, 415);
  assert.equal(noCt.json().ok, false);
  assert.deepEqual(calls.compactProfile, []);

  const form = await call(handler, { method: 'POST', url, headers: { host: HOST, 'content-type': 'application/x-www-form-urlencoded' }, rawBody: 'mode=preview' });
  assert.equal(form.status, 415);
  assert.deepEqual(calls.compactProfile, []);

  const cross = await call(handler, { method: 'POST', url, headers: jsonHeaders({ 'sec-fetch-site': 'cross-site' }), body: { mode: 'preview' } });
  assert.equal(cross.status, 403);
  assert.deepEqual(calls.compactProfile, []);

  const sameSite = await call(handler, { method: 'POST', url, headers: jsonHeaders({ 'sec-fetch-site': 'same-site' }), body: { mode: 'preview' } });
  assert.equal(sameSite.status, 403);

  const badOrigin = await call(handler, { method: 'POST', url, headers: jsonHeaders({ origin: 'https://evil.example' }), body: { mode: 'preview' } });
  assert.equal(badOrigin.status, 403);
  assert.deepEqual(calls.compactProfile, []);

  // 合法同源请求（含大小写头名 / charset）放行
  const ok = await call(handler, { method: 'POST', url, headers: { Host: HOST, 'Content-Type': 'application/json; charset=utf-8', 'Sec-Fetch-Site': 'same-origin', Origin: ORIGIN }, body: { mode: 'preview' } });
  assert.equal(ok.status, 200);
  assert.equal(ok.json().ok, true);
  assert.equal(calls.compactProfile.length, 1);
});

test('HTTP：GET /events 拦截 cross-site；GET /state 不受影响', async () => {
  const { handler } = createFixture();
  const blocked = await call(handler, { method: 'GET', url: `${API}/events`, headers: { host: HOST, 'sec-fetch-site': 'cross-site' } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json().ok, false);

  const state = await call(handler, { method: 'GET', url: `${API}/state`, headers: { host: HOST, 'sec-fetch-site': 'cross-site' } });
  assert.equal(state.status, 200);
  assert.equal(state.json().ok, true);
});

test('HTTP：未知路由也先过来源校验（无 JSON content-type → 415）', async () => {
  const { handler } = createFixture();
  const noCt = await call(handler, { method: 'POST', url: `${API}/nope`, headers: { host: HOST }, body: { a: 1 } });
  assert.equal(noCt.status, 415);
  const valid = await call(handler, { method: 'POST', url: `${API}/nope`, headers: jsonHeaders(), body: { a: 1 } });
  assert.equal(valid.status, 404);
  assert.match(valid.json().error, /unknown route: POST \/nope/);
});

// ---------------------------------------------------------------------------
// Handler：/state /diagnostics
// ---------------------------------------------------------------------------

test('GET /state：返回 revision + buildState；autoCompacted 非空时广播并刷新 revision', async () => {
  const { handler, calls, state } = createFixture();

  const first = await call(handler, { method: 'GET', url: `${API}/state?lessonId=lesson-2` });
  assert.equal(first.status, 200);
  const firstJson = first.json();
  assert.equal(firstJson.ok, true);
  assert.equal(firstJson.revision, 0);
  assert.equal(firstJson.profilePath, 'C:/tmp/cl-test/learner-profile.md');
  assert.equal(firstJson.autoCompacted, null);
  assert.deepEqual(firstJson.settings.compactThresholds.skills, 30);
  assert.deepEqual(calls.buildState, ['lesson-2']);
  assert.equal(calls.broadcast, 0);

  state.autoCompacted = clone(COMPACT_STATS);
  const second = await call(handler, { method: 'GET', url: `${API}/state` });
  const secondJson = second.json();
  assert.equal(calls.broadcast, 1);
  assert.equal(secondJson.revision, 1);
  assert.deepEqual(secondJson.autoCompacted, COMPACT_STATS);
  assert.deepEqual(calls.buildState, ['lesson-2', undefined]);
});

test('GET /diagnostics：返回插件/版本/revision/会话/路径/SSE 数', async () => {
  const { handler, calls, broadcastUpdate } = createFixture();
  broadcastUpdate('lesson-1');
  const res = await call(handler, { method: 'GET', url: `${API}/diagnostics` });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json(), {
    ok: true,
    plugin: 'dsh-custom-learning',
    version: '1.3.1',
    revision: 1,
    lastSessionId: 'sess-last',
    profilePath: 'C:/tmp/cl-test/learner-profile.md',
    dataDir: 'C:/tmp/cl-test/data',
    sseClients: 0,
  });
  assert.equal(calls.broadcast, 1);
});

// ---------------------------------------------------------------------------
// Handler：画像整理 / 草稿 / 设置
// ---------------------------------------------------------------------------

test('POST /profile/compact：preview 不广播，apply 广播', async () => {
  const { handler, calls } = createFixture();

  const preview = await call(handler, { method: 'POST', url: `${API}/profile/compact`, headers: jsonHeaders(), body: { mode: 'preview' } });
  assert.equal(preview.status, 200);
  assert.deepEqual(preview.json(), { ok: true, mode: 'preview', hash: 'hash-current', stats: COMPACT_STATS });
  assert.deepEqual(calls.compactProfile, [{ mode: 'preview', reason: 'manual' }]);
  assert.equal(calls.broadcast, 0);

  const apply = await call(handler, { method: 'POST', url: `${API}/profile/compact`, headers: jsonHeaders(), body: { mode: 'apply', hash: 'hash-current' } });
  assert.equal(apply.status, 200);
  assert.deepEqual(apply.json(), {
    ok: true,
    mode: 'apply',
    hash: 'hash-current',
    stats: COMPACT_STATS,
    snapshot: 'learner-profile-20261220-120000-000.md',
  });
  assert.deepEqual(calls.compactProfile[1], { mode: 'apply', hash: 'hash-current', reason: 'manual' });
  assert.equal(calls.broadcast, 1);

  // 未带 mode 时按 preview 处理
  const defaulted = await call(handler, { method: 'POST', url: `${API}/profile/compact`, headers: jsonHeaders(), body: {} });
  assert.equal(defaulted.status, 200);
  assert.equal(defaulted.json().mode, 'preview');
  assert.deepEqual(calls.compactProfile[2], { mode: 'preview', reason: 'manual' });
});

test('POST /profile/compact：CONFLICT → 409，不广播；其它异常 → 500', async () => {
  const fixture = createFixture();
  fixture.store.compactProfile = async () => {
    const err = new Error('CONFLICT');
    err.code = 'CONFLICT';
    throw err;
  };
  const res = await call(fixture.handler, { method: 'POST', url: `${API}/profile/compact`, headers: jsonHeaders(), body: { mode: 'apply', hash: 'stale' } });
  assert.equal(res.status, 409);
  assert.deepEqual(res.json(), { ok: false, error: 'CONFLICT', message: CONFLICT_MESSAGE });
  assert.equal(res.json().message, '画像内容已变化，请重新预览');
  assert.equal(fixture.calls.broadcast, 0);

  // 仅 message 为 CONFLICT 也按 409 处理
  fixture.store.compactProfile = async () => {
    throw new Error('CONFLICT');
  };
  const res2 = await call(fixture.handler, { method: 'POST', url: `${API}/profile/compact`, headers: jsonHeaders(), body: { mode: 'apply', hash: 'stale' } });
  assert.equal(res2.status, 409);
  assert.equal(res2.json().error, 'CONFLICT');

  // 其它错误 500
  fixture.store.compactProfile = async () => {
    throw new Error('镜像写入失败');
  };
  const res3 = await call(fixture.handler, { method: 'POST', url: `${API}/profile/compact`, headers: jsonHeaders(), body: { mode: 'preview' } });
  assert.equal(res3.status, 500);
  assert.deepEqual(res3.json(), { ok: false, error: '镜像写入失败' });
  assert.equal(fixture.calls.broadcast, 0);
});

test('POST /profile/restore-snapshot：合并结果与 buildState 并广播', async () => {
  const { handler, calls, state } = createFixture();
  state.snapshots = [{ name: 'learner-profile-20261220-120000-000.md', createdAt: '2026-12-20T04:00:00.000Z', bytes: 100 }];
  const res = await call(handler, {
    method: 'POST', url: `${API}/profile/restore-snapshot`, headers: jsonHeaders(),
    body: { snapshot: 'learner-profile-20261220-120000-000.md' },
  });
  assert.equal(res.status, 200);
  const json = res.json();
  assert.equal(json.ok, true);
  assert.deepEqual(calls.restoreSnapshot, ['learner-profile-20261220-120000-000.md']);
  assert.equal(json.beforeCounts.skills, 2);
  assert.equal(json.afterCounts.skills, 1);
  assert.equal(json.snapshots.length, 1);
  assert.equal(json.profilePath, 'C:/tmp/cl-test/learner-profile.md');
  assert.equal(calls.buildState.length, 1);
  assert.equal(calls.broadcast, 1);

  // snapshot 非法 → 500（store 抛出），不广播
  const badFixture = createFixture();
  badFixture.store.restoreSnapshot = async () => {
    throw new Error('快照名不合法');
  };
  const bad = await call(badFixture.handler, { method: 'POST', url: `${API}/profile/restore-snapshot`, headers: jsonHeaders(), body: { snapshot: '../x' } });
  assert.equal(bad.status, 500);
  assert.equal(bad.json().error, '快照名不合法');
  assert.equal(badFixture.calls.broadcast, 0);
});

test('POST /profile/draft/apply 与 /discard：返回 buildState 并广播', async () => {
  const fixture = createFixture();
  fixture.state.profileDraft = { id: 'draft-1', createdAt: '2026-12-20T00:00:00.000Z', summary: '精简' };

  const applied = await call(fixture.handler, { method: 'POST', url: `${API}/profile/draft/apply`, headers: jsonHeaders(), body: {} });
  assert.equal(applied.status, 200);
  const appliedJson = applied.json();
  assert.equal(appliedJson.ok, true);
  assert.equal(fixture.calls.applyProfileDraft, 1);
  assert.equal(appliedJson.profileDraft, null);
  assert.equal(appliedJson.profile.skills[0].domain, 'AI');
  assert.equal(appliedJson.profileStats.bytes, 12);
  assert.equal(fixture.calls.broadcast, 1);

  const discardFixture = createFixture();
  discardFixture.state.profileDraft = { id: 'draft-2', createdAt: '2026-12-20T00:00:00.000Z' };
  const discarded = await call(discardFixture.handler, { method: 'POST', url: `${API}/profile/draft/discard`, headers: jsonHeaders(), body: {} });
  assert.equal(discarded.status, 200);
  assert.equal(discarded.json().ok, true);
  assert.equal(discarded.json().profileDraft, null);
  assert.equal(discardFixture.calls.discardProfileDraft, 1);
  assert.equal(discardFixture.calls.broadcast, 1);
});

test('POST /settings：更新设置、广播并返回 settings', async () => {
  const { handler, calls } = createFixture();
  const body = { autoCompact: false, compactThresholds: { skills: 10 }, unknownField: 'ignored' };
  const res = await call(handler, { method: 'POST', url: `${API}/settings`, headers: jsonHeaders(), body });
  assert.equal(res.status, 200);
  assert.deepEqual(calls.updateSettings, [body]);
  assert.equal(res.json().ok, true);
  assert.equal(res.json().settings.autoCompact, false);
  assert.deepEqual(res.json().settings.compactThresholds, { skills: 10 });
  assert.equal(calls.broadcast, 1);
});

// ---------------------------------------------------------------------------
// Handler：删课/恢复、原有路由
// ---------------------------------------------------------------------------

test('POST /delete-lesson：软删除返回 trashId + buildState，并广播', async () => {
  const { handler, calls } = createFixture();
  const res = await call(handler, { method: 'POST', url: `${API}/delete-lesson`, headers: jsonHeaders(), body: { lessonId: 'lesson-1' } });
  assert.equal(res.status, 200);
  const json = res.json();
  assert.equal(json.ok, true);
  assert.equal(json.trashId, 'lesson-1.20261220-120000-000.json');
  assert.deepEqual(json.lessonsIndex, []);
  assert.equal(json.currentLesson, null);
  assert.deepEqual(calls.deleteLesson, ['lesson-1']);
  assert.equal(calls.buildState.length, 1);
  assert.equal(calls.broadcast, 1);
});

test('POST /restore-lesson：恢复后返回 buildState 并广播', async () => {
  const { handler, calls } = createFixture();
  const res = await call(handler, {
    method: 'POST', url: `${API}/restore-lesson`, headers: jsonHeaders(),
    body: { trashId: 'lesson-1.20261220-120000-000.json' },
  });
  assert.equal(res.status, 200);
  const json = res.json();
  assert.equal(json.ok, true);
  assert.deepEqual(calls.restoreLesson, ['lesson-1.20261220-120000-000.json']);
  assert.deepEqual(json.lessonsIndex.map((x) => x.lessonId), ['lesson-1']);
  assert.equal(json.currentLesson.lessonId, 'lesson-1');
  assert.equal(calls.broadcast, 1);
});

test('POST /profile /highlights /export /send-message：行为保持不变', async () => {
  const { handler, calls } = createFixture();

  const profile = await call(handler, { method: 'POST', url: `${API}/profile`, headers: jsonHeaders(), body: { addWeakness: '量化' } });
  assert.equal(profile.status, 200);
  assert.deepEqual(profile.json(), { ok: true, profile: { defaultDepth: 'L2 原理通俗版', defaultStepMode: 'step', skills: [], projects: [], sources: [], mastered: [], weaknesses: [], history: [] }, profilePath: 'C:/tmp/cl-test/learner-profile.md' });
  assert.deepEqual(calls.updateProfile, [{ addWeakness: '量化' }]);
  assert.equal(calls.broadcast, 1);

  const hl = await call(handler, { method: 'POST', url: `${API}/highlights`, headers: jsonHeaders(), body: { lessonId: 'lesson-1', highlights: [{ id: 'h1' }] } });
  assert.equal(hl.status, 200);
  assert.equal(hl.json().ok, true);
  assert.equal(hl.json().count, 1);
  assert.deepEqual(calls.saveHighlights, [{ lessonId: 'lesson-1', highlights: [{ id: 'h1' }] }]);
  assert.equal(calls.broadcast, 1);

  const exp = await call(handler, { method: 'POST', url: `${API}/export`, headers: jsonHeaders(), body: { lessonId: 'lesson-1' } });
  assert.equal(exp.status, 200);
  assert.equal(exp.json().ok, true);
  assert.match(exp.json().filePath, /2026-12-20-120000-课程一\.md$/);
  assert.deepEqual(calls.exportNote, ['lesson-1']);
  assert.equal(calls.broadcast, 1);

  const msg = await call(handler, { method: 'POST', url: `${API}/send-message`, headers: jsonHeaders(), body: { sessionId: 'sess-x', text: '继续' } });
  assert.equal(msg.status, 200);
  assert.deepEqual(msg.json(), { ok: true, mode: 'followup', sessionId: 'sess-x' });
  assert.deepEqual(calls.deliver, [['sess-x', '继续']]);
  assert.equal(calls.broadcast, 1);
});

test('HTTP：非法 JSON / store 抛错 → 500；空 body POST 按 {} 处理', async () => {
  const { handler, calls } = createFixture();
  const bad = await call(handler, { method: 'POST', url: `${API}/profile`, headers: jsonHeaders(), rawBody: '{bad json' });
  assert.equal(bad.status, 500);
  assert.deepEqual(bad.json(), { ok: false, error: '请求体不是合法 JSON' });

  const empty = await call(handler, { method: 'POST', url: `${API}/profile`, headers: jsonHeaders(), rawBody: '' });
  assert.equal(empty.status, 200);
  assert.deepEqual(calls.updateProfile, [{}]);

  const f = createFixture();
  f.store.updateSettings = async () => {
    throw new Error('disk full');
  };
  const boom = await call(f.handler, { method: 'POST', url: `${API}/settings`, headers: jsonHeaders(), body: { autoCompact: true } });
  assert.equal(boom.status, 500);
  assert.deepEqual(boom.json(), { ok: false, error: 'disk full' });
  assert.equal(f.calls.broadcast, 0);
});

// ---------------------------------------------------------------------------
// Handler：SSE
// ---------------------------------------------------------------------------

test('GET /events：同源放行，hello 事件、广播写入与 close 清理', async () => {
  const fixture = createFixture();
  const req = makeReq({ method: 'GET', url: `${API}/events`, headers: { host: HOST, 'sec-fetch-site': 'same-origin' } });
  const res = makeRes();
  await fixture.handler(req, res);

  assert.equal(res.status, 200);
  assert.match(res.headers['content-type'], /^text\/event-stream/);
  assert.match(res.body, /"hello":true/);
  assert.equal(fixture.sseClients.size, 1);

  // 其它路由触发广播 → 写入 SSE
  const settings = await call(fixture.handler, { method: 'POST', url: `${API}/settings`, headers: jsonHeaders(), body: { autoCompact: false } });
  assert.equal(settings.status, 200);
  assert.match(res.body, /data: \{"revision":1,"lessonId":null/);

  req.emit('close');
  assert.equal(fixture.sseClients.size, 0);
});

test('createHttpHandler：缺 store 抛错', () => {
  assert.throws(() => createHttpHandler({}), /requires store/);
});
