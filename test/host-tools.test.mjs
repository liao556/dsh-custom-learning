import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { buildTools, OK_OUTPUT, VERSION } from '../lib/index.js';
import { measureToolChars, measureRegisterToolChars, RENDER_BUDGET, TOTAL_BUDGET, EXPECTED_TOOLS } from './measure-tools.mjs';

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

const PROFILE_CATEGORIES = ['skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits', 'history'];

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

function buildProfile() {
  const skills = Array.from({ length: 60 }, (_, i) => ({
    domain: `领域${i + 1}`,
    level: '熟悉',
    notes: `说明 ${i + 1}`,
  }));
  skills[0] = { domain: 'AI 基础', level: '熟练', notes: '上下文窗口与缓存' };
  skills[1] = { domain: 'ＡＢＣ 工具', level: '入门', notes: '全角测试' };
  return {
    defaultDepth: 'L2 原理通俗版',
    defaultStepMode: 'step',
    createdAt: '2026-01-01',
    updatedAt: '2026-01-02',
    skills,
    projects: [{ name: 'Demo 项目', detail: '把 PDF 拆成卡片' }],
    sources: [{ date: '2026-01-01', type: '视频', title: 'B站：上下文窗口科普', takeaways: '窗口有限' }],
    mastered: [{ date: '2026-01-02', domain: 'AI', concept: 'Token', intuition: '模型读的字块' }],
    weaknesses: ['注意力机制', '量化'],
    habits: ['先给例子再讲原理', '一次别超过 5 条要点'],
    history: ['2026-01-01｜《课程》｜lesson-1'],
  };
}

const USAGE_SAMPLE = {
  lessons: 2,
  depths: { L1: 0, L2: 1, L3: 1, L4: 0 },
  branches: 1,
  restates: 2,
  quickNotes: 1,
  termNotes: 3,
  highlights: 1,
  workbenches: 1,
};

function profileStore(overrides = {}) {
  const profile = buildProfile();
  const archiveCounts = { skills: 2, projects: 0, sources: 1, mastered: 0, weaknesses: 0, habits: 1, history: 3 };
  return {
    profilePath: 'C:/tmp/cl-test/learner-profile.md',
    archivePath: 'C:/tmp/cl-test/data/profile/archive.md',
    readProfile: async () => profile,
    computeUsageStats: async () => USAGE_SAMPLE,
    buildState: async () => ({
      profile,
      profileStats: {
        counts: {
          skills: profile.skills.length,
          projects: profile.projects.length,
          sources: profile.sources.length,
          mastered: profile.mastered.length,
          weaknesses: profile.weaknesses.length,
          habits: profile.habits.length,
          history: profile.history.length,
        },
        bytes: 2048,
        archiveCounts,
        lastCompactAt: null,
        overThreshold: [],
      },
    }),
    ...overrides,
  };
}

// ---------------------------------------------------------------------------
// 定义与预算
// ---------------------------------------------------------------------------

test('注册 11 个工具，全部沿用 OK_OUTPUT', () => {
  const { tools } = makeHarness({});
  assert.deepEqual(tools.map((t) => t.name), TOOL_NAMES);
  assert.equal(tools.length, 11);
  for (const tool of tools) {
    assert.equal(tool.output, OK_OUTPUT, `${tool.name} 应沿用 OK_OUTPUT`);
    assert.equal(typeof tool.execute, 'function');
    assert.ok(tool.description.length > 0);
    assert.equal(tool.parameters.type, 'object');
  }
  assert.deepEqual(OK_OUTPUT.render({}, { text: 'hello' }), [{ type: 'text', text: 'hello' }]);
  assert.equal(OK_OUTPUT.render({}, null)[0].text, '');
  assert.deepEqual(OK_OUTPUT.schema.required, ['ok', 'text']);
});

test('工具定义源码字符数达标（CONTRACT §3.3）', async (t) => {
  const source = await fs.readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
  const m = measureToolChars(source);
  const alt = measureRegisterToolChars(source);
  t.diagnostic(`name→output: render=${m.render}, total=${m.total}, tools=${m.count}`);
  t.diagnostic(`register({→output: render=${alt.render}, total=${alt.total}, tools=${alt.count}`);
  for (const tool of m.tools) t.diagnostic(`${tool.name}: ${tool.chars}`);
  assert.equal(m.count, EXPECTED_TOOLS);
  assert.equal(alt.count, EXPECTED_TOOLS);
  assert.deepEqual(m.tools.map((x) => x.name), TOOL_NAMES);
  assert.ok(m.render <= RENDER_BUDGET, `render ${m.render} > ${RENDER_BUDGET}`);
  assert.ok(m.total <= TOTAL_BUDGET, `total ${m.total} > ${TOTAL_BUDGET}`);
  // 更保守口径（从 register({ 起算）也必须达标
  assert.ok(alt.render <= RENDER_BUDGET, `register render ${alt.render} > ${RENDER_BUDGET}`);
  assert.ok(alt.total <= TOTAL_BUDGET, `register total ${alt.total} > ${TOTAL_BUDGET}`);
});

test('新增工具 description 与契约一致', () => {
  const { byName } = makeHarness({});
  assert.equal(
    byName.custom_learning_explain_terms.description,
    '把阅读器查词的语境解释写回为可点击术语卡，一次 1–5 个词。'
  );
  assert.equal(
    byName.custom_learning_update_section.description,
    '把某一模块按需展开/更新并写回阅读器（只动这一块）。'
  );
  assert.equal(
    byName.custom_learning_propose_profile.description,
    '生成「知识地图精简草稿」供用户在右侧审核（可含接受习惯 habits）；只写草稿，不改档案。'
  );
  assert.equal(
    byName.custom_learning_read_profile.description,
    '读取真实知识地图，返回精简 JSON（含接受习惯 habits 与自动统计 usageStats；topic 过滤、limit 截断，默认 20，1–50）。'
  );
  assert.equal(
    byName.custom_learning_framework.description,
    '读取/新建/更新/删除学习框架（教学法模板）；规则见 skill。'
  );
});

test('render 参数：budget、sections content 可选 + summary、required 收紧', () => {
  const { byName } = makeHarness({});
  const p = byName.custom_learning_render.parameters;
  assert.deepEqual(p.required, ['title']);
  assert.deepEqual(p.properties.budget.enum, ['lean', 'standard', 'deep']);
  assert.equal(p.properties.budget.description, '内容预算，默认 standard');

  const sections = p.properties.sections;
  assert.equal(sections.type, 'array');
  const sec = sections.items;
  assert.deepEqual(sec.required, ['id', 'title']);
  assert.equal(sec.properties.content.type, 'string');
  assert.equal(sec.properties.summary.type, 'string');
  assert.match(sec.properties.summary.description, /≤60/);
  for (const key of ['badge', 'analogy', 'visualSteps', 'keyPoints', 'fileLinks']) {
    assert.ok(sec.properties[key], `sections 项应保留 ${key}`);
  }

  assert.deepEqual(p.properties.pitch.required, ['painPoint', 'whatItDoes', 'highlights']);
  assert.deepEqual(p.properties.overview.required, ['oneLiner']);
  assert.deepEqual(p.properties.principlesTable.items.required, ['principle', 'application']);
  assert.deepEqual(p.properties.decisions.items.required, ['title', 'chosen', 'alternative', 'tradeOff']);
  assert.deepEqual(p.properties.glossary.items.required, ['term', 'intuition', 'whyNeeded', 'whereUsed']);
  for (const key of ['lessonId', 'parentLessonId', 'branchAnchorQuote', 'branchAnchorSection', 'projectType', 'frameworkId', 'depth', 'circledPromptSummary']) {
    assert.ok(p.properties[key], `render 应保留 ${key}`);
  }
});

test('read_profile / update_profile 参数扩展', () => {
  const { byName } = makeHarness({});
  const read = byName.custom_learning_read_profile.parameters;
  assert.equal(read.properties.topic.type, 'string');
  assert.equal(read.properties.limit.type, 'number');

  const up = byName.custom_learning_update_profile.parameters.properties;
  for (const key of ['addSkill', 'removeSkillDomain', 'addProject', 'removeProjectName', 'addSource', 'removeSourceTitle', 'addMastered', 'removeMasteredConcept', 'addWeakness', 'removeWeakness', 'addHabit', 'removeHabit']) {
    assert.ok(up[key], `update_profile 应保留 ${key}`);
  }
  assert.equal(up.addHabit.type, 'string');
  assert.equal(up.removeHabit.type, 'string');
  const expected = {
    replaceSkills: ['domain', 'level'],
    replaceProjects: ['name'],
    replaceSources: ['type', 'title'],
    replaceMastered: ['domain', 'concept', 'intuition'],
  };
  for (const [key, required] of Object.entries(expected)) {
    assert.equal(up[key].type, 'array', `${key} 应为数组`);
    assert.equal(up[key].items.type, 'object');
    assert.deepEqual(up[key].items.required, required);
  }
  assert.equal(up.replaceSkills.items.properties.notes.type, 'string');
  assert.equal(up.replaceSources.items.properties.date.type, 'string');
});

test('explain_terms / update_section / propose_profile 参数形状', () => {
  const { byName } = makeHarness({});
  const explain = byName.custom_learning_explain_terms.parameters;
  assert.deepEqual(explain.required, ['lessonId', 'items']);
  assert.equal(explain.properties.items.type, 'array');
  assert.equal(explain.properties.items.minItems, 1);
  assert.equal(explain.properties.items.maxItems, 5);
  const termItem = explain.properties.items.items;
  assert.deepEqual(termItem.required, ['term', 'answer']);
  for (const key of ['term', 'answer', 'context', 'sectionId', 'parentId']) {
    assert.equal(termItem.properties[key].type, 'string');
  }

  const upd = byName.custom_learning_update_section.parameters;
  assert.deepEqual(upd.required, ['lessonId', 'section']);
  assert.deepEqual(upd.properties.section.required, ['id', 'title', 'content']);
  for (const key of ['badge', 'analogy', 'visualSteps', 'keyPoints', 'fileLinks']) {
    assert.ok(upd.properties.section.properties[key], `update_section.section 应保留 ${key}`);
  }

  const propose = byName.custom_learning_propose_profile.parameters;
  assert.equal(propose.required, undefined);
  assert.deepEqual(Object.keys(propose.properties), ['summary', 'skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits']);
  assert.equal(propose.properties.summary.type, 'string');
  assert.equal(propose.properties.skills.items.properties.domain.type, 'string');
  assert.equal(propose.properties.projects.items.properties.name.type, 'string');
  assert.equal(propose.properties.sources.items.properties.title.type, 'string');
  assert.equal(propose.properties.mastered.items.properties.concept.type, 'string');
  assert.equal(propose.properties.weaknesses.items.type, 'string');
  assert.equal(propose.properties.habits.type, 'array');
  assert.equal(propose.properties.habits.items.type, 'string');
  assert.ok(!(propose.required || []).includes('habits'), 'habits 应为可选字段');
});

test('propose_profile 草稿条目带 confidence/evidence/basis（仅草稿；update_profile 不共享）', () => {
  const { byName } = makeHarness({});
  const draft = byName.custom_learning_propose_profile.parameters.properties;
  for (const key of ['skills', 'projects', 'sources', 'mastered']) {
    const item = draft[key].items;
    assert.equal(item.type, 'object');
    assert.equal(item.properties.confidence.type, 'string');
    assert.deepEqual(item.properties.confidence.enum, ['low', 'medium', 'high']);
    assert.equal(item.properties.evidence.type, 'string');
    assert.equal(item.properties.basis.type, 'string');
    assert.deepEqual(item.properties.basis.enum, ['self', 'pasted', 'ai']);
    for (const meta of ['confidence', 'evidence', 'basis']) {
      assert.ok(!(item.required || []).includes(meta), `${key} 的 ${meta} 必须可选`);
    }
  }
  // 原有 required 不变
  assert.deepEqual(draft.skills.items.required, ['domain', 'level']);
  assert.deepEqual(draft.projects.items.required, ['name']);
  assert.deepEqual(draft.sources.items.required, ['type', 'title']);
  assert.deepEqual(draft.mastered.items.required, ['domain', 'concept', 'intuition']);
  // 共享 schema 不被污染：update_profile 的增/改条目都不带这三个字段
  const upd = byName.custom_learning_update_profile.parameters.properties;
  for (const key of ['addSkill', 'addProject', 'addSource', 'addMastered', 'replaceSkills', 'replaceProjects', 'replaceSources', 'replaceMastered']) {
    const item = upd[key].items || upd[key];
    for (const meta of ['confidence', 'evidence', 'basis']) {
      assert.equal(item.properties[meta], undefined, `update_profile.${key} 不应带 ${meta}`);
    }
  }
});

test('propose_profile：草稿条目的 confidence/evidence/basis 原样透传给 store.saveProfileDraft', async () => {
  const calls = [];
  const h = makeHarness({
    async saveProfileDraft(args) {
      calls.push(args);
      return { ok: true };
    },
  });
  const args = {
    summary: '画像推断草稿',
    skills: [{ domain: 'Node.js', level: '熟练', notes: '自述', confidence: 'high', evidence: '我写过 Node 脚本', basis: 'self' }],
    projects: [{ name: 'Demo', detail: '拆卡片', confidence: 'low', evidence: '我贴过一段文档', basis: 'pasted' }],
    sources: [{ type: '对话', title: '自述', takeaways: '零基础', confidence: 'medium', evidence: '我没怎么用过', basis: 'self' }],
    mastered: [{ domain: 'AI', concept: 'Token', intuition: '模型读的字块', confidence: 'low', evidence: 'AI 推测', basis: 'ai' }],
    weaknesses: ['量化'],
  };
  const res = await h.byName.custom_learning_propose_profile.execute(args, {});
  assert.equal(res.ok, true);
  assert.deepEqual(calls, [args]);
  assert.equal(calls[0].skills[0].basis, 'self');
  assert.equal(calls[0].mastered[0].confidence, 'low');
});

// ---------------------------------------------------------------------------
// execute：原有工具
// ---------------------------------------------------------------------------

test('render：保存、广播、会话记忆，返回课程/分支文本并带 warnings', async () => {
  const calls = [];
  const store = {
    async saveLesson(args) {
      calls.push(args);
      return {
        lesson: { lessonId: args.lessonId || 'lesson-7', title: args.title, parentLessonId: args.parentLessonId || null },
        warnings: ['lean 预算下 sections 建议 ≤4 块（当前 5 块）'],
      };
    },
  };
  const h = makeHarness(store);
  const args = { title: '课程七', lessonId: 'lesson-7', budget: 'lean', sections: [{ id: 's1', title: '块', summary: '占位' }] };
  const res = await h.byName.custom_learning_render.execute(args, { agent: { id: 'sess-1' } });

  assert.equal(res.ok, true);
  assert.match(res.text, /^已在右侧「定制化学习」打开课程：《课程七》（lessonId: lesson-7，默认逐块精读）。/);
  assert.match(res.text, /提示：lean 预算下 sections 建议 ≤4 块（当前 5 块）/);
  assert.deepEqual(calls, [args]);
  assert.deepEqual(h.broadcasts, ['lesson-7']);
  assert.deepEqual(h.sessions, ['sess-1']);
});

test('render：分支精讲文本 + 无 warnings 时不追加提示', async () => {
  const store = {
    async saveLesson(args) {
      return { lesson: { lessonId: args.lessonId || 'branch-1', title: '分支课', parentLessonId: 'lesson-1' }, warnings: [] };
    },
  };
  const h = makeHarness(store);
  const res = await h.byName.custom_learning_render.execute(
    { title: '分支课', parentLessonId: 'lesson-1', branchAnchorQuote: '上下文', lessonId: 'branch-1' },
    { sessionId: 'sess-2' }
  );
  assert.equal(res.ok, true);
  assert.match(res.text, /^已在右侧「定制化学习」打开分支精讲：《分支课》（lessonId: branch-1，父课程: lesson-1）。$/);
  assert.ok(!res.text.includes('提示：'));
  assert.deepEqual(h.broadcasts, ['branch-1']);
  assert.deepEqual(h.sessions, ['sess-2']);
});

test('quick_note / restate：行为保持不变', async () => {
  const qnCalls = [];
  const rsCalls = [];
  const longQuote = '这是一段足够长的引用文本用来验证秒懂批注的二十四字截断逻辑';
  const store = {
    async addQuickNote(args) {
      qnCalls.push(args);
      return { entry: { quote: longQuote } };
    },
    async recordRestateFeedback(args) {
      rsCalls.push(args);
      return { entry: {} };
    },
  };
  const h = makeHarness(store);
  const qn = await h.byName.custom_learning_quick_note.execute(
    { lessonId: 'lesson-1', sectionId: 'sec-1', sectionTitle: '模块一', quote: 'q', answer: 'a' },
    { agent: { id: 'sess-1' } }
  );
  assert.equal(qn.ok, true);
  assert.equal(qn.text, `已原地贴上秒懂批注：「${longQuote.slice(0, 24)}」`);
  assert.ok(longQuote.length > 24);
  assert.deepEqual(qnCalls[0].lessonId, 'lesson-1');
  assert.deepEqual(h.broadcasts, ['lesson-1']);

  const rs = await h.byName.custom_learning_restate.execute(
    {
      lessonId: 'lesson-1', sectionId: 'sec-2', sectionTitle: '模块二', userRestatement: '我的理解', verdict: 'partial',
      whatIsRight: ['a'], whatIsMissing: ['b'], userModelNodes: [{ label: 'x' }], completeModelNodes: [{ label: 'y', status: 'covered' }],
    },
    { agent: { id: 'sess-1' } }
  );
  assert.equal(rs.ok, true);
  assert.equal(rs.text, '已将复述诊断与双图对比渲染到「模块二」（判定：partial）。');
  assert.deepEqual(rsCalls[0].lessonId, 'lesson-1');
  assert.deepEqual(h.broadcasts, ['lesson-1', 'lesson-1']);
  assert.deepEqual(h.sessions, ['sess-1', 'sess-1']);
});

// ---------------------------------------------------------------------------
// execute：新增工具
// ---------------------------------------------------------------------------

test('explain_terms：写回术语卡、广播并拼接 warnings', async () => {
  const calls = [];
  const items = [
    { term: '上下文窗口', answer: '模型一次能看的字数上限', context: '窗口有限', sectionId: 'sec-2' },
    { term: 'Token', answer: '模型读的字块', context: '一个字块', parentId: 'tm-1' },
  ];
  const store = {
    async upsertTermNotes(lessonId, itemsArg) {
      calls.push([lessonId, itemsArg]);
      return { added: 2, updated: 1, warnings: [], lesson: {} };
    },
  };
  const h = makeHarness(store);
  const res = await h.byName.custom_learning_explain_terms.execute({ lessonId: 'lesson-1', items }, { agent: { id: 'sess-3' } });
  assert.equal(res.ok, true);
  assert.equal(res.text, '已保存术语卡 2 张（更新 1）');
  assert.deepEqual(calls, [['lesson-1', items]]);
  assert.deepEqual(h.broadcasts, ['lesson-1']);
  assert.deepEqual(h.sessions, ['sess-3']);
});

test('explain_terms：warnings 附加到文本；异常返回 ok:false 且不广播', async () => {
  let shouldThrow = false;
  const store = {
    async upsertTermNotes() {
      if (shouldThrow) throw new Error('items 必须为 1–5 个');
      return { added: 1, updated: 0, warnings: ['第 1 条 answer 超长，已截断'], lesson: {} };
    },
  };
  const h = makeHarness(store);
  const ok = await h.byName.custom_learning_explain_terms.execute(
    { lessonId: 'lesson-1', items: [{ term: '术语', answer: 'x', sectionId: 'sec-1' }] },
    {}
  );
  assert.equal(ok.ok, true);
  assert.ok(ok.text.startsWith('已保存术语卡 1 张（更新 0）'));
  assert.match(ok.text, /第 1 条 answer 超长，已截断/);
  assert.deepEqual(h.broadcasts, ['lesson-1']);

  shouldThrow = true;
  const fail = await h.byName.custom_learning_explain_terms.execute({ lessonId: 'lesson-1', items: [] }, {});
  assert.equal(fail.ok, false);
  assert.equal(fail.text, '保存术语卡失败：items 必须为 1–5 个');
  assert.deepEqual(h.broadcasts, ['lesson-1']);
});

test('update_section：只写一块并返回模块标题', async () => {
  const calls = [];
  const store = {
    async updateSection(lessonId, section) {
      calls.push([lessonId, section]);
      return { lesson: { sections: [{ id: 'sec-2', title: '新标题' }] }, created: false, warnings: [] };
    },
  };
  const h = makeHarness(store);
  const section = { id: 'sec-2', title: '旧标题', content: '更新后的正文' };
  const res = await h.byName.custom_learning_update_section.execute({ lessonId: 'lesson-1', section }, { agent: { id: 'sess-4' } });
  assert.equal(res.ok, true);
  assert.equal(res.text, '已更新模块「新标题」');
  assert.deepEqual(calls, [['lesson-1', section]]);
  assert.deepEqual(h.broadcasts, ['lesson-1']);
  assert.deepEqual(h.sessions, ['sess-4']);
});

test('update_section：warnings/标题回退/异常', async () => {
  let mode = 'warn';
  const store = {
    async updateSection() {
      if (mode === 'throw') throw new Error('section.content 不能为空');
      return { lesson: { sections: [] }, warnings: ['content 超过 600 字，已截断'] };
    },
  };
  const h = makeHarness(store);
  const section = { id: 'sec-3', title: '原标题', content: 'x'.repeat(10) };
  const warn = await h.byName.custom_learning_update_section.execute({ lessonId: 'lesson-1', section }, {});
  assert.equal(warn.ok, true);
  assert.ok(warn.text.startsWith('已更新模块「原标题」'));
  assert.match(warn.text, /content 超过 600 字，已截断/);
  assert.deepEqual(h.broadcasts, ['lesson-1']);

  mode = 'throw';
  const fail = await h.byName.custom_learning_update_section.execute({ lessonId: 'lesson-1', section }, {});
  assert.equal(fail.ok, false);
  assert.equal(fail.text, '更新模块失败：section.content 不能为空');
  assert.equal(h.broadcasts.length, 1);
});

test('propose_profile：只写草稿、广播、返回固定提示', async () => {
  const calls = [];
  const store = {
    async saveProfileDraft(args) {
      calls.push(args);
      return { id: 'draft-1', createdAt: '2026-12-20T00:00:00.000Z', ...args };
    },
  };
  const h = makeHarness(store);
  const args = {
    summary: '合并重复项',
    skills: [{ domain: 'AI', level: '熟练', notes: '上下文窗口' }],
    weaknesses: ['量化'],
  };
  const res = await h.byName.custom_learning_propose_profile.execute(args, { agent: { id: 'sess-5' } });
  assert.equal(res.ok, true);
  assert.equal(res.text, '已生成画像精简草稿，请在右侧「知识地图」预览并确认。');
  assert.deepEqual(calls, [args]);
  assert.equal(h.broadcasts.length, 1);
  assert.equal(h.broadcasts[0], null);
  assert.deepEqual(h.sessions, ['sess-5']);
});

test('propose_profile：异常返回 ok:false 且不广播', async () => {
  const store = {
    async saveProfileDraft() {
      throw new Error('草稿写入失败');
    },
  };
  const h = makeHarness(store);
  const res = await h.byName.custom_learning_propose_profile.execute({ summary: 'x' }, {});
  assert.equal(res.ok, false);
  assert.equal(res.text, '生成画像草稿失败：草稿写入失败');
  assert.deepEqual(h.broadcasts, []);
});

// ---------------------------------------------------------------------------
// execute：read_profile 紧凑 JSON
// ---------------------------------------------------------------------------

test('read_profile：默认 limit=20、结构固定、counts 不受过滤影响', async () => {
  const h = makeHarness(profileStore());
  const res = await h.byName.custom_learning_read_profile.execute({}, { agent: { id: 'sess-6' } });
  assert.equal(res.ok, true);
  assert.ok(res.text.startsWith('{'));
  assert.ok(!res.text.includes('档案路径'));
  assert.ok(!res.text.includes('## '));
  const payload = JSON.parse(res.text);

  assert.deepEqual(Object.keys(payload), [
    'defaultDepth', 'defaultStepMode', 'counts', 'archiveCounts',
    'skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits', 'history',
    'truncated', 'usageStats', 'archiveFile',
  ]);
  assert.equal(payload.defaultDepth, 'L2 原理通俗版');
  assert.equal(payload.defaultStepMode, 'step');
  assert.equal(payload.counts.skills, 60);
  assert.equal(payload.counts.projects, 1);
  assert.equal(payload.counts.sources, 1);
  assert.equal(payload.counts.mastered, 1);
  assert.equal(payload.counts.weaknesses, 2);
  assert.equal(payload.counts.habits, 2);
  assert.equal(payload.counts.history, 1);
  assert.equal(payload.skills.length, 20);
  assert.equal(payload.skills[0].domain, 'AI 基础');
  assert.equal(payload.projects.length, 1);
  assert.equal(payload.sources.length, 1);
  assert.equal(payload.mastered.length, 1);
  assert.deepEqual(payload.weaknesses, ['注意力机制', '量化']);
  assert.deepEqual(payload.habits, ['先给例子再讲原理', '一次别超过 5 条要点']);
  assert.deepEqual(payload.history, ['2026-01-01｜《课程》｜lesson-1']);
  assert.deepEqual(payload.truncated, {
    skills: true, projects: false, sources: false, mastered: false, weaknesses: false, habits: false, history: false,
  });
  assert.deepEqual(payload.archiveCounts, { skills: 2, projects: 0, sources: 1, mastered: 0, weaknesses: 0, habits: 1, history: 3 });
  assert.deepEqual(payload.usageStats, USAGE_SAMPLE);
  assert.equal(payload.archiveFile, 'C:/tmp/cl-test/data/profile/archive.md');
  assert.deepEqual(h.sessions, ['sess-6']);
});

test('read_profile：topic 过滤所有分类（含大小写/全角归一）后再截断', async () => {
  const h = makeHarness(profileStore());

  const ctx = JSON.parse((await h.byName.custom_learning_read_profile.execute({ topic: '上下文' }, {})).text);
  assert.equal(ctx.counts.skills, 60);
  assert.equal(ctx.skills.length, 1);
  assert.equal(ctx.skills[0].domain, 'AI 基础');
  assert.equal(ctx.sources.length, 1);
  assert.equal(ctx.projects.length, 0);
  assert.equal(ctx.mastered.length, 0);
  assert.equal(ctx.weaknesses.length, 0);
  assert.equal(ctx.habits.length, 0);
  assert.equal(ctx.history.length, 0);
  assert.deepEqual(ctx.truncated, {
    skills: false, projects: false, sources: false, mastered: false, weaknesses: false, habits: false, history: false,
  });
  for (const cat of PROFILE_CATEGORIES) {
    for (const item of ctx[cat]) assert.ok(JSON.stringify(item).includes('上下文'));
  }

  const abc = JSON.parse((await h.byName.custom_learning_read_profile.execute({ topic: 'abc' }, {})).text);
  assert.equal(abc.skills.length, 1);
  assert.equal(abc.skills[0].domain, 'ＡＢＣ 工具');

  const demo = JSON.parse((await h.byName.custom_learning_read_profile.execute({ topic: 'DEMO' }, {})).text);
  assert.equal(demo.projects.length, 1);
  assert.equal(demo.projects[0].name, 'Demo 项目');

  const none = JSON.parse((await h.byName.custom_learning_read_profile.execute({ topic: '完全不存在的词' }, {})).text);
  for (const cat of PROFILE_CATEGORIES) assert.equal(none[cat].length, 0);
  assert.equal(none.counts.skills, 60);
});

test('read_profile：limit 默认 20、合法范围 1–50、非法值回退 20', async () => {
  const h = makeHarness(profileStore());
  const read = (args) => h.byName.custom_learning_read_profile.execute(args, {}).then((r) => JSON.parse(r.text));

  const five = await read({ limit: 5 });
  assert.equal(five.skills.length, 5);
  assert.equal(five.truncated.skills, true);

  const max = await read({ limit: 100 });
  assert.equal(max.skills.length, 50);
  assert.equal(max.truncated.skills, true);

  const min = await read({ limit: 0 });
  assert.equal(min.skills.length, 1);
  assert.equal(min.truncated.skills, true);

  const numericString = await read({ limit: '3' });
  assert.equal(numericString.skills.length, 3);

  const bad = await read({ limit: 'oops' });
  assert.equal(bad.skills.length, 20);

  const nullish = await read({ limit: null });
  assert.equal(nullish.skills.length, 20);
});

test('read_profile：store 未提供 buildState 时回退 readProfile，archiveCounts 归零', async () => {
  const store = {
    profilePath: 'C:/tmp/cl-test/learner-profile.md',
    archivePath: 'C:/tmp/cl-test/data/profile/archive.md',
    readProfile: async () => {
      const p = buildProfile();
      return p;
    },
  };
  const h = makeHarness(store);
  const payload = JSON.parse((await h.byName.custom_learning_read_profile.execute({}, {})).text);
  assert.equal(payload.counts.skills, 60);
  assert.equal(payload.skills.length, 20);
  assert.deepEqual(payload.habits, ['先给例子再讲原理', '一次别超过 5 条要点']);
  assert.deepEqual(payload.archiveCounts, { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, habits: 0, history: 0 });
  assert.deepEqual(payload.usageStats, {
    lessons: 0, depths: { L1: 0, L2: 0, L3: 0, L4: 0 }, branches: 0, restates: 0, quickNotes: 0, termNotes: 0, highlights: 0, workbenches: 0,
  }, 'store 未提供 computeUsageStats 时应给全 0 兜底');
  assert.equal(payload.archiveFile, 'C:/tmp/cl-test/data/profile/archive.md');
});

// ---------------------------------------------------------------------------
// execute：update_profile replace*
// ---------------------------------------------------------------------------

test('update_profile：replace* 与原有字段原样透传，广播并返回路径', async () => {
  const calls = [];
  const store = {
    profilePath: 'C:/tmp/cl-test/learner-profile.md',
    async updateProfile(args) {
      calls.push(args);
      return { ok: true, profile: {}, profilePath: 'C:/tmp/cl-test/learner-profile.md' };
    },
  };
  const h = makeHarness(store);
  const args = {
    defaultDepth: 'L3',
    replaceSkills: [{ domain: 'AI', level: '熟练', notes: '上下文窗口' }],
    replaceProjects: [{ name: 'Demo', detail: '拆卡片' }],
    replaceSources: [{ date: '2026-01-01', type: '视频', title: '科普', takeaways: '窗口有限' }],
    replaceMastered: [{ date: '2026-01-02', domain: 'AI', concept: 'Token', intuition: '字块' }],
    addWeakness: '量化',
    addHabit: '先给例子再讲原理',
    removeHabit: '一次别超过 5 条要点',
  };
  const res = await h.byName.custom_learning_update_profile.execute(args, { agent: { id: 'sess-7' } });
  assert.equal(res.ok, true);
  assert.equal(res.text, '已安全更新个人知识地图：C:/tmp/cl-test/learner-profile.md');
  assert.deepEqual(calls, [args]);
  assert.equal(h.broadcasts.length, 1);
  assert.equal(h.broadcasts[0], null);
  assert.deepEqual(h.sessions, ['sess-7']);
});

test('VERSION 为 1.5.2', () => {
  assert.equal(VERSION, '1.5.2');
});
