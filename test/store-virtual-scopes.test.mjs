import test from 'node:test';
import assert from 'node:assert/strict';
import { makeTempStore } from './store-helpers.mjs';

test('upsertTermNotes accepts virtual scopes used by the reader (overview/pitch/decision-N/glossary-N/principles-table)', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({
    lessonId: 'vt-1',
    title: '虚拟 scope 测试',
    budget: 'deep',
    pitch: { painPoint: 'p', whatItDoes: 'w', highlights: [{ title: 't', desc: 'd' }] },
    overview: { oneLiner: '一句话' },
    sections: [{ id: 'sec-1', title: '模块一', content: '正文' }],
    principlesTable: [{ principle: 'a', application: 'b' }],
    decisions: [{ title: 'd', chosen: 'c', alternative: 'a', tradeOff: 't' }],
    glossary: [{ term: '术语', intuition: 'i', whyNeeded: 'w', whereUsed: 'u' }],
  });

  const res = await store.upsertTermNotes('vt-1', [
    { term: '数据', answer: '答', sectionId: 'overview', context: 'ctx' },
    { term: '脚本', answer: '答', sectionId: 'pitch' },
    { term: '决策词', answer: '答', sectionId: 'decision-0' },
    { term: '术语词', answer: '答', sectionId: 'glossary-0' },
    { term: '规律词', answer: '答', sectionId: 'principles-table' },
  ]);
  assert.equal(res.added, 5);
  assert.deepEqual(res.warnings, []);

  // 子卡继承父卡的虚拟 scope（overview）
  const root = res.lesson.termNotes.find((n) => n.term === '数据');
  const child = await store.upsertTermNotes('vt-1', [{ term: '子词', answer: '答', parentId: root.id }]);
  assert.equal(child.added, 1);
  const childNote = child.lesson.termNotes.find((n) => n.term === '子词');
  assert.equal(childNote.sectionId, 'overview');
  assert.equal(childNote.depth, 1);

  // 未知 scope 仍然要被拒绝
  const bad = await store.upsertTermNotes('vt-1', [{ term: '坏词', answer: '答', sectionId: 'nope' }]);
  assert.equal(bad.added, 0);
  assert.ok(bad.warnings.some((w) => w.includes('nope')));
});
