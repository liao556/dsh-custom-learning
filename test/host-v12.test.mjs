// v1.2 host 路由测试（CONTRACT §2）：临时目录 + 真实 store（新方法未就绪时对应集成用例 skip，stub 用例始终运行）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createStore } from '../lib/store.js';
import {
  VERSION,
  CONFLICT_MESSAGE,
  buildPackageFileName,
  createHttpHandler,
  readFileForViewer,
  systemOpener,
  FILE_READ_MAX_BYTES,
} from '../lib/index.js';

const HOST = '127.0.0.1:50416';
const API = '/api/custom-learning';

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

async function call(handler, opts = {}) {
  const req = makeReq(opts);
  const res = makeRes();
  await handler(req, res);
  return { status: res.status, headers: res.headers, body: res.body, json: () => res.json() };
}

function jsonHeaders(extra = {}) {
  return { host: HOST, 'content-type': 'application/json', ...extra };
}

// 真实临时 store + 可注入 spawn 的 handler。
async function makeFixture(options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-host-v12-'));
  const dataDir = path.join(root, 'data');
  const profilePath = path.join(root, 'gemini', 'learner-profile.md');
  const notesDir = path.join(root, 'gemini', 'notes');
  const store = createStore({ dataDir, profilePath, notesDir });
  const broadcasts = [];
  let revision = 0;
  const broadcastUpdate = (lessonId) => {
    broadcasts.push(lessonId);
    revision += 1;
  };
  const spawned = [];
  const spawnProcess =
    options.spawnProcess ||
    ((command, args, spawnOptions) => {
      const rec = { command, args, spawnOptions, unref: 0, errorHandler: 0 };
      spawned.push(rec);
      return {
        unref() {
          rec.unref += 1;
        },
        on(event) {
          if (event === 'error') rec.errorHandler += 1;
        },
      };
    });
  const handler = createHttpHandler({
    store,
    broadcastUpdate,
    getRevision: () => revision,
    sseClients: new Set(),
    version: VERSION,
    platform: options.platform || process.platform,
    spawnProcess,
    ...(options.now ? { now: options.now } : {}),
    ...(options.cwd ? { cwd: options.cwd } : {}),
    ...(options.homeDir ? { homeDir: options.homeDir } : {}),
  });
  async function post(route, body, headers = {}) {
    return call(handler, { method: 'POST', url: `${API}${route}`, headers: jsonHeaders(headers), body });
  }
  async function get(route, headers = {}) {
    return call(handler, { method: 'GET', url: `${API}${route}`, headers: { host: HOST, ...headers } });
  }
  return {
    root,
    dataDir,
    profilePath,
    notesDir,
    store,
    handler,
    broadcasts,
    spawned,
    post,
    get,
    async cleanup() {
      await fs.rm(root, { recursive: true, force: true });
    },
  };
}

// 纯内存 stub store，用来测路由接线/错误分支，不依赖 store 新方法。
function makeStubHandler(storeOverrides = {}, extra = {}) {
  const calls = { broadcast: [], buildState: [], spawn: [] };
  const state = {
    currentLesson: null,
    lessonsIndex: [],
    profile: { defaultDepth: '', defaultStepMode: 'step', skills: [], projects: [], sources: [], mastered: [], weaknesses: [], history: [] },
    settings: {},
    profileDraft: null,
    snapshots: [],
  };
  const store = {
    async buildState(lessonId) {
      calls.buildState.push(lessonId);
      return JSON.parse(JSON.stringify(state));
    },
    ...storeOverrides,
  };
  const handler = createHttpHandler({
    store,
    broadcastUpdate: (lessonId) => calls.broadcast.push(lessonId),
    platform: 'win32',
    spawnProcess: (command, args, spawnOptions) => {
      calls.spawn.push({ command, args, spawnOptions });
      return { unref() {}, on() {} };
    },
    now: () => new Date(2026, 11, 21),
    ...extra,
  });
  return { handler, store, calls, state };
}

// ---------------------------------------------------------------------------
// 纯函数：opener / 课程包文件名
// ---------------------------------------------------------------------------

test('systemOpener 按平台选择命令；buildPackageFileName 清洗标题并带日期', () => {
  assert.deepEqual(systemOpener('win32', 'C:/x/notes'), { command: 'explorer.exe', args: ['C:/x/notes'] });
  assert.deepEqual(systemOpener('darwin', '/tmp/notes'), { command: 'open', args: ['/tmp/notes'] });
  assert.deepEqual(systemOpener('linux', '/tmp/notes'), { command: 'xdg-open', args: ['/tmp/notes'] });

  const day = new Date(2026, 11, 21);
  assert.equal(buildPackageFileName('课程一', day), '课程一-20261221.json');
  assert.equal(buildPackageFileName('课/程:一 <x>', day), '课程一-x-20261221.json');
  assert.equal(buildPackageFileName('   ', day), '学习课程-20261221.json');
  assert.equal(buildPackageFileName(undefined, day), '学习课程-20261221.json');
  const tricky = buildPackageFileName('../../etc/passwd', day);
  assert.ok(!tricky.includes('/') && !tricky.includes('\\') && !tricky.includes(':'), `不安全文件名：${tricky}`);
  assert.ok(tricky.endsWith('-20261221.json'));
  const long = buildPackageFileName('长'.repeat(100), day);
  assert.equal(long, `${'长'.repeat(48)}-20261221.json`);
  assert.equal(buildPackageFileName('a\u0001b?c*d', day), 'abcd-20261221.json');
});

// ---------------------------------------------------------------------------
// POST /file/read
// ---------------------------------------------------------------------------

test('POST /file/read：绝对路径、file://、相对路径（cwd 优先、homedir 兜底）读取真实临时文件', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v12-files-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const cwd = path.join(root, 'cwd');
  const home = path.join(root, 'home');
  const elsewhere = path.join(root, 'elsewhere');
  await fs.mkdir(cwd);
  await fs.mkdir(home);
  await fs.mkdir(elsewhere);
  const abs = path.join(elsewhere, 'abs.txt');
  await fs.writeFile(abs, '绝对路径内容', 'utf8');
  await fs.writeFile(path.join(cwd, 'local.txt'), '来自 cwd', 'utf8');
  await fs.writeFile(path.join(home, 'home-only.txt'), '来自 homedir', 'utf8');
  await fs.writeFile(path.join(cwd, 'both.txt'), 'cwd 优先', 'utf8');
  await fs.writeFile(path.join(home, 'both.txt'), 'home 兜底', 'utf8');
  const unregistered = path.join(elsewhere, 'unregistered.txt');
  await fs.writeFile(unregistered, '未登记文件', 'utf8');

  const f = await makeFixture({ cwd, homeDir: home });
  t.after(() => f.cleanup());
  // v1.5.2：/file/read 只允许读取课程/工作台登记过的链接，先把本用例要读的文件登记进一门课。
  await f.store.saveLesson({
    lessonId: 'v12-files-fixture',
    title: '文件查看白名单夹具',
    sections: [{
      id: 's1',
      title: '相关文件',
      content: '只用于登记文件链接。',
      fileLinks: [
        { label: '绝对路径', uri: abs },
        { label: 'file URL', uri: pathToFileURL(abs).href },
        { label: 'cwd 相对路径', uri: 'local.txt' },
        { label: 'homedir 相对路径', uri: 'home-only.txt' },
        { label: '两处都有（cwd 优先）', uri: 'both.txt' },
      ],
    }],
  });

  const absRes = await f.post('/file/read', { uri: abs });
  assert.equal(absRes.status, 200);
  const aj = absRes.json();
  assert.equal(aj.ok, true);
  assert.equal(aj.text, '绝对路径内容');
  assert.equal(aj.bytes, Buffer.byteLength('绝对路径内容', 'utf8'));
  assert.equal(path.resolve(aj.path), path.resolve(abs));

  const urlRes = await f.post('/file/read', { uri: pathToFileURL(abs).href });
  assert.equal(urlRes.status, 200);
  const uj = urlRes.json();
  assert.equal(uj.ok, true);
  assert.equal(uj.text, '绝对路径内容');
  assert.equal(path.resolve(uj.path), path.resolve(abs));

  const local = await f.post('/file/read', { uri: 'local.txt' });
  assert.equal(local.json().ok, true);
  assert.equal(local.json().text, '来自 cwd');
  assert.equal(path.resolve(local.json().path), path.resolve(cwd, 'local.txt'));

  const homeOnly = await f.post('/file/read', { uri: 'home-only.txt' });
  assert.equal(homeOnly.json().ok, true);
  assert.equal(homeOnly.json().text, '来自 homedir');
  assert.equal(path.resolve(homeOnly.json().path), path.resolve(home, 'home-only.txt'));

  const both = await f.post('/file/read', { uri: 'both.txt' });
  assert.equal(both.json().ok, true);
  assert.equal(both.json().text, 'cwd 优先');

  const trimmed = await f.post('/file/read', { uri: `  ${abs}  ` });
  assert.equal(trimmed.json().ok, true);
  assert.equal(trimmed.json().text, '绝对路径内容');

  // v1.5.2：未登记文件一律 FILE_NOT_ALLOWED（仍是 200 + ok:false）。
  const denied = await f.post('/file/read', { uri: unregistered });
  assert.equal(denied.status, 200);
  assert.equal(denied.json().ok, false);
  assert.equal(denied.json().error, 'FILE_NOT_ALLOWED');
  assert.ok(denied.json().message.includes('只能查看课程/工作台里登记过的文件'));

  assert.equal(await fs.readFile(abs, 'utf8'), '绝对路径内容', '只读：原文件不变');
  assert.equal(f.broadcasts.length, 0);
});

test('readFileForViewer：空/非法 uri、缺失、目录、二进制与控制字符过多都只返回错误码，不抛异常', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v12-read-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'folder');
  await fs.mkdir(folder);
  const missing = path.join(root, 'missing.txt');
  const bufs = {
    nuls: Buffer.from('abc\u0000def', 'utf8'),
    invalidUtf8: Buffer.from([0xff, 0xfe, 0x80, 0x81]),
    controls: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 11, 12, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23]),
  };
  for (const [name, buf] of Object.entries(bufs)) await fs.writeFile(path.join(root, name), buf);
  const good = path.join(root, 'good.txt');
  const goodText = '第一行\t制表\n第二行\r\n第三行包含 “中文” 与 emoji 🙂\n';
  await fs.writeFile(good, goodText, 'utf8');
  const allowedAll = [folder, ...Object.keys(bufs).map((name) => path.join(root, name)), good];

  for (const uri of [undefined, null, '', '   ', 123, {}, ['x']]) {
    const r = await readFileForViewer(uri);
    assert.equal(r.ok, false, `uri=${JSON.stringify(uri)} 应失败`);
    assert.equal(r.error, 'INVALID_URI');
    assert.equal(typeof r.message, 'string');
  }
  const badUrl = await readFileForViewer('file://[bad');
  assert.equal(badUrl.ok, false);
  assert.equal(badUrl.error, 'INVALID_URI');

  // v1.5.2：绝对路径缺失且未登记 → 白名单先于 stat，返回 FILE_NOT_ALLOWED。
  const notFound = await readFileForViewer(missing);
  assert.equal(notFound.ok, false);
  assert.equal(notFound.error, 'FILE_NOT_ALLOWED');
  assert.ok(notFound.message.includes('登记过'));

  // 相对路径的探测仍发生在白名单之前，所以相对路径找不到时仍是 NOT_FOUND。
  const relMissing = await readFileForViewer('__cl_v12_no_such_file__.txt', { cwd: root, homeDir: root });
  assert.equal(relMissing.ok, false);
  assert.equal(relMissing.error, 'NOT_FOUND');

  // 未传 allowed（旧调用）→ 一律拒绝；登记后才按原错误码返回。
  const unregistered = await readFileForViewer(good);
  assert.equal(unregistered.ok, false);
  assert.equal(unregistered.error, 'FILE_NOT_ALLOWED');
  assert.ok(unregistered.message.includes('只能查看课程/工作台里登记过的文件'));

  const notFile = await readFileForViewer(folder, { allowed: allowedAll });
  assert.equal(notFile.ok, false);
  assert.equal(notFile.error, 'NOT_FILE');

  for (const name of ['nuls', 'invalidUtf8', 'controls']) {
    const r = await readFileForViewer(path.join(root, name), { allowed: allowedAll });
    assert.equal(r.ok, false, name);
    assert.equal(r.error, 'BINARY', name);
    assert.equal(typeof r.message, 'string');
  }

  const ok = await readFileForViewer(good, { allowed: allowedAll });
  assert.equal(ok.ok, true);
  assert.equal(ok.text, goodText);
  assert.equal(ok.bytes, Buffer.byteLength(goodText, 'utf8'));
  assert.equal(path.resolve(ok.path), path.resolve(good));
  assert.equal(await fs.readFile(good, 'utf8'), goodText, '只读：文件内容不变');
});

test('POST /file/read：256KB 边界、TOO_BIG 与路由错误均 200 不抛 500', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v12-big-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const f = await makeFixture();
  t.after(() => f.cleanup());
  const exactPath = path.join(root, 'exact.txt');
  await fs.writeFile(exactPath, 'a'.repeat(FILE_READ_MAX_BYTES), 'utf8');
  const bigPath = path.join(root, 'big.txt');
  await fs.writeFile(bigPath, 'a'.repeat(FILE_READ_MAX_BYTES + 1), 'utf8');
  const dirPath = path.join(root, 'dir');
  await fs.mkdir(dirPath);
  const missing = path.join(root, 'nope.txt');
  // v1.5.2：登记 exact / big / dir；missing 与相对缺失路径故意不登记。
  await f.store.saveLesson({
    lessonId: 'v12-big-fixture',
    title: '大文件白名单夹具',
    sections: [{
      id: 's1',
      title: '相关文件',
      content: '只用于登记文件链接。',
      fileLinks: [
        { label: 'exact', uri: exactPath },
        { label: 'big', uri: bigPath },
        { label: 'dir', uri: dirPath },
      ],
    }],
  });

  const exact = await f.post('/file/read', { uri: exactPath });
  assert.equal(exact.status, 200);
  assert.equal(exact.json().ok, true);
  assert.equal(exact.json().bytes, FILE_READ_MAX_BYTES);
  assert.equal(exact.json().text.length, FILE_READ_MAX_BYTES);

  assert.equal(FILE_READ_MAX_BYTES, 256 * 1024);
  const cases = [
    [{ uri: bigPath }, 'TOO_BIG'],
    [{ uri: dirPath }, 'NOT_FILE'],
    [{ uri: missing }, 'FILE_NOT_ALLOWED'],
    [{ uri: '' }, 'INVALID_URI'],
    [{}, 'INVALID_URI'],
    [{ uri: 42 }, 'INVALID_URI'],
    [{ uri: 'file://[bad' }, 'INVALID_URI'],
    [{ uri: '__cl_v12_missing_relative__.txt' }, 'NOT_FOUND'],
  ];
  for (const [body, code] of cases) {
    const res = await f.post('/file/read', body);
    assert.equal(res.status, 200, `${code} 应返回 200`);
    assert.equal(res.json().ok, false);
    assert.equal(res.json().error, code);
    assert.equal(typeof res.json().message, 'string');
  }
  assert.equal(f.broadcasts.length, 0);

  // 新 POST 路由沿用来源校验：缺 JSON content-type → 415
  const noCt = await call(f.handler, { method: 'POST', url: `${API}/file/read`, headers: { host: HOST }, body: { uri: exactPath } });
  assert.equal(noCt.status, 415);
});

// ---------------------------------------------------------------------------
// POST /open-export-folder
// ---------------------------------------------------------------------------

test('POST /open-export-folder：只打开 store.resolveExportDir 的目录，注入 spawn 不真启动', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v12-open-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const exportDir = path.join(root, 'exports', 'nested');
  const evilDir = path.join(root, 'evil');
  const calls = { broadcast: [], buildState: [], spawn: [] };
  const store = {
    async resolveExportDir() {
      return exportDir;
    },
    async buildState() {
      calls.buildState.push(1);
      return {};
    },
  };
  const handler = createHttpHandler({
    store,
    broadcastUpdate: (id) => calls.broadcast.push(id),
    platform: 'win32',
    spawnProcess: (command, args, options) => {
      const rec = { command, args, options, unref: 0, errorHandler: 0 };
      calls.spawn.push(rec);
      return {
        unref() {
          rec.unref += 1;
        },
        on(event) {
          if (event === 'error') rec.errorHandler += 1;
        },
      };
    },
  });

  // 即使请求体带了路径，也只认 store 返回的目录
  const res = await call(handler, {
    method: 'POST',
    url: `${API}/open-export-folder`,
    headers: jsonHeaders(),
    body: { dir: evilDir, path: evilDir },
  });
  assert.equal(res.status, 200);
  assert.deepEqual(res.json(), { ok: true, dir: exportDir });
  assert.equal((await fs.stat(exportDir)).isDirectory(), true);
  await assert.rejects(fs.stat(evilDir), '不应创建用户传入的目录');
  assert.equal(calls.spawn.length, 1);
  assert.equal(calls.spawn[0].command, 'explorer.exe');
  assert.deepEqual(calls.spawn[0].args, [exportDir]);
  assert.deepEqual(calls.spawn[0].options, { stdio: 'ignore', detached: true });
  assert.equal(calls.spawn[0].unref, 1);
  assert.equal(calls.spawn[0].errorHandler, 1);
  assert.deepEqual(calls.broadcast, []);
  assert.deepEqual(calls.buildState, []);
});

test('POST /open-export-folder：darwin/linux 选择 opener、同步解析兼容；失败分支均 200 且不 spawn', async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v12-open2-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const dir = path.join(root, 'exports');

  const spawnCalls = [];
  const handlerFor = (store, platform) =>
    createHttpHandler({
      store,
      platform,
      spawnProcess: (command, args, options) => {
        spawnCalls.push({ command, args, options });
        return { unref() {}, on() {} };
      },
    });
  const post = (handler) =>
    call(handler, { method: 'POST', url: `${API}/open-export-folder`, headers: jsonHeaders(), body: {} });

  // linux + 同步 resolveExportDir
  const okLinux = await post(handlerFor({ resolveExportDir: () => dir }, 'linux'));
  assert.equal(okLinux.status, 200);
  assert.deepEqual(okLinux.json(), { ok: true, dir });
  assert.equal(spawnCalls.at(-1).command, 'xdg-open');
  assert.deepEqual(spawnCalls.at(-1).args, [dir]);

  // darwin + 异步 resolveExportDir
  const okDarwin = await post(handlerFor({ resolveExportDir: async () => dir }, 'darwin'));
  assert.equal(okDarwin.status, 200);
  assert.equal(okDarwin.json().ok, true);
  assert.equal(spawnCalls.at(-1).command, 'open');
  assert.deepEqual(spawnCalls.at(-1).args, [dir]);

  const before = spawnCalls.length;

  // resolveExportDir 抛错
  const resolveBoom = await post(
    handlerFor(
      {
        async resolveExportDir() {
          throw new Error('解析导出目录失败');
        },
      },
      'linux'
    )
  );
  assert.equal(resolveBoom.status, 200);
  assert.equal(resolveBoom.json().ok, false);
  assert.match(resolveBoom.json().error, /解析导出目录失败/);
  assert.equal(spawnCalls.length, before);

  // spawn 抛错：error 里带目录，仍返回 200
  const spawnBoom = await post(
    createHttpHandler({
      store: { resolveExportDir: () => dir },
      platform: 'linux',
      spawnProcess: () => {
        throw new Error('no opener');
      },
    })
  );
  assert.equal(spawnBoom.status, 200);
  assert.equal(spawnBoom.json().ok, false);
  assert.match(spawnBoom.json().error, /no opener/);
  assert.ok(spawnBoom.json().error.includes(dir));

  // store 没有 resolveExportDir / 返回空
  const missing = await post(createHttpHandler({ store: {} }));
  assert.equal(missing.status, 200);
  assert.equal(missing.json().ok, false);
  const empty = await post(handlerFor({ resolveExportDir: () => '   ' }, 'linux'));
  assert.equal(empty.status, 200);
  assert.equal(empty.json().ok, false);
  assert.equal(spawnCalls.length, before);

  // 来源校验 415 与畸形 JSON 都不打开
  const noCt = await call(handlerFor({ resolveExportDir: () => dir }, 'linux'), {
    method: 'POST',
    url: `${API}/open-export-folder`,
    headers: { host: HOST },
    rawBody: '{}',
  });
  assert.equal(noCt.status, 415);
  const badJson = await call(handlerFor({ resolveExportDir: () => dir }, 'linux'), {
    method: 'POST',
    url: `${API}/open-export-folder`,
    headers: jsonHeaders(),
    rawBody: '{bad',
  });
  assert.equal(badJson.status, 200);
  assert.equal(badJson.json().ok, false);
  assert.equal(spawnCalls.length, before);
});

test('POST /open-export-folder：真实 store 的 exportDir 设置生效（注入 spawn，不写真实主目录）', async (t) => {
  const f = await makeFixture();
  t.after(() => f.cleanup());
  if (typeof f.store.resolveExportDir !== 'function') {
    t.skip('store v1.2 resolveExportDir 尚未就绪');
    return;
  }
  const exportDir = path.join(f.root, 'my-notes');
  await f.store.updateSettings({ exportDir });
  const resolved = await f.store.resolveExportDir();
  if (path.resolve(String(resolved)) !== path.resolve(exportDir)) {
    t.skip('store 的 exportDir 设置尚未生效；为免在真实主目录建目录而跳过');
    return;
  }

  const res = await f.post('/open-export-folder', {});
  assert.equal(res.status, 200);
  assert.deepEqual(res.json(), { ok: true, dir: exportDir });
  assert.equal((await fs.stat(exportDir)).isDirectory(), true);
  assert.equal(f.spawned.length, 1);
  const expected = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  assert.equal(f.spawned[0].command, expected);
  assert.deepEqual(f.spawned[0].args, [exportDir]);
  assert.deepEqual(f.spawned[0].spawnOptions, { stdio: 'ignore', detached: true });
  assert.equal(f.spawned[0].unref, 1);
  assert.equal(f.spawned[0].errorHandler, 1);
  assert.deepEqual(f.broadcasts, []);
});

// ---------------------------------------------------------------------------
// 版本历史
// ---------------------------------------------------------------------------

test('GET /lessons/versions 与 POST /lessons/versions/restore：参数校验、透传、广播与返回合并（stub store）', async () => {
  const calls = { list: [], restore: [], buildState: [], broadcast: [] };
  const versions = [{ versionId: '20261220-120000-000', savedAt: '2026-12-20T04:00:00.000Z', depth: 'L2', title: '课程一', sectionCount: 2, bytes: 120 }];
  const store = {
    async listLessonVersions(lessonId) {
      calls.list.push(lessonId);
      return versions;
    },
    async restoreLessonVersion(lessonId, versionId) {
      calls.restore.push([lessonId, versionId]);
      return {
        ok: true,
        lesson: { lessonId, title: '旧版课程' },
        archivedCurrentAs: '20261221-010000-000',
        versions: [{ versionId }, { versionId: '20261220-120000-000' }],
      };
    },
    async buildState(lessonId) {
      calls.buildState.push(lessonId);
      return { currentLesson: { lessonId, title: '旧版课程' }, lessonsIndex: [{ lessonId, title: '旧版课程' }] };
    },
  };
  const handler = createHttpHandler({ store, broadcastUpdate: (id) => calls.broadcast.push(id) });
  const get = (route) => call(handler, { method: 'GET', url: `${API}${route}`, headers: { host: HOST } });
  const post = (route, body) => call(handler, { method: 'POST', url: `${API}${route}`, headers: jsonHeaders(), body });

  const missing = await get('/lessons/versions');
  assert.equal(missing.status, 200);
  assert.equal(missing.json().ok, false);
  assert.equal(typeof missing.json().error, 'string');
  assert.deepEqual(calls.list, []);

  const listed = await get(`/lessons/versions?lessonId=${encodeURIComponent('课程-1')}`);
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.json(), { ok: true, lessonId: '课程-1', versions });
  assert.deepEqual(calls.list, ['课程-1']);

  const badRestore = await post('/lessons/versions/restore', {});
  assert.equal(badRestore.status, 200);
  assert.equal(badRestore.json().ok, false);
  assert.deepEqual(calls.restore, []);
  const missingVersion = await post('/lessons/versions/restore', { lessonId: 'lesson-1' });
  assert.equal(missingVersion.json().ok, false);
  assert.deepEqual(calls.restore, []);

  const restored = await post('/lessons/versions/restore', { lessonId: 'lesson-1', versionId: '20261220-120000-000' });
  assert.equal(restored.status, 200);
  const rj = restored.json();
  assert.equal(rj.ok, true);
  assert.equal(rj.archivedCurrentAs, '20261221-010000-000');
  assert.equal(rj.lesson.title, '旧版课程');
  assert.equal(rj.currentLesson.lessonId, 'lesson-1');
  assert.equal(rj.versions.length, 2);
  assert.deepEqual(calls.restore, [['lesson-1', '20261220-120000-000']]);
  assert.deepEqual(calls.buildState, ['lesson-1']);
  assert.deepEqual(calls.broadcast, ['lesson-1']);

  // store 抛错 → 200 ok:false，不广播、不 buildState
  const failCalls = { broadcast: [], buildState: 0 };
  const failHandler = createHttpHandler({
    store: {
      async listLessonVersions() {
        throw new Error('历史目录不可读');
      },
      async restoreLessonVersion() {
        throw new Error('版本不存在');
      },
      async buildState() {
        failCalls.buildState += 1;
        return {};
      },
    },
    broadcastUpdate: (id) => failCalls.broadcast.push(id),
  });
  const failGet = await call(failHandler, { method: 'GET', url: `${API}/lessons/versions?lessonId=lesson-1`, headers: { host: HOST } });
  assert.equal(failGet.status, 200);
  assert.deepEqual(failGet.json(), { ok: false, error: '历史目录不可读' });
  const failPost = await call(failHandler, {
    method: 'POST',
    url: `${API}/lessons/versions/restore`,
    headers: jsonHeaders(),
    body: { lessonId: 'lesson-1', versionId: '20261220-120000-000' },
  });
  assert.equal(failPost.status, 200);
  assert.deepEqual(failPost.json(), { ok: false, error: '版本不存在' });
  assert.deepEqual(failCalls.broadcast, []);
  assert.equal(failCalls.buildState, 0);
});

test('版本历史：真实 store 的 save→list→restore 路由往返（当前版先归档、广播、索引一致）', async (t) => {
  const f = await makeFixture();
  t.after(() => f.cleanup());
  if (typeof f.store.listLessonVersions !== 'function' || typeof f.store.restoreLessonVersion !== 'function') {
    t.skip('store v1.2 版本历史方法尚未就绪');
    return;
  }
  await f.store.saveLesson({ lessonId: 'lesson-v12', title: '版本课', depth: 'L2', sections: [{ id: 's1', title: '块一', content: '第一版内容' }] });
  await f.store.saveLesson({ lessonId: 'lesson-v12', title: '版本课', depth: 'L2', sections: [{ id: 's1', title: '块一', content: '第二版内容' }] });

  const listed = await f.get('/lessons/versions?lessonId=lesson-v12');
  assert.equal(listed.status, 200);
  const lj = listed.json();
  assert.equal(lj.ok, true);
  assert.equal(lj.lessonId, 'lesson-v12');
  assert.ok(Array.isArray(lj.versions) && lj.versions.length >= 1);
  const target = lj.versions[0];
  assert.match(target.versionId, /^\d{8}-\d{6}-\d{3}$/);
  assert.equal(target.title, '版本课');
  assert.equal(target.depth, 'L2');
  assert.equal(target.sectionCount, 1);
  assert.equal(typeof target.savedAt, 'string');
  assert.ok(target.bytes > 0);

  const restored = await f.post('/lessons/versions/restore', { lessonId: 'lesson-v12', versionId: target.versionId });
  assert.equal(restored.status, 200);
  const rj = restored.json();
  assert.equal(rj.ok, true);
  assert.equal(rj.currentLesson.lessonId, 'lesson-v12');
  assert.equal(rj.currentLesson.sections[0].content, '第一版内容');
  assert.match(rj.archivedCurrentAs, /^\d{8}-\d{6}-\d{3}$/);
  assert.notEqual(rj.archivedCurrentAs, target.versionId);
  assert.ok(rj.versions.length >= 2);
  assert.deepEqual(f.broadcasts, ['lesson-v12']);

  const onDisk = await f.store.readLesson('lesson-v12');
  assert.equal(onDisk.sections[0].content, '第一版内容');
  const index = JSON.parse(await fs.readFile(path.join(f.dataDir, 'index.json'), 'utf8'));
  assert.equal(index.filter((x) => x.lessonId === 'lesson-v12').length, 1);

  // 非法 versionId / 不存在的版本 → 200 ok:false，不广播
  const bad = await f.post('/lessons/versions/restore', { lessonId: 'lesson-v12', versionId: '../../etc' });
  assert.equal(bad.status, 200);
  assert.equal(bad.json().ok, false);
  const absent = await f.post('/lessons/versions/restore', { lessonId: 'lesson-v12', versionId: '20200101-000000-000' });
  assert.equal(absent.status, 200);
  assert.equal(absent.json().ok, false);
  assert.deepEqual(f.broadcasts, ['lesson-v12']);

  const none = await f.get('/lessons/versions?lessonId=lesson-none');
  assert.equal(none.status, 200);
  assert.equal(none.json().ok, true);
  assert.deepEqual(none.json().versions, []);
});

// ---------------------------------------------------------------------------
// 画像导出 / 导入
// ---------------------------------------------------------------------------

test('画像导出/导入路由：export 加 pluginVersion、preview/apply 透传、广播与失败分支（stub store）', async () => {
  const calls = { export: 0, preview: [], apply: [], broadcast: [], buildState: [] };
  const bundle = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    exportedAt: '2026-12-21T00:00:00.000Z',
    profile: { defaultDepth: 'L2', defaultStepMode: 'step', skills: [], projects: [], sources: [], mastered: [], weaknesses: [], history: [] },
    settings: { autoCompact: true },
    draft: null,
  };
  const profile = { skills: [{ domain: '新技能', level: '入门', notes: '' }] };
  const store = {
    async exportProfileBundle() {
      calls.export += 1;
      return bundle;
    },
    async previewProfileImport(b) {
      calls.preview.push(b);
      return { ok: true, hash: 'a'.repeat(64), summary: { skills: { add: 1, skip: 0 }, totalAdd: 1, totalSkip: 0 } };
    },
    async applyProfileImport(args) {
      calls.apply.push(args);
      return { ok: true, mode: args.mode, snapshot: 'learner-profile-20261221-000000-000.md', summary: { skills: { add: 1, skip: 0 }, totalAdd: 1, totalSkip: 0 }, profile };
    },
    async buildState() {
      calls.buildState.push(1);
      return { currentLesson: null, lessonsIndex: [], profile, profileDraft: null };
    },
  };
  const handler = createHttpHandler({ store, broadcastUpdate: (id) => calls.broadcast.push(id) });
  const get = (route) => call(handler, { method: 'GET', url: `${API}${route}`, headers: { host: HOST } });
  const post = (route, body) => call(handler, { method: 'POST', url: `${API}${route}`, headers: jsonHeaders(), body });

  const exp = await get('/profile/export');
  assert.equal(exp.status, 200);
  const ej = exp.json();
  assert.equal(ej.ok, true);
  assert.equal(ej.pluginVersion, VERSION);
  assert.equal(ej.pluginVersion, '1.5.2');
  assert.equal(ej.kind, bundle.kind);
  assert.equal(ej.version, 1);
  assert.equal(ej.exportedAt, bundle.exportedAt);
  assert.deepEqual(ej.profile, bundle.profile);
  assert.deepEqual(ej.settings, bundle.settings);
  assert.equal(ej.draft, null);
  assert.equal(calls.export, 1);
  assert.deepEqual(calls.broadcast, []);

  const prev = await post('/profile/import/preview', { bundle });
  assert.equal(prev.status, 200);
  assert.deepEqual(prev.json(), { ok: true, hash: 'a'.repeat(64), summary: { skills: { add: 1, skip: 0 }, totalAdd: 1, totalSkip: 0 } });
  assert.deepEqual(calls.preview, [bundle]);
  assert.deepEqual(calls.broadcast, []);

  const applied = await post('/profile/import/apply', { bundle, mode: 'merge', hash: 'a'.repeat(64) });
  assert.equal(applied.status, 200);
  const aj = applied.json();
  assert.equal(aj.ok, true);
  assert.equal(aj.mode, 'merge');
  assert.equal(aj.snapshot, 'learner-profile-20261221-000000-000.md');
  assert.deepEqual(aj.profile, profile);
  assert.deepEqual(calls.apply, [{ bundle, mode: 'merge', hash: 'a'.repeat(64) }]);
  assert.deepEqual(calls.broadcast, [undefined]);
  assert.deepEqual(calls.buildState, [1]);

  // 失败分支：preview / apply / export 都返回 200 ok:false，不额外广播
  store.previewProfileImport = async () => {
    throw new Error('bundle 不合法');
  };
  const badPrev = await post('/profile/import/preview', { bundle: {} });
  assert.equal(badPrev.status, 200);
  assert.deepEqual(badPrev.json(), { ok: false, error: 'bundle 不合法' });
  store.applyProfileImport = async () => {
    throw new Error('mode 必须为 merge 或 overwrite');
  };
  const badApply = await post('/profile/import/apply', { bundle, mode: 'bogus', hash: 'a'.repeat(64) });
  assert.equal(badApply.status, 200);
  assert.deepEqual(badApply.json(), { ok: false, error: 'mode 必须为 merge 或 overwrite' });
  store.exportProfileBundle = async () => {
    throw new Error('读取画像失败');
  };
  const badExp = await get('/profile/export');
  assert.equal(badExp.status, 200);
  assert.deepEqual(badExp.json(), { ok: false, error: '读取画像失败' });
  assert.deepEqual(calls.broadcast, [undefined]);
  assert.deepEqual(calls.buildState, [1]);
});

test('CONFLICT：画像导入 apply 与课程包 apply 的冲突错误 → 409，不广播', async () => {
  const conflictErrors = [
    () => {
      const err = new Error('stale hash');
      err.code = 'CONFLICT';
      return err;
    },
    () => new Error('CONFLICT: 画像内容已变化，请重新预览'),
    () => new Error('CONFLICT'),
  ];
  for (const makeErr of conflictErrors) {
    const { handler, calls } = makeStubHandler({
      async applyProfileImport() {
        throw makeErr();
      },
    });
    const res = await call(handler, {
      method: 'POST',
      url: `${API}/profile/import/apply`,
      headers: jsonHeaders(),
      body: { bundle: {}, mode: 'merge', hash: 'stale' },
    });
    assert.equal(res.status, 409);
    assert.deepEqual(res.json(), { ok: false, error: 'CONFLICT', message: CONFLICT_MESSAGE });
    assert.deepEqual(calls.broadcast, []);
    assert.deepEqual(calls.buildState, []);
  }

  const { handler, calls } = makeStubHandler({
    async applyLessonPackageImport() {
      const err = new Error('CONFLICT: 目标课程已变化');
      err.code = 'CONFLICT';
      throw err;
    },
  });
  const res = await call(handler, {
    method: 'POST',
    url: `${API}/lesson/import-package/apply`,
    headers: jsonHeaders(),
    body: { package: { kind: 'custom-learning-lesson-package', version: 1, lesson: {} }, mode: 'replace' },
  });
  assert.equal(res.status, 409);
  assert.equal(res.json().ok, false);
  assert.equal(res.json().error, 'CONFLICT');
  assert.deepEqual(calls.broadcast, []);
  assert.deepEqual(calls.buildState, []);
});

test('画像导出/导入：真实 store 往返（草稿导出保留推断字段、merge/overwrite、哈希冲突 409、快照、草稿不自动应用）', async (t) => {
  const f = await makeFixture();
  t.after(() => f.cleanup());
  const required = ['exportProfileBundle', 'previewProfileImport', 'applyProfileImport'];
  if (required.some((m) => typeof f.store[m] !== 'function')) {
    t.skip('store v1.2 画像导入导出方法尚未就绪');
    return;
  }
  await f.store.updateProfile({
    addSkill: { domain: 'AI 基础', level: '熟练', notes: '上下文窗口' },
    addProject: { name: 'Demo 项目', detail: '拆卡片' },
    addSource: { date: '2026-12-01', type: '视频', title: '科普', takeaways: '窗口有限' },
    addMastered: { date: '2026-12-02', domain: 'AI', concept: 'Token', intuition: '字块' },
    addWeakness: '量化',
  });
  await f.store.saveProfileDraft({
    summary: '画像推断草稿',
    skills: [{ domain: 'Node.js', level: '入门', notes: '自述', confidence: 'high', evidence: '我写过 Node 脚本', basis: 'self' }],
  });

  // 导出
  const exported = await f.get('/profile/export');
  assert.equal(exported.status, 200);
  const bundle = exported.json();
  assert.equal(bundle.ok, true);
  assert.equal(bundle.kind, 'custom-learning-profile-bundle');
  assert.equal(bundle.version, 1);
  assert.equal(bundle.pluginVersion, VERSION);
  assert.match(bundle.exportedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(bundle.profile.skills.length, 1);
  assert.equal(bundle.profile.skills[0].domain, 'AI 基础');
  assert.equal(bundle.profile.projects[0].name, 'Demo 项目');
  assert.equal(bundle.profile.sources[0].title, '科普');
  assert.equal(bundle.profile.mastered[0].concept, 'Token');
  assert.deepEqual(bundle.profile.weaknesses, ['量化']);
  assert.equal(typeof bundle.settings, 'object');
  assert.ok(bundle.draft, '导出应带草稿备份');
  assert.equal(bundle.draft.summary, '画像推断草稿');
  assert.equal(bundle.draft.skills[0].confidence, 'high');
  assert.equal(bundle.draft.skills[0].evidence, '我写过 Node 脚本');
  assert.equal(bundle.draft.skills[0].basis, 'self');
  assert.deepEqual(f.broadcasts, []);

  // 预览合并：只多一条新技能，其余全部 skip
  const before = await f.store.readProfile();
  const cats = ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'history'];
  const beforeCounts = Object.fromEntries(cats.map((c) => [c, Array.isArray(before[c]) ? before[c].length : 0]));
  const incoming = JSON.parse(JSON.stringify(bundle));
  incoming.profile.skills.push({ domain: '新技能', level: '入门', notes: '导入新增' });
  const preview = await f.post('/profile/import/preview', { bundle: incoming });
  assert.equal(preview.status, 200);
  const pj = preview.json();
  assert.equal(pj.ok, true);
  assert.match(pj.hash, /^[0-9a-f]{64}$/);
  assert.equal(pj.summary.skills.add, 1);
  assert.equal(pj.summary.skills.skip, beforeCounts.skills);
  assert.equal(pj.summary.totalAdd, 1);
  assert.equal(pj.summary.totalSkip, cats.reduce((sum, c) => sum + beforeCounts[c], 0));
  assert.deepEqual(f.broadcasts, []);

  // 过期 hash → 409，不写盘、不广播
  const stale = await f.post('/profile/import/apply', { bundle: incoming, mode: 'merge', hash: '0'.repeat(64) });
  assert.equal(stale.status, 409);
  assert.equal(stale.json().ok, false);
  assert.equal(stale.json().error, 'CONFLICT');
  assert.equal(stale.json().message, CONFLICT_MESSAGE);
  const afterStale = await f.store.readProfile();
  assert.equal(afterStale.skills.length, beforeCounts.skills);
  assert.deepEqual(f.broadcasts, []);

  // merge apply：新增、写快照、广播、草稿原样保留
  const snapshotsDir = path.join(f.dataDir, 'profile', 'snapshots');
  const snapsBefore = await fs.readdir(snapshotsDir).catch(() => []);
  const merged = await f.post('/profile/import/apply', { bundle: incoming, mode: 'merge', hash: pj.hash });
  assert.equal(merged.status, 200);
  const mj = merged.json();
  assert.equal(mj.ok, true);
  assert.equal(mj.mode, 'merge');
  assert.ok(typeof mj.snapshot === 'string' && mj.snapshot.length > 0);
  assert.equal(mj.profile.skills.length, beforeCounts.skills + 1);
  assert.ok(mj.profile.skills.some((s) => s.domain === '新技能'));
  assert.equal(mj.profile.skills[0].domain, 'AI 基础', '已有条目不被改动');
  assert.equal(mj.currentLesson, null);
  const snapsAfter = await fs.readdir(snapshotsDir);
  assert.equal(snapsAfter.length, snapsBefore.length + 1);
  assert.ok(snapsAfter.includes(mj.snapshot));
  assert.deepEqual(f.broadcasts, [undefined]);
  const afterMerge = await f.store.readProfile();
  assert.equal(afterMerge.skills.length, beforeCounts.skills + 1);
  const draftAfterMerge = await f.store.readProfileDraft();
  assert.ok(draftAfterMerge && draftAfterMerge.summary === '画像推断草稿', '导入不应自动应用/清除草稿');

  // 非法 mode → 200 ok:false，不写盘、不广播
  const overwriteBundle = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    exportedAt: '2026-12-21T00:00:00.000Z',
    profile: {
      defaultDepth: 'L4 实战版',
      defaultStepMode: 'expand',
      skills: [{ domain: '唯一技能', level: '入门', notes: '覆盖后' }],
      projects: [],
      sources: [],
      mastered: [],
      weaknesses: [],
      history: [],
    },
    settings: { autoCompact: false },
    draft: null,
  };
  const prev2 = await f.post('/profile/import/preview', { bundle: overwriteBundle });
  assert.equal(prev2.status, 200);
  assert.equal(prev2.json().ok, true);
  const badMode = await f.post('/profile/import/apply', { bundle: overwriteBundle, mode: 'bogus', hash: prev2.json().hash });
  assert.equal(badMode.status, 200);
  assert.equal(badMode.json().ok, false);
  assert.equal(typeof badMode.json().error, 'string');
  assert.deepEqual(f.broadcasts, [undefined]);
  const afterBadMode = await f.store.readProfile();
  assert.ok(afterBadMode.skills.some((s) => s.domain === '新技能'));

  // overwrite：整份替换（空分类清空、字段与设置采用 bundle）
  const overwritten = await f.post('/profile/import/apply', { bundle: overwriteBundle, mode: 'overwrite', hash: prev2.json().hash });
  assert.equal(overwritten.status, 200);
  const oj = overwritten.json();
  assert.equal(oj.ok, true);
  assert.equal(oj.mode, 'overwrite');
  assert.equal(oj.profile.skills.length, 1);
  assert.equal(oj.profile.skills[0].domain, '唯一技能');
  assert.equal(oj.profile.skills[0].notes, '覆盖后');
  assert.deepEqual(oj.profile.projects, []);
  assert.deepEqual(oj.profile.sources, []);
  assert.deepEqual(oj.profile.mastered, []);
  assert.deepEqual(oj.profile.weaknesses, []);
  assert.equal(oj.profile.defaultDepth, 'L4 实战版');
  assert.equal(oj.profile.defaultStepMode, 'expand');
  assert.equal(oj.settings.autoCompact, false);
  assert.deepEqual(f.broadcasts, [undefined, undefined]);
  const finalProfile = await f.store.readProfile();
  assert.equal(finalProfile.skills.length, 1);
  assert.equal(finalProfile.skills[0].domain, '唯一技能');

  // 非法 bundle：预览 200 ok:false
  const badBundle = await f.post('/profile/import/preview', { bundle: { kind: 'nope', version: 9 } });
  assert.equal(badBundle.status, 200);
  assert.equal(badBundle.json().ok, false);
  assert.equal(typeof badBundle.json().error, 'string');
});

// ---------------------------------------------------------------------------
// 课程包导出 / 导入
// ---------------------------------------------------------------------------

test('POST /lesson/export-package：安全文件名、透传 store、缺参/异常分支（stub store）', async () => {
  const calls = { exportPackage: [] };
  const lesson = { lessonId: 'lesson-1', title: '课程/一: 测试?', depth: 'L2', sections: [] };
  const { handler, store, calls: base } = makeStubHandler(
    {
      async exportLessonPackage(lessonId) {
        calls.exportPackage.push(lessonId);
        return { kind: 'custom-learning-lesson-package', version: 1, exportedAt: '2026-12-21T00:00:00.000Z', lesson };
      },
    },
    { now: () => new Date(2026, 11, 21) }
  );

  const res = await call(handler, {
    method: 'POST',
    url: `${API}/lesson/export-package`,
    headers: jsonHeaders(),
    body: { lessonId: 'lesson-1' },
  });
  assert.equal(res.status, 200);
  const j = res.json();
  assert.equal(j.ok, true);
  assert.equal(j.fileName, '课程一-测试-20261221.json');
  assert.equal(j.kind, 'custom-learning-lesson-package');
  assert.equal(j.version, 1);
  assert.equal(j.exportedAt, '2026-12-21T00:00:00.000Z');
  assert.deepEqual(j.lesson, lesson);
  assert.deepEqual(calls.exportPackage, ['lesson-1']);
  assert.deepEqual(base.broadcast, []);
  assert.deepEqual(base.buildState, []);

  const missing = await call(handler, {
    method: 'POST',
    url: `${API}/lesson/export-package`,
    headers: jsonHeaders(),
    body: {},
  });
  assert.equal(missing.status, 200);
  assert.equal(missing.json().ok, false);
  assert.deepEqual(calls.exportPackage, ['lesson-1']);

  store.exportLessonPackage = async () => {
    throw new Error('Lesson not found: nope');
  };
  const failed = await call(handler, {
    method: 'POST',
    url: `${API}/lesson/export-package`,
    headers: jsonHeaders(),
    body: { lessonId: 'nope' },
  });
  assert.equal(failed.status, 200);
  assert.deepEqual(failed.json(), { ok: false, error: 'Lesson not found: nope' });
});

test('课程包 preview/apply 路由：响应形状、2MB 限制、广播与失败分支（stub store）', async () => {
  const calls = { preview: [], apply: [], broadcast: [], buildState: [] };
  const summary = { title: '导入课', depth: 'L2', sections: 3, termNotes: 2, quickNotes: 1, highlights: 4, lessonId: 'lesson-x', collision: false, suggestedId: 'lesson-x' };
  const store = {
    async buildState(lessonId) {
      calls.buildState.push(lessonId);
      return { currentLesson: { lessonId: lessonId || 'lesson-x', title: '导入课' }, lessonsIndex: [{ lessonId: lessonId || 'lesson-x' }] };
    },
    async previewLessonPackageImport(pkg) {
      calls.preview.push(pkg);
      return { ok: true, summary };
    },
    async applyLessonPackageImport(args) {
      calls.apply.push(args);
      return { ok: true, lessonId: 'lesson-new', mode: args.mode || 'copy', createdNew: true };
    },
  };
  const handler = createHttpHandler({ store, broadcastUpdate: (id) => calls.broadcast.push(id) });
  const post = (route, body) => call(handler, { method: 'POST', url: `${API}${route}`, headers: jsonHeaders(), body });
  const pkg = { kind: 'custom-learning-lesson-package', version: 1, exportedAt: '2026-12-21T00:00:00.000Z', lesson: { lessonId: 'lesson-x', title: '导入课' } };

  // preview：把 store 的 summary 平铺到响应顶层（契约 2.1：{ok:true, ...summary}）
  const prev = await post('/lesson/import-package/preview', { package: pkg });
  assert.equal(prev.status, 200);
  const pj = prev.json();
  assert.deepEqual(pj, { ok: true, ...summary });
  assert.deepEqual(calls.preview, [pkg]);
  assert.deepEqual(calls.broadcast, []);

  // apply：广播新 lessonId、buildState(lid) 并合并 state
  const applied = await post('/lesson/import-package/apply', { package: pkg, mode: 'copy' });
  assert.equal(applied.status, 200);
  const aj = applied.json();
  assert.equal(aj.ok, true);
  assert.equal(aj.lessonId, 'lesson-new');
  assert.equal(aj.mode, 'copy');
  assert.equal(aj.createdNew, true);
  assert.equal(aj.currentLesson.lessonId, 'lesson-new');
  assert.deepEqual(calls.apply, [{ package: pkg, mode: 'copy' }]);
  assert.deepEqual(calls.broadcast, ['lesson-new']);
  assert.deepEqual(calls.buildState, ['lesson-new']);

  // 缺省 mode 原样透传（store 默认 copy）
  const defaulted = await post('/lesson/import-package/apply', { package: pkg });
  assert.equal(defaulted.status, 200);
  assert.deepEqual(calls.apply[1], { package: pkg, mode: undefined });
  assert.equal(defaulted.json().mode, 'copy');
  assert.deepEqual(calls.broadcast, ['lesson-new', 'lesson-new']);

  // 超过 2MB：preview / apply 都拒绝，不调用 store、不广播
  const big = { kind: 'custom-learning-lesson-package', version: 1, lesson: { title: '大包', blob: 'x'.repeat(2_000_001) } };
  const before = { preview: calls.preview.length, apply: calls.apply.length, broadcast: calls.broadcast.length, buildState: calls.buildState.length };
  for (const route of ['/lesson/import-package/preview', '/lesson/import-package/apply']) {
    const res = await post(route, { package: big, mode: 'copy' });
    assert.equal(res.status, 200);
    assert.equal(res.json().ok, false);
    assert.match(res.json().error, /2MB/);
  }
  assert.equal(calls.preview.length, before.preview);
  assert.equal(calls.apply.length, before.apply);
  assert.equal(calls.broadcast.length, before.broadcast);
  assert.equal(calls.buildState.length, before.buildState);

  // store 抛错 → 200 ok:false，不广播
  store.previewLessonPackageImport = async () => {
    throw new Error('不是课程包');
  };
  const badPrev = await post('/lesson/import-package/preview', { package: { kind: 'wrong' } });
  assert.equal(badPrev.status, 200);
  assert.deepEqual(badPrev.json(), { ok: false, error: '不是课程包' });
  store.applyLessonPackageImport = async () => {
    throw new Error('lesson 不合法');
  };
  const badApply = await post('/lesson/import-package/apply', { package: { kind: 'wrong' }, mode: 'copy' });
  assert.equal(badApply.status, 200);
  assert.deepEqual(badApply.json(), { ok: false, error: 'lesson 不合法' });
  assert.equal(calls.broadcast.length, before.broadcast);
  assert.equal(calls.buildState.length, before.buildState);
});

test('课程包：真实 store 导出 → 预览冲突 → copy 导入 → replace 覆盖并归档旧版', async (t) => {
  const f = await makeFixture();
  t.after(() => f.cleanup());
  const required = ['exportLessonPackage', 'previewLessonPackageImport', 'applyLessonPackageImport'];
  if (required.some((m) => typeof f.store[m] !== 'function')) {
    t.skip('store v1.2 课程包方法尚未就绪');
    return;
  }
  await f.store.saveLesson({
    lessonId: 'pkg-a',
    title: '课程包甲',
    projectType: 'demo',
    depth: 'L3',
    pitch: { painPoint: '整理很烦', whatItDoes: '把资料拆成卡片', highlights: [{ icon: '⚡', title: '快', desc: '省时间' }] },
    overview: { oneLiner: '一句话讲清楚', storySteps: ['先看', '再懂'], firstPrinciples: ['先读懂需求'] },
    sections: [
      { id: 's1', title: '块一', content: '第一块正文', keyPoints: ['要点一'] },
      { id: 's2', title: '块二', content: '第二块正文' },
    ],
    glossary: [{ term: '卡片', intuition: '一张小纸片', whyNeeded: '好记', whereUsed: '块一' }],
  });
  await f.store.addQuickNote({ lessonId: 'pkg-a', sectionId: 's1', sectionTitle: '块一', quote: '第一块', answer: '秒懂' });
  await f.store.saveHighlights({
    lessonId: 'pkg-a',
    highlights: [{ id: 'h1', sectionId: 's1', sectionTitle: '块一', quote: '第一块', note: '重点', createdAt: '2026-12-21T00:00:00.000Z' }],
  });

  // 导出
  const exported = await f.post('/lesson/export-package', { lessonId: 'pkg-a' });
  assert.equal(exported.status, 200);
  const ej = exported.json();
  assert.equal(ej.ok, true);
  assert.match(ej.fileName, /^课程包甲-\d{8}\.json$/);
  assert.equal(ej.kind, 'custom-learning-lesson-package');
  assert.equal(ej.version, 1);
  assert.match(ej.exportedAt, /^\d{4}-\d{2}-\d{2}T/);
  assert.equal(ej.lesson.lessonId, 'pkg-a');
  assert.equal(ej.lesson.title, '课程包甲');
  assert.equal(ej.lesson.depth, 'L3');
  assert.equal(ej.lesson.sections.length, 2);
  assert.equal(ej.lesson.sections[0].keyPoints[0], '要点一');
  assert.equal(ej.lesson.quickNotes.length, 1);
  assert.equal(ej.lesson.highlights.length, 1);
  assert.equal(ej.lesson.pitch.highlights[0].title, '快');
  assert.deepEqual(f.broadcasts, []);

  const pkg = { kind: ej.kind, version: ej.version, exportedAt: ej.exportedAt, lesson: ej.lesson };

  // 预览：与已有课冲突 → collision + suggestedId（同时兼容直接导入整份导出响应）
  const preview = await f.post('/lesson/import-package/preview', { package: pkg });
  assert.equal(preview.status, 200);
  const pj = preview.json();
  assert.equal(pj.ok, true);
  assert.equal(pj.title, '课程包甲');
  assert.equal(pj.depth, 'L3');
  assert.equal(pj.sections, 2);
  assert.equal(pj.quickNotes, 1);
  assert.equal(pj.highlights, 1);
  assert.equal(pj.lessonId, 'pkg-a');
  assert.equal(pj.collision, true);
  assert.ok(typeof pj.suggestedId === 'string' && pj.suggestedId !== 'pkg-a' && pj.suggestedId.startsWith('pkg-a-import-'));
  const fullRespPreview = await f.post('/lesson/import-package/preview', { package: ej });
  assert.equal(fullRespPreview.status, 200);
  assert.equal(fullRespPreview.json().ok, true, '整份导出响应（含 ok/fileName）也应能作为课程包导入');
  const noCollision = await f.post('/lesson/import-package/preview', {
    package: { ...pkg, lesson: { ...pkg.lesson, lessonId: 'brand-new-id', title: '新课' } },
  });
  assert.equal(noCollision.status, 200);
  assert.equal(noCollision.json().collision, false);
  assert.equal(noCollision.json().suggestedId, 'brand-new-id');
  assert.deepEqual(f.broadcasts, []);

  // copy 导入：新 id、内容/备注/高亮带入、广播并返回新 current
  const copied = await f.post('/lesson/import-package/apply', { package: pkg, mode: 'copy' });
  assert.equal(copied.status, 200);
  const cj = copied.json();
  assert.equal(cj.ok, true);
  assert.equal(cj.mode, 'copy');
  assert.equal(cj.createdNew, true);
  assert.notEqual(cj.lessonId, 'pkg-a');
  assert.ok(cj.lessonId.startsWith('pkg-a-import-'));
  assert.equal(cj.currentLesson.lessonId, cj.lessonId);
  assert.equal(cj.currentLesson.title, '课程包甲');
  assert.equal(cj.currentLesson.sections[0].content, '第一块正文');
  assert.equal(cj.currentLesson.sections[0].keyPoints[0], '要点一');
  assert.equal(cj.currentLesson.quickNotes.length, 1);
  assert.equal(cj.currentLesson.highlights.length, 1);
  assert.deepEqual(f.broadcasts, [cj.lessonId]);
  const index1 = JSON.parse(await fs.readFile(path.join(f.dataDir, 'index.json'), 'utf8'));
  assert.ok(index1.some((x) => x.lessonId === 'pkg-a'));
  assert.ok(index1.some((x) => x.lessonId === cj.lessonId));

  // 先改动原课，确保 replace 时当前内容与包内不同（会归档）
  await f.store.saveLesson({ lessonId: 'pkg-a', title: '课程包甲', depth: 'L3', sections: [{ id: 's1', title: '块一', content: '被本地改动的正文' }] });
  const historyBefore = typeof f.store.listLessonVersions === 'function' ? await f.store.listLessonVersions('pkg-a') : [];

  // replace：同 id 覆盖，旧版先归档
  const replaced = await f.post('/lesson/import-package/apply', { package: pkg, mode: 'replace' });
  assert.equal(replaced.status, 200);
  const rj = replaced.json();
  assert.equal(rj.ok, true);
  assert.equal(rj.lessonId, 'pkg-a');
  assert.equal(rj.mode, 'replace');
  assert.equal(rj.createdNew, false);
  assert.equal(rj.currentLesson.lessonId, 'pkg-a');
  assert.equal(rj.currentLesson.sections[0].content, '第一块正文');
  assert.equal(rj.currentLesson.sections.length, 2);
  assert.deepEqual(f.broadcasts, [cj.lessonId, 'pkg-a']);
  if (typeof f.store.listLessonVersions === 'function') {
    const historyAfter = await f.store.listLessonVersions('pkg-a');
    assert.ok(historyAfter.length >= historyBefore.length + 1, 'replace 覆盖前应归档旧版');
  }

  // 非法包 / 缺包 → 200 ok:false，不广播
  const broadcastsBefore = f.broadcasts.length;
  for (const route of ['/lesson/import-package/preview', '/lesson/import-package/apply']) {
    for (const body of [{ package: { kind: 'wrong', version: 1, lesson: { title: 'x' } } }, {}]) {
      const res = await f.post(route, body);
      assert.equal(res.status, 200, `${route} 应 200`);
      assert.equal(res.json().ok, false, `${route} 非法包应 ok:false`);
      assert.equal(typeof res.json().error, 'string');
    }
  }
  assert.equal(f.broadcasts.length, broadcastsBefore);
});
