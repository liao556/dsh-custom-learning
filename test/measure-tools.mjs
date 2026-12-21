// 工具定义源码字符数测量（CONTRACT §3.3）：
// 从 `name: '<tool>'` 起，到该工具定义末尾的 `output: OK_OUTPUT` 止（含首尾）。
// 用法：node test/measure-tools.mjs [path/to/lib/index.js]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const RENDER_BUDGET = 2400;
// v1.3.0 起新增 custom_learning_workbench（共 10 个工具），总预算由 4700 调到 6200——
// 实测 name→output 4748，register 口径 4918；仍远低于 v1.0.0 的 5 工具 8238 字。
// v1.5.0 起新增 custom_learning_framework（共 11 个工具）+ request_start mode/frameworkId + render frameworkId：
// 实测 name→output 5303，register 口径 5490，仍 ≤ 6200，预算不下调也不上调。
export const TOTAL_BUDGET = 6200;
export const EXPECTED_TOOLS = 11;

export function measureToolChars(source) {
  const re = /name:\s*'(custom_learning_[a-z_]+)'/g;
  const tools = [];
  for (const match of source.matchAll(re)) {
    const start = match.index;
    const marker = 'output: OK_OUTPUT';
    const outIdx = source.indexOf(marker, start);
    if (outIdx === -1) throw new Error(`未找到 ${match[1]} 的 output: OK_OUTPUT`);
    const end = outIdx + marker.length;
    tools.push({ name: match[1], chars: end - start, start, end });
  }
  const total = tools.reduce((sum, t) => sum + t.chars, 0);
  const render = tools.find((t) => t.name === 'custom_learning_render')?.chars ?? 0;
  return { tools, total, render, count: tools.length };
}

// 更保守的口径：从 `register({` 起算到 `output: OK_OUTPUT` 止（含 register 包装）。
export function measureRegisterToolChars(source) {
  const re = /register\(\{\s*name:\s*'(custom_learning_[a-z_]+)'/g;
  const marker = 'output: OK_OUTPUT';
  const tools = [];
  for (const match of source.matchAll(re)) {
    const start = match.index;
    const outIdx = source.indexOf(marker, start);
    if (outIdx === -1) throw new Error(`未找到 ${match[1]} 的 output: OK_OUTPUT`);
    const end = outIdx + marker.length;
    tools.push({ name: match[1], chars: end - start, start, end });
  }
  const total = tools.reduce((sum, t) => sum + t.chars, 0);
  const render = tools.find((t) => t.name === 'custom_learning_render')?.chars ?? 0;
  return { tools, total, render, count: tools.length };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const target = process.argv[2] || path.join(here, '..', 'lib', 'index.js');
  const source = fs.readFileSync(target, 'utf8');
  const result = measureToolChars(source);
  const alt = measureRegisterToolChars(source);
  for (const t of result.tools) {
    const a = alt.tools.find((x) => x.name === t.name);
    console.log(`${t.name.padEnd(34)} ${String(t.chars).padStart(5)}  (from register: ${a ? a.chars : '-'})`);
  }
  console.log('-'.repeat(60));
  console.log(`${'TOTAL (name→output)'.padEnd(34)} ${String(result.total).padStart(5)}  (budget ${TOTAL_BUDGET})`);
  console.log(`${'TOTAL (register({→output)'.padEnd(34)} ${String(alt.total).padStart(5)}  (budget ${TOTAL_BUDGET})`);
  console.log(`${'render (name→output)'.padEnd(34)} ${String(result.render).padStart(5)}  (budget ${RENDER_BUDGET})`);
  console.log(`${'render (register({→output)'.padEnd(34)} ${String(alt.render).padStart(5)}  (budget ${RENDER_BUDGET})`);
  console.log(`tools: ${result.count}/${EXPECTED_TOOLS} (register pattern: ${alt.count}/${EXPECTED_TOOLS})`);
}
