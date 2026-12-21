// v1.2 CONTRACT §1.2–1.5 — exportDir / exportNote, profile bundle import/export,
// lesson package import/export, draft evidence metadata and old-data readability.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { createStore, sanitizeImportedLesson, DEFAULT_SETTINGS } from '../lib/store.js';
import { makeTempStore, todayLocal } from './store-helpers.mjs';

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

async function withFakeHome(fakeHome, fn) {
  const prevUserProfile = process.env.USERPROFILE;
  const prevHome = process.env.HOME;
  process.env.USERPROFILE = fakeHome;
  process.env.HOME = fakeHome;
  try {
    return await fn();
  } finally {
    if (prevUserProfile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = prevUserProfile;
    if (prevHome === undefined) delete process.env.HOME;
    else process.env.HOME = prevHome;
  }
}

async function fileExists(p) {
  try {
    await fs.access(p);
    return true;
  } catch {
    return false;
  }
}

test('v1.2 store surface: new functions exposed, old exports intact, historyDir/defaults present', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  assert.equal(DEFAULT_SETTINGS.exportDir, null);
  assert.equal(store.historyDir, path.join(dirs.dataDir, 'lessons', '.history'));
  for (const fn of [
    'resolveExportDir',
    'listLessonVersions',
    'restoreLessonVersion',
    'exportProfileBundle',
    'previewProfileImport',
    'applyProfileImport',
    'exportLessonPackage',
    'previewLessonPackageImport',
    'applyLessonPackageImport',
    'exportNote',
    'saveProfileDraft',
    'applyProfileDraft',
    'contentSignature',
    'sanitizeImportedLesson',
  ]) {
    assert.equal(typeof store[fn], 'function', `store.${fn}`);
  }
  for (const oldFn of [
    'readIndex',
    'readLesson',
    'readProfile',
    'readProfileRaw',
    'buildState',
    'saveLesson',
    'addQuickNote',
    'recordRestateFeedback',
    'saveHighlights',
    'updateProfile',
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
    'discardProfileDraft',
  ]) {
    assert.equal(typeof store[oldFn], 'function', `legacy store.${oldFn}`);
  }
  // exportDir is part of the state settings payload and defaults to null
  assert.equal((await store.readSettings()).exportDir, null);
  const state = await store.buildState();
  assert.equal(state.settings.exportDir, null);
  await store.updateSettings({ exportDir: path.join(dirs.root, 'exports') });
  assert.equal((await store.buildState()).settings.exportDir, path.join(dirs.root, 'exports'));
});

// ---------------------------------------------------------------------------
// exportDir + resolveExportDir + exportNote (CONTRACT §1.2)
// ---------------------------------------------------------------------------

test('exportDir setting: default, absolute/tilde validation, persistence, clear; resolveExportDir never creates', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  assert.equal((await store.readSettings()).exportDir, null);

  const custom = path.join(dirs.root, 'my-exports');
  let s = await store.updateSettings({ exportDir: `  ${custom}  ` });
  assert.equal(s.exportDir, custom);
  assert.equal(await store.resolveExportDir(), custom);
  // persisted + readable from a second store over the same data dir
  const store2 = createStore({ dataDir: dirs.dataDir, profilePath: dirs.profilePath, notesDir: dirs.notesDir });
  assert.equal((await store2.readSettings()).exportDir, custom);
  assert.equal(await store2.resolveExportDir(), custom);
  assert.equal(await fileExists(custom), false, 'resolveExportDir does not create the directory');

  // relative / non-string / too-long values are ignored (previous value kept)
  s = await store.updateSettings({ exportDir: 'relative/dir' });
  assert.equal(s.exportDir, custom);
  s = await store.updateSettings({ exportDir: 123 });
  assert.equal(s.exportDir, custom);
  s = await store.updateSettings({ exportDir: path.join(dirs.root, 'long', 'a'.repeat(260)) });
  assert.equal(s.exportDir, custom);

  // empty string / null clears
  s = await store.updateSettings({ exportDir: '   ' });
  assert.equal(s.exportDir, null);
  s = await store.updateSettings({ exportDir: custom });
  assert.equal(s.exportDir, custom);
  s = await store.updateSettings({ exportDir: null });
  assert.equal(s.exportDir, null);

  // other settings still update alongside exportDir
  s = await store.updateSettings({ exportDir: custom, autoCompact: false, compactThresholds: { skills: 9 } });
  assert.equal(s.exportDir, custom);
  assert.equal(s.autoCompact, false);
  assert.equal(s.compactThresholds.skills, 9);

  // tilde expansion + default dir resolution against a fake home (read-only checks)
  const fakeHome = path.join(dirs.root, 'fake-home');
  await fs.mkdir(path.join(fakeHome, 'Documents'), { recursive: true });
  await withFakeHome(fakeHome, async () => {
    let s2 = await store.updateSettings({ exportDir: '~/notes-out' });
    assert.equal(s2.exportDir, path.join(fakeHome, 'notes-out'));
    s2 = await store.updateSettings({ exportDir: '~' });
    assert.equal(s2.exportDir, fakeHome);
    // Documents exists → <home>/Documents/custom-learning-notes
    s2 = await store.updateSettings({ exportDir: null });
    assert.equal(s2.exportDir, null);
    const docsDefault = path.join(fakeHome, 'Documents', 'custom-learning-notes');
    assert.equal(await store.resolveExportDir(), docsDefault);
    assert.equal(await fileExists(docsDefault), false, 'default dir not created by resolveExportDir');
    // no Documents → <home>/custom-learning-notes
    await fs.rm(path.join(fakeHome, 'Documents'), { recursive: true, force: true });
    const homeDefault = path.join(fakeHome, 'custom-learning-notes');
    assert.equal(await store.resolveExportDir(), homeDefault);
    assert.equal(await fileExists(homeDefault), false);
  });
  // env restored → the setting persisted as null stays null
  assert.equal((await store.readSettings()).exportDir, null);
});

test('exportNote: stable <slug>.md in exportDir, overwrite flag, history dedupe/cap, old notesDir untouched', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const exportDir = path.join(dirs.root, 'out');
  await store.updateSettings({ exportDir });

  // legacy notesDir keeps its old files; exportNote no longer writes there
  await fs.mkdir(dirs.notesDir, { recursive: true });
  const legacy = path.join(dirs.notesDir, 'legacy.md');
  await fs.writeFile(legacy, 'old', 'utf8');

  await store.saveLesson({
    lessonId: 'n1',
    title: '猫 / Meme: 入门?',
    depth: 'L2',
    sections: [{ id: 's1', title: '块', content: '正文一' }],
  });
  const r1 = await store.exportNote('n1');
  assert.equal(r1.ok, true);
  assert.equal(r1.dir, exportDir);
  assert.equal(r1.filePath, path.join(exportDir, '猫-Meme-入门.md'));
  assert.equal(r1.overwritten, false);
  assert.equal(r1.fileUri, pathToFileURL(r1.filePath).href);
  assert.ok((await fs.readFile(r1.filePath, 'utf8')).includes('正文一'));
  assert.equal(await fs.readFile(legacy, 'utf8'), 'old');
  assert.deepEqual((await fs.readdir(dirs.notesDir)).sort(), ['legacy.md']);
  assert.equal(store.notesDir, dirs.notesDir);

  // content change + re-export: same stable path, overwritten true, fresh content
  await store.saveLesson({ lessonId: 'n1', title: '猫 / Meme: 入门?', sections: [{ id: 's1', title: '块', content: '正文二' }] });
  const r2 = await store.exportNote('n1');
  assert.equal(r2.filePath, r1.filePath);
  assert.equal(r2.overwritten, true);
  assert.ok((await fs.readFile(r2.filePath, 'utf8')).includes('正文二'));
  assert.equal((await fs.readdir(exportDir)).length, 1);
  let profile = await store.readProfile();
  assert.equal(profile.history.length, 1, 'history line deduped by lessonId');

  // history dedupe per lesson and cap by threshold.history
  await store.saveLesson({ lessonId: 'n2', title: '第二课', sections: [] });
  await store.updateSettings({ compactThresholds: { history: 2 } });
  await store.exportNote('n2');
  await store.exportNote('n1');
  profile = await store.readProfile();
  assert.deepEqual(
    profile.history.map((h) => h.split('｜').pop()),
    ['n2', 'n1']
  );
  assert.ok(profile.history.every((h) => h.startsWith(`${todayLocal()}｜`)));
  assert.equal(await fileExists(path.join(dirs.notesDir, 'n1.md')), false);

  // same title from a different lesson → stable filename collides and overwrites; history keeps both
  await store.updateSettings({ compactThresholds: { history: 10 } });
  await store.saveLesson({ lessonId: 'n3', title: '第二课', sections: [{ id: 'x', title: 'X', content: '第三课内容' }] });
  const r3 = await store.exportNote('n3');
  assert.equal(r3.filePath, path.join(exportDir, '第二课.md'));
  assert.equal(r3.overwritten, true);
  assert.ok((await fs.readFile(r3.filePath, 'utf8')).includes('第三课内容'));
  profile = await store.readProfile();
  assert.deepEqual(
    profile.history.map((h) => h.split('｜').pop()),
    ['n2', 'n1', 'n3']
  );

  await assert.rejects(() => store.exportNote('no-such-lesson'), /Lesson not found/);
});

// ---------------------------------------------------------------------------
// profile bundle export / preview / apply (CONTRACT §1.3)
// ---------------------------------------------------------------------------

test('profile bundle: export shape, preview summary, merge only fills gaps with snapshot', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const exportDir = path.join(dirs.root, 'out');
  await store.updateSettings({ autoCompact: false, compactThresholds: { skills: 11, history: 13 }, exportDir });
  await store.updateProfile({
    addSkill: { domain: 'AI 插件', level: '熟悉', notes: '会写' },
    addProject: { name: '小雅助手', detail: '旧细节' },
    addSource: { type: 'B站视频', title: '猫 Meme 教程', takeaways: '绿幕' },
    addMastered: { domain: '视频', concept: '绿幕', intuition: '抠像' },
    addWeakness: '异步编程',
  });
  await store.saveLesson({ lessonId: 'b1', title: '导出课', sections: [] });
  await store.exportNote('b1');
  await store.saveProfileDraft({
    summary: '草稿',
    skills: [{ domain: '草稿技能', confidence: 'medium', evidence: '我说过', basis: 'self' }],
  });

  const rawBefore = await store.readProfileRaw();
  const bundle = await store.exportProfileBundle();
  assert.equal(bundle.kind, 'custom-learning-profile-bundle');
  assert.equal(bundle.version, 1);
  assert.ok(!Number.isNaN(Date.parse(bundle.exportedAt)));
  assert.deepEqual(
    Object.keys(bundle.profile).sort(),
    ['defaultDepth', 'defaultStepMode', 'habits', 'history', 'mastered', 'projects', 'skills', 'sources', 'weaknesses'].sort()
  );
  const cur = await store.readProfile();
  for (const key of ['defaultDepth', 'defaultStepMode', 'skills', 'projects', 'sources', 'mastered', 'weaknesses', 'history', 'habits']) {
    assert.deepEqual(bundle.profile[key], cur[key], `bundle.profile.${key}`);
  }
  const settingsBefore = await store.readSettings();
  assert.deepEqual(bundle.settings, { autoCompact: false, compactThresholds: settingsBefore.compactThresholds });
  assert.equal('exportDir' in bundle.settings, false);
  assert.equal('profileAutoCompactAt' in bundle.settings, false);
  assert.equal(bundle.draft.summary, '草稿');
  assert.deepEqual(bundle.draft.skills[0], {
    domain: '草稿技能',
    level: '',
    notes: '',
    confidence: 'medium',
    evidence: '我说过',
    basis: 'self',
  });

  // deep copy: mutating the exported bundle must not leak into the store
  bundle.profile.skills.push({ domain: 'MUTATED', level: '了解', notes: '' });
  assert.equal((await store.readProfile()).skills.some((s) => s.domain === 'MUTATED'), false);
  bundle.profile.skills.pop();

  // preview against the same state: everything skipped, nothing written
  const pv0 = await store.previewProfileImport(bundle);
  assert.equal(pv0.ok, true);
  assert.equal(pv0.hash, sha256(rawBefore));
  assert.deepEqual(pv0.summary, {
    skills: { add: 0, skip: 1 },
    projects: { add: 0, skip: 1 },
    sources: { add: 0, skip: 1 },
    mastered: { add: 0, skip: 1 },
    weaknesses: { add: 0, skip: 1 },
    history: { add: 0, skip: 1 },
    habits: { add: 0, skip: 0 },
    totalAdd: 0,
    totalSkip: 6,
  });
  assert.equal((await store.listSnapshots()).length, 0, 'preview never writes');

  // merge candidate bundle: duplicates (case/whitespace), new entries, invalid items
  const importBundle = {
    kind: bundle.kind,
    version: 1,
    exportedAt: bundle.exportedAt,
    settings: bundle.settings,
    profile: {
      defaultDepth: 'L4 深入版',
      defaultStepMode: 'expand',
      skills: [
        { domain: '  ai 插件 ', level: '精通', notes: '不要覆盖' },
        { domain: '新技能', level: '入门', notes: 'n', confidence: 'high', extra: 'drop' },
        { domain: '   ', level: '了解' },
        'bad',
      ],
      projects: [
        { name: '小雅助手', detail: '别的细节' },
        { name: '新项目', detail: 'd' },
      ],
      sources: [
        { type: 'b站视频', title: '猫 meme 教程', takeaways: '重复' },
        { type: '课件', title: '新资料', takeaways: 't' },
      ],
      mastered: [
        { concept: '绿幕', domain: 'x' },
        { concept: '新概念', domain: '新域', intuition: 'i' },
      ],
      weaknesses: ['异步编程', '新薄弱点', '', 42],
      history: ['history-line-1', '重复历史', '重复历史', null],
    },
  };
  const pv1 = await store.previewProfileImport(importBundle);
  assert.equal(pv1.hash, sha256(rawBefore));
  assert.deepEqual(pv1.summary.skills, { add: 1, skip: 1 });
  assert.deepEqual(pv1.summary.projects, { add: 1, skip: 1 });
  assert.deepEqual(pv1.summary.sources, { add: 1, skip: 1 });
  assert.deepEqual(pv1.summary.mastered, { add: 1, skip: 1 });
  assert.deepEqual(pv1.summary.weaknesses, { add: 1, skip: 1 });
  assert.deepEqual(pv1.summary.history, { add: 2, skip: 1 });
  assert.equal(pv1.summary.totalAdd, 7);
  assert.equal(pv1.summary.totalSkip, 6);
  assert.equal((await store.listSnapshots()).length, 0);

  // stale / missing hash → CONFLICT with nothing written
  await assert.rejects(
    () => store.applyProfileImport({ bundle: importBundle, mode: 'merge', hash: 'deadbeef' }),
    (err) => err.code === 'CONFLICT' && /CONFLICT/.test(err.message)
  );
  await assert.rejects(() => store.applyProfileImport({ bundle: importBundle, mode: 'merge' }), (err) => err.code === 'CONFLICT');
  assert.equal(await store.readProfileRaw(), rawBefore);
  assert.equal((await store.listSnapshots()).length, 0);

  // valid merge
  const merged = await store.applyProfileImport({ bundle: importBundle, mode: 'merge', hash: pv1.hash });
  assert.equal(merged.ok, true);
  assert.equal(merged.mode, 'merge');
  assert.match(merged.snapshot, /^learner-profile-\d{8}-\d{6}-\d{3}\.md$/);
  assert.deepEqual(merged.summary, pv1.summary);
  assert.equal(merged.profile.defaultDepth, cur.defaultDepth, 'merge never touches preferences');
  assert.equal(merged.profile.defaultStepMode, cur.defaultStepMode);
  assert.deepEqual(
    merged.profile.skills.map((s) => s.domain),
    ['AI 插件', '新技能']
  );
  assert.deepEqual(merged.profile.skills[0], { domain: 'AI 插件', level: '熟悉', notes: '会写' }, 'existing values stay untouched');
  assert.deepEqual(merged.profile.skills[1], { domain: '新技能', level: '入门', notes: 'n' }, 'import meta / unknown keys stripped');
  assert.deepEqual(merged.profile.projects, [
    { name: '小雅助手', detail: '旧细节' },
    { name: '新项目', detail: 'd' },
  ]);
  assert.deepEqual(merged.profile.sources.map((s) => s.title), ['猫 Meme 教程', '新资料']);
  assert.equal(merged.profile.sources[0].takeaways, '绿幕');
  assert.equal(merged.profile.sources[1].type, '课件');
  assert.deepEqual(merged.profile.mastered.map((m) => m.concept), ['绿幕', '新概念']);
  assert.deepEqual(merged.profile.weaknesses, ['异步编程', '新薄弱点']);
  assert.deepEqual(merged.profile.history, [cur.history[0], 'history-line-1', '重复历史']);
  assert.equal(merged.profile.updatedAt, todayLocal());

  // merge leaves settings and draft alone; snapshot holds the pre-merge profile
  const settingsAfter = await store.readSettings();
  assert.equal(settingsAfter.autoCompact, false);
  assert.equal(settingsAfter.compactThresholds.skills, 11);
  assert.equal(settingsAfter.exportDir, exportDir);
  assert.equal((await store.readProfileDraft()).summary, '草稿');
  const snapText = await fs.readFile(path.join(store.snapshotsDir, merged.snapshot), 'utf8');
  assert.ok(snapText.includes('AI 插件'));
  assert.ok(!snapText.includes('新技能'));

  // persisted as valid profile markdown
  const reread = await store.readProfile();
  assert.deepEqual(reread.skills, merged.profile.skills);
  assert.equal(reread.projects.length, 2);
  assert.equal(reread.history[1], 'history-line-1');

  // replaying the same merge only skips; a new snapshot is still taken
  const pv2 = await store.previewProfileImport(importBundle);
  assert.equal(pv2.summary.totalAdd, 0);
  assert.equal(pv2.summary.skills.skip, 2);
  const replay = await store.applyProfileImport({ bundle: importBundle, mode: 'merge', hash: pv2.hash });
  assert.equal(replay.summary.totalAdd, 0);
  assert.equal(replay.profile.skills.length, 2);
  assert.equal(replay.profile.projects.length, 2);
  assert.equal((await store.listSnapshots()).length, 2);
});

test('profile overwrite: replaces + clears categories, adopts valid settings, keeps draft and createdAt', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const exportDir = path.join(dirs.root, 'out');
  await store.updateSettings({ autoCompact: false, compactThresholds: { skills: 7, projects: 6, history: 9 }, exportDir });
  await store.updateProfile({
    addSkill: { domain: '旧技能', level: '熟悉', notes: 'o' },
    addProject: { name: '旧项目', detail: 'o' },
    addWeakness: '旧薄弱点',
  });
  await store.saveProfileDraft({ weaknesses: ['草稿'] });
  const rawBefore = await store.readProfileRaw();
  const createdBefore = (await store.readProfile()).createdAt;

  const bundle = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    profile: {
      defaultDepth: 'L4 深入版',
      defaultStepMode: 'expand',
      skills: [
        { domain: ' 新技能 ', level: '熟练', notes: 'n', confidence: 'high', basis: 'self', evidence: 'e' },
        { domain: '', level: '了解' },
        null,
      ],
      projects: [],
      sources: 'not-an-array',
      mastered: [{ concept: '新概念', domain: '新域' }],
      weaknesses: [' 新薄弱点 ', '', 7],
      history: [],
    },
    settings: { autoCompact: true, compactThresholds: { skills: 5, projects: 0, history: 'x', bogus: 99, profileBytes: 12000 } },
    draft: { summary: '不应写入' },
  };
  const pv = await store.previewProfileImport(bundle);
  assert.equal(pv.hash, sha256(rawBefore));
  assert.deepEqual(pv.summary.skills, { add: 1, skip: 0 });
  assert.deepEqual(pv.summary.projects, { add: 0, skip: 0 });
  assert.deepEqual(pv.summary.sources, { add: 0, skip: 0 });
  assert.deepEqual(pv.summary.mastered, { add: 1, skip: 0 });
  assert.deepEqual(pv.summary.weaknesses, { add: 1, skip: 0 });
  assert.deepEqual(pv.summary.history, { add: 0, skip: 0 });
  assert.equal(pv.summary.totalAdd, 3);
  assert.equal(await store.readProfileRaw(), rawBefore);
  assert.equal((await store.listSnapshots()).length, 0);

  const out = await store.applyProfileImport({ bundle, mode: 'overwrite', hash: pv.hash });
  assert.equal(out.ok, true);
  assert.equal(out.mode, 'overwrite');
  assert.match(out.snapshot, /^learner-profile-/);
  assert.equal(out.profile.defaultDepth, 'L4 深入版');
  assert.equal(out.profile.defaultStepMode, 'expand');
  assert.equal(out.profile.createdAt, createdBefore);
  assert.equal(out.profile.updatedAt, todayLocal());
  assert.deepEqual(out.profile.skills, [{ domain: '新技能', level: '熟练', notes: 'n' }]);
  assert.deepEqual(out.profile.projects, [], 'present-but-empty category cleared');
  assert.deepEqual(out.profile.sources, [], 'non-array category treated as empty');
  assert.deepEqual(out.profile.mastered, [{ date: todayLocal(), domain: '新域', concept: '新概念', intuition: '' }]);
  assert.deepEqual(out.profile.weaknesses, ['新薄弱点']);
  assert.deepEqual(out.profile.history, [], 'history cleared on overwrite');

  // persisted as valid profile markdown; old content and draft metadata are gone
  const reread = await store.readProfile();
  assert.deepEqual(reread.skills, out.profile.skills);
  assert.deepEqual(reread.projects, []);
  assert.deepEqual(reread.sources, []);
  assert.deepEqual(reread.mastered, out.profile.mastered);
  assert.deepEqual(reread.history, []);
  const rawAfter = await store.readProfileRaw();
  assert.ok(!rawAfter.includes('旧技能'));
  assert.ok(!rawAfter.includes('旧项目'));
  assert.ok(!rawAfter.includes('confidence'));

  // settings: legal values adopted, invalid ignored, unrelated keys untouched
  const s = await store.readSettings();
  assert.equal(s.autoCompact, true);
  assert.equal(s.compactThresholds.skills, 5);
  assert.equal(s.compactThresholds.projects, 6, 'zero is invalid → previous value kept');
  assert.equal(s.compactThresholds.history, 9, "non-integer is invalid → previous value kept");
  assert.equal(s.compactThresholds.profileBytes, 12000);
  assert.equal('bogus' in s.compactThresholds, false);
  assert.equal(s.exportDir, exportDir);

  // snapshot has the old profile; import never applies the bundle draft
  const snapText = await fs.readFile(path.join(store.snapshotsDir, out.snapshot), 'utf8');
  assert.ok(snapText.includes('旧技能'));
  assert.ok(snapText.includes('旧项目'));
  assert.deepEqual((await store.readProfileDraft()).weaknesses, ['草稿']);

  // overwrite without settings leaves settings alone; empty arrays still clear
  await store.updateSettings({ autoCompact: false, compactThresholds: { skills: 7 } });
  const bundle2 = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    profile: {
      defaultDepth: 'L1 秒懂版',
      defaultStepMode: 'step',
      skills: [],
      projects: [{ name: '另一个项目', detail: 'd' }],
      sources: [],
      mastered: [],
      weaknesses: [],
      history: [],
    },
  };
  const pv2 = await store.previewProfileImport(bundle2);
  assert.equal(pv2.summary.totalAdd, 1);
  const out2 = await store.applyProfileImport({ bundle: bundle2, mode: 'overwrite', hash: pv2.hash });
  assert.equal(out2.profile.defaultDepth, 'L1 秒懂版');
  assert.deepEqual(out2.profile.skills, []);
  assert.deepEqual(out2.profile.projects, [{ name: '另一个项目', detail: 'd' }]);
  assert.deepEqual(out2.profile.weaknesses, []);
  const s2 = await store.readSettings();
  assert.equal(s2.autoCompact, false, 'settings untouched when bundle has no settings');
  assert.equal(s2.compactThresholds.skills, 7);
  assert.equal(s2.compactThresholds.profileBytes, 12000);
  assert.equal(s2.exportDir, exportDir);

  // missing defaultDepth/defaultStepMode fall back to current values
  const bundle3 = { kind: 'custom-learning-profile-bundle', version: 1, profile: { defaultDepth: 42, defaultStepMode: 'nope', skills: [], projects: [], sources: [], mastered: [], weaknesses: ['w'], history: [] } };
  const pv3 = await store.previewProfileImport(bundle3);
  const out3 = await store.applyProfileImport({ bundle: bundle3, mode: 'overwrite', hash: pv3.hash });
  assert.equal(out3.profile.defaultDepth, 'L1 秒懂版');
  assert.equal(out3.profile.defaultStepMode, 'step');
  assert.deepEqual(out3.profile.weaknesses, ['w']);
});

test('profile import validation: bad envelopes, 2000-per-category cap, invalid mode, empty profile hash', async (t) => {
  const { store } = await makeTempStore(t);
  const good = { kind: 'custom-learning-profile-bundle', version: 1, profile: {} };
  for (const bad of [
    null,
    undefined,
    'x',
    [],
    {},
    { kind: 'other', version: 1, profile: {} },
    { kind: good.kind, version: 2, profile: {} },
    { kind: good.kind, version: 1 },
    { kind: good.kind, version: 1, profile: [] },
  ]) {
    await assert.rejects(() => store.previewProfileImport(bad), /画像包无效/);
    await assert.rejects(() => store.applyProfileImport({ bundle: bad, mode: 'merge', hash: 'x' }), /画像包无效/);
  }
  // missing / empty categories are fine
  const pv = await store.previewProfileImport(good);
  assert.equal(pv.ok, true);
  assert.equal(pv.summary.totalAdd, 0);
  assert.equal(pv.summary.totalSkip, 0);
  for (const cat of ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'history', 'habits']) {
    assert.deepEqual(pv.summary[cat], { add: 0, skip: 0 });
  }
  // hash of the (missing) profile is the sha256 of the serialized empty profile
  assert.equal(pv.hash, sha256(await store.readProfileRaw()));

  // over 2000 in one category throws for preview and apply; message names category + limit
  const over = { kind: good.kind, version: 1, profile: { skills: Array.from({ length: 2001 }, (_, i) => ({ domain: `S${i}` })) } };
  await assert.rejects(
    () => store.previewProfileImport(over),
    (err) => /2000/.test(err.message) && /skills/.test(err.message)
  );
  await assert.rejects(() => store.applyProfileImport({ bundle: over, mode: 'merge', hash: pv.hash }), /2000/);
  const overHistory = { kind: good.kind, version: 1, profile: { history: Array.from({ length: 2001 }, (_, i) => `h${i}`) } };
  await assert.rejects(() => store.previewProfileImport(overHistory), /history/);
  // exactly 2000 is accepted
  const edge = { kind: good.kind, version: 1, profile: { weaknesses: Array.from({ length: 2000 }, (_, i) => `W${i}`) } };
  const pvEdge = await store.previewProfileImport(edge);
  assert.equal(pvEdge.summary.weaknesses.add, 2000);

  // invalid modes
  await assert.rejects(() => store.applyProfileImport({ bundle: good, mode: 'append', hash: pv.hash }), /无效的导入模式/);
  await assert.rejects(() => store.applyProfileImport({ bundle: good, hash: pv.hash }), /无效的导入模式/);
  await assert.rejects(() => store.applyProfileImport({ bundle: good, mode: 'merge', hash: 'nope' }), (err) => err.code === 'CONFLICT');
  // nothing was written
  assert.equal((await store.listSnapshots()).length, 0);
  assert.equal(await fileExists(store.profilePath), false);
});

// ---------------------------------------------------------------------------
// profile drafts: optional confidence / evidence / basis (CONTRACT §1.5)
// ---------------------------------------------------------------------------

test('profile draft keeps only valid confidence/evidence/basis; applyProfileDraft strips them', async (t) => {
  const { store } = await makeTempStore(t);
  const longEvidence = '证'.repeat(260);
  const saved = await store.saveProfileDraft({
    skills: [
      { domain: '技能一', level: '熟悉', notes: 'n', confidence: 'high', evidence: '  我亲手做过三个插件  ', basis: 'self' },
      { domain: '技能二', confidence: 'extreme', evidence: longEvidence, basis: 'guess' },
      { domain: '技能三', confidence: 'low', evidence: 42, basis: 'ai' },
    ],
    projects: [{ name: '项目一', detail: 'd', confidence: 'medium', basis: 'pasted', evidence: '粘贴的原文' }],
    sources: [{ title: '资料一', type: '课件', confidence: 'high', basis: 'ai', evidence: 'ai 推测' }],
    mastered: [{ concept: '概念一', confidence: 'low', basis: 'self', evidence: '我说过' }],
    weaknesses: ['薄弱一'],
  });
  assert.deepEqual(saved.skills[0], {
    domain: '技能一',
    level: '熟悉',
    notes: 'n',
    confidence: 'high',
    evidence: '我亲手做过三个插件',
    basis: 'self',
  });
  assert.deepEqual(saved.skills[1], { domain: '技能二', level: '', notes: '', evidence: '证'.repeat(200) });
  assert.deepEqual(saved.skills[2], { domain: '技能三', level: '', notes: '', confidence: 'low', basis: 'ai' });
  assert.deepEqual(saved.projects[0], { name: '项目一', detail: 'd', confidence: 'medium', evidence: '粘贴的原文', basis: 'pasted' });
  assert.equal(saved.sources[0].confidence, 'high');
  assert.equal(saved.sources[0].basis, 'ai');
  assert.equal(saved.mastered[0].basis, 'self');

  // persisted, readable through the state cache, and exported as backup
  const reread = await store.readProfileDraft();
  assert.equal(reread.skills[0].evidence, '我亲手做过三个插件');
  assert.equal((await store.buildState()).profileDraft.skills[0].basis, 'self');
  const bundle = await store.exportProfileBundle();
  assert.equal(bundle.draft.skills[0].confidence, 'high');
  assert.equal(bundle.draft.skills[2].basis, 'ai');

  // applying the draft writes plain v1 profile entries only
  const applied = await store.applyProfileDraft();
  for (const entry of [...applied.profile.skills, ...applied.profile.projects, ...applied.profile.sources, ...applied.profile.mastered]) {
    assert.equal('confidence' in entry, false);
    assert.equal('evidence' in entry, false);
    assert.equal('basis' in entry, false);
  }
  assert.deepEqual(
    applied.profile.skills.map((s) => s.domain),
    ['技能一', '技能二', '技能三']
  );
  assert.deepEqual(applied.profile.skills[0], { domain: '技能一', level: '熟悉', notes: 'n' });
  assert.deepEqual(applied.profile.skills[1], { domain: '技能二', level: '了解', notes: '' });
  assert.deepEqual(applied.profile.projects, [{ name: '项目一', detail: 'd' }]);
  assert.deepEqual(applied.profile.sources[0], { date: todayLocal(), type: '课件', title: '资料一', takeaways: '' });
  assert.deepEqual(applied.profile.mastered[0], { date: todayLocal(), domain: '通用', concept: '概念一', intuition: '' });
  assert.deepEqual(applied.profile.weaknesses, ['薄弱一']);

  const raw = await store.readProfileRaw();
  assert.ok(!raw.includes('confidence') && !raw.includes('evidence') && !raw.includes('basis'));
  assert.ok(!raw.includes('我亲手做过三个插件'));
  assert.equal(await store.readProfileDraft(), null);
  // old drafts without the optional fields still apply cleanly
  await store.saveProfileDraft({ weaknesses: ['旧草稿'] });
  const oldApplied = await store.applyProfileDraft();
  assert.deepEqual(oldApplied.profile.weaknesses, ['旧草稿']);
});

// ---------------------------------------------------------------------------
// lesson package export / preview / apply (CONTRACT §1.4)
// ---------------------------------------------------------------------------

async function seedRichLesson(store) {
  await store.saveLesson({
    lessonId: 'pkg-root',
    title: '课程包根课',
    projectType: '小工具',
    depth: 'L3',
    circledPromptSummary: '全程',
    pitch: {
      painPoint: '痛点',
      whatItDoes: '一句话',
      ctaLabel: '开始',
      highlights: [{ icon: '✨', title: '亮点', desc: '描述' }],
    },
    overview: {
      oneLiner: '总览',
      visualSteps: [{ id: 'v1', nodeLabel: '节点', nodeDetail: '细节', connectorLabel: '→', caption: '说明', highlight: true }],
      storySteps: ['步一'],
      firstPrinciples: ['原理'],
    },
    sections: [
      {
        id: 's1',
        title: '模块一',
        badge: '结构',
        content: '正文一',
        analogy: '类比',
        summary: '摘要',
        visualSteps: [{ id: 'sv1', nodeLabel: '子节点', caption: '子说明' }],
        keyPoints: ['要点'],
        fileLinks: [{ label: '文件', uri: 'file:///C:/tmp/a.txt' }],
      },
    ],
    principlesTable: [{ principle: 'P', application: 'A' }],
    decisions: [{ title: 'D', chosen: 'C', alternative: 'ALT', tradeOff: 'T' }],
    glossary: [{ term: 'T', intuition: 'I', whyNeeded: 'W', whereUsed: 'U' }],
  });
  await store.addQuickNote({ lessonId: 'pkg-root', sectionId: 's1', sectionTitle: '模块一', quote: '一句', answer: '秒懂' });
  await store.saveHighlights({
    lessonId: 'pkg-root',
    highlights: [{ id: 'h1', sectionId: 's1', sectionTitle: '模块一', quote: '高亮', note: '备注', createdAt: '2026-12-20T00:00:00.000Z' }],
  });
  await store.upsertTermNotes('pkg-root', [{ term: '术语', answer: '解释', context: '语境', sectionId: 's1' }]);
  await store.recordRestateFeedback({
    lessonId: 'pkg-root',
    sectionId: 's1',
    sectionTitle: '模块一',
    userRestatement: '我的复述',
    verdict: 'partial',
    whatIsRight: ['对的'],
    whatIsMissing: ['缺的'],
    userModelNodes: [{ label: '我的', detail: 'd', status: 'correct' }],
    completeModelNodes: [{ label: '完整', detail: 'd', status: 'missing' }],
    suggestedConcept: { domain: '领域', concept: '概念', intuition: '直觉' },
  });
}

test('lesson package: export → preview → copy import (new id, parent kept, notes kept, no history carried)', async (t) => {
  const { store } = await makeTempStore(t);
  await seedRichLesson(store);
  assert.equal((await store.listLessonVersions('pkg-root')).length, 0);

  const exported = await store.exportLessonPackage('pkg-root');
  assert.equal(exported.kind, 'custom-learning-lesson-package');
  assert.equal(exported.version, 1);
  assert.ok(!Number.isNaN(Date.parse(exported.exportedAt)));
  assert.equal(exported.lesson.lessonId, 'pkg-root');
  assert.equal(exported.lesson.title, '课程包根课');
  assert.equal(exported.lesson.projectType, '小工具');
  assert.equal(exported.lesson.sections[0].fileLinks[0].uri, 'file:///C:/tmp/a.txt');
  assert.equal(exported.lesson.quickNotes.length, 1);
  assert.equal(exported.lesson.highlights[0].note, '备注');
  assert.equal(exported.lesson.termNotes.length, 1);
  assert.equal(exported.lesson.termNotes[0].term, '术语');
  assert.equal(exported.lesson.restateFeedbacks.s1[0].whatIsMissing[0], '缺的');
  // deep copy: mutating the export does not touch the store
  exported.lesson.sections[0].content = 'MUTATED';
  assert.equal((await store.readLesson('pkg-root')).sections[0].content, '正文一');
  await assert.rejects(() => store.exportLessonPackage('no-such'), /Lesson not found/);

  // child lesson branches from root; two saves → history exists on the original
  const child1 = await store.saveLesson({
    lessonId: 'pkg-child',
    parentLessonId: 'pkg-root',
    branchAnchorQuote: '一句',
    branchAnchorSection: 's1',
    title: '分支课',
    depth: 'L4',
    sections: [{ id: 'c1', title: '分支块', content: '旧分支正文' }],
  });
  await store.addQuickNote({ lessonId: 'pkg-child', sectionId: 'c1', sectionTitle: '分支块', quote: '分支引用', answer: '分支秒懂' });
  const child2 = await store.saveLesson({
    lessonId: 'pkg-child',
    parentLessonId: 'pkg-root',
    branchAnchorQuote: '一句',
    branchAnchorSection: 's1',
    title: '分支课',
    depth: 'L4',
    sections: [{ id: 'c1', title: '分支块', content: '新分支正文' }],
  });
  assert.equal((await store.listLessonVersions('pkg-child')).length, 1);
  const childPkg = await store.exportLessonPackage('pkg-child');

  const pv = await store.previewLessonPackageImport(childPkg);
  assert.equal(pv.ok, true);
  assert.equal(pv.summary.title, '分支课');
  assert.equal(pv.summary.depth, 'L4');
  assert.equal(pv.summary.sections, 1);
  assert.equal(pv.summary.termNotes, 0);
  assert.equal(pv.summary.quickNotes, 1);
  assert.equal(pv.summary.highlights, 0);
  assert.equal(pv.summary.lessonId, 'pkg-child');
  assert.equal(pv.summary.collision, true);
  assert.match(pv.summary.suggestedId, /^pkg-child-import-[a-z0-9]+$/);
  assert.notEqual(pv.summary.suggestedId, 'pkg-child');
  // preview wrote nothing
  assert.equal((await store.readIndex()).length, 2);
  assert.equal((await store.listLessonVersions(pv.summary.suggestedId)).length, 0);

  // copy (default mode) → fresh id, parent kept (root exists), history NOT carried
  const copied = await store.applyLessonPackageImport({ package: childPkg });
  assert.equal(copied.ok, true);
  assert.equal(copied.mode, 'copy');
  assert.equal(copied.createdNew, true);
  assert.notEqual(copied.lessonId, 'pkg-child');
  assert.match(copied.lessonId, /^pkg-child-import-[a-z0-9]+$/);
  const copiedLesson = await store.readLesson(copied.lessonId);
  assert.equal(copiedLesson.parentLessonId, 'pkg-root');
  assert.equal(copiedLesson.title, '分支课');
  assert.equal(copiedLesson.depth, 'L4');
  assert.equal(copiedLesson.sections[0].content, '新分支正文');
  assert.equal(copiedLesson.quickNotes.length, 1);
  assert.equal(copiedLesson.quickNotes[0].quote, '分支引用');
  assert.equal(copiedLesson.createdAt, child1.lesson.createdAt, 'createdAt preserved');
  assert.ok(Date.parse(copiedLesson.updatedAt) >= Date.parse(child2.lesson.updatedAt));
  assert.equal(copiedLesson.schemaVersion, 2);
  assert.equal(copiedLesson.branchAnchorQuote, '一句');
  assert.equal(copiedLesson.branchAnchorSection, 's1');
  assert.deepEqual(await store.listLessonVersions(copied.lessonId), [], 'old version history is not carried');
  // original untouched; index has both rows
  assert.equal((await store.readLesson('pkg-child')).sections[0].content, '新分支正文');
  let index = await store.readIndex();
  assert.equal(index.length, 3);
  assert.ok(index.some((i) => i.lessonId === copied.lessonId));
  assert.equal(index.find((i) => i.lessonId === 'pkg-child').parentLessonId, 'pkg-root');

  // fresh store: no collision → original id; all nested content and notes survive
  const { store: fresh } = await makeTempStore(t);
  const rootPkg = await store.exportLessonPackage('pkg-root');
  const pvFresh = await fresh.previewLessonPackageImport(rootPkg);
  assert.equal(pvFresh.summary.collision, false);
  assert.equal(pvFresh.summary.suggestedId, 'pkg-root');
  assert.equal(pvFresh.summary.termNotes, 1);
  assert.equal(pvFresh.summary.quickNotes, 1);
  assert.equal(pvFresh.summary.highlights, 1);
  const imported = await fresh.applyLessonPackageImport({ package: rootPkg, mode: 'copy' });
  assert.equal(imported.lessonId, 'pkg-root');
  assert.equal(imported.createdNew, true);
  assert.equal(imported.mode, 'copy');
  const il = await fresh.readLesson('pkg-root');
  assert.equal(il.parentLessonId, null);
  assert.equal(il.quickNotes.length, 1);
  assert.equal(il.quickNotes[0].answer, '秒懂');
  assert.equal(il.highlights.length, 1);
  assert.equal(il.highlights[0].note, '备注');
  assert.equal(il.termNotes.length, 1);
  assert.equal(il.termNotes[0].term, '术语');
  assert.equal(il.restateFeedbacks.s1[0].verdict, 'partial');
  assert.equal(il.restateFeedbacks.s1[0].whatIsRight[0], '对的');
  assert.equal(il.restateFeedbacks.s1[0].userModelNodes[0].label, '我的');
  assert.equal(il.restateFeedbacks.s1[0].suggestedConcept.concept, '概念');
  assert.deepEqual(il.pitch, {
    painPoint: '痛点',
    whatItDoes: '一句话',
    ctaLabel: '开始',
    highlights: [{ icon: '✨', title: '亮点', desc: '描述' }],
  });
  assert.deepEqual(il.overview.visualSteps[0], {
    id: 'v1',
    nodeLabel: '节点',
    nodeDetail: '细节',
    connectorLabel: '→',
    caption: '说明',
    highlight: true,
  });
  assert.deepEqual(il.overview.storySteps, ['步一']);
  assert.deepEqual(il.overview.firstPrinciples, ['原理']);
  assert.deepEqual(il.sections[0].keyPoints, ['要点']);
  assert.deepEqual(il.sections[0].fileLinks, [{ label: '文件', uri: 'file:///C:/tmp/a.txt' }]);
  assert.equal(il.sections[0].analogy, '类比');
  assert.deepEqual(il.principlesTable, [{ principle: 'P', application: 'A' }]);
  assert.deepEqual(il.decisions, [{ title: 'D', chosen: 'C', alternative: 'ALT', tradeOff: 'T' }]);
  assert.deepEqual(il.glossary, [{ term: 'T', intuition: 'I', whyNeeded: 'W', whereUsed: 'U' }]);
  assert.equal((await fresh.readIndex()).length, 1);

  // package whose parent is not in the index → parentLessonId null
  const orphanPkg = { ...rootPkg, lesson: { ...rootPkg.lesson, lessonId: 'pkg-orphan', parentLessonId: 'ghost-parent' } };
  const orphan = await fresh.applyLessonPackageImport({ package: orphanPkg, mode: 'copy' });
  assert.equal(orphan.lessonId, 'pkg-orphan');
  assert.equal(orphan.createdNew, true);
  assert.equal((await fresh.readLesson('pkg-orphan')).parentLessonId, null);
});

test('lesson package replace: archives current first, overwrites in place, single index row', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const saveV = (title, content) =>
    store.saveLesson({ lessonId: 'rep-1', title, depth: 'L2', sections: [{ id: 's1', title: '块', content }] });
  await saveV('旧版', '旧正文');
  const oldExport = await store.exportLessonPackage('rep-1');
  await saveV('当前版', '当前正文'); // archives 旧版
  assert.equal((await store.listLessonVersions('rep-1')).length, 1);
  await store.addQuickNote({ lessonId: 'rep-1', sectionId: 's1', sectionTitle: '块', quote: '当前引用', answer: '当前秒懂' });
  await saveV('当前版二', '当前正文二'); // archives 当前版 (with the quick note)
  assert.equal((await store.listLessonVersions('rep-1')).length, 2);
  const inPlace = await store.readLesson('rep-1');

  const pv = await store.previewLessonPackageImport(oldExport);
  assert.equal(pv.summary.collision, true);
  assert.equal(pv.summary.lessonId, 'rep-1');

  const r = await store.applyLessonPackageImport({ package: oldExport, mode: 'replace' });
  assert.equal(r.ok, true);
  assert.equal(r.mode, 'replace');
  assert.equal(r.lessonId, 'rep-1');
  assert.equal(r.createdNew, false);

  const versions = await store.listLessonVersions('rep-1');
  assert.equal(versions.length, 3, 'current version archived before replace');
  assert.equal(versions[0].title, '当前版二');
  const archivedCurrent = JSON.parse(
    await fs.readFile(path.join(dirs.dataDir, 'lessons', '.history', 'rep-1', `${versions[0].versionId}.json`), 'utf8')
  );
  assert.equal(archivedCurrent.sections[0].content, '当前正文二');
  assert.equal(archivedCurrent.quickNotes.length, 1);
  assert.equal(archivedCurrent.quickNotes[0].quote, '当前引用');

  const after = await store.readLesson('rep-1');
  assert.equal(after.title, '旧版');
  assert.equal(after.sections[0].content, '旧正文');
  assert.equal(after.quickNotes.length, 0, 'package content replaces current notes');
  assert.equal(after.createdAt, inPlace.createdAt);
  assert.ok(Date.parse(after.updatedAt) >= Date.parse(inPlace.updatedAt));
  assert.equal(after.schemaVersion, 2);
  const index = await store.readIndex();
  assert.equal(index.filter((i) => i.lessonId === 'rep-1').length, 1);
  assert.equal(index[0].title, '旧版');
  assert.equal(index[0].updatedAt, after.updatedAt);

  // replace with no collision simply creates the lesson (and archives nothing)
  const { store: fresh } = await makeTempStore(t);
  const r2 = await fresh.applyLessonPackageImport({ package: oldExport, mode: 'replace' });
  assert.equal(r2.lessonId, 'rep-1');
  assert.equal(r2.createdNew, true);
  assert.equal(r2.mode, 'replace');
  assert.deepEqual(await fresh.listLessonVersions('rep-1'), []);
  assert.equal((await fresh.readLesson('rep-1')).title, '旧版');
  assert.equal((await fresh.readIndex()).length, 1);
});

test('sanitizeImportedLesson: whitelist, caps, truncation, defaults', () => {
  const clean = sanitizeImportedLesson({
    lessonId: 'ok-1',
    parentLessonId: 'ok-1',
    title: 'x'.repeat(260),
    projectType: 'p'.repeat(200),
    depth: 'L2',
    circledPromptSummary: 'c'.repeat(1300),
    branchAnchorQuote: 'q'.repeat(500),
    branchAnchorSection: 's'.repeat(200),
    secret: 'DROP',
    confidence: 'high',
    sections: [
      {
        id: 's1',
        title: 't'.repeat(260),
        content: 'c'.repeat(31000),
        badge: 'b'.repeat(100),
        visualSteps: [{ id: 'v1', nodeLabel: 'n', caption: 'c'.repeat(2500), highlight: true, evil: 1 }],
        keyPoints: Array.from({ length: 60 }, (_, i) => `k${i}`),
        fileLinks: [{ label: 'L', uri: 'u', extra: 1 }, { label: 'no-uri' }, null],
      },
      { id: 's2' },
      { title: 'no-id' },
      null,
    ],
    principlesTable: Array.from({ length: 65 }, (_, i) => ({ principle: `p${i}`, application: 'a' })),
    decisions: Array.from({ length: 65 }, (_, i) => ({ title: `d${i}` })),
    glossary: Array.from({ length: 65 }, (_, i) => ({ term: `g${i}` })),
    highlights: [{ id: 'h1', quote: 'q', note: 'n' }, { quote: '' }, null],
    quickNotes: [{ quote: 'q', answer: 'a' }, { answer: 'only-answer' }, null],
    termNotes: [{ id: 't1', term: 'T', answer: 'A', hits: 2 }, { term: '' }],
    restateFeedbacks: {
      s1: [{ id: 'r1', userRestatement: 'x', verdict: 'mastered', whatIsRight: ['a'], suggestedConcept: { concept: 'c' } }, null],
    },
    schemaVersion: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  });

  assert.deepEqual(Object.keys(clean), [
    'lessonId',
    'parentLessonId',
    'branchAnchorQuote',
    'branchAnchorSection',
    'title',
    'projectType',
    'frameworkId',
    'depth',
    'circledPromptSummary',
    'pitch',
    'overview',
    'sections',
    'principlesTable',
    'decisions',
    'glossary',
    'highlights',
    'quickNotes',
    'restateFeedbacks',
    'termNotes',
    'workbench',
    'createdAt',
    'updatedAt',
    'schemaVersion',
  ]);
  assert.equal('secret' in clean, false);
  assert.equal('confidence' in clean, false);
  assert.equal(clean.lessonId, 'ok-1');
  assert.equal(clean.parentLessonId, null, 'self-parent cleared');
  assert.equal(clean.title.length, 200);
  assert.equal(clean.projectType.length, 120);
  assert.equal(clean.circledPromptSummary.length, 1200);
  assert.equal(clean.branchAnchorQuote.length, 400);
  assert.equal(clean.branchAnchorSection.length, 160);
  assert.equal(clean.sections.length, 1, 'sections without id+title dropped');
  assert.equal(clean.sections[0].title.length, 200);
  assert.equal(clean.sections[0].content.length, 30000);
  assert.equal(clean.sections[0].badge.length, 80);
  assert.equal(clean.sections[0].visualSteps.length, 1);
  assert.equal(clean.sections[0].visualSteps[0].caption.length, 2000);
  assert.equal('evil' in clean.sections[0].visualSteps[0], false);
  assert.equal(clean.sections[0].visualSteps[0].highlight, true);
  assert.equal(clean.sections[0].keyPoints.length, 50);
  assert.deepEqual(clean.sections[0].fileLinks, [{ label: 'L', uri: 'u' }]);
  assert.equal(clean.principlesTable.length, 60);
  assert.equal(clean.decisions.length, 60);
  assert.equal(clean.glossary.length, 60);
  assert.equal(clean.highlights.length, 1);
  assert.equal(clean.highlights[0].id, 'h1');
  assert.equal(clean.quickNotes.length, 2);
  assert.equal(clean.termNotes.length, 1);
  assert.equal(clean.termNotes[0].norm, 't');
  assert.equal(clean.termNotes[0].hits, 2);
  assert.equal(clean.restateFeedbacks.s1.length, 1);
  assert.equal(clean.restateFeedbacks.s1[0].suggestedConcept.concept, 'c');
  assert.equal(clean.schemaVersion, 1);
  assert.equal(clean.pitch, null);
  assert.equal(clean.overview, null);
  // non-object input never throws
  assert.equal(sanitizeImportedLesson(null).lessonId, '');
  assert.deepEqual(sanitizeImportedLesson('x').sections, []);
});

test('prototype-pollution payloads are stripped and never touch Object.prototype', async (t) => {
  const { store } = await makeTempStore(t);
  const pkg = JSON.parse(
    '{"kind":"custom-learning-lesson-package","version":1,"lesson":{"lessonId":"pollute","title":"污染","__proto__":{"polluted":"yes"},"constructor":{"prototype":{"polluted2":"yes"}},"sections":[{"id":"s1","title":"S","content":"c","__proto__":{"bad":1}}],"restateFeedbacks":{"__proto__":[{"sectionTitle":"bad"}],"constructor":[{"sectionTitle":"x"}],"s1":[{"userRestatement":"ok","verdict":"partial"}]},"termNotes":[{"term":"T","__proto__":{"bad":2}}],"extra":"x"}}'
  );
  assert.equal({}.polluted, undefined);
  const clean = sanitizeImportedLesson(pkg.lesson);
  assert.equal({}.polluted, undefined);
  assert.equal({}.polluted2, undefined);
  assert.equal('polluted' in clean, false);
  assert.equal('polluted2' in clean, false);
  assert.equal('extra' in clean, false);
  assert.equal(Object.prototype.hasOwnProperty.call(clean.restateFeedbacks, '__proto__'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(clean.restateFeedbacks, 'constructor'), false);
  assert.deepEqual(Object.keys(clean.restateFeedbacks), ['s1']);

  const pv = await store.previewLessonPackageImport(pkg);
  assert.equal(pv.ok, true);
  const r = await store.applyLessonPackageImport({ package: pkg, mode: 'copy' });
  assert.equal(r.lessonId, 'pollute');
  const stored = await store.readLesson('pollute');
  assert.equal({}.polluted, undefined);
  assert.equal({}.polluted2, undefined);
  assert.equal(stored.title, '污染');
  assert.deepEqual(Object.keys(stored.restateFeedbacks), ['s1']);
  assert.equal(stored.sections[0].content, 'c');
  const fileText = await fs.readFile(path.join(store.dataDir, 'lessons', 'pollute.json'), 'utf8');
  assert.ok(!fileText.includes('polluted'));
  assert.ok(!fileText.includes('__proto__'));
  assert.ok(!fileText.includes('"extra"'));
});

test('lesson package: limits, invalid envelopes, bad modes, oversized payload, unsafe ids', async (t) => {
  const { store } = await makeTempStore(t);
  const big = {
    kind: 'custom-learning-lesson-package',
    version: 1,
    lesson: {
      lessonId: 'limit-1',
      title: '限'.repeat(260),
      depth: 'L2',
      sections: Array.from({ length: 65 }, (_, i) => ({ id: `s${i}`, title: `块${i}`, content: 'c' })),
      principlesTable: Array.from({ length: 65 }, () => ({ principle: 'p', application: 'a' })),
      decisions: Array.from({ length: 65 }, (_, i) => ({ title: `d${i}` })),
      glossary: Array.from({ length: 65 }, (_, i) => ({ term: `g${i}` })),
      highlights: Array.from({ length: 2005 }, (_, i) => ({ id: `h${i}`, quote: `q${i}` })),
      quickNotes: Array.from({ length: 2005 }, (_, i) => ({ id: `q${i}`, quote: `qq${i}`, answer: 'a' })),
      termNotes: Array.from({ length: 1005 }, (_, i) => ({ id: `t${i}`, term: `tm${i}`, answer: 'a' })),
      restateFeedbacks: 'nope',
    },
  };
  const pv = await store.previewLessonPackageImport(big);
  assert.equal(pv.ok, true);
  assert.equal(pv.summary.title.length, 200);
  assert.equal(pv.summary.sections, 60);
  assert.equal(pv.summary.termNotes, 1000);
  assert.equal(pv.summary.quickNotes, 2000);
  assert.equal(pv.summary.highlights, 2000);
  assert.equal(pv.summary.collision, false);
  const r = await store.applyLessonPackageImport({ package: big, mode: 'copy' });
  assert.equal(r.lessonId, 'limit-1');
  const lesson = await store.readLesson('limit-1');
  assert.equal(lesson.title.length, 200);
  assert.equal(lesson.sections.length, 60);
  assert.equal(lesson.principlesTable.length, 60);
  assert.equal(lesson.decisions.length, 60);
  assert.equal(lesson.glossary.length, 60);
  assert.equal(lesson.highlights.length, 2000);
  assert.equal(lesson.quickNotes.length, 2000);
  assert.equal(lesson.termNotes.length, 1000);
  assert.deepEqual(lesson.restateFeedbacks, {});

  // minimal lesson: non-array categories → [], defaults filled
  const minimal = {
    kind: 'custom-learning-lesson-package',
    version: 1,
    lesson: { lessonId: 'min-1', title: '极简', sections: 'bad', highlights: {}, glossary: 5, termNotes: null },
  };
  const pvMin = await store.previewLessonPackageImport(minimal);
  assert.deepEqual(
    {
      title: pvMin.summary.title,
      depth: pvMin.summary.depth,
      sections: pvMin.summary.sections,
      termNotes: pvMin.summary.termNotes,
      quickNotes: pvMin.summary.quickNotes,
      highlights: pvMin.summary.highlights,
      lessonId: pvMin.summary.lessonId,
      collision: pvMin.summary.collision,
      suggestedId: pvMin.summary.suggestedId,
    },
    {
      title: '极简',
      depth: 'L2',
      sections: 0,
      termNotes: 0,
      quickNotes: 0,
      highlights: 0,
      lessonId: 'min-1',
      collision: false,
      suggestedId: 'min-1',
    }
  );
  const minRes = await store.applyLessonPackageImport({ package: minimal });
  assert.equal(minRes.lessonId, 'min-1');
  assert.equal(minRes.createdNew, true);
  const minLesson = await store.readLesson('min-1');
  assert.deepEqual(minLesson.sections, []);
  assert.deepEqual(minLesson.highlights, []);
  assert.deepEqual(minLesson.glossary, []);
  assert.deepEqual(minLesson.termNotes, []);
  assert.deepEqual(minLesson.quickNotes, []);
  assert.deepEqual(minLesson.restateFeedbacks, {});
  assert.equal(minLesson.parentLessonId, null);
  assert.equal(minLesson.schemaVersion, 2);
  assert.ok(!Number.isNaN(Date.parse(minLesson.createdAt)));
  assert.ok(!Number.isNaN(Date.parse(minLesson.updatedAt)));

  // a package without a lessonId gets a deterministic fallback id shared by preview + apply
  const noId = { kind: 'custom-learning-lesson-package', version: 1, lesson: { title: '无 id 课', sections: [] } };
  const pvNoId = await store.previewLessonPackageImport(noId);
  assert.match(pvNoId.summary.lessonId, /^lesson-[0-9a-f]{10}$/);
  assert.equal(pvNoId.summary.suggestedId, pvNoId.summary.lessonId);
  assert.equal(pvNoId.summary.collision, false);
  const rNoId = await store.applyLessonPackageImport({ package: noId });
  assert.equal(rNoId.lessonId, pvNoId.summary.lessonId);
  assert.equal(rNoId.createdNew, true);
  const rNoId2 = await store.applyLessonPackageImport({ package: noId, mode: 'copy' });
  assert.match(rNoId2.lessonId, /^lesson-[0-9a-f]{10}-import-[a-z0-9]+$/);

  // invalid envelopes
  for (const bad of [
    null,
    [],
    'x',
    {},
    { kind: 'other', version: 1, lesson: {} },
    { kind: 'custom-learning-lesson-package', version: 2, lesson: {} },
    { kind: 'custom-learning-lesson-package', version: 1 },
    { kind: 'custom-learning-lesson-package', version: 1, lesson: [] },
  ]) {
    await assert.rejects(() => store.previewLessonPackageImport(bad), /课程包无效/);
    await assert.rejects(() => store.applyLessonPackageImport({ package: bad }), /课程包无效/);
  }
  // bad modes
  await assert.rejects(() => store.applyLessonPackageImport({ package: minimal, mode: 'merge' }), /无效的导入模式/);
  // oversized payload (2,000,000 char cap)
  const oversized = { kind: 'custom-learning-lesson-package', version: 1, lesson: { title: 'x'.repeat(2_000_100) } };
  await assert.rejects(() => store.previewLessonPackageImport(oversized), /课程包过大/);
  await assert.rejects(() => store.applyLessonPackageImport({ package: oversized }), /课程包过大/);

  // unsafe ids cannot escape the lessons dir
  const evil = { kind: 'custom-learning-lesson-package', version: 1, lesson: { lessonId: '../../escape', title: '逃逸', sections: [] } };
  const pvEvil = await store.previewLessonPackageImport(evil);
  assert.equal(pvEvil.summary.lessonId, 'escape');
  const evilRes = await store.applyLessonPackageImport({ package: evil });
  assert.equal(evilRes.lessonId, 'escape');
  assert.ok((await fs.readdir(path.join(store.dataDir, 'lessons'))).includes('escape.json'));
  assert.equal(await fileExists(path.join(store.dataDir, 'escape.json')), false, 'nothing written outside lessons/');
});

// ---------------------------------------------------------------------------
// old data without v1.2 fields (CONTRACT §1.5)
// ---------------------------------------------------------------------------

test('old settings / lessons / missing profile remain readable and importable', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  // settings.json written by v1.1 without exportDir
  await fs.writeFile(store.settingsPath, JSON.stringify({ schemaVersion: 1, autoCompact: false, compactThresholds: { skills: 6 } }), 'utf8');
  const settings = await store.readSettings();
  assert.equal(settings.exportDir, null);
  assert.equal(settings.autoCompact, false);
  assert.equal(settings.compactThresholds.skills, 6);
  assert.equal(settings.compactThresholds.projects, 30);

  // legacy lesson JSON without new fields
  const lessonsDir = path.join(dirs.dataDir, 'lessons');
  await fs.mkdir(lessonsDir, { recursive: true });
  const old = {
    lessonId: 'legacy-pkg',
    title: '旧格式课',
    depth: 'L2',
    sections: [{ id: 's1', title: '旧块', content: '旧正文' }],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  };
  await fs.writeFile(path.join(lessonsDir, 'legacy-pkg.json'), JSON.stringify(old), 'utf8');
  await fs.writeFile(
    path.join(dirs.dataDir, 'index.json'),
    JSON.stringify([{ lessonId: 'legacy-pkg', title: '旧格式课', updatedAt: old.updatedAt, depth: 'L2' }]),
    'utf8'
  );
  const read = await store.readLesson('legacy-pkg');
  assert.deepEqual(read.termNotes, []);
  assert.deepEqual(read.highlights, []);
  assert.deepEqual(read.quickNotes, []);
  assert.equal(read.schemaVersion, 2);
  const pkg = await store.exportLessonPackage('legacy-pkg');
  assert.equal(pkg.lesson.lessonId, 'legacy-pkg');
  assert.deepEqual(pkg.lesson.quickNotes, []);
  assert.deepEqual(pkg.lesson.highlights, []);
  assert.equal(pkg.lesson.parentLessonId, null);

  // profile bundle export on a store with no profile / no draft
  const b0 = await store.exportProfileBundle();
  assert.equal(b0.draft, null);
  assert.deepEqual(b0.profile.skills, []);
  assert.equal(b0.profile.defaultDepth, 'L2 原理通俗版');
  assert.equal(b0.settings.autoCompact, false);
  assert.equal(b0.settings.compactThresholds.skills, 6);

  // importing into a store with no profile file works with the empty-profile hash
  const bundle = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    profile: { skills: [{ domain: '导入技能', level: '入门', notes: '' }] },
  };
  const pv = await store.previewProfileImport(bundle);
  assert.equal(pv.hash, sha256(await store.readProfileRaw()));
  assert.equal(await fileExists(store.profilePath), false);
  const merged = await store.applyProfileImport({ bundle, mode: 'merge', hash: pv.hash });
  assert.equal(merged.ok, true);
  assert.equal(merged.profile.skills[0].domain, '导入技能');
  assert.match(merged.snapshot, /^learner-profile-/);
  const reread = await store.readProfile();
  assert.equal(reread.skills.length, 1);
  assert.equal(reread.skills[0].domain, '导入技能');
  assert.equal(await fileExists(store.profilePath), true);
});
