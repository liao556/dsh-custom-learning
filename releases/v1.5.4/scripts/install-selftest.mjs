#!/usr/bin/env node
// scripts/install.mjs 的自测：全程在系统临时目录里模拟「仓库 / DSH 主目录 / profile」，不读不写真实 ~/.dsh。
//
// 用法：node scripts/install-selftest.mjs
// 退出码 0 = 全部通过；1 = 有失败（失败时保留临时目录，方便排查）。
// 覆盖：首次安装、幂等、自动探测（desktop/web/扫描）、DSH_PROFILE_DIR、--profile 优先、--dry-run 不写、
//       错误链接/断链重建（不删原目标）、真实目录备份、仓库就在插件目录、默认 ~/.dsh、各种错误路径、真实 ~/.dsh 未被触碰。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const realScriptPath = fileURLToPath(new URL('./install.mjs', import.meta.url));
const PKG = 'dsh-custom-learning';
const IS_WIN = process.platform === 'win32';
const LINK_TYPE = IS_WIN ? 'junction' : 'dir';
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'dsh-cl-install-selftest-'));

// ───────────── 真实 ~/.dsh 的只读快照（证明自测没碰它） ─────────────
function snapshotRealDsh() {
  const homes = [os.homedir(), process.env.DSH_HOME || ''].filter(Boolean);
  const snap = {};
  for (const home of new Set(homes)) {
    const dsh = path.join(home, '.dsh');
    if (!fs.existsSync(dsh)) continue;
    for (const rel of ['profiles/desktop/package.json', 'node_modules/dsh-custom-learning', 'profiles/desktop/node_modules/dsh-custom-learning', 'plugins/dsh-custom-learning']) {
      const p = path.join(dsh, rel);
      try {
        const st = fs.lstatSync(p);
        snap[`${home}::${rel}`] = {
          size: st.size,
          mtimeMs: st.mtimeMs,
          isLink: st.isSymbolicLink(),
          link: st.isSymbolicLink() ? fs.readlinkSync(p) : null,
        };
      } catch {
        snap[`${home}::${rel}`] = null;
      }
    }
    try {
      const p = path.join(dsh, 'profiles/desktop/package.json');
      snap[`${home}::package.json.sha256`] = cryptoHash(fs.readFileSync(p, 'utf8'));
    } catch {
      snap[`${home}::package.json.sha256`] = null;
    }
  }
  return snap;
}

function cryptoHash(text) {
  // 小型 FNV-1a，够用来发现内容变化；不引入依赖。
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

const realBefore = snapshotRealDsh();

// ───────────── 基础工具 ─────────────

const tests = [];
function test(name, fn) {
  tests.push({ name, fn });
}

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}

function writeJson(p, obj, raw) {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const text = raw !== undefined ? raw : `${JSON.stringify(obj, null, 2)}\n`;
  fs.writeFileSync(p, text, 'utf8');
  return text;
}

function isLink(p) {
  try {
    return fs.lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
}

function listBackups(dir, prefix = 'package.json.bak-dsh-custom-learning-') {
  try {
    return fs.readdirSync(dir).filter((n) => n.startsWith(prefix)).sort();
  } catch {
    return [];
  }
}

function makeSandbox(name) {
  const dir = path.join(root, name);
  fs.mkdirSync(dir, { recursive: true });
  return { name, dir, dshHome: path.join(dir, '.dsh'), home: path.join(dir, 'home') };
}

/** 在 repoDir 建一个最小假仓库：真实 install.mjs + 假 package.json（name=dsh-custom-learning）。 */
function makeRepoAt(repoDir, { name = PKG, version = '1.5.2' } = {}) {
  fs.mkdirSync(path.join(repoDir, 'scripts'), { recursive: true });
  fs.copyFileSync(realScriptPath, path.join(repoDir, 'scripts', 'install.mjs'));
  fs.writeFileSync(path.join(repoDir, 'package.json'), `${JSON.stringify({ name, version, type: 'module' }, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(repoDir, 'client.js'), '// stub for selftest\n', 'utf8');
  return repoDir;
}

function makeRepo(sandbox, opts) {
  return makeRepoAt(path.join(sandbox.dir, 'repo'), opts);
}

function baseProfile(kind = 'desktop') {
  return {
    name: `dsh-profile-${kind}`,
    private: true,
    dependencies: { 'dsh-other': '^1.0.0' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-other'] } },
  };
}

function writeProfile(profileDir, pkg, raw) {
  return writeJson(path.join(profileDir, 'package.json'), pkg, raw);
}

function childEnv(sandbox, { dshHome = sandbox.dshHome, profileDir = null } = {}) {
  const env = { ...process.env };
  for (const key of ['DSH_PROFILE_DIR', 'DSH_HOME']) delete env[key];
  if (dshHome) env.DSH_HOME = dshHome;
  env.USERPROFILE = sandbox.home;
  env.HOME = sandbox.home;
  if (profileDir) env.DSH_PROFILE_DIR = profileDir;
  return env;
}

function runInstall(repoDir, args, env, cwd) {
  const res = spawnSync(process.execPath, [path.join(repoDir, 'scripts', 'install.mjs'), ...args], {
    cwd: cwd || repoDir,
    env,
    encoding: 'utf8',
    timeout: 60_000,
  });
  return { code: res.status, stdout: res.stdout || '', stderr: res.stderr || '', error: res.error };
}

function expectOk(res, label) {
  if (res.error) throw new Error(`${label}：子进程没跑起来：${res.error.message}\n${res.stderr}`);
  if (res.code !== 0) throw new Error(`${label}：期望退出码 0，实际 ${res.code}\n--- stdout ---\n${res.stdout}\n--- stderr ---\n${res.stderr}`);
}

function expectFail(res, label) {
  if (res.error) throw new Error(`${label}：子进程没跑起来：${res.error.message}\n${res.stderr}`);
  if (res.code === 0) throw new Error(`${label}：期望非 0 退出码，实际成功\n--- stdout ---\n${res.stdout}\n--- stderr ---\n${res.stderr}`);
}

function contains(text, needle, label) {
  assert.ok(text.includes(needle), `${label}：输出里应包含 ${JSON.stringify(needle)}\n--- 实际 ---\n${text}`);
}

function expectPluginAndNm(sandbox, repo, profileDir) {
  const pluginDir = path.join(sandbox.dshHome, 'plugins', PKG);
  const nmLink = path.join(profileDir, 'node_modules', PKG);
  assert.equal(isLink(pluginDir), true, `插件目录应是链接：${pluginDir}`);
  assert.equal(fs.realpathSync(pluginDir), fs.realpathSync(repo), '插件目录应指向仓库');
  assert.equal(isLink(nmLink), true, `node_modules 链接应存在：${nmLink}`);
  assert.equal(fs.realpathSync(nmLink), fs.realpathSync(repo), 'node_modules 链接应指向仓库');
  return { pluginDir, nmLink };
}

// ───────────── 场景 ─────────────

test('首次安装（--profile）：链接、配置、备份、校验一次到位；重复运行幂等', () => {
  const s = makeSandbox('01-first-install');
  const repo = makeRepo(s);
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  const original = {
    name: 'dsh-profile-desktop',
    private: true,
    dependencies: { 'dsh-other': '^1.0.0', 'keep-me': 'link:/opt/keep' },
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', 'dsh-other'] }, custom: { x: 1 } },
    extra: { hello: '世界' },
  };
  const originalText = writeProfile(profileDir, original);
  // 故意放一个无效的 DSH_PROFILE_DIR：显式 --profile 必须优先。
  const env = childEnv(s, { profileDir: path.join(s.dshHome, 'profiles', 'does-not-exist') });
  const res = runInstall(repo, ['--profile', profileDir], env, s.dir);
  expectOk(res, '首次安装');

  const { pluginDir, nmLink } = expectPluginAndNm(s, repo, profileDir);
  const pkgPath = path.join(profileDir, 'package.json');
  const pkg = readJson(pkgPath);
  const expectedDep = `link:${pluginDir.replace(/\\/g, '/')}`;
  assert.equal(pkg.dependencies[PKG], expectedDep, 'dependencies 应写入 link:<posix(pluginDir)>');
  assert.equal(pkg.dependencies['keep-me'], 'link:/opt/keep', '原有依赖应保留');
  assert.deepEqual(pkg.dsh.profile.bundles, ['@deepseek-ai/dsh-base', 'dsh-other', PKG], 'bundles 应追加且不重复');
  assert.deepEqual(pkg.dsh.custom, { x: 1 }, 'dsh 下其它字段应保留');
  assert.deepEqual(pkg.extra, { hello: '世界' }, '其它顶层字段应保留');
  assert.equal(pkg.private, true, 'private 应保留');
  const raw = fs.readFileSync(pkgPath, 'utf8');
  assert.equal(raw, `${JSON.stringify(pkg, null, 2)}\n`, '应写回 2 空格 JSON + 换行');
  assert.ok(!raw.includes('\r\n'), '不应写 CRLF');

  const backups = listBackups(profileDir);
  assert.equal(backups.length, 1, '首次修改前应生成且只生成 1 个备份');
  assert.equal(fs.readFileSync(path.join(profileDir, backups[0]), 'utf8'), originalText, '备份应是改动前原文');
  assert.equal(readJson(path.join(nmLink, 'package.json')).name, PKG, '通过 node_modules 链接应能读到包');
  assert.equal(readJson(path.join(nmLink, 'package.json')).version, '1.5.2');

  for (const needle of ['✅ 安装完成', '完全退出并重新打开 DSH', '右侧栏「+」→「定制化学习」', '🧭 定制化学习 · 点我打开', `link:${pluginDir.replace(/\\/g, '/')}`]) {
    contains(res.stdout, needle, '首次安装输出');
  }
  assert.ok(!res.stderr.includes('DSH_PROFILE_DIR 下没有可用'), '显式 --profile 时不该读 DSH_PROFILE_DIR');

  // 幂等：第二次运行不改任何东西，也不新增备份。
  const before = fs.readFileSync(pkgPath, 'utf8');
  const res2 = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res2, '重复运行');
  assert.equal(fs.readFileSync(pkgPath, 'utf8'), before, '重复运行不应改 profile/package.json');
  assert.equal(listBackups(profileDir).length, 1, '重复运行不应新增备份');
  assert.equal(fs.realpathSync(pluginDir), fs.realpathSync(repo), '重复运行后插件链接仍正确');
  assert.equal(fs.realpathSync(nmLink), fs.realpathSync(repo), '重复运行后 node_modules 链接仍正确');
  contains(res2.stdout, '✅ 已是最新，无需改动', '重复运行输出');
  contains(res2.stdout, '改动：无', '重复运行摘要');

  // 第三次：同样稳定。
  const res3 = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res3, '第三次运行');
  assert.equal(listBackups(profileDir).length, 1, '第三次运行仍不应新增备份');
  assert.equal(fs.readFileSync(pkgPath, 'utf8'), before, '第三次运行不应改 profile/package.json');
});

test('自动探测：desktop 优先于 web 与其它 profile；只有被选中的 profile 被修改', () => {
  const s = makeSandbox('02-auto-desktop');
  const repo = makeRepo(s);
  const profiles = {};
  for (const kind of ['desktop', 'web', 'headless']) {
    const dir = path.join(s.dshHome, 'profiles', kind);
    profiles[kind] = { dir, text: writeProfile(dir, baseProfile(kind)) };
  }
  const res = runInstall(repo, [], childEnv(s, {}), s.dir);
  expectOk(res, '自动探测 desktop');
  contains(res.stdout, `使用 profile：${profiles.desktop.dir}`, '输出');
  contains(res.stdout, 'desktop 优先', '输出');
  expectPluginAndNm(s, repo, profiles.desktop.dir);
  assert.equal(listBackups(profiles.desktop.dir).length, 1, 'desktop 应有一个备份');
  for (const kind of ['web', 'headless']) {
    assert.equal(fs.readFileSync(path.join(profiles[kind].dir, 'package.json'), 'utf8'), profiles[kind].text, `${kind} 的 package.json 不应被改`);
    assert.equal(fs.existsSync(path.join(profiles[kind].dir, 'node_modules')), false, `${kind} 不应出现 node_modules`);
    assert.equal(listBackups(profiles[kind].dir).length, 0, `${kind} 不应有备份`);
  }
});

test('DSH_PROFILE_DIR 生效；--profile 优先于 DSH_PROFILE_DIR', () => {
  const s = makeSandbox('03-env-profile');
  const repo = makeRepo(s);
  const desktopDir = path.join(s.dshHome, 'profiles', 'desktop');
  const altDir = path.join(s.dshHome, 'profiles', 'alt');
  const desktopText = writeProfile(desktopDir, baseProfile('desktop'));
  const altText = writeProfile(altDir, baseProfile('alt'));

  const res1 = runInstall(repo, [], childEnv(s, { profileDir: altDir }), s.dir);
  expectOk(res1, 'DSH_PROFILE_DIR 安装');
  contains(res1.stdout, `使用 profile：${altDir}`, '输出');
  contains(res1.stdout, '环境变量 DSH_PROFILE_DIR', '输出');
  assert.equal(fs.readFileSync(path.join(desktopDir, 'package.json'), 'utf8'), desktopText, 'desktop 不应被改动');
  expectPluginAndNm(s, repo, altDir);
  const altAfter = fs.readFileSync(path.join(altDir, 'package.json'), 'utf8');

  // 同一个环境变量还在，但显式 --profile 应胜出。
  const res2 = runInstall(repo, ['--profile', desktopDir], childEnv(s, { profileDir: altDir }), s.dir);
  expectOk(res2, '--profile 优先');
  contains(res2.stdout, `使用 profile：${desktopDir}`, '输出');
  contains(res2.stdout, '来源：--profile', '输出');
  assert.equal(fs.readFileSync(path.join(altDir, 'package.json'), 'utf8'), altAfter, 'alt 不应被第二次运行改动');
  assert.equal(readJson(path.join(desktopDir, 'package.json')).dependencies[PKG], `link:${path.join(s.dshHome, 'plugins', PKG).replace(/\\/g, '/')}`);
  assert.equal(fs.existsSync(path.join(desktopDir, 'node_modules', PKG)), true, 'desktop 应补上 node_modules 链接');
});

test('DSH_PROFILE_DIR 无效（目录不存在）时回退到自动探测', () => {
  const s = makeSandbox('04-env-fallback');
  const repo = makeRepo(s);
  const desktopDir = path.join(s.dshHome, 'profiles', 'desktop');
  writeProfile(desktopDir, baseProfile('desktop'));
  const res = runInstall(repo, [], childEnv(s, { profileDir: path.join(s.dshHome, 'profiles', 'nope') }), s.dir);
  expectOk(res, '回退自动探测');
  contains(res.stderr, '没有可用的 package.json，继续自动查找', 'stderr');
  contains(res.stdout, `使用 profile：${desktopDir}`, '输出');
  expectPluginAndNm(s, repo, desktopDir);
});

test('自动扫描：按 package.json 的 name（dsh-profile*）找到非 desktop/web 的 profile', () => {
  const s = makeSandbox('05-scan-name');
  const repo = makeRepo(s);
  const ignoredDir = path.join(s.dshHome, 'profiles', 'alpha');
  const workDir = path.join(s.dshHome, 'profiles', 'work');
  writeProfile(ignoredDir, { name: 'not-a-profile', private: true });
  writeProfile(workDir, { name: 'dsh-profile-work', private: true, dependencies: {}, dsh: { profile: { bundles: [] } } });
  const res = runInstall(repo, [], childEnv(s, {}), s.dir);
  expectOk(res, '扫描 name');
  contains(res.stdout, `使用 profile：${workDir}`, '输出');
  contains(res.stdout, '来源：自动扫描', '输出');
  assert.equal(readJson(path.join(workDir, 'package.json')).dependencies[PKG] !== undefined, true, 'work 应被登记');
  assert.deepEqual(readJson(path.join(ignoredDir, 'package.json')), { name: 'not-a-profile', private: true }, '无关目录不应被改');
});

test('自动扫描：按 dsh.profile.bundles 识别 name 不匹配的 profile；多个候选给提示', () => {
  const s = makeSandbox('06-scan-bundles');
  const repo = makeRepo(s);
  const studioDir = path.join(s.dshHome, 'profiles', 'studio');
  const zetaDir = path.join(s.dshHome, 'profiles', 'zeta');
  const studioPkg = { name: 'custom-studio', private: true, dsh: { profile: { bundles: ['@deepseek-ai/dsh-base'] } } };
  const zetaPkg = { name: 'dsh-profile-zeta', private: true };
  writeProfile(studioDir, studioPkg);
  writeProfile(zetaDir, zetaPkg);
  const res = runInstall(repo, [], childEnv(s, {}), s.dir);
  expectOk(res, '扫描 bundles');
  // 两个候选（studio 按 bundles，zeta 按 name），按目录名排序选 studio，并提示还有 zeta。
  contains(res.stdout, `使用 profile：${studioDir}`, '输出');
  contains(res.stdout, '还发现其它候选 profile', '输出');
  contains(res.stdout, zetaDir, '输出应列出其它候选');
  assert.equal(readJson(path.join(studioDir, 'package.json')).dependencies[PKG] !== undefined, true, 'studio 应被登记');
  assert.deepEqual(readJson(path.join(zetaDir, 'package.json')), zetaPkg, '未被选中的 zeta 不应被改');
});

test('--dry-run：完整规划但一个字节都不写；随后真实运行成功；装好后再 dry-run 无改动', () => {
  const s = makeSandbox('07-dry-run');
  const repo = makeRepo(s);
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  const originalText = writeProfile(profileDir, baseProfile('desktop'));
  const profileBefore = fs.readdirSync(profileDir).sort();

  const res = runInstall(repo, ['--dry-run', '--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res, 'dry-run');
  contains(res.stdout, '演练模式（--dry-run）', '输出');
  contains(res.stdout, '将创建插件目录链接', '输出');
  contains(res.stdout, '将修改 profile/package.json', '输出');
  contains(res.stdout, '将创建 node_modules 链接', '输出');
  contains(res.stdout, '演练结束：以上改动均未写入', '输出');
  assert.equal(fs.existsSync(path.join(s.dshHome, 'plugins')), false, 'dry-run 不应创建 plugins 目录');
  assert.equal(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'), originalText, 'dry-run 不应改 package.json');
  assert.deepEqual(fs.readdirSync(profileDir).sort(), profileBefore, 'dry-run 不应在 profile 里新增备份或 node_modules');
  assert.equal(fs.existsSync(path.join(profileDir, 'node_modules')), false, 'dry-run 不应创建 node_modules');

  const real = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(real, 'dry-run 后真实安装');
  expectPluginAndNm(s, repo, profileDir);
  assert.equal(listBackups(profileDir).length, 1, '真实运行应生成 1 个备份');

  const res2 = runInstall(repo, ['--dry-run', '--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res2, '装好后再次 dry-run');
  contains(res2.stdout, '改动：无（已安装且配置正确）', '输出');
  contains(res2.stdout, '演练结束：以上改动均未写入', '输出');
  assert.equal(listBackups(profileDir).length, 1, 'dry-run 不应新增备份');
});

test('错误链接：插件目录与 node_modules 链接指向别处 → 重链到本仓库，原目标内容不动', () => {
  const s = makeSandbox('08-wrong-links');
  const repo = makeRepo(s);
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  writeProfile(profileDir, baseProfile('desktop'));
  const decoy = path.join(s.dir, 'decoy');
  fs.mkdirSync(decoy, { recursive: true });
  fs.writeFileSync(path.join(decoy, 'package.json'), `${JSON.stringify({ name: PKG, version: '0.0.1-old' }, null, 2)}\n`, 'utf8');
  fs.writeFileSync(path.join(decoy, 'marker.txt'), 'DO NOT DELETE ME', 'utf8');
  const pluginDir = path.join(s.dshHome, 'plugins', PKG);
  fs.mkdirSync(path.dirname(pluginDir), { recursive: true });
  fs.symlinkSync(decoy, pluginDir, LINK_TYPE);
  const nmDir = path.join(profileDir, 'node_modules');
  fs.mkdirSync(nmDir, { recursive: true });
  fs.symlinkSync(decoy, path.join(nmDir, PKG), LINK_TYPE);
  // 先制造「旧链接」场景；node_modules 指向 decoy，decoy 里有 package.json，安装器应改链而不是删除它。

  const res = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res, '修复错误链接');
  contains(res.stdout, '插件目录链接指向别处', '输出');
  contains(res.stdout, 'node_modules 链接指向别处', '输出');
  const { pluginDir: p2, nmLink } = expectPluginAndNm(s, repo, profileDir);
  assert.equal(p2, pluginDir);
  assert.equal(fs.realpathSync(pluginDir), fs.realpathSync(repo), '插件目录应已重链到仓库');
  assert.equal(fs.realpathSync(nmLink), fs.realpathSync(repo), 'node_modules 应已重链到仓库');
  assert.equal(fs.readFileSync(path.join(decoy, 'marker.txt'), 'utf8'), 'DO NOT DELETE ME', '原链接目标的内容必须保留');
  assert.equal(readJson(path.join(decoy, 'package.json')).version, '0.0.1-old', '原链接目标的包文件必须保留');
  assert.equal(readJson(path.join(nmLink, 'package.json')).version, '1.5.2', '通过新链接读到的是本仓库包');
  assert.equal(listBackups(profileDir).length, 1, '配置应正常备份');
  assert.deepEqual(listBackups(path.dirname(pluginDir), `${PKG}.bak-`), [], '链接修复不需要也不应生成目录备份');
});

test('断链：插件目录与 node_modules 都是断掉的链接 → 重建成功', () => {
  const s = makeSandbox('09-broken-links');
  const repo = makeRepo(s);
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  writeProfile(profileDir, baseProfile('desktop'));
  const gone = path.join(s.dir, 'gone');
  fs.mkdirSync(gone, { recursive: true });
  const pluginDir = path.join(s.dshHome, 'plugins', PKG);
  fs.mkdirSync(path.dirname(pluginDir), { recursive: true });
  fs.symlinkSync(gone, pluginDir, LINK_TYPE);
  const nmDir = path.join(profileDir, 'node_modules');
  fs.mkdirSync(nmDir, { recursive: true });
  fs.symlinkSync(gone, path.join(nmDir, PKG), LINK_TYPE);
  fs.rmSync(gone, { recursive: true, force: true }); // 现在两个链接都是断的

  const res = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res, '修复断链');
  contains(res.stdout, '插件目录链接指向别处', '输出');
  expectPluginAndNm(s, repo, profileDir);
  assert.equal(readJson(path.join(profileDir, 'node_modules', PKG, 'package.json')).version, '1.5.2');
});

test('真实目录：旧插件目录与 node_modules 里的真目录先改名备份，再建链接（备份内容保留）', () => {
  const s = makeSandbox('10-real-dirs');
  const repo = makeRepo(s);
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  writeProfile(profileDir, baseProfile('desktop'));
  const pluginDir = path.join(s.dshHome, 'plugins', PKG);
  fs.mkdirSync(pluginDir, { recursive: true });
  fs.writeFileSync(path.join(pluginDir, 'old-plugin.txt'), 'old plugin content', 'utf8');
  fs.writeFileSync(path.join(pluginDir, 'package.json'), `${JSON.stringify({ name: PKG, version: '0.0.1-old' })}\n`, 'utf8');
  const nmLink = path.join(profileDir, 'node_modules', PKG);
  fs.mkdirSync(nmLink, { recursive: true });
  fs.writeFileSync(path.join(nmLink, 'old-nm.txt'), 'old node_modules content', 'utf8');

  const res = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res, '真实目录备份');
  contains(res.stderr, '插件目录已有真实内容，已改名备份', 'stderr');
  contains(res.stdout, '已备份现有 node_modules/dsh-custom-learning', '输出');
  assert.equal(isLink(pluginDir), true, '插件目录应变成链接');
  assert.equal(isLink(nmLink), true, 'node_modules 条目应变成链接');
  assert.equal(fs.realpathSync(pluginDir), fs.realpathSync(repo));
  assert.equal(fs.realpathSync(nmLink), fs.realpathSync(repo));
  const pluginBaks = listBackups(path.dirname(pluginDir), `${PKG}.bak-`);
  assert.equal(pluginBaks.length, 1, '应有一个插件目录备份');
  assert.equal(fs.readFileSync(path.join(path.dirname(pluginDir), pluginBaks[0], 'old-plugin.txt'), 'utf8'), 'old plugin content', '插件目录备份内容应保留');
  const nmBaks = listBackups(path.join(profileDir, 'node_modules'), `${PKG}.bak-`);
  assert.equal(nmBaks.length, 1, '应有一个 node_modules 备份');
  assert.equal(fs.readFileSync(path.join(profileDir, 'node_modules', nmBaks[0], 'old-nm.txt'), 'utf8'), 'old node_modules content', 'node_modules 备份内容应保留');
  assert.equal(readJson(path.join(nmLink, 'package.json')).version, '1.5.2', '新链接读到仓库里的包');
  assert.equal(fs.readdirSync(path.dirname(pluginDir)).filter((n) => n.startsWith('package.json.bak')).length, 0, '改链不应在 plugins 里制造配置备份');

  // 再跑一次：不应重复备份。
  const res2 = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res2, '备份后重复运行');
  assert.equal(listBackups(path.dirname(pluginDir), `${PKG}.bak-`).length, 1);
  assert.equal(listBackups(path.join(profileDir, 'node_modules'), `${PKG}.bak-`).length, 1);
  contains(res2.stdout, '✅ 已是最新，无需改动', '输出');
});

test('仓库已经 clone 在插件目录（~/.dsh/plugins/dsh-custom-learning）：跳过插件链接，其余照装', () => {
  const s = makeSandbox('11-repo-in-place');
  const pluginDir = path.join(s.dshHome, 'plugins', PKG);
  const repo = makeRepoAt(pluginDir);
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  writeProfile(profileDir, baseProfile('desktop'));

  const res = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(res, '仓库在插件目录');
  contains(res.stdout, '仓库就在插件目录，跳过链接', '输出');
  assert.equal(isLink(pluginDir), false, '仓库本身不应被换成链接');
  assert.equal(fs.realpathSync(pluginDir), fs.realpathSync(repo));
  const nmLink = path.join(profileDir, 'node_modules', PKG);
  assert.equal(isLink(nmLink), true, 'node_modules 链接应建立');
  assert.equal(fs.realpathSync(nmLink), fs.realpathSync(repo));
  const pkg = readJson(path.join(profileDir, 'package.json'));
  assert.equal(pkg.dependencies[PKG], `link:${pluginDir.replace(/\\/g, '/')}`);
  assert.equal(readJson(path.join(nmLink, 'package.json')).version, '1.5.2');
  assert.deepEqual(listBackups(path.dirname(pluginDir), `${PKG}.bak-`), [], '不应备份插件目录');
});

test('默认主目录：不设 DSH_HOME 时用 ~/.dsh（用临时 HOME/USERPROFILE 模拟，不碰真实家目录）', () => {
  const s = makeSandbox('12-default-home');
  const repo = makeRepo(s);
  const fakeDsh = path.join(s.home, '.dsh');
  const profileDir = path.join(fakeDsh, 'profiles', 'desktop');
  writeProfile(profileDir, baseProfile('desktop'));
  const env = childEnv(s, { dshHome: null });
  const res = runInstall(repo, [], env, s.dir);
  expectOk(res, '默认 ~/.dsh');
  const pluginDir = path.join(fakeDsh, 'plugins', PKG);
  assert.equal(isLink(pluginDir), true, `默认插件目录应为 ${pluginDir}`);
  assert.equal(fs.realpathSync(pluginDir), fs.realpathSync(repo));
  const pkg = readJson(path.join(profileDir, 'package.json'));
  assert.equal(pkg.dependencies[PKG], `link:${pluginDir.replace(/\\/g, '/')}`);
  contains(res.stdout, `插件目录：${pluginDir}`, '输出');
  assert.equal(fs.existsSync(path.join(s.dshHome, 'plugins')), false, '沙箱显式 DSH_HOME 下不应被写入');
});

test('错误：profile 的 package.json 不是合法 JSON → 非 0、说清楚、不改任何文件', () => {
  const s = makeSandbox('13-bad-json');
  const repo = makeRepo(s);
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  const bad = '{ "name": "dsh-profile-desktop", "dependencies": {';
  writeProfile(profileDir, null, bad);
  const res = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectFail(res, '坏 JSON');
  contains(res.stderr, '不是合法 JSON', 'stderr');
  contains(res.stderr, '没有改动任何文件', 'stderr');
  assert.equal(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'), bad, '坏文件应原样保留');
  assert.deepEqual(fs.readdirSync(profileDir).sort(), ['package.json'], '不应出现备份或 node_modules');
  assert.equal(fs.existsSync(path.join(s.dshHome, 'plugins')), false, '校验失败前不应创建插件链接');
});

test('错误：profile 结构异常（bundles 不是数组）→ 非 0、不改文件、不建链接', () => {
  const s = makeSandbox('14-bad-shape');
  const repo = makeRepo(s);
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  const pkg = { name: 'dsh-profile-desktop', private: true, dsh: { profile: { bundles: 'not-an-array' } } };
  const original = writeProfile(profileDir, pkg);
  const res = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectFail(res, '结构异常');
  contains(res.stderr, '结构与预期不同', 'stderr');
  contains(res.stderr, '没有改动任何文件', 'stderr');
  assert.equal(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'), original, '配置应原样保留');
  assert.equal(fs.existsSync(path.join(s.dshHome, 'plugins')), false, '不应创建插件链接');
  assert.deepEqual(fs.readdirSync(profileDir).sort(), ['package.json'], '不应出现备份');
});

test('错误：找不到 profile / --profile 不可用 / 未知参数 / --help 不写盘', () => {
  const s = makeSandbox('15-cli-errors');
  const repo = makeRepo(s);
  fs.mkdirSync(s.dshHome, { recursive: true }); // 空 DSH 主目录，没有 profiles

  const noProfile = runInstall(repo, [], childEnv(s, {}), s.dir);
  expectFail(noProfile, '找不到 profile');
  contains(noProfile.stderr, '找不到可用的 DSH profile', 'stderr');
  contains(noProfile.stderr, 'DSH_PROFILE_DIR', 'stderr 应给指引');
  contains(noProfile.stderr, '--profile', 'stderr 应给指引');
  assert.equal(fs.existsSync(path.join(s.dshHome, 'plugins')), false, '找不到 profile 时不应创建 plugins');

  const badProfile = runInstall(repo, ['--profile', path.join(s.dshHome, 'no-such-profile')], childEnv(s, {}), s.dir);
  expectFail(badProfile, '--profile 不可用');
  contains(badProfile.stderr, '--profile 指定的目录不可用', 'stderr');
  assert.equal(fs.existsSync(path.join(s.dshHome, 'plugins')), false);

  const unknown = runInstall(repo, ['--bogus'], childEnv(s, {}), s.dir);
  expectFail(unknown, '未知参数');
  contains(unknown.stderr, '未知参数：--bogus', 'stderr');

  const missingValue = runInstall(repo, ['--profile'], childEnv(s, {}), s.dir);
  expectFail(missingValue, '--profile 缺值');
  contains(missingValue.stderr, '--profile 后面需要跟一个 profile 目录', 'stderr');

  const help = runInstall(repo, ['--help'], childEnv(s, {}), s.dir);
  expectOk(help, '--help');
  for (const needle of ['用法', '--profile <dir>', '--dry-run', 'DSH_HOME', 'DSH_PROFILE_DIR', '完全退出并重开 DSH']) {
    contains(help.stdout, needle, '--help 输出');
  }
  assert.equal(fs.existsSync(path.join(s.dshHome, 'plugins')), false, '--help 不应写盘');
  const helpShort = runInstall(repo, ['-h'], childEnv(s, {}), s.dir);
  expectOk(helpShort, '-h');
  contains(helpShort.stdout, '用法', '-h 输出');
});

test('错误：脚本不在 dsh-custom-learning 仓库里 → 非 0、说清楚、不碰 profile', () => {
  const s = makeSandbox('16-wrong-repo');
  const repo = makeRepo(s, { name: 'not-the-plugin', version: '9.9.9' });
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  const original = writeProfile(profileDir, baseProfile('desktop'));
  const res = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectFail(res, '错误仓库');
  contains(res.stderr, '这个脚本应当在 dsh-custom-learning 仓库的 scripts/ 目录里', 'stderr');
  assert.equal(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'), original);
  assert.equal(fs.existsSync(path.join(s.dshHome, 'plugins')), false);
});

test('错误：仓库位于插件目录内部（真目录）→ 拒绝备份/替换，不丢仓库', () => {
  const s = makeSandbox('17-repo-inside-plugin');
  const pluginDir = path.join(s.dshHome, 'plugins', PKG);
  const repo = makeRepoAt(path.join(pluginDir, 'work'));
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  const original = writeProfile(profileDir, baseProfile('desktop'));
  const res = runInstall(repo, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectFail(res, '仓库在插件目录内部');
  contains(res.stderr, '本仓库位于插件目录内部', 'stderr');
  assert.equal(fs.existsSync(path.join(repo, 'package.json')), true, '仓库必须原样保留');
  assert.equal(isLink(pluginDir), false, '插件目录不应被替换/备份');
  assert.deepEqual(listBackups(path.dirname(pluginDir), `${PKG}.bak-`), [], '不应生成插件目录备份');
  assert.equal(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'), original, 'profile 不应被改');
  assert.equal(fs.existsSync(path.join(profileDir, 'node_modules')), false, '不应创建 node_modules');
});

test('版本回退/切换：用 v1.5.1 快照里的安装器把链接切到旧版，再切回新版；配置不重复改、备份不新增', () => {
  const s = makeSandbox('18-rollback');
  const repoNew = makeRepo(s, { version: '1.5.2' });
  const profileDir = path.join(s.dshHome, 'profiles', 'desktop');
  writeProfile(profileDir, baseProfile('desktop'));
  const pluginDir = path.join(s.dshHome, 'plugins', PKG);
  const nmLink = path.join(profileDir, 'node_modules', PKG);

  const first = runInstall(repoNew, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(first, '先装新版');
  assert.equal(readJson(path.join(nmLink, 'package.json')).version, '1.5.2');
  const pkgAfterNew = fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8');
  assert.equal(listBackups(profileDir).length, 1);

  // 模拟 releases/v1.5.1 快照：老版本文件 + 复制过去的新安装器（README 回退小节写的做法）。
  const repoOld = makeRepoAt(path.join(s.dir, 'snap-1.5.1'), { version: '1.5.1' });
  const toOld = runInstall(repoOld, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(toOld, '切到 v1.5.1 快照');
  contains(toOld.stdout, '插件目录链接指向别处', '输出');
  assert.equal(fs.realpathSync(pluginDir), fs.realpathSync(repoOld), '插件目录应指向旧快照');
  assert.equal(fs.realpathSync(nmLink), fs.realpathSync(repoOld), 'node_modules 应指向旧快照');
  assert.equal(readJson(path.join(nmLink, 'package.json')).version, '1.5.1', '通过链接读到旧版');
  assert.equal(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'), pkgAfterNew, 'dependencies/bundles 的 link 目标没变，配置不应重写');
  assert.equal(listBackups(profileDir).length, 1, '切版本不应新增备份');
  assert.equal(readJson(path.join(profileDir, 'package.json')).dsh.profile.bundles.filter((x) => x === PKG).length, 1, 'bundles 不应重复');

  // 切回新版：再跑主仓库安装器。
  const back = runInstall(repoNew, ['--profile', profileDir], childEnv(s, {}), s.dir);
  expectOk(back, '切回新版');
  assert.equal(fs.realpathSync(pluginDir), fs.realpathSync(repoNew));
  assert.equal(fs.realpathSync(nmLink), fs.realpathSync(repoNew));
  assert.equal(readJson(path.join(nmLink, 'package.json')).version, '1.5.2', '通过链接读回新版');
  assert.equal(fs.readFileSync(path.join(profileDir, 'package.json'), 'utf8'), pkgAfterNew, '配置保持一份');
  assert.equal(listBackups(profileDir).length, 1, '切回也不应新增备份');
});

// ───────────── 运行 ─────────────

let failed = 0;
process.stdout.write(`install.mjs 自测（临时目录：${root}）\n`);
for (let i = 0; i < tests.length; i++) {
  const { name, fn } = tests[i];
  try {
    await fn();
    process.stdout.write(`  ✅ [${String(i + 1).padStart(2)}/${tests.length}] ${name}\n`);
  } catch (err) {
    failed++;
    process.stderr.write(`  ❌ [${String(i + 1).padStart(2)}/${tests.length}] ${name}\n`);
    process.stderr.write(`${String((err && err.stack) || err).split('\n').map((l) => `      ${l}`).join('\n')}\n`);
  }
}

// 真实 ~/.dsh 未被触碰的守卫：只读对比快照。
let realOk = true;
try {
  const realAfter = snapshotRealDsh();
  assert.deepEqual(realAfter, realBefore, '自测期间真实 ~/.dsh 发生了变化（可能被别的进程改了；请人工确认）');
  process.stdout.write('  ✅ 真实 ~/.dsh 只读快照前后一致（自测没有碰它）\n');
} catch (err) {
  realOk = false;
  failed++;
  process.stderr.write('  ❌ 真实 ~/.dsh 只读快照发生变化\n');
  process.stderr.write(`${String((err && err.stack) || err).split('\n').map((l) => `      ${l}`).join('\n')}\n`);
}

if (failed === 0) {
  try {
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  } catch {
    /* 清理失败不影响结论 */
  }
  process.stdout.write(`\n✅ 自测通过：${tests.length}/${tests.length} 个场景 + 真实 ~/.dsh 未变；临时目录已清理。\n`);
  process.exitCode = 0;
} else {
  process.stderr.write(`\n❌ 自测失败：${failed} 项。临时目录保留供排查：${root}\n`);
  process.exitCode = 1;
}
