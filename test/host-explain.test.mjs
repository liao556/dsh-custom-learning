import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import {
  buildExplainPrompt,
  parseExplainAnswers,
  pickLowestReasoningEffort,
  validateExplainBody,
  createHttpHandler,
} from '../lib/index.js';
import { makeTempStore } from './store-helpers.mjs';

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
    json() { return JSON.parse(this.chunks.join('')); },
  };
}
async function call(handler, { headers = {}, ...opts } = {}) {
  const req = makeReq({ headers: { host: HOST, origin: ORIGIN, 'content-type': 'application/json', 'sec-fetch-site': 'same-origin', ...headers }, ...opts });
  const res = makeRes();
  await handler(req, res);
  return { status: res.status, json: res.json() };
}

function sampleItems(n = 2) {
  const all = [
    { term: '数据', context: '问回来的是一堆原始数据，脚本负责排序、分组、画成面板。', sectionId: 'overview' },
    { term: '脚本', context: '它是一段运行在浏览器里的脚本。', sectionId: 's1' },
    { term: '接口', context: '脚本去请求小雅的任务接口。', sectionId: 's1' },
  ];
  return all.slice(0, n);
}

test('buildExplainPrompt keeps prompt tiny and asks for a JSON array', () => {
  const { system, user } = buildExplainPrompt(sampleItems(2));
  assert.ok(system.includes('JSON'));
  assert.ok(system.length < 200);
  assert.ok(user.includes('数据') && user.includes('脚本'));
  assert.ok(user.length < 400);
});

test('parseExplainAnswers handles array, fenced JSON, reordered terms and single plain-text fallback', () => {
  const items = sampleItems(2);
  const ok = parseExplainAnswers('[{"term":"脚本","answer":"乙"},{"term":"数据","answer":"甲"}]', items);
  assert.deepEqual(ok, ['甲', '乙']);
  const fenced = parseExplainAnswers('```json\n[{"term":"数据","answer":"甲"},{"term":"脚本","answer":"乙"}]\n```', items);
  assert.deepEqual(fenced, ['甲', '乙']);
  const single = parseExplainAnswers('  这里的「数据」指平台返回的任务信息。  ', [items[0]]);
  assert.deepEqual(single, ['这里的「数据」指平台返回的任务信息。']);
  assert.equal(parseExplainAnswers('完全不是 JSON 的一段话', items), null);
  assert.equal(parseExplainAnswers('[{"term":"数据","answer":"甲"}]', items), null);
  assert.equal(parseExplainAnswers('', items), null);
});

test('pickLowestReasoningEffort picks off/none/low over high/max', () => {
  assert.equal(pickLowestReasoningEffort({ reasoning: { efforts: [{ id: 'high', name: 'High' }, { id: 'max', name: 'Max' }, { id: 'low', name: 'Low' }, { id: 'off', name: 'Off' }] } }), 'off');
  assert.equal(pickLowestReasoningEffort({ reasoning: { efforts: [{ id: 'medium' }, { id: 'minimal' }] } }), 'minimal');
  assert.equal(pickLowestReasoningEffort({ reasoning: { efforts: [{ id: 'max' }, { id: 'high' }] } }), 'high');
  assert.equal(pickLowestReasoningEffort({}), undefined);
  assert.equal(pickLowestReasoningEffort({ reasoning: { efforts: [] } }), undefined);
});

test('validateExplainBody enforces 1–5 items and per-item limits', () => {
  assert.equal(validateExplainBody({ lessonId: 'l1', items: [] }).ok, false);
  assert.equal(validateExplainBody({ lessonId: 'l1', items: sampleItems(3).concat(sampleItems(3)) }).ok, false);
  assert.equal(validateExplainBody({ lessonId: 'l1', items: [{ term: '词', context: 'x' }] }).ok, false);
  assert.equal(validateExplainBody({ lessonId: 'l1', items: [{ term: 'x'.repeat(41), sectionId: 's1' }] }).ok, false);
  const ok = validateExplainBody({ lessonId: 'l1', items: [{ term: ' 脚本 ', context: '语境', sectionId: 's1' }, { term: '数据', parentId: 'tm-1' }] });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.items[0], { term: '脚本', context: '语境', sectionId: 's1' });
  assert.deepEqual(ok.items[1], { term: '数据', context: '', parentId: 'tm-1' });
});

test('POST /explain saves term notes from the fast LLM path and broadcasts; supports nested parent scope', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'ex-1', title: '查词测试', overview: { oneLiner: '一句话' }, sections: [{ id: 's1', title: '模块', content: '正文' }] });
  let broadcasts = 0;
  const handler = createHttpHandler({
    store,
    broadcastUpdate: () => { broadcasts += 1; },
    explainWithLlm: async (items) => ({ ok: true, answers: items.map((it) => '这是「' + it.term + '」在语境里的解释。') }),
  });
  const r1 = await call(handler, { body: { lessonId: 'ex-1', items: sampleItems(2) } });
  assert.equal(r1.status, 200);
  assert.equal(r1.json.ok, true);
  assert.equal(r1.json.added, 2);
  assert.ok(r1.json.ms >= 0);
  assert.equal(broadcasts, 1);
  let lesson = await store.readLesson('ex-1');
  const root = lesson.termNotes.find((n) => n.term === '数据');
  assert.equal(root.sectionId, 'overview');
  assert.equal(root.answer, '这是「数据」在语境里的解释。');

  const r2 = await call(handler, { body: { lessonId: 'ex-1', items: [{ term: '子词', context: '在解释里', parentId: root.id }] } });
  assert.equal(r2.json.ok, true);
  lesson = await store.readLesson('ex-1');
  const child = lesson.termNotes.find((n) => n.term === '子词');
  assert.equal(child.parentId, root.id);
  assert.equal(child.depth, 1);
  assert.equal(child.sectionId, 'overview');
});

test('POST /explain returns fallback when LLM is unavailable/fails, and never writes a half note', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'ex-2', title: '查词失败测试', overview: { oneLiner: 'x' }, sections: [{ id: 's1', title: '模块', content: '正文' }] });
  let broadcasts = 0;

  const noLlm = createHttpHandler({ store, broadcastUpdate: () => { broadcasts += 1; } });
  const r1 = await call(noLlm, { body: { lessonId: 'ex-2', items: sampleItems(1) } });
  assert.equal(r1.json.ok, false);
  assert.equal(r1.json.fallback, true);

  const failing = createHttpHandler({
    store,
    broadcastUpdate: () => { broadcasts += 1; },
    explainWithLlm: async () => { throw new Error('boom'); },
  });
  const r2 = await call(failing, { body: { lessonId: 'ex-2', items: sampleItems(1) } });
  assert.equal(r2.json.ok, false);
  assert.equal(r2.json.fallback, true);
  assert.equal(r2.json.error, 'boom');

  const badShape = createHttpHandler({
    store,
    broadcastUpdate: () => { broadcasts += 1; },
    explainWithLlm: async () => ({ ok: true, answers: [] }),
  });
  const r3 = await call(badShape, { body: { lessonId: 'ex-2', items: sampleItems(1) } });
  assert.equal(r3.json.ok, false);
  assert.equal(r3.json.fallback, true);
  assert.equal(broadcasts, 0);
  const lesson = await store.readLesson('ex-2');
  assert.equal((lesson.termNotes || []).length, 0);
});

test('POST /explain requires JSON + same-origin like other writes', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'ex-3', title: '来源校验', overview: { oneLiner: 'x' }, sections: [{ id: 's1', title: '模块', content: '正文' }] });
  const handler = createHttpHandler({ store, explainWithLlm: async (items) => ({ ok: true, answers: items.map(() => '答案') }) });
  const textPlain = await call(handler, { headers: { 'content-type': 'text/plain' }, body: { lessonId: 'ex-3', items: sampleItems(1) } });
  assert.equal(textPlain.status, 415);
  const cross = await call(handler, { headers: { 'sec-fetch-site': 'cross-site' }, body: { lessonId: 'ex-3', items: sampleItems(1) } });
  assert.equal(cross.status, 403);
  const badOrigin = await call(handler, { headers: { origin: 'http://evil.example' }, body: { lessonId: 'ex-3', items: sampleItems(1) } });
  assert.equal(badOrigin.status, 403);
});
