// v1.5.0 CONTRACT §A1 — learning frameworks ("teaching method templates").
// Pure functions + the four built-in frameworks only: no filesystem, no locks.
// lib/store.js owns the `<dataDir>/frameworks/*.json` persistence, the
// in-process queues and the mtime/size cache.

import { charLen, sliceChars } from './profile.js';

// Subject kinds a framework can be written for. `other` is the fallback for
// custom frameworks that do not fit project / concept / book / classroom.
export const FRAMEWORK_SUBJECT_KINDS = ['project', 'concept', 'book', 'classroom', 'other'];

export const FRAMEWORK_LIMITS = Object.freeze({
  id: 40,
  name: 30,
  icon: 8,
  description: 80,
  guide: 6000,
  stages: 8,
  stageName: 20,
  stageGoal: 80,
});

const FRAMEWORK_ID_RE = /^[a-z0-9_-]+$/;
const FRAMEWORK_DEPTHS = ['L1', 'L2', 'L3', 'L4'];
const DEFAULT_ICON = '💡';
const DEFAULT_DEPTH = 'L2';
const BUILTIN_IDS = ['project', 'concept', 'book', 'classroom'];
const BUILTIN_ID_SET = new Set(BUILTIN_IDS);

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

function stringField(value) {
  return typeof value === 'string' ? value.trim() : '';
}

// ISO timestamp passthrough: only a trim'd, parseable string survives.
function isoOrNull(value) {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  if (!text || !Number.isFinite(Date.parse(text))) return null;
  return text;
}

/**
 * Canonical framework id: trimmed, lower-cased, then strictly validated as
 * `a-z0-9_-` with at most 40 chars. Anything else (empty, spaces, dots,
 * slashes, CJK, too long) becomes ''. Uppercase input is accepted and lowered.
 */
export function slugFrameworkId(raw) {
  if (raw == null) return '';
  if (typeof raw !== 'string' && typeof raw !== 'number') return '';
  const slug = String(raw).trim().toLowerCase();
  if (!slug || slug.length > FRAMEWORK_LIMITS.id) return '';
  if (!FRAMEWORK_ID_RE.test(slug)) return '';
  return slug;
}

// ---------------------------------------------------------------------------
// built-in frameworks (CONTRACT §A1): 4 complete, executable teaching methods.
// `guide` is 300–600 chars and tells the AI how to write pitch / overview /
// sections (the custom_learning_render structure); `stages` are the ~6 topic
// beats the sections should follow.
// ---------------------------------------------------------------------------

export const BUILTIN_FRAMEWORKS = [
  {
    id: 'project',
    icon: '🧭',
    name: '项目拆解',
    subjectKind: 'project',
    defaultDepth: 'L2',
    description: '把一个真实项目或代码库讲透：先看懂能干嘛，再逐块拆原理，最后落到读写与验收。',
    guide:
      '默认按「客户钩子 → 全景主线 → 模块拆解 → 读/写/风险 → 复验」这条线起手——不是硬模具，可按项目本身合并、跳过或重排，别为凑 stage 造空节。pitch 先讲以前哪儿烦、这东西帮你干什么，再给 1–4 个真的直观好处（默认 3 个左右；凑不出就少写，同一件事别换皮重复），不堆术语。overview 用一句话总结加 2–6 步分步图解，把用户从现状带到结果；storySteps 串起一条真实主线，firstPrinciples 点出 1–3 条最关键的底层逻辑。开头别急着贴目录，先用一个用户熟悉的场景说明它在哪儿被用到；模块多的时候先给一张清单，再逐块展开，别让用户迷路。sections 按真实模块、文件或流程切块，每块先答「它解决什么问题」，再讲怎么实现；需要时讲清输入是什么、做了什么处理、输出给谁（不必每块都套三格，有的模块一句话带过就行），配 visualSteps 或 keyPoints，涉及代码时写清读什么、改什么、数据怎么流。principlesTable 把底层逻辑对到用户自己的项目里；有取舍时用 decisions 讲清备选和理由（两表按需选，不必都写）。最后用 workbench 的 review 视图列出验收项、风险和对应测试：验收项要能勾选、能复现，别写空话，教用户自己能复验。L1 只讲主线与最小可跑路径，L3/L4 再补实现细节与边界。',
    stages: [
      { name: '客户钩子', goal: '用 30 秒客户视角讲清它以前哪儿烦、现在能帮你干什么，给 1–4 个真的直观好处（凑不出就少写，不堆术语）。' },
      { name: '全景主线', goal: '用一句话总结和 2–6 步图解，把用户从现状带到结果，并点出关键底层逻辑。' },
      { name: '模块拆解', goal: '按真实模块或流程切块，每块讲清它解决什么问题、怎么实现、数据怎么流。' },
      { name: '读与写', goal: '指明要读哪些文件/接口、要改哪些地方，给出最小可跑路径与代码出入点。' },
      { name: '风险与取舍', goal: '列出关键决策的备选与权衡，标出容易踩的坑、边界条件和失败模式。' },
      { name: '验收复验', goal: '用 review 工作台给出验收项、风险和对应测试，让用户能自己复验结果。' },
    ],
    builtin: true,
  },
  {
    id: 'concept',
    icon: '💡',
    name: '概念速学',
    subjectKind: 'concept',
    defaultDepth: 'L2',
    description: '把一个概念从钩子讲到自测：先给直觉和类比，再讲机制、例子与反例、常见误区。',
    guide:
      '默认按「钩子 → 一句话直觉 → 为什么需要 → 机制/类比 → 例子与反例 → 常见误区 → 自测」这条线起手——不是硬模具，可按概念本身合并、跳过或加块。pitch 用日常槽点开场，说清学会这个概念能解决什么、给 1–4 个真的直观好处（默认 3 个左右，不凑数）。overview 的 oneLiner 最好是一句人话直觉，不出现没解释的术语；visualSteps 用 2–5 步把机制画成能跟着走的流程（够用就好，不需要图解时可不配），storySteps 讲清它怎么起作用。sections 先从「为什么需要它」讲起：没有它时怎么办、卡在哪；再讲核心机制，先给生活类比，再对到正式定义；讲类比时要说明它哪里像、哪里不像，避免用户把比喻当定义。出现公式或符号时逐个解释含义和单位，再代一个小数字算一遍。再给正例和反例（简单概念可只要正例），说清边界条件。glossary 只收真正的前置术语，用直觉、为何需要、在哪儿用讲透；principlesTable 或 decisions 按需对比相近概念与取舍。最后加自测：1–3 道能马上检验是否真懂的问题，不要考背诵，要考「换个场景还会不会用」，并附答案思路。L1 只留直觉与例子，L3/L4 再补机制细节与边界。',
    stages: [
      { name: '钩子', goal: '用日常槽点或反常识问题抓住注意力，说清学会它能解决什么。' },
      { name: '一句话直觉', goal: '用一句不含未解释术语的人话，说清它到底是什么。' },
      { name: '为什么需要', goal: '讲清没有它时怎么办、卡在哪，以及它出现的动机。' },
      { name: '机制与类比', goal: '先给生活类比，再对到正式定义，用 2–5 步图解机制怎么运转（够用就好）。' },
      { name: '例子与反例', goal: '正例、反例各一个（简单概念可只要正例），说清边界条件与相近概念的区别。' },
      { name: '误区与自测', goal: '列出常见误区，给 1–3 道自测题和答案思路，检验是否真懂。' },
    ],
    builtin: true,
  },
  {
    id: 'book',
    icon: '📖',
    name: '书/章节精读',
    subjectKind: 'book',
    defaultDepth: 'L2',
    description: '精读一本书或一章：先画全书地图，再拆章节主线、论点与证据，最后落到行动与延伸。',
    guide:
      '默认按「全书/本章地图 → 章节主线 → 核心论点与证据 → 关键概念 → 行动/延伸」这条线起手——不是硬模具，可按书或章节合并、跳过或重排。pitch 先回答这本书或这章想解决什么问题、读完能带走什么，给 1–4 个真的具体好处（默认 3 个左右，不凑数）；读之前先让用户带着一个问题进入，读完之后回头回答它。overview 先画全书或本章地图：visualSteps 按章节或论证阶段列出「这一站讲什么、为什么排在这里」，storySteps 串出作者的主线；只精读一章时，要说明它在全书中的位置。sections 按章节或论证单元切块，每块写清核心论点、作者用了哪些证据/案例/数据、论证怎么一步步成立，并区分「作者说的」和「我的评价」。引用原文时保留页码或章节位置，方便回查；作者举的反例和让步也要讲，别只挑结论。长论证的块尾可以用一句话把论点接回主线（不必每块都写），让用户随时知道读到哪了。glossary 收关键术语与作者自造词；principlesTable 或 decisions 整理核心主张与常见反驳。最后落回行动：1–3 条可立刻试的做法（不凑数）、1 个延伸阅读或对照材料（可选），以及 1–3 道检验是否读懂的自测题。不要只做章节摘要，要教用户怎么读、怎么质疑。',
    stages: [
      { name: '全书/本章地图', goal: '画出全书或本章结构，说清每章讲什么、为什么这样排、这章在全书的位置。' },
      { name: '章节主线', goal: '串起作者的论证主线：从什么问题出发，经过哪些阶段，最后得出什么。' },
      { name: '核心论点与证据', goal: '逐块提炼核心论点、证据/案例/数据，区分作者说的与我的评价。' },
      { name: '关键概念', goal: '收关键术语和作者自造词，用直觉、为何需要、在哪儿用讲透。' },
      { name: '行动清单', goal: '给出 1–3 条可立刻试的做法，把书里的方法对到用户自己的场景。' },
      { name: '延伸与自测', goal: '推荐延伸阅读或对照材料（可选），给 1–3 道检验是否读懂的自测题。' },
    ],
    builtin: true,
  },
  {
    id: 'classroom',
    icon: '🏫',
    name: '课堂/教材伴学',
    subjectKind: 'classroom',
    defaultDepth: 'L2',
    description: '跟着课堂或教材学一节：先定位大纲，再逐节讲要点、例题与易错，最后复习自测。',
    guide:
      '默认按「大纲定位 → 逐节要点 → 例题/易错 → 复习自测」这条线起手——不是硬模具，可按这堂课或这节教材合并、跳过或加块。pitch 先说清这块内容在课程或考试里的分量：学完能听懂哪类题、解决什么问题，给 1–4 个真的直观好处（默认 3 个左右，不凑数）。先问用户学到哪、考什么，再决定详略；没学过的先修补前置知识。overview 先放课程大纲或教材目录的位置图，标出本节与前后章节的依赖：先修什么、后面接什么；再用 storySteps 串起本节的知识主线。sections 按知识点或教材小节切分，每块讲清定义、公式/规则从哪来、适用条件；重点块配 1 个例题走完步骤（不必每块都配，没难度的知识点可以省）；例题要给思路，不只给答案，把已知、所求、用了哪条规则分开写，答案后面给检验步骤。用 visualSteps 展示解题或推导过程，keyPoints 标出易错点：哪一步容易漏、哪个条件容易看反。glossary 收本节新术语和符号；principlesTable 可做公式、定理的适用条件对照。最后给 1–3 道由易到难的自测题（含答案与易错提示）和一份复习清单，错题要指出对应哪个知识点。L1/L2 以听懂、做对基础题为主，L3/L4 再补推导与变式。',
    stages: [
      { name: '大纲定位', goal: '标出本节在课程/教材中的位置：先修什么、后面接什么、考试怎么考。' },
      { name: '逐节要点', goal: '按知识点或教材小节讲清定义、规则从哪来、适用条件。' },
      { name: '例题演示', goal: '重点知识点配 1 道例题，用分步图解走完思路，不只给答案（不必每个要点都配）。' },
      { name: '易错提醒', goal: '标出容易漏的步骤、容易看反的条件和典型错误解法。' },
      { name: '复习自测', goal: '给 1–3 道自测题（含答案与易错提示）和一份复习清单。' },
      { name: '变式拓展', goal: '给 1–2 道变式或综合题（可选），说明它和后续章节/其他知识点的联系。' },
    ],
    builtin: true,
  },
];

// Deep-freeze the built-in table so no caller can mutate the shared templates.
function deepFreeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze(value[key]);
  }
  return value;
}
deepFreeze(BUILTIN_FRAMEWORKS);
deepFreeze(FRAMEWORK_SUBJECT_KINDS);

// Normalized copies of the built-ins (so list/get always return a full,
// uniform framework shape with createdAt/updatedAt = null). Deep-cloned on
// every read so callers can never poison the shared originals.
const BUILTIN_FRAMEWORKS_BY_ID = new Map(
  BUILTIN_FRAMEWORKS.map((fw) => {
    const norm = normalizeFramework(fw);
    return [fw.id, norm.framework];
  })
);

// ---------------------------------------------------------------------------
// normalizeFramework / summarizeFramework
// ---------------------------------------------------------------------------

/**
 * Pure whitelist/cap normalizer for a learning framework (CONTRACT §A1).
 * Never throws. `ok` is false for a non-object, an invalid/missing id, an
 * empty name or an empty guide; over-limit optional fields are clipped and
 * each such change pushes a Chinese warning.
 *
 * Returned shape:
 *   { id, name, icon, description, subjectKind, defaultDepth, guide,
 *     stages: [{ name, goal }], builtin, createdAt, updatedAt }
 */
export function normalizeFramework(raw) {
  const warnings = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, framework: null, warnings: ['框架无效：必须是 JSON 对象'] };
  }

  const id = slugFrameworkId(raw.id);
  if (!id) {
    return {
      ok: false,
      framework: null,
      warnings: ['框架 id 不合法（需为 a-z0-9_-，且不超过 40 字）'],
    };
  }

  let name = stringField(raw.name);
  if (!name) {
    return { ok: false, framework: null, warnings: ['框架 name 不能为空'] };
  }
  if (charLen(name) > FRAMEWORK_LIMITS.name) {
    name = sliceChars(name, FRAMEWORK_LIMITS.name);
    warnings.push(`框架 name 超过 ${FRAMEWORK_LIMITS.name} 字，已截断`);
  }

  let guide = stringField(raw.guide);
  if (!guide) {
    return { ok: false, framework: null, warnings: ['框架 guide 不能为空（写清教学步骤）'] };
  }
  if (charLen(guide) > FRAMEWORK_LIMITS.guide) {
    guide = sliceChars(guide, FRAMEWORK_LIMITS.guide);
    warnings.push(`框架 guide 超过 ${FRAMEWORK_LIMITS.guide} 字，已截断`);
  }

  // icon: optional, defaults to 💡; never empty.
  let icon = DEFAULT_ICON;
  if (raw.icon !== undefined && raw.icon !== null) {
    if (typeof raw.icon !== 'string') {
      warnings.push('框架 icon 不是字符串，已使用默认 💡');
    } else {
      const rawIcon = raw.icon.trim();
      if (rawIcon) {
        if (charLen(rawIcon) > FRAMEWORK_LIMITS.icon) {
          icon = sliceChars(rawIcon, FRAMEWORK_LIMITS.icon);
          warnings.push(`框架 icon 超过 ${FRAMEWORK_LIMITS.icon} 字，已截断`);
        } else {
          icon = rawIcon;
        }
      }
    }
  }

  let description = stringField(raw.description);
  if (charLen(description) > FRAMEWORK_LIMITS.description) {
    description = sliceChars(description, FRAMEWORK_LIMITS.description);
    warnings.push(`框架 description 超过 ${FRAMEWORK_LIMITS.description} 字，已截断`);
  }

  let subjectKind = 'other';
  const kindRaw = stringField(raw.subjectKind);
  if (FRAMEWORK_SUBJECT_KINDS.includes(kindRaw)) {
    subjectKind = kindRaw;
  } else if (kindRaw) {
    warnings.push(`框架 subjectKind「${kindRaw}」未知，已按 other 处理`);
  }

  let defaultDepth = DEFAULT_DEPTH;
  const depthRaw = stringField(raw.defaultDepth);
  if (FRAMEWORK_DEPTHS.includes(depthRaw)) {
    defaultDepth = depthRaw;
  } else if (depthRaw) {
    warnings.push(`框架 defaultDepth「${depthRaw}」非法（只支持 L1–L4），已按 L2 处理`);
  }

  const stages = [];
  if (raw.stages !== undefined && raw.stages !== null && !Array.isArray(raw.stages)) {
    warnings.push('框架 stages 不是数组，已忽略');
  }
  for (const item of Array.isArray(raw.stages) ? raw.stages : []) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      warnings.push('框架 stages 中存在非对象条目，已跳过');
      continue;
    }
    let stageName = stringField(item.name);
    if (!stageName) {
      warnings.push('框架 stages 中存在 name 为空的阶段，已跳过');
      continue;
    }
    if (stages.length >= FRAMEWORK_LIMITS.stages) {
      warnings.push(`框架 stages 超过上限 ${FRAMEWORK_LIMITS.stages} 个，已截断`);
      break;
    }
    if (charLen(stageName) > FRAMEWORK_LIMITS.stageName) {
      stageName = sliceChars(stageName, FRAMEWORK_LIMITS.stageName);
      warnings.push(`阶段 name 超过 ${FRAMEWORK_LIMITS.stageName} 字，已截断`);
    }
    let goal = stringField(item.goal);
    if (charLen(goal) > FRAMEWORK_LIMITS.stageGoal) {
      goal = sliceChars(goal, FRAMEWORK_LIMITS.stageGoal);
      warnings.push(`阶段「${stageName}」的 goal 超过 ${FRAMEWORK_LIMITS.stageGoal} 字，已截断`);
    }
    stages.push({ name: stageName, goal });
  }

  // `builtin` is kept from a boolean on the input, and built-in ids are always
  // builtin (a file claiming to be `project` can never turn it into a custom).
  const builtin = raw.builtin === true || BUILTIN_ID_SET.has(id);

  return {
    ok: true,
    framework: {
      id,
      name,
      icon,
      description,
      subjectKind,
      defaultDepth,
      guide,
      stages,
      builtin,
      createdAt: isoOrNull(raw.createdAt),
      updatedAt: isoOrNull(raw.updatedAt),
    },
    warnings,
  };
}

/**
 * Summary shape used by `/state` and the framework pickers:
 * `{ id, name, icon, description, subjectKind, defaultDepth, builtin }`.
 * Tolerant of raw / already-normalized input: it normalizes when possible and
 * falls back to clipping the individual fields when required ones are missing.
 */
export function summarizeFramework(fw) {
  const { ok, framework } = normalizeFramework(fw);
  if (ok && framework) {
    return {
      id: framework.id,
      name: framework.name,
      icon: framework.icon,
      description: framework.description,
      subjectKind: framework.subjectKind,
      defaultDepth: framework.defaultDepth,
      builtin: framework.builtin,
    };
  }
  const raw = fw && typeof fw === 'object' && !Array.isArray(fw) ? fw : {};
  const id = slugFrameworkId(raw.id);
  const kindRaw = stringField(raw.subjectKind);
  const depthRaw = stringField(raw.defaultDepth);
  const iconRaw = stringField(raw.icon);
  return {
    id,
    name: sliceChars(stringField(raw.name), FRAMEWORK_LIMITS.name),
    icon: iconRaw ? sliceChars(iconRaw, FRAMEWORK_LIMITS.icon) : DEFAULT_ICON,
    description: sliceChars(stringField(raw.description), FRAMEWORK_LIMITS.description),
    subjectKind: FRAMEWORK_SUBJECT_KINDS.includes(kindRaw) ? kindRaw : 'other',
    defaultDepth: FRAMEWORK_DEPTHS.includes(depthRaw) ? depthRaw : DEFAULT_DEPTH,
    builtin: raw.builtin === true || BUILTIN_ID_SET.has(id),
  };
}

// Internal helpers shared with lib/store.js (not part of the public contract):
// ordered built-in ids and the normalized built-in table.
export const BUILTIN_FRAMEWORK_IDS = Object.freeze([...BUILTIN_IDS]);
export function builtinFrameworkById(id) {
  return BUILTIN_FRAMEWORKS_BY_ID.get(id) || null;
}
export function cloneFramework(framework) {
  if (!framework || typeof framework !== 'object') return framework;
  try {
    return structuredClone(framework);
  } catch {
    return {
      ...framework,
      stages: Array.isArray(framework.stages) ? framework.stages.map((s) => ({ ...s })) : [],
    };
  }
}
