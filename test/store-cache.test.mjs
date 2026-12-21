// Metadata-cache correctness for the buildState hot path:
// settings / profile-draft / snapshots list / parsed archive are cached by
// mtimeMs+size, the profile is always re-read. These tests make sure the cache
// never hides an external edit or a write made through the store.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import { parseProfileMarkdown, serializeProfileMarkdown } from '../lib/store.js';
import { makeTempStore, emptyProfileFixture, writeProfileFile } from './store-helpers.mjs';

test('buildState picks up external edits to profile, settings, draft, archive and snapshots', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'cache-1', title: '缓存课', sections: [{ id: 's1', title: 'S', content: 'c' }] });
  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });

  // Warm every metadata cache. A read must not create any metadata file.
  let state = await store.buildState('cache-1');
  assert.equal(state.settings.autoCompact, true);
  assert.equal(state.settings.compactThresholds.skills, 30);
  assert.equal(state.profileDraft, null);
  assert.deepEqual(state.snapshots, []);
  assert.deepEqual(state.profileStats.archiveCounts, { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0, habits: 0 });
  assert.deepEqual(state.profile.skills.map((s) => s.domain), ['A']);
  await assert.rejects(() => fs.access(store.settingsPath));
  await assert.rejects(() => fs.access(store.draftPath));
  await assert.rejects(() => fs.access(store.archivePath));
  await assert.rejects(() => fs.access(store.snapshotsDir));

  // 1) external settings edit (same shape the 24h-gate tests use: write the file directly)
  await fs.writeFile(
    store.settingsPath,
    JSON.stringify({ schemaVersion: 1, autoCompact: false, compactThresholds: { skills: 999, projects: 5 }, profileAutoCompactAt: null }, null, 2),
    'utf8'
  );
  state = await store.buildState('cache-1');
  assert.equal(state.settings.autoCompact, false);
  assert.equal(state.settings.compactThresholds.skills, 999);
  assert.equal(state.settings.compactThresholds.projects, 5);
  assert.equal(state.profileStats.overThreshold, false);
  assert.equal((await store.readSettings()).compactThresholds.skills, 999);

  // 2) external archive edit -> archiveCounts follow (and re-read after another edit)
  await fs.mkdir(path.dirname(store.archivePath), { recursive: true });
  const archiveA = serializeProfileMarkdown(
    emptyProfileFixture({
      skills: [
        { domain: '旧技能1', level: '了解', notes: '' },
        { domain: '旧技能2', level: '熟悉', notes: '' },
      ],
      weaknesses: ['旧薄弱点'],
    })
  );
  await fs.writeFile(store.archivePath, archiveA, 'utf8');
  state = await store.buildState('cache-1');
  assert.equal(state.profileStats.archiveCounts.skills, 2);
  assert.equal(state.profileStats.archiveCounts.weaknesses, 1);
  assert.equal((await store.getProfileStats()).archiveCounts.skills, 2);
  const archiveB = serializeProfileMarkdown(emptyProfileFixture({ skills: [{ domain: '只剩一个', level: '了解', notes: '' }] }));
  await fs.writeFile(store.archivePath, archiveB, 'utf8');
  state = await store.buildState('cache-1');
  assert.equal(state.profileStats.archiveCounts.skills, 1);
  assert.equal(state.profileStats.archiveCounts.weaknesses, 0);

  // 3) external profile-draft write / removal
  await fs.writeFile(
    store.draftPath,
    JSON.stringify({ id: 'draft-ext', createdAt: '2026-12-20T00:00:00.000Z', summary: '外部草稿', skills: [{ domain: 'X', level: '了解', notes: '' }] }),
    'utf8'
  );
  state = await store.buildState('cache-1');
  assert.equal(state.profileDraft.id, 'draft-ext');
  assert.equal(state.profileDraft.summary, '外部草稿');
  assert.equal((await store.readProfileDraft()).id, 'draft-ext');
  await fs.rm(store.draftPath, { force: true });
  state = await store.buildState('cache-1');
  assert.equal(state.profileDraft, null);

  // 4) external snapshot files appear / disappear -> snapshots list follows
  await fs.mkdir(store.snapshotsDir, { recursive: true });
  const snapA = 'learner-profile-20260101-000000-001.md';
  const snapB = 'learner-profile-20260101-000000-002.md';
  const snapC = 'learner-profile-20260101-000000-003.md';
  const snapBody = serializeProfileMarkdown(emptyProfileFixture({ skills: [{ domain: '快照技能', level: '熟悉', notes: '' }] }));
  await fs.writeFile(path.join(store.snapshotsDir, snapA), snapBody, 'utf8');
  await fs.writeFile(path.join(store.snapshotsDir, snapB), snapBody, 'utf8');
  state = await store.buildState('cache-1');
  assert.equal(state.snapshots.length, 2);
  assert.deepEqual(state.snapshots.map((s) => s.name), [snapB, snapA]);
  assert.ok(state.snapshots[0].bytes > 0);
  assert.ok(!Number.isNaN(Date.parse(state.snapshots[0].createdAt)));
  await fs.writeFile(path.join(store.snapshotsDir, snapC), snapBody, 'utf8');
  state = await store.buildState('cache-1');
  assert.deepEqual(state.snapshots.map((s) => s.name), [snapC, snapB, snapA]);
  await fs.rm(path.join(store.snapshotsDir, snapA), { force: true });
  state = await store.buildState('cache-1');
  assert.deepEqual(state.snapshots.map((s) => s.name), [snapC, snapB]);
  assert.deepEqual((await store.listSnapshots()).map((s) => s.name), [snapC, snapB]);
  // a snapshot written externally is restorable
  const restored = await store.restoreSnapshot(snapB);
  assert.equal(restored.stats.counts.skills, 1);
  assert.equal(restored.stats.counts.weaknesses, 0);

  // 5) the profile itself is never cached: an external edit is visible immediately
  const raw = await store.readProfileRaw();
  const edited = raw.replace('## 待补课 / 薄弱点（遇到时放慢步骤、多给分步图解）\n', '## 待补课 / 薄弱点（遇到时放慢步骤、多给分步图解）\n- 外部薄弱点\n');
  assert.notEqual(edited, raw);
  await writeProfileFile(store, edited);
  state = await store.buildState('cache-1');
  assert.deepEqual(state.profile.weaknesses, ['外部薄弱点']);
  assert.equal(state.profileStats.counts.weaknesses, 1);
  assert.equal(state.profileStats.bytes, Buffer.byteLength(edited, 'utf8'));
  assert.equal((await store.readProfile()).weaknesses[0], '外部薄弱点');
});

test('external settings + profile edits trigger auto-compaction inside buildState', async (t) => {
  const { store } = await makeTempStore(t);
  await store.updateSettings({ compactThresholds: { skills: 5 } });
  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });
  await store.updateProfile({ addSkill: { domain: 'B', level: '了解', notes: '' } });
  await store.updateProfile({ addSkill: { domain: 'C', level: '了解', notes: '' } });

  // warm the settings cache: autoCompact on, threshold 5 -> nothing happens
  let state = await store.buildState();
  assert.equal(state.autoCompacted, null);
  assert.equal(state.profile.skills.length, 3);

  // external settings rewrite: threshold drops to 1 (cache must notice) and no timestamp
  await fs.writeFile(
    store.settingsPath,
    JSON.stringify({ schemaVersion: 1, autoCompact: true, compactThresholds: { skills: 1 }, profileAutoCompactAt: null }, null, 2),
    'utf8'
  );
  state = await store.buildState();
  assert.ok(state.autoCompacted, 'external settings edit should be picked up by buildState');
  assert.equal(state.autoCompacted.archived.skills, 2);
  assert.deepEqual(state.profile.skills.map((s) => s.domain), ['C']);
  // snapshots / archive / settings / stats are all coherent within this same buildState
  assert.equal(state.snapshots.length, 1);
  assert.equal(state.profileStats.counts.skills, 1);
  assert.equal(state.profileStats.archiveCounts.skills, 2);
  assert.equal(state.profileStats.overThreshold, false);
  assert.equal(state.profileStats.lastCompactAt, state.settings.profileAutoCompactAt);
  assert.ok(state.settings.profileAutoCompactAt);
  assert.equal(JSON.parse(await fs.readFile(store.settingsPath, 'utf8')).profileAutoCompactAt, state.settings.profileAutoCompactAt);

  // second buildState: the 24h timestamp now written into settings blocks another auto run
  const again = await store.buildState();
  assert.equal(again.autoCompacted, null);
  assert.equal(again.profile.skills.length, 1);
});

test('store write points refresh cached metadata (settings, draft, snapshots, archive)', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'cache-2', title: '缓存写', sections: [{ id: 's1', title: 'S', content: 'c' }] });

  // warm all caches
  let state = await store.buildState('cache-2');
  assert.equal(state.settings.autoCompact, true);
  assert.equal(state.profileDraft, null);
  assert.deepEqual(state.snapshots, []);
  assert.equal(state.profileStats.archiveCounts.skills, 0);

  // updateSettings -> buildState sees the new settings immediately
  await store.updateSettings({ autoCompact: false, compactThresholds: { skills: 1 } });
  state = await store.buildState('cache-2');
  assert.equal(state.settings.autoCompact, false);
  assert.equal(state.settings.compactThresholds.skills, 1);

  // saveProfileDraft / re-save / discard
  const d1 = await store.saveProfileDraft({ summary: '草稿一', weaknesses: ['W1'] });
  state = await store.buildState('cache-2');
  assert.equal(state.profileDraft.id, d1.id);
  assert.equal(state.profileDraft.summary, '草稿一');
  const d2 = await store.saveProfileDraft({ summary: '草稿二', skills: [] });
  state = await store.buildState('cache-2');
  assert.equal(state.profileDraft.id, d2.id);
  assert.equal(state.profileDraft.summary, '草稿二');
  await store.discardProfileDraft();
  state = await store.buildState('cache-2');
  assert.equal(state.profileDraft, null);

  // applyProfileDraft -> snapshot + profile + draft state refresh
  await store.saveProfileDraft({ skills: [{ domain: 'S1', level: '熟悉', notes: '' }], weaknesses: ['新W'] });
  await store.applyProfileDraft();
  state = await store.buildState('cache-2');
  assert.equal(state.profileDraft, null);
  assert.equal(state.snapshots.length, 1);
  assert.deepEqual(state.profile.skills.map((s) => s.domain), ['S1']);
  assert.deepEqual(state.profile.weaknesses, ['新W']);

  // auto compaction through buildState: new snapshot / archive / settings visible in that same state
  await store.updateSettings({ autoCompact: true, compactThresholds: { skills: 1 } });
  await store.updateProfile({ addSkill: { domain: 'S2', level: '了解', notes: '' } });
  assert.equal((await store.listSnapshots()).length, 1);
  state = await store.buildState('cache-2');
  assert.ok(state.autoCompacted);
  assert.equal(state.autoCompacted.archived.skills, 1);
  assert.equal(state.snapshots.length, 2, 'the auto-compaction snapshot is visible in the same buildState');
  assert.equal(state.profileStats.counts.skills, 1);
  assert.equal(state.profileStats.archiveCounts.skills, 1);
  assert.deepEqual(state.profile.skills.map((s) => s.domain), ['S2']);
  assert.equal(state.profileStats.overThreshold, false);
  assert.equal(state.profileStats.lastCompactAt, state.settings.profileAutoCompactAt);
  // caches stay coherent for the next buildState
  const stable = await store.buildState('cache-2');
  assert.equal(stable.autoCompacted, null);
  assert.equal(stable.snapshots.length, 2);
  assert.equal(stable.profileStats.archiveCounts.skills, 1);

  // manual compactProfile apply: snapshot list + archive + profile refresh
  await store.updateSettings({ autoCompact: false, compactThresholds: { skills: 1 } });
  await store.updateProfile({ addSkill: { domain: 'S3', level: '了解', notes: '' } });
  const beforeApply = await store.buildState('cache-2');
  assert.equal(beforeApply.autoCompacted, null);
  assert.equal(beforeApply.profile.skills.length, 2);
  assert.equal(beforeApply.snapshots.length, 2);
  const preview = await store.compactProfile({ mode: 'preview' });
  const applied = await store.compactProfile({ mode: 'apply', hash: preview.hash });
  assert.ok(applied.snapshot);
  state = await store.buildState('cache-2');
  assert.deepEqual(state.profile.skills.map((s) => s.domain), ['S3']);
  assert.equal(state.profileStats.archiveCounts.skills, 2);
  assert.equal(state.snapshots.length, 3);
  const archive = parseProfileMarkdown(await fs.readFile(store.archivePath, 'utf8'));
  assert.deepEqual(archive.skills.map((s) => s.domain), ['S1', 'S2']);

  // restoreSnapshot: profile + backup snapshot refresh, archive untouched
  const restored = await store.restoreSnapshot(applied.snapshot);
  state = await store.buildState('cache-2');
  assert.deepEqual(state.profile.skills.map((s) => s.domain), ['S2', 'S3']);
  assert.equal(state.snapshots.length, 4);
  assert.equal(state.snapshots[0].name, restored.snapshot);
  assert.equal(state.profileStats.counts.skills, 2);
  assert.equal(state.profileStats.archiveCounts.skills, 2);
  assert.equal(restored.stats.counts.skills, 2);
});

test('external archive edits are merged with newly archived entries by compactProfile', async (t) => {
  const { store } = await makeTempStore(t);
  await store.updateSettings({ autoCompact: false, compactThresholds: { skills: 1 } });
  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });
  await store.updateProfile({ addSkill: { domain: 'B', level: '了解', notes: '' } });

  // warm the archive cache with "missing"
  let state = await store.buildState();
  assert.equal(state.profileStats.archiveCounts.skills, 0);

  // an archive file appears from outside
  await fs.mkdir(path.dirname(store.archivePath), { recursive: true });
  await fs.writeFile(
    store.archivePath,
    serializeProfileMarkdown(emptyProfileFixture({ skills: [{ domain: '归档技能', level: '熟悉', notes: '旧' }] })),
    'utf8'
  );
  state = await store.buildState();
  assert.equal(state.profileStats.archiveCounts.skills, 1);

  // compaction archives A (oldest) and merges it into the external archive
  const preview = await store.compactProfile({ mode: 'preview' });
  assert.equal(preview.stats.archived.skills, 1);
  await store.compactProfile({ mode: 'apply', hash: preview.hash });
  state = await store.buildState();
  assert.equal(state.profileStats.archiveCounts.skills, 2);
  assert.deepEqual(state.profile.skills.map((s) => s.domain), ['B']);
  const archive = parseProfileMarkdown(await fs.readFile(store.archivePath, 'utf8'));
  assert.deepEqual(archive.skills.map((s) => s.domain), ['归档技能', 'A']);
  assert.equal(archive.skills[0].notes, '旧');
});

test('buildState / readSettings / readProfileDraft / listSnapshots return copies, not cache internals', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveProfileDraft({ summary: '原草稿', weaknesses: ['W'] });
  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });
  const pv = await store.compactProfile({ mode: 'preview' });
  await store.compactProfile({ mode: 'apply', hash: pv.hash }); // one snapshot

  const st1 = await store.buildState();
  assert.equal(st1.settings.autoCompact, true);
  assert.equal(st1.snapshots.length, 1);
  assert.equal(st1.profileDraft.summary, '原草稿');

  // mutate everything the caller was handed
  st1.settings.autoCompact = false;
  st1.settings.compactThresholds.skills = 1;
  st1.snapshots[0].name = 'hacked.md';
  st1.snapshots.push({ name: 'extra.md', createdAt: '', bytes: 0 });
  st1.profileDraft.summary = '被改';
  st1.profileDraft.weaknesses.push('注入');

  const st2 = await store.buildState();
  assert.equal(st2.settings.autoCompact, true);
  assert.equal(st2.settings.compactThresholds.skills, 30);
  assert.equal(st2.snapshots.length, 1);
  assert.notEqual(st2.snapshots[0].name, 'hacked.md');
  assert.equal(st2.profileDraft.summary, '原草稿');
  assert.deepEqual(st2.profileDraft.weaknesses, ['W']);

  const s = await store.readSettings();
  s.autoCompact = false;
  s.compactThresholds.skills = 1;
  assert.equal((await store.readSettings()).autoCompact, true);
  assert.equal((await store.readSettings()).compactThresholds.skills, 30);

  const d = await store.readProfileDraft();
  d.summary = 'x';
  assert.equal((await store.readProfileDraft()).summary, '原草稿');

  const snaps = await store.listSnapshots();
  snaps[0].bytes = 1;
  snaps.pop();
  const freshSnaps = await store.listSnapshots();
  assert.equal(freshSnaps.length, 1);
  assert.notEqual(freshSnaps[0].bytes, 1);
});
