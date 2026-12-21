// v1.3 CONTRACT §1 — review workbench: normalizeWorkbench, saveWorkbench
// (id merge / no archive), contentSignature / summary / saveLesson retention,
// package round-trip, markdown export and old-lesson compatibility.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

import {
  createStore,
  normalizeWorkbench,
  contentSignature,
  formatLessonAsMarkdown,
  sanitizeImportedLesson,
  LESSON_PACKAGE_KIND,
} from '../lib/store.js';
import { makeTempStore } from './store-helpers.mjs';

// A complete, valid pagination review fixture used across the integration tests.
function sampleWorkbench() {
  return {
    version: 99,
    title: '用户列表分页评审',
    question: '每页 20 条的结果，是结果对还是过程也对？',
    focus: 'obj-api',
    extraTop: 'drop-me',
    objects: [
      {
        id: 'obj-ui',
        label: '用户列表页',
        kind: 'ui',
        detail: '点「下一页」触发列表请求',
        files: [{ label: 'UserList.vue', uri: 'src/views/UserList.vue' }],
        evil: 'x',
      },
      { id: 'obj-api', label: 'GET /api/users', kind: 'api', detail: '分页查询接口，实际返回全量', files: [] },
      { id: 'obj-svc', label: 'userService.list', kind: 'service', detail: '查询用户列表', files: [] },
      { id: 'obj-table', label: 'users 表', kind: 'table', detail: '用户主表', files: [] },
    ],
    views: [
      {
        id: 'v-flow',
        kind: 'flow',
        title: '下一页请求链路',
        question: '点下一页到底发生了什么？',
        steps: [
          { id: 's1', label: '点击下一页', detail: '页码 +1 后发起请求', objectId: 'obj-ui', reads: ['page'], writes: [], risk: '' },
          { id: 's2', label: '请求 /api/users?page=2', detail: '携带 page 与 pageSize', objectId: 'obj-api', reads: ['page', 'pageSize'], writes: [], risk: '' },
          { id: 's3', label: 'userService.listAll', detail: '按条件查询全部用户', objectId: 'obj-svc', reads: ['users'], writes: [], risk: '' },
          { id: 's4', label: 'SELECT * FROM users', detail: '无 LIMIT 全表读取', objectId: 'obj-table', reads: ['users'], writes: [], risk: 'SQL 无 LIMIT，读全表' },
          { id: 's5', label: '全量序列化返回', detail: '把全表 JSON 发给浏览器', objectId: 'obj-api', reads: [], writes: [], risk: '整表读入内存并传到浏览器' },
          { id: 's6', label: '前端 slice(0,20) 渲染', detail: '浏览器只展示 20 条', objectId: 'obj-ui', reads: ['users'], writes: [], risk: '' },
        ],
        entities: [{ name: '不应保留', ops: [] }],
        rows: [{ requirement: '不应保留' }],
      },
      {
        id: 'v-data',
        kind: 'data',
        title: '数据读写',
        question: '每页 20 条真的只读 20 条吗？',
        entities: [
          {
            id: 'e-users',
            name: 'users 表',
            store: 'MySQL',
            objectId: 'obj-table',
            ops: [
              { act: 'read', where: 'userService.listAll', scope: '全表', scale: '约 10 万行', risk: '整表读入内存并传到浏览器' },
              { act: 'write', where: '后台管理更新', scope: '单行', scale: '1 行', risk: '' },
            ],
          },
        ],
        steps: [{ label: '不应保留' }],
      },
      {
        id: 'v-deps',
        kind: 'deps',
        title: '依赖影响',
        question: '改成 LIMIT/OFFSET 会影响谁？',
        nodes: ['obj-ui', 'obj-api', 'obj-svc', 'obj-table'],
        edges: [
          { from: 'obj-ui', to: 'obj-api', kind: 'calls', label: 'HTTP' },
          { from: 'obj-api', to: 'obj-svc', kind: 'calls', label: 'service 调用' },
          { from: 'obj-svc', to: 'obj-table', kind: 'reads', label: 'SQL' },
        ],
        rows: [{ requirement: '不应保留' }],
      },
      {
        id: 'v-review',
        kind: 'review',
        title: '验收对照',
        question: '结果对，过程对了吗？',
        rows: [
          {
            id: 'q1',
            requirement: '每页显示 20 条',
            result: '页面每页 20 条，现有测试通过',
            process: '接口把全表 10 万行返回浏览器再 slice',
            verdict: 'risk',
            testIdea: '断言接口返回条数 ≤ pageSize 且 SQL 有 LIMIT/OFFSET',
            objectId: 'obj-api',
          },
          { id: 'q2', requirement: '列表能按页码切换', result: '翻页正常', process: '页码参数透传', verdict: 'ok', testIdea: '', objectId: 'obj-ui' },
          { id: 'q3', requirement: '10 万行时的性能', result: '待确认', process: '待确认', verdict: 'unverified', testIdea: '压测 10 万行', objectId: 'obj-table' },
        ],
        steps: [{ label: '不应保留' }],
      },
    ],
  };
}

function someWarningIncludes(warnings, needle) {
  return warnings.some((w) => typeof w === 'string' && w.includes(needle));
}

// ---------------------------------------------------------------------------
// normalizeWorkbench — basics
// ---------------------------------------------------------------------------

test('normalizeWorkbench: non-object raw fails cleanly; {} gets defaults', () => {
  for (const bad of [null, undefined, 'x', 42, true, []]) {
    const r = normalizeWorkbench(bad);
    assert.equal(r.ok, false, `ok false for ${JSON.stringify(bad)}`);
    assert.equal(r.workbench, null);
    assert.ok(Array.isArray(r.warnings) && r.warnings.length >= 1);
    assert.ok(r.warnings.every((w) => typeof w === 'string' && w.length > 0));
  }
  const empty = normalizeWorkbench({});
  assert.equal(empty.ok, true);
  assert.deepEqual(empty.workbench, {
    version: 1,
    title: '评审工作台',
    question: '',
    basis: 'code',
    focus: null,
    objects: [],
    views: [],
  });
  assert.ok(someWarningIncludes(empty.warnings, 'title'));
});

test('normalizeWorkbench: full fixture passes untouched and drops unknown fields', () => {
  const r = normalizeWorkbench(sampleWorkbench());
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, [], `valid fixture should produce no warnings: ${r.warnings.join(' | ')}`);
  const wb = r.workbench;
  assert.equal(wb.version, 1, 'version is forced to 1');
  assert.equal('extraTop' in wb, false);
  assert.equal(wb.title, '用户列表分页评审');
  assert.equal(wb.focus, 'obj-api');
  assert.deepEqual(
    wb.objects.map((o) => o.id),
    ['obj-ui', 'obj-api', 'obj-svc', 'obj-table']
  );
  assert.equal('evil' in wb.objects[0], false);
  assert.deepEqual(wb.objects[0].files, [{ label: 'UserList.vue', uri: 'src/views/UserList.vue' }]);
  assert.deepEqual(
    wb.views.map((v) => v.id),
    ['v-flow', 'v-data', 'v-deps', 'v-review']
  );
  // only the fields belonging to each view kind survive
  assert.deepEqual(Object.keys(wb.views[0]).sort(), ['id', 'kind', 'question', 'steps', 'title'].sort());
  assert.deepEqual(Object.keys(wb.views[1]).sort(), ['entities', 'id', 'kind', 'question', 'title'].sort());
  assert.deepEqual(Object.keys(wb.views[2]).sort(), ['edges', 'id', 'kind', 'nodes', 'question', 'title'].sort());
  assert.deepEqual(Object.keys(wb.views[3]).sort(), ['id', 'kind', 'question', 'rows', 'title'].sort());
  assert.equal(wb.views[0].steps.length, 6);
  assert.equal(wb.views[0].steps[3].objectId, 'obj-table');
  assert.deepEqual(wb.views[0].steps[3].reads, ['users']);
  assert.equal(wb.views[0].steps[3].risk, 'SQL 无 LIMIT，读全表');
  assert.equal(wb.views[1].entities[0].ops[0].scale, '约 10 万行');
  assert.equal(wb.views[2].edges[1].kind, 'calls');
  assert.deepEqual(wb.views[3].rows.map((row) => row.verdict), ['risk', 'ok', 'unverified']);
});

test('normalizeWorkbench: minimal exact shape (whitelist, auto ids, defaults)', () => {
  const r = normalizeWorkbench({
    title: ' T ',
    version: 7,
    dropped: true,
    focus: 'a',
    objects: [{ id: 'a', kind: 'api', label: 'A', detail: 'D', files: [{ label: 'f', uri: 'u' }], evil: 1 }],
    views: [
      {
        id: 'v1',
        kind: 'flow',
        title: ' F ',
        steps: [{ label: 'S', detail: 'D', objectId: 'a', reads: ['r'], writes: ['w'], risk: 'R', evil: 1 }],
        rows: [{ requirement: 'x' }],
      },
    ],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, []);
  assert.deepEqual(r.workbench, {
    version: 1,
    title: 'T',
    question: '',
    basis: 'code',
    focus: 'a',
    objects: [{ id: 'a', label: 'A', kind: 'api', detail: 'D', files: [{ label: 'f', uri: 'u' }] }],
    views: [
      {
        id: 'v1',
        kind: 'flow',
        title: 'F',
        question: '',
        steps: [{ id: 's1', label: 'S', detail: 'D', objectId: 'a', reads: ['r'], writes: ['w'], risk: 'R' }],
      },
    ],
  });
});

// ---------------------------------------------------------------------------
// normalizeWorkbench — objects / focus
// ---------------------------------------------------------------------------

test('normalizeWorkbench: object caps, dedupe, defaults, kind fallback and truncation', () => {
  const longFiles = Array.from({ length: 7 }, (_, i) => ({ label: `F${i}`, uri: `u${i}` }));
  const r = normalizeWorkbench({
    title: '对象测试',
    objects: [
      { id: ' keep ', label: ' 保留 ', kind: 'api', detail: 'd'.repeat(320), files: longFiles },
      { id: 'no-kind', label: '' },
      { id: 'unknown-kind', kind: 'widget', label: '未知' },
      { label: '没有 id' },
      { id: '', label: '空 id' },
      { id: 'keep', label: '重复 id 应跳过' },
      ...Array.from({ length: 30 }, (_, i) => ({ id: `extra-${i}` })),
      { id: 'tail', label: '超出上限' },
    ],
  });
  const wb = r.workbench;
  assert.equal(wb.objects.length, 30, 'objects capped at 30');
  assert.equal(wb.objects[0].id, 'keep');
  assert.equal(wb.objects[0].label, '保留');
  assert.equal(wb.objects[0].detail.length, 300);
  assert.equal(wb.objects[0].files.length, 5, 'files capped at 5');
  assert.equal(wb.objects[1].label, 'no-kind', 'label defaults to id');
  assert.equal(wb.objects[1].kind, 'other', 'missing kind -> other');
  assert.equal(wb.objects[2].kind, 'other', 'unknown kind -> other');
  assert.equal(wb.objects.some((o) => o.id === 'tail'), false);
  assert.ok(r.warnings.some((w) => w.includes('缺少 id')));
  assert.ok(r.warnings.some((w) => w.includes('重复')));
  assert.ok(r.warnings.some((w) => w.includes('未知') || w.includes('other')));
  assert.ok(r.warnings.some((w) => w.includes('300')));
  assert.ok(r.warnings.some((w) => w.includes('30')));
  // first valid object id becomes the default focus
  assert.equal(wb.focus, 'keep');

  const long = normalizeWorkbench({
    title: '标'.repeat(70),
    question: '问'.repeat(130),
    objects: [
      { id: 'f', label: '标'.repeat(70), detail: 'd'.repeat(400), files: [{ label: 'l'.repeat(90), uri: 'u'.repeat(320) }] },
      { id: 'g', files: [{ uri: 'u', label: '' }, { uri: '' }, null, 'junk'] },
    ],
  });
  assert.equal(long.workbench.title.length, 60);
  assert.equal(long.workbench.question.length, 120);
  assert.equal(long.workbench.objects[0].label.length, 60);
  assert.equal(long.workbench.objects[0].files[0].label.length, 80);
  assert.equal(long.workbench.objects[0].files[0].uri.length, 300);
  assert.deepEqual(long.workbench.objects[1].files, [{ label: 'u', uri: 'u' }], 'empty label defaults to uri; uri-less files dropped');
  assert.ok(long.warnings.every((w) => typeof w === 'string' && w.length > 0));
  assert.ok(long.warnings.filter((w) => w.includes('截断')).length >= 5);
});

test('normalizeWorkbench: focus must hit an object; empty -> first object; dangling -> null + warning', () => {
  const base = { title: 'x', objects: [{ id: 'a' }, { id: 'b' }] };
  assert.equal(normalizeWorkbench({ ...base, focus: 'b' }).workbench.focus, 'b');
  assert.equal(normalizeWorkbench(base).workbench.focus, 'a', 'missing focus -> first object');
  assert.equal(normalizeWorkbench({ ...base, focus: '  ' }).workbench.focus, 'a');
  const dangling = normalizeWorkbench({ ...base, focus: 'ghost' });
  assert.equal(dangling.workbench.focus, null);
  assert.ok(someWarningIncludes(dangling.warnings, 'focus'));
  assert.equal(normalizeWorkbench({ title: 'x' }).workbench.focus, null, 'no objects -> null');
});

// ---------------------------------------------------------------------------
// normalizeWorkbench — views
// ---------------------------------------------------------------------------

test('normalizeWorkbench: views kind filter, auto/duplicate ids, default titles, caps', () => {
  const r = normalizeWorkbench({
    title: '视图测试',
    views: [
      { kind: 'flow', steps: [] },
      { id: 'v-flow', kind: 'flow', title: '', steps: [], entities: [{ name: 'x' }], nodes: ['a'], rows: [{ requirement: 'x' }] },
      { id: 'v-data', kind: 'data', title: '数据', entities: [] },
      { id: 'v-deps', kind: 'deps', title: '依赖', nodes: [], edges: [] },
      { id: 'v-review', kind: 'review', title: '验收', rows: [] },
      { id: 'v-flow', kind: 'flow', title: '重复 id', steps: [] },
      { id: 'v-bad', kind: 'timeline', title: '非法', steps: [] },
      { id: 'v-extra', kind: 'flow', title: '超出', steps: [] },
    ],
  });
  const wb = r.workbench;
  assert.equal(wb.views.length, 6, 'views capped at 6');
  assert.deepEqual(
    wb.views.map((v) => v.id),
    ['v-1', 'v-flow', 'v-data', 'v-deps', 'v-review', 'v-6'],
    'missing id -> v-<position>; duplicate id -> first free v-<position>'
  );
  assert.deepEqual(
    wb.views.map((v) => v.title),
    ['流程', '流程', '数据', '依赖', '验收', '重复 id']
  );
  assert.equal(wb.views.some((v) => v.id === 'v-bad'), false, 'invalid kind is dropped');
  assert.ok(someWarningIncludes(r.warnings, 'timeline'));
  assert.ok(someWarningIncludes(r.warnings, '重复'));
  assert.ok(someWarningIncludes(r.warnings, '6'));
  assert.deepEqual(wb.views[1], {
    id: 'v-flow',
    kind: 'flow',
    title: '流程',
    question: '',
    steps: [],
  });

  // title / question caps
  const long = normalizeWorkbench({
    title: 'T',
    views: [{ id: 'v', kind: 'data', title: '题'.repeat(70), question: '问'.repeat(130), entities: [] }],
  });
  assert.equal(long.workbench.views[0].title.length, 60);
  assert.equal(long.workbench.views[0].question.length, 120);
});

test('normalizeWorkbench: omitted view/step/entity/row ids auto-generate without warnings', () => {
  const r = normalizeWorkbench({
    title: '自动 id',
    objects: [{ id: 'a' }],
    views: [
      { kind: 'flow', steps: [{ label: 'S', objectId: 'a' }] },
      { kind: 'data', entities: [{ name: 'E', objectId: 'a', ops: [{ act: 'read' }] }] },
      { kind: 'review', rows: [{ requirement: 'R', verdict: 'ok', objectId: 'a' }] },
      { kind: 'deps', nodes: ['a'], edges: [{ from: 'a', to: 'a' }] },
    ],
  });
  assert.equal(r.ok, true);
  assert.deepEqual(r.warnings, [], 'auto ids / default edge kind are normal, not warnings');
  const wb = r.workbench;
  assert.deepEqual(
    wb.views.map((v) => v.id),
    ['v-1', 'v-2', 'v-3', 'v-4']
  );
  assert.equal(wb.views[0].steps[0].id, 's1');
  assert.equal(wb.views[1].entities[0].id, 'e1');
  assert.equal(wb.views[2].rows[0].id, 'q1');
  assert.equal(wb.views[3].edges[0].kind, 'depends');
  assert.equal(wb.focus, 'a');
});

// ---------------------------------------------------------------------------
// normalizeWorkbench — flow steps
// ---------------------------------------------------------------------------

test('normalizeWorkbench: flow steps — auto ids, skip empty label, truncation, dangling refs, caps', () => {
  const r = normalizeWorkbench({
    title: '步骤测试',
    objects: [{ id: 'obj-a' }, { id: 'obj-b' }],
    views: [
      {
        id: 'v-flow',
        kind: 'flow',
        steps: [
          { label: '第一步', objectId: 'obj-a', reads: ['r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7'], writes: ['w1', 'w1', ''], risk: 'r'.repeat(180) },
          { label: '' },
          { label: '   ' },
          null,
          { id: 'custom', label: '第二步', detail: 'd'.repeat(220), objectId: 'ghost' },
          { id: 'custom', label: '第三步', reads: ['x'.repeat(50)], writes: 'not-array' },
          ...Array.from({ length: 25 }, (_, i) => ({ label: `批量${i}` })),
        ],
      },
    ],
  });
  const steps = r.workbench.views[0].steps;
  assert.equal(steps.length, 24, 'steps capped at 24');
  assert.equal(steps[0].id, 's1');
  assert.equal(steps[0].label, '第一步');
  assert.equal(steps[0].objectId, 'obj-a');
  assert.equal(steps[0].reads.length, 6, 'reads capped at 6');
  assert.equal(steps[0].writes.length, 2, 'empty strings dropped');
  assert.equal(steps[0].risk.length, 160);
  assert.equal(steps[1].id, 'custom');
  assert.equal(steps[1].detail.length, 200);
  assert.equal(steps[1].objectId, null, 'dangling objectId -> null');
  assert.equal(steps[2].id, 's3', 'duplicate explicit id -> auto s<ordinal>');
  assert.equal(steps[2].reads[0].length, 40);
  assert.deepEqual(steps[2].writes, []);
  assert.ok(someWarningIncludes(r.warnings, '跳过'));
  assert.ok(someWarningIncludes(r.warnings, 'ghost'));
  assert.ok(someWarningIncludes(r.warnings, '24'));
  assert.ok(r.warnings.every((w) => typeof w === 'string'));
});

// ---------------------------------------------------------------------------
// normalizeWorkbench — data entities / ops
// ---------------------------------------------------------------------------

test('normalizeWorkbench: data entities & ops — skip empty name, act filter, caps, truncation', () => {
  const r = normalizeWorkbench({
    title: '数据测试',
    objects: [{ id: 'obj-a' }],
    views: [
      {
        id: 'v-data',
        kind: 'data',
        entities: [
          {
            id: 'e1',
            name: 'users',
            store: 's'.repeat(50),
            objectId: 'obj-a',
            ops: [
              { act: 'read', where: 'w'.repeat(90), scope: 's'.repeat(70), scale: 's'.repeat(70), risk: 'r'.repeat(180), extra: 1 },
              { act: 'write' },
              { act: 'create' },
              { act: 'delete' },
              { act: 'drop-table' },
              null,
              ...Array.from({ length: 10 }, () => ({ act: 'read' })),
            ],
          },
          { name: '' },
          { id: 'e1', name: 'dup id', objectId: 'ghost', ops: [] },
          ...Array.from({ length: 20 }, (_, i) => ({ name: `实体${i}` })),
        ],
      },
    ],
  });
  const entities = r.workbench.views[0].entities;
  assert.equal(entities.length, 16, 'entities capped at 16');
  assert.equal(entities[0].id, 'e1');
  assert.equal(entities[0].store.length, 40);
  assert.equal(entities[0].ops.length, 8, 'ops capped at 8');
  assert.deepEqual(
    entities[0].ops.map((op) => op.act),
    ['read', 'write', 'create', 'delete', 'read', 'read', 'read', 'read']
  );
  assert.equal(entities[0].ops[0].where.length, 80);
  assert.equal(entities[0].ops[0].scope.length, 60);
  assert.equal(entities[0].ops[0].scale.length, 60);
  assert.equal(entities[0].ops[0].risk.length, 160);
  assert.equal('extra' in entities[0].ops[0], false);
  assert.equal(entities[1].id, 'e2');
  assert.equal(entities[1].name, 'dup id');
  assert.equal(entities[1].objectId, null, 'dangling entity objectId -> null');
  assert.equal(entities[2].id, 'e3');
  assert.ok(someWarningIncludes(r.warnings, 'drop-table'));
  assert.ok(someWarningIncludes(r.warnings, 'name'));
  assert.ok(someWarningIncludes(r.warnings, '16'));
  assert.ok(someWarningIncludes(r.warnings, '8'));
  assert.ok(someWarningIncludes(r.warnings, 'ghost'));
});

// ---------------------------------------------------------------------------
// normalizeWorkbench — deps
// ---------------------------------------------------------------------------

test('normalizeWorkbench: deps nodes/edges — ref filtering, kind fallback, caps', () => {
  const r = normalizeWorkbench({
    title: '依赖测试',
    objects: [{ id: 'a' }, { id: 'b' }],
    views: [
      {
        id: 'v-deps',
        kind: 'deps',
        nodes: ['a', 'ghost', 'b', 'a', 17, '', 'b'],
        edges: [
          { from: 'a', to: 'b', kind: 'calls', label: 'L'.repeat(50) },
          { from: 'a', to: 'ghost', kind: 'calls' },
          { from: '', to: 'b', kind: 'calls' },
          { from: 'b', to: 'a', kind: 'weird', label: '回边' },
          { from: 'a', to: 'a' },
          ...Array.from({ length: 65 }, () => ({ from: 'a', to: 'b', kind: 'reads' })),
        ],
      },
    ],
  });
  const view = r.workbench.views[0];
  assert.deepEqual(view.nodes, ['a', 'b'], 'only existing object ids, deduped');
  assert.equal(view.edges.length, 60, 'edges capped at 60');
  assert.deepEqual(view.edges[0], { from: 'a', to: 'b', kind: 'calls', label: 'L'.repeat(40) });
  assert.equal(view.edges[1].kind, 'depends', 'unknown edge kind -> depends');
  assert.equal(view.edges[2].kind, 'depends', 'missing edge kind -> depends');
  assert.equal(view.edges.some((e) => e.to === 'ghost' || e.from === 'ghost'), false);
  assert.ok(someWarningIncludes(r.warnings, 'ghost'));
  assert.ok(someWarningIncludes(r.warnings, 'weird'));
  assert.ok(someWarningIncludes(r.warnings, '60'));
  assert.ok(someWarningIncludes(r.warnings, '缺少 from/to'));
});

// ---------------------------------------------------------------------------
// normalizeWorkbench — review rows
// ---------------------------------------------------------------------------

test('normalizeWorkbench: review rows — skip empty requirement, verdict fallback, truncation, caps', () => {
  const r = normalizeWorkbench({
    title: '验收测试',
    objects: [{ id: 'obj-a' }],
    views: [
      {
        id: 'v-review',
        kind: 'review',
        rows: [
          {
            id: 'q1',
            requirement: '需'.repeat(170),
            result: '果'.repeat(250),
            process: '过'.repeat(250),
            verdict: 'risk',
            testIdea: '测'.repeat(210),
            objectId: 'obj-a',
            extra: 1,
          },
          { requirement: '非法判定', verdict: 'maybe' },
          { requirement: '缺判定' },
          { requirement: '', verdict: 'ok' },
          { requirement: '悬空对象', verdict: 'ok', objectId: 'ghost' },
          ...Array.from({ length: 25 }, (_, i) => ({ requirement: `批量${i}`, verdict: 'ok' })),
        ],
      },
    ],
  });
  const rows = r.workbench.views[0].rows;
  assert.equal(rows.length, 20, 'rows capped at 20');
  assert.equal(rows[0].id, 'q1');
  assert.equal(rows[0].requirement.length, 160);
  assert.equal(rows[0].result.length, 240);
  assert.equal(rows[0].process.length, 240);
  assert.equal(rows[0].testIdea.length, 200);
  assert.equal(rows[0].objectId, 'obj-a');
  assert.equal('extra' in rows[0], false);
  assert.equal(rows[1].id, 'q2');
  assert.equal(rows[1].verdict, 'unverified', 'invalid verdict -> unverified');
  assert.equal(rows[2].verdict, 'unverified', 'missing verdict -> unverified');
  assert.equal(rows[2].objectId, null);
  assert.equal(rows[3].objectId, null, 'dangling objectId -> null');
  assert.equal(rows[3].requirement, '悬空对象');
  assert.ok(someWarningIncludes(r.warnings, 'maybe'));
  assert.ok(someWarningIncludes(r.warnings, '20'));
  assert.ok(someWarningIncludes(r.warnings, 'ghost'));
});

// ---------------------------------------------------------------------------
// saveWorkbench — persistence, index, no archive
// ---------------------------------------------------------------------------

test('saveWorkbench: writes lesson + index summary, returns normalized workbench, never archives', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  assert.equal(typeof store.saveWorkbench, 'function');
  await store.saveLesson({
    lessonId: 'wb-1',
    title: '分页查询评审课',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '第一版正文' }],
  });
  const before = await store.readLesson('wb-1');
  assert.equal(before.workbench == null, true, 'saveLesson without workbench stores null');
  assert.equal(before.schemaVersion, 2);
  const beforeIndex = (await store.readIndex()).find((r) => r.lessonId === 'wb-1');
  assert.equal(beforeIndex.hasWorkbench, false);
  assert.equal(beforeIndex.workbenchViewCount, 0);

  const res = await store.saveWorkbench('wb-1', sampleWorkbench());
  assert.deepEqual(res.warnings, []);
  assert.equal(res.workbench.title, '用户列表分页评审');
  assert.equal(res.workbench.views.length, 4);
  assert.equal(res.lesson.workbench, res.workbench);
  assert.equal(res.lesson.schemaVersion, 2);
  assert.ok(Date.parse(res.lesson.updatedAt) >= Date.parse(before.updatedAt));

  const onDisk = JSON.parse(await fs.readFile(path.join(dirs.dataDir, 'lessons', 'wb-1.json'), 'utf8'));
  assert.deepEqual(onDisk.workbench, res.workbench, 'normalized workbench is persisted to disk');
  assert.equal(onDisk.workbench.version, 1);
  assert.equal('extraTop' in onDisk.workbench, false);

  const read = await store.readLesson('wb-1');
  assert.deepEqual(read.workbench, res.workbench);
  assert.equal(read.updatedAt, res.lesson.updatedAt);

  const index = await store.readIndex();
  const row = index.find((r) => r.lessonId === 'wb-1');
  assert.equal(row.hasWorkbench, true);
  assert.equal(row.workbenchViewCount, 4);
  assert.equal(row.updatedAt, read.updatedAt);

  assert.deepEqual(await store.listLessonVersions('wb-1'), [], 'workbench updates do not archive a version');
  const state = await store.buildState('wb-1');
  assert.equal(state.currentLesson.workbench.views.length, 4);
  assert.equal(state.lessonsIndex.find((r) => r.lessonId === 'wb-1').hasWorkbench, true);

  // hasWorkbench only when there is at least one view; view count still reported
  await store.saveLesson({ lessonId: 'wb-no-view', title: '只有对象', sections: [] });
  const objOnly = await store.saveWorkbench('wb-no-view', {
    title: '只有对象',
    objects: [{ id: 'obj-a', label: 'A', kind: 'file' }],
  });
  assert.equal(objOnly.workbench.objects.length, 1);
  assert.equal(objOnly.workbench.views.length, 0);
  assert.equal(objOnly.workbench.focus, 'obj-a');
  const idx2 = (await store.readIndex()).find((r) => r.lessonId === 'wb-no-view');
  assert.equal(idx2.hasWorkbench, false);
  assert.equal(idx2.workbenchViewCount, 0);
  assert.deepEqual(await store.listLessonVersions('wb-no-view'), []);
});

test('saveWorkbench: missing lesson throws and writes nothing', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await assert.rejects(() => store.saveWorkbench('nope', sampleWorkbench()), /Lesson not found: nope/);
  await assert.rejects(() => store.saveWorkbench('', sampleWorkbench()), /Lesson not found/);
  await assert.rejects(() => store.saveWorkbench(undefined, sampleWorkbench()), /Lesson not found/);
  assert.deepEqual(await store.readIndex(), []);
  const lessonsDir = path.join(dirs.dataDir, 'lessons');
  let names = [];
  try {
    names = await fs.readdir(lessonsDir);
  } catch {
    names = [];
  }
  assert.deepEqual(names.filter((n) => n.endsWith('.json')), []);
});

// ---------------------------------------------------------------------------
// saveWorkbench — id merge
// ---------------------------------------------------------------------------

test('saveWorkbench: merges objects/views by id across calls, keeps omitted fields', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'wb-merge', title: '合并测试', depth: 'L2', sections: [] });

  // first write: two objects, a flow view and a review view
  const first = await store.saveWorkbench('wb-merge', {
    title: '第一版',
    question: '第一问',
    focus: 'obj-a',
    objects: [
      { id: 'obj-a', label: 'A 旧', kind: 'api', detail: '旧详情', files: [] },
      { id: 'obj-b', label: 'B', kind: 'service', detail: '', files: [] },
    ],
    views: [
      {
        id: 'v-flow',
        kind: 'flow',
        title: '旧流程',
        steps: [
          { id: 's1', label: '旧步骤一' },
          { id: 's2', label: '旧步骤二' },
        ],
      },
      {
        id: 'v-review',
        kind: 'review',
        title: '旧验收',
        rows: [{ id: 'q1', requirement: '旧需求', verdict: 'ok' }],
      },
    ],
  });
  assert.deepEqual(first.warnings, []);

  // second write: override obj-a, append obj-c, replace v-flow, append v-data,
  // keep v-review; omit title/question/focus -> old values retained.
  const second = await store.saveWorkbench('wb-merge', {
    objects: [
      { id: 'obj-a', label: 'A 新', kind: 'api', detail: '新详情', files: [] },
      { id: 'obj-c', label: 'C', kind: 'file', detail: '', files: [] },
    ],
    views: [
      { id: 'v-flow', kind: 'flow', title: '新流程', steps: [{ id: 's9', label: '新步骤' }] },
      {
        id: 'v-data',
        kind: 'data',
        title: '新数据',
        entities: [{ id: 'e1', name: 'users', objectId: 'obj-b', ops: [{ act: 'read', scale: '10 万行' }] }],
      },
      // a new view referencing an object that only exists in the old workbench
      {
        id: 'v-flow2',
        kind: 'flow',
        title: '跨次引用',
        steps: [{ id: 's1', label: '引用旧对象', objectId: 'obj-b' }],
      },
    ],
  });
  assert.deepEqual(second.warnings, [], `all refs resolve against the merged object table: ${second.warnings.join(' | ')}`);
  const wb = second.workbench;
  assert.equal(wb.title, '第一版', 'empty input title keeps old title');
  assert.equal(wb.question, '第一问', 'empty input question keeps old question');
  assert.equal(wb.focus, 'obj-a', 'empty input focus keeps old focus');
  assert.deepEqual(
    wb.objects.map((o) => o.id),
    ['obj-a', 'obj-b', 'obj-c'],
    'override in place + append new id'
  );
  assert.equal(wb.objects[0].label, 'A 新');
  assert.equal(wb.objects[0].detail, '新详情');
  assert.deepEqual(
    wb.views.map((v) => v.id),
    ['v-flow', 'v-review', 'v-data', 'v-flow2']
  );
  assert.equal(wb.views[0].title, '新流程');
  assert.deepEqual(
    wb.views[0].steps.map((s) => s.id),
    ['s9'],
    'same-id view is replaced as a whole (old steps do not linger)'
  );
  assert.equal(wb.views[1].rows[0].requirement, '旧需求', 'untouched view survives');
  assert.equal(wb.views[2].entities[0].objectId, 'obj-b', 'new view may reference old objects');
  assert.equal(wb.views[3].steps[0].objectId, 'obj-b');

  // third write: non-empty title/focus override; empty question keeps old;
  // empty views array must not clear existing views.
  const third = await store.saveWorkbench('wb-merge', {
    title: '第二版',
    question: '',
    focus: 'obj-c',
    objects: [{ id: 'obj-c', label: 'C 更新', kind: 'file', detail: 'C 详情', files: [] }],
    views: [],
  });
  assert.deepEqual(third.warnings, []);
  assert.equal(third.workbench.title, '第二版');
  assert.equal(third.workbench.question, '第一问');
  assert.equal(third.workbench.focus, 'obj-c');
  assert.equal(third.workbench.objects.find((o) => o.id === 'obj-c').label, 'C 更新');
  assert.equal(third.workbench.views.length, 4, 'empty views array keeps existing views');
  assert.equal((await store.readLesson('wb-merge')).workbench.focus, 'obj-c');

  // last duplicate id inside one input wins
  const dup = await store.saveWorkbench('wb-merge', {
    objects: [
      { id: 'obj-a', label: '第一次', kind: 'api' },
      { id: 'obj-a', label: '第二次', kind: 'api' },
    ],
  });
  assert.deepEqual(dup.warnings, []);
  assert.equal(dup.workbench.objects.filter((o) => o.id === 'obj-a').length, 1);
  assert.equal(dup.workbench.objects.find((o) => o.id === 'obj-a').label, '第二次');

  // non-empty focus pointing at a missing object: overrides then normalizes to null + warning
  const ghost = await store.saveWorkbench('wb-merge', { focus: 'ghost', title: '' });
  assert.equal(ghost.workbench.focus, null);
  assert.ok(someWarningIncludes(ghost.warnings, 'focus'));
  assert.equal(ghost.workbench.title, '第二版', 'empty title keeps old title even when focus is invalid');
  // after focus was normalized to null, an empty focus falls back to the first object
  const revisit = await store.saveWorkbench('wb-merge', {});
  assert.equal(revisit.workbench.focus, 'obj-a');
  assert.equal(revisit.workbench.views.length, 4);
});

test('saveWorkbench: caps apply to the merged result (not to a single input)', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'wb-cap', title: '上限合并', sections: [] });
  await store.saveWorkbench('wb-cap', {
    title: '上限',
    objects: Array.from({ length: 29 }, (_, i) => ({ id: `o${i}`, kind: 'file' })),
  });
  const res = await store.saveWorkbench('wb-cap', {
    objects: Array.from({ length: 5 }, (_, i) => ({ id: `n${i}`, kind: 'file' })),
  });
  assert.equal(res.workbench.objects.length, 30, 'merged objects capped at 30');
  assert.ok(res.warnings.some((w) => w.includes('30')));
  const read = await store.readLesson('wb-cap');
  assert.equal(read.workbench.objects.length, 30);
  assert.ok(read.workbench.objects.some((o) => o.id === 'n0'));
  assert.equal(read.workbench.objects.some((o) => o.id === 'n4'), false);
});

test('saveWorkbench: concurrent calls are serialized and both updates survive', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({ lessonId: 'wb-conc', title: '并发', sections: [] });
  const [ra, rb] = await Promise.all([
    store.saveWorkbench('wb-conc', {
      title: '并发',
      objects: [{ id: 'obj-a', label: 'A', kind: 'api' }],
      views: [{ id: 'v-a', kind: 'flow', title: '流程 A', steps: [{ label: '步骤 A' }] }],
    }),
    store.saveWorkbench('wb-conc', {
      title: '并发',
      objects: [{ id: 'obj-b', label: 'B', kind: 'file' }],
      views: [{ id: 'v-b', kind: 'review', title: '验收 B', rows: [{ requirement: '需求 B', verdict: 'ok' }] }],
    }),
  ]);
  assert.deepEqual(ra.warnings, []);
  assert.deepEqual(rb.warnings, []);
  const read = await store.readLesson('wb-conc');
  assert.deepEqual(read.workbench.objects.map((o) => o.id).sort(), ['obj-a', 'obj-b']);
  assert.deepEqual(read.workbench.views.map((v) => v.id).sort(), ['v-a', 'v-b']);
  assert.equal(read.workbench.views.find((v) => v.id === 'v-a').steps[0].label, '步骤 A');
  assert.equal(read.workbench.views.find((v) => v.id === 'v-b').rows[0].requirement, '需求 B');
  const row = (await store.readIndex()).find((r) => r.lessonId === 'wb-conc');
  assert.equal(row.workbenchViewCount, 2);
  assert.equal(row.hasWorkbench, true);
  assert.deepEqual(await store.listLessonVersions('wb-conc'), []);
});

// ---------------------------------------------------------------------------
// contentSignature / saveLesson retention / archive
// ---------------------------------------------------------------------------

test('contentSignature includes workbench; notes/timestamps still excluded', () => {
  const base = { title: 'T', sections: [{ id: 's1', title: 'S', content: 'C' }] };
  const wb = normalizeWorkbench(sampleWorkbench()).workbench;
  const sig = contentSignature({ ...base, workbench: wb });
  assert.match(sig, /^[0-9a-f]{64}$/);
  assert.notEqual(contentSignature(base), sig, 'adding a workbench changes the signature');
  assert.notEqual(sig, contentSignature({ ...base, workbench: { ...wb, focus: 'obj-table' } }));
  assert.notEqual(sig, contentSignature({ ...base, workbench: { ...wb, views: wb.views.slice(0, 1) } }));
  assert.equal(
    sig,
    contentSignature({ ...base, workbench: wb, quickNotes: [{ id: 'q', quote: 'q', answer: 'a' }], highlights: [], termNotes: [], updatedAt: '2030-01-01T00:00:00.000Z' }),
    'note fields and timestamps never affect the signature'
  );
  assert.equal(
    contentSignature({ ...base, workbench: undefined }),
    contentSignature({ ...base, workbench: null }),
    'missing workbench and null workbench hash the same'
  );
  assert.notEqual(contentSignature({ ...base, workbench: null }), sig);
});

test('saveWorkbench changes the signature without archiving; a later saveLesson archives the old workbench and keeps the current one', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson({
    lessonId: 'wb-arch',
    title: '分页课',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '第一版正文' }],
  });
  const sig0 = contentSignature(await store.readLesson('wb-arch'));
  const saved = await store.saveWorkbench('wb-arch', sampleWorkbench());
  const sig1 = contentSignature(saved.lesson);
  assert.notEqual(sig0, sig1, 'workbench is part of the content signature');
  assert.deepEqual(await store.listLessonVersions('wb-arch'), [], 'saveWorkbench does not archive');

  // rewriting the same lesson content keeps the workbench and creates no version
  const same = await store.saveLesson({
    lessonId: 'wb-arch',
    title: '分页课',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '第一版正文' }],
  });
  assert.equal(same.lesson.workbench.title, '用户列表分页评审');
  assert.equal(same.lesson.workbench.views.length, 4);
  assert.deepEqual(await store.listLessonVersions('wb-arch'), [], 'keeping an unchanged workbench does not archive');

  // a real content rewrite archives the previous lesson *with* its workbench
  await store.saveLesson({
    lessonId: 'wb-arch',
    title: '分页课（修订）',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '第二版正文' }],
  });
  const versions = await store.listLessonVersions('wb-arch');
  assert.equal(versions.length, 1);
  const archiveFile = path.join(dirs.dataDir, 'lessons', '.history', 'wb-arch', `${versions[0].versionId}.json`);
  const snapshot = JSON.parse(await fs.readFile(archiveFile, 'utf8'));
  assert.equal(snapshot.title, '分页课');
  assert.equal(snapshot.workbench.title, '用户列表分页评审');
  assert.equal(snapshot.workbench.views.length, 4);
  assert.equal(snapshot.workbench.views[0].steps[3].risk, 'SQL 无 LIMIT，读全表');
  assert.equal(snapshot.schemaVersion, 2);
  const current = await store.readLesson('wb-arch');
  assert.equal(current.title, '分页课（修订）');
  assert.equal(current.workbench.views.length, 4, 'the new current keeps the workbench');
  assert.equal(current.workbench.views[0].steps[3].risk, 'SQL 无 LIMIT，读全表');

  // another workbench-only update still archives nothing
  await store.saveWorkbench('wb-arch', { focus: 'obj-ui' });
  assert.equal((await store.listLessonVersions('wb-arch')).length, 1);
  assert.equal((await store.readLesson('wb-arch')).workbench.focus, 'obj-ui');
  assert.equal((await store.listLessonVersions('wb-arch')).length, 1);
});

test('restoreLessonVersion keeps the workbench carried by a content snapshot', async (t) => {
  const { store } = await makeTempStore(t);
  await store.saveLesson({
    lessonId: 'wb-restore',
    title: '版本课',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '旧正文' }],
  });
  await store.saveWorkbench('wb-restore', sampleWorkbench());
  await store.saveLesson({
    lessonId: 'wb-restore',
    title: '版本课',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '新正文' }],
  });
  const versions = await store.listLessonVersions('wb-restore');
  assert.equal(versions.length, 1, 'content rewrite archived the workbench-bearing snapshot');
  const restored = await store.restoreLessonVersion('wb-restore', versions[0].versionId);
  assert.equal(restored.ok, true);
  assert.equal(restored.lesson.sections[0].content, '旧正文');
  assert.equal(restored.lesson.workbench.title, '用户列表分页评审');
  assert.equal(restored.lesson.workbench.views.length, 4);
  assert.equal((await store.readLesson('wb-restore')).workbench.views[3].rows[0].verdict, 'risk');
  const row = (await store.readIndex()).find((r) => r.lessonId === 'wb-restore');
  assert.equal(row.hasWorkbench, true);
  assert.equal(row.workbenchViewCount, 4);
});

// ---------------------------------------------------------------------------
// import / export package
// ---------------------------------------------------------------------------

test('sanitizeImportedLesson: workbench is normalized when ok, null otherwise', () => {
  const clean = sanitizeImportedLesson({
    lessonId: 'dirty-wb',
    title: '脏工作台',
    secret: 'DROP',
    workbench: {
      title: ' 导入工作台 ',
      objects: [{ id: 'a', kind: 'bogus', label: 'A' }, { id: 'a', label: 'dup' }],
      views: [
        { kind: 'flow', steps: [{ label: 'S', objectId: 'nope' }], entities: [{ name: 'x' }] },
        { kind: 'weird', rows: [{ requirement: 'x' }] },
      ],
    },
  });
  assert.equal('secret' in clean, false);
  assert.equal(clean.workbench.title, '导入工作台');
  assert.equal(clean.workbench.version, 1);
  assert.equal(clean.workbench.objects.length, 1);
  assert.equal(clean.workbench.objects[0].kind, 'other');
  assert.equal(clean.workbench.views.length, 1);
  assert.equal(clean.workbench.views[0].id, 'v-1');
  assert.equal(clean.workbench.views[0].steps[0].objectId, null, 'dangling refs are cleaned on import');
  assert.equal('entities' in clean.workbench.views[0], false);

  assert.equal(sanitizeImportedLesson({ lessonId: 'x' }).workbench, null, 'missing workbench -> null');
  assert.equal(sanitizeImportedLesson({ lessonId: 'x', workbench: 'nope' }).workbench, null, 'non-object workbench -> null');
  assert.equal(sanitizeImportedLesson({ lessonId: 'x', workbench: [] }).workbench, null);
  assert.equal(sanitizeImportedLesson(null).workbench, null);
});

test('lesson package export/import round-trips the workbench and updates the index summary', async (t) => {
  const { store } = await makeTempStore(t);
  const written = await store.saveLesson({
    lessonId: 'wb-pkg',
    title: '课件包工作台',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '正文' }],
  });
  assert.equal(written.lesson.workbench, null);
  const saved = await store.saveWorkbench('wb-pkg', sampleWorkbench());
  const exported = await store.exportLessonPackage('wb-pkg');
  assert.equal(exported.kind, LESSON_PACKAGE_KIND);
  assert.equal(exported.version, 1);
  assert.deepEqual(exported.lesson.workbench, saved.workbench);
  assert.equal(exported.lesson.workbench.views.length, 4);
  assert.equal(exported.lesson.workbench.objects[0].files[0].uri, 'src/views/UserList.vue');
  // export is a deep copy: mutating it never touches the store
  exported.lesson.workbench.title = 'MUTATED';
  assert.equal((await store.readLesson('wb-pkg')).workbench.title, '用户列表分页评审');

  const pkg = await store.exportLessonPackage('wb-pkg');
  assert.equal(sanitizeImportedLesson(pkg.lesson).workbench.title, '用户列表分页评审');
  const { store: fresh } = await makeTempStore(t);
  const pv = await fresh.previewLessonPackageImport(pkg);
  assert.equal(pv.ok, true);
  const imported = await fresh.applyLessonPackageImport({ package: pkg, mode: 'copy' });
  assert.equal(imported.lessonId, 'wb-pkg');
  const read = await fresh.readLesson('wb-pkg');
  assert.deepEqual(read.workbench, pkg.lesson.workbench, 'imported workbench survives the package round-trip');
  assert.equal(read.workbench.views[3].rows[0].verdict, 'risk');
  assert.equal(read.workbench.focus, 'obj-api');
  const idx = (await fresh.readIndex()).find((r) => r.lessonId === 'wb-pkg');
  assert.equal(idx.hasWorkbench, true);
  assert.equal(idx.workbenchViewCount, 4);

  // a package without a workbench imports with workbench null + summary false
  const plain = {
    kind: LESSON_PACKAGE_KIND,
    version: 1,
    lesson: { lessonId: 'plain-wb', title: '没有工作台', depth: 'L2', sections: [] },
  };
  const plainImport = await fresh.applyLessonPackageImport({ package: plain, mode: 'copy' });
  assert.equal(plainImport.lessonId, 'plain-wb');
  assert.equal((await fresh.readLesson('plain-wb')).workbench, null);
  const plainIdx = (await fresh.readIndex()).find((r) => r.lessonId === 'plain-wb');
  assert.equal(plainIdx.hasWorkbench, false);
  assert.equal(plainIdx.workbenchViewCount, 0);
});

// ---------------------------------------------------------------------------
// markdown export
// ---------------------------------------------------------------------------

test('formatLessonAsMarkdown: adds a 工作台 section with objects, each view kind and a review table', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  await store.saveLesson({
    lessonId: 'wb-md',
    title: '分页查询评审课',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '正文内容' }],
  });
  await store.addQuickNote({ lessonId: 'wb-md', sectionId: 's1', sectionTitle: '块一', quote: '引用', answer: '秒懂' });
  await store.saveWorkbench('wb-md', sampleWorkbench());
  const lesson = await store.readLesson('wb-md');
  const md = formatLessonAsMarkdown(lesson);

  assert.ok(md.startsWith('# 《分页查询评审课》定制化学习笔记'));
  assert.ok(md.includes('## 六、⚡ 一句话秒懂批注'), 'existing sections stay intact');
  assert.ok(md.includes('## 工作台'), 'workbench heading present');
  assert.ok(md.indexOf('## 工作台') > md.indexOf('## 六、'), '工作台 section is appended at the end');
  assert.ok(md.includes('**用户列表分页评审**'));
  assert.ok(md.includes('> 每页 20 条的结果，是结果对还是过程也对？'));
  // objects list
  assert.ok(md.includes('- [ui] 用户列表页：点「下一页」触发列表请求'));
  assert.ok(md.includes('- [api] GET /api/users：分页查询接口，实际返回全量'));
  assert.ok(md.includes('  - 文件：[UserList.vue](src/views/UserList.vue)'));
  // flow view
  assert.ok(md.includes('### 下一页请求链路（点下一页到底发生了什么？）'));
  assert.ok(md.includes('4. **SELECT * FROM users**：无 LIMIT 全表读取（对象：users 表）'));
  assert.ok(md.includes('   - 读：users'));
  assert.ok(md.includes('   - ⚠️ 风险：SQL 无 LIMIT，读全表'));
  // data view
  assert.ok(md.includes('### 数据读写（每页 20 条真的只读 20 条吗？）'));
  assert.ok(md.includes('- **users 表**（存储：MySQL）（对象：users 表）'));
  assert.ok(md.includes('  - 读（where：userService.listAll；scope：全表；scale：约 10 万行；⚠️ 风险：整表读入内存并传到浏览器）'));
  assert.ok(md.includes('  - 写（where：后台管理更新；scope：单行；scale：1 行）'));
  // deps view
  assert.ok(md.includes('### 依赖影响（改成 LIMIT/OFFSET 会影响谁？）'));
  assert.ok(md.includes('涉及对象：用户列表页、GET /api/users、userService.list、users 表'));
  assert.ok(md.includes('- 用户列表页 → GET /api/users（calls：HTTP）'));
  assert.ok(md.includes('- userService.list → users 表（reads：SQL）'));
  // review view as a markdown table
  assert.ok(md.includes('### 验收对照（结果对，过程对了吗？）'));
  assert.ok(md.includes('| 需求 | 结果 | 过程 | 判定 | 建议测试 |'));
  assert.ok(
    md.includes(
      '| 每页显示 20 条 | 页面每页 20 条，现有测试通过 | 接口把全表 10 万行返回浏览器再 slice | ⚠️ risk | 断言接口返回条数 ≤ pageSize 且 SQL 有 LIMIT/OFFSET |'
    )
  );
  assert.ok(md.includes('| 列表能按页码切换 | 翻页正常 | 页码参数透传 | ✅ ok |  |'));
  assert.ok(md.includes('| 10 万行时的性能 | 待确认 | 待确认 | ❓ unverified | 压测 10 万行 |'));
  // flow-only / data-only fields went to the right view only
  assert.ok(!md.includes('不应保留'));

  // exportNote writes the same markdown (workbench included) to the configured dir
  const outDir = path.join(dirs.root, 'export-out');
  await store.updateSettings({ exportDir: outDir });
  const exported = await store.exportNote('wb-md');
  const text = await fs.readFile(exported.filePath, 'utf8');
  assert.ok(text.includes('## 工作台'));
  assert.ok(text.includes('4. **SELECT * FROM users**：无 LIMIT 全表读取（对象：users 表）'));
  assert.ok(text.includes('⚠️ risk'));
});

test('formatLessonAsMarkdown: review table cells escape pipes/newlines; no workbench -> no section', () => {
  const md = formatLessonAsMarkdown({
    title: '转义检查',
    workbench: {
      title: 'T',
      objects: [{ id: 'a' }],
      views: [
        {
          id: 'v',
          kind: 'review',
          rows: [{ id: 'q', requirement: 'a|b', result: 'c\nd', process: 'e|f', verdict: 'ok', testIdea: 'g|h' }],
        },
      ],
    },
  });
  assert.ok(md.includes('## 工作台'));
  assert.ok(md.includes('| a\\|b | c d | e\\|f | ✅ ok | g\\|h |'));

  const old = formatLessonAsMarkdown({
    title: '旧课',
    depth: 'L2',
    sections: [{ id: 's1', title: '块一', content: '正文' }],
    highlights: [{ sectionTitle: '块一', quote: 'q', note: 'n' }],
  });
  assert.ok(!old.includes('## 工作台'), 'lessons without a workbench keep the old markdown');
  assert.ok(old.includes('### 1. 块一'));
  assert.ok(old.includes('## 七、🟡 荧光笔圈选 / 疑惑清单'));

  const withNull = formatLessonAsMarkdown({ title: '空工作台', workbench: null });
  assert.ok(!withNull.includes('## 工作台'));
});

// ---------------------------------------------------------------------------
// old lessons
// ---------------------------------------------------------------------------

test('old lessons without workbench still read/build/save; saveWorkbench attaches one; no spurious archive', async (t) => {
  const { store, dirs } = await makeTempStore(t);
  const lessonsDir = path.join(dirs.dataDir, 'lessons');
  await fs.mkdir(lessonsDir, { recursive: true });
  // A v1.2-shaped lesson: every content field exists, only `workbench` is new.
  const oldLesson = {
    lessonId: 'legacy-wb',
    parentLessonId: null,
    branchAnchorQuote: '',
    branchAnchorSection: '',
    title: '旧课',
    projectType: '旧项目',
    depth: 'L3',
    circledPromptSummary: '',
    pitch: null,
    overview: null,
    sections: [{ id: 's1', title: '旧块', content: '旧正文' }],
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
  await fs.writeFile(path.join(lessonsDir, 'legacy-wb.json'), JSON.stringify(oldLesson, null, 2), 'utf8');
  const oldIndexRow = { lessonId: 'legacy-wb', title: '旧课', updatedAt: oldLesson.updatedAt, depth: 'L3' };
  await fs.writeFile(path.join(dirs.dataDir, 'index.json'), JSON.stringify([oldIndexRow], null, 2), 'utf8');

  const read = await store.readLesson('legacy-wb');
  assert.equal(read.workbench == null, true, 'old lesson has no forced workbench');
  assert.equal(read.title, '旧课');
  assert.equal(read.schemaVersion, 2);
  assert.equal(Array.isArray(read.sections), true);
  const state = await store.buildState('legacy-wb');
  assert.equal(state.currentLesson.title, '旧课');
  assert.equal(state.currentLesson.workbench == null, true);
  assert.deepEqual(await store.listLessonVersions('legacy-wb'), []);

  // saving with unchanged fields must not archive just because workbench goes undefined -> null
  await store.saveLesson({
    lessonId: 'legacy-wb',
    title: '旧课',
    depth: 'L3',
    sections: [{ id: 's1', title: '旧块', content: '旧正文' }],
  });
  assert.deepEqual(await store.listLessonVersions('legacy-wb'), [], 'undefined -> null workbench is not a content change');
  const afterSave = await store.readLesson('legacy-wb');
  assert.equal(afterSave.workbench, null);
  const idxAfterSave = (await store.readIndex()).find((r) => r.lessonId === 'legacy-wb');
  assert.equal(idxAfterSave.hasWorkbench, false);
  assert.equal(idxAfterSave.workbenchViewCount, 0);

  // saveWorkbench on the legacy lesson works and updates the summary
  const attached = await store.saveWorkbench('legacy-wb', sampleWorkbench());
  assert.equal(attached.warnings.length, 0);
  assert.equal(attached.workbench.views.length, 4);
  const idx = (await store.readIndex()).find((r) => r.lessonId === 'legacy-wb');
  assert.equal(idx.hasWorkbench, true);
  assert.equal(idx.workbenchViewCount, 4);
  assert.equal((await store.readLesson('legacy-wb')).workbench.title, '用户列表分页评审');
  assert.deepEqual(await store.listLessonVersions('legacy-wb'), [], 'attaching a workbench to an old lesson archives nothing');

  // a fresh store over the same data dir reads the attached workbench fine
  const store2 = createStore({ dataDir: dirs.dataDir, profilePath: dirs.profilePath, notesDir: dirs.notesDir });
  assert.equal((await store2.readLesson('legacy-wb')).workbench.views.length, 4);
  assert.equal((await store2.buildState('legacy-wb')).currentLesson.workbench.focus, 'obj-api');
});
