// Shared helpers for store tests. Every store is rooted in a fresh os.tmpdir()
// directory — tests never touch the real ~/.dsh or ~/.gemini data.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createStore } from '../lib/store.js';

export async function makeTempStore(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'cl-store-test-'));
  const dirs = {
    root,
    dataDir: path.join(root, 'data'),
    profilePath: path.join(root, 'gemini', 'learner-profile.md'),
    notesDir: path.join(root, 'gemini', 'notes'),
  };
  await fs.mkdir(dirs.dataDir, { recursive: true });
  const store = createStore({ dataDir: dirs.dataDir, profilePath: dirs.profilePath, notesDir: dirs.notesDir });
  if (t && typeof t.after === 'function') {
    t.after(async () => {
      await fs.rm(root, { recursive: true, force: true });
    });
  }
  return { root, dirs, store };
}

export function todayLocal(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function emptyProfileFixture(overrides = {}) {
  return {
    defaultDepth: 'L2 原理通俗版',
    defaultStepMode: 'step',
    createdAt: '2026-12-01',
    updatedAt: '2026-12-02',
    skills: [],
    projects: [],
    sources: [],
    mastered: [],
    weaknesses: [],
    history: [],
    habits: [],
    ...overrides,
  };
}

export async function writeProfileFile(store, markdown) {
  await fs.mkdir(path.dirname(store.profilePath), { recursive: true });
  await fs.writeFile(store.profilePath, markdown, 'utf8');
}
