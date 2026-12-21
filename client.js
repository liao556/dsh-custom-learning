/**
 * dsh-custom-learning —— 浏览器半边：DeepSeek Harness 右侧栏「定制化学习」阅读器
 *
 * 约定：
 *   1. 非 ESM 自注册脚本：window.__ModuleLoader__.load({ id, factory })
 *   2. 右侧栏入口：ctx.sidebarRightTabs.register + slots.inject('sidebar.right.pane.tab' / '.title')
 *   3. 宿主通信：/api/custom-learning/* (HTTP + SSE 实时刷新)
 */
window.__ModuleLoader__.load({
  id: 'dsh-custom-learning',
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    const React = require('react');
    const h = React.createElement;
    const API = '/api/custom-learning';
    const ID = 'custom-learning';
    const STYLE_ID = 'dsh-custom-learning/client.css';

    const CSS = `
.cl-dsh-root {
  --bg-1: var(--dsw-alias-bg-base, #ffffff);
  --bg-2: var(--dsw-alias-bg-overlay, rgba(127, 127, 127, 0.06));
  --bg-3: var(--dsw-alias-bg-hover, rgba(127, 127, 127, 0.12));
  --fg-1: var(--dsw-alias-label-primary, #1f2937);
  --fg-2: var(--dsw-alias-label-secondary, #4b5563);
  --fg-3: var(--dsw-alias-label-tertiary, #6b7280);
  --bd-1: var(--dsw-alias-border-default, rgba(127, 127, 127, 0.30));
  --bd-2: var(--dsw-alias-border-l2, rgba(127, 127, 127, 0.18));
  --accent: #0d9488;
  --accent-strong: #0f766e;
  --accent-soft: rgba(13, 148, 136, 0.14);
  --blue: #2563eb;
  --blue-soft: rgba(37, 99, 235, 0.14);
  --hl-bg: rgba(250, 204, 21, 0.32);
  --hl-border: #eab308;
  --qn-bg: rgba(20, 184, 166, 0.15);
  --qn-border: #0d9488;
  --ok-bg: rgba(34, 197, 94, 0.14);
  --ok-fg: #16a34a;
  --ok-bd: #22c55e;
  --warn-bg: rgba(249, 115, 22, 0.15);
  --warn-fg: #ea580c;
  --warn-bd: #f97316;
  --danger: #ef4444;
  --danger-soft: rgba(239, 68, 68, 0.12);
  position: relative;
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--bg-1);
  color: var(--fg-1);
  font-size: 13.5px;
  line-height: 1.65;
  box-sizing: border-box;
}
.cl-dsh-root * { box-sizing: border-box; }
.cl-dsh-root .hidden { display: none !important; }
.cl-dsh-scroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; }

.cl-dsh-root .app-header {
  position: sticky; top: 0; z-index: 20;
  background: var(--bg-1); border-bottom: 1px solid var(--bd-2);
  padding: 10px 14px 0;
}
.cl-dsh-root .breadcrumb-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-bottom: 6px; font-size: 11.5px; }
.cl-dsh-root .crumb-btn { border: none; background: var(--blue-soft); color: #60a5fa; font-weight: 600; font-size: 11px; padding: 2px 8px; border-radius: 999px; cursor: pointer; max-width: 170px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cl-dsh-root .crumb-sep { color: var(--fg-3); }
.cl-dsh-root .crumb-current { color: var(--fg-2); font-weight: 600; font-size: 11px; }
.cl-dsh-root .header-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.cl-dsh-root .header-title-wrap { min-width: 0; flex: 1; }
.cl-dsh-root .brand-row { display: flex; align-items: center; gap: 6px; margin-bottom: 2px; }
.cl-dsh-root .brand-dot { width: 8px; height: 8px; border-radius: 999px; background: linear-gradient(135deg, var(--blue), var(--accent)); }
.cl-dsh-root .brand-label { font-size: 11px; font-weight: 600; color: var(--fg-3); }
.cl-dsh-root .lesson-title { margin: 0; font-size: 15.5px; font-weight: 700; line-height: 1.35; word-break: break-word; color: var(--fg-1); }
.cl-dsh-root .header-controls { display: flex; align-items: center; gap: 6px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
.cl-dsh-root .btn-mode { border: 1px solid var(--bd-1); background: var(--bg-2); color: var(--fg-1); font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 8px; cursor: pointer; white-space: nowrap; }
.cl-dsh-root .btn-mode.active { border-color: var(--accent); background: var(--accent-soft); color: #14b8a6; }
.cl-dsh-root .depth-switcher { display: inline-flex; background: var(--bg-3); padding: 2px; border-radius: 8px; gap: 2px; }
.cl-dsh-root .depth-pill { border: none; background: transparent; color: var(--fg-2); font-size: 11px; font-weight: 600; padding: 3px 6px; border-radius: 6px; cursor: pointer; }
.cl-dsh-root .depth-pill.active { background: var(--bg-1); color: #14b8a6; }
.cl-dsh-root .tab-bar { display: flex; gap: 4px; margin-top: 8px; }
.cl-dsh-root .tab-btn { border: none; background: transparent; color: var(--fg-3); font-size: 12.5px; font-weight: 600; padding: 7px 10px; border-bottom: 2px solid transparent; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; }
.cl-dsh-root .tab-btn.active { color: #14b8a6; border-bottom-color: var(--accent); }
.cl-dsh-root .tab-count { font-size: 10.5px; background: var(--bg-3); color: var(--fg-2); padding: 0 6px; border-radius: 999px; line-height: 1.5; }

.cl-dsh-root .app-main { flex: 1; padding: 12px 14px 86px; }
.cl-dsh-root .empty-state { text-align: center; padding: 34px 16px; background: var(--bg-2); border: 1px dashed var(--bd-1); border-radius: 14px; margin-top: 8px; }
.cl-dsh-root .empty-icon { font-size: 32px; margin-bottom: 8px; }
.cl-dsh-root .empty-state h2 { margin: 0 0 8px; font-size: 15.5px; }
.cl-dsh-root .empty-desc { margin: 0 auto 16px; max-width: 340px; color: var(--fg-2); font-size: 12.5px; line-height: 1.8; }
.cl-dsh-root .empty-actions { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }

.cl-dsh-root .reader-tip { padding: 7px 10px; margin-bottom: 10px; background: var(--accent-soft); border: 1px solid rgba(13, 148, 136, 0.28); border-radius: 8px; font-size: 11.5px; color: var(--fg-2); }
.cl-dsh-root .circled-banner { padding: 9px 12px; margin-bottom: 12px; border-radius: 10px; background: var(--blue-soft); border-left: 3px solid var(--blue); font-size: 12px; }

.cl-dsh-root .stage-strip { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 10px; }
.cl-dsh-root .stage-pill { border: 1px solid var(--bd-2); background: var(--bg-2); color: var(--fg-3); font-size: 11px; font-weight: 600; padding: 4px 9px; border-radius: 999px; cursor: pointer; max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cl-dsh-root .stage-pill.done { background: var(--ok-bg); border-color: rgba(34, 197, 94, 0.35); color: var(--ok-fg); }
.cl-dsh-root .stage-pill.active { background: var(--accent); border-color: var(--accent); color: #fff; }
.cl-dsh-root .stage-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 2px 2px; }
.cl-dsh-root .stage-indicator { font-size: 11.5px; font-weight: 600; color: var(--fg-3); }

.cl-dsh-root .card { background: var(--bg-2); border: 1px solid var(--bd-2); border-radius: 12px; padding: 13px 14px; margin-bottom: 12px; }
.cl-dsh-root .card-overview { border-color: rgba(13, 148, 136, 0.34); background: linear-gradient(180deg, var(--accent-soft), var(--bg-2) 55%); }
.cl-dsh-root .card-hero { border-color: rgba(37, 99, 235, 0.3); background: linear-gradient(180deg, var(--blue-soft), var(--bg-2) 60%); }
.cl-dsh-root .card-pitch { border-color: rgba(37, 99, 235, 0.3); background: linear-gradient(160deg, var(--blue-soft), var(--bg-1) 48%, var(--accent-soft)); padding: 18px 16px; }
.cl-dsh-root .pitch-badge { display: inline-block; font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; background: var(--blue-soft); color: #60a5fa; margin-bottom: 10px; }
.cl-dsh-root .pitch-pain { font-size: 12.5px; color: var(--fg-2); background: var(--bg-1); border-left: 3px solid var(--warn-bd); border-radius: 8px; padding: 9px 11px; margin: 0 0 12px; line-height: 1.6; }
.cl-dsh-root .pitch-main { font-size: 16px; font-weight: 700; line-height: 1.5; margin: 0 0 14px; }
.cl-dsh-root .pitch-grid { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }
.cl-dsh-root .pitch-tile { display: flex; align-items: flex-start; gap: 10px; padding: 10px 12px; border-radius: 10px; background: var(--bg-1); border: 1px solid var(--bd-2); }
.cl-dsh-root .pitch-tile-icon { font-size: 18px; line-height: 1.2; flex-shrink: 0; }
.cl-dsh-root .pitch-tile-title { font-size: 13px; font-weight: 700; }
.cl-dsh-root .pitch-tile-desc { font-size: 12px; color: var(--fg-2); margin-top: 2px; }
.cl-dsh-root .pitch-cta { width: 100%; padding: 10px 14px; font-size: 13.5px; border-radius: 10px; }

.cl-dsh-root .card-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.cl-dsh-root .card-title-group { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; min-width: 0; }
.cl-dsh-root .card-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
.cl-dsh-root .card-header h3 { margin: 0; font-size: 14px; font-weight: 700; }
.cl-dsh-root .section-badge { font-size: 10.5px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: var(--accent-soft); color: #14b8a6; white-space: nowrap; }
.cl-dsh-root .pill-subtle { font-size: 10.5px; font-weight: 600; padding: 1px 6px; border-radius: 999px; background: var(--bg-3); color: var(--fg-2); white-space: nowrap; }
.cl-dsh-root .one-liner { font-size: 13.5px; font-weight: 600; margin: 0 0 10px; user-select: text; }

.cl-dsh-root .visual-board { background: var(--bg-1); border: 1px solid var(--bd-2); border-radius: 10px; padding: 10px 11px; margin: 10px 0; }
.cl-dsh-root .vb-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
.cl-dsh-root .vb-title { font-size: 11px; font-weight: 700; color: var(--fg-3); }
.cl-dsh-root .vb-progress { font-size: 11px; font-weight: 600; color: #14b8a6; }
.cl-dsh-root .vb-canvas { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 9px; }
.cl-dsh-root .vb-connector { display: inline-flex; flex-direction: column; align-items: center; color: var(--fg-3); font-size: 12px; line-height: 1.1; padding: 0 2px; }
.cl-dsh-root .vb-conn-label { font-size: 10px; color: var(--fg-3); white-space: nowrap; }
.cl-dsh-root .vb-node { display: flex; flex-direction: column; align-items: flex-start; padding: 7px 10px; border-radius: 9px; border: 1.5px solid var(--bd-1); background: var(--bg-2); color: var(--fg-1); font-size: 12px; font-weight: 600; cursor: pointer; text-align: left; }
.cl-dsh-root .vb-node.is-current { border-color: var(--accent); background: var(--accent-soft); }
.cl-dsh-root .vb-node.is-circled { background: var(--hl-bg); border-color: var(--hl-border); }
.cl-dsh-root .vb-node-sub { font-size: 10.5px; font-weight: 400; color: var(--fg-3); margin-top: 1px; }
.cl-dsh-root .vb-caption-box { padding: 8px 10px; border-radius: 8px; background: var(--bg-2); border-left: 3px solid var(--accent); font-size: 12.5px; margin-bottom: 8px; user-select: text; }
.cl-dsh-root .vb-caption-list { margin: 0 0 8px; padding-left: 18px; font-size: 12px; color: var(--fg-2); user-select: text; }
.cl-dsh-root .vb-controls { display: flex; align-items: center; justify-content: space-between; gap: 6px; flex-wrap: wrap; }
.cl-dsh-root .vb-nav { display: flex; gap: 6px; align-items: center; }

.cl-dsh-root .section-body { white-space: pre-wrap; word-break: break-word; font-size: 13px; line-height: 1.72; user-select: text; }
.cl-dsh-root .analogy-box { margin-top: 9px; padding: 8px 10px; border-radius: 8px; background: var(--bg-1); border-left: 3px solid var(--blue); font-size: 12.5px; color: var(--fg-2); user-select: text; }
.cl-dsh-root .kp-list { margin: 8px 0 0; padding-left: 18px; font-size: 12.5px; color: var(--fg-2); user-select: text; }
.cl-dsh-root .kp-list li { margin-bottom: 3px; }
.cl-dsh-root .file-links { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 9px; }
.cl-dsh-root .file-link-tag { display: inline-flex; align-items: center; gap: 4px; padding: 3px 8px; border-radius: 6px; border: 1px solid var(--bd-1); background: var(--bg-1); color: #60a5fa; font-size: 11.5px; }

.cl-dsh-root mark.hl-mark { background: var(--hl-bg); color: inherit; border-bottom: 2px solid var(--hl-border); border-radius: 3px; padding: 0 2px; cursor: pointer; }
.cl-dsh-root .qn-mark { background: var(--qn-bg); border-bottom: 2px dotted var(--qn-border); border-radius: 3px; padding: 0 2px; }
.cl-dsh-root .quick-notes-box { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: var(--qn-bg); border: 1px solid rgba(13, 148, 136, 0.28); }
.cl-dsh-root .qn-heading { font-size: 11.5px; font-weight: 700; color: #14b8a6; margin-bottom: 4px; }
.cl-dsh-root .qn-item { font-size: 12px; margin-bottom: 5px; user-select: text; }
.cl-dsh-root .qn-quote { font-weight: 600; color: var(--fg-2); }

.cl-dsh-root .restate-box { margin-top: 10px; padding: 10px; border-radius: 9px; background: var(--bg-1); border: 1px dashed var(--accent); }
.cl-dsh-root .restate-box label { display: block; font-size: 12px; font-weight: 600; color: #14b8a6; margin-bottom: 5px; }
.cl-dsh-root .restate-feedback { margin-top: 10px; padding: 10px 11px; border-radius: 10px; background: var(--bg-1); border: 1px solid var(--bd-1); }
.cl-dsh-root .rf-header { display: flex; justify-content: space-between; align-items: center; gap: 6px; margin-bottom: 6px; }
.cl-dsh-root .rf-verdict { font-size: 11.5px; font-weight: 700; padding: 2px 8px; border-radius: 999px; }
.cl-dsh-root .rf-verdict.mastered { background: var(--ok-bg); color: var(--ok-fg); }
.cl-dsh-root .rf-verdict.partial { background: var(--hl-bg); }
.cl-dsh-root .rf-verdict.needs_review { background: var(--warn-bg); color: var(--warn-fg); }
.cl-dsh-root .rf-lists { font-size: 12px; margin-bottom: 8px; }
.cl-dsh-root .rf-lists ul { margin: 3px 0 6px; padding-left: 18px; }
.cl-dsh-root .dual-model { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
.cl-dsh-root .model-row { padding: 8px; border-radius: 8px; background: var(--bg-2); border: 1px solid var(--bd-2); }
.cl-dsh-root .model-label { font-size: 11px; font-weight: 700; color: var(--fg-3); margin-bottom: 6px; }
.cl-dsh-root .model-chain { display: flex; flex-wrap: wrap; align-items: center; gap: 5px; }
.cl-dsh-root .m-node { padding: 4px 8px; border-radius: 7px; font-size: 11.5px; font-weight: 600; border: 1.5px solid var(--ok-bd); background: var(--ok-bg); }
.cl-dsh-root .m-node.partial { border-color: var(--hl-border); background: var(--hl-bg); }
.cl-dsh-root .m-node.missing { border-style: dashed; border-color: var(--warn-bd); background: var(--warn-bg); color: var(--warn-fg); }
.cl-dsh-root .m-tag { font-size: 9.5px; font-weight: 700; margin-left: 3px; }
.cl-dsh-root .flow-arrow { color: var(--fg-3); font-size: 12px; }

.cl-dsh-root .btn-confused, .cl-dsh-root .btn-restate, .cl-dsh-root .btn-mastered {
  border: 1px solid var(--bd-1); background: var(--bg-1); color: var(--fg-2);
  font-size: 11px; font-weight: 600; padding: 3px 8px; border-radius: 999px; cursor: pointer; white-space: nowrap;
}
.cl-dsh-root .btn-confused:hover, .cl-dsh-root .btn-confused.is-circled { border-color: var(--hl-border); background: var(--hl-bg); color: var(--fg-1); }
.cl-dsh-root .btn-restate:hover { border-color: var(--accent); background: var(--accent-soft); color: #14b8a6; }
.cl-dsh-root .btn-mastered:hover, .cl-dsh-root .btn-mastered.is-mastered { border-color: var(--ok-bd); background: var(--ok-bg); color: var(--ok-fg); }

.cl-dsh-root .data-table { width: 100%; border-collapse: collapse; font-size: 12.5px; user-select: text; }
.cl-dsh-root .data-table th, .cl-dsh-root .data-table td { text-align: left; padding: 7px 8px; border-bottom: 1px solid var(--bd-2); vertical-align: top; }
.cl-dsh-root .data-table th { font-size: 11.5px; color: var(--fg-3); }
.cl-dsh-root .decision-item, .cl-dsh-root .glossary-item { padding: 9px 11px; border-radius: 9px; background: var(--bg-1); border: 1px solid var(--bd-2); margin-bottom: 8px; user-select: text; }
.cl-dsh-root .decision-head, .cl-dsh-root .glossary-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; }
.cl-dsh-root .decision-title { font-weight: 700; font-size: 13px; }
.cl-dsh-root .decision-meta, .cl-dsh-root .glossary-line { font-size: 12px; color: var(--fg-2); margin: 2px 0; }
.cl-dsh-root .glossary-term { font-weight: 700; color: #14b8a6; }
.cl-dsh-root .glossary-grid { display: flex; flex-direction: column; gap: 8px; }

.cl-dsh-root .tree-container { display: flex; flex-direction: column; gap: 10px; }
.cl-dsh-root .tree-branch-group { display: flex; flex-direction: column; gap: 6px; }
.cl-dsh-root .tree-children { margin-left: 16px; padding-left: 12px; border-left: 2px solid var(--bd-1); display: flex; flex-direction: column; gap: 6px; }
.cl-dsh-root .tree-node-card { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding: 10px 12px; border-radius: 10px; background: var(--bg-2); border: 1px solid var(--bd-2); }
.cl-dsh-root .tree-node-card.active { border-color: var(--accent); background: var(--accent-soft); }
.cl-dsh-root .tree-anchor { display: inline-block; font-size: 11px; color: #60a5fa; background: var(--blue-soft); padding: 1px 7px; border-radius: 6px; margin-bottom: 4px; }
.cl-dsh-root .tree-title { font-weight: 700; font-size: 13px; }
.cl-dsh-root .tree-meta { font-size: 11px; color: var(--fg-3); margin-top: 2px; }
.cl-dsh-root .tree-actions { display: flex; gap: 5px; flex-shrink: 0; }

.cl-dsh-root .btn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; padding: 6px 12px; border-radius: 8px; font-size: 12.5px; font-weight: 600; cursor: pointer; border: 1px solid transparent; }
.cl-dsh-root .btn:disabled { opacity: 0.45; cursor: not-allowed; }
.cl-dsh-root .btn-sm { padding: 4px 9px; font-size: 11.5px; }
.cl-dsh-root .btn-primary { background: var(--accent); color: #fff; }
.cl-dsh-root .btn-accent { background: linear-gradient(135deg, #2563eb, #0d9488); color: #fff; }
.cl-dsh-root .btn-secondary { background: var(--bg-1); color: var(--fg-1); border-color: var(--bd-1); }
.cl-dsh-root .btn-ghost { background: transparent; color: var(--fg-2); border-color: var(--bd-2); }
.cl-dsh-root .btn-danger-ghost { background: transparent; color: var(--danger); border: none; padding: 3px 6px; font-size: 11.5px; border-radius: 6px; cursor: pointer; }
.cl-dsh-root .btn-danger-ghost:hover { background: var(--danger-soft); }

.cl-dsh-root .prefs-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.cl-dsh-root .form-field { margin-bottom: 10px; }
.cl-dsh-root .form-field label { display: block; font-size: 11.5px; font-weight: 600; color: var(--fg-2); margin-bottom: 4px; }
.cl-dsh-root .input, .cl-dsh-root .textarea { width: 100%; padding: 7px 10px; border-radius: 8px; border: 1px solid var(--bd-1); background: var(--bg-1); color: var(--fg-1); font: inherit; font-size: 12.5px; }
.cl-dsh-root .textarea { resize: vertical; line-height: 1.55; }
.cl-dsh-root .form-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.cl-dsh-root .muted-text { color: var(--fg-3); font-size: 11.5px; }
.cl-dsh-root .small-gap { margin: 0 0 8px; }
.cl-dsh-root .path-hint { word-break: break-all; }
.cl-dsh-root .item-list { display: flex; flex-direction: column; gap: 6px; margin-bottom: 8px; }
.cl-dsh-root .item-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; padding: 7px 10px; border-radius: 8px; background: var(--bg-1); border: 1px solid var(--bd-2); font-size: 12px; }
.cl-dsh-root .inline-add-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.cl-dsh-root .span-2 { grid-column: span 2; }
.cl-dsh-root .inline-add-row { display: flex; gap: 6px; }
.cl-dsh-root .inline-add-row .input { flex: 1; }
.cl-dsh-root .tag-list { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.cl-dsh-root .weak-tag { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 999px; background: var(--hl-bg); font-size: 12px; }
.cl-dsh-root .weak-tag button { border: none; background: transparent; color: var(--fg-2); cursor: pointer; padding: 0 2px; font-size: 13px; }

.cl-dsh-root .highlight-tray { position: absolute; left: 0; right: 0; bottom: 0; z-index: 30; background: var(--bg-1); border-top: 1px solid var(--bd-1); box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.14); }
.cl-dsh-root .tray-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px; }
.cl-dsh-root .tray-toggle { display: inline-flex; align-items: center; gap: 6px; border: none; background: transparent; color: var(--fg-1); font-weight: 700; font-size: 12.5px; cursor: pointer; padding: 4px 2px; }
.cl-dsh-root .tray-dot { width: 9px; height: 9px; border-radius: 999px; background: var(--hl-border); }
.cl-dsh-root .tray-count { min-width: 19px; padding: 0 6px; border-radius: 999px; background: var(--hl-bg); border: 1px solid var(--hl-border); font-size: 11px; text-align: center; }
.cl-dsh-root .tray-arrow { font-size: 10px; color: var(--fg-3); }
.cl-dsh-root .tray-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
.cl-dsh-root .tray-drawer { max-height: 220px; overflow-y: auto; border-top: 1px solid var(--bd-2); padding: 10px 12px; background: var(--bg-2); }
.cl-dsh-root .highlight-list { display: flex; flex-direction: column; gap: 8px; }
.cl-dsh-root .hl-item { background: var(--bg-1); border: 1px solid var(--bd-2); border-left: 3px solid var(--hl-border); border-radius: 8px; padding: 8px 10px; }
.cl-dsh-root .hl-item-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin-bottom: 4px; }
.cl-dsh-root .hl-sec-tag { font-size: 10.5px; font-weight: 600; color: var(--fg-3); }
.cl-dsh-root .hl-remove { border: none; background: transparent; color: var(--fg-3); cursor: pointer; font-size: 15px; line-height: 1; }
.cl-dsh-root .hl-quote { font-size: 12px; background: var(--hl-bg); padding: 3px 6px; border-radius: 4px; margin-bottom: 5px; word-break: break-word; }
.cl-dsh-root .hl-note-input { width: 100%; padding: 4px 8px; border-radius: 6px; border: 1px solid var(--bd-2); background: var(--bg-2); color: var(--fg-1); font-size: 11.5px; }

.cl-dsh-root .selection-popover { position: fixed; z-index: 9999; display: inline-flex; align-items: center; background: #0f172a; color: #f8fafc; border-radius: 999px; padding: 4px; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); border: 1px solid rgba(255, 255, 255, 0.16); white-space: nowrap; }
.cl-dsh-root .pop-btn { border: none; background: transparent; color: #f8fafc; font-size: 11.5px; font-weight: 600; padding: 5px 9px; border-radius: 999px; cursor: pointer; }
.cl-dsh-root .pop-btn:hover { background: rgba(255, 255, 255, 0.14); }
.cl-dsh-root .pop-quick:hover { color: #5eead4; }
.cl-dsh-root .pop-circle:hover { color: #fde047; }
.cl-dsh-root .pop-branch:hover { color: #93c5fd; }
.cl-dsh-root .pop-sep { width: 1px; height: 15px; background: rgba(255, 255, 255, 0.22); }

.cl-dsh-root .toast { position: absolute; left: 50%; bottom: 60px; transform: translateX(-50%); z-index: 70; background: #0f172a; color: #f8fafc; padding: 8px 14px; border-radius: 999px; font-size: 12px; font-weight: 600; box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); max-width: calc(100% - 28px); text-align: center; }

/* ===== v1.1: 查词 / 术语卡 / 队列 / 确认条 / 撤销条 / 画像整理 ===== */
.cl-dsh-root .btn-lookup.is-active { border-color: var(--accent); background: var(--accent-soft); color: #14b8a6; }
.cl-dsh-root .pop-explain:hover { color: #5eead4; }
.cl-dsh-root .term-mark { background: rgba(20, 184, 166, 0.12); border-bottom: 2px dashed #14b8a6; border-radius: 3px; padding: 0 1px; cursor: pointer; }
.cl-dsh-root .glossary-mark { background: rgba(37, 99, 235, 0.08); border-bottom: 2px dotted #60a5fa; border-radius: 3px; padding: 0 1px; cursor: pointer; }
.cl-dsh-root .term-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.cl-dsh-root .term-chip { display: inline-flex; align-items: center; gap: 4px; border: 1px solid rgba(20, 184, 166, 0.36); background: rgba(20, 184, 166, 0.10); color: #14b8a6; font-size: 11.5px; font-weight: 600; padding: 3px 9px; border-radius: 999px; cursor: pointer; }
.cl-dsh-root .term-chip:hover { background: rgba(20, 184, 166, 0.20); }

.cl-dsh-root .lookup-pending { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.cl-dsh-root .lookup-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; padding: 8px 10px; margin-bottom: 10px; border: 1px solid rgba(13, 148, 136, 0.32); background: var(--accent-soft); border-radius: 10px; }
.cl-dsh-root .lookup-bar-title { font-size: 11.5px; font-weight: 700; color: #14b8a6; }
.cl-dsh-root .lookup-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 3px 9px; border-radius: 999px; font-size: 11.5px; font-weight: 600; background: var(--bg-1); border: 1px solid var(--bd-2); color: var(--fg-1); }
.cl-dsh-root .lookup-chip.is-pending { background: var(--blue-soft); border-color: rgba(37, 99, 235, 0.34); color: var(--fg-1); }
.cl-dsh-root .lookup-chip-x { border: none; background: transparent; color: var(--fg-3); cursor: pointer; font-size: 14px; line-height: 1; padding: 0 1px; }
.cl-dsh-root .lookup-chip-x:hover { color: var(--danger); }
.cl-dsh-root .lookup-confirm { position: fixed; z-index: 9998; display: flex; align-items: center; flex-wrap: wrap; gap: 4px; max-width: calc(100vw - 16px); padding: 6px 8px; border-radius: 12px; background: #0f172a; color: #f8fafc; border: 1px solid rgba(255, 255, 255, 0.16); box-shadow: 0 8px 24px rgba(0, 0, 0, 0.35); }
.cl-dsh-root .lookup-confirm-text { font-size: 11.5px; font-weight: 600; padding: 0 5px; max-width: 240px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cl-dsh-root .lookup-now { color: #5eead4; }
.cl-dsh-root .lookup-queue-add { color: #93c5fd; }
.cl-dsh-root .lookup-cancel { color: #cbd5e1; }

.cl-dsh-root .term-layer { position: fixed; z-index: 9400; width: 320px; max-width: calc(100vw - 16px); max-height: 60vh; overflow-y: auto; padding: 12px 12px 10px; border-radius: 12px; background: var(--bg-1); color: var(--fg-1); border: 1px solid var(--bd-1); box-shadow: 0 14px 36px rgba(0, 0, 0, 0.32); }
.cl-dsh-root .term-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; }
.cl-dsh-root .term-card-title-wrap { min-width: 0; }
.cl-dsh-root .term-card-breadcrumb { display: flex; flex-wrap: wrap; align-items: center; gap: 2px; margin-bottom: 2px; font-size: 11px; color: var(--fg-3); }
.cl-dsh-root .term-crumb { border: none; background: transparent; color: #60a5fa; cursor: pointer; padding: 0; font-size: 11px; font-weight: 600; }
.cl-dsh-root .term-crumb:hover { text-decoration: underline; }
.cl-dsh-root .term-crumb-sep { color: var(--fg-3); font-size: 11px; }
.cl-dsh-root .term-card-title { font-size: 13.5px; font-weight: 700; line-height: 1.45; word-break: break-word; }
.cl-dsh-root .term-card-close { flex-shrink: 0; border: none; background: transparent; color: var(--fg-3); font-size: 18px; line-height: 1; cursor: pointer; padding: 0 2px; }
.cl-dsh-root .term-card-close:hover { color: var(--fg-1); }
.cl-dsh-root .term-card-answer { margin-top: 8px; font-size: 12.5px; line-height: 1.72; white-space: pre-wrap; word-break: break-word; user-select: text; }
.cl-dsh-root .term-card-line { margin-bottom: 5px; }
.cl-dsh-root .term-card-line strong { color: var(--fg-2); }
.cl-dsh-root .term-card-context { margin-top: 8px; padding: 6px 8px; border-radius: 7px; background: var(--bg-2); font-size: 11px; line-height: 1.55; color: var(--fg-3); user-select: text; }
.cl-dsh-root .term-card-actions { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 10px; }
.cl-dsh-root .term-depth-hint { margin-top: 8px; font-size: 11px; color: var(--warn-fg); }

.cl-dsh-root .expand-summary { margin-bottom: 8px; font-size: 12.5px; line-height: 1.7; color: var(--fg-2); }
.cl-dsh-root .expand-pending { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; font-weight: 600; color: var(--fg-3); }
.cl-dsh-root .expand-pending::before { content: ''; width: 9px; height: 9px; border-radius: 999px; border: 2px solid var(--accent); border-top-color: transparent; animation: cl-spin 0.8s linear infinite; }
@keyframes cl-spin { to { transform: rotate(360deg); } }

.cl-dsh-root .modal { position: absolute; inset: 0; z-index: 10050; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(15, 23, 42, 0.45); }
.cl-dsh-root .modal-box { width: 100%; max-width: 320px; padding: 14px; border-radius: 12px; background: var(--bg-1); color: var(--fg-1); border: 1px solid var(--bd-1); box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35); }
.cl-dsh-root .modal-title { margin-bottom: 6px; font-size: 13.5px; font-weight: 700; word-break: break-word; }
.cl-dsh-root .modal-message { margin-bottom: 12px; font-size: 12.5px; line-height: 1.65; color: var(--fg-2); white-space: pre-wrap; word-break: break-word; }
.cl-dsh-root .modal-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.cl-dsh-root .btn-danger { background: var(--danger); color: #fff; }
.cl-dsh-root .undo-bar { position: absolute; left: 50%; bottom: 104px; transform: translateX(-50%); z-index: 80; display: flex; align-items: center; gap: 10px; max-width: calc(100% - 24px); padding: 8px 12px; border-radius: 10px; background: #0f172a; color: #f8fafc; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35); font-size: 12px; font-weight: 600; }
.cl-dsh-root .undo-text { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cl-dsh-root .undo-btn { flex-shrink: 0; border: none; background: rgba(255, 255, 255, 0.16); color: #5eead4; font-size: 11.5px; font-weight: 700; padding: 4px 10px; border-radius: 999px; cursor: pointer; }
.cl-dsh-root .undo-btn:hover { background: rgba(255, 255, 255, 0.26); }

.cl-dsh-root .card-profile-meta { border-color: rgba(13, 148, 136, 0.30); }
.cl-dsh-root .profile-stats { margin-bottom: 8px; padding: 7px 9px; border-radius: 8px; background: var(--bg-1); border: 1px solid var(--bd-2); font-size: 11.5px; line-height: 1.6; color: var(--fg-2); user-select: text; }
.cl-dsh-root .pf-toggle { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 12px; color: var(--fg-2); cursor: pointer; user-select: none; }
.cl-dsh-root .pf-toggle input { accent-color: var(--accent); }
.cl-dsh-root .pf-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 4px; }
.cl-dsh-root .preview-box { margin-top: 10px; padding: 10px 11px; border-radius: 10px; background: var(--bg-1); border: 1px solid var(--bd-1); }
.cl-dsh-root .preview-title { margin-bottom: 6px; font-size: 12.5px; font-weight: 700; }
.cl-dsh-root .preview-stats { display: flex; flex-wrap: wrap; gap: 5px 8px; margin-bottom: 6px; }
.cl-dsh-root .preview-stat { padding: 2px 8px; border-radius: 999px; background: var(--bg-2); border: 1px solid var(--bd-2); font-size: 11px; font-weight: 600; color: var(--fg-2); }
.cl-dsh-root .preview-row { font-size: 12px; line-height: 1.7; color: var(--fg-2); user-select: text; }
.cl-dsh-root .preview-row strong { color: var(--fg-1); }
.cl-dsh-root .preview-summary { margin: 4px 0 6px; padding: 7px 9px; border-radius: 7px; background: var(--bg-2); white-space: pre-wrap; word-break: break-word; }
.cl-dsh-root .preview-samples { margin: 0 0 6px 2px; }
.cl-dsh-root .preview-sample-line { font-size: 11.5px; line-height: 1.65; word-break: break-word; }
.cl-dsh-root .preview-sample-line.is-add { color: var(--ok-fg); }
.cl-dsh-root .preview-sample-line.is-remove { color: var(--warn-fg); }
.cl-dsh-root .preview-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 9px; }
.cl-dsh-root .tree-search-row { margin-top: 8px; }
.cl-dsh-root .tree-search { width: 100%; }
.cl-dsh-root .toast { z-index: 10060; }
/* 窄侧栏下头部自动换行：标题不再被查词 / 逐块 / 深度按钮挤成竖排 */
.cl-dsh-root .header-top { flex-wrap: wrap; row-gap: 6px; }
.cl-dsh-root .header-title-wrap { flex: 1 1 200px; }
.cl-dsh-root .header-controls { margin-left: auto; }

`;

    function esc(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    async function parseJsonLoose(res) {
      let data = null;
      try { data = await res.json(); } catch { data = null; }
      return data;
    }

    async function jget(p) {
      const res = await fetch(API + p, { credentials: 'same-origin' });
      const data = await parseJsonLoose(res);
      if (!res.ok) {
        const err = new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
        err.status = res.status;
        err.data = data;
        if (data && data.error) err.code = data.error;
        throw err;
      }
      return data == null ? {} : data;
    }

    async function jpost(p, body) {
      const res = await fetch(API + p, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      const data = await parseJsonLoose(res);
      if (!res.ok) {
        const err = new Error((data && (data.message || data.error)) || ('HTTP ' + res.status));
        err.status = res.status;
        err.data = data;
        if (data && data.error) err.code = data.error;
        throw err;
      }
      return data == null ? {} : data;
    }

    function genId(prefix) {
      return (prefix || 'hl') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    }

    // ===== v1.1 共用小工具（与 CONTRACT 第 1 节一致） =====
    if (typeof window !== 'undefined' && !window.__clPerf) {
      window.__clPerf = { renderAll: 0, renderLessonBody: 0, buildCards: 0, cardRenders: 0, marksBuilt: 0, timings: [] };
    }
    function normalizeText(s) {
      return String(s == null ? '' : s)
        .normalize('NFKC')
        .replace(/[\u2018\u2019\u201A\u201B\u2032]/g, "'")
        .replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"')
        .replace(/\s+/g, ' ')
        .trim();
    }
    function normalizeTerm(s) {
      return normalizeText(s).replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').toLowerCase();
    }
    function lsGet(key) {
      try { return window.localStorage.getItem(key); } catch { return null; }
    }
    function lsSet(key, val) {
      try { window.localStorage.setItem(key, val); } catch { /* ignore */ }
    }
    function clampNum(v, lo, hi) {
      const n = Number(v);
      if (!Number.isFinite(n)) return lo;
      return Math.min(Math.max(n, lo), Math.max(lo, hi));
    }
    function rectOf(anchor) {
      if (!anchor) return null;
      try {
        if (typeof anchor.getBoundingClientRect === 'function') {
          const r = anchor.getBoundingClientRect();
          return r && (r.width || r.height || r.top || r.left) ? r : null;
        }
        if (typeof anchor === 'object' && anchor.top != null) return anchor;
      } catch { /* ignore */ }
      return null;
    }
    function cssEsc(v) {
      try {
        if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(String(v == null ? '' : v));
      } catch { /* ignore */ }
      return String(v == null ? '' : v).replace(/["\\]/g, '\\$&');
    }
    function fmtTime(iso) {
      if (!iso) return '—';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '—';
      const p = (n) => String(n).padStart(2, '0');
      return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }
    function fmtBytes(n) {
      const v = Number(n);
      if (!Number.isFinite(v)) return '—';
      if (v >= 1024) return (v / 1024).toFixed(1) + ' KB';
      return v + ' B';
    }
    function sumCounts(obj) {
      if (!obj || typeof obj !== 'object') return 0;
      return Object.keys(obj).reduce((acc, k) => acc + (Number(obj[k]) || 0), 0);
    }
    function shortLabel(x, max) {
      const s = String(x == null ? '' : x).replace(/\s+/g, ' ').trim();
      const limit = max || 28;
      return s.length > limit ? s.slice(0, limit) + '…' : s;
    }
    async function copyText(text) {
      const value = String(text == null ? '' : text);
      try {
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
          await navigator.clipboard.writeText(value);
          return true;
        }
      } catch { /* fall through */ }
      try {
        const ta = document.createElement('textarea');
        ta.value = value;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.top = '0';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
        ta.remove();
        return !!ok;
      } catch { return false; }
    }
    function perfBump(name) {
      const p = window.__clPerf;
      if (p) p[name] = (Number(p[name]) || 0) + 1;
    }
    function perfTimed(name, fn) {
      const p = window.__clPerf;
      if (p) p[name] = (Number(p[name]) || 0) + 1;
      let on = false;
      try { on = window.localStorage.getItem('cl:perf') === '1'; } catch { on = false; }
      if (!on) return fn();
      const now = () => (typeof performance !== 'undefined' && performance && typeof performance.now === 'function') ? performance.now() : Date.now();
      const t0 = now();
      try {
        return fn();
      } finally {
        const ms = Math.round((now() - t0) * 100) / 100;
        const pp = window.__clPerf;
        if (pp) {
          if (!Array.isArray(pp.timings)) pp.timings = [];
          pp.timings.push({ name, ms });
        }
      }
    }
    function computeStateSig(data) {
      const d = data && typeof data === 'object' ? data : {};
      const lessonId = d.currentLesson && d.currentLesson.lessonId ? d.currentLesson.lessonId : '';
      const lessonUpdated = d.currentLesson && d.currentLesson.updatedAt ? d.currentLesson.updatedAt : '';
      const idx = Array.isArray(d.lessonsIndex)
        ? d.lessonsIndex.map((x) => (x && (x.lessonId || x.id || '')) + ':' + (x && x.updatedAt ? x.updatedAt : '')).join(',')
        : '';
      let draft = '';
      let stats = '';
      let settings = '';
      try { draft = d.profileDraft ? JSON.stringify(d.profileDraft) : ''; } catch { draft = ''; }
      try { stats = d.profileStats ? JSON.stringify(d.profileStats) : ''; } catch { stats = ''; }
      try { settings = d.settings ? JSON.stringify(d.settings) : ''; } catch { settings = ''; }
      return [lessonId, lessonUpdated, idx, draft, stats, settings].join('|');
    }
    // 查词消息模板：逐字对齐 CONTRACT 4.2（供 skill 识别，不要随意改标点/空格）。
    function buildTermMessage(lessonId, items, opts) {
      const lines = [];
      lines.push('【术语点查】lessonId=' + lessonId);
      lines.push('只结合下面的语境，用 1–3 句直白中文解释这些词，并调用 custom_learning_explain_terms 一次写回；scope 字段原样带回：');
      (items || []).forEach((it, i) => {
        const kind = it.scope && it.scope.kind === 'note' ? 'parentId' : 'sectionId';
        const sid = it.scope && it.scope.id != null ? it.scope.id : '';
        const ctx = String(it.context || it.term || '').replace(/\s+/g, ' ').trim();
        lines.push((i + 1) + '. 「' + it.term + '」（' + kind + '=' + sid + '）语境：“' + ctx + '”');
      });
      lines.push('不要重讲课程、不要输出多余分析。');
      if (opts && opts.refresh) lines.push('备注：这是重新解释，请换个更贴语境的讲法，调用 custom_learning_explain_terms 更新同一张卡（scope 同上）。');
      return lines.join('\n');
    }
    function buildExpandMessage(lessonId, sectionId, title) {
      return '【展开模块】lessonId=' + lessonId + '；sectionId=' + sectionId + '；标题「' + title + '」\n'
        + '只把这一块展开成 80–160 字直白正文（可选 visualSteps ≤4、keyPoints ≤3），调用 custom_learning_update_section 写回；其他模块不要动，不要在对话里复述正文。';
    }
    const AI_COMPACT_MESSAGE = '【画像精简】请读取当前知识地图，把重复/冗余的条目合并、压缩表述（不得删事实、不得改来源），再调用 custom_learning_propose_profile 生成草稿；不要直接修改档案，等我在右侧「知识地图」确认。';
    // 画像草稿分类：norm 与 store 的合并键保持同一套 normalize 规则。
    const DRAFT_CATS = [
      {
        key: 'skills', label: '技能',
        current: (p) => (Array.isArray(p.skills) ? p.skills : []),
        norm: (x) => normalizeTerm(x && x.domain),
        labelOf: (x) => String((x && x.domain) || '') + (x && x.level ? '（' + x.level + '）' : ''),
      },
      {
        key: 'projects', label: '项目',
        current: (p) => (Array.isArray(p.projects) ? p.projects : []),
        norm: (x) => normalizeTerm(x && x.name),
        labelOf: (x) => String((x && x.name) || '') + (x && x.detail ? '：' + x.detail : ''),
      },
      {
        key: 'sources', label: '资料来源',
        current: (p) => (Array.isArray(p.sources) ? p.sources : []),
        norm: (x) => normalizeTerm(String((x && x.type) || '') + '|' + String((x && x.title) || '')),
        labelOf: (x) => (x && x.type ? '[' + x.type + '] ' : '') + String((x && x.title) || ''),
      },
      {
        key: 'mastered', label: '已掌握',
        current: (p) => (Array.isArray(p.mastered) ? p.mastered : []),
        norm: (x) => normalizeTerm(x && x.concept),
        labelOf: (x) => String((x && x.concept) || ''),
      },
      {
        key: 'weaknesses', label: '薄弱点',
        current: (p) => (Array.isArray(p.weaknesses) ? p.weaknesses : []),
        norm: (x) => normalizeTerm(typeof x === 'string' ? x : (x && (x.text || x.weakness || x.label)) || ''),
        labelOf: (x) => (typeof x === 'string' ? x : String((x && (x.text || x.weakness || x.label)) || '')),
      },
    ];

    function mountReader(container, getSessionId) {
      if (typeof window !== 'undefined' && window.__clPerf) {
        window.__clPerf.renderAll = 0;
        window.__clPerf.renderLessonBody = 0;
        window.__clPerf.buildCards = 0;
        window.__clPerf.cardRenders = 0;
        window.__clPerf.marksBuilt = 0;
        window.__clPerf.timings = [];
      }

      container.innerHTML =
        '<div class="cl-dsh-scroll">' +
        '  <header class="app-header">' +
        '    <div data-cl="breadcrumb-bar" class="breadcrumb-bar hidden"></div>' +
        '    <div class="header-top">' +
        '      <div class="header-title-wrap">' +
        '        <div class="brand-row"><span class="brand-dot"></span><span class="brand-label">定制化学习 · DSH</span><span data-cl="type-badge" class="pill-subtle hidden"></span></div>' +
        '        <h1 data-cl="lesson-title" class="lesson-title">准备开始拆解</h1>' +
        '      </div>' +
        '      <div class="header-controls">' +
        '        <button data-cl="btn-lookup" class="btn-mode btn-lookup" type="button" title="查词模式">🔍 查词</button>' +
        '        <button data-cl="btn-step-mode" class="btn-mode hidden" type="button">👣 逐块精读</button>' +
        '        <div data-cl="depth-switcher" class="depth-switcher hidden">' +
        '          <button class="depth-pill" data-depth="L1" type="button">L1</button>' +
        '          <button class="depth-pill" data-depth="L2" type="button">L2</button>' +
        '          <button class="depth-pill" data-depth="L3" type="button">L3</button>' +
        '          <button class="depth-pill" data-depth="L4" type="button">L4</button>' +
        '        </div>' +
        '      </div>' +
        '    </div>' +
        '    <nav class="tab-bar">' +
        '      <button class="tab-btn active" data-tab="reader" type="button">📖 学习画板</button>' +
        '      <button class="tab-btn" data-tab="tree" type="button">🌳 学习树地图 <span data-cl="tree-count" class="tab-count">0</span></button>' +
        '      <button class="tab-btn" data-tab="profile" type="button">🧠 知识地图</button>' +
        '    </nav>' +
        '  </header>' +
        '  <main class="app-main">' +
        '    <section data-cl="tab-reader">' +
        '      <div data-cl="reader-empty" class="empty-state">' +
        '        <div class="empty-icon">🗺️</div>' +
        '        <h2>「定制化学习」已就绪</h2>' +
        '        <p class="empty-desc">在左侧对话发送「用定制化学习拆解当前项目」，课程就会在这里打开。<br>支持 <strong>30 秒客户推介页 → 逐块精读 → 轻重划词 → 复述双图对比</strong>。</p>' +
        '        <div class="empty-actions">' +
        '          <button data-cl="btn-start" class="btn btn-primary" type="button">🚀 拆解当前项目</button>' +
        '          <button data-cl="btn-go-profile" class="btn btn-secondary" type="button">先建我的知识地图</button>' +
        '        </div>' +
        '      </div>' +
        '      <div data-cl="reader-content" class="hidden">' +
        '        <div class="reader-tip">💡 拖选任意文字：<strong>⚡ 一句话秒懂</strong>（原地批注）· <strong>🟡 圈入清单</strong> · <strong>🌿 开分支深挖</strong> · <strong>📖 解释</strong>；开启右上角「🔍 查词」后，划词可直接解释或先入队列。</div>' +
        '        <div data-cl="circled-banner" class="circled-banner hidden"></div>' +
        '        <div data-cl="lookup-pending" class="lookup-pending hidden"></div>' +
        '        <div class="lookup-bar hidden"></div>' +
        '        <div data-cl="lesson-body"></div>' +
        '      </div>' +
        '    </section>' +
        '    <section data-cl="tab-tree" class="hidden">' +
        '      <div class="card"><div class="card-header"><h3>🌳 学习树地图</h3><span class="pill-subtle">主干 → 分支一目了然</span></div><p class="muted-text small-gap">点任意节点即可跳回对应主课或分支。</p><div class="tree-search-row"><input data-cl="tree-search" data-draft-key="tree-search" class="input tree-search" type="search" placeholder="🔍 搜索课程标题 / 分支来源…" autocomplete="off" /></div></div>' +
        '      <div data-cl="tree-container" class="tree-container"></div>' +
        '    </section>' +
        '    <section data-cl="tab-profile" class="hidden">' +
        '      <div class="card card-profile-meta">' +
        '        <div class="card-header"><h3>🧠 知识地图整理</h3><span class="section-badge">先预览 · 再应用</span></div>' +
        '        <div data-cl="profile-stats" class="profile-stats"></div>' +
        '        <label class="pf-toggle"><input type="checkbox" data-cl="pf-auto-compact" /> 超过阈值自动整理（每 24 小时最多自动一次）</label>' +
        '        <div class="pf-toolbar">' +
        '          <button data-cl="btn-compact" class="btn btn-secondary btn-sm" type="button">🧹 整理画像预览</button>' +
        '          <button data-cl="btn-ai-compact" class="btn btn-accent btn-sm" type="button">🤖 让 AI 精简草稿</button>' +
        '          <button data-cl="btn-undo-compact" class="btn btn-ghost btn-sm" type="button" disabled>↩️ 撤销上次整理</button>' +
        '        </div>' +
        '        <div data-cl="compact-preview" class="preview-box compact-preview hidden"></div>' +
        '        <div data-cl="draft-preview" class="preview-box draft-preview hidden"></div>' +
        '      </div>' +
        '      <div class="card card-hero">' +
        '        <div class="card-header"><h3>✨ 多途径建档 / 补充我的知识</h3><span class="section-badge">先总结 · 再审核</span></div>' +
        '        <p class="muted-text small-gap">自由输入你会什么、粘贴 B 站视频链接或本地课件/项目路径。AI 会先总结草稿给你审核后再写入。</p>' +
        '        <textarea data-cl="multi-source" data-draft-key="pf:multi-source" class="textarea" rows="3" placeholder="例如：会一点 C++，知道函数和指针；刚看完某个 B 站视频或课件…"></textarea>' +
        '        <div class="form-actions" style="margin-top:8px;"><button data-cl="btn-multi-source" class="btn btn-accent btn-sm" type="button">🤖 发给 AI 总结成画像草稿</button><span data-cl="profile-path" class="muted-text path-hint"></span></div>' +
        '      </div>' +
        '      <div class="card">' +
        '        <div class="card-header"><h3>表达偏好</h3><span data-cl="profile-updated" class="muted-text"></span></div>' +
        '        <div class="prefs-grid">' +
        '          <div class="form-field"><label>默认讲解深度</label><select data-cl="pf-depth" class="input"><option value="L1 鸟瞰速通版">L1 鸟瞰速通版</option><option value="L2 原理通俗版">L2 原理通俗版</option><option value="L3 底层逻辑与取舍版">L3 底层逻辑与取舍版</option><option value="L4 源码/细节精读版">L4 源码/细节精读版</option></select></div>' +
        '          <div class="form-field"><label>默认演示模式</label><select data-cl="pf-step-mode" class="input"><option value="step">👣 逐块精读</option><option value="expand">📖 全部展开</option></select></div>' +
        '        </div>' +
        '        <button data-cl="btn-save-prefs" class="btn btn-primary btn-sm" type="button">💾 保存偏好</button>' +
        '      </div>' +
        '      <div class="card"><div class="card-header"><h3>我的技能与知识领域</h3><span data-cl="skills-count" class="pill-subtle">0</span></div><div data-cl="skills-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-skill-domain" data-draft-key="pf:new-skill-domain" class="input" placeholder="领域（如：C++）"/><input data-cl="new-skill-level" data-draft-key="pf:new-skill-level" class="input" placeholder="程度（如：入门）"/><input data-cl="new-skill-notes" data-draft-key="pf:new-skill-notes" class="input span-2" placeholder="懂什么 / 具体说明"/><button data-cl="btn-add-skill" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加技能</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>我做过的项目与实现方式</h3><span data-cl="projects-count" class="pill-subtle">0</span></div><div data-cl="projects-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-proj-name" data-draft-key="pf:new-proj-name" class="input span-2" placeholder="项目名称"/><input data-cl="new-proj-detail" data-draft-key="pf:new-proj-detail" class="input span-2" placeholder="怎么实现的"/><button data-cl="btn-add-project" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加项目</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>我学过的资料来源</h3><span data-cl="sources-count" class="pill-subtle">0</span></div><div data-cl="sources-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-src-type" data-draft-key="pf:new-src-type" class="input" placeholder="类型（如：B站视频）"/><input data-cl="new-src-title" data-draft-key="pf:new-src-title" class="input" placeholder="标题或链接"/><input data-cl="new-src-takeaways" data-draft-key="pf:new-src-takeaways" class="input span-2" placeholder="提炼知识点（可选）"/><button data-cl="btn-add-source" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加资料</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>已掌握概念库</h3><span data-cl="mastered-count" class="pill-subtle">0</span></div><div data-cl="mastered-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-m-domain" data-draft-key="pf:new-m-domain" class="input" placeholder="领域"/><input data-cl="new-m-concept" data-draft-key="pf:new-m-concept" class="input" placeholder="概念名"/><input data-cl="new-m-intuition" data-draft-key="pf:new-m-intuition" class="input span-2" placeholder="一句话直觉"/><button data-cl="btn-add-mastered" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加已掌握</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>待补课 / 薄弱点</h3></div><div data-cl="weakness-list" class="tag-list"></div><div class="inline-add-row"><input data-cl="new-weakness" data-draft-key="pf:new-weakness" class="input" placeholder="输入觉得抽象的概念…"/><button data-cl="btn-add-weakness" class="btn btn-secondary btn-sm" type="button">添加</button></div></div>' +
        '    </section>' +
        '  </main>' +
        '</div>' +
        '<aside data-cl="tray" class="highlight-tray hidden">' +
        '  <div class="tray-bar">' +
        '    <button data-cl="btn-toggle-tray" class="tray-toggle" type="button"><span class="tray-dot"></span><span>🎯 不懂清单</span><span data-cl="tray-count" class="tray-count">0</span><span data-cl="tray-arrow" class="tray-arrow">▲</span></button>' +
        '    <div class="tray-actions">' +
        '      <button data-cl="btn-export" class="btn btn-ghost btn-sm" type="button">📝 导出</button>' +
        '      <button data-cl="btn-explain-all" class="btn btn-accent btn-sm" type="button">🌿 分支精讲</button>' +
        '    </div>' +
        '  </div>' +
        '  <div data-cl="tray-drawer" class="tray-drawer hidden"><div data-cl="highlight-list" class="highlight-list"></div></div>' +
        '</aside>' +
        '<div data-cl="popover" class="selection-popover hidden">' +
        '  <button data-cl="pop-quick" class="pop-btn pop-quick" type="button">⚡ 一句话秒懂</button>' +
        '  <span class="pop-sep"></span>' +
        '  <button data-cl="pop-circle" class="pop-btn pop-circle" type="button">🟡 圈入清单</button>' +
        '  <span class="pop-sep"></span>' +
        '  <button data-cl="pop-branch" class="pop-btn pop-branch" type="button">🌿 开分支深挖</button>' +
        '  <span class="pop-sep"></span>' +
        '  <button data-cl="pop-explain" class="pop-btn pop-explain" type="button">📖 解释</button>' +
        '</div>' +
        '<div data-cl="lookup-confirm" class="lookup-confirm hidden"></div>' +
        '<div data-cl="term-layer" class="term-layer hidden"></div>' +
        '<div data-cl="modal-layer" class="modal hidden"><div class="modal-box" role="dialog" aria-modal="true"><div data-cl="modal-title" class="modal-title"></div><div data-cl="modal-message" class="modal-message"></div><div class="modal-actions"><button type="button" class="btn btn-ghost btn-sm" data-cl="modal-cancel">取消</button><button type="button" class="btn btn-primary btn-sm" data-cl="modal-ok">确定</button></div></div></div>' +
        '<div data-cl="undo-bar" class="undo-bar hidden"><span data-cl="undo-text" class="undo-text"></span><button type="button" data-cl="undo-btn" class="undo-btn">撤销</button></div>' +
        '<div data-cl="toast" class="toast hidden"></div>';

      const q = (key) => container.querySelector('[data-cl="' + key + '"]');
      const scrollEl = container.querySelector('.cl-dsh-scroll');
      const readerContentEl = q('reader-content');
      const termLayerEl = q('term-layer');
      const lookupConfirmEl = q('lookup-confirm');
      const modalLayerEl = q('modal-layer');
      const popoverEl = q('popover');
      // 队列条与确认条里的「加入队列」都叫 [data-cl="lookup-queue"]，这里用类名/属性区分，避免 querySelector 撞车。
      const queueBarEl = container.querySelector('.lookup-bar');

      let disposed = false;
      let modalState = null;
      let undoState = null;
      let loadSeq = 0;
      let sseTimer = null;
      let sseLesson = null;
      const expandTimers = {};

      const st = {
        activeTab: 'reader',
        currentLesson: null,
        lessonsIndex: [],
        profile: null,
        profilePath: '',
        trayOpen: false,
        pendingSel: null,
        selRect: null,
        toastTimer: null,
        globalStepMode: 'step',
        activeStage: {},
        boardProgress: {},
        boardExpanded: {},
        openRestateForms: {},
        drafts: {},
        lookupMode: lsGet('cl:lookupMode') === '1',
        queue: [],
        pending: [],
        termStack: [],
        openGlossary: null,
        profileMeta: { settings: null, profileStats: null, profileDraft: null, snapshots: [] },
        compactPreview: null,
        treeQuery: '',
        pendingExpand: {},
        markIndex: null,
        stateSig: '',
      };

      const toast = (msg, ms) => {
        const el = q('toast');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden');
        if (st.toastTimer) clearTimeout(st.toastTimer);
        st.toastTimer = setTimeout(() => el.classList.add('hidden'), ms || 2800);
      };

      const getHighlights = () => (Array.isArray(st.currentLesson && st.currentLesson.highlights) ? st.currentLesson.highlights : []);
      const getQuickNotes = () => (Array.isArray(st.currentLesson && st.currentLesson.quickNotes) ? st.currentLesson.quickNotes : []);
      const getRestateMap = () => (st.currentLesson && st.currentLesson.restateFeedbacks && typeof st.currentLesson.restateFeedbacks === 'object' ? st.currentLesson.restateFeedbacks : {});
      const getTermNotes = (lesson) => {
        const l = lesson || st.currentLesson;
        return l && Array.isArray(l.termNotes) ? l.termNotes : [];
      };
      const getGlossary = (lesson) => {
        const l = lesson || st.currentLesson;
        return l && Array.isArray(l.glossary) ? l.glossary : [];
      };
      const findTermNote = (id) => getTermNotes().find((n) => n && n.id === id) || null;

      const isHlSelected = (secId, quote) => {
        const clean = String(quote || '').trim().replace(/\s+/g, ' ').slice(0, 260);
        return getHighlights().some((h) => h.sectionId === secId && h.quote === clean);
      };
      const isMastered = (concept) => (st.profile && Array.isArray(st.profile.mastered) ? st.profile.mastered : []).some((m) => m.concept === String(concept || '').trim());
      const summarizeIntuition = (raw) => {
        const flat = String(raw || '').replace(/\s+/g, ' ').trim();
        if (!flat) return '已理解本块核心内容';
        const first = flat.split(/[。！？；]/)[0].trim() || flat;
        return first.length > 60 ? first.slice(0, 60) + '…' : first;
      };

      // ---------- 进度持久化（localStorage cl:progress:<lessonId>） ----------
      function saveProgress() {
        const lesson = st.currentLesson;
        if (!lesson || !lesson.lessonId) return;
        const lid = lesson.lessonId;
        const prefix = lid + ':';
        const bp = {};
        const be = {};
        Object.keys(st.boardProgress).forEach((k) => { if (k.indexOf(prefix) === 0) bp[k] = st.boardProgress[k]; });
        Object.keys(st.boardExpanded).forEach((k) => { if (k.indexOf(prefix) === 0) be[k] = st.boardExpanded[k]; });
        const stage = Number(st.activeStage[lid] || 0);
        const data = { stage: Number.isFinite(stage) ? stage : 0, boardProgress: bp, boardExpanded: be, globalStepMode: st.globalStepMode === 'expand' ? 'expand' : 'step' };
        lsSet('cl:progress:' + lid, JSON.stringify(data));
      }
      function restoreProgressFor(lid, profile) {
        if (!lid) return;
        let rec = null;
        try {
          const raw = lsGet('cl:progress:' + lid);
          if (raw) rec = JSON.parse(raw);
        } catch { rec = null; }
        const profileDefault = profile && profile.defaultStepMode === 'expand' ? 'expand' : 'step';
        if (rec && typeof rec === 'object') {
          st.globalStepMode = rec.globalStepMode === 'expand' ? 'expand' : (rec.globalStepMode === 'step' ? 'step' : profileDefault);
          const stage = Number(rec.stage);
          st.activeStage[lid] = Number.isFinite(stage) && stage >= 0 ? Math.floor(stage) : 0;
          if (rec.boardProgress && typeof rec.boardProgress === 'object') {
            Object.keys(rec.boardProgress).forEach((k) => { if (k.indexOf(lid + ':') === 0) st.boardProgress[k] = rec.boardProgress[k]; });
          }
          if (rec.boardExpanded && typeof rec.boardExpanded === 'object') {
            Object.keys(rec.boardExpanded).forEach((k) => { if (k.indexOf(lid + ':') === 0) st.boardExpanded[k] = !!rec.boardExpanded[k]; });
          }
        } else {
          st.globalStepMode = profileDefault;
          st.activeStage[lid] = 0;
        }
      }

      // ---------- 草稿（st.drafts + data-draft-key） ----------
      function draftVal(key, fallback) {
        return Object.prototype.hasOwnProperty.call(st.drafts, key) ? st.drafts[key] : (fallback == null ? '' : fallback);
      }
      function dropDraft(key) {
        if (key && Object.prototype.hasOwnProperty.call(st.drafts, key)) delete st.drafts[key];
      }
      function clearDraftInputs(keys) {
        (keys || []).forEach((k) => {
          dropDraft(k);
          try {
            const el = container.querySelector('[data-draft-key="' + cssEsc(k) + '"]');
            if (el) el.value = '';
          } catch { /* ignore */ }
        });
      }
      function fillDrafts() {
        try {
          container.querySelectorAll('[data-draft-key]').forEach((el) => {
            const k = el.getAttribute('data-draft-key');
            if (k && Object.prototype.hasOwnProperty.call(st.drafts, k)) el.value = st.drafts[k];
          });
        } catch { /* ignore */ }
      }

      // ---------- 标记索引 & 泛化 renderMarked ----------
      function buildMarkIndex(lesson) {
        return perfTimed('marksBuilt', () => {
          const hm = new Map();
          const qm = new Map();
          const tm = new Map();
          const nm = new Map();
          const hls = lesson && Array.isArray(lesson.highlights) ? lesson.highlights : [];
          hls.forEach((x) => {
            if (!x || !x.sectionId) return;
            if (!hm.has(x.sectionId)) hm.set(x.sectionId, []);
            hm.get(x.sectionId).push(x);
          });
          const qns = lesson && Array.isArray(lesson.quickNotes) ? lesson.quickNotes : [];
          qns.forEach((x) => {
            if (!x || !x.sectionId) return;
            if (!qm.has(x.sectionId)) qm.set(x.sectionId, []);
            qm.get(x.sectionId).push(x);
          });
          const notes = lesson && Array.isArray(lesson.termNotes) ? lesson.termNotes : [];
          notes.forEach((n) => {
            if (!n || !n.id) return;
            if (n.parentId) {
              if (!nm.has(n.parentId)) nm.set(n.parentId, []);
              nm.get(n.parentId).push(n);
            } else {
              const k = n.sectionId || '';
              if (!tm.has(k)) tm.set(k, []);
              tm.get(k).push(n);
            }
          });
          const glossary = lesson && Array.isArray(lesson.glossary) ? lesson.glossary : [];
          const idx = { hm, qm, tm, nm, glossary, lessonId: lesson ? lesson.lessonId : '' };
          st.markIndex = idx;
          return idx;
        });
      }
      function ensureMarkIndex() {
        const lesson = st.currentLesson;
        if (!lesson) return null;
        if (st.markIndex && st.markIndex.lessonId === lesson.lessonId) return st.markIndex;
        return buildMarkIndex(lesson);
      }
      // scopeKey：section id（如 sec-2 / overview / decision-0 / glossary-1）或 '@note:'+noteId。
      // 优先级：hl > qn > term > glossary；各优先级内长词优先，区间不重叠。
      function renderMarked(rawText, scopeKey) {
        const text = String(rawText == null ? '' : rawText);
        if (!text) return '';
        const key = String(scopeKey == null ? '' : scopeKey);
        const idx = st.markIndex || ensureMarkIndex();
        const isNote = key.indexOf('@note:') === 0;
        const noteId = isNote ? key.slice(6) : '';
        const byKind = { hl: [], qn: [], term: [], glossary: [] };
        if (!isNote && idx) {
          (idx.hm.get(key) || []).forEach((x) => {
            const quote = String(x && x.quote != null ? x.quote : '').trim();
            if (quote.length >= 2) byKind.hl.push({ kind: 'hl', quote, id: x.id, tip: x.note ? '备注：' + x.note : '已圈入不懂清单' });
          });
          (idx.qm.get(key) || []).forEach((x) => {
            const quote = String(x && x.quote != null ? x.quote : '').trim();
            if (quote.length >= 2) byKind.qn.push({ kind: 'qn', quote, id: x.id, tip: '秒懂批注：' + x.answer });
          });
          const gn = new Map();
          (idx.glossary || []).forEach((g, gi) => {
            const quote = String(g && g.term != null ? g.term : '').trim();
            if (quote.length <= 1) return;
            if (!gn.has(quote)) gn.set(quote, gi);
          });
          gn.forEach((gi, quote) => {
            byKind.glossary.push({ kind: 'glossary', quote, idx: gi, tip: '术语：' + quote });
          });
        }
        const termList = isNote
          ? ((idx && idx.nm.get(noteId)) || [])
          : ((idx && idx.tm.get(key)) || []);
        termList.forEach((n) => {
          const quote = String(n && n.term != null ? n.term : '').trim();
          if (quote.length >= 2) byKind.term.push({ kind: 'term', quote, id: n.id, tip: '📖 查看术语卡' });
        });
        ['hl', 'qn', 'term', 'glossary'].forEach((k) => {
          byKind[k].sort((a, b) => b.quote.length - a.quote.length);
        });
        const ranges = [];
        const overlaps = (start, end) => ranges.some((r) => !(end <= r.start || start >= r.end));
        ['hl', 'qn', 'term', 'glossary'].forEach((kind) => {
          byKind[kind].forEach((c) => {
            let at = text.indexOf(c.quote);
            while (at !== -1) {
              const end = at + c.quote.length;
              if (!overlaps(at, end)) {
                ranges.push({ start: at, end, kind: c.kind, id: c.id, idx: c.idx, tip: c.tip });
                // hl/qn 沿用原逻辑：每个候选只取第一个不重叠出现；term/glossary 标出全部出现位置。
                if (kind === 'hl' || kind === 'qn') break;
              }
              at = text.indexOf(c.quote, at + 1);
            }
          });
        });
        if (!ranges.length) return esc(text);
        ranges.sort((a, b) => a.start - b.start);
        let out = '';
        let cur = 0;
        for (const r of ranges) {
          out += esc(text.slice(cur, r.start));
          const chunk = esc(text.slice(r.start, r.end));
          if (r.kind === 'hl') out += '<mark class="hl-mark" data-hl-id="' + esc(r.id) + '" title="' + esc(r.tip) + '">' + chunk + '</mark>';
          else if (r.kind === 'qn') out += '<span class="qn-mark" title="' + esc(r.tip) + '">' + chunk + '</span>';
          else if (r.kind === 'term') out += '<span class="term-mark" data-term-id="' + esc(r.id) + '" title="' + esc(r.tip) + '">' + chunk + '</span>';
          else out += '<span class="glossary-mark" data-glossary-idx="' + esc(r.idx) + '" title="' + esc(r.tip) + '">' + chunk + '</span>';
          cur = r.end;
        }
        return out + esc(text.slice(cur));
      }
      function renderTermChips(sid) {
        const idx = st.markIndex || ensureMarkIndex();
        if (!idx) return '';
        const ids = Array.isArray(sid) ? sid : [sid];
        const seen = new Set();
        const items = [];
        ids.forEach((s) => {
          (idx.tm.get(s) || []).forEach((n) => {
            if (n && n.id && !seen.has(n.id)) { seen.add(n.id); items.push(n); }
          });
        });
        if (!items.length) return '';
        return '<div class="term-chips">' + items.map((n) => '<button type="button" class="term-chip" data-open-term="' + esc(n.id) + '">📖 ' + esc(n.term) + '</button>').join('') + '</div>';
      }

      // ---------- 聊天发送 ----------
      async function sendToChat(text, okMsg) {
        try {
          const res = await jpost('/send-message', { sessionId: getSessionId(), text });
          if (res && res.ok) {
            toast(okMsg || '已发给 DeepSeek，正在处理… ✨');
          } else {
            try { await navigator.clipboard.writeText(text); toast('已复制到剪贴板，粘贴到左侧对话回车即可 📋', 3800); }
            catch { toast((res && res.error) || '请手动复制发到左侧对话', 3800); }
          }
          return res;
        } catch (e) {
          try { await navigator.clipboard.writeText(text); toast('已复制到剪贴板，粘贴到左侧对话回车即可 📋', 3800); }
          catch { toast('发送失败：' + e.message); }
          return null;
        }
      }

      // ---------- 高亮 / 圈选 ----------
      async function saveHighlightsRemote() {
        if (!st.currentLesson) return;
        try {
          const res = await jpost('/highlights', { lessonId: st.currentLesson.lessonId, highlights: getHighlights() });
          if (res && Array.isArray(res.lessonsIndex)) {
            st.lessonsIndex = res.lessonsIndex;
            renderTree();
          }
        } catch (e) {
          toast('保存失败：' + e.message);
        }
      }
      function addHighlight(sectionId, sectionTitle, quote, silentIfDup) {
        if (!st.currentLesson) return;
        const clean = String(quote || '').trim().replace(/\s+/g, ' ').slice(0, 260);
        if (clean.length < 2) return;
        const list = getHighlights();
        if (list.some((x) => x.sectionId === sectionId && x.quote === clean)) {
          if (!silentIfDup) toast('这句已经在不懂清单里啦');
          return;
        }
        st.currentLesson.highlights = list.concat([{ id: genId('hl'), sectionId, sectionTitle: sectionTitle || '正文', quote: clean, note: '', createdAt: new Date().toISOString() }]);
        renderLessonBody();
        renderTray();
        toast('已圈入不懂清单 🟡');
        saveHighlightsRemote();
      }
      function toggleHighlight(sectionId, sectionTitle, quote) {
        if (!st.currentLesson) return;
        const clean = String(quote || '').trim().replace(/\s+/g, ' ').slice(0, 260);
        if (clean.length < 2) return;
        const list = getHighlights();
        const existing = list.find((x) => x.sectionId === sectionId && x.quote === clean);
        if (existing) {
          st.currentLesson.highlights = list.filter((x) => x.id !== existing.id);
          dropDraft('hl:' + existing.id);
          renderLessonBody();
          renderTray();
          toast('已取消圈选 ↩️');
          saveHighlightsRemote();
          return;
        }
        addHighlight(sectionId, sectionTitle, clean);
      }

      // ---------- 统一确认框 / 撤销条 ----------
      function showConfirm(opts) {
        return new Promise((resolve) => {
          if (modalState && typeof modalState.resolve === 'function') {
            try { modalState.resolve(false); } catch { /* ignore */ }
          }
          modalState = { resolve };
          const o = opts || {};
          const titleEl = q('modal-title');
          const msgEl = q('modal-message');
          const okBtn = q('modal-ok');
          const cancelBtn = q('modal-cancel');
          if (!modalLayerEl || !titleEl || !msgEl || !okBtn || !cancelBtn) {
            modalState = null;
            resolve(false);
            return;
          }
          titleEl.textContent = o.title || '确认操作';
          msgEl.textContent = o.message || '';
          okBtn.textContent = o.confirmLabel || '确定';
          cancelBtn.textContent = o.cancelLabel || '取消';
          const danger = !!o.danger;
          okBtn.classList.toggle('btn-danger', danger);
          okBtn.classList.toggle('btn-primary', !danger);
          modalLayerEl.classList.remove('hidden');
          try { okBtn.focus({ preventScroll: true }); } catch { /* ignore */ }
        });
      }
      function finishModal(val) {
        const m = modalState;
        modalState = null;
        if (modalLayerEl) modalLayerEl.classList.add('hidden');
        if (m && typeof m.resolve === 'function') {
          try { m.resolve(!!val); } catch { /* ignore */ }
        }
      }
      function showUndo(text, onClick, ms) {
        if (undoState && undoState.timer) clearTimeout(undoState.timer);
        const bar = q('undo-bar');
        const label = q('undo-text');
        if (!bar || !label) return;
        label.textContent = String(text || '');
        bar.classList.remove('hidden');
        const action = typeof onClick === 'function' ? onClick : null;
        const timer = setTimeout(() => {
          undoState = null;
          bar.classList.add('hidden');
        }, ms || 10000);
        undoState = { action, timer };
      }
      function hideUndo() {
        if (undoState && undoState.timer) clearTimeout(undoState.timer);
        undoState = null;
        const bar = q('undo-bar');
        if (bar) bar.classList.add('hidden');
      }

      // ---------- 查词队列 / 待解释条 ----------
      function currentQueue() {
        const lid = st.currentLesson ? st.currentLesson.lessonId : '';
        return st.queue.filter((it) => it && (!it.lessonId || it.lessonId === lid));
      }
      function currentPending() {
        const lid = st.currentLesson ? st.currentLesson.lessonId : '';
        return st.pending.filter((p) => p && (!p.lessonId || p.lessonId === lid));
      }
      function renderLookupBars() {
        const pendEl = q('lookup-pending');
        if (pendEl) {
          const pend = st.currentLesson ? currentPending() : [];
          if (pend.length) {
            pendEl.innerHTML = pend.map((p) => '<span class="lookup-chip is-pending" data-pending-id="' + esc(p.id) + '">解释中… ' + esc(p.term) + '</span>').join('');
            pendEl.classList.remove('hidden');
          } else {
            pendEl.innerHTML = '';
            pendEl.classList.add('hidden');
          }
        }
        if (queueBarEl) {
          const queued = st.currentLesson ? currentQueue() : [];
          if (queued.length) {
            if (!queueBarEl.getAttribute('data-cl')) queueBarEl.setAttribute('data-cl', 'lookup-queue');
            queueBarEl.innerHTML = '<span class="lookup-bar-title">📝 查词队列</span>'
              + queued.map((it) => '<span class="lookup-chip" data-queue-id="' + esc(it.id) + '">「' + esc(it.term) + '」<button type="button" class="lookup-chip-x" data-lookup-qrm="' + esc(it.id) + '" title="移出队列" aria-label="移出队列">×</button></span>').join('')
              + '<button type="button" class="btn btn-primary btn-sm" data-cl="lookup-send">一起解释 (' + queued.length + ')</button>'
              + '<button type="button" class="btn btn-ghost btn-sm" data-cl="lookup-clear">清空</button>';
            queueBarEl.classList.remove('hidden');
          } else {
            queueBarEl.removeAttribute('data-cl');
            queueBarEl.innerHTML = '';
            queueBarEl.classList.add('hidden');
          }
        }
      }
      async function sendQueue() {
        const lesson = st.currentLesson;
        if (!lesson) return;
        const lid = lesson.lessonId;
        const items = currentQueue().slice(0, 5);
        if (!items.length) { toast('查词队列还是空的'); return; }
        items.forEach((it) => {
          st.pending.push({ id: genId('lq'), term: it.term, scope: it.scope, lessonId: lid });
        });
        st.queue = st.queue.filter((it) => !(it.lessonId === lid || !it.lessonId));
        renderLookupBars();
        const fastItems = items.map((it) => ({ term: it.term, scope: it.scope, context: it.context || it.term }));
        const fast = await requestFastExplain(lid, fastItems);
        if (fast && fast.ok) {
          toast('已解释 ' + items.length + ' 个词 ⚡');
          try { await loadState(lid); } catch { /* SSE 也会刷新 */ }
          return;
        }
        const msg = buildTermMessage(lid, fastItems);
        await sendToChat(msg, '已发给 AI，正在解释 ' + items.length + ' 个词…');
      }

      // ---------- 本地命中（0 请求直接开卡） ----------
      function findLocalTerm(quote, scope) {
        const lesson = st.currentLesson;
        if (!lesson || !scope) return null;
        const norm = normalizeTerm(quote);
        if (!norm) return null;
        const notes = getTermNotes(lesson);
        if (scope.kind === 'section') {
          const gs = getGlossary(lesson);
          for (let i = 0; i < gs.length; i++) {
            if (normalizeTerm(gs[i] && gs[i].term) === norm) return { kind: 'glossary', idx: i };
          }
          const matches = notes.filter((n) => n && !n.parentId && n.sectionId === scope.id && normalizeTerm(n.norm || n.term) === norm);
          if (matches.length) {
            matches.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
            return { kind: 'term', id: matches[0].id };
          }
          return null;
        }
        if (scope.kind === 'note') {
          const matches = notes.filter((n) => n && n.parentId === scope.id && normalizeTerm(n.norm || n.term) === norm);
          if (matches.length) {
            matches.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
            return { kind: 'term', id: matches[0].id };
          }
          return null;
        }
        return null;
      }
      function openLocalHit(hit, rect) {
        if (!hit) return;
        if (hit.kind === 'glossary') openGlossary(hit.idx, rect || undefined);
        else if (hit.kind === 'term') openTerm(hit.id, rect || undefined);
      }
      // 查词快路径：服务端直连模型写卡（不经过主会话、不写入历史）；不可用/失败返回 null，由调用方回落原对话路径。
      function explainScopeTarget(scope) {
        if (!scope || typeof scope !== 'object') return null;
        if (scope.kind === 'note' && scope.id) return { parentId: scope.id };
        if (scope.id) return { sectionId: scope.id };
        return null;
      }
      async function requestFastExplain(lid, items) {
        try {
          const payload = { lessonId: lid, items: [] };
          for (const it of (items || [])) {
            const target = explainScopeTarget(it.scope);
            if (!target) return null;
            payload.items.push(Object.assign({ term: it.term, context: it.context || it.term }, target));
          }
          if (!payload.items.length) return null;
          const res = await jpost('/explain', payload);
          return res && res.ok ? res : null;
        } catch (e) {
          return null;
        }
      }
      async function explainNow(term, scope, context) {
        const lesson = st.currentLesson;
        if (!lesson) return;
        const lid = lesson.lessonId;
        const norm = normalizeTerm(term);
        const dup = currentPending().some((p) => p.scope && scope && p.scope.kind === scope.kind && p.scope.id === scope.id && normalizeTerm(p.term) === norm);
        if (dup) { toast('「' + term + '」正在解释中…'); return; }
        st.pending.push({ id: genId('lq'), term, scope, lessonId: lid });
        renderLookupBars();
        const fast = await requestFastExplain(lid, [{ term, scope, context: context || term }]);
        if (fast && fast.ok) {
          toast('已解释「' + term + '」⚡');
          try { await loadState(lid); } catch { /* SSE 也会刷新 */ }
          return;
        }
        const msg = buildTermMessage(lid, [{ term, scope, context: context || term }]);
        await sendToChat(msg, '已发给 AI，正在解释…');
      }

      // ---------- 浮层定位 / 选择确认条 ----------
      function positionFloating(el, rect) {
        if (!el || !rect) return;
        const pr = el.getBoundingClientRect();
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const top = rect.top - pr.height - 8 >= 8 ? rect.top - pr.height - 8 : Math.min(vh - pr.height - 12, rect.bottom + 8);
        const left = Math.max(8, Math.min(vw - pr.width - 8, rect.left + rect.width / 2 - pr.width / 2));
        el.style.top = Math.round(top) + 'px';
        el.style.left = Math.round(left) + 'px';
      }
      function showPopover(rect) {
        if (!popoverEl || !rect) return;
        popoverEl.classList.remove('hidden');
        positionFloating(popoverEl, rect);
      }
      function hidePop() {
        st.pendingSel = null;
        if (popoverEl) popoverEl.classList.add('hidden');
      }
      function showLookupConfirm(s, rect) {
        if (!lookupConfirmEl || !s) return;
        lookupConfirmEl.innerHTML = '<span class="lookup-confirm-text">解释「' + esc(s.quote) + '」？</span>'
          + '<button data-cl="lookup-now" class="pop-btn lookup-now" type="button">立即解释</button>'
          + '<button data-cl="lookup-queue" class="pop-btn lookup-queue-add" type="button">加入队列</button>'
          + '<button data-cl="lookup-cancel" class="pop-btn lookup-cancel" type="button">取消</button>';
        lookupConfirmEl.classList.remove('hidden');
        positionFloating(lookupConfirmEl, rect);
      }
      function hideLookupConfirm() {
        if (!lookupConfirmEl) return;
        lookupConfirmEl.classList.add('hidden');
        lookupConfirmEl.innerHTML = '';
      }

      // ---------- 术语卡浮层（不在 lesson-body 里，只改浮层 DOM） ----------
      function findAnchor(noteId) {
        try {
          const sel = '.term-mark[data-term-id="' + cssEsc(noteId) + '"], [data-open-term="' + cssEsc(noteId) + '"]';
          const list = container.querySelectorAll(sel);
          return list.length ? list[list.length - 1] : null;
        } catch { return null; }
      }
      function findGlossaryAnchor(idx) {
        try {
          const list = container.querySelectorAll('.glossary-mark[data-glossary-idx="' + cssEsc(idx) + '"]');
          return list.length ? list[list.length - 1] : null;
        } catch { return null; }
      }
      function positionTermLayer(rect) {
        if (!termLayerEl || termLayerEl.classList.contains('hidden')) return;
        const w = termLayerEl.offsetWidth || 320;
        const h = termLayerEl.offsetHeight || 200;
        const vw = window.innerWidth || 1280;
        const vh = window.innerHeight || 800;
        const gap = 10;
        const edge = 8;
        let left;
        let top;
        let drawer = false;
        if (rect) {
          if (rect.right + gap + w <= vw - edge) {
            left = rect.right + gap;
            top = clampNum(rect.top, edge, vh - h - edge);
          } else if (rect.left - gap - w >= edge) {
            left = rect.left - gap - w;
            top = clampNum(rect.top, edge, vh - h - edge);
          } else if (rect.bottom + gap + h <= vh - edge) {
            left = clampNum(rect.left, edge, vw - w - edge);
            top = rect.bottom + gap;
          } else {
            left = clampNum(rect.left, edge, vw - w - edge);
            top = Math.max(edge, vh - h - edge);
            drawer = true;
          }
        } else {
          left = Math.max(edge, vw - w - 16);
          top = Math.max(edge, Math.min(vh - h - 16, 96));
        }
        termLayerEl.classList.toggle('is-drawer', drawer);
        termLayerEl.style.left = Math.round(left) + 'px';
        termLayerEl.style.top = Math.round(top) + 'px';
      }
      function renderTermLayer() {
        if (!termLayerEl) return;
        const lesson = st.currentLesson;
        if (!lesson || (!st.termStack.length && st.openGlossary == null)) {
          termLayerEl.classList.add('hidden');
          termLayerEl.innerHTML = '';
          return;
        }
        ensureMarkIndex();
        if (st.openGlossary != null) {
          const gs = getGlossary(lesson);
          const g = gs[st.openGlossary];
          if (!g) {
            st.openGlossary = null;
            termLayerEl.classList.add('hidden');
            termLayerEl.innerHTML = '';
            return;
          }
          const gsid = 'glossary-' + st.openGlossary;
          const mastered = isMastered(g.term);
          const lines = [];
          if (g.intuition) lines.push('<div class="term-card-line"><strong>直白意思：</strong>' + renderMarked(g.intuition, gsid) + '</div>');
          if (g.whyNeeded) lines.push('<div class="term-card-line"><strong>为何需要：</strong>' + renderMarked(g.whyNeeded, gsid) + '</div>');
          if (g.whereUsed) lines.push('<div class="term-card-line"><strong>在哪儿用了：</strong>' + renderMarked(g.whereUsed, gsid) + '</div>');
          const answer = lines.join('') || '<span class="muted-text">（这条术语还没有解释）</span>';
          termLayerEl.innerHTML = '<div class="term-card" data-term-card="glossary" data-glossary-idx="' + esc(st.openGlossary) + '">'
            + '<div class="term-card-head"><div class="term-card-title-wrap"><div class="term-card-title">🧰 ' + esc(g.term) + '</div></div><button type="button" class="term-card-close" data-term-act="close" title="关闭（Esc）" aria-label="关闭">×</button></div>'
            + '<div class="term-card-answer">' + answer + '</div>'
            + '<div class="term-card-actions">'
            + '<button type="button" class="btn btn-secondary btn-sm' + (mastered ? ' is-mastered' : '') + '" data-term-act="master">' + (mastered ? '✅ 已掌握' : '✅ 标记已懂') + '</button>'
            + '<button type="button" class="btn btn-ghost btn-sm" data-term-act="copy">📋 复制</button>'
            + '<button type="button" class="btn btn-ghost btn-sm" data-term-act="close">关闭</button>'
            + '</div></div>';
          termLayerEl.classList.remove('hidden');
          return;
        }
        const notes = getTermNotes(lesson);
        const byId = new Map(notes.map((n) => [n.id, n]));
        while (st.termStack.length && !byId.get(st.termStack[st.termStack.length - 1])) st.termStack.pop();
        const note = st.termStack.length ? byId.get(st.termStack[st.termStack.length - 1]) : null;
        if (!note) {
          termLayerEl.classList.add('hidden');
          termLayerEl.innerHTML = '';
          return;
        }
        const crumbs = st.termStack.slice(0, -1).map((id) => byId.get(id)).filter(Boolean);
        const crumbHtml = crumbs.length
          ? '<div class="term-card-breadcrumb">' + crumbs.map((c) => '<button type="button" class="term-crumb" data-term-crumb="' + esc(c.id) + '">' + esc(c.term) + '</button><span class="term-crumb-sep">›</span>').join('') + '</div>'
          : '';
        const depth = Number(note.depth || 0);
        const mastered = isMastered(note.term);
        const answer = renderMarked(note.answer, '@note:' + note.id) || '<span class="muted-text">（这张卡还没有解释内容）</span>';
        const ctxHtml = note.context ? '<div class="term-card-context">语境：' + esc(note.context) + '</div>' : '';
        const hintHtml = depth >= 3 ? '<div class="term-depth-hint">已到三层，再往下建议用「开分支」</div>' : '';
        termLayerEl.innerHTML = '<div class="term-card" data-term-card="term" data-note-id="' + esc(note.id) + '">'
          + '<div class="term-card-head"><div class="term-card-title-wrap">' + crumbHtml + '<div class="term-card-title">📖 ' + esc(note.term) + '</div></div><button type="button" class="term-card-close" data-term-act="close" title="关闭（Esc）" aria-label="关闭">×</button></div>'
          + '<div class="term-card-answer">' + answer + '</div>'
          + ctxHtml
          + '<div class="term-card-actions">'
          + '<button type="button" class="btn btn-ghost btn-sm" data-term-act="refresh">🔁 再解释一次</button>'
          + '<button type="button" class="btn btn-secondary btn-sm' + (mastered ? ' is-mastered' : '') + '" data-term-act="master">' + (mastered ? '✅ 已掌握' : '✅ 标记已懂') + '</button>'
          + '<button type="button" class="btn btn-ghost btn-sm" data-term-act="copy">📋 复制</button>'
          + '</div>'
          + hintHtml
          + '</div>';
        termLayerEl.classList.remove('hidden');
      }
      function openTerm(noteId, anchor) {
        const lesson = st.currentLesson;
        if (!lesson) return;
        const notes = getTermNotes(lesson);
        const byId = new Map(notes.map((n) => [n.id, n]));
        const note = byId.get(noteId);
        if (!note) { toast('这张术语卡不存在或已被删除'); return; }
        const rect = anchor === undefined ? rectOf(findAnchor(noteId)) : rectOf(anchor);
        const wasOpen = termLayerEl && !termLayerEl.classList.contains('hidden');
        hidePop();
        hideLookupConfirm();
        const path = [];
        const seen = new Set();
        let cur = note;
        while (cur && !seen.has(cur.id)) {
          seen.add(cur.id);
          path.unshift(cur.id);
          cur = cur.parentId ? byId.get(cur.parentId) : null;
        }
        st.openGlossary = null;
        st.termStack = path;
        renderTermLayer();
        if (rect) positionTermLayer(rect);
        else if (!wasOpen) positionTermLayer(null);
      }
      function openGlossary(idx, anchor) {
        const lesson = st.currentLesson;
        if (!lesson) return;
        const gs = getGlossary(lesson);
        if (!gs[idx]) { toast('名词小抄里没有这一条'); return; }
        const rect = anchor === undefined ? rectOf(findGlossaryAnchor(idx)) : rectOf(anchor);
        const wasOpen = termLayerEl && !termLayerEl.classList.contains('hidden');
        hidePop();
        hideLookupConfirm();
        st.termStack = [];
        st.openGlossary = idx;
        renderTermLayer();
        if (rect) positionTermLayer(rect);
        else if (!wasOpen) positionTermLayer(null);
      }
      function popTerm() {
        if (st.openGlossary != null) {
          st.openGlossary = null;
          renderTermLayer();
          return;
        }
        if (!st.termStack.length) { renderTermLayer(); return; }
        st.termStack.pop();
        if (!st.termStack.length) { renderTermLayer(); return; }
        renderTermLayer();
        const topId = st.termStack[st.termStack.length - 1];
        const a = findAnchor(topId);
        if (a) positionTermLayer(rectOf(a));
      }
      function closeTermAll() {
        if (!st.termStack.length && st.openGlossary == null) return;
        st.termStack = [];
        st.openGlossary = null;
        renderTermLayer();
      }
      function termCardData() {
        const card = termLayerEl ? termLayerEl.querySelector('[data-term-card]') : null;
        if (!card) return null;
        if (card.getAttribute('data-term-card') === 'glossary') {
          const g = getGlossary()[Number(card.getAttribute('data-glossary-idx'))];
          return g ? { kind: 'glossary', g } : null;
        }
        const note = findTermNote(card.getAttribute('data-note-id'));
        return note ? { kind: 'term', note } : null;
      }
      async function copyTermCard() {
        const data = termCardData();
        if (!data) return;
        let text;
        if (data.kind === 'glossary') {
          const g = data.g;
          text = '「' + g.term + '」\n直白意思：' + (g.intuition || '') + (g.whyNeeded ? '\n为何需要：' + g.whyNeeded : '') + (g.whereUsed ? '\n在哪儿用到：' + g.whereUsed : '');
        } else {
          text = '「' + data.note.term + '」：' + (data.note.answer || '');
        }
        const ok = await copyText(text);
        toast(ok ? '已复制术语卡 📋' : '复制失败，请手动选中复制');
      }
      async function masterTerm(term, intuition) {
        const lesson = st.currentLesson;
        const concept = String(term || '').trim();
        if (!concept) return;
        if (isMastered(concept)) { toast('「' + concept + '」已经在已掌握概念库啦'); return; }
        const domain = (lesson && lesson.projectType) || '通用';
        await updateProfileRemote({ addMastered: { domain, concept, intuition: summarizeIntuition(intuition || '已理解核心内容') } }, '已标记为已懂 ✅');
      }
      async function refreshTermCard(noteId) {
        const lesson = st.currentLesson;
        if (!lesson) return;
        const note = findTermNote(noteId);
        if (!note) { toast('这张术语卡不存在或已被删除'); return; }
        const ok = await showConfirm({
          title: '再解释一次？',
          message: '会重新发给 AI，按这张卡当前的语境再讲一版，并更新原卡（旧答案会被覆盖）。',
          confirmLabel: '再解释一次',
        });
        if (!ok) return;
        const scope = note.parentId ? { kind: 'note', id: note.parentId } : { kind: 'section', id: note.sectionId || 'overview' };
        const ctx = String(note.context || note.answer || '').replace(/\s+/g, ' ').trim().slice(0, 120) || note.term;
        const lid = lesson.lessonId;
        st.pending.push({ id: genId('lq'), term: note.term, scope, lessonId: lid, targetId: note.id, baseUpdatedAt: note.updatedAt || '' });
        renderLookupBars();
        const fast = await requestFastExplain(lid, [{ term: note.term, scope, context: ctx }]);
        if (fast && fast.ok) {
          toast('已重新解释「' + note.term + '」⚡');
          try { await loadState(lid); } catch { /* SSE 也会刷新 */ }
          return;
        }
        await sendToChat(buildTermMessage(lid, [{ term: note.term, scope, context: ctx }], { refresh: true }), '已发给 AI，正在重新解释…');
      }

      // ---------- 模块展开占位 ----------
      function markPendingExpand(sid) {
        if (expandTimers[sid]) clearTimeout(expandTimers[sid]);
        st.pendingExpand[sid] = Date.now();
        expandTimers[sid] = setTimeout(() => {
          delete expandTimers[sid];
          if (st.pendingExpand[sid]) {
            delete st.pendingExpand[sid];
            if (!disposed && st.currentLesson) renderLessonBody();
          }
        }, 30000);
      }
      function clearPendingExpand(sid) {
        if (expandTimers[sid]) { clearTimeout(expandTimers[sid]); delete expandTimers[sid]; }
        delete st.pendingExpand[sid];
      }

      // ---------- 可视化分步板 / 秒懂批注 / 复述 ----------
      function getStepsOf(obj) {
        if (Array.isArray(obj && obj.visualSteps) && obj.visualSteps.length) return obj.visualSteps;
        if (Array.isArray(obj && obj.flowSteps) && obj.flowSteps.length) {
          return obj.flowSteps.map((s) => ({ id: s.id, nodeLabel: s.label, nodeDetail: s.sublabel || '', connectorLabel: '', caption: s.label + (s.sublabel ? '：' + s.sublabel : '') }));
        }
        return [];
      }
      function renderVisualBoard(boardId, boardTitle, steps) {
        if (!steps.length || !st.currentLesson) return '';
        const key = st.currentLesson.lessonId + ':' + boardId;
        const total = steps.length;
        const expanded = key in st.boardExpanded ? !!st.boardExpanded[key] : st.globalStepMode === 'expand';
        const revealed = expanded ? total : Math.max(1, Math.min(total, st.boardProgress[key] || 1));
        const hls = getHighlights();
        const nodes = steps.slice(0, revealed).map((s, i) => {
          const quote = '图解步骤：' + s.nodeLabel + (s.nodeDetail ? '（' + s.nodeDetail + '）' : '');
          const circled = hls.some((x) => x.sectionId === 'board-' + boardId && x.quote === quote);
          const cur = !expanded && i === revealed - 1;
          const conn = i > 0 ? '<div class="vb-connector">' + (s.connectorLabel ? '<span class="vb-conn-label">' + esc(s.connectorLabel) + '</span>' : '') + '<span>→</span></div>' : '';
          return conn + '<button type="button" class="vb-node ' + (cur ? 'is-current ' : '') + (circled ? 'is-circled' : '') + '" data-vb-sec="board-' + esc(boardId) + '" data-vb-title="' + esc(boardTitle) + '" data-vb-quote="' + esc(quote) + '"><span>' + (i + 1) + '. ' + esc(s.nodeLabel) + '</span>' + (s.nodeDetail ? '<span class="vb-node-sub">' + esc(s.nodeDetail) + '</span>' : '') + '</button>';
        }).join('');
        const caption = expanded
          ? '<ol class="vb-caption-list">' + steps.map((s) => '<li><strong>' + esc(s.nodeLabel) + '</strong>：' + esc(s.caption) + '</li>').join('') + '</ol>'
          : '<div class="vb-caption-box"><strong>第 ' + revealed + ' 步 · ' + esc(steps[revealed - 1].nodeLabel) + '：</strong>' + esc(steps[revealed - 1].caption) + '</div>';
        const btns = expanded
          ? '<button type="button" class="btn btn-ghost btn-sm" data-vb-act="collapse" data-vb-key="' + esc(key) + '">👣 切回分步</button>'
          : '<button type="button" class="btn btn-ghost btn-sm" data-vb-act="prev" data-vb-key="' + esc(key) + '" data-vb-total="' + total + '"' + (revealed <= 1 ? ' disabled' : '') + '>◀ 上一步</button>'
            + '<button type="button" class="btn btn-primary btn-sm" data-vb-act="next" data-vb-key="' + esc(key) + '" data-vb-total="' + total + '"' + (revealed >= total ? ' disabled' : '') + '>' + (revealed >= total ? '已全部展开 ✓' : '下一步 ▶') + '</button>'
            + '<button type="button" class="btn btn-ghost btn-sm" data-vb-act="expand" data-vb-key="' + esc(key) + '" data-vb-total="' + total + '">展开全部</button>';
        return '<div class="visual-board"><div class="vb-header"><span class="vb-title">📊 分步可视化 · ' + esc(boardTitle) + '</span><span class="vb-progress">' + (expanded ? '已展开 ' + total + ' 步' : '第 ' + revealed + ' / ' + total + ' 步') + '</span></div><div class="vb-canvas">' + nodes + '</div>' + caption + '<div class="vb-controls"><div class="vb-nav">' + btns + '</div><span class="muted-text">点任意节点可圈选 / 再点取消</span></div></div>';
      }
      function renderQuickNotes(sectionId) {
        const list = getQuickNotes().filter((x) => x.sectionId === sectionId);
        if (!list.length) return '';
        return '<div class="quick-notes-box"><div class="qn-heading">⚡ 本段秒懂批注（' + list.length + '）</div>' + list.map((x) => '<div class="qn-item"><span class="qn-quote">「' + esc(x.quote) + '」</span> → ' + esc(x.answer) + '</div>').join('') + '</div>';
      }
      function renderRestate(sectionId, sectionTitle) {
        const attempts = getRestateMap()[sectionId] || [];
        let out = '';
        if (st.openRestateForms[sectionId]) {
          const draftKey = 'rs:' + sectionId;
          out += '<div class="restate-box"><label>🗣️ 用你自己的话把「' + esc(sectionTitle) + '」讲一遍</label><textarea class="textarea" rows="3" data-rs-input="' + esc(sectionId) + '" data-draft-key="' + esc(draftKey) + '" placeholder="想到哪讲到哪，不用背术语…">' + esc(draftVal(draftKey, '')) + '</textarea><div class="form-actions" style="margin-top:6px;"><button type="button" class="btn btn-accent btn-sm" data-rs-submit="' + esc(sectionId) + '" data-rs-title="' + esc(sectionTitle) + '">提交给 AI 挑错与双图对比 ✨</button><button type="button" class="btn btn-ghost btn-sm" data-rs-cancel="' + esc(sectionId) + '">取消</button></div></div>';
        }
        if (attempts.length) {
          const f = attempts[attempts.length - 1];
          const vLabel = f.verdict === 'mastered' ? '✅ 已真懂' : f.verdict === 'partial' ? '🟡 基本抓住了，补齐一块' : '🟠 建议再梳理';
          const uChain = (f.userModelNodes || []).map((n, i) => (i > 0 ? '<span class="flow-arrow">→</span>' : '') + '<span class="m-node ' + esc(n.status || 'correct') + '">' + esc(n.label) + '</span>').join('');
          const cChain = (f.completeModelNodes || []).map((n, i) => (i > 0 ? '<span class="flow-arrow">→</span>' : '') + '<span class="m-node ' + (n.status === 'missing' ? 'missing' : 'correct') + '">' + esc(n.label) + (n.status === 'missing' ? '<span class="m-tag">缺</span>' : '') + '</span>').join('');
          const mBtn = f.suggestedConcept ? '<button type="button" class="btn btn-primary btn-sm" style="margin-top:8px;" data-add-m-json="' + esc(JSON.stringify(f.suggestedConcept)) + '">✅ 收入已掌握概念库（' + esc(f.suggestedConcept.concept) + '）</button>' : '';
          out += '<div class="restate-feedback"><div class="rf-header"><strong>🗣️ 复述诊断与双图对比</strong><span class="rf-verdict ' + esc(f.verdict) + '">' + vLabel + '</span></div><div class="rf-lists">' + (f.whatIsRight && f.whatIsRight.length ? '<div><strong>说对了：</strong><ul>' + f.whatIsRight.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') + (f.whatIsMissing && f.whatIsMissing.length ? '<div><strong>漏了 / 偏差：</strong><ul>' + f.whatIsMissing.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') + '</div><div class="dual-model"><div class="model-row"><div class="model-label">你的认知模型</div><div class="model-chain">' + uChain + '</div></div><div class="model-row"><div class="model-label">完整真实模型（虚线橙框 = 缺了这一环）</div><div class="model-chain">' + cChain + '</div></div></div>' + mBtn + '</div>';
        }
        return out;
      }

      // ---------- 卡片定义：只带 id / label / 轻量 builder；按需 renderCard ----------
      function buildSectionCard(lesson, sec, sid, stitle) {
        const sq = '模块「' + stitle + '」没太听懂，请用更直白的方式拆开讲';
        const scircled = isHlSelected(sid, sq);
        const sm = isMastered(stitle);
        const files = (sec.fileLinks || []).map((f) => '<span class="file-link-tag">📄 ' + esc(f.label) + '</span>').join('');
        const content = typeof sec.content === 'string' ? sec.content : '';
        const hasContent = content.trim().length > 0;
        const summary = typeof sec.summary === 'string' ? sec.summary.trim() : '';
        const expandPending = !!st.pendingExpand[sid];
        let bodyHtml;
        if (hasContent) {
          bodyHtml = '<div class="section-body">' + renderMarked(content, sid) + '</div>';
        } else {
          bodyHtml = '<div class="section-body expand-placeholder">'
            + (summary ? '<div class="expand-summary">' + renderMarked(summary, sid) + '</div>' : '<div class="expand-summary muted-text">这一块还没展开正文。</div>')
            + (expandPending
              ? '<span class="expand-pending">生成中…</span>'
              : '<button type="button" class="btn btn-secondary btn-sm expand-btn" data-expand-sec="' + esc(sid) + '">📖 展开这块</button>')
            + '</div>';
        }
        const intuitionSrc = hasContent ? content : (summary || stitle);
        return '<article class="card" data-section-id="' + esc(sid) + '" data-section-title="' + esc(stitle) + '">'
          + '<div class="card-header"><div class="card-title-group">' + (sec.badge ? '<span class="section-badge">' + esc(sec.badge) + '</span>' : '') + '<h3>' + esc(stitle) + '</h3></div>'
          + '<div class="card-actions">'
          + '<button type="button" class="btn-mastered ' + (sm ? 'is-mastered' : '') + '" data-tm-domain="' + esc(lesson.projectType || sec.badge || '通用') + '" data-tm-concept="' + esc(stitle) + '" data-tm-intuition="' + esc(summarizeIntuition(intuitionSrc)) + '">' + (sm ? '✅ 已掌握' : '✅ 真的懂了') + '</button>'
          + '<button type="button" class="btn-restate" data-rs-open="' + esc(sid) + '">🗣️ 复述</button>'
          + '<button type="button" class="btn-confused ' + (scircled ? 'is-circled' : '') + '" data-q-sec="' + esc(sid) + '" data-q-title="' + esc(stitle) + '" data-q-quote="' + esc(sq) + '">' + (scircled ? '✓ 已标不懂' : '❓ 不懂') + '</button>'
          + '</div></div>'
          + renderVisualBoard(sid, stitle, getStepsOf(sec))
          + bodyHtml
          + (sec.analogy ? '<div class="analogy-box"><strong>小例子：</strong>' + renderMarked(sec.analogy, sid) + '</div>' : '')
          + (sec.keyPoints && sec.keyPoints.length ? '<ul class="kp-list">' + sec.keyPoints.map((k) => '<li>' + renderMarked(k, sid) + '</li>').join('') + '</ul>' : '')
          + (files ? '<div class="file-links">' + files + '</div>' : '')
          + renderQuickNotes(sid)
          + renderTermChips(sid)
          + renderRestate(sid, stitle)
          + '</article>';
      }
      function cardDefs(lesson) {
        const defs = [];
        if (lesson.pitch) {
          const pt = lesson.pitch;
          defs.push({
            id: 'pitch',
            label: '先看能干嘛',
            build: () => {
              const tiles = (pt.highlights || []).map((x) => '<div class="pitch-tile"><span class="pitch-tile-icon">' + esc(x.icon || '✨') + '</span><div><div class="pitch-tile-title">' + esc(x.title) + '</div><div class="pitch-tile-desc">' + esc(x.desc) + '</div></div></div>').join('');
              return '<article class="card card-pitch" data-section-id="pitch" data-section-title="先看能干嘛"><span class="pitch-badge">先当 30 秒客户 · 零术语看懂</span>'
                + (pt.painPoint ? '<p class="pitch-pain"><strong>以前有多烦：</strong>' + esc(pt.painPoint) + '</p>' : '')
                + (pt.whatItDoes ? '<p class="pitch-main">' + esc(pt.whatItDoes) + '</p>' : '')
                + (tiles ? '<div class="pitch-grid">' + tiles + '</div>' : '')
                + renderTermChips('pitch')
                + (st.globalStepMode === 'step' ? '<button type="button" class="btn btn-accent pitch-cta" data-stage-act="next">' + esc(pt.ctaLabel || '挺有意思，带我看看怎么运作的 →') + '</button>' : '')
                + '</article>';
            },
          });
        }
        if (lesson.overview) {
          const ov = lesson.overview;
          defs.push({
            id: 'overview',
            label: '主线图解',
            build: () => {
              const oc = lesson.title ? lesson.title + '（主线）' : '主线概览';
              const om = isMastered(oc);
              return '<article class="card card-overview" data-section-id="overview" data-section-title="主线图解"><div class="card-header"><div class="card-title-group"><span class="section-badge">进入学习 · 主线概览</span><h3>它大致怎么跑起来的</h3></div><div class="card-actions"><button type="button" class="btn-mastered ' + (om ? 'is-mastered' : '') + '" data-tm-domain="' + esc(lesson.projectType || '通用') + '" data-tm-concept="' + esc(oc) + '" data-tm-intuition="' + esc(summarizeIntuition(ov.oneLiner)) + '">' + (om ? '✅ 已掌握' : '✅ 真的懂了') + '</button><button type="button" class="btn-restate" data-rs-open="overview">🗣️ 我来讲一遍</button></div></div>'
                + (ov.oneLiner ? '<p class="one-liner">' + renderMarked(ov.oneLiner, 'overview') + '</p>' : '')
                + renderVisualBoard('overview', '主线流程', getStepsOf(ov))
                + (ov.storySteps && ov.storySteps.length ? '<ol class="kp-list">' + ov.storySteps.map((s) => '<li>' + renderMarked(s, 'overview') + '</li>').join('') + '</ol>' : '')
                + (ov.firstPrinciples && ov.firstPrinciples.length ? '<div class="file-links">' + ov.firstPrinciples.map((p) => '<span class="section-badge">⚡ ' + renderMarked(p, 'overview') + '</span>').join('') + '</div>' : '')
                + renderQuickNotes('overview')
                + renderTermChips('overview')
                + renderRestate('overview', '主线图解')
                + '</article>';
            },
          });
        }
        (lesson.sections || []).forEach((sec, idx) => {
          const sid = sec && sec.id ? sec.id : 'sec-' + (idx + 1);
          const stitle = (sec && sec.title) || '模块 ' + (idx + 1);
          defs.push({
            id: sid,
            label: stitle.slice(0, 7),
            build: () => buildSectionCard(lesson, sec || {}, sid, stitle),
          });
        });
        if (lesson.principlesTable && lesson.principlesTable.length) {
          defs.push({
            id: 'principles',
            label: '底层规律',
            build: () => '<article class="card" data-section-id="principles-table" data-section-title="底层规律速查"><div class="card-header"><h3>⚡ 底层规律速查</h3></div><table class="data-table"><thead><tr><th>底层规律</th><th>在这里哪儿用到了</th></tr></thead><tbody>' + lesson.principlesTable.map((r) => '<tr><td><strong>' + renderMarked(r.principle, 'principles-table') + '</strong></td><td>' + renderMarked(r.application, 'principles-table') + '</td></tr>').join('') + '</tbody></table>' + renderTermChips('principles-table') + '</article>',
          });
        }
        if (lesson.decisions && lesson.decisions.length) {
          defs.push({
            id: 'decisions',
            label: '为何这么做',
            build: () => {
              const ids = lesson.decisions.map((d, i) => 'decision-' + i);
              return '<article class="card" data-section-id="decisions" data-section-title="为什么这么设计"><div class="card-header"><h3>🧭 为什么这么设计</h3></div>' + lesson.decisions.map((d, i) => {
                const dsid = 'decision-' + i;
                const dq = '为什么在「' + d.title + '」上选了「' + d.chosen + '」而不是「' + d.alternative + '」？';
                const dc = isHlSelected(dsid, dq);
                return '<div class="decision-item" data-section-id="' + dsid + '" data-section-title="决策：' + esc(d.title) + '"><div class="decision-head"><span class="decision-title">' + esc(d.title) + '</span><button type="button" class="btn-confused ' + (dc ? 'is-circled' : '') + '" data-q-sec="' + dsid + '" data-q-title="决策：' + esc(d.title) + '" data-q-quote="' + esc(dq) + '">' + (dc ? '✓ 已圈选' : '❓ 没想通') + '</button></div><div class="decision-meta"><strong>选了什么：</strong>' + renderMarked(d.chosen, dsid) + '</div><div class="decision-meta"><strong>备选方案：</strong>' + renderMarked(d.alternative, dsid) + '</div><div class="decision-meta"><strong>原因：</strong>' + renderMarked(d.tradeOff, dsid) + '</div></div>';
              }).join('') + renderTermChips(ids) + '</article>';
            },
          });
        }
        if (lesson.glossary && lesson.glossary.length) {
          defs.push({
            id: 'glossary',
            label: '名词小抄',
            build: () => {
              const ids = lesson.glossary.map((g, i) => 'glossary-' + i);
              return '<article class="card" data-section-id="glossary" data-section-title="名词小抄"><div class="card-header"><h3>🧰 名词小抄</h3></div><div class="glossary-grid">' + lesson.glossary.map((g, i) => {
                const gsid = 'glossary-' + i;
                const gq = '术语「' + g.term + '」还是有点抽象，能不能再直白讲一次';
                const gc = isHlSelected(gsid, gq);
                return '<div class="glossary-item" data-section-id="' + gsid + '" data-section-title="术语：' + esc(g.term) + '"><div class="glossary-head"><span class="glossary-term">' + esc(g.term) + '</span><button type="button" class="btn-confused ' + (gc ? 'is-circled' : '') + '" data-q-sec="' + gsid + '" data-q-title="术语：' + esc(g.term) + '" data-q-quote="' + esc(gq) + '">' + (gc ? '✓ 已圈选' : '❓ 没懂') + '</button></div><div class="glossary-line"><strong>直白意思：</strong>' + renderMarked(g.intuition, gsid) + '</div><div class="glossary-line"><strong>为何需要：</strong>' + renderMarked(g.whyNeeded, gsid) + '</div><div class="glossary-line"><strong>在哪儿用了：</strong>' + renderMarked(g.whereUsed, gsid) + '</div></div>';
              }).join('') + '</div>' + renderTermChips(ids) + '</article>';
            },
          });
        }
        return defs;
      }
      function renderCard(def) {
        return perfTimed('cardRenders', () => (def && typeof def.build === 'function' ? def.build() : ''));
      }
      function buildCards(lesson) {
        return perfTimed('buildCards', () => cardDefs(lesson));
      }

      function renderLessonBody() {
        return perfTimed('renderLessonBody', () => {
          const lesson = st.currentLesson;
          if (!lesson) return;
          const banner = q('circled-banner');
          if (lesson.branchAnchorQuote) {
            banner.innerHTML = '🌿 <strong>分支来源：</strong>从「' + esc(lesson.branchAnchorQuote) + '」展开深挖';
            banner.classList.remove('hidden');
          } else if (lesson.circledPromptSummary) {
            banner.innerHTML = '🎯 <strong>本次聚焦：</strong>' + esc(lesson.circledPromptSummary);
            banner.classList.remove('hidden');
          } else {
            banner.classList.add('hidden');
          }
          st.markIndex = buildMarkIndex(lesson);
          const defs = buildCards(lesson);
          const body = q('lesson-body');
          if (!defs.length) { body.innerHTML = ''; return; }
          if (st.globalStepMode === 'expand') {
            body.innerHTML = defs.map((d) => renderCard(d)).join('');
            return;
          }
          const total = defs.length;
          let idx = Number(st.activeStage[lesson.lessonId] || 0);
          if (!Number.isFinite(idx)) idx = 0;
          if (idx < 0) idx = 0;
          if (idx >= total) idx = total - 1;
          st.activeStage[lesson.lessonId] = idx;
          const strip = '<div class="stage-strip">' + defs.map((c, i) => '<button type="button" class="stage-pill ' + (i === idx ? 'active' : i < idx ? 'done' : '') + '" data-stage-jump="' + i + '">' + (i < idx ? '✓ ' : (i + 1) + '. ') + esc(c.label) + '</button>').join('') + '</div>';
          const footer = defs[idx].id === 'pitch'
            ? '<div class="stage-footer"><span class="stage-indicator">第 1 / ' + total + ' 块 · 客户视角</span><button type="button" class="btn btn-ghost btn-sm" data-stage-act="expand-all">全部展开浏览</button></div>'
            : '<div class="stage-footer"><button type="button" class="btn btn-secondary btn-sm" data-stage-act="prev"' + (idx <= 0 ? ' disabled' : '') + '>◀ 上一块</button><span class="stage-indicator">第 ' + (idx + 1) + ' / ' + total + ' 块</span>' + (idx < total - 1 ? '<button type="button" class="btn btn-primary btn-sm" data-stage-act="next">看懂了，下一块 ▶</button>' : '<button type="button" class="btn btn-accent btn-sm" data-stage-act="export-finish">🎉 看完了 · 导出笔记</button>') + '</div>';
          body.innerHTML = strip + renderCard(defs[idx]) + footer;
        });
      }

      function renderHeader() {
        const lesson = st.currentLesson;
        const bc = q('breadcrumb-bar');
        const stepBtn = q('btn-step-mode');
        const depthBox = q('depth-switcher');
        const typeBadge = q('type-badge');
        updateLookupButton();
        if (!lesson) {
          q('lesson-title').textContent = '准备开始拆解';
          bc.classList.add('hidden');
          stepBtn.classList.add('hidden');
          depthBox.classList.add('hidden');
          typeBadge.classList.add('hidden');
          return;
        }
        q('lesson-title').textContent = lesson.title || '定制化学习课程';
        const byId = Object.fromEntries(st.lessonsIndex.map((x) => [x.lessonId, x]));
        const trail = [];
        const seen = new Set();
        let cur = lesson;
        while (cur && !seen.has(cur.lessonId)) {
          seen.add(cur.lessonId);
          trail.unshift(cur);
          cur = cur.parentLessonId ? byId[cur.parentLessonId] : null;
        }
        if (trail.length > 1) {
          bc.innerHTML = trail.map((t, i) => i < trail.length - 1 ? '<button type="button" class="crumb-btn" data-open-lesson="' + esc(t.lessonId) + '">' + esc(t.title) + '</button><span class="crumb-sep">›</span>' : '<span class="crumb-current">当前：' + esc(t.title) + '</span>').join('');
          bc.classList.remove('hidden');
        } else {
          bc.classList.add('hidden');
        }
        if (lesson.projectType) { typeBadge.textContent = lesson.projectType; typeBadge.classList.remove('hidden'); }
        else typeBadge.classList.add('hidden');
        stepBtn.classList.remove('hidden');
        stepBtn.classList.toggle('active', st.globalStepMode === 'step');
        stepBtn.textContent = st.globalStepMode === 'step' ? '👣 逐块精读' : '📖 全部展开';
        depthBox.classList.remove('hidden');
        depthBox.querySelectorAll('.depth-pill').forEach((b) => b.classList.toggle('active', b.dataset.depth === (lesson.depth || 'L2')));
      }

      function renderTree() {
        const all = Array.isArray(st.lessonsIndex) ? st.lessonsIndex : [];
        q('tree-count').textContent = String(all.length);
        const box = q('tree-container');
        if (!all.length) {
          box.innerHTML = '<div class="empty-state"><div class="empty-icon">🌱</div><h2>学习树还没有发芽</h2><p class="empty-desc">打开主课后，每次「开分支深挖」都会长在这里。</p></div>';
          return;
        }
        const qy = String(st.treeQuery || '').trim().toLowerCase();
        const list = qy
          ? all.filter((it) => String((it && it.title) || '').toLowerCase().indexOf(qy) !== -1 || String((it && it.branchAnchorQuote) || '').toLowerCase().indexOf(qy) !== -1)
          : all;
        if (!list.length) {
          box.innerHTML = '<div class="empty-state"><div class="empty-icon">🔍</div><h2>没有找到匹配的课程</h2><p class="empty-desc">换个关键词试试；搜索会匹配课程标题与分支来源。</p></div>';
          return;
        }
        const byId = Object.fromEntries(list.map((i) => [i.lessonId, i]));
        const kids = {};
        const roots = [];
        for (const it of list) {
          if (it.parentLessonId && byId[it.parentLessonId]) (kids[it.parentLessonId] = kids[it.parentLessonId] || []).push(it);
          else roots.push(it);
        }
        const byTime = (a, b) => String((b && b.updatedAt) || '').localeCompare(String((a && a.updatedAt) || ''));
        roots.sort(byTime);
        Object.keys(kids).forEach((k) => kids[k].sort(byTime));
        const draw = (it, d) => {
          const active = !!(st.currentLesson && st.currentLesson.lessonId === it.lessonId);
          const meta = [it.depth || 'L2', it.highlightCount ? '圈选 ' + it.highlightCount : '', it.quickNoteCount ? '批注 ' + it.quickNoteCount : '', it.restateCount ? '复述 ' + it.restateCount : '', it.termNoteCount ? '术语 ' + it.termNoteCount : ''].filter(Boolean).join(' · ');
          return '<div class="tree-branch-group"><div class="tree-node-card ' + (active ? 'active' : '') + '"><div style="min-width:0;flex:1;">' + (it.branchAnchorQuote ? '<div class="tree-anchor">从「' + esc(String(it.branchAnchorQuote).slice(0, 34)) + '」分叉</div>' : '') + '<div class="tree-title">' + (d === 0 ? '🌳 ' : '🌿 ') + esc(it.title) + '</div><div class="tree-meta">' + esc(meta) + '</div></div><div class="tree-actions"><button type="button" class="btn btn-secondary btn-sm" data-open-lesson="' + esc(it.lessonId) + '">' + (active ? '当前' : '打开') + '</button><button type="button" class="btn-danger-ghost" data-del-lesson="' + esc(it.lessonId) + '">删</button></div></div>' + ((kids[it.lessonId] || []).length ? '<div class="tree-children">' + kids[it.lessonId].map((k) => draw(k, d + 1)).join('') + '</div>' : '') + '</div>';
        };
        const hint = qy ? '<div class="muted-text small-gap">🔍 匹配 ' + list.length + ' / ' + all.length + ' 门课程</div>' : '';
        box.innerHTML = hint + roots.map((r) => draw(r, 0)).join('');
      }

      // ---------- 画像：stats / 自动整理 / 压缩预览 / 草稿预览 ----------
      function localCountsFromProfile(p) {
        const x = p || {};
        return {
          skills: Array.isArray(x.skills) ? x.skills.length : 0,
          projects: Array.isArray(x.projects) ? x.projects.length : 0,
          sources: Array.isArray(x.sources) ? x.sources.length : 0,
          mastered: Array.isArray(x.mastered) ? x.mastered.length : 0,
          weaknesses: Array.isArray(x.weaknesses) ? x.weaknesses.length : 0,
          history: Array.isArray(x.history) ? x.history.length : 0,
        };
      }
      function profileStatsText() {
        const ps = st.profileMeta.profileStats;
        const c = ps && ps.counts && typeof ps.counts === 'object' ? ps.counts : localCountsFromProfile(st.profile);
        const cnt = (k) => Number(c && c[k]) || 0;
        const ac = ps && ps.archiveCounts && typeof ps.archiveCounts === 'object' ? ps.archiveCounts : {};
        const archived = sumCounts(ac);
        const kb = ps && typeof ps.bytes === 'number' ? fmtBytes(ps.bytes) : '—';
        const last = ps && ps.lastCompactAt ? fmtTime(ps.lastCompactAt) : '—';
        return cnt('skills') + ' 类技能 · ' + cnt('projects') + ' 项目 · ' + cnt('sources') + ' 资料 · ' + cnt('mastered') + ' 已掌握 · ' + kb + ' · 归档 ' + archived + ' 条 · 上次整理：' + last;
      }
      function renderCompactPreview() {
        const box = q('compact-preview');
        if (!box) return;
        const pv = st.compactPreview;
        if (!pv || !pv.stats) {
          box.classList.add('hidden');
          box.innerHTML = '';
          return;
        }
        const s = pv.stats || {};
        const bc = s.beforeCounts && typeof s.beforeCounts === 'object' ? s.beforeCounts : {};
        const ac = s.afterCounts && typeof s.afterCounts === 'object' ? s.afterCounts : {};
        const labels = { skills: '技能', projects: '项目', sources: '资料', mastered: '已掌握', weaknesses: '薄弱点', history: '历史' };
        const statBits = [];
        Object.keys(labels).forEach((k) => {
          if (bc[k] == null && ac[k] == null) return;
          const b = Number(bc[k]) || 0;
          const a = ac[k] == null ? b : (Number(ac[k]) || 0);
          statBits.push('<span class="preview-stat">' + labels[k] + ' ' + b + ' → ' + a + '</span>');
        });
        if (typeof s.beforeBytes === 'number' && typeof s.afterBytes === 'number') {
          statBits.push('<span class="preview-stat">体积 ' + fmtBytes(s.beforeBytes) + ' → ' + fmtBytes(s.afterBytes) + '</span>');
        }
        const merged = s.merged && typeof s.merged === 'object' ? s.merged : {};
        const archived = s.archived && typeof s.archived === 'object' ? s.archived : {};
        const mergedTotal = sumCounts(merged);
        const archivedTotal = sumCounts(archived);
        const detailOf = (obj) => Object.keys(labels).filter((k) => Number(obj[k]) > 0).map((k) => labels[k] + ' ' + Number(obj[k])).join('、');
        const mergedDetail = detailOf(merged);
        const archivedDetail = detailOf(archived);
        const sample = s.sample && typeof s.sample === 'object' ? s.sample : {};
        const sampleHtml = (Array.isArray(sample.merged) && sample.merged.length
          ? '<div class="preview-samples"><span class="muted-text">合并样本：</span>' + sample.merged.slice(0, 5).map((x) => '<span class="preview-stat">' + esc(x) + '</span>').join('') + '</div>'
          : '')
          + (Array.isArray(sample.archived) && sample.archived.length
            ? '<div class="preview-samples"><span class="muted-text">归档样本：</span>' + sample.archived.slice(0, 5).map((x) => '<span class="preview-stat">' + esc(x) + '</span>').join('') + '</div>'
            : '');
        box.innerHTML = '<div class="preview-title">🧹 整理预览（确认后才会写入档案）</div>'
          + (statBits.length ? '<div class="preview-stats">' + statBits.join('') + '</div>' : '')
          + '<div class="preview-row">合并 <strong>' + mergedTotal + '</strong> 条' + (mergedDetail ? '（' + esc(mergedDetail) + '）' : '') + ' · 归档 <strong>' + archivedTotal + '</strong> 条' + (archivedDetail ? '（' + esc(archivedDetail) + '）' : '') + '</div>'
          + sampleHtml
          + '<div class="preview-actions"><button type="button" class="btn btn-primary btn-sm" data-cl="compact-apply">确认整理</button><button type="button" class="btn btn-ghost btn-sm" data-cl="compact-cancel">取消</button></div>';
        box.classList.remove('hidden');
      }
      function renderDraftPreview() {
        const box = q('draft-preview');
        if (!box) return;
        const draft = st.profileMeta.profileDraft;
        if (!draft || typeof draft !== 'object') {
          box.classList.add('hidden');
          box.innerHTML = '';
          return;
        }
        const p = st.profile || {};
        const rows = [];
        DRAFT_CATS.forEach((cat) => {
          const cur = cat.current(p);
          const has = Array.isArray(draft[cat.key]);
          const dr = has ? draft[cat.key] : [];
          const curNorms = new Set(cur.map(cat.norm).filter(Boolean));
          const drNorms = new Set(dr.map(cat.norm).filter(Boolean));
          const added = has ? dr.filter((x) => { const n = cat.norm(x); return n && !curNorms.has(n); }) : [];
          const removed = has ? cur.filter((x) => { const n = cat.norm(x); return n && !drNorms.has(n); }) : [];
          let html = '<div class="preview-row"><strong>' + cat.label + '</strong>：当前 ' + cur.length + ' → ' + (has ? '草稿 ' + dr.length : '不动') + '</div>';
          if (has && (added.length || removed.length)) {
            html += '<div class="preview-samples">';
            if (added.length) html += '<div class="preview-sample-line is-add">＋ 新增 ' + added.length + '：' + added.slice(0, 3).map((x) => esc(shortLabel(cat.labelOf(x)))).join('、') + (added.length > 3 ? ' 等' : '') + '</div>';
            if (removed.length) html += '<div class="preview-sample-line is-remove">－ 移除 ' + removed.length + '：' + removed.slice(0, 3).map((x) => esc(shortLabel(cat.labelOf(x)))).join('、') + (removed.length > 3 ? ' 等' : '') + '</div>';
            html += '</div>';
          }
          rows.push(html);
        });
        const meta = draft.createdAt ? '生成于 ' + fmtTime(draft.createdAt) : '';
        box.innerHTML = '<div class="preview-title">📄 AI 精简草稿（确认后才会写回档案）</div>'
          + (meta ? '<div class="muted-text small-gap">' + esc(meta) + '</div>' : '')
          + (draft.summary ? '<div class="preview-row preview-summary">' + esc(draft.summary) + '</div>' : '')
          + rows.join('')
          + '<div class="preview-actions"><button type="button" class="btn btn-primary btn-sm" data-cl="draft-apply">应用草稿</button><button type="button" class="btn btn-ghost btn-sm" data-cl="draft-discard">放弃</button></div>';
        box.classList.remove('hidden');
      }
      function renderProfileMeta() {
        const ps = q('profile-stats');
        if (ps) ps.textContent = profileStatsText();
        const cb = q('pf-auto-compact');
        if (cb) {
          const s = st.profileMeta.settings;
          cb.checked = s ? s.autoCompact !== false : true;
        }
        const undo = q('btn-undo-compact');
        if (undo) {
          const snaps = Array.isArray(st.profileMeta.snapshots) ? st.profileMeta.snapshots : [];
          undo.disabled = !snaps.length;
          undo.title = snaps.length ? ('最近快照：' + snaps[0].name + '（' + fmtTime(snaps[0].createdAt) + '）') : '暂无可撤销的整理快照';
        }
        renderCompactPreview();
        renderDraftPreview();
      }
      function renderProfile() {
        renderProfileMeta();
        const p = st.profile;
        if (!p) {
          q('profile-updated').textContent = '';
          q('profile-path').textContent = st.profilePath ? '档案：' + st.profilePath : '';
          return;
        }
        q('pf-depth').value = p.defaultDepth || 'L2 原理通俗版';
        q('pf-step-mode').value = p.defaultStepMode === 'expand' ? 'expand' : 'step';
        q('profile-updated').textContent = p.updatedAt ? '更新：' + p.updatedAt : '';
        q('profile-path').textContent = st.profilePath ? '档案：' + st.profilePath : '';

        const skills = p.skills || [];
        q('skills-count').textContent = String(skills.length);
        q('skills-list').innerHTML = skills.length ? skills.map((s) => '<div class="item-row"><div><strong>' + esc(s.domain) + '</strong> <span class="pill-subtle">' + esc(s.level) + '</span>' + (s.notes ? '<div class="muted-text">' + esc(s.notes) + '</div>' : '') + '</div><button type="button" class="btn-danger-ghost" data-rm-skill="' + esc(s.domain) + '">×</button></div>').join('') : '<div class="muted-text small-gap">还没有记录技能。</div>';

        const projs = p.projects || [];
        q('projects-count').textContent = String(projs.length);
        q('projects-list').innerHTML = projs.length ? projs.map((pr) => '<div class="item-row"><div><strong>' + esc(pr.name) + '</strong>' + (pr.detail ? '<div class="muted-text">' + esc(pr.detail) + '</div>' : '') + '</div><button type="button" class="btn-danger-ghost" data-rm-project="' + esc(pr.name) + '">×</button></div>').join('') : '<div class="muted-text small-gap">暂无项目经历。</div>';

        const srcs = p.sources || [];
        q('sources-count').textContent = String(srcs.length);
        q('sources-list').innerHTML = srcs.length ? srcs.map((s) => '<div class="item-row"><div><span class="pill-subtle">' + esc(s.type) + '</span> <strong>' + esc(s.title) + '</strong>' + (s.takeaways ? '<div class="muted-text">' + esc(s.takeaways) + '</div>' : '') + '</div><button type="button" class="btn-danger-ghost" data-rm-source="' + esc(s.title) + '">×</button></div>').join('') : '<div class="muted-text small-gap">暂无资料记录。</div>';

        const mast = p.mastered || [];
        q('mastered-count').textContent = String(mast.length);
        q('mastered-list').innerHTML = mast.length ? mast.map((m) => '<div class="item-row"><div><strong>' + esc(m.concept) + '</strong> <span class="pill-subtle">' + esc(m.domain) + '</span> <span class="muted-text">' + esc(m.date) + '</span><div class="muted-text">' + esc(m.intuition) + '</div></div><button type="button" class="btn-danger-ghost" data-rm-mastered="' + esc(m.concept) + '">×</button></div>').join('') : '<div class="muted-text small-gap">还没有已掌握记录；点击卡片「✅ 真的懂了」即可收入。</div>';

        const wks = p.weaknesses || [];
        q('weakness-list').innerHTML = wks.length ? wks.map((w) => '<span class="weak-tag">' + esc(w) + '<button type="button" data-rm-weak="' + esc(w) + '">×</button></span>').join('') : '<span class="muted-text">暂无薄弱标签</span>';
      }

      function renderTray() {
        const tray = q('tray');
        if (!st.currentLesson) { tray.classList.add('hidden'); return; }
        tray.classList.remove('hidden');
        const list = getHighlights();
        q('tray-count').textContent = String(list.length);
        q('tray-arrow').textContent = st.trayOpen ? '▼' : '▲';
        q('tray-drawer').classList.toggle('hidden', !st.trayOpen);
        q('btn-explain-all').disabled = !list.length;
        q('btn-explain-all').textContent = list.length ? '🌿 分支精讲 (' + list.length + ')' : '🌿 分支精讲';
        q('highlight-list').innerHTML = list.length
          ? list.map((x) => '<div class="hl-item" data-hl-card="' + esc(x.id) + '"><div class="hl-item-top"><span class="hl-sec-tag">' + esc(x.sectionTitle) + '</span><button type="button" class="hl-remove" data-rm-hl="' + esc(x.id) + '">×</button></div><div class="hl-quote">「' + esc(x.quote) + '」</div><input class="hl-note-input" data-note-hl="' + esc(x.id) + '" data-draft-key="hl:' + esc(x.id) + '" value="' + esc(draftVal('hl:' + x.id, x.note || '')) + '" placeholder="补充疑惑备注（回车保存）"/></div>').join('')
          : '<div class="muted-text" style="padding:6px 2px;">还没有圈选内容。划词或点「❓ 不懂」即可加进来。</div>';
      }

      function renderAll() {
        return perfTimed('renderAll', () => {
          renderHeader();
          const has = !!st.currentLesson;
          q('reader-empty').classList.toggle('hidden', has);
          q('reader-content').classList.toggle('hidden', !has);
          if (has) renderLessonBody();
          renderLookupBars();
          renderTree();
          renderProfile();
          renderTray();
          renderTermLayer();
        });
      }

      function switchTab(name) {
        st.activeTab = name;
        if (name !== 'reader') {
          hidePop();
          hideLookupConfirm();
          st.pendingSel = null;
          closeTermAll();
        }
        container.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
        q('tab-reader').classList.toggle('hidden', name !== 'reader');
        q('tab-tree').classList.toggle('hidden', name !== 'tree');
        q('tab-profile').classList.toggle('hidden', name !== 'profile');
      }

      // ---------- 选区 → 浮层 / 查词确认条 ----------
      function extractContext(quote, sel) {
        const q0 = String(quote || '').replace(/\s+/g, ' ').trim();
        if (!q0) return '';
        try {
          const anchor = sel && (sel.anchorNode || sel.focusNode);
          const node = anchor && anchor.nodeType === 1 ? anchor : (anchor && anchor.parentElement);
          const block = node && typeof node.closest === 'function'
            ? node.closest('.term-card-answer, .section-body, .kp-list, li, .analogy-box, .one-liner, .decision-meta, .glossary-line')
            : null;
          const full = block ? String(block.textContent || '').replace(/\s+/g, ' ').trim() : '';
          if (!full) return q0;
          const pos = full.indexOf(q0);
          if (pos < 0) return q0;
          let before = Math.min(60, pos);
          let after = Math.min(60, full.length - pos - q0.length);
          let excess = before + q0.length + after - 120;
          if (excess > 0) {
            const cutAfter = Math.min(after, excess);
            after -= cutAfter;
            excess -= cutAfter;
            if (excess > 0) before -= Math.min(before, excess);
          }
          const slice = full.slice(pos - before, pos + q0.length + after).trim();
          return slice || q0;
        } catch { return q0; }
      }

      function onMouseUp() {
        if (st.activeTab !== 'reader' || !st.currentLesson) return;
        setTimeout(() => {
          if (disposed) return;
          const hideBoth = () => { hidePop(); hideLookupConfirm(); };
          const sel = window.getSelection();
          if (!sel || sel.isCollapsed || !sel.rangeCount) { hideBoth(); return; }
          const text = sel.toString().trim().replace(/\s+/g, ' ');
          const range = sel.getRangeAt(0);
          const startNode = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
          if (!startNode || typeof startNode.closest !== 'function') { hideBoth(); return; }
          let scope = null;
          let sectionId = '';
          let sectionTitle = '';
          const inTermLayer = !!startNode.closest('[data-cl="term-layer"]');
          if (inTermLayer) {
            const cardEl = startNode.closest('[data-term-card]');
            if (!cardEl || !startNode.closest('.term-card-answer')) { hideBoth(); return; }
            if (cardEl.getAttribute('data-term-card') === 'term') {
              const nid = cardEl.getAttribute('data-note-id') || '';
              const note = findTermNote(nid);
              if (!note) { hideBoth(); return; }
              if (Number(note.depth || 0) >= 3) {
                hideBoth();
                toast('已经三层啦，再往下建议用「开分支」');
                return;
              }
              scope = { kind: 'note', id: nid };
              sectionId = note.sectionId || 'overview';
              sectionTitle = '术语卡「' + note.term + '」';
            } else {
              const gidx = Number(cardEl.getAttribute('data-glossary-idx'));
              const g = getGlossary()[gidx];
              if (!g) { hideBoth(); return; }
              scope = { kind: 'section', id: 'glossary-' + gidx };
              sectionId = 'glossary-' + gidx;
              sectionTitle = '术语「' + g.term + '」';
            }
          } else {
            if (!readerContentEl.contains(startNode)) { hideBoth(); return; }
            if (startNode.closest('textarea, input, select, button')) { hideBoth(); return; }
            const secEl = startNode.closest('[data-section-id]');
            if (!secEl) { hideBoth(); return; }
            sectionId = secEl.getAttribute('data-section-id') || '';
            sectionTitle = secEl.getAttribute('data-section-title') || '';
            if (!sectionId) { hideBoth(); return; }
            scope = { kind: 'section', id: sectionId };
          }
          if (!text.length) { hideBoth(); return; }
          if (st.lookupMode) {
            if (text.length < 2 || text.length > 40) {
              hideBoth();
              st.pendingSel = null;
              toast('选短一点：2–40 个字');
              return;
            }
          } else if (text.length < 2) {
            hideBoth();
            return;
          }
          const rect = range.getBoundingClientRect();
          if (!rect || (!rect.width && !rect.height)) { hideBoth(); return; }
          const ctx = extractContext(text, sel);
          const quote = st.lookupMode ? text : text.slice(0, 260);
          st.selRect = rect;
          st.pendingSel = { sectionId, sectionTitle, quote, scope, context: ctx };
          if (st.lookupMode) {
            // 注意：不能调 hidePop()——它会清掉刚设好的 pendingSel；这里只把旧浮层收起来。
            if (popoverEl) popoverEl.classList.add('hidden');
            showLookupConfirm(st.pendingSel, rect);
          } else {
            hideLookupConfirm();
            showPopover(rect);
          }
        }, 10);
      }

      async function doLookupNow() {
        const s = st.pendingSel;
        if (!s || !st.currentLesson) { hideLookupConfirm(); return; }
        const rect = st.selRect || null;
        hideLookupConfirm();
        hidePop();
        st.pendingSel = null;
        try { window.getSelection()?.removeAllRanges(); } catch { /* ignore */ }
        const quote = String(s.quote || '').trim();
        if (quote.length < 2 || quote.length > 40) { toast('选短一点：2–40 个字'); return; }
        const hit = findLocalTerm(quote, s.scope);
        if (hit) { openLocalHit(hit, rect || undefined); return; }
        await explainNow(quote, s.scope, s.context || quote);
      }
      async function doLookupQueue() {
        const s = st.pendingSel;
        const lesson = st.currentLesson;
        if (!s || !lesson) { hideLookupConfirm(); return; }
        const rect = st.selRect || null;
        hideLookupConfirm();
        hidePop();
        st.pendingSel = null;
        try { window.getSelection()?.removeAllRanges(); } catch { /* ignore */ }
        const quote = String(s.quote || '').trim();
        if (quote.length < 2 || quote.length > 40) { toast('选短一点：2–40 个字'); return; }
        const hit = findLocalTerm(quote, s.scope);
        if (hit) { openLocalHit(hit, rect || undefined); return; }
        const lid = lesson.lessonId;
        const norm = normalizeTerm(quote);
        const queued = currentQueue();
        if (queued.some((it) => it.scope && s.scope && it.scope.kind === s.scope.kind && it.scope.id === s.scope.id && normalizeTerm(it.term) === norm)) {
          toast('「' + quote + '」已经在队列里啦');
          return;
        }
        if (queued.length >= 5) { toast('查词队列已满（5 个），先点「一起解释」吧'); return; }
        st.queue.push({ id: genId('lq'), term: quote, scope: s.scope, context: s.context || quote, lessonId: lid });
        renderLookupBars();
        toast('已加入查词队列（' + (queued.length + 1) + '）');
      }
      async function doPopExplain() {
        const s = st.pendingSel;
        if (!s || !st.currentLesson) { hidePop(); return; }
        const rect = st.selRect || null;
        hidePop();
        try { window.getSelection()?.removeAllRanges(); } catch { /* ignore */ }
        const quote = String(s.quote || '').trim();
        if (quote.length < 2 || quote.length > 40) { toast('选短一点：2–40 个字'); return; }
        const hit = findLocalTerm(quote, s.scope);
        if (hit) { openLocalHit(hit, rect || undefined); return; }
        await explainNow(quote, s.scope, s.context || quote);
      }

      // ---------- 画像更新 / 压缩 / 草稿 ----------
      async function updateProfileRemote(patch, okMsg) {
        try {
          const res = await jpost('/profile', patch || {});
          if (res && res.profile) {
            st.profile = res.profile;
            if (patch && Object.prototype.hasOwnProperty.call(patch, 'defaultStepMode')) {
              st.globalStepMode = res.profile.defaultStepMode === 'expand' ? 'expand' : 'step';
              saveProgress();
            }
            if (st.profileMeta.profileStats) {
              st.profileMeta.profileStats = Object.assign({}, st.profileMeta.profileStats, { counts: localCountsFromProfile(res.profile) });
            }
            renderAll();
            if (okMsg) toast(okMsg);
            return true;
          }
          return false;
        } catch (e) {
          toast('更新失败：' + e.message);
          return false;
        }
      }
      async function previewCompact(silent) {
        try {
          const res = await jpost('/profile/compact', { mode: 'preview' });
          if (res && res.ok && res.hash) {
            st.compactPreview = { hash: res.hash, stats: res.stats || {} };
            if (!silent) toast('已生成整理预览，确认后才会写入');
          } else {
            toast('预览失败：返回数据不完整');
          }
        } catch (e) {
          toast('预览失败：' + e.message);
        }
        renderCompactPreview();
      }
      async function applyCompact() {
        const pv = st.compactPreview;
        if (!pv) return;
        const ok = await showConfirm({
          title: '应用整理结果？',
          message: '会按预览合并重复项并归档超出阈值的旧条目；写入前会先保存一份快照，可在「撤销上次整理」恢复。',
          confirmLabel: '确认整理',
        });
        if (!ok) return;
        try {
          const res = await jpost('/profile/compact', { mode: 'apply', hash: pv.hash });
          if (res && res.ok) {
            st.compactPreview = null;
            renderCompactPreview();
            toast('已整理画像并保存快照 ✅');
            await loadState(st.currentLesson ? st.currentLesson.lessonId : undefined, { force: true });
          } else {
            toast('整理失败：返回数据不完整');
          }
        } catch (e) {
          if (e && (e.status === 409 || e.code === 'CONFLICT')) {
            toast('画像内容已变化，已重新预览');
            await previewCompact(true);
          } else {
            toast('整理失败：' + e.message);
          }
        }
      }
      async function restoreLastSnapshot() {
        const snaps = Array.isArray(st.profileMeta.snapshots) ? st.profileMeta.snapshots : [];
        if (!snaps.length) { toast('还没有可撤销的整理快照'); return; }
        const snap = snaps[0];
        const ok = await showConfirm({
          title: '撤销上次整理？',
          message: '将把知识地图恢复到快照「' + snap.name + '」（' + fmtTime(snap.createdAt) + '）的内容；当前档案会先另存一份快照。',
          confirmLabel: '撤销整理',
          danger: true,
        });
        if (!ok) return;
        try {
          const res = await jpost('/profile/restore-snapshot', { snapshot: snap.name });
          hydratePreserveLesson(res);
          toast('已恢复到上次整理前的内容 ↩️');
        } catch (e) {
          toast('恢复失败：' + e.message);
        }
      }
      async function applyDraft() {
        const draft = st.profileMeta.profileDraft;
        if (!draft) return;
        const ok = await showConfirm({
          title: '应用精简草稿？',
          message: '会按草稿整类替换对应分类，写入前先保存当前档案快照；应用后草稿会被删除。',
          confirmLabel: '应用草稿',
        });
        if (!ok) return;
        try {
          const res = await jpost('/profile/draft/apply', {});
          st.compactPreview = null;
          hydratePreserveLesson(res);
          toast('已应用精简草稿 ✅');
        } catch (e) {
          toast('应用草稿失败：' + e.message);
        }
      }
      async function discardDraft() {
        if (!st.profileMeta.profileDraft) return;
        try {
          const res = await jpost('/profile/draft/discard', {});
          hydratePreserveLesson(res);
          toast('已放弃草稿');
        } catch (e) {
          toast('放弃草稿失败：' + e.message);
        }
      }

      // ---------- 状态吸收 / 进度恢复 / 加载 ----------
      function resetLessonScoped() {
        if (modalState) finishModal(false);
        hideUndo();
        hidePop();
        hideLookupConfirm();
        st.pendingSel = null;
        st.selRect = null;
        st.termStack = [];
        st.openGlossary = null;
        st.openRestateForms = {};
        Object.keys(expandTimers).forEach((sid) => { clearTimeout(expandTimers[sid]); delete expandTimers[sid]; });
        st.pendingExpand = {};
      }
      function hydratePreserveLesson(data) {
        if (!data || typeof data !== 'object') return;
        const keep = st.currentLesson;
        const idx = Array.isArray(data.lessonsIndex) ? data.lessonsIndex : null;
        const keepExists = !!(keep && idx && idx.some((x) => x && x.lessonId === keep.lessonId));
        const incoming = data.currentLesson && data.currentLesson.lessonId ? data.currentLesson.lessonId : '';
        if (keep && keepExists && incoming !== keep.lessonId) {
          hydrate(Object.assign({}, data, { currentLesson: keep }));
        } else {
          hydrate(data);
        }
      }
      function hydrate(data) {
        if (!data || typeof data !== 'object') return;
        if (disposed) return;
        loadSeq += 1;
        const prevLesson = st.currentLesson;
        if ('currentLesson' in data) st.currentLesson = data.currentLesson || null;
        if (Array.isArray(data.lessonsIndex)) st.lessonsIndex = data.lessonsIndex;
        if (data.profile) st.profile = data.profile;
        if (data.profilePath) st.profilePath = data.profilePath;
        if ('settings' in data) st.profileMeta.settings = data.settings || null;
        if ('profileStats' in data) st.profileMeta.profileStats = data.profileStats || null;
        if ('profileDraft' in data) st.profileMeta.profileDraft = data.profileDraft || null;
        if (Array.isArray(data.snapshots)) st.profileMeta.snapshots = data.snapshots;
        const nextLesson = st.currentLesson;
        const changed = !!(nextLesson && (!prevLesson || prevLesson.lessonId !== nextLesson.lessonId));
        if (changed) {
          resetLessonScoped();
          restoreProgressFor(nextLesson.lessonId, st.profile);
        } else if (!nextLesson && prevLesson) {
          resetLessonScoped();
        }
        if (nextLesson) {
          const secs = Array.isArray(nextLesson.sections) ? nextLesson.sections : [];
          Object.keys(st.pendingExpand).forEach((sid) => {
            const sec = secs.find((s) => s && (s.id || '') === sid);
            if (sec && typeof sec.content === 'string' && sec.content.trim()) clearPendingExpand(sid);
          });
        }
        // 查词 pending：按 scope+norm 在 termNotes 中找；找到的移除并自动开最新一张卡，找不到的保留。
        let openAfter = null;
        let openAfterUpdated = '';
        if (nextLesson) {
          const notes = getTermNotes(nextLesson);
          const remaining = [];
          st.pending.forEach((p) => {
            if (p.lessonId && p.lessonId !== nextLesson.lessonId) { remaining.push(p); return; }
            const norm = normalizeTerm(p.term);
            let matches = notes.filter((n) => {
              if (!n || !n.id) return false;
              const scopeOk = p.scope && (p.scope.kind === 'note' ? n.parentId === p.scope.id : (!n.parentId && n.sectionId === p.scope.id));
              return scopeOk && normalizeTerm(n.norm || n.term) === norm;
            });
            if (!matches.length && p.targetId) {
              const tn = notes.find((n) => n && n.id === p.targetId);
              if (tn && String(tn.updatedAt || '') !== String(p.baseUpdatedAt || '')) matches = [tn];
            }
            if (matches.length) {
              matches.sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));
              const top = matches[0];
              const upd = String(top.updatedAt || top.createdAt || '');
              if (!openAfter || upd >= openAfterUpdated) { openAfter = top.id; openAfterUpdated = upd; }
            } else {
              remaining.push(p);
            }
          });
          st.pending = remaining;
        }
        st.stateSig = computeStateSig(data);
        renderAll();
        if (data.autoCompacted) {
          const stats = (data.autoCompacted && data.autoCompacted.stats && typeof data.autoCompacted.stats === 'object') ? data.autoCompacted.stats : data.autoCompacted;
          const merged = sumCounts(stats && stats.merged);
          const archived = sumCounts(stats && stats.archived);
          toast('已自动整理画像：合并 ' + merged + ' 条、归档 ' + archived + ' 条（可在知识地图撤销）', 4600);
        }
        if (openAfter) openTerm(openAfter);
      }
      async function loadState(lessonId, opts) {
        const seq = ++loadSeq;
        try {
          const qs = lessonId ? '?lessonId=' + encodeURIComponent(lessonId) : '';
          const data = await jget('/state' + qs);
          if (disposed || seq !== loadSeq) return;
          const force = !!(opts && opts.force);
          const sig = computeStateSig(data);
          if (!force && sig === st.stateSig && !(data && data.autoCompacted)) return;
          hydrate(data);
        } catch (e) {
          if (!disposed && seq === loadSeq) toast('读取状态失败：' + e.message);
        }
      }

      // ---------- 点击事件 ----------
      async function handleClick(e) {
        const t = e.target && typeof e.target.closest === 'function' ? e.target : null;
        if (!t) return;
        // 确认框打开时，只响应确认框
        if (modalState) {
          if (t.closest('[data-cl="modal-ok"]')) { finishModal(true); return; }
          if (t.closest('[data-cl="modal-cancel"]')) { finishModal(false); return; }
          if (t === modalLayerEl || !t.closest('.modal-box')) { finishModal(false); return; }
          return;
        }
        if (t.closest('[data-cl="undo-btn"]')) {
          const u = undoState;
          hideUndo();
          if (u && typeof u.action === 'function') {
            try { await u.action(); } catch (err) { toast('操作失败：' + ((err && err.message) || err)); }
          }
          return;
        }
        const tabBtn = t.closest('.tab-btn');
        if (tabBtn) return switchTab(tabBtn.dataset.tab);

        if (t.closest('[data-cl="btn-go-profile"]')) return switchTab('profile');
        if (t.closest('[data-cl="btn-start"]')) {
          return sendToChat('用定制化学习拆解当前项目，先用 30 秒客户视角说清能干嘛，再调用 custom_learning_render 逐块推到右侧阅读器。');
        }
        if (t.closest('[data-cl="btn-lookup"]')) {
          st.lookupMode = !st.lookupMode;
          lsSet('cl:lookupMode', st.lookupMode ? '1' : '0');
          renderHeader();
          hidePop();
          hideLookupConfirm();
          st.pendingSel = null;
          toast(st.lookupMode ? '🔍 查词已开启：划词后可直接解释或加入队列' : '查词已关闭：划词弹出快捷菜单');
          return;
        }
        if (t.closest('[data-cl="btn-step-mode"]')) {
          st.globalStepMode = st.globalStepMode === 'step' ? 'expand' : 'step';
          st.boardExpanded = {};
          saveProgress();
          renderHeader();
          renderLessonBody();
          return;
        }
        const dp = t.closest('.depth-pill');
        if (dp && st.currentLesson && dp.dataset.depth !== st.currentLesson.depth) {
          const targetDepth = dp.dataset.depth;
          const ok = await showConfirm({
            title: '切换为 ' + targetDepth + '？',
            message: '切换为 ' + targetDepth + ' 会重写整篇课程（约耗时/token 较多），继续？',
            confirmLabel: '继续重写',
          });
          if (!ok) return;
          return sendToChat('请把《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）切换为 ' + targetDepth + ' 深度重写，并调用 custom_learning_render 刷新右侧阅读器。');
        }

        const openBtn = t.closest('[data-open-lesson]');
        if (openBtn) { await loadState(openBtn.dataset.openLesson); switchTab('reader'); return; }
        const delBtn = t.closest('[data-del-lesson]');
        if (delBtn) {
          const id = delBtn.dataset.delLesson;
          const item = (st.lessonsIndex || []).find((x) => x && x.lessonId === id);
          const title = (item && item.title) || id;
          const childCount = (st.lessonsIndex || []).filter((x) => x && x.parentLessonId === id).length;
          const ok = await showConfirm({
            title: '删除《' + title + '》？',
            message: childCount
              ? '它下面还有 ' + childCount + ' 个分支；删除主课后，分支会保留在学习树里，可单独打开。删除后 10 秒内可点「撤销」恢复。'
              : '删除后课程会移到回收站，10 秒内可点「撤销」恢复。',
            confirmLabel: '删除',
            danger: true,
          });
          if (!ok) return;
          try {
            const r = await jpost('/delete-lesson', { lessonId: id });
            hydratePreserveLesson(r);
            if (r && r.trashId) {
              showUndo('已删除《' + title + '》', async () => {
                try {
                  const rr = await jpost('/restore-lesson', { trashId: r.trashId });
                  hydrate(rr);
                  await loadState(id, { force: true });
                  toast('已恢复《' + title + '》');
                } catch (err) { toast('恢复失败：' + err.message); }
              });
            } else {
              toast('已删除《' + title + '》');
            }
          } catch (err) { toast('删除失败：' + err.message); }
          return;
        }

        const stageJump = t.closest('[data-stage-jump]');
        if (stageJump && st.currentLesson) {
          st.activeStage[st.currentLesson.lessonId] = Number(stageJump.dataset.stageJump || 0);
          saveProgress();
          renderLessonBody();
          scrollEl.scrollTop = 0;
          return;
        }
        const stageAct = t.closest('[data-stage-act]');
        if (stageAct && st.currentLesson) {
          const act = stageAct.dataset.stageAct;
          const lid = st.currentLesson.lessonId;
          const cur = Number(st.activeStage[lid] || 0);
          if (act === 'prev') { st.activeStage[lid] = Math.max(0, cur - 1); saveProgress(); renderLessonBody(); scrollEl.scrollTop = 0; }
          else if (act === 'next') { st.activeStage[lid] = cur + 1; saveProgress(); renderLessonBody(); scrollEl.scrollTop = 0; }
          else if (act === 'expand-all') { st.globalStepMode = 'expand'; saveProgress(); renderHeader(); renderLessonBody(); }
          else if (act === 'export-finish') {
            try {
              const r = await jpost('/export', { lessonId: lid });
              toast('已导出：' + ((r && r.filePath) || ''), 4200);
            } catch (err) { toast('导出失败：' + err.message); }
          }
          return;
        }

        const vbAct = t.closest('[data-vb-act]');
        if (vbAct) {
          const a = vbAct.dataset.vbAct;
          const k = vbAct.dataset.vbKey;
          const total = Number(vbAct.dataset.vbTotal || 1);
          if (a === 'expand') st.boardExpanded[k] = true;
          else if (a === 'collapse') { st.boardExpanded[k] = false; st.boardProgress[k] = 1; }
          else if (a === 'next') { st.boardExpanded[k] = false; st.boardProgress[k] = Math.min(total, (st.boardProgress[k] || 1) + 1); }
          else if (a === 'prev') { st.boardExpanded[k] = false; st.boardProgress[k] = Math.max(1, (st.boardProgress[k] || 1) - 1); }
          saveProgress();
          renderLessonBody();
          return;
        }
        const vbNode = t.closest('[data-vb-quote]');
        if (vbNode) return toggleHighlight(vbNode.dataset.vbSec, vbNode.dataset.vbTitle, vbNode.dataset.vbQuote);
        const qBtn = t.closest('[data-q-sec]');
        if (qBtn) return toggleHighlight(qBtn.dataset.qSec, qBtn.dataset.qTitle, qBtn.dataset.qQuote);

        const tmBtn = t.closest('[data-tm-concept]');
        if (tmBtn) {
          const c = tmBtn.dataset.tmConcept;
          const already = isMastered(c);
          return updateProfileRemote(
            already ? { removeMasteredConcept: c } : { addMastered: { domain: tmBtn.dataset.tmDomain || '通用', concept: c, intuition: tmBtn.dataset.tmIntuition || '已理解核心内容' } },
            already ? '已从「已掌握概念库」撤回 ↩️' : '已添加到「已掌握概念库」✅（再点可撤回）'
          );
        }

        const rsOpen = t.closest('[data-rs-open]');
        if (rsOpen) {
          const sid = rsOpen.dataset.rsOpen;
          st.openRestateForms[sid] = !st.openRestateForms[sid];
          renderLessonBody();
          return;
        }
        const rsCancel = t.closest('[data-rs-cancel]');
        if (rsCancel) {
          const sid = rsCancel.dataset.rsCancel;
          st.openRestateForms[sid] = false;
          dropDraft('rs:' + sid);
          renderLessonBody();
          return;
        }
        const rsSub = t.closest('[data-rs-submit]');
        if (rsSub && st.currentLesson) {
          const sid = rsSub.dataset.rsSubmit;
          const stitle = rsSub.dataset.rsTitle;
          const inp = container.querySelector('[data-rs-input="' + cssEsc(sid) + '"]');
          const txt = inp ? inp.value.trim() : '';
          if (txt.length < 3) return toast('请至少写一句话再提交复述哦');
          dropDraft('rs:' + sid);
          st.openRestateForms[sid] = false;
          renderLessonBody();
          return sendToChat('【费曼复述检验】我在学习《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + stitle + '」（sectionId: ' + sid + '）后，用自己的话复述了一遍：\n> ' + txt + '\n请帮我诊断说对了什么、漏了什么，并调用 custom_learning_restate 传入 userModelNodes 与 completeModelNodes 把双图对比渲染到这个模块卡片内。', '复述已提交，AI 正在对比你的认知模型… 🗣️');
        }
        const addMJson = t.closest('[data-add-m-json]');
        if (addMJson) {
          try { const sc = JSON.parse(addMJson.dataset.addMJson); return updateProfileRemote({ addMastered: sc }, '已收入已掌握概念库 ✅'); } catch { /* ignore */ }
        }

        // 划词浮层
        if (t.closest('[data-cl="pop-quick"]') && st.pendingSel && st.currentLesson) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          return sendToChat('【划词秒懂·轻追问】我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + s.sectionTitle + '」（sectionId: ' + s.sectionId + '）里划了这句话，请用 1~3 句直白人话直接解释（不要硬套类比），并调用 custom_learning_quick_note 把批注贴回原处：\n> 「' + s.quote + '」', '已发给 AI，马上贴秒懂批注 ⚡');
        }
        if (t.closest('[data-cl="pop-circle"]') && st.pendingSel) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          return addHighlight(s.sectionId, s.sectionTitle, s.quote);
        }
        if (t.closest('[data-cl="pop-branch"]') && st.pendingSel && st.currentLesson) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          addHighlight(s.sectionId, s.sectionTitle, s.quote, true);
          return sendToChat('【划词开分支·重追问】针对我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + s.sectionTitle + '」里划出的这句话，请不要重讲整个项目，直接开分支彻底拆透（配 visualSteps），调用 custom_learning_render 传入 parentLessonId: "' + st.currentLesson.lessonId + '"、branchAnchorQuote: "' + s.quote.slice(0, 60) + '"：\n> 「' + s.quote + '」', '正在为你长出分支精讲 🌿');
        }
        if (t.closest('[data-cl="pop-explain"]')) return doPopExplain();

        // 查词确认条 / 队列
        if (t.closest('[data-cl="lookup-now"]')) return doLookupNow();
        if (t.closest('[data-cl="lookup-cancel"]')) { hideLookupConfirm(); st.pendingSel = null; return; }
        const qAdd = t.closest('.lookup-queue-add');
        const qBarHit = t.closest('.lookup-bar');
        const confirmOpen = !!(lookupConfirmEl && !lookupConfirmEl.classList.contains('hidden'));
        if (qAdd || (qBarHit && !t.closest('button') && confirmOpen && st.pendingSel)) return doLookupQueue();
        const qrm = t.closest('[data-lookup-qrm]');
        if (qrm) {
          st.queue = st.queue.filter((x) => x && x.id !== qrm.dataset.lookupQrm);
          renderLookupBars();
          return;
        }
        if (t.closest('[data-cl="lookup-send"]')) return sendQueue();
        if (t.closest('[data-cl="lookup-clear"]')) {
          const lid = st.currentLesson ? st.currentLesson.lessonId : '';
          st.queue = st.queue.filter((x) => x && x.lessonId && x.lessonId !== lid);
          renderLookupBars();
          return;
        }

        // 术语卡浮层
        const termAct = t.closest('[data-term-act]');
        if (termAct) {
          const act = termAct.dataset.termAct;
          if (act === 'close') { popTerm(); return; }
          const data = termCardData();
          if (act === 'refresh') {
            if (data && data.kind === 'term') await refreshTermCard(data.note.id);
            return;
          }
          if (act === 'master') {
            if (!data) return;
            if (data.kind === 'glossary') await masterTerm(data.g.term, data.g.intuition || data.g.whyNeeded || '');
            else await masterTerm(data.note.term, data.note.answer || '');
            return;
          }
          if (act === 'copy') { await copyTermCard(); return; }
          return;
        }
        const crumb = t.closest('[data-term-crumb]');
        if (crumb) { openTerm(crumb.dataset.termCrumb); return; }
        const termMark = t.closest('.term-mark');
        if (termMark) { openTerm(termMark.dataset.termId, termMark); return; }
        const glossMark = t.closest('.glossary-mark');
        if (glossMark) { openGlossary(Number(glossMark.dataset.glossaryIdx), glossMark); return; }
        const openTermBtn = t.closest('[data-open-term]');
        if (openTermBtn) { openTerm(openTermBtn.dataset.openTerm, openTermBtn); return; }

        // 展开占位
        const expandBtn = t.closest('[data-expand-sec]');
        if (expandBtn && st.currentLesson) {
          const sid = expandBtn.dataset.expandSec;
          const secs = Array.isArray(st.currentLesson.sections) ? st.currentLesson.sections : [];
          const sec = secs.find((s) => s && (s.id || '') === sid);
          const title = (sec && sec.title) || sid;
          markPendingExpand(sid);
          renderLessonBody();
          await sendToChat(buildExpandMessage(st.currentLesson.lessonId, sid, title), '已发给 AI，正在展开这一块…');
          return;
        }

        // 不懂清单 / 导出 / 分支精讲
        if (t.closest('[data-cl="btn-toggle-tray"]')) { st.trayOpen = !st.trayOpen; renderTray(); return; }
        const rmHl = t.closest('[data-rm-hl]');
        if (rmHl && st.currentLesson) {
          const hid = rmHl.dataset.rmHl;
          st.currentLesson.highlights = getHighlights().filter((x) => x.id !== hid);
          dropDraft('hl:' + hid);
          renderLessonBody();
          renderTray();
          saveHighlightsRemote();
          return;
        }
        if (t.closest('[data-cl="btn-export"]') && st.currentLesson) {
          try {
            const r = await jpost('/export', { lessonId: st.currentLesson.lessonId });
            toast('已导出：' + ((r && r.filePath) || ''), 4200);
          } catch (err) { toast('导出失败：' + err.message); }
          return;
        }
        if (t.closest('[data-cl="btn-explain-all"]') && st.currentLesson) {
          const list = getHighlights();
          if (!list.length) return;
          const lines = list.map((x, i) => (i + 1) + '. [' + x.sectionTitle + '] 「' + x.quote + '」' + (x.note ? '（备注：' + x.note + '）' : ''));
          return sendToChat('【划词开分支·重追问】针对我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）里圈出的 ' + list.length + ' 处不懂的地方，请逐一彻底拆透（直白优先、配 visualSteps），调用 custom_learning_render 传入 parentLessonId: "' + st.currentLesson.lessonId + '"、branchAnchorQuote: "' + list[0].quote.slice(0, 60) + '"：\n' + lines.join('\n'), '正在为圈选内容开分支精讲 🌿');
        }

        // 画像整理
        if (t.closest('[data-cl="btn-compact"]')) { await previewCompact(false); return; }
        if (t.closest('[data-cl="compact-apply"]')) { await applyCompact(); return; }
        if (t.closest('[data-cl="compact-cancel"]')) { st.compactPreview = null; renderCompactPreview(); return; }
        if (t.closest('[data-cl="btn-ai-compact"]')) return sendToChat(AI_COMPACT_MESSAGE, '已发给 AI 生成精简草稿…');
        if (t.closest('[data-cl="draft-apply"]')) { await applyDraft(); return; }
        if (t.closest('[data-cl="draft-discard"]')) { await discardDraft(); return; }
        if (t.closest('[data-cl="btn-undo-compact"]')) { await restoreLastSnapshot(); return; }

        // 画像：多途径建档 / 偏好 / 新增
        if (t.closest('[data-cl="btn-multi-source"]')) {
          const raw = q('multi-source').value.trim();
          if (!raw) return toast('请先输入内容');
          return sendToChat('【多途径画像总结】请根据以下素材提炼一份「增量知识地图草稿」（分清技能/项目/资料来源/建议新增概念），先给我审核确认，确认后再调用 custom_learning_update_profile 写入：\n\n' + raw, '已发给 AI 总结草稿 🤖');
        }
        if (t.closest('[data-cl="btn-save-prefs"]')) return updateProfileRemote({ defaultDepth: q('pf-depth').value, defaultStepMode: q('pf-step-mode').value }, '表达偏好已保存 ✅');
        if (t.closest('[data-cl="btn-add-skill"]')) {
          const d = q('new-skill-domain').value.trim();
          if (!d) return toast('请填写领域名');
          const ok = await updateProfileRemote({ addSkill: { domain: d, level: q('new-skill-level').value.trim() || '了解', notes: q('new-skill-notes').value.trim() } }, '已添加技能');
          if (ok) clearDraftInputs(['pf:new-skill-domain', 'pf:new-skill-level', 'pf:new-skill-notes']);
          return;
        }
        if (t.closest('[data-cl="btn-add-project"]')) {
          const n = q('new-proj-name').value.trim();
          if (!n) return toast('请填写项目名');
          const ok = await updateProfileRemote({ addProject: { name: n, detail: q('new-proj-detail').value.trim() } }, '已添加项目');
          if (ok) clearDraftInputs(['pf:new-proj-name', 'pf:new-proj-detail']);
          return;
        }
        if (t.closest('[data-cl="btn-add-source"]')) {
          const stitle = q('new-src-title').value.trim();
          if (!stitle) return toast('请填写标题或链接');
          const ok = await updateProfileRemote({ addSource: { type: q('new-src-type').value.trim() || '资料', title: stitle, takeaways: q('new-src-takeaways').value.trim() } }, '已添加资料');
          if (ok) clearDraftInputs(['pf:new-src-type', 'pf:new-src-title', 'pf:new-src-takeaways']);
          return;
        }
        if (t.closest('[data-cl="btn-add-mastered"]')) {
          const c = q('new-m-concept').value.trim();
          if (!c) return toast('请填写概念名');
          const ok = await updateProfileRemote({ addMastered: { domain: q('new-m-domain').value.trim() || '通用', concept: c, intuition: q('new-m-intuition').value.trim() || '已理解核心机制' } }, '已添加到已掌握');
          if (ok) clearDraftInputs(['pf:new-m-domain', 'pf:new-m-concept', 'pf:new-m-intuition']);
          return;
        }
        if (t.closest('[data-cl="btn-add-weakness"]')) {
          const w = q('new-weakness').value.trim();
          if (!w) return;
          const ok = await updateProfileRemote({ addWeakness: w }, '已添加薄弱点');
          if (ok) clearDraftInputs(['pf:new-weakness']);
          return;
        }

        // 画像条目移除（统一确认）
        const rmS = t.closest('[data-rm-skill]');
        if (rmS) {
          const name = rmS.dataset.rmSkill;
          const ok = await showConfirm({ title: '移除技能？', message: '将从知识地图移除技能「' + name + '」；不影响已学课程。', confirmLabel: '移除', danger: true });
          if (!ok) return;
          return updateProfileRemote({ removeSkillDomain: name }, '已移除技能');
        }
        const rmP = t.closest('[data-rm-project]');
        if (rmP) {
          const name = rmP.dataset.rmProject;
          const ok = await showConfirm({ title: '移除项目？', message: '将从知识地图移除项目「' + name + '」。', confirmLabel: '移除', danger: true });
          if (!ok) return;
          return updateProfileRemote({ removeProjectName: name }, '已移除项目');
        }
        const rmSr = t.closest('[data-rm-source]');
        if (rmSr) {
          const title = rmSr.dataset.rmSource;
          const ok = await showConfirm({ title: '移除资料？', message: '将从知识地图移除资料「' + title + '」。', confirmLabel: '移除', danger: true });
          if (!ok) return;
          return updateProfileRemote({ removeSourceTitle: title }, '已移除资料');
        }
        const rmM = t.closest('[data-rm-mastered]');
        if (rmM) {
          const concept = rmM.dataset.rmMastered;
          const ok = await showConfirm({ title: '移除已掌握概念？', message: '将从已掌握概念库移除「' + concept + '」。', confirmLabel: '移除', danger: true });
          if (!ok) return;
          return updateProfileRemote({ removeMasteredConcept: concept }, '已移除');
        }
        const rmW = t.closest('[data-rm-weak]');
        if (rmW) {
          const w = rmW.dataset.rmWeak;
          const ok = await showConfirm({ title: '移除薄弱点？', message: '将移除薄弱点「' + w + '」。', confirmLabel: '移除', danger: true });
          if (!ok) return;
          return updateProfileRemote({ removeWeakness: w }, '已移除');
        }

        // 原生高亮点击（保持 v1 行为）
        const mark = t.closest('mark.hl-mark');
        if (mark) {
          st.trayOpen = true;
          renderTray();
          const card = q('highlight-list').querySelector('[data-hl-card="' + cssEsc(mark.dataset.hlId) + '"]');
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
      }
      const onClick = (e) => {
        Promise.resolve(handleClick(e)).catch((err) => {
          toast('操作失败：' + ((err && err.message) || err || '未知错误'));
        });
      };

      const onChange = async (e) => {
        const t = e.target;
        if (!t || !t.matches) return;
        if (t.matches('[data-note-hl]') && st.currentLesson) {
          const hid = t.dataset.noteHl;
          const it = getHighlights().find((x) => x.id === hid);
          if (it) {
            it.note = t.value.trim();
            dropDraft('hl:' + hid);
            renderLessonBody();
            saveHighlightsRemote();
          }
          return;
        }
        if (t.matches('[data-cl="pf-auto-compact"]')) {
          const want = !!t.checked;
          try {
            const res = await jpost('/settings', { autoCompact: want });
            st.profileMeta.settings = Object.assign({}, st.profileMeta.settings || {}, (res && res.settings) ? res.settings : { autoCompact: want });
            renderProfileMeta();
            toast(want ? '已开启超阈值自动整理' : '已关闭自动整理');
            await loadState(st.currentLesson ? st.currentLesson.lessonId : undefined, { force: true });
          } catch (err) {
            t.checked = !want;
            toast('保存设置失败：' + err.message);
          }
        }
      };

      const onInput = (e) => {
        const t = e.target;
        if (!t || !t.dataset) return;
        const key = t.dataset.draftKey;
        if (key) st.drafts[key] = t.value;
        if (t.matches && t.matches('[data-cl="tree-search"]')) {
          st.treeQuery = t.value;
          if (key) st.drafts[key] = t.value;
          renderTree();
        }
      };

      const popStop = (e) => e.preventDefault();
      const onDocDown = (e) => {
        const t = e.target;
        if (!t || typeof t.closest !== 'function') return;
        const inLayer = !!t.closest('[data-cl="term-layer"]');
        const inPop = !!t.closest('[data-cl="popover"]');
        const inConfirm = !!t.closest('[data-cl="lookup-confirm"]');
        const inModal = !!t.closest('[data-cl="modal-layer"]');
        const inUndo = !!t.closest('[data-cl="undo-bar"]');
        if (termLayerEl && !termLayerEl.classList.contains('hidden') && !inLayer && !inPop && !inConfirm && !inModal && !inUndo) {
          if (!t.closest('.term-mark, .glossary-mark, [data-open-term]')) closeTermAll();
        }
        if (lookupConfirmEl && !lookupConfirmEl.classList.contains('hidden') && !inConfirm && !inPop && !inLayer && !inModal) {
          hideLookupConfirm();
          st.pendingSel = null;
        }
        if (!inPop) {
          setTimeout(() => {
            if (disposed) return;
            const s = window.getSelection();
            if (!s || s.isCollapsed) hidePop();
          }, 20);
        }
      };
      const onDocKeyDown = (e) => {
        if (!e || (e.key !== 'Escape' && e.key !== 'Esc')) return;
        if (modalState) { e.preventDefault(); finishModal(false); return; }
        if (termLayerEl && !termLayerEl.classList.contains('hidden')) { e.preventDefault(); popTerm(); return; }
        if (lookupConfirmEl && !lookupConfirmEl.classList.contains('hidden')) { e.preventDefault(); hideLookupConfirm(); st.pendingSel = null; return; }
        if (popoverEl && !popoverEl.classList.contains('hidden')) { e.preventDefault(); hidePop(); return; }
      };
      function repositionTermIfOpen() {
        if (!termLayerEl || termLayerEl.classList.contains('hidden')) return;
        if (st.openGlossary != null) {
          const a = findGlossaryAnchor(st.openGlossary);
          if (a) positionTermLayer(rectOf(a));
          return;
        }
        if (st.termStack.length) {
          const a = findAnchor(st.termStack[st.termStack.length - 1]);
          if (a) positionTermLayer(rectOf(a));
        }
      }
      const onResize = () => {
        repositionTermIfOpen();
        hidePop();
        hideLookupConfirm();
        st.pendingSel = null;
      };
      const onScroll = () => {
        repositionTermIfOpen();
        if (popoverEl && !popoverEl.classList.contains('hidden')) hidePop();
        if (lookupConfirmEl && !lookupConfirmEl.classList.contains('hidden')) { hideLookupConfirm(); st.pendingSel = null; }
      };

      function updateLookupButton() {
        const lb = q('btn-lookup');
        if (!lb) return;
        lb.classList.toggle('is-active', !!st.lookupMode);
        lb.setAttribute('aria-pressed', st.lookupMode ? 'true' : 'false');
        lb.title = st.lookupMode ? '查词模式已开启：划词后直接进入解释确认' : '查词模式已关闭：划词弹出快捷菜单';
      }

      // ---------- 挂载监听 / 初始加载 / SSE ----------
      const popBtnEls = [q('pop-quick'), q('pop-circle'), q('pop-branch'), q('pop-explain')].filter(Boolean);
      popBtnEls.forEach((el) => el.addEventListener('mousedown', popStop));
      if (lookupConfirmEl) lookupConfirmEl.addEventListener('mousedown', popStop);
      container.addEventListener('click', onClick);
      container.addEventListener('change', onChange);
      container.addEventListener('input', onInput);
      readerContentEl.addEventListener('mouseup', onMouseUp);
      termLayerEl.addEventListener('mouseup', onMouseUp);
      document.addEventListener('mousedown', onDocDown);
      document.addEventListener('keydown', onDocKeyDown);
      window.addEventListener('resize', onResize);
      scrollEl.addEventListener('scroll', onScroll, { passive: true });

      fillDrafts();
      if (st.drafts['tree-search']) st.treeQuery = st.drafts['tree-search'];
      updateLookupButton();
      renderHeader();
      loadState();

      let es = null;
      if (typeof EventSource === 'function') {
        try {
          es = new EventSource(API + '/events');
          es.onmessage = (ev) => {
            try {
              const msg = JSON.parse(ev.data || '{}');
              if (msg.hello) return;
              if (msg.lessonId) sseLesson = msg.lessonId;
              if (sseTimer) clearTimeout(sseTimer);
              sseTimer = setTimeout(() => {
                sseTimer = null;
                if (disposed) return;
                const lid = sseLesson || (st.currentLesson && st.currentLesson.lessonId) || undefined;
                sseLesson = null;
                loadState(lid);
              }, 120);
            } catch { /* ignore bad event */ }
          };
        } catch { es = null; }
      }

      return () => {
        disposed = true;
        if (es) { try { es.close(); } catch { /* ignore */ } }
        if (sseTimer) { clearTimeout(sseTimer); sseTimer = null; }
        if (st.toastTimer) clearTimeout(st.toastTimer);
        Object.keys(expandTimers).forEach((k) => clearTimeout(expandTimers[k]));
        if (undoState && undoState.timer) clearTimeout(undoState.timer);
        undoState = null;
        if (modalState && typeof modalState.resolve === 'function') { try { modalState.resolve(false); } catch { /* ignore */ } }
        modalState = null;
        container.removeEventListener('click', onClick);
        container.removeEventListener('change', onChange);
        container.removeEventListener('input', onInput);
        readerContentEl.removeEventListener('mouseup', onMouseUp);
        termLayerEl.removeEventListener('mouseup', onMouseUp);
        popBtnEls.forEach((el) => el.removeEventListener('mousedown', popStop));
        if (lookupConfirmEl) lookupConfirmEl.removeEventListener('mousedown', popStop);
        document.removeEventListener('mousedown', onDocDown);
        document.removeEventListener('keydown', onDocKeyDown);
        window.removeEventListener('resize', onResize);
        scrollEl.removeEventListener('scroll', onScroll);
      };
    }

    function ReaderPane(props) {
      const ref = React.useRef(null);
      const sidRef = React.useRef(props?.sessionId);
      sidRef.current = props?.sessionId;
      React.useEffect(() => {
        if (!ref.current) return undefined;
        return mountReader(ref.current, () => sidRef.current);
      }, []);
      return h('div', { ref, className: 'cl-dsh-root' });
    }

    function ReaderTitle() {
      return h('span', null, '🗺️ 定制化学习');
    }

    function apply(ctx) {
      const styleEl = document.createElement('style');
      styleEl.setAttribute('data-plugin', 'dsh-custom-learning');
      styleEl.setAttribute('data-plugin-css', STYLE_ID);
      styleEl.textContent = CSS;
      document.head.appendChild(styleEl);
      ctx.effect(() => () => { if (styleEl.parentNode) styleEl.parentNode.removeChild(styleEl); });

      ctx.effect(() =>
        ctx.sidebarRightTabs.register({
          id: ID,
          kind: ID,
          patterns: [],
          title: () => '定制化学习',
          guide: [{
            order: 25,
            title: () => '定制化学习',
            description: () => '先当 30 秒客户看懂，再逐块精读、划词秒懂/开分支、费曼复述双图检验与知识地图',
          }],
        })
      );

      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID }, ReaderPane)));
      ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: ID }, ReaderTitle)));
    }

    exports.name = 'dsh-custom-learning';
    exports.inject = ['slots', 'sidebarRightTabs'];
    exports.apply = apply;
    return module.exports;
  },
});
