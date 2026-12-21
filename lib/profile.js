// Pure helpers for the learner profile: text normalization, markdown
// parse/serialize and the knowledge-map compaction plan.
// No filesystem / locking here — lib/store.js owns paths, queues and snapshots.

import { createHash } from 'node:crypto';

export const PROFILE_CATEGORIES = ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'history', 'habits'];
export const DRAFT_CATEGORIES = ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits'];

// v1.5.1 CONTRACT §A1 — accepted-learning habits are short plain strings:
// at most 40 code points each and at most 20 kept in the profile.
export const HABITS_MAX = 20;
export const HABITS_ENTRY_MAX_CHARS = 40;

export const DEFAULT_THRESHOLDS = Object.freeze({
  skills: 30,
  projects: 30,
  sources: 40,
  mastered: 60,
  weaknesses: 20,
  history: 50,
  habits: 15,
  profileBytes: 8000,
});

export const DEFAULT_SETTINGS = Object.freeze({
  schemaVersion: 1,
  autoCompact: true,
  compactThresholds: DEFAULT_THRESHOLDS,
  profileAutoCompactAt: null,
  exportDir: null,
});

export const AUTO_COMPACT_INTERVAL_MS = 24 * 60 * 60 * 1000;

export function pad2(n) {
  return String(n).padStart(2, '0');
}

export function todayStr(d = new Date()) {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function nowIso() {
  return new Date().toISOString();
}

export function sha256Hex(text) {
  return createHash('sha256').update(String(text == null ? '' : text), 'utf8').digest('hex');
}

export function charLen(str) {
  return Array.from(String(str == null ? '' : str)).length;
}

// Truncate by code points so a CJK / emoji character is never cut in half.
export function sliceChars(str, max) {
  const text = String(str == null ? '' : str);
  const chars = Array.from(text);
  if (chars.length <= max) return text;
  return chars.slice(0, max).join('');
}

// --- shared text tools (must stay byte-identical to the client copy) --------

export function normalizeText(s) {
  return String(s == null ? '' : s)
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeTerm(s) {
  return normalizeText(s).replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').toLowerCase();
}

// --- profile markdown (v1 format, unchanged) --------------------------------

export function escapeCell(str) {
  return String(str || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

export function emptyProfile() {
  const today = todayStr();
  return {
    defaultDepth: 'L2 原理通俗版',
    defaultStepMode: 'step',
    createdAt: today,
    updatedAt: today,
    skills: [],
    projects: [],
    sources: [],
    mastered: [],
    weaknesses: [],
    history: [],
    habits: [],
  };
}

export function parseProfileMarkdown(md) {
  const profile = emptyProfile();
  if (!md || typeof md !== 'string') return profile;

  const lines = md.split(/\r?\n/);
  let section = '';

  for (const line of lines) {
    const heading = line.match(/^##\s+(.+)$/);
    if (heading) {
      const h = heading[1];
      if (h.includes('表达偏好') || h.includes('基本设置')) section = 'prefs';
      else if (h.includes('技能与知识领域')) section = 'skills';
      else if (h.includes('做过的项目')) section = 'projects';
      else if (h.includes('学过的资料来源')) section = 'sources';
      else if (h.includes('已掌握概念库')) section = 'mastered';
      else if (h.includes('待补课') || h.includes('薄弱')) section = 'weaknesses';
      else if (h.includes('接受习惯')) section = 'habits';
      else if (h.includes('学习历史')) section = 'history';
      else section = 'other';
      continue;
    }

    const trimmed = line.trim();
    if (!trimmed) continue;

    if (section === 'prefs') {
      const m = trimmed.match(/^-\s*\*\*(.+?)\*\*\s*[:：]\s*(.+)$/);
      if (m) {
        const key = m[1].trim();
        const val = m[2].trim();
        if (key.includes('默认讲解深度')) profile.defaultDepth = val;
        else if (key.includes('默认演示模式')) profile.defaultStepMode = val.startsWith('全部展开') ? 'expand' : 'step';
        else if (key.includes('首次建档')) profile.createdAt = val;
        else if (key.includes('最近更新')) profile.updatedAt = val;
      }
    } else if (section === 'skills' && trimmed.startsWith('|')) {
      const cols = trimmed.split('|').slice(1, -1).map((c) => c.trim());
      if (cols.length >= 3) {
        const [domain, level, notes] = cols;
        if (domain === '领域' || /^:?-+:?$/.test(domain) || domain.startsWith('<如：')) continue;
        if (domain) profile.skills.push({ domain, level: level || '了解', notes: notes || '' });
      }
    } else if (section === 'projects') {
      const m = trimmed.match(/^-\s+(.+)$/);
      if (m) {
        const val = m[1].trim();
        if (!val.startsWith('暂无') && !val.startsWith('<如：')) {
          const [name, ...rest] = val.split(/[｜|]/);
          profile.projects.push({ name: (name || '').trim(), detail: rest.join('｜').trim() });
        }
      }
    } else if (section === 'sources') {
      const m = trimmed.match(/^-\s+(.+)$/);
      if (m) {
        const val = m[1].trim();
        if (!val.startsWith('暂无') && !val.startsWith('<YYYY')) {
          const parts = val.split(/[｜|]/).map((s) => s.trim());
          if (parts.length >= 3) {
            profile.sources.push({
              date: parts[0],
              type: parts[1],
              title: parts[2],
              takeaways: parts.slice(3).join('｜').replace(/^提炼知识点[:：]\s*/, ''),
            });
          } else {
            profile.sources.push({ date: todayStr(), type: '资料', title: val, takeaways: '' });
          }
        }
      }
    } else if (section === 'mastered' && trimmed.startsWith('|')) {
      const cols = trimmed.split('|').slice(1, -1).map((c) => c.trim());
      if (cols.length >= 4) {
        const [date, domain, concept, intuition] = cols;
        if (date === '掌握日期' || /^:?-+:?$/.test(date) || date.startsWith('<YYYY')) continue;
        if (concept) profile.mastered.push({ date, domain, concept, intuition });
      }
    } else if (section === 'weaknesses') {
      const m = trimmed.match(/^-\s+(.+)$/);
      if (m) {
        const val = m[1].trim();
        if (!val.startsWith('暂无') && !val.startsWith('<如：')) profile.weaknesses.push(val);
      }
    } else if (section === 'habits') {
      // `- …` lines, skipping the empty-state placeholder (starts with 暂无).
      const m = trimmed.match(/^-\s+(.+)$/);
      if (m) {
        const val = m[1].trim();
        if (!val.startsWith('暂无') && !val.startsWith('<如：')) profile.habits.push(val);
      }
    } else if (section === 'history') {
      const m = trimmed.match(/^-\s+(.+)$/);
      if (m) {
        const val = m[1].trim();
        if (!val.startsWith('暂无') && !val.startsWith('<YYYY')) profile.history.push(val);
      }
    }
  }

  return profile;
}

export function serializeProfileMarkdown(profile) {
  const stepModeText =
    profile.defaultStepMode === 'expand'
      ? '全部展开（需要时可切换逐块精读）'
      : '分步互动（一次长出一块，可一键展开全部）';

  const skillRows = profile.skills.length
    ? profile.skills.map((s) => `| ${escapeCell(s.domain)} | ${escapeCell(s.level)} | ${escapeCell(s.notes)} |`).join('\n')
    : '';

  const projectLines = profile.projects.length
    ? profile.projects.map((p) => (p.detail ? `- ${p.name}｜${p.detail}` : `- ${p.name}`)).join('\n')
    : '- 暂无；可以随时告诉 AI 你做过的小项目和实现方式，或拖入项目文件夹让 AI 帮你总结';

  const sourceLines = profile.sources.length
    ? profile.sources
        .map((s) => `- ${s.date || todayStr()}｜${s.type || '资料'}｜${s.title}${s.takeaways ? `｜提炼知识点：${s.takeaways}` : ''}`)
        .join('\n')
    : '- 暂无；发一个 B 站视频链接、课件或电子书路径，AI 会先总结并等你审核';

  const masteredRows = profile.mastered.length
    ? profile.mastered
        .map((m) => `| ${escapeCell(m.date)} | ${escapeCell(m.domain)} | ${escapeCell(m.concept)} | ${escapeCell(m.intuition)} |`)
        .join('\n')
    : '';

  const weaknessLines = profile.weaknesses.length
    ? profile.weaknesses.map((w) => `- ${w}`).join('\n')
    : '- 暂无；后续遇到觉得抽象的概念可加在这里';

  const habits = Array.isArray(profile.habits) ? profile.habits : [];
  const habitLines = habits.length
    ? habits.map((h) => `- ${h}`).join('\n')
    : '- 暂无；在对话里说过“先讲例子 / 别太长”之类偏好，AI 可以帮你总结（需你审核）';

  const historyLines = profile.history.length
    ? profile.history.map((h) => `- ${h}`).join('\n')
    : '- 暂无；完成一次学习并归档后会自动记录在这里';

  return `# 我的知识地图（定制化学习画像）

> 这是「定制化学习」插件为你维护的本地知识地图。你可以直接打开编辑、在右侧阅读器「🧠 知识地图」页修改，或随时喂给 AI 一段自述 / B 站视频 / 课件 / 项目目录让它帮你总结（必须经你审核后才写入）。

## 表达偏好
- **默认讲解深度**：${profile.defaultDepth}
- **默认演示模式**：${stepModeText}
- **首次建档日期**：${profile.createdAt}
- **最近更新日期**：${profile.updatedAt}

## 我的技能与知识领域
| 领域 | 掌握程度 | 懂什么 / 具体说明 |
| :--- | :--- | :--- |
${skillRows ? `${skillRows}\n` : ''}
## 我做过的项目与实现方式
${projectLines}

## 我学过的资料来源（视频 / 课件 / 课本 / 笔记）
${sourceLines}

## 已掌握概念库（讲解时可跳过重复科普，直接拿来搭桥）
| 掌握日期 | 领域 | 概念 | 我的一句话直觉 |
| :--- | :--- | :--- | :--- |
${masteredRows ? `${masteredRows}\n` : ''}
## 待补课 / 薄弱点（遇到时放慢步骤、多给分步图解）
${weaknessLines}

## 接受习惯（AI 从对话里学到的）
${habitLines}

## 学习历史记录
${historyLines}
`;
}

// --- counts / thresholds ----------------------------------------------------

export function zeroCounts() {
  const out = {};
  for (const c of PROFILE_CATEGORIES) out[c] = 0;
  return out;
}

export function countProfile(profile) {
  const p = profile || {};
  const counts = {};
  for (const c of PROFILE_CATEGORIES) counts[c] = Array.isArray(p[c]) ? p[c].length : 0;
  return counts;
}

export function effectiveThresholds(settings) {
  const src = settings && typeof settings.compactThresholds === 'object' && settings.compactThresholds ? settings.compactThresholds : settings || {};
  const out = { ...DEFAULT_THRESHOLDS };
  for (const key of Object.keys(DEFAULT_THRESHOLDS)) {
    const v = src[key];
    if (Number.isInteger(v) && v > 0) out[key] = v;
  }
  return out;
}

export function isOverThreshold(profileOrCounts, bytes, thresholds) {
  const counts = profileOrCounts && typeof profileOrCounts === 'object' && profileOrCounts.counts
    ? profileOrCounts.counts
    : profileOrCounts || {};
  const t = effectiveThresholds(thresholds);
  for (const c of PROFILE_CATEGORIES) {
    if ((counts[c] || 0) > t[c]) return true;
  }
  return (Number.isFinite(bytes) ? bytes : 0) > t.profileBytes;
}

// --- compaction -------------------------------------------------------------

const LEVEL_ORDER = ['了解', '入门', '熟悉', '熟练', '掌握', '精通'];

export function levelRank(level) {
  const text = normalizeText(level);
  if (!text) return 0;
  const exact = LEVEL_ORDER.indexOf(text);
  if (exact >= 0) return exact + 1;
  for (let i = LEVEL_ORDER.length - 1; i >= 0; i -= 1) {
    if (text.includes(LEVEL_ORDER[i])) return i + 1;
  }
  return 0;
}

function trimmed(value) {
  return value == null ? '' : String(value).trim();
}

function splitNoteParts(notes) {
  return String(notes || '')
    .split(/[；;\n]+/)
    .map((p) => p.trim())
    .filter(Boolean);
}

function finalizeNotes(parts) {
  const seen = new Set();
  const out = [];
  for (const raw of parts) {
    const part = trimmed(raw);
    if (!part) continue;
    const key = normalizeText(part);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(part);
  }
  return sliceChars(out.join('；'), 300);
}

function compareDate(a, b) {
  const sa = trimmed(a);
  const sb = trimmed(b);
  if (!sa && !sb) return 0;
  if (!sa) return -1;
  if (!sb) return 1;
  return sa.localeCompare(sb);
}

// `onMerge(label, count)` reports duplicates collapsed into one surviving entry;
// `label` is the label of the surviving (canonical) entry.
function mergeSkillList(list, onMerge) {
  const groups = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== 'object') continue;
    const domain = trimmed(raw.domain);
    const key = normalizeTerm(domain);
    if (!key) continue;
    const level = trimmed(raw.level);
    const notes = trimmed(raw.notes);
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { domain, level, parts: splitNoteParts(notes), dup: 0 });
    } else {
      g.dup += 1;
      const newRank = levelRank(level);
      const curRank = levelRank(g.level);
      if (newRank > curRank || (newRank === curRank && !g.level && level)) g.level = level;
      g.parts.push(...splitNoteParts(notes));
    }
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.dup) onMerge(g.domain, g.dup);
    out.push({ domain: g.domain, level: g.level, notes: finalizeNotes(g.parts) });
  }
  return out;
}

function mergeProjectList(list, onMerge) {
  const groups = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== 'object') continue;
    const name = trimmed(raw.name);
    const key = normalizeTerm(name);
    if (!key) continue;
    const detail = trimmed(raw.detail);
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { name, detail, dup: 0 });
    } else {
      g.dup += 1;
      if (detail.length > g.detail.length) g.detail = detail;
    }
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.dup) onMerge(g.name, g.dup);
    out.push({ name: g.name, detail: g.detail });
  }
  return out;
}

function mergeSourceList(list, onMerge) {
  const groups = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== 'object') continue;
    const title = trimmed(raw.title);
    if (!title) continue;
    const type = trimmed(raw.type);
    const date = trimmed(raw.date);
    const takeaways = trimmed(raw.takeaways);
    const key = normalizeTerm(`${type}|${title}`);
    if (!key) continue;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { date, type, title, takeaways, dup: 0 });
    } else {
      g.dup += 1;
      if (compareDate(date, g.date) > 0) g.date = date;
      if (takeaways.length > g.takeaways.length) g.takeaways = takeaways;
    }
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.dup) onMerge(g.title, g.dup);
    out.push({ date: g.date, type: g.type, title: g.title, takeaways: g.takeaways });
  }
  return out;
}

function mergeMasteredList(list, onMerge) {
  const groups = new Map();
  let order = 0;
  for (const raw of Array.isArray(list) ? list : []) {
    if (!raw || typeof raw !== 'object') continue;
    const concept = trimmed(raw.concept);
    const key = normalizeTerm(concept);
    if (!key) continue;
    const entry = {
      date: trimmed(raw.date),
      domain: trimmed(raw.domain),
      concept,
      intuition: trimmed(raw.intuition),
    };
    const pos = order;
    order += 1;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { last: entry, bestIntuition: entry.intuition, pos, dup: 0 });
    } else {
      g.dup += 1;
      if (entry.intuition.length > g.bestIntuition.length) g.bestIntuition = entry.intuition;
      g.last = entry;
      g.pos = pos;
    }
  }
  const sorted = [...groups.values()].sort((a, b) => a.pos - b.pos);
  return sorted.map((g) => {
    if (g.dup) onMerge(g.last.concept, g.dup);
    return { ...g.last, intuition: g.bestIntuition };
  });
}

function mergeWeaknessList(list, onMerge) {
  const groups = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string') continue;
    const text = trimmed(raw);
    const key = normalizeTerm(text);
    if (!key) continue;
    const g = groups.get(key);
    if (g) g.dup += 1;
    else groups.set(key, { text, dup: 0 });
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.dup) onMerge(g.text, g.dup);
    out.push(g.text);
  }
  return out;
}

function mergeHabitList(list, onMerge) {
  const groups = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string') continue;
    const text = sliceChars(trimmed(raw), HABITS_ENTRY_MAX_CHARS);
    const key = normalizeTerm(text);
    if (!key) continue;
    const g = groups.get(key);
    if (g) g.dup += 1;
    else groups.set(key, { text, dup: 0 });
  }
  const out = [];
  for (const g of groups.values()) {
    if (g.dup) onMerge(g.text, g.dup);
    out.push(g.text);
  }
  // Keep at most 20 (like cleanEntryList); buildCompactionPlan then trims to
  // the effective threshold (default habits: 15).
  return out.length > HABITS_MAX ? out.slice(out.length - HABITS_MAX) : out;
}

function mergeHistoryList(list, onMerge) {
  const out = [];
  const pos = new Map();
  const dupCounts = new Map();
  const lastLine = new Map();
  for (const raw of Array.isArray(list) ? list : []) {
    if (typeof raw !== 'string') continue;
    const line = trimmed(raw);
    const key = normalizeText(line);
    if (!key) continue;
    if (pos.has(key)) {
      dupCounts.set(key, (dupCounts.get(key) || 0) + 1);
      out[pos.get(key)] = null;
    }
    pos.set(key, out.length);
    lastLine.set(key, line);
    out.push(line);
  }
  for (const [key, count] of dupCounts.entries()) onMerge(lastLine.get(key), count);
  return out.filter((item) => item !== null);
}

const CATEGORY_MERGE = {
  skills: mergeSkillList,
  projects: mergeProjectList,
  sources: mergeSourceList,
  mastered: mergeMasteredList,
  weaknesses: mergeWeaknessList,
  history: mergeHistoryList,
  habits: mergeHabitList,
};

function labelOf(category, entry) {
  if (category === 'skills') return entry && entry.domain;
  if (category === 'projects') return entry && entry.name;
  if (category === 'sources') return entry && entry.title;
  if (category === 'mastered') return entry && entry.concept;
  if (category === 'weaknesses' || category === 'history' || category === 'habits') return entry;
  return '';
}

/**
 * Compute the merged / archived knowledge map without touching the disk.
 * `beforeBytes` is the byte size of the current profile file (0 when missing).
 */
export function buildCompactionPlan({ profile, archiveProfile, settings, beforeBytes } = {}) {
  const thresholds = effectiveThresholds(settings);
  const current = profile || emptyProfile();
  const archive = archiveProfile || emptyProfile();
  const today = todayStr();

  const mergedCounts = zeroCounts();
  const sampleMerged = [];
  const mergedSampleSeen = new Set();
  const sampleArchived = [];

  const onMergeFor = (category) => (label, count = 1) => {
    mergedCounts[category] += Number.isFinite(count) ? count : 1;
    const lbl = trimmed(label);
    if (sampleMerged.length < 5 && lbl && !mergedSampleSeen.has(lbl)) {
      mergedSampleSeen.add(lbl);
      sampleMerged.push(lbl);
    }
  };

  const removed = {};
  const kept = {};
  for (const cat of PROFILE_CATEGORIES) {
    const merged = CATEGORY_MERGE[cat](current[cat], onMergeFor(cat));
    const limit = thresholds[cat];
    if (merged.length > limit) {
      removed[cat] = merged.slice(0, merged.length - limit);
      kept[cat] = merged.slice(merged.length - limit);
    } else {
      removed[cat] = [];
      kept[cat] = merged;
    }
  }

  // Merge the moved entries into the archive (same dedupe rules; no trimming there).
  const archiveNext = { ...archive };
  let archiveDirty = false;
  for (const cat of PROFILE_CATEGORIES) {
    const existingArchive = Array.isArray(archive[cat]) ? archive[cat] : [];
    if (!removed[cat].length) {
      archiveNext[cat] = existingArchive;
      continue;
    }
    archiveDirty = true;
    archiveNext[cat] = CATEGORY_MERGE[cat]([...existingArchive, ...removed[cat]], () => {});
  }
  if (archiveDirty) archiveNext.updatedAt = today;

  const nextProfile = {
    ...current,
    skills: kept.skills,
    projects: kept.projects,
    sources: kept.sources,
    mastered: kept.mastered,
    weaknesses: kept.weaknesses,
    history: kept.history,
    habits: kept.habits,
    updatedAt: today,
  };

  const archivedCounts = zeroCounts();
  for (const cat of PROFILE_CATEGORIES) {
    archivedCounts[cat] = removed[cat].length;
    for (const entry of removed[cat]) {
      if (sampleArchived.length >= 5) break;
      const label = trimmed(labelOf(cat, entry));
      if (label && !sampleArchived.includes(label)) sampleArchived.push(label);
    }
  }

  const nextText = serializeProfileMarkdown(nextProfile);
  const stats = {
    beforeCounts: countProfile(current),
    afterCounts: countProfile(nextProfile),
    beforeBytes: Number.isFinite(beforeBytes) ? beforeBytes : 0,
    afterBytes: Buffer.byteLength(nextText, 'utf8'),
    merged: mergedCounts,
    archived: archivedCounts,
    sample: {
      merged: sampleMerged.slice(0, 5),
      archived: sampleArchived.slice(0, 5),
    },
  };

  return { nextProfile, nextText, archiveNext, archiveDirty, stats };
}
