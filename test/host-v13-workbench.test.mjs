// v1.3：评审工作台工具（custom_learning_workbench）+ SKILL 章节 + 预算/版本断言。
// store.saveWorkbench 由 stub 提供，不依赖真实 store 实现。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply, buildTools, OK_OUTPUT, SKILL_BODY, VERSION } from '../lib/index.js';
import { measureToolChars, measureRegisterToolChars, TOTAL_BUDGET, EXPECTED_TOOLS } from './measure-tools.mjs';

const TOOL = 'custom_learning_workbench';
const TOOL_NAMES = [
  'custom_learning_render',
  'custom_learning_quick_note',
  'custom_learning_restate',
  'custom_learning_read_profile',
  'custom_learning_update_profile',
  'custom_learning_explain_terms',
  'custom_learning_update_section',
  'custom_learning_propose_profile',
  'custom_learning_request_start',
  'custom_learning_workbench',
  'custom_learning_framework',
];

function makeHarness(store) {
  const broadcasts = [];
  const sessions = [];
  const tools = buildTools({
    store,
    broadcastUpdate: (lessonId) => broadcasts.push(lessonId),
    onSession: (sid) => sessions.push(sid),
  });
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  return { tools, byName, broadcasts, sessions };
}

function sectionOf(title) {
  const marker = `\n## ${title}\n`;
  const start = SKILL_BODY.indexOf(marker);
  assert.ok(start >= 0, `SKILL_BODY 缺少章节：## ${title}`);
  const rest = SKILL_BODY.slice(start + marker.length);
  const next = rest.indexOf('\n## ');
  return next === -1 ? rest : rest.slice(0, next);
}

function assertIncludesAll(text, phrases, label) {
  for (const phrase of phrases) {
    assert.ok(text.includes(phrase), `${label} 缺少：${phrase}`);
  }
}

// ---------------------------------------------------------------------------
// 版本 / 工具清单 / 预算
// ---------------------------------------------------------------------------

test('VERSION 升到 1.5.0，第 10 个工具仍是 custom_learning_workbench（共 11 个）', () => {
  assert.equal(VERSION, '1.5.0');
  assert.equal(EXPECTED_TOOLS, 11);
  assert.equal(TOTAL_BUDGET, 6200);
  const { tools } = makeHarness({});
  assert.equal(tools.length, 11);
  assert.deepEqual(tools.map((t) => t.name), TOOL_NAMES);
  const def = tools[9];
  assert.equal(def.name, TOOL);
  assert.equal(def.output, OK_OUTPUT);
  assert.equal(typeof def.execute, 'function');
  assert.equal(def.description, '为一课挂/更新多视图评审工作台（流程/数据/依赖/验收）；规则见 skill。');
});

test('工具定义字符数在 6200 预算内（name→output 与 register 两种口径）', async (t) => {
  const source = await fs.readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
  const m = measureToolChars(source);
  const alt = measureRegisterToolChars(source);
  t.diagnostic(`name→output: total=${m.total}, register→output: total=${alt.total}, workbench=${m.tools.find((x) => x.name === TOOL)?.chars}`);
  assert.equal(m.count, 11);
  assert.equal(alt.count, 11);
  assert.deepEqual(m.tools.map((x) => x.name), TOOL_NAMES);
  assert.ok(m.tools.find((x) => x.name === TOOL)?.chars > 0);
  assert.ok(m.total <= TOTAL_BUDGET, `total ${m.total} > ${TOTAL_BUDGET}`);
  assert.ok(alt.total <= TOTAL_BUDGET, `register total ${alt.total} > ${TOTAL_BUDGET}`);
});

// ---------------------------------------------------------------------------
// schema 形状
// ---------------------------------------------------------------------------

test('custom_learning_workbench 参数：lessonId + workbench（必填）', () => {
  const { byName } = makeHarness({});
  const p = byName[TOOL].parameters;
  assert.equal(p.type, 'object');
  assert.deepEqual(p.required, ['lessonId', 'workbench']);
  assert.deepEqual(Object.keys(p.properties), ['lessonId', 'workbench']);
  assert.equal(p.properties.lessonId.type, 'string');

  const wb = p.properties.workbench;
  assert.equal(wb.type, 'object');
  assert.deepEqual(wb.required, ['title', 'views']);
  assert.deepEqual(Object.keys(wb.properties), ['title', 'question', 'focus', 'basis', 'objects', 'views']);
  for (const key of ['title', 'question', 'focus']) assert.equal(wb.properties[key].type, 'string');
  assert.equal(wb.properties.basis.type, 'string');
  assert.deepEqual(wb.properties.basis.enum, ['code', 'reference']);
  assert.ok(!wb.required.includes('basis'), 'basis 应为可选字段（默认 code）');
  assert.equal(wb.properties.objects.type, 'array');
  assert.equal(wb.properties.views.type, 'array');
});

test('workbench.objects / views 的关系：每个 view 只带自己 kind 的字段形状', () => {
  const { byName } = makeHarness({});
  const wb = byName[TOOL].parameters.properties.workbench;

  const objItem = wb.properties.objects.items;
  assert.equal(objItem.type, 'object');
  assert.deepEqual(objItem.required, ['id', 'label']);
  assert.deepEqual(Object.keys(objItem.properties), ['id', 'label', 'kind', 'detail', 'files']);
  for (const key of ['id', 'label', 'kind', 'detail']) assert.equal(objItem.properties[key].type, 'string');
  assert.equal(objItem.properties.files.type, 'array');
  assert.deepEqual(objItem.properties.files.items.required, ['label', 'uri']);
  assert.deepEqual(Object.keys(objItem.properties.files.items.properties), ['label', 'uri']);

  const viewItem = wb.properties.views.items;
  assert.equal(viewItem.type, 'object');
  assert.deepEqual(viewItem.required, ['id', 'kind']);
  assert.deepEqual(Object.keys(viewItem.properties), ['id', 'kind', 'title', 'question', 'steps', 'entities', 'nodes', 'edges', 'rows']);
  assert.deepEqual(viewItem.properties.kind.enum, ['flow', 'data', 'deps', 'review']);
  for (const key of ['steps', 'entities', 'nodes', 'edges', 'rows']) assert.equal(viewItem.properties[key].type, 'array');
  assert.equal(viewItem.properties.nodes.items.type, 'string');
});

test('flow.steps / data.entities / deps.edges / review.rows 的必填与枚举', () => {
  const { byName } = makeHarness({});
  const viewItem = byName[TOOL].parameters.properties.workbench.properties.views.items;

  const step = viewItem.properties.steps.items;
  assert.deepEqual(step.required, ['id', 'label']);
  assert.deepEqual(Object.keys(step.properties), ['id', 'label', 'detail', 'objectId', 'reads', 'writes', 'risk']);
  for (const key of ['reads', 'writes']) {
    assert.equal(step.properties[key].type, 'array');
    assert.equal(step.properties[key].items.type, 'string');
  }

  const entity = viewItem.properties.entities.items;
  assert.deepEqual(entity.required, ['id', 'name']);
  assert.deepEqual(Object.keys(entity.properties), ['id', 'name', 'store', 'objectId', 'ops']);
  const op = entity.properties.ops.items;
  assert.deepEqual(op.required, ['act']);
  assert.deepEqual(Object.keys(op.properties), ['act', 'where', 'scope', 'scale', 'risk']);
  for (const key of ['act', 'where', 'scope', 'scale', 'risk']) assert.equal(op.properties[key].type, 'string');

  const edge = viewItem.properties.edges.items;
  assert.deepEqual(edge.required, ['from', 'to']);
  assert.deepEqual(Object.keys(edge.properties), ['from', 'to', 'kind', 'label']);

  const row = viewItem.properties.rows.items;
  assert.deepEqual(row.required, ['id', 'requirement', 'verdict']);
  assert.deepEqual(Object.keys(row.properties), ['id', 'requirement', 'result', 'process', 'verdict', 'testIdea', 'objectId']);
  assert.deepEqual(row.properties.verdict.enum, ['ok', 'risk', 'unverified']);
  for (const key of ['testIdea', 'objectId', 'result', 'process']) assert.equal(row.properties[key].type, 'string');
});

// ---------------------------------------------------------------------------
// execute
// ---------------------------------------------------------------------------

test('execute 成功：调 store.saveWorkbench、广播、返回视图/对象计数与 warnings', async () => {
  const calls = [];
  const store = {
    async saveWorkbench(lessonId, workbench) {
      calls.push([lessonId, workbench]);
      return {
        workbench: {
          views: [{ id: 'v-flow' }, { id: 'v-data' }, { id: 'v-review' }],
          objects: [{ id: 'obj-ui' }, { id: 'obj-api' }],
        },
        warnings: ['第 2 个视图 kind 非法，已丢弃', '行 q9 的 verdict 非法，已改为 unverified'],
      };
    },
  };
  const h = makeHarness(store);
  const workbench = {
    title: '分页评审',
    question: '每页 20 条是结果对还是过程对？',
    objects: [{ id: 'obj-ui', label: '用户列表页', kind: 'ui' }, { id: 'obj-api', label: 'GET /api/users', kind: 'api' }],
    views: [{ id: 'v-flow', kind: 'flow', title: '流程', steps: [{ id: 's1', label: '点下一页' }] }],
  };
  const res = await h.byName[TOOL].execute({ lessonId: 'lesson-9', workbench }, { agent: { id: 'sess-wb' } });
  assert.deepEqual(res, {
    ok: true,
    text: '已更新工作台：3 个视图、2 个对象\n提示：第 2 个视图 kind 非法，已丢弃；行 q9 的 verdict 非法，已改为 unverified',
  });
  assert.deepEqual(calls, [['lesson-9', workbench]]);
  assert.deepEqual(h.broadcasts, ['lesson-9']);
  assert.deepEqual(h.sessions, ['sess-wb']);
});

test('execute 成功但无 warnings：不追加提示；warnings 非数组忽略；空 workbench 回退 0', async () => {
  const calls = [];
  const store = {
    async saveWorkbench(lessonId, workbench) {
      calls.push([lessonId, workbench]);
      if (lessonId === 'lesson-1') return { workbench: { views: [{ id: 'v1' }], objects: [{ id: 'o1' }] }, warnings: [] };
      if (lessonId === 'lesson-2') return { workbench: { views: [], objects: [] }, warnings: 'not-an-array' };
      return {};
    },
  };
  const h = makeHarness(store);

  const one = await h.byName[TOOL].execute({ lessonId: 'lesson-1', workbench: { title: 't', views: [] } }, {});
  assert.equal(one.ok, true);
  assert.equal(one.text, '已更新工作台：1 个视图、1 个对象');
  assert.ok(!one.text.includes('提示：'));

  const two = await h.byName[TOOL].execute({ lessonId: 'lesson-2' }, {});
  assert.equal(two.ok, true);
  assert.equal(two.text, '已更新工作台：0 个视图、0 个对象');
  assert.deepEqual(calls[1], ['lesson-2', {}]);

  const three = await h.byName[TOOL].execute({ lessonId: 'lesson-3' }, { sessionId: 'sess-x' });
  assert.equal(three.ok, true);
  assert.equal(three.text, '已更新工作台：0 个视图、0 个对象');
  assert.deepEqual(calls[2], ['lesson-3', {}]);
  assert.deepEqual(h.broadcasts, ['lesson-1', 'lesson-2', 'lesson-3']);
});

test('execute 异常：ok:false、返回失败原因、不广播（会话仍记录）', async () => {
  const store = {
    async saveWorkbench() {
      throw new Error('Lesson not found: lesson-x');
    },
  };
  const h = makeHarness(store);
  const res = await h.byName[TOOL].execute({ lessonId: 'lesson-x', workbench: { title: 't', views: [] } }, { agent: { id: 'sess-e' } });
  assert.deepEqual(res, { ok: false, text: '更新工作台失败：Lesson not found: lesson-x' });
  assert.deepEqual(h.broadcasts, []);
  assert.deepEqual(h.sessions, ['sess-e']);
});

test('execute 异常：非 Error 抛出也转成文本', async () => {
  const store = {
    async saveWorkbench() {
      throw '磁盘只读';
    },
  };
  const h = makeHarness(store);
  const res = await h.byName[TOOL].execute({ lessonId: 'lesson-x', workbench: {} }, {});
  assert.equal(res.ok, false);
  assert.equal(res.text, '更新工作台失败：磁盘只读');
  assert.deepEqual(h.broadcasts, []);
});

// ---------------------------------------------------------------------------
// SKILL_BODY
// ---------------------------------------------------------------------------

test('SKILL_BODY：新增 ## 工作台，位于「开课深度」之后、「画像读取」之前', () => {
  const wbAt = SKILL_BODY.indexOf('\n## 工作台\n');
  const depthAt = SKILL_BODY.indexOf('\n## 开课深度\n');
  const readAt = SKILL_BODY.indexOf('\n## 画像读取\n');
  assert.ok(wbAt > depthAt && depthAt >= 0, '工作台应在开课深度之后');
  assert.ok(readAt > wbAt, '工作台应在画像读取之前');
  assert.ok(sectionOf('工作台').trim().length > 100);
});

test('SKILL_BODY：工作台触发、生成规则与上限', () => {
  assertIncludesAll(
    sectionOf('工作台'),
    [
      '用工作台', '评审视角', '看实现有没有问题', '实现对不对', '结果对过程对不对',
      '生成前先确认真实代码是否可读', '开发者窗口', '直接用上下文写工作台', '不必重新通读', '定点核对',
      '才读关键文件/接口/测试', '不编造数据量', '待确认',
      'objects', 'ui/api/service/function/file/table/store/external', '真实路径',
      '每个 view 只回答一个 review 问题',
      'reads/writes/risk', 'scope/scale',
      'calls/reads/writes/depends/affects',
      'requirement/result/process/verdict/testIdea',
      '结果对', '过程不对', '全量数据传到前端再切片', '必须标 risk 并写 testIdea',
      '没证据标 unverified', 'ok 需结果与过程都有依据',
      'custom_learning_workbench',
      '默认不自动为每课生成',
      'objects≤30', 'views≤6', 'steps≤24', 'entities≤16', 'edges≤60', 'rows≤20',
    ],
    '工作台'
  );
});

test('SKILL_BODY：识别【生成代码辅助理解】/【生成项目验收】/【项目验收·补测试】三条控件消息，并兼容旧 token', () => {
  const section = sectionOf('工作台');
  assertIncludesAll(
    section,
    [
      '【生成代码辅助理解】请为《…》（lessonId: …）…只更新 flow / data / deps 视图，不要生成或改动 review 视图…调用 custom_learning_workbench 写回。',
      '【生成项目验收】请为《…》（lessonId: …）…输出 review 视图（需求｜结果等价｜过程等价｜判定｜建议测试）…只更新 review 视图…',
      '【项目验收·补测试】lessonId=…；发现：…',
      '把发现转成一条自动化测试/验证要求',
      '能改代码就跑起来并补进项目',
      '更新对应行/判定',
      '同 id 合并',
      '旧 `【生成工作台】` 视为同时要代码辅助理解 + 项目验收',
      '按旧规则生成 flow/data/deps/review 四类',
      '旧 `【工作台·补测试】` 同【项目验收·补测试】',
    ],
    '工作台消息识别'
  );
});

test('SKILL_BODY：工作台三视角/验收分块与写法要求（v1.4 模块拆分）', () => {
  const section = sectionOf('工作台');
  assertIncludesAll(
    section,
    [
      '流程 / 数据 / 依赖 是「理解代码」的三个固定视角（kind: flow/data/deps）',
      '验收（kind: review）是单独一块',
      '别把验收写成别的 kind',
      '也别把数据/依赖内容塞进 flow',
      '同一视角可有多个视图',
      'view.title 写清具体对象或版本',
      '595 版：亮度怎么变成 64 位开关',
      '视角名由 kind 决定',
      '界面以「代码辅助理解」（流程/数据/依赖）与「项目验收」（review）为两个独立标签',
      '组成独立模块「代码辅助理解」',
      '验收（kind: review）是单独一块、独立模块「项目验收」（只更新 review）',
      '每个视角建议 1–3 个视图',
      'label 用动词短语（≤12 字',
      '读一帧特征',
      '更新亮度缓冲',
      'detail 用 1–2 句大白话',
      '「坑」放 risk，别混进 detail',
      '「表 / 数组 / 缓冲区」级',
      '别把每列拆成一个 entity',
      'where+scope+scale',
      '只留真正的影响关系',
      '谁依赖谁、谁读谁、谁写谁',
      '边别堆太多',
    ],
    '工作台写法'
  );
  // 验收 rows 仍保持 要求/结果/过程/判定/建议测试 五段式
  assert.match(section, /review：rows 写 requirement\/result\/process\/verdict\/testIdea/);
});

// ---------------------------------------------------------------------------
// whenToUse
// ---------------------------------------------------------------------------

test('apply()：whenToUse 追加工作台关键词，并保留既有触发词', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v13-skill-'));
  try {
    const captured = { tools: new Map(), skills: [], routes: [], disposers: [] };
    const ctx = {
      effect(fn) {
        const dispose = fn();
        captured.disposers.push(dispose);
        return dispose;
      },
      tools: {
        register(def) {
          captured.tools.set(def.name, def);
          return () => {};
        },
      },
      skills: {
        register(def) {
          captured.skills.push(def);
          return () => {};
        },
      },
      webServer: {
        register(opts) {
          captured.routes.push(opts);
          return () => {};
        },
      },
      get() {
        return undefined;
      },
    };
    const root = {
      inject(_deps, cb) {
        cb(ctx);
      },
      get() {
        return undefined;
      },
    };

    apply(root, {
      dataDir: path.join(tmpRoot, 'data'),
      profilePath: path.join(tmpRoot, 'gemini', 'learner-profile.md'),
      notesDir: path.join(tmpRoot, 'gemini', 'notes'),
    });

    assert.equal(captured.tools.size, 11);
    assert.ok(captured.tools.has(TOOL));
    assert.equal(captured.skills.length, 1);
    const skill = captured.skills[0];
    assert.equal(skill.content, SKILL_BODY);
    for (const keyword of ['工作台', '代码辅助理解', '项目验收', '评审视角', '实现对不对', '结果对过程对不对']) {
      assert.ok(skill.whenToUse.includes(keyword), `whenToUse 缺少：${keyword}`);
    }
    for (const keyword of ['定制化学习', '知识地图', '术语点查', '展开模块', '画像精简', '复述']) {
      assert.ok(skill.whenToUse.includes(keyword), `whenToUse 丢了既有触发词：${keyword}`);
    }

    for (const dispose of captured.disposers.reverse()) {
      if (typeof dispose === 'function') dispose();
    }
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
