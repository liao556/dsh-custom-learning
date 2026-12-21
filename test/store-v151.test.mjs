// v1.5.1 CONTRACT §A — accepted-learning habits profile category and usageStats.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  createStore,
  parseProfileMarkdown,
  serializeProfileMarkdown,
} from '../lib/store.js';
import {
  DEFAULT_THRESHOLDS,
  DRAFT_CATEGORIES,
  HABITS_ENTRY_MAX_CHARS,
  HABITS_MAX,
  PROFILE_CATEGORIES,
  countProfile,
  emptyProfile,
  isOverThreshold,
} from '../lib/profile.js';
import { makeTempStore, emptyProfileFixture, writeProfileFile } from './store-helpers.mjs';

const HABITS_HEADING = '## 接受习惯（AI 从对话里学到的）';
const HABITS_PLACEHOLDER =
  '- 暂无；在对话里说过“先讲例子 / 别太长”之类偏好，AI 可以帮你总结（需你审核）';

function indexFile(store) {
  return path.join(store.dataDir, 'index.json');
}

// ---------------------------------------------------------------------------
// A1: category wiring, empty profile / stats, thresholds
// ---------------------------------------------------------------------------

test('v1.5.1 habits wiring: categories, thresholds, empty profile/stats and markdown order', async (t) => {
  assert.deepEqual(PROFILE_CATEGORIES, ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'history', 'habits']);
  assert.deepEqual(DRAFT_CATEGORIES, ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits']);
  assert.equal(DEFAULT_THRESHOLDS.habits, 15);
  assert.equal(HABITS_MAX, 20);
  assert.equal(HABITS_ENTRY_MAX_CHARS, 40);

  const empty = emptyProfile();
  assert.deepEqual(empty.habits, []);
  assert.deepEqual(countProfile(empty), {
    skills: 0,
    projects: 0,
    sources: 0,
    mastered: 0,
    weaknesses: 0,
    history: 0,
    habits: 0,
  });

  const md = serializeProfileMarkdown(empty);
  assert.ok(md.includes(HABITS_HEADING), 'habits heading is serialized');
  assert.ok(md.includes(HABITS_PLACEHOLDER), 'empty-state placeholder is serialized');
  const weakAt = md.indexOf('## 待补课 / 薄弱点');
  const habitsAt = md.indexOf(HABITS_HEADING);
  const historyAt = md.indexOf('## 学习历史记录');
  assert.ok(weakAt >= 0 && habitsAt > weakAt && historyAt > habitsAt, 'habits section sits between weaknesses and history');
  assert.deepEqual(parseProfileMarkdown(md).habits, [], 'empty placeholder parses back as []');

  // Legacy markdown without the habits section still parses; habits defaults to [].
  const legacy = [
    '# 我的知识地图',
    '',
    '## 表达偏好',
    '- **默认讲解深度**：L2 原理通俗版',
    '',
    '## 待补课 / 薄弱点（遇到时放慢步骤、多给分步图解）',
    '- 异步编程',
    '',
    '## 学习历史记录',
    '- 2026-12-20｜《课》｜id',
    '',
  ].join('\n');
  const parsedLegacy = parseProfileMarkdown(legacy);
  assert.deepEqual(parsedLegacy.habits, []);
  assert.deepEqual(parsedLegacy.weaknesses, ['异步编程']);

  // isOverThreshold picks up the default habits: 15 threshold.
  assert.equal(isOverThreshold({ habits: 15 }, 0, {}), false);
  assert.equal(isOverThreshold({ habits: 16 }, 0, {}), true);
  assert.equal(isOverThreshold({ habits: 6 }, 0, { habits: 5 }), true);
  assert.equal(isOverThreshold({ habits: 16 }, 0, { habits: 30 }), false);

  const { store } = await makeTempStore(t);
  const stats = await store.getProfileStats();
  assert.equal(stats.counts.habits, 0);
  assert.equal(stats.archiveCounts.habits, 0);
  assert.equal(stats.overThreshold, false);
  assert.equal((await store.readSettings()).compactThresholds.habits, 15);

  const state = await store.buildState();
  assert.equal(state.profileStats.counts.habits, 0);
  assert.equal(state.profileStats.archiveCounts.habits, 0);
  assert.deepEqual(state.profile.habits, []);
  assert.equal(typeof store.computeUsageStats, 'function');
  assert.deepEqual(state.usageStats, {
    lessons: 0,
    depths: { L1: 0, L2: 0, L3: 0, L4: 0 },
    branches: 0,
    restates: 0,
    quickNotes: 0,
    termNotes: 0,
    highlights: 0,
    workbenches: 0,
  });
});

// ---------------------------------------------------------------------------
// A1: markdown roundtrip + parse variants
// ---------------------------------------------------------------------------

test('habits serialize/parse roundtrip: bullet lines, placeholder skip, heading match', () => {
  const profile = emptyProfileFixture({
    habits: ['先给例子再讲原理', '一次别超过 5 条要点', 'Use a table when comparing'],
    weaknesses: ['异步编程'],
  });
  const md = serializeProfileMarkdown(profile);
  assert.ok(
    md.includes(
      `${HABITS_HEADING}\n- 先给例子再讲原理\n- 一次别超过 5 条要点\n- Use a table when comparing\n`
    ),
    'each habit is one `- …` line under the habits heading'
  );
  const parsed = parseProfileMarkdown(md);
  assert.deepEqual(parsed.habits, profile.habits);
  assert.deepEqual(parsed.weaknesses, ['异步编程']);
  assert.deepEqual(parsed.projects, []);
  assert.deepEqual(parsed.history, []);
  assert.equal(serializeProfileMarkdown(parsed), md, 'serialize(parse(serialize)) is stable');

  // Heading only needs to contain 接受习惯; placeholder lines starting 暂无 are skipped.
  const cases = [
    ['## 接受习惯\n- 暂无；还没总结过\n- 别太长\n', ['别太长']],
    ['## 我的接受习惯（AI 总结）\n- 先讲例子\n', ['先讲例子']],
    [`${HABITS_HEADING}\n${HABITS_PLACEHOLDER}\n- 一次别超过 5 条\n`, ['一次别超过 5 条']],
  ];
  for (const [text, expected] of cases) {
    assert.deepEqual(parseProfileMarkdown(text).habits, expected);
  }

  // Bullets from neighbouring sections never leak into habits.
  const mixed = parseProfileMarkdown(
    `## 接受习惯\n- 先讲例子\n\n## 学习历史记录\n- 2026-12-20｜《课》｜id\n`
  );
  assert.deepEqual(mixed.habits, ['先讲例子']);
  assert.deepEqual(mixed.history, ['2026-12-20｜《课》｜id']);
});

// ---------------------------------------------------------------------------
// A1: updateProfile addHabit / removeHabit
// ---------------------------------------------------------------------------

test('updateProfile addHabit/removeHabit: trim, ≤40 chars, dedupe, cap 20 and markdown persistence', async (t) => {
  const { store } = await makeTempStore(t);

  let res = await store.updateProfile({ addHabit: '  先给例子再讲原理  ' });
  assert.deepEqual(res.profile.habits, ['先给例子再讲原理']);

  // Duplicates (whitespace / case) are ignored.
  await store.updateProfile({ addHabit: ' 先给例子再讲原理 ' });
  await store.updateProfile({ addHabit: '先给例子再讲原理' });
  await store.updateProfile({ addHabit: 'Prefer examples first' });
  res = await store.updateProfile({ addHabit: 'prefer examples first' });
  assert.deepEqual(res.profile.habits, ['先给例子再讲原理', 'Prefer examples first']);

  // >40 chars is truncated by code point, not bytes.
  const long = '长'.repeat(50);
  res = await store.updateProfile({ addHabit: long });
  assert.equal(res.profile.habits.length, 3);
  assert.equal(res.profile.habits[2], '长'.repeat(40));
  assert.equal(Array.from(res.profile.habits[2]).length, 40);

  // Invalid / empty values are ignored.
  for (const bad of ['', '   ', null, 42, {}, []]) {
    await store.updateProfile({ addHabit: bad });
  }
  assert.equal((await store.readProfile()).habits.length, 3);

  // Remove: trim + normalized match; unknown / invalid removals are no-ops.
  res = await store.updateProfile({ removeHabit: '  先给例子再讲原理  ' });
  assert.deepEqual(res.profile.habits, ['Prefer examples first', '长'.repeat(40)]);
  await store.updateProfile({ removeHabit: '不存在的习惯' });
  await store.updateProfile({ removeHabit: '' });
  await store.updateProfile({ removeHabit: 42 });
  assert.deepEqual((await store.readProfile()).habits, ['Prefer examples first', '长'.repeat(40)]);

  // Remove dedupes the same way as add (case-insensitive).
  res = await store.updateProfile({ removeHabit: 'PREFER EXAMPLES FIRST' });
  assert.deepEqual(res.profile.habits, ['长'.repeat(40)]);

  // Cap at 20: adding 25 distinct habits keeps the first 20; the 21st+ are ignored.
  await store.updateProfile({ removeHabit: '长'.repeat(40) });
  for (let i = 1; i <= 25; i += 1) {
    await store.updateProfile({ addHabit: `习惯${String(i).padStart(2, '0')}` });
  }
  let profile = await store.readProfile();
  assert.equal(profile.habits.length, 20);
  assert.equal(profile.habits[0], '习惯01');
  assert.equal(profile.habits[19], '习惯20');
  assert.equal(profile.habits.includes('习惯21'), false);
  res = await store.updateProfile({ addHabit: '第 21 条' });
  assert.equal(res.profile.habits.length, 20);
  assert.equal(res.profile.habits.includes('第 21 条'), false);

  // Persisted as markdown and readable back; stats follow (20 > habits:15 → over threshold).
  const raw = await store.readProfileRaw();
  assert.ok(raw.includes(HABITS_HEADING));
  assert.ok(raw.includes('- 习惯01'));
  assert.ok(raw.includes('- 习惯20'));
  assert.ok(!raw.includes('习惯21'));
  assert.deepEqual(parseProfileMarkdown(raw).habits, profile.habits);
  const stats20 = await store.getProfileStats();
  assert.equal(stats20.counts.habits, 20);
  assert.equal(stats20.overThreshold, true, '20 habits is over the default habits:15 threshold');

  // buildState auto-compacts at the default threshold: oldest 5 archived, newest 15 kept.
  const state = await store.buildState();
  assert.ok(state.autoCompacted, '20 habits should trigger auto compaction inside buildState');
  assert.equal(state.autoCompacted.archived.habits, 5);
  assert.equal(state.autoCompacted.afterCounts.habits, 15);
  assert.deepEqual(state.profile.habits, profile.habits.slice(5));
  assert.equal(state.profileStats.counts.habits, 15);
  assert.equal(state.profileStats.archiveCounts.habits, 5);
  assert.equal((await store.getProfileStats()).counts.habits, 15);
});

// ---------------------------------------------------------------------------
// A1: drafts → cleanEntryList → applyProfileDraft
// ---------------------------------------------------------------------------

test('profile draft habits: clean strings/dedupe/truncate/cap; applyProfileDraft writes and clears the draft', async (t) => {
  const { store } = await makeTempStore(t);
  const long = '长'.repeat(50);

  // cleanEntryList: strings only, trim, ≤40 chars, dedupe (normalized).
  const saved = await store.saveProfileDraft({
    summary: '习惯草稿',
    habits: [
      ' 先给例子再讲原理 ',
      '先给例子再讲原理',
      '先给例子再讲原理',
      '',
      '   ',
      42,
      null,
      { text: '对象' },
      ['数组'],
      long,
      '别太长',
      '别太长',
      'Be concise',
      'be concise',
    ],
  });
  assert.deepEqual(saved.habits, ['先给例子再讲原理', '长'.repeat(40), '别太长', 'Be concise']);
  assert.equal(Array.from(saved.habits[1]).length, 40);
  assert.equal((await store.buildState()).profileDraft.habits.length, 4);

  // At most 20 kept (first 20 in order).
  const many = await store.saveProfileDraft({ habits: Array.from({ length: 25 }, (_, i) => `习惯${i}`) });
  assert.equal(many.habits.length, 20);
  assert.equal(many.habits[0], '习惯0');
  assert.equal(many.habits[19], '习惯19');
  assert.equal(many.habits.includes('习惯20'), false);
  assert.equal((await store.readProfileDraft()).habits.length, 20);

  // Apply: cleaned strings written into profile + markdown; draft removed.
  await store.saveProfileDraft({
    weaknesses: ['异步编程'],
    habits: [' 先给例子再讲原理 ', '先给例子再讲原理', long, '一次别超过 5 条'],
  });
  const applied = await store.applyProfileDraft();
  assert.equal(applied.ok, true);
  assert.deepEqual(applied.profile.habits, ['先给例子再讲原理', '长'.repeat(40), '一次别超过 5 条']);
  assert.deepEqual(applied.profile.weaknesses, ['异步编程']);
  assert.equal(applied.stats.counts.habits, 3);
  assert.equal(await store.readProfileDraft(), null);
  const raw = await store.readProfileRaw();
  assert.ok(raw.includes(HABITS_HEADING));
  assert.ok(raw.includes('- 先给例子再讲原理'));
  assert.ok(raw.includes('- 一次别超过 5 条'));
  const state = await store.buildState();
  assert.deepEqual(state.profile.habits, applied.profile.habits);
  assert.equal(state.profileDraft, null);
  assert.equal(state.profileStats.counts.habits, 3);

  // A draft that omits habits leaves the existing habits untouched.
  await store.saveProfileDraft({ weaknesses: ['新薄弱点'] });
  const kept = await store.applyProfileDraft();
  assert.deepEqual(kept.profile.habits, ['先给例子再讲原理', '长'.repeat(40), '一次别超过 5 条']);
  assert.deepEqual(kept.profile.weaknesses, ['新薄弱点']);

  // An explicit empty habits array clears them on apply.
  await store.saveProfileDraft({ habits: [] });
  const cleared = await store.applyProfileDraft();
  assert.deepEqual(cleared.profile.habits, []);
  assert.equal((await store.readProfile()).habits.length, 0);
});

// ---------------------------------------------------------------------------
// A1: threshold 15 → compaction / archive; CATEGORY_MERGE.habits dedupe
// ---------------------------------------------------------------------------

test('habits threshold 15: over-threshold triggers compaction/autoCompact; oldest archived, newest 15 kept; merge dedupes', async (t) => {
  // Manual preview/apply: 16 habits with the default habits:15 threshold.
  {
    const { store } = await makeTempStore(t);
    const habits = Array.from({ length: 16 }, (_, i) => `习惯${String(i + 1).padStart(2, '0')}`);
    await writeProfileFile(store, serializeProfileMarkdown(emptyProfileFixture({ habits })));

    const before = await store.getProfileStats();
    assert.equal(before.counts.habits, 16);
    assert.equal(before.overThreshold, true, '16 habits is over the default habits:15 threshold');

    const preview = await store.compactProfile({ mode: 'preview' });
    assert.equal(preview.stats.beforeCounts.habits, 16);
    assert.equal(preview.stats.afterCounts.habits, 15);
    assert.equal(preview.stats.archived.habits, 1);
    assert.equal(preview.stats.merged.habits, 0);
    assert.deepEqual(preview.stats.sample.archived, ['习惯01']);
    assert.equal((await store.readProfile()).habits.length, 16, 'preview writes nothing');

    const applied = await store.compactProfile({ mode: 'apply', hash: preview.hash });
    assert.equal(applied.ok, true);
    const after = await store.readProfile();
    assert.deepEqual(after.habits, habits.slice(1));
    assert.equal(after.habits.length, 15);

    const archive = parseProfileMarkdown(await fs.readFile(store.archivePath, 'utf8'));
    assert.deepEqual(archive.habits, ['习惯01']);
    const afterStats = await store.getProfileStats();
    assert.equal(afterStats.counts.habits, 15);
    assert.equal(afterStats.archiveCounts.habits, 1);
    assert.equal(afterStats.overThreshold, false);
  }

  // CATEGORY_MERGE.habits: duplicates collapse and are reported; nothing needs archiving.
  {
    const { store } = await makeTempStore(t);
    await writeProfileFile(
      store,
      serializeProfileMarkdown(
        emptyProfileFixture({ habits: ['先讲例子', ' 先讲例子 ', '先讲例子', '别太长', '一次别超过 5 条'] })
      )
    );
    const preview = await store.compactProfile({ mode: 'preview' });
    assert.equal(preview.stats.beforeCounts.habits, 5);
    assert.equal(preview.stats.merged.habits, 2);
    assert.equal(preview.stats.afterCounts.habits, 3);
    assert.equal(preview.stats.archived.habits, 0);
    assert.ok(preview.stats.sample.merged.includes('先讲例子'));

    const applied = await store.compactProfile({ mode: 'apply', hash: preview.hash });
    assert.equal(applied.ok, true);
    assert.deepEqual((await store.readProfile()).habits, ['先讲例子', '别太长', '一次别超过 5 条']);
    const raw = await store.readProfileRaw();
    assert.equal(raw.split('- 先讲例子').length - 1, 1, 'deduped habit is serialized once');
    assert.equal(raw.split('- 别太长').length - 1, 1);
  }

  // Auto-compaction path via buildState at the default threshold.
  {
    const { store, dirs } = await makeTempStore(t);
    const habits = Array.from({ length: 16 }, (_, i) => `自动${String(i + 1).padStart(2, '0')}`);
    await writeProfileFile(store, serializeProfileMarkdown(emptyProfileFixture({ habits })));

    const state = await store.buildState();
    assert.ok(state.autoCompacted, '16 habits should trigger default auto compaction');
    assert.equal(state.autoCompacted.archived.habits, 1);
    assert.equal(state.autoCompacted.afterCounts.habits, 15);
    assert.deepEqual(state.profile.habits, habits.slice(1));
    assert.equal(state.profileStats.counts.habits, 15);
    assert.equal(state.profileStats.archiveCounts.habits, 1);
    assert.equal(state.profileStats.overThreshold, false);

    const archive = parseProfileMarkdown(await fs.readFile(path.join(dirs.dataDir, 'profile', 'archive.md'), 'utf8'));
    assert.deepEqual(archive.habits, ['自动01']);
    assert.equal((await store.buildState()).autoCompacted, null, '24h gate prevents a second auto run');
  }
});

// ---------------------------------------------------------------------------
// A1: export / import bundle roundtrip + summary shapes
// ---------------------------------------------------------------------------

test('profile bundle export/import round-trips habits (overwrite, merge dedupe, 20 cap, summary shapes)', async (t) => {
  const { store: a } = await makeTempStore(t);
  await a.updateProfile({ addHabit: '先给例子再讲原理' });
  await a.updateProfile({ addHabit: '一次别超过 5 条要点' });
  await a.updateProfile({ addHabit: 'Use a table when comparing' });

  const bundle = await a.exportProfileBundle();
  assert.deepEqual(bundle.profile.habits, ['先给例子再讲原理', '一次别超过 5 条要点', 'Use a table when comparing']);
  assert.ok(Object.keys(bundle.profile).includes('habits'));

  // Deep copy: mutating the bundle never leaks into the store.
  bundle.profile.habits.push('MUTATED');
  assert.equal((await a.readProfile()).habits.includes('MUTATED'), false);
  bundle.profile.habits.pop();

  // Round-trip into a fresh store through overwrite (preview summary + persisted markdown).
  const { store: b } = await makeTempStore(t);
  const pvRound = await b.previewProfileImport(bundle);
  assert.deepEqual(pvRound.summary.habits, { add: 3, skip: 0 });
  const imported = await b.applyProfileImport({ bundle, mode: 'overwrite', hash: pvRound.hash });
  assert.equal(imported.ok, true);
  assert.deepEqual(imported.profile.habits, bundle.profile.habits);
  assert.deepEqual((await b.readProfile()).habits, bundle.profile.habits);
  assert.ok((await b.readProfileRaw()).includes(HABITS_HEADING));
  const exportedAgain = await b.exportProfileBundle();
  assert.deepEqual(exportedAgain.profile.habits, bundle.profile.habits);
  assert.deepEqual((await b.previewProfileImport(exportedAgain)).summary.habits, { add: 0, skip: 3 });

  // Clean on import: drop non-strings/empty, trim, dedupe, ≤40 chars.
  const dirty = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    profile: {
      habits: [' 先给例子 ', '先给例子', '', '   ', 42, null, { text: 'x' }, '长'.repeat(50), '别太长'],
    },
  };
  const pvDirty = await b.previewProfileImport(dirty);
  assert.deepEqual(pvDirty.summary.habits, { add: 3, skip: 0 });
  const outDirty = await b.applyProfileImport({ bundle: dirty, mode: 'overwrite', hash: pvDirty.hash });
  assert.deepEqual(outDirty.profile.habits, ['先给例子', '长'.repeat(40), '别太长']);

  // Overwrite caps at 20 (first 20 kept).
  const over = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    profile: { habits: Array.from({ length: 25 }, (_, i) => `导入习惯${String(i + 1).padStart(2, '0')}`) },
  };
  const pvOver = await b.previewProfileImport(over);
  // (summaries compare against the current profile first: 3 existing habits + 20 incoming
  // → 17 new would be added, 3 collide; overwrite then replaces with the clean 20.)
  assert.deepEqual(pvOver.summary.habits, { add: 17, skip: 3 });
  const outOver = await b.applyProfileImport({ bundle: over, mode: 'overwrite', hash: pvOver.hash });
  assert.equal(outOver.profile.habits.length, 20);
  assert.equal(outOver.profile.habits[0], '导入习惯01');
  assert.equal(outOver.profile.habits[19], '导入习惯20');
  assert.equal((await b.readProfile()).habits.length, 20);

  // Merge: dedupes against the existing profile and inside the incoming list.
  const { store: c } = await makeTempStore(t);
  await c.updateProfile({ addHabit: '先讲例子' });
  const mergeBundle = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    profile: { habits: ['先讲例子', ' 先讲例子 ', '新的习惯', '新的习惯', ' 新的习惯 '] },
  };
  const pvMerge = await c.previewProfileImport(mergeBundle);
  assert.deepEqual(pvMerge.summary.habits, { add: 1, skip: 1 });
  const merged = await c.applyProfileImport({ bundle: mergeBundle, mode: 'merge', hash: pvMerge.hash });
  assert.deepEqual(merged.profile.habits, ['先讲例子', '新的习惯']);
  assert.deepEqual((await c.readProfile()).habits, ['先讲例子', '新的习惯']);
  const replay = await c.previewProfileImport(mergeBundle);
  assert.deepEqual(replay.summary.habits, { add: 0, skip: 2 });
  assert.equal(replay.summary.totalAdd, 0);

  // Merge cap: 19 existing + 5 incoming → only 1 fits; the rest are reported skipped.
  const { store: d } = await makeTempStore(t);
  const nineteen = Array.from({ length: 19 }, (_, i) => `已有习惯${String(i + 1).padStart(2, '0')}`);
  await writeProfileFile(d, serializeProfileMarkdown(emptyProfileFixture({ habits: nineteen })));
  const capBundle = {
    kind: 'custom-learning-profile-bundle',
    version: 1,
    profile: { habits: ['新习惯A', '新习惯B', '新习惯C', '新习惯D', '新习惯E'] },
  };
  const pvCap = await d.previewProfileImport(capBundle);
  assert.deepEqual(pvCap.summary.habits, { add: 1, skip: 4 });
  const outCap = await d.applyProfileImport({ bundle: capBundle, mode: 'merge', hash: pvCap.hash });
  assert.equal(outCap.profile.habits.length, 20);
  assert.equal(outCap.profile.habits[19], '新习惯A');
  assert.equal(outCap.profile.habits.includes('新习惯B'), false);
  assert.equal((await d.exportProfileBundle()).profile.habits.length, 20);
});

// ---------------------------------------------------------------------------
// A2: computeUsageStats — empty / corrupt index → zeros
// ---------------------------------------------------------------------------

const ZERO_USAGE = {
  lessons: 0,
  depths: { L1: 0, L2: 0, L3: 0, L4: 0 },
  branches: 0,
  restates: 0,
  quickNotes: 0,
  termNotes: 0,
  highlights: 0,
  workbenches: 0,
};

test('computeUsageStats: empty/missing/corrupt index → zeros; buildState carries usageStats', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  assert.deepEqual(await store.computeUsageStats(), ZERO_USAGE);

  const state = await store.buildState();
  assert.deepEqual(state.usageStats, ZERO_USAGE);
  assert.deepEqual(Object.keys(state.usageStats), [
    'lessons',
    'depths',
    'branches',
    'restates',
    'quickNotes',
    'termNotes',
    'highlights',
    'workbenches',
  ]);
  assert.deepEqual(Object.keys(state.usageStats.depths), ['L1', 'L2', 'L3', 'L4']);

  // Corrupt / non-array index degrades to all zeros instead of throwing.
  await fs.writeFile(indexFile(store), '{broken', 'utf8');
  assert.deepEqual(await store.computeUsageStats(), ZERO_USAGE);
  await fs.writeFile(indexFile(store), JSON.stringify({ not: 'an array' }), 'utf8');
  assert.deepEqual(await store.computeUsageStats(), ZERO_USAGE);
  await fs.writeFile(indexFile(store), '[]', 'utf8');
  assert.deepEqual(await store.computeUsageStats(), ZERO_USAGE);
  assert.deepEqual((await store.buildState()).usageStats, ZERO_USAGE);
});

// ---------------------------------------------------------------------------
// A2: aggregation from index summaries only
// ---------------------------------------------------------------------------

test('computeUsageStats aggregates index summaries only (no lesson bodies); buildState uses the same numbers', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const rows = [
    {
      lessonId: 'usage-a',
      parentLessonId: null,
      title: 'A',
      depth: 'L2',
      highlightCount: 2,
      quickNoteCount: 1,
      restateCount: 3,
      termNoteCount: 2,
      hasWorkbench: true,
      workbenchViewCount: 2,
    },
    {
      lessonId: 'usage-b',
      parentLessonId: 'usage-a',
      title: 'B',
      depth: 'L3',
      highlightCount: 1,
      quickNoteCount: 0,
      restateCount: 1,
      termNoteCount: 0,
      hasWorkbench: false,
      workbenchViewCount: 0,
    },
    // Missing depth defaults to L2; missing counters count as 0.
    { lessonId: 'usage-c', title: 'C（缺省深度/计数）' },
    // workbenchViewCount > 0 alone counts as a workbench.
    { lessonId: 'usage-d', title: 'D（仅 workbenchViewCount）', depth: 'L4', workbenchViewCount: 1 },
  ];
  await fs.mkdir(path.join(dirs.dataDir, 'lessons'), { recursive: true });
  // A corrupt lesson body proves the aggregation never depends on lesson files.
  await fs.writeFile(path.join(dirs.dataDir, 'lessons', 'usage-a.json'), '{definitely not json', 'utf8');
  await fs.writeFile(indexFile(store), JSON.stringify(rows), 'utf8');

  const expected = {
    lessons: 4,
    depths: { L1: 0, L2: 2, L3: 1, L4: 1 },
    branches: 1,
    restates: 4,
    quickNotes: 1,
    termNotes: 2,
    highlights: 3,
    workbenches: 2,
  };
  assert.deepEqual(await store.computeUsageStats(), expected);

  const state = await store.buildState();
  assert.deepEqual(state.usageStats, expected);
  assert.equal(state.lessonsIndex.length, 4);
  assert.equal(state.currentLesson, null, 'the corrupt body cannot become currentLesson');

  // A second call returns a fresh object (mutating one result never leaks).
  const again = await store.computeUsageStats();
  again.depths.L2 = 99;
  assert.equal((await store.computeUsageStats()).depths.L2, 2);
});

// ---------------------------------------------------------------------------
// A2: real lesson mutations feed the same numbers
// ---------------------------------------------------------------------------

test('real lesson mutations feed computeUsageStats and buildState.usageStats', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({
    lessonId: 'real-a',
    title: '主课',
    depth: 'L2',
    sections: [{ id: 's1', title: '第一块', content: '正文' }],
  });
  await store.saveLesson({ lessonId: 'real-b', parentLessonId: 'real-a', title: '分支课', depth: 'L3', sections: [] });

  await store.addQuickNote({ lessonId: 'real-a', sectionId: 's1', sectionTitle: '第一块', quote: 'q', answer: 'a' });
  await store.recordRestateFeedback({ lessonId: 'real-a', sectionId: 's1', userRestatement: '复述一', verdict: 'partial' });
  await store.recordRestateFeedback({ lessonId: 'real-a', sectionId: 's1', userRestatement: '复述二', verdict: 'mastered' });
  await store.saveHighlights({
    lessonId: 'real-a',
    highlights: [
      { id: 'h1', sectionId: 's1', quote: 'x' },
      { id: 'h2', sectionId: 's1', quote: 'y' },
    ],
  });
  await store.upsertTermNotes('real-a', [{ term: '幂等', answer: '重复执行结果一致', sectionId: 's1' }]);
  const wb = await store.saveWorkbench('real-a', {
    title: '登录验收',
    question: '登录流程对吗？',
    objects: [{ id: 'obj-a', label: '登录接口', kind: 'api', detail: '', files: [] }],
    views: [
      {
        id: 'v1',
        kind: 'flow',
        title: '登录流程',
        steps: [
          { id: 'st1', label: '提交账号密码', detail: '', objectId: 'obj-a', reads: [], writes: [], risk: '' },
        ],
      },
    ],
  });
  assert.equal(wb.workbench.views.length, 1);
  assert.equal(wb.workbench.views[0].steps.length, 1);

  const expected = {
    lessons: 2,
    depths: { L1: 0, L2: 1, L3: 1, L4: 0 },
    branches: 1,
    restates: 2,
    quickNotes: 1,
    termNotes: 1,
    highlights: 2,
    workbenches: 1,
  };
  assert.deepEqual(await store.computeUsageStats(), expected);
  const state = await store.buildState();
  assert.deepEqual(state.usageStats, expected);

  // The index rows really carry the summarized counters.
  const rows = await store.readIndex();
  const a = rows.find((row) => row.lessonId === 'real-a');
  assert.equal(a.restateCount, 2);
  assert.equal(a.quickNoteCount, 1);
  assert.equal(a.termNoteCount, 1);
  assert.equal(a.highlightCount, 2);
  assert.equal(a.hasWorkbench, true);
  const b = rows.find((row) => row.lessonId === 'real-b');
  assert.equal(b.parentLessonId, 'real-a');
  assert.equal(b.depth, 'L3');
  assert.equal(b.hasWorkbench, false);
});
