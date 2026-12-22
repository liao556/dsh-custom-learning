// v1.5.2 host：B1 /file/read 白名单+黑名单+realpath；B2 readBody 3MB→413；B3 pendingStarts Map 按 session + TTL；
// B4 workbench notify.targetTab；B5 sessionLessons 轻持久化（session-links.json）。全部用临时目录，不碰真实数据。
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pathToFileURL } from 'node:url';
import { createStore } from '../lib/store.js';
import {
  VERSION,
  PENDING_START_TTL_MS,
  REQUEST_BODY_MAX_BYTES,
  apply,
  buildTools,
  createHttpHandler,
  readBody,
  readFileForViewer,
} from '../lib/index.js';

const HOST = '127.0.0.1:50416';
const API = '/api/custom-learning';
const WHITELIST_MESSAGE = '只能查看课程/工作台里登记过的文件（先在课件里点开的文件链接）';
const SENSITIVE_MESSAGE = '出于安全原因不能查看这个文件';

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

async function call(handler, opts = {}) {
  const method = String(opts.method || 'GET').toUpperCase();
  const res = makeRes();
  const headers = method === 'GET' ? { host: HOST, ...(opts.headers || {}) } : jsonHeaders(opts.headers || {});
  await handler(makeReq({ ...opts, method, headers }), res);
  return { status: res.status, body: res.json() };
}

// ---------------------------------------------------------------------------
// B1：/file/read 白名单 + 黑名单 + realpath
// ---------------------------------------------------------------------------

test('B1 /file/read：课程 fileLinks 与工作台 objects.files 登记过的文件可读；未登记/敏感（登记了也）拒；无 lesson 全拒', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v152-b1-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'cwd');
  const home = path.join(root, 'home');
  const elsewhere = path.join(root, 'elsewhere');
  await fs.mkdir(cwd);
  await fs.mkdir(home);
  await fs.mkdir(elsewhere);

  const abs = path.join(elsewhere, 'note.txt');
  await fs.writeFile(abs, '白名单内容', 'utf8');
  await fs.writeFile(path.join(cwd, 'local.txt'), '来自 cwd', 'utf8');
  await fs.writeFile(path.join(home, 'home-only.txt'), '来自 homedir', 'utf8');
  const unregistered = path.join(elsewhere, 'unregistered.txt');
  await fs.writeFile(unregistered, '未登记内容', 'utf8');
  const wbFile = path.join(elsewhere, 'wb-file.txt');
  await fs.writeFile(wbFile, '工作台登记文件内容', 'utf8');
  const envFile = path.join(elsewhere, '.env');
  await fs.writeFile(envFile, 'SECRET=1', 'utf8');

  const store = createStore({
    dataDir: path.join(root, 'data'),
    profilePath: path.join(root, 'gemini', 'learner-profile.md'),
    notesDir: path.join(root, 'gemini', 'notes'),
  });
  await store.saveLesson({
    lessonId: 'lesson-files',
    title: '文件白名单课',
    sections: [{
      id: 's1',
      title: '相关文件',
      content: '用于登记文件链接。',
      fileLinks: [
        { label: '绝对路径', uri: abs },
        { label: 'file URL', uri: pathToFileURL(abs).href },
        { label: '相对 cwd', uri: 'local.txt' },
        { label: '相对 home', uri: 'home-only.txt' },
        { label: '登记了的 .env', uri: envFile },
      ],
    }],
  });
  const wbSaved = await store.saveWorkbench('lesson-files', {
    title: '文件工作台',
    views: [{ id: 'v-flow', kind: 'flow', title: '流程' }],
    objects: [{ id: 'o1', label: '工作台文件', kind: 'file', files: [{ label: 'wb file', uri: wbFile }] }],
  });
  assert.equal(wbSaved.workbench.objects[0].files[0].uri, wbFile);

  // store.listFileLinkUris 是白名单数据源：两处登记 + 敏感文件原始 uri 都在里面（是否放行由 host 黑名单决定）。
  const allowed = await store.listFileLinkUris();
  for (const uri of [abs, pathToFileURL(abs).href, 'local.txt', 'home-only.txt', wbFile, envFile]) {
    assert.ok(allowed.includes(uri), `listFileLinkUris 应包含 ${uri}`);
  }

  const handler = createHttpHandler({ store, cwd, homeDir: home });
  const post = (uri) => call(handler, { method: 'POST', url: `${API}/file/read`, body: { uri } });

  const a = await post(abs);
  assert.equal(a.status, 200);
  assert.equal(a.body.ok, true);
  assert.equal(a.body.text, '白名单内容');
  assert.equal(path.resolve(a.body.path), path.resolve(abs));

  // 请求用 file:// 等价路径，仍按 realpath 命中登记项。
  const b = await post(pathToFileURL(abs).href);
  assert.equal(b.body.ok, true);
  assert.equal(b.body.text, '白名单内容');

  const c = await post('local.txt');
  assert.equal(c.body.ok, true);
  assert.equal(c.body.text, '来自 cwd');
  const d = await post('home-only.txt');
  assert.equal(d.body.ok, true);
  assert.equal(d.body.text, '来自 homedir');

  // 工作台 objects[].files[] 登记的文件同样可读。
  const e = await post(wbFile);
  assert.equal(e.body.ok, true);
  assert.equal(e.body.text, '工作台登记文件内容');

  // 未登记：200 + ok:false + FILE_NOT_ALLOWED（白名单文案）。
  const f = await post(unregistered);
  assert.equal(f.status, 200);
  assert.equal(f.body.ok, false);
  assert.equal(f.body.error, 'FILE_NOT_ALLOWED');
  assert.equal(f.body.message, WHITELIST_MESSAGE);

  // 登记了但命中黑名单：仍拒（安全文案）。
  const g = await post(envFile);
  assert.equal(g.status, 200);
  assert.equal(g.body.ok, false);
  assert.equal(g.body.error, 'FILE_NOT_ALLOWED');
  assert.equal(g.body.message, SENSITIVE_MESSAGE);

  // 无 lesson → 白名单为空 → 全部拒。
  const emptyStore = createStore({
    dataDir: path.join(root, 'empty-data'),
    profilePath: path.join(root, 'empty', 'learner-profile.md'),
    notesDir: path.join(root, 'empty', 'notes'),
  });
  const emptyHandler = createHttpHandler({ store: emptyStore, cwd, homeDir: home });
  const h = await call(emptyHandler, { method: 'POST', url: `${API}/file/read`, body: { uri: abs } });
  assert.equal(h.status, 200);
  assert.equal(h.body.ok, false);
  assert.equal(h.body.error, 'FILE_NOT_ALLOWED');
  assert.equal(h.body.message, WHITELIST_MESSAGE);
  assert.deepEqual(await emptyStore.listFileLinkUris(), []);

  // listFileLinkUris 缺失（旧 store）或抛错 → 降级为空白名单，全部拒而不是 500。
  const plainStore = { buildState: async () => ({}), dataDir: path.join(root, 'stub-data') };
  const h1 = await call(createHttpHandler({ store: plainStore, cwd, homeDir: home }), {
    method: 'POST',
    url: `${API}/file/read`,
    body: { uri: abs },
  });
  assert.equal(h1.status, 200);
  assert.equal(h1.body.ok, false);
  assert.equal(h1.body.error, 'FILE_NOT_ALLOWED');

  const brokenStore = { ...plainStore, listFileLinkUris: async () => { throw new Error('索引损坏'); } };
  const h2 = await call(createHttpHandler({ store: brokenStore, cwd, homeDir: home }), {
    method: 'POST',
    url: `${API}/file/read`,
    body: { uri: abs },
  });
  assert.equal(h2.status, 200);
  assert.equal(h2.body.ok, false);
  assert.equal(h2.body.error, 'FILE_NOT_ALLOWED');
});

test('B1 readFileForViewer：敏感路径黑名单大小写不敏感；target 与 realpath 都查，登记了也拒', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v152-black-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));

  const sensitive = [
    '.env', '.env.local', '.ENV', '.env.production',
    '.ssh/id_rsa', '.gnupg/secring.gpg', '.aws/credentials', '.kube/config', '.azure/config',
    'id_rsa', 'id_rsa.pub', 'ID_RSA', 'id_ed25519', 'id_ed25519.pub',
    'server.pem', 'private.key', 'private.KEY', 'cert.p12', 'cert.pfx',
    'cordis.patch.yml', 'CORDIS.PATCH.YML',
    'my-secret-notes.txt', 'db-password.txt', 'provider-credentials.json', 'apikey.txt', 'api_key.txt',
    '.dsh/custom-learning-data/settings.json', '.dsh/custom-learning-data/cordis.patch.yml',
  ];
  const registered = [];
  for (const rel of sensitive) {
    const file = path.join(root, ...rel.split('/'));
    await fs.mkdir(path.dirname(file), { recursive: true });
    await fs.writeFile(file, 'sensitive content', 'utf8');
    registered.push(file);
  }
  const okFile = path.join(root, 'docs', 'readme.md');
  await fs.mkdir(path.dirname(okFile), { recursive: true });
  await fs.writeFile(okFile, '正常文件', 'utf8');

  for (const file of registered) {
    // 即使该文件被课程登记（allowed 显式包含它），黑名单也先拒。
    const r = await readFileForViewer(file, { allowed: registered, cwd: root, homeDir: root });
    assert.equal(r.ok, false, `${file} 应被拒`);
    assert.equal(r.error, 'FILE_NOT_ALLOWED', `${file} 错误码`);
    assert.equal(r.message, SENSITIVE_MESSAGE, `${file} 文案`);
  }

  // file:// 里的敏感文件同样被拒（解码后再查）。
  const viaUrl = await readFileForViewer(pathToFileURL(registered[0]).href, { allowed: registered, cwd: root, homeDir: root });
  assert.equal(viaUrl.ok, false);
  assert.equal(viaUrl.error, 'FILE_NOT_ALLOWED');
  assert.equal(viaUrl.message, SENSITIVE_MESSAGE);

  // 带 .. 的未规范化路径也查得到敏感 basename / 段。
  const nonCanonical = `${path.join(root, 'docs')}${path.sep}..${path.sep}.env`;
  const viaDotDot = await readFileForViewer(nonCanonical, { allowed: registered, cwd: root, homeDir: root });
  assert.equal(viaDotDot.ok, false);
  assert.equal(viaDotDot.error, 'FILE_NOT_ALLOWED');
  assert.equal(viaDotDot.message, SENSITIVE_MESSAGE);

  // 普通文件登记后正常可读。
  const ok = await readFileForViewer(okFile, { allowed: [...registered, okFile], cwd: root, homeDir: root });
  assert.equal(ok.ok, true);
  assert.equal(ok.text, '正常文件');
});

test('B1 readFileForViewer：白名单按 realpath 对比；目录 junction/软链不能逃逸，链接指向 .dsh 仍被 realpath 黑名单拒', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v152-link-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const allowedDir = path.join(root, 'allowed-dir');
  const otherDir = path.join(root, 'other-dir');
  const secretDir = path.join(root, 'secret-root', '.dsh');
  await fs.mkdir(allowedDir, { recursive: true });
  await fs.mkdir(otherDir, { recursive: true });
  await fs.mkdir(secretDir, { recursive: true });
  const regFile = path.join(allowedDir, 'reg.txt');
  const otherFile = path.join(otherDir, 'other.txt');
  const secretFile = path.join(secretDir, 'notes.txt');
  await fs.writeFile(regFile, '已登记的内容', 'utf8');
  await fs.writeFile(otherFile, '未登记的内容', 'utf8');
  await fs.writeFile(secretFile, '真实路径在 .dsh 下', 'utf8');

  const linkType = process.platform === 'win32' ? 'junction' : 'dir';
  try {
    await fs.symlink(allowedDir, path.join(root, 'alias-allowed'), linkType);
    await fs.symlink(otherDir, path.join(root, 'escape-dir'), linkType);
    await fs.symlink(secretDir, path.join(root, 'innocent-dir'), linkType);
  } catch (err) {
    t.skip(`当前环境不能创建目录链接（${err?.code || err}），跳过 symlink/realpath 用例`);
    return;
  }

  // 1) 登记的是真实文件：直接读可过。
  const direct = await readFileForViewer(regFile, { allowed: [regFile], cwd: root, homeDir: root });
  assert.equal(direct.ok, true);
  assert.equal(direct.text, '已登记的内容');

  // 2) 别名目录指向“已登记文件”：请求 realpath == 登记 realpath → 允许。
  const aliasReq = path.join(root, 'alias-allowed', 'reg.txt');
  const viaAlias = await readFileForViewer(aliasReq, { allowed: [regFile], cwd: root, homeDir: root });
  assert.equal(viaAlias.ok, true, '允许文件是链接且 realpath 指向已登记文件时应允许');
  assert.equal(viaAlias.text, '已登记的内容');

  // 3) 别名目录指向未登记文件：请求 realpath ∉ 登记 realpath → 拒（不能靠软链逃逸）。
  const escapeReq = path.join(root, 'escape-dir', 'other.txt');
  const escaped = await readFileForViewer(escapeReq, { allowed: [regFile], cwd: root, homeDir: root });
  assert.equal(escaped.ok, false);
  assert.equal(escaped.error, 'FILE_NOT_ALLOWED');
  assert.equal(escaped.message, WHITELIST_MESSAGE);

  // 4) 登记一个“看似普通”的别名路径，但 realpath 落在 .dsh 下：黑名单查 realpath → 安全拒。
  const innocentReq = path.join(root, 'innocent-dir', 'notes.txt');
  const secretViaLink = await readFileForViewer(innocentReq, { allowed: [innocentReq], cwd: root, homeDir: root });
  assert.equal(secretViaLink.ok, false);
  assert.equal(secretViaLink.error, 'FILE_NOT_ALLOWED');
  assert.equal(secretViaLink.message, SENSITIVE_MESSAGE);

  // 5) 登记项本身用 file:// URL 也能命中同一 realpath。
  const viaUrlAllowed = await readFileForViewer(regFile, { allowed: [pathToFileURL(regFile).href], cwd: root, homeDir: root });
  assert.equal(viaUrlAllowed.ok, true);
  assert.equal(viaUrlAllowed.text, '已登记的内容');

  // 6) 未登记的绝对路径缺失文件也在白名单阶段被拒（不泄露是否存在）。
  const missing = path.join(root, 'missing.txt');
  const gone = await readFileForViewer(missing, { allowed: [regFile], cwd: root, homeDir: root });
  assert.equal(gone.ok, false);
  assert.equal(gone.error, 'FILE_NOT_ALLOWED');
  assert.equal(gone.message, WHITELIST_MESSAGE);
});

// ---------------------------------------------------------------------------
// B2：readBody 3 MB 上限 → 413
// ---------------------------------------------------------------------------

function rawBodyReq(chunks) {
  const req = new Readable({ read() {} });
  req.method = 'POST';
  req.url = '/x';
  req.headers = {};
  process.nextTick(() => {
    for (const chunk of chunks) req.push(chunk);
    req.push(null);
  });
  return req;
}

test('B2 readBody：小 body 正常；超限 reject 带 statusCode 413 / code PAYLOAD_TOO_LARGE；3MB 边界与自定义上限', async () => {
  assert.equal(REQUEST_BODY_MAX_BYTES, 3 * 1024 * 1024);

  assert.deepEqual(await readBody(rawBodyReq([JSON.stringify({ hello: '世界' })])), { hello: '世界' });
  assert.deepEqual(await readBody(rawBodyReq([''])), {});
  await assert.rejects(() => readBody(rawBodyReq(['{bad'])), /请求体不是合法 JSON/);

  // 自定义上限：超 1 字节即 reject，错误带 413 / PAYLOAD_TOO_LARGE / 中文文案。
  await assert.rejects(
    () => readBody(rawBodyReq(['12345']), 4),
    (err) => {
      assert.equal(err.statusCode, 413);
      assert.equal(err.code, 'PAYLOAD_TOO_LARGE');
      assert.equal(err.message, '请求体超过 3 MB 上限');
      return true;
    }
  );

  // 默认上限：恰好 3MB 的合法 JSON 可以读，多 1 字节即拒（分块累计）。
  const padLen = REQUEST_BODY_MAX_BYTES - Buffer.byteLength(JSON.stringify({ pad: '' }), 'utf8');
  const exact = JSON.stringify({ pad: 'a'.repeat(padLen) });
  assert.equal(Buffer.byteLength(exact, 'utf8'), REQUEST_BODY_MAX_BYTES);
  const parsed = await readBody(rawBodyReq([exact.slice(0, 1024 * 1024), exact.slice(1024 * 1024)]));
  assert.equal(parsed.pad.length, padLen);

  const overChunks = [exact.slice(0, 1024 * 1024), exact.slice(1024 * 1024), ' '];
  await assert.rejects(
    () => readBody(rawBodyReq(overChunks)),
    (err) => {
      assert.equal(err.statusCode, 413);
      assert.equal(err.code, 'PAYLOAD_TOO_LARGE');
      assert.equal(err.message, '请求体超过 3 MB 上限');
      return true;
    }
  );

  // 超限后不再结算：后续空 chunk 不会把已 reject 变成 resolve。
  const lateReq = rawBodyReq([]);
  const p = readBody(lateReq, 3);
  lateReq.push('1234');
  lateReq.push('');
  lateReq.push(null);
  await assert.rejects(() => p, (err) => err.statusCode === 413);
});

test('B2 handler：任一 POST 路由超 3MB → 413 JSON（PAYLOAD_TOO_LARGE）；小 body 正常走原路由', async () => {
  const calls = [];
  const store = {
    dataDir: 'C:/tmp/cl-v152/data',
    buildState: async () => ({}),
    async updateProfile(args) { calls.push(args); return { ok: true }; },
  };
  const handler = createHttpHandler({ store });
  const big = JSON.stringify({ uri: 'x', pad: 'a'.repeat(3 * 1024 * 1024) });
  const expected = { ok: false, error: 'PAYLOAD_TOO_LARGE', message: '请求体超过 3 MB 上限' };

  const bigFile = await call(handler, { method: 'POST', url: `${API}/file/read`, rawBody: big });
  assert.equal(bigFile.status, 413);
  assert.deepEqual(bigFile.body, expected);

  // 不是 409/500：任意 POST 路由都走同一个 413 映射。
  const bigProfile = await call(handler, { method: 'POST', url: `${API}/profile`, rawBody: big });
  assert.equal(bigProfile.status, 413);
  assert.deepEqual(bigProfile.body, expected);
  assert.equal(calls.length, 0, '超限请求不应进入业务 store 方法');

  // 小 body 照常处理。
  const small = await call(handler, { method: 'POST', url: `${API}/profile`, body: { addWeakness: '量化' } });
  assert.equal(small.status, 200);
  assert.equal(small.body.ok, true);
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], { addWeakness: '量化' });

  // JSON 非法仍是 500（原有行为），不走 413。
  const bad = await call(handler, { method: 'POST', url: `${API}/profile`, rawBody: '{bad' });
  assert.equal(bad.status, 500);
  assert.equal(bad.body.ok, false);
});

test('B2 真实 HTTP：4MB 上传收到 413 JSON（销毁请求流前先把 413 写回，不把客户端直接断开）', async (t) => {
  const store = { dataDir: 'C:/tmp/cl-v152/data', buildState: async () => ({}) };
  const handler = createHttpHandler({ store });
  const server = http.createServer((req, res) => {
    Promise.resolve(handler(req, res)).catch(() => {
      try { res.writeHead(500); res.end(); } catch { /* ignore */ }
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => {
    try { server.closeAllConnections?.(); } catch { /* ignore */ }
    server.close(() => resolve());
  }));
  const { port } = server.address();
  const big = JSON.stringify({ uri: 'x', pad: 'a'.repeat(4 * 1024 * 1024) });
  const res = await fetch(`http://127.0.0.1:${port}${API}/file/read`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: big,
  });
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { ok: false, error: 'PAYLOAD_TOO_LARGE', message: '请求体超过 3 MB 上限' });
});

// ---------------------------------------------------------------------------
// B3：pendingStarts Map 按 session + TTL + /start-dismiss
// ---------------------------------------------------------------------------

test('B3 buildTools：pendingStarts Map 按 session 隔离；B 开课/主课 render 不清 A；分支与匿名互不影响', async () => {
  const pendingStarts = new Map();
  const store = {
    async saveLesson(args) {
      return { lesson: { lessonId: args.lessonId || 'l-auto', title: args.title, parentLessonId: args.parentLessonId || null }, warnings: [] };
    },
  };
  const tools = buildTools({ store, pendingStarts });
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
  const start = byName.custom_learning_request_start;
  const render = byName.custom_learning_render;

  await start.execute({ title: 'A课' }, { agent: { id: 'sess-A' } });
  await start.execute({ title: 'B课' }, { agent: { id: 'sess-B' } });
  assert.equal(pendingStarts.size, 2);
  assert.equal(pendingStarts.get('sess-A').title, 'A课');
  assert.equal(pendingStarts.get('sess-B').title, 'B课');
  assert.equal(pendingStarts.get('sess-A').sessionId, 'sess-A');

  // B 主课 render → 只删 B，A 还在。
  await render.execute({ title: 'B课', lessonId: 'l-b' }, { agent: { id: 'sess-B' } });
  assert.equal(pendingStarts.has('sess-B'), false);
  assert.equal(pendingStarts.get('sess-A').title, 'A课');

  // A 分支 render 不清。
  await render.execute({ title: 'A分支', parentLessonId: 'l-a', branchAnchorQuote: '锚点' }, { agent: { id: 'sess-A' } });
  assert.equal(pendingStarts.get('sess-A').title, 'A课');

  // 别的会话 C 主课 render 也不清 A。
  await render.execute({ title: 'C课', lessonId: 'l-c' }, { agent: { id: 'sess-C' } });
  assert.equal(pendingStarts.get('sess-A').title, 'A课');

  // 无会话 → __default__；匿名主课 render 只清 __default__。
  await start.execute({ title: '匿名课' }, {});
  assert.equal(pendingStarts.get('__default__').title, '匿名课');
  await render.execute({ title: '匿名课', lessonId: 'l-anon' }, {});
  assert.equal(pendingStarts.has('__default__'), false);
  assert.equal(pendingStarts.get('sess-A').title, 'A课');

  // A 自己的主课 render → 清 A。
  await render.execute({ title: 'A课', lessonId: 'l-a' }, { agent: { id: 'sess-A' } });
  assert.equal(pendingStarts.has('sess-A'), false);
  assert.equal(pendingStarts.size, 0);
});

// 与 host-v14 同款的 apply() 端到端夹具（独立一份，避免跨文件耦合）。
function makeApplyEnv(tmpRoot) {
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
  const root = { inject(_deps, cb) { cb(ctx); }, get() { return undefined; } };
  apply(root, { dataDir, profilePath, notesDir });
  const route = captured.routes[0];

  async function callRoute(opts = {}) {
    const method = String(opts.method || 'GET').toUpperCase();
    const req = makeReq({
      ...opts,
      method,
      headers: method === 'GET' ? { host: HOST, ...(opts.headers || {}) } : jsonHeaders(opts.headers || {}),
    });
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
    return { status: res.status, body: res.json() };
  }

  return {
    tmpRoot,
    dataDir,
    captured,
    route,
    callRoute,
    dispose() {
      for (const dispose of captured.disposers.reverse()) {
        if (typeof dispose === 'function') dispose();
      }
    },
  };
}

test('B3 apply()：/state 按 session 取各自 pendingStart；非 scoped 取最新；/start-dismiss 按 id 删；TTL 10 分钟后过期', async (t) => {
  assert.equal(PENDING_START_TTL_MS, 10 * 60 * 1000);
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v152-b3-'));
  t.after(() => fs.rm(tmpRoot, { recursive: true, force: true }));
  const env = makeApplyEnv(tmpRoot);
  t.after(() => env.dispose());

  const start = env.captured.tools.get('custom_learning_request_start');
  const render = env.captured.tools.get('custom_learning_render');
  const stateOf = async (sid) => (await env.callRoute({ method: 'GET', url: `${API}/state${sid === undefined ? '' : `?sessionId=${encodeURIComponent(sid)}`}` })).body;

  // A、B 两个会话先后开课（间隔确保 createdAt 可比较）。
  await start.execute({ title: 'A课', projectType: 'Go2', hint: '讲A' }, { agent: { id: 'sess-A' } });
  await new Promise((resolve) => setTimeout(resolve, 10));
  await start.execute({ title: 'B课' }, { agent: { id: 'sess-B' } });
  await new Promise((resolve) => setTimeout(resolve, 10));

  const a1 = await stateOf('sess-A');
  assert.equal(a1.pendingStart.title, 'A课');
  assert.equal(a1.pendingStart.sessionId, 'sess-A');
  assert.equal(a1.pendingStart.projectType, 'Go2');
  const b1 = await stateOf('sess-B');
  assert.equal(b1.pendingStart.title, 'B课');
  assert.equal(b1.pendingStart.sessionId, 'sess-B');
  assert.equal(b1.pendingStart.title !== a1.pendingStart.title, true, 'A/B 的 pendingStart 互相隔离');
  assert.equal((await stateOf('sess-C')).pendingStart, null);
  assert.equal((await stateOf('')).pendingStart, null, '空 sid 不给任何 pendingStart');
  const legacy1 = await stateOf(undefined);
  assert.equal(legacy1.pendingStart.title, 'B课', '非 sessionScoped 旧行为取最新一条');

  // B 主课 render：只清 B；A 的 pendingStart 不被冲掉。
  const rb = await render.execute(
    { title: 'B课', lessonId: 'lesson-b', sections: [{ id: 's1', title: '块', content: 'B 课正文内容。'.repeat(20) }] },
    { agent: { id: 'sess-B' } }
  );
  assert.equal(rb.ok, true);
  assert.equal((await stateOf('sess-B')).pendingStart, null);
  assert.equal((await stateOf('sess-A')).pendingStart.title, 'A课', 'B 的 render 不能清 A 的 pendingStart');
  assert.equal((await stateOf(undefined)).pendingStart.title, 'A课', '最新剩下 A');

  // A 分支 render 不清；A 主课 render 才清自己。
  await render.execute(
    { title: 'A分支', parentLessonId: 'lesson-a', branchAnchorQuote: '锚点', sections: [{ id: 's1', title: '块', content: '分支正文。'.repeat(20) }] },
    { agent: { id: 'sess-A' } }
  );
  assert.equal((await stateOf('sess-A')).pendingStart.title, 'A课');
  const ra = await render.execute(
    { title: 'A课', lessonId: 'lesson-a', sections: [{ id: 's1', title: '块', content: 'A 课正文内容。'.repeat(20) }] },
    { agent: { id: 'sess-A' } }
  );
  assert.equal(ra.ok, true);
  assert.equal((await stateOf('sess-A')).pendingStart, null);
  assert.equal((await stateOf(undefined)).pendingStart, null);

  // /start-dismiss 按 id 删：错 id 不删，对 id 才删。
  const cStart = await start.execute({ title: 'C课' }, { agent: { id: 'sess-C' } });
  assert.equal(cStart.ok, true);
  const cPending = (await stateOf('sess-C')).pendingStart;
  assert.ok(cPending && cPending.id);
  const wrong = await env.callRoute({ method: 'POST', url: `${API}/start-dismiss`, body: { id: 'ps-not-mine' } });
  assert.equal(wrong.body.ok, true);
  assert.equal(wrong.body.dismissed, false);
  assert.equal((await stateOf('sess-C')).pendingStart.id, cPending.id);
  const right = await env.callRoute({ method: 'POST', url: `${API}/start-dismiss`, body: { id: cPending.id } });
  assert.equal(right.body.ok, true);
  assert.equal(right.body.dismissed, true);
  assert.equal((await stateOf('sess-C')).pendingStart, null);

  // 不带 id 的旧调用：删掉最先遍历到的一条（兼容旧行为）。
  await start.execute({ title: 'D课' }, { agent: { id: 'sess-D' } });
  const any = await env.callRoute({ method: 'POST', url: `${API}/start-dismiss`, body: {} });
  assert.equal(any.body.dismissed, true);
  assert.equal((await stateOf('sess-D')).pendingStart, null);

  // TTL：10 分钟后读取时自动清理（通过 Date.now 注入时间，createdAt 仍是真实 ISO）。
  await start.execute({ title: 'E课' }, { agent: { id: 'sess-E' } });
  assert.equal((await stateOf('sess-E')).pendingStart.title, 'E课');
  const realNow = Date.now;
  try {
    Date.now = () => realNow() + PENDING_START_TTL_MS + 1000;
    assert.equal((await stateOf('sess-E')).pendingStart, null, '超过 10 分钟的 pendingStart 应被 prune');
    assert.equal((await stateOf(undefined)).pendingStart, null);
  } finally {
    Date.now = realNow;
  }
  await start.execute({ title: 'F课' }, { agent: { id: 'sess-F' } });
  assert.equal((await stateOf('sess-F')).pendingStart.title, 'F课', '恢复时间后新开课正常');
});

// ---------------------------------------------------------------------------
// B4：workbench notify.targetTab
// ---------------------------------------------------------------------------

test('B4 workbench notify.targetTab：输入 views 有 flow/data/deps → code；否则只有 review → accept；空 → code（不看合并结果）', async () => {
  const broadcasts = [];
  const store = {
    async saveWorkbench(lessonId, workbench) {
      // 返回的“合并后 views”故意与输入相反，验证 targetTab 只按输入 views 判定。
      const inputKind = workbench?.views?.[0]?.kind;
      const mergedKind = inputKind === 'review' ? 'flow' : 'review';
      return {
        lesson: { title: '课标题' },
        workbench: { title: '工作台标题', views: [{ id: 'merged', kind: mergedKind }], objects: [] },
        warnings: [],
      };
    },
  };
  const tools = buildTools({ store, broadcastUpdate: (lessonId, meta) => broadcasts.push([lessonId, meta]) });
  const workbenchTool = tools.find((tool) => tool.name === 'custom_learning_workbench');

  const cases = [
    [[{ id: 'r1', kind: 'review', title: '验收' }], 'accept'],
    [[{ id: 'f1', kind: 'flow', title: '流程' }], 'code'],
    [[{ id: 'd1', kind: 'data', title: '数据' }], 'code'],
    [[{ id: 'p1', kind: 'deps', title: '依赖' }], 'code'],
    [[{ id: 'r1', kind: 'review' }, { id: 'f1', kind: 'flow' }], 'code'],
    [[{ id: 'r1', kind: 'review' }, { id: 'd1', kind: 'data' }], 'code'],
    [[{ id: 'r1', kind: 'review' }, { id: 'p1', kind: 'deps' }], 'code'],
    [[{ id: 'r1', kind: 'review' }, { id: 'f1', kind: 'flow' }, { id: 'd1', kind: 'data' }], 'code'],
    [[], 'code'],
    [undefined, 'code'],
  ];

  let index = 0;
  for (const [views, expected] of cases) {
    const workbench = { title: `wb-${index}`, ...(views === undefined ? {} : { views }) };
    const result = await workbenchTool.execute({ lessonId: `lesson-${index}`, workbench }, { agent: { id: 'sess-wb' } });
    assert.equal(result.ok, true, `case ${index} 应成功`);
    const [lessonId, meta] = broadcasts[broadcasts.length - 1];
    assert.equal(lessonId, `lesson-${index}`);
    assert.equal(meta.sessionId, 'sess-wb');
    assert.equal(meta.notify.kind, 'workbench');
    assert.equal(meta.notify.lessonId, `lesson-${index}`);
    assert.equal(meta.notify.title, '课标题');
    assert.equal(meta.notify.targetTab, expected, `views=${JSON.stringify(views)} 应得到 targetTab=${expected}`);
    assert.deepEqual(Object.keys(meta.notify).sort(), ['kind', 'lessonId', 'targetTab', 'title']);
    index += 1;
  }
  assert.equal(broadcasts.length, cases.length);

  // 只写 review 的完整 notify 形状。
  assert.deepEqual(broadcasts[0][1].notify, { kind: 'workbench', lessonId: 'lesson-0', title: '课标题', targetTab: 'accept' });
});

// ---------------------------------------------------------------------------
// B5：sessionLessons 轻持久化
// ---------------------------------------------------------------------------

test('B5 sessionLessons 持久化：render/workbench 写 session-links.json；新 apply 恢复；坏 JSON / 非对象忽略并可自愈', async (t) => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v152-b5-'));
  t.after(() => fs.rm(tmpRoot, { recursive: true, force: true }));
  const linksPath = path.join(tmpRoot, 'data', 'session-links.json');

  // 第一次 apply：render 与 workbench 都通过 onSessionLesson 落盘。
  const env1 = makeApplyEnv(tmpRoot);
  try {
    const render = env1.captured.tools.get('custom_learning_render');
    const workbench = env1.captured.tools.get('custom_learning_workbench');
    const r1 = await render.execute(
      { title: '持久化课', lessonId: 'lesson-persist', sections: [{ id: 's1', title: '块', content: '持久化正文。'.repeat(20) }] },
      { agent: { id: 'sess-persist' } }
    );
    assert.equal(r1.ok, true);
    let links = JSON.parse(await fs.readFile(linksPath, 'utf8'));
    assert.deepEqual(links, { 'sess-persist': 'lesson-persist' });

    const r2 = await render.execute(
      { title: '另一课', lessonId: 'lesson-other', sections: [{ id: 's1', title: '块', content: '另一课正文。'.repeat(20) }] },
      { agent: { id: 'sess-other' } }
    );
    assert.equal(r2.ok, true);
    links = JSON.parse(await fs.readFile(linksPath, 'utf8'));
    assert.deepEqual(links, { 'sess-persist': 'lesson-persist', 'sess-other': 'lesson-other' });

    // workbench 也调 onSessionLesson：把 sess-persist 的绑定更新到 lesson-other 并落盘。
    const wb = await workbench.execute(
      {
        lessonId: 'lesson-other',
        workbench: { title: '验收', views: [{ id: 'r1', kind: 'review', rows: [{ id: 'row1', requirement: '需求', verdict: 'ok' }] }] },
      },
      { agent: { id: 'sess-persist' } }
    );
    assert.equal(wb.ok, true);
    links = JSON.parse(await fs.readFile(linksPath, 'utf8'));
    assert.deepEqual(links, { 'sess-persist': 'lesson-other', 'sess-other': 'lesson-other' });
  } finally {
    env1.dispose();
  }

  // 第二次 apply 共享同一 dataDir：/state?sessionId= 恢复上次绑定的课。
  const env2 = makeApplyEnv(tmpRoot);
  try {
    const state = await env2.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-persist` });
    assert.equal(state.status, 200);
    assert.equal(state.body.currentLesson.lessonId, 'lesson-other');
    const other = await env2.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-other` });
    assert.equal(other.body.currentLesson.lessonId, 'lesson-other');
    const fresh = await env2.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-brand-new` });
    assert.equal(fresh.body.currentLesson, null, '没绑定过的新会话仍是起始页');
  } finally {
    env2.dispose();
  }

  // 坏 JSON：启动忽略，不抛；新绑定写盘后自愈。
  await fs.writeFile(linksPath, '{broken', 'utf8');
  const env3 = makeApplyEnv(tmpRoot);
  try {
    const bad = await env3.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-persist` });
    assert.equal(bad.status, 200);
    assert.equal(bad.body.currentLesson, null, '坏文件按空 Map 启动');
    const render = env3.captured.tools.get('custom_learning_render');
    const r3 = await render.execute(
      { title: '修复课', lessonId: 'lesson-repair', sections: [{ id: 's1', title: '块', content: '修复正文。'.repeat(20) }] },
      { agent: { id: 'sess-repair' } }
    );
    assert.equal(r3.ok, true);
    const repaired = JSON.parse(await fs.readFile(linksPath, 'utf8'));
    assert.deepEqual(repaired, { 'sess-repair': 'lesson-repair' }, '坏文件被正常写盘覆盖');
  } finally {
    env3.dispose();
  }

  // 非对象 JSON（数组）也忽略，不影响启动。
  await fs.writeFile(linksPath, '[]', 'utf8');
  const env4 = makeApplyEnv(tmpRoot);
  try {
    const state = await env4.callRoute({ method: 'GET', url: `${API}/state?sessionId=sess-repair` });
    assert.equal(state.status, 200);
    assert.equal(state.body.currentLesson, null);
  } finally {
    env4.dispose();
  }
});

test('B6 版本：VERSION 为 1.5.2（skill 未改）', () => {
  assert.equal(VERSION, '1.5.2');
});
