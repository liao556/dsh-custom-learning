// v1.4.1：host 契约测试（VERSION、workbench.basis schema、basis 透传、SKILL 关键新文案）。
// store.saveWorkbench 由 stub 提供，不依赖真实 store 实现。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { buildTools, OK_OUTPUT, SKILL_BODY, VERSION } from '../lib/index.js';
import { measureToolChars, measureRegisterToolChars, TOTAL_BUDGET, EXPECTED_TOOLS } from './measure-tools.mjs';

const TOOL = 'custom_learning_workbench';

function makeHarness(store) {
  const broadcasts = [];
  const sessions = [];
  const tools = buildTools({
    store,
    broadcastUpdate: (lessonId) => broadcasts.push(lessonId),
    onSession: (sid) => sessions.push(sid),
  });
  return { tools, byName: Object.fromEntries(tools.map((t) => [t.name, t])), broadcasts, sessions };
}

test('v1.4.1：VERSION 升到 1.5.1，工具 11 个且预算 ≤6200（含 basis schema 与 v1.5 framework）', async (t) => {
  assert.equal(VERSION, '1.5.1');
  assert.equal(EXPECTED_TOOLS, 11);
  assert.equal(TOTAL_BUDGET, 6200);
  const { tools } = makeHarness({});
  assert.equal(tools.length, 11);
  assert.equal(tools[9].name, TOOL);
  assert.equal(tools[9].output, OK_OUTPUT);
  assert.equal(tools[10].name, 'custom_learning_framework');
  assert.equal(tools[10].output, OK_OUTPUT);

  const source = await fs.readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
  const m = measureToolChars(source);
  const alt = measureRegisterToolChars(source);
  t.diagnostic(`v1.5.1 tools: name→output=${m.total}, register→output=${alt.total}, workbench=${m.tools.find((x) => x.name === TOOL)?.chars}`);
  assert.equal(m.count, 11);
  assert.equal(alt.count, 11);
  assert.ok(m.total <= TOTAL_BUDGET, `total ${m.total} > ${TOTAL_BUDGET}`);
  assert.ok(alt.total <= TOTAL_BUDGET, `register total ${alt.total} > ${TOTAL_BUDGET}`);
});

test('v1.4.1：workbench.basis 为可选枚举 code|reference，不改动原有字段与嵌套枚举', () => {
  const { byName } = makeHarness({});
  const wb = byName[TOOL].parameters.properties.workbench;
  assert.equal(wb.type, 'object');
  assert.deepEqual(wb.required, ['title', 'views']);
  assert.ok(!wb.required.includes('basis'), 'basis 应为可选字段（默认 code）');
  assert.deepEqual(Object.keys(wb.properties), ['title', 'question', 'focus', 'basis', 'objects', 'views']);
  assert.equal(wb.properties.basis.type, 'string');
  assert.deepEqual(wb.properties.basis.enum, ['code', 'reference']);
  assert.equal(wb.properties.objects.type, 'array');
  assert.equal(wb.properties.views.type, 'array');
  assert.deepEqual(wb.properties.views.items.properties.kind.enum, ['flow', 'data', 'deps', 'review']);
  assert.deepEqual(wb.properties.views.items.properties.rows.items.properties.verdict.enum, ['ok', 'risk', 'unverified']);
});

test('v1.4.1：execute 把 basis 原样交给 store.saveWorkbench，reference/code/缺省都可用', async () => {
  const calls = [];
  const store = {
    async saveWorkbench(lessonId, workbench) {
      calls.push([lessonId, workbench]);
      return { workbench: { views: workbench.views || [], objects: workbench.objects || [] }, warnings: [] };
    },
  };
  const h = makeHarness(store);

  const ref = {
    title: '机制参考（非源码还原）· 分页怎么工作',
    question: '资料里说的分页机制，哪些能确认？',
    basis: 'reference',
    objects: [{ id: 'obj-doc', label: '讲解视频 03:20', kind: 'external' }],
    views: [{ id: 'v-flow', kind: 'flow', title: '机制参考', steps: [{ id: 's1', label: '读一页数据' }] }],
  };
  const r1 = await h.byName[TOOL].execute({ lessonId: 'lesson-ref', workbench: ref }, { agent: { id: 'sess-ref' } });
  assert.deepEqual(r1, { ok: true, text: '已更新工作台：1 个视图、1 个对象' });
  assert.equal(calls[0][0], 'lesson-ref');
  assert.equal(calls[0][1].basis, 'reference');

  const r2 = await h.byName[TOOL].execute({ lessonId: 'lesson-code', workbench: { title: '源码评审', basis: 'code', views: [] } }, {});
  assert.deepEqual(r2, { ok: true, text: '已更新工作台：0 个视图、0 个对象' });
  assert.equal(calls[1][1].basis, 'code');

  const r3 = await h.byName[TOOL].execute({ lessonId: 'lesson-default', workbench: { title: '默认', views: [] } }, {});
  assert.equal(r3.ok, true);
  assert.equal('basis' in calls[2][1], false);

  assert.deepEqual(h.broadcasts, ['lesson-ref', 'lesson-code', 'lesson-default']);
  assert.deepEqual(h.sessions, ['sess-ref']);
});

test('v1.4.1：SKILL_BODY 关键新文案（以前槽点 / 按需展开 / 短标题 / 开发者窗口 / 机制参考）', () => {
  for (const phrase of [
    '以前槽点 → 它能帮你干什么 → 3 个直观好处',
    '不写 content；开场与主线图解照常写',
    '用户点「展开这块」后再用 custom_learning_update_section 补正文',
    'sections 的 title 用 ≤14 字短句',
    '（开发者窗口判断）',
    '直接用上下文写工作台，不必重新通读',
    '只对记不清或近期改动的点做定点核对',
    '机制参考（非源码还原）',
    "workbench.basis='reference'",
    'objects 不填 files、不编造文件路径/接口/调用',
    '证据不足 unverified',
    '不谎称跑过测试',
    '完全没有材料 → 先不生成，回来向用户要资料',
  ]) {
    assert.ok(SKILL_BODY.includes(phrase), `SKILL_BODY 缺少 v1.4.1 新文案：${phrase}`);
  }
  assert.ok(!SKILL_BODY.includes('以前有多烦'), 'SKILL_BODY 不应再出现「以前有多烦」');
});

test('v1.4.1：无代码规则不冲掉原有工作台约束（结果/过程等价、risk/unverified/ok、默认不自动生成、上限）', () => {
  for (const phrase of [
    '结果对', '过程不对', '没证据标 unverified', 'ok 需结果与过程都有依据',
    'testIdea', '默认不自动为每课生成', 'objects≤30', 'views≤6', 'steps≤24', 'entities≤16', 'edges≤60', 'rows≤20',
    '旧 `【生成工作台】` 视为同时要代码辅助理解 + 项目验收', '旧 `【工作台·补测试】` 同【项目验收·补测试】',
  ]) {
    assert.ok(SKILL_BODY.includes(phrase), `SKILL_BODY 丢失原有工作台约束：${phrase}`);
  }
});
