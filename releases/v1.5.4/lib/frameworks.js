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
    description: '把一个真实项目或代码库讲透：先看懂能干嘛，再逐块拆原理，最后落到读写与风险。',
    guide:
      '默认按「客户钩子 → 全景主线 → 模块拆解 → 读/写与风险 → 自验」起手——不是硬模具，可按项目本身合并、跳过或重排，别为凑 stage 造空节。面向新手时 pitch 先讲以前哪儿烦、这东西帮你干什么，再给 1–4 个真的直观好处（凑不出就少写，别换皮重复）；熟手或 L3/L4 可精简开场。overview 用一句话总结加 2–6 步分步图解带出主线，storySteps 串起真实过程，firstPrinciples 按需点出 1–3 条底层逻辑。别急着贴目录，先用一个熟悉场景说清它在哪儿用到；模块多时先给张清单防迷路。sections 按真实模块、文件或流程切块，每块围绕真实模块或流程展开，重点讲清它做什么、怎么运转、数据怎么流（需要时交代输入/处理/输出，不必每块都套三格）；有源码时指明读写入口，配 visualSteps 或 keyPoints 够用就好。principlesTable 与 decisions 按需选，不必都写。结尾可点出读者能自行复验的关键检查点与风险（不必自动生成工作台，需要正式项目验收时再单独开验收视图）。L1 只讲主线与最小可跑路径，L3/L4 再补实现细节与边界。',
    stages: [
      { name: '客户钩子', goal: '用 30 秒客户视角讲清它以前哪儿烦、现在能帮你干什么，给 1–4 个真的直观好处（不堆术语）。' },
      { name: '全景主线', goal: '用一句话总结和 2–6 步图解，把用户从现状带到结果，按需点出关键底层逻辑。' },
      { name: '模块拆解', goal: '按真实模块或流程切块，重点讲清做什么、怎么运转、数据怎么流。' },
      { name: '读与写', goal: '有真实代码时指明要读/改的入口与最小可跑路径；无源码方案拆解则讲清关键数据流与约束。' },
      { name: '风险与取舍', goal: '列出关键决策的备选与权衡，标出容易踩的坑、边界条件和失败模式。' },
      { name: '验收复验', goal: '点出关键检查点与自验方法（需要正式验收时再单独开项目验收视图）。' },
    ],
    builtin: true,
  },
  {
    id: 'concept',
    icon: '💡',
    name: '概念速学',
    subjectKind: 'concept',
    defaultDepth: 'L2',
    description: '把一个概念从直觉讲透：讲清为什么需要、核心机制、例子与边界，适合时配自测。',
    guide:
      '默认按「钩子 → 一句话直觉 → 为什么需要 → 机制与类比 → 例子与反例 → 误区与自测」起手——不是硬模具，可按概念本身合并、跳过或加块。pitch 用日常槽点或反常识问题开场，说清学会它能解决什么，可给 1–4 个真的直观好处（不凑数）。overview 的 oneLiner 尽量是一句人话直觉；visualSteps 用 2–5 步把机制画成流程（够用就好，不需要图解时可不配），storySteps 按需串起运转过程。sections 先讲「为什么需要它」：没有它时卡在哪；讲核心机制时，直白人话能说透就直接说，确实抽象时再举一个贴切的生活例子或类比搭桥（顺手点明哪里像、哪里不像，别把比喻当定义）。遇到读者可能陌生的符号或复杂公式时再补直觉含义，必要时可代个小数字带一遍。再给正例和反例（简单概念可只要正例），说清边界条件。glossary 只收真正的前置术语；principlesTable 或 decisions 按需对比相近概念与取舍。适合巩固时，可附 1–3 道迁移自测题和答案思路，考「换个场景还会不会用」而非背诵。L1 只留直觉与例子，L3/L4 再补机制细节与边界。',
    stages: [
      { name: '钩子', goal: '用日常槽点或反常识问题抓住注意力，说清学会它能解决什么。' },
      { name: '一句话直觉', goal: '用一句不含未解释术语的人话，说清它到底是什么。' },
      { name: '为什么需要', goal: '讲清没有它时怎么办、卡在哪，以及它出现的动机。' },
      { name: '机制与类比', goal: '讲清核心机制如何运转：直白能说透就直说，确实抽象时再配贴切生活类比并点清边界。' },
      { name: '例子与反例', goal: '正例、反例各一个（简单概念可只要正例），说清边界条件与相近概念的区别。' },
      { name: '误区与自测', goal: '列出常见误区；适合巩固时附 1–3 道迁移自测题和答案思路。' },
    ],
    builtin: true,
  },
  {
    id: 'book',
    icon: '📖',
    name: '书/章节精读',
    subjectKind: 'book',
    defaultDepth: 'L2',
    description: '精读一本书或一章：先画地图与主线，再按书的类型拆论点、脉络或洞见，按需延伸。',
    guide:
      '默认按「全书/本章地图 → 章节主线 → 核心内容 → 关键概念 → 行动/延伸」起手——不是硬模具，可按书的类型合并、跳过或重排。pitch 先说这本书或这章在聊什么、读完能带走什么，给 1–4 个真的具体好处（不凑数）。overview 先画全书或本章地图：visualSteps 按章节或阶段标出位置与作用，storySteps 串起主线；只精读一章时交代它在全书里的位置。sections 按书的类型灵活切块：偏论证的书重点拆核心论点、证据/案例与局限（区分「作者说的」和「我的评价」，保留页码或章节位置方便回查）；偏方法论的书可落到 1–3 条可立刻试的行动做法；偏叙事或理论的书重点讲清脉络、关键概念与洞见，不必硬凑行动清单或固定反问。长论证的块尾可顺手把论点接回主线，不必每块都写。glossary 收关键术语与作者自造词；principlesTable 或 decisions 按需整理核心主张与反驳。延伸阅读或对照材料、1–3 道检验理解的自测题均按需补充。别只做章节摘要，帮读者看清作者怎么想、哪里值得质疑。',
    stages: [
      { name: '全书/本章地图', goal: '画出全书或本章结构，说清各部分讲什么、这章在全书的位置。' },
      { name: '章节主线', goal: '串起作者的写作或论证主线：从什么问题出发，走向什么结论。' },
      { name: '核心内容', goal: '按书的类型切块：论证类拆论点与证据，叙事/理论类讲清脉络与核心洞见。' },
      { name: '关键概念', goal: '收关键术语和作者自造词，用直白人话讲透它在书里的含义。' },
      { name: '行动清单', goal: '方法论或实操类书籍可给 1–3 条可立刻试的做法；其他类型可跳过或改为启发总结。' },
      { name: '延伸与自测', goal: '按需推荐延伸阅读或对照材料，附 1–3 道检验理解的自测题。' },
    ],
    builtin: true,
  },
  {
    id: 'classroom',
    icon: '🏫',
    name: '课堂/教材伴学',
    subjectKind: 'classroom',
    defaultDepth: 'L2',
    description: '跟着课堂、教材或一次分享学一节：定位大纲，讲清要点、案例/例题与易错，按需复习自测。',
    guide:
      '默认按「大纲定位 → 逐节要点 → 案例/例题与易错 → 复习自测」起手——不是硬模具，可按这堂课、教材或分享内容合并、跳过或加块。pitch 先说清这块内容在课程或知识体系里的分量，给 1–4 个真的直观好处（不凑数）。结合用户画像或上下文判断当前基础，必要时先补齐前置知识（别一上来停下来盘问考什么）。overview 先放课程大纲或知识位置图，标出先修与后续依赖，再用 storySteps 串起本节主线。sections 按知识点或小节讲清定义、规则来龙去脉与适用条件；涉及推导或计算题时，给重点知识点配 1 道例题拆清思路与检验步骤（不必每块都配），可用 visualSteps 展示推导过程；概念课或技术分享则侧重真实案例、常见误解与关键要点，keyPoints 标出易错点。glossary 收本节新术语和符号；principlesTable 可做公式或规则适用条件对照。适合巩固时附 1–3 道由易到难的自测题（含思路与易错提示）和简短复习清单。L1/L2 以听懂基础为主，L3/L4 再补推导与变式。',
    stages: [
      { name: '大纲定位', goal: '标出本节在课程/教材或知识体系中的位置：先修什么、后面接什么、重点在哪。' },
      { name: '逐节要点', goal: '按知识点或教材小节讲清定义、规则来龙去脉与适用条件。' },
      { name: '例题演示', goal: '涉及计算/推导或重点难点时配例题拆清思路；概念课或分享可换为典型案例。' },
      { name: '易错提醒', goal: '标出容易漏的步骤、容易看反的条件和典型误解。' },
      { name: '复习自测', goal: '适合巩固时给 1–3 道自测题（含思路与易错提示）和简短复习清单。' },
      { name: '变式拓展', goal: '按需给 1–2 道变式或综合题，说明它和后续章节或其他知识点的联系。' },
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
