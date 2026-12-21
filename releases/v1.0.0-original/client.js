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
`;

    function esc(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    async function jget(p) {
      const res = await fetch(API + p, { credentials: 'same-origin' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }

    async function jpost(p, body) {
      const res = await fetch(API + p, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    }

    function genId(prefix) {
      return (prefix || 'hl') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    }

    function mountReader(container, getSessionId) {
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
        '        <div class="reader-tip">💡 拖选任意文字：<strong>⚡ 一句话秒懂</strong>（原地批注）· <strong>🟡 圈入清单</strong> · <strong>🌿 开分支深挖</strong>。</div>' +
        '        <div data-cl="circled-banner" class="circled-banner hidden"></div>' +
        '        <div data-cl="lesson-body"></div>' +
        '      </div>' +
        '    </section>' +
        '    <section data-cl="tab-tree" class="hidden">' +
        '      <div class="card"><div class="card-header"><h3>🌳 学习树地图</h3><span class="pill-subtle">主干 → 分支一目了然</span></div><p class="muted-text small-gap">点任意节点即可跳回对应主课或分支。</p></div>' +
        '      <div data-cl="tree-container" class="tree-container"></div>' +
        '    </section>' +
        '    <section data-cl="tab-profile" class="hidden">' +
        '      <div class="card card-hero">' +
        '        <div class="card-header"><h3>✨ 多途径建档 / 补充我的知识</h3><span class="section-badge">先总结 · 再审核</span></div>' +
        '        <p class="muted-text small-gap">自由输入你会什么、粘贴 B 站视频链接或本地课件/项目路径。AI 会先总结草稿给你审核后再写入。</p>' +
        '        <textarea data-cl="multi-source" class="textarea" rows="3" placeholder="例如：会一点 C++，知道函数和指针；刚看完某个 B 站视频或课件…"></textarea>' +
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
        '      <div class="card"><div class="card-header"><h3>我的技能与知识领域</h3><span data-cl="skills-count" class="pill-subtle">0</span></div><div data-cl="skills-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-skill-domain" class="input" placeholder="领域（如：C++）"/><input data-cl="new-skill-level" class="input" placeholder="程度（如：入门）"/><input data-cl="new-skill-notes" class="input span-2" placeholder="懂什么 / 具体说明"/><button data-cl="btn-add-skill" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加技能</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>我做过的项目与实现方式</h3><span data-cl="projects-count" class="pill-subtle">0</span></div><div data-cl="projects-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-proj-name" class="input span-2" placeholder="项目名称"/><input data-cl="new-proj-detail" class="input span-2" placeholder="怎么实现的"/><button data-cl="btn-add-project" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加项目</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>我学过的资料来源</h3><span data-cl="sources-count" class="pill-subtle">0</span></div><div data-cl="sources-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-src-type" class="input" placeholder="类型（如：B站视频）"/><input data-cl="new-src-title" class="input" placeholder="标题或链接"/><input data-cl="new-src-takeaways" class="input span-2" placeholder="提炼知识点（可选）"/><button data-cl="btn-add-source" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加资料</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>已掌握概念库</h3><span data-cl="mastered-count" class="pill-subtle">0</span></div><div data-cl="mastered-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-m-domain" class="input" placeholder="领域"/><input data-cl="new-m-concept" class="input" placeholder="概念名"/><input data-cl="new-m-intuition" class="input span-2" placeholder="一句话直觉"/><button data-cl="btn-add-mastered" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加已掌握</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>待补课 / 薄弱点</h3></div><div data-cl="weakness-list" class="tag-list"></div><div class="inline-add-row"><input data-cl="new-weakness" class="input" placeholder="输入觉得抽象的概念…"/><button data-cl="btn-add-weakness" class="btn btn-secondary btn-sm" type="button">添加</button></div></div>' +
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
        '</div>' +
        '<div data-cl="toast" class="toast hidden"></div>';

      const q = (key) => container.querySelector('[data-cl="' + key + '"]');
      const scrollEl = container.querySelector('.cl-dsh-scroll');

      const st = {
        activeTab: 'reader',
        currentLesson: null,
        lessonsIndex: [],
        profile: null,
        profilePath: '',
        trayOpen: false,
        pendingSel: null,
        toastTimer: null,
        globalStepMode: 'step',
        activeStage: {},
        boardProgress: {},
        boardExpanded: {},
        openRestateForms: {},
      };

      const toast = (msg, ms) => {
        const el = q('toast');
        if (!el) return;
        el.textContent = msg;
        el.classList.remove('hidden');
        if (st.toastTimer) clearTimeout(st.toastTimer);
        st.toastTimer = setTimeout(() => el.classList.add('hidden'), ms || 2800);
      };

      const getHighlights = () => (Array.isArray(st.currentLesson?.highlights) ? st.currentLesson.highlights : []);
      const getQuickNotes = () => (Array.isArray(st.currentLesson?.quickNotes) ? st.currentLesson.quickNotes : []);
      const getRestateMap = () => (st.currentLesson?.restateFeedbacks && typeof st.currentLesson.restateFeedbacks === 'object' ? st.currentLesson.restateFeedbacks : {});

      const isHlSelected = (secId, quote) => {
        const clean = String(quote || '').trim().replace(/\s+/g, ' ').slice(0, 260);
        return getHighlights().some((h) => h.sectionId === secId && h.quote === clean);
      };
      const isMastered = (concept) => (st.profile?.mastered || []).some((m) => m.concept === String(concept || '').trim());
      const summarizeIntuition = (raw) => {
        const flat = String(raw || '').replace(/\s+/g, ' ').trim();
        if (!flat) return '已理解本块核心内容';
        const first = flat.split(/[。！？；]/)[0].trim() || flat;
        return first.length > 60 ? first.slice(0, 60) + '…' : first;
      };

      function renderMarked(rawText, sectionId) {
        const text = String(rawText == null ? '' : rawText);
        if (!text) return '';
        const cands = [];
        for (const x of getHighlights()) {
          if (x.sectionId === sectionId && x.quote && x.quote.trim().length >= 2) {
            cands.push({ kind: 'hl', quote: x.quote.trim(), id: x.id, tip: x.note ? '备注：' + x.note : '已圈入不懂清单' });
          }
        }
        for (const x of getQuickNotes()) {
          if (x.sectionId === sectionId && x.quote && x.quote.trim().length >= 2) {
            cands.push({ kind: 'qn', quote: x.quote.trim(), id: x.id, tip: '秒懂批注：' + x.answer });
          }
        }
        if (!cands.length) return esc(text);
        cands.sort((a, b) => b.quote.length - a.quote.length);
        const ranges = [];
        for (const c of cands) {
          let idx = text.indexOf(c.quote);
          while (idx !== -1) {
            const end = idx + c.quote.length;
            if (!ranges.some((r) => !(end <= r.start || idx >= r.end))) {
              ranges.push({ start: idx, end, kind: c.kind, id: c.id, tip: c.tip });
              break;
            }
            idx = text.indexOf(c.quote, idx + 1);
          }
        }
        if (!ranges.length) return esc(text);
        ranges.sort((a, b) => a.start - b.start);
        let out = '', cur = 0;
        for (const r of ranges) {
          out += esc(text.slice(cur, r.start));
          if (r.kind === 'hl') out += '<mark class="hl-mark" data-hl-id="' + esc(r.id) + '" title="' + esc(r.tip) + '">' + esc(text.slice(r.start, r.end)) + '</mark>';
          else out += '<span class="qn-mark" title="' + esc(r.tip) + '">' + esc(text.slice(r.start, r.end)) + '</span>';
          cur = r.end;
        }
        return out + esc(text.slice(cur));
      }

      async function saveHighlightsRemote() {
        if (!st.currentLesson) return;
        try {
          const res = await jpost('/highlights', { lessonId: st.currentLesson.lessonId, highlights: getHighlights() });
          if (Array.isArray(res.lessonsIndex)) {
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
          renderLessonBody();
          renderTray();
          toast('已取消圈选 ↩️');
          saveHighlightsRemote();
          return;
        }
        addHighlight(sectionId, sectionTitle, clean);
      }

      async function sendToChat(text, okMsg) {
        try {
          const res = await jpost('/send-message', { sessionId: getSessionId(), text });
          if (res.ok) {
            toast(okMsg || '已发给 DeepSeek，正在处理… ✨');
          } else {
            try { await navigator.clipboard.writeText(text); toast('已复制到剪贴板，粘贴到左侧对话回车即可 📋', 3800); }
            catch { toast(res.error || '请手动复制发到左侧对话', 3800); }
          }
        } catch (e) {
          try { await navigator.clipboard.writeText(text); toast('已复制到剪贴板，粘贴到左侧对话回车即可 📋', 3800); }
          catch { toast('发送失败：' + e.message); }
        }
      }

      function hydrate(data) {
        if (!data || typeof data !== 'object') return;
        if ('currentLesson' in data) st.currentLesson = data.currentLesson || null;
        if (Array.isArray(data.lessonsIndex)) st.lessonsIndex = data.lessonsIndex;
        if (data.profile) {
          st.profile = data.profile;
          if (!Object.keys(st.boardExpanded).length) {
            st.globalStepMode = data.profile.defaultStepMode === 'expand' ? 'expand' : 'step';
          }
        }
        if (data.profilePath) st.profilePath = data.profilePath;
        renderAll();
      }

      async function loadState(lessonId) {
        try {
          const qs = lessonId ? '?lessonId=' + encodeURIComponent(lessonId) : '';
          const data = await jget('/state' + qs);
          hydrate(data);
        } catch (e) {
          toast('读取状态失败：' + e.message);
        }
      }

      function getStepsOf(obj) {
        if (Array.isArray(obj?.visualSteps) && obj.visualSteps.length) return obj.visualSteps;
        if (Array.isArray(obj?.flowSteps) && obj.flowSteps.length) {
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
          out += '<div class="restate-box"><label>🗣️ 用你自己的话把「' + esc(sectionTitle) + '」讲一遍</label><textarea class="textarea" rows="3" data-rs-input="' + esc(sectionId) + '" placeholder="想到哪讲到哪，不用背术语…"></textarea><div class="form-actions" style="margin-top:6px;"><button type="button" class="btn btn-accent btn-sm" data-rs-submit="' + esc(sectionId) + '" data-rs-title="' + esc(sectionTitle) + '">提交给 AI 挑错与双图对比 ✨</button><button type="button" class="btn btn-ghost btn-sm" data-rs-cancel="' + esc(sectionId) + '">取消</button></div></div>';
        }
        if (attempts.length) {
          const f = attempts[attempts.length - 1];
          const vLabel = f.verdict === 'mastered' ? '✅ 已真懂' : f.verdict === 'partial' ? '🟡 基本抓住了，补齐一块' : '🟠 建议再梳理';
          const uChain = (f.userModelNodes || []).map((n, i) => (i > 0 ? '<span class="flow-arrow">→</span>' : '') + '<span class="m-node ' + esc(n.status || 'correct') + '">' + esc(n.label) + '</span>').join('');
          const cChain = (f.completeModelNodes || []).map((n, i) => (i > 0 ? '<span class="flow-arrow">→</span>' : '') + '<span class="m-node ' + (n.status === 'missing' ? 'missing' : 'correct') + '">' + esc(n.label) + (n.status === 'missing' ? '<span class="m-tag">缺</span>' : '') + '</span>').join('');
          const mBtn = f.suggestedConcept ? '<button type="button" class="btn btn-primary btn-sm" style="margin-top:8px;" data-add-m-json="' + esc(JSON.stringify(f.suggestedConcept)) + '">✅ 收入已掌握概念库（' + esc(f.suggestedConcept.concept) + '）</button>' : '';
          out += '<div class="restate-feedback"><div class="rf-header"><strong>🗣️ 复述诊断与双图对比</strong><span class="rf-verdict ' + esc(f.verdict) + '">' + vLabel + '</span></div><div class="rf-lists">' + (f.whatIsRight?.length ? '<div><strong>说对了：</strong><ul>' + f.whatIsRight.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') + (f.whatIsMissing?.length ? '<div><strong>漏了 / 偏差：</strong><ul>' + f.whatIsMissing.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') + '</div><div class="dual-model"><div class="model-row"><div class="model-label">你的认知模型</div><div class="model-chain">' + uChain + '</div></div><div class="model-row"><div class="model-label">完整真实模型（虚线橙框 = 缺了这一环）</div><div class="model-chain">' + cChain + '</div></div></div>' + mBtn + '</div>';
        }
        return out;
      }

      function buildCards(lesson) {
        const cards = [];
        if (lesson.pitch) {
          const pt = lesson.pitch;
          const tiles = (pt.highlights || []).map((x) => '<div class="pitch-tile"><span class="pitch-tile-icon">' + esc(x.icon || '✨') + '</span><div><div class="pitch-tile-title">' + esc(x.title) + '</div><div class="pitch-tile-desc">' + esc(x.desc) + '</div></div></div>').join('');
          cards.push({ id: 'pitch', label: '先看能干嘛', html: '<article class="card card-pitch" data-section-id="pitch" data-section-title="先看能干嘛"><span class="pitch-badge">先当 30 秒客户 · 零术语看懂</span>' + (pt.painPoint ? '<p class="pitch-pain"><strong>以前有多烦：</strong>' + esc(pt.painPoint) + '</p>' : '') + (pt.whatItDoes ? '<p class="pitch-main">' + esc(pt.whatItDoes) + '</p>' : '') + (tiles ? '<div class="pitch-grid">' + tiles + '</div>' : '') + (st.globalStepMode === 'step' ? '<button type="button" class="btn btn-accent pitch-cta" data-stage-act="next">' + esc(pt.ctaLabel || '挺有意思，带我看看怎么运作的 →') + '</button>' : '') + '</article>' });
        }
        if (lesson.overview) {
          const ov = lesson.overview;
          const oc = lesson.title ? lesson.title + '（主线）' : '主线概览';
          const om = isMastered(oc);
          cards.push({ id: 'overview', label: '主线图解', html: '<article class="card card-overview" data-section-id="overview" data-section-title="主线图解"><div class="card-header"><div class="card-title-group"><span class="section-badge">进入学习 · 主线概览</span><h3>它大致怎么跑起来的</h3></div><div class="card-actions"><button type="button" class="btn-mastered ' + (om ? 'is-mastered' : '') + '" data-tm-domain="' + esc(lesson.projectType || '通用') + '" data-tm-concept="' + esc(oc) + '" data-tm-intuition="' + esc(summarizeIntuition(ov.oneLiner)) + '">' + (om ? '✅ 已掌握' : '✅ 真的懂了') + '</button><button type="button" class="btn-restate" data-rs-open="overview">🗣️ 我来讲一遍</button></div></div>' + (ov.oneLiner ? '<p class="one-liner">' + renderMarked(ov.oneLiner, 'overview') + '</p>' : '') + renderVisualBoard('overview', '主线流程', getStepsOf(ov)) + (ov.storySteps?.length ? '<ol class="kp-list">' + ov.storySteps.map((s) => '<li>' + renderMarked(s, 'overview-story') + '</li>').join('') + '</ol>' : '') + (ov.firstPrinciples?.length ? '<div class="file-links">' + ov.firstPrinciples.map((p) => '<span class="section-badge">⚡ ' + esc(p) + '</span>').join('') + '</div>' : '') + renderQuickNotes('overview') + renderRestate('overview', '主线图解') + '</article>' });
        }
        (lesson.sections || []).forEach((sec, idx) => {
          const sid = sec.id || 'sec-' + (idx + 1);
          const stitle = sec.title || '模块 ' + (idx + 1);
          const sq = '模块「' + stitle + '」没太听懂，请用更直白的方式拆开讲';
          const scircled = isHlSelected(sid, sq);
          const sm = isMastered(stitle);
          const files = (sec.fileLinks || []).map((f) => '<span class="file-link-tag">📄 ' + esc(f.label) + '</span>').join('');
          cards.push({ id: sid, label: stitle.slice(0, 7), html: '<article class="card" data-section-id="' + esc(sid) + '" data-section-title="' + esc(stitle) + '"><div class="card-header"><div class="card-title-group">' + (sec.badge ? '<span class="section-badge">' + esc(sec.badge) + '</span>' : '') + '<h3>' + esc(stitle) + '</h3></div><div class="card-actions"><button type="button" class="btn-mastered ' + (sm ? 'is-mastered' : '') + '" data-tm-domain="' + esc(lesson.projectType || sec.badge || '通用') + '" data-tm-concept="' + esc(stitle) + '" data-tm-intuition="' + esc(summarizeIntuition(sec.content)) + '">' + (sm ? '✅ 已掌握' : '✅ 真的懂了') + '</button><button type="button" class="btn-restate" data-rs-open="' + esc(sid) + '">🗣️ 复述</button><button type="button" class="btn-confused ' + (scircled ? 'is-circled' : '') + '" data-q-sec="' + esc(sid) + '" data-q-title="' + esc(stitle) + '" data-q-quote="' + esc(sq) + '">' + (scircled ? '✓ 已标不懂' : '❓ 不懂') + '</button></div></div>' + renderVisualBoard(sid, stitle, getStepsOf(sec)) + '<div class="section-body">' + renderMarked(sec.content, sid) + '</div>' + (sec.analogy ? '<div class="analogy-box"><strong>小例子：</strong>' + renderMarked(sec.analogy, sid) + '</div>' : '') + (sec.keyPoints?.length ? '<ul class="kp-list">' + sec.keyPoints.map((k) => '<li>' + renderMarked(k, sid) + '</li>').join('') + '</ul>' : '') + (files ? '<div class="file-links">' + files + '</div>' : '') + renderQuickNotes(sid) + renderRestate(sid, stitle) + '</article>' });
        });
        if (lesson.principlesTable?.length) {
          cards.push({ id: 'principles', label: '底层规律', html: '<article class="card" data-section-id="principles-table" data-section-title="底层规律速查"><div class="card-header"><h3>⚡ 底层规律速查</h3></div><table class="data-table"><thead><tr><th>底层规律</th><th>在这里哪儿用到了</th></tr></thead><tbody>' + lesson.principlesTable.map((r) => '<tr><td><strong>' + renderMarked(r.principle, 'principles-table') + '</strong></td><td>' + renderMarked(r.application, 'principles-table') + '</td></tr>').join('') + '</tbody></table></article>' });
        }
        if (lesson.decisions?.length) {
          cards.push({ id: 'decisions', label: '为何这么做', html: '<article class="card" data-section-id="decisions" data-section-title="为什么这么设计"><div class="card-header"><h3>🧭 为什么这么设计</h3></div>' + lesson.decisions.map((d, i) => {
            const dsid = 'decision-' + i;
            const dq = '为什么在「' + d.title + '」上选了「' + d.chosen + '」而不是「' + d.alternative + '」？';
            const dc = isHlSelected(dsid, dq);
            return '<div class="decision-item" data-section-id="' + dsid + '" data-section-title="决策：' + esc(d.title) + '"><div class="decision-head"><span class="decision-title">' + esc(d.title) + '</span><button type="button" class="btn-confused ' + (dc ? 'is-circled' : '') + '" data-q-sec="' + dsid + '" data-q-title="决策：' + esc(d.title) + '" data-q-quote="' + esc(dq) + '">' + (dc ? '✓ 已圈选' : '❓ 没想通') + '</button></div><div class="decision-meta"><strong>选了什么：</strong>' + renderMarked(d.chosen, dsid) + '</div><div class="decision-meta"><strong>备选方案：</strong>' + renderMarked(d.alternative, dsid) + '</div><div class="decision-meta"><strong>原因：</strong>' + renderMarked(d.tradeOff, dsid) + '</div></div>';
          }).join('') + '</article>' });
        }
        if (lesson.glossary?.length) {
          cards.push({ id: 'glossary', label: '名词小抄', html: '<article class="card" data-section-id="glossary" data-section-title="名词小抄"><div class="card-header"><h3>🧰 名词小抄</h3></div><div class="glossary-grid">' + lesson.glossary.map((g, i) => {
            const gsid = 'glossary-' + i;
            const gq = '术语「' + g.term + '」还是有点抽象，能不能再直白讲一次';
            const gc = isHlSelected(gsid, gq);
            return '<div class="glossary-item" data-section-id="' + gsid + '" data-section-title="术语：' + esc(g.term) + '"><div class="glossary-head"><span class="glossary-term">' + esc(g.term) + '</span><button type="button" class="btn-confused ' + (gc ? 'is-circled' : '') + '" data-q-sec="' + gsid + '" data-q-title="术语：' + esc(g.term) + '" data-q-quote="' + esc(gq) + '">' + (gc ? '✓ 已圈选' : '❓ 没懂') + '</button></div><div class="glossary-line"><strong>直白意思：</strong>' + renderMarked(g.intuition, gsid) + '</div><div class="glossary-line"><strong>为何需要：</strong>' + renderMarked(g.whyNeeded, gsid) + '</div><div class="glossary-line"><strong>在哪儿用了：</strong>' + renderMarked(g.whereUsed, gsid) + '</div></div>';
          }).join('') + '</div></article>' });
        }
        return cards;
      }

      function renderHeader() {
        const lesson = st.currentLesson;
        const bc = q('breadcrumb-bar'), stepBtn = q('btn-step-mode'), depthBox = q('depth-switcher'), typeBadge = q('type-badge');
        if (!lesson) {
          q('lesson-title').textContent = '准备开始拆解';
          bc.classList.add('hidden'); stepBtn.classList.add('hidden'); depthBox.classList.add('hidden'); typeBadge.classList.add('hidden');
          return;
        }
        q('lesson-title').textContent = lesson.title || '定制化学习课程';
        const byId = Object.fromEntries(st.lessonsIndex.map((x) => [x.lessonId, x]));
        const trail = []; const seen = new Set(); let cur = lesson;
        while (cur && !seen.has(cur.lessonId)) { seen.add(cur.lessonId); trail.unshift(cur); cur = cur.parentLessonId ? byId[cur.parentLessonId] : null; }
        if (trail.length > 1) {
          bc.innerHTML = trail.map((t, i) => i < trail.length - 1 ? '<button type="button" class="crumb-btn" data-open-lesson="' + esc(t.lessonId) + '">' + esc(t.title) + '</button><span class="crumb-sep">›</span>' : '<span class="crumb-current">当前：' + esc(t.title) + '</span>').join('');
          bc.classList.remove('hidden');
        } else bc.classList.add('hidden');
        if (lesson.projectType) { typeBadge.textContent = lesson.projectType; typeBadge.classList.remove('hidden'); } else typeBadge.classList.add('hidden');
        stepBtn.classList.remove('hidden');
        stepBtn.classList.toggle('active', st.globalStepMode === 'step');
        stepBtn.textContent = st.globalStepMode === 'step' ? '👣 逐块精读' : '📖 全部展开';
        depthBox.classList.remove('hidden');
        depthBox.querySelectorAll('.depth-pill').forEach((b) => b.classList.toggle('active', b.dataset.depth === (lesson.depth || 'L2')));
      }

      function renderLessonBody() {
        const lesson = st.currentLesson;
        if (!lesson) return;
        const banner = q('circled-banner');
        if (lesson.branchAnchorQuote) { banner.innerHTML = '🌿 <strong>分支来源：</strong>从「' + esc(lesson.branchAnchorQuote) + '」展开深挖'; banner.classList.remove('hidden'); }
        else if (lesson.circledPromptSummary) { banner.innerHTML = '🎯 <strong>本次聚焦：</strong>' + esc(lesson.circledPromptSummary); banner.classList.remove('hidden'); }
        else banner.classList.add('hidden');

        const cards = buildCards(lesson);
        if (!cards.length) { q('lesson-body').innerHTML = ''; return; }
        if (st.globalStepMode === 'expand') { q('lesson-body').innerHTML = cards.map((c) => c.html).join(''); return; }

        const total = cards.length;
        let idx = Number(st.activeStage[lesson.lessonId] || 0);
        if (idx < 0) idx = 0; if (idx >= total) idx = total - 1;
        st.activeStage[lesson.lessonId] = idx;
        const strip = '<div class="stage-strip">' + cards.map((c, i) => '<button type="button" class="stage-pill ' + (i === idx ? 'active' : i < idx ? 'done' : '') + '" data-stage-jump="' + i + '">' + (i < idx ? '✓ ' : (i + 1) + '. ') + esc(c.label) + '</button>').join('') + '</div>';
        const footer = cards[idx].id === 'pitch'
          ? '<div class="stage-footer"><span class="stage-indicator">第 1 / ' + total + ' 块 · 客户视角</span><button type="button" class="btn btn-ghost btn-sm" data-stage-act="expand-all">全部展开浏览</button></div>'
          : '<div class="stage-footer"><button type="button" class="btn btn-secondary btn-sm" data-stage-act="prev"' + (idx <= 0 ? ' disabled' : '') + '>◀ 上一块</button><span class="stage-indicator">第 ' + (idx + 1) + ' / ' + total + ' 块</span>' + (idx < total - 1 ? '<button type="button" class="btn btn-primary btn-sm" data-stage-act="next">看懂了，下一块 ▶</button>' : '<button type="button" class="btn btn-accent btn-sm" data-stage-act="export-finish">🎉 看完了 · 导出笔记</button>') + '</div>';
        q('lesson-body').innerHTML = strip + cards[idx].html + footer;
      }

      function renderTree() {
        const list = st.lessonsIndex || [];
        q('tree-count').textContent = String(list.length);
        const box = q('tree-container');
        if (!list.length) { box.innerHTML = '<div class="empty-state"><div class="empty-icon">🌱</div><h2>学习树还没有发芽</h2><p class="empty-desc">打开主课后，每次「开分支深挖」都会长在这里。</p></div>'; return; }
        const byId = Object.fromEntries(list.map((i) => [i.lessonId, i]));
        const kids = {}; const roots = [];
        for (const it of list) {
          if (it.parentLessonId && byId[it.parentLessonId]) { (kids[it.parentLessonId] = kids[it.parentLessonId] || []).push(it); }
          else roots.push(it);
        }
        const draw = (it, d) => {
          const active = st.currentLesson?.lessonId === it.lessonId;
          const meta = [it.depth || 'L2', it.highlightCount ? '圈选 ' + it.highlightCount : '', it.quickNoteCount ? '批注 ' + it.quickNoteCount : '', it.restateCount ? '复述 ' + it.restateCount : ''].filter(Boolean).join(' · ');
          return '<div class="tree-branch-group"><div class="tree-node-card ' + (active ? 'active' : '') + '"><div style="min-width:0;flex:1;">' + (it.branchAnchorQuote ? '<div class="tree-anchor">从「' + esc(it.branchAnchorQuote.slice(0, 34)) + '」分叉</div>' : '') + '<div class="tree-title">' + (d === 0 ? '🌳 ' : '🌿 ') + esc(it.title) + '</div><div class="tree-meta">' + esc(meta) + '</div></div><div class="tree-actions"><button type="button" class="btn btn-secondary btn-sm" data-open-lesson="' + esc(it.lessonId) + '">' + (active ? '当前' : '打开') + '</button><button type="button" class="btn-danger-ghost" data-del-lesson="' + esc(it.lessonId) + '">删</button></div></div>' + ((kids[it.lessonId] || []).length ? '<div class="tree-children">' + kids[it.lessonId].map((k) => draw(k, d + 1)).join('') + '</div>' : '') + '</div>';
        };
        box.innerHTML = roots.map((r) => draw(r, 0)).join('');
      }

      function renderProfile() {
        const p = st.profile; if (!p) return;
        q('pf-depth').value = p.defaultDepth || 'L2 原理通俗版';
        q('pf-step-mode').value = p.defaultStepMode === 'expand' ? 'expand' : 'step';
        q('profile-updated').textContent = p.updatedAt ? '更新：' + p.updatedAt : '';
        q('profile-path').textContent = st.profilePath ? '档案：' + st.profilePath : '';

        const skills = p.skills || []; q('skills-count').textContent = String(skills.length);
        q('skills-list').innerHTML = skills.length ? skills.map((s) => '<div class="item-row"><div><strong>' + esc(s.domain) + '</strong> <span class="pill-subtle">' + esc(s.level) + '</span>' + (s.notes ? '<div class="muted-text">' + esc(s.notes) + '</div>' : '') + '</div><button type="button" class="btn-danger-ghost" data-rm-skill="' + esc(s.domain) + '">×</button></div>').join('') : '<div class="muted-text small-gap">还没有记录技能。</div>';

        const projs = p.projects || []; q('projects-count').textContent = String(projs.length);
        q('projects-list').innerHTML = projs.length ? projs.map((pr) => '<div class="item-row"><div><strong>' + esc(pr.name) + '</strong>' + (pr.detail ? '<div class="muted-text">' + esc(pr.detail) + '</div>' : '') + '</div><button type="button" class="btn-danger-ghost" data-rm-project="' + esc(pr.name) + '">×</button></div>').join('') : '<div class="muted-text small-gap">暂无项目经历。</div>';

        const srcs = p.sources || []; q('sources-count').textContent = String(srcs.length);
        q('sources-list').innerHTML = srcs.length ? srcs.map((s) => '<div class="item-row"><div><span class="pill-subtle">' + esc(s.type) + '</span> <strong>' + esc(s.title) + '</strong>' + (s.takeaways ? '<div class="muted-text">' + esc(s.takeaways) + '</div>' : '') + '</div><button type="button" class="btn-danger-ghost" data-rm-source="' + esc(s.title) + '">×</button></div>').join('') : '<div class="muted-text small-gap">暂无资料记录。</div>';

        const mast = p.mastered || []; q('mastered-count').textContent = String(mast.length);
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
          ? list.map((x) => '<div class="hl-item" data-hl-card="' + esc(x.id) + '"><div class="hl-item-top"><span class="hl-sec-tag">' + esc(x.sectionTitle) + '</span><button type="button" class="hl-remove" data-rm-hl="' + esc(x.id) + '">×</button></div><div class="hl-quote">「' + esc(x.quote) + '」</div><input class="hl-note-input" data-note-hl="' + esc(x.id) + '" value="' + esc(x.note || '') + '" placeholder="补充疑惑备注（回车保存）"/></div>').join('')
          : '<div class="muted-text" style="padding:6px 2px;">还没有圈选内容。划词或点「❓ 不懂」即可加进来。</div>';
      }

      function renderAll() {
        renderHeader();
        const has = !!st.currentLesson;
        q('reader-empty').classList.toggle('hidden', has);
        q('reader-content').classList.toggle('hidden', !has);
        if (has) renderLessonBody();
        renderTree();
        renderProfile();
        renderTray();
      }

      function switchTab(name) {
        st.activeTab = name;
        q('popover').classList.add('hidden');
        container.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === name));
        q('tab-reader').classList.toggle('hidden', name !== 'reader');
        q('tab-tree').classList.toggle('hidden', name !== 'tree');
        q('tab-profile').classList.toggle('hidden', name !== 'profile');
      }

      function hidePop() { st.pendingSel = null; q('popover').classList.add('hidden'); }

      function onMouseUp() {
        if (st.activeTab !== 'reader' || !st.currentLesson) return;
        setTimeout(() => {
          const sel = window.getSelection();
          if (!sel || sel.isCollapsed || !sel.rangeCount) return hidePop();
          const text = sel.toString().trim().replace(/\s+/g, ' ');
          if (text.length < 2) return hidePop();
          const range = sel.getRangeAt(0);
          const node = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
          if (!node || !q('reader-content').contains(node)) return hidePop();
          const secEl = node.closest('[data-section-id]');
          if (!secEl) return hidePop();
          const rect = range.getBoundingClientRect();
          if (!rect.width && !rect.height) return hidePop();
          st.pendingSel = { sectionId: secEl.dataset.sectionId, sectionTitle: secEl.dataset.sectionTitle, quote: text.slice(0, 260) };
          const pop = q('popover');
          pop.classList.remove('hidden');
          const pr = pop.getBoundingClientRect();
          const top = rect.top - pr.height - 8 >= 8 ? rect.top - pr.height - 8 : Math.min(window.innerHeight - pr.height - 12, rect.bottom + 8);
          const left = Math.max(8, Math.min(window.innerWidth - pr.width - 8, rect.left + rect.width / 2 - pr.width / 2));
          pop.style.top = Math.round(top) + 'px';
          pop.style.left = Math.round(left) + 'px';
        }, 10);
      }

      async function updateProfileRemote(patch, okMsg) {
        try {
          const res = await jpost('/profile', patch);
          if (res.profile) {
            st.profile = res.profile;
            st.globalStepMode = res.profile.defaultStepMode === 'expand' ? 'expand' : 'step';
            renderAll();
            if (okMsg) toast(okMsg);
          }
        } catch (e) { toast('更新失败：' + e.message); }
      }

      const onClick = async (e) => {
        const tabBtn = e.target.closest('.tab-btn');
        if (tabBtn) return switchTab(tabBtn.dataset.tab);

        if (e.target.closest('[data-cl="btn-go-profile"]')) return switchTab('profile');
        if (e.target.closest('[data-cl="btn-start"]')) {
          return sendToChat('用定制化学习拆解当前项目，先用 30 秒客户视角说清能干嘛，再调用 custom_learning_render 逐块推到右侧阅读器。');
        }
        if (e.target.closest('[data-cl="btn-step-mode"]')) {
          st.globalStepMode = st.globalStepMode === 'step' ? 'expand' : 'step';
          st.boardExpanded = {};
          renderHeader(); renderLessonBody(); return;
        }
        const dp = e.target.closest('.depth-pill');
        if (dp && st.currentLesson && dp.dataset.depth !== st.currentLesson.depth) {
          return sendToChat('请把《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）切换为 ' + dp.dataset.depth + ' 深度重写，并调用 custom_learning_render 刷新右侧阅读器。');
        }

        const openBtn = e.target.closest('[data-open-lesson]');
        if (openBtn) { await loadState(openBtn.dataset.openLesson); switchTab('reader'); return; }
        const delBtn = e.target.closest('[data-del-lesson]');
        if (delBtn) { const r = await jpost('/delete-lesson', { lessonId: delBtn.dataset.delLesson }); hydrate(r); toast('已删除节点'); return; }

        const stageJump = e.target.closest('[data-stage-jump]');
        if (stageJump && st.currentLesson) { st.activeStage[st.currentLesson.lessonId] = Number(stageJump.dataset.stageJump || 0); renderLessonBody(); scrollEl.scrollTop = 0; return; }
        const stageAct = e.target.closest('[data-stage-act]');
        if (stageAct && st.currentLesson) {
          const act = stageAct.dataset.stageAct, lid = st.currentLesson.lessonId, cur = Number(st.activeStage[lid] || 0);
          if (act === 'prev') { st.activeStage[lid] = Math.max(0, cur - 1); renderLessonBody(); scrollEl.scrollTop = 0; }
          else if (act === 'next') { st.activeStage[lid] = cur + 1; renderLessonBody(); scrollEl.scrollTop = 0; }
          else if (act === 'expand-all') { st.globalStepMode = 'expand'; renderHeader(); renderLessonBody(); }
          else if (act === 'export-finish') { const r = await jpost('/export', { lessonId: lid }); toast('已导出：' + (r.filePath || ''), 4200); }
          return;
        }

        const vbAct = e.target.closest('[data-vb-act]');
        if (vbAct) {
          const a = vbAct.dataset.vbAct, k = vbAct.dataset.vbKey, t = Number(vbAct.dataset.vbTotal || 1);
          if (a === 'expand') st.boardExpanded[k] = true;
          else if (a === 'collapse') { st.boardExpanded[k] = false; st.boardProgress[k] = 1; }
          else if (a === 'next') { st.boardExpanded[k] = false; st.boardProgress[k] = Math.min(t, (st.boardProgress[k] || 1) + 1); }
          else if (a === 'prev') { st.boardExpanded[k] = false; st.boardProgress[k] = Math.max(1, (st.boardProgress[k] || 1) - 1); }
          renderLessonBody(); return;
        }

        const vbNode = e.target.closest('[data-vb-quote]');
        if (vbNode) return toggleHighlight(vbNode.dataset.vbSec, vbNode.dataset.vbTitle, vbNode.dataset.vbQuote);
        const qBtn = e.target.closest('[data-q-sec]');
        if (qBtn) return toggleHighlight(qBtn.dataset.qSec, qBtn.dataset.qTitle, qBtn.dataset.qQuote);

        const tmBtn = e.target.closest('[data-tm-concept]');
        if (tmBtn) {
          const c = tmBtn.dataset.tmConcept;
          const already = isMastered(c);
          return updateProfileRemote(
            already ? { removeMasteredConcept: c } : { addMastered: { domain: tmBtn.dataset.tmDomain || '通用', concept: c, intuition: tmBtn.dataset.tmIntuition || '已理解核心内容' } },
            already ? '已从「已掌握概念库」撤回 ↩️' : '已添加到「已掌握概念库」✅（再点可撤回）'
          );
        }

        const rsOpen = e.target.closest('[data-rs-open]');
        if (rsOpen) { st.openRestateForms[rsOpen.dataset.rsOpen] = !st.openRestateForms[rsOpen.dataset.rsOpen]; renderLessonBody(); return; }
        const rsCancel = e.target.closest('[data-rs-cancel]');
        if (rsCancel) { st.openRestateForms[rsCancel.dataset.rsCancel] = false; renderLessonBody(); return; }
        const rsSub = e.target.closest('[data-rs-submit]');
        if (rsSub && st.currentLesson) {
          const sid = rsSub.dataset.rsSubmit, stitle = rsSub.dataset.rsTitle;
          const inp = container.querySelector('[data-rs-input="' + sid + '"]');
          const txt = inp ? inp.value.trim() : '';
          if (txt.length < 3) return toast('请至少写一句话再提交复述哦');
          st.openRestateForms[sid] = false; renderLessonBody();
          return sendToChat('【费曼复述检验】我在学习《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + stitle + '」（sectionId: ' + sid + '）后，用自己的话复述了一遍：\n> ' + txt + '\n请帮我诊断说对了什么、漏了什么，并调用 custom_learning_restate 传入 userModelNodes 与 completeModelNodes 把双图对比渲染到这个模块卡片内。', '复述已提交，AI 正在对比你的认知模型… 🗣️');
        }
        const addMJson = e.target.closest('[data-add-m-json]');
        if (addMJson) {
          try { const sc = JSON.parse(addMJson.dataset.addMJson); return updateProfileRemote({ addMastered: sc }, '已收入已掌握概念库 ✅'); } catch {}
        }

        if (e.target.closest('[data-cl="pop-quick"]') && st.pendingSel && st.currentLesson) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          return sendToChat('【划词秒懂·轻追问】我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + s.sectionTitle + '」（sectionId: ' + s.sectionId + '）里划了这句话，请用 1~3 句直白人话直接解释（不要硬套类比），并调用 custom_learning_quick_note 把批注贴回原处：\n> 「' + s.quote + '」', '已发给 AI，马上贴秒懂批注 ⚡');
        }
        if (e.target.closest('[data-cl="pop-circle"]') && st.pendingSel) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          return addHighlight(s.sectionId, s.sectionTitle, s.quote);
        }
        if (e.target.closest('[data-cl="pop-branch"]') && st.pendingSel && st.currentLesson) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          addHighlight(s.sectionId, s.sectionTitle, s.quote, true);
          return sendToChat('【划词开分支·重追问】针对我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + s.sectionTitle + '」里划出的这句话，请不要重讲整个项目，直接开分支彻底拆透（配 visualSteps），调用 custom_learning_render 传入 parentLessonId: "' + st.currentLesson.lessonId + '"、branchAnchorQuote: "' + s.quote.slice(0, 60) + '"：\n> 「' + s.quote + '」', '正在为你长出分支精讲 🌿');
        }

        if (e.target.closest('[data-cl="btn-toggle-tray"]')) { st.trayOpen = !st.trayOpen; renderTray(); return; }
        const rmHl = e.target.closest('[data-rm-hl]');
        if (rmHl && st.currentLesson) { st.currentLesson.highlights = getHighlights().filter((x) => x.id !== rmHl.dataset.rmHl); renderLessonBody(); renderTray(); saveHighlightsRemote(); return; }
        if (e.target.closest('[data-cl="btn-export"]') && st.currentLesson) {
          const r = await jpost('/export', { lessonId: st.currentLesson.lessonId }); toast('已导出：' + (r.filePath || ''), 4200); return;
        }
        if (e.target.closest('[data-cl="btn-explain-all"]') && st.currentLesson) {
          const list = getHighlights(); if (!list.length) return;
          const lines = list.map((x, i) => (i + 1) + '. [' + x.sectionTitle + '] 「' + x.quote + '」' + (x.note ? '（备注：' + x.note + '）' : ''));
          return sendToChat('【划词开分支·重追问】针对我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）里圈出的 ' + list.length + ' 处不懂的地方，请逐一彻底拆透（直白优先、配 visualSteps），调用 custom_learning_render 传入 parentLessonId: "' + st.currentLesson.lessonId + '"、branchAnchorQuote: "' + list[0].quote.slice(0, 60) + '"：\n' + lines.join('\n'), '正在为圈选内容开分支精讲 🌿');
        }

        if (e.target.closest('[data-cl="btn-multi-source"]')) {
          const raw = q('multi-source').value.trim(); if (!raw) return toast('请先输入内容');
          return sendToChat('【多途径画像总结】请根据以下素材提炼一份「增量知识地图草稿」（分清技能/项目/资料来源/建议新增概念），先给我审核确认，确认后再调用 custom_learning_update_profile 写入：\n\n' + raw, '已发给 AI 总结草稿 🤖');
        }
        if (e.target.closest('[data-cl="btn-save-prefs"]')) return updateProfileRemote({ defaultDepth: q('pf-depth').value, defaultStepMode: q('pf-step-mode').value }, '表达偏好已保存 ✅');
        if (e.target.closest('[data-cl="btn-add-skill"]')) {
          const d = q('new-skill-domain').value.trim(); if (!d) return toast('请填写领域名');
          await updateProfileRemote({ addSkill: { domain: d, level: q('new-skill-level').value.trim() || '了解', notes: q('new-skill-notes').value.trim() } }, '已添加技能');
          q('new-skill-domain').value = ''; q('new-skill-level').value = ''; q('new-skill-notes').value = ''; return;
        }
        if (e.target.closest('[data-cl="btn-add-project"]')) {
          const n = q('new-proj-name').value.trim(); if (!n) return toast('请填写项目名');
          await updateProfileRemote({ addProject: { name: n, detail: q('new-proj-detail').value.trim() } }, '已添加项目');
          q('new-proj-name').value = ''; q('new-proj-detail').value = ''; return;
        }
        if (e.target.closest('[data-cl="btn-add-source"]')) {
          const t = q('new-src-title').value.trim(); if (!t) return toast('请填写标题或链接');
          await updateProfileRemote({ addSource: { type: q('new-src-type').value.trim() || '资料', title: t, takeaways: q('new-src-takeaways').value.trim() } }, '已添加资料');
          q('new-src-type').value = ''; q('new-src-title').value = ''; q('new-src-takeaways').value = ''; return;
        }
        if (e.target.closest('[data-cl="btn-add-mastered"]')) {
          const c = q('new-m-concept').value.trim(); if (!c) return toast('请填写概念名');
          await updateProfileRemote({ addMastered: { domain: q('new-m-domain').value.trim() || '通用', concept: c, intuition: q('new-m-intuition').value.trim() || '已理解核心机制' } }, '已添加到已掌握');
          q('new-m-domain').value = ''; q('new-m-concept').value = ''; q('new-m-intuition').value = ''; return;
        }
        if (e.target.closest('[data-cl="btn-add-weakness"]')) {
          const w = q('new-weakness').value.trim(); if (!w) return;
          await updateProfileRemote({ addWeakness: w }, '已添加薄弱点'); q('new-weakness').value = ''; return;
        }
        const rmS = e.target.closest('[data-rm-skill]'); if (rmS) return updateProfileRemote({ removeSkillDomain: rmS.dataset.rmSkill });
        const rmP = e.target.closest('[data-rm-project]'); if (rmP) return updateProfileRemote({ removeProjectName: rmP.dataset.rmProject });
        const rmSr = e.target.closest('[data-rm-source]'); if (rmSr) return updateProfileRemote({ removeSourceTitle: rmSr.dataset.rmSource });
        const rmM = e.target.closest('[data-rm-mastered]'); if (rmM) return updateProfileRemote({ removeMasteredConcept: rmM.dataset.rmMastered }, '已移除');
        const rmW = e.target.closest('[data-rm-weak]'); if (rmW) return updateProfileRemote({ removeWeakness: rmW.dataset.rmWeak });

        const mark = e.target.closest('mark.hl-mark');
        if (mark) { st.trayOpen = true; renderTray(); const card = q('highlight-list').querySelector('[data-hl-card="' + mark.dataset.hlId + '"]'); if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
      };

      const onChange = (e) => {
        if (e.target.matches('[data-note-hl]') && st.currentLesson) {
          const it = getHighlights().find((x) => x.id === e.target.dataset.noteHl);
          if (it) { it.note = e.target.value.trim(); renderLessonBody(); saveHighlightsRemote(); }
        }
      };

      container.addEventListener('click', onClick);
      container.addEventListener('change', onChange);
      q('reader-content').addEventListener('mouseup', onMouseUp);
      const popStop = (e) => e.preventDefault();
      q('pop-quick').addEventListener('mousedown', popStop);
      q('pop-circle').addEventListener('mousedown', popStop);
      q('pop-branch').addEventListener('mousedown', popStop);
      const onDocDown = (e) => { if (!q('popover').contains(e.target)) setTimeout(() => { const s = window.getSelection(); if (!s || s.isCollapsed) hidePop(); }, 20); };
      document.addEventListener('mousedown', onDocDown);

      // Initial fetch + SSE live reload
      loadState();
      let es = null;
      if (typeof EventSource === 'function') {
        try {
          es = new EventSource(API + '/events');
          es.onmessage = (ev) => {
            try {
              const msg = JSON.parse(ev.data || '{}');
              if (msg.hello) return;
              loadState(msg.lessonId || st.currentLesson?.lessonId);
            } catch {}
          };
        } catch {}
      }

      return () => {
        if (es) es.close();
        if (st.toastTimer) clearTimeout(st.toastTimer);
        container.removeEventListener('click', onClick);
        container.removeEventListener('change', onChange);
        document.removeEventListener('mousedown', onDocDown);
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
