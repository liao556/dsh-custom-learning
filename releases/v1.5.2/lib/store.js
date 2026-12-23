import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

import {
  AUTO_COMPACT_INTERVAL_MS,
  DEFAULT_SETTINGS,
  DEFAULT_THRESHOLDS,
  DRAFT_CATEGORIES,
  HABITS_ENTRY_MAX_CHARS,
  HABITS_MAX,
  PROFILE_CATEGORIES,
  charLen,
  countProfile,
  effectiveThresholds,
  emptyProfile,
  escapeCell,
  isOverThreshold,
  normalizeTerm,
  normalizeText,
  nowIso,
  pad2,
  parseProfileMarkdown,
  serializeProfileMarkdown,
  sha256Hex,
  sliceChars,
  todayStr,
  buildCompactionPlan,
} from './profile.js';
import {
  BUILTIN_FRAMEWORK_IDS,
  builtinFrameworkById,
  cloneFramework,
  normalizeFramework,
  slugFrameworkId,
  summarizeFramework,
} from './frameworks.js';

// Re-export the shared text/profile helpers so both host and tests can import
// them from the store module (CONTRACT §1 / §2).
export { normalizeText, normalizeTerm, parseProfileMarkdown, serializeProfileMarkdown };
export { DEFAULT_SETTINGS, DEFAULT_THRESHOLDS } from './profile.js';
// v1.5.0 CONTRACT §A2: re-export the learning-framework helpers + built-ins so
// the host, tests and verify can import everything from the store module.
export {
  FRAMEWORK_SUBJECT_KINDS,
  FRAMEWORK_LIMITS,
  BUILTIN_FRAMEWORKS,
  normalizeFramework,
  summarizeFramework,
  slugFrameworkId,
} from './frameworks.js';

// ---------------------------------------------------------------------------
// small file helpers
// ---------------------------------------------------------------------------

export function safeId(raw, fallbackPrefix = 'lesson') {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  if (cleaned) return cleaned;
  return `${fallbackPrefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function safeFileSlug(title) {
  const cleaned = String(title || '学习笔记')
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return cleaned || '学习笔记';
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function pathExists(filePath) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function dirExists(dirPath) {
  try {
    return (await fs.stat(dirPath)).isDirectory();
  } catch {
    return false;
  }
}

async function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function readTextIfExists(filePath) {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch {
    return null;
  }
}

async function writeTextAtomic(filePath, text) {
  await ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fs.writeFile(tmp, text, 'utf8');
  await fs.rename(tmp, filePath);
}

async function writeJsonFile(filePath, data) {
  await writeTextAtomic(filePath, JSON.stringify(data, null, 2));
}

// ---------------------------------------------------------------------------
// v1.2 constants / pure helpers
// ---------------------------------------------------------------------------

export const PROFILE_BUNDLE_KIND = 'custom-learning-profile-bundle';
export const LESSON_PACKAGE_KIND = 'custom-learning-lesson-package';

const EXPORT_DIR_MAX_CHARS = 260;
const MAX_IMPORT_CATEGORY = 2000;
const MAX_LESSON_PACKAGE_CHARS = 2_000_000;
const HISTORY_KEEP = 20;
const VERSION_RE = /^\d{8}-\d{6}-\d{3}$/;

// Stable JSON: object keys sorted recursively, arrays keep their order.
function stableJson(value) {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableJson(item)).join(',')}]`;
  const keys = Object.keys(value)
    .filter((key) => value[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableJson(value[key])}`).join(',')}}`;
}

const CONTENT_SIGNATURE_FIELDS = [
  'title',
  'projectType',
  'frameworkId',
  'depth',
  'pitch',
  'overview',
  'sections',
  'principlesTable',
  'decisions',
  'glossary',
  'parentLessonId',
  'branchAnchorQuote',
  'branchAnchorSection',
  'circledPromptSummary',
  'workbench',
];

/**
 * Signature of the "learned content" of a lesson. Notes / highlights /
 * termNotes / updatedAt are deliberately excluded so taking notes never
 * creates a version (CONTRACT §1.1).
 */
export function contentSignature(lesson) {
  const src = lesson && typeof lesson === 'object' && !Array.isArray(lesson) ? lesson : {};
  const picked = {};
  for (const field of CONTENT_SIGNATURE_FIELDS) {
    picked[field] = src[field] === undefined ? null : src[field];
  }
  return sha256Hex(stableJson(picked));
}

function versionStamp(d) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, '0')}`;
}

function dateFromVersionId(versionId) {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})-(\d{3})$/.exec(String(versionId || ''));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), Number(m[6]), Number(m[7]));
  return Number.isNaN(d.getTime()) ? null : d;
}

function normalizeExportDirValue(value) {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') return null;
  let text = value.trim();
  if (!text) return null;
  if (text.startsWith('~')) {
    const rest = text.slice(1).replace(/^[\\/]+/, '');
    text = rest ? path.join(os.homedir(), rest) : os.homedir();
  }
  if (text.length > EXPORT_DIR_MAX_CHARS) return null;
  if (!path.isAbsolute(text)) return null;
  return text;
}

// ---------------------------------------------------------------------------
// small data helpers
// ---------------------------------------------------------------------------

function strTrim(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  return '';
}

// v1.5.0 CONTRACT §A2 — lesson.frameworkId: a trimmed non-empty string of at
// most 40 code points; anything else (missing / non-string / too long) is null.
const FRAMEWORK_ID_MAX_CHARS = 40;

function normalizeLessonFrameworkId(value) {
  if (typeof value !== 'string') return null;
  const id = value.trim();
  if (!id || charLen(id) > FRAMEWORK_ID_MAX_CHARS) return null;
  return id;
}

// ---------------------------------------------------------------------------
// v1.3 review workbench: pure normalizer + merge helper (CONTRACT §1.1/§1.2)
// ---------------------------------------------------------------------------

const WORKBENCH_LIMITS = {
  title: 60,
  question: 120,
  id: 80,
  objects: 30,
  objectLabel: 60,
  objectDetail: 300,
  objectFiles: 5,
  fileLabel: 80,
  fileUri: 300,
  views: 6,
  viewTitle: 60,
  viewQuestion: 120,
  steps: 24,
  stepLabel: 60,
  stepDetail: 200,
  stepList: 6,
  stepListItem: 40,
  risk: 160,
  entities: 16,
  entityName: 60,
  entityStore: 40,
  ops: 8,
  opWhere: 80,
  opScope: 60,
  opScale: 60,
  edges: 60,
  edgeLabel: 40,
  rows: 20,
  requirement: 160,
  result: 240,
  process: 240,
  testIdea: 200,
};

const WORKBENCH_OBJECT_KINDS = new Set(['ui', 'api', 'service', 'function', 'file', 'table', 'store', 'external']);
const WORKBENCH_VIEW_KINDS = new Set(['flow', 'data', 'deps', 'review']);
const WORKBENCH_VIEW_DEFAULT_TITLES = { flow: '流程', data: '数据', deps: '依赖', review: '验收' };
const WORKBENCH_EDGE_KINDS = new Set(['calls', 'reads', 'writes', 'depends', 'affects']);
const WORKBENCH_OP_ACTS = new Set(['read', 'write', 'create', 'delete']);
const WORKBENCH_VERDICTS = new Set(['ok', 'risk', 'unverified']);
// v1.4.1 CONTRACT §A — `code` (default: built from real source/interfaces/tests)
// or `reference` (no real source: a mechanism reference from docs/videos/notes).
const WORKBENCH_BASIS = new Set(['code', 'reference']);

// Trims a stringish workbench field and truncates by code points, recording a
// Chinese warning whenever a cap actually bites. Non-stringish values -> ''.
function wbField(value, max, label, warnings) {
  let text = '';
  if (typeof value === 'string') text = value.trim();
  else if (typeof value === 'number' || typeof value === 'boolean') text = String(value).trim();
  else return '';
  if (charLen(text) > max) {
    warnings.push(`${label} 超过 ${max} 字，已截断`);
    return sliceChars(text, max);
  }
  return text;
}

// Id extraction for merge keys / references: same 80-char cap as normalize.
function wbIdOf(value, max = WORKBENCH_LIMITS.id) {
  return sliceChars(strTrim(value), max);
}

// First free auto id for the given prefix, starting at ordinal.
function wbAutoId(prefix, ordinal, used) {
  let i = Math.max(1, ordinal);
  let candidate = `${prefix}${i}`;
  while (used.has(candidate)) {
    i += 1;
    candidate = `${prefix}${i}`;
  }
  return candidate;
}

function wbStringList(raw, maxItems, maxChars, label, warnings) {
  const out = [];
  if (!Array.isArray(raw)) return out;
  for (const item of raw) {
    if (typeof item !== 'string' && typeof item !== 'number' && typeof item !== 'boolean') continue;
    const text = String(item).trim();
    if (!text) continue;
    if (out.length >= maxItems) {
      warnings.push(`${label} 超过 ${maxItems} 条，已截断`);
      break;
    }
    if (charLen(text) > maxChars) {
      warnings.push(`${label} 的条目超过 ${maxChars} 字，已截断`);
      out.push(sliceChars(text, maxChars));
    } else {
      out.push(text);
    }
  }
  return out;
}

// Validates an object reference against the (already cleaned) object table.
function wbRef(value, objectIds, label, warnings) {
  const id = wbIdOf(value);
  if (!id) return null;
  if (!objectIds.has(id)) {
    warnings.push(`${label}「${id}」不存在，已置空`);
    return null;
  }
  return id;
}

function normalizeWbSteps(raw, viewId, objectIds, warnings) {
  const steps = [];
  if (!Array.isArray(raw)) return steps;
  const ids = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      warnings.push(`视图「${viewId}」的 steps 中存在非对象条目，已跳过`);
      continue;
    }
    const label = wbField(item.label, WORKBENCH_LIMITS.stepLabel, `视图「${viewId}」的步骤 label`, warnings);
    if (!label) {
      warnings.push(`视图「${viewId}」存在 label 为空的步骤，已跳过`);
      continue;
    }
    if (steps.length >= WORKBENCH_LIMITS.steps) {
      warnings.push(`视图「${viewId}」的 steps 超过上限 ${WORKBENCH_LIMITS.steps} 个，已截断`);
      break;
    }
    let id = wbField(item.id, WORKBENCH_LIMITS.id, `视图「${viewId}」的步骤 id`, warnings);
    if (!id || ids.has(id)) {
      const auto = wbAutoId('s', steps.length + 1, ids);
      if (id) warnings.push(`视图「${viewId}」的步骤 id「${id}」重复，已自动改为「${auto}」`);
      id = auto;
    }
    ids.add(id);
    steps.push({
      id,
      label,
      detail: wbField(item.detail, WORKBENCH_LIMITS.stepDetail, `步骤「${id}」的 detail`, warnings),
      objectId: wbRef(item.objectId, objectIds, `步骤「${id}」的 objectId`, warnings),
      reads: wbStringList(item.reads, WORKBENCH_LIMITS.stepList, WORKBENCH_LIMITS.stepListItem, `步骤「${id}」的 reads`, warnings),
      writes: wbStringList(item.writes, WORKBENCH_LIMITS.stepList, WORKBENCH_LIMITS.stepListItem, `步骤「${id}」的 writes`, warnings),
      risk: wbField(item.risk, WORKBENCH_LIMITS.risk, `步骤「${id}」的 risk`, warnings),
    });
  }
  return steps;
}

function normalizeWbEntities(raw, viewId, objectIds, warnings) {
  const entities = [];
  if (!Array.isArray(raw)) return entities;
  const ids = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      warnings.push(`视图「${viewId}」的 entities 中存在非对象条目，已跳过`);
      continue;
    }
    const name = wbField(item.name, WORKBENCH_LIMITS.entityName, `视图「${viewId}」的实体 name`, warnings);
    if (!name) {
      warnings.push(`视图「${viewId}」存在 name 为空的数据实体，已跳过`);
      continue;
    }
    if (entities.length >= WORKBENCH_LIMITS.entities) {
      warnings.push(`视图「${viewId}」的 entities 超过上限 ${WORKBENCH_LIMITS.entities} 个，已截断`);
      break;
    }
    let id = wbField(item.id, WORKBENCH_LIMITS.id, `视图「${viewId}」的实体 id`, warnings);
    if (!id || ids.has(id)) {
      const auto = wbAutoId('e', entities.length + 1, ids);
      if (id) warnings.push(`视图「${viewId}」的实体 id「${id}」重复，已自动改为「${auto}」`);
      id = auto;
    }
    ids.add(id);
    const ops = [];
    if (Array.isArray(item.ops)) {
      for (const opRaw of item.ops) {
        if (!opRaw || typeof opRaw !== 'object' || Array.isArray(opRaw)) {
          warnings.push(`实体「${id}」存在非对象的 op，已跳过`);
          continue;
        }
        const act = wbField(opRaw.act, 16, `实体「${id}」的 op act`, warnings);
        if (!WORKBENCH_OP_ACTS.has(act)) {
          warnings.push(`实体「${id}」的 op act「${act || '空'}」非法（只支持 read/write/create/delete），已丢弃`);
          continue;
        }
        if (ops.length >= WORKBENCH_LIMITS.ops) {
          warnings.push(`实体「${id}」的 ops 超过上限 ${WORKBENCH_LIMITS.ops} 条，已截断`);
          break;
        }
        ops.push({
          act,
          where: wbField(opRaw.where, WORKBENCH_LIMITS.opWhere, `实体「${id}」的 op where`, warnings),
          scope: wbField(opRaw.scope, WORKBENCH_LIMITS.opScope, `实体「${id}」的 op scope`, warnings),
          scale: wbField(opRaw.scale, WORKBENCH_LIMITS.opScale, `实体「${id}」的 op scale`, warnings),
          risk: wbField(opRaw.risk, WORKBENCH_LIMITS.risk, `实体「${id}」的 op risk`, warnings),
        });
      }
    }
    entities.push({
      id,
      name,
      store: wbField(item.store, WORKBENCH_LIMITS.entityStore, `实体「${id}」的 store`, warnings),
      objectId: wbRef(item.objectId, objectIds, `实体「${id}」的 objectId`, warnings),
      ops,
    });
  }
  return entities;
}

function normalizeWbDeps(item, viewId, objectIds, warnings) {
  const nodes = [];
  const seenNodes = new Set();
  if (Array.isArray(item.nodes)) {
    for (const rawNode of item.nodes) {
      const id = wbIdOf(rawNode);
      if (!id) continue;
      if (!objectIds.has(id)) {
        warnings.push(`视图「${viewId}」的节点「${id}」不存在，已丢弃`);
        continue;
      }
      if (seenNodes.has(id)) continue;
      seenNodes.add(id);
      nodes.push(id);
    }
  }
  const edges = [];
  if (Array.isArray(item.edges)) {
    for (const rawEdge of item.edges) {
      if (!rawEdge || typeof rawEdge !== 'object' || Array.isArray(rawEdge)) {
        warnings.push(`视图「${viewId}」的 edges 中存在非对象条目，已跳过`);
        continue;
      }
      const from = wbIdOf(rawEdge.from);
      const to = wbIdOf(rawEdge.to);
      if (!from || !to) {
        warnings.push(`视图「${viewId}」存在缺少 from/to 的边，已丢弃`);
        continue;
      }
      if (!objectIds.has(from) || !objectIds.has(to)) {
        warnings.push(`视图「${viewId}」的边 ${from} → ${to} 引用了不存在的对象，已丢弃`);
        continue;
      }
      if (edges.length >= WORKBENCH_LIMITS.edges) {
        warnings.push(`视图「${viewId}」的 edges 超过上限 ${WORKBENCH_LIMITS.edges} 条，已截断`);
        break;
      }
      const kindRaw = wbField(rawEdge.kind, 16, `视图「${viewId}」的边 kind`, warnings);
      let kind = kindRaw;
      if (!WORKBENCH_EDGE_KINDS.has(kind)) {
        if (kindRaw) warnings.push(`视图「${viewId}」的边 ${from} → ${to} 的 kind「${kindRaw}」非法，已按 depends 处理`);
        kind = 'depends';
      }
      edges.push({
        from,
        to,
        kind,
        label: wbField(rawEdge.label, WORKBENCH_LIMITS.edgeLabel, `视图「${viewId}」的边 label`, warnings),
      });
    }
  }
  return { nodes, edges };
}

function normalizeWbRows(raw, viewId, objectIds, warnings) {
  const rows = [];
  if (!Array.isArray(raw)) return rows;
  const ids = new Set();
  for (const item of raw) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      warnings.push(`视图「${viewId}」的 rows 中存在非对象条目，已跳过`);
      continue;
    }
    const requirement = wbField(item.requirement, WORKBENCH_LIMITS.requirement, `视图「${viewId}」的验收行 requirement`, warnings);
    if (!requirement) {
      warnings.push(`视图「${viewId}」存在 requirement 为空的验收行，已跳过`);
      continue;
    }
    if (rows.length >= WORKBENCH_LIMITS.rows) {
      warnings.push(`视图「${viewId}」的 rows 超过上限 ${WORKBENCH_LIMITS.rows} 条，已截断`);
      break;
    }
    let id = wbField(item.id, WORKBENCH_LIMITS.id, `视图「${viewId}」的验收行 id`, warnings);
    if (!id || ids.has(id)) {
      const auto = wbAutoId('q', rows.length + 1, ids);
      if (id) warnings.push(`视图「${viewId}」的验收行 id「${id}」重复，已自动改为「${auto}」`);
      id = auto;
    }
    ids.add(id);
    let verdict = wbField(item.verdict, 16, `验收行「${id}」的 verdict`, warnings);
    if (!WORKBENCH_VERDICTS.has(verdict)) {
      warnings.push(`验收行「${id}」的 verdict「${verdict || '空'}」非法（只支持 ok/risk/unverified），已按 unverified 处理`);
      verdict = 'unverified';
    }
    rows.push({
      id,
      requirement,
      result: wbField(item.result, WORKBENCH_LIMITS.result, `验收行「${id}」的 result`, warnings),
      process: wbField(item.process, WORKBENCH_LIMITS.process, `验收行「${id}」的 process`, warnings),
      verdict,
      testIdea: wbField(item.testIdea, WORKBENCH_LIMITS.testIdea, `验收行「${id}」的 testIdea`, warnings),
      objectId: wbRef(item.objectId, objectIds, `验收行「${id}」的 objectId`, warnings),
    });
  }
  return rows;
}

// Explicit valid basis wins; anything else (missing / null / unknown) falls
// back to title/question keywords so legacy rows without basis are classified.
function validWorkbenchBasis(value) {
  return WORKBENCH_BASIS.has(value) ? value : null;
}

function inferWorkbenchBasis(title, question) {
  const haystack = [title, question].filter((v) => typeof v === 'string').join('\n');
  return haystack.includes('机制参考') || haystack.includes('非源码') ? 'reference' : 'code';
}

/**
 * v1.3 CONTRACT §1.1 — pure whitelist/cap/reference normalizer for a review
 * workbench. Never throws on bad shapes: over-limit or dangling input is
 * clipped/dropped and each such change pushes a Chinese warning.
 * Returns `{ ok, workbench, warnings }`; `ok` is false only for non-object raw.
 */
export function normalizeWorkbench(raw) {
  const warnings = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, workbench: null, warnings: ['工作台无效：必须是 JSON 对象'] };
  }

  let title = wbField(raw.title, WORKBENCH_LIMITS.title, '工作台 title', warnings);
  if (!title) {
    title = '评审工作台';
    warnings.push('工作台缺少 title，已使用「评审工作台」');
  }
  const question = wbField(raw.question, WORKBENCH_LIMITS.question, '工作台 question', warnings);
  // v1.4.1 CONTRACT §A: explicit 'code' | 'reference' wins; otherwise infer
  // from the raw title/question (legacy data has no basis field).
  const basis = validWorkbenchBasis(raw.basis) || inferWorkbenchBasis(raw.title, raw.question);

  const objects = [];
  const objectIds = new Set();
  if (raw.objects != null && !Array.isArray(raw.objects)) warnings.push('工作台 objects 不是数组，已忽略');
  for (const item of Array.isArray(raw.objects) ? raw.objects : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      warnings.push('工作台 objects 中存在非对象条目，已跳过');
      continue;
    }
    const id = wbField(item.id, WORKBENCH_LIMITS.id, '对象 id', warnings);
    if (!id) {
      warnings.push('对象缺少 id，已跳过');
      continue;
    }
    if (objectIds.has(id)) {
      warnings.push(`对象 id「${id}」重复，已跳过`);
      continue;
    }
    if (objects.length >= WORKBENCH_LIMITS.objects) {
      warnings.push(`工作台 objects 超过上限 ${WORKBENCH_LIMITS.objects} 个，已截断`);
      break;
    }
    objectIds.add(id);
    const kindRaw = wbField(item.kind, 24, `对象「${id}」的 kind`, warnings);
    let kind = kindRaw;
    if (!WORKBENCH_OBJECT_KINDS.has(kind)) {
      if (kindRaw) warnings.push(`对象「${id}」的 kind「${kindRaw}」未知，已按 other 处理`);
      kind = 'other';
    }
    const label = wbField(item.label, WORKBENCH_LIMITS.objectLabel, `对象「${id}」的 label`, warnings) || id;
    const detail = wbField(item.detail, WORKBENCH_LIMITS.objectDetail, `对象「${id}」的 detail`, warnings);
    const files = [];
    if (Array.isArray(item.files)) {
      for (const f of item.files) {
        if (!f || typeof f !== 'object' || Array.isArray(f)) continue;
        const uri = wbField(f.uri, WORKBENCH_LIMITS.fileUri, `对象「${id}」的文件 uri`, warnings);
        if (!uri) continue;
        if (files.length >= WORKBENCH_LIMITS.objectFiles) {
          warnings.push(`对象「${id}」的 files 超过上限 ${WORKBENCH_LIMITS.objectFiles} 个，已截断`);
          break;
        }
        const fileLabel = wbField(f.label, WORKBENCH_LIMITS.fileLabel, `对象「${id}」的文件 label`, warnings) || uri;
        files.push({ label: fileLabel, uri });
      }
    }
    objects.push({ id, label, kind, detail, files });
  }

  const views = [];
  const viewIds = new Set();
  if (raw.views != null && !Array.isArray(raw.views)) warnings.push('工作台 views 不是数组，已忽略');
  for (const item of Array.isArray(raw.views) ? raw.views : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      warnings.push('工作台 views 中存在非对象条目，已跳过');
      continue;
    }
    const kindRaw = wbField(item.kind, 24, '视图 kind', warnings);
    if (!WORKBENCH_VIEW_KINDS.has(kindRaw)) {
      warnings.push(`视图 kind「${kindRaw || '空'}」非法（只支持 flow/data/deps/review），已丢弃`);
      continue;
    }
    const kind = kindRaw;
    if (views.length >= WORKBENCH_LIMITS.views) {
      warnings.push(`工作台 views 超过上限 ${WORKBENCH_LIMITS.views} 个，已截断`);
      break;
    }
    let id = wbField(item.id, WORKBENCH_LIMITS.id, '视图 id', warnings);
    if (!id || viewIds.has(id)) {
      const auto = wbAutoId('v-', views.length + 1, viewIds);
      if (id) warnings.push(`视图 id「${id}」重复，已自动改为「${auto}」`);
      id = auto;
    }
    viewIds.add(id);
    const viewTitle =
      wbField(item.title, WORKBENCH_LIMITS.viewTitle, `视图「${id}」的 title`, warnings) || WORKBENCH_VIEW_DEFAULT_TITLES[kind];
    const view = {
      id,
      kind,
      title: viewTitle,
      question: wbField(item.question, WORKBENCH_LIMITS.viewQuestion, `视图「${id}」的 question`, warnings),
    };
    // Only the fields that belong to this view kind survive (CONTRACT §1.1).
    if (kind === 'flow') {
      view.steps = normalizeWbSteps(item.steps, id, objectIds, warnings);
    } else if (kind === 'data') {
      view.entities = normalizeWbEntities(item.entities, id, objectIds, warnings);
    } else if (kind === 'deps') {
      const deps = normalizeWbDeps(item, id, objectIds, warnings);
      view.nodes = deps.nodes;
      view.edges = deps.edges;
    } else {
      view.rows = normalizeWbRows(item.rows, id, objectIds, warnings);
    }
    views.push(view);
  }

  let focus = wbField(raw.focus, WORKBENCH_LIMITS.id, '工作台 focus', warnings);
  if (!focus) {
    focus = objects.length ? objects[0].id : null;
  } else if (!objectIds.has(focus)) {
    warnings.push(`工作台 focus「${focus}」不存在，已置空`);
    focus = null;
  }

  return { ok: true, workbench: { version: 1, title, question, basis, focus, objects, views }, warnings };
}

// v1.3 CONTRACT §1.2 — merge an incoming workbench into the existing one by
// object/view id (override in place, append new ids). title / question / focus
// only override when the incoming value is non-empty. The merged raw shape is
// then passed through normalizeWorkbench so caps + references are validated
// against the combined object table.
function mergeWorkbenchInput(existing, input) {
  const old = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
  const inp = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const mergeList = (oldList, newList) => {
    const out = [];
    const pos = new Map();
    for (const item of Array.isArray(oldList) ? oldList : []) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const id = wbIdOf(item.id);
      if (!id) {
        out.push(item);
        continue;
      }
      if (pos.has(id)) continue;
      pos.set(id, out.length);
      out.push(item);
    }
    for (const item of Array.isArray(newList) ? newList : []) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        out.push(item);
        continue;
      }
      const id = wbIdOf(item.id);
      if (!id) {
        out.push(item);
        continue;
      }
      if (pos.has(id)) out[pos.get(id)] = item;
      else {
        pos.set(id, out.length);
        out.push(item);
      }
    }
    return out;
  };
  const pick = (field) => (strTrim(inp[field]) ? inp[field] : old[field]);
  // v1.4.1 CONTRACT §A: an explicit valid incoming basis overrides; otherwise a
  // valid old basis is carried over so a later merge that omits basis can never
  // reset an old 'reference' to 'code' through title/question inference. When
  // neither side has a valid basis, leave it undefined and let normalize infer
  // from the merged title/question.
  const basis = validWorkbenchBasis(inp.basis) || validWorkbenchBasis(old.basis) || undefined;
  return {
    version: 1,
    title: pick('title'),
    question: pick('question'),
    basis,
    focus: pick('focus'),
    objects: mergeList(old.objects, inp.objects),
    views: mergeList(old.views, inp.views),
  };
}

function countRestates(restateFeedbacks) {
  if (!restateFeedbacks || typeof restateFeedbacks !== 'object') return 0;
  return Object.values(restateFeedbacks).reduce((sum, arr) => sum + (Array.isArray(arr) ? arr.length : 0), 0);
}

function summarizeLesson(lesson) {
  return {
    lessonId: lesson.lessonId,
    parentLessonId: lesson.parentLessonId || null,
    branchAnchorQuote: lesson.branchAnchorQuote || '',
    branchAnchorSection: lesson.branchAnchorSection || '',
    title: lesson.title || '未命名课程',
    projectType: lesson.projectType || '',
    frameworkId: normalizeLessonFrameworkId(lesson.frameworkId),
    depth: lesson.depth || 'L2',
    highlightCount: Array.isArray(lesson.highlights) ? lesson.highlights.length : 0,
    quickNoteCount: Array.isArray(lesson.quickNotes) ? lesson.quickNotes.length : 0,
    restateCount: countRestates(lesson.restateFeedbacks),
    termNoteCount: Array.isArray(lesson.termNotes) ? lesson.termNotes.length : 0,
    hasWorkbench: !!(lesson.workbench && Array.isArray(lesson.workbench.views) && lesson.workbench.views.length > 0),
    workbenchViewCount: lesson.workbench && Array.isArray(lesson.workbench.views) ? lesson.workbench.views.length : 0,
    updatedAt: lesson.updatedAt || nowIso(),
    createdAt: lesson.createdAt || nowIso(),
  };
}

// v1.5.1 CONTRACT §A2 — usage signals aggregated from index summaries only.
// Never reads lesson bodies. Missing / empty / non-array index → all zeros.
function normalizeUsageDepth(depth) {
  const m = /^L([1-4])/i.exec(String(depth == null ? '' : depth).trim());
  return m ? `L${m[1]}` : 'L2';
}

function usageCount(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function summarizeUsageStats(lessonsIndex) {
  const stats = {
    lessons: 0,
    depths: { L1: 0, L2: 0, L3: 0, L4: 0 },
    branches: 0,
    restates: 0,
    quickNotes: 0,
    termNotes: 0,
    highlights: 0,
    workbenches: 0,
  };
  const rows = Array.isArray(lessonsIndex) ? lessonsIndex : [];
  stats.lessons = rows.length;
  for (const row of rows) {
    if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
    stats.depths[normalizeUsageDepth(row.depth)] += 1;
    if (row.parentLessonId) stats.branches += 1;
    stats.restates += usageCount(row.restateCount);
    stats.quickNotes += usageCount(row.quickNoteCount);
    stats.termNotes += usageCount(row.termNoteCount);
    stats.highlights += usageCount(row.highlightCount);
    if (row.hasWorkbench === true || usageCount(row.workbenchViewCount) > 0) stats.workbenches += 1;
  }
  return stats;
}

/**
 * Cleans a category list for drafts (`defaults:false`, missing fields -> '')
 * or for writes (`defaults:true`, fills the same defaults the old add* paths used).
 * Empty-key entries are dropped so the markdown tables stay valid.
 *
 * v1.2: drafts may carry optional confidence/evidence/basis on the four object
 * categories; they are preserved only with `keepDraftMeta:true` (draft save),
 * and stripped everywhere a real profile is written (applyProfileDraft etc).
 */
function cleanEntryList(category, list, { defaults = false, today = todayStr(), keepDraftMeta = false, maxChars = 0 } = {}) {
  if (!Array.isArray(list)) return [];
  const cap = (text) => (maxChars > 0 ? sliceChars(text, maxChars) : text);
  const draftMeta = (raw) => {
    if (!keepDraftMeta) return null;
    const meta = {};
    if (raw.confidence === 'low' || raw.confidence === 'medium' || raw.confidence === 'high') {
      meta.confidence = raw.confidence;
    }
    if (typeof raw.evidence === 'string' && raw.evidence.trim()) {
      meta.evidence = sliceChars(raw.evidence.trim(), 200);
    }
    if (raw.basis === 'self' || raw.basis === 'pasted' || raw.basis === 'ai') {
      meta.basis = raw.basis;
    }
    return Object.keys(meta).length ? meta : null;
  };
  const out = [];
  const seenHabits = new Set();
  for (const raw of list) {
    if (category === 'weaknesses' || category === 'habits') {
      if (typeof raw !== 'string') continue;
      let text = raw.trim();
      if (!text) continue;
      if (category === 'habits') {
        // v1.5.1 CONTRACT §A1: ≤40 chars, dedupe, at most 20 kept.
        text = sliceChars(text, HABITS_ENTRY_MAX_CHARS);
        const key = normalizeTerm(text);
        if (!key || seenHabits.has(key)) continue;
        seenHabits.add(key);
      } else {
        text = cap(text);
      }
      out.push(text);
      continue;
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const meta = draftMeta(raw);
    const push = (entry) => out.push(meta ? { ...entry, ...meta } : entry);
    if (category === 'skills') {
      const domain = strTrim(raw.domain);
      if (!domain) continue;
      const level = strTrim(raw.level);
      push({ domain: cap(domain), level: cap(level || (defaults ? '了解' : '')), notes: cap(strTrim(raw.notes)) });
    } else if (category === 'projects') {
      const name = strTrim(raw.name);
      if (!name) continue;
      push({ name: cap(name), detail: cap(strTrim(raw.detail)) });
    } else if (category === 'sources') {
      const title = strTrim(raw.title);
      if (!title) continue;
      push({
        date: cap(strTrim(raw.date)) || (defaults ? today : ''),
        type: cap(strTrim(raw.type)) || (defaults ? '资料' : ''),
        title: cap(title),
        takeaways: cap(strTrim(raw.takeaways)),
      });
    } else if (category === 'mastered') {
      const concept = strTrim(raw.concept);
      if (!concept) continue;
      push({
        date: cap(strTrim(raw.date)) || (defaults ? today : ''),
        domain: cap(strTrim(raw.domain)) || (defaults ? '通用' : ''),
        concept: cap(concept),
        intuition: cap(strTrim(raw.intuition)),
      });
    }
  }
  if (category === 'habits' && out.length > HABITS_MAX) return out.slice(0, HABITS_MAX);
  return out;
}

function normalizeDraftInput(args = {}) {
  const draft = { id: safeId('', 'draft'), createdAt: nowIso() };
  if (typeof args.summary === 'string') draft.summary = args.summary.trim();
  for (const cat of DRAFT_CATEGORIES) {
    if (Array.isArray(args[cat])) draft[cat] = cleanEntryList(cat, args[cat], { defaults: false, keepDraftMeta: true });
  }
  return draft;
}

// ---------------------------------------------------------------------------
// lesson markdown export (v1 format + v1.3 workbench section)
// ---------------------------------------------------------------------------

const WORKBENCH_OP_LABELS = { read: '读', write: '写', create: '增', delete: '删' };
const WORKBENCH_VERDICT_LABELS = { ok: '✅ ok', risk: '⚠️ risk', unverified: '❓ unverified' };

// v1.3 CONTRACT §1.3 — plain-text `## 工作台` section: title/question, shared
// objects, then each view by kind; review rows become a markdown table.
function formatWorkbenchMarkdown(workbench) {
  const { workbench: wb } = normalizeWorkbench(workbench);
  if (!wb) return [];
  const lines = ['---', '', '## 工作台', ''];
  if (wb.basis === 'reference') {
    lines.push('> ⚠️ 机制参考（非源码还原）：没有真实源码/接口/测试，以下内容仅按已有资料整理，量级与接口可能待确认。', '');
  }
  lines.push(`**${wb.title}**`, '');
  if (wb.question) lines.push(`> ${wb.question}`, '');
  const objById = new Map(wb.objects.map((o) => [o.id, o]));

  if (wb.objects.length) {
    lines.push('**业务对象**', '');
    for (const o of wb.objects) {
      lines.push(`- [${o.kind}] ${o.label}${o.detail ? `：${o.detail}` : ''}`);
      for (const f of o.files) lines.push(`  - 文件：[${f.label}](${f.uri})`);
    }
    lines.push('');
  }

  for (const v of wb.views) {
    lines.push(`### ${v.title}${v.question ? `（${v.question}）` : ''}`, '');
    if (v.kind === 'flow') {
      if (!v.steps.length) lines.push('（暂无步骤）');
      v.steps.forEach((s, i) => {
        const obj = s.objectId ? objById.get(s.objectId) : null;
        let line = `${i + 1}. **${s.label}**`;
        if (s.detail) line += `：${s.detail}`;
        if (obj) line += `（对象：${obj.label}）`;
        lines.push(line);
        if (s.reads.length) lines.push(`   - 读：${s.reads.join('、')}`);
        if (s.writes.length) lines.push(`   - 写：${s.writes.join('、')}`);
        if (s.risk) lines.push(`   - ⚠️ 风险：${s.risk}`);
      });
    } else if (v.kind === 'data') {
      if (!v.entities.length) lines.push('（暂无数据实体）');
      for (const e of v.entities) {
        const obj = e.objectId ? objById.get(e.objectId) : null;
        let line = `- **${e.name}**`;
        if (e.store) line += `（存储：${e.store}）`;
        if (obj) line += `（对象：${obj.label}）`;
        lines.push(line);
        for (const op of e.ops) {
          const meta = [];
          if (op.where) meta.push(`where：${op.where}`);
          if (op.scope) meta.push(`scope：${op.scope}`);
          if (op.scale) meta.push(`scale：${op.scale}`);
          if (op.risk) meta.push(`⚠️ 风险：${op.risk}`);
          lines.push(`  - ${WORKBENCH_OP_LABELS[op.act] || op.act}${meta.length ? `（${meta.join('；')}）` : ''}`);
        }
      }
    } else if (v.kind === 'deps') {
      if (v.nodes.length) {
        lines.push(`涉及对象：${v.nodes.map((id) => objById.get(id)?.label || id).join('、')}`, '');
      }
      if (!v.edges.length) lines.push('（暂无依赖边）');
      for (const e of v.edges) {
        const from = objById.get(e.from)?.label || e.from;
        const to = objById.get(e.to)?.label || e.to;
        lines.push(`- ${from} → ${to}（${e.kind}${e.label ? `：${e.label}` : ''}）`);
      }
    } else if (v.kind === 'review') {
      if (!v.rows.length) {
        lines.push('（暂无验收行）');
      } else {
        lines.push('| 需求 | 结果 | 过程 | 判定 | 建议测试 |', '| :--- | :--- | :--- | :--- | :--- |');
        for (const r of v.rows) {
          lines.push(
            `| ${escapeCell(r.requirement)} | ${escapeCell(r.result)} | ${escapeCell(r.process)} | ${WORKBENCH_VERDICT_LABELS[r.verdict] || r.verdict} | ${escapeCell(r.testIdea)} |`
          );
        }
      }
    }
    lines.push('');
  }
  return lines;
}

export function formatLessonAsMarkdown(lesson) {
  const lines = [];
  lines.push(`# 《${lesson.title || '未命名课程'}》定制化学习笔记`);
  lines.push('');
  lines.push(`- **导出日期**：${todayStr()}`);
  if (lesson.projectType) lines.push(`- **项目类型**：${lesson.projectType}`);
  lines.push(`- **本次深度**：${lesson.depth || 'L2'}`);
  if (lesson.branchAnchorQuote) lines.push(`- **分支来源**：从「${lesson.branchAnchorQuote}」展开`);
  else if (lesson.circledPromptSummary) lines.push(`- **定点精讲范围**：${lesson.circledPromptSummary}`);
  lines.push('');

  if (lesson.pitch) {
    lines.push('---', '', '## 零、30 秒看懂：它能帮你干什么（客户视角）', '');
    if (lesson.pitch.painPoint) lines.push(`- **以前有多烦**：${lesson.pitch.painPoint}`);
    if (lesson.pitch.whatItDoes) lines.push(`- **一句话说清**：${lesson.pitch.whatItDoes}`);
    if (Array.isArray(lesson.pitch.highlights) && lesson.pitch.highlights.length) {
      lines.push('');
      lesson.pitch.highlights.forEach((h) => {
        lines.push(`- ${h.icon ? `${h.icon} ` : ''}**${h.title}**：${h.desc}`);
      });
    }
    lines.push('');
  }

  if (lesson.overview) {
    lines.push('---', '', '## 一、抓大放小：全景与分步图解', '');
    if (lesson.overview.oneLiner) lines.push(`**一句话总结**：${lesson.overview.oneLiner}`, '');
    const vs = Array.isArray(lesson.overview.visualSteps) ? lesson.overview.visualSteps : [];
    if (vs.length) {
      lines.push('**分步图解**：');
      vs.forEach((s, i) => lines.push(`${i + 1}. **${s.nodeLabel}**${s.nodeDetail ? `（${s.nodeDetail}）` : ''}：${s.caption}`));
      lines.push('');
    }
    if (Array.isArray(lesson.overview.storySteps) && lesson.overview.storySteps.length) {
      lines.push('**主线步骤**：');
      lesson.overview.storySteps.forEach((s, i) => lines.push(`${i + 1}. ${s}`));
      lines.push('');
    }
    if (Array.isArray(lesson.overview.firstPrinciples) && lesson.overview.firstPrinciples.length) {
      lines.push(`**核心底层逻辑**：${lesson.overview.firstPrinciples.join(' · ')}`, '');
    }
  }

  if (Array.isArray(lesson.sections) && lesson.sections.length) {
    lines.push('---', '', '## 二、核心模块原理拆解', '');
    lesson.sections.forEach((sec, idx) => {
      lines.push(`### ${idx + 1}. ${sec.title}${sec.badge ? `（${sec.badge}）` : ''}`, '');
      if (sec.content) lines.push(sec.content, '');
      if (Array.isArray(sec.visualSteps) && sec.visualSteps.length) {
        lines.push('**分步拆解**：');
        sec.visualSteps.forEach((s, i) => lines.push(`${i + 1}. **${s.nodeLabel}**：${s.caption}`));
        lines.push('');
      }
      if (Array.isArray(sec.keyPoints) && sec.keyPoints.length) {
        sec.keyPoints.forEach((kp) => lines.push(`- ${kp}`));
        lines.push('');
      }
      if (Array.isArray(sec.fileLinks) && sec.fileLinks.length) {
        lines.push(`- **相关文件**：${sec.fileLinks.map((f) => `[${f.label}](${f.uri})`).join(' · ')}`, '');
      }
    });
  }

  if (Array.isArray(lesson.principlesTable) && lesson.principlesTable.length) {
    lines.push('---', '', '## 三、底层逻辑落地对照表', '', '| 底层逻辑 | 在本项目哪儿用到了 |', '| :--- | :--- |');
    for (const r of lesson.principlesTable) lines.push(`| ${escapeCell(r.principle)} | ${escapeCell(r.application)} |`);
    lines.push('');
  }

  if (Array.isArray(lesson.decisions) && lesson.decisions.length) {
    lines.push('---', '', '## 四、AI 关键决策揭秘', '', '| 决策点 | 选了什么 | 备选方案 | 权衡理由 |', '| :--- | :--- | :--- | :--- |');
    for (const d of lesson.decisions) {
      lines.push(`| ${escapeCell(d.title)} | ${escapeCell(d.chosen)} | ${escapeCell(d.alternative)} | ${escapeCell(d.tradeOff)} |`);
    }
    lines.push('');
  }

  if (Array.isArray(lesson.glossary) && lesson.glossary.length) {
    lines.push('---', '', '## 五、前置知识补给箱', '');
    for (const g of lesson.glossary) {
      lines.push(`- **${g.term}**`);
      lines.push(`  - *直觉*：${g.intuition}`);
      lines.push(`  - *为何需要*：${g.whyNeeded}`);
      lines.push(`  - *在哪儿用了*：${g.whereUsed}`);
    }
    lines.push('');
  }

  if (Array.isArray(lesson.quickNotes) && lesson.quickNotes.length) {
    lines.push('---', '', '## 六、⚡ 一句话秒懂批注', '');
    lesson.quickNotes.forEach((q, i) => {
      lines.push(`${i + 1}. **[${q.sectionTitle || '正文'}]** 「${q.quote}」 → ${q.answer}`);
    });
    lines.push('');
  }

  if (Array.isArray(lesson.highlights) && lesson.highlights.length) {
    lines.push('---', '', '## 七、🟡 荧光笔圈选 / 疑惑清单', '');
    lesson.highlights.forEach((h, i) => {
      lines.push(`${i + 1}. **[${h.sectionTitle || '正文'}]** 「${h.quote}」${h.note ? `（备注：${h.note}）` : ''}`);
    });
    lines.push('');
  }

  const restateEntries = Object.entries(lesson.restateFeedbacks || {});
  if (restateEntries.length) {
    lines.push('---', '', '## 八、🗣️ 费曼复述检验记录', '');
    for (const [, arr] of restateEntries) {
      if (!Array.isArray(arr) || !arr.length) continue;
      const latest = arr[arr.length - 1];
      const verdictText = latest.verdict === 'mastered' ? '已真懂' : latest.verdict === 'partial' ? '基本抓住，补齐一块' : '建议再梳理';
      lines.push(`- **[${latest.sectionTitle || '模块'}]** 判定：${verdictText}`);
      lines.push(`  - *我的复述*：${latest.userRestatement}`);
      if (latest.whatIsRight?.length) lines.push(`  - *说对了*：${latest.whatIsRight.join('；')}`);
      if (latest.whatIsMissing?.length) lines.push(`  - *待补齐*：${latest.whatIsMissing.join('；')}`);
    }
    lines.push('');
  }

  if (lesson.workbench && typeof lesson.workbench === 'object' && !Array.isArray(lesson.workbench)) {
    lines.push(...formatWorkbenchMarkdown(lesson.workbench));
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// budget validation (warnings only — never trims content)
// ---------------------------------------------------------------------------

function budgetWarnings(lesson, budgetRaw, warnings) {
  let budget = 'standard';
  if (budgetRaw === 'lean' || budgetRaw === 'standard' || budgetRaw === 'deep') {
    budget = budgetRaw;
  } else if (budgetRaw != null && budgetRaw !== '') {
    warnings.push(`未知内容预算「${String(budgetRaw)}」，已按 standard 检查`);
  }

  const sections = Array.isArray(lesson.sections) ? lesson.sections.length : 0;
  const storySteps = Array.isArray(lesson.overview?.storySteps) ? lesson.overview.storySteps.length : 0;
  const principles = Array.isArray(lesson.principlesTable) ? lesson.principlesTable.length : 0;
  const decisions = Array.isArray(lesson.decisions) ? lesson.decisions.length : 0;
  const glossary = Array.isArray(lesson.glossary) ? lesson.glossary.length : 0;

  if (budget === 'lean') {
    if (sections > 4) warnings.push(`lean 预算：sections 共 ${sections} 块，超过上限 4 块`);
    if (storySteps > 2) warnings.push(`lean 预算：overview.storySteps 共 ${storySteps} 条，超过上限 2 条`);
    if (principles > 0) warnings.push(`lean 预算：principlesTable 应为空（当前 ${principles} 条）`);
    if (decisions > 0) warnings.push(`lean 预算：decisions 应为空（当前 ${decisions} 条）`);
    if (glossary > 0) warnings.push(`lean 预算：glossary 应为空（当前 ${glossary} 条）`);
  } else if (budget === 'standard') {
    if (sections > 6) warnings.push(`standard 预算：sections 共 ${sections} 块，超过上限 6 块`);
    if (storySteps > 3) warnings.push(`standard 预算：overview.storySteps 共 ${storySteps} 条，超过上限 3 条`);
    if (principles > 0 && decisions > 0) warnings.push('standard 预算：principlesTable 与 decisions 不能同时非空');
    if (glossary > 5) warnings.push(`standard 预算：glossary 共 ${glossary} 条，超过上限 5 条`);
  } else {
    if (sections > 10) warnings.push(`deep 预算：sections 共 ${sections} 块，超过上限 10 块`);
    if (glossary > 10) warnings.push(`deep 预算：glossary 共 ${glossary} 条，超过上限 10 条`);
  }
}

// ---------------------------------------------------------------------------
// term notes helpers
// ---------------------------------------------------------------------------

const TERM_LIMITS = { term: 40, answer: 200, context: 160 };
const MAX_TERM_NOTES = 500;
const MAX_TERM_DEPTH = 3;

function normalizeTermNoteRecord(note) {
  const copy = { ...note };
  if (typeof copy.term === 'string' && !copy.norm) copy.norm = normalizeTerm(copy.term);
  if (!Number.isFinite(copy.hits)) copy.hits = 1;
  if (copy.parentId === undefined || copy.parentId === '') copy.parentId = null;
  if (!Number.isFinite(copy.depth)) copy.depth = 0;
  return copy;
}

function normalizeLessonRecord(lesson) {
  if (!lesson || typeof lesson !== 'object' || Array.isArray(lesson)) return null;
  if (!Array.isArray(lesson.highlights)) lesson.highlights = [];
  if (!Array.isArray(lesson.quickNotes)) lesson.quickNotes = [];
  if (!lesson.restateFeedbacks || typeof lesson.restateFeedbacks !== 'object' || Array.isArray(lesson.restateFeedbacks)) {
    lesson.restateFeedbacks = {};
  }
  if (!Array.isArray(lesson.termNotes)) lesson.termNotes = [];
  lesson.termNotes = lesson.termNotes.filter((n) => n && typeof n === 'object' && !Array.isArray(n)).map(normalizeTermNoteRecord);
  // v1 files have no schemaVersion; in memory they read as the current schema.
  if (lesson.schemaVersion == null) lesson.schemaVersion = 2;
  // v1.5.0: legacy lessons without frameworkId read back as null.
  lesson.frameworkId = normalizeLessonFrameworkId(lesson.frameworkId);
  return lesson;
}

// ---------------------------------------------------------------------------
// profile bundle pure helpers (CONTRACT §1.3)
// ---------------------------------------------------------------------------

function validateProfileBundle(bundle) {
  if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle)) throw new Error('画像包无效：必须是 JSON 对象');
  if (bundle.kind !== PROFILE_BUNDLE_KIND) throw new Error(`画像包无效：kind 必须为 ${PROFILE_BUNDLE_KIND}`);
  if (bundle.version !== 1) throw new Error('画像包无效：version 必须为 1');
  if (!bundle.profile || typeof bundle.profile !== 'object' || Array.isArray(bundle.profile)) {
    throw new Error('画像包无效：缺少 profile 对象');
  }
}

function profileImportKey(category, entry) {
  if (category === 'skills') return normalizeTerm(entry && entry.domain);
  if (category === 'projects') return normalizeTerm(entry && entry.name);
  if (category === 'sources') return `${normalizeTerm(entry && entry.type)}|${normalizeTerm(entry && entry.title)}`;
  if (category === 'mastered') return normalizeTerm(entry && entry.concept);
  if (category === 'habits') return normalizeTerm(entry);
  return normalizeText(entry);
}

// Validates + cleans a bundle into per-category lists. Missing / non-array
// categories become [], invalid items are dropped, and each category is capped
// at 2000 entries (CONTRACT §1.3).
function cleanProfileImportBundle(bundle, today = todayStr()) {
  validateProfileBundle(bundle);
  const categories = {};
  for (const category of PROFILE_CATEGORIES) {
    const raw = bundle.profile[category];
    if (raw == null || !Array.isArray(raw)) {
      categories[category] = [];
      continue;
    }
    if (raw.length > MAX_IMPORT_CATEGORY) {
      throw new Error(`画像分类「${category}」超过每类 ${MAX_IMPORT_CATEGORY} 条上限（当前 ${raw.length} 条）`);
    }
    if (category === 'history') {
      const lines = [];
      for (const line of raw) {
        if (typeof line !== 'string') continue;
        const text = sliceChars(line.trim(), 4000);
        if (text) lines.push(text);
      }
      categories[category] = lines;
    } else {
      categories[category] = cleanEntryList(category, raw, { defaults: true, today, maxChars: 4000 });
    }
    if (categories[category].length > MAX_IMPORT_CATEGORY) {
      throw new Error(`画像分类「${category}」超过每类 ${MAX_IMPORT_CATEGORY} 条上限`);
    }
  }
  const src = bundle.profile;
  const defaultDepth =
    typeof src.defaultDepth === 'string' && src.defaultDepth.trim() ? sliceChars(src.defaultDepth.trim(), 120) : null;
  const defaultStepMode = src.defaultStepMode === 'step' || src.defaultStepMode === 'expand' ? src.defaultStepMode : null;
  return { categories, defaultDepth, defaultStepMode };
}

function summarizeProfileImport(categories, currentProfile) {
  const summary = {};
  let totalAdd = 0;
  let totalSkip = 0;
  for (const category of PROFILE_CATEGORIES) {
    const seen = new Set();
    for (const entry of Array.isArray(currentProfile[category]) ? currentProfile[category] : []) {
      const key = profileImportKey(category, entry);
      if (key) seen.add(key);
    }
    // habits are capped at 20 in the profile: only count what would really be
    // added by a merge (existing unique entries + room left).
    const room = category === 'habits' ? Math.max(0, HABITS_MAX - seen.size) : Infinity;
    let add = 0;
    let skip = 0;
    for (const entry of categories[category]) {
      const key = profileImportKey(category, entry);
      if (!key || seen.has(key) || add >= room) {
        skip += 1;
        continue;
      }
      seen.add(key);
      add += 1;
    }
    summary[category] = { add, skip };
    totalAdd += add;
    totalSkip += skip;
  }
  summary.totalAdd = totalAdd;
  summary.totalSkip = totalSkip;
  return summary;
}

// ---------------------------------------------------------------------------
// lesson package pure helpers (CONTRACT §1.4)
// ---------------------------------------------------------------------------

const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function trimSlice(value, max) {
  if (typeof value === 'string') return sliceChars(value.trim(), max);
  if (typeof value === 'number' || typeof value === 'boolean') return sliceChars(String(value), max);
  return '';
}

// Conditional whitelist copy: only recognised fields that are present with a
// stringish value survive, each truncated to its cap.
function pickSanitizedStrings(raw, spec) {
  const out = {};
  for (const [key, max] of Object.entries(spec)) {
    if (!Object.prototype.hasOwnProperty.call(raw, key)) continue;
    const value = raw[key];
    if (typeof value === 'string') out[key] = sliceChars(value.trim(), max);
    else if (typeof value === 'number' || typeof value === 'boolean') out[key] = sliceChars(String(value), max);
  }
  return out;
}

function sanitizeStringList(raw, maxItems, maxChars) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= maxItems) break;
    if (typeof item !== 'string') continue;
    const text = item.trim();
    if (text) out.push(sliceChars(text, maxChars));
  }
  return out;
}

function sanitizeVisualSteps(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= 60) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const step = pickSanitizedStrings(item, { id: 80, nodeLabel: 200, nodeDetail: 1000, connectorLabel: 200, caption: 2000 });
    if (typeof item.highlight === 'boolean') step.highlight = item.highlight;
    if (Object.keys(step).length) out.push(step);
  }
  return out;
}

function sanitizeFileLinks(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= 30) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const link = pickSanitizedStrings(item, { label: 200, uri: 1000 });
    if (!link.uri) continue;
    out.push(link);
  }
  return out;
}

function sanitizePitch(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = pickSanitizedStrings(raw, { painPoint: 2000, whatItDoes: 2000, ctaLabel: 100 });
  if (Array.isArray(raw.highlights)) {
    const highlights = [];
    for (const item of raw.highlights) {
      if (highlights.length >= 12) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const h = pickSanitizedStrings(item, { icon: 16, title: 120, desc: 1000 });
      if (Object.keys(h).length) highlights.push(h);
    }
    out.highlights = highlights;
  }
  return out;
}

function sanitizeOverview(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out = pickSanitizedStrings(raw, { oneLiner: 4000 });
  if (Array.isArray(raw.visualSteps)) out.visualSteps = sanitizeVisualSteps(raw.visualSteps);
  if (Array.isArray(raw.storySteps)) out.storySteps = sanitizeStringList(raw.storySteps, 50, 2000);
  if (Array.isArray(raw.firstPrinciples)) out.firstPrinciples = sanitizeStringList(raw.firstPrinciples, 50, 2000);
  return out;
}

function sanitizeSections(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= 60) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const idRaw = typeof item.id === 'string' ? item.id.trim() : typeof item.id === 'number' ? String(item.id) : '';
    const titleRaw = typeof item.title === 'string' ? item.title.trim() : '';
    if (!idRaw || !titleRaw) continue;
    const sec = { id: sliceChars(idRaw, 120), title: sliceChars(titleRaw, 200) };
    Object.assign(sec, pickSanitizedStrings(item, { badge: 80, content: 30000, analogy: 4000, summary: 600 }));
    if (Array.isArray(item.visualSteps)) sec.visualSteps = sanitizeVisualSteps(item.visualSteps);
    if (Array.isArray(item.keyPoints)) sec.keyPoints = sanitizeStringList(item.keyPoints, 50, 2000);
    if (Array.isArray(item.fileLinks)) sec.fileLinks = sanitizeFileLinks(item.fileLinks);
    out.push(sec);
  }
  return out;
}

function sanitizeEntryList(raw, maxItems, requiredKey, spec) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= maxItems) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const entry = pickSanitizedStrings(item, spec);
    if (requiredKey && !entry[requiredKey]) continue;
    out.push(entry);
  }
  return out;
}

function sanitizeHighlights(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= 2000) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const quote = trimSlice(item.quote, 2000);
    if (!quote) continue;
    const h = pickSanitizedStrings(item, { id: 80, sectionId: 120, sectionTitle: 200, note: 2000, createdAt: 64 });
    h.quote = quote;
    if (!h.id) h.id = safeId('', 'hl');
    out.push(h);
  }
  return out;
}

function sanitizeQuickNotes(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= 2000) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const q = pickSanitizedStrings(item, { id: 80, sectionId: 120, sectionTitle: 200, quote: 1000, answer: 4000, createdAt: 64 });
    if (!Object.keys(q).length) continue;
    if (!q.id) q.id = safeId('', 'qn');
    out.push(q);
  }
  return out;
}

function sanitizeTermNotes(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= 1000) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const term = trimSlice(item.term, TERM_LIMITS.term);
    if (!term) continue;
    const note = {
      id: trimSlice(item.id, 80) || safeId('', 'tm'),
      term,
      norm: normalizeTerm(term),
      answer: trimSlice(item.answer, TERM_LIMITS.answer),
      context: trimSlice(item.context, TERM_LIMITS.context),
      sectionId: trimSlice(item.sectionId, 120),
      parentId: trimSlice(item.parentId, 80) || null,
      depth: Number.isFinite(item.depth) ? Math.max(0, Math.min(MAX_TERM_DEPTH, Math.trunc(item.depth))) : 0,
      source: trimSlice(item.source, 32) || 'ai',
      hits: Number.isFinite(item.hits) ? Math.max(1, Math.trunc(item.hits)) : 1,
      createdAt: trimSlice(item.createdAt, 64),
      updatedAt: trimSlice(item.updatedAt, 64),
    };
    out.push(note);
  }
  return out;
}

function sanitizeModelNodes(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const item of raw) {
    if (out.length >= 50) break;
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const node = pickSanitizedStrings(item, { label: 300, detail: 1000, status: 24 });
    if (!node.label) continue;
    out.push(node);
  }
  return out;
}

function sanitizeSuggestedConcept(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const c = pickSanitizedStrings(raw, { domain: 120, concept: 200, intuition: 1000 });
  return c.concept ? c : null;
}

function sanitizeRestateEntry(raw) {
  const e = pickSanitizedStrings(raw, {
    id: 80,
    sectionId: 120,
    sectionTitle: 200,
    userRestatement: 6000,
    verdict: 32,
    createdAt: 64,
  });
  if (!e.id) e.id = safeId('', 'rs');
  if (!e.verdict) e.verdict = 'partial';
  if (Array.isArray(raw.whatIsRight)) e.whatIsRight = sanitizeStringList(raw.whatIsRight, 50, 1000);
  if (Array.isArray(raw.whatIsMissing)) e.whatIsMissing = sanitizeStringList(raw.whatIsMissing, 50, 1000);
  if (Array.isArray(raw.userModelNodes)) e.userModelNodes = sanitizeModelNodes(raw.userModelNodes);
  if (Array.isArray(raw.completeModelNodes)) e.completeModelNodes = sanitizeModelNodes(raw.completeModelNodes);
  if (raw.suggestedConcept !== undefined) e.suggestedConcept = sanitizeSuggestedConcept(raw.suggestedConcept);
  return e;
}

function sanitizeRestateFeedbacks(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  let count = 0;
  for (const key of Object.keys(raw)) {
    if (count >= 100) break;
    if (UNSAFE_KEYS.has(key)) continue;
    const sectionKey = sliceChars(String(key).trim(), 120);
    if (!sectionKey) continue;
    const list = raw[key];
    if (!Array.isArray(list)) continue;
    const entries = [];
    for (const item of list) {
      if (entries.length >= 200) break;
      if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
      const entry = sanitizeRestateEntry(item);
      if (!entry.sectionId) entry.sectionId = sectionKey;
      entries.push(entry);
    }
    Object.defineProperty(out, sectionKey, { value: entries, enumerable: true, writable: true, configurable: true });
    count += 1;
  }
  return out;
}

/**
 * Whitelist-cleans a lesson coming from a package. Only the known fields are
 * ever copied (no object spread of the raw input), arrays are capped and every
 * string is truncated (CONTRACT §1.4). Exported for tests.
 */
export function sanitizeImportedLesson(raw) {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const cleanId = (value) =>
    strTrim(value)
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 64);
  const lessonId = cleanId(src.lessonId);
  let parentLessonId = cleanId(src.parentLessonId) || null;
  if (parentLessonId === lessonId) parentLessonId = null;
  const schemaRaw = Number.isInteger(src.schemaVersion) ? src.schemaVersion : 2;
  // v1.3 CONTRACT §1.3: a workbench is kept only when it normalizes cleanly;
  // anything else (missing / non-object) becomes null.
  const workbenchResult = normalizeWorkbench(src.workbench);
  return {
    lessonId,
    parentLessonId,
    branchAnchorQuote: trimSlice(src.branchAnchorQuote, 400),
    branchAnchorSection: trimSlice(src.branchAnchorSection, 160),
    title: trimSlice(src.title, 200),
    projectType: trimSlice(src.projectType, 120),
    frameworkId: normalizeLessonFrameworkId(src.frameworkId),
    depth: trimSlice(src.depth, 32),
    circledPromptSummary: trimSlice(src.circledPromptSummary, 1200),
    pitch: sanitizePitch(src.pitch),
    overview: sanitizeOverview(src.overview),
    sections: sanitizeSections(src.sections),
    principlesTable: sanitizeEntryList(src.principlesTable, 60, 'principle', { principle: 2000, application: 2000 }),
    decisions: sanitizeEntryList(src.decisions, 60, 'title', { title: 500, chosen: 2000, alternative: 2000, tradeOff: 2000 }),
    glossary: sanitizeEntryList(src.glossary, 60, 'term', { term: 200, intuition: 2000, whyNeeded: 2000, whereUsed: 2000 }),
    highlights: sanitizeHighlights(src.highlights),
    quickNotes: sanitizeQuickNotes(src.quickNotes),
    restateFeedbacks: sanitizeRestateFeedbacks(src.restateFeedbacks),
    termNotes: sanitizeTermNotes(src.termNotes),
    workbench: workbenchResult.ok ? workbenchResult.workbench : null,
    createdAt: trimSlice(src.createdAt, 64),
    updatedAt: trimSlice(src.updatedAt, 64),
    schemaVersion: schemaRaw === 1 ? 1 : 2,
  };
}

// Validates a package envelope + size + kind/version/lesson and returns the
// cleaned lesson. Throws with a human-readable message on any problem.
function validateLessonPackage(pkg) {
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error('课程包无效：必须是 JSON 对象');
  let json = '';
  try {
    json = JSON.stringify(pkg);
  } catch {
    throw new Error('课程包无效：无法序列化');
  }
  if (json.length > MAX_LESSON_PACKAGE_CHARS) {
    throw new Error(`课程包过大：超过 ${MAX_LESSON_PACKAGE_CHARS} 字符上限`);
  }
  if (pkg.kind !== LESSON_PACKAGE_KIND) throw new Error(`课程包无效：kind 必须为 ${LESSON_PACKAGE_KIND}`);
  if (pkg.version !== 1) throw new Error('课程包无效：version 必须为 1');
  if (!pkg.lesson || typeof pkg.lesson !== 'object' || Array.isArray(pkg.lesson)) throw new Error('课程包无效：缺少 lesson 对象');
  return sanitizeImportedLesson(pkg.lesson);
}

function findFreeImportId(baseId, ids) {
  const suffix = '-import-';
  const prefixBase = baseId.slice(0, Math.max(1, 64 - suffix.length - 8));
  const seed = Date.now();
  for (let i = 0; i < 1000; i += 1) {
    const candidate = `${prefixBase}${suffix}${(seed + i).toString(36)}`;
    if (!ids.has(candidate)) return candidate;
  }
  for (let i = 0; i < 100; i += 1) {
    const candidate = `${prefixBase}${suffix}${Math.random().toString(36).slice(2, 10)}`;
    if (!ids.has(candidate)) return candidate;
  }
  throw new Error('无法生成可用的课程 id');
}

// Packages always carry a lessonId; if a hand-made one omits it, derive a
// stable fallback so preview's suggestedId and apply's target id agree.
function fallbackPackageLessonId(clean) {
  const basis = `${clean.title || 'lesson'}|${clean.createdAt || ''}|${clean.updatedAt || ''}`;
  return `lesson-${sha256Hex(basis).slice(0, 10)}`;
}

function summarizeLessonPackage(clean, ids) {
  const baseId = clean.lessonId || fallbackPackageLessonId(clean);
  const collision = ids.has(baseId);
  const suggestedId = collision ? findFreeImportId(baseId, ids) : baseId;
  return {
    title: clean.title || '未命名课程',
    depth: clean.depth || 'L2',
    sections: clean.sections.length,
    termNotes: clean.termNotes.length,
    quickNotes: clean.quickNotes.length,
    highlights: clean.highlights.length,
    lessonId: baseId,
    collision,
    suggestedId,
  };
}

// ---------------------------------------------------------------------------
// store factory
// ---------------------------------------------------------------------------

export function createStore(options = {}) {
  const customHome = process.env.CUSTOM_LEARNING_HOME || path.join(os.homedir(), '.gemini', 'custom-learning');
  const dataDir = path.resolve(options.dataDir || path.join(os.homedir(), '.dsh', 'custom-learning-data'));
  const lessonsDir = path.join(dataDir, 'lessons');
  const frameworksDir = path.join(dataDir, 'frameworks');
  const indexPath = path.join(dataDir, 'index.json');
  const profilePath = path.resolve(options.profilePath || path.join(customHome, 'learner-profile.md'));
  const notesDir = path.resolve(options.notesDir || path.join(customHome, 'notes'));
  const settingsPath = path.join(dataDir, 'settings.json');
  const archivePath = path.join(dataDir, 'profile', 'archive.md');
  const snapshotsDir = path.join(dataDir, 'profile', 'snapshots');
  const draftPath = path.join(dataDir, 'profile-draft.json');
  const trashDir = path.join(lessonsDir, '.trash');
  const historyDir = path.join(lessonsDir, '.history');

  const lessonPath = (lessonId) => path.join(lessonsDir, `${safeId(lessonId)}.json`);
  const historyLessonDir = (lessonId) => path.join(historyDir, safeId(lessonId));

  // --- v1.5.2 file-link allow-list cache ------------------------------------
  // listFileLinkUris() feeds the /file/read allow-list; it is cached by the
  // index file plus each lesson file's mtimeMs:size so external edits are
  // picked up, and every store write drops it immediately (see
  // writeIndexUnlocked). `gen` keeps a slow, in-flight scan from re-filling the
  // cache with a list computed against an index that has since moved on.
  let fileLinkCache = { indexKey: null, lessonKeys: null, value: null, gen: 0 };

  function invalidateFileLinkCache() {
    fileLinkCache = { indexKey: null, lessonKeys: null, value: null, gen: fileLinkCache.gen + 1 };
  }

  // --- per-file in-process serial queues -----------------------------------
  // Every read or read-modify-write of a file is queued on that file's path.
  // Multi-file operations reserve all needed queues in sorted path order, so
  // they never deadlock and concurrent saves cannot lose each other's updates.
  const fileQueues = new Map();

  function queueFor(key) {
    let q = fileQueues.get(key);
    if (!q) {
      q = { tail: Promise.resolve() };
      fileQueues.set(key, q);
    }
    return q;
  }

  async function withLocks(keys, fn) {
    const rawKeys = (keys || []).filter(Boolean);
    // Single-key fast path (the common case for reads): one gate promise and
    // no sorting / Promise.all round-trips.
    if (rawKeys.length === 1) {
      const key = path.resolve(rawKeys[0]);
      const q = queueFor(key);
      const prev = q.tail;
      let release;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      q.tail = gate;
      if (prev) await prev;
      try {
        return await fn();
      } finally {
        release();
        if (q.tail === gate) fileQueues.delete(key);
      }
    }
    const uniqueKeys = [...new Set(rawKeys.map((k) => path.resolve(k)))].sort();
    const queues = uniqueKeys.map(queueFor);
    const prevTails = queues.map((q) => q.tail);
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    const myTails = queues.map((q, i) => {
      const next = prevTails[i].then(() => gate);
      q.tail = next;
      return next;
    });
    await Promise.all(prevTails);
    try {
      return await fn();
    } finally {
      release();
      queues.forEach((q, i) => {
        if (q.tail === myTails[i]) fileQueues.delete(uniqueKeys[i]);
      });
    }
  }

  // --- unlocked readers (only call while holding the matching queue) -------

  async function readIndexUnlocked() {
    const list = await readJsonFile(indexPath, []);
    if (!Array.isArray(list)) return [];
    // v1.5.0: legacy index rows without frameworkId read back as frameworkId:null
    // (matches summarizeLesson), so /state never exposes an undefined field.
    return list.map((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
      return { ...row, frameworkId: normalizeLessonFrameworkId(row.frameworkId) };
    });
  }

  async function upsertIndexUnlocked(lesson) {
    const list = await readIndexUnlocked();
    const next = [summarizeLesson(lesson), ...list.filter((item) => item && item.lessonId !== lesson.lessonId)];
    next.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    await writeIndexUnlocked(next);
    return next;
  }

  // Every index rewrite goes through here: the file-link allow-list cache is
  // dropped before and after the write so no scan can keep a list read from the
  // old index once the new one is on disk.
  async function writeIndexUnlocked(list) {
    invalidateFileLinkCache();
    await writeJsonFile(indexPath, list);
    invalidateFileLinkCache();
  }

  async function readLessonUnlocked(lessonId) {
    if (!lessonId) return null;
    const raw = await readJsonFile(lessonPath(lessonId), null);
    return normalizeLessonRecord(raw);
  }

  async function writeLessonUnlocked(lesson) {
    await ensureDir(lessonsDir);
    await writeJsonFile(lessonPath(lesson.lessonId), lesson);
  }

  // --- lesson version history (CONTRACT §1.1) ------------------------------

  async function pruneHistoryUnlocked(dir, keep = HISTORY_KEEP) {
    let names = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      return;
    }
    const versions = names
      .filter((name) => name.endsWith('.json') && VERSION_RE.test(name.slice(0, -5)))
      .sort((a, b) => b.localeCompare(a));
    for (const name of versions.slice(keep)) {
      await fs.rm(path.join(dir, name), { force: true });
    }
  }

  // Writes a full snapshot of `lesson` (notes included) under a fresh local
  // timestamp version id, then trims the directory to the newest 20 versions.
  async function archiveLessonUnlocked(lesson, forcedLessonId) {
    const dir = historyLessonDir(forcedLessonId || lesson.lessonId);
    await ensureDir(dir);
    let d = new Date();
    let versionId = '';
    for (let i = 0; i < 2000; i += 1) {
      const candidate = versionStamp(d);
      if (!(await pathExists(path.join(dir, `${candidate}.json`)))) {
        versionId = candidate;
        break;
      }
      d = new Date(d.getTime() + 1);
    }
    if (!versionId) throw new Error('无法生成新的版本号，请稍后重试');
    await writeJsonFile(path.join(dir, `${versionId}.json`), lesson);
    await pruneHistoryUnlocked(dir, HISTORY_KEEP);
    return versionId;
  }

  async function listLessonVersionsUnlocked(lessonId) {
    if (!lessonId) return [];
    const dir = historyLessonDir(lessonId);
    let names = [];
    try {
      names = await fs.readdir(dir);
    } catch {
      return [];
    }
    const out = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const versionId = name.slice(0, -5);
      if (!VERSION_RE.test(versionId)) continue;
      const filePath = path.join(dir, name);
      let raw;
      let st;
      try {
        [raw, st] = await Promise.all([fs.readFile(filePath, 'utf8'), fs.stat(filePath)]);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      let snapshot;
      try {
        snapshot = JSON.parse(raw);
      } catch {
        continue;
      }
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) continue;
      const when = dateFromVersionId(versionId);
      out.push({
        versionId,
        savedAt: (when || st.mtime).toISOString(),
        depth: typeof snapshot.depth === 'string' ? snapshot.depth : '',
        title: typeof snapshot.title === 'string' ? snapshot.title : '',
        sectionCount: Array.isArray(snapshot.sections) ? snapshot.sections.length : 0,
        bytes: st.size,
      });
    }
    out.sort((a, b) => b.versionId.localeCompare(a.versionId));
    return out;
  }

  async function listLessonVersions(lessonId) {
    if (!lessonId) return [];
    return withLocks([historyDir], () => listLessonVersionsUnlocked(lessonId));
  }

  async function restoreLessonVersion(lessonId, versionId) {
    if (!lessonId || typeof lessonId !== 'string' || !lessonId.trim()) throw new Error('缺少 lessonId');
    if (typeof versionId !== 'string' || !VERSION_RE.test(versionId)) {
      throw new Error(`无效的版本号：${String(versionId)}（应为 YYYYMMDD-HHmmss-SSS）`);
    }
    const targetId = safeId(lessonId);
    const srcPath = path.join(historyLessonDir(targetId), `${versionId}.json`);
    return withLocks([lessonPath(targetId), indexPath, historyDir], async () => {
      let raw;
      try {
        raw = JSON.parse(await fs.readFile(srcPath, 'utf8'));
      } catch {
        throw new Error(`版本不存在：${versionId}`);
      }
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`版本文件已损坏：${versionId}`);

      const current = await readLessonUnlocked(targetId);
      let archivedCurrentAs = null;
      if (current && contentSignature(current) !== contentSignature(raw)) {
        archivedCurrentAs = await archiveLessonUnlocked(current, targetId);
      }

      const now = nowIso();
      const restored = normalizeLessonRecord(raw);
      restored.lessonId = targetId;
      restored.parentLessonId = raw.parentLessonId || null;
      restored.branchAnchorQuote = raw.branchAnchorQuote ?? '';
      restored.branchAnchorSection = raw.branchAnchorSection ?? '';
      restored.title = raw.title || '定制化学习课程';
      restored.projectType = raw.projectType ?? '';
      restored.frameworkId = normalizeLessonFrameworkId(raw.frameworkId);
      restored.depth = raw.depth || 'L2';
      restored.circledPromptSummary = raw.circledPromptSummary ?? '';
      restored.pitch = raw.pitch ?? null;
      restored.overview = raw.overview ?? null;
      restored.sections = Array.isArray(raw.sections) ? raw.sections : [];
      restored.principlesTable = Array.isArray(raw.principlesTable) ? raw.principlesTable : [];
      restored.decisions = Array.isArray(raw.decisions) ? raw.decisions : [];
      restored.glossary = Array.isArray(raw.glossary) ? raw.glossary : [];
      restored.highlights = Array.isArray(restored.highlights) ? restored.highlights : [];
      restored.quickNotes = Array.isArray(restored.quickNotes) ? restored.quickNotes : [];
      restored.termNotes = Array.isArray(restored.termNotes) ? restored.termNotes : [];
      restored.createdAt = raw.createdAt || restored.createdAt || now;
      restored.updatedAt = now;
      restored.schemaVersion = 2;

      await writeLessonUnlocked(restored);
      await upsertIndexUnlocked(restored);
      const versions = await listLessonVersionsUnlocked(targetId);
      return { ok: true, lesson: restored, archivedCurrentAs, versions };
    });
  }

  async function readProfileRawInfoUnlocked() {
    try {
      const raw = await fs.readFile(profilePath, 'utf8');
      return { exists: true, raw };
    } catch {
      return { exists: false, raw: '' };
    }
  }

  async function readProfileUnlocked() {
    const info = await readProfileRawInfoUnlocked();
    return parseProfileMarkdown(info.exists ? info.raw : serializeProfileMarkdown(emptyProfile()));
  }

  async function readProfileRawUnlocked() {
    const info = await readProfileRawInfoUnlocked();
    return info.exists ? info.raw : serializeProfileMarkdown(emptyProfile());
  }

  async function writeProfileTextUnlocked(text) {
    await writeTextAtomic(profilePath, text);
  }

  async function writeProfileUnlocked(profile) {
    await writeProfileTextUnlocked(serializeProfileMarkdown(profile));
  }

  // --- metadata caches ------------------------------------------------------
  // settings / profile-draft / snapshots list / parsed archive are read-only
  // metadata on the buildState hot path. They are cached in memory and keyed by
  // the file (or directory) mtimeMs+size, so an external edit is picked up on
  // the next read; the store's own write points invalidate the matching entry
  // immediately as well. The profile itself is never cached — it may be edited
  // outside the store at any time.
  const metaCache = {
    settings: { key: null, value: null },
    draft: { key: null, value: null },
    archive: { key: null, value: null },
    snapshots: { key: null, value: null },
  };

  async function fileStatKey(filePath) {
    try {
      const st = await fs.stat(filePath);
      return `${st.mtimeMs}:${st.size}`;
    } catch {
      return 'missing';
    }
  }

  function invalidateSettingsCache() {
    metaCache.settings = { key: null, value: null };
  }

  function invalidateDraftCache() {
    metaCache.draft = { key: null, value: null };
  }

  function invalidateArchiveCache() {
    metaCache.archive = { key: null, value: null };
  }

  function invalidateSnapshotsCache() {
    metaCache.snapshots = { key: null, value: null };
  }

  function cloneSettingsValue(settings) {
    return { ...settings, compactThresholds: { ...settings.compactThresholds } };
  }

  function cloneJsonValue(value) {
    if (value === null || value === undefined || typeof value !== 'object') return value;
    try {
      return structuredClone(value);
    } catch {
      return value;
    }
  }

  async function writeArchiveUnlocked(profile) {
    await writeTextAtomic(archivePath, serializeProfileMarkdown(profile));
    invalidateArchiveCache();
  }

  async function readArchiveProfileUnlocked() {
    const raw = await readTextIfExists(archivePath);
    return parseProfileMarkdown(raw || '');
  }

  async function archiveFromCacheUnlocked(key) {
    if (key === 'missing') {
      metaCache.archive = { key, value: null };
      return emptyProfile();
    }
    if (metaCache.archive.key === key && metaCache.archive.value) return metaCache.archive.value;
    let value = emptyProfile();
    try {
      value = await readArchiveProfileUnlocked();
    } catch {
      value = emptyProfile();
    }
    metaCache.archive = { key, value };
    return value;
  }

  async function readArchiveCachedUnlocked() {
    return archiveFromCacheUnlocked(await fileStatKey(archivePath));
  }

  // --- settings -------------------------------------------------------------

  function freshSettings() {
    return {
      schemaVersion: 1,
      autoCompact: DEFAULT_SETTINGS.autoCompact,
      compactThresholds: { ...DEFAULT_THRESHOLDS },
      profileAutoCompactAt: null,
      exportDir: null,
    };
  }

  async function readSettingsUnlocked() {
    const raw = await readJsonFile(settingsPath, null);
    const out = freshSettings();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw)) {
        if (!(k in out)) out[k] = v;
      }
      if (typeof raw.autoCompact === 'boolean') out.autoCompact = raw.autoCompact;
      if (Number.isInteger(raw.schemaVersion)) out.schemaVersion = raw.schemaVersion;
      if (raw.compactThresholds && typeof raw.compactThresholds === 'object' && !Array.isArray(raw.compactThresholds)) {
        for (const key of Object.keys(DEFAULT_THRESHOLDS)) {
          const v = raw.compactThresholds[key];
          if (Number.isInteger(v) && v > 0) out.compactThresholds[key] = v;
        }
      }
      if (typeof raw.profileAutoCompactAt === 'string' && raw.profileAutoCompactAt.trim()) {
        out.profileAutoCompactAt = raw.profileAutoCompactAt.trim();
      }
      out.exportDir = normalizeExportDirValue(raw.exportDir);
    }
    return out;
  }

  async function settingsFromCacheUnlocked(key) {
    if (metaCache.settings.key === key && metaCache.settings.value) return cloneSettingsValue(metaCache.settings.value);
    const value = key === 'missing' ? freshSettings() : await readSettingsUnlocked();
    metaCache.settings = { key, value };
    return cloneSettingsValue(value);
  }

  async function readSettingsCachedUnlocked() {
    return settingsFromCacheUnlocked(await fileStatKey(settingsPath));
  }

  async function writeSettingsUnlocked(settings) {
    await writeJsonFile(settingsPath, settings);
    invalidateSettingsCache();
  }

  // --- snapshots ------------------------------------------------------------

  const SNAPSHOT_RE = /^learner-profile-\d{8}-\d{6}-\d{3}\.md$/;

  function snapshotStamp(d) {
    return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}${pad2(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, '0')}`;
  }

  async function listSnapshotNamesUnlocked() {
    try {
      const names = await fs.readdir(snapshotsDir);
      return names.filter((n) => SNAPSHOT_RE.test(n)).sort().reverse();
    } catch {
      return [];
    }
  }

  async function pruneSnapshotsUnlocked(keep = 10) {
    const names = await listSnapshotNamesUnlocked();
    for (const name of names.slice(keep)) {
      await fs.rm(path.join(snapshotsDir, name), { force: true });
    }
    invalidateSnapshotsCache();
  }

  async function createSnapshotUnlocked(rawText) {
    await ensureDir(snapshotsDir);
    let d = new Date();
    let name = '';
    for (let i = 0; i < 1000; i += 1) {
      name = `learner-profile-${snapshotStamp(d)}.md`;
      if (!(await pathExists(path.join(snapshotsDir, name)))) break;
      d = new Date(d.getTime() + 1);
    }
    await writeTextAtomic(path.join(snapshotsDir, name), rawText);
    await pruneSnapshotsUnlocked(10);
    return name;
  }

  // Snapshot files are never rewritten in place, so membership is validated by
  // readdir whenever the directory exists (Windows/NTFS may lag directory mtime
  // updates on delete) while already-known entries reuse their cached stats.
  // `dirKey` is the stat key already taken by buildState; 'missing' skips the
  // readdir for the common no-snapshots-yet case.
  async function snapshotsFromCacheUnlocked(dirKey) {
    if (dirKey === 'missing') {
      metaCache.snapshots = { key: 'missing', value: [] };
      return [];
    }
    let snapshotNames;
    try {
      const names = await fs.readdir(snapshotsDir);
      snapshotNames = names.filter((n) => SNAPSHOT_RE.test(n)).sort().reverse();
    } catch {
      metaCache.snapshots = { key: 'missing', value: [] };
      return [];
    }
    const cached = Array.isArray(metaCache.snapshots.value) ? metaCache.snapshots.value : null;
    if (cached && cached.length === snapshotNames.length && cached.every((item, i) => item.name === snapshotNames[i])) {
      return cached.map((item) => ({ ...item }));
    }
    const byName = new Map((cached || []).map((item) => [item.name, item]));
    const out = [];
    for (const name of snapshotNames) {
      const known = byName.get(name);
      if (known) {
        out.push(known);
        continue;
      }
      try {
        const st = await fs.stat(path.join(snapshotsDir, name));
        if (!st.isFile()) continue;
        out.push({ name, createdAt: st.mtime.toISOString(), bytes: st.size });
      } catch {
        // removed concurrently; skip
      }
    }
    metaCache.snapshots = { key: 'dir', value: out };
    return out.map((item) => ({ ...item }));
  }

  async function listSnapshotsCachedUnlocked() {
    return snapshotsFromCacheUnlocked(await fileStatKey(snapshotsDir));
  }

  // --- profile stats / compaction plan -------------------------------------

  async function getProfileStatsUnlocked(settingsArg) {
    const settings = settingsArg || (await readSettingsCachedUnlocked());
    const info = await readProfileRawInfoUnlocked();
    const profile = parseProfileMarkdown(info.exists ? info.raw : serializeProfileMarkdown(emptyProfile()));
    const archive = await readArchiveCachedUnlocked();
    const bytes = info.exists ? Buffer.byteLength(info.raw, 'utf8') : 0;
    const counts = countProfile(profile);
    return {
      counts,
      bytes,
      archiveCounts: countProfile(archive),
      lastCompactAt: settings.profileAutoCompactAt || null,
      overThreshold: isOverThreshold(counts, bytes, settings.compactThresholds),
    };
  }

  async function planCompactionUnlocked(settings) {
    const info = await readProfileRawInfoUnlocked();
    const baseRaw = info.exists ? info.raw : serializeProfileMarkdown(emptyProfile());
    const hash = sha256Hex(baseRaw);
    const profile = parseProfileMarkdown(baseRaw);
    const archiveProfile = await readArchiveCachedUnlocked();
    const beforeBytes = info.exists ? Buffer.byteLength(info.raw, 'utf8') : 0;
    const plan = buildCompactionPlan({ profile, archiveProfile, settings, beforeBytes });
    return { info, baseRaw, hash, plan };
  }

  // --- index / lesson public reads ------------------------------------------

  async function readIndex() {
    return withLocks([indexPath], readIndexUnlocked);
  }

  async function readLesson(lessonId) {
    if (!lessonId) return null;
    return withLocks([lessonPath(lessonId)], () => readLessonUnlocked(lessonId));
  }

  // v1.5.2 CONTRACT §A — every file URI registered by the lessons' sections and
  // workbenches. /file/read uses this as its allow-list, so a broken/unreadable
  // lesson is skipped instead of failing the whole scan. Returns the trimmed
  // raw URIs (never resolved) in index/section order with duplicates removed.
  // Cached; the cache is valid only while the index and every lesson file it
  // referenced keep their mtimeMs:size (cheap stats, no body re-reads).
  async function listFileLinkUris() {
    const indexKey = await fileStatKey(indexPath);
    const cached = fileLinkCache;
    if (indexKey === cached.indexKey && Array.isArray(cached.lessonKeys) && Array.isArray(cached.value)) {
      let fresh = true;
      for (const entry of cached.lessonKeys) {
        if ((await fileStatKey(lessonPath(entry.id))) !== entry.key) {
          fresh = false;
          break;
        }
      }
      if (fresh) return [...cached.value];
    }

    const gen = fileLinkCache.gen;
    const rows = await withLocks([indexPath], readIndexUnlocked);
    const lessonKeys = [];
    const seen = new Set();
    const uris = [];
    const add = (raw) => {
      if (typeof raw !== 'string') return;
      const uri = raw.trim();
      if (!uri || seen.has(uri)) return;
      seen.add(uri);
      uris.push(uri);
    };

    for (const row of Array.isArray(rows) ? rows : []) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) continue;
      const lessonId = row.lessonId;
      if (!lessonId) continue;
      const id = safeId(lessonId);
      // Stat before reading so a cached key is never newer than the body it
      // describes; a concurrent external rewrite then forces a re-scan.
      const key = await fileStatKey(lessonPath(id));
      lessonKeys.push({ id, key });
      let lesson = null;
      try {
        lesson = await readLesson(lessonId);
      } catch {
        lesson = null;
      }
      if (!lesson || typeof lesson !== 'object' || Array.isArray(lesson)) continue;
      for (const section of Array.isArray(lesson.sections) ? lesson.sections : []) {
        if (!section || typeof section !== 'object' || Array.isArray(section)) continue;
        for (const link of Array.isArray(section.fileLinks) ? section.fileLinks : []) {
          if (link && typeof link === 'object' && !Array.isArray(link)) add(link.uri);
        }
      }
      const objects =
        lesson.workbench && typeof lesson.workbench === 'object' && !Array.isArray(lesson.workbench) && Array.isArray(lesson.workbench.objects)
          ? lesson.workbench.objects
          : [];
      for (const obj of objects) {
        if (!obj || typeof obj !== 'object' || Array.isArray(obj)) continue;
        for (const file of Array.isArray(obj.files) ? obj.files : []) {
          if (file && typeof file === 'object' && !Array.isArray(file)) add(file.uri);
        }
      }
    }

    if (fileLinkCache.gen === gen) fileLinkCache = { indexKey, lessonKeys, value: uris, gen };
    return [...uris];
  }

  async function readProfile() {
    return withLocks([profilePath], readProfileUnlocked);
  }

  async function readProfileRaw() {
    return withLocks([profilePath], readProfileRawUnlocked);
  }

  async function readSettings() {
    return withLocks([settingsPath], readSettingsCachedUnlocked);
  }

  async function getProfileStats() {
    return withLocks([profilePath, archivePath, settingsPath], () => getProfileStatsUnlocked());
  }

  // v1.5.1 CONTRACT §A2 — automatic usage signals, from index summaries only.
  async function computeUsageStats() {
    return withLocks([indexPath], async () => summarizeUsageStats(await readIndexUnlocked()));
  }

  // --- lessons ----------------------------------------------------------------

  async function saveLesson(args = {}) {
    const a = args || {};
    const lessonId = safeId(a.lessonId, a.parentLessonId ? 'branch' : 'lesson');
    const warnings = [];
    const lesson = await withLocks([lessonPath(lessonId), indexPath, historyDir], async () => {
      const existing = await readLessonUnlocked(lessonId);
      const next = {
        lessonId,
        parentLessonId: a.parentLessonId || existing?.parentLessonId || null,
        branchAnchorQuote: a.branchAnchorQuote ?? existing?.branchAnchorQuote ?? '',
        branchAnchorSection: a.branchAnchorSection ?? existing?.branchAnchorSection ?? '',
        title: a.title || existing?.title || '定制化学习课程',
        projectType: a.projectType ?? existing?.projectType ?? '',
        // v1.5.0: omitted -> keep the existing value; explicit invalid/empty -> null.
        frameworkId:
          a.frameworkId === undefined
            ? normalizeLessonFrameworkId(existing?.frameworkId)
            : normalizeLessonFrameworkId(a.frameworkId),
        depth: a.depth || existing?.depth || 'L2',
        circledPromptSummary: a.circledPromptSummary ?? existing?.circledPromptSummary ?? '',
        pitch: a.pitch ?? existing?.pitch ?? null,
        overview: a.overview ?? existing?.overview ?? null,
        sections: a.sections ?? existing?.sections ?? [],
        principlesTable: a.principlesTable ?? existing?.principlesTable ?? [],
        decisions: a.decisions ?? existing?.decisions ?? [],
        glossary: a.glossary ?? existing?.glossary ?? [],
        highlights: existing?.highlights || [],
        quickNotes: existing?.quickNotes || [],
        restateFeedbacks: existing?.restateFeedbacks || {},
        termNotes: existing?.termNotes || [],
        // v1.3 CONTRACT §1.3: rewriting a lesson must never drop its workbench.
        workbench: existing?.workbench ?? null,
        schemaVersion: 2,
        createdAt: existing?.createdAt || nowIso(),
        updatedAt: nowIso(),
      };
      budgetWarnings(next, a.budget, warnings);
      // Archive the previous content before overwriting, but only when the
      // learned content actually changed (notes / highlights never trigger a
      // version, CONTRACT §1.1).
      if (existing && contentSignature(existing) !== contentSignature(next)) {
        await archiveLessonUnlocked(existing, lessonId);
      }
      await writeLessonUnlocked(next);
      await upsertIndexUnlocked(next);
      return next;
    });
    const state = await buildState(lessonId);
    return { lesson, state, warnings };
  }

  // v1.3 CONTRACT §1.2 — merge a workbench update into an existing lesson and
  // persist it. Workbench updates never archive a content version; they do
  // change contentSignature, so a later whole-lesson rewrite archives the old
  // workbench with its snapshot.
  async function saveWorkbench(lessonId, workbenchInput) {
    return withLocks([lessonId ? lessonPath(lessonId) : path.join(lessonsDir, '__missing__'), indexPath], async () => {
      const lesson = await readLessonUnlocked(lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
      const merged = mergeWorkbenchInput(lesson.workbench, workbenchInput);
      const { workbench, warnings } = normalizeWorkbench(merged);
      lesson.workbench = workbench;
      lesson.updatedAt = nowIso();
      lesson.schemaVersion = 2;
      await writeLessonUnlocked(lesson);
      await upsertIndexUnlocked(lesson);
      return { lesson, workbench, warnings };
    });
  }

  async function addQuickNote({ lessonId, sectionId, sectionTitle, quote, answer } = {}) {
    const entry = await withLocks([lessonId ? lessonPath(lessonId) : path.join(lessonsDir, '__missing__'), indexPath], async () => {
      const lesson = await readLessonUnlocked(lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
      const e = {
        id: safeId('', 'qn'),
        sectionId: sectionId || 'overview',
        sectionTitle: sectionTitle || '正文',
        quote: String(quote || '').trim().slice(0, 260),
        answer: String(answer || '').trim(),
        createdAt: nowIso(),
      };
      lesson.quickNotes.push(e);
      lesson.updatedAt = nowIso();
      await writeLessonUnlocked(lesson);
      await upsertIndexUnlocked(lesson);
      return e;
    });
    return { entry, state: await buildState(lessonId) };
  }

  async function recordRestateFeedback(args = {}) {
    const a = args || {};
    const entry = await withLocks([a.lessonId ? lessonPath(a.lessonId) : path.join(lessonsDir, '__missing__'), indexPath], async () => {
      const lesson = await readLessonUnlocked(a.lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${a.lessonId}`);
      const secId = a.sectionId || 'overview';
      const list = Array.isArray(lesson.restateFeedbacks[secId]) ? lesson.restateFeedbacks[secId] : [];
      const e = {
        id: safeId('', 'rs'),
        sectionId: secId,
        sectionTitle: a.sectionTitle || '模块',
        userRestatement: a.userRestatement || '',
        verdict: a.verdict || 'partial',
        whatIsRight: Array.isArray(a.whatIsRight) ? a.whatIsRight : [],
        whatIsMissing: Array.isArray(a.whatIsMissing) ? a.whatIsMissing : [],
        userModelNodes: Array.isArray(a.userModelNodes) ? a.userModelNodes : [],
        completeModelNodes: Array.isArray(a.completeModelNodes) ? a.completeModelNodes : [],
        suggestedConcept: a.suggestedConcept || null,
        createdAt: nowIso(),
      };
      list.push(e);
      lesson.restateFeedbacks[secId] = list;
      lesson.updatedAt = nowIso();
      await writeLessonUnlocked(lesson);
      await upsertIndexUnlocked(lesson);
      return e;
    });
    return { entry, state: await buildState(a.lessonId) };
  }

  async function saveHighlights({ lessonId, highlights } = {}) {
    return withLocks([lessonId ? lessonPath(lessonId) : path.join(lessonsDir, '__missing__'), indexPath], async () => {
      const lesson = await readLessonUnlocked(lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
      lesson.highlights = Array.isArray(highlights) ? highlights : [];
      lesson.updatedAt = nowIso();
      await writeLessonUnlocked(lesson);
      const lessonsIndex = await upsertIndexUnlocked(lesson);
      return { ok: true, count: lesson.highlights.length, lessonsIndex };
    });
  }

  // --- term notes (CONTRACT §2.1) ------------------------------------------

  async function upsertTermNotes(lessonId, items) {
    if (!Array.isArray(items) || items.length < 1 || items.length > 5) {
      throw new Error('items 必须是 1–5 个术语卡');
    }
    const warnings = [];
    return withLocks([lessonId ? lessonPath(lessonId) : path.join(lessonsDir, '__missing__'), indexPath], async () => {
      const lesson = await readLessonUnlocked(lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
      const notes = lesson.termNotes;
      const sectionIds = new Set(
        (Array.isArray(lesson.sections) ? lesson.sections : [])
          .filter((s) => s && typeof s === 'object' && s.id != null)
          .map((s) => String(s.id))
      );
      // 阅读器里这些非 sections 的卡片同样是合法的点查范围（与客户端 data-section-id / renderMarked 的 scope 一致）。
      if (lesson.pitch) sectionIds.add('pitch');
      if (lesson.overview) sectionIds.add('overview');
      if (Array.isArray(lesson.principlesTable) && lesson.principlesTable.length) sectionIds.add('principles-table');
      if (Array.isArray(lesson.decisions)) lesson.decisions.forEach((_, i) => sectionIds.add('decision-' + i));
      if (Array.isArray(lesson.glossary)) lesson.glossary.forEach((_, i) => sectionIds.add('glossary-' + i));
      const now = nowIso();
      let added = 0;
      let updated = 0;
      let skipped = 0;
      let changed = false;

      items.forEach((item, i) => {
        const tag = `第 ${i + 1} 条`;
        const skip = (reason) => {
          skipped += 1;
          warnings.push(`${tag}：${reason}，已跳过`);
        };

        if (!item || typeof item !== 'object' || Array.isArray(item)) return skip('参数非法');
        if (typeof item.term !== 'string') return skip('参数非法（term 必须是字符串）');
        let term = item.term.trim();
        if (!term) return skip('term 为空');
        if (charLen(term) > TERM_LIMITS.term) {
          term = sliceChars(term, TERM_LIMITS.term);
          warnings.push(`${tag}：术语超过 ${TERM_LIMITS.term} 字，已截断`);
        }
        if (typeof item.answer !== 'string') return skip('参数非法（answer 必须是字符串）');
        let answer = item.answer.trim();
        if (!answer) return skip('answer 为空');
        if (charLen(answer) > TERM_LIMITS.answer) {
          answer = sliceChars(answer, TERM_LIMITS.answer);
          warnings.push(`${tag}：解释超过 ${TERM_LIMITS.answer} 字，已截断`);
        }
        let context = '';
        if (item.context !== undefined && item.context !== null) {
          if (typeof item.context !== 'string') return skip('参数非法（context 必须是字符串）');
          context = item.context.trim();
          if (charLen(context) > TERM_LIMITS.context) {
            context = sliceChars(context, TERM_LIMITS.context);
            warnings.push(`${tag}：语境超过 ${TERM_LIMITS.context} 字，已截断`);
          }
        }
        const norm = normalizeTerm(term);
        if (!norm) return skip('term 无效');

        let parentId = null;
        let parent = null;
        if (item.parentId !== undefined && item.parentId !== null && item.parentId !== '') {
          if (typeof item.parentId !== 'string') return skip('参数非法（parentId 必须是字符串）');
          parentId = item.parentId.trim();
          if (!parentId) return skip('parentId 为空');
          parent = notes.find((n) => n.id === parentId);
          if (!parent) return skip(`父卡「${parentId}」不存在`);
          const parentDepth = Number.isFinite(parent.depth) ? parent.depth : 0;
          if (parentDepth >= MAX_TERM_DEPTH) return skip(`术语嵌套超过 ${MAX_TERM_DEPTH} 层`);
        }

        let sectionId;
        if (parent) {
          sectionId = String(parent.sectionId ?? '');
        } else {
          if (typeof item.sectionId !== 'string') return skip('缺少 sectionId');
          sectionId = item.sectionId.trim();
          if (!sectionId) return skip('缺少 sectionId');
        }
        if (!sectionIds.has(sectionId)) return skip(`模块「${sectionId}」不存在`);

        const depth = parent ? (Number.isFinite(parent.depth) ? parent.depth : 0) + 1 : 0;
        const dedupeKey = `${parentId || `section:${sectionId}`}|${norm}`;
        const hit = notes.find((n) => {
          if (!n || typeof n !== 'object') return false;
          const nParent = n.parentId || null;
          const nNorm = n.norm || normalizeTerm(n.term);
          return `${nParent || `section:${n.sectionId}`}|${nNorm}` === dedupeKey;
        });

        if (hit) {
          hit.answer = answer;
          if (item.context !== undefined && item.context !== null) hit.context = context;
          hit.hits = (Number.isFinite(hit.hits) ? hit.hits : 0) + 1;
          hit.updatedAt = now;
          if (!hit.term) hit.term = term;
          if (!hit.norm) hit.norm = norm;
          updated += 1;
          changed = true;
          return;
        }

        if (notes.length >= MAX_TERM_NOTES) return skip(`每课最多 ${MAX_TERM_NOTES} 条术语卡`);
        let id = safeId('', 'tm');
        for (let guard = 0; guard < 50 && notes.some((n) => n.id === id); guard += 1) id = safeId('', 'tm');
        const source = typeof item.source === 'string' && item.source.trim() ? sliceChars(item.source.trim(), 32) : 'ai';
        notes.push({
          id,
          term,
          norm,
          answer,
          context,
          sectionId,
          parentId,
          depth,
          source,
          hits: 1,
          createdAt: now,
          updatedAt: now,
        });
        added += 1;
        changed = true;
      });

      if (changed) {
        lesson.updatedAt = now;
        await writeLessonUnlocked(lesson);
        await upsertIndexUnlocked(lesson);
      }
      return { added, updated, skipped, warnings, lesson };
    });
  }

  // --- section update (CONTRACT §2.1) --------------------------------------

  const SECTION_STRING_FIELDS = ['badge', 'analogy', 'summary'];
  const SECTION_ARRAY_FIELDS = ['visualSteps', 'keyPoints', 'fileLinks'];
  const SECTION_ALLOWED_FIELDS = ['id', 'title', 'badge', 'content', 'analogy', 'visualSteps', 'keyPoints', 'fileLinks', 'summary'];
  const MAX_SECTION_CONTENT = 600;

  async function updateSection(lessonId, section) {
    if (!section || typeof section !== 'object' || Array.isArray(section)) throw new Error('section 必须是对象');
    if (typeof section.id !== 'string' || !section.id.trim()) throw new Error('section.id 必填');
    if (typeof section.content !== 'string' || !section.content.trim()) throw new Error('section.content 必须是非空字符串');

    const sid = section.id.trim();
    const warnings = [];
    const contentTrimmed = section.content.trim();
    let content = contentTrimmed;
    if (charLen(contentTrimmed) > MAX_SECTION_CONTENT) {
      content = sliceChars(contentTrimmed, MAX_SECTION_CONTENT);
      warnings.push(`模块正文超过 ${MAX_SECTION_CONTENT} 字，已截断为 ${MAX_SECTION_CONTENT} 字`);
    }

    return withLocks([lessonId ? lessonPath(lessonId) : path.join(lessonsDir, '__missing__'), indexPath], async () => {
      const lesson = await readLessonUnlocked(lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
      const sections = Array.isArray(lesson.sections) ? lesson.sections : [];
      const idx = sections.findIndex((s) => s && typeof s === 'object' && String(s.id) === sid);
      const existing = idx >= 0 ? sections[idx] : null;

      // Start from the existing allowed fields, then apply what the call provided.
      // Omitted fields keep their old value; unknown fields are always dropped.
      const merged = {};
      if (existing) {
        for (const key of SECTION_ALLOWED_FIELDS) {
          if (existing[key] !== undefined) merged[key] = existing[key];
        }
      }
      merged.id = sid;
      merged.content = content;

      if (Object.prototype.hasOwnProperty.call(section, 'title')) {
        if (typeof section.title === 'string' && section.title.trim()) merged.title = section.title.trim();
        else if (typeof section.title !== 'string' && section.title !== null && section.title !== undefined) {
          warnings.push('字段 title 需要是字符串，已忽略');
        }
      }
      if (!merged.title) merged.title = '未命名模块';

      for (const key of SECTION_STRING_FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(section, key)) continue;
        const value = section[key];
        if (value === null) {
          delete merged[key];
          continue;
        }
        if (typeof value !== 'string') {
          warnings.push(`字段 ${key} 需要是字符串，已忽略`);
          continue;
        }
        merged[key] = value.trim();
      }
      for (const key of SECTION_ARRAY_FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(section, key)) continue;
        const value = section[key];
        if (value === null) {
          delete merged[key];
          continue;
        }
        if (!Array.isArray(value)) {
          warnings.push(`字段 ${key} 需要是数组，已忽略`);
          continue;
        }
        merged[key] = value;
      }

      const clean = {};
      for (const key of SECTION_ALLOWED_FIELDS) {
        if (merged[key] !== undefined) clean[key] = merged[key];
      }

      if (idx >= 0) sections[idx] = clean;
      else sections.push(clean);
      lesson.sections = sections;
      lesson.updatedAt = nowIso();
      await writeLessonUnlocked(lesson);
      await upsertIndexUnlocked(lesson);
      return { lesson, created: idx < 0, warnings };
    });
  }

  // --- soft delete / restore (CONTRACT §2.1) --------------------------------

  function trashTimestamp(name) {
    const m = String(name).match(/^.+\.(\d+)\.json$/);
    if (m) return Number(m[1]);
    return 0;
  }

  async function pruneTrashUnlocked(keep = 100) {
    let names = [];
    try {
      names = (await fs.readdir(trashDir)).filter((n) => n.endsWith('.json'));
    } catch {
      return;
    }
    const entries = [];
    for (const name of names) {
      let mtimeMs = 0;
      try {
        const st = await fs.stat(path.join(trashDir, name));
        mtimeMs = st.mtimeMs;
      } catch {
        continue;
      }
      entries.push({ name, ts: trashTimestamp(name), mtimeMs });
    }
    entries.sort((a, b) => (b.ts - a.ts) || (b.mtimeMs - a.mtimeMs) || String(b.name).localeCompare(String(a.name)));
    for (const entry of entries.slice(keep)) {
      await fs.rm(path.join(trashDir, entry.name), { force: true });
    }
  }

  async function deleteLesson(lessonId) {
    const trashId = await withLocks([lessonId ? lessonPath(lessonId) : path.join(lessonsDir, '__missing__'), trashDir, indexPath], async () => {
      const lesson = await readLessonUnlocked(lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
      await ensureDir(trashDir);
      // The trash prefix is the on-disk lesson id (same one restoreLesson moves back).
      const baseLessonId = safeId(lessonId);
      let ts = Date.now();
      let name = `${baseLessonId}.${ts}.json`;
      while (await pathExists(path.join(trashDir, name))) {
        ts += 1;
        name = `${baseLessonId}.${ts}.json`;
      }
      const src = lessonPath(lessonId);
      const dest = path.join(trashDir, name);
      try {
        await fs.rename(src, dest);
      } catch (err) {
        if (err && (err.code === 'EXDEV' || err.code === 'EPERM')) {
          await fs.copyFile(src, dest);
          await fs.rm(src, { force: true });
        } else {
          throw err;
        }
      }
      const dropIds = new Set([String(lessonId), baseLessonId, String(lesson.lessonId || ''), safeId(lessonId)]);
      const list = (await readIndexUnlocked()).filter((item) => item && !dropIds.has(String(item.lessonId)));
      await writeIndexUnlocked(list);
      await pruneTrashUnlocked(100);
      return name;
    });
    const state = await buildState();
    return { ...state, trashId };
  }

  function validateTrashId(trashId) {
    if (typeof trashId !== 'string') throw new Error('无效的 trashId');
    const name = trashId.trim();
    if (!name || !/^[A-Za-z0-9._-]+$/.test(name)) throw new Error('无效的 trashId');
    if (name.includes('..') || path.basename(name) !== name || !name.endsWith('.json')) throw new Error('无效的 trashId');
    const prefix = name.slice(0, name.indexOf('.'));
    if (!prefix || !/^[A-Za-z0-9_-]+$/.test(prefix) || safeId(prefix) !== prefix) throw new Error('无效的 trashId');
    const srcPath = path.join(trashDir, name);
    if (path.dirname(path.resolve(srcPath)) !== path.resolve(trashDir)) throw new Error('无效的 trashId');
    return { name, prefix, srcPath };
  }

  async function restoreLesson(trashId) {
    const { name, prefix, srcPath } = validateTrashId(trashId);
    const lessonId = prefix;
    await withLocks([srcPath, lessonPath(lessonId), indexPath], async () => {
      const raw = await readJsonFile(srcPath, null);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`回收站文件不存在或已损坏：${name}`);
      const restored = normalizeLessonRecord(raw);
      restored.lessonId = lessonId;
      await writeLessonUnlocked(restored);
      await fs.rm(srcPath, { force: true });
      await upsertIndexUnlocked(restored);
    });
    return buildState(lessonId);
  }

  // --- export + history (CONTRACT §2.1) -------------------------------------

  async function resolveExportDirUnlocked() {
    const settings = await readSettingsCachedUnlocked();
    if (settings.exportDir) return settings.exportDir;
    const home = os.homedir();
    const docs = path.join(home, 'Documents');
    if (await dirExists(docs)) return path.join(docs, 'custom-learning-notes');
    return path.join(home, 'custom-learning-notes');
  }

  async function resolveExportDir() {
    return withLocks([settingsPath], resolveExportDirUnlocked);
  }

  async function exportNote(lessonId) {
    return withLocks([lessonId ? lessonPath(lessonId) : path.join(lessonsDir, '__missing__'), profilePath, settingsPath], async () => {
      const lesson = await readLessonUnlocked(lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
      const dir = await resolveExportDirUnlocked();
      await ensureDir(dir);
      const d = new Date();
      const slug = safeFileSlug(lesson.title);
      const filePath = path.join(dir, `${slug}.md`);
      const overwritten = await pathExists(filePath);
      await fs.writeFile(filePath, formatLessonAsMarkdown(lesson), 'utf8');

      // Append one history line to the profile (dedupe by lessonId, keep last N).
      const settings = await readSettingsCachedUnlocked();
      const historyLimit = effectiveThresholds(settings).history;
      const profile = await readProfileUnlocked();
      const line = `${todayStr(d)}｜《${lesson.title || '未命名课程'}》｜${lesson.lessonId}`;
      const suffixMark = `｜${lesson.lessonId}`;
      const lineKey = normalizeText(line);
      let history = (Array.isArray(profile.history) ? profile.history : []).filter(
        (h) => !String(h).endsWith(suffixMark) && normalizeText(h) !== lineKey
      );
      history.push(line);
      if (history.length > historyLimit) history = history.slice(history.length - historyLimit);
      profile.history = history;
      await writeProfileUnlocked(profile);

      return { ok: true, filePath, fileUri: pathToFileURL(filePath).href, dir, overwritten };
    });
  }

  // --- settings public (CONTRACT §2.2) --------------------------------------

  async function updateSettings(patch = {}) {
    const p = patch && typeof patch === 'object' && !Array.isArray(patch) ? patch : {};
    return withLocks([settingsPath], async () => {
      const cur = await readSettingsCachedUnlocked();
      const next = { ...cur, compactThresholds: { ...cur.compactThresholds } };
      if (typeof p.autoCompact === 'boolean') next.autoCompact = p.autoCompact;
      if (p.compactThresholds && typeof p.compactThresholds === 'object' && !Array.isArray(p.compactThresholds)) {
        for (const key of Object.keys(DEFAULT_THRESHOLDS)) {
          const v = p.compactThresholds[key];
          if (Number.isInteger(v) && v > 0) next.compactThresholds[key] = v;
        }
      }
      if (Object.prototype.hasOwnProperty.call(p, 'exportDir')) {
        if (p.exportDir === null) {
          next.exportDir = null;
        } else if (typeof p.exportDir === 'string') {
          const trimmed = p.exportDir.trim();
          if (!trimmed) {
            next.exportDir = null;
          } else {
            const normalized = normalizeExportDirValue(trimmed);
            // Invalid (relative / non-string / too long) values are ignored so
            // the current export directory stays untouched.
            if (normalized) next.exportDir = normalized;
          }
        }
      }
      await writeSettingsUnlocked(next);
      return next;
    });
  }

  // --- profile compaction (CONTRACT §2.3) -----------------------------------

  async function compactProfile(args = {}) {
    const a = args || {};
    const mode = a.mode === undefined ? 'preview' : a.mode;
    if (mode !== 'preview' && mode !== 'apply') throw new Error(`无效的整理模式：${String(a.mode)}`);
    const reason = a.reason === 'auto' ? 'auto' : 'manual';
    return withLocks([profilePath, archivePath, snapshotsDir, settingsPath], async () => {
      const settings = await readSettingsCachedUnlocked();
      const { baseRaw, hash, plan } = await planCompactionUnlocked(settings);
      if (mode === 'preview') {
        return { ok: true, mode: 'preview', hash, stats: plan.stats };
      }
      if (a.hash !== hash) {
        const err = new Error('CONFLICT');
        err.code = 'CONFLICT';
        throw err;
      }
      const snapshot = await createSnapshotUnlocked(baseRaw);
      if (plan.archiveDirty) await writeArchiveUnlocked(plan.archiveNext);
      await writeProfileTextUnlocked(plan.nextText);
      // An explicit auto run counts as the day's auto compaction too, so the
      // 24h gate in maybeAutoCompact keeps working across entry points.
      if (reason === 'auto') await writeSettingsUnlocked({ ...settings, profileAutoCompactAt: nowIso() });
      return { ok: true, mode: 'apply', hash, stats: plan.stats, snapshot };
    });
  }

  // Runs the auto compaction while the caller holds the profile / archive /
  // snapshots / settings queues. Returns the plan and the updated settings.
  async function applyAutoCompactUnlocked(settings, profile, profileRaw, profileBytes, archiveProfile) {
    const plan = buildCompactionPlan({ profile, archiveProfile, settings, beforeBytes: profileBytes });
    await createSnapshotUnlocked(profileRaw);
    if (plan.archiveDirty) await writeArchiveUnlocked(plan.archiveNext);
    await writeProfileTextUnlocked(plan.nextText);
    const nextSettings = { ...settings, profileAutoCompactAt: nowIso() };
    await writeSettingsUnlocked(nextSettings);
    return { plan, settings: nextSettings };
  }

  async function maybeAutoCompact() {
    return withLocks([profilePath, archivePath, snapshotsDir, settingsPath], async () => {
      const settings = await readSettingsCachedUnlocked();
      if (settings.autoCompact !== true) return null;
      const info = await readProfileRawInfoUnlocked();
      const raw = info.exists ? info.raw : serializeProfileMarkdown(emptyProfile());
      const profile = parseProfileMarkdown(raw);
      const bytes = info.exists ? Buffer.byteLength(info.raw, 'utf8') : 0;
      if (!isOverThreshold(countProfile(profile), bytes, settings.compactThresholds)) return null;
      const lastAt = settings.profileAutoCompactAt ? Date.parse(settings.profileAutoCompactAt) : NaN;
      if (Number.isFinite(lastAt) && Date.now() - lastAt <= AUTO_COMPACT_INTERVAL_MS) return null;
      const archiveProfile = await readArchiveCachedUnlocked();
      const { plan } = await applyAutoCompactUnlocked(settings, profile, raw, bytes, archiveProfile);
      return plan.stats;
    });
  }

  // --- snapshots public (CONTRACT §2.3) -------------------------------------

  async function listSnapshots() {
    return withLocks([snapshotsDir], listSnapshotsCachedUnlocked);
  }

  async function restoreSnapshot(name) {
    const safeName = String(name == null ? '' : name).trim();
    if (
      !safeName ||
      !/^[A-Za-z0-9._-]+$/.test(safeName) ||
      safeName.includes('..') ||
      path.basename(safeName) !== safeName ||
      !safeName.endsWith('.md')
    ) {
      throw new Error('无效的快照文件名');
    }
    const targetPath = path.join(snapshotsDir, safeName);
    if (path.dirname(path.resolve(targetPath)) !== path.resolve(snapshotsDir)) throw new Error('无效的快照文件名');
    return withLocks([profilePath, snapshotsDir, settingsPath, archivePath], async () => {
      let content;
      try {
        content = await fs.readFile(targetPath, 'utf8');
      } catch {
        throw new Error(`快照不存在：${safeName}`);
      }
      // Read the target first, then back up the profile we are about to overwrite.
      const info = await readProfileRawInfoUnlocked();
      const currentRaw = info.exists ? info.raw : serializeProfileMarkdown(emptyProfile());
      const backup = await createSnapshotUnlocked(currentRaw);
      await writeProfileTextUnlocked(content);
      const stats = await getProfileStatsUnlocked();
      return { ok: true, restored: safeName, snapshot: backup, stats };
    });
  }

  // --- profile drafts (CONTRACT §2.3) ---------------------------------------

  async function readProfileDraftUnlocked() {
    const raw = await readJsonFile(draftPath, null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return raw;
  }

  async function draftFromCacheUnlocked(key) {
    if (metaCache.draft.key === key) return cloneJsonValue(metaCache.draft.value);
    let value = null;
    if (key !== 'missing') value = await readProfileDraftUnlocked();
    metaCache.draft = { key, value };
    return cloneJsonValue(value);
  }

  async function readProfileDraftCachedUnlocked() {
    return draftFromCacheUnlocked(await fileStatKey(draftPath));
  }

  async function readProfileDraft() {
    return withLocks([draftPath], readProfileDraftCachedUnlocked);
  }

  async function saveProfileDraft(args = {}) {
    const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    return withLocks([draftPath], async () => {
      const draft = normalizeDraftInput(a);
      await writeJsonFile(draftPath, draft);
      invalidateDraftCache();
      return cloneJsonValue(draft);
    });
  }

  async function discardProfileDraft() {
    return withLocks([draftPath], async () => {
      const existed = await pathExists(draftPath);
      await fs.rm(draftPath, { force: true });
      invalidateDraftCache();
      return { ok: true, discarded: existed };
    });
  }

  async function applyProfileDraft() {
    return withLocks([draftPath, profilePath, snapshotsDir, archivePath, settingsPath], async () => {
      const draft = await readProfileDraftCachedUnlocked();
      if (!draft) throw new Error('没有待应用的画像草稿');
      const info = await readProfileRawInfoUnlocked();
      const baseRaw = info.exists ? info.raw : serializeProfileMarkdown(emptyProfile());
      const profile = parseProfileMarkdown(baseRaw);
      await createSnapshotUnlocked(baseRaw);
      const today = todayStr();
      for (const cat of DRAFT_CATEGORIES) {
        if (!Array.isArray(draft[cat])) continue;
        profile[cat] = cleanEntryList(cat, draft[cat], { defaults: true, today });
      }
      profile.updatedAt = today;
      await writeProfileTextUnlocked(serializeProfileMarkdown(profile));
      await fs.rm(draftPath, { force: true });
      invalidateDraftCache();
      const stats = await getProfileStatsUnlocked();
      return { ok: true, profile, profilePath, stats };
    });
  }

  // --- profile update (CONTRACT §2.3) ---------------------------------------

  const REPLACE_FIELDS = [
    ['replaceSkills', 'skills'],
    ['replaceProjects', 'projects'],
    ['replaceSources', 'sources'],
    ['replaceMastered', 'mastered'],
  ];

  async function updateProfile(args = {}) {
    const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    const wantsReplace = REPLACE_FIELDS.some(([key]) => Object.prototype.hasOwnProperty.call(a, key));
    return withLocks(wantsReplace ? [profilePath, snapshotsDir] : [profilePath], async () => {
      const profile = await readProfileUnlocked();
      const today = todayStr();
      let snapshot = null;
      if (wantsReplace) {
        const info = await readProfileRawInfoUnlocked();
        const raw = info.exists ? info.raw : serializeProfileMarkdown(emptyProfile());
        snapshot = await createSnapshotUnlocked(raw);
      }

      // Whole-category replacements first, then the incremental add/remove ops.
      for (const [key, cat] of REPLACE_FIELDS) {
        if (Array.isArray(a[key])) profile[cat] = cleanEntryList(cat, a[key], { defaults: true, today });
      }

      if (a.defaultDepth?.trim()) profile.defaultDepth = a.defaultDepth.trim();
      if (a.defaultStepMode === 'step' || a.defaultStepMode === 'expand') {
        profile.defaultStepMode = a.defaultStepMode;
      }

      if (a.addSkill?.domain?.trim()) {
        const domain = a.addSkill.domain.trim();
        const entry = { domain, level: String(a.addSkill.level || '了解').trim(), notes: String(a.addSkill.notes || '').trim() };
        const idx = profile.skills.findIndex((s) => s.domain === domain);
        if (idx >= 0) profile.skills[idx] = entry;
        else profile.skills.push(entry);
      }
      if (a.removeSkillDomain?.trim()) {
        profile.skills = profile.skills.filter((s) => s.domain !== a.removeSkillDomain.trim());
      }

      if (a.addProject?.name?.trim()) {
        const name = a.addProject.name.trim();
        const entry = { name, detail: String(a.addProject.detail || '').trim() };
        const idx = profile.projects.findIndex((p) => p.name === name);
        if (idx >= 0) profile.projects[idx] = entry;
        else profile.projects.push(entry);
      }
      if (a.removeProjectName?.trim()) {
        profile.projects = profile.projects.filter((p) => p.name !== a.removeProjectName.trim());
      }

      if (a.addSource?.title?.trim()) {
        const title = a.addSource.title.trim();
        const entry = {
          date: today,
          type: String(a.addSource.type || '资料').trim(),
          title,
          takeaways: String(a.addSource.takeaways || '').trim(),
        };
        const idx = profile.sources.findIndex((s) => s.title === title);
        if (idx >= 0) profile.sources[idx] = entry;
        else profile.sources.push(entry);
      }
      if (a.removeSourceTitle?.trim()) {
        profile.sources = profile.sources.filter((s) => s.title !== a.removeSourceTitle.trim());
      }

      if (a.addMastered?.concept?.trim()) {
        const concept = a.addMastered.concept.trim();
        const entry = {
          date: today,
          domain: String(a.addMastered.domain || '通用').trim(),
          concept,
          intuition: String(a.addMastered.intuition || '已理解核心机制').trim(),
        };
        const idx = profile.mastered.findIndex((m) => m.concept === concept);
        if (idx >= 0) profile.mastered[idx] = entry;
        else profile.mastered.push(entry);
      }
      if (a.removeMasteredConcept?.trim()) {
        const target = a.removeMasteredConcept.trim();
        profile.mastered = profile.mastered.filter((m) => m.concept !== target);
      }

      if (a.addWeakness?.trim()) {
        const w = a.addWeakness.trim();
        if (!profile.weaknesses.includes(w)) profile.weaknesses.push(w);
      }
      if (a.removeWeakness?.trim()) {
        profile.weaknesses = profile.weaknesses.filter((w) => w !== a.removeWeakness.trim());
      }

      // v1.5.1 CONTRACT §A1: accepted-learning habits (trim, ≤40, dedupe, cap 20).
      if (typeof a.addHabit === 'string' && a.addHabit.trim()) {
        const text = sliceChars(a.addHabit.trim(), HABITS_ENTRY_MAX_CHARS);
        const key = normalizeTerm(text);
        if (!Array.isArray(profile.habits)) profile.habits = [];
        const exists = profile.habits.some((h) => normalizeTerm(h) === key);
        if (key && !exists && profile.habits.length < HABITS_MAX) profile.habits.push(text);
      }
      if (typeof a.removeHabit === 'string' && a.removeHabit.trim()) {
        const targetKey = normalizeTerm(sliceChars(a.removeHabit.trim(), HABITS_ENTRY_MAX_CHARS));
        profile.habits = (Array.isArray(profile.habits) ? profile.habits : []).filter((h) => normalizeTerm(h) !== targetKey);
      }

      profile.updatedAt = today;
      await writeProfileUnlocked(profile);
      const result = { ok: true, profile, profilePath };
      if (snapshot) result.snapshot = snapshot;
      return result;
    });
  }

  // --- v1.2 profile bundle export / import (CONTRACT §1.3) -----------------

  async function exportProfileBundle() {
    return withLocks([profilePath, settingsPath, draftPath], async () => {
      const info = await readProfileRawInfoUnlocked();
      const profile = parseProfileMarkdown(info.exists ? info.raw : serializeProfileMarkdown(emptyProfile()));
      const settings = await readSettingsCachedUnlocked();
      const draft = await readProfileDraftCachedUnlocked();
      return {
        kind: PROFILE_BUNDLE_KIND,
        version: 1,
        exportedAt: nowIso(),
        profile: {
          defaultDepth: profile.defaultDepth,
          defaultStepMode: profile.defaultStepMode,
          skills: cloneJsonValue(profile.skills),
          projects: cloneJsonValue(profile.projects),
          sources: cloneJsonValue(profile.sources),
          mastered: cloneJsonValue(profile.mastered),
          weaknesses: cloneJsonValue(profile.weaknesses),
          history: cloneJsonValue(profile.history),
          habits: cloneJsonValue(profile.habits),
        },
        settings: {
          autoCompact: settings.autoCompact,
          compactThresholds: { ...settings.compactThresholds },
        },
        draft: draft ? cloneJsonValue(draft) : null,
      };
    });
  }

  async function previewProfileImportUnlocked(bundle) {
    const clean = cleanProfileImportBundle(bundle, todayStr());
    const info = await readProfileRawInfoUnlocked();
    const baseRaw = info.exists ? info.raw : serializeProfileMarkdown(emptyProfile());
    const current = parseProfileMarkdown(baseRaw);
    return { ok: true, hash: sha256Hex(baseRaw), summary: summarizeProfileImport(clean.categories, current) };
  }

  async function previewProfileImport(bundle) {
    return withLocks([profilePath], () => previewProfileImportUnlocked(bundle));
  }

  async function applyProfileImport(args = {}) {
    const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    const mode = a.mode;
    if (mode !== 'merge' && mode !== 'overwrite') {
      throw new Error(`无效的导入模式：${String(mode)}（只支持 merge / overwrite）`);
    }
    const bundle = a.bundle;
    const hash = a.hash;
    return withLocks([profilePath, settingsPath, snapshotsDir], async () => {
      const today = todayStr();
      const clean = cleanProfileImportBundle(bundle, today);
      const info = await readProfileRawInfoUnlocked();
      const baseRaw = info.exists ? info.raw : serializeProfileMarkdown(emptyProfile());
      const currentHash = sha256Hex(baseRaw);
      if (typeof hash !== 'string' || hash !== currentHash) {
        const err = new Error('CONFLICT');
        err.code = 'CONFLICT';
        throw err;
      }
      const current = parseProfileMarkdown(baseRaw);
      const summary = summarizeProfileImport(clean.categories, current);
      const snapshot = await createSnapshotUnlocked(baseRaw);
      let nextProfile;
      if (mode === 'merge') {
        nextProfile = { ...current };
        for (const category of PROFILE_CATEGORIES) {
          const list = Array.isArray(current[category]) ? [...current[category]] : [];
          const seen = new Set();
          for (const entry of list) {
            const key = profileImportKey(category, entry);
            if (key) seen.add(key);
          }
          for (const entry of clean.categories[category]) {
            const key = profileImportKey(category, entry);
            if (!key || seen.has(key)) continue;
            if (category === 'habits' && seen.size >= HABITS_MAX) continue;
            seen.add(key);
            list.push(entry);
          }
          nextProfile[category] = list;
        }
        nextProfile.updatedAt = today;
        await writeProfileTextUnlocked(serializeProfileMarkdown(nextProfile));
      } else {
        const settings = await readSettingsCachedUnlocked();
        nextProfile = {
          defaultDepth: clean.defaultDepth || current.defaultDepth,
          defaultStepMode: clean.defaultStepMode || current.defaultStepMode,
          createdAt: current.createdAt || today,
          updatedAt: today,
          skills: clean.categories.skills,
          projects: clean.categories.projects,
          sources: clean.categories.sources,
          mastered: clean.categories.mastered,
          weaknesses: clean.categories.weaknesses,
          history: clean.categories.history,
          habits: clean.categories.habits,
        };
        await writeProfileTextUnlocked(serializeProfileMarkdown(nextProfile));
        const bundleSettings = bundle.settings;
        if (bundleSettings && typeof bundleSettings === 'object' && !Array.isArray(bundleSettings)) {
          const nextSettings = { ...settings, compactThresholds: { ...settings.compactThresholds } };
          let touched = false;
          if (typeof bundleSettings.autoCompact === 'boolean') {
            nextSettings.autoCompact = bundleSettings.autoCompact;
            touched = true;
          }
          if (
            bundleSettings.compactThresholds &&
            typeof bundleSettings.compactThresholds === 'object' &&
            !Array.isArray(bundleSettings.compactThresholds)
          ) {
            for (const key of Object.keys(DEFAULT_THRESHOLDS)) {
              const v = bundleSettings.compactThresholds[key];
              if (Number.isInteger(v) && v > 0) {
                nextSettings.compactThresholds[key] = v;
                touched = true;
              }
            }
          }
          if (touched) await writeSettingsUnlocked(nextSettings);
        }
      }
      return { ok: true, mode, snapshot, summary, profile: nextProfile };
    });
  }

  // --- v1.2 lesson package export / import (CONTRACT §1.4) -----------------

  async function exportLessonPackage(lessonId) {
    if (!lessonId) throw new Error(`Lesson not found: ${lessonId}`);
    return withLocks([lessonPath(lessonId)], async () => {
      const lesson = await readLessonUnlocked(lessonId);
      if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
      return {
        kind: LESSON_PACKAGE_KIND,
        version: 1,
        exportedAt: nowIso(),
        lesson: sanitizeImportedLesson(lesson),
      };
    });
  }

  async function previewLessonPackageImport(pkg) {
    const clean = validateLessonPackage(pkg);
    return withLocks([indexPath], async () => {
      const index = await readIndexUnlocked();
      const ids = new Set(index.filter((item) => item && item.lessonId != null).map((item) => String(item.lessonId)));
      return { ok: true, summary: summarizeLessonPackage(clean, ids) };
    });
  }

  async function applyLessonPackageImport(args = {}) {
    const a = args && typeof args === 'object' && !Array.isArray(args) ? args : {};
    const mode = a.mode === undefined || a.mode === null || a.mode === '' ? 'copy' : a.mode;
    if (mode !== 'copy' && mode !== 'replace') {
      throw new Error(`无效的导入模式：${String(a.mode)}（只支持 copy / replace）`);
    }
    const clean = validateLessonPackage(a.package);
    const baseId = clean.lessonId || fallbackPackageLessonId(clean);
    return withLocks([lessonPath(baseId), indexPath, historyDir], async () => {
      const index = await readIndexUnlocked();
      const ids = new Set(index.filter((item) => item && item.lessonId != null).map((item) => String(item.lessonId)));
      const collision = ids.has(baseId);
      let targetId;
      let createdNew;
      if (mode === 'replace') {
        targetId = baseId;
        createdNew = !collision;
      } else {
        targetId = collision ? findFreeImportId(baseId, ids) : baseId;
        createdNew = true;
      }
      // Duplicate import ids are chosen under the index lock; archive whatever
      // is currently on disk under the target id before overwriting it.
      const existingTarget = await readLessonUnlocked(targetId);
      if (existingTarget) await archiveLessonUnlocked(existingTarget, targetId);

      let parentLessonId = clean.parentLessonId || null;
      if (parentLessonId && (!ids.has(parentLessonId) || parentLessonId === targetId)) parentLessonId = null;

      const now = nowIso();
      const lesson = {
        ...clean,
        lessonId: targetId,
        parentLessonId,
        title: clean.title || '未命名课程',
        depth: clean.depth || 'L2',
        projectType: clean.projectType || '',
        frameworkId: clean.frameworkId || null,
        branchAnchorQuote: clean.branchAnchorQuote || '',
        branchAnchorSection: clean.branchAnchorSection || '',
        circledPromptSummary: clean.circledPromptSummary || '',
        pitch: clean.pitch ?? null,
        overview: clean.overview ?? null,
        sections: clean.sections || [],
        principlesTable: clean.principlesTable || [],
        decisions: clean.decisions || [],
        glossary: clean.glossary || [],
        highlights: clean.highlights || [],
        quickNotes: clean.quickNotes || [],
        restateFeedbacks: clean.restateFeedbacks || {},
        termNotes: clean.termNotes || [],
        workbench: clean.workbench ?? null,
        createdAt: clean.createdAt || now,
        updatedAt: now,
        schemaVersion: 2,
      };
      await writeLessonUnlocked(lesson);
      await upsertIndexUnlocked(lesson);
      return { ok: true, lessonId: targetId, mode, createdNew };
    });
  }

  // --- learning frameworks (v1.5.0 CONTRACT §A2) ---------------------------
  // Built-ins always come first (fixed order: project, concept, book,
  // classroom) and are never read from disk; user frameworks live in
  // `<dataDir>/frameworks/<id>.json`. Every framework operation is serialized
  // on the frameworks-directory queue; per-file parse results are cached by
  // mtime+ctime+size so the buildState hot path only re-reads changed files.
  // A missing data/frameworks directory is normal: built-ins are still listed.

  const frameworkCache = new Map(); // file name -> { key, framework }
  const frameworkFilePath = (id) => path.join(frameworksDir, `${id}.json`);
  const frameworkCacheKey = (st) => `${st.mtimeMs}:${st.ctimeMs}:${st.size}`;

  // Reads + normalizes one user framework file. Returns null for a missing /
  // unreadable / broken file, an invalid framework, an id that does not match
  // the file name, or a file trying to claim a built-in id (built-ins win).
  async function readUserFrameworkFileUnlocked(filePath, expectedId) {
    let raw;
    try {
      raw = await fs.readFile(filePath, 'utf8');
    } catch {
      return null;
    }
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return null;
    }
    const { ok, framework } = normalizeFramework(parsed);
    if (!ok || !framework) return null;
    if (expectedId !== undefined && framework.id !== expectedId) return null;
    if (builtinFrameworkById(framework.id)) return null;
    framework.builtin = false;
    return framework;
  }

  // Unlocked list: callers hold the frameworks-directory queue (buildState
  // takes it in its own lock batch). Never throws for a missing directory or
  // bad files — those are simply skipped.
  async function listFrameworksUnlocked() {
    const out = BUILTIN_FRAMEWORK_IDS.map((id) => summarizeFramework(builtinFrameworkById(id)));
    const seen = new Set(out.map((item) => item.id));
    let names = [];
    try {
      names = await fs.readdir(frameworksDir);
    } catch {
      frameworkCache.clear();
      return out;
    }
    const nextCache = new Map();
    const userSummaries = [];
    for (const name of names) {
      if (typeof name !== 'string' || !name.endsWith('.json')) continue;
      const expectedId = name.slice(0, -5);
      // Only canonical `<id>.json` files are recognized (lowercase a-z0-9_-).
      if (!slugFrameworkId(expectedId) || slugFrameworkId(expectedId) !== expectedId) continue;
      if (seen.has(expectedId)) continue; // built-in id or duplicate: builtin/first wins
      const filePath = path.join(frameworksDir, name);
      let st;
      try {
        st = await fs.stat(filePath);
      } catch {
        continue;
      }
      if (!st.isFile()) continue;
      const key = frameworkCacheKey(st);
      const cached = frameworkCache.get(name);
      const framework =
        cached && cached.key === key ? cached.framework : await readUserFrameworkFileUnlocked(filePath, expectedId);
      if (!framework) continue;
      nextCache.set(name, { key, framework });
      if (seen.has(framework.id)) continue;
      seen.add(framework.id);
      userSummaries.push(summarizeFramework(framework));
    }
    // Drop cache entries for removed / broken files in one swap.
    frameworkCache.clear();
    for (const [name, entry] of nextCache) frameworkCache.set(name, entry);
    userSummaries.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    return out.concat(userSummaries);
  }

  async function listFrameworks() {
    return withLocks([frameworksDir], listFrameworksUnlocked);
  }

  async function getFramework(id) {
    const slug = slugFrameworkId(id);
    if (!slug) return null;
    const builtin = builtinFrameworkById(slug);
    if (builtin) return cloneFramework(builtin);
    return withLocks([frameworksDir], async () => {
      const name = `${slug}.json`;
      // Only the exact canonical `<id>.json` file counts: on case-insensitive
      // filesystems a `BadCase.json` must not make get('badcase') disagree
      // with listFrameworks(), which only recognizes canonical file names.
      let names = [];
      try {
        names = await fs.readdir(frameworksDir);
      } catch {
        return null;
      }
      if (!names.includes(name)) return null;
      const user = await readUserFrameworkFileUnlocked(frameworkFilePath(slug), slug);
      return user ? cloneFramework(user) : null;
    });
  }

  async function saveFramework(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new Error('框架无效：必须是 JSON 对象');
    }
    const id = slugFrameworkId(raw.id);
    if (!id) throw new Error('框架 id 不合法（需为 a-z0-9_-，且不超过 40 字）');
    if (builtinFrameworkById(id)) throw new Error('内置框架不可覆盖，请用新 id（可复制为新框架）');
    // Force the canonical id + builtin:false before normalizing; invalid input
    // throws the first warning and never writes a file.
    const { ok, framework: clean, warnings } = normalizeFramework({ ...raw, id, builtin: false });
    if (!ok || !clean) throw new Error(warnings[0] || '框架无效');
    const filePath = frameworkFilePath(id);
    const saved = await withLocks([frameworksDir], async () => {
      // Re-read inside the lock so concurrent saves keep the first createdAt.
      const existing = await readUserFrameworkFileUnlocked(filePath, id);
      const now = nowIso();
      const record = {
        ...clean,
        builtin: false,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      };
      await ensureDir(frameworksDir);
      await writeJsonFile(filePath, record);
      frameworkCache.delete(`${id}.json`);
      return record;
    });
    return { framework: cloneFramework(saved), warnings };
  }

  async function deleteFramework(id) {
    const slug = slugFrameworkId(id);
    if (slug && builtinFrameworkById(slug)) throw new Error('内置框架不可删除');
    if (!slug) return false;
    return withLocks([frameworksDir], async () => {
      const name = `${slug}.json`;
      // Same canonical-name rule as listFrameworks/getFramework, so a
      // non-canonical `BadCase.json` can never be deleted through `badcase`.
      let names = [];
      try {
        names = await fs.readdir(frameworksDir);
      } catch {
        frameworkCache.delete(name);
        return false;
      }
      if (!names.includes(name)) {
        frameworkCache.delete(name);
        return false;
      }
      const filePath = frameworkFilePath(slug);
      let st;
      try {
        st = await fs.stat(filePath);
      } catch {
        frameworkCache.delete(name);
        return false;
      }
      if (!st.isFile()) return false;
      await fs.rm(filePath, { force: true });
      frameworkCache.delete(name);
      return true;
    });
  }

  // --- buildState (CONTRACT §2.4) -------------------------------------------

  // Hot path of GET /state. One lock covers the state snapshot (index + profile
  // + metadata queues); the preferred lesson is read in parallel on its own
  // queue. Profile / index / current lesson are still read from disk every time
  // (the profile may be edited outside the store); settings, draft, snapshots
  // and the parsed archive come from the mtime/size-validated metadata caches.
  // Auto-compaction runs inside the same lock with the already-read profile, so
  // a normal buildState reads the profile once instead of three times.
  async function buildState(preferredLessonId) {
    // Speculative read: the preferred lesson id is known up front (benchmark /
    // client restore path), so its read overlaps the metadata reads below.
    const preferredPromise = preferredLessonId ? readLesson(preferredLessonId).catch(() => null) : null;

    let autoCompacted = null;
    const snapshot = await withLocks(
      [indexPath, profilePath, archivePath, settingsPath, draftPath, snapshotsDir, frameworksDir],
      async () => {
        // One parallel wave: raw index + raw profile + metadata freshness keys.
        const [lessonsIndex, profileInfo, settingsKey, draftKey, archiveKey, snapsKey, frameworks] = await Promise.all([
          readIndexUnlocked(),
          readProfileRawInfoUnlocked(),
          fileStatKey(settingsPath),
          fileStatKey(draftPath),
          fileStatKey(archivePath),
          fileStatKey(snapshotsDir),
          listFrameworksUnlocked(),
        ]);
        let settings = await settingsFromCacheUnlocked(settingsKey);
        const profileDraft = await draftFromCacheUnlocked(draftKey);
        let archiveProfile = await archiveFromCacheUnlocked(archiveKey);
        let snapshots = await snapshotsFromCacheUnlocked(snapsKey);

        let profile = parseProfileMarkdown(profileInfo.raw);
        let profileBytes = profileInfo.exists ? Buffer.byteLength(profileInfo.raw, 'utf8') : 0;

        // Auto-compaction: same threshold + 24h gate as maybeAutoCompact().
        if (
          settings.autoCompact === true &&
          isOverThreshold(countProfile(profile), profileBytes, settings.compactThresholds)
        ) {
          const lastAt = settings.profileAutoCompactAt ? Date.parse(settings.profileAutoCompactAt) : NaN;
          const gateOpen = !(Number.isFinite(lastAt) && Date.now() - lastAt <= AUTO_COMPACT_INTERVAL_MS);
          if (gateOpen) {
            try {
              const { plan, settings: nextSettings } = await applyAutoCompactUnlocked(
                settings,
                profile,
                profileInfo.exists ? profileInfo.raw : serializeProfileMarkdown(emptyProfile()),
                profileBytes,
                archiveProfile
              );
              autoCompacted = plan.stats;
              profile = plan.nextProfile;
              profileBytes = plan.stats.afterBytes;
              settings = nextSettings;
              if (plan.archiveDirty) archiveProfile = plan.archiveNext;
              snapshots = await snapshotsFromCacheUnlocked(await fileStatKey(snapshotsDir));
            } catch {
              // Auto-compaction is best-effort: re-read whatever is on disk now
              // and return the state with autoCompacted = null.
              autoCompacted = null;
              const again = await readProfileRawInfoUnlocked();
              if (again.exists) {
                profile = parseProfileMarkdown(again.raw);
                profileBytes = Buffer.byteLength(again.raw, 'utf8');
              }
              settings = await readSettingsCachedUnlocked();
              archiveProfile = await readArchiveCachedUnlocked();
              snapshots = await snapshotsFromCacheUnlocked(await fileStatKey(snapshotsDir));
            }
          }
        }

        const counts = countProfile(profile);
        return {
          lessonsIndex,
          profile,
          settings: cloneSettingsValue(settings),
          profileDraft,
          snapshots,
          frameworks,
          profileStats: {
            counts,
            bytes: profileBytes,
            archiveCounts: countProfile(archiveProfile),
            lastCompactAt: settings.profileAutoCompactAt || null,
            overThreshold: isOverThreshold(counts, profileBytes, settings.compactThresholds),
          },
        };
      }
    );

    let currentLesson = null;
    if (preferredPromise) currentLesson = await preferredPromise;
    if (!currentLesson && snapshot.lessonsIndex.length > 0) {
      currentLesson = await readLesson(snapshot.lessonsIndex[0].lessonId);
    }
    return {
      currentLesson,
      lessonsIndex: snapshot.lessonsIndex,
      profile: snapshot.profile,
      profilePath,
      settings: snapshot.settings,
      profileStats: snapshot.profileStats,
      frameworks: snapshot.frameworks,
      usageStats: summarizeUsageStats(snapshot.lessonsIndex),
      profileDraft: snapshot.profileDraft,
      snapshots: snapshot.snapshots,
      autoCompacted,
    };
  }

  return {
    // paths
    dataDir,
    frameworksDir,
    profilePath,
    notesDir,
    settingsPath,
    archivePath,
    snapshotsDir,
    draftPath,
    trashDir,
    historyDir,
    // reads
    readIndex,
    readLesson,
    listFileLinkUris,
    readProfile,
    readProfileRaw,
    readSettings,
    getProfileStats,
    computeUsageStats,
    buildState,
    // v1.5.0 learning frameworks
    listFrameworks,
    getFramework,
    saveFramework,
    deleteFramework,
    // lessons
    saveLesson,
    saveWorkbench,
    addQuickNote,
    recordRestateFeedback,
    saveHighlights,
    upsertTermNotes,
    updateSection,
    deleteLesson,
    restoreLesson,
    exportNote,
    contentSignature,
    sanitizeImportedLesson,
    // v1.2 lesson versions
    listLessonVersions,
    restoreLessonVersion,
    // v1.2 export dir
    resolveExportDir,
    // v1.2 profile bundle
    exportProfileBundle,
    previewProfileImport,
    applyProfileImport,
    // v1.2 lesson package
    exportLessonPackage,
    previewLessonPackageImport,
    applyLessonPackageImport,
    // profile
    updateProfile,
    compactProfile,
    maybeAutoCompact,
    updateSettings,
    listSnapshots,
    restoreSnapshot,
    readProfileDraft,
    saveProfileDraft,
    discardProfileDraft,
    applyProfileDraft,
  };
}
