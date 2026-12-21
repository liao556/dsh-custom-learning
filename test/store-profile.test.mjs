import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  createStore,
  parseProfileMarkdown,
  serializeProfileMarkdown,
} from '../lib/store.js';
import { makeTempStore, todayLocal, emptyProfileFixture, writeProfileFile } from './store-helpers.mjs';

const sha256 = (text) => createHash('sha256').update(text, 'utf8').digest('hex');

// ---------------------------------------------------------------------------
// settings (CONTRACT §2.2)
// ---------------------------------------------------------------------------

test('settings: defaults, whitelist/validation on update, persistence and corrupt-file fallback', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const defaults = await store.readSettings();
  assert.deepEqual(defaults, {
    schemaVersion: 1,
    autoCompact: true,
    compactThresholds: {
      skills: 30,
      projects: 30,
      sources: 40,
      mastered: 60,
      weaknesses: 20,
      history: 50,
      habits: 15,
      profileBytes: 8000,
    },
    profileAutoCompactAt: null,
    exportDir: null,
  });

  const updated = await store.updateSettings({
    autoCompact: false,
    compactThresholds: {
      skills: 3,
      projects: 0,
      sources: -1,
      mastered: 2.5,
      weaknesses: '7',
      history: 4,
      profileBytes: 9000,
      bogus: 10,
    },
    ignoredKey: 'x',
    profileAutoCompactAt: '2000-01-01T00:00:00.000Z',
  });
  assert.equal(updated.autoCompact, false);
  assert.equal(updated.compactThresholds.skills, 3);
  assert.equal(updated.compactThresholds.history, 4);
  assert.equal(updated.compactThresholds.profileBytes, 9000);
  assert.equal(updated.compactThresholds.projects, 30);
  assert.equal(updated.compactThresholds.sources, 40);
  assert.equal(updated.compactThresholds.mastered, 60);
  assert.equal(updated.compactThresholds.weaknesses, 20);
  assert.equal(updated.compactThresholds.habits, 15);
  assert.equal('bogus' in updated.compactThresholds, false);
  assert.equal('ignoredKey' in updated, false);
  assert.equal(updated.profileAutoCompactAt, null);
  assert.equal(updated.schemaVersion, 1);

  const file = JSON.parse(await fs.readFile(store.settingsPath, 'utf8'));
  assert.equal(file.autoCompact, false);
  assert.equal(file.compactThresholds.skills, 3);
  assert.equal(file.schemaVersion, 1);

  // a second store over the same dirs reads the persisted settings
  const store2 = createStore({ dataDir: dirs.dataDir, profilePath: dirs.profilePath, notesDir: dirs.notesDir });
  const again = await store2.readSettings();
  assert.equal(again.autoCompact, false);
  assert.equal(again.compactThresholds.skills, 3);
  assert.equal(again.compactThresholds.profileBytes, 9000);

  // partial threshold update keeps the other values
  const partial = await store.updateSettings({ compactThresholds: { skills: 5 } });
  assert.equal(partial.compactThresholds.skills, 5);
  assert.equal(partial.compactThresholds.history, 4);
  assert.equal(partial.autoCompact, false);

  // corrupt / non-object settings fall back to defaults
  await fs.writeFile(store.settingsPath, '{not json', 'utf8');
  const fallback = await store.readSettings();
  assert.equal(fallback.autoCompact, true);
  assert.equal(fallback.compactThresholds.skills, 30);
  await fs.writeFile(store.settingsPath, '[]', 'utf8');
  assert.equal((await store.readSettings()).autoCompact, true);

  // unknown keys survive a read+write cycle
  await fs.writeFile(store.settingsPath, JSON.stringify({ autoCompact: false, custom: 'keep' }), 'utf8');
  const kept = await store.readSettings();
  assert.equal(kept.custom, 'keep');
  const afterWrite = await store.updateSettings({ autoCompact: true });
  assert.equal(afterWrite.custom, 'keep');
});

// ---------------------------------------------------------------------------
// compactProfile: merging, preview/apply, hash conflict, snapshots
// ---------------------------------------------------------------------------

function mergeHeavyProfile() {
  return emptyProfileFixture({
    skills: [
      { domain: 'AI 插件', level: '了解', notes: '会写一点' },
      { domain: 'ai 插件', level: '熟练', notes: '会写一点；做过两个插件' },
      { domain: '视频剪辑', level: '入门', notes: '会剪猫 meme' },
    ],
    projects: [
      { name: '小雅助手', detail: '短说明' },
      { name: '小雅助手', detail: '更长的说明：用户脚本 + 悬浮清单' },
      { name: '猫 Meme 工作室', detail: '自动化剪辑' },
    ],
    sources: [
      { date: '2026-12-18', type: 'B站视频', title: '猫 Meme 教程', takeaways: '绿幕' },
      { date: '2026-12-20', type: 'b站视频', title: '猫 meme 教程', takeaways: '绿幕、色度抠图、画中画' },
    ],
    mastered: [
      { date: '2026-12-10', domain: '视频剪辑', concept: '绿幕', intuition: '短的' },
      { date: '2026-12-19', domain: '剪辑', concept: '绿幕', intuition: '把绿色背景抠成透明，让猫猫贴到别的背景上' },
    ],
    weaknesses: ['异步编程', ' 异步编程 ', '线程与协程'],
    history: ['2026-12-18｜《A》｜a', '2026-12-19｜《B》｜b', '2026-12-18｜《A》｜a'],
  });
}

test('compactProfile preview/apply: merge rules, stats shape, CONFLICT and snapshots', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const raw = serializeProfileMarkdown(mergeHeavyProfile());
  await writeProfileFile(store, raw);

  // preview: hash of the raw profile, no files written
  const preview = await store.compactProfile({ mode: 'preview' });
  assert.equal(preview.ok, true);
  assert.equal(preview.mode, 'preview');
  assert.equal(preview.hash, sha256(raw));
  const st = preview.stats;
  assert.deepEqual(st.beforeCounts, { skills: 3, projects: 3, sources: 2, mastered: 2, weaknesses: 3, history: 3, habits: 0 });
  assert.deepEqual(st.afterCounts, { skills: 2, projects: 2, sources: 1, mastered: 1, weaknesses: 2, history: 2, habits: 0 });
  assert.deepEqual(st.merged, { skills: 1, projects: 1, sources: 1, mastered: 1, weaknesses: 1, history: 1, habits: 0 });
  assert.deepEqual(st.archived, { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0, habits: 0 });
  assert.equal(st.beforeBytes, Buffer.byteLength(raw, 'utf8'));
  assert.ok(st.afterBytes > 0 && st.afterBytes < st.beforeBytes);
  assert.deepEqual(st.sample.merged, ['AI 插件', '小雅助手', '猫 Meme 教程', '绿幕', '异步编程']);
  assert.deepEqual(st.sample.archived, []);
  assert.equal(await store.readProfileRaw(), raw);
  await assert.rejects(() => fs.access(store.archivePath));
  await assert.rejects(() => fs.access(store.snapshotsDir));

  // default mode is preview; invalid mode is rejected
  const defaultPreview = await store.compactProfile();
  assert.equal(defaultPreview.mode, 'preview');
  assert.equal(defaultPreview.hash, preview.hash);
  await assert.rejects(() => store.compactProfile({ mode: 'bogus' }), /模式/);

  // stale hash -> CONFLICT, nothing written (no snapshot, no profile change)
  const raw2 = `${raw}\n<!-- edited outside the store -->\n`;
  await writeProfileFile(store, raw2);
  await assert.rejects(
    () => store.compactProfile({ mode: 'apply', hash: preview.hash }),
    (err) => err instanceof Error && err.message === 'CONFLICT' && err.code === 'CONFLICT'
  );
  assert.equal(await store.readProfileRaw(), raw2);
  await assert.rejects(() => fs.access(store.snapshotsDir));

  // fresh preview + apply succeeds
  const preview2 = await store.compactProfile({ mode: 'preview' });
  assert.equal(preview2.hash, sha256(raw2));
  const applied = await store.compactProfile({ mode: 'apply', hash: preview2.hash });
  assert.equal(applied.ok, true);
  assert.equal(applied.mode, 'apply');
  assert.equal(applied.hash, preview2.hash);
  assert.deepEqual(applied.stats, preview2.stats);
  assert.match(applied.snapshot, /^learner-profile-\d{8}-\d{6}-\d{3}\.md$/);
  assert.equal(await fs.readFile(path.join(store.snapshotsDir, applied.snapshot), 'utf8'), raw2);

  // merged profile
  const after = await store.readProfile();
  assert.deepEqual(after.skills.map((s) => s.domain), ['AI 插件', '视频剪辑']);
  assert.equal(after.skills[0].level, '熟练');
  assert.equal(after.skills[0].notes, '会写一点；做过两个插件');
  assert.equal(after.skills[1].level, '入门');
  assert.deepEqual(after.projects.map((p) => p.name), ['小雅助手', '猫 Meme 工作室']);
  assert.equal(after.projects[0].detail, '更长的说明：用户脚本 + 悬浮清单');
  assert.equal(after.sources.length, 1);
  assert.equal(after.sources[0].date, '2026-12-20');
  assert.equal(after.sources[0].type, 'B站视频');
  assert.equal(after.sources[0].title, '猫 Meme 教程');
  assert.equal(after.sources[0].takeaways, '绿幕、色度抠图、画中画');
  assert.equal(after.mastered.length, 1);
  assert.equal(after.mastered[0].date, '2026-12-19');
  assert.equal(after.mastered[0].domain, '剪辑');
  assert.equal(after.mastered[0].concept, '绿幕');
  assert.equal(after.mastered[0].intuition, '把绿色背景抠成透明，让猫猫贴到别的背景上');
  assert.deepEqual(after.weaknesses, ['异步编程', '线程与协程']);
  assert.deepEqual(after.history, ['2026-12-19｜《B》｜b', '2026-12-18｜《A》｜a']);
  assert.equal(after.updatedAt, todayLocal());
  assert.equal(after.createdAt, '2026-12-01');
  assert.equal(after.defaultDepth, 'L2 原理通俗版');
  assert.equal(after.defaultStepMode, 'step');
  // nothing was over threshold -> no archive file
  await assert.rejects(() => fs.access(store.archivePath));
  // exactly one snapshot for the successful apply
  assert.equal((await store.listSnapshots()).length, 1);
  // a manual apply does not start the 24h auto-compaction window
  assert.equal((await store.readSettings()).profileAutoCompactAt, null);

  // apply without a hash (or with a hash that no longer matches) -> CONFLICT
  await assert.rejects(() => store.compactProfile({ mode: 'apply' }), (err) => err.code === 'CONFLICT');
});

test('compactProfile reason: auto records profileAutoCompactAt, preview and manual do not write settings', async (t) => {
  const { store } = await makeTempStore(t);
  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });

  const manualPreview = await store.compactProfile({ mode: 'preview' });
  const manual = await store.compactProfile({ mode: 'apply', hash: manualPreview.hash, reason: 'manual' });
  assert.ok(manual.snapshot);
  assert.equal((await store.readSettings()).profileAutoCompactAt, null);

  const previewWithAuto = await store.compactProfile({ mode: 'preview', reason: 'auto' });
  assert.equal(previewWithAuto.mode, 'preview');
  assert.equal((await store.readSettings()).profileAutoCompactAt, null);

  const autoPreview = await store.compactProfile({ mode: 'preview' });
  const auto = await store.compactProfile({ mode: 'apply', hash: autoPreview.hash, reason: 'auto' });
  assert.ok(auto.snapshot);
  const settings = await store.readSettings();
  assert.ok(settings.profileAutoCompactAt);
  assert.ok(!Number.isNaN(Date.parse(settings.profileAutoCompactAt)));
  assert.equal(settings.autoCompact, true);
});

test('compactProfile merges duplicates and archives overflow together', async (t) => {
  const { store } = await makeTempStore(t);
  await store.updateSettings({ compactThresholds: { skills: 2 } });
  const profile = emptyProfileFixture({
    skills: [
      { domain: 'AI 插件', level: '了解', notes: 'a' },
      { domain: 'ai 插件', level: '熟练', notes: 'b' },
      { domain: '技能B', level: '了解', notes: '' },
      { domain: '技能C', level: '了解', notes: '' },
    ],
  });
  await writeProfileFile(store, serializeProfileMarkdown(profile));

  const preview = await store.compactProfile({ mode: 'preview' });
  assert.equal(preview.stats.merged.skills, 1);
  assert.equal(preview.stats.archived.skills, 1);
  assert.equal(preview.stats.beforeCounts.skills, 4);
  assert.equal(preview.stats.afterCounts.skills, 2);
  assert.deepEqual(preview.stats.sample.merged, ['AI 插件']);
  assert.deepEqual(preview.stats.sample.archived, ['AI 插件']);

  const applied = await store.compactProfile({ mode: 'apply', hash: preview.hash });
  assert.ok(applied.snapshot);
  const after = await store.readProfile();
  assert.deepEqual(after.skills.map((s) => s.domain), ['技能B', '技能C']);

  const archive = parseProfileMarkdown(await fs.readFile(store.archivePath, 'utf8'));
  assert.deepEqual(archive.skills.map((s) => s.domain), ['AI 插件']);
  assert.equal(archive.skills[0].level, '熟练');
  assert.equal(archive.skills[0].notes, 'a；b');
});

test('compactProfile archives the oldest entries per category, keeps the newest, and accumulates the archive', async (t) => {
  const { store } = await makeTempStore(t);
  await store.updateSettings({
    compactThresholds: { skills: 2, projects: 1, sources: 1, mastered: 1, weaknesses: 1, history: 2 },
  });
  const profile = emptyProfileFixture({
    skills: [
      { domain: '技能1', level: '了解', notes: 'n1' },
      { domain: '技能2', level: '入门', notes: 'n2' },
      { domain: '技能3', level: '熟悉', notes: 'n3' },
      { domain: '技能4', level: '熟练', notes: 'n4' },
    ],
    projects: [
      { name: '项目1', detail: 'd1' },
      { name: '项目2', detail: 'd2' },
    ],
    sources: [
      { date: '2026-12-01', type: 'B站视频', title: '资料1', takeaways: 't1' },
      { date: '2026-12-02', type: '课件', title: '资料2', takeaways: 't2' },
    ],
    mastered: [
      { date: '2026-12-01', domain: '域1', concept: '概念1', intuition: 'i1' },
      { date: '2026-12-02', domain: '域2', concept: '概念2', intuition: 'i2' },
    ],
    weaknesses: ['薄弱1', '薄弱2'],
    history: ['2026-12-01｜《课1》｜c1', '2026-12-02｜《课2》｜c2', '2026-12-03｜《课3》｜c3'],
  });
  await writeProfileFile(store, serializeProfileMarkdown(profile));

  const preview = await store.compactProfile({ mode: 'preview' });
  assert.deepEqual(preview.stats.beforeCounts, { skills: 4, projects: 2, sources: 2, mastered: 2, weaknesses: 2, history: 3, habits: 0 });
  assert.deepEqual(preview.stats.afterCounts, { skills: 2, projects: 1, sources: 1, mastered: 1, weaknesses: 1, history: 2, habits: 0 });
  assert.deepEqual(preview.stats.archived, { skills: 2, projects: 1, sources: 1, mastered: 1, weaknesses: 1, history: 1, habits: 0 });
  assert.deepEqual(preview.stats.merged, { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0, habits: 0 });
  assert.deepEqual(preview.stats.sample.archived, ['技能1', '技能2', '项目1', '资料1', '概念1']);

  const applied = await store.compactProfile({ mode: 'apply', hash: preview.hash });
  assert.ok(applied.snapshot);

  const after = await store.readProfile();
  assert.deepEqual(after.skills.map((s) => s.domain), ['技能3', '技能4']);
  assert.deepEqual(after.projects.map((p) => p.name), ['项目2']);
  assert.deepEqual(after.sources.map((s) => s.title), ['资料2']);
  assert.deepEqual(after.mastered.map((m) => m.concept), ['概念2']);
  assert.deepEqual(after.weaknesses, ['薄弱2']);
  assert.deepEqual(after.history, ['2026-12-02｜《课2》｜c2', '2026-12-03｜《课3》｜c3']);

  // archive.md is valid v1 profile markdown holding exactly the moved entries
  const archive = parseProfileMarkdown(await fs.readFile(store.archivePath, 'utf8'));
  assert.deepEqual(archive.skills.map((s) => s.domain), ['技能1', '技能2']);
  assert.equal(archive.skills[0].notes, 'n1');
  assert.deepEqual(archive.projects.map((p) => p.name), ['项目1']);
  assert.equal(archive.projects[0].detail, 'd1');
  assert.deepEqual(archive.sources.map((s) => s.title), ['资料1']);
  assert.deepEqual(archive.mastered.map((m) => m.concept), ['概念1']);
  assert.deepEqual(archive.weaknesses, ['薄弱1']);
  assert.deepEqual(archive.history, ['2026-12-01｜《课1》｜c1']);

  // second round: archive accumulates and dedupes against what it already holds
  await store.updateProfile({
    addSkill: { domain: '技能5', level: '掌握', notes: 'n5' },
    addWeakness: '薄弱1',
  });
  await store.updateProfile({ addWeakness: '薄弱3' });
  const preview2 = await store.compactProfile({ mode: 'preview' });
  assert.deepEqual(preview2.stats.archived, { skills: 1, projects: 0, sources: 0, mastered: 0, weaknesses: 2, history: 0, habits: 0 });
  assert.equal(preview2.stats.merged.weaknesses, 0);
  await store.compactProfile({ mode: 'apply', hash: preview2.hash });

  const after2 = await store.readProfile();
  assert.deepEqual(after2.skills.map((s) => s.domain), ['技能4', '技能5']);
  assert.deepEqual(after2.weaknesses, ['薄弱3']);
  assert.deepEqual(after2.projects.map((p) => p.name), ['项目2']);
  assert.deepEqual(after2.sources.map((s) => s.title), ['资料2']);

  const archive2 = parseProfileMarkdown(await fs.readFile(store.archivePath, 'utf8'));
  assert.deepEqual(archive2.skills.map((s) => s.domain), ['技能1', '技能2', '技能3']);
  assert.deepEqual(archive2.weaknesses, ['薄弱1', '薄弱2'], 'archive dedupes 薄弱1');
  assert.deepEqual(archive2.projects.map((p) => p.name), ['项目1']);
  assert.deepEqual(archive2.sources.map((s) => s.title), ['资料1']);
  assert.equal((await store.listSnapshots()).length, 2);
});

// ---------------------------------------------------------------------------
// snapshots
// ---------------------------------------------------------------------------

test('snapshots: list, restore with a backup, newest-first order, retention of 10 and name validation', async (t) => {
  const { store } = await makeTempStore(t);
  assert.deepEqual(await store.listSnapshots(), []);

  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });
  const p1 = await store.readProfileRaw();
  const preview = await store.compactProfile({ mode: 'preview' });
  const applied = await store.compactProfile({ mode: 'apply', hash: preview.hash });
  const snap0 = applied.snapshot;
  assert.match(snap0, /^learner-profile-\d{8}-\d{6}-\d{3}\.md$/);

  let list = await store.listSnapshots();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, snap0);
  assert.equal(list[0].bytes, Buffer.byteLength(p1, 'utf8'));
  assert.ok(!Number.isNaN(Date.parse(list[0].createdAt)));

  // change the profile, then restore snap0
  await store.updateProfile({ addSkill: { domain: 'B', level: '掌握', notes: 'x' } });
  const p2 = await store.readProfileRaw();
  assert.notEqual(p2, p1);
  const restored = await store.restoreSnapshot(snap0);
  assert.equal(restored.ok, true);
  assert.equal(restored.restored, snap0);
  assert.match(restored.snapshot, /^learner-profile-\d{8}-\d{6}-\d{3}\.md$/);
  assert.equal(restored.stats.counts.skills, 1);
  assert.equal(await store.readProfileRaw(), p1, 'restore overwrites the profile with the snapshot');

  // the profile before the restore is kept as a backup snapshot
  const backupText = await fs.readFile(path.join(store.snapshotsDir, restored.snapshot), 'utf8');
  assert.equal(backupText, p2);
  list = await store.listSnapshots();
  assert.equal(list.length, 2);
  assert.ok(list.some((s) => s.name === restored.snapshot));
  assert.ok(list[0].name >= list[list.length - 1].name, 'list is newest-first');

  // invalid names / missing snapshots
  await assert.rejects(() => store.restoreSnapshot('../learner-profile.md'), /无效/);
  await assert.rejects(() => store.restoreSnapshot('nope.md'), /快照不存在/);
  await assert.rejects(() => store.restoreSnapshot(''), /无效/);
  await assert.rejects(() => store.restoreSnapshot(null), /无效/);

  // repeated compactions keep only the newest 10 snapshots
  for (let i = 0; i < 12; i += 1) {
    const pv = await store.compactProfile({ mode: 'preview' });
    await store.compactProfile({ mode: 'apply', hash: pv.hash });
  }
  list = await store.listSnapshots();
  assert.equal(list.length, 10);
  assert.ok(list[0].name >= list[list.length - 1].name);
});

// ---------------------------------------------------------------------------
// auto compaction (CONTRACT §2.3)
// ---------------------------------------------------------------------------

test('maybeAutoCompact: thresholds, 24h gate, settings timestamp and buildState integration', async (t) => {
  const { store } = await makeTempStore(t);
  await store.updateSettings({ compactThresholds: { skills: 2 } });
  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });
  await store.updateProfile({ addSkill: { domain: 'B', level: '了解', notes: '' } });
  await store.updateProfile({ addSkill: { domain: 'C', level: '了解', notes: '' } });

  // buildState triggers auto-compaction because skills (3) > threshold (2)
  const state = await store.buildState();
  assert.ok(state.autoCompacted, 'autoCompacted stats expected');
  assert.equal(state.autoCompacted.archived.skills, 1);
  assert.equal(state.autoCompacted.afterCounts.skills, 2);
  assert.deepEqual(state.autoCompacted.sample.archived, ['A']);
  assert.deepEqual(state.profile.skills.map((s) => s.domain), ['B', 'C']);
  assert.equal(state.profileStats.counts.skills, 2);
  assert.equal(state.profileStats.archiveCounts.skills, 1);
  assert.equal(state.profileStats.overThreshold, false);
  assert.equal(state.profileStats.lastCompactAt, state.settings.profileAutoCompactAt);
  assert.ok(!Number.isNaN(Date.parse(state.settings.profileAutoCompactAt)));
  assert.equal(state.snapshots.length, 1);

  // second buildState within 24h -> no auto compaction
  const again = await store.buildState();
  assert.equal(again.autoCompacted, null);

  // push it over the threshold again
  await store.updateProfile({ addSkill: { domain: 'D', level: '了解', notes: '' } });
  await store.updateProfile({ addSkill: { domain: 'E', level: '了解', notes: '' } });
  await store.updateProfile({ addSkill: { domain: 'F', level: '了解', notes: '' } });
  assert.equal((await store.readProfile()).skills.length, 5);

  // last auto-compaction 23h ago -> gated, profile stays over threshold
  const now = Date.now();
  const settingsRaw = JSON.parse(await fs.readFile(store.settingsPath, 'utf8'));
  settingsRaw.profileAutoCompactAt = new Date(now - 23 * 3600 * 1000).toISOString();
  await fs.writeFile(store.settingsPath, JSON.stringify(settingsRaw, null, 2), 'utf8');
  const gated = await store.buildState();
  assert.equal(gated.autoCompacted, null);
  assert.equal(gated.profile.skills.length, 5);
  assert.equal(gated.profileStats.overThreshold, true);
  assert.equal(gated.snapshots.length, 1);

  // 25h ago -> triggers again: archives B, C, D and keeps E, F
  // 等一个时间片，避开 Windows 上同尺寸 settings.json 连续改写时 mtime 相同导致的缓存误判
  await new Promise((r) => setTimeout(r, 40));
  settingsRaw.profileAutoCompactAt = new Date(now - 25 * 3600 * 1000).toISOString();
  await fs.writeFile(store.settingsPath, JSON.stringify(settingsRaw, null, 2), 'utf8');
  const unlocked = await store.buildState();
  assert.ok(unlocked.autoCompacted);
  assert.equal(unlocked.autoCompacted.archived.skills, 3);
  assert.deepEqual(unlocked.profile.skills.map((s) => s.domain), ['E', 'F']);
  assert.equal(unlocked.snapshots.length, 2);
  assert.ok(Date.parse(unlocked.settings.profileAutoCompactAt) > now - 60 * 1000);

  // autoCompact === false -> never triggers, even when over threshold
  await store.updateSettings({ autoCompact: false });
  await store.updateProfile({ addSkill: { domain: 'G', level: '了解', notes: '' } });
  const off = await store.buildState();
  assert.equal(off.autoCompacted, null);
  assert.equal(off.settings.autoCompact, false);
  assert.equal(off.profile.skills.length, 3);

  // profileBytes alone triggers a tidy-up without trimming entries, and is 24h-gated too
  const { store: s2 } = await makeTempStore(t);
  await s2.updateSettings({ compactThresholds: { profileBytes: 200 } });
  await s2.updateProfile({ addSkill: { domain: 'X', level: '熟练', notes: '一'.repeat(80) } });
  const big = await s2.buildState();
  assert.ok(big.autoCompacted, 'byte-size overflow should trigger a compaction');
  assert.equal(big.autoCompacted.archived.skills, 0);
  assert.equal(big.autoCompacted.afterCounts.skills, 1);
  assert.equal(big.profile.skills.length, 1);
  assert.equal(big.profileStats.overThreshold, true, 'bytes still exceed the limit; entries are not trimmed');
  assert.ok(big.settings.profileAutoCompactAt);
  const big2 = await s2.buildState();
  assert.equal(big2.autoCompacted, null);
});

test('maybeAutoCompact can be called directly and returns stats or null', async (t) => {
  const { store } = await makeTempStore(t);
  assert.equal(await store.maybeAutoCompact(), null, 'empty profile is never over threshold');
  await store.updateSettings({ compactThresholds: { skills: 1 } });
  await store.updateProfile({ addSkill: { domain: 'A', level: '了解', notes: '' } });
  await store.updateProfile({ addSkill: { domain: 'B', level: '了解', notes: '' } });
  const stats = await store.maybeAutoCompact();
  assert.ok(stats);
  assert.equal(stats.archived.skills, 1);
  assert.deepEqual(stats.afterCounts.skills, 1);
  assert.equal(await store.maybeAutoCompact(), null, '24h timestamp now blocks a second auto run');
  assert.deepEqual((await store.readProfile()).skills.map((s) => s.domain), ['B']);
});

test('mixed concurrent profile / lesson / export / compact operations neither deadlock nor lose data', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.updateSettings({ exportDir: path.join(dirs.root, 'exports-mix') });
  await store.saveLesson({ lessonId: 'mix-1', title: '混合一', sections: [{ id: 's1', title: 'S', content: 'c' }] });
  await store.saveLesson({ lessonId: 'mix-2', title: '混合二', sections: [{ id: 's1', title: 'S', content: 'c' }] });
  await store.updateProfile({ addSkill: { domain: 'S0', level: '了解', notes: '' } });
  const tasks = [];
  for (let i = 0; i < 4; i += 1) {
    tasks.push(store.updateProfile({ addSkill: { domain: `S${i + 1}`, level: '入门', notes: '' } }));
    tasks.push(store.exportNote(i % 2 === 0 ? 'mix-1' : 'mix-2'));
    tasks.push(store.addQuickNote({ lessonId: 'mix-1', sectionId: 's1', sectionTitle: 'S', quote: `q${i}`, answer: 'a' }));
    tasks.push(store.upsertTermNotes('mix-2', [{ term: `术语${i}`, answer: '解释', sectionId: 's1' }]));
    tasks.push(store.compactProfile({ mode: 'preview' }));
  }
  const results = await Promise.all(tasks);
  assert.equal(results.length, 20);

  const profile = await store.readProfile();
  assert.equal(profile.skills.length, 5, 'all concurrent profile updates landed');
  assert.equal(profile.history.length, 2, 'one deduped history line per exported lesson');
  assert.equal((await store.readLesson('mix-1')).quickNotes.length, 4);
  assert.equal((await store.readLesson('mix-2')).termNotes.length, 4);

  const index = await store.readIndex();
  assert.equal(index.length, 2);
  assert.equal(index.find((i) => i.lessonId === 'mix-1').quickNoteCount, 4);
  assert.equal(index.find((i) => i.lessonId === 'mix-2').termNoteCount, 4);
});

// ---------------------------------------------------------------------------
// profile drafts
// ---------------------------------------------------------------------------

test('profile drafts: save/read/apply/discard, untouched categories stay, snapshot is taken', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.updateProfile({
    addSkill: { domain: '旧技能', level: '了解', notes: '旧说明' },
    addProject: { name: '旧项目', detail: '旧细节' },
    addSource: { type: 'B站视频', title: '旧资料', takeaways: '旧要点' },
    addMastered: { domain: '旧领域', concept: '旧概念', intuition: '旧直觉' },
    addWeakness: '旧薄弱点',
  });

  assert.equal(await store.readProfileDraft(), null);
  assert.equal((await store.buildState()).profileDraft, null);

  const saved = await store.saveProfileDraft({
    summary: '  合并同类项  ',
    skills: [
      { domain: '  新技能  ', level: ' 熟练 ', notes: ' 说明 ' },
      { domain: '另一个技能' },
      { domain: '   ', level: '了解' },
      'bad-entry',
    ],
    mastered: [{ concept: '新概念', domain: '新领域' }],
    weaknesses: ['  新薄弱点  ', '', '   '],
    history: ['should be ignored'],
  });
  assert.match(saved.id, /^draft-/);
  assert.ok(!Number.isNaN(Date.parse(saved.createdAt)));
  assert.equal(saved.summary, '合并同类项');
  assert.deepEqual(Object.keys(saved).sort(), ['createdAt', 'id', 'mastered', 'skills', 'summary', 'weaknesses'].sort());
  assert.deepEqual(saved.skills, [
    { domain: '新技能', level: '熟练', notes: '说明' },
    { domain: '另一个技能', level: '', notes: '' },
  ]);
  assert.deepEqual(saved.mastered, [{ date: '', domain: '新领域', concept: '新概念', intuition: '' }]);
  assert.deepEqual(saved.weaknesses, ['新薄弱点']);

  const onDisk = JSON.parse(await fs.readFile(store.draftPath, 'utf8'));
  assert.equal(onDisk.id, saved.id);
  assert.equal(onDisk.summary, '合并同类项');
  assert.equal('projects' in onDisk, false);
  assert.equal('history' in onDisk, false);
  assert.equal('sources' in onDisk, false);

  const stateWithDraft = await store.buildState();
  assert.equal(stateWithDraft.profileDraft.id, saved.id);
  assert.equal(stateWithDraft.profileDraft.summary, '合并同类项');

  // apply: snapshot first, replace only the categories present in the draft, delete the draft
  const applied = await store.applyProfileDraft();
  assert.equal(applied.ok, true);
  assert.equal(applied.profilePath, dirs.profilePath);
  assert.equal(applied.profile.skills.length, 2);
  assert.equal(applied.profile.skills[0].domain, '新技能');
  assert.equal(applied.profile.skills[0].level, '熟练');
  assert.equal(applied.profile.skills[1].domain, '另一个技能');
  assert.equal(applied.profile.skills[1].level, '了解');
  assert.equal(applied.profile.projects.length, 1);
  assert.equal(applied.profile.projects[0].name, '旧项目');
  assert.equal(applied.profile.sources.length, 1);
  assert.equal(applied.profile.sources[0].title, '旧资料');
  assert.equal(applied.profile.mastered.length, 1);
  assert.equal(applied.profile.mastered[0].concept, '新概念');
  assert.deepEqual(applied.profile.weaknesses, ['新薄弱点']);
  assert.equal(applied.profile.defaultDepth, 'L2 原理通俗版');
  assert.equal(applied.profile.updatedAt, todayLocal());
  assert.equal(applied.stats.counts.skills, 2);
  assert.equal(applied.stats.counts.projects, 1);
  assert.equal(applied.stats.counts.sources, 1);
  assert.equal(applied.stats.counts.mastered, 1);
  assert.equal(applied.stats.counts.weaknesses, 1);

  assert.equal(await store.readProfileDraft(), null);
  await assert.rejects(() => fs.access(store.draftPath));
  assert.equal((await store.listSnapshots()).length, 1, 'apply takes a pre-apply snapshot');
  const snapName = (await store.listSnapshots())[0].name;
  const snapText = await fs.readFile(path.join(store.snapshotsDir, snapName), 'utf8');
  assert.ok(snapText.includes('旧技能'));
  assert.ok(snapText.includes('旧项目'));

  const reread = await store.readProfile();
  assert.deepEqual(reread.skills.map((s) => s.domain), ['新技能', '另一个技能']);
  assert.equal(reread.projects.length, 1);

  await assert.rejects(() => store.applyProfileDraft(), /草稿/);

  // an empty array is a category "present in the draft" -> clears that category only
  await store.saveProfileDraft({ skills: [] });
  const cleared = await store.applyProfileDraft();
  assert.equal(cleared.profile.skills.length, 0);
  assert.equal(cleared.profile.projects.length, 1);
  assert.equal(cleared.profile.mastered.length, 1);
  assert.equal((await store.listSnapshots()).length, 2);

  // discard leaves the profile untouched
  await store.saveProfileDraft({ summary: '待放弃', weaknesses: ['草稿薄弱点'] });
  assert.equal((await store.readProfileDraft()).summary, '待放弃');
  const discarded = await store.discardProfileDraft();
  assert.equal(discarded.ok, true);
  assert.equal(discarded.discarded, true);
  assert.equal(await store.readProfileDraft(), null);
  const afterDiscard = await store.buildState();
  assert.equal(afterDiscard.profileDraft, null);
  assert.deepEqual(afterDiscard.profile.weaknesses, ['新薄弱点']);
  assert.equal((await store.discardProfileDraft()).discarded, false);
});

// ---------------------------------------------------------------------------
// updateProfile replace*
// ---------------------------------------------------------------------------

test('updateProfile replace* replaces whole categories and snapshots before writing', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.updateProfile({
    addSkill: { domain: '旧技能A', level: '了解', notes: 'a' },
    addProject: { name: '旧项目A', detail: 'a' },
    addSource: { type: 'B站视频', title: '旧资料A', takeaways: 'a' },
    addMastered: { domain: '旧领域', concept: '旧概念A', intuition: 'a' },
    addWeakness: '旧薄弱点A',
  });
  assert.equal((await store.listSnapshots()).length, 0);

  // a call without replace* does not snapshot
  await store.updateProfile({ addSkill: { domain: '普通新增', level: '入门', notes: '' } });
  assert.equal((await store.listSnapshots()).length, 0);
  const beforeReplaceRaw = await store.readProfileRaw();

  const res = await store.updateProfile({
    replaceSkills: [
      { domain: '新技能1', level: '精通', notes: 'n1' },
      { domain: '新技能2' },
      { domain: '' },
    ],
    replaceProjects: [{ name: '新项目1', detail: 'd1' }],
    replaceSources: [{ title: '新资料1', type: '课件', takeaways: 't1' }],
    replaceMastered: [{ concept: '新概念1', domain: '新领域1', intuition: 'i1' }],
    replaceWeaknesses: ['不应生效'],
  });
  assert.equal(res.ok, true);
  assert.equal(res.profilePath, dirs.profilePath);
  assert.equal(typeof res.snapshot, 'string');
  assert.match(res.snapshot, /^learner-profile-/);
  assert.equal(await fs.readFile(path.join(store.snapshotsDir, res.snapshot), 'utf8'), beforeReplaceRaw);

  assert.deepEqual(res.profile.skills.map((s) => s.domain), ['新技能1', '新技能2']);
  assert.equal(res.profile.skills[0].level, '精通');
  assert.equal(res.profile.skills[0].notes, 'n1');
  assert.equal(res.profile.skills[1].level, '了解');
  assert.equal(res.profile.skills[1].notes, '');
  assert.deepEqual(res.profile.projects, [{ name: '新项目1', detail: 'd1' }]);
  assert.equal(res.profile.sources.length, 1);
  assert.equal(res.profile.sources[0].title, '新资料1');
  assert.equal(res.profile.sources[0].type, '课件');
  assert.equal(res.profile.sources[0].takeaways, 't1');
  assert.equal(res.profile.sources[0].date, todayLocal());
  assert.equal(res.profile.mastered.length, 1);
  assert.equal(res.profile.mastered[0].concept, '新概念1');
  assert.equal(res.profile.mastered[0].domain, '新领域1');
  assert.equal(res.profile.mastered[0].date, todayLocal());
  assert.deepEqual(res.profile.weaknesses, ['旧薄弱点A'], 'replaceWeaknesses is not part of the contract');

  // persisted profile re-reads the same way
  const reread = await store.readProfile();
  assert.deepEqual(reread.skills.map((s) => s.domain), ['新技能1', '新技能2']);
  assert.equal(reread.projects.length, 1);
  assert.equal(reread.mastered.length, 1);
  assert.equal(reread.sources.length, 1);

  // replace + incremental ops in one call: replace first, then add/remove
  const res2 = await store.updateProfile({
    replaceSkills: [{ domain: '基线', level: '了解' }],
    addSkill: { domain: '增量', level: '熟悉' },
    removeSkillDomain: '基线',
  });
  assert.deepEqual(res2.profile.skills.map((s) => s.domain), ['增量']);
  assert.equal(res2.profile.skills[0].level, '熟悉');
  assert.equal((await store.listSnapshots()).length, 2);

  // an invalid (non-array) replace field still counts as "present": snapshot taken, content unchanged
  const res3 = await store.updateProfile({ replaceSkills: 'oops' });
  assert.deepEqual(res3.profile.skills.map((s) => s.domain), ['增量']);
  assert.equal(typeof res3.snapshot, 'string');
  assert.equal((await store.listSnapshots()).length, 3);
});

// ---------------------------------------------------------------------------
// buildState (CONTRACT §2.4)
// ---------------------------------------------------------------------------

test('buildState returns the contract shape, profileStats, archiveCounts and currentLesson selection', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const empty = await store.buildState();
  assert.deepEqual(
    Object.keys(empty).sort(),
    ['autoCompacted', 'currentLesson', 'frameworks', 'lessonsIndex', 'profile', 'profileDraft', 'profilePath', 'profileStats', 'settings', 'snapshots', 'usageStats'].sort()
  );
  assert.equal(empty.currentLesson, null);
  assert.deepEqual(empty.lessonsIndex, []);
  assert.equal(empty.profilePath, dirs.profilePath);
  assert.equal(empty.autoCompacted, null);
  assert.equal(empty.profileDraft, null);
  assert.deepEqual(empty.snapshots, []);
  assert.equal(empty.settings.autoCompact, true);
  assert.deepEqual(empty.profileStats.counts, { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0, habits: 0 });
  assert.equal(empty.profileStats.bytes, 0);
  assert.deepEqual(empty.profileStats.archiveCounts, { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, history: 0, habits: 0 });
  assert.equal(empty.profileStats.lastCompactAt, null);
  assert.equal(empty.profileStats.overThreshold, false);
  assert.equal(empty.profile.weaknesses.length, 0);

  await store.saveLesson({ lessonId: 'bs-1', title: '状态课', sections: [{ id: 's1', title: 'S1', content: 'c1' }] });
  await store.updateProfile({
    addSkill: { domain: 'A', level: '了解', notes: '' },
    addProject: { name: 'P', detail: '' },
    addWeakness: 'W',
  });
  await store.updateSettings({ autoCompact: false, compactThresholds: { skills: 1, weaknesses: 1, projects: 5 } });
  // grow over the skills threshold without calling buildState
  await store.updateProfile({ addSkill: { domain: 'B', level: '了解', notes: '' } });

  const state = await store.buildState();
  assert.equal(state.currentLesson.lessonId, 'bs-1');
  assert.equal(state.autoCompacted, null);
  assert.equal(state.profile.skills.length, 2);
  assert.equal(state.profileStats.counts.skills, 2);
  assert.equal(state.profileStats.overThreshold, true);
  assert.equal(state.profileStats.bytes > 0, true);
  assert.equal(state.profileStats.lastCompactAt, null);

  // preferredLessonId wins over the newest index row
  await store.saveLesson({ lessonId: 'bs-2', title: '第二课', sections: [] });
  const preferred = await store.buildState('bs-1');
  assert.equal(preferred.currentLesson.lessonId, 'bs-1');
  assert.equal(preferred.lessonsIndex.length, 2);
  assert.equal(preferred.lessonsIndex[0].lessonId, 'bs-2');

  // after a manual compaction: archiveCounts + lastCompactAt are reflected
  const preview = await store.compactProfile({ mode: 'preview' });
  await store.compactProfile({ mode: 'apply', hash: preview.hash });
  const settingsRaw = JSON.parse(await fs.readFile(store.settingsPath, 'utf8'));
  settingsRaw.profileAutoCompactAt = '2026-12-20T10:00:00.000Z';
  await fs.writeFile(store.settingsPath, JSON.stringify(settingsRaw, null, 2), 'utf8');
  const after = await store.buildState();
  assert.equal(after.profileStats.lastCompactAt, '2026-12-20T10:00:00.000Z');
  assert.equal(after.profileStats.counts.skills, 1);
  assert.equal(after.profileStats.archiveCounts.skills, 1);
  assert.equal(after.profileStats.overThreshold, false);
  assert.equal(after.snapshots.length, 1);
  assert.deepEqual(after.profile.skills.map((s) => s.domain), ['B']);
});
