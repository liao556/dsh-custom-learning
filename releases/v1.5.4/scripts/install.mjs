#!/usr/bin/env node
// dsh-custom-learning 安装器（v1.5.2）
// 零第三方依赖，Node.js >= 20，Windows / Linux / macOS 通用。
//
// 做三件事：
//   1. 把本仓库链接到 <DSH_HOME>/plugins/dsh-custom-learning（Windows 用 junction，其它用目录符号链接）
//   2. 在 DSH profile 的 package.json 里登记依赖（link:...）与 dsh.profile.bundles
//   3. 在 profile 的 node_modules 里建同名链接，并读回校验
//
// 不运行 pnpm / npm install；不碰真实数据目录；--dry-run 只读不写。
// 自测见 scripts/install-selftest.mjs（全程用临时目录，不碰真实 ~/.dsh）。

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PKG_NAME = 'dsh-custom-learning';
const PACKAGE_BAK_PREFIX = 'package.json.bak-dsh-custom-learning-';
const MIN_NODE_MAJOR = 20;
const IS_WIN = process.platform === 'win32';
const LINK_TYPE = IS_WIN ? 'junction' : 'dir';

class InstallError extends Error {
  constructor(message, hint = '') {
    super(message);
    this.name = 'InstallError';
    this.hint = hint;
  }
}

// ───────────────────────── 小工具 ─────────────────────────

function log(line = '') {
  process.stdout.write(`${line}\n`);
}

function warn(line) {
  process.stderr.write(`${line}\n`);
}

/** lstat：断掉的链接也算「存在」。 */
function exists(p) {
  try {
    fs.lstatSync(p);
    return true;
  } catch {
    return false;
  }
}

/** stat（跟随链接）；断链 / 不存在返回 null。 */
function statOrNull(p) {
  try {
    return fs.statSync(p);
  } catch {
    return null;
  }
}

/** realpath；不存在 / 断链返回 null。 */
function realpathOrNull(p) {
  try {
    return fs.realpathSync(p);
  } catch {
    return null;
  }
}

function samePath(a, b) {
  const na = path.resolve(a);
  const nb = path.resolve(b);
  return IS_WIN ? na.toLowerCase() === nb.toLowerCase() : na === nb;
}

function toPosix(p) {
  return String(p).replace(/\\/g, '/');
}

/** 把 `~` / `~/x` 展开成用户目录（Windows 终端不会替原生程序展开 ~）。 */
function expandHome(p) {
  if (p === '~') return os.homedir();
  if (p.startsWith('~/') || p.startsWith('~\\')) return path.join(os.homedir(), p.slice(2));
  return p;
}

function stamp() {
  const d = new Date();
  const two = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
}

/** 同名已存在时追加 -2、-3……，不覆盖任何已有备份。 */
function uniqueSibling(p) {
  if (!exists(p)) return p;
  for (let i = 2; i < 1000; i++) {
    const candidate = `${p}-${i}`;
    if (!exists(candidate)) return candidate;
  }
  throw new InstallError(`备份文件名冲突过多：${p}`, '请手动清理同名 .bak-* 旧备份后重试。');
}

function createDirLink(target, linkPath) {
  try {
    fs.symlinkSync(target, linkPath, LINK_TYPE);
  } catch (err) {
    throw new InstallError(
      `创建目录链接失败：${linkPath} → ${target}（${err.code || err.message}）`,
      IS_WIN
        ? '请用普通 PowerShell / 终端运行（一般不需要管理员）；确认目标目录存在、父目录可写后重试。'
        : '请检查父目录写权限；确认目标目录存在后重试。',
    );
  }
}

/** 只删除链接本身（junction / symlink），绝不跟随、绝不删除链接指向的内容。 */
function removeLink(linkPath) {
  let st;
  try {
    st = fs.lstatSync(linkPath);
  } catch (err) {
    if (err.code === 'ENOENT') return;
    throw err;
  }
  if (!st.isSymbolicLink()) {
    throw new InstallError(`内部保护：${linkPath} 不是链接，拒绝删除。`, '请检查该路径后重试。');
  }
  try {
    fs.unlinkSync(linkPath); // Windows junction 与 POSIX 目录符号链接都可用 unlink 移除
  } catch (err) {
    if (err.code !== 'EPERM' && err.code !== 'EISDIR' && err.code !== 'ENOTEMPTY') throw err;
    fs.rmSync(linkPath, { recursive: true, force: true }); // 兜底：Node 的 rm 对链接只移除链接本身
  }
  if (exists(linkPath)) {
    throw new InstallError(`删除旧链接失败：${linkPath}`, '请确认没有程序正在占用它，然后重试。');
  }
}

/** 查看某个路径是什么：missing / link / dir / file；link 会带 raw 与解析后的真实路径。 */
function linkInfo(p) {
  let st;
  try {
    st = fs.lstatSync(p);
  } catch {
    return { kind: 'missing' };
  }
  if (!st.isSymbolicLink()) return { kind: st.isDirectory() ? 'dir' : 'file' };
  let raw = null;
  try {
    raw = fs.readlinkSync(p);
  } catch {
    /* 读不到 readlink 也按链接处理，后面会重建 */
  }
  const resolvedRaw = raw ? path.resolve(path.dirname(p), raw) : null;
  return { kind: 'link', raw, resolvedRaw, real: realpathOrNull(p) };
}

/** 该链接是否已经指向想要的目标（优先比较 realpath，兼容多级链接）。 */
function isCorrectLink(info, wanted) {
  if (info.kind !== 'link') return false;
  const wantedReal = realpathOrNull(wanted);
  if (info.real && wantedReal) return samePath(info.real, wantedReal);
  if (info.resolvedRaw) return samePath(info.resolvedRaw, path.resolve(wanted));
  return false;
}

function describeTarget(info) {
  return info.raw || '（读不到目标）';
}

// ───────────────────────── 参数与帮助 ─────────────────────────

function printHelp() {
  log(`dsh-custom-learning 安装器（v1.5.2）

把「定制化学习」插件接进本机 DSH profile 的一条命令安装器。
零第三方依赖，不运行 pnpm / npm install；Windows / Linux / macOS 通用。

用法：
  node scripts/install.mjs [选项]

选项：
  --profile <dir>   指定 DSH profile 目录（默认自动找：$DSH_PROFILE_DIR
                    → ~/.dsh/profiles/desktop → ~/.dsh/profiles/web → 扫描其它 profile）
  --dry-run         演练：只检查并打印将做的改动，不写任何文件
  --help, -h        显示这份帮助

环境变量：
  DSH_HOME          自定义 DSH 主目录（默认 ~/.dsh）；插件目录为 <DSH_HOME>/plugins/dsh-custom-learning
  DSH_PROFILE_DIR   指定 profile 目录；命令行 --profile 优先于它

它会改什么：
  1. 建立 <DSH_HOME>/plugins/dsh-custom-learning → 本仓库 的目录链接（已正确则跳过；旧真实目录会先改名备份）
  2. 在 profile/package.json 里写 dependencies["dsh-custom-learning"] = "link:..."，并把
     "dsh-custom-learning" 加进 dsh.profile.bundles（首次改动前备份 package.json.bak-dsh-custom-learning-<时间>）
  3. 建立 profile/node_modules/dsh-custom-learning → 插件目录 的链接，然后读回校验包名
  重复运行是安全的：已正确的项目全部跳过，不会重复加 bundles、不会重复备份。

示例：
  node scripts/install.mjs
  node scripts/install.mjs --dry-run
  node scripts/install.mjs --profile ~/.dsh/profiles/desktop

装完后：完全退出并重开 DSH → 右侧栏「+」→「定制化学习」，
或点聊天框下方「🧭 定制化学习 · 点我打开」。升级过插件也重启即可。`);
}

function parseArgs(argv) {
  const opts = { help: false, dryRun: false, profile: null };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      opts.help = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg === '--profile') {
      const value = argv[++i];
      if (!value || value.startsWith('--')) {
        throw new InstallError('--profile 后面需要跟一个 profile 目录。', '例如：node scripts/install.mjs --profile ~/.dsh/profiles/desktop');
      }
      opts.profile = value;
    } else if (arg.startsWith('--profile=')) {
      const value = arg.slice('--profile='.length);
      if (!value) {
        throw new InstallError('--profile= 后面需要跟一个 profile 目录。', '例如：node scripts/install.mjs --profile=~/.dsh/profiles/desktop');
      }
      opts.profile = value;
    } else {
      throw new InstallError(`未知参数：${arg}`, '用 node scripts/install.mjs --help 查看用法。');
    }
  }
  return opts;
}

// ───────────────────────── 仓库 / profile ─────────────────────────

function readRepoPackage(repoDir) {
  const pkgPath = path.join(repoDir, 'package.json');
  let pkg;
  try {
    pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8').replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new InstallError(
      `读不到本仓库的 package.json：${pkgPath}（${err.code || err.message}）`,
      '请确认 scripts/install.mjs 位于 dsh-custom-learning 仓库里，并且从仓库根目录运行：node scripts/install.mjs',
    );
  }
  if (!pkg || pkg.name !== PKG_NAME) {
    throw new InstallError(
      `这个脚本应当在 ${PKG_NAME} 仓库的 scripts/ 目录里（当前仓库：${repoDir}，package.json 的 name 是 ${JSON.stringify(pkg && pkg.name)}）。`,
      '请从 dsh-custom-learning 仓库根目录运行：node scripts/install.mjs',
    );
  }
  return pkg;
}

/** 读一个 profile 目录的 package.json；不存在返回 null，存在但坏了则抛错。 */
function loadProfile(dir) {
  const pkgPath = path.join(dir, 'package.json');
  if (!exists(pkgPath)) return null;
  let text;
  try {
    text = fs.readFileSync(pkgPath, 'utf8');
  } catch (err) {
    throw new InstallError(`读取 profile 的 package.json 失败：${pkgPath}（${err.code || err.message}）`, '请检查文件权限后重试；本次没有改动任何文件。');
  }
  let pkg;
  try {
    pkg = JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch (err) {
    throw new InstallError(
      `profile 的 package.json 不是合法 JSON：${pkgPath}`,
      `解析错误：${err.message}。请先修复这个文件再重新运行；本次没有改动任何文件。`,
    );
  }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) {
    throw new InstallError(`profile 的 package.json 内容不是对象：${pkgPath}`, '请先修复这个文件再重新运行；本次没有改动任何文件。');
  }
  return { dir, pkgPath, pkg, text };
}

/** 自动扫描时认 profile 的规则：name 以 dsh-profile 开头，或带有 dsh.profile.bundles。 */
function looksLikeProfile(pkg) {
  if (pkg && typeof pkg.name === 'string' && pkg.name.startsWith('dsh-profile')) return true;
  const profile = pkg && pkg.dsh && typeof pkg.dsh === 'object' ? pkg.dsh.profile : null;
  return !!profile && typeof profile === 'object' && Object.prototype.hasOwnProperty.call(profile, 'bundles');
}

function locateProfile(opts, dshHome) {
  const profilesRoot = path.join(dshHome, 'profiles');
  const searched = [];

  // 1) 显式 --profile：必须可用，不猜。
  if (opts.profile) {
    const dir = path.resolve(expandHome(opts.profile));
    searched.push(dir);
    const loaded = loadProfile(dir);
    if (!loaded) {
      throw new InstallError(
        `--profile 指定的目录不可用：${dir}`,
        `它需要是一个包含 package.json 的 DSH profile 目录（例如 ${path.join(profilesRoot, 'desktop')}）。请检查路径后重试；本次没有改动任何文件。`,
      );
    }
    return { ...loaded, source: '--profile', others: [] };
  }

  // 2) 环境变量 DSH_PROFILE_DIR（设了但不可用则继续自动找）。
  const envRaw = (process.env.DSH_PROFILE_DIR || '').trim();
  if (envRaw) {
    const dir = path.resolve(expandHome(envRaw));
    searched.push(dir);
    const loaded = loadProfile(dir);
    if (loaded) return { ...loaded, source: '环境变量 DSH_PROFILE_DIR', others: [] };
    warn(`提示：环境变量 DSH_PROFILE_DIR=${envRaw} 下没有可用的 package.json，继续自动查找。`);
  }

  // 3) 常见候选：desktop 优先，其次 web。
  for (const name of ['desktop', 'web']) {
    const dir = path.join(profilesRoot, name);
    searched.push(dir);
    const loaded = loadProfile(dir);
    if (loaded) return { ...loaded, source: `自动检测（${name} 优先）`, others: [] };
  }

  // 4) 扫描 ~/.dsh/profiles/*。
  let entries = [];
  try {
    entries = fs.readdirSync(profilesRoot, { withFileTypes: true });
  } catch (err) {
    if (err.code !== 'ENOENT' && err.code !== 'ENOTDIR') {
      throw new InstallError(`读取 profile 目录失败：${profilesRoot}（${err.code || err.message}）`, '请检查目录权限后重试；本次没有改动任何文件。');
    }
  }
  const found = [];
  for (const entry of entries) {
    if (!entry.isDirectory() && !entry.isSymbolicLink()) continue;
    const dir = path.join(profilesRoot, entry.name);
    searched.push(dir);
    let loaded = null;
    try {
      loaded = loadProfile(dir);
    } catch {
      continue; // 扫描时坏 profile 跳过，不阻塞其它候选
    }
    if (loaded && looksLikeProfile(loaded.pkg)) found.push(loaded);
  }
  found.sort((a, b) => {
    const rank = (p) => (path.basename(p) === 'desktop' ? 0 : path.basename(p) === 'web' ? 1 : 2);
    return rank(a.dir) - rank(b.dir) || a.dir.localeCompare(b.dir);
  });
  if (found.length > 0) {
    return { ...found[0], source: '自动扫描', others: found.slice(1).map((x) => x.dir) };
  }

  throw new InstallError(
    '找不到可用的 DSH profile。',
    `已查找：${[...new Set(searched)].join('、')}。请先打开一次 DSH 让它生成 profile；如果 profile 在别处，用 --profile <目录> 或设置 DSH_PROFILE_DIR 指定。本次没有改动任何文件。`,
  );
}

/**
 * 计算 profile/package.json 应该变成什么，并先做结构检查（不写盘）。
 * 任何形状不对都直接抛错——宁可不改，也不覆盖用户配置。
 */
function planProfileConfig(profile, pluginDir) {
  const pkg = profile.pkg;
  const problems = [];
  if (pkg.dependencies !== undefined && (pkg.dependencies === null || typeof pkg.dependencies !== 'object' || Array.isArray(pkg.dependencies))) {
    problems.push('dependencies 不是对象');
  }
  if (pkg.dsh !== undefined && (pkg.dsh === null || typeof pkg.dsh !== 'object' || Array.isArray(pkg.dsh))) {
    problems.push('dsh 不是对象');
  }
  if (pkg.dsh && pkg.dsh.profile !== undefined && (pkg.dsh.profile === null || typeof pkg.dsh.profile !== 'object' || Array.isArray(pkg.dsh.profile))) {
    problems.push('dsh.profile 不是对象');
  }
  if (pkg.dsh && pkg.dsh.profile && pkg.dsh.profile.bundles !== undefined && !Array.isArray(pkg.dsh.profile.bundles)) {
    problems.push('dsh.profile.bundles 不是数组');
  }
  if (problems.length > 0) {
    throw new InstallError(
      `profile 的 package.json 结构与预期不同（${problems.join('；')}）：${profile.pkgPath}`,
      '为避免覆盖你的配置，本次没有改动任何文件。请手动检查该文件后重试。',
    );
  }

  const depValue = `link:${toPosix(pluginDir)}`;
  const oldDep = pkg.dependencies ? pkg.dependencies[PKG_NAME] : undefined;
  const depChanged = oldDep !== depValue;
  const oldBundles = pkg.dsh && pkg.dsh.profile ? pkg.dsh.profile.bundles : undefined;
  const bundlesChanged = !(Array.isArray(oldBundles) && oldBundles.includes(PKG_NAME));

  const next = JSON.parse(JSON.stringify(pkg));
  if (!next.dependencies) next.dependencies = {};
  next.dependencies[PKG_NAME] = depValue;
  if (!next.dsh) next.dsh = {};
  if (!next.dsh.profile) next.dsh.profile = {};
  if (!Array.isArray(next.dsh.profile.bundles)) next.dsh.profile.bundles = [];
  if (!next.dsh.profile.bundles.includes(PKG_NAME)) next.dsh.profile.bundles.push(PKG_NAME);

  const newText = `${JSON.stringify(next, null, 2)}\n`;
  const changed = depChanged || bundlesChanged;
  const descriptions = [];
  if (depChanged) {
    descriptions.push(
      oldDep === undefined
        ? `dependencies 新增 "${PKG_NAME}": "${depValue}"`
        : `dependencies["${PKG_NAME}"]: ${JSON.stringify(oldDep)} → ${JSON.stringify(depValue)}`,
    );
  }
  if (bundlesChanged) {
    descriptions.push(
      oldBundles === undefined
        ? `dsh.profile.bundles 新建并加入 "${PKG_NAME}"`
        : `dsh.profile.bundles 追加 "${PKG_NAME}"`,
    );
  }
  return { depValue, depChanged, bundlesChanged, oldDep, oldBundles, changed, newText, descriptions };
}

// ───────────────────────── 三个写步骤 ─────────────────────────

function ensurePluginLink(repoDir, pluginDir, opts, changes) {
  // 仓库本身就在插件目录（直接 clone 到 ~/.dsh/plugins/dsh-custom-learning）：不需要链接。
  if (samePath(repoDir, pluginDir)) {
    log(`  · 仓库就在插件目录，跳过链接：${pluginDir}`);
    return;
  }

  const info = linkInfo(pluginDir);
  if (isCorrectLink(info, repoDir)) {
    log(`  · 插件目录链接已正确，跳过（→ ${describeTarget(info)}）`);
    return;
  }

  // 保护：仓库若在插件目录内部，备份/替换插件目录会连仓库一起挪走。
  if (info.kind === 'dir') {
    const pluginReal = realpathOrNull(pluginDir);
    const repoReal = realpathOrNull(repoDir);
    if (pluginReal && repoReal) {
      const rel = path.relative(pluginReal, repoReal);
      if (rel && !rel.startsWith('..') && !path.isAbsolute(rel)) {
        throw new InstallError(
          `本仓库位于插件目录内部：${repoDir}`,
          `直接备份或替换 ${pluginDir} 会把仓库一起挪走。请把仓库克隆到别处（例如 ~/dsh-custom-learning），或直接克隆到 ${pluginDir} 再运行。本次没有删除或改动任何文件。`,
        );
      }
    }
  }

  if (opts.dryRun) {
    if (info.kind === 'missing') {
      log(`  · 将创建插件目录链接：${pluginDir} → ${repoDir}`);
      changes.push(`插件目录：新建链接 ${pluginDir} → ${repoDir}`);
    } else if (info.kind === 'link') {
      log(`  · 将重建插件目录链接（当前指向 ${describeTarget(info)}）→ ${repoDir}`);
      changes.push(`插件目录：旧链接（→ ${describeTarget(info)}）重链到本仓库`);
    } else {
      log(`  · 将把现有插件目录改名备份为 ${pluginDir}.bak-<时间戳>，再链接到 ${repoDir}`);
      changes.push(`插件目录：现有 ${info.kind === 'dir' ? '目录' : '文件'}改名备份后，链接到本仓库`);
    }
    return;
  }

  if (info.kind === 'link') {
    log(`  · 插件目录链接指向别处（${describeTarget(info)}），重建 → ${repoDir}`);
    removeLink(pluginDir);
    changes.push(`插件目录：旧链接（→ ${describeTarget(info)}）重链到本仓库`);
  } else if (info.kind === 'dir' || info.kind === 'file') {
    const backup = uniqueSibling(`${pluginDir}.bak-${stamp()}`);
    fs.renameSync(pluginDir, backup); // 只改名，不删除；备份过程中断也能找回
    warn(`  ⚠️ 插件目录已有真实内容，已改名备份：${backup}`);
    log(`  · 已备份现有插件目录 → ${path.basename(backup)}`);
    changes.push(`插件目录：现有${info.kind === 'dir' ? '目录' : '文件'}备份为 ${path.basename(backup)} 后，链接到本仓库`);
  }

  try {
    fs.mkdirSync(path.dirname(pluginDir), { recursive: true });
  } catch (err) {
    throw new InstallError(`创建插件父目录失败：${path.dirname(pluginDir)}（${err.code || err.message}）`, '请检查 DSH 主目录的权限；本次没有改动 profile 配置。');
  }
  createDirLink(repoDir, pluginDir);
  log(`  · 已创建插件目录链接：${pluginDir} → ${repoDir}`);
  changes.push(`插件目录：新建链接 ${pluginDir} → ${repoDir}`);
}

function ensureProfileConfig(profile, plan, opts, changes) {
  if (!plan.changed) {
    log('  · profile/package.json 已最新（dependencies 与 bundles 都已登记），跳过');
    return;
  }

  if (opts.dryRun) {
    log('  · 将修改 profile/package.json：');
    for (const d of plan.descriptions) log(`      - ${d}`);
    for (const d of plan.descriptions) changes.push(`profile/package.json：${d}`);
    return;
  }

  // 首次修改前备份；已有同类备份则不再重复备份（重复运行/升级不堆积文件）。
  let backupPath = null;
  let existingBak = null;
  try {
    existingBak = fs.readdirSync(profile.dir).filter((n) => n.startsWith(PACKAGE_BAK_PREFIX)).sort()[0] || null;
  } catch {
    existingBak = null;
  }
  if (existingBak) {
    log(`  · 已有配置备份 ${existingBak}，本次不再重复备份`);
  } else {
    backupPath = uniqueSibling(path.join(profile.dir, `${PACKAGE_BAK_PREFIX}${stamp()}`));
    try {
      fs.writeFileSync(backupPath, profile.text, 'utf8');
    } catch (err) {
      throw new InstallError(`备份 profile 配置失败：${backupPath}（${err.code || err.message}）`, '为避免改动后无法回退，本次没有修改 profile/package.json。');
    }
    log(`  · 已备份原配置：${path.basename(backupPath)}`);
    changes.push(`profile/package.json：备份为 ${path.basename(backupPath)}`);
  }

  // 先写临时文件再改名，避免写一半留下坏 JSON。
  const tmpPath = path.join(profile.dir, `.package.json.tmp-dsh-custom-learning-${process.pid}`);
  try {
    fs.writeFileSync(tmpPath, plan.newText, 'utf8');
    fs.renameSync(tmpPath, profile.pkgPath);
  } catch (err) {
    try {
      fs.rmSync(tmpPath, { force: true });
    } catch {
      /* ignore */
    }
    throw new InstallError(
      `写入 profile/package.json 失败：${profile.pkgPath}（${err.code || err.message}）`,
      backupPath ? `原配置已备份为 ${backupPath}，没有丢失；请检查文件权限后重试。` : '原配置没有改动；请检查文件权限后重试。',
    );
  }
  log('  · 已更新 profile/package.json：');
  for (const d of plan.descriptions) {
    log(`      - ${d}`);
    changes.push(`profile/package.json：${d}`);
  }
}

function ensureNodeModulesLink(profileDir, pluginDir, opts, changes) {
  const nodeModulesDir = path.join(profileDir, 'node_modules');
  const linkPath = path.join(nodeModulesDir, PKG_NAME);
  const info = linkInfo(linkPath);

  if (isCorrectLink(info, pluginDir)) {
    log(`  · node_modules 链接已正确，跳过（→ ${describeTarget(info)}）`);
    return;
  }

  if (isNonDirectoryBlocking(nodeModulesDir)) {
    throw new InstallError(
      `profile 下的 node_modules 不是目录：${nodeModulesDir}`,
      '请先检查这个路径（它可能是个文件或坏链接），处理后再运行；本次没有改动任何文件。',
    );
  }

  if (opts.dryRun) {
    if (info.kind === 'missing') {
      log(`  · 将创建 node_modules 链接：${linkPath} → ${pluginDir}`);
      changes.push(`node_modules：新建链接 node_modules/${PKG_NAME} → 插件目录`);
    } else if (info.kind === 'link') {
      log(`  · 将重建 node_modules 链接（当前指向 ${describeTarget(info)}）→ ${pluginDir}`);
      changes.push(`node_modules：旧链接（→ ${describeTarget(info)}）重链到插件目录`);
    } else {
      log(`  · 将把现有 node_modules/${PKG_NAME} 改名备份，再链接 → ${pluginDir}`);
      changes.push(`node_modules：现有${info.kind === 'dir' ? '目录' : '文件'}改名备份后，链接到插件目录`);
    }
    return;
  }

  try {
    fs.mkdirSync(nodeModulesDir, { recursive: true });
  } catch (err) {
    throw new InstallError(`创建 node_modules 目录失败：${nodeModulesDir}（${err.code || err.message}）`, '请检查 profile 目录的写权限后重试。');
  }

  if (info.kind === 'link') {
    log(`  · node_modules 链接指向别处（${describeTarget(info)}），重建 → ${pluginDir}`);
    removeLink(linkPath);
    createDirLink(pluginDir, linkPath);
    changes.push(`node_modules：旧链接（→ ${describeTarget(info)}）重链到插件目录`);
  } else if (info.kind === 'dir' || info.kind === 'file') {
    const backup = uniqueSibling(path.join(nodeModulesDir, `${PKG_NAME}.bak-${stamp()}`));
    fs.renameSync(linkPath, backup);
    warn(`  ⚠️ node_modules/${PKG_NAME} 已有真实内容，已改名备份：${backup}`);
    log(`  · 已备份现有 node_modules/${PKG_NAME} → ${path.basename(backup)}`);
    createDirLink(pluginDir, linkPath);
    changes.push(`node_modules：现有${info.kind === 'dir' ? '目录' : '文件'}备份为 ${path.basename(backup)} 后，链接到插件目录`);
  } else {
    createDirLink(pluginDir, linkPath);
    changes.push(`node_modules：新建链接 node_modules/${PKG_NAME} → 插件目录`);
  }
  log(`  · 已建立 node_modules 链接：${linkPath} → ${pluginDir}`);
}

/** node_modules 位置被文件 / 坏链接占住时返回 true（目录或不存在都算可继续）。 */
function isNonDirectoryBlocking(p) {
  const st = statOrNull(p);
  if (st) return !st.isDirectory();
  return exists(p); // stat 失败但路径存在：多半是断链
}

function verifyInstall(profile, plan) {
  const linkedPkgPath = path.join(profile.dir, 'node_modules', PKG_NAME, 'package.json');
  let linked;
  try {
    linked = JSON.parse(fs.readFileSync(linkedPkgPath, 'utf8'));
  } catch (err) {
    throw new InstallError(
      `校验失败：通过 node_modules 链接读不到插件包：${linkedPkgPath}（${err.code || err.message}）`,
      '链接可能没有生效。请检查目录权限后重新运行安装器；如需排查，可先手动确认该路径能访问。',
    );
  }
  if (!linked || linked.name !== PKG_NAME) {
    throw new InstallError(
      `校验失败：通过 node_modules 链接读到的包名是 ${JSON.stringify(linked && linked.name)}，不是 ${PKG_NAME}。`,
      `请检查 ${path.join(profile.dir, 'node_modules', PKG_NAME)} 和插件目录里的 package.json 是否属于本插件。`,
    );
  }

  let reread;
  try {
    reread = JSON.parse(fs.readFileSync(profile.pkgPath, 'utf8'));
  } catch (err) {
    throw new InstallError(`校验失败：重新读取 profile/package.json 失败（${err.code || err.message}）`, '请检查该文件是否还在、是否仍是合法 JSON。');
  }
  if (!reread.dependencies || reread.dependencies[PKG_NAME] !== plan.depValue) {
    throw new InstallError(
      '校验失败：profile/package.json 的 dependencies 没有写入预期的 link 值。',
      `预期：${JSON.stringify(plan.depValue)}。请检查 ${profile.pkgPath} 后重新运行。`,
    );
  }
  if (!reread.dsh || !reread.dsh.profile || !Array.isArray(reread.dsh.profile.bundles) || !reread.dsh.profile.bundles.includes(PKG_NAME)) {
    throw new InstallError('校验失败：profile/package.json 的 dsh.profile.bundles 里没有 dsh-custom-learning。', `请检查 ${profile.pkgPath} 后重新运行。`);
  }

  const linkedReal = realpathOrNull(path.join(profile.dir, 'node_modules', PKG_NAME));
  log(`  · 校验通过：node_modules/${PKG_NAME} → ${linkedReal || '（路径存在）'}；包名 ${linked.name}${linked.version ? ` v${linked.version}` : ''}`);
  return linked;
}

// ───────────────────────── 主流程 ─────────────────────────

function run() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    printHelp();
    return 0;
  }

  const nodeMajor = Number(String(process.versions.node).split('.')[0]);
  if (!Number.isFinite(nodeMajor) || nodeMajor < MIN_NODE_MAJOR) {
    throw new InstallError(`需要 Node.js ${MIN_NODE_MAJOR} 或更新版本，当前是 ${process.versions.node}。`, '请升级 Node.js 后重试。');
  }

  const scriptPath = fileURLToPath(import.meta.url);
  const repoDir = realpathOrNull(path.resolve(path.dirname(scriptPath), '..'));
  if (!repoDir) throw new InstallError(`找不到本脚本所在的仓库目录：${path.dirname(scriptPath)}`, '请确认 scripts/install.mjs 没有被单独拷走。');
  const repoPkg = readRepoPackage(repoDir);

  const dshHomeRaw = (process.env.DSH_HOME || '').trim();
  const dshHome = dshHomeRaw ? path.resolve(expandHome(dshHomeRaw)) : path.join(os.homedir(), '.dsh');
  const pluginDir = path.join(dshHome, 'plugins', PKG_NAME);

  log(`🧭 ${PKG_NAME} 安装器（v${repoPkg.version || '?'}）`);
  if (opts.dryRun) log('🧪 演练模式（--dry-run）：只检查并列出将做的改动，不会写任何文件。');
  log('');

  log('[1/5] 检查本仓库');
  log(`  · 仓库：${repoDir}（${PKG_NAME}${repoPkg.version ? ` v${repoPkg.version}` : ''}）`);
  log(`  · DSH 主目录：${dshHome}${dshHomeRaw ? '（来自 DSH_HOME）' : ''}`);
  log(`  · 插件目录：${pluginDir}`);
  log('');

  log('[2/5] 查找 DSH profile 并检查配置');
  const profile = locateProfile(opts, dshHome);
  log(`  · 使用 profile：${profile.dir}（来源：${profile.source}）`);
  if (profile.others && profile.others.length > 0) {
    log(`  · 还发现其它候选 profile：${profile.others.join('、')}；要装到它们请用 --profile 指定。`);
  }
  // 先做结构检查 + 计算新配置：任何问题都在写盘前报错，避免留下半套改动。
  const plan = planProfileConfig(profile, pluginDir);
  log(`  · 当前配置：${plan.changed ? plan.descriptions.join('；') : 'dependencies 与 bundles 都已登记，无需修改'}`);
  log('');

  const changes = [];

  log('[3/5] 插件目录链接');
  ensurePluginLink(repoDir, pluginDir, opts, changes);
  log('');

  log('[4/5] 更新 profile 配置');
  ensureProfileConfig(profile, plan, opts, changes);
  log('');

  log('[5/5] profile 的 node_modules 链接');
  ensureNodeModulesLink(profile.dir, pluginDir, opts, changes);
  log('');

  log('校验');
  let linkedPkg = null;
  if (opts.dryRun) {
    log('  · 演练模式：未写入，跳过读回校验（去掉 --dry-run 再运行会真正校验链接可读）。');
  } else {
    linkedPkg = verifyInstall(profile, plan);
  }
  log('');

  log('──────────── 摘要 ────────────');
  log(`仓库：    ${repoDir}`);
  log(`插件目录：${pluginDir}`);
  log(`Profile： ${profile.dir}`);
  if (changes.length > 0) {
    log(`${opts.dryRun ? '将改动' : '改动'}（${changes.length} 项）：`);
    for (const c of changes) log(`  • ${c}`);
  } else {
    log('改动：无（已安装且配置正确）');
  }
  log('');

  if (opts.dryRun) {
    log('🧪 演练结束：以上改动均未写入。');
    log('去掉 --dry-run 再运行一次即可真正安装。');
    return 0;
  }

  log(changes.length > 0 ? '✅ 安装完成！' : '✅ 已是最新，无需改动。');
  log('');
  log('下一步：');
  log('  1. 完全退出并重新打开 DSH（只刷新页面不够；已安装过的话重启即可）。');
  log('  2. 打开右侧栏「+」→「定制化学习」；或点聊天框下方「🧭 定制化学习 · 点我打开」。');
  log('  3. 先选模式：🎓 定制化课程 / 💬 画像直答 / 🧠 整理知识地图，再告诉 AI 你想学什么。');
  if (linkedPkg && linkedPkg.version) log(`\n已接入 ${PKG_NAME}${linkedPkg.version ? ` v${linkedPkg.version}` : ''}。`);
  return 0;
}

function main() {
  try {
    process.exitCode = run();
  } catch (err) {
    if (err instanceof InstallError) {
      warn(`\n❌ 安装失败：${err.message}`);
      if (err.hint) warn(`   ${err.hint}`);
    } else {
      warn(`\n❌ 安装失败（未预期的错误）：${err && err.stack ? err.stack : err}`);
      warn('   本次安装可能没有完成；请把上面的错误信息反馈给维护者。');
    }
    process.exitCode = 1;
  }
}

main();
