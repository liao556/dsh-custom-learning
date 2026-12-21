// v1.4.1 CONTRACT §A — workbench.basis: normalize (explicit + legacy
// inference), saveWorkbench merge semantics, markdown marker and package
// round-trip. basis='code' means the workbench came from real source /
// interfaces / tests; basis='reference' means it is a mechanism reference
// built only from docs / videos / user descriptions (no real source).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  normalizeWorkbench,
  formatLessonAsMarkdown,
  sanitizeImportedLesson,
} from '../lib/store.js';
import { makeTempStore } from './store-helpers.mjs';

const REF_TITLE = '支付回调机制参考';
const REF_QUESTION = '非源码：按产品视频与文档整理';

function lessonMd(workbench) {
  return formatLessonAsMarkdown({
    title: '无代码项目解析',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '正文' }],
    workbench,
  });
}

// A v1.4.0-shaped lesson on disk: workbench exists but has no `basis` field.
function legacyLesson(lessonId, workbench) {
  return {
    lessonId,
    parentLessonId: null,
    branchAnchorQuote: '',
    branchAnchorSection: '',
    title: '旧课',
    projectType: '',
    depth: 'L2',
    circledPromptSummary: '',
    pitch: null,
    overview: null,
    sections: [{ id: 's1', title: '块一', content: '正文' }],
    principlesTable: [],
    decisions: [],
    glossary: [],
    highlights: [],
    quickNotes: [],
    restateFeedbacks: {},
    termNotes: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    workbench,
  };
}

async function writeLegacyLesson(dirs, lesson) {
  const lessonsDir = path.join(dirs.dataDir, 'lessons');
  await fs.mkdir(lessonsDir, { recursive: true });
  await fs.writeFile(path.join(lessonsDir, `${lesson.lessonId}.json`), JSON.stringify(lesson, null, 2), 'utf8');
}

// ---------------------------------------------------------------------------
// normalizeWorkbench — basis default / explicit / inferred / invalid
// ---------------------------------------------------------------------------

test('normalizeWorkbench: basis defaults to code; explicit and keyword-inferred values agree', () => {
  const b = (raw) => normalizeWorkbench(raw).workbench.basis;

  assert.equal(b({}), 'code', 'missing basis + neutral title/question -> code');
  assert.equal(b({ title: '订单流程评审', question: '结果对，过程也对吗？' }), 'code');
  assert.equal(b({ title: '订单流程评审', basis: 'reference' }), 'reference', 'explicit reference wins');
  assert.equal(b({ title: '真实源码评审', question: '按代码整理', basis: 'code' }), 'code');

  // legacy inference: either keyword, in either title or question
  assert.equal(b({ title: '支付回调机制参考' }), 'reference');
  assert.equal(b({ title: '支付回调流程', question: '机制参考，按视频整理' }), 'reference');
  assert.equal(b({ title: '支付回调流程', question: '非源码，按文档整理' }), 'reference');
  assert.equal(b({ question: '非源码还原：只有视频和口头描述' }), 'reference');
  assert.equal(b({ title: '支付回调机制参考', basis: 'code' }), 'code', 'explicit valid code beats keyword inference');

  // invalid values are ignored: infer from title/question, else code
  for (const bad of ['source', 'Reference', ' reference ', 'ref', '', 1, true, null, undefined, {}, []]) {
    assert.equal(b({ title: '支付回调流程', basis: bad }), 'code', `invalid basis ${JSON.stringify(bad)} -> code`);
    assert.equal(b({ title: '支付回调机制参考', basis: bad }), 'reference', `invalid basis ${JSON.stringify(bad)} falls back to inference`);
  }
  assert.equal(b({ basis: 'reference' }), 'reference', 'explicit reference needs no keyword');
  // missing basis is a normal default, not a lossy normalization -> no warning
  assert.deepEqual(normalizeWorkbench({ title: '订单流程' }).warnings, []);
  assert.deepEqual(normalizeWorkbench({ basis: 'bogus', title: '订单流程' }).warnings, [], 'fallback classification does not add warnings');
  // output shape: basis travels with the normalized workbench, unknown top fields still dropped
  assert.deepEqual(
    Object.keys(normalizeWorkbench({ extra: 'drop', basis: 'reference' }).workbench).sort(),
    ['basis', 'focus', 'objects', 'question', 'title', 'version', 'views']
  );
});

// ---------------------------------------------------------------------------
// saveWorkbench — merge semantics
// ---------------------------------------------------------------------------

test('saveWorkbench: old reference survives merges that omit basis, even when the title no longer hints reference', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'wb-ref-merge', title: '无代码项目', depth: 'L2', sections: [] });

  const first = await store.saveWorkbench('wb-ref-merge', {
    title: REF_TITLE,
    question: REF_QUESTION,
    objects: [{ id: 'obj-a', label: '回调入口', kind: 'external' }],
    views: [{ id: 'v-flow', kind: 'flow', title: '回调流程', steps: [{ id: 's1', label: '接收通知' }] }],
  });
  assert.equal(first.workbench.basis, 'reference', 'first write is a reference workbench');
  assert.deepEqual(first.warnings, []);

  // Follow-up merge: the new title/question are code-flavoured and basis is omitted.
  const second = await store.saveWorkbench('wb-ref-merge', {
    title: '支付回调流程',
    question: '按真实实现核对后的流程',
    objects: [{ id: 'obj-b', label: '订单', kind: 'table' }],
  });
  assert.equal(second.workbench.title, '支付回调流程');
  assert.equal(second.workbench.basis, 'reference', 'old reference is kept when the new input omits basis');
  assert.deepEqual(second.workbench.objects.map((o) => o.id), ['obj-a', 'obj-b']);

  // An invalid incoming basis is treated like a missing one -> keep the old reference.
  for (const bad of ['source', 'Reference', '', null, 42, 'ref']) {
    const res = await store.saveWorkbench('wb-ref-merge', { basis: bad, objects: [{ id: 'obj-c', label: 'C', kind: 'file' }] });
    assert.equal(res.workbench.basis, 'reference', `invalid basis ${JSON.stringify(bad)} must not reset old reference`);
  }
  // Non-empty title/question that remove every keyword still keep the old basis.
  const third = await store.saveWorkbench('wb-ref-merge', { title: '真实源码流程', question: '已核对代码' });
  assert.equal(third.workbench.basis, 'reference');
  const read = await store.readLesson('wb-ref-merge');
  assert.equal(read.workbench.basis, 'reference', 'basis is persisted to disk');
  assert.equal(read.workbench.title, '真实源码流程');
  assert.equal(read.workbench.question, '已核对代码');
});

test('saveWorkbench: an explicit valid basis overrides the stored basis in both directions', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'wb-override', title: '覆盖', depth: 'L2', sections: [] });
  await store.saveWorkbench('wb-override', { title: REF_TITLE, question: REF_QUESTION, basis: 'reference' });

  const code = await store.saveWorkbench('wb-override', { basis: 'code', title: REF_TITLE });
  assert.equal(code.workbench.basis, 'code', 'explicit code overrides old reference even though the title keeps the keyword');

  // A later merge without basis keeps the new explicit code (the old-basis rule).
  const keep = await store.saveWorkbench('wb-override', { question: '源码核对完成' });
  assert.equal(keep.workbench.basis, 'code', 'explicit code is the old basis now and survives a basis-less merge');
  assert.equal(keep.workbench.question, '源码核对完成');

  const ref = await store.saveWorkbench('wb-override', { basis: 'reference', title: '真实源码评审', question: '按源码整理' });
  assert.equal(ref.workbench.basis, 'reference', 'explicit reference overrides old code even without keywords');
  assert.equal(ref.workbench.title, '真实源码评审');
  assert.equal((await store.readLesson('wb-override')).workbench.basis, 'reference');

  const code2 = await store.saveWorkbench('wb-override', { basis: 'code' });
  assert.equal(code2.workbench.basis, 'code');
  const ref2 = await store.saveWorkbench('wb-override', { basis: 'reference' });
  assert.equal(ref2.workbench.basis, 'reference');
  assert.equal((await store.readLesson('wb-override')).workbench.basis, 'reference');
});

test('saveWorkbench: infers from the merged title/question when neither side has a basis', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'wb-infer', title: '推断', depth: 'L2', sections: [] });

  // First write, nothing to go on (old workbench is null) -> code.
  const plain = await store.saveWorkbench('wb-infer', { title: '订单流程评审', question: '结果是结果，过程呢？' });
  assert.equal(plain.workbench.basis, 'code');

  // The old workbench now carries a valid 'code' basis, so a basis-less merge
  // keeps it even though the new title hints at reference (explicit override is
  // the only way to switch a stored basis).
  const keepCode = await store.saveWorkbench('wb-infer', { title: '订单关单机制参考', question: '按资料整理' });
  assert.equal(keepCode.workbench.basis, 'code', 'old valid code is kept when the new input omits basis');

  // First write with the keyword in the title -> reference.
  await store.saveLesson({ lessonId: 'wb-infer-t', title: '推断一', depth: 'L2', sections: [] });
  const byTitle = await store.saveWorkbench('wb-infer-t', { title: '订单关单机制参考', question: '按资料整理' });
  assert.equal(byTitle.workbench.basis, 'reference');
  assert.equal((await store.readLesson('wb-infer-t')).workbench.basis, 'reference');

  // First write with only a keyword in the question -> reference.
  await store.saveLesson({ lessonId: 'wb-infer-q', title: '推断二', depth: 'L2', sections: [] });
  const byQuestion = await store.saveWorkbench('wb-infer-q', { title: '按视频整理的流程', question: '非源码，量级待确认' });
  assert.equal(byQuestion.workbench.basis, 'reference');

  // Legacy on-disk workbench (no basis) keeps the old keyword title on merge -> inferred reference.
  await writeLegacyLesson(
    dirs,
    legacyLesson('legacy-ref', {
      title: '旧版机制参考工作台',
      question: '按视频整理，量级待确认',
      objects: [{ id: 'o1', label: '回调', kind: 'external' }],
      views: [],
    })
  );
  const upgraded = await store.saveWorkbench('legacy-ref', { objects: [{ id: 'o2', label: '订单', kind: 'table' }] });
  assert.equal(upgraded.workbench.title, '旧版机制参考工作台');
  assert.equal(upgraded.workbench.basis, 'reference', 'legacy keyword title infers reference on the merged write');
  assert.deepEqual(upgraded.warnings, []);
  assert.equal((await store.readLesson('legacy-ref')).workbench.basis, 'reference');

  // Legacy on-disk workbench (no basis) whose keyword title is replaced -> inference uses the MERGED title -> code.
  await writeLegacyLesson(
    dirs,
    legacyLesson('legacy-replaced', {
      title: '旧版机制参考工作台',
      question: '按视频整理',
      views: [],
    })
  );
  const replaced = await store.saveWorkbench('legacy-replaced', { title: '真实源码评审', question: '已核对源码与接口' });
  assert.equal(replaced.workbench.basis, 'code', 'the old keyword title does not stick once replaced and old had no basis');
});

// ---------------------------------------------------------------------------
// formatLessonAsMarkdown — 机制参考（非源码还原） marker
// ---------------------------------------------------------------------------

test('formatLessonAsMarkdown: reference workbenches get the 机制参考（非源码还原） marker; code ones do not', () => {
  const refMd = lessonMd({
    title: REF_TITLE,
    question: REF_QUESTION,
    objects: [{ id: 'o1', label: '回调入口', kind: 'external', detail: '支付平台回调' }],
    views: [{ id: 'v-flow', kind: 'flow', title: '回调流程', steps: [{ id: 's1', label: '校验签名' }] }],
  });
  const wbAt = refMd.indexOf('## 工作台');
  const markerAt = refMd.indexOf('机制参考（非源码还原）');
  const titleAt = refMd.indexOf(`**${REF_TITLE}**`);
  assert.ok(wbAt >= 0, 'workbench heading present');
  assert.ok(markerAt > wbAt, 'marker sits inside the 工作台 section');
  assert.ok(markerAt < titleAt, 'marker comes before the workbench title');
  const markerLine = refMd.split('\n').find((l) => l.includes('机制参考（非源码还原）'));
  assert.ok(markerLine.startsWith('> '), 'one blockquote line right under the heading');
  assert.ok(refMd.includes(`**${REF_TITLE}**`), 'the title itself is unchanged');
  assert.ok(refMd.includes('- [external] 回调入口：支付平台回调'));
  assert.ok(refMd.includes('### 回调流程'));

  // explicit reference without any keyword still gets the marker
  const explicitRef = lessonMd({
    title: '订单关单流程拆解',
    question: '解释订单为什么会超时关闭',
    basis: 'reference',
    objects: [{ id: 'o1', label: '订单', kind: 'table' }],
    views: [],
  });
  assert.ok(explicitRef.includes('机制参考（非源码还原）'));

  // default/code workbench: heading and content unchanged, no reference marker
  const codeMd = lessonMd({
    title: '订单流程评审',
    question: '结果对，过程也对吗？',
    objects: [{ id: 'o1', label: '订单', kind: 'table' }],
    views: [{ id: 'v-review', kind: 'review', title: '验收', rows: [{ id: 'q1', requirement: '下单成功', verdict: 'ok' }] }],
  });
  assert.ok(codeMd.includes('## 工作台\n\n**订单流程评审**'), 'code workbench keeps the old heading/title layout');
  assert.ok(!codeMd.includes('机制参考（非源码还原）'));
  assert.ok(!codeMd.includes('非源码'));
  assert.ok(codeMd.includes('| 下单成功 |  |  | ✅ ok |  |'));

  // explicit code wins over a keyword title: no marker line.
  const explicitCode = lessonMd({
    title: '支付回调机制参考（已核对源码）',
    question: '非源码说法已过时',
    basis: 'code',
    views: [],
  });
  assert.ok(explicitCode.includes('## 工作台\n\n**支付回调机制参考（已核对源码）**'));
  assert.ok(!explicitCode.includes('机制参考（非源码还原）'));

  // legacy workbench without basis but with a keyword title is treated as reference.
  const legacyMd = lessonMd({ title: '旧数据：机制参考', question: '按文档整理', views: [] });
  assert.ok(legacyMd.includes('机制参考（非源码还原）'));
});

// ---------------------------------------------------------------------------
// package round-trip
// ---------------------------------------------------------------------------

test('lesson package round-trip preserves workbench.basis (explicit, inferred and legacy)', async (t) => {
  const { store: source } = await makeTempStore(t);
  await source.saveLesson({
    lessonId: 'wb-ref-pkg',
    title: '无代码项目',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '正文' }],
  });
  const saved = await source.saveWorkbench('wb-ref-pkg', {
    title: REF_TITLE,
    question: REF_QUESTION,
    basis: 'reference',
    objects: [{ id: 'o1', label: '回调入口', kind: 'external' }],
    views: [{ id: 'v-flow', kind: 'flow', title: '回调流程', steps: [{ id: 's1', label: '校验签名' }] }],
  });
  assert.equal(saved.workbench.basis, 'reference');

  const pkg = await source.exportLessonPackage('wb-ref-pkg');
  assert.equal(pkg.lesson.workbench.basis, 'reference', 'export keeps the explicit basis');
  assert.equal(sanitizeImportedLesson(pkg.lesson).workbench.basis, 'reference', 'sanitize keeps the explicit basis');

  const { store: target } = await makeTempStore(t);
  const imported = await target.applyLessonPackageImport({ package: pkg, mode: 'copy' });
  assert.equal(imported.ok, true);
  const read = await target.readLesson(imported.lessonId);
  assert.equal(read.workbench.basis, 'reference', 'basis survives the package round-trip');
  assert.equal(read.workbench.title, REF_TITLE);
  assert.equal(read.workbench.objects[0].id, 'o1');
  assert.equal(read.workbench.views[0].steps[0].label, '校验签名');
  const reexport = await target.exportLessonPackage(imported.lessonId);
  assert.equal(reexport.lesson.workbench.basis, 'reference', 'a second export still carries the basis');

  // explicit reference without keywords survives the import cleaner
  const keywordless = sanitizeImportedLesson({
    lessonId: 'x',
    title: 'x',
    workbench: { title: '订单流程拆解', question: '它是怎么关单的', basis: 'reference' },
  });
  assert.equal(keywordless.workbench.basis, 'reference');

  // explicit code with a keyword-looking title must NOT flip to reference on import
  const codeKept = sanitizeImportedLesson({
    lessonId: 'code-pkg',
    title: '旧包',
    workbench: { title: '机制参考（已核对源码）', question: '非源码说法已过时', basis: 'code' },
  });
  assert.equal(codeKept.workbench.basis, 'code', 'explicit code beats keyword inference on import');

  // legacy package without basis: keyword title infers reference; plain title defaults to code
  const legacy = sanitizeImportedLesson({
    lessonId: 'legacy-pkg',
    title: '旧包',
    workbench: { title: '旧版：机制参考', question: '按视频整理', views: [] },
  });
  assert.equal(legacy.workbench.basis, 'reference', 'legacy package title infers reference on import');
  const plain = sanitizeImportedLesson({
    lessonId: 'plain-pkg',
    title: '旧包',
    workbench: { title: '订单流程评审', views: [] },
  });
  assert.equal(plain.workbench.basis, 'code');
});
