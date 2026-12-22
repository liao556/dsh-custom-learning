import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import { buildTools, createHttpHandler } from '../lib/index.js';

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
    status: 0, headers: {}, chunks: [],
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

test('request_start 工具：按 session 写入 pendingStarts Map 并广播；本会话主课 render 成功后清掉', async () => {
  const pendingStarts = new Map();
  const broadcasts = [];
  const fakeStore = { saveLesson: async (args) => ({ lesson: { lessonId: args.lessonId || 'l-1', title: args.title, parentLessonId: args.parentLessonId || null }, warnings: [] }) };
  const tools = buildTools({ store: fakeStore, broadcastUpdate: (lid) => broadcasts.push(lid), pendingStarts });
  const start = tools.find((t) => t.name === 'custom_learning_request_start');
  const render = tools.find((t) => t.name === 'custom_learning_render');
  assert.ok(start && render);

  const r = await start.execute({ title: '游鲸项目', projectType: '机器狗巡检系统', hint: '讲解游鲸项目' }, { agent: { id: 's1' } });
  assert.equal(r.ok, true);
  const pending = pendingStarts.get('s1');
  assert.ok(pending && pending.title === '游鲸项目');
  assert.equal(pending.projectType, '机器狗巡检系统');
  assert.equal(pending.sessionId, 's1');
  assert.equal(broadcasts.length, 1);
  assert.equal(broadcasts[0], null);

  // 分支 render 不应清掉；主课 render 才清
  await render.execute({ title: '子分支', parentLessonId: 'p1', branchAnchorQuote: 'q' }, { agent: { id: 's1' } });
  assert.ok(pendingStarts.get('s1'), '分支 render 不应清 pendingStart');
  await render.execute({ title: '游鲸项目' }, { agent: { id: 's1' } });
  assert.equal(pendingStarts.get('s1'), undefined);

  const empty = await start.execute({ title: '   ' }, {});
  assert.equal(empty.ok, false);
});

test('GET /state 带 pendingStart；POST /start-dismiss 清除并广播', async () => {
  let pending = { id: 'ps-1', title: '游鲸项目', projectType: 'Go2', hint: '', createdAt: '2026-12-21T00:00:00.000Z' };
  let broadcasts = 0;
  const fakeStore = { buildState: async () => ({ currentLesson: null, lessonsIndex: [], profile: null, profilePath: '/tmp/p.md' }) };
  const handler = createHttpHandler({
    store: fakeStore,
    broadcastUpdate: () => { broadcasts += 1; },
    getPendingStart: () => pending,
    dismissPendingStart: (id) => { if (pending && (!id || pending.id === id)) { pending = null; return true; } return false; },
  });

  const s1 = await call(handler, { method: 'GET', url: `${API}/state` });
  assert.equal(s1.status, 200);
  assert.deepEqual(s1.body.pendingStart, { id: 'ps-1', title: '游鲸项目', projectType: 'Go2', hint: '', createdAt: '2026-12-21T00:00:00.000Z' });

  // 不匹配的 id 不清
  const s2 = await call(handler, { method: 'POST', url: `${API}/start-dismiss`, body: { id: 'ps-other' } });
  assert.equal(s2.body.dismissed, false);
  assert.equal(broadcasts, 0);

  const s3 = await call(handler, { method: 'POST', url: `${API}/start-dismiss`, body: { id: 'ps-1' } });
  assert.equal(s3.body.ok, true);
  assert.equal(s3.body.dismissed, true);
  assert.equal(broadcasts, 1);
  const s4 = await call(handler, { method: 'GET', url: `${API}/state` });
  assert.equal(s4.body.pendingStart, null);
});
