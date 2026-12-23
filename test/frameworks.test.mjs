// v1.5.0 CONTRACT §A — learning frameworks.
// Covers: lib/frameworks.js pure helpers + 4 built-in teaching templates,
// store list/get/save/delete (dataDir/frameworks/*.json, cache, locks),
// buildState.frameworks, and lesson.frameworkId (save / index / signature /
// package round-trip, legacy null).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import {
  FRAMEWORK_SUBJECT_KINDS,
  BUILTIN_FRAMEWORKS,
  normalizeFramework,
  summarizeFramework,
  slugFrameworkId,
} from '../lib/frameworks.js';
import {
  createStore,
  contentSignature,
  sanitizeImportedLesson,
  normalizeFramework as reexportedNormalizeFramework,
  summarizeFramework as reexportedSummarizeFramework,
  slugFrameworkId as reexportedSlugFrameworkId,
  BUILTIN_FRAMEWORKS as reexportedBuiltins,
  FRAMEWORK_SUBJECT_KINDS as reexportedKinds,
} from '../lib/store.js';
import { makeTempStore } from './store-helpers.mjs';
import { charLen } from '../lib/profile.js';

const SUMMARY_KEYS = ['builtin', 'defaultDepth', 'description', 'icon', 'id', 'name', 'subjectKind'].sort();
const FULL_KEYS = [
  'builtin',
  'createdAt',
  'defaultDepth',
  'description',
  'guide',
  'icon',
  'id',
  'name',
  'stages',
  'subjectKind',
  'updatedAt',
].sort();
const GUIDE =
  '按「钩子 → 直觉 → 机制 → 例子 → 自测」来教：先给一句人话直觉，再讲为什么需要，配一个正例和一个反例，最后用两道题自测。';

function userFramework(overrides = {}) {
  return {
    id: 'my-fw',
    name: '我的框架',
    icon: '🧪',
    description: '一句话说明',
    subjectKind: 'concept',
    defaultDepth: 'L3',
    guide: GUIDE,
    stages: [
      { name: '第一步', goal: '先讲直觉' },
      { name: '第二步', goal: '再讲机制' },
    ],
    ...overrides,
  };
}

async function writeRaw(dirs, name, data) {
  const dir = path.join(dirs.dataDir, 'frameworks');
  await fs.mkdir(dir, { recursive: true });
  await fs.writeFile(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data, null, 2), 'utf8');
}

async function exists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

async function fileNames(dir) {
  try {
    return (await fs.readdir(dir)).sort();
  } catch {
    return [];
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// lib/frameworks.js — built-ins
// ---------------------------------------------------------------------------

test('built-in frameworks: 4 complete, valid, ordered teaching templates', () => {
  assert.deepEqual([...FRAMEWORK_SUBJECT_KINDS], ['project', 'concept', 'book', 'classroom', 'other']);
  assert.equal(BUILTIN_FRAMEWORKS.length, 4);
  const expected = [
    ['project', '🧭', '项目拆解', 'project'],
    ['concept', '💡', '概念速学', 'concept'],
    ['book', '📖', '书/章节精读', 'book'],
    ['classroom', '🏫', '课堂/教材伴学', 'classroom'],
  ];
  BUILTIN_FRAMEWORKS.forEach((fw, i) => {
    const [id, icon, name, kind] = expected[i];
    assert.equal(fw.id, id);
    assert.equal(fw.icon, icon);
    assert.equal(fw.name, name);
    assert.equal(fw.subjectKind, kind);
    assert.equal(fw.defaultDepth, 'L2');
    assert.equal(fw.builtin, true);
    assert.ok(fw.description && charLen(fw.description) <= 80, `${id} description`);
    const guideLen = charLen(fw.guide);
    assert.ok(guideLen >= 300 && guideLen <= 600, `${id} guide should be 300-600 chars, got ${guideLen}`);
    // Also satisfy a stricter "字" reading: >= 300 Chinese characters.
    const cjk = (fw.guide.match(/[\u4e00-\u9fff]/g) || []).length;
    assert.ok(cjk >= 300, `${id} guide should carry >= 300 Chinese chars, got ${cjk}`);
    assert.ok(Array.isArray(fw.stages) && fw.stages.length >= 5 && fw.stages.length <= 8, `${id} stages`);
    for (const st of fw.stages) {
      assert.ok(st.name && charLen(st.name) <= 20, `${id} stage name: ${st.name}`);
      assert.ok(st.goal && charLen(st.goal) <= 80, `${id} stage goal: ${st.goal}`);
    }
    const res = normalizeFramework(fw);
    assert.equal(res.ok, true, `${id} should normalize cleanly`);
    assert.deepEqual(res.warnings, []);
    assert.equal(res.framework.builtin, true);
    assert.equal(res.framework.createdAt, null);
    assert.equal(res.framework.updatedAt, null);
  });
  assert.equal(Object.isFrozen(BUILTIN_FRAMEWORKS), true);

  // Each guide really teaches the subject-specific method from CONTRACT §A1.
  const byId = Object.fromEntries(BUILTIN_FRAMEWORKS.map((fw) => [fw.id, fw]));
  for (const kw of ['pitch', 'overview', 'sections', '验收', '复验', '风险']) {
    assert.ok(byId.project.guide.includes(kw), `project guide should mention ${kw}`);
  }
  for (const kw of ['钩子', '直觉', '为什么需要', '类比', '反例', '误区', '自测']) {
    assert.ok(byId.concept.guide.includes(kw), `concept guide should mention ${kw}`);
  }
  for (const kw of ['地图', '主线', '论点', '证据', '行动', '延伸']) {
    assert.ok(byId.book.guide.includes(kw), `book guide should mention ${kw}`);
  }
  for (const kw of ['大纲', '要点', '例题', '易错', '复习', '自测']) {
    assert.ok(byId.classroom.guide.includes(kw), `classroom guide should mention ${kw}`);
  }
});

test('slugFrameworkId: canonical lowercase ids, everything else rejected', () => {
  assert.equal(slugFrameworkId('my-fw_1'), 'my-fw_1');
  assert.equal(slugFrameworkId(' MyFW '), 'myfw');
  assert.equal(slugFrameworkId('PROJECT'), 'project');
  assert.equal(slugFrameworkId('a'.repeat(40)), 'a'.repeat(40));
  assert.equal(slugFrameworkId('a'.repeat(41)), '');
  for (const bad of ['', '   ', null, undefined, 'has space', '中文框架', 'a/b', 'a.b', '../escape', 'a:b', '🔥', {}, ['x']]) {
    assert.equal(slugFrameworkId(bad), '', `bad id ${JSON.stringify(bad)}`);
  }
});

test('normalizeFramework: defaults, full shape, timestamp passthrough, extra fields dropped', () => {
  const min = normalizeFramework({ id: 'demo', name: '  示例  ', guide: '  教法  ', secret: 'x' });
  assert.equal(min.ok, true);
  assert.deepEqual(min.warnings, []);
  assert.deepEqual(Object.keys(min.framework).sort(), FULL_KEYS);
  const fw = min.framework;
  assert.equal(fw.id, 'demo');
  assert.equal(fw.name, '示例');
  assert.equal(fw.icon, '💡');
  assert.equal(fw.description, '');
  assert.equal(fw.subjectKind, 'other');
  assert.equal(fw.defaultDepth, 'L2');
  assert.equal(fw.guide, '教法');
  assert.deepEqual(fw.stages, []);
  assert.equal(fw.builtin, false);
  assert.equal(fw.createdAt, null);
  assert.equal(fw.updatedAt, null);
  assert.equal('secret' in fw, false);

  const full = normalizeFramework({
    ...userFramework({ createdAt: ' 2026-01-01T00:00:00.000Z ', updatedAt: '2026-01-02T00:00:00.000Z' }),
    extra: 1,
  });
  assert.equal(full.ok, true);
  assert.equal(full.framework.id, 'my-fw');
  assert.equal(full.framework.icon, '🧪');
  assert.equal(full.framework.description, '一句话说明');
  assert.equal(full.framework.subjectKind, 'concept');
  assert.equal(full.framework.defaultDepth, 'L3');
  assert.deepEqual(full.framework.stages, [
    { name: '第一步', goal: '先讲直觉' },
    { name: '第二步', goal: '再讲机制' },
  ]);
  assert.equal(full.framework.builtin, false);
  assert.equal(full.framework.createdAt, '2026-01-01T00:00:00.000Z');
  assert.equal(full.framework.updatedAt, '2026-01-02T00:00:00.000Z');
  assert.equal('extra' in full.framework, false);

  // builtin rules: built-in ids are always builtin; explicit boolean is kept
  assert.equal(normalizeFramework({ id: 'project', name: '副本', guide: 'g' }).framework.builtin, true);
  assert.equal(normalizeFramework({ id: 'project', name: '副本', guide: 'g', builtin: false }).framework.builtin, true);
  assert.equal(normalizeFramework({ id: 'custom-x', name: 'X', guide: 'g', builtin: true }).framework.builtin, true);
  assert.equal(normalizeFramework({ id: 'custom-x', name: 'X', guide: 'g' }).framework.builtin, false);
  assert.equal(normalizeFramework({ id: 'custom-x', name: 'X', guide: 'g', builtin: 'yes' }).framework.builtin, false);

  // invalid timestamps -> null
  const badTs = normalizeFramework(userFramework({ createdAt: 'not-a-date', updatedAt: 12345 }));
  assert.equal(badTs.framework.createdAt, null);
  assert.equal(badTs.framework.updatedAt, null);
});

test('normalizeFramework: missing/invalid id, name or guide fails closed', () => {
  for (const bad of [null, undefined, 'x', 42, [], true]) {
    const r = normalizeFramework(bad);
    assert.equal(r.ok, false);
    assert.equal(r.framework, null);
    assert.match(r.warnings[0], /JSON 对象/);
  }
  for (const id of [undefined, null, '', '   ', 'bad id', '中文', 'a.b', 'a/b', 'a'.repeat(41)]) {
    const r = normalizeFramework({ ...userFramework(), id });
    assert.equal(r.ok, false, `id ${JSON.stringify(id)} should be rejected`);
    assert.equal(r.framework, null);
    assert.ok(r.warnings[0].includes('id 不合法'), r.warnings[0]);
  }
  const noName = normalizeFramework({ id: 'no-name', name: '   ', guide: GUIDE });
  assert.equal(noName.ok, false);
  assert.equal(noName.framework, null);
  assert.match(noName.warnings[0], /name/);
  const noGuide = normalizeFramework({ id: 'no-guide', name: '有名字', guide: '   ' });
  assert.equal(noGuide.ok, false);
  assert.match(noGuide.warnings[0], /guide/);
  const missingGuide = normalizeFramework({ id: 'no-guide', name: '有名字' });
  assert.equal(missingGuide.ok, false);
  assert.match(missingGuide.warnings[0], /guide/);
});

test('normalizeFramework: caps clip optional fields with warnings; invalid enums fall back', () => {
  const longName = '名'.repeat(40);
  const longGuide = '导'.repeat(6005);
  const longDesc = '述'.repeat(100);
  const longIcon = '🔣'.repeat(12);
  const longStage = '阶'.repeat(30);
  const longGoal = '标'.repeat(100);
  const r = normalizeFramework({
    id: 'caps',
    name: longName,
    icon: longIcon,
    description: longDesc,
    subjectKind: 'weird',
    defaultDepth: 'L9',
    guide: longGuide,
    stages: [{ name: longStage, goal: longGoal }],
  });
  assert.equal(r.ok, true);
  const fw = r.framework;
  assert.equal(charLen(fw.name), 30);
  assert.equal(fw.name, '名'.repeat(30));
  assert.equal(charLen(fw.icon), 8);
  assert.equal(charLen(fw.description), 80);
  assert.equal(charLen(fw.guide), 6000);
  assert.equal(fw.subjectKind, 'other');
  assert.equal(fw.defaultDepth, 'L2');
  assert.equal(charLen(fw.stages[0].name), 20);
  assert.equal(charLen(fw.stages[0].goal), 80);
  const joined = r.warnings.join('\n');
  for (const kw of [
    'name 超过 30',
    'icon 超过 8',
    'description 超过 80',
    'guide 超过 6000',
    'subjectKind',
    'defaultDepth',
    '阶段 name 超过 20',
    'goal 超过 80',
  ]) {
    assert.ok(joined.includes(kw), `missing warning: ${kw}\n${joined}`);
  }

  // emoji truncation stays on code-point boundaries
  const emoji = normalizeFramework({ id: 'emoji', name: '😀'.repeat(35), icon: '🧪'.repeat(9), guide: 'g' });
  assert.equal(emoji.ok, true);
  assert.equal(emoji.framework.name, '😀'.repeat(30));
  assert.equal(emoji.framework.icon, '🧪'.repeat(8));

  // stages: non-array ignored, empty name / non-object skipped, missing goal OK
  const mixed = normalizeFramework({
    id: 'stages',
    name: 'S',
    guide: 'g',
    stages: [{ name: '', goal: 'x' }, { name: 'A' }, null, 'bad', { name: 'B', goal: 'g' }],
  });
  assert.deepEqual(mixed.framework.stages, [
    { name: 'A', goal: '' },
    { name: 'B', goal: 'g' },
  ]);
  assert.ok(mixed.warnings.some((w) => w.includes('name 为空')));
  assert.ok(mixed.warnings.some((w) => w.includes('非对象')));
  const nonArray = normalizeFramework({ id: 'stages2', name: 'S', guide: 'g', stages: 'nope' });
  assert.deepEqual(nonArray.framework.stages, []);
  assert.ok(nonArray.warnings.some((w) => w.includes('stages 不是数组')));
  const many = normalizeFramework({
    id: 'many',
    name: 'S',
    guide: 'g',
    stages: Array.from({ length: 12 }, (_, i) => ({ name: `步${i + 1}`, goal: '目标' })),
  });
  assert.equal(many.framework.stages.length, 8);
  assert.ok(many.warnings.some((w) => w.includes('超过上限 8')));

  // non-string icon falls back to default with a warning
  const badIcon = normalizeFramework({ id: 'bad-icon', name: 'S', guide: 'g', icon: 123 });
  assert.equal(badIcon.framework.icon, '💡');
  assert.ok(badIcon.warnings.some((w) => w.includes('icon')));
});

test('summarizeFramework: 7-field pick-only shape, builtin flags, tolerant fallback', () => {
  for (const fw of BUILTIN_FRAMEWORKS) {
    const s = summarizeFramework(fw);
    assert.deepEqual(Object.keys(s).sort(), SUMMARY_KEYS);
    assert.equal(s.id, fw.id);
    assert.equal(s.name, fw.name);
    assert.equal(s.icon, fw.icon);
    assert.equal(s.description, fw.description);
    assert.equal(s.subjectKind, fw.subjectKind);
    assert.equal(s.defaultDepth, fw.defaultDepth);
    assert.equal(s.builtin, true);
    assert.equal('guide' in s, false);
    assert.equal('stages' in s, false);
    assert.equal('createdAt' in s, false);
    assert.deepEqual(summarizeFramework(normalizeFramework(fw).framework), s);
  }
  const user = userFramework({ id: 'user-s' });
  assert.deepEqual(summarizeFramework(user), {
    id: 'user-s',
    name: '我的框架',
    icon: '🧪',
    description: '一句话说明',
    subjectKind: 'concept',
    defaultDepth: 'L3',
    builtin: false,
  });
  // tolerant: an incomplete raw still yields a safe 7-field summary
  const partial = summarizeFramework({ id: 'project' });
  assert.deepEqual(Object.keys(partial).sort(), SUMMARY_KEYS);
  assert.equal(partial.id, 'project');
  assert.equal(partial.builtin, true);
  assert.deepEqual(summarizeFramework(null), {
    id: '',
    name: '',
    icon: '💡',
    description: '',
    subjectKind: 'other',
    defaultDepth: 'L2',
    builtin: false,
  });
});

test('store.js re-exports the framework helpers + built-ins (same references)', () => {
  assert.equal(reexportedNormalizeFramework, normalizeFramework);
  assert.equal(reexportedSummarizeFramework, summarizeFramework);
  assert.equal(reexportedSlugFrameworkId, slugFrameworkId);
  assert.equal(reexportedBuiltins, BUILTIN_FRAMEWORKS);
  assert.equal(reexportedKinds, FRAMEWORK_SUBJECT_KINDS);
});

// ---------------------------------------------------------------------------
// store — list / get / save / delete
// ---------------------------------------------------------------------------

test('store: framework API exposed; fresh store lists the 4 built-ins only; getFramework returns full clones', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  for (const fn of ['listFrameworks', 'getFramework', 'saveFramework', 'deleteFramework']) {
    assert.equal(typeof store[fn], 'function', `store.${fn}`);
  }
  assert.equal(store.frameworksDir, path.join(dirs.dataDir, 'frameworks'));
  const list = await store.listFrameworks();
  assert.deepEqual(list.map((f) => f.id), ['project', 'concept', 'book', 'classroom']);
  for (const item of list) {
    assert.deepEqual(Object.keys(item).sort(), SUMMARY_KEYS);
    assert.equal(item.builtin, true);
    assert.equal('guide' in item, false);
  }
  assert.equal(await exists(store.frameworksDir), false, 'listing never creates the frameworks dir');

  const concept = await store.getFramework('concept');
  assert.deepEqual(Object.keys(concept).sort(), FULL_KEYS);
  assert.equal(concept.builtin, true);
  assert.equal(concept.name, '概念速学');
  assert.ok(Array.isArray(concept.stages) && concept.stages.length === 6);
  assert.ok(charLen(concept.guide) >= 300);
  assert.equal(concept.createdAt, null);

  // uppercase / padded ids still resolve to the built-in
  assert.equal((await store.getFramework(' Project ')).id, 'project');
  for (const missing of ['nope', '', '   ', null, undefined, '../project', 'a/b', 'a'.repeat(41)]) {
    assert.equal(await store.getFramework(missing), null, `get ${JSON.stringify(missing)}`);
  }

  // callers get copies, not the shared built-in object
  const first = await store.getFramework('project');
  first.name = 'HACK';
  first.stages[0].name = 'HACK';
  const second = await store.getFramework('project');
  assert.equal(second.name, '项目拆解');
  assert.equal(second.stages[0].name, '客户钩子');
  assert.equal(BUILTIN_FRAMEWORKS[0].name, '项目拆解');
  assert.equal((await store.listFrameworks())[0].name, '项目拆解');
});

test('saveFramework: validates, writes normalized <id>.json (indent 2), returns framework + warnings', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const raw = {
    ...userFramework({ id: 'My-FW', description: '述'.repeat(100) }),
    builtin: true,
    secret: 'drop-me',
    createdAt: '2000-01-01T00:00:00.000Z',
  };
  const { framework, warnings } = await store.saveFramework(raw);
  assert.equal(framework.id, 'my-fw');
  assert.equal(framework.builtin, false, 'store always saves user frameworks as builtin:false');
  assert.equal(framework.name, '我的框架');
  assert.equal(framework.subjectKind, 'concept');
  assert.equal(framework.defaultDepth, 'L3');
  assert.deepEqual(framework.stages, [
    { name: '第一步', goal: '先讲直觉' },
    { name: '第二步', goal: '再讲机制' },
  ]);
  assert.equal(charLen(framework.description), 80);
  assert.ok(warnings.some((w) => w.includes('description 超过 80')));
  assert.match(framework.createdAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.match(framework.updatedAt, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
  assert.notEqual(framework.createdAt, '2000-01-01T00:00:00.000Z', 'store owns timestamps, not the caller');

  const file = path.join(dirs.dataDir, 'frameworks', 'my-fw.json');
  assert.deepEqual(await fileNames(store.frameworksDir), ['my-fw.json']);
  const text = await fs.readFile(file, 'utf8');
  assert.ok(text.includes('\n  "id": "my-fw"'), 'JSON is 2-space indented');
  const onDisk = JSON.parse(text);
  assert.deepEqual(onDisk, framework);
  assert.equal('secret' in onDisk, false);
  assert.equal(onDisk.builtin, false);

  // caller mutations never leak back into the stored object
  framework.name = 'MUTATED';
  assert.equal((await store.getFramework('my-fw')).name, '我的框架');

  // list summary reflects it: 4 built-ins first, then the user one; get is full
  const list = await store.listFrameworks();
  assert.deepEqual(list.map((f) => f.id), ['project', 'concept', 'book', 'classroom', 'my-fw']);
  assert.equal(list[4].builtin, false);
  assert.deepEqual(Object.keys(list[4]).sort(), SUMMARY_KEYS);
  assert.equal((await store.getFramework('my-fw')).name, '我的框架');
});

test('saveFramework: update preserves createdAt, refreshes updatedAt and file content', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const first = (await store.saveFramework(userFramework({ id: 'upd', name: '初版' }))).framework;
  await sleep(20);
  const second = (
    await store.saveFramework(userFramework({ id: 'upd', name: '二版', stages: [{ name: '新阶段', goal: '新目标' }] }))
  ).framework;
  assert.equal(second.createdAt, first.createdAt, 'createdAt is preserved across updates');
  assert.notEqual(second.updatedAt, first.updatedAt, 'updatedAt moves forward');
  assert.ok(Date.parse(second.updatedAt) > Date.parse(first.updatedAt));
  assert.equal(second.name, '二版');
  assert.deepEqual(second.stages, [{ name: '新阶段', goal: '新目标' }]);
  const onDisk = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'frameworks', 'upd.json'), 'utf8'));
  assert.deepEqual(onDisk, second);
  assert.equal((await store.getFramework('upd')).name, '二版');
  assert.equal((await store.listFrameworks()).find((f) => f.id === 'upd').name, '二版');
  assert.deepEqual(await fileNames(store.frameworksDir), ['upd.json'], 'updating never leaves extra files');
});

test('saveFramework: refuses built-in ids and invalid input, writing nothing', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const fwDir = path.join(dirs.dataDir, 'frameworks');
  for (const builtinId of ['project', 'concept', 'book', 'classroom']) {
    await assert.rejects(() => store.saveFramework({ ...userFramework(), id: builtinId }), {
      message: '内置框架不可覆盖，请用新 id（可复制为新框架）',
    });
  }
  assert.equal(await exists(path.join(fwDir, 'project.json')), false);
  assert.equal(await exists(fwDir), false, 'rejected built-in overwrite writes nothing');
  assert.deepEqual((await store.listFrameworks()).map((f) => f.id), ['project', 'concept', 'book', 'classroom']);
  assert.equal((await store.getFramework('project')).name, '项目拆解');

  // null / primitive / missing fields / bad id: every one throws, nothing is written
  const invalid = [
    [null, /框架无效：必须是 JSON 对象/],
    [undefined, /框架无效：必须是 JSON 对象/],
    [[], /框架无效：必须是 JSON 对象/],
    ['x', /框架无效：必须是 JSON 对象/],
    [{}, /id 不合法/],
    [userFramework({ id: '' }), /id 不合法/],
    [userFramework({ id: 'bad id' }), /id 不合法/],
    [userFramework({ id: 'a'.repeat(41) }), /id 不合法/],
    [{ id: 'no-name', guide: GUIDE }, /name/],
    [userFramework({ name: '   ' }), /name/],
    [{ id: 'no-guide', name: '无教法' }, /guide/],
    [userFramework({ guide: '   ' }), /guide/],
  ];
  for (const [raw, pattern] of invalid) {
    await assert.rejects(() => store.saveFramework(raw), pattern);
  }
  assert.equal(await exists(fwDir), false, 'invalid saves never create the frameworks dir');

  // a failed update never mutates the stored framework
  const before = (await store.saveFramework(userFramework({ id: 'keep-me' }))).framework;
  await sleep(10);
  await assert.rejects(() => store.saveFramework({ id: 'keep-me', name: '坏更新', guide: '' }), /guide/);
  const after = await store.getFramework('keep-me');
  assert.deepEqual(after, before);
  assert.equal((await store.listFrameworks()).find((f) => f.id === 'keep-me').name, '我的框架');
});

test('deleteFramework: user true, missing false, built-in throws, traversal is a no-op', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveFramework(userFramework({ id: 'del-a' }));
  await store.saveFramework(userFramework({ id: 'del-b' }));
  assert.equal(await store.deleteFramework('del-a'), true);
  assert.equal(await exists(path.join(dirs.dataDir, 'frameworks', 'del-a.json')), false);
  assert.equal(await store.getFramework('del-a'), null);
  assert.equal(await store.deleteFramework('del-a'), false, 'second delete is false');
  assert.equal(await store.deleteFramework('never-existed'), false);
  assert.equal(await store.deleteFramework(''), false);
  assert.equal(await store.deleteFramework(null), false);
  for (const builtinId of ['project', 'concept', 'book', 'classroom']) {
    await assert.rejects(() => store.deleteFramework(builtinId), { message: '内置框架不可删除' });
  }
  assert.equal((await store.listFrameworks()).map((f) => f.id).join(','), 'project,concept,book,classroom,del-b');
  assert.equal((await store.getFramework('project')).name, '项目拆解');

  // path traversal / invalid ids never touch anything outside frameworks/
  const sibling = path.join(dirs.dataDir, 'escape.json');
  await fs.writeFile(sibling, '{"id":"escape"}', 'utf8');
  for (const bad of ['../escape', '..\\escape', 'a/b', 'a.b', 'bad id', 'x'.repeat(41)]) {
    assert.equal(await store.deleteFramework(bad), false, `delete ${JSON.stringify(bad)}`);
  }
  assert.equal(await exists(sibling), true);
  assert.equal(await exists(path.join(dirs.dataDir, 'frameworks', 'del-b.json')), true);

  // a hand-written valid user file is deletable too
  await writeRaw(dirs, 'raw-user.json', userFramework({ id: 'raw-user' }));
  assert.equal(await store.deleteFramework('raw-user'), true);
  assert.equal(await exists(path.join(dirs.dataDir, 'frameworks', 'raw-user.json')), false);
});

test('listFrameworks: built-ins first, user sorted by id, bad files skipped, built-in ids never overridden', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await writeRaw(dirs, 'zebra.json', userFramework({ id: 'zebra', name: 'Z' }));
  await writeRaw(dirs, 'alpha.json', userFramework({ id: 'alpha', name: 'A' }));
  await writeRaw(dirs, 'mango.json', userFramework({ id: 'mango', name: 'M' }));
  await writeRaw(dirs, 'smuggle.json', { ...userFramework({ id: 'smuggle', name: 'S' }), builtin: true });
  await writeRaw(dirs, 'broken.json', '{not json');
  await writeRaw(dirs, 'array.json', '[]');
  await writeRaw(dirs, 'number.json', '42');
  await writeRaw(dirs, 'empty-guide.json', { id: 'empty-guide', name: '无教法', guide: '' });
  await writeRaw(dirs, 'empty-name.json', { id: 'empty-name', name: '', guide: 'g' });
  await writeRaw(dirs, 'mismatch.json', userFramework({ id: 'other-id', name: '文件名不符' }));
  await writeRaw(dirs, 'dupe.json', userFramework({ id: 'alpha', name: '重复的 alpha' }));
  await writeRaw(dirs, 'BadCase.json', userFramework({ id: 'badcase', name: '大写文件名' }));
  await writeRaw(dirs, 'project.json', userFramework({ id: 'project', name: '想覆盖内置', guide: '想覆盖内置的教法' }));
  await writeRaw(dirs, 'notes.txt', 'hello');
  await fs.mkdir(path.join(dirs.dataDir, 'frameworks', 'subdir.json'), { recursive: true });

  const list = await store.listFrameworks();
  assert.deepEqual(
    list.map((f) => f.id),
    ['project', 'concept', 'book', 'classroom', 'alpha', 'mango', 'smuggle', 'zebra']
  );
  assert.deepEqual(list.map((f) => f.builtin), [true, true, true, true, false, false, false, false]);
  assert.equal(list[0].name, '项目拆解', 'a project.json file can never override the built-in');
  assert.equal(list[4].name, 'A');
  assert.equal(list[6].builtin, false, 'a user file cannot smuggle builtin:true');
  const project = await store.getFramework('project');
  assert.equal(project.name, '项目拆解');
  assert.ok(project.guide.includes('按「客户钩子'));
  assert.equal((await store.getFramework('smuggle')).builtin, false);

  for (const badId of [
    'broken',
    'array',
    'number',
    'empty-guide',
    'empty-name',
    'mismatch',
    'other-id',
    'dupe',
    'badcase',
    'BadCase',
    'subdir',
    'notes',
  ]) {
    assert.equal(await store.getFramework(badId), null, `bad file ${badId} must not resolve`);
  }

  // buildState exposes exactly the same summaries
  const state = await store.buildState();
  assert.deepEqual(state.frameworks, list);
});

test('listFrameworks: mtime/size cache sees external writes/deletes; own save/delete are immediate', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const dir = path.join(dirs.dataDir, 'frameworks');
  await store.saveFramework(userFramework({ id: 'cache-a', name: 'A1' }));
  assert.equal((await store.listFrameworks()).find((f) => f.id === 'cache-a').name, 'A1');

  // external overwrite: different content/size/mtime must be picked up
  await sleep(20);
  await fs.writeFile(
    path.join(dir, 'cache-a.json'),
    JSON.stringify(userFramework({ id: 'cache-a', name: 'A2 externally updated' }), null, 2),
    'utf8'
  );
  assert.equal((await store.listFrameworks()).find((f) => f.id === 'cache-a').name, 'A2 externally updated');
  assert.equal((await store.getFramework('cache-a')).name, 'A2 externally updated');
  assert.equal((await store.buildState()).frameworks.find((f) => f.id === 'cache-a').name, 'A2 externally updated');

  // external add
  await writeRaw(dirs, 'cache-b.json', userFramework({ id: 'cache-b', name: 'B' }));
  assert.deepEqual((await store.listFrameworks()).map((f) => f.id).slice(-2), ['cache-a', 'cache-b']);

  // external delete
  await fs.rm(path.join(dir, 'cache-b.json'));
  assert.equal((await store.listFrameworks()).some((f) => f.id === 'cache-b'), false);

  // own save/delete are visible immediately (no cache staleness even within the same ms)
  const saved = (await store.saveFramework(userFramework({ id: 'cache-a', name: 'A3 own save' }))).framework;
  assert.equal((await store.listFrameworks()).find((f) => f.id === 'cache-a').name, 'A3 own save');
  assert.equal((await store.buildState()).frameworks.find((f) => f.id === 'cache-a').name, saved.name);
  assert.equal(await store.deleteFramework('cache-a'), true);
  assert.equal((await store.listFrameworks()).some((f) => f.id === 'cache-a'), false);
  assert.equal((await store.buildState()).frameworks.some((f) => f.id === 'cache-a'), false);

  // broken external overwrite disappears from the list instead of crashing
  await writeRaw(dirs, 'cache-c.json', userFramework({ id: 'cache-c', name: 'C' }));
  assert.equal((await store.listFrameworks()).some((f) => f.id === 'cache-c'), true);
  await sleep(20);
  await fs.writeFile(path.join(dir, 'cache-c.json'), '{broken now', 'utf8');
  assert.equal((await store.listFrameworks()).some((f) => f.id === 'cache-c'), false);
  assert.equal(await store.getFramework('cache-c'), null);
});

test('buildState: frameworks summaries alongside the existing state; missing dataDir still works', async (t) => {
  const { store } = await makeTempStore(t);
  let state = await store.buildState();
  assert.deepEqual(state.frameworks, await store.listFrameworks());
  assert.deepEqual(state.frameworks.map((f) => f.id), ['project', 'concept', 'book', 'classroom']);
  assert.equal(state.currentLesson, null);
  for (const key of [
    'currentLesson',
    'lessonsIndex',
    'profile',
    'profilePath',
    'settings',
    'profileStats',
    'profileDraft',
    'snapshots',
    'autoCompacted',
  ]) {
    assert.ok(key in state, `old state field ${key}`);
  }
  await store.saveFramework(userFramework({ id: 'state-fw' }));
  state = await store.buildState();
  assert.deepEqual(state.frameworks.map((f) => f.id), ['project', 'concept', 'book', 'classroom', 'state-fw']);
  assert.deepEqual(Object.keys(state.frameworks[4]).sort(), SUMMARY_KEYS);
  await store.deleteFramework('state-fw');
  assert.deepEqual((await store.buildState()).frameworks.map((f) => f.id), ['project', 'concept', 'book', 'classroom']);

  // a brand-new dataDir (never created) must not break list/get/buildState; save creates it.
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cl-fw-fresh-'));
  t.after(async () => {
    await fs.rm(root, { recursive: true, force: true });
  });
  const dataDir = path.join(root, 'brand-new', 'data');
  const fresh = createStore({
    dataDir,
    profilePath: path.join(root, 'profile.md'),
    notesDir: path.join(root, 'notes'),
  });
  assert.equal(await exists(dataDir), false);
  assert.deepEqual((await fresh.listFrameworks()).map((f) => f.id), ['project', 'concept', 'book', 'classroom']);
  assert.equal((await fresh.getFramework('book')).name, '书/章节精读');
  const freshState = await fresh.buildState();
  assert.deepEqual(freshState.frameworks.map((f) => f.id), ['project', 'concept', 'book', 'classroom']);
  assert.equal(freshState.currentLesson, null);
  assert.equal(await exists(dataDir), false, 'read paths never create the data dir');
  const saved = await fresh.saveFramework(userFramework({ id: 'fresh-fw' }));
  assert.equal(await exists(path.join(dataDir, 'frameworks', 'fresh-fw.json')), true);
  assert.ok(saved.framework.createdAt.length > 0);
  assert.deepEqual((await fresh.listFrameworks()).map((f) => f.id), ['project', 'concept', 'book', 'classroom', 'fresh-fw']);
});

test('concurrent framework saves/list/delete are serialized and coherent', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const [a1, b, c, a2, listDuring] = await Promise.all([
    store.saveFramework(userFramework({ id: 'race-a', name: 'A first' })),
    store.saveFramework(userFramework({ id: 'race-b', name: 'B' })),
    store.saveFramework(userFramework({ id: 'race-c', name: 'C' })),
    store.saveFramework(userFramework({ id: 'race-a', name: 'A second' })),
    store.listFrameworks(),
  ]);
  assert.ok(Array.isArray(listDuring));
  assert.equal(a1.framework.createdAt, a2.framework.createdAt, 'concurrent saves preserve the first createdAt');
  assert.ok(Date.parse(a2.framework.updatedAt) >= Date.parse(a1.framework.updatedAt));
  assert.equal(b.framework.id, 'race-b');
  assert.equal(c.framework.id, 'race-c');
  assert.deepEqual(await fileNames(store.frameworksDir), ['race-a.json', 'race-b.json', 'race-c.json']);
  const finalList = await store.listFrameworks();
  assert.deepEqual(
    finalList.map((f) => f.id),
    ['project', 'concept', 'book', 'classroom', 'race-a', 'race-b', 'race-c']
  );
  const storedA = await store.getFramework('race-a');
  assert.equal(storedA.name, 'A second');
  const onDiskA = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'frameworks', 'race-a.json'), 'utf8'));
  assert.deepEqual(onDiskA, storedA, 'list/get never disagree with the file');

  // concurrent save + delete on the same id: no throw, and list/get agree afterwards
  const [saveRes, delRes] = await Promise.allSettled([
    store.saveFramework(userFramework({ id: 'race-x', name: 'X' })),
    store.deleteFramework('race-x'),
  ]);
  assert.equal(saveRes.status, 'fulfilled');
  assert.equal(delRes.status, 'fulfilled');
  assert.equal(typeof delRes.value, 'boolean');
  const listed = (await store.listFrameworks()).some((f) => f.id === 'race-x');
  const got = await store.getFramework('race-x');
  assert.equal(!!got, listed, 'list and get agree after a concurrent save/delete');
  if (listed) {
    assert.equal(got.name, 'X');
    assert.equal(await store.deleteFramework('race-x'), true);
  }
});

// ---------------------------------------------------------------------------
// lesson.frameworkId — save / read / index / state / signature / package
// ---------------------------------------------------------------------------

test('lesson.frameworkId: save/read/index/state, trim + 40-char cap, legacy lessons read null', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const plain = await store.saveLesson({
    lessonId: 'fw-plain',
    title: '没有框架',
    sections: [{ id: 's1', title: 'S', content: 'C' }],
  });
  assert.equal(plain.lesson.frameworkId, null);
  assert.equal(plain.state.lessonsIndex.find((r) => r.lessonId === 'fw-plain').frameworkId, null);
  assert.equal(plain.state.currentLesson.frameworkId, null);

  const saved = await store.saveLesson({
    lessonId: 'fw-lesson',
    title: '概念课',
    frameworkId: '  concept  ',
    sections: [{ id: 's1', title: 'S', content: 'C' }],
  });
  assert.equal(saved.lesson.frameworkId, 'concept');
  assert.equal(saved.state.lessonsIndex.find((r) => r.lessonId === 'fw-lesson').frameworkId, 'concept');
  assert.equal((await store.readLesson('fw-lesson')).frameworkId, 'concept');
  const onDisk = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'lessons', 'fw-lesson.json'), 'utf8'));
  assert.equal(onDisk.frameworkId, 'concept');
  assert.equal((await store.buildState('fw-lesson')).currentLesson.frameworkId, 'concept');

  // updating without frameworkId keeps the existing value
  const kept = await store.saveLesson({
    lessonId: 'fw-lesson',
    title: '概念课（改）',
    sections: [{ id: 's1', title: 'S', content: 'C2' }],
  });
  assert.equal(kept.lesson.frameworkId, 'concept');
  assert.equal(kept.state.lessonsIndex.find((r) => r.lessonId === 'fw-lesson').frameworkId, 'concept');

  // explicit invalid / empty values become null (41 chars, non-string, whitespace)
  const cleared = await store.saveLesson({
    lessonId: 'fw-lesson',
    title: '概念课（清空）',
    frameworkId: '   ',
    sections: [{ id: 's1', title: 'S', content: 'C3' }],
  });
  assert.equal(cleared.lesson.frameworkId, null);
  assert.equal(cleared.state.lessonsIndex.find((r) => r.lessonId === 'fw-lesson').frameworkId, null);
  for (const bad of ['f'.repeat(41), 123, { id: 'concept' }, true, null, ['concept']]) {
    const r = await store.saveLesson({
      lessonId: 'fw-lesson',
      title: '概念课（非法）',
      frameworkId: bad,
      sections: [{ id: 's1', title: 'S', content: 'C4' }],
    });
    assert.equal(r.lesson.frameworkId, null, `invalid frameworkId ${JSON.stringify(bad)} -> null`);
  }

  // 40 code points is the inclusive upper bound and is kept (not limited to slugs)
  const maxed = await store.saveLesson({
    lessonId: 'fw-max',
    title: '上限',
    frameworkId: '  ' + 'é'.repeat(40) + '  ',
    sections: [],
  });
  assert.equal(maxed.lesson.frameworkId, 'é'.repeat(40));

  // legacy lesson + legacy index row (no frameworkId field at all) read back as null
  const legacyLesson = {
    lessonId: 'legacy-fw',
    parentLessonId: null,
    branchAnchorQuote: '',
    branchAnchorSection: '',
    title: '旧课',
    projectType: '',
    depth: 'L2',
    circledPromptSummary: '',
    pitch: null,
    overview: null,
    sections: [{ id: 's1', title: 'S', content: 'C' }],
    principlesTable: [],
    decisions: [],
    glossary: [],
    highlights: [],
    quickNotes: [],
    restateFeedbacks: {},
    termNotes: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  };
  await fs.writeFile(path.join(dirs.dataDir, 'lessons', 'legacy-fw.json'), JSON.stringify(legacyLesson, null, 2), 'utf8');
  const indexRaw = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'index.json'), 'utf8'));
  indexRaw.push({
    lessonId: 'legacy-fw',
    title: '旧课',
    depth: 'L2',
    updatedAt: '2026-01-02T00:00:00.000Z',
    createdAt: '2026-01-01T00:00:00.000Z',
  });
  await fs.writeFile(path.join(dirs.dataDir, 'index.json'), JSON.stringify(indexRaw, null, 2), 'utf8');
  assert.equal((await store.readLesson('legacy-fw')).frameworkId, null);
  const legacyState = await store.buildState('legacy-fw');
  assert.equal(legacyState.currentLesson.frameworkId, null);
  assert.equal(legacyState.lessonsIndex.find((r) => r.lessonId === 'legacy-fw').frameworkId, null);

  // re-saving a legacy lesson writes an explicit null into lesson + index
  const resaved = await store.saveLesson({
    lessonId: 'legacy-fw',
    title: '旧课',
    sections: [{ id: 's1', title: 'S', content: 'C' }],
  });
  assert.equal(resaved.lesson.frameworkId, null);
  assert.equal(resaved.state.lessonsIndex.find((r) => r.lessonId === 'legacy-fw').frameworkId, null);
});

test('contentSignature covers frameworkId; notes/timestamps stay excluded; changing it archives a version', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const base = { title: '概念', depth: 'L2', sections: [{ id: 's1', title: 'S', content: 'C' }], frameworkId: 'concept' };
  const sig = contentSignature(base);
  assert.match(sig, /^[0-9a-f]{64}$/);
  assert.notEqual(sig, contentSignature({ ...base, frameworkId: 'project' }));
  assert.notEqual(sig, contentSignature({ ...base, frameworkId: null }));
  assert.equal(
    contentSignature({ ...base, frameworkId: undefined }),
    contentSignature({ ...base, frameworkId: null }),
    'missing and null frameworkId agree'
  );
  assert.equal(
    contentSignature(base),
    contentSignature({
      ...base,
      updatedAt: '2030-01-01T00:00:00.000Z',
      highlights: [{ id: 'h', quote: 'q' }],
      quickNotes: [{ quote: 'q', answer: 'a' }],
      termNotes: [{ term: 't', answer: 'a' }],
    }),
    'notes + timestamps are excluded'
  );

  // saveLesson archives when only frameworkId changes
  await store.saveLesson({
    lessonId: 'sig-fw',
    title: '签名课',
    frameworkId: 'project',
    sections: [{ id: 's1', title: 'S', content: 'C' }],
  });
  assert.equal((await store.listLessonVersions('sig-fw')).length, 0);
  await sleep(15);
  const switched = await store.saveLesson({
    lessonId: 'sig-fw',
    title: '签名课',
    frameworkId: 'concept',
    sections: [{ id: 's1', title: 'S', content: 'C' }],
  });
  assert.equal(switched.lesson.frameworkId, 'concept');
  const versions = await store.listLessonVersions('sig-fw');
  assert.equal(versions.length, 1, 'changing frameworkId is a content change and archives the old version');
  const archived = JSON.parse(
    await fs.readFile(path.join(dirs.dataDir, 'lessons', '.history', 'sig-fw', `${versions[0].versionId}.json`), 'utf8')
  );
  assert.equal(archived.frameworkId, 'project');

  // a same-content save (same frameworkId, no notes touched) does not archive
  await sleep(5);
  const same = await store.saveLesson({
    lessonId: 'sig-fw',
    title: '签名课',
    frameworkId: 'concept',
    sections: [{ id: 's1', title: 'S', content: 'C' }],
  });
  assert.equal(same.lesson.frameworkId, 'concept');
  assert.equal((await store.listLessonVersions('sig-fw')).length, 1);
});

test('frameworkId survives lesson package export/import and sanitizeImportedLesson', async (t) => {
  const { store } = await makeTempStore(t);
  // sanitizeImportedLesson: string <= 40 trimmed, else null
  assert.equal(sanitizeImportedLesson({ frameworkId: '  concept  ' }).frameworkId, 'concept');
  assert.equal(sanitizeImportedLesson({ frameworkId: 'x'.repeat(40) }).frameworkId, 'x'.repeat(40));
  assert.equal(sanitizeImportedLesson({ frameworkId: 'x'.repeat(41) }).frameworkId, null);
  assert.equal(sanitizeImportedLesson({ frameworkId: 123 }).frameworkId, null);
  assert.equal(sanitizeImportedLesson({}).frameworkId, null);
  assert.ok(Object.keys(sanitizeImportedLesson({})).includes('frameworkId'));

  await store.saveLesson({
    lessonId: 'pkg-fw',
    title: '书课',
    frameworkId: 'book',
    sections: [{ id: 's1', title: 'S', content: 'C' }],
  });
  const pkg = await store.exportLessonPackage('pkg-fw');
  assert.equal(pkg.lesson.frameworkId, 'book');
  const copy = await store.applyLessonPackageImport({ package: pkg, mode: 'copy' });
  assert.notEqual(copy.lessonId, 'pkg-fw');
  assert.equal((await store.readLesson(copy.lessonId)).frameworkId, 'book');
  const rep = await store.applyLessonPackageImport({ package: pkg, mode: 'replace' });
  assert.equal(rep.lessonId, 'pkg-fw');
  assert.equal((await store.readLesson('pkg-fw')).frameworkId, 'book');
  assert.equal((await store.buildState('pkg-fw')).currentLesson.frameworkId, 'book');
});

test('v1.5.3：内置框架 guide/stages 已松绑（建议值不当硬配额、不是硬模具）', () => {
  const ids = BUILTIN_FRAMEWORKS.map((x) => x.id);
  assert.deepEqual(ids, ['project', 'concept', 'book', 'classroom']);
  for (const fw of BUILTIN_FRAMEWORKS) {
    assert.ok(fw.guide.includes('不是硬模具'), fw.id + ' guide 应说明不是硬模具');
    assert.ok(fw.guide.includes('1–4 个真的'), fw.id + ' guide 应松绑亮点数量');
    for (const old of ['给 3 个直观好处', '给 3 个具体好处', '3–6 步', '3–5 步', '2–3 道', '：3 条可立刻', '第一块讲', '第二块讲', '第三块给']) {
      assert.ok(!fw.guide.includes(old), fw.id + ' guide 仍有旧死板说法：' + old);
    }
  }
  const goals = BUILTIN_FRAMEWORKS.flatMap((x) => x.stages.map((s) => s.goal)).join('\n');
  for (const old of ['给 3 个直观好处', '3–6 步', '3–5 步', '2–3 道', '给出 3 条', '每个要点配 1 道例题']) {
    assert.ok(!goals.includes(old), 'stages 仍有旧死板说法：' + old);
  }
  const project = BUILTIN_FRAMEWORKS.find((x) => x.id === 'project');
  assert.ok(project.guide.includes('不必每块都套三格'));
  const concept = BUILTIN_FRAMEWORKS.find((x) => x.id === 'concept');
  assert.ok(concept.guide.includes('简单概念可只要正例'));
});
