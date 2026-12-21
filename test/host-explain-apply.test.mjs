import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply } from '../lib/index.js';
import { createStore } from '../lib/store.js';

const HOST = '127.0.0.1:50416';
const ORIGIN = `http://${HOST}`;
const API = '/api/custom-learning';

function makeReq({ method = 'POST', url = `${API}/explain`, headers = {}, body } = {}) {
  const req = new Readable({ read() {} });
  req.method = method;
  req.url = url;
  req.headers = headers;
  const payload = body !== undefined ? JSON.stringify(body) : null;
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
    writeHead(status, headers = {}) { this.status = status; this.headers = { ...headers }; return this; },
    write(c) { this.chunks.push(String(c)); return true; },
    end(c) { if (c != null) this.chunks.push(String(c)); this.ended = true; return this; },
    get body() { return this.chunks.join(''); },
  };
}

test('apply() wires /explain to DSH llm.stream with the lowest reasoning effort and no session context', async (t) => {
  const rootDir = await fs.mkdtemp(path.join(os.tmpdir(), 'cl-explain-apply-'));
  t.after(() => fs.rm(rootDir, { recursive: true, force: true }));
  const dataDir = path.join(rootDir, 'data');
  const profilePath = path.join(rootDir, 'gemini', 'learner-profile.md');
  const notesDir = path.join(rootDir, 'gemini', 'notes');
  const store = createStore({ dataDir, profilePath, notesDir });
  await store.saveLesson({ lessonId: 'fast-1', title: '直连查词测试', overview: { oneLiner: '一句话' }, sections: [{ id: 's1', title: '模块', content: '正文' }] });

  let routeHandler = null;
  let streamOptions = null;
  let capturedTools = {};
  const llm = {
    resolveModelInfo: async () => ({ reasoning: { efforts: [{ id: 'high', name: 'High' }, { id: 'max', name: 'Max' }, { id: 'off', name: 'Off' }] } }),
    stream: (options) => {
      streamOptions = options;
      return (async function* () {
        yield { type: 'text-delta', index: 0, text: '[{"term":"数据","answer":"平台返回的任务信息。"}]' };
        yield { type: 'finish', reason: { kind: 'stop' } };
      })();
    },
  };
  const root = {
    inject(deps, cb) {
      const ctx = {
        effect(fn) { const d = fn(); return typeof d === 'function' ? d : () => {}; },
        tools: { register(def) { capturedTools[def.name] = def; return () => {}; } },
        skills: { register() { return () => {}; } },
        webServer: { register(route) { routeHandler = route.handler; return () => {}; } },
        get() { return undefined; },
      };
      cb(ctx);
    },
    get(name) {
      if (name === 'llm') return llm;
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'deepseek-official', model: 'deepseek-flash' }) };
      return undefined;
    },
  };
  apply(root, { dataDir, profilePath, notesDir });
  assert.equal(typeof routeHandler, 'function');
  assert.ok(capturedTools.custom_learning_explain_terms, 'tools still registered');

  const res = makeRes();
  await routeHandler(makeReq({
    headers: { host: HOST, origin: ORIGIN, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: { lessonId: 'fast-1', items: [{ term: '数据', context: '问回来的是一堆原始数据。', sectionId: 'overview' }] },
  }), res);
  // apply() 注册的包装器不返回 promise（fire-and-forget），等响应写完
  for (let i = 0; i < 400 && !res.ended; i += 1) await new Promise((r) => setTimeout(r, 5));
  const json = JSON.parse(res.body);
  assert.equal(json.ok, true);
  assert.equal(json.added, 1);

  // 真正传给 llm.stream 的参数：只有一个极短 prompt、不带 sessionId、不带整段会话、用最低推理档
  assert.ok(streamOptions);
  assert.equal(streamOptions.provider, 'deepseek-official');
  assert.equal(streamOptions.model, 'deepseek-flash');
  assert.equal(streamOptions.reasoningEffort, 'off');
  assert.equal(streamOptions.sessionId, undefined);
  assert.equal(streamOptions.messages.length, 1);
  assert.equal(streamOptions.messages[0].role, 'user');
  assert.ok(streamOptions.system.length < 250);
  assert.ok(JSON.stringify(streamOptions.messages).length < 500);
  assert.ok(!JSON.stringify(streamOptions.messages).includes('xiaoya'));

  const lesson = await store.readLesson('fast-1');
  const note = lesson.termNotes.find((n) => n.term === '数据');
  assert.ok(note);
  assert.equal(note.sectionId, 'overview');
  assert.equal(note.answer, '平台返回的任务信息。');

  // diagnostics 能看出快路径可用（供用户/验证脚本确认重启后确实加载了新代码）
  const dres = makeRes();
  await routeHandler(makeReq({ method: 'GET', url: `${API}/diagnostics`, headers: { host: HOST } }), dres);
  for (let i = 0; i < 400 && !dres.ended; i += 1) await new Promise((r) => setTimeout(r, 5));
  const diag = JSON.parse(dres.body);
  assert.equal(diag.fastExplain.available, true);
  assert.equal(diag.fastExplain.model, 'deepseek-flash');
  assert.equal(diag.fastExplain.effort, 'off');
});
