// v1.2 CONTRACT §1.1 — lesson content versions (.history), archive on overwrite,
// pruning, restore round-trip and index/lock consistency.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import { createStore, contentSignature } from '../lib/store.js';
import { makeTempStore } from './store-helpers.mjs';

function lessonArgs(overrides = {}) {
  return {
    lessonId: 'hist-1',
    title: '第一版',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '第一版正文' }],
    ...overrides,
  };
}

test('contentSignature is stable JSON over content fields only', () => {
  const base = {
    title: '标题',
    projectType: '项目',
    depth: 'L2',
    pitch: { painPoint: 'p', whatItDoes: 'w', highlights: [{ icon: '✨', title: 't', desc: 'd' }] },
    overview: { oneLiner: 'o', visualSteps: [{ id: 'v', nodeLabel: 'n', caption: 'c' }] },
    sections: [{ id: 's1', title: 'S', content: 'C', keyPoints: ['a', 'b'] }],
    principlesTable: [{ principle: 'p', application: 'a' }],
    decisions: [{ title: 'd', chosen: 'c', alternative: 'a', tradeOff: 't' }],
    glossary: [{ term: 't', intuition: 'i', whyNeeded: 'w', whereUsed: 'u' }],
    parentLessonId: 'parent-1',
    branchAnchorQuote: 'q',
    branchAnchorSection: 's1',
    circledPromptSummary: 'scope',
    highlights: [{ id: 'h1', quote: 'q' }],
    quickNotes: [{ id: 'q1', quote: 'q', answer: 'a' }],
    termNotes: [{ id: 't1', term: 'x' }],
    restateFeedbacks: { s1: [{ verdict: 'partial' }] },
    updatedAt: '2026-01-01T00:00:00.000Z',
    createdAt: '2025-01-01T00:00:00.000Z',
    schemaVersion: 2,
  };
  const reordered = {
    ...base,
    sections: [{ keyPoints: ['a', 'b'], content: 'C', title: 'S', id: 's1' }],
    pitch: { highlights: [{ desc: 'd', title: 't', icon: '✨' }], whatItDoes: 'w', painPoint: 'p' },
    decisions: [{ tradeOff: 't', alternative: 'a', chosen: 'c', title: 'd' }],
  };
  assert.match(contentSignature(base), /^[0-9a-f]{64}$/);
  assert.equal(contentSignature(base), contentSignature(reordered), 'key order does not matter');
  assert.equal(
    contentSignature(base),
    contentSignature({
      ...base,
      highlights: [],
      quickNotes: [],
      termNotes: [],
      restateFeedbacks: {},
      updatedAt: '2030-12-31T00:00:00.000Z',
      createdAt: '2020-01-01T00:00:00.000Z',
      schemaVersion: 1,
    }),
    'notes / highlights / termNotes / timestamps are excluded'
  );
  assert.notEqual(contentSignature(base), contentSignature({ ...base, title: '别的标题' }));
  assert.notEqual(contentSignature(base), contentSignature({ ...base, depth: 'L4' }));
  assert.notEqual(contentSignature(base), contentSignature({ ...base, sections: [{ id: 's1', title: 'S', content: 'C2', keyPoints: ['a', 'b'] }] }));
  assert.notEqual(contentSignature(base), contentSignature({ ...base, sections: [{ id: 's1', title: 'S', content: 'C', keyPoints: ['b', 'a'] }] }));
  assert.notEqual(contentSignature(base), contentSignature({ ...base, glossary: [{ term: 't', intuition: 'i2', whyNeeded: 'w', whereUsed: 'u' }] }));
  assert.notEqual(contentSignature(base), contentSignature({ ...base, parentLessonId: null }));
  assert.notEqual(contentSignature(base), contentSignature({ ...base, branchAnchorQuote: 'other' }));
  assert.notEqual(contentSignature(base), contentSignature({ ...base, circledPromptSummary: 'other' }));
  // stable for null / missing
  assert.equal(contentSignature({ title: 'x' }), contentSignature({ title: 'x', depth: undefined }));
  assert.equal(typeof contentSignature(null), 'string');
});

test('saveLesson archives only content changes; notes/highlights and other note-only writes never archive', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  assert.deepEqual(await store.listLessonVersions('hist-1'), [], 'missing history dir → []');
  assert.deepEqual(await store.listLessonVersions(''), []);

  await store.saveLesson(lessonArgs());
  assert.deepEqual(await store.listLessonVersions('hist-1'), [], 'first save creates no version');
  // same content with keys in a different order is not a content change
  await store.saveLesson(lessonArgs({ sections: [{ content: '第一版正文', title: '块一', id: 's1' }] }));
  assert.deepEqual(await store.listLessonVersions('hist-1'), [], 'reordered keys are the same content');

  // note-only paths must not archive
  await store.addQuickNote({ lessonId: 'hist-1', sectionId: 's1', sectionTitle: '块一', quote: '引用', answer: '秒懂' });
  await store.saveHighlights({
    lessonId: 'hist-1',
    highlights: [{ id: 'h1', sectionId: 's1', sectionTitle: '块一', quote: 'q', note: '', createdAt: '2026-12-20T00:00:00.000Z' }],
  });
  await store.upsertTermNotes('hist-1', [{ term: '术语', answer: '解释', sectionId: 's1' }]);
  await store.recordRestateFeedback({ lessonId: 'hist-1', sectionId: 's1', sectionTitle: '块一', userRestatement: '复述', verdict: 'partial' });
  assert.deepEqual(await store.listLessonVersions('hist-1'), []);

  // updateSection changes content but deliberately does not archive
  await store.updateSection('hist-1', { id: 's1', title: '块一', content: '第一版正文', summary: '摘要' });
  assert.deepEqual(await store.listLessonVersions('hist-1'), []);

  // saving the exact same content again does not archive either
  await store.saveLesson(lessonArgs({ sections: [{ id: 's1', title: '块一', content: '第一版正文', summary: '摘要' }] }));
  assert.deepEqual(await store.listLessonVersions('hist-1'), []);

  // a real content change archives the previous snapshot (notes included) before writing
  await store.saveLesson(
    lessonArgs({ title: '第二版', sections: [{ id: 's1', title: '块一', content: '第二版正文' }, { id: 's2', title: '块二', content: '新增' }] })
  );
  const versions = await store.listLessonVersions('hist-1');
  assert.equal(versions.length, 1);
  const v = versions[0];
  assert.match(v.versionId, /^\d{8}-\d{6}-\d{3}$/);
  assert.ok(!Number.isNaN(Date.parse(v.savedAt)));
  assert.equal(v.depth, 'L2');
  assert.equal(v.title, '第一版');
  assert.equal(v.sectionCount, 1);
  const archivePath = path.join(dirs.dataDir, 'lessons', '.history', 'hist-1', `${v.versionId}.json`);
  const rawText = await fs.readFile(archivePath, 'utf8');
  const snapshot = JSON.parse(rawText);
  assert.equal(snapshot.title, '第一版');
  assert.equal(snapshot.sections[0].content, '第一版正文');
  assert.equal(snapshot.sections[0].summary, '摘要');
  assert.equal(snapshot.quickNotes.length, 1, 'archive keeps notes');
  assert.equal(snapshot.quickNotes[0].quote, '引用');
  assert.equal(snapshot.highlights[0].id, 'h1');
  assert.equal(snapshot.termNotes.length, 1);
  assert.equal(snapshot.restateFeedbacks.s1.length, 1);
  assert.equal(snapshot.lessonId, 'hist-1');
  assert.equal(snapshot.schemaVersion, 2);
  assert.equal(v.bytes, (await fs.stat(archivePath)).size);

  // current lesson is the new content; history itself never lands in index.json
  const current = await store.readLesson('hist-1');
  assert.equal(current.title, '第二版');
  assert.equal(current.sections.length, 2);
  const indexRaw = await fs.readFile(path.join(dirs.dataDir, 'index.json'), 'utf8');
  assert.ok(!indexRaw.includes('.history'));
  assert.equal(JSON.parse(indexRaw).length, 1);

  // junk files inside the history dir are ignored
  const historyDir = path.join(dirs.dataDir, 'lessons', '.history', 'hist-1');
  await fs.writeFile(path.join(historyDir, 'notes.txt'), 'junk', 'utf8');
  await fs.writeFile(path.join(historyDir, '20200101-000000-000.json'), '{broken', 'utf8');
  assert.equal((await store.listLessonVersions('hist-1')).length, 1);
});

test('history keeps only the newest 20 versions', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  for (let i = 1; i <= 25; i += 1) {
    await store.saveLesson(lessonArgs({ title: `v${i}`, sections: [{ id: 's1', title: '块一', content: `c${i}` }] }));
  }
  const versions = await store.listLessonVersions('hist-1');
  assert.equal(versions.length, 20);
  // 24 archives were produced (v1..v24); the newest 20 are v5..v24
  assert.deepEqual(
    versions.map((v) => v.title),
    Array.from({ length: 20 }, (_, i) => `v${24 - i}`)
  );
  const ids = versions.map((v) => v.versionId);
  assert.deepEqual(ids, [...ids].sort().reverse(), 'listed in descending versionId order');
  assert.equal(new Set(ids).size, 20, 'version ids are unique even when saves land in the same millisecond');
  const dir = path.join(dirs.dataDir, 'lessons', '.history', 'hist-1');
  const files = (await fs.readdir(dir)).filter((n) => n.endsWith('.json'));
  assert.equal(files.length, 20);
  assert.deepEqual(files.sort(), ids.map((id) => `${id}.json`).sort());
  assert.equal((await store.readLesson('hist-1')).title, 'v25');
});

test('restoreLessonVersion round-trips content + notes, archives current, keeps index in sync', async (t) => {
  const { store } = await makeTempStore(t);
  const first = await store.saveLesson(lessonArgs({ lessonId: 'r1', title: 'A 版', sections: [{ id: 's1', title: '块一', content: 'A 正文' }] }));
  await store.saveLesson(lessonArgs({ lessonId: 'r1', title: 'B 版', depth: 'L3', sections: [{ id: 's1', title: '块一', content: 'B 正文' }, { id: 's2', title: '块二', content: 'B 第二块' }] }));
  await store.addQuickNote({ lessonId: 'r1', sectionId: 's1', sectionTitle: '块一', quote: 'B 引用', answer: 'B 秒懂' });
  await store.saveLesson(lessonArgs({ lessonId: 'r1', title: 'C 版', depth: 'L4', sections: [{ id: 's1', title: '块一', content: 'C 正文' }] }));

  let versions = await store.listLessonVersions('r1');
  assert.equal(versions.length, 2, 'B save archived A, C save archived B');
  const aVersion = versions.find((v) => v.title === 'A 版');
  const bVersion = versions.find((v) => v.title === 'B 版');
  assert.ok(aVersion && bVersion);
  assert.ok(aVersion.versionId < bVersion.versionId);
  assert.equal(bVersion.sectionCount, 2);

  // restore A: C (current, with the B note) is archived first; A has no notes
  const restoredA = await store.restoreLessonVersion('r1', aVersion.versionId);
  assert.equal(restoredA.ok, true);
  assert.equal(restoredA.lesson.lessonId, 'r1');
  assert.equal(restoredA.lesson.title, 'A 版');
  assert.equal(restoredA.lesson.depth, 'L2');
  assert.equal(restoredA.lesson.sections[0].content, 'A 正文');
  assert.equal(restoredA.lesson.quickNotes.length, 0, 'archive snapshot replaces the whole lesson');
  assert.equal(restoredA.lesson.createdAt, first.lesson.createdAt, 'createdAt of the original is kept');
  assert.equal(restoredA.lesson.schemaVersion, 2);
  assert.ok(Date.parse(restoredA.lesson.updatedAt) >= Date.parse(first.lesson.updatedAt));
  assert.match(restoredA.archivedCurrentAs, /^\d{8}-\d{6}-\d{3}$/);
  assert.equal(restoredA.versions.length, 3);
  assert.equal(restoredA.versions[0].title, 'C 版');
  assert.equal(restoredA.versions[0].versionId, restoredA.archivedCurrentAs);
  assert.equal(restoredA.versions.find((v) => v.versionId === aVersion.versionId).title, 'A 版');

  // index / state agree with the restored lesson
  let index = await store.readIndex();
  assert.equal(index.length, 1);
  assert.equal(index[0].lessonId, 'r1');
  assert.equal(index[0].title, 'A 版');
  assert.equal(index[0].depth, 'L2');
  assert.equal(index[0].quickNoteCount, 0);
  assert.equal(index[0].updatedAt, restoredA.lesson.updatedAt);
  const state = await store.buildState('r1');
  assert.equal(state.currentLesson.title, 'A 版');
  assert.equal(state.currentLesson.quickNotes.length, 0);

  // restoring A again: current signature equals selected → nothing archived
  const again = await store.restoreLessonVersion('r1', aVersion.versionId);
  assert.equal(again.archivedCurrentAs, null);
  assert.equal(again.versions.length, 3);
  assert.equal(again.lesson.title, 'A 版');

  // restore C: current A is archived; C carries the note taken during B
  const cVersion = again.versions.find((v) => v.title === 'C 版');
  const restoredC = await store.restoreLessonVersion('r1', cVersion.versionId);
  assert.equal(restoredC.lesson.title, 'C 版');
  assert.equal(restoredC.lesson.depth, 'L4');
  assert.equal(restoredC.lesson.quickNotes.length, 1);
  assert.equal(restoredC.lesson.quickNotes[0].quote, 'B 引用');
  assert.ok(restoredC.archivedCurrentAs);
  assert.equal(restoredC.versions.length, 4);
  assert.equal(restoredC.versions[0].title, 'A 版');
  assert.equal(restoredC.versions[0].versionId, restoredC.archivedCurrentAs);
  index = await store.readIndex();
  assert.equal(index.length, 1);
  assert.equal(index[0].title, 'C 版');
  assert.equal(index[0].quickNoteCount, 1);
  assert.equal((await store.readLesson('r1')).title, 'C 版');

  // invalid / missing versions throw and never touch the lesson
  await assert.rejects(() => store.restoreLessonVersion('r1', 'nope'), /无效的版本号/);
  await assert.rejects(() => store.restoreLessonVersion('r1', '2026-12-21-043253-933'), /无效的版本号/);
  await assert.rejects(() => store.restoreLessonVersion('r1', '../secret'), /无效的版本号/);
  await assert.rejects(() => store.restoreLessonVersion('r1', '20200101-000000-000'), /版本不存在/);
  await assert.rejects(() => store.restoreLessonVersion('', aVersion.versionId), /缺少 lessonId/);
  assert.equal((await store.readLesson('r1')).title, 'C 版');
  assert.equal((await store.readIndex()).length, 1);
});

test('concurrent restores are serialized and keep index consistent', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson(lessonArgs({ lessonId: 'conc', title: 'V1', sections: [{ id: 's1', title: '块', content: 'v1' }] }));
  await store.saveLesson(lessonArgs({ lessonId: 'conc', title: 'V2', sections: [{ id: 's1', title: '块', content: 'v2' }] }));
  const v1 = (await store.listLessonVersions('conc'))[0];
  assert.equal(v1.title, 'V1');

  const results = await Promise.all([
    store.restoreLessonVersion('conc', v1.versionId),
    store.restoreLessonVersion('conc', v1.versionId),
    store.restoreLessonVersion('conc', v1.versionId),
  ]);
  assert.equal(results.every((r) => r.ok), true);
  assert.equal(results.filter((r) => r.archivedCurrentAs).length, 1, 'only the first restore archives the V2 current');
  const versions = await store.listLessonVersions('conc');
  assert.equal(versions.length, 2, 'no duplicate archive when current signature already matches');
  assert.deepEqual(
    versions.map((v) => v.title),
    ['V2', 'V1']
  );
  const lesson = await store.readLesson('conc');
  assert.equal(lesson.title, 'V1');
  assert.equal(lesson.sections[0].content, 'v1');
  const index = await store.readIndex();
  assert.equal(index.length, 1);
  assert.equal(index[0].lessonId, 'conc');
  assert.equal(index[0].title, 'V1');
  assert.equal(index[0].updatedAt, lesson.updatedAt);
});

test('soft delete neither removes nor lists history; restoring from history re-adds the index row', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson(lessonArgs({ lessonId: 'del-1', title: '旧版', sections: [{ id: 's1', title: '块', content: '旧正文' }] }));
  await store.saveLesson(lessonArgs({ lessonId: 'del-1', title: '新版', sections: [{ id: 's1', title: '块', content: '新正文' }] }));
  const versions = await store.listLessonVersions('del-1');
  assert.equal(versions.length, 1);
  assert.equal(versions[0].title, '旧版');

  await store.deleteLesson('del-1');
  assert.equal((await store.readIndex()).length, 0);
  assert.equal(await store.readLesson('del-1'), null);
  const historyDir = path.join(dirs.dataDir, 'lessons', '.history', 'del-1');
  assert.deepEqual(await fs.readdir(historyDir), [`${versions[0].versionId}.json`]);
  assert.equal((await store.listLessonVersions('del-1')).length, 1, 'history survives soft delete');

  // restore the archived version even though the lesson is currently deleted
  const restored = await store.restoreLessonVersion('del-1', versions[0].versionId);
  assert.equal(restored.ok, true);
  assert.equal(restored.archivedCurrentAs, null);
  assert.equal(restored.lesson.title, '旧版');
  assert.equal(restored.lesson.sections[0].content, '旧正文');
  const index = await store.readIndex();
  assert.equal(index.length, 1);
  assert.equal(index[0].lessonId, 'del-1');
  assert.equal(index[0].title, '旧版');
  assert.equal((await store.readLesson('del-1')).title, '旧版');
  // the trash item still exists; history was untouched by the delete
  assert.equal((await fs.readdir(path.join(dirs.dataDir, 'lessons', '.trash'))).length, 1);
});

test('old v1 lessons without new fields read, archive and restore with current-schema defaults', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const lessonsDir = path.join(dirs.dataDir, 'lessons');
  await fs.mkdir(lessonsDir, { recursive: true });
  const oldLesson = {
    lessonId: 'legacy-1',
    title: '旧课',
    projectType: '旧项目',
    depth: 'L3',
    pitch: null,
    overview: null,
    sections: [{ id: 's1', title: '旧块', content: '旧正文' }],
    principlesTable: [],
    decisions: [],
    glossary: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
  };
  await fs.writeFile(path.join(lessonsDir, 'legacy-1.json'), JSON.stringify(oldLesson, null, 2), 'utf8');
  await fs.writeFile(
    path.join(dirs.dataDir, 'index.json'),
    JSON.stringify([{ lessonId: 'legacy-1', title: '旧课', updatedAt: oldLesson.updatedAt, depth: 'L3' }], null, 2),
    'utf8'
  );

  const read = await store.readLesson('legacy-1');
  assert.deepEqual(read.highlights, []);
  assert.deepEqual(read.quickNotes, []);
  assert.deepEqual(read.termNotes, []);
  assert.deepEqual(read.restateFeedbacks, {});
  assert.equal(read.schemaVersion, 2);

  const saved = await store.saveLesson({ lessonId: 'legacy-1', title: '新版', sections: [{ id: 's1', title: '新块', content: '新正文' }] });
  assert.equal(saved.lesson.title, '新版');
  const versions = await store.listLessonVersions('legacy-1');
  assert.equal(versions.length, 1);
  assert.equal(versions[0].title, '旧课');
  assert.equal(versions[0].depth, 'L3');

  const restored = await store.restoreLessonVersion('legacy-1', versions[0].versionId);
  assert.equal(restored.lesson.title, '旧课');
  assert.equal(restored.lesson.createdAt, '2026-01-01T00:00:00.000Z');
  assert.equal(restored.lesson.schemaVersion, 2);
  assert.deepEqual(restored.lesson.highlights, []);
  assert.deepEqual(restored.lesson.quickNotes, []);
  assert.deepEqual(restored.lesson.restateFeedbacks, {});
  assert.equal(restored.lesson.parentLessonId, null);
  assert.equal(restored.lesson.branchAnchorQuote, '');
  assert.ok(restored.archivedCurrentAs);
  const index = await store.readIndex();
  assert.equal(index.length, 1);
  assert.equal(index[0].title, '旧课');
  assert.equal(index[0].updatedAt, restored.lesson.updatedAt);

  // creating a store over dirs that only have the old files still works
  const store2 = createStore({ dataDir: dirs.dataDir, profilePath: dirs.profilePath, notesDir: dirs.notesDir });
  assert.equal((await store2.readLesson('legacy-1')).title, '旧课');
  // restore archived the previous "新版" current, so the original snapshot + that archive remain
  const afterRestore = await store2.listLessonVersions('legacy-1');
  assert.equal(afterRestore.length, 2);
  assert.deepEqual(
    afterRestore.map((v) => v.title),
    ['新版', '旧课']
  );
});
