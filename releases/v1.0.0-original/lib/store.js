import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';

function todayStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function nowIso() {
  return new Date().toISOString();
}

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

function escapeCell(str) {
  return String(str || '').replace(/\|/g, '\\|').replace(/\r?\n/g, ' ').trim();
}

async function ensureDir(dir) {
  await fs.mkdir(dir, { recursive: true });
}

async function readJsonFile(filePath, fallback) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

async function writeJsonFile(filePath, data) {
  await ensureDir(path.dirname(filePath));
  const tmp = `${filePath}.${process.pid}.${Math.random().toString(36).slice(2, 6)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmp, filePath);
}

function emptyProfile() {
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

## 学习历史记录
${historyLines}
`;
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
    depth: lesson.depth || 'L2',
    highlightCount: Array.isArray(lesson.highlights) ? lesson.highlights.length : 0,
    quickNoteCount: Array.isArray(lesson.quickNotes) ? lesson.quickNotes.length : 0,
    restateCount: countRestates(lesson.restateFeedbacks),
    updatedAt: lesson.updatedAt || nowIso(),
    createdAt: lesson.createdAt || nowIso(),
  };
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

  return lines.join('\n');
}

export function createStore(options = {}) {
  const customHome = process.env.CUSTOM_LEARNING_HOME || path.join(os.homedir(), '.gemini', 'custom-learning');
  const dataDir = path.resolve(options.dataDir || path.join(os.homedir(), '.dsh', 'custom-learning-data'));
  const lessonsDir = path.join(dataDir, 'lessons');
  const indexPath = path.join(dataDir, 'index.json');
  const profilePath = path.resolve(options.profilePath || path.join(customHome, 'learner-profile.md'));
  const notesDir = path.resolve(options.notesDir || path.join(customHome, 'notes'));

  async function readIndex() {
    const list = await readJsonFile(indexPath, []);
    return Array.isArray(list) ? list : [];
  }

  async function upsertIndex(lesson) {
    const list = await readIndex();
    const next = [summarizeLesson(lesson), ...list.filter((item) => item.lessonId !== lesson.lessonId)];
    next.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
    await writeJsonFile(indexPath, next);
    return next;
  }

  async function readLesson(lessonId) {
    if (!lessonId) return null;
    const filePath = path.join(lessonsDir, `${safeId(lessonId)}.json`);
    const lesson = await readJsonFile(filePath, null);
    if (!lesson) return null;
    if (!Array.isArray(lesson.highlights)) lesson.highlights = [];
    if (!Array.isArray(lesson.quickNotes)) lesson.quickNotes = [];
    if (!lesson.restateFeedbacks || typeof lesson.restateFeedbacks !== 'object') lesson.restateFeedbacks = {};
    return lesson;
  }

  async function writeLesson(lesson) {
    await ensureDir(lessonsDir);
    await writeJsonFile(path.join(lessonsDir, `${safeId(lesson.lessonId)}.json`), lesson);
  }

  async function readProfile() {
    try {
      return parseProfileMarkdown(await fs.readFile(profilePath, 'utf8'));
    } catch {
      return emptyProfile();
    }
  }

  async function readProfileRaw() {
    try {
      return await fs.readFile(profilePath, 'utf8');
    } catch {
      return serializeProfileMarkdown(emptyProfile());
    }
  }

  async function writeProfile(profile) {
    await ensureDir(path.dirname(profilePath));
    const tmp = `${profilePath}.${process.pid}.${Math.random().toString(36).slice(2, 6)}.tmp`;
    await fs.writeFile(tmp, serializeProfileMarkdown(profile), 'utf8');
    await fs.rename(tmp, profilePath);
  }

  async function buildState(preferredLessonId) {
    const [lessonsIndex, profile] = await Promise.all([readIndex(), readProfile()]);
    let currentLesson = null;
    if (preferredLessonId) currentLesson = await readLesson(preferredLessonId);
    if (!currentLesson && lessonsIndex.length > 0) currentLesson = await readLesson(lessonsIndex[0].lessonId);
    return { currentLesson, lessonsIndex, profile, profilePath };
  }

  async function saveLesson(args = {}) {
    const lessonId = safeId(args.lessonId, args.parentLessonId ? 'branch' : 'lesson');
    const existing = await readLesson(lessonId);
    const lesson = {
      lessonId,
      parentLessonId: args.parentLessonId || existing?.parentLessonId || null,
      branchAnchorQuote: args.branchAnchorQuote ?? existing?.branchAnchorQuote ?? '',
      branchAnchorSection: args.branchAnchorSection ?? existing?.branchAnchorSection ?? '',
      title: args.title || existing?.title || '定制化学习课程',
      projectType: args.projectType ?? existing?.projectType ?? '',
      depth: args.depth || existing?.depth || 'L2',
      circledPromptSummary: args.circledPromptSummary ?? existing?.circledPromptSummary ?? '',
      pitch: args.pitch ?? existing?.pitch ?? null,
      overview: args.overview ?? existing?.overview ?? null,
      sections: args.sections ?? existing?.sections ?? [],
      principlesTable: args.principlesTable ?? existing?.principlesTable ?? [],
      decisions: args.decisions ?? existing?.decisions ?? [],
      glossary: args.glossary ?? existing?.glossary ?? [],
      highlights: existing?.highlights || [],
      quickNotes: existing?.quickNotes || [],
      restateFeedbacks: existing?.restateFeedbacks || {},
      createdAt: existing?.createdAt || nowIso(),
      updatedAt: nowIso(),
    };
    await writeLesson(lesson);
    await upsertIndex(lesson);
    return { lesson, state: await buildState(lessonId) };
  }

  async function addQuickNote({ lessonId, sectionId, sectionTitle, quote, answer }) {
    const lesson = await readLesson(lessonId);
    if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
    const entry = {
      id: safeId('', 'qn'),
      sectionId: sectionId || 'overview',
      sectionTitle: sectionTitle || '正文',
      quote: String(quote || '').trim().slice(0, 260),
      answer: String(answer || '').trim(),
      createdAt: nowIso(),
    };
    lesson.quickNotes.push(entry);
    lesson.updatedAt = nowIso();
    await writeLesson(lesson);
    await upsertIndex(lesson);
    return { entry, state: await buildState(lessonId) };
  }

  async function recordRestateFeedback(args) {
    const lesson = await readLesson(args.lessonId);
    if (!lesson) throw new Error(`Lesson not found: ${args.lessonId}`);
    const secId = args.sectionId || 'overview';
    const list = Array.isArray(lesson.restateFeedbacks[secId]) ? lesson.restateFeedbacks[secId] : [];
    const entry = {
      id: safeId('', 'rs'),
      sectionId: secId,
      sectionTitle: args.sectionTitle || '模块',
      userRestatement: args.userRestatement || '',
      verdict: args.verdict || 'partial',
      whatIsRight: Array.isArray(args.whatIsRight) ? args.whatIsRight : [],
      whatIsMissing: Array.isArray(args.whatIsMissing) ? args.whatIsMissing : [],
      userModelNodes: Array.isArray(args.userModelNodes) ? args.userModelNodes : [],
      completeModelNodes: Array.isArray(args.completeModelNodes) ? args.completeModelNodes : [],
      suggestedConcept: args.suggestedConcept || null,
      createdAt: nowIso(),
    };
    list.push(entry);
    lesson.restateFeedbacks[secId] = list;
    lesson.updatedAt = nowIso();
    await writeLesson(lesson);
    await upsertIndex(lesson);
    return { entry, state: await buildState(args.lessonId) };
  }

  async function saveHighlights({ lessonId, highlights }) {
    const lesson = await readLesson(lessonId);
    if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
    lesson.highlights = Array.isArray(highlights) ? highlights : [];
    lesson.updatedAt = nowIso();
    await writeLesson(lesson);
    const lessonsIndex = await upsertIndex(lesson);
    return { ok: true, count: lesson.highlights.length, lessonsIndex };
  }

  async function updateProfile(args = {}) {
    const profile = await readProfile();
    const today = todayStr();

    if (args.defaultDepth?.trim()) profile.defaultDepth = args.defaultDepth.trim();
    if (args.defaultStepMode === 'step' || args.defaultStepMode === 'expand') {
      profile.defaultStepMode = args.defaultStepMode;
    }

    if (args.addSkill?.domain?.trim()) {
      const domain = args.addSkill.domain.trim();
      const entry = { domain, level: String(args.addSkill.level || '了解').trim(), notes: String(args.addSkill.notes || '').trim() };
      const idx = profile.skills.findIndex((s) => s.domain === domain);
      if (idx >= 0) profile.skills[idx] = entry;
      else profile.skills.push(entry);
    }
    if (args.removeSkillDomain?.trim()) {
      profile.skills = profile.skills.filter((s) => s.domain !== args.removeSkillDomain.trim());
    }

    if (args.addProject?.name?.trim()) {
      const name = args.addProject.name.trim();
      const entry = { name, detail: String(args.addProject.detail || '').trim() };
      const idx = profile.projects.findIndex((p) => p.name === name);
      if (idx >= 0) profile.projects[idx] = entry;
      else profile.projects.push(entry);
    }
    if (args.removeProjectName?.trim()) {
      profile.projects = profile.projects.filter((p) => p.name !== args.removeProjectName.trim());
    }

    if (args.addSource?.title?.trim()) {
      const title = args.addSource.title.trim();
      const entry = {
        date: today,
        type: String(args.addSource.type || '资料').trim(),
        title,
        takeaways: String(args.addSource.takeaways || '').trim(),
      };
      const idx = profile.sources.findIndex((s) => s.title === title);
      if (idx >= 0) profile.sources[idx] = entry;
      else profile.sources.push(entry);
    }
    if (args.removeSourceTitle?.trim()) {
      profile.sources = profile.sources.filter((s) => s.title !== args.removeSourceTitle.trim());
    }

    if (args.addMastered?.concept?.trim()) {
      const concept = args.addMastered.concept.trim();
      const entry = {
        date: today,
        domain: String(args.addMastered.domain || '通用').trim(),
        concept,
        intuition: String(args.addMastered.intuition || '已理解核心机制').trim(),
      };
      const idx = profile.mastered.findIndex((m) => m.concept === concept);
      if (idx >= 0) profile.mastered[idx] = entry;
      else profile.mastered.push(entry);
    }
    if (args.removeMasteredConcept?.trim()) {
      const target = args.removeMasteredConcept.trim();
      profile.mastered = profile.mastered.filter((m) => m.concept !== target);
    }

    if (args.addWeakness?.trim()) {
      const w = args.addWeakness.trim();
      if (!profile.weaknesses.includes(w)) profile.weaknesses.push(w);
    }
    if (args.removeWeakness?.trim()) {
      profile.weaknesses = profile.weaknesses.filter((w) => w !== args.removeWeakness.trim());
    }

    profile.updatedAt = today;
    await writeProfile(profile);
    return { ok: true, profile, profilePath };
  }

  async function exportNote(lessonId) {
    const lesson = await readLesson(lessonId);
    if (!lesson) throw new Error(`Lesson not found: ${lessonId}`);
    await ensureDir(notesDir);
    const filePath = path.join(notesDir, `${todayStr()}-${safeFileSlug(lesson.title)}.md`);
    await fs.writeFile(filePath, formatLessonAsMarkdown(lesson), 'utf8');
    return { ok: true, filePath, fileUri: pathToFileURL(filePath).href };
  }

  async function deleteLesson(lessonId) {
    await fs.rm(path.join(lessonsDir, `${safeId(lessonId)}.json`), { force: true });
    const list = (await readIndex()).filter((item) => item.lessonId !== lessonId);
    await writeJsonFile(indexPath, list);
    return buildState(list[0]?.lessonId);
  }

  return {
    dataDir,
    profilePath,
    notesDir,
    readIndex,
    readLesson,
    readProfile,
    readProfileRaw,
    buildState,
    saveLesson,
    addQuickNote,
    recordRestateFeedback,
    saveHighlights,
    updateProfile,
    exportNote,
    deleteLesson,
  };
}
