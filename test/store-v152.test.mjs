// v1.5.2 CONTRACT §A — listFileLinkUris(): the allow-list data source for
// /file/read. It scans every lesson in the index for section fileLinks and
// workbench object files, de-duplicates, skips unreadable lessons, and caches
// the result with invalidation on new lessons / updates / deletes.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import { makeTempStore } from './store-helpers.mjs';

const A = 'C:\\proj\\src\\a.js';
const B = 'C:\\proj\\src\\b.js';
const C = 'file:///C:/proj/src/c.js';
const D = 'C:\\proj\\src\\d.js';
const WORK = 'C:\\proj\\src\\work.js';
const X = 'C:\\proj\\src\\x.js';
const Y = 'C:\\proj\\src\\y.js';

async function readIndexRaw(store) {
  return JSON.parse(await fs.readFile(path.join(store.dataDir, 'index.json'), 'utf8'));
}

async function writeIndexRaw(store, rows) {
  await fs.writeFile(path.join(store.dataDir, 'index.json'), JSON.stringify(rows, null, 2), 'utf8');
}

test('listFileLinkUris collects section fileLinks and workbench files across lessons, de-duplicated and trimmed', async (t) => {
  const { store } = await makeTempStore(t);

  // lesson-a: sections with duplicates + whitespace + junk entries; workbench files.
  await store.saveLesson({
    lessonId: 'lesson-a',
    title: 'A',
    sections: [
      {
        id: 's1',
        title: '入口',
        content: '正文一',
        fileLinks: [
          { label: 'a', uri: A },
          { label: 'b 带空格', uri: `  ${B}  ` },
          { label: 'a 重复', uri: A },
          { label: '空', uri: '   ' },
          { label: '非字符串', uri: 123 },
          { label: 'null', uri: null },
          null,
          'not-an-object',
        ],
      },
      {
        id: 's2',
        title: '配置',
        content: '正文二',
        fileLinks: [{ label: 'c', uri: C }, { label: '坏 fileLinks', uri: { uri: 'nope' } }],
      },
    ],
  });
  await store.saveWorkbench('lesson-a', {
    title: 'A 工作台',
    objects: [
      {
        id: 'o1',
        kind: 'file',
        label: '入口文件',
        detail: '',
        files: [
          { label: 'a 重复', uri: A },
          { label: 'work', uri: ` ${WORK} ` },
        ],
      },
      { id: 'o2', kind: 'api', label: '接口', detail: '', files: [{ label: 'x', uri: X }] },
    ],
    views: [],
  });

  // lesson-b: overlaps lesson-a (b, work) and adds d.
  await store.saveLesson({
    lessonId: 'lesson-b',
    title: 'B',
    sections: [
      {
        id: 's1',
        title: 'B1',
        content: '正文',
        fileLinks: [
          { label: 'b', uri: B },
          { label: 'd', uri: D },
        ],
      },
    ],
  });
  await store.saveWorkbench('lesson-b', {
    title: 'B 工作台',
    objects: [{ id: 'o1', kind: 'file', label: 'F', detail: '', files: [{ label: 'work 重复', uri: WORK }] }],
    views: [],
  });

  // lesson-c: no sections, only workbench files.
  await store.saveLesson({ lessonId: 'lesson-c', title: 'C', sections: [] });
  await store.saveWorkbench('lesson-c', {
    title: 'C 工作台',
    objects: [{ id: 'o1', kind: 'file', label: 'F', detail: '', files: [{ label: 'y', uri: Y }] }],
    views: [],
  });

  const uris = await store.listFileLinkUris();
  assert.ok(Array.isArray(uris));
  // Raw URIs, trimmed, no junk, de-duplicated across lessons and sources.
  assert.deepEqual([...new Set(uris)].sort(), [A, B, C, D, WORK, X, Y].sort());
  assert.equal(uris.length, 7, `expected 7 unique URIs, got ${JSON.stringify(uris)}`);
  assert.equal(new Set(uris).size, uris.length);
  for (const uri of uris) {
    assert.equal(typeof uri, 'string');
    assert.equal(uri, uri.trim());
    assert.ok(uri.length > 0);
  }
  // Whitespace-wrapped entries come back trimmed, not with padding.
  assert.ok(uris.includes(B));
  assert.ok(uris.includes(WORK));
  // Order inside one lesson follows sections then workbench files.
  const aFirst = uris.indexOf(A);
  assert.ok(aFirst >= 0);
  assert.ok(uris.indexOf(C) > aFirst);
  assert.ok(uris.indexOf(X) > uris.indexOf(C));
});

test('listFileLinkUris returns [] with no lessons, no fileLinks and no workbench files', async (t) => {
  const { store } = await makeTempStore(t);
  // No index at all.
  assert.deepEqual(await store.listFileLinkUris(), []);

  await store.saveLesson({ lessonId: 'plain', title: '无文件课', sections: [{ id: 's1', title: 'S', content: 'c' }] });
  assert.deepEqual(await store.listFileLinkUris(), []);

  // Workbench with an object but no files, and empty workbench arrays.
  await store.saveWorkbench('plain', {
    title: '空工作台',
    objects: [{ id: 'o1', kind: 'file', label: 'F', detail: '', files: [] }],
    views: [],
  });
  assert.deepEqual(await store.listFileLinkUris(), []);

  // A lesson with sections but no fileLinks, and one with no sections.
  await store.saveLesson({ lessonId: 'plain-2', title: '也无', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [] }] });
  assert.deepEqual(await store.listFileLinkUris(), []);
});

test('listFileLinkUris skips broken / missing / malformed lessons and keeps the healthy ones', async (t) => {
  const { store } = await makeTempStore(t);
  const ONE = 'C:\\proj\\one.js';
  const BAD = 'C:\\proj\\bad.js';
  const TWO = 'C:\\proj\\two.js';
  const THREE = 'C:\\proj\\three.js';

  await store.saveLesson({ lessonId: 'good-1', title: '好课一', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'one', uri: ONE }] }] });
  await store.saveLesson({ lessonId: 'bad-json', title: '坏课', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'bad', uri: BAD }] }] });
  await store.saveLesson({ lessonId: 'good-2', title: '好课二', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'two', uri: TWO }] }] });

  const lessonsDir = path.join(store.dataDir, 'lessons');
  // 1) truncated JSON body
  await fs.writeFile(path.join(lessonsDir, 'bad-json.json'), '{"lessonId":"bad-json","sections":[', 'utf8');
  // 2) structurally odd but parseable body: non-array sections / objects must not throw
  await fs.writeFile(
    path.join(lessonsDir, 'weird-shape.json'),
    JSON.stringify({ lessonId: 'weird-shape', sections: 'not-an-array', workbench: { objects: 'not-an-array' } }),
    'utf8'
  );
  // 3) index rows for a missing lesson file, the odd-shape lesson and a non-object row
  const rows = await readIndexRaw(store);
  rows.push(
    { lessonId: 'ghost', title: '文件不在', updatedAt: '2026-01-01T00:00:00.000Z' },
    { lessonId: 'weird-shape', title: '形状怪', updatedAt: '2026-01-01T00:00:00.000Z' },
    null,
    'junk-row'
  );
  await writeIndexRaw(store, rows);

  const uris = await store.listFileLinkUris();
  assert.deepEqual([...new Set(uris)].sort(), [ONE, TWO].sort());
  assert.equal(uris.length, 2);

  // A healthy save after the broken state still invalidates the cache and is
  // picked up while the broken lessons stay skipped.
  await store.saveLesson({ lessonId: 'good-3', title: '好课三', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'three', uri: THREE }] }] });
  const after = await store.listFileLinkUris();
  assert.deepEqual([...new Set(after)].sort(), [ONE, TWO, THREE].sort());
});

test('cache invalidates after saving a new lesson, updating a section, saving a workbench and deleting/restoring', async (t) => {
  const { store } = await makeTempStore(t);
  const U1 = 'C:\\proj\\cache\\u1.js';
  const U2 = 'C:\\proj\\cache\\u2.js';
  const U3 = 'C:\\proj\\cache\\u3.js';
  const U4 = 'C:\\proj\\cache\\u4.js';

  // Warm the "empty" cache before any lesson exists.
  assert.deepEqual(await store.listFileLinkUris(), []);

  // New lesson -> empty cache must drop.
  await store.saveLesson({ lessonId: 'cache-1', title: '缓存一', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'u1', uri: U1 }] }] });
  assert.deepEqual(await store.listFileLinkUris(), [U1]);
  // Second call is served from cache and must be a copy, not cache internals.
  const cached1 = await store.listFileLinkUris();
  cached1.push('C:\\hacked.js');
  cached1[0] = 'C:\\hacked2.js';
  assert.deepEqual(await store.listFileLinkUris(), [U1]);

  // updateSection adds a brand-new section with a new file link.
  await store.updateSection('cache-1', { id: 's2', title: '新模块', content: '新正文', fileLinks: [{ label: 'u2', uri: U2 }] });
  assert.deepEqual(await store.listFileLinkUris(), [U1, U2]);

  // saveWorkbench adds a workbench file.
  await store.saveWorkbench('cache-1', {
    title: '缓存工作台',
    objects: [{ id: 'o1', kind: 'file', label: 'F', detail: '', files: [{ label: 'u3', uri: U3 }] }],
    views: [],
  });
  assert.deepEqual(await store.listFileLinkUris(), [U1, U2, U3]);

  // updateSection replacing existing fileLinks drops the old URI (cache must follow).
  await store.updateSection('cache-1', { id: 's1', title: 'S', content: 'c2', fileLinks: [{ label: 'u4', uri: U4 }] });
  assert.deepEqual([...new Set(await store.listFileLinkUris())].sort(), [U2, U3, U4].sort());
  assert.ok(!(await store.listFileLinkUris()).includes(U1));

  // deleteLesson -> index row gone -> list shrinks (cache invalidated).
  const deleted = await store.deleteLesson('cache-1');
  assert.deepEqual(await store.listFileLinkUris(), []);

  // restoreLesson brings the same links back (index rewritten again).
  await store.restoreLesson(deleted.trashId);
  assert.deepEqual([...new Set(await store.listFileLinkUris())].sort(), [U2, U3, U4].sort());

  // Whole-lesson rewrite (saveLesson) replaces sections -> old links disappear.
  await store.saveLesson({ lessonId: 'cache-2', title: '缓存二', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'u1', uri: U1 }] }] });
  assert.deepEqual([...new Set(await store.listFileLinkUris())].sort(), [U1, U2, U3, U4].sort());
  await store.saveLesson({ lessonId: 'cache-2', title: '缓存二改', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'u2', uri: U2 }] }] });
  const shrunk = await store.listFileLinkUris();
  assert.ok(!shrunk.includes(U1));
  assert.deepEqual([...new Set(shrunk)].sort(), [U2, U3, U4].sort());
});

test('external edits to the index or a lesson file are picked up (cache key is mtime/size based)', async (t) => {
  const { store } = await makeTempStore(t);
  const U1 = 'C:\\proj\\ext\\u1.js';
  const U2 = 'C:\\proj\\ext\\u2.js';
  const U3 = 'C:\\proj\\ext\\u3.js';

  await store.saveLesson({ lessonId: 'ext-1', title: '外部一', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'u1', uri: U1 }] }] });
  assert.deepEqual(await store.listFileLinkUris(), [U1]);

  // 1) external rewrite of a lesson body: new file link appears.
  const lessonFile = path.join(store.dataDir, 'lessons', 'ext-1.json');
  const lesson = JSON.parse(await fs.readFile(lessonFile, 'utf8'));
  lesson.sections[0].fileLinks.push({ label: 'u2', uri: U2 });
  await fs.writeFile(lessonFile, JSON.stringify(lesson, null, 2), 'utf8');
  assert.deepEqual([...new Set(await store.listFileLinkUris())].sort(), [U1, U2].sort());

  // 2) external lesson file + index row: a new lesson's links appear.
  await fs.writeFile(
    path.join(store.dataDir, 'lessons', 'ext-2.json'),
    JSON.stringify({ lessonId: 'ext-2', title: '外部二', sections: [{ id: 's1', title: 'S', content: 'c', fileLinks: [{ label: 'u3', uri: U3 }] }] }),
    'utf8'
  );
  const rows = await readIndexRaw(store);
  rows.unshift({ lessonId: 'ext-2', title: '外部二', updatedAt: '2026-12-31T00:00:00.000Z' });
  await writeIndexRaw(store, rows);
  assert.deepEqual([...new Set(await store.listFileLinkUris())].sort(), [U1, U2, U3].sort());

  // 3) an externally broken lesson is skipped once its file changes.
  await fs.writeFile(lessonFile, 'not json at all', 'utf8');
  assert.deepEqual([...new Set(await store.listFileLinkUris())].sort(), [U3].sort());
});
