import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { apply, buildTools, SKILL_BODY, OK_OUTPUT, name } from '../lib/index.js';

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

test('SKILL_BODY 增补五段（CONTRACT §3.5）', () => {
  for (const title of ['模块展开', '术语点查', '画像精简', '预算', '画像读取']) {
    const text = sectionOf(title);
    assert.ok(text.trim().length > 20, `## ${title} 内容过短`);
  }
});

test('SKILL_BODY：模块展开', () => {
  assertIncludesAll(
    sectionOf('模块展开'),
    ['【展开模块】', 'custom_learning_update_section', '80–160 字', '按需配 visualSteps / keyPoints', '不要动其它模块', '不要在聊天里复述正文'],
    '模块展开'
  );
});

test('SKILL_BODY：术语点查', () => {
  assertIncludesAll(
    sectionOf('术语点查'),
    ['【术语点查】', '1–3 句', 'custom_learning_explain_terms', 'sectionId/parentId 原样带回', '不重讲课程', '不重读画像', '不生成额外子词', '聊天里不复述答案'],
    '术语点查'
  );
});

test('SKILL_BODY：画像精简', () => {
  assertIncludesAll(
    sectionOf('画像精简'),
    ['独立后台通道', '【画像精简】', 'topic', 'custom_learning_propose_profile', '合并同类项', '压缩表述', '不删事实', '不改来源', '缺省分类=不动', '不要直接调用 custom_learning_update_profile', '等用户在右侧「知识地图」确认', '有证据的 habits 增量', '≤40字', '不确定不写'],
    '画像精简'
  );
});

test('SKILL_BODY：开课深度（大项目先 request_start，轻量概念且有默认深度可直接讲）', () => {
  assertIncludesAll(
    sectionOf('开课深度'),
    ['custom_learning_request_start', '【开始课程】', '按需展开', '停下等用户点开始', '先给画像审核', '轻量单点概念且画像已有默认深度'],
    '开课深度'
  );
});

test('SKILL_BODY：画像推断（证据口径、confidence/evidence/basis、只出草稿）', () => {
  assertIncludesAll(
    sectionOf('画像推断'),
    [
      '【画像推断】',
      '本人组织语言',
      '提问、解释、复述、纠正 AI、操作/反馈',
      '粘贴/转发',
      'basis:"pasted"',
      '不算能力证据',
      'AI 输出、工具结果、日志不入证据',
      '问过≠不会、没问过≠会',
      '掌握/熟练',
      '至少 1 条本人能力证据或用户确认',
      'confidence',
      'low/medium/high',
      'evidence',
      '≤60字',
      'basis',
      'self/pasted/ai',
      '自述标待确认',
      '只做增量',
      '可带 `habits`',
      'string[]',
      '≤40 字',
      '具体可执行偏好',
      '有证据或反复出现才写',
      '不确定不写',
      '审核后才生效',
      'custom_learning_propose_profile',
      'custom_learning_update_profile',
    ],
    '画像推断'
  );
});

// v1.4：工作台拆成「代码辅助理解 / 项目验收」两模块，SKILL_BODY 增补了三条新消息 token 与旧 token 兼容说明；
// v1.4.1：新增按需展开说明、短标题、开发者窗口与机制参考（无源码）规则，实测 5410 字；
// v1.5.0：新增「开课模式」「学习对象」「学习框架」三节并更新「开课深度」/whenToUse，实测 7148 字；
// v1.5.1：新增「接受习惯」一节，并在画像读取/整理知识地图/画像推断/画像精简/画像直答/开课模式里补 habits 与 usageStats 规则，实测 7618 字；
// 字数上限由 7600 调到 8000（工具定义预算 6200 不变，SKILL_BODY 不计入工具预算）。
test('SKILL_BODY：v1.4 模块拆分 + v1.4.1 规则增补 + v1.5 三新节 + v1.5.1 接受习惯后仍精炼（≤8000 字）', () => {
  assert.ok(SKILL_BODY.length <= 8000, `SKILL_BODY ${SKILL_BODY.length} > 8000`);
  assert.ok(SKILL_BODY.length > 2089, '应包含 v1.2 新增两节');
});

test('SKILL_BODY：v1.4 代码辅助理解 / 项目验收拆成并列独立模块，验收与补测试可选', () => {
  const section = sectionOf('工作台');
  assertIncludesAll(
    section,
    [
      '「代码辅助理解」与「项目验收」是两个独立模块（右侧两标签）',
      '验收与补测试可选',
      '【生成代码辅助理解】不动 review',
      '补测试只在要求时做',
      '不必硬凑满三个',
      '验收（kind: review）独立在「项目验收」',
    ],
    '模块拆分'
  );
});

test('SKILL_BODY：v1.4 新消息 token（生成代码辅助理解 / 生成项目验收 / 项目验收·补测试）与旧 token 兼容', () => {
  const section = sectionOf('工作台');
  assertIncludesAll(
    section,
    [
      '【生成代码辅助理解】',
      '只更新 flow/data/deps',
      '【生成项目验收】',
      '只更新 review',
      '【项目验收·补测试】',
      '转成测试/验证要求',
      '有环境就跑',
      '无环境给人工步骤',
      '旧 `【生成工作台】` 同时更新两模块',
    ],
    '新消息 token'
  );
  assertIncludesAll(section, ['custom_learning_workbench', 'risk', 'unverified', 'testIdea', '结果对', '过程不对'], '旧关键词');
});

test('SKILL_BODY：预算（lean/standard/deep 与 content/summary 规则）', () => {
  assertIncludesAll(
    sectionOf('预算'),
    [
      'budget 默认 standard',
      'sections≤4', 'storySteps≤2', '不带三张附加表',
      'sections≤6', 'storySteps≤3', 'principlesTable 与 decisions 按需选', '不必互斥', 'glossary≤5',
      'sections≤10', 'glossary≤10',
      '默认生成完整 content', '按需展开/省 token 版', 'id、title、summary', '≤60 字',
      '不写 content', 'custom_learning_update_section 补正文',
      'title 尽量短', '以说清为准',
      '分支默认 ≤5 块', '不带附加表',
    ],
    '预算'
  );
});

test('SKILL_BODY：画像读取', () => {
  assertIncludesAll(
    sectionOf('画像读取'),
    ['主课开始时读一次', '分支、查词、复述、展开都不重复读', 'topic', 'limit', '默认 20', '1–50', 'habits', 'usageStats'],
    '画像读取'
  );
});

test('SKILL_BODY：v1.5.1 接受习惯（read_profile 返回 habits 与 usageStats；讲解/分支/复述反馈/画像直答照它调整；冲突以当次要求为准）', () => {
  const section = sectionOf('接受习惯');
  assertIncludesAll(
    section,
    [
      '`read_profile` 返回的 `habits` 是用户认可的接受习惯',
      '讲解、分支、复述反馈、画像直答都要照它调整表达',
      'defaultDepth/defaultStepMode 或当次要求为准',
      '`usageStats` 只作参考',
    ],
    '接受习惯'
  );
});

test('SKILL_BODY：保留核心铁律（pitch 零术语、80–160、禁复合类比、先审后存等）', () => {
  assertIncludesAll(
    SKILL_BODY,
    [
      '## 七条核心铁律',
      '先当客户，再当学生',
      'pitch',
      '以前槽点 → 它能帮你干什么 → 直观好处',
      '1–4 个真的',
      '零文件名、零术语、零类比',
      '禁用“内行自嗨式复合类比”',
      '一句日常话或小例子点透',
      '别硬凑字数',
      '80–160 字',
      '逐块精读',
      'visualSteps（2–5 步，够用就好；不需要图解时可不配，别硬加）',
      '【划词秒懂·轻追问】',
      'custom_learning_quick_note',
      '【划词开分支·重追问】',
      'parentLessonId',
      'branchAnchorQuote',
      '【费曼复述检验】',
      'custom_learning_restate',
      'userModelNodes / completeModelNodes',
      '【多途径画像总结】',
      '画像先审后存',
      '用户明确确认后才调用 custom_learning_update_profile',
    ],
    '核心铁律'
  );
  assert.match(SKILL_BODY, /pitch[^\n]*零术语/);
  assert.ok(!SKILL_BODY.includes('以前有多烦'), 'SKILL_BODY 不应再出现「以前有多烦」');
});

test('SKILL_BODY：v1.5.3/v1.5.4 松绑文案（建议值不再当硬配额；旧死板说法不再出现）', () => {
  assertIncludesAll(SKILL_BODY, [
    '1–4 个真的', 'painPoint 与 highlights 选填',
    '长短合适就好，别硬凑字数',
    '一般 80–160 字', '内容多可略长或分点',
    '不需要图解时可不配，别硬加',
    'title 尽量短', '以说清为准',
    '按需选', '不必互斥',
    '不是必须依次，可合并、跳过、重排',
    '而非硬模具', '别为凑 stage 造空节',
    '不必卡字数',
    '一般 2–4 句，够了就停',
  ], 'v1.5.4 松绑');
  for (const old of ['3 个直观好处', '3 个具体好处', '不超过 15 字', '≤14 字短句', '≤12 字', '不能同时非空', '讲每个模块都回答三件事', '2~3 句话精简引导']) {
    assert.ok(!SKILL_BODY.includes(old), `SKILL_BODY 不应再有旧死板说法：${old}`);
  }
});

test('SKILL_BODY：v1.4.1 按需展开只给 id/title/summary、不写 content，点「展开这块」后再补正文', () => {
  assertIncludesAll(
    sectionOf('预算'),
    [
      '只给 sections 的 id、title、summary（≤60 字、不写 content',
      'custom_learning_update_section 补正文',
      'title 尽量短',
    ],
    '按需展开'
  );
  assertIncludesAll(
    sectionOf('开课深度'),
    ['【开始课程】', '按需展开版', '不要再调 request_start'],
    '开课深度·按需展开'
  );
});

test('SKILL_BODY：v1.4.1 工作台开发者窗口判断（上下文优先，记不清/近期改动才定点核对）', () => {
  assertIncludesAll(
    sectionOf('工作台'),
    [
      '源码核对（开发者窗口判断）',
      '本窗口刚写/改且上下文有细节 → 直接用上下文',
      '只对记不清/改动点定点核对',
      '否则才读关键文件/接口/测试',
      '未知量级写「待确认」',
    ],
    '开发者窗口'
  );
});

test('SKILL_BODY：v1.4.1 无源码走「机制参考」（basis=reference），不编造、不谎称跑过测试', () => {
  assertIncludesAll(
    sectionOf('工作台'),
    [
      '无源码时走「机制参考（非源码还原）」',
      "workbench.basis='reference'",
      'objects 不填 files、不编路径/接口/调用',
      '未知写「待确认」',
      '只引用真实来源',
      "basis='code'",
      '证据不足 unverified',
      'testIdea 写人工确认方法，不谎称跑过测试',
      '完全没材料 → 先向用户要',
    ],
    '机制参考'
  );
  assertIncludesAll(sectionOf('工作台'), ['有可读源码时', "basis='code'", '（默认）'], '有源码默认 code');
});

test('SKILL_BODY：新增开课模式（画像直答 / 整理知识地图 / 明确要求直接答时不 request_start）', () => {
  const section = sectionOf('开课模式');
  assertIncludesAll(
    section,
    [
      '【画像直答】',
      'custom_learning_read_profile',
      'topic/limit',
      '直接在对话里回答/讲解',
      'habits、defaultDepth、defaultStepMode 与薄弱点',
      '冲突以当次要求为准',
      '**禁止**调用 render / workbench / propose_profile / update_profile / quick_note',
      '不生成课程/工作台/草稿',
      '不让用户去右侧看',
      '信息不足先问一句',
      '【整理知识地图】',
      'custom_learning_propose_profile 出草稿',
      '有证据才写',
      '标 confidence/evidence/basis',
      '停下等右侧「知识地图」审核',
      '不 render、不 update_profile、不开课',
      '只参考画像/直接回答/别用插件/别做成课程',
      '不调 request_start',
      '按画像直答回答',
    ],
    '开课模式'
  );
});

test('SKILL_BODY：学习对象泛化（项目/概念/课堂/书/论文/技能，按主线组织、projectType 写法）', () => {
  const section = sectionOf('学习对象');
  assertIncludesAll(
    section,
    [
      '项目/代码、概念、课堂/教材、书/章节、论文、技能',
      '概念：钩子 → 一句话直觉',
      '书：地图 → 主线',
      '课堂：大纲定位',
      '项目：现状/方案/注意点',
      '称“内容/主题”',
      '概念 · XXX',
      '书籍 · 《XXX》',
      '课堂 · XXX',
    ],
    '学习对象'
  );
});

test('SKILL_BODY：学习框架（framework= 先 get guide/stages；建/改用框架工具；内置只复制不覆盖）', () => {
  const section = sectionOf('学习框架');
  assertIncludesAll(
    section,
    [
      'framework=<id>',
      '先调用 `custom_learning_framework`（action=get, id）',
      'guide 与 stages',
      '默认起手式而非硬模具',
      '可合并、跳过、重排',
      'defaultDepth 作未指定深度时的默认',
      '没有 framework → 按默认 project 规则',
      '帮我建/改一个…框架/模板/教学法',
      'custom_learning_framework` create/update',
      'id 英文小写',
      '不必卡字数',
      'stages≤8',
      '可在开始界面选',
      '**不要立刻开课**',
      '内置不能覆盖',
      '删除只删用户框架',
    ],
    '学习框架'
  );
});

test('SKILL_BODY：开课深度 v1.5（request_start 带 mode=course 与 frameworkId 按对象猜）', () => {
  const section = sectionOf('开课深度');
  assertIncludesAll(
    section,
    [
      "mode='course'",
      'frameworkId 按对象猜',
      '书→book、概念→concept、课堂→classroom、项目/代码→project',
      '拿不准 project',
      '轻量单点概念且画像已有默认深度',
    ],
    '开课深度 v1.5'
  );
});

test('SKILL_BODY：覆盖全部 11 个工具名（新增工具不缺席）', () => {
  const tools = buildTools({ store: {} });
  assert.equal(tools.length, 11);
  for (const tool of tools) {
    assert.ok(SKILL_BODY.includes(tool.name), `SKILL_BODY 未提到 ${tool.name}`);
  }
});

test('工具描述不与 SKILL_BODY 重复：规则集中在 skill，描述只做定位', () => {
  const tools = buildTools({ store: {} });
  const render = tools.find((t) => t.name === 'custom_learning_render');
  assert.match(render.description, /skill/, 'render 描述应把规则指向 skill');
  for (const tool of tools) {
    assert.ok(!/80[–~-]160/.test(tool.description), `${tool.name} 描述不应重复 80–160 字规则`);
    assert.ok(!tool.description.includes('先审后存'), `${tool.name} 描述不应重复先审后存`);
    assert.ok(!/sections≤|glossary≤|storySteps≤/.test(tool.description), `${tool.name} 描述不应重复预算上限`);
  }
  const budgetProp = render.parameters.properties.budget;
  assert.deepEqual(budgetProp.enum, ['lean', 'standard', 'deep']);
  assert.equal(budgetProp.description, '内容预算，默认 standard');
});

test('apply() 注册内置 custom-learning skill，内容即 SKILL_BODY', async () => {
  const tmpRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'dsh-cl-skill-'));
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
    for (const tool of captured.tools.values()) assert.equal(tool.output, OK_OUTPUT);
    assert.equal(captured.skills.length, 1);

    const skill = captured.skills[0];
    assert.equal(skill.name, 'custom-learning');
    assert.equal(skill.content, SKILL_BODY);
    assert.equal(skill.source, 'runtime');
    assert.match(skill.description, /定制化教学/);
    assert.match(skill.whenToUse, /定制化学习/);
    assert.match(skill.whenToUse, /术语点查/);
    assert.match(skill.whenToUse, /展开模块/);
    assert.match(skill.whenToUse, /画像精简/);
    assert.match(skill.whenToUse, /复述/);
    assert.match(skill.whenToUse, /工作台/);
    assert.match(skill.whenToUse, /代码辅助理解/);
    assert.match(skill.whenToUse, /项目验收/);
    assert.match(skill.whenToUse, /评审视角/);
    assert.match(skill.whenToUse, /实现对不对/);
    assert.match(skill.whenToUse, /结果对过程对不对/);
    assert.match(skill.whenToUse, /画像直答/);
    assert.match(skill.whenToUse, /整理知识地图/);
    assert.match(skill.whenToUse, /接受习惯/);
    assert.match(skill.whenToUse, /学习框架/);
    assert.match(skill.whenToUse, /框架/);
    assert.match(skill.whenToUse, /概念\/书\/课堂/);
    assert.equal(captured.routes.length, 1);
    assert.equal(captured.routes[0].kind, 'prefix');
    assert.equal(captured.routes[0].path, '/api/custom-learning');

    for (const dispose of captured.disposers.reverse()) {
      if (typeof dispose === 'function') dispose();
    }
  } finally {
    await fs.rm(tmpRoot, { recursive: true, force: true });
  }
});

test('插件名与 skill 描述稳定', () => {
  assert.equal(name, 'dsh-custom-learning');
  const skill = buildTools({ store: {} });
  assert.equal(skill.length, 11);
});
