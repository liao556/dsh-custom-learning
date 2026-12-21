import { randomUUID } from 'node:crypto';
import { createStore } from './store.js';

export const name = 'dsh-custom-learning';

const SKILL_BODY = [
  '# 定制化学习（Custom Learning · DeepSeek Harness 版）',
  '',
  '把什么都不知道的读者先当“客户”，激起兴趣看懂它能干嘛，再当“学生”每次只给一小块；结合真实知识地图、直白人话（禁用复合自嗨类比）、分步图解、轻重划词追问、树状学习地图和费曼复述双图检验。',
  '',
  '## 七条核心铁律',
  '',
  '1. **先实测，不盲讲**：永远先看真实项目文件或对话产物，再调用 custom_learning_read_profile 读取用户知识地图。',
  '2. **先当客户，再当学生**：主课必须先写 pitch（客户推介页）放在第 1 块：零文件名、零术语、零类比，只说“以前有多烦 → 它能帮你干什么 → 3 个直观好处”。等用户点下一步后才进入学生讲解。',
  '3. **禁用“内行自嗨式复合类比”**：绝不在一个比喻里堆砌多个修饰语和零件强行一一对应技术架构。能用平实大白话直接说透的直接说人话；优先借用户知识地图里真正会的东西搭桥；确实抽象才为单个小概念举一个不超过 15 字的日常例子。',
  '4. **严控单块信息量**：每个 section.content 控制在 80~160 字，短句分段，一眼扫完不累。阅读器默认以「逐块精读」每次只显示 1 张卡片。',
  '5. **一次只长出一块**：overview 与核心模块尽量配 visualSteps（2~5 步），每步包含 id、nodeLabel、nodeDetail、connectorLabel、caption。',
  '6. **一轻一重两种追问 + 复述闭环**：',
  '   - 小词卡壳（【划词秒懂·轻追问】）：不跳页，用 2~3 句直白人话解释，立即调用 custom_learning_quick_note 原地贴批注。',
  '   - 大疑惑（【划词开分支·重追问】）：跳过 pitch，只把圈出的点拆透（短句 + visualSteps），调用 custom_learning_render 传入 parentLessonId 与 branchAnchorQuote 长出学习树分支。',
  '   - 复述检验（【费曼复述检验】）：诊断用户复述，调用 custom_learning_restate 给出说对了什么、漏了哪块、以及 userModelNodes vs completeModelNodes 双图对比。',
  '7. **画像多途径建档，先审后存**：收到自述、B 站视频或课件/项目路径时（【多途径画像总结】），先读取总结成增量草稿请用户审核，用户明确确认后才调用 custom_learning_update_profile 写入！',
  '',
  '## 常用工具',
  '- custom_learning_read_profile：读取用户真实知识地图',
  '- custom_learning_update_profile：用户审核确认后合并更新知识地图',
  '- custom_learning_render：推送主课或分支课到右侧「定制化学习」面板',
  '- custom_learning_quick_note：在当前页原地贴一句秒懂批注（不切走）',
  '- custom_learning_restate：提交费曼复述诊断与双图对比',
  '',
  '## 聊天框回复原则',
  '调用 custom_learning_render 后，聊天框只用 2~3 句话精简引导，不要把整篇课程在聊天框里重复刷两遍。提醒用户如果右侧还没打开，可点右侧栏「+」→「定制化学习」。',
].join('\n');

const OK_OUTPUT = {
  schema: {
    type: 'object',
    additionalProperties: false,
    required: ['ok', 'text'],
    properties: {
      ok: { type: 'boolean' },
      text: { type: 'string' },
    },
  },
  render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
};

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk))));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(new Error('请求体不是合法 JSON'));
      }
    });
    req.on('error', reject);
  });
}

function sessionIdOf(exec) {
  try {
    if (!exec) return null;
    if (typeof exec.agent?.id === 'string' && exec.agent.id) return exec.agent.id;
    if (typeof exec.sessionId === 'string' && exec.sessionId) return exec.sessionId;
    return null;
  } catch {
    return null;
  }
}

const visualStepSchema = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    nodeLabel: { type: 'string' },
    nodeDetail: { type: 'string' },
    connectorLabel: { type: 'string' },
    caption: { type: 'string' },
    highlight: { type: 'boolean' },
  },
  required: ['id', 'nodeLabel', 'caption'],
};

export function apply(root, config = {}) {
  const store = createStore({
    dataDir: config?.dataDir,
    profilePath: config?.profilePath,
    notesDir: config?.notesDir,
  });

  let revision = 0;
  let lastSessionId = null;
  const sseClients = new Set();

  function broadcastUpdate(lessonId = null) {
    revision += 1;
    const payload = `data: ${JSON.stringify({ revision, lessonId, at: Date.now() })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  async function deliverToSession(sessionId, text) {
    const sid = sessionId || lastSessionId;
    if (!text || !String(text).trim()) return { ok: false, error: '消息内容为空' };
    const content = [{ type: 'text', text: String(text) }];

    if (sid) {
      try {
        const agent = root.get?.('agents')?.get?.(sid);
        if (typeof agent?.followup === 'function') {
          agent.followup({
            id: randomUUID(),
            role: 'user',
            content,
            source: { kind: 'plugin:' + name },
          });
          return { ok: true, mode: 'followup', sessionId: sid };
        }
      } catch {
        // fall through to sessionController
      }

      try {
        const controller = root.get?.('sessionController');
        if (typeof controller?.prompt === 'function') {
          await controller.prompt(
            { requestId: randomUUID(), sessionId: sid, mode: 'queue', content },
            new AbortController().signal
          );
          return { ok: true, mode: 'prompt', sessionId: sid };
        }
      } catch (err) {
        return { ok: false, error: '自动发送到对话失败：' + (err?.message || String(err)) };
      }
    }

    return { ok: false, error: '未检测到活跃对话会话（请先在左侧发一句消息或手动粘贴发送）' };
  }

  // 1) Register AI Tools
  root.inject(['tools'], (ctx) => {
    const register = (def) => ctx.effect(() => ctx.tools.register(def), `dsh-custom-learning: ${def.name}`);

    register({
      name: 'custom_learning_render',
      description:
        '把定制化学习课程或分支精讲推送到右侧「定制化学习」可视化阅读器。主课必须传 pitch（零术语客户推介页）+ overview（含 visualSteps）+ 短模块 sections（每块 80–160 字）。划词开分支精讲时必须传 parentLessonId 和 branchAnchorQuote。',
      parameters: {
        type: 'object',
        properties: {
          lessonId: { type: 'string', description: '课程唯一 ID；省略则自动生成' },
          parentLessonId: { type: 'string', description: '分支精讲必填：父课程 ID' },
          branchAnchorQuote: { type: 'string', description: '分支精讲来源原句' },
          branchAnchorSection: { type: 'string', description: '分支精讲来源模块名' },
          title: { type: 'string', description: '课程标题' },
          projectType: { type: 'string', description: '如：AI 插件 / Python 工具 / 前端网页 / 数据分析' },
          depth: { type: 'string', enum: ['L1', 'L2', 'L3', 'L4'], description: '讲解深度' },
          circledPromptSummary: { type: 'string', description: '本次定点精讲聚焦摘要' },
          pitch: {
            type: 'object',
            description: '主课第 1 块：30 秒客户推介页（零术语、零类比）',
            properties: {
              painPoint: { type: 'string' },
              whatItDoes: { type: 'string' },
              highlights: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    icon: { type: 'string' },
                    title: { type: 'string' },
                    desc: { type: 'string' },
                  },
                  required: ['title', 'desc'],
                },
              },
              ctaLabel: { type: 'string' },
            },
            required: ['painPoint', 'whatItDoes', 'highlights'],
          },
          overview: {
            type: 'object',
            properties: {
              oneLiner: { type: 'string' },
              visualSteps: { type: 'array', items: visualStepSchema },
              storySteps: { type: 'array', items: { type: 'string' } },
              firstPrinciples: { type: 'array', items: { type: 'string' } },
            },
            required: ['oneLiner'],
          },
          sections: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                id: { type: 'string' },
                title: { type: 'string' },
                badge: { type: 'string' },
                content: { type: 'string', description: '80–160 字直白短句' },
                analogy: { type: 'string', description: '可选：单点短例子，不超过 15 字' },
                visualSteps: { type: 'array', items: visualStepSchema },
                keyPoints: { type: 'array', items: { type: 'string' } },
                fileLinks: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      label: { type: 'string' },
                      uri: { type: 'string' },
                    },
                    required: ['label', 'uri'],
                  },
                },
              },
              required: ['id', 'title', 'content'],
            },
          },
          principlesTable: {
            type: 'array',
            items: {
              type: 'object',
              properties: { principle: { type: 'string' }, application: { type: 'string' } },
              required: ['principle', 'application'],
            },
          },
          decisions: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                chosen: { type: 'string' },
                alternative: { type: 'string' },
                tradeOff: { type: 'string' },
              },
              required: ['title', 'chosen', 'alternative', 'tradeOff'],
            },
          },
          glossary: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                term: { type: 'string' },
                intuition: { type: 'string' },
                whyNeeded: { type: 'string' },
                whereUsed: { type: 'string' },
              },
              required: ['term', 'intuition', 'whyNeeded', 'whereUsed'],
            },
          },
        },
        required: ['title'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = sessionIdOf(exec);
        if (sid) lastSessionId = sid;
        const { lesson } = await store.saveLesson(args || {});
        broadcastUpdate(lesson.lessonId);
        const text = lesson.parentLessonId
          ? `已在右侧「定制化学习」打开分支精讲：《${lesson.title}》（lessonId: ${lesson.lessonId}，父课程: ${lesson.parentLessonId}）。`
          : `已在右侧「定制化学习」打开课程：《${lesson.title}》（lessonId: ${lesson.lessonId}，默认逐块精读）。若面板未展开，请点右侧栏「+」→「定制化学习」。`;
        return { ok: true, text };
      },
    });

    register({
      name: 'custom_learning_quick_note',
      description: '在当前课程页面原地贴一条 1~3 句的直白「⚡ 一句话秒懂」批注，不打断阅读主线。',
      parameters: {
        type: 'object',
        properties: {
          lessonId: { type: 'string' },
          sectionId: { type: 'string' },
          sectionTitle: { type: 'string' },
          quote: { type: 'string' },
          answer: { type: 'string' },
        },
        required: ['lessonId', 'sectionId', 'quote', 'answer'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = sessionIdOf(exec);
        if (sid) lastSessionId = sid;
        const { entry } = await store.addQuickNote(args);
        broadcastUpdate(args.lessonId);
        return { ok: true, text: `已原地贴上秒懂批注：「${entry.quote.slice(0, 24)}」` };
      },
    });

    register({
      name: 'custom_learning_restate',
      description: '记录用户费曼复述诊断结果与「你的认知模型 vs 完整真实模型」双图对比，渲染在原模块卡片内。',
      parameters: {
        type: 'object',
        properties: {
          lessonId: { type: 'string' },
          sectionId: { type: 'string' },
          sectionTitle: { type: 'string' },
          userRestatement: { type: 'string' },
          verdict: { type: 'string', enum: ['mastered', 'partial', 'needs_review'] },
          whatIsRight: { type: 'array', items: { type: 'string' } },
          whatIsMissing: { type: 'array', items: { type: 'string' } },
          userModelNodes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                detail: { type: 'string' },
                status: { type: 'string', enum: ['correct', 'partial'] },
              },
              required: ['label'],
            },
          },
          completeModelNodes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                label: { type: 'string' },
                detail: { type: 'string' },
                status: { type: 'string', enum: ['covered', 'missing'] },
              },
              required: ['label', 'status'],
            },
          },
          suggestedConcept: {
            type: 'object',
            properties: {
              domain: { type: 'string' },
              concept: { type: 'string' },
              intuition: { type: 'string' },
            },
            required: ['domain', 'concept', 'intuition'],
          },
        },
        required: ['lessonId', 'sectionId', 'userRestatement', 'verdict', 'whatIsRight', 'whatIsMissing', 'userModelNodes', 'completeModelNodes'],
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = sessionIdOf(exec);
        if (sid) lastSessionId = sid;
        await store.recordRestateFeedback(args);
        broadcastUpdate(args.lessonId);
        return { ok: true, text: `已将复述诊断与双图对比渲染到「${args.sectionTitle || args.sectionId}」（判定：${args.verdict}）。` };
      },
    });

    register({
      name: 'custom_learning_read_profile',
      description: '读取用户当前的个人知识地图（learner-profile.md），用于按用户真实会的东西定制讲解。',
      parameters: { type: 'object', properties: {} },
      output: OK_OUTPUT,
      execute: async (_args, exec) => {
        const sid = sessionIdOf(exec);
        if (sid) lastSessionId = sid;
        const [profile, raw] = await Promise.all([store.readProfile(), store.readProfileRaw()]);
        return { ok: true, text: `档案路径：${store.profilePath}\n\n${raw}\n\n(skills: ${profile.skills.length}, mastered: ${profile.mastered.length})` };
      },
    });

    register({
      name: 'custom_learning_update_profile',
      description: '仅在用户审核确认后，增量合并更新用户个人知识地图（learner-profile.md）。',
      parameters: {
        type: 'object',
        properties: {
          defaultDepth: { type: 'string' },
          defaultStepMode: { type: 'string', enum: ['step', 'expand'] },
          addSkill: {
            type: 'object',
            properties: { domain: { type: 'string' }, level: { type: 'string' }, notes: { type: 'string' } },
            required: ['domain', 'level'],
          },
          removeSkillDomain: { type: 'string' },
          addProject: {
            type: 'object',
            properties: { name: { type: 'string' }, detail: { type: 'string' } },
            required: ['name'],
          },
          removeProjectName: { type: 'string' },
          addSource: {
            type: 'object',
            properties: { type: { type: 'string' }, title: { type: 'string' }, takeaways: { type: 'string' } },
            required: ['type', 'title'],
          },
          removeSourceTitle: { type: 'string' },
          addMastered: {
            type: 'object',
            properties: { domain: { type: 'string' }, concept: { type: 'string' }, intuition: { type: 'string' } },
            required: ['domain', 'concept', 'intuition'],
          },
          removeMasteredConcept: { type: 'string' },
          addWeakness: { type: 'string' },
          removeWeakness: { type: 'string' },
        },
      },
      output: OK_OUTPUT,
      execute: async (args, exec) => {
        const sid = sessionIdOf(exec);
        if (sid) lastSessionId = sid;
        await store.updateProfile(args || {});
        broadcastUpdate();
        return { ok: true, text: `已安全更新个人知识地图：${store.profilePath}` };
      },
    });
  });

  // 2) Register Built-in Skill
  root.inject(['skills'], (ctx) => {
    try {
      ctx.effect(() =>
        ctx.skills.register({
          name: 'custom-learning',
          description: '通用多领域 AI 项目拆解与定制化教学：先当 30 秒客户看懂，再逐块精读、分步图解、轻重划词追问、学习树地图与费曼复述双图检验。',
          whenToUse: '用户提到「定制化学习」、拆解当前项目、讲清原理、底层逻辑、知识地图、多途径建档，或收到来自右侧划词阅读器的秒懂/开分支/复述消息时使用。',
          content: SKILL_BODY,
          source: 'runtime',
          resourceBase: { kind: 'opaque', description: 'dsh-custom-learning 插件内置' },
        }),
        'dsh-custom-learning: custom-learning skill'
      );
    } catch {
      // Optional skill registry failure must not break host plugin
    }
  });

  // 3) Register HTTP + SSE API for the Right-Sidebar Client
  root.inject(['webServer'], (ctx) => {
    const server = ctx.webServer || (typeof ctx.get === 'function' ? ctx.get('webServer') : undefined);
    if (!server || typeof server.register !== 'function') return;

    const handler = async (req, res) => {
      const url = new URL(req.url, 'http://127.0.0.1');
      const route = url.pathname.replace(/^\/api\/custom-learning/, '') || '/';

      if (req.method === 'GET' && route === '/diagnostics') {
        return sendJson(res, 200, {
          ok: true,
          plugin: name,
          version: '1.0.0',
          revision,
          lastSessionId,
          profilePath: store.profilePath,
          dataDir: store.dataDir,
          sseClients: sseClients.size,
        });
      }

      if (req.method === 'GET' && route === '/state') {
        const lessonId = url.searchParams.get('lessonId') || undefined;
        const state = await store.buildState(lessonId);
        return sendJson(res, 200, { ok: true, revision, ...state });
      }

      if (req.method === 'GET' && route === '/events') {
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
        });
        res.write(`data: ${JSON.stringify({ revision, hello: true })}\n\n`);
        sseClients.add(res);
        const timer = setInterval(() => {
          try {
            res.write(': ping\n\n');
          } catch {
            clearInterval(timer);
            sseClients.delete(res);
          }
        }, 25000);
        const cleanup = () => {
          clearInterval(timer);
          sseClients.delete(res);
        };
        req.on('close', cleanup);
        req.on('error', cleanup);
        return;
      }

      if (req.method === 'POST' && route === '/highlights') {
        const body = await readBody(req);
        const result = await store.saveHighlights({ lessonId: body.lessonId, highlights: body.highlights });
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && route === '/profile') {
        const body = await readBody(req);
        const result = await store.updateProfile(body);
        broadcastUpdate();
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && route === '/export') {
        const body = await readBody(req);
        const result = await store.exportNote(body.lessonId);
        return sendJson(res, 200, result);
      }

      if (req.method === 'POST' && route === '/delete-lesson') {
        const body = await readBody(req);
        const state = await store.deleteLesson(body.lessonId);
        broadcastUpdate();
        return sendJson(res, 200, { ok: true, ...state });
      }

      if (req.method === 'POST' && route === '/send-message') {
        const body = await readBody(req);
        const result = await deliverToSession(body.sessionId, body.text);
        return sendJson(res, 200, result);
      }

      return sendJson(res, 404, { ok: false, error: `unknown route: ${req.method} ${route}` });
    };

    ctx.effect(() => {
      const disposeRoute = server.register({
        kind: 'prefix',
        path: '/api/custom-learning',
        handler: (req, res) => {
          Promise.resolve(handler(req, res)).catch((err) => {
            try {
              sendJson(res, 500, { ok: false, error: err?.message || String(err) });
            } catch {
              // ignore already closed socket
            }
          });
        },
      });
      return () => {
        for (const res of sseClients) {
          try {
            res.end();
          } catch {
            // ignore
          }
        }
        sseClients.clear();
        if (typeof disposeRoute === 'function') disposeRoute();
      };
    }, 'dsh-custom-learning: /api/custom-learning');
  });
}
