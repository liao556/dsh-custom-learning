// v1.5.1：host 契约测试（VERSION、propose/update schema 的 habits、read_profile 的 habits/usageStats、
// SKILL 接受习惯规则与 whenToUse）。stub 覆盖边界，另加一条真实 store 集成。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply, buildTools, OK_OUTPUT, SKILL_BODY, VERSION } from '../lib/index.js';
import { createStore } from '../lib/store.js';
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

const EMPTY_USAGE = {
  lessons: 0,
  depths: { L1: 0, L2: 0, L3: 0, L4: 0 },
  branches: 0,
  restates: 0,
  quickNotes: 0,
  termNotes: 0,
  highlights: 0,
  workbenches: 0,
};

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

function makeHarness(store) {
  const broadcasts = [];
  const sessions = [];
  const tools = buildTools({
    store,
    broadcastUpdate: (...args) => broadcasts.push(args),
    onSession: (sid) => sessions.push(sid),
  });
  return { tools, byName: Object.fromEntries(tools.map((t) => [t.name, t])), broadcasts, sessions };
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

function bareStore(overrides = {}) {
  const profile = {
    defaultDepth: 'L2 原理通俗版',
    defaultStepMode: 'step',
    skills: [],
    projects: [],
    sources: [],
    mastered: [],
    weaknesses: [],
    habits: ['先给例子再讲原理', '一次别超过 5 条要点', '别太长'],
    history: [],
    ...(overrides.profile || {}),
  };
  return { profilePath: 'C:/tmp/cl-v151/learner-profile.md', readProfile: async () => profile, ...overrides.store };
}

// ---------------------------------------------------------------------------
// 版本 / 工具清单 / 预算
// ---------------------------------------------------------------------------

test('v1.5.1：VERSION 已升到 1.5.2，仍 11 个工具、顺序不变、预算 6200 与 render 2400 不涨', async (t) => {
  assert.equal(VERSION, '1.5.2');
  assert.equal(EXPECTED_TOOLS, 11);
  assert.equal(TOTAL_BUDGET, 6200);
  assert.equal(RENDER_BUDGET, 2400);

  const { tools } = makeHarness({});
  assert.equal(tools.length, 11);
  assert.deepEqual(tools.map((tool) => tool.name), TOOL_NAMES);
  for (const tool of tools) {
    assert.equal(tool.output, OK_OUTPUT, `${tool.name} 应沿用 OK_OUTPUT`);
    assert.equal(typeof tool.execute, 'function');
    assert.equal(tool.parameters.type, 'object');
  }

  const source = await fs.readFile(new URL('../lib/index.js', import.meta.url), 'utf8');
  const m = measureToolChars(source);
  const alt = measureRegisterToolChars(source);
  t.diagnostic(`v1.5.1 tools: name→output=${m.total}, register→output=${alt.total}, render=${m.render}`);
  assert.equal(m.count, EXPECTED_TOOLS);
  assert.equal(alt.count, EXPECTED_TOOLS);
  assert.deepEqual(m.tools.map((tool) => tool.name), TOOL_NAMES);
  assert.ok(m.render <= RENDER_BUDGET, `render ${m.render} > ${RENDER_BUDGET}`);
  assert.ok(m.total <= TOTAL_BUDGET, `total ${m.total} > ${TOTAL_BUDGET}`);
  assert.ok(alt.render <= RENDER_BUDGET, `register render ${alt.render} > ${RENDER_BUDGET}`);
  assert.ok(alt.total <= TOTAL_BUDGET, `register total ${alt.total} > ${TOTAL_BUDGET}`);
});

// ---------------------------------------------------------------------------
// schema：habits / addHabit / removeHabit
// ---------------------------------------------------------------------------

test('v1.5.1：propose_profile schema 新增可选 habits（arr(str)），旧字段与草稿元数据不变', () => {
  const { byName } = makeHarness({});
  const propose = byName.custom_learning_propose_profile.parameters;
  assert.equal(propose.required, undefined, '顶层仍不要求必填');
  assert.deepEqual(Object.keys(propose.properties), ['summary', 'skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits']);
  assert.equal(propose.properties.habits.type, 'array');
  assert.equal(propose.properties.habits.items.type, 'string');
  assert.ok(!(propose.required || []).includes('habits'));

  // 旧字段仍可用，且四个对象分类的草稿元数据保持“可选”
  assert.equal(propose.properties.weaknesses.items.type, 'string');
  for (const key of ['skills', 'projects', 'sources', 'mastered']) {
    const item = propose.properties[key].items;
    assert.equal(item.properties.confidence.type, 'string');
    assert.equal(item.properties.evidence.type, 'string');
    assert.equal(item.properties.basis.type, 'string');
    for (const meta of ['confidence', 'evidence', 'basis']) {
      assert.ok(!(item.required || []).includes(meta), `${key}.${meta} 仍应可选`);
    }
  }
  assert.ok(byName.custom_learning_propose_profile.description.includes('接受习惯'));
  assert.ok(byName.custom_learning_propose_profile.description.includes('habits'));
  assert.ok(byName.custom_learning_propose_profile.description.includes('只写草稿'));
});

test('v1.5.1：update_profile schema 新增 addHabit / removeHabit（string），旧字段与 replace* 不受影响', () => {
  const { byName } = makeHarness({});
  const upd = byName.custom_learning_update_profile;
  assert.equal(upd.parameters.required, undefined, '顶层仍不要求必填');
  assert.equal(upd.parameters.properties.addHabit.type, 'string');
  assert.equal(upd.parameters.properties.removeHabit.type, 'string');
  for (const key of ['addWeakness', 'removeWeakness', 'addSkill', 'removeSkillDomain', 'addProject', 'removeProjectName', 'addSource', 'removeSourceTitle', 'addMastered', 'removeMasteredConcept']) {
    assert.ok(upd.parameters.properties[key], `update_profile 应保留 ${key}`);
  }
  const up = upd.parameters.properties;
  assert.deepEqual(up.replaceSkills.items.required, ['domain', 'level']);
  assert.deepEqual(up.replaceProjects.items.required, ['name']);
  assert.deepEqual(up.replaceSources.items.required, ['type', 'title']);
  assert.deepEqual(up.replaceMastered.items.required, ['domain', 'concept', 'intuition']);
  // addHabit / removeHabit 只接受字符串，不携带草稿元数据
  assert.equal(up.addHabit.properties, undefined);
  assert.equal(up.removeHabit.properties, undefined);
});

test('v1.5.1：read_profile 描述提到接受习惯 habits 与自动统计 usageStats', () => {
  const { byName } = makeHarness({});
  const desc = byName.custom_learning_read_profile.description;
  assert.ok(desc.includes('读取真实知识地图'));
  assert.ok(desc.includes('habits'));
  assert.ok(desc.includes('接受习惯'));
  assert.ok(desc.includes('usageStats'));
  assert.ok(desc.includes('topic'));
  assert.ok(desc.includes('limit'));
});

// ---------------------------------------------------------------------------
// read_profile：habits + usageStats
// ---------------------------------------------------------------------------

test('v1.5.1：read_profile 返回 habits 与 usageStats（stub，counts/archiveCounts/truncated 同步带 habits）', async () => {
  const profile = {
    defaultDepth: 'L2 原理通俗版',
    defaultStepMode: 'step',
    skills: [], projects: [], sources: [], mastered: [], weaknesses: [],
    habits: ['先给例子再讲原理', '一次别超过 5 条要点', '别太长'],
    history: [],
  };
  const store = {
    profilePath: 'C:/tmp/cl-v151/learner-profile.md',
    archivePath: 'C:/tmp/cl-v151/data/profile/archive.md',
    readProfile: async () => profile,
    computeUsageStats: async () => USAGE_SAMPLE,
    buildState: async () => ({
      profile,
      profileStats: {
        counts: { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, habits: 3, history: 0 },
        bytes: 512,
        archiveCounts: { skills: 0, projects: 0, sources: 0, mastered: 0, weaknesses: 0, habits: 1, history: 0 },
        lastCompactAt: null,
        overThreshold: [],
      },
    }),
  };
  const h = makeHarness(store);
  const res = await h.byName.custom_learning_read_profile.execute({}, { agent: { id: 'sess-v151' } });
  assert.equal(res.ok, true);
  const payload = JSON.parse(res.text);

  assert.deepEqual(Object.keys(payload), [
    'defaultDepth', 'defaultStepMode', 'counts', 'archiveCounts',
    'skills', 'projects', 'sources', 'mastered', 'weaknesses', 'habits', 'history',
    'truncated', 'usageStats', 'archiveFile',
  ]);
  assert.deepEqual(payload.habits, ['先给例子再讲原理', '一次别超过 5 条要点', '别太长']);
  assert.equal(payload.counts.habits, 3);
  assert.equal(payload.archiveCounts.habits, 1);
  assert.equal(payload.truncated.habits, false);
  assert.deepEqual(payload.usageStats, USAGE_SAMPLE);
  assert.equal(payload.archiveFile, 'C:/tmp/cl-v151/data/profile/archive.md');
  assert.deepEqual(h.sessions, ['sess-v151']);
});

test('v1.5.1：read_profile 的 habits 最多 20 条，并遵守 limit 截断与 topic 过滤', async () => {
  const many = Array.from({ length: 25 }, (_, i) => (i === 0 ? '先给例子再讲原理' : i === 1 ? '一次别超过 5 条要点' : `偏好 ${i + 1}`));
  const h = makeHarness(bareStore({ profile: { habits: many } }));
  const read = (args) => h.byName.custom_learning_read_profile.execute(args, {}).then((r) => JSON.parse(r.text));

  const full = await read({});
  assert.equal(full.habits.length, 20, 'habits 超出 20 条时截到 20');
  assert.equal(full.habits[0], '先给例子再讲原理');
  assert.equal(full.counts.habits, 25, 'counts 仍是完整档案计数');
  assert.equal(full.truncated.habits, true);
  assert.deepEqual(full.usageStats, EMPTY_USAGE, 'store 未提供 computeUsageStats 时给全 0 兜底');

  const five = await read({ limit: 5 });
  assert.equal(five.habits.length, 5);
  assert.equal(five.truncated.habits, true);

  const filtered = await read({ topic: '例子' });
  assert.deepEqual(filtered.habits, ['先给例子再讲原理']);
  assert.equal(filtered.counts.habits, 25);
  assert.equal(filtered.truncated.habits, false);
});

test('v1.5.1：read_profile 的 usageStats 兼容同步/异步 computeUsageStats，缺失或抛错时全 0 兜底', async () => {
  const read = async (store) => JSON.parse((await makeHarness(store).byName.custom_learning_read_profile.execute({}, {})).text);

  // 同步返回（契约允许 sync/async 皆可）
  const sync = await read(bareStore({ store: { computeUsageStats: () => USAGE_SAMPLE } }));
  assert.deepEqual(sync.usageStats, USAGE_SAMPLE);

  // 异步返回
  const asyncStats = await read(bareStore({ store: { computeUsageStats: async () => USAGE_SAMPLE } }));
  assert.deepEqual(asyncStats.usageStats, USAGE_SAMPLE);

  // 缺失
  const missing = await read(bareStore());
  assert.deepEqual(missing.usageStats, EMPTY_USAGE);

  // 抛错 / 返回非对象：不能拖垮画像读取
  const broken = await read(bareStore({ store: { computeUsageStats: async () => { throw new Error('index 损坏'); } } }));
  assert.deepEqual(broken.usageStats, EMPTY_USAGE);
  assert.deepEqual(broken.habits, ['先给例子再讲原理', '一次别超过 5 条要点', '别太长']);
  const notObject = await read(bareStore({ store: { computeUsageStats: async () => null } }));
  assert.deepEqual(notObject.usageStats, EMPTY_USAGE);
});

// ---------------------------------------------------------------------------
// execute：habits 透传
// ---------------------------------------------------------------------------

test('v1.5.1：update_profile 的 addHabit / removeHabit 原样透传给 store.updateProfile 并广播 profile 通知', async () => {
  const calls = [];
  const store = {
    profilePath: 'C:/tmp/cl-v151/learner-profile.md',
    async updateProfile(args) {
      calls.push(args);
      return { ok: true, profile: {}, profilePath: 'C:/tmp/cl-v151/learner-profile.md' };
    },
  };
  const h = makeHarness(store);
  const args = { addHabit: '先给例子再讲原理', removeHabit: '一次别超过 5 条要点' };
  const res = await h.byName.custom_learning_update_profile.execute(args, { agent: { id: 'sess-h' } });
  assert.equal(res.ok, true);
  assert.equal(res.text, '已安全更新个人知识地图：C:/tmp/cl-v151/learner-profile.md');
  assert.deepEqual(calls, [args]);
  assert.deepEqual(h.broadcasts, [[null, { sessionId: 'sess-h', notify: { kind: 'profile' } }]]);
  assert.deepEqual(h.sessions, ['sess-h']);
});

test('v1.5.1：propose_profile 的 habits 原样透传给 store.saveProfileDraft，只写草稿并广播 profile-draft', async () => {
  const calls = [];
  const store = {
    async saveProfileDraft(args) {
      calls.push(args);
      return { id: 'draft-v151', ...args };
    },
  };
  const h = makeHarness(store);
  const args = {
    summary: '补充接受习惯',
    habits: ['先给例子再讲原理', '一次别超过 5 条要点'],
    weaknesses: ['量化'],
  };
  const res = await h.byName.custom_learning_propose_profile.execute(args, { agent: { id: 'sess-p' } });
  assert.equal(res.ok, true);
  assert.equal(res.text, '已生成画像精简草稿，请在右侧「知识地图」预览并确认。');
  assert.deepEqual(calls, [args]);
  assert.deepEqual(calls[0].habits, ['先给例子再讲原理', '一次别超过 5 条要点']);
  assert.deepEqual(h.broadcasts, [[null, { sessionId: 'sess-p', notify: { kind: 'profile-draft' } }]]);
  assert.deepEqual(h.sessions, ['sess-p']);
});

// ---------------------------------------------------------------------------
// 真实 store：habits 落盘 + read_profile 的 usageStats 聚合
// ---------------------------------------------------------------------------

test('v1.5.1：真实 store：addHabit/removeHabit 落盘，read_profile 返回 habits 与 usageStats 聚合', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-host-v151-'));
  const store = createStore({
    dataDir: path.join(tmpRoot, 'data'),
    profilePath: path.join(tmpRoot, 'gemini', 'learner-profile.md'),
    notesDir: path.join(tmpRoot, 'gemini', 'notes'),
  });
  const h = makeHarness(store);
  const readProfile = () => h.byName.custom_learning_read_profile.execute({}, {}).then((r) => JSON.parse(r.text));
  try {
    // 初始：无 habits、无课程 → usageStats 全 0
    const empty = await readProfile();
    assert.deepEqual(empty.habits, []);
    assert.deepEqual(empty.usageStats, EMPTY_USAGE);
    assert.equal(empty.counts.habits, 0);

    // addHabit（通过工具 → store.updateProfile）
    const added = await h.byName.custom_learning_update_profile.execute(
      { addHabit: '先给例子再讲原理' },
      { agent: { id: 'sess-real' } }
    );
    assert.equal(added.ok, true);
    assert.deepEqual((await store.readProfile()).habits, ['先给例子再讲原理']);

    // 再 addHabit 一条（重复的应被 store 去重、空串忽略；这里只验证正常新增）
    const added2 = await h.byName.custom_learning_update_profile.execute(
      { addHabit: '一次别超过 5 条要点' },
      {}
    );
    assert.equal(added2.ok, true);
    assert.deepEqual((await store.readProfile()).habits, ['先给例子再讲原理', '一次别超过 5 条要点']);

    // 种子课程：1 门 L2 主课 + 1 个 L3 分支，带 1 条圈注、1 条复述、1 条快速批注
    await store.saveLesson({
      lessonId: 'v151-main',
      title: 'L2 主课',
      depth: 'L2',
      sections: [{ id: 's1', title: '第一块', content: '正文' }],
    });
    await store.addQuickNote({ lessonId: 'v151-main', sectionId: 's1', sectionTitle: '第一块', quote: '一句', answer: '直白解释' });
    await store.saveHighlights({ lessonId: 'v151-main', highlights: [{ id: 'h1', sectionId: 's1', quote: '圈注', note: '' }] });
    await store.recordRestateFeedback({
      lessonId: 'v151-main',
      sectionId: 's1',
      sectionTitle: '第一块',
      userRestatement: '我的复述',
      verdict: 'partial',
      whatIsRight: ['说对了一半'],
      whatIsMissing: ['漏了另一半'],
      userModelNodes: [],
      completeModelNodes: [],
    });
    await store.saveLesson({
      lessonId: 'v151-branch',
      parentLessonId: 'v151-main',
      title: 'L3 分支',
      depth: 'L3',
      sections: [{ id: 's1', title: '第一块', content: '分支正文' }],
    });

    const payload = await readProfile();
    assert.deepEqual(payload.habits, ['先给例子再讲原理', '一次别超过 5 条要点']);
    assert.equal(payload.counts.habits, 2);
    assert.equal(payload.truncated.habits, false);
    const expectedUsage = {
      lessons: 2,
      depths: { L1: 0, L2: 1, L3: 1, L4: 0 },
      branches: 1,
      restates: 1,
      quickNotes: 1,
      termNotes: 0,
      highlights: 1,
      workbenches: 0,
    };
    assert.deepEqual(payload.usageStats, expectedUsage);
    assert.deepEqual(payload.usageStats, await store.computeUsageStats(), 'read_profile 的 usageStats 应来自 store.computeUsageStats');

    // removeHabit
    const removed = await h.byName.custom_learning_update_profile.execute(
      { removeHabit: '一次别超过 5 条要点' },
      {}
    );
    assert.equal(removed.ok, true);
    assert.deepEqual((await store.readProfile()).habits, ['先给例子再讲原理']);
    const afterRemove = await readProfile();
    assert.deepEqual(afterRemove.habits, ['先给例子再讲原理']);
    assert.equal(afterRemove.counts.habits, 1);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// SKILL_BODY：接受习惯
// ---------------------------------------------------------------------------

test('v1.5.1：SKILL_BODY 新增 ## 接受习惯（read_profile 返回 habits 与 usageStats；讲解/分支/复述反馈/画像直答照它调整；冲突以当次要求为准；usageStats 只作参考）', () => {
  assert.ok(SKILL_BODY.includes('\n## 接受习惯\n'));
  const section = sectionOf('接受习惯');
  assertIncludesAll(
    section,
    [
      '`custom_learning_read_profile` 返回里的 `habits` 是用户认可的接受习惯',
      '讲解、分支、复述反馈、画像直答都要照它调整表达',
      '「先给例子再讲原理」',
      '「一次别超过 5 条要点」',
      '与 defaultDepth/defaultStepMode 或用户当次明确要求冲突时以当次要求为准',
      '`usageStats` 是自动统计（选过的深度、分支、复述、圈注等）',
      '只作参考',
      '绝大多数时候选 L2 就别默认给 L4',
    ],
    '## 接受习惯'
  );

  // 位置：在「画像读取」之后、「聊天框回复原则」之前
  const readAt = SKILL_BODY.indexOf('\n## 画像读取\n');
  const habitsAt = SKILL_BODY.indexOf('\n## 接受习惯\n');
  const chatAt = SKILL_BODY.indexOf('\n## 聊天框回复原则\n');
  assert.ok(readAt >= 0 && habitsAt > readAt && chatAt > habitsAt, '接受习惯应紧跟画像读取、位于聊天框回复原则之前');
});

test('v1.5.1：SKILL_BODY 画像推断/画像精简含 habits 草稿规则（≤40 字、可执行、有证据、不确定不写、审核后生效）', () => {
  const infer = sectionOf('画像推断');
  assertIncludesAll(
    infer,
    [
      '可在草稿里带 `habits`',
      'string[]',
      '每条 ≤40 字',
      '写具体可执行的偏好',
      '只写用户明确说过或对话中反复出现的行为偏好',
      '给 evidence 更好',
      '不确定不写',
      '和其它分类一样只出草稿、审核后才生效',
    ],
    '画像推断·habits'
  );
  assertIncludesAll(
    infer,
    ['本人组织语言', 'basis:"pasted"', '问过≠不会、没问过≠会', 'confidence', 'low/medium/high', 'self/pasted/ai', '只做增量'],
    '画像推断·旧规则'
  );

  const compact = sectionOf('画像精简');
  assertIncludesAll(
    compact,
    ['有证据的 habits 增量可写入草稿', '每条 ≤40 字', '写具体可执行的偏好', '不确定不写'],
    '画像精简·habits'
  );
  assertIncludesAll(
    compact,
    ['【画像精简】', '合并同类项', '压缩表述', '不删事实', '不改来源', '缺省分类=不动', '等用户在右侧「知识地图」确认'],
    '画像精简·旧规则'
  );
});

test('v1.5.1：SKILL_BODY 画像读取/开课模式（画像直答、整理知识地图）接入接受习惯 habits 与 usageStats', () => {
  const read = sectionOf('画像读取');
  assertIncludesAll(read, ['habits', '接受习惯', 'usageStats', '见「接受习惯」', '主课开始时读一次', '默认 20', '1–50'], '画像读取');

  const mode = sectionOf('开课模式');
  assertIncludesAll(
    mode,
    [
      '【画像直答】',
      'habits 即接受习惯',
      '照它调整表达',
      '冲突以当次要求为准',
      '【整理知识地图】',
      'skills/projects/sources/mastered/weaknesses/habits 有证据才写',
      '标 confidence/evidence/basis',
      'habits 即接受习惯',
      '只调用 custom_learning_propose_profile 出草稿',
      '停下等用户在右侧「知识地图」审核',
    ],
    '开课模式·接受习惯'
  );
  assert.ok(mode.includes('接受习惯'), '开课模式应出现「接受习惯」字样');
});

test('v1.5.1：apply() 注册的 skill whenToUse 增加接受习惯，旧触发词保留', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-v151-skill-'));
  const captured = { tools: new Map(), skills: [], routes: [] };
  const ctx = {
    effect(fn) { return fn(); },
    tools: { register(def) { captured.tools.set(def.name, def); return () => {}; } },
    skills: { register(def) { captured.skills.push(def); return () => {}; } },
    webServer: { register() { captured.routes.push(1); return () => {}; } },
    get() { return undefined; },
  };
  const root = { inject(_deps, cb) { cb(ctx); }, get() { return undefined; } };
  try {
    apply(root, {
      dataDir: path.join(tmpRoot, 'data'),
      profilePath: path.join(tmpRoot, 'gemini', 'learner-profile.md'),
      notesDir: path.join(tmpRoot, 'gemini', 'notes'),
    });
    assert.equal(captured.tools.size, 11);
    assert.equal(captured.skills.length, 1);
    const skill = captured.skills[0];
    assert.equal(skill.content, SKILL_BODY);
    assert.ok(skill.whenToUse.includes('接受习惯'), 'whenToUse 缺少：接受习惯');
    assert.ok(skill.whenToUse.includes('habits'), 'whenToUse 缺少：habits');
    for (const keyword of ['定制化学习', '知识地图', '画像直答', '整理知识地图', '学习框架', '框架', '概念/书/课堂', '术语点查', '展开模块', '画像精简', '复述', '工作台', '代码辅助理解', '项目验收', '评审视角', '实现对不对', '结果对过程对不对']) {
      assert.ok(skill.whenToUse.includes(keyword), `whenToUse 丢了旧触发词：${keyword}`);
    }
    for (const tool of captured.tools.values()) assert.equal(tool.output, OK_OUTPUT);
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});
