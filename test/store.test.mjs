import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import {
  createStore,
  normalizeText,
  normalizeTerm,
  safeId,
  parseProfileMarkdown,
  serializeProfileMarkdown,
  formatLessonAsMarkdown,
} from '../lib/store.js';
import { makeTempStore, todayLocal, emptyProfileFixture, writeProfileFile } from './store-helpers.mjs';

// ---------------------------------------------------------------------------
// shared text tools (CONTRACT §1)
// ---------------------------------------------------------------------------

test('normalizeText / normalizeTerm follow CONTRACT §1', () => {
  assert.equal(normalizeText(null), '');
  assert.equal(normalizeText(undefined), '');
  assert.equal(normalizeText('  ＡＢＣ\t\n １２３  '), 'ABC 123');
  assert.equal(normalizeText('“引用”和‘单引’'), '"引用"和\'单引\'');
  assert.equal(normalizeText('a\u00a0\u00a0b'), 'a b');
  assert.equal(normalizeTerm('  “上下文窗口”  '), '上下文窗口');
  assert.equal(normalizeTerm('  “Hello World”  '), 'hello world');
  assert.equal(normalizeTerm('【术语】'), '【术语】');
  assert.equal(normalizeTerm("'quoted'"), 'quoted');
  assert.equal(normalizeTerm('  '), '');
});

test('keeps v1 exports and adds the v1.1 store paths', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  assert.equal(safeId('a b/c'), 'a-b-c');
  assert.equal(typeof safeId(''), 'string');
  assert.equal(typeof parseProfileMarkdown, 'function');
  assert.equal(typeof serializeProfileMarkdown, 'function');
  assert.equal(typeof formatLessonAsMarkdown, 'function');
  assert.equal(typeof createStore, 'function');
  assert.equal(store.dataDir, dirs.dataDir);
  assert.equal(store.profilePath, dirs.profilePath);
  assert.equal(store.notesDir, dirs.notesDir);
  assert.equal(store.settingsPath, path.join(dirs.dataDir, 'settings.json'));
  assert.equal(store.archivePath, path.join(dirs.dataDir, 'profile', 'archive.md'));
  assert.equal(store.snapshotsDir, path.join(dirs.dataDir, 'profile', 'snapshots'));
  assert.equal(store.draftPath, path.join(dirs.dataDir, 'profile-draft.json'));
  assert.equal(store.trashDir, path.join(dirs.dataDir, 'lessons', '.trash'));
  for (const fn of [
    'readIndex',
    'readLesson',
    'readProfile',
    'readProfileRaw',
    'buildState',
    'computeUsageStats',
    'saveLesson',
    'addQuickNote',
    'recordRestateFeedback',
    'saveHighlights',
    'updateProfile',
    'exportNote',
    'deleteLesson',
    'upsertTermNotes',
    'updateSection',
    'restoreLesson',
    'readSettings',
    'updateSettings',
    'compactProfile',
    'maybeAutoCompact',
    'listSnapshots',
    'restoreSnapshot',
    'readProfileDraft',
    'saveProfileDraft',
    'discardProfileDraft',
    'applyProfileDraft',
  ]) {
    assert.equal(typeof store[fn], 'function', `store.${fn} should be a function`);
  }
});

test('v1 profile markdown roundtrip and lesson markdown format stay compatible', () => {
  const profile = emptyProfileFixture({
    defaultDepth: 'L3 深入版',
    defaultStepMode: 'expand',
    skills: [{ domain: '视频剪辑', level: '熟悉', notes: '会剪猫 meme' }],
    projects: [{ name: '小雅助手', detail: '用户脚本 + 悬浮清单' }],
    sources: [{ date: '2026-12-20', type: 'B站视频', title: '猫 Meme 教程', takeaways: '绿幕、色度抠图' }],
    mastered: [{ date: '2026-12-20', domain: '视频剪辑', concept: '绿幕', intuition: '抠成透明' }],
    weaknesses: ['异步编程'],
    history: ['2026-12-20｜《猫 Meme 教程》｜cat-1'],
  });
  const md = serializeProfileMarkdown(profile);
  assert.ok(md.includes('## 我的技能与知识领域'));
  assert.ok(md.includes('## 学习历史记录'));
  const parsed = parseProfileMarkdown(md);
  assert.equal(parsed.defaultDepth, 'L3 深入版');
  assert.equal(parsed.defaultStepMode, 'expand');
  assert.deepEqual(parsed.skills, profile.skills);
  assert.deepEqual(parsed.projects, profile.projects);
  assert.deepEqual(parsed.sources, profile.sources);
  assert.deepEqual(parsed.mastered, profile.mastered);
  assert.deepEqual(parsed.weaknesses, profile.weaknesses);
  assert.deepEqual(parsed.history, profile.history);

  const lessonMd = formatLessonAsMarkdown({
    title: '猫 Meme 入门',
    depth: 'L2',
    sections: [{ id: 's1', title: '第一块', badge: '结构', content: '正文内容' }],
    glossary: [{ term: '绿幕', intuition: '抠图', whyNeeded: '换背景', whereUsed: '合成' }],
  });
  assert.ok(lessonMd.startsWith('# 《猫 Meme 入门》定制化学习笔记'));
  assert.ok(lessonMd.includes('### 1. 第一块（结构）'));
  assert.ok(lessonMd.includes('正文内容'));
  assert.ok(lessonMd.includes('**绿幕**'));
});

// ---------------------------------------------------------------------------
// v1 data compatibility
// ---------------------------------------------------------------------------

const OLD_PROFILE_MD = `# 我的知识地图（定制化学习画像）

> 这是「定制化学习」插件为你维护的本地知识地图。

## 表达偏好
- **默认讲解深度**：L2 原理通俗版
- **默认演示模式**：分步互动（一次长出一块，可一键展开全部）
- **首次建档日期**：2026-12-20
- **最近更新日期**：2026-12-20

## 我的技能与知识领域
| 领域 | 掌握程度 | 懂什么 / 具体说明 |
| :--- | :--- | :--- |
| 视频剪辑 | 入门 | 会剪猫 meme |

## 我做过的项目与实现方式
- 暂无；可以随时告诉 AI 你做过的小项目和实现方式

## 我学过的资料来源（视频 / 课件 / 课本 / 笔记）
- 2026-12-20｜B站视频｜猫 Meme 教程｜提炼知识点：绿幕、色度抠图

## 已掌握概念库（讲解时可跳过重复科普，直接拿来搭桥）
| 掌握日期 | 领域 | 概念 | 我的一句话直觉 |
| :--- | :--- | :--- | :--- |
| 2026-12-20 | 视频剪辑 | 绿幕 | 把绿色背景抠成透明 |

## 待补课 / 薄弱点（遇到时放慢步骤、多给分步图解）
- 异步编程

## 学习历史记录
- 2026-12-20｜《猫 Meme 教程》｜cat-1
`;

test('reads v1 data: old lesson without termNotes, old index array, v1 profile', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const oldLesson = {
    lessonId: 'old-lesson',
    parentLessonId: null,
    branchAnchorQuote: '',
    branchAnchorSection: '',
    title: '旧课程',
    projectType: '旧项目',
    depth: 'L2',
    circledPromptSummary: '',
    pitch: null,
    overview: { oneLiner: '一句话', visualSteps: [], storySteps: ['a'], firstPrinciples: [] },
    sections: [{ id: 's1', title: '第一块', content: '旧正文' }],
    principlesTable: [],
    decisions: [],
    glossary: [],
    highlights: [{ id: 'h1', sectionId: 's1', quote: 'q', note: 'n' }],
    quickNotes: [{ id: 'q1', sectionId: 's1', quote: 'q', answer: 'a' }],
    restateFeedbacks: { s1: [{ id: 'r1', verdict: 'partial', userRestatement: 'x' }] },
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  };
  await fs.mkdir(path.join(dirs.dataDir, 'lessons'), { recursive: true });
  await fs.writeFile(path.join(dirs.dataDir, 'lessons', 'old-lesson.json'), JSON.stringify(oldLesson, null, 2), 'utf8');
  const oldIndex = [
    {
      lessonId: 'old-lesson',
      parentLessonId: null,
      branchAnchorQuote: '',
      branchAnchorSection: '',
      title: '旧课程',
      projectType: '旧项目',
      depth: 'L2',
      highlightCount: 1,
      quickNoteCount: 1,
      restateCount: 1,
      updatedAt: '2026-01-02T00:00:00.000Z',
      createdAt: '2026-01-01T00:00:00.000Z',
    },
  ];
  await fs.writeFile(path.join(dirs.dataDir, 'index.json'), JSON.stringify(oldIndex, null, 2), 'utf8');
  await writeProfileFile(store, OLD_PROFILE_MD);

  const index = await store.readIndex();
  assert.ok(Array.isArray(index));
  assert.equal(index.length, 1);
  assert.equal(index[0].lessonId, 'old-lesson');

  const lesson = await store.readLesson('old-lesson');
  assert.ok(Array.isArray(lesson.termNotes));
  assert.equal(lesson.termNotes.length, 0);
  assert.equal(lesson.schemaVersion, 2);
  assert.equal(lesson.highlights.length, 1);
  assert.equal(lesson.quickNotes.length, 1);
  assert.equal(lesson.restateFeedbacks.s1.length, 1);
  assert.equal(lesson.sections[0].content, '旧正文');

  const profile = await store.readProfile();
  assert.equal(profile.skills.length, 1);
  assert.equal(profile.skills[0].domain, '视频剪辑');
  assert.equal(profile.sources.length, 1);
  assert.equal(profile.mastered.length, 1);
  assert.deepEqual(profile.weaknesses, ['异步编程']);
  assert.deepEqual(profile.history, ['2026-12-20｜《猫 Meme 教程》｜cat-1']);
  assert.equal(profile.projects.length, 0);

  const state = await store.buildState('old-lesson');
  assert.equal(state.currentLesson.lessonId, 'old-lesson');
  assert.equal(state.lessonsIndex.length, 1);
  assert.equal(state.profileStats.counts.skills, 1);
  assert.equal(state.profileStats.counts.history, 1);
  assert.equal(state.profileStats.overThreshold, false);
  assert.equal(state.autoCompacted, null);
  assert.deepEqual(state.snapshots, []);

  // Saving over the old lesson keeps v1 collections + adds the new fields.
  const saved = await store.saveLesson({
    lessonId: 'old-lesson',
    title: '旧课程',
    sections: [{ id: 's1', title: '第一块', content: '新正文' }],
  });
  assert.equal(saved.lesson.schemaVersion, 2);
  assert.equal(saved.lesson.termNotes.length, 0);
  assert.equal(saved.lesson.highlights.length, 1);
  assert.equal(saved.lesson.quickNotes.length, 1);
  assert.equal(saved.lesson.restateFeedbacks.s1.length, 1);
  assert.equal(saved.lesson.createdAt, '2026-01-01T00:00:00.000Z');
  assert.deepEqual(saved.warnings, []);

  const onDisk = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'lessons', 'old-lesson.json'), 'utf8'));
  assert.equal(onDisk.schemaVersion, 2);
  assert.ok(Array.isArray(onDisk.termNotes));
  assert.equal(onDisk.highlights.length, 1);
  const onDiskIndex = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'index.json'), 'utf8'));
  assert.ok(Array.isArray(onDiskIndex));
  assert.equal(onDiskIndex[0].lessonId, 'old-lesson');
  assert.equal(onDiskIndex[0].termNoteCount, 0);
  assert.equal(onDiskIndex[0].createdAt, '2026-01-01T00:00:00.000Z');
});

test('a corrupt / non-array index reads as an empty array', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await fs.writeFile(path.join(dirs.dataDir, 'index.json'), JSON.stringify({ nope: true }), 'utf8');
  assert.deepEqual(await store.readIndex(), []);
  await fs.writeFile(path.join(dirs.dataDir, 'index.json'), '{broken', 'utf8');
  assert.deepEqual(await store.readIndex(), []);
});

// ---------------------------------------------------------------------------
// saveLesson + budget warnings
// ---------------------------------------------------------------------------

test('saveLesson keeps existing collections and reports budget warnings without trimming', async (t) => {
  const { store } = await makeTempStore(t);
  const big = {
    lessonId: 'budget-1',
    title: '预算测试',
    overview: { oneLiner: '一句话', storySteps: ['1', '2', '3', '4'] },
    sections: Array.from({ length: 7 }, (_, i) => ({ id: `s${i + 1}`, title: `块${i + 1}`, content: `正文${i + 1}` })),
    principlesTable: [{ principle: 'p', application: 'a' }],
    decisions: [{ title: 'd', chosen: 'c', alternative: 'a', tradeOff: 't' }],
    glossary: Array.from({ length: 6 }, (_, i) => ({ term: `词${i}`, intuition: 'i', whyNeeded: 'w', whereUsed: 'u' })),
  };
  const standard = await store.saveLesson(big);
  assert.ok(Array.isArray(standard.warnings));
  assert.ok(standard.warnings.some((w) => w.includes('sections') && w.includes('6')));
  assert.ok(standard.warnings.some((w) => w.includes('storySteps')));
  assert.ok(!standard.warnings.some((w) => w.includes('principlesTable') && w.includes('decisions')), 'standard 预算允许同时存在 principlesTable 与 decisions');
  assert.ok(standard.warnings.some((w) => w.includes('glossary')));
  assert.equal(standard.lesson.sections.length, 7, 'warnings must not trim content');
  assert.equal(standard.lesson.glossary.length, 6);
  assert.equal(standard.state.currentLesson.lessonId, 'budget-1');
  assert.equal(standard.lesson.schemaVersion, 2);

  const lean = await store.saveLesson({ ...big, budget: 'lean' });
  assert.equal(lean.warnings.filter((w) => w.startsWith('lean 预算')).length, 5);
  assert.ok(lean.warnings.some((w) => w.includes('sections') && w.includes('4')));
  assert.ok(lean.warnings.some((w) => w.includes('storySteps') && w.includes('2')));
  assert.ok(lean.warnings.some((w) => w.includes('principlesTable')));
  assert.ok(lean.warnings.some((w) => w.includes('decisions')));
  assert.ok(lean.warnings.some((w) => w.includes('glossary')));
  assert.equal(lean.lesson.sections.length, 7);

  // deep ignores storySteps / principles+decisions, and allows 10 sections + 10 glossary
  const deepOk = await store.saveLesson({
    lessonId: 'budget-deep-ok',
    title: '深预算',
    overview: { oneLiner: 'x', storySteps: ['1', '2', '3', '4', '5'] },
    sections: Array.from({ length: 10 }, (_, i) => ({ id: `d${i}`, title: `D${i}`, summary: 's' })),
    principlesTable: [{ principle: 'p', application: 'a' }],
    decisions: [{ title: 'd', chosen: 'c', alternative: 'a', tradeOff: 't' }],
    glossary: Array.from({ length: 10 }, (_, i) => ({ term: `t${i}`, intuition: 'i', whyNeeded: 'w', whereUsed: 'u' })),
    budget: 'deep',
  });
  assert.deepEqual(deepOk.warnings, []);
  const deepBad = await store.saveLesson({
    lessonId: 'budget-deep-bad',
    title: '深预算超限',
    sections: Array.from({ length: 11 }, (_, i) => ({ id: `e${i}`, title: `E${i}`, summary: 's' })),
    glossary: Array.from({ length: 11 }, (_, i) => ({ term: `g${i}`, intuition: 'i', whyNeeded: 'w', whereUsed: 'u' })),
    budget: 'deep',
  });
  assert.equal(deepBad.warnings.length, 2);
  assert.ok(deepBad.warnings.every((w) => w.startsWith('deep 预算')));

  // a standard-budget lesson exactly on every limit is clean; summary-only sections are allowed
  const clean = await store.saveLesson({
    lessonId: 'budget-clean',
    title: '刚好达标',
    overview: { oneLiner: 'x', storySteps: ['1', '2', '3'] },
    sections: Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, title: `C${i}`, summary: '占位摘要' })),
    decisions: [{ title: 'd', chosen: 'c', alternative: 'a', tradeOff: 't' }],
    glossary: Array.from({ length: 5 }, (_, i) => ({ term: `t${i}`, intuition: 'i', whyNeeded: 'w', whereUsed: 'u' })),
  });
  assert.deepEqual(clean.warnings, []);
  assert.equal(clean.lesson.sections[0].content, undefined);
  assert.equal(clean.lesson.sections[0].summary, '占位摘要');

  // unknown budget falls back to standard and says so
  const unknown = await store.saveLesson({
    lessonId: 'budget-unknown',
    title: '未知预算',
    overview: { oneLiner: 'x', storySteps: ['1', '2', '3', '4'] },
    sections: Array.from({ length: 7 }, (_, i) => ({ id: `u${i}`, title: `U${i}`, content: 'c' })),
    budget: 'mega',
  });
  assert.ok(unknown.warnings.some((w) => w.includes('mega') && w.includes('standard')));
  assert.ok(unknown.warnings.some((w) => w.includes('sections')));

  // existing highlights/quickNotes/restateFeedbacks are preserved across a re-render
  await store.addQuickNote({ lessonId: 'budget-clean', sectionId: 'c0', sectionTitle: 'C0', quote: 'q', answer: 'a' });
  await store.saveHighlights({ lessonId: 'budget-clean', highlights: [{ id: 'h1', sectionId: 'c0', quote: 'qq', note: '' }] });
  await store.recordRestateFeedback({
    lessonId: 'budget-clean',
    sectionId: 'c0',
    sectionTitle: 'C0',
    userRestatement: '我的复述',
    verdict: 'partial',
    whatIsRight: ['a'],
    whatIsMissing: ['b'],
    userModelNodes: [],
    completeModelNodes: [],
  });
  const rerendered = await store.saveLesson({
    lessonId: 'budget-clean',
    title: '刚好达标（重写）',
    sections: Array.from({ length: 6 }, (_, i) => ({ id: `c${i}`, title: `C${i}`, content: '新正文' })),
  });
  assert.equal(rerendered.lesson.quickNotes.length, 1);
  assert.equal(rerendered.lesson.highlights.length, 1);
  assert.equal(rerendered.lesson.restateFeedbacks.c0.length, 1);
  assert.equal(rerendered.lesson.sections[0].content, '新正文');
});

// ---------------------------------------------------------------------------
// term notes
// ---------------------------------------------------------------------------

test('upsertTermNotes: add, dedupe hit, nesting, inheritance, warnings and truncation', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson({
    lessonId: 'terms',
    title: '术语课',
    sections: [
      { id: 'sec-1', title: '一', content: '正文一' },
      { id: 'sec-2', title: '二', content: '正文二' },
    ],
  });

  // add
  let r = await store.upsertTermNotes('terms', [
    { term: '上下文窗口', answer: '模型一次能看到的全部内容', context: '当上下文窗口满了', sectionId: 'sec-1' },
  ]);
  assert.equal(r.added, 1);
  assert.equal(r.updated, 0);
  assert.equal(r.skipped, 0);
  assert.deepEqual(r.warnings, []);
  const n1 = r.lesson.termNotes[0];
  assert.match(n1.id, /^tm-/);
  assert.equal(n1.term, '上下文窗口');
  assert.equal(n1.norm, '上下文窗口');
  assert.equal(n1.answer, '模型一次能看到的全部内容');
  assert.equal(n1.context, '当上下文窗口满了');
  assert.equal(n1.sectionId, 'sec-1');
  assert.equal(n1.parentId, null);
  assert.equal(n1.depth, 0);
  assert.equal(n1.source, 'ai');
  assert.equal(n1.hits, 1);
  assert.ok(!Number.isNaN(Date.parse(n1.createdAt)));
  assert.equal(n1.updatedAt, n1.createdAt);
  assert.equal((await store.readIndex()).find((i) => i.lessonId === 'terms').termNoteCount, 1);
  const onDisk1 = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'lessons', 'terms.json'), 'utf8'));
  assert.equal(onDisk1.schemaVersion, 2);
  assert.equal(onDisk1.termNotes.length, 1);

  // dedupe hit: quotes/whitespace/case-insensitive norm -> update answer, hits++, keep id/createdAt
  r = await store.upsertTermNotes('terms', [{ term: '  “上下文窗口”  ', answer: '新解释', sectionId: 'sec-1' }]);
  assert.equal(r.added, 0);
  assert.equal(r.updated, 1);
  assert.equal(r.skipped, 0);
  assert.equal(r.lesson.termNotes.length, 1);
  const hit = r.lesson.termNotes[0];
  assert.equal(hit.id, n1.id);
  assert.equal(hit.createdAt, n1.createdAt);
  assert.equal(hit.answer, '新解释');
  assert.equal(hit.hits, 2);
  assert.equal(hit.context, '当上下文窗口满了', 'omitted context keeps the previous value');
  assert.ok(Date.parse(hit.updatedAt) >= Date.parse(n1.updatedAt));

  // same term in another section = a separate card
  r = await store.upsertTermNotes('terms', [{ term: '上下文窗口', answer: '另一种语境', context: '二', sectionId: 'sec-2' }]);
  assert.equal(r.added, 1);
  assert.equal(r.lesson.termNotes.length, 2);
  const parent = r.lesson.termNotes.find((n) => n.sectionId === 'sec-1');

  // child inherits parent's sectionId (even if a different sectionId is passed) and gets depth 1
  r = await store.upsertTermNotes('terms', [{ term: 'Token', answer: '字块', parentId: parent.id, sectionId: 'sec-2' }]);
  assert.equal(r.added, 1);
  const child1 = r.lesson.termNotes.find((n) => n.parentId === parent.id);
  assert.equal(child1.sectionId, 'sec-1');
  assert.equal(child1.depth, 1);
  assert.equal(child1.norm, 'token');
  assert.equal(child1.parentId, parent.id);

  // depth 2 and depth 3 are allowed; children of a depth-3 card are skipped
  r = await store.upsertTermNotes('terms', [{ term: '子词二', answer: 'd2', parentId: child1.id }]);
  const child2 = r.lesson.termNotes.find((n) => n.parentId === child1.id);
  assert.equal(child2.depth, 2);
  assert.equal(child2.sectionId, 'sec-1');
  r = await store.upsertTermNotes('terms', [{ term: '子词三', answer: 'd3', parentId: child2.id }]);
  const child3 = r.lesson.termNotes.find((n) => n.parentId === child2.id);
  assert.equal(child3.depth, 3);
  assert.equal(child3.sectionId, 'sec-1');
  r = await store.upsertTermNotes('terms', [{ term: '子词四', answer: '太深了', parentId: child3.id }]);
  assert.equal(r.added, 0);
  assert.equal(r.skipped, 1);
  assert.ok(r.warnings.some((w) => w.includes('3 层')));
  assert.equal(r.lesson.termNotes.some((n) => n.term === '子词四'), false);

  // same term under two different parents are separate cards
  r = await store.upsertTermNotes('terms', [{ term: 'Token', answer: '另一个孩子', parentId: child2.id }]);
  assert.equal(r.added, 1);
  assert.equal(r.lesson.termNotes.filter((n) => n.norm === 'token').length, 2);

  // batch with mixed valid/invalid items: invalid items are skipped with warnings, batch still saves
  const beforeCount = (await store.readLesson('terms')).termNotes.length;
  r = await store.upsertTermNotes('terms', [
    { term: '新词', answer: '解释', sectionId: 'sec-1' },
    { term: '', answer: 'x', sectionId: 'sec-1' },
    { term: '无答案', answer: '   ', sectionId: 'sec-1' },
    { term: '无模块', answer: 'x' },
    { term: '错模块', answer: 'x', sectionId: 'nope' },
  ]);
  assert.equal(r.added, 1);
  assert.equal(r.updated, 0);
  assert.equal(r.skipped, 4);
  assert.equal(r.warnings.filter((w) => w.includes('已跳过')).length, 4);
  assert.equal(r.lesson.termNotes.length, beforeCount + 1);

  // missing parent
  r = await store.upsertTermNotes('terms', [{ term: '孤儿词', answer: 'x', parentId: 'tm-does-not-exist' }]);
  assert.equal(r.skipped, 1);
  assert.ok(r.warnings.some((w) => w.includes('父卡')));
  // wrong types
  r = await store.upsertTermNotes('terms', [{ term: 123, answer: 'x', sectionId: 'sec-1' }]);
  assert.equal(r.skipped, 1);
  assert.ok(r.warnings.some((w) => w.includes('参数非法')));
  r = await store.upsertTermNotes('terms', ['not-an-object']);
  assert.equal(r.skipped, 1);

  // truncation: term <= 40, answer <= 400, context <= 160 (code points) with warnings
  r = await store.upsertTermNotes('terms', [
    { term: '术'.repeat(45), answer: '答'.repeat(410), context: '境'.repeat(170), sectionId: 'sec-2' },
  ]);
  assert.equal(r.added, 1);
  const truncated = r.lesson.termNotes.find((n) => n.norm.startsWith('术'));
  assert.equal(Array.from(truncated.term).length, 40);
  assert.equal(Array.from(truncated.answer).length, 400);
  assert.equal(Array.from(truncated.context).length, 160);
  assert.equal(r.warnings.filter((w) => w.includes('已截断')).length, 3);

  // whole-batch errors throw
  await assert.rejects(() => store.upsertTermNotes('no-such-lesson', [{ term: 'a', answer: 'b', sectionId: 's' }]), /Lesson not found/);
  await assert.rejects(() => store.upsertTermNotes('terms', []), /1–5/);
  await assert.rejects(() => store.upsertTermNotes('terms', new Array(6).fill({ term: 'x', answer: 'y', sectionId: 'sec-1' })), /1–5/);
  await assert.rejects(() => store.upsertTermNotes('terms', 'nope'), /1–5/);
});

test('upsertTermNotes enforces the 500-cards-per-lesson cap for new cards only', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'big', title: '大课', sections: [{ id: 's', title: 'S', content: 'c' }] });
  const lessonFile = path.join(dirs.dataDir, 'lessons', 'big.json');
  const lesson = JSON.parse(await fs.readFile(lessonFile, 'utf8'));
  lesson.termNotes = Array.from({ length: 500 }, (_, i) => ({
    id: `tm-${i}`,
    term: `词${i}`,
    norm: `词${i}`,
    answer: 'a',
    context: '',
    sectionId: 's',
    parentId: null,
    depth: 0,
    source: 'ai',
    hits: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  }));
  await fs.writeFile(lessonFile, JSON.stringify(lesson, null, 2), 'utf8');

  const blocked = await store.upsertTermNotes('big', [{ term: '新词', answer: 'x', sectionId: 's' }]);
  assert.equal(blocked.added, 0);
  assert.equal(blocked.skipped, 1);
  assert.ok(blocked.warnings.some((w) => w.includes('500')));
  assert.equal(blocked.lesson.termNotes.length, 500);

  // hitting an existing card still updates even when the cap is reached
  const updated = await store.upsertTermNotes('big', [{ term: '词0', answer: '更新', sectionId: 's' }]);
  assert.equal(updated.updated, 1);
  assert.equal(updated.lesson.termNotes.length, 500);
  assert.equal(updated.lesson.termNotes.find((n) => n.id === 'tm-0').answer, '更新');
  assert.equal(updated.lesson.termNotes.find((n) => n.id === 'tm-0').hits, 2);
});

// ---------------------------------------------------------------------------
// updateSection
// ---------------------------------------------------------------------------

test('updateSection: replace/append, whitelist, content truncation and errors', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson({
    lessonId: 'sec',
    title: '模块课',
    sections: [
      { id: 's1', title: '原模块', badge: '原徽章', content: '原正文', summary: '原摘要', custom: 'x' },
      { id: 's0', title: '前面的模块', content: '前文' },
    ],
  });

  // replace existing, keep omitted fields, drop unknown fields
  let r = await store.updateSection('sec', { id: 's1', title: '新模块', content: '新正文', extra: '不应保留' });
  assert.equal(r.created, false);
  assert.deepEqual(r.warnings, []);
  const sec1 = r.lesson.sections.find((s) => s.id === 's1');
  assert.equal(sec1.title, '新模块');
  assert.equal(sec1.content, '新正文');
  assert.equal(sec1.badge, '原徽章');
  assert.equal(sec1.summary, '原摘要');
  assert.equal('extra' in sec1, false);
  assert.equal('custom' in sec1, false);
  assert.deepEqual(r.lesson.sections.map((s) => s.id), ['s1', 's0'], 'replace keeps section order');

  // append a new section with all optional fields
  r = await store.updateSection('sec', {
    id: 's2',
    title: '追加模块',
    content: '正文2',
    analogy: '例子',
    badge: 'B',
    summary: 'S',
    visualSteps: [{ id: 'v1', nodeLabel: 'N', caption: 'C' }],
    keyPoints: ['k1'],
    fileLinks: [{ label: 'L', uri: 'u' }],
  });
  assert.equal(r.created, true);
  assert.equal(r.lesson.sections.length, 3);
  assert.deepEqual(
    Object.keys(r.lesson.sections.find((s) => s.id === 's2')).sort(),
    ['analogy', 'badge', 'content', 'fileLinks', 'id', 'keyPoints', 'summary', 'title', 'visualSteps'].sort()
  );

  // invalid optional field types are ignored with warnings
  r = await store.updateSection('sec', { id: 's2', title: '追加模块', content: '正文2改', visualSteps: 'oops', badge: 42, summary: null });
  assert.equal(r.warnings.length, 2);
  assert.ok(r.warnings.some((w) => w.includes('visualSteps')));
  assert.ok(r.warnings.some((w) => w.includes('badge')));
  const s2 = r.lesson.sections.find((s) => s.id === 's2');
  assert.deepEqual(s2.visualSteps, [{ id: 'v1', nodeLabel: 'N', caption: 'C' }], 'invalid values are ignored, old value kept');
  assert.equal(s2.badge, 'B');
  assert.equal('summary' in s2, false, 'explicit null clears an optional field');

  // index + updatedAt are refreshed
  const idx = (await store.readIndex()).find((i) => i.lessonId === 'sec');
  assert.equal(idx.termNoteCount, 0);
  const onDisk = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'lessons', 'sec.json'), 'utf8'));
  assert.equal(onDisk.sections.length, 3);

  // content > 2000 chars is truncated to 2000 with a warning
  r = await store.updateSection('sec', { id: 's1', title: '新模块', content: '字'.repeat(2050) });
  const longSec = r.lesson.sections.find((s) => s.id === 's1');
  assert.equal(Array.from(longSec.content).length, 2000);
  assert.ok(r.warnings.some((w) => w.includes('2000')));
  // exactly 2000 chars produces no warning
  r = await store.updateSection('sec', { id: 's1', title: '新模块', content: '字'.repeat(2000) });
  assert.deepEqual(r.warnings, []);
  assert.equal(Array.from(r.lesson.sections.find((s) => s.id === 's1').content).length, 2000);

  // errors
  await assert.rejects(() => store.updateSection('sec', { id: 's1', title: 't' }), /content/);
  await assert.rejects(() => store.updateSection('sec', { id: 's1', content: '   ' }), /content/);
  await assert.rejects(() => store.updateSection('sec', { id: 's1', content: 42 }), /content/);
  await assert.rejects(() => store.updateSection('sec', { content: 'x' }), /section\.id/);
  await assert.rejects(() => store.updateSection('sec', { id: '  ', content: 'x' }), /section\.id/);
  await assert.rejects(() => store.updateSection('missing-lesson', { id: 's1', content: 'x' }), /Lesson not found/);
});

// ---------------------------------------------------------------------------
// soft delete / restore
// ---------------------------------------------------------------------------

test('deleteLesson soft-deletes into lessons/.trash and restoreLesson brings it back', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'del-a', title: '要删的课', sections: [{ id: 's1', title: 'S1', content: 'c1' }] });
  await store.saveLesson({ lessonId: 'del-b', title: '留下的课', sections: [{ id: 's1', title: 'S1', content: 'c1' }] });
  await store.upsertTermNotes('del-a', [{ term: '词', answer: '解释', sectionId: 's1' }]);

  const del = await store.deleteLesson('del-a');
  assert.equal(typeof del.trashId, 'string');
  assert.match(del.trashId, /^del-a\.\d+\.json$/);
  assert.equal(del.lessonsIndex.length, 1);
  assert.equal(del.lessonsIndex[0].lessonId, 'del-b');
  assert.equal(del.currentLesson.lessonId, 'del-b');
  await assert.rejects(() => fs.access(path.join(dirs.dataDir, 'lessons', 'del-a.json')));
  assert.deepEqual(await fs.readdir(store.trashDir), [del.trashId]);
  const onDiskIndex = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'index.json'), 'utf8'));
  assert.ok(Array.isArray(onDiskIndex));
  assert.equal(onDiskIndex.length, 1);

  // restore: comes back with termNotes + index row, trash emptied
  const restored = await store.restoreLesson(del.trashId);
  assert.equal(restored.currentLesson.lessonId, 'del-a');
  assert.equal(restored.lessonsIndex.length, 2);
  assert.ok(restored.lessonsIndex.some((i) => i.lessonId === 'del-a'));
  assert.equal(restored.currentLesson.termNotes.length, 1);
  assert.equal((await fs.readdir(store.trashDir)).length, 0);
  const back = await store.readLesson('del-a');
  assert.equal(back.title, '要删的课');
  assert.equal(back.schemaVersion, 2);
  assert.equal(back.termNotes[0].term, '词');

  // invalid ids are rejected
  await assert.rejects(() => store.restoreLesson('../index.json'), /trashId/);
  await assert.rejects(() => store.restoreLesson('a/b.json'), /trashId/);
  await assert.rejects(() => store.restoreLesson('..'), /trashId/);
  await assert.rejects(() => store.restoreLesson(''), /trashId/);
  await assert.rejects(() => store.restoreLesson('missing.123.json'), /回收站|不存在/);
  await assert.rejects(() => store.restoreLesson(null), /trashId/);
  // deleting a missing lesson throws
  await assert.rejects(() => store.deleteLesson('not-there'), /Lesson not found/);
});

test('deleteLesson prunes .trash to the newest 100 files', async (t) => {
  const { store } = await makeTempStore(t);
  await fs.mkdir(store.trashDir, { recursive: true });
  const baseTs = 1700000000000;
  for (let i = 0; i < 105; i += 1) {
    const id = `old-${String(i).padStart(3, '0')}`;
    await fs.writeFile(
      path.join(store.trashDir, `${id}.${baseTs + i}.json`),
      JSON.stringify({ lessonId: id, title: `旧${i}`, sections: [] }),
      'utf8'
    );
  }
  await store.saveLesson({ lessonId: 'fresh', title: '新删', sections: [] });
  const del = await store.deleteLesson('fresh');
  assert.match(del.trashId, /^fresh\.\d+\.json$/);
  const files = await fs.readdir(store.trashDir);
  assert.equal(files.length, 100);
  assert.ok(files.includes(del.trashId));
  assert.ok(files.includes('old-104.1700000000104.json'), 'newest old entry kept');
  assert.ok(files.includes('old-006.1700000000006.json'), 'cutoff entry kept');
  assert.equal(files.includes('old-005.1700000000005.json'), false, 'oldest entry pruned');
  assert.equal(files.includes('old-000.1700000000000.json'), false);
  assert.equal(files.filter((n) => n.startsWith('old-')).length, 99);
});

// ---------------------------------------------------------------------------
// export + history
// ---------------------------------------------------------------------------

test('exportNote writes <slug>.md into exportDir and appends deduped, capped history', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const exportDir = path.join(dirs.root, 'exports');
  await store.updateSettings({ exportDir });
  await store.saveLesson({
    lessonId: 'exp-1',
    title: '猫 Meme 入门',
    depth: 'L2',
    sections: [{ id: 's1', title: '块', content: '正文' }],
  });

  const r = await store.exportNote('exp-1');
  assert.equal(r.ok, true);
  assert.equal(r.dir, exportDir);
  assert.equal(path.dirname(r.filePath), exportDir);
  assert.equal(path.basename(r.filePath), '猫-Meme-入门.md');
  assert.equal(r.overwritten, false);
  assert.equal(r.fileUri, pathToFileURL(r.filePath).href);
  const text = await fs.readFile(r.filePath, 'utf8');
  assert.ok(text.includes('# 《猫 Meme 入门》定制化学习笔记'));
  assert.ok(text.includes('正文'));

  let profile = await store.readProfile();
  assert.equal(profile.history.length, 1);
  assert.equal(profile.history[0], `${todayLocal()}｜《猫 Meme 入门》｜exp-1`);

  // re-exporting the same lesson does not duplicate its history line
  const r2 = await store.exportNote('exp-1');
  assert.equal(r2.filePath, r.filePath);
  assert.equal(r2.overwritten, true);
  profile = await store.readProfile();
  assert.equal(profile.history.length, 1);

  // history keeps only the most recent `threshold.history` lines
  await store.saveLesson({ lessonId: 'exp-2', title: '第二课', sections: [] });
  await store.saveLesson({ lessonId: 'exp-3', title: '第三课', sections: [] });
  await store.updateSettings({ compactThresholds: { history: 3 } });
  await store.exportNote('exp-2');
  await store.exportNote('exp-3');
  profile = await store.readProfile();
  assert.deepEqual(
    profile.history.map((h) => h.split('｜').pop()),
    ['exp-1', 'exp-2', 'exp-3']
  );

  await store.updateSettings({ compactThresholds: { history: 2 } });
  await store.exportNote('exp-1'); // re-export moves exp-1 to the end, then cap trims to last 2
  profile = await store.readProfile();
  assert.equal(profile.history.length, 2);
  assert.ok(profile.history[0].endsWith('｜exp-3'));
  assert.ok(profile.history[1].endsWith('｜exp-1'));
  assert.ok(profile.history[1].startsWith(todayLocal()));
  // profile stays valid v1 markdown
  const reread = parseProfileMarkdown(await store.readProfileRaw());
  assert.deepEqual(reread.history, profile.history);

  await assert.rejects(() => store.exportNote('no-such-lesson'), /Lesson not found/);
});

// ---------------------------------------------------------------------------
// serial queues
// ---------------------------------------------------------------------------

test('per-file serial queues keep concurrent writes from losing updates', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'conc', title: '并发', sections: [{ id: 's1', title: 'S1', content: 'c' }] });

  // 10 concurrent quick notes on the same lesson
  await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      store.addQuickNote({ lessonId: 'conc', sectionId: 's1', sectionTitle: 'S1', quote: `q${i}`, answer: `a${i}` })
    )
  );
  let lesson = await store.readLesson('conc');
  assert.equal(lesson.quickNotes.length, 10);

  // 8 concurrent renders of different lessons -> all rows land in index.json (still an array)
  await Promise.all(
    Array.from({ length: 8 }, (_, i) =>
      store.saveLesson({ lessonId: `conc-${i}`, title: `课${i}`, sections: [{ id: 's1', title: 'S1', content: 'c' }] })
    )
  );
  let index = await store.readIndex();
  assert.equal(index.length, 9);
  for (let i = 0; i < 8; i += 1) assert.ok(index.some((x) => x.lessonId === `conc-${i}`), `missing conc-${i}`);
  const rawIndex = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'index.json'), 'utf8'));
  assert.ok(Array.isArray(rawIndex));
  assert.equal(rawIndex.length, 9);

  // 5 concurrent term-note batches on the same lesson -> no lost cards
  await Promise.all(
    Array.from({ length: 5 }, (_, i) =>
      store.upsertTermNotes('conc', [{ term: `并发词${i}`, answer: `解释${i}`, sectionId: 's1' }])
    )
  );
  lesson = await store.readLesson('conc');
  assert.equal(lesson.termNotes.length, 5);

  // concurrent section updates on different ids -> both kept
  await Promise.all([
    store.updateSection('conc', { id: 's2', title: '二', content: '正文二' }),
    store.updateSection('conc', { id: 's3', title: '三', content: '正文三' }),
  ]);
  lesson = await store.readLesson('conc');
  assert.ok(lesson.sections.some((s) => s.id === 's2'));
  assert.ok(lesson.sections.some((s) => s.id === 's3'));

  // concurrent profile updates -> all skills kept
  await Promise.all(
    Array.from({ length: 6 }, (_, i) => store.updateProfile({ addSkill: { domain: `领域${i}`, level: '了解', notes: '' } }))
  );
  const profile = await store.readProfile();
  assert.equal(profile.skills.length, 6);

  // concurrent exports of different lessons -> all history lines present (cap 50) and files written
  await store.updateSettings({ exportDir: path.join(dirs.root, 'exports-conc') });
  const exported = await Promise.all([
    store.exportNote('conc-0'),
    store.exportNote('conc-1'),
    store.exportNote('conc-2'),
  ]);
  assert.equal(new Set(exported.map((e) => e.filePath)).size, 3);
  const profileAfterExport = await store.readProfile();
  assert.equal(profileAfterExport.history.length, 3);
  for (const e of exported) await fs.access(e.filePath);
});

test('a failed locked operation releases its per-file queues', async (t) => {
  const { store } = await makeTempStore(t);
  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });
  await assert.rejects(() => store.updateSection('missing-lesson', { id: 's', content: 'x' }), /Lesson not found/);
  await assert.rejects(() => store.upsertTermNotes('missing-lesson', [{ term: 'a', answer: 'b', sectionId: 's' }]), /Lesson not found/);
  await assert.rejects(() => store.restoreLesson('missing.1.json'), /回收站|不存在/);
  // restoreSnapshot throws after taking the profile / snapshot / settings queues
  await assert.rejects(() => store.restoreSnapshot('nope.md'), /快照不存在/);
  // every queue involved must be usable again afterwards
  await store.updateProfile({ addSkill: { domain: 'B', level: '了解', notes: '' } });
  const profile = await store.readProfile();
  assert.deepEqual(profile.skills.map((s) => s.domain), ['A', 'B']);
  const saved = await store.saveLesson({ lessonId: 'after-failure', title: '失败后仍可保存', sections: [] });
  assert.equal(saved.lesson.lessonId, 'after-failure');
  assert.equal((await store.readIndex()).length, 1);
});

test('updating the same lesson concurrently keeps lesson JSON and index consistent', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'mixed', title: '混合并发', sections: [{ id: 's1', title: 'S1', content: 'c' }] });
  await Promise.all([
    store.updateSection('mixed', { id: 's1', title: 'S1改', content: '改过的正文' }),
    store.upsertTermNotes('mixed', [{ term: '并发术语', answer: '解释', sectionId: 's1' }]),
    store.addQuickNote({ lessonId: 'mixed', sectionId: 's1', sectionTitle: 'S1', quote: 'q', answer: 'a' }),
    store.saveHighlights({ lessonId: 'mixed', highlights: [{ id: 'h1', sectionId: 's1', quote: 'q', note: 'n' }] }),
  ]);
  const lesson = await store.readLesson('mixed');
  assert.equal(lesson.sections[0].content, '改过的正文');
  assert.equal(lesson.termNotes.length, 1);
  assert.equal(lesson.quickNotes.length, 1);
  assert.equal(lesson.highlights.length, 1);
  const idx = (await store.readIndex()).find((i) => i.lessonId === 'mixed');
  assert.equal(idx.termNoteCount, 1);
  assert.equal(idx.quickNoteCount, 1);
  assert.equal(idx.highlightCount, 1);
  assert.equal(idx.updatedAt, lesson.updatedAt);
});
