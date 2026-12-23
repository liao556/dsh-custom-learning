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
    let pluginCtx = null;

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
.cl-dsh-root .stage-pill { border: 1px solid var(--bd-2); background: var(--bg-2); color: var(--fg-3); font-size: 11px; font-weight: 600; padding: 4px 9px; border-radius: 999px; cursor: pointer; white-space: normal; max-width: 100%; overflow-wrap: anywhere; line-height: 1.4; text-align: left; }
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
.cl-dsh-root .profile-attn { margin: 0 0 10px; padding: 7px 11px; border-radius: 9px; border: 1px solid rgba(249, 115, 22, 0.42); background: var(--warn-bg); color: var(--warn-fg); font-size: 11.5px; font-weight: 600; line-height: 1.6; word-break: break-word; }
.cl-dsh-root .profile-stats { margin-bottom: 8px; padding: 7px 9px; border-radius: 8px; background: var(--bg-1); border: 1px solid var(--bd-2); font-size: 11.5px; line-height: 1.6; color: var(--fg-2); user-select: text; }
.cl-dsh-root .pf-toggle { display: flex; align-items: center; gap: 6px; margin-bottom: 8px; font-size: 12px; color: var(--fg-2); cursor: pointer; user-select: none; }
.cl-dsh-root .pf-toggle input { accent-color: var(--accent); }
.cl-dsh-root .pf-thresholds { font-size: 11.5px; color: var(--fg-2); line-height: 1.7; margin: 0 0 8px; user-select: text; }
.cl-dsh-root .pf-thresholds-editor { margin: 0 0 8px; border: 1px solid var(--bd-2); border-radius: 9px; background: var(--bg-1); padding: 6px 9px; }
.cl-dsh-root .pf-thresholds-editor > summary { cursor: pointer; font-size: 11.5px; font-weight: 600; color: var(--fg-2); line-height: 1.6; user-select: none; }
.cl-dsh-root .pf-thresholds-editor[open] > summary { margin-bottom: 7px; }
.cl-dsh-root .pf-th-editor-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 10px; }
.cl-dsh-root .pf-th-field { display: flex; flex-direction: column; gap: 3px; font-size: 11px; color: var(--fg-2); }
.cl-dsh-root .pf-th-field .input { width: 100%; padding: 4px 8px; font-size: 12px; }
.cl-dsh-root .pf-th-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.cl-dsh-root .pf-th-hint { font-size: 10.5px; color: var(--fg-3); line-height: 1.6; margin-top: 6px; word-break: break-word; }
.cl-dsh-root .usage-stats { margin-bottom: 8px; padding: 6px 9px; border-radius: 8px; background: var(--bg-2); border: 1px dashed var(--bd-2); font-size: 11px; line-height: 1.65; color: var(--fg-2); user-select: text; }
.cl-dsh-root .pf-habit-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
.cl-dsh-root .pf-habit-hint { margin: 6px 0 0; font-size: 10.5px; color: var(--fg-3); line-height: 1.6; }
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
/* ===== v1.5.5：精简草稿差异详情 / 画像通用提示词 ===== */
.cl-dsh-root .draft-diff-link-row { margin: 2px 0 7px; }
.cl-dsh-root .link-btn { background: none; border: none; padding: 0; font: inherit; font-size: 12px; color: var(--accent-strong, #0f766e); text-decoration: underline; text-underline-offset: 2px; cursor: pointer; }
.cl-dsh-root .link-btn:hover { color: var(--accent, #0d9488); }
.cl-dsh-root .modal-box.diff-box { max-width: 660px; width: 100%; max-height: 86%; display: flex; flex-direction: column; padding: 13px 14px; text-align: left; }
.cl-dsh-root .diff-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 7px; flex: 0 0 auto; }
.cl-dsh-root .diff-head .modal-title { margin-bottom: 0; }
.cl-dsh-root .diff-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; padding-right: 4px; }
.cl-dsh-root .diff-actions { flex: 0 0 auto; margin-top: 9px; }
.cl-dsh-root .diff-note { font-size: 11.5px; line-height: 1.65; color: var(--fg-2); margin-bottom: 7px; }
.cl-dsh-root .diff-stats { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 8px; }
.cl-dsh-root .diff-summary { margin: 0 0 8px; padding: 7px 9px; border-radius: 7px; background: var(--bg-2); border: 1px solid var(--bd-2); font-size: 12px; line-height: 1.65; white-space: pre-wrap; word-break: break-word; user-select: text; }
.cl-dsh-root .diff-cat { border: 1px solid var(--bd-2); border-radius: 8px; padding: 6px 8px; margin-bottom: 8px; background: var(--bg-2); }
.cl-dsh-root .diff-cat > summary { cursor: pointer; font-weight: 700; font-size: 12.5px; color: var(--fg-1); }
.cl-dsh-root .diff-cat-count { font-weight: 500; font-size: 11.5px; color: var(--fg-2); margin-left: 6px; }
.cl-dsh-root .diff-block { margin-top: 7px; }
.cl-dsh-root .diff-block-title { font-size: 11.5px; font-weight: 700; margin-bottom: 4px; }
.cl-dsh-root .diff-added .diff-block-title { color: var(--ok-fg); }
.cl-dsh-root .diff-removed .diff-block-title { color: var(--warn-fg); }
.cl-dsh-root .diff-changed .diff-block-title { color: var(--accent-strong, #0f766e); }
.cl-dsh-root .diff-item { font-size: 12px; line-height: 1.65; padding: 5px 7px; border-radius: 6px; background: var(--bg-1); margin-bottom: 5px; user-select: text; word-break: break-word; }
.cl-dsh-root .diff-item-title { font-weight: 700; color: var(--fg-1); }
.cl-dsh-root .diff-item-body { color: var(--fg-2); margin-top: 2px; white-space: pre-wrap; }
.cl-dsh-root .diff-field { margin-top: 3px; white-space: pre-wrap; }
.cl-dsh-root .diff-field-label { color: var(--fg-2); }
.cl-dsh-root .diff-old { color: var(--warn-fg); text-decoration: line-through; }
.cl-dsh-root .diff-arrow { color: var(--fg-2); margin: 0 3px; }
.cl-dsh-root .diff-new { color: var(--ok-fg); font-weight: 600; }
.cl-dsh-root .diff-item .draft-badge { margin-left: 4px; }
.cl-dsh-root .tree-search-row { margin-top: 8px; }
.cl-dsh-root .tree-search { width: 100%; }
.cl-dsh-root .toast { z-index: 10060; }
/* 窄侧栏下头部自动换行：标题不再被查词 / 逐块 / 深度按钮挤成竖排 */
.cl-dsh-root .header-top { flex-wrap: wrap; row-gap: 6px; }
.cl-dsh-root .header-title-wrap { flex: 1 1 200px; }
.cl-dsh-root .header-controls { margin-left: auto; }

/* ===== v1.2: 开课深度 / 版本 / 分支 / 文件查看 / 画像导入导出 / 课程包 / 导出条 ===== */
.cl-dsh-root .start-opts { max-width: 440px; margin: 0 auto 14px; padding: 10px 12px; border-radius: 10px; background: var(--bg-1); border: 1px solid var(--bd-2); text-align: left; }
.cl-dsh-root .start-opt-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 8px; }
.cl-dsh-root .start-opt-label { font-size: 11.5px; font-weight: 700; color: var(--fg-2); margin-right: 2px; }
.cl-dsh-root .start-depth-group { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.cl-dsh-root .start-depth-btn { border: 1px solid var(--bd-1); background: var(--bg-2); color: var(--fg-2); font-size: 11.5px; font-weight: 600; padding: 4px 9px; border-radius: 999px; cursor: pointer; font-family: inherit; }
.cl-dsh-root .start-depth-btn:hover { border-color: var(--accent); }
.cl-dsh-root .start-depth-btn.active { border-color: var(--accent); background: var(--accent-soft); color: #14b8a6; }
.cl-dsh-root .start-skeleton { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--fg-2); cursor: pointer; user-select: none; }
.cl-dsh-root .start-skeleton input { accent-color: var(--accent); }
.cl-dsh-root .start-skeleton-hint { font-size: 11.5px; color: var(--fg-2); line-height: 1.6; margin-top: 4px; }

/* ===== v1.5.0: 开课三模式 / 学习框架 chips / 框架管理模态 ===== */
.cl-dsh-root .start-mode-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; max-width: 620px; margin: 0 auto 12px; }
.cl-dsh-root .start-mode-btn { display: inline-flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 8px 12px; border-radius: 10px; border: 1px solid var(--bd-1); background: var(--bg-2); color: var(--fg-1); font-family: inherit; font-size: 12.5px; font-weight: 700; line-height: 1.45; text-align: left; cursor: pointer; }
.cl-dsh-root .start-mode-btn:hover { border-color: var(--accent); }
.cl-dsh-root .start-mode-btn.active { border-color: var(--accent); background: var(--accent-soft); color: #14b8a6; }
.cl-dsh-root .start-mode-sub { font-size: 10.5px; font-weight: 500; color: var(--fg-3); }
.cl-dsh-root .start-course-opts { max-width: 440px; margin: 0 auto 14px; }
.cl-dsh-root .start-course-opts .start-opts { margin-bottom: 0; }
/* v1.5.2：开始页首屏先露出主按钮；框架 / 深度 / 按需展开收进默认收起的「展开调整」。 */
.cl-dsh-root .start-advanced { max-width: 440px; margin: 0 auto 14px; text-align: left; border: 1px solid var(--bd-2); border-radius: 10px; background: var(--bg-1); }
.cl-dsh-root .start-advanced .start-adv-summary { list-style: none; display: block; cursor: pointer; user-select: none; padding: 8px 11px; font-size: 11.5px; font-weight: 600; line-height: 1.6; color: var(--fg-2); word-break: break-word; }
.cl-dsh-root .start-advanced .start-adv-summary::-webkit-details-marker { display: none; }
.cl-dsh-root .start-advanced .start-adv-summary::marker { content: ''; }
.cl-dsh-root .start-advanced .start-adv-summary::after { content: '▾'; float: right; margin-left: 6px; color: var(--fg-3); font-size: 10.5px; line-height: 1.6; }
.cl-dsh-root .start-advanced[open] .start-adv-summary::after { content: '▴'; }
.cl-dsh-root .start-advanced .start-adv-summary:hover { color: var(--fg-1); }
.cl-dsh-root .start-advanced > .start-course-opts { max-width: none; margin: 0; padding: 0 10px 10px; }
/* 收起时真正不参与布局（靠 details 原生隐藏时 Chromium 的 getClientRects 仍非空）；不用 hidden 类，保持 course 模式下 start-course-opts 无 hidden 的语义。 */
.cl-dsh-root .start-advanced:not([open]) > .start-course-opts { display: none; }
.cl-dsh-root .start-fw-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 6px; }
.cl-dsh-root .start-fw-chips { display: inline-flex; flex-wrap: wrap; gap: 4px; }
.cl-dsh-root .start-fw-chip { border: 1px solid var(--bd-1); background: var(--bg-2); color: var(--fg-2); font-size: 11.5px; font-weight: 600; padding: 4px 9px; border-radius: 999px; cursor: pointer; font-family: inherit; line-height: 1.5; }
.cl-dsh-root .start-fw-chip:hover { border-color: var(--accent); }
.cl-dsh-root .start-fw-chip.active { border-color: var(--accent); background: var(--accent-soft); color: #14b8a6; }
.cl-dsh-root .start-fw-desc { font-size: 11px; color: var(--fg-3); line-height: 1.6; margin: 0 0 8px; word-break: break-word; }
.cl-dsh-root .start-fw-manage-row { margin-bottom: 8px; }
.cl-dsh-root .start-prompt .start-mode-row { justify-content: flex-start; margin: 8px 0 10px; }
.cl-dsh-root .start-prompt .start-mode-btn { padding: 6px 10px; font-size: 12px; }
.cl-dsh-root .start-prompt .start-fw-row { margin-top: 8px; }
.cl-dsh-root .start-prompt .start-fw-desc { margin-top: 4px; }
.cl-dsh-root .start-prompt .start-opt-row { margin-top: 6px; }

.cl-dsh-root .fw-manager { position: fixed; inset: 0; z-index: 10045; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(0, 0, 0, 0.55); }
.cl-dsh-root .fw-panel { width: 100%; max-width: 640px; max-height: 85vh; overflow-y: auto; padding: 16px; border-radius: 14px; background: var(--bg-1); color: var(--fg-1); border: 1px solid var(--bd-1); box-shadow: 0 18px 48px rgba(0, 0, 0, 0.45); }
.cl-dsh-root .fw-head { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.cl-dsh-root .fw-title { flex: 1; min-width: 0; font-size: 14px; font-weight: 700; }
.cl-dsh-root .fw-list { display: flex; flex-direction: column; gap: 8px; margin-top: 10px; }
.cl-dsh-root .fw-item { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 8px; padding: 9px 10px; border-radius: 10px; border: 1px solid var(--bd-2); background: var(--bg-2); }
.cl-dsh-root .fw-item.is-selected { border-color: var(--accent); background: var(--accent-soft); }
.cl-dsh-root .fw-item-main { min-width: 0; flex: 1 1 210px; }
.cl-dsh-root .fw-item-title { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 6px; font-size: 13px; font-weight: 700; line-height: 1.45; }
.cl-dsh-root .fw-item-desc { margin-top: 2px; font-size: 11.5px; line-height: 1.6; color: var(--fg-2); word-break: break-word; }
.cl-dsh-root .fw-item-meta { margin-top: 3px; font-size: 10.5px; color: var(--fg-3); line-height: 1.5; word-break: break-word; }
.cl-dsh-root .fw-tag { font-size: 10px; font-weight: 700; line-height: 1.7; padding: 0 6px; border-radius: 999px; background: var(--bg-3); color: var(--fg-3); white-space: nowrap; }
.cl-dsh-root .fw-tag.is-builtin { background: var(--blue-soft); color: #60a5fa; }
.cl-dsh-root .fw-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 5px; flex: 0 0 auto; }
.cl-dsh-root .fw-foot { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 12px; }
.cl-dsh-root .fw-form { margin-top: 12px; padding: 12px; border-radius: 10px; border: 1px solid var(--bd-1); background: var(--bg-2); display: flex; flex-direction: column; gap: 8px; }
.cl-dsh-root .fw-form-title { font-size: 13px; font-weight: 700; display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; }
.cl-dsh-root .fw-id-line { font-size: 10.5px; font-weight: 500; color: var(--fg-3); word-break: break-all; }
.cl-dsh-root .fw-form label { display: flex; flex-direction: column; gap: 4px; font-size: 11.5px; font-weight: 600; color: var(--fg-2); line-height: 1.5; }
.cl-dsh-root .fw-form input, .cl-dsh-root .fw-form select, .cl-dsh-root .fw-form textarea { width: 100%; box-sizing: border-box; background: var(--bg-1); border: 1px solid var(--bd-1); color: var(--fg-1); border-radius: 8px; padding: 6px 8px; font-family: inherit; font-size: 12px; line-height: 1.6; }
.cl-dsh-root .fw-form textarea { resize: vertical; min-height: 88px; }
.cl-dsh-root .fw-form-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.cl-dsh-root .fw-form-hint { font-size: 11px; color: var(--fg-3); line-height: 1.6; word-break: break-word; }
.cl-dsh-root .fw-form-hint.is-error { color: var(--warn-fg); font-weight: 600; }
.cl-dsh-root .fw-form-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 2px; }

.cl-dsh-root .side-panel { margin: 8px 14px 0; padding: 10px 12px; border: 1px solid var(--bd-1); border-radius: 12px; background: var(--bg-2); flex-shrink: 0; }
.cl-dsh-root .panel-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; margin-bottom: 8px; font-size: 12px; }
.cl-dsh-root .panel-head-actions { margin-left: auto; display: inline-flex; align-items: center; gap: 5px; }
.cl-dsh-root .versions-list { display: flex; flex-direction: column; gap: 6px; max-height: 260px; overflow-y: auto; }
.cl-dsh-root .ver-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; padding: 7px 9px; border-radius: 8px; border: 1px solid var(--bd-2); background: var(--bg-1); font-size: 12px; }
.cl-dsh-root .ver-row.is-current { border-color: var(--accent); background: var(--accent-soft); }
.cl-dsh-root .ver-time { font-weight: 700; font-size: 11.5px; color: var(--fg-1); white-space: nowrap; }
.cl-dsh-root .ver-title { min-width: 0; flex: 1 1 100px; color: var(--fg-2); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cl-dsh-root .ver-meta { display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap; font-size: 11px; color: var(--fg-3); }
.cl-dsh-root .ver-restore { margin-left: auto; }
.cl-dsh-root .ver-current-tag { font-size: 10.5px; font-weight: 700; color: #14b8a6; margin-left: auto; }

.cl-dsh-root .btn-mode.is-on { border-color: var(--accent); background: var(--accent-soft); color: #14b8a6; }
.cl-dsh-root .bp-tree { max-height: 300px; overflow-y: auto; }
.cl-dsh-root .bp-node { border-left: 2px solid var(--bd-2); padding-left: 8px; margin: 4px 0; }
.cl-dsh-root .bp-node.is-current { border-left-color: var(--accent); }
.cl-dsh-root .bp-node.is-current > .bp-row .bp-title { color: #14b8a6; }
.cl-dsh-root .bp-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px; padding: 3px 0; }
.cl-dsh-root .bp-toggle { border: 1px solid var(--bd-2); background: var(--bg-1); color: var(--fg-2); width: 20px; height: 20px; line-height: 1; border-radius: 5px; cursor: pointer; font-size: 10px; flex-shrink: 0; padding: 0; }
.cl-dsh-root .bp-toggle:hover { border-color: var(--accent); color: #14b8a6; }
.cl-dsh-root .bp-toggle-dummy { width: 20px; flex-shrink: 0; display: inline-block; }
.cl-dsh-root .bp-title { border: none; background: transparent; padding: 2px 4px; border-radius: 6px; color: var(--fg-1); font-size: 12.5px; font-weight: 600; cursor: pointer; text-align: left; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: inherit; }
.cl-dsh-root .bp-title:hover { background: var(--bg-3); color: #14b8a6; }
.cl-dsh-root .bp-meta { font-size: 10.5px; color: var(--fg-3); background: var(--bg-3); border-radius: 999px; padding: 0 6px; }
.cl-dsh-root .bp-count { font-size: 10px; color: var(--fg-3); }
.cl-dsh-root .bp-anchor-row { padding: 0 0 3px 24px; }
.cl-dsh-root .bp-anchor { border: none; background: var(--blue-soft); color: #60a5fa; font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; cursor: pointer; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-family: inherit; }
.cl-dsh-root .bp-anchor:hover { filter: brightness(1.12); }
.cl-dsh-root .bp-children { margin-left: 10px; }
.cl-dsh-root .sib-switch { display: inline-flex; align-items: center; gap: 3px; margin-left: 4px; }
.cl-dsh-root .sib-btn { border: 1px solid var(--bd-2); background: var(--bg-1); color: var(--fg-2); font-size: 10.5px; padding: 1px 6px; border-radius: 6px; cursor: pointer; }
.cl-dsh-root .sib-btn:hover:not(:disabled) { border-color: var(--accent); color: #14b8a6; }
.cl-dsh-root .sib-btn:disabled { opacity: 0.35; cursor: not-allowed; }
.cl-dsh-root .sib-pos { font-size: 11px; font-weight: 600; color: var(--fg-2); white-space: nowrap; }
.cl-dsh-root .crumb-back-root { border: none; background: transparent; color: #60a5fa; font-size: 11px; font-weight: 600; cursor: pointer; padding: 1px 6px; border-radius: 6px; }
.cl-dsh-root .crumb-back-root:hover { background: var(--blue-soft); }
.cl-dsh-root .anchor-link { border: none; background: transparent; color: #60a5fa; font-size: inherit; font-weight: 700; cursor: pointer; padding: 0 2px; text-decoration: underline dotted; text-underline-offset: 2px; font-family: inherit; }
.cl-dsh-root .anchor-hit { animation: cl-anchor-hit 1.6s ease; }
@keyframes cl-anchor-hit { 0% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0.65); background-color: var(--blue-soft); } 35% { box-shadow: 0 0 0 5px rgba(37, 99, 235, 0.28); background-color: var(--blue-soft); } 100% { box-shadow: 0 0 0 0 rgba(37, 99, 235, 0); } }
.cl-dsh-root .tree-anchor { border: none; cursor: pointer; font-family: inherit; }
.cl-dsh-root .tree-anchor:hover { text-decoration: underline; }

.cl-dsh-root .file-link-btn { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border-radius: 6px; border: 1px solid var(--bd-1); background: var(--bg-1); color: #60a5fa; font-size: 11.5px; font-weight: 600; cursor: pointer; font-family: inherit; }
.cl-dsh-root .file-link-btn:hover { border-color: #60a5fa; background: var(--blue-soft); }
.cl-dsh-root .file-viewer { position: absolute; inset: 0; z-index: 10040; display: flex; align-items: center; justify-content: center; padding: 14px; background: rgba(15, 23, 42, 0.48); }
.cl-dsh-root .file-viewer-box { width: 100%; max-width: 680px; max-height: calc(100% - 24px); display: flex; flex-direction: column; border-radius: 12px; background: var(--bg-1); color: var(--fg-1); border: 1px solid var(--bd-1); box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35); overflow: hidden; }
.cl-dsh-root .file-viewer-head { display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--bd-2); }
.cl-dsh-root .file-viewer-titles { min-width: 0; flex: 1; }
.cl-dsh-root .file-viewer-title { font-size: 13px; font-weight: 700; word-break: break-word; }
.cl-dsh-root .file-viewer-path { margin-top: 2px; font-size: 11px; color: var(--fg-3); word-break: break-all; user-select: text; }
.cl-dsh-root .file-viewer-actions { display: flex; align-items: center; gap: 5px; flex-shrink: 0; flex-wrap: wrap; justify-content: flex-end; }
.cl-dsh-root .file-viewer-pre { flex: 1; min-height: 120px; max-height: 60vh; overflow: auto; margin: 0; padding: 12px; background: var(--bg-2); font: 12px/1.65 ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace; white-space: pre-wrap; word-break: break-word; user-select: text; }

.cl-dsh-root .export-bar { position: absolute; left: 50%; bottom: 104px; transform: translateX(-50%); z-index: 85; display: flex; align-items: center; gap: 8px; max-width: calc(100% - 24px); padding: 8px 12px; border-radius: 10px; background: #0f172a; color: #f8fafc; box-shadow: 0 10px 28px rgba(0, 0, 0, 0.35); font-size: 12px; font-weight: 600; }
.cl-dsh-root .export-bar .undo-text { max-width: 260px; }
.cl-dsh-root .export-bar-close { flex-shrink: 0; border: none; background: transparent; color: #cbd5e1; cursor: pointer; font-size: 15px; line-height: 1; padding: 0 2px; }

.cl-dsh-root .profile-io-bar { margin-top: 6px; padding-top: 8px; border-top: 1px dashed var(--bd-2); }
.cl-dsh-root .profile-import-preview, .cl-dsh-root .package-import-preview { border-color: rgba(37, 99, 235, 0.34); }
.cl-dsh-root .import-mode-row { display: flex; flex-wrap: wrap; gap: 6px 12px; margin: 8px 0 4px; font-size: 12px; color: var(--fg-2); }
.cl-dsh-root .import-mode-row label { display: inline-flex; align-items: flex-start; gap: 5px; cursor: pointer; }
.cl-dsh-root .import-mode-row input { margin-top: 3px; accent-color: var(--accent); }
.cl-dsh-root .import-warn { margin-top: 5px; padding: 6px 8px; border-radius: 7px; background: var(--warn-bg); color: var(--warn-fg); font-size: 11.5px; line-height: 1.55; }
.cl-dsh-root .draft-badge { display: inline-block; margin-left: 4px; padding: 0 6px; border-radius: 999px; font-size: 10px; font-weight: 700; line-height: 1.65; white-space: nowrap; vertical-align: baseline; }
.cl-dsh-root .draft-badge.basis-self { background: var(--ok-bg); color: var(--ok-fg); }
.cl-dsh-root .draft-badge.basis-pasted { background: var(--warn-bg); color: var(--warn-fg); }
.cl-dsh-root .draft-badge.basis-ai { background: var(--blue-soft); color: #60a5fa; }
.cl-dsh-root .draft-badge.conf-high { background: var(--ok-bg); color: var(--ok-fg); }
.cl-dsh-root .draft-badge.conf-medium { background: var(--hl-bg); color: #a16207; }
.cl-dsh-root .draft-badge.conf-low { background: var(--bg-3); color: var(--fg-3); }
.cl-dsh-root .draft-badge.evidence { background: var(--bg-3); color: var(--fg-2); font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cl-dsh-root .draft-evidence-list { margin: 2px 0 8px; }
.cl-dsh-root .draft-evidence-item { font-size: 11.5px; line-height: 1.9; word-break: break-word; }
.cl-dsh-root .draft-evidence-label { color: var(--fg-2); }
.cl-dsh-root .tree-toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 0 6px; }
.cl-dsh-root .start-prompt { margin: 0 0 12px; padding: 12px 14px; border-radius: 12px; border: 1px solid rgba(37, 99, 235, 0.5); background: linear-gradient(160deg, rgba(37, 99, 235, 0.16), var(--bg-2) 60%); }
.cl-dsh-root .start-prompt-head { font-size: 12px; font-weight: 700; color: #60a5fa; margin-bottom: 4px; }
.cl-dsh-root .start-prompt-title { font-size: 15px; font-weight: 700; line-height: 1.5; }
.cl-dsh-root .start-prompt-sub { font-size: 11.5px; color: var(--fg-2); margin-top: 2px; }
.cl-dsh-root .start-prompt-hint { font-size: 11.5px; color: var(--fg-3); margin-top: 4px; word-break: break-word; }
.cl-dsh-root .start-prompt .start-opt-row { margin-top: 10px; }
.cl-dsh-root .start-prompt .start-skeleton { margin-top: 8px; display: inline-flex; }
.cl-dsh-root .start-prompt-actions { display: flex; gap: 6px; margin-top: 10px; }

/* ===== v1.3 评审工作台 ===== */
.cl-dsh-root .wb-empty { text-align: center; padding: 34px 16px; background: var(--bg-2); border: 1px dashed var(--bd-1); border-radius: 14px; margin-top: 4px; }
.cl-dsh-root .wb-empty-icon { font-size: 32px; margin-bottom: 8px; }
.cl-dsh-root .wb-empty h2 { margin: 0 0 8px; font-size: 15.5px; }
.cl-dsh-root .wb-empty-desc { margin: 0 auto 10px; max-width: 360px; color: var(--fg-2); font-size: 12.5px; line-height: 1.8; }
.cl-dsh-root .wb-empty-lesson { font-size: 11.5px; color: var(--fg-3); margin-bottom: 12px; word-break: break-word; }
.cl-dsh-root .wb-empty-actions { display: flex; justify-content: center; flex-wrap: wrap; gap: 8px; }

.cl-dsh-root .wb-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 12px 13px; border-radius: 12px; border: 1px solid rgba(13, 148, 136, 0.34); background: linear-gradient(160deg, var(--accent-soft), var(--bg-2) 62%); margin-bottom: 10px; }
.cl-dsh-root .wb-head-main { min-width: 0; flex: 1; }
.cl-dsh-root .wb-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 3px; }
.cl-dsh-root .wb-brand { font-size: 10.5px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: var(--bg-1); color: #14b8a6; white-space: nowrap; }
.cl-dsh-root .wb-title { margin: 0; font-size: 15px; font-weight: 700; line-height: 1.4; word-break: break-word; }
.cl-dsh-root .wb-basis-badge { display: inline-flex; align-items: center; font-size: 10.5px; font-weight: 700; padding: 1px 8px; border-radius: 999px; background: var(--blue-soft); color: #60a5fa; border: 1px solid rgba(96, 165, 250, 0.42); line-height: 1.65; white-space: normal; max-width: 100%; overflow-wrap: anywhere; }
.cl-dsh-root .wb-question { margin: 4px 0 0; font-size: 12.5px; color: var(--fg-2); line-height: 1.65; word-break: break-word; user-select: text; }
.cl-dsh-root .wb-meta { margin-top: 6px; font-size: 11px; color: var(--fg-3); line-height: 1.6; }
.cl-dsh-root .wb-meta-focus { color: var(--fg-2); font-weight: 600; }
.cl-dsh-root .wb-refresh { flex-shrink: 0; white-space: nowrap; }

.cl-dsh-root .wb-view-question { margin: 0 0 10px; padding: 7px 10px; border-left: 3px solid var(--accent); background: var(--accent-soft); border-radius: 0 8px 8px 0; font-size: 12px; color: var(--fg-2); line-height: 1.65; word-break: break-word; user-select: text; }

.cl-dsh-root .wb-block-label { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin: 0 0 6px; font-size: 11.5px; font-weight: 700; color: var(--fg-2); }
.cl-dsh-root .wb-block-hint { font-weight: 400; font-size: 10.5px; color: var(--fg-3); }
.cl-dsh-root .wb-objects { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 8px; }
.cl-dsh-root .wb-obj-chip { display: inline-flex; align-items: center; gap: 5px; max-width: 100%; border: 1px solid var(--bd-1); background: var(--bg-1); color: var(--fg-1); border-radius: 9px; padding: 4px 9px; font-size: 12px; font-weight: 600; cursor: pointer; font-family: inherit; text-align: left; line-height: 1.45; }
.cl-dsh-root .wb-obj-chip:hover { border-color: var(--accent); }
.cl-dsh-root .wb-obj-chip.is-active { border-color: var(--accent); background: var(--accent-soft); color: var(--fg-1); box-shadow: 0 0 0 1px var(--accent) inset; }
.cl-dsh-root .wb-obj-chip-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 220px; }
.cl-dsh-root .wb-obj-chip-kind { flex-shrink: 0; font-size: 10px; font-weight: 600; padding: 0 5px; border-radius: 999px; background: var(--bg-3); color: var(--fg-3); }
.cl-dsh-root .wb-obj-chip.is-active .wb-obj-chip-kind { background: var(--bg-1); color: var(--accent-strong); }

.cl-dsh-root .wb-object-detail { border: 1px solid var(--bd-2); background: var(--bg-2); border-radius: 10px; padding: 9px 11px; margin-bottom: 10px; }
.cl-dsh-root .wb-obj-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.cl-dsh-root .wb-obj-title { font-size: 13px; font-weight: 700; word-break: break-word; }
.cl-dsh-root .wb-kind-pill { font-size: 10px; font-weight: 700; padding: 1px 7px; border-radius: 999px; background: var(--accent-soft); color: #14b8a6; white-space: nowrap; }
.cl-dsh-root .wb-obj-id { font-size: 10.5px; color: var(--fg-3); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; word-break: break-all; }
.cl-dsh-root .wb-obj-desc { margin-top: 5px; font-size: 12px; color: var(--fg-2); line-height: 1.7; word-break: break-word; user-select: text; }
.cl-dsh-root .wb-obj-files { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 7px; }
.cl-dsh-root .wb-obj-files-empty { margin-top: 5px; }
.cl-dsh-root .wb-obj-empty { line-height: 1.6; }

.cl-dsh-root .wb-risks { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 8px; padding: 8px 11px; margin-bottom: 10px; border-radius: 10px; border: 1px solid var(--bd-2); background: var(--bg-2); }
.cl-dsh-root .wb-risks.has-risks { border-color: rgba(249, 115, 22, 0.45); background: var(--warn-bg); }
.cl-dsh-root .wb-risks-main { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; min-width: 0; }
.cl-dsh-root .wb-risks-title { font-size: 12.5px; font-weight: 700; color: var(--fg-1); }
.cl-dsh-root .wb-risks.has-risks .wb-risks-title { color: var(--warn-fg); }
.cl-dsh-root .wb-risks-hint { font-size: 10.5px; color: var(--fg-3); }
.cl-dsh-root .wb-test-all { flex-shrink: 0; }
.cl-dsh-root .wb-findings-list { display: flex; flex-direction: column; gap: 6px; margin: -2px 0 10px; }
.cl-dsh-root .wb-finding-item { display: flex; align-items: flex-start; gap: 7px; padding: 7px 9px; border: 1px solid var(--bd-2); border-radius: 9px; background: var(--bg-2); }
.cl-dsh-root .wb-finding-tag { flex-shrink: 0; font-size: 10px; font-weight: 700; padding: 1px 6px; border-radius: 999px; background: var(--bg-3); color: var(--fg-2); line-height: 1.7; white-space: nowrap; }
.cl-dsh-root .wb-finding-body { min-width: 0; flex: 1; }
.cl-dsh-root .wb-finding-head { display: flex; flex-wrap: wrap; gap: 4px; }
.cl-dsh-root .wb-finding-title { font-size: 12px; font-weight: 700; line-height: 1.5; word-break: break-word; }
.cl-dsh-root .wb-finding-desc { font-size: 11.5px; color: var(--fg-2); line-height: 1.6; margin-top: 2px; word-break: break-word; user-select: text; }
.cl-dsh-root .wb-empty + .wb-findings-list { margin-top: 10px; }

.cl-dsh-root .wb-view-body { min-width: 0; }
.cl-dsh-root .wb-empty-view { padding: 18px 10px; text-align: center; border: 1px dashed var(--bd-1); border-radius: 10px; }
.cl-dsh-root .wb-empty-view .empty-icon { font-size: 22px; margin-bottom: 4px; }

.cl-dsh-root .wb-mini-chip { display: inline-flex; align-items: center; border: 1px solid var(--bd-1); background: var(--bg-1); color: #60a5fa; border-radius: 999px; padding: 1px 8px; font-size: 10.5px; font-weight: 600; cursor: pointer; font-family: inherit; max-width: 100%; text-align: left; line-height: 1.6; }
.cl-dsh-root .wb-mini-chip:hover { border-color: #60a5fa; background: var(--blue-soft); }
.cl-dsh-root .wb-mini-missing { color: var(--fg-3); cursor: default; }
.cl-dsh-root .wb-focus-tag { font-size: 9.5px; font-weight: 700; padding: 0 6px; border-radius: 999px; background: var(--accent); color: #fff; line-height: 1.7; white-space: nowrap; }

.cl-dsh-root .wb-risk-line { display: flex; align-items: flex-start; justify-content: space-between; gap: 6px; margin-top: 6px; padding: 5px 7px; border-radius: 7px; background: var(--danger-soft); border-left: 3px solid var(--danger); }
.cl-dsh-root .wb-risk-text { font-size: 11.5px; font-weight: 600; color: var(--danger); line-height: 1.55; word-break: break-word; user-select: text; }
.cl-dsh-root .wb-test-btn { flex-shrink: 0; display: inline-flex; align-items: center; gap: 3px; border: 1px solid rgba(249, 115, 22, 0.55); background: var(--bg-1); color: var(--warn-fg); font-size: 10.5px; font-weight: 700; padding: 2px 7px; border-radius: 6px; cursor: pointer; font-family: inherit; white-space: nowrap; line-height: 1.6; }
.cl-dsh-root .wb-test-btn:hover { background: var(--warn-bg); border-color: var(--warn-fg); }
.cl-dsh-root .wb-test-btn-right { margin-left: auto; }

.cl-dsh-root .wb-flow { display: flex; flex-direction: column; gap: 7px; }
.cl-dsh-root .wb-step { border: 1px solid var(--bd-2); background: var(--bg-2); border-radius: 10px; padding: 8px 10px 8px 12px; }
.cl-dsh-root .wb-step.is-focus { border-color: var(--accent); background: linear-gradient(90deg, var(--accent-soft), var(--bg-2) 70%); box-shadow: inset 3px 0 0 var(--accent); }
.cl-dsh-root .wb-step-head { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 6px; }
.cl-dsh-root .wb-step-no { flex-shrink: 0; width: 20px; height: 20px; display: inline-flex; align-items: center; justify-content: center; border-radius: 999px; background: var(--bg-3); color: var(--fg-2); font-size: 10.5px; font-weight: 700; }
.cl-dsh-root .wb-step.is-focus .wb-step-no { background: var(--accent); color: #fff; }
.cl-dsh-root .wb-step-label { font-size: 12.5px; font-weight: 700; word-break: break-word; }
.cl-dsh-root .wb-step-detail { margin-top: 4px; font-size: 12px; color: var(--fg-2); line-height: 1.65; word-break: break-word; user-select: text; }
.cl-dsh-root .wb-step-io { display: flex; flex-wrap: wrap; gap: 4px 5px; margin-top: 6px; }
.cl-dsh-root .wb-io { display: inline-flex; align-items: center; gap: 4px; border-radius: 6px; padding: 1px 6px 1px 2px; font-size: 11px; background: var(--bg-1); border: 1px solid var(--bd-2); max-width: 100%; }
.cl-dsh-root .wb-io-act { flex-shrink: 0; font-size: 10px; font-weight: 700; padding: 0 5px; border-radius: 5px; line-height: 1.7; }
.cl-dsh-root .wb-io-read .wb-io-act { background: var(--blue-soft); color: #60a5fa; }
.cl-dsh-root .wb-io-write .wb-io-act { background: var(--warn-bg); color: var(--warn-fg); }
.cl-dsh-root .wb-io-val { overflow-wrap: anywhere; }

.cl-dsh-root .wb-data { display: flex; flex-direction: column; gap: 7px; }
.cl-dsh-root .wb-entity { border: 1px solid var(--bd-2); background: var(--bg-2); border-radius: 10px; padding: 8px 10px; }
.cl-dsh-root .wb-entity.is-focus { border-color: var(--accent); background: linear-gradient(90deg, var(--accent-soft), var(--bg-2) 70%); box-shadow: inset 3px 0 0 var(--accent); }
.cl-dsh-root .wb-entity-head { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 6px; margin-bottom: 5px; }
.cl-dsh-root .wb-entity-name { font-size: 12.5px; font-weight: 700; word-break: break-word; }
.cl-dsh-root .wb-store-tag { font-size: 10.5px; color: var(--fg-3); background: var(--bg-3); border-radius: 5px; padding: 1px 6px; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; word-break: break-all; }
.cl-dsh-root .wb-ops { display: flex; flex-direction: column; gap: 5px; }
.cl-dsh-root .wb-op { padding: 5px 7px; border-radius: 8px; background: var(--bg-1); border: 1px solid var(--bd-2); }
.cl-dsh-root .wb-op.has-risk { border-color: rgba(239, 68, 68, 0.35); }
.cl-dsh-root .wb-op-main { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px; }
.cl-dsh-root .wb-act { flex-shrink: 0; font-size: 10.5px; font-weight: 700; padding: 1px 7px; border-radius: 6px; line-height: 1.65; white-space: nowrap; }
.cl-dsh-root .wb-act-read { background: var(--blue-soft); color: #60a5fa; }
.cl-dsh-root .wb-act-write { background: var(--warn-bg); color: var(--warn-fg); }
.cl-dsh-root .wb-act-create { background: var(--ok-bg); color: var(--ok-fg); }
.cl-dsh-root .wb-act-delete { background: var(--danger-soft); color: var(--danger); }
.cl-dsh-root .wb-act-other { background: var(--bg-3); color: var(--fg-2); }
.cl-dsh-root .wb-op-where { font-size: 11.5px; font-weight: 600; word-break: break-word; user-select: text; }
.cl-dsh-root .wb-kv { font-size: 10.5px; color: var(--fg-2); background: var(--bg-2); border-radius: 5px; padding: 1px 6px; word-break: break-word; user-select: text; }
.cl-dsh-root .wb-kv em { font-style: normal; color: var(--fg-3); font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.03em; margin-right: 3px; }
.cl-dsh-root .wb-op .wb-risk-line { margin-top: 5px; }
.cl-dsh-root .wb-ops-empty { padding: 3px 2px; }

.cl-dsh-root .wb-matrix-wrap { overflow-x: auto; border: 1px solid var(--bd-2); border-radius: 10px; background: var(--bg-1); margin-bottom: 9px; }
.cl-dsh-root .wb-matrix { border-collapse: collapse; width: 100%; min-width: 300px; font-size: 11px; }
.cl-dsh-root .wb-matrix th, .cl-dsh-root .wb-matrix td { border: 1px solid var(--bd-2); padding: 4px 5px; text-align: center; vertical-align: middle; }
.cl-dsh-root .wb-matrix-corner { background: var(--bg-3); color: var(--fg-3); font-size: 9.5px; font-weight: 600; white-space: nowrap; }
.cl-dsh-root .wb-matrix-col { background: var(--bg-2); }
.cl-dsh-root .wb-matrix-rowhead { background: var(--bg-2); text-align: left !important; }
.cl-dsh-root .wb-matrix .wb-mini-chip { font-size: 10px; padding: 1px 6px; white-space: nowrap; line-height: 1.5; }
.cl-dsh-root .wb-matrix-col.is-focus { background: var(--accent-soft); }
.cl-dsh-root .wb-matrix-row.is-focus .wb-matrix-rowhead { background: var(--accent-soft); box-shadow: inset 3px 0 0 var(--accent); }
.cl-dsh-root .wb-matrix-cell.is-focus { background: rgba(13, 148, 136, 0.07); }
.cl-dsh-root .wb-matrix-cell.has-edge { background: var(--blue-soft); }
.cl-dsh-root .wb-matrix-cell.has-edge.is-focus { background: var(--accent-soft); }
.cl-dsh-root .wb-matrix-none { color: var(--fg-3); opacity: 0.5; }
.cl-dsh-root .wb-matrix-edge { display: inline-block; padding: 1px 5px; margin: 1px; border-radius: 5px; background: var(--bg-1); border: 1px solid var(--bd-2); color: #60a5fa; font-weight: 700; font-size: 10.5px; line-height: 1.5; white-space: nowrap; max-width: 100%; overflow-wrap: anywhere; }
.cl-dsh-root .wb-matrix-edge.wb-edge-kind-reads { color: #0d9488; border-color: rgba(13, 148, 136, 0.4); }
.cl-dsh-root .wb-matrix-edge.wb-edge-kind-writes { color: var(--warn-fg); border-color: rgba(249, 115, 22, 0.4); }
.cl-dsh-root .wb-edge-list { border: 1px solid var(--bd-2); background: var(--bg-2); border-radius: 10px; padding: 8px 10px; }
.cl-dsh-root .wb-edge-item { display: flex; align-items: center; flex-wrap: wrap; gap: 3px 5px; padding: 3px 0; font-size: 11.5px; border-bottom: 1px dashed var(--bd-2); }
.cl-dsh-root .wb-edge-item:last-child { border-bottom: none; }
.cl-dsh-root .wb-edge-from, .cl-dsh-root .wb-edge-to { font-weight: 600; word-break: break-word; }
.cl-dsh-root .wb-edge-arrow { color: var(--accent); font-weight: 700; }
.cl-dsh-root .wb-edge-meta { color: var(--fg-3); font-size: 10.5px; word-break: break-word; }

.cl-dsh-root .wb-review-wrap { overflow-x: auto; border: 1px solid var(--bd-2); border-radius: 10px; background: var(--bg-1); }
.cl-dsh-root .wb-review { border-collapse: collapse; width: 100%; min-width: 520px; font-size: 11.5px; }
.cl-dsh-root .wb-review th { background: var(--bg-2); padding: 6px 7px; text-align: left; font-size: 10.5px; color: var(--fg-2); border-bottom: 1px solid var(--bd-1); white-space: nowrap; }
.cl-dsh-root .wb-review td { padding: 6px 7px; border-bottom: 1px solid var(--bd-2); vertical-align: top; line-height: 1.6; word-break: break-word; user-select: text; }
.cl-dsh-root .wb-review tr:last-child td { border-bottom: none; }
.cl-dsh-root .wb-review-row.wb-review-risk { background: rgba(239, 68, 68, 0.05); }
.cl-dsh-root .wb-review-row.wb-review-unverified { background: rgba(249, 115, 22, 0.05); }
.cl-dsh-root .wb-review-row.is-focus { background: var(--accent-soft); }
.cl-dsh-root .wb-review-row.is-focus td:first-child { box-shadow: inset 3px 0 0 var(--accent); }
.cl-dsh-root .wb-col-req { min-width: 118px; }
.cl-dsh-root .wb-req-text { font-weight: 600; color: var(--fg-1); }
.cl-dsh-root .wb-col-req .wb-mini-chip { margin-top: 4px; }
.cl-dsh-root .wb-col-verdict { white-space: nowrap; }
.cl-dsh-root .wb-verdict { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; font-weight: 700; padding: 1px 7px; border-radius: 999px; white-space: nowrap; }
.cl-dsh-root .wb-verdict-ok { background: var(--ok-bg); color: var(--ok-fg); }
.cl-dsh-root .wb-verdict-risk { background: var(--danger-soft); color: var(--danger); }
.cl-dsh-root .wb-verdict-unverified { background: var(--warn-bg); color: var(--warn-fg); }
.cl-dsh-root .wb-col-test { min-width: 120px; }
.cl-dsh-root .wb-testidea { font-size: 11px; color: var(--fg-2); line-height: 1.6; margin-bottom: 4px; }
.cl-dsh-root .wb-col-verdict .wb-focus-tag { margin-left: 4px; }

/* ===== v1.5.2：项目验收窄栏（容器 ≤560px）把对照表摊成卡片，避免横向滚动 ===== */
.cl-dsh-root .wb-accept-root { container-type: inline-size; }
@container (max-width: 560px) {
  .cl-dsh-root .wb-review-wrap { overflow: visible; border: none; border-radius: 0; background: transparent; }
  .cl-dsh-root .wb-review { display: block; width: 100%; min-width: 0; border-collapse: separate; }
  .cl-dsh-root .wb-review thead { display: none; }
  .cl-dsh-root .wb-review tbody { display: block; width: auto; }
  .cl-dsh-root .wb-review tr { display: block; width: auto; margin: 0 0 8px; padding: 8px 10px; border: 1px solid var(--bd-2); border-radius: 10px; background: var(--bg-1); }
  .cl-dsh-root .wb-review tr:last-child { margin-bottom: 0; }
  .cl-dsh-root .wb-review td { display: block; width: auto; min-width: 0; padding: 3px 0; border-bottom: none; overflow-wrap: anywhere; }
  .cl-dsh-root .wb-review td::before { content: attr(data-label); display: block; font-size: 10.5px; color: var(--fg-3); font-weight: 600; margin-bottom: 2px; }
  .cl-dsh-root .wb-review td.wb-col-req { padding-top: 0; padding-bottom: 5px; }
  .cl-dsh-root .wb-review td.wb-col-req::before { display: none; }
  .cl-dsh-root .wb-review td.wb-col-verdict { white-space: normal; padding-bottom: 5px; }
  .cl-dsh-root .wb-review td.wb-col-test { padding-bottom: 0; }
  .cl-dsh-root .wb-review-row.is-focus td:first-child { box-shadow: none; }
  .cl-dsh-root .wb-review-row.is-focus { border-color: var(--accent); box-shadow: inset 3px 0 0 var(--accent); }
}

/* ===== v1.3.1 起：代码辅助理解三视角（流程/数据/依赖）与验收表格的基础样式 ===== */
.cl-dsh-root .wb-kinds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 7px; margin-bottom: 10px; }
.cl-dsh-root .wb-kind-tab { display: flex; flex-direction: column; align-items: stretch; gap: 2px; min-width: 0; text-align: left; border: 1px solid var(--bd-1); background: var(--bg-2); color: var(--fg-2); border-radius: 11px; padding: 7px 9px 8px; cursor: pointer; font-family: inherit; line-height: 1.45; transition: background 0.15s, border-color 0.15s; }
.cl-dsh-root .wb-kind-tab:hover { border-color: var(--accent); }
.cl-dsh-root .wb-kind-tab-head { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 4px; }
.cl-dsh-root .wb-kind-no { font-size: 12.5px; font-weight: 700; color: var(--accent-strong); }
.cl-dsh-root .wb-kind-name { font-size: 13px; font-weight: 700; color: var(--fg-1); }
.cl-dsh-root .wb-kind-count { margin-left: auto; font-size: 10px; font-weight: 700; padding: 0 5px; border-radius: 999px; background: var(--bg-3); color: var(--fg-3); line-height: 1.7; }
.cl-dsh-root .wb-kind-sub { display: block; font-size: 10px; color: var(--fg-3); line-height: 1.5; word-break: break-word; }
.cl-dsh-root .wb-kind-tab.is-active { border-color: var(--accent); background: var(--accent-soft); box-shadow: 0 0 0 1px var(--accent) inset; }
.cl-dsh-root .wb-kind-tab.is-active .wb-kind-name { color: var(--accent-strong); }
.cl-dsh-root .wb-kind-tab.is-active .wb-kind-count { background: var(--accent); color: #fff; }
.cl-dsh-root .wb-kind-tab.is-empty .wb-kind-no, .cl-dsh-root .wb-kind-tab.is-empty .wb-kind-name, .cl-dsh-root .wb-kind-tab.is-empty .wb-kind-sub { opacity: 0.55; }
.cl-dsh-root .wb-kind-tab.is-empty.is-active { border-style: dashed; background: var(--bg-2); box-shadow: none; }
.cl-dsh-root .wb-kind-tab.is-empty.is-active .wb-kind-count { background: var(--bg-3); color: var(--fg-2); }
.cl-dsh-root .wb-kind-head { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 8px; margin: 0 0 8px; }
.cl-dsh-root .wb-kind-badge { flex-shrink: 0; display: inline-flex; align-items: center; font-size: 11px; font-weight: 700; padding: 2px 9px; border-radius: 999px; background: var(--accent); color: #fff; white-space: nowrap; line-height: 1.5; }
.cl-dsh-root .wb-kind-head h3 { margin: 0; font-size: 14px; font-weight: 700; line-height: 1.45; color: var(--fg-1); word-break: break-word; }
.cl-dsh-root .wb-subviews { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 8px; }
.cl-dsh-root .wb-subview { border: 1px solid var(--bd-1); background: var(--bg-1); color: var(--fg-2); font-family: inherit; font-size: 12px; font-weight: 600; line-height: 1.5; padding: 4px 10px; border-radius: 8px; cursor: pointer; text-align: left; max-width: 100%; word-break: break-word; }
.cl-dsh-root .wb-subview:hover { border-color: var(--accent); color: var(--accent-strong); }
.cl-dsh-root .wb-subview.is-active { background: var(--accent-soft); border-color: var(--accent); color: var(--accent-strong); box-shadow: 0 0 0 1px var(--accent) inset; }
.cl-dsh-root .wb-kind-empty { padding: 18px 12px; text-align: center; border: 1px dashed var(--bd-1); border-radius: 10px; background: var(--bg-2); color: var(--fg-2); font-size: 12px; line-height: 1.8; word-break: break-word; }
.cl-dsh-root .wb-review-summary { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 2px 4px; margin: 0 0 9px; padding: 5px 10px; border: 1px solid var(--bd-2); border-radius: 9px; background: var(--bg-2); color: var(--fg-2); font-size: 11.5px; font-weight: 600; line-height: 1.6; }
@media (max-width: 480px) {
  .cl-dsh-root .wb-kinds { grid-template-columns: 1fr; }
  .cl-dsh-root .wb-kind-tab { flex-direction: row; align-items: center; flex-wrap: wrap; gap: 2px 6px; }
}

/* ===== v1.4：代码辅助理解 / 项目验收 拆成两个独立标签（共用 helper，各自 root） ===== */
.cl-dsh-root .tab-bar { flex-wrap: wrap; row-gap: 2px; }
.cl-dsh-root .tab-btn { white-space: nowrap; }
.cl-dsh-root .wb-kind-tab { flex-direction: row; align-items: center; flex-wrap: wrap; gap: 2px 4px; }
.cl-dsh-root .wb-kind-tab-head { flex: 1 1 auto; min-width: 0; }
.cl-dsh-root .wb-kind-tab-head .wb-kind-sub { display: inline; font-size: 10.5px; }
.cl-dsh-root .wb-kind-dot { color: var(--fg-3); font-size: 10.5px; }
.cl-dsh-root .wb-accept-head { border-color: rgba(34, 197, 94, 0.36); background: linear-gradient(160deg, rgba(34, 197, 94, 0.14), var(--bg-2) 62%); }
.cl-dsh-root .wb-accept-head .wb-brand { color: #16a34a; }
.cl-dsh-root .wb-review-subviews { margin-bottom: 8px; }
.cl-dsh-root .wb-accept-question { margin: 0 0 9px; }

/* ===== v1.4 全局：聊天输入框下方「启动」入口（不在 .cl-dsh-root 内） ===== */
.cl-start-dock { display: flex; justify-content: center; padding: 4px 0 2px; }
.cl-start-dock-btn { display: inline-flex; align-items: center; justify-content: center; gap: 5px; max-width: 100%; border: 1px solid var(--dsw-alias-border-default, rgba(127, 127, 127, 0.35)); background: var(--dsw-alias-bg-overlay, rgba(127, 127, 127, 0.08)); color: var(--dsw-alias-label-primary, #1f2937); font-family: inherit; font-size: 12px; font-weight: 600; line-height: 1.5; padding: 5px 12px; border-radius: 999px; cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; transition: border-color 0.15s, background 0.15s, color 0.15s; }
.cl-start-dock-btn:hover { border-color: #0d9488; background: rgba(13, 148, 136, 0.14); color: var(--dsw-alias-label-primary, #0f766e); }
.cl-start-dock-btn:active { transform: translateY(0.5px); }

/* ===== v1.4 全局：结果通知弹窗（fixed 右上堆叠，不覆盖 DSH 自带 toast） ===== */
.cl-notice-stack { position: fixed; top: 14px; right: 16px; z-index: 9999; display: flex; flex-direction: column; gap: 8px; pointer-events: none; max-width: 360px; }
.cl-notice { pointer-events: auto; display: flex; gap: 10px; align-items: center; padding: 10px 12px; border-radius: 12px; background: #1f2937; color: #f3f4f6; border: 1px solid rgba(96, 165, 250, 0.55); box-shadow: 0 10px 30px rgba(0, 0, 0, 0.35); animation: cl-notice-in 0.18s ease-out; }
.cl-notice-icon { flex-shrink: 0; font-size: 20px; line-height: 1; }
.cl-notice-main { min-width: 0; flex: 1; display: flex; flex-direction: column; gap: 2px; }
.cl-notice-title { font-size: 13px; font-weight: 700; line-height: 1.5; word-break: break-word; }
.cl-notice-sub { font-size: 11.5px; color: rgba(243, 244, 246, 0.72); line-height: 1.5; word-break: break-word; }
.cl-notice-open { flex-shrink: 0; border: 1px solid rgba(96, 165, 250, 0.6); background: rgba(37, 99, 235, 0.24); color: #eff6ff; font-family: inherit; font-size: 11.5px; font-weight: 700; line-height: 1.5; padding: 4px 9px; border-radius: 8px; cursor: pointer; white-space: nowrap; }
.cl-notice-open:hover { background: rgba(37, 99, 235, 0.42); }
.cl-notice-close { flex-shrink: 0; border: none; background: transparent; color: rgba(243, 244, 246, 0.66); font-size: 16px; line-height: 1; padding: 3px 4px; cursor: pointer; border-radius: 6px; }
.cl-notice-close:hover { color: #fff; background: rgba(255, 255, 255, 0.1); }
@keyframes cl-notice-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }

`;

    function esc(str) {
      return String(str == null ? '' : str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    }

    // ===== v1.3 评审工作台：纯渲染 / 发现汇总 / 消息模板（对齐 CONTRACT 第 3 节） =====
    const WB_OBJ_KIND_LABEL = { ui: '界面', api: '接口', service: '服务', function: '函数', file: '文件', table: '表', store: '存储', external: '外部', other: '其他' };
    const WB_VIEW_KIND_TITLE = { flow: '流程', data: '数据', deps: '依赖', review: '验收' };
    // v1.3.1：流程 / 数据 / 依赖 是「多角度理解代码」的三个固定主视角；验收（review）单独一块。
    const WB_KIND_KEYS = ['flow', 'data', 'deps'];
    const WB_KIND_TABS = [
      { key: 'flow', no: '①', name: '流程', hint: '按什么顺序跑' },
      { key: 'data', no: '②', name: '数据', hint: '读了什么、写了什么' },
      { key: 'deps', no: '③', name: '依赖', hint: '改一处会牵连谁' },
    ];
    const WB_ACT_LABEL = { read: '读', write: '写', create: '增', delete: '删' };
    const WB_EDGE_SYMBOL = { calls: '→', reads: '⇠', writes: '⇢', depends: '⇢', affects: '⇢' };
    const WB_VERDICT_META = {
      ok: { icon: '✅', label: '通过' },
      risk: { icon: '⚠️', label: '有风险' },
      unverified: { icon: '❓', label: '待验证' },
    };

    function wbObjKindKey(kind) {
      const k = String(kind == null ? '' : kind);
      return Object.prototype.hasOwnProperty.call(WB_OBJ_KIND_LABEL, k) ? k : 'other';
    }
    function wbObjKindLabel(kind) { return WB_OBJ_KIND_LABEL[wbObjKindKey(kind)]; }
    function wbViewKindTitle(kind) { const k = String(kind == null ? '' : kind); return WB_VIEW_KIND_TITLE[k] || k || '视图'; }
    function wbViewKindKey(kind) { const k = String(kind == null ? '' : kind); return WB_VIEW_KIND_TITLE[k] ? k : 'unknown'; }
    function wbActLabel(act) { const a = String(act == null ? '' : act); return WB_ACT_LABEL[a] || a || '—'; }
    function wbEdgeKind(kind) { const k = String(kind == null ? '' : kind); return /^(calls|reads|writes|depends|affects)$/.test(k) ? k : 'depends'; }
    function wbVerdictOf(v) { const s = String(v == null ? '' : v); return s === 'ok' || s === 'risk' ? s : 'unverified'; }
    function wbStepId(step, i) { return String(step && step.id != null && String(step.id) !== '' ? step.id : ('s' + ((i || 0) + 1))); }
    function wbEntityId(ent, i) { return String(ent && ent.id != null && String(ent.id) !== '' ? ent.id : ('e' + ((i || 0) + 1))); }
    function wbRowId(row, i) { return String(row && row.id != null && String(row.id) !== '' ? row.id : ('q' + ((i || 0) + 1))); }
    function wbObjLabel(map, id) {
      const oid = String(id == null ? '' : id);
      const o = map && map[oid];
      return String((o && (o.label || o.id)) || oid);
    }
    function wbMiniChipHtml(map, id) {
      const oid = String(id == null ? '' : id);
      if (!oid) return '';
      const obj = map && map[oid];
      if (!obj) return '<span class="wb-mini-chip wb-mini-missing">' + esc(oid) + '</span>';
      return '<button type="button" class="wb-mini-chip" data-wb-object="' + esc(oid) + '" title="' + esc('聚焦对象：' + wbObjLabel(map, oid)) + '">' + esc(wbObjLabel(map, oid)) + '</button>';
    }

    // v1.4.1：无代码项目的「机制参考」判定（老数据没有 basis 时按 title/question 推断）。
    function wbBasisOf(wb) {
      const w = wb && typeof wb === 'object' && !Array.isArray(wb) ? wb : {};
      if (w.basis === 'reference') return 'reference';
      const text = String(w.title || '') + '\n' + String(w.question || '');
      if (text.indexOf('机制参考') >= 0 || text.indexOf('非源码') >= 0) return 'reference';
      return 'code';
    }
    const WB_BASIS_BADGE_TITLE = '没有真实源码：按视频/文档做的机制参考，不编造代码路径与量级';
    function wbBasisBadgeHtml(wb) {
      if (wbBasisOf(wb) !== 'reference') return '';
      return '<span data-cl="wb-basis-badge" class="wb-basis-badge" title="' + esc(WB_BASIS_BADGE_TITLE) + '">机制参考 · 非源码还原</span>';
    }

    // 汇总全部视图里的发现：flow.steps[].risk、data.entities[].ops[].risk、review.rows[verdict !== 'ok']。
    function collectWorkbenchFindings(wb) {
      const out = [];
      const views = wb && Array.isArray(wb.views) ? wb.views : [];
      views.forEach((v) => {
        if (!v || typeof v !== 'object' || v.id == null || String(v.id) === '') return;
        const vid = String(v.id);
        const kind = String(v.kind || '');
        if (kind === 'flow' && Array.isArray(v.steps)) {
          v.steps.forEach((s, i) => {
            if (!s || typeof s !== 'object' || !s.risk) return;
            const sid = wbStepId(s, i);
            out.push({
              key: 'flow|' + vid + '|' + sid,
              type: 'flow', tag: '流程', viewId: vid, stepId: sid,
              title: String(s.label || ('步骤 ' + (i + 1))), desc: String(s.risk), verdict: 'risk',
            });
          });
        } else if (kind === 'data' && Array.isArray(v.entities)) {
          v.entities.forEach((e, ei) => {
            if (!e || typeof e !== 'object' || !Array.isArray(e.ops)) return;
            const eid = wbEntityId(e, ei);
            e.ops.forEach((op, oi) => {
              if (!op || typeof op !== 'object' || !op.risk) return;
              out.push({
                key: 'data|' + vid + '|' + eid + '|' + oi,
                type: 'data', tag: '数据', viewId: vid, entityId: eid, opIndex: oi,
                title: String(e.name || eid), desc: String(op.risk), verdict: 'risk',
              });
            });
          });
        } else if (kind === 'review' && Array.isArray(v.rows)) {
          v.rows.forEach((r, ri) => {
            if (!r || typeof r !== 'object') return;
            const verdict = wbVerdictOf(r.verdict);
            if (verdict === 'ok') return;
            const rid = wbRowId(r, ri);
            out.push({
              key: 'review|' + rid,
              type: 'review', tag: '验收', viewId: vid, rowId: rid,
              title: String(r.requirement || ('验收项 ' + (ri + 1))),
              desc: String(r.process || r.result || ''), verdict,
            });
          });
        }
      });
      return out;
    }

    // v1.4 生成模板：代码辅助理解 / 项目验收 是两个独立模块，各自只更新自己的视图（与 CONTRACT B2 逐字对齐）。
    function buildCodePrompt(lesson) {
      const title = String((lesson && lesson.title) || '未命名课程');
      const id = String((lesson && lesson.lessonId) || '');
      return '【生成代码辅助理解】请为《' + title + '》（lessonId: ' + id + '）生成/更新代码辅助理解工作台：先看真实代码与测试，从「流程 / 数据 / 依赖」中选出最能讲清这份代码的 1–3 个视角（不必硬凑满三个；只更新 flow / data / deps 视图，不要生成或改动 review 视图）；共用一组业务对象，每个视角聚焦一个问题；流程步骤说清顺序与读/写/风险，数据写清读写与已知范围量级（不知道写「待确认」），依赖只留真实影响关系；调用 custom_learning_workbench 写回。';
    }

    function buildAcceptPrompt(lesson) {
      const title = String((lesson && lesson.title) || '未命名课程');
      const id = String((lesson && lesson.lessonId) || '');
      return '【生成项目验收】请为《' + title + '》（lessonId: ' + id + '）生成/更新项目验收：先看真实代码、测试与已有代码辅助理解，输出 review 视图（需求｜结果等价｜过程等价｜判定 ok/risk/unverified｜建议测试）；区分「结果对」和「过程对」，把结果看起来对但过程有问题的标 risk 并给 testIdea；调用 custom_learning_workbench 写回（只更新 review 视图）。';
    }

    // 单条补测试：与 CONTRACT 3.3 逐字对齐。
    function buildWorkbenchTestMessage(lessonId, f) {
      const finding = f || {};
      const verdict = wbVerdictOf(finding.verdict);
      const desc = String(finding.desc || '（未填写问题描述）');
      return '【项目验收·补测试】lessonId=' + String(lessonId == null ? '' : lessonId) + '；发现：' + String(finding.title || '未命名发现') + ' → ' + desc + '（判定：' + verdict + '）。请把它变成一条自动化测试/验证要求并补进项目（能跑就跑）；完成后更新这课的 workbench 对应条目与验收判定。';
    }

    // 汇总补测试：≤10 条，每条一行「1. [流程] …」，仍以「请把它们变成…更新…」结尾。
    function buildWorkbenchTestAllMessage(lessonId, findings) {
      const list = (Array.isArray(findings) ? findings : []).slice(0, 10);
      const lines = list.map((f, i) => {
        const verdict = wbVerdictOf(f && f.verdict);
        return (i + 1) + '. [' + String((f && f.tag) || '发现') + '] ' + String((f && f.title) || '未命名发现') + ' → ' + String((f && f.desc) || '（未填写问题描述）') + '（判定：' + verdict + '）';
      });
      return '【项目验收·补测试】lessonId=' + String(lessonId == null ? '' : lessonId) + '；发现：\n' + lines.join('\n') + '\n请把它们变成一条自动化测试/验证要求并补进项目（能跑就跑）；完成后更新这课的 workbench 对应条目与验收判定。';
    }

    // v1.4：两个模块各自空态（没有 code 视图 / 没有 review 视图）。
    function renderWbCodeEmptyState(lesson) {
      const hasLesson = !!(lesson && lesson.lessonId);
      return '<div class="wb-empty">'
        + '<div class="wb-empty-icon">🧭</div>'
        + wbBasisBadgeHtml(lesson && lesson.workbench)
        + '<h2>代码辅助理解</h2>'
        + '<p class="wb-empty-desc">把同一份代码从流程 / 数据 / 依赖三个视角摊开；和「项目验收」是两个独立模块，不看验收也能用。没有源码也可以：会按视频/资料做「机制参考」，不编造代码路径和量级。</p>'
        + (hasLesson
          ? '<div class="wb-empty-lesson">当前课程：' + esc(lesson.title || lesson.lessonId || '未命名课程') + '</div>'
          : '<div class="wb-empty-lesson">还没有打开课程 — 先在左侧让 AI 用「定制化学习」拆解一个项目。</div>')
        + '<div class="wb-empty-actions"><button data-cl="wb-generate-code" class="btn btn-primary" type="button">让 AI 生成代码辅助理解</button></div>'
        + '</div>';
    }

    function renderWbAcceptEmptyState(lesson) {
      const hasLesson = !!(lesson && lesson.lessonId);
      const findings = collectWorkbenchFindings(lesson && lesson.workbench);
      return '<div class="wb-empty">'
        + '<div class="wb-empty-icon">✅</div>'
        + wbBasisBadgeHtml(lesson && lesson.workbench)
        + '<h2>项目验收</h2>'
        + '<p class="wb-empty-desc">独立模块，按需使用：结果等价看测试/现象，过程等价看实现方式。不点「补测试」就不会动项目测试。没有源码时只按已有资料给判断。</p>'
        + (hasLesson
          ? '<div class="wb-empty-lesson">当前课程：' + esc(lesson.title || lesson.lessonId || '未命名课程') + '</div>'
          : '<div class="wb-empty-lesson">还没有打开课程 — 先在左侧让 AI 用「定制化学习」拆解一个项目。</div>')
        + '<div class="wb-empty-actions"><button data-cl="wb-generate-accept" class="btn btn-primary" type="button">✅ 让 AI 生成项目验收</button></div>'
        + '</div>'
        // v1.4.1：没有 review 视图时，流程/数据 risk 仍要在项目验收里能逐条/全部补测试。
        + (findings.length ? wbRisksHtml(findings) : '');
    }

    function renderWbObjectDetail(objects, map, focus) {
      const obj = focus ? map[focus] : null;
      let inner;
      if (!objects.length) {
        inner = '<div class="wb-obj-empty muted-text">这个工作台还没有业务对象；AI 生成时会从真实代码里挑出关键对象。</div>';
      } else if (!obj) {
        inner = '<div class="wb-obj-empty muted-text">点上方任意业务对象，查看它的说明和关联文件。</div>';
      } else {
        const files = Array.isArray(obj.files) ? obj.files.filter((f) => f && f.uri) : [];
        inner = '<div class="wb-obj-head">'
          + '<span class="wb-obj-title">' + esc(obj.label || String(obj.id)) + '</span>'
          + '<span class="wb-kind-pill" title="' + esc('对象类型：' + wbObjKindKey(obj.kind) + '（' + wbObjKindLabel(obj.kind) + '）') + '">' + esc(wbObjKindLabel(obj.kind)) + '</span>'
          + '<span class="wb-obj-id">' + esc(String(obj.id)) + '</span>'
          + '</div>'
          + '<div class="wb-obj-desc">' + esc(obj.detail || '（还没有填写说明）') + '</div>'
          + (files.length
            ? '<div class="wb-obj-files">' + files.map((f) => {
              const uri = String(f.uri);
              const label = String(f.label || uri);
              return '<button type="button" class="file-link-btn" data-open-file="' + esc(uri) + '" data-file-label="' + esc(label) + '" title="' + esc(uri) + '">📄 ' + esc(label) + '</button>';
            }).join('') + '</div>'
            : '<div class="wb-obj-files-empty muted-text">这个对象还没有关联文件。</div>');
      }
      return '<div data-cl="wb-object-detail" class="wb-object-detail">' + inner + '</div>';
    }

    function renderWbViewBody(view, map, focus) {
      if (!view || typeof view !== 'object') return '<div class="wb-empty-view"><div class="muted-text">还没有选择视图。</div></div>';
      const kind = String(view.kind || '');
      if (kind === 'flow') return renderWbFlow(view, map, focus);
      if (kind === 'data') return renderWbData(view, map, focus);
      if (kind === 'deps') return renderWbDeps(view, map, focus);
      if (kind === 'review') return renderWbReview(view, map, focus);
      return '<div class="wb-empty-view"><div class="muted-text">不支持的视图类型：' + esc(kind || '未知') + '</div></div>';
    }

    function renderWbFlow(view, map, focus) {
      const vid = String(view.id);
      const steps = Array.isArray(view.steps) ? view.steps : [];
      if (!steps.length) return '<div class="wb-empty-view"><div class="empty-icon">🧵</div><div class="muted-text">这个流程视图还没有步骤。</div></div>';
      return '<div class="wb-flow">' + steps.map((s, i) => {
        if (!s || typeof s !== 'object') return '';
        const sid = wbStepId(s, i);
        const objId = s.objectId != null ? String(s.objectId) : '';
        const focused = !!objId && objId === focus;
        const reads = Array.isArray(s.reads) ? s.reads.filter((x) => x != null && String(x) !== '') : [];
        const writes = Array.isArray(s.writes) ? s.writes.filter((x) => x != null && String(x) !== '') : [];
        const risk = String(s.risk || '');
        return '<div class="wb-step' + (focused ? ' is-focus' : '') + '" data-wb-step="' + esc(sid) + '">'
          + '<div class="wb-step-head">'
          + '<span class="wb-step-no">' + (i + 1) + '</span>'
          + '<span class="wb-step-label">' + esc(s.label || ('步骤 ' + (i + 1))) + '</span>'
          + (objId ? wbMiniChipHtml(map, objId) : '')
          + (focused ? '<span class="wb-focus-tag">聚焦</span>' : '')
          + '</div>'
          + (s.detail ? '<div class="wb-step-detail">' + esc(s.detail) + '</div>' : '')
          + ((reads.length || writes.length)
            ? '<div class="wb-step-io">'
              + reads.map((x) => '<span class="wb-io wb-io-read"><span class="wb-io-act">读</span><span class="wb-io-val">' + esc(x) + '</span></span>').join('')
              + writes.map((x) => '<span class="wb-io wb-io-write"><span class="wb-io-act">写</span><span class="wb-io-val">' + esc(x) + '</span></span>').join('')
              + '</div>'
            : '')
          + (risk
            ? '<div class="wb-risk-line"><span class="wb-risk-text">⚠️ ' + esc(risk) + '</span></div>'
            : '')
          + '</div>';
      }).join('') + '</div>';
    }

    function renderWbData(view, map, focus) {
      const vid = String(view.id);
      const entities = Array.isArray(view.entities) ? view.entities : [];
      if (!entities.length) return '<div class="wb-empty-view"><div class="empty-icon">🗄️</div><div class="muted-text">这个数据视图还没有实体。</div></div>';
      return '<div class="wb-data">' + entities.map((e, ei) => {
        if (!e || typeof e !== 'object') return '';
        const eid = wbEntityId(e, ei);
        const objId = e.objectId != null ? String(e.objectId) : '';
        const focused = !!objId && objId === focus;
        const ops = Array.isArray(e.ops) ? e.ops : [];
        const store = String(e.store || '');
        return '<div class="wb-entity' + (focused ? ' is-focus' : '') + '" data-wb-entity="' + esc(eid) + '">'
          + '<div class="wb-entity-head">'
          + '<span class="wb-entity-name">' + esc(e.name || eid) + '</span>'
          + (store ? '<span class="wb-store-tag">store：' + esc(store) + '</span>' : '')
          + (objId ? wbMiniChipHtml(map, objId) : '')
          + (focused ? '<span class="wb-focus-tag">聚焦</span>' : '')
          + '</div>'
          + '<div class="wb-ops">'
          + (ops.length ? ops.map((op, oi) => {
            if (!op || typeof op !== 'object') return '';
            const act = String(op.act || '');
            const actCls = /^(read|write|create|delete)$/.test(act) ? act : 'other';
            const risk = String(op.risk || '');
            return '<div class="wb-op wb-op-' + actCls + (risk ? ' has-risk' : '') + '" data-wb-op="' + oi + '">'
              + '<div class="wb-op-main">'
              + '<span class="wb-act wb-act-' + actCls + '">' + esc(wbActLabel(act)) + '</span>'
              + '<span class="wb-op-where">' + esc(op.where || '（未写 where）') + '</span>'
              + (op.scope ? '<span class="wb-kv"><em>scope</em>' + esc(op.scope) + '</span>' : '')
              + (op.scale ? '<span class="wb-kv"><em>scale</em>' + esc(op.scale) + '</span>' : '')
              + '</div>'
              + (risk ? '<div class="wb-risk-line"><span class="wb-risk-text">⚠️ ' + esc(risk) + '</span></div>' : '')
              + '</div>';
          }).join('') : '<div class="muted-text wb-ops-empty">没有记录读写操作。</div>')
          + '</div>'
          + '</div>';
      }).join('') + '</div>';
    }

    function renderWbDeps(view, map, focus) {
      const nodesRaw = Array.isArray(view.nodes) ? view.nodes : [];
      const nodes = [];
      nodesRaw.forEach((n) => { const s = n == null ? '' : String(n); if (s && nodes.indexOf(s) < 0) nodes.push(s); });
      const edges = (Array.isArray(view.edges) ? view.edges : []).filter((e) => e && typeof e === 'object' && e.from != null && e.to != null);
      const pairKey = (from, to) => String(from) + '\u0001' + String(to);
      const byPair = {};
      edges.forEach((e) => {
        const k = pairKey(e.from, e.to);
        if (!byPair[k]) byPair[k] = [];
        byPair[k].push(e);
      });
      let html = '';
      if (nodes.length) {
        html += '<div class="wb-matrix-wrap"><table class="wb-matrix"><thead><tr>'
          + '<th class="wb-matrix-corner">从 ↓ / 到 →</th>'
          + nodes.map((n) => '<th class="wb-matrix-col' + (n === focus ? ' is-focus' : '') + '">' + wbMiniChipHtml(map, n) + '</th>').join('')
          + '</tr></thead><tbody>'
          + nodes.map((row) => {
            const rowFocus = row === focus;
            return '<tr class="wb-matrix-row' + (rowFocus ? ' is-focus' : '') + '">'
              + '<th class="wb-matrix-rowhead' + (rowFocus ? ' is-focus' : '') + '">' + wbMiniChipHtml(map, row) + '</th>'
              + nodes.map((col) => {
                const list = byPair[pairKey(row, col)] || [];
                const colFocus = col === focus;
                return '<td class="wb-matrix-cell' + (list.length ? ' has-edge' : '') + ((rowFocus || colFocus) ? ' is-focus' : '') + '">'
                  + (list.length ? list.map((e) => {
                    const kind = wbEdgeKind(e.kind);
                    const label = String(e.label || '');
                    const text = label || WB_EDGE_SYMBOL[kind] || '→';
                    return '<span class="wb-matrix-edge wb-edge-kind-' + kind + '" title="' + esc(wbObjLabel(map, row) + ' → ' + wbObjLabel(map, col) + '（' + kind + (label ? ' / ' + label : '') + '）') + '">' + esc(text) + '</span>';
                  }).join('') : '<span class="wb-matrix-none">·</span>')
                  + '</td>';
              }).join('')
              + '</tr>';
          }).join('')
          + '</tbody></table></div>';
      } else {
        html += '<div class="wb-empty-view"><div class="muted-text">这个依赖视图还没有节点。</div></div>';
      }
      html += '<div class="wb-edge-list"><div class="wb-block-label">🔗 连接 <span class="wb-block-hint">from → to（kind / label）</span></div>';
      if (edges.length) {
        html += edges.map((e) => {
          const kind = wbEdgeKind(e.kind);
          const label = String(e.label || '');
          return '<div class="wb-edge-item">'
            + '<span class="wb-edge-from">' + esc(wbObjLabel(map, e.from)) + '</span>'
            + '<span class="wb-edge-arrow">→</span>'
            + '<span class="wb-edge-to">' + esc(wbObjLabel(map, e.to)) + '</span>'
            + '<span class="wb-edge-meta">（' + esc(kind + (label ? ' / ' + label : '')) + '）</span>'
            + '</div>';
        }).join('');
      } else {
        html += '<div class="muted-text">还没有连接关系。</div>';
      }
      html += '</div>';
      return '<div class="wb-deps">' + html + '</div>';
    }

    function renderWbReview(view, map, focus) {
      const rows = Array.isArray(view.rows) ? view.rows : [];
      if (!rows.length) return '<div class="wb-empty-view"><div class="empty-icon">✅</div><div class="muted-text">这个验收视图还没有对照行。</div></div>';
      return '<div class="wb-review-wrap"><table class="wb-review"><thead><tr>'
        + '<th class="wb-col-req">需求</th><th class="wb-col-result">结果等价</th><th class="wb-col-process">过程等价</th><th class="wb-col-verdict">判定</th><th class="wb-col-test">建议测试</th>'
        + '</tr></thead><tbody>'
        + rows.map((r, ri) => {
          if (!r || typeof r !== 'object') return '';
          const rid = wbRowId(r, ri);
          const verdict = wbVerdictOf(r.verdict);
          const meta = WB_VERDICT_META[verdict];
          const objId = r.objectId != null ? String(r.objectId) : '';
          const focused = !!objId && objId === focus;
          const needTest = verdict !== 'ok';
          return '<tr class="wb-review-row wb-review-' + verdict + (focused ? ' is-focus' : '') + '" data-wb-row="' + esc(rid) + '">'
            + '<td class="wb-col-req" data-label="需求"><div class="wb-req-text">' + esc(r.requirement || ('验收项 ' + (ri + 1))) + '</div>' + (objId ? wbMiniChipHtml(map, objId) : '') + '</td>'
            + '<td class="wb-col-result" data-label="结果等价">' + esc(r.result || '—') + '</td>'
            + '<td class="wb-col-process" data-label="过程等价">' + esc(r.process || '—') + '</td>'
            + '<td class="wb-col-verdict" data-label="判定"><span class="wb-verdict wb-verdict-' + verdict + '">' + meta.icon + ' ' + meta.label + '</span>' + (focused ? '<span class="wb-focus-tag">聚焦</span>' : '') + '</td>'
            + '<td class="wb-col-test" data-label="建议测试"><div class="wb-testidea">' + esc(r.testIdea || '—') + '</div>'
            + (needTest ? '<button type="button" class="wb-test-btn" data-wb-test="' + esc('review|' + rid) + '" title="让 AI 把这条发现补成自动化测试/验证">🧪 补测试</button>' : '')
            + '</td>'
            + '</tr>';
        }).join('')
        + '</tbody></table></div>';
    }

    // v1.4：代码辅助理解的同一 kind 内多于 1 个视图才出现子切换（按钮只带 data-wb-view，不再混用 data-wb-kind）。
    function wbSubviewsHtml(list, activeId) {
      if (!Array.isArray(list) || list.length <= 1) return '';
      return '<div data-cl="wb-subviews" class="wb-subviews">'
        + list.map((v) => {
          const id = String(v.id);
          const label = String(v.title || wbViewKindTitle(v.kind));
          return '<button type="button" class="wb-subview' + (id === activeId ? ' is-active' : '') + '" data-wb-view="' + esc(id) + '" title="' + esc(label) + '">' + esc(label) + '</button>';
        }).join('')
        + '</div>';
    }

    // v1.4：项目验收的 review 子视图（独立 data-cl / data-wb-review-view，与代码辅助理解的 wbView 互不影响）。
    function wbReviewSubviewsHtml(list, activeId) {
      if (!Array.isArray(list) || list.length <= 1) return '';
      return '<div data-cl="wb-review-subviews" class="wb-subviews wb-review-subviews">'
        + list.map((v) => {
          const id = String(v.id);
          const label = String(v.title || wbViewKindTitle(v.kind));
          return '<button type="button" class="wb-subview' + (id === activeId ? ' is-active' : '') + '" data-wb-review-view="' + esc(id) + '" title="' + esc(label) + '">' + esc(label) + '</button>';
        }).join('')
        + '</div>';
    }

    // 验收判定计数：从当前 review 视图的 rows 里数 ok / risk / unverified。
    function wbReviewSummaryHtml(view) {
      const rows = view && Array.isArray(view.rows) ? view.rows : [];
      let ok = 0, risk = 0, unverified = 0;
      rows.forEach((r) => {
        if (!r || typeof r !== 'object') return;
        const verdict = wbVerdictOf(r.verdict);
        if (verdict === 'ok') ok += 1;
        else if (verdict === 'risk') risk += 1;
        else unverified += 1;
      });
      return '<div data-cl="wb-review-summary" class="wb-review-summary">✅ ok ' + ok + ' · ⚠️ risk ' + risk + ' · ❓ 未验证 ' + unverified + '</div>';
    }

    // 发现汇总：只在项目验收模块渲染（代码辅助理解不放 wb-risks）；findings 仍是 collectWorkbenchFindings(wb) 全量。
    // v1.4.1：每条发现带自己的「🧪 补测试」（data-wb-test="<finding.key>"），代码辅助理解里不再出现测试按钮。
    function wbRisksHtml(findings) {
      const list = Array.isArray(findings) ? findings : [];
      let html = '<div data-cl="wb-risks" class="wb-risks' + (list.length ? ' has-risks' : '') + '">'
        + '<div class="wb-risks-main"><span class="wb-risks-title">' + (list.length ? '⚠️ 发现 ' + list.length + ' 条' : '暂未标出风险') + '</span>'
        + (list.length ? '<span class="wb-risks-hint">来自流程 risk、数据 risk 与验收非 ok 项</span>' : '<span class="wb-risks-hint">验收为 ok 需结果与过程都有依据</span>') + '</div>'
        + (list.length ? '<button type="button" data-cl="wb-test-all" class="btn btn-accent btn-sm wb-test-all">🧪 让 AI 补测试/验证</button>' : '')
        + '</div>';
      if (list.length) {
        html += '<div data-cl="wb-findings-list" class="wb-findings-list">'
          + list.map((f) => {
            const item = f && typeof f === 'object' ? f : {};
            const key = String(item.key == null ? '' : item.key);
            const title = String(item.title || '未命名发现');
            const desc = String(item.desc || '');
            return '<div class="wb-finding-item" data-finding-key="' + esc(key) + '">'
              + '<span class="wb-finding-tag">' + esc(item.tag || '发现') + '</span>'
              + '<div class="wb-finding-body">'
              + '<div class="wb-finding-head"><strong class="wb-finding-title">' + esc(title) + '</strong></div>'
              + (desc ? '<div class="wb-finding-desc">' + esc(desc) + '</div>' : '')
              + '</div>'
              + '<button type="button" class="wb-test-btn" data-wb-test="' + esc(key) + '" title="' + esc('让 AI 把「' + title + '」这条发现补成自动化测试/验证') + '">🧪 补测试</button>'
              + '</div>';
          }).join('')
          + '</div>';
      }
      return html;
    }

    // v1.4：代码辅助理解（flow / data / deps 三视角 + 共享业务对象；不渲染验收汇总与补测试总按钮）。
    function renderWbCodeHtml(ctx) {
      const wb = (ctx && ctx.wb) || {};
      const objects = Array.isArray(ctx && ctx.objects) ? ctx.objects : [];
      const view = ctx && ctx.view;
      const focus = String((ctx && ctx.focus) || '');
      const kind = (ctx && WB_KIND_KEYS.indexOf(ctx.kind) >= 0) ? ctx.kind : 'flow';
      const kindViews = Array.isArray(ctx && ctx.kindViews) ? ctx.kindViews : [];
      const kindCounts = (ctx && ctx.kindCounts) || {};
      const map = {};
      objects.forEach((o) => { map[String(o.id)] = o; });
      const vid = String(view && view.id != null ? view.id : '');
      const question = String(wb.question || '');
      const viewQuestion = String((view && view.question) || '');
      const countOf = (k) => Number(kindCounts[k]) || 0;
      let html = '<div class="wb-head">'
        + '<div class="wb-head-main">'
        + '<div class="wb-title-row"><span class="wb-brand">🧭 代码辅助理解</span><h2 data-cl="wb-title" class="wb-title">' + esc(wb.title || '代码辅助理解') + '</h2>' + wbBasisBadgeHtml(wb) + '</div>'
        + '<p data-cl="wb-question" class="wb-question' + (question ? '' : ' hidden') + '">' + esc(question) + '</p>'
        + '<div class="wb-meta">流程 ' + countOf('flow') + ' / 数据 ' + countOf('data') + ' / 依赖 ' + countOf('deps') + ' · ' + objects.length + ' 个业务对象 · <span class="wb-meta-focus">当前聚焦：' + esc(focus ? wbObjLabel(map, focus) : '未选择') + '</span></div>'
        + '</div>'
        + '<button type="button" data-cl="wb-refresh-code" class="btn btn-secondary btn-sm wb-refresh">🔄 让 AI 更新代码辅助理解</button>'
        + '</div>';
      // 共享业务对象条 + 对象详情（data-open-file 文件按钮沿用）
      html += '<div class="wb-objects-block">'
        + '<div class="wb-block-label">🎯 业务对象 <span class="wb-block-hint">聚焦后跨视角保持一致</span></div>'
        + '<div data-cl="wb-objects" class="wb-objects">'
        + (objects.length ? objects.map((o) => {
          const oid = String(o.id);
          return '<button type="button" data-wb-object="' + esc(oid) + '" class="wb-obj-chip' + (oid === focus ? ' is-active' : '') + '" title="' + esc(o.detail || o.label || oid) + '">'
            + '<span class="wb-obj-chip-label">' + esc(o.label || oid) + '</span>'
            + '<span class="wb-obj-chip-kind">' + esc(wbObjKindLabel(o.kind)) + '</span>'
            + '</button>';
        }).join('') : '<span class="muted-text">这个工作台还没有业务对象。</span>')
        + '</div>'
        + '</div>';
      html += renderWbObjectDetail(objects, map, focus);
      // 三个固定主视角：流程 / 数据 / 依赖
      html += '<div data-cl="wb-kinds" class="wb-kinds" role="tablist" aria-label="代码辅助理解的视角">'
        + WB_KIND_TABS.map((k) => {
          const n = countOf(k.key);
          const active = k.key === kind;
          return '<button type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" data-wb-kind="' + k.key + '" class="wb-kind-tab' + (active ? ' is-active' : '') + (n > 0 ? '' : ' is-empty') + '" title="' + esc(k.no + ' ' + k.name + ' · ' + k.hint) + '">'
            + '<span class="wb-kind-tab-head"><span class="wb-kind-no">' + k.no + '</span> <span class="wb-kind-name">' + k.name + '</span><span class="wb-kind-dot"> · </span><span class="wb-kind-sub">' + k.hint + '</span><span class="wb-kind-count">' + n + '</span></span>'
            + '</button>';
        }).join('')
        + '</div>';
      if (kindViews.length) {
        const kindName = wbViewKindTitle(kind);
        html += '<div data-cl="wb-kind-head" class="wb-kind-head">'
          + '<span class="wb-kind-badge">' + esc(kindName) + '</span>'
          + '<h3>' + esc((view && view.title) || kindName) + '</h3>'
          + '</div>';
        html += wbSubviewsHtml(kindViews, vid);
        html += '<div data-cl="wb-view-question" class="wb-view-question' + (viewQuestion ? '' : ' hidden') + '">' + esc(viewQuestion) + '</div>';
        html += '<div data-cl="wb-view-body" class="wb-view-body wb-kind-' + wbViewKindKey(view && view.kind) + '">'
          + renderWbViewBody(view, map, focus)
          + '</div>';
      } else {
        html += '<div data-cl="wb-kind-empty" class="wb-kind-empty">还没有「' + esc(wbViewKindTitle(kind)) + '」视角的内容 — 点右上角「让 AI 更新代码辅助理解」让它补上。</div>';
      }
      return html;
    }

    // v1.4：项目验收（review 视图 + 判定统计 + 发现汇总 + 补测试；不渲染对象条与 kind 标签）。
    function renderWbAcceptHtml(ctx) {
      const wb = (ctx && ctx.wb) || {};
      const objects = Array.isArray(ctx && ctx.objects) ? ctx.objects : [];
      const view = ctx && ctx.view;
      const focus = String((ctx && ctx.focus) || '');
      const findings = Array.isArray(ctx && ctx.findings) ? ctx.findings : [];
      const reviewViews = Array.isArray(ctx && ctx.reviewViews) ? ctx.reviewViews : [];
      const map = {};
      objects.forEach((o) => { map[String(o.id)] = o; });
      const vid = String(view && view.id != null ? view.id : '');
      const question = String(wb.question || '');
      const viewQuestion = String((view && view.question) || '');
      const acceptQuestion = viewQuestion || question;
      let html = '<div class="wb-head wb-accept-head">'
        + '<div class="wb-head-main">'
        + '<div class="wb-title-row"><span class="wb-brand">✅ 项目验收</span><h2 data-cl="wb-accept-title" class="wb-title">项目验收</h2>' + wbBasisBadgeHtml(wb) + '</div>'
        + '</div>'
        + '<button type="button" data-cl="wb-refresh-accept" class="btn btn-secondary btn-sm wb-refresh">🔄 让 AI 更新项目验收</button>'
        + '</div>';
      html += wbReviewSubviewsHtml(reviewViews, vid);
      html += '<div data-cl="wb-accept-question" class="wb-view-question wb-accept-question' + (acceptQuestion ? '' : ' hidden') + '">' + esc(acceptQuestion) + '</div>';
      html += wbReviewSummaryHtml(view);
      html += wbRisksHtml(findings);
      html += '<div data-cl="wb-accept-body" class="wb-view-body wb-kind-review">'
        + renderWbReview(view, map, focus)
        + '</div>';
      return html;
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
    function ymdStamp(d) {
      const x = d || new Date();
      const p = (n) => String(n).padStart(2, '0');
      return String(x.getFullYear()) + p(x.getMonth() + 1) + p(x.getDate());
    }
    function fmtShortTime(iso) {
      if (!iso) return '—';
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return '—';
      const p = (n) => String(n).padStart(2, '0');
      return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
    }
    // 通用 JSON 下载：Blob + a[download] + revoke（画像导出 / 课程包导出共用）。
    function downloadJson(fileName, obj) {
      const name = String(fileName || 'data.json');
      const text = JSON.stringify(obj, null, 2);
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      a.style.display = 'none';
      a.setAttribute('data-cl-download', name);
      document.body.appendChild(a);
      try { a.click(); } catch { /* ignore */ }
      setTimeout(() => {
        try { if (a.parentNode) a.parentNode.removeChild(a); } catch { /* ignore */ }
        try { URL.revokeObjectURL(url); } catch { /* ignore */ }
      }, 600);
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
      const pendingStartId = d.pendingStart && d.pendingStart.id ? d.pendingStart.id : '';
      // v1.5.0：框架摘要也进签名，否则新建/改名/删除框架后不刷新开始页 chips 与管理列表。
      let frameworks = '';
      try {
        frameworks = Array.isArray(d.frameworks)
          ? d.frameworks.map((f) => {
            if (!f || typeof f !== 'object') return '';
            return [f.id || '', f.name || '', f.icon || '', f.description || '', f.subjectKind || '', f.defaultDepth || '', f.builtin ? '1' : '0'].join(':');
          }).filter(Boolean).join(',')
          : '';
      } catch { frameworks = ''; }
      // v1.5.1：学习信号（usageStats）进签名，统计变化后知识地图行也会重绘。
      let usage = '';
      try { usage = d.usageStats && typeof d.usageStats === 'object' ? JSON.stringify(d.usageStats) : ''; } catch { usage = ''; }
      return [lessonId, lessonUpdated, idx, draft, stats, settings, pendingStartId, frameworks, usage].join('|');
    }
    // 查词消息模板：逐字对齐 CONTRACT 4.2（供 skill 识别，不要随意改标点/空格）。
    function buildTermMessage(lessonId, items, opts) {
      const lines = [];
      lines.push('【术语点查】lessonId=' + lessonId);
      lines.push('结合下面的语境，用简明直白的中文解释这些词（一般 1–3 句，复杂词可略展开），并调用 custom_learning_explain_terms 一次写回；scope 字段原样带回：');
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
        + '只把这一块展开成直白易读的正文（短卡片好读，一般 80–160 字；需要讲透时可适当展开或分点，按需配 visualSteps / keyPoints），调用 custom_learning_update_section 写回；其他模块不要动，不要在对话里复述正文。';
    }
    const AI_COMPACT_MESSAGE = '【画像精简】请读取当前知识地图，把重复/冗余的条目合并、压缩表述（不得删事实、不得改来源），再调用 custom_learning_propose_profile 生成草稿；不要直接修改档案，等我在右侧「知识地图」确认。';
    const INFER_PROFILE_MESSAGE = '【画像推断】只把我本人在对话里发出的内容当作能力证据：我粘贴/转发的文档、代码、课件、别人的话，以及你的回答、工具结果都不算。推断技能/已掌握/待补/项目；每条给 confidence(low/medium/high)、evidence（我的原话 ≤60 字）、basis(self/pasted/ai)。只调用 custom_learning_propose_profile 生成草稿，不要调用 update_profile，等我在右侧「知识地图」确认。';
    // v1.4.1：知识地图整理触发阈值（与 store lib/profile.js DEFAULT_THRESHOLDS 保持一致）。
    const DEFAULT_THRESHOLDS = { skills: 30, projects: 30, sources: 40, mastered: 60, weaknesses: 20, habits: 15, history: 50, profileBytes: 8000 };
    const PF_THRESHOLD_FIELDS = [
      { key: 'skills', label: '技能' },
      { key: 'projects', label: '项目' },
      { key: 'sources', label: '资料' },
      { key: 'mastered', label: '已掌握' },
      { key: 'weaknesses', label: '薄弱点' },
      { key: 'habits', label: '接受习惯' },
      { key: 'history', label: '历史' },
      { key: 'profileBytes', label: '画像上限（字节）' },
    ];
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
      {
        key: 'habits', label: '接受习惯',
        current: (p) => (Array.isArray(p.habits) ? p.habits : []),
        norm: (x) => String(x || '').trim(),
        labelOf: (x) => String(x || ''),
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
        '        <button data-cl="btn-versions" class="btn-mode hidden" type="button" title="版本历史">🕘 版本</button>' +
        '        <button data-cl="btn-branch" class="btn-mode hidden" type="button" title="分支树">🌿 分支</button>' +
        '      </div>' +
        '    </div>' +
        '    <nav class="tab-bar">' +
        '      <button class="tab-btn active" data-tab="reader" type="button">📖 学习画板</button>' +
        '      <button class="tab-btn" data-tab="tree" type="button">🌳 学习树地图 <span data-cl="tree-count" class="tab-count">0</span></button>' +
        '      <button class="tab-btn" data-tab="profile" type="button">🧠 知识地图</button>' +
        '      <button class="tab-btn" data-tab="code" type="button">🧭 代码辅助理解</button>' +
        '      <button class="tab-btn" data-tab="accept" type="button">✅ 项目验收 <span data-cl="wb-risk-badge" class="tab-count hidden"></span></button>' +
        '    </nav>' +
        '  </header>' +
        '  <div data-cl="versions-panel" class="side-panel versions-panel hidden"></div>' +
        '  <div data-cl="branch-panel" class="side-panel branch-panel hidden"></div>' +
        '  <main class="app-main">' +
        '    <section data-cl="tab-reader">' +
        '      <div data-cl="start-prompt" class="start-prompt hidden"></div>' +
        '      <div data-cl="reader-empty" class="empty-state">' +
        '        <div class="empty-icon">🗺️</div>' +
        '        <h2>「定制化学习」已就绪</h2>' +
        '        <p class="empty-desc">选一种方式开始：上课 / 只参考画像直接答 / 先整理知识地图。点下面的按钮，或在左侧说你想学什么。<br>选好深度与框架，课程会在右侧打开：30 秒客户推介页 → 逐块精读 → 轻重划词 → 复述双图对比。</p>' +
        '        <div data-cl="start-modes" class="start-mode-row">' +
        '          <button type="button" class="start-mode-btn active" data-start-mode="course" aria-pressed="true">🎓 定制化课程<span class="start-mode-sub">系统拆解 · 生成到右侧</span></button>' +
        '          <button type="button" class="start-mode-btn" data-start-mode="direct" aria-pressed="false">💬 画像直答<span class="start-mode-sub">只参考画像 · 直接对话回答</span></button>' +
        '          <button type="button" class="start-mode-btn" data-start-mode="profile" aria-pressed="false">🧠 整理知识地图<span class="start-mode-sub">总结成草稿 · 审核后入库</span></button>' +
        '        </div>' +
        '        <div class="empty-actions">' +
        '          <button data-cl="btn-start" class="btn btn-primary" type="button">🚀 开始学习</button>' +
        '          <button data-cl="btn-go-profile" class="btn btn-secondary" type="button">先建我的知识地图</button>' +
        '        </div>' +
        '        <details data-cl="start-advanced" class="start-advanced">' +
        '          <summary data-cl="start-adv-summary" class="start-adv-summary">当前：🧭 项目拆解 · L2 通俗 · 完整版 — 展开调整</summary>' +
        '        <div data-cl="start-course-opts" class="start-course-opts">' +
        '          <div class="start-fw-row"><span class="start-opt-label">学习框架</span><div data-cl="start-frameworks" class="start-fw-chips"></div></div>' +
        '          <div data-cl="start-fw-desc" class="start-fw-desc"></div>' +
        '          <div class="start-fw-manage-row"><button type="button" data-cl="btn-manage-frameworks" class="btn btn-ghost btn-sm">🧩 管理框架</button></div>' +
        '        <div class="start-opts">' +
        '          <div class="start-opt-row"><span class="start-opt-label">本次讲解深度</span><div data-cl="start-depth" class="start-depth-group">' +
        '            <button type="button" class="start-depth-btn" data-start-depth="L1" title="L1 鸟瞰速通版">L1 鸟瞰</button>' +
        '            <button type="button" class="start-depth-btn" data-start-depth="L2" title="L2 原理通俗版">L2 通俗</button>' +
        '            <button type="button" class="start-depth-btn" data-start-depth="L3" title="L3 底层逻辑与取舍版">L3 底层</button>' +
        '            <button type="button" class="start-depth-btn" data-start-depth="L4" title="L4 源码/细节精读版">L4 精读</button>' +
        '          </div></div>' +
        '          <label class="start-skeleton"><input type="checkbox" data-cl="start-skeleton" /> 按需展开版（省 token）</label>' +
        '          <div class="start-skeleton-hint">只先写好开场和主线图解；后面的模块只列标题 + 一句话提纲、不写正文，点「展开这块」再让 AI 补全文。</div>' +
        '        </div>' +
        '        </div>' +
        '        </details>' +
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
        '      <div class="card"><div class="card-header"><h3>🌳 学习树地图</h3><span class="pill-subtle">主干 → 分支一目了然</span></div>' +
        '        <div class="tree-toolbar">' +
        '          <button data-cl="btn-export-package" class="btn btn-secondary btn-sm" type="button">⬇️ 导出当前课程包</button>' +
        '          <button data-cl="btn-import-package" class="btn btn-secondary btn-sm" type="button">⬆️ 导入课程包</button>' +
        '          <input type="file" data-cl="package-import-file" accept=".json,application/json" class="hidden" />' +
        '          <span class="muted-text">课程包 = 可还原可视化课程的 JSON（含笔记/高亮），换环境也能导入。</span>' +
        '        </div>' +
        '        <div data-cl="package-import-preview" class="preview-box package-import-preview hidden"></div>' +
        '        <p class="muted-text small-gap">点任意节点即可跳回对应主课或分支。</p><div class="tree-search-row"><input data-cl="tree-search" data-draft-key="tree-search" class="input tree-search" type="search" placeholder="🔍 搜索课程标题 / 分支来源…" autocomplete="off" /></div></div>' +
        '      <div data-cl="tree-container" class="tree-container"></div>' +
        '    </section>' +
        '    <section data-cl="tab-profile" class="hidden">' +
        '      <div data-cl="profile-attn" class="profile-attn hidden"></div>' +
        '      <div class="card card-hero">' +
        '        <div class="card-header"><h3>✨ 多途径建档 / 补充我的知识</h3><span class="section-badge">先总结 · 再审核</span></div>' +
        '        <p class="muted-text small-gap">自由输入你会什么、粘贴 B 站视频链接或本地课件/项目路径。AI 会先总结草稿给你审核后再写入。</p>' +
        '        <textarea data-cl="multi-source" data-draft-key="pf:multi-source" class="textarea" rows="3" placeholder="例如：会一点 C++，知道函数和指针；刚看完某个 B 站视频或课件…"></textarea>' +
        '        <div class="form-actions" style="margin-top:8px;"><button data-cl="btn-multi-source" class="btn btn-accent btn-sm" type="button">🤖 发给 AI 总结成画像草稿</button><span data-cl="profile-path" class="muted-text path-hint"></span></div>' +
        '      </div>' +
        '      <div class="card"><div class="card-header"><h3>我的技能与知识领域</h3><span data-cl="skills-count" class="pill-subtle">0</span></div><div data-cl="skills-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-skill-domain" data-draft-key="pf:new-skill-domain" class="input" placeholder="领域（如：C++）"/><input data-cl="new-skill-level" data-draft-key="pf:new-skill-level" class="input" placeholder="程度（如：入门）"/><input data-cl="new-skill-notes" data-draft-key="pf:new-skill-notes" class="input span-2" placeholder="懂什么 / 具体说明"/><button data-cl="btn-add-skill" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加技能</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>🧭 接受习惯</h3><span class="pill-subtle">AI 从对话里学到的偏好</span></div>' +
        '        <div data-cl="habit-list" class="tag-list"></div>' +
        '        <div class="inline-add-row"><input data-cl="new-habit" data-draft-key="pf:new-habit" class="input" placeholder="如：先讲例子再看原理 / 一次别超过 5 条…"/><button data-cl="btn-add-habit" class="btn btn-secondary btn-sm" type="button">添加</button></div>' +
        '        <div class="pf-habit-actions"><button data-cl="btn-infer-habits" class="btn btn-accent btn-sm" type="button">🧭 让 AI 总结我的接受习惯</button></div>' +
        '        <p class="muted-text pf-habit-hint">讲解和「画像直答」会按这些习惯调整；AI 只能出草稿，你审核后才写入。</p></div>' +
        '      <div class="card">' +
        '        <div class="card-header"><h3>表达偏好</h3><span data-cl="profile-updated" class="muted-text"></span></div>' +
        '        <div class="prefs-grid">' +
        '          <div class="form-field"><label>默认讲解深度</label><select data-cl="pf-depth" class="input"><option value="L1 鸟瞰速通版">L1 鸟瞰速通版</option><option value="L2 原理通俗版">L2 原理通俗版</option><option value="L3 底层逻辑与取舍版">L3 底层逻辑与取舍版</option><option value="L4 源码/细节精读版">L4 源码/细节精读版</option></select></div>' +
        '          <div class="form-field"><label>默认演示模式</label><select data-cl="pf-step-mode" class="input"><option value="step">👣 逐块精读</option><option value="expand">📖 全部展开</option></select></div>' +
        '        </div>' +
        '        <button data-cl="btn-save-prefs" class="btn btn-primary btn-sm" type="button">💾 保存偏好</button>' +
        '      </div>' +
        '      <div class="card"><div class="card-header"><h3>我做过的项目与实现方式</h3><span data-cl="projects-count" class="pill-subtle">0</span></div><div data-cl="projects-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-proj-name" data-draft-key="pf:new-proj-name" class="input span-2" placeholder="项目名称"/><input data-cl="new-proj-detail" data-draft-key="pf:new-proj-detail" class="input span-2" placeholder="怎么实现的"/><button data-cl="btn-add-project" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加项目</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>我学过的资料来源</h3><span data-cl="sources-count" class="pill-subtle">0</span></div><div data-cl="sources-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-src-type" data-draft-key="pf:new-src-type" class="input" placeholder="类型（如：B站视频）"/><input data-cl="new-src-title" data-draft-key="pf:new-src-title" class="input" placeholder="标题或链接"/><input data-cl="new-src-takeaways" data-draft-key="pf:new-src-takeaways" class="input span-2" placeholder="提炼知识点（可选）"/><button data-cl="btn-add-source" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加资料</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>已掌握概念库</h3><span data-cl="mastered-count" class="pill-subtle">0</span></div><div data-cl="mastered-list" class="item-list"></div><div class="inline-add-grid"><input data-cl="new-m-domain" data-draft-key="pf:new-m-domain" class="input" placeholder="领域"/><input data-cl="new-m-concept" data-draft-key="pf:new-m-concept" class="input" placeholder="概念名"/><input data-cl="new-m-intuition" data-draft-key="pf:new-m-intuition" class="input span-2" placeholder="一句话直觉"/><button data-cl="btn-add-mastered" class="btn btn-secondary span-2 btn-sm" type="button">＋ 添加已掌握</button></div></div>' +
        '      <div class="card"><div class="card-header"><h3>待补课 / 薄弱点</h3></div><div data-cl="weakness-list" class="tag-list"></div><div class="inline-add-row"><input data-cl="new-weakness" data-draft-key="pf:new-weakness" class="input" placeholder="输入觉得抽象的概念…"/><button data-cl="btn-add-weakness" class="btn btn-secondary btn-sm" type="button">添加</button></div></div>' +
        '      <div class="card card-profile-meta">' +
        '        <div class="card-header"><h3>🧠 知识地图整理</h3><span class="section-badge">先预览 · 再应用</span></div>' +
        '        <div data-cl="profile-stats" class="profile-stats"></div>' +
        '        <div data-cl="usage-stats" class="usage-stats"></div>' +
        '        <label class="pf-toggle"><input type="checkbox" data-cl="pf-auto-compact" /> 超过阈值自动整理（每 24 小时最多自动一次）</label>' +
        '        <div data-cl="pf-thresholds" class="pf-thresholds"></div>' +
        '        <details data-cl="pf-thresholds-editor" class="pf-thresholds-editor"><summary>调整阈值</summary>' +
        '          <div class="pf-th-editor-grid">' +
        '            <label class="pf-th-field"><span>技能</span><input class="input" type="number" min="1" step="1" data-cl="pf-th-skills" value="30" /></label>' +
        '            <label class="pf-th-field"><span>项目</span><input class="input" type="number" min="1" step="1" data-cl="pf-th-projects" value="30" /></label>' +
        '            <label class="pf-th-field"><span>资料</span><input class="input" type="number" min="1" step="1" data-cl="pf-th-sources" value="40" /></label>' +
        '            <label class="pf-th-field"><span>已掌握</span><input class="input" type="number" min="1" step="1" data-cl="pf-th-mastered" value="60" /></label>' +
        '            <label class="pf-th-field"><span>薄弱点</span><input class="input" type="number" min="1" step="1" data-cl="pf-th-weaknesses" value="20" /></label>' +
        '            <label class="pf-th-field"><span>接受习惯</span><input class="input" type="number" min="1" step="1" data-cl="pf-th-habits" value="15" /></label>' +
        '            <label class="pf-th-field"><span>历史</span><input class="input" type="number" min="1" step="1" data-cl="pf-th-history" value="50" /></label>' +
        '            <label class="pf-th-field"><span>画像上限（字节）</span><input class="input" type="number" min="1" step="1" data-cl="pf-th-profileBytes" value="8000" /></label>' +
        '          </div>' +
        '          <div class="pf-th-actions"><button data-cl="btn-save-thresholds" class="btn btn-primary btn-sm" type="button">保存阈值</button><button data-cl="btn-reset-thresholds" class="btn btn-ghost btn-sm" type="button">恢复默认</button></div>' +
        '          <div class="pf-th-hint">任一计数超过对应值、或画像字节数超过画像上限时触发；至少为 1 的整数；默认 30/30/40/60/20/15/50/8000。</div>' +
        '        </details>' +
        '        <div class="pf-toolbar">' +
        '          <button data-cl="btn-compact" class="btn btn-secondary btn-sm" type="button">🧹 整理画像预览</button>' +
        '          <button data-cl="btn-ai-compact" class="btn btn-accent btn-sm" type="button" title="走独立后台通道让 AI 精简画像并生成草稿（不污染当前对话上下文）">🤖 让 AI 精简草稿</button>' +
        '          <button data-cl="btn-undo-compact" class="btn btn-ghost btn-sm" type="button" disabled>↩️ 撤销上次整理</button>' +
        '        </div>' +
        '        <div class="pf-toolbar profile-io-bar">' +
        '          <button data-cl="btn-profile-export" class="btn btn-secondary btn-sm" type="button">⬇️ 导出画像</button>' +
        '          <button data-cl="btn-profile-copy-prompt" class="btn btn-secondary btn-sm" type="button" title="把画像转成一段通用提示词，复制后粘贴到网页版 DeepSeek / 其他 AI 的对话开头即可使用">📋 复制为通用提示词</button>' +
        '          <button data-cl="btn-profile-import" class="btn btn-secondary btn-sm" type="button">⬆️ 导入画像</button>' +
        '          <input type="file" data-cl="profile-import-file" accept=".json,application/json" class="hidden" />' +
        '          <button data-cl="btn-infer-profile" class="btn btn-accent btn-sm" type="button">🧠 从对话推断我的画像</button>' +
        '        </div>' +
        '        <div data-cl="profile-import-preview" class="preview-box profile-import-preview hidden"></div>' +
        '        <div data-cl="compact-preview" class="preview-box compact-preview hidden"></div>' +
        '        <div data-cl="draft-preview" class="preview-box draft-preview hidden"></div>' +
        '      </div>' +
        '    </section>' +
        '    <section data-cl="tab-code" class="hidden">' +
        '      <div data-cl="wb-code-root"></div>' +
        '    </section>' +
        '    <section data-cl="tab-accept" class="hidden">' +
        '      <div data-cl="wb-accept-root" class="wb-accept-root"></div>' +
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
        '<div data-cl="diff-layer" class="modal diff-layer hidden"><div class="modal-box diff-box" role="dialog" aria-modal="true" aria-label="精简草稿改动详情"><div class="diff-head"><div class="modal-title">🔍 精简草稿 · 逐条对比</div><button type="button" class="btn btn-ghost btn-sm" data-cl="diff-close" aria-label="关闭">关闭 ✕</button></div><div data-cl="diff-body" class="diff-body"></div><div class="modal-actions diff-actions"><button type="button" class="btn btn-ghost btn-sm" data-cl="diff-close">关闭</button><button type="button" class="btn btn-primary btn-sm" data-cl="diff-apply">应用草稿</button></div></div></div>' +
        '<div data-cl="undo-bar" class="undo-bar hidden"><span data-cl="undo-text" class="undo-text"></span><button type="button" data-cl="undo-btn" class="undo-btn">撤销</button></div>' +
        '<div data-cl="export-bar" class="export-bar hidden"><span data-cl="export-bar-text" class="undo-text"></span><button type="button" data-cl="open-export-folder" class="undo-btn">📂 打开文件夹</button><button type="button" data-cl="export-bar-close" class="export-bar-close" title="关闭" aria-label="关闭">×</button></div>' +
        '<div data-cl="file-viewer" class="file-viewer hidden"><div class="file-viewer-box" role="dialog" aria-modal="true"><div class="file-viewer-head"><div class="file-viewer-titles"><div data-cl="file-viewer-title" class="file-viewer-title"></div><div data-cl="file-viewer-path" class="file-viewer-path"></div></div><div class="file-viewer-actions"><button type="button" data-cl="file-copy-path" class="btn btn-ghost btn-sm">📋 复制路径</button><button type="button" data-cl="file-viewer-close" class="btn btn-ghost btn-sm">关闭</button></div></div><pre data-cl="file-viewer-pre" class="file-viewer-pre"></pre></div></div>' +
        '<div data-cl="fw-manager" class="fw-manager hidden"></div>' +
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
      let myUiState = null;
      const expandTimers = {};
      let versionsSeq = 0;
      let exportBarTimer = null;

      const st = {
        activeTab: 'reader',
        sessionId: '',
        sessionTabRestored: false,
        wbKind: 'flow',
        wbView: '',
        wbReviewView: '',
        wbFocus: '',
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
        aiCompactBusy: false,
        treeQuery: '',
        pendingExpand: {},
        markIndex: null,
        stateSig: '',
        pendingStart: null,
        promptAutoShownId: '',
        frameworks: [],
        usageStats: null,
        frameworkFull: {},
        fwManager: { open: false, editing: null, draft: null, hint: '', busy: false },
        startOpts: (() => {
          try {
            const raw = lsGet('cl:startOpts');
            const o = raw ? JSON.parse(raw) : null;
            if (o && typeof o === 'object') {
              return {
                depth: /^L[1-4]$/.test(String(o.depth || '')) ? String(o.depth) : '',
                skeleton: !!o.skeleton,
                mode: (o.mode === 'course' || o.mode === 'direct' || o.mode === 'profile') ? o.mode : '',
                frameworkId: typeof o.frameworkId === 'string' ? o.frameworkId.slice(0, 40) : '',
              };
            }
          } catch { /* ignore */ }
          return { depth: '', skeleton: false, mode: '', frameworkId: '' };
        })(),
        versions: { lessonId: null, items: [], updatedAt: '', fetched: false, loading: false },
        versionsOpen: false,
        branchOpen: lsGet('cl:branchPanel') === '1',
        bpCollapsed: (() => {
          try {
            const raw = lsGet('cl:bpCollapsed');
            const o = raw ? JSON.parse(raw) : null;
            if (o && typeof o === 'object' && !Array.isArray(o)) return o;
          } catch { /* ignore */ }
          return {};
        })(),
        fileViewer: null,
        exportPath: '',
        profileImport: null,
        pkgImport: null,
      };
      // v1.4：本挂载实例所属会话（早于 loadState / syncUiState）。
      st.sessionId = String(getSessionId() || '');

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

      // v1.4 工作台：按 lessonId 记住代码辅助理解的视角/视图、项目验收的 review 视图与聚焦对象（无效值由 renderWorkbench 回落到默认）。
      function restoreWorkbenchStateFor(lid) {
        st.wbKind = '';
        st.wbView = '';
        st.wbReviewView = '';
        st.wbFocus = '';
        if (!lid) return;
        const k = lsGet('cl:wbKind:' + lid);
        const v = lsGet('cl:wbView:' + lid);
        const rv = lsGet('cl:wbReviewView:' + lid);
        const f = lsGet('cl:wbFocus:' + lid);
        if (WB_KIND_KEYS.indexOf(k) >= 0) st.wbKind = String(k);
        if (v != null) st.wbView = String(v);
        if (rv != null) st.wbReviewView = String(rv);
        if (f != null) st.wbFocus = String(f);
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
          out += '<div class="restate-box"><label>🗣️ 用你自己的话把「' + esc(sectionTitle) + '」讲一遍</label><textarea class="textarea" rows="3" data-rs-input="' + esc(sectionId) + '" data-draft-key="' + esc(draftKey) + '" placeholder="想到哪讲到哪，不用背术语…">' + esc(draftVal(draftKey, '')) + '</textarea><div class="form-actions" style="margin-top:6px;"><button type="button" class="btn btn-accent btn-sm" data-rs-submit="' + esc(sectionId) + '" data-rs-title="' + esc(sectionTitle) + '">提交给 AI 诊断 ✨</button><button type="button" class="btn btn-ghost btn-sm" data-rs-cancel="' + esc(sectionId) + '">取消</button></div></div>';
        }
        if (attempts.length) {
          const f = attempts[attempts.length - 1];
          const vLabel = f.verdict === 'mastered' ? '✅ 已真懂' : f.verdict === 'partial' ? '🟡 基本抓住了，补齐一块' : '🟠 建议再梳理';
          const uNodes = Array.isArray(f.userModelNodes) ? f.userModelNodes : [];
          const cNodes = Array.isArray(f.completeModelNodes) ? f.completeModelNodes : [];
          const hasDual = uNodes.length > 0 || cNodes.length > 0;
          const uChain = uNodes.map((n, i) => (i > 0 ? '<span class="flow-arrow">→</span>' : '') + '<span class="m-node ' + esc(n.status || 'correct') + '">' + esc(n.label) + '</span>').join('');
          const cChain = cNodes.map((n, i) => (i > 0 ? '<span class="flow-arrow">→</span>' : '') + '<span class="m-node ' + (n.status === 'missing' ? 'missing' : 'correct') + '">' + esc(n.label) + (n.status === 'missing' ? '<span class="m-tag">缺</span>' : '') + '</span>').join('');
          const dualHtml = hasDual
            ? '<div class="dual-model">'
              + (uNodes.length ? '<div class="model-row"><div class="model-label">你的认知模型</div><div class="model-chain">' + uChain + '</div></div>' : '')
              + (cNodes.length ? '<div class="model-row"><div class="model-label">完整真实模型（虚线橙框 = 缺了这一环）</div><div class="model-chain">' + cChain + '</div></div>' : '')
              + '</div>'
            : '';
          const mBtn = f.suggestedConcept ? '<button type="button" class="btn btn-primary btn-sm" style="margin-top:8px;" data-add-m-json="' + esc(JSON.stringify(f.suggestedConcept)) + '">✅ 收入已掌握概念库（' + esc(f.suggestedConcept.concept) + '）</button>' : '';
          out += '<div class="restate-feedback"><div class="rf-header"><strong>' + (hasDual ? '🗣️ 复述诊断与双图对比' : '🗣️ 复述诊断') + '</strong><span class="rf-verdict ' + esc(f.verdict) + '">' + vLabel + '</span></div><div class="rf-lists">' + (f.whatIsRight && f.whatIsRight.length ? '<div><strong>说对了：</strong><ul>' + f.whatIsRight.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') + (f.whatIsMissing && f.whatIsMissing.length ? '<div><strong>漏了 / 偏差：</strong><ul>' + f.whatIsMissing.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul></div>' : '') + '</div>' + dualHtml + mBtn + '</div>';
        }
        return out;
      }

      // ---------- 卡片定义：只带 id / label / 轻量 builder；按需 renderCard ----------
      function buildSectionCard(lesson, sec, sid, stitle) {
        const sq = '模块「' + stitle + '」没太听懂，请用更直白的方式拆开讲';
        const scircled = isHlSelected(sid, sq);
        const sm = isMastered(stitle);
        const files = (sec.fileLinks || []).filter((f) => f && typeof f === 'object').map((f) => {
          const uri = String(f.uri == null ? '' : f.uri);
          const label = String(f.label == null || f.label === '' ? uri : f.label);
          return '<button type="button" class="file-link-btn" data-open-file="' + esc(uri) + '" data-file-label="' + esc(label) + '" title="' + esc(uri) + '">📄 ' + esc(label) + '</button>';
        }).join('');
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
              return '<article class="card card-pitch" data-section-id="pitch" data-section-title="先看能干嘛"><span class="pitch-badge">' + (pt.painPoint ? '先当 30 秒客户 · 零术语看懂' : '30 秒开场 · 快速入戏') + '</span>'
                + (pt.painPoint ? '<p class="pitch-pain"><strong>以前槽点：</strong>' + esc(pt.painPoint) + '</p>' : '')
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
            label: stitle,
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
                return '<div class="decision-item" data-section-id="' + dsid + '" data-section-title="决策：' + esc(d.title) + '"><div class="decision-head"><span class="decision-title">' + esc(d.title) + '</span><button type="button" class="btn-confused ' + (dc ? 'is-circled' : '') + '" data-q-sec="' + dsid + '" data-q-title="决策：' + esc(d.title) + '" data-q-quote="' + esc(dq) + '">' + (dc ? '✓ 已圈选' : '❓ 没想通') + '</button></div><div class="decision-meta"><strong>选了什么：</strong>' + renderMarked(d.chosen, dsid) + '</div>' + (d.alternative ? '<div class="decision-meta"><strong>备选方案：</strong>' + renderMarked(d.alternative, dsid) + '</div>' : '') + (d.tradeOff ? '<div class="decision-meta"><strong>原因：</strong>' + renderMarked(d.tradeOff, dsid) + '</div>' : '') + '</div>';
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
                return '<div class="glossary-item" data-section-id="' + gsid + '" data-section-title="术语：' + esc(g.term) + '"><div class="glossary-head"><span class="glossary-term">' + esc(g.term) + '</span><button type="button" class="btn-confused ' + (gc ? 'is-circled' : '') + '" data-q-sec="' + gsid + '" data-q-title="术语：' + esc(g.term) + '" data-q-quote="' + esc(gq) + '">' + (gc ? '✓ 已圈选' : '❓ 没懂') + '</button></div><div class="glossary-line"><strong>直白意思：</strong>' + renderMarked(g.intuition, gsid) + '</div>' + (g.whyNeeded ? '<div class="glossary-line"><strong>为何需要：</strong>' + renderMarked(g.whyNeeded, gsid) + '</div>' : '') + (g.whereUsed ? '<div class="glossary-line"><strong>在哪儿用了：</strong>' + renderMarked(g.whereUsed, gsid) + '</div>' : '') + '</div>';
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

      // ===================== v1.2 新交互 =====================
      // ---------- 开课选项（v1.5.0：模式 / 框架 / 深度 / 按需展开版） ----------
      const START_MODE_KEYS = ['course', 'direct', 'profile'];
      const START_BTN_LABEL = { course: '🚀 开始学习', direct: '💬 直接回答（带画像）', profile: '🧠 整理我的知识地图' };
      const PROMPT_GO_LABEL = { course: '开始生成', direct: '直接回答', profile: '整理画像' };
      const FW_KIND_OPTIONS = [
        ['project', '项目 / 代码'],
        ['concept', '概念'],
        ['book', '书 / 章节'],
        ['classroom', '课堂 / 教材'],
        ['other', '其他'],
      ];
      const FW_DEPTH_OPTIONS = [['L1', 'L1 鸟瞰'], ['L2', 'L2 通俗'], ['L3', 'L3 底层'], ['L4', 'L4 精读']];
      const FW_STAGES_HINT = '每行一个阶段，格式「名称：目标」，第一冒号分；最多 8 个（例：钩子：用一个反直觉问题抓住注意力）。';
      const FW_GUIDE_HINT = '写清怎么教即可（不必卡字数，≤6000 字）。';
      function normalizeStartMode(m) {
        const s = String(m == null ? '' : m);
        return START_MODE_KEYS.indexOf(s) >= 0 ? s : '';
      }
      function currentStartMode() {
        return normalizeStartMode(st.startOpts && st.startOpts.mode) || 'course';
      }
      function frameworkList() {
        return Array.isArray(st.frameworks) ? st.frameworks.filter((f) => f && typeof f === 'object' && f.id) : [];
      }
      function frameworkOf(id) {
        const key = String(id == null ? '' : id);
        if (!key) return null;
        return frameworkList().find((f) => String(f.id) === key) || null;
      }
      function defaultFrameworkId() {
        const list = frameworkList();
        const saved = String(lsGet('cl:startFramework') || '');
        if (saved && list.some((f) => String(f.id) === saved)) return saved;
        if (list.some((f) => String(f.id) === 'project')) return 'project';
        return list.length ? String(list[0].id) : 'project';
      }
      function currentStartFrameworkId() {
        const want = String((st.startOpts && st.startOpts.frameworkId) || '');
        if (want && frameworkOf(want)) return want;
        return defaultFrameworkId();
      }
      function currentStartFramework() {
        const id = currentStartFrameworkId();
        const hit = frameworkOf(id);
        if (hit) return hit;
        // 框架摘要尚未到达时兜底，保证消息里仍带合法 framework=project。
        return { id: 'project', name: '项目拆解', icon: '🧭', description: '', subjectKind: 'project', defaultDepth: 'L2', builtin: true };
      }
      function defaultStartDepth() {
        const m = String((st.profile && st.profile.defaultDepth) || '').match(/L[1-4]/);
        return m ? m[0] : 'L2';
      }
      function currentStartDepth() {
        return (st.startOpts && /^L[1-4]$/.test(String(st.startOpts.depth || ''))) ? String(st.startOpts.depth) : defaultStartDepth();
      }
      function updateStartOpts(patch) {
        const cur = {
          depth: currentStartDepth(),
          skeleton: !!(st.startOpts && st.startOpts.skeleton),
          mode: currentStartMode(),
          frameworkId: currentStartFrameworkId(),
        };
        st.startOpts = Object.assign(cur, patch || {});
        persistStartOpts();
      }
      function syncStartForm() {
        const mode = currentStartMode();
        // 三模式按钮 active + 课程选项显隐 + 主按钮文案
        container.querySelectorAll('[data-start-mode]').forEach((b) => {
          const on = b.getAttribute('data-start-mode') === mode;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
        const courseOpts = q('start-course-opts');
        const advBox = q('start-advanced');
        // v1.5.2：开始页首屏只留模式 + 主按钮；框架/深度/按需展开收进默认收起的 details（仅 course 模式有用）。
        if (advBox) advBox.classList.toggle('hidden', mode !== 'course');
        if (courseOpts) courseOpts.classList.toggle('hidden', mode !== 'course');
        const advSummary = q('start-adv-summary');
        if (advSummary) {
          const fw = currentStartFramework();
          const fwIcon = fw && fw.icon ? String(fw.icon) : '🧭';
          const fwName = fw && fw.name ? String(fw.name) : (fw && fw.id ? String(fw.id) : '项目拆解');
          const depth = currentStartDepth();
          const dHit = FW_DEPTH_OPTIONS.find((o) => o[0] === depth);
          const depthLabel = dHit ? dHit[1] : depth;
          const skel = !!(st.startOpts && st.startOpts.skeleton);
          advSummary.textContent = '当前：' + fwIcon + ' ' + fwName + ' · ' + depthLabel + ' · ' + (skel ? '按需展开版' : '完整版') + ' — 展开调整';
        }
        const startBtn = q('btn-start');
        if (startBtn) startBtn.textContent = START_BTN_LABEL[mode] || START_BTN_LABEL.course;
        const box = q('start-depth');
        if (box) {
          const d = currentStartDepth();
          box.querySelectorAll('[data-start-depth]').forEach((b) => {
            const on = b.getAttribute('data-start-depth') === d;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }
        const cb = q('start-skeleton');
        if (cb) cb.checked = !!(st.startOpts && st.startOpts.skeleton);
        // 框架 chips + 说明（在 sync 里渲染：hydrate 更新 st.frameworks 后自动刷新）
        const fwBox = q('start-frameworks');
        if (fwBox) {
          const cur = currentStartFramework();
          const curId = cur ? String(cur.id) : '';
          fwBox.innerHTML = frameworkList().map((f) => {
            const id = String(f.id || '');
            const on = id === curId;
            return '<button type="button" class="start-fw-chip' + (on ? ' active' : '') + '" data-start-framework="' + esc(id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(f.description || f.name || '') + '">' + esc(f.icon || '💡') + ' ' + esc(f.name || id) + '</button>';
          }).join('');
          const descEl = q('start-fw-desc');
          if (descEl) descEl.textContent = cur && cur.description ? String(cur.description) : '';
        }
      }
      function persistStartOpts() {
        lsSet('cl:startOpts', JSON.stringify({
          depth: currentStartDepth(),
          skeleton: !!(st.startOpts && st.startOpts.skeleton),
          mode: currentStartMode(),
          frameworkId: currentStartFrameworkId(),
        }));
      }
      function startSkeletonClause() {
        const skel = !!(st.startOpts && st.startOpts.skeleton);
        return skel ? ' 本次用按需展开版：先写好开场和主线图解；后面的 sections 只给 id/title/summary（≤60 字）、不写 content（≤6 块），我点到哪块再展开。' : '';
      }
      function buildStartMessage() {
        const mode = currentStartMode();
        const depth = currentStartDepth();
        if (mode === 'direct') {
          return '【画像直答】请只参考我的知识地图：先调用 custom_learning_read_profile 读画像（可按话题传 topic/limit），然后直接在对话里回答我 / 讲解当前内容。不要调用 custom_learning_render，不要生成课程、工作台或画像草稿，也不要写入任何插件数据；按画像里的深度、接受习惯和薄弱点来组织回答。如果我没说清想了解什么，先问我一句。';
        }
        if (mode === 'profile') {
          return '【整理知识地图】请先调用 custom_learning_read_profile 看我的现有画像，再根据我刚才说的话/贴的资料做增量：只调用 custom_learning_propose_profile 生成草稿（skills/projects/sources/mastered/weaknesses/habits 有证据才写，标 confidence/evidence/basis），等我在右侧「知识地图」审核；不要生成课程，也不要直接调用 custom_learning_update_profile。';
        }
        const fw = currentStartFramework();
        return '用定制化学习拆解当前内容（项目 / 概念 / 课堂 / 书…都行）：本次参考框架「' + fw.name + '」（framework=' + fw.id + '），开始前先调用 custom_learning_framework get 读它的 guide 与 stages（可按内容自然合并、跳过或重排）；按读者水平先用简短开场带入，再调用 custom_learning_render 逐块推到右侧阅读器；本次 depth=' + depth + '（仅本次）。'
          + startSkeletonClause();
      }

      // ---------- v1.5.0：学习框架管理（列表 / 新建 / 复制 / 编辑 / 删除） ----------
      function fwKindLabel(kind) {
        const k = String(kind == null ? '' : kind);
        const hit = FW_KIND_OPTIONS.find((o) => o[0] === k);
        return hit ? hit[1] : '其他';
      }
      function genFrameworkId() {
        const base = 'fw-' + Date.now().toString(36);
        let id = base.slice(0, 40);
        let n = 2;
        while (frameworkOf(id)) { id = (base + '-' + n).slice(0, 40); n += 1; }
        return id;
      }
      function copyFrameworkId(srcId) {
        const base = String(srcId || 'fw');
        const make = (suffix) => base.slice(0, Math.max(1, 40 - suffix.length)) + suffix;
        let id = make('-copy');
        let n = 2;
        while (frameworkOf(id)) { id = make('-copy' + n); n += 1; }
        return id;
      }
      function copyFrameworkName(name) {
        const base = String(name || '').trim() || '未命名框架';
        const suffix = '（副本）';
        return (base.length + suffix.length > 30 ? base.slice(0, 30 - suffix.length) : base) + suffix;
      }
      function parseFwStages(text) {
        const out = [];
        String(text == null ? '' : text).split(/\r?\n/).forEach((line) => {
          const raw = line.trim();
          if (!raw) return;
          const m = raw.match(/^([^：:]+)[：:](.*)$/);
          const name = (m ? m[1] : raw).trim();
          const goal = (m ? m[2] : '').trim();
          if (!name) return;
          out.push({ name, goal });
        });
        return out;
      }
      function fwDraftFromFramework(src) {
        const s = src && typeof src === 'object' ? src : {};
        const stages = Array.isArray(s.stages) ? s.stages : [];
        return {
          id: String(s.id || ''),
          name: String(s.name || ''),
          icon: String(s.icon || '💡'),
          description: String(s.description || ''),
          subjectKind: FW_KIND_OPTIONS.some((o) => o[0] === String(s.subjectKind || '')) ? String(s.subjectKind) : 'other',
          defaultDepth: /^L[1-4]$/.test(String(s.defaultDepth || '')) ? String(s.defaultDepth) : 'L2',
          guide: String(s.guide || ''),
          stagesText: stages.map((st) => {
            const nm = String((st && st.name) || '').trim();
            const gl = String((st && st.goal) || '').trim();
            if (!nm) return '';
            return gl ? nm + '：' + gl : nm;
          }).filter(Boolean).join('\n'),
        };
      }
      function upsertFrameworkSummary(fw) {
        if (!fw || !fw.id) return;
        const summary = {
          id: String(fw.id),
          name: String(fw.name || ''),
          icon: String(fw.icon || '💡'),
          description: String(fw.description || ''),
          subjectKind: String(fw.subjectKind || 'other'),
          defaultDepth: /^L[1-4]$/.test(String(fw.defaultDepth || '')) ? String(fw.defaultDepth) : 'L2',
          builtin: !!fw.builtin,
        };
        const rest = frameworkList().filter((f) => String(f.id) !== summary.id);
        const builtins = rest.filter((f) => f.builtin);
        const users = rest.filter((f) => !f.builtin);
        users.push(summary);
        users.sort((a, b) => String(a.id).localeCompare(String(b.id)));
        st.frameworks = builtins.concat(users);
      }
      async function ensureFrameworkFull(id) {
        const key = String(id || '');
        if (!key) return null;
        const sum = frameworkOf(key);
        // 兼容：若 /state 的摘要本身就带 guide，则不必再请求。
        if (sum && typeof sum.guide === 'string' && sum.guide.trim()) return sum;
        try {
          const res = await jget('/frameworks?id=' + encodeURIComponent(key));
          const fw = res && (res.framework || (res.id ? res : null));
          if (fw && typeof fw === 'object' && String(fw.id || '') === key) {
            if (!st.frameworkFull || typeof st.frameworkFull !== 'object') st.frameworkFull = {};
            st.frameworkFull[key] = fw;
            return fw;
          }
        } catch { /* 旧宿主没有 GET 路由 / 网络失败：退回本会话保存缓存或摘要预填 */ }
        if (st.frameworkFull && st.frameworkFull[key]) return st.frameworkFull[key];
        return null;
      }
      function collectFwForm() {
        const mgr = st.fwManager;
        if (!mgr || !mgr.open || !mgr.editing || !mgr.draft) return;
        const form = container.querySelector('[data-cl="fw-manager"] .fw-form');
        if (!form) return;
        // 只把「当前这份草稿」的表单收回来；切到新建/复制/编辑另一个框架时，旧表单不能污染新草稿。
        if (form.getAttribute('data-fw-form') !== String(mgr.editing)) return;
        if (form.getAttribute('data-fw-id') !== String(mgr.draft.id || '')) return;
        const read = (key) => { const el = q(key); return el ? String(el.value == null ? '' : el.value) : null; };
        const name = read('fw-name'); if (name != null) mgr.draft.name = name;
        const icon = read('fw-icon'); if (icon != null) mgr.draft.icon = icon;
        const desc = read('fw-desc'); if (desc != null) mgr.draft.description = desc;
        const kind = read('fw-kind'); if (kind != null) mgr.draft.subjectKind = kind;
        const depth = read('fw-depth'); if (depth != null) mgr.draft.defaultDepth = depth;
        const guide = read('fw-guide'); if (guide != null) mgr.draft.guide = guide;
        const stages = read('fw-stages'); if (stages != null) mgr.draft.stagesText = stages;
      }
      function openFwManager() {
        if (!st.fwManager || typeof st.fwManager !== 'object') st.fwManager = { open: false, editing: null, draft: null, hint: '', busy: false };
        st.fwManager.open = true;
        st.fwManager.editing = null;
        st.fwManager.draft = null;
        st.fwManager.hint = '';
        st.fwManager.busy = false;
        renderFwManager();
      }
      function closeFwManager() {
        if (!st.fwManager) return;
        st.fwManager.open = false;
        st.fwManager.editing = null;
        st.fwManager.draft = null;
        st.fwManager.hint = '';
        st.fwManager.busy = false;
        renderFwManager();
      }
      function cancelFwEdit() {
        if (!st.fwManager) return;
        st.fwManager.editing = null;
        st.fwManager.draft = null;
        st.fwManager.hint = '';
        st.fwManager.busy = false;
        renderFwManager();
      }
      async function openFwForm(kind, srcId) {
        const mgr = st.fwManager;
        if (!mgr) return;
        const k = kind === 'copy' || kind === 'edit' ? kind : 'new';
        const src = k === 'new' ? null : frameworkOf(srcId);
        if (k !== 'new' && !src) { toast('这个框架已不在列表里了，请刷新后再试'); return; }
        if (k === 'edit' && src && src.builtin) { toast('内置框架不可编辑，请复制为新框架'); return; }
        let draft;
        if (k === 'new') {
          draft = { id: genFrameworkId(), name: '', icon: '💡', description: '', subjectKind: 'project', defaultDepth: 'L2', guide: '', stagesText: '' };
        } else {
          draft = fwDraftFromFramework(src);
          draft.id = String(src.id);
          if (k === 'copy') {
            draft.id = copyFrameworkId(src.id);
            draft.name = copyFrameworkName(src.name || '');
          }
        }
        mgr.editing = k;
        mgr.draft = draft;
        mgr.hint = '';
        mgr.busy = false;
        renderFwManager(); // 先用摘要字段立刻出表单（不等网络）
        try {
          const form = container.querySelector('[data-cl="fw-manager"] .fw-form');
          if (form && typeof form.scrollIntoView === 'function') form.scrollIntoView({ block: 'nearest' });
        } catch { /* ignore */ }
        // /state 的框架是摘要（无 guide/stages）；复制 / 编辑再从 GET /frameworks?id= 取完整框架回填。
        if (src && !(typeof src.guide === 'string' && src.guide.trim())) {
          const full = await ensureFrameworkFull(src.id);
          if (disposed || !st.fwManager || !st.fwManager.open || st.fwManager.draft !== draft) return;
          if (full) {
            const fullDraft = fwDraftFromFramework(Object.assign({}, src, full));
            collectFwForm(); // 等待期间用户可能已经输入，先收回 draft，再只补空字段
            const backfill = (field, domKey, val) => {
              if (String(draft[field] || '').trim()) return;
              draft[field] = val;
              const el = q(domKey);
              if (el) el.value = val;
            };
            backfill('guide', 'fw-guide', fullDraft.guide);
            backfill('stagesText', 'fw-stages', fullDraft.stagesText);
            backfill('icon', 'fw-icon', fullDraft.icon);
            backfill('description', 'fw-desc', fullDraft.description);
          }
        }
      }
      function renderFwManager() {
        const host = q('fw-manager');
        if (!host) return;
        const mgr = st.fwManager;
        if (!mgr || !mgr.open) {
          host.classList.add('hidden');
          host.innerHTML = '';
          return;
        }
        collectFwForm(); // hydrate 重绘前先收回正在输入的内容，避免冲掉草稿
        const list = frameworkList();
        const curId = currentStartFrameworkId();
        host.classList.remove('hidden');
        let html = '<div class="fw-panel" role="dialog" aria-modal="true" aria-label="学习框架管理">'
          + '<div class="fw-head"><div class="fw-title">🧩 学习框架管理</div><button type="button" data-cl="fw-close" class="btn btn-ghost btn-sm">关闭</button></div>'
          + '<div class="fw-form-hint">「定制化课程」会按选中的框架来教；内置框架只能复制为新框架，自建框架可编辑 / 删除。</div>'
          + '<div class="fw-list">';
        if (!list.length) html += '<div class="fw-form-hint">还没有框架：状态加载后内置框架会出现在这里。</div>';
        list.forEach((f) => {
          const id = String(f.id || '');
          const builtin = !!f.builtin;
          const on = id === curId;
          html += '<div class="fw-item' + (on ? ' is-selected' : '') + '" data-fw-id="' + esc(id) + '">'
            + '<div class="fw-item-main">'
            + '<div class="fw-item-title"><span>' + esc(f.icon || '💡') + '</span><span>' + esc(f.name || id) + '</span>'
            + (builtin ? '<span class="fw-tag is-builtin">内置</span>' : '<span class="fw-tag">自建</span>')
            + (on ? '<span class="fw-tag">当前选中</span>' : '')
            + '</div>'
            + '<div class="fw-item-desc">' + esc(f.description || '（暂无说明）') + '</div>'
            + '<div class="fw-item-meta">id: ' + esc(id) + ' · 默认深度 ' + esc(f.defaultDepth || 'L2') + ' · ' + esc(fwKindLabel(f.subjectKind)) + '</div>'
            + '</div>'
            + '<div class="fw-actions">'
            + (builtin
              ? '<button type="button" class="btn btn-secondary btn-sm" data-cl="fw-copy" data-fw-id="' + esc(id) + '">复制为新框架</button>'
              : '<button type="button" class="btn btn-secondary btn-sm" data-cl="fw-edit" data-fw-id="' + esc(id) + '">编辑</button>'
                + '<button type="button" class="btn btn-ghost btn-sm" data-cl="fw-delete" data-fw-id="' + esc(id) + '">删除</button>')
            + '</div></div>';
        });
        html += '</div>';
        html += '<div class="fw-foot"><button type="button" class="btn btn-primary btn-sm" data-cl="btn-fw-new">＋ 新建框架</button></div>';
        if (mgr.editing && mgr.draft) {
          const d = mgr.draft;
          const editing = mgr.editing;
          const formTitle = editing === 'new' ? '新建框架' : (editing === 'copy' ? '复制为新框架' : '编辑框架');
          const kindOpts = FW_KIND_OPTIONS.map((o) => '<option value="' + o[0] + '"' + (d.subjectKind === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
          const depthOpts = FW_DEPTH_OPTIONS.map((o) => '<option value="' + o[0] + '"' + (d.defaultDepth === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>').join('');
          html += '<div class="fw-form" data-fw-form="' + esc(editing) + '" data-fw-id="' + esc(d.id || '') + '">'
            + '<div class="fw-form-title">' + esc(formTitle) + ' <span class="fw-id-line">id：<span data-cl="fw-id">' + esc(d.id || '') + '</span></span></div>'
            + '<div class="fw-form-row">'
            + '<label>名称<input type="text" data-cl="fw-name" maxlength="30" placeholder="例如：面试八股速通" value="' + esc(d.name || '') + '" /></label>'
            + '<label>图标（emoji）<input type="text" data-cl="fw-icon" maxlength="8" placeholder="💡" value="' + esc(d.icon || '') + '" /></label>'
            + '</div>'
            + '<label>一句话说明<input type="text" data-cl="fw-desc" maxlength="80" placeholder="这个框架适合什么时候用？" value="' + esc(d.description || '') + '" /></label>'
            + '<div class="fw-form-row">'
            + '<label>适合的学习对象<select data-cl="fw-kind">' + kindOpts + '</select></label>'
            + '<label>默认深度<select data-cl="fw-depth">' + depthOpts + '</select></label>'
            + '</div>'
            + '<label>教学法指南（guide）<textarea data-cl="fw-guide" rows="6" maxlength="6000" placeholder="' + esc(FW_GUIDE_HINT) + '">' + esc(d.guide || '') + '</textarea></label>'
            + '<label>阶段（stages）<textarea data-cl="fw-stages" rows="5" placeholder="每行一个：名称：目标（例：钩子：用一个反直觉问题抓住注意力）">' + esc(d.stagesText || '') + '</textarea></label>'
            + '<div data-cl="fw-form-hint" class="fw-form-hint' + (mgr.hint ? ' is-error' : '') + '">' + esc(mgr.hint || (FW_GUIDE_HINT + ' ' + FW_STAGES_HINT)) + '</div>'
            + '<div class="fw-form-actions"><button type="button" class="btn btn-primary btn-sm" data-cl="btn-fw-save">保存框架</button><button type="button" class="btn btn-ghost btn-sm" data-cl="btn-fw-cancel">取消</button></div>'
            + '</div>';
        }
        html += '</div>';
        host.innerHTML = html;
      }
      async function saveFwForm() {
        const mgr = st.fwManager;
        if (!mgr || !mgr.editing || !mgr.draft || mgr.busy) return;
        collectFwForm();
        const d = mgr.draft;
        const payload = {
          id: String(d.id || '').trim(),
          name: String(d.name || '').trim(),
          icon: String(d.icon || '').trim() || '💡',
          description: String(d.description || '').trim(),
          subjectKind: FW_KIND_OPTIONS.some((o) => o[0] === String(d.subjectKind || '')) ? String(d.subjectKind) : 'other',
          defaultDepth: /^L[1-4]$/.test(String(d.defaultDepth || '')) ? String(d.defaultDepth) : 'L2',
          guide: String(d.guide || '').trim(),
          stages: parseFwStages(d.stagesText),
        };
        mgr.busy = true;
        mgr.hint = '';
        try {
          const res = await jpost('/frameworks', { framework: payload });
          if (!res || res.ok === false) {
            const msg = (res && res.error) || '保存失败（未知错误）';
            mgr.busy = false;
            mgr.hint = msg;
            toast('保存框架失败：' + msg);
            renderFwManager();
            return;
          }
          const fw = res.framework && typeof res.framework === 'object' ? res.framework : null;
          const savedId = String((fw && fw.id) || payload.id);
          if (fw) {
            if (!st.frameworkFull || typeof st.frameworkFull !== 'object') st.frameworkFull = {};
            st.frameworkFull[savedId] = fw;
            upsertFrameworkSummary(fw);
          }
          mgr.busy = false;
          mgr.editing = null;
          mgr.draft = null;
          mgr.hint = '';
          // 保存后选中新框架（开始页 chips / 本次开课选项一起跟上），并保留管理器打开。
          st.startOpts = Object.assign({}, st.startOpts, { frameworkId: savedId });
          lsSet('cl:startFramework', savedId);
          persistStartOpts();
          toast('框架已保存');
          await loadState(undefined, { force: true });
          // loadState 失败时也用本地 upsert + sync 兜底。
          syncStartForm();
          renderFwManager();
        } catch (err) {
          const msg = (err && err.message) || String(err) || '保存失败（网络错误）';
          mgr.busy = false;
          mgr.hint = msg;
          toast('保存框架失败：' + msg);
          renderFwManager();
        }
      }
      async function deleteFwFramework(id) {
        const key = String(id || '');
        const fw = frameworkOf(key);
        if (!fw) { toast('这个框架已不在列表里了，请刷新后再试'); return; }
        if (fw.builtin) { toast('内置框架不可删除'); return; }
        const ok = await showConfirm({
          title: '删除框架？',
          message: '将删除框架「' + (fw.name || key) + '」。删除后不可恢复，已生成的课程不受影响。',
          confirmLabel: '删除',
          danger: true,
        });
        if (!ok) return;
        try {
          const res = await jpost('/frameworks/delete', { id: key });
          if (!res || res.ok === false) {
            toast('删除失败：' + ((res && res.error) || '未知错误'));
            return;
          }
          // 先从本地列表移除，保证即使 /state 刷新失败也能立即更新 UI。
          st.frameworks = frameworkList().filter((f) => String(f.id) !== key);
          if (st.frameworkFull) { try { delete st.frameworkFull[key]; } catch { /* ignore */ } }
          if (st.fwManager && st.fwManager.editing && st.fwManager.draft && String(st.fwManager.draft.id) === key) {
            st.fwManager.editing = null;
            st.fwManager.draft = null;
            st.fwManager.hint = '';
          }
          // 删的是当前选中 / 最近默认 → 回退默认 project。
          const fallback = frameworkList().some((f) => String(f.id) === 'project') ? 'project' : defaultFrameworkId();
          if (String((st.startOpts && st.startOpts.frameworkId) || '') === key) st.startOpts = Object.assign({}, st.startOpts, { frameworkId: fallback });
          if (String(lsGet('cl:startFramework') || '') === key) lsSet('cl:startFramework', fallback);
          if (!frameworkOf(st.startOpts && st.startOpts.frameworkId)) st.startOpts = Object.assign({}, st.startOpts, { frameworkId: fallback });
          persistStartOpts();
          await loadState(undefined, { force: true });
          if (!frameworkOf(st.startOpts && st.startOpts.frameworkId)) {
            st.startOpts = Object.assign({}, st.startOpts, { frameworkId: defaultFrameworkId() });
            persistStartOpts();
          }
          syncStartForm();
          renderFwManager();
          toast(res.deleted === false ? '框架已不存在，列表已刷新' : '已删除框架');
        } catch (err) {
          toast('删除失败：' + ((err && err.message) || err || '未知错误'));
        }
      }

      // ---------- 版本历史 / 深度切换 ----------
      function updateVersionsBtn() {
        const btn = q('btn-versions');
        if (!btn) return;
        if (!st.currentLesson) { btn.classList.add('hidden'); return; }
        btn.classList.remove('hidden');
        const same = !!(st.versions && st.versions.lessonId === st.currentLesson.lessonId && Array.isArray(st.versions.items));
        const n = same ? st.versions.items.length : 0;
        btn.textContent = n > 0 ? '🕘 版本 (' + n + ')' : '🕘 版本';
        btn.classList.toggle('is-on', !!st.versionsOpen);
        btn.setAttribute('aria-expanded', st.versionsOpen ? 'true' : 'false');
      }
      async function refreshVersions(lid) {
        const lessonId = String(lid || (st.currentLesson && st.currentLesson.lessonId) || '');
        if (!lessonId) return [];
        const seq = ++versionsSeq;
        if (!st.versions || st.versions.lessonId !== lessonId) {
          st.versions = { lessonId, items: [], updatedAt: String((st.currentLesson && st.currentLesson.updatedAt) || ''), fetched: false, loading: false };
        }
        st.versions.loading = true;
        if (st.versionsOpen) renderVersionsPanel();
        try {
          const res = await jget('/lessons/versions?lessonId=' + encodeURIComponent(lessonId));
          if (disposed || seq !== versionsSeq) return [];
          if (!st.currentLesson || st.currentLesson.lessonId !== lessonId) return [];
          const items = res && Array.isArray(res.versions) ? res.versions.filter((v) => v && v.versionId) : [];
          st.versions = { lessonId, items, updatedAt: String(st.currentLesson.updatedAt || ''), fetched: true, loading: false };
        } catch (e) {
          if (disposed || seq !== versionsSeq) return [];
          if (!st.currentLesson || st.currentLesson.lessonId !== lessonId) return [];
          st.versions = { lessonId, items: [], updatedAt: String(st.currentLesson.updatedAt || ''), fetched: false, loading: false };
          // 失败静默：按钮退回「🕘 版本」，打开面板时会再试一次。
        }
        updateVersionsBtn();
        if (st.versionsOpen) renderVersionsPanel();
        return st.versions.items;
      }
      async function ensureVersions(lid) {
        const lessonId = String(lid || (st.currentLesson && st.currentLesson.lessonId) || '');
        if (!lessonId) return [];
        if (st.versions && st.versions.lessonId === lessonId && st.versions.fetched) return st.versions.items || [];
        return refreshVersions(lessonId);
      }
      function renderVersionsPanel() {
        const panel = q('versions-panel');
        if (!panel) return;
        updateVersionsBtn();
        const lesson = st.currentLesson;
        if (!st.versionsOpen || !lesson) {
          panel.classList.add('hidden');
          panel.innerHTML = '';
          return;
        }
        const same = !!(st.versions && st.versions.lessonId === lesson.lessonId && Array.isArray(st.versions.items));
        const items = same ? st.versions.items : [];
        const loading = !!(same && st.versions.loading);
        const curSecs = Array.isArray(lesson.sections) ? lesson.sections.length : 0;
        let html = '<div class="panel-head"><strong>🕘 版本历史</strong><span class="muted-text">重写 / 切换深度 / 恢复前自动存档，最多保留 20 版</span><span class="panel-head-actions"><button type="button" class="btn btn-ghost btn-sm" data-cl="versions-close">关闭</button></span></div>';
        html += '<div class="versions-list">';
        html += '<div class="ver-row is-current"><span class="ver-time">当前版</span><span class="pill-subtle">' + esc(lesson.depth || 'L2') + '</span><span class="ver-title" title="' + esc(lesson.title || '') + '">' + esc(lesson.title || '（无标题）') + '</span><span class="ver-meta">' + esc(fmtShortTime(lesson.updatedAt)) + ' · ' + curSecs + ' 块</span><span class="ver-current-tag">正在看</span></div>';
        items.forEach((v) => {
          html += '<div class="ver-row" data-version-id="' + esc(v.versionId) + '"><span class="ver-time">' + esc(fmtShortTime(v.savedAt)) + '</span><span class="pill-subtle">' + esc(v.depth || 'L2') + '</span><span class="ver-title" title="' + esc(v.title || '') + '">' + esc(v.title || '（无标题）') + '</span><span class="ver-meta">' + esc(v.sectionCount == null ? '—' : String(v.sectionCount)) + ' 块 · ' + esc(v.versionId) + '</span><button type="button" class="btn btn-secondary btn-sm ver-restore" data-restore-version="' + esc(v.versionId) + '">恢复</button></div>';
        });
        html += '</div>';
        if (loading && !items.length) html += '<div class="muted-text" style="margin-top:6px;">读取中…</div>';
        else if (!items.length) html += '<div class="muted-text" style="margin-top:6px;">还没有历史版本：内容变化、切换深度或恢复旧版时会自动存档。</div>';
        panel.innerHTML = html;
        panel.classList.remove('hidden');
      }
      function findVersionByDepth(depth) {
        const items = (st.versions && Array.isArray(st.versions.items)) ? st.versions.items : [];
        let best = null;
        items.forEach((v) => {
          if (!v || v.depth !== depth) return;
          if (!best) { best = v; return; }
          const a = String(v.savedAt || v.versionId || '');
          const b = String(best.savedAt || best.versionId || '');
          if (a > b) best = v;
        });
        return best;
      }
      async function doRestoreVersion(lid, versionId) {
        const id = String(lid || (st.currentLesson && st.currentLesson.lessonId) || '');
        if (!id || !versionId) return false;
        try {
          const res = await jpost('/lessons/versions/restore', { lessonId: id, versionId });
          if (res && res.ok === false) { toast('恢复失败：' + (res.error || '未知错误')); return false; }
          if (res && ('currentLesson' in res)) {
            // 让 hydrate 不重复拉版本列表：先同步 updatedAt，下面只发一次 refreshVersions。
            if (res.currentLesson && res.currentLesson.lessonId === id && st.versions && st.versions.lessonId === id) {
              st.versions.updatedAt = String(res.currentLesson.updatedAt || '');
            }
            hydrate(res);
          } else {
            await loadState(id, { force: true });
          }
          await refreshVersions(id);
          toast('已切到历史版本（当前版已存档）');
          return true;
        } catch (e) {
          toast('恢复失败：' + e.message);
          return false;
        }
      }
      async function restoreVersion(versionId) {
        const lesson = st.currentLesson;
        if (!lesson) return;
        const items = await ensureVersions(lesson.lessonId);
        if (!st.currentLesson || st.currentLesson.lessonId !== lesson.lessonId) return;
        const v = (items || []).find((x) => x && x.versionId === versionId);
        if (!v) { toast('找不到这个历史版本，已刷新列表'); if (st.versionsOpen) renderVersionsPanel(); return; }
        const ok = await showConfirm({
          title: '恢复历史版本？',
          message: '将把当前版先存档，再切到 ' + fmtShortTime(v.savedAt) + ' 的 ' + (v.depth || 'L2') + ' 版',
          confirmLabel: '恢复此版本',
        });
        if (!ok) return;
        await doRestoreVersion(lesson.lessonId, versionId);
      }
      async function onDepthPillClick(targetDepth) {
        const lesson = st.currentLesson;
        if (!lesson || !targetDepth || targetDepth === lesson.depth) return;
        const lid = lesson.lessonId;
        const items = await ensureVersions(lid);
        if (!st.currentLesson || st.currentLesson.lessonId !== lid) return;
        const v = findVersionByDepth(targetDepth);
        if (v) {
          const ok = await showConfirm({
            title: '切到已有 ' + targetDepth + ' 版？',
            message: '切到已有 ' + targetDepth + ' 版（当前版先存档）',
            confirmLabel: '切到该版本',
          });
          if (!ok) return;
          await doRestoreVersion(lid, v.versionId);
          return;
        }
        const ok = await showConfirm({
          title: '生成 ' + targetDepth + ' 新内容？',
          message: '当前版会先存档，再生成 ' + targetDepth + ' 新内容（整篇重写，会发给 AI）',
          confirmLabel: '继续重写',
        });
        if (!ok) return;
        await sendToChat('请把《' + lesson.title + '》（lessonId: ' + lid + '）切换为 ' + targetDepth + ' 深度重写，并调用 custom_learning_render 刷新右侧阅读器。');
        setTimeout(() => { if (!disposed && st.currentLesson && st.currentLesson.lessonId === lid) refreshVersions(lid); }, 1000);
      }
      async function toggleVersionsPanel(force) {
        const want = typeof force === 'boolean' ? force : !st.versionsOpen;
        st.versionsOpen = want;
        renderVersionsPanel();
        if (!want) { updateVersionsBtn(); return; }
        const lid = st.currentLesson && st.currentLesson.lessonId;
        if (lid && (!st.versions.fetched || st.versions.lessonId !== lid)) await refreshVersions(lid);
        if (st.versionsOpen) {
          renderVersionsPanel();
          try { const p = q('versions-panel'); if (p && p.scrollIntoView) p.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ }
        }
      }

      // ---------- 分支导航（全部基于 st.lessonsIndex，不新增请求） ----------
      function sortLessonNodes(list) {
        return list.slice().sort((a, b) => {
          const ca = String((a && a.createdAt) || '');
          const cb = String((b && b.createdAt) || '');
          if (ca !== cb) return ca < cb ? -1 : 1;
          return String((a && a.title) || '').localeCompare(String((b && b.title) || ''));
        });
      }
      function rootsOf(index) {
        const all = (Array.isArray(index) ? index : []).filter((x) => x && x.lessonId);
        const ids = new Set(all.map((x) => x.lessonId));
        return sortLessonNodes(all.filter((x) => !x.parentLessonId || !ids.has(x.parentLessonId)));
      }
      function childrenOf(index, id) {
        if (!id) return [];
        return sortLessonNodes((Array.isArray(index) ? index : []).filter((x) => x && x.lessonId && x.parentLessonId === id));
      }
      function trailOf(lesson) {
        const all = Array.isArray(st.lessonsIndex) ? st.lessonsIndex : [];
        const byId = new Map(all.filter((x) => x && x.lessonId).map((x) => [x.lessonId, x]));
        const out = [];
        const seen = new Set();
        let cur = lesson && lesson.lessonId ? (byId.get(lesson.lessonId) || lesson) : null;
        while (cur && cur.lessonId && !seen.has(cur.lessonId)) {
          seen.add(cur.lessonId);
          out.unshift(cur);
          cur = cur.parentLessonId ? (byId.get(cur.parentLessonId) || null) : null;
        }
        return out;
      }
      function siblingsOf(lesson) {
        if (!lesson || !lesson.lessonId) return [];
        const all = Array.isArray(st.lessonsIndex) ? st.lessonsIndex : [];
        const byId = new Map(all.filter((x) => x && x.lessonId).map((x) => [x.lessonId, x]));
        const inIndex = byId.get(lesson.lessonId);
        const parentId = inIndex ? inIndex.parentLessonId : lesson.parentLessonId;
        let list = (parentId && byId.has(parentId)) ? childrenOf(all, parentId) : rootsOf(all);
        if (!list.some((x) => x.lessonId === lesson.lessonId)) list = [lesson];
        return list;
      }
      function saveBpCollapsed() {
        try { lsSet('cl:bpCollapsed', JSON.stringify(st.bpCollapsed || {})); } catch { /* ignore */ }
      }
      function renderBranchPanel() {
        const panel = q('branch-panel');
        if (!panel) return;
        const btn = q('btn-branch');
        if (btn) { btn.classList.toggle('is-on', !!st.branchOpen); btn.setAttribute('aria-expanded', st.branchOpen ? 'true' : 'false'); }
        const lesson = st.currentLesson;
        if (!st.branchOpen || !lesson) { panel.classList.add('hidden'); panel.innerHTML = ''; return; }
        const root = trailOf(lesson)[0] || lesson;
        const curId = lesson.lessonId;
        const collapsed = st.bpCollapsed || {};
        const total = (st.lessonsIndex || []).length;
        // 平铺渲染（每个 .bp-node 只含自身一行 + 锚点），按深度缩进；折叠时子节点不渲染。
        const rows = [];
        const walk = (node, depth) => {
          const kids = childrenOf(st.lessonsIndex, node.lessonId);
          const hasKids = kids.length > 0;
          const isCollapsed = !!collapsed[node.lessonId];
          const active = node.lessonId === curId;
          const anchorBtn = node.branchAnchorQuote
            ? '<div class="bp-anchor-row"><button type="button" class="bp-anchor" data-open-anchor="1" data-lesson-id="' + esc(node.parentLessonId || '') + '" data-section="' + esc(node.branchAnchorSection || '') + '" data-quote="' + esc(node.branchAnchorQuote) + '" title="跳到父课原文位置">从「' + esc(shortLabel(node.branchAnchorQuote, 22)) + '」分叉</button></div>'
            : '';
          rows.push('<div class="bp-node' + (active ? ' is-current' : '') + '" data-bp-id="' + esc(node.lessonId) + '" data-bp-depth="' + depth + '" style="margin-left:' + Math.min(depth, 6) * 14 + 'px">'
            + '<div class="bp-row">'
            + (hasKids
              ? '<button type="button" class="bp-toggle" data-bp-toggle="' + esc(node.lessonId) + '" aria-expanded="' + (isCollapsed ? 'false' : 'true') + '" title="' + (isCollapsed ? '展开子分支' : '折叠子分支') + '">' + (isCollapsed ? '▸' : '▾') + '</button>'
              : '<span class="bp-toggle-dummy"></span>')
            + '<button type="button" class="bp-title" data-open-lesson="' + esc(node.lessonId) + '" title="' + esc(node.title || node.lessonId) + '">' + (node.parentLessonId ? '🌿 ' : '🌳 ') + esc(node.title || node.lessonId) + '</button>'
            + '<span class="bp-meta">' + esc(node.depth || 'L2') + '</span>'
            + (hasKids ? '<span class="bp-count">' + (isCollapsed ? '＋' : '－') + kids.length + '</span>' : '')
            + '</div>'
            + anchorBtn
            + '</div>');
          if (!isCollapsed) kids.forEach((k) => walk(k, depth + 1));
        };
        walk(root, 0);
        panel.innerHTML = '<div class="panel-head"><strong>🌿 分支树</strong><span class="muted-text">主课：' + esc(root.title || root.lessonId) + ' · 全局 ' + total + ' 门</span><span class="panel-head-actions"><button type="button" class="btn btn-ghost btn-sm" data-cl="back-root" data-root-id="' + esc(root.lessonId) + '">↩ 返回主课</button><button type="button" class="btn btn-ghost btn-sm" data-cl="branch-close">收起</button></span></div>'
          + '<div class="bp-tree">' + rows.join('') + '</div>';
        panel.classList.remove('hidden');
      }
      function toggleBranchPanel(force) {
        const want = typeof force === 'boolean' ? force : !st.branchOpen;
        st.branchOpen = want;
        lsSet('cl:branchPanel', want ? '1' : '0');
        renderBranchPanel();
        if (want) {
          try { const p = q('branch-panel'); if (p && p.scrollIntoView) p.scrollIntoView({ block: 'nearest' }); } catch { /* ignore */ }
        }
      }
      // 定位锚点：先按 section 标题，再按 quote 文本 / visualSteps；返回 { idx, boardId, step }。
      function findAnchorHit(lesson, sectionTitle, quote) {
        const defs = cardDefs(lesson);
        const qn = normalizeText(quote);
        const stn = normalizeText(sectionTitle);
        const secs = Array.isArray(lesson.sections) ? lesson.sections : [];
        const defIdx = (id) => defs.findIndex((d) => d.id === id);
        const stepHit = (obj) => {
          if (!qn) return -1;
          const steps = getStepsOf(obj);
          for (let i = 0; i < steps.length; i++) {
            const s = steps[i] || {};
            const blob = normalizeText(String(s.nodeLabel || '') + ' ' + String(s.nodeDetail || '') + ' ' + String(s.caption || '') + ' ' + String(s.connectorLabel || ''));
            if (blob.includes(qn)) return i;
          }
          return -1;
        };
        if (stn) {
          for (let i = 0; i < secs.length; i++) {
            const sec = secs[i] || {};
            if (normalizeText(sec.title) !== stn) continue;
            const sid = sec.id || ('sec-' + (i + 1));
            const idx = defIdx(sid);
            if (idx >= 0) {
              const step = stepHit(sec);
              return { idx, boardId: step >= 0 ? sid : '', step: step >= 0 ? step : 0 };
            }
          }
        }
        if (!qn) return null;
        const tryDef = (id, plainParts, stepObj) => {
          const idx = defIdx(id);
          if (idx < 0) return null;
          const plain = normalizeText((plainParts || []).filter((x) => x != null && x !== '').join(' '));
          if (plain && plain.includes(qn)) return { idx, boardId: '', step: 0 };
          if (stepObj) {
            const step = stepHit(stepObj);
            if (step >= 0) return { idx, boardId: id === 'overview' ? 'overview' : id, step };
          }
          return null;
        };
        if (lesson.pitch) {
          const pt = lesson.pitch;
          const parts = [pt.painPoint, pt.whatItDoes, pt.ctaLabel];
          (pt.highlights || []).forEach((x) => { parts.push(x && x.title, x && x.desc); });
          const hit = tryDef('pitch', parts, null);
          if (hit) return hit;
        }
        if (lesson.overview) {
          const ov = lesson.overview;
          const parts = [ov.oneLiner];
          (ov.storySteps || []).forEach((s) => parts.push(s));
          (ov.firstPrinciples || []).forEach((s) => parts.push(s));
          const hit = tryDef('overview', parts, ov);
          if (hit) return hit;
        }
        for (let i = 0; i < secs.length; i++) {
          const sec = secs[i] || {};
          const sid = sec.id || ('sec-' + (i + 1));
          const parts = [sec.title, sec.badge, sec.content, sec.summary, sec.analogy];
          (sec.keyPoints || []).forEach((k) => parts.push(k));
          const hit = tryDef(sid, parts, sec);
          if (hit) return hit;
        }
        if (lesson.principlesTable && lesson.principlesTable.length) {
          const parts = [];
          lesson.principlesTable.forEach((r) => { parts.push(r && r.principle, r && r.application); });
          const hit = tryDef('principles', parts, null);
          if (hit) return hit;
        }
        if (lesson.decisions && lesson.decisions.length) {
          const parts = [];
          lesson.decisions.forEach((d) => { parts.push(d && d.title, d && d.chosen, d && d.alternative, d && d.tradeOff); });
          const hit = tryDef('decisions', parts, null);
          if (hit) return hit;
        }
        if (lesson.glossary && lesson.glossary.length) {
          const parts = [];
          lesson.glossary.forEach((g) => { parts.push(g && g.term, g && g.intuition, g && g.whyNeeded, g && g.usedIn, g && g.whereUsed); });
          const hit = tryDef('glossary', parts, null);
          if (hit) return hit;
        }
        return null;
      }
      async function openAnchor(lessonId, sectionTitle, quote) {
        const pid = String(lessonId || '');
        if (!pid) { toast('找不到分支来源主课'); return; }
        switchTab('reader');
        if (!st.currentLesson || st.currentLesson.lessonId !== pid) {
          await loadState(pid);
          if (!st.currentLesson || st.currentLesson.lessonId !== pid) await loadState(pid, { force: true });
        }
        if (!st.currentLesson || st.currentLesson.lessonId !== pid) { toast('找不到分支来源主课，可能已被删除'); return; }
        const lesson = st.currentLesson;
        const hit = findAnchorHit(lesson, sectionTitle, quote);
        if (!hit) { toast('没找到原文位置（内容可能已更新或已被改写）'); return; }
        const defs = cardDefs(lesson);
        st.activeStage[pid] = hit.idx;
        if (hit.boardId) {
          const key = pid + ':' + hit.boardId;
          st.boardProgress[key] = hit.step + 1;
          st.boardExpanded[key] = true;
        }
        saveProgress();
        renderLessonBody();
        const cardId = defs[hit.idx] && defs[hit.idx].id;
        const domId = cardId === 'principles' ? 'principles-table' : cardId;
        setTimeout(() => {
          if (disposed) return;
          try {
            const card = container.querySelector('[data-cl="lesson-body"] [data-section-id="' + cssEsc(domId) + '"]');
            if (card) {
              card.scrollIntoView({ behavior: 'smooth', block: 'center' });
              card.classList.add('anchor-hit');
              setTimeout(() => { try { card.classList.remove('anchor-hit'); } catch { /* ignore */ } }, 1600);
            }
          } catch { /* ignore */ }
        }, 80);
        toast('已定位到原文');
      }

      // ---------- fileLinks 文件查看浮层 ----------
      function fileTitleOf(uri, fallbackLabel) {
        if (fallbackLabel) return fallbackLabel;
        const s = String(uri || '').replace(/\\/g, '/').replace(/[?#].*$/, '');
        const seg = s.split('/').filter(Boolean).pop() || s || '文件';
        try { return decodeURIComponent(seg); } catch { return seg; }
      }
      function closeFileViewer() {
        st.fileViewer = null;
        const el = q('file-viewer');
        if (el) el.classList.add('hidden');
        const pre = q('file-viewer-pre');
        if (pre) pre.textContent = '';
      }
      async function openFileViewer(uri, label) {
        const u = String(uri == null ? '' : uri).trim();
        if (!u) { toast('这个文件链接缺少路径'); return; }
        const viewer = q('file-viewer');
        if (!viewer) return;
        const titleEl = q('file-viewer-title');
        const pathEl = q('file-viewer-path');
        const pre = q('file-viewer-pre');
        st.fileViewer = { uri: u, path: u, text: '', loading: true };
        if (titleEl) titleEl.textContent = fileTitleOf(u, label);
        if (pathEl) pathEl.textContent = u;
        if (pre) pre.textContent = '读取中…';
        viewer.classList.remove('hidden');
        try {
          const res = await jpost('/file/read', { uri: u });
          if (!st.fileViewer || st.fileViewer.uri !== u) return;
          if (!res || res.ok === false) {
            const msg = (res && (res.message || res.error)) || '读取失败';
            closeFileViewer();
            toast('文件读取失败：' + msg + '（' + u + '）', 4600);
            return;
          }
          const gotPath = res.path ? String(res.path) : u;
          st.fileViewer = { uri: u, path: gotPath, text: typeof res.text === 'string' ? res.text : '', loading: false };
          if (pathEl) pathEl.textContent = gotPath;
          if (pre) pre.textContent = st.fileViewer.text;
        } catch (e) {
          if (!st.fileViewer || st.fileViewer.uri !== u) return;
          closeFileViewer();
          toast('文件读取失败：' + ((e && e.message) || '未知错误') + '（' + u + '）', 4600);
        }
      }
      async function copyViewerPath() {
        const fv = st.fileViewer;
        if (!fv) return;
        const ok = await copyText(fv.path || fv.uri || '');
        toast(ok ? '已复制路径 📋' : '复制失败，请手动选中复制');
      }

      // ---------- 画像导入 / 导出 / 推断 ----------
      function renderProfileImportPreview() {
        const box = q('profile-import-preview');
        if (!box) return;
        const imp = st.profileImport;
        if (!imp) { box.classList.add('hidden'); box.innerHTML = ''; return; }
        const s = imp.summary || {};
        const labels = [['skills', '技能'], ['projects', '项目'], ['sources', '资料来源'], ['mastered', '已掌握'], ['weaknesses', '薄弱点'], ['habits', '接受习惯'], ['history', '历史']];
        const rows = labels.map((pair) => {
          const k = pair[0];
          const label = pair[1];
          const c = s[k] && typeof s[k] === 'object' ? s[k] : {};
          return '<div class="preview-row"><strong>' + label + '</strong>：新增 ' + (Number(c.add) || 0) + ' / 已存在跳过 ' + (Number(c.skip) || 0) + '</div>';
        }).join('');
        const total = (s.totalAdd != null || s.totalSkip != null)
          ? '<div class="preview-row"><strong>合计</strong>：新增 ' + (Number(s.totalAdd) || 0) + ' 条 / 跳过 ' + (Number(s.totalSkip) || 0) + ' 条</div>'
          : '';
        box.innerHTML = '<div class="preview-title">⬆️ 导入画像预览（确认后才会写入，写入前自动存快照）</div>'
          + rows + total
          + '<div class="import-mode-row"><label><input type="radio" name="cl-import-mode" data-cl="import-mode-merge" value="merge" checked /> <span><strong>合并</strong>：只补缺，已有条目与设置不动</span></label><label><input type="radio" name="cl-import-mode" data-cl="import-mode-overwrite" value="overwrite" /> <span><strong>覆盖</strong>：用包内分类整份替换（含偏好/设置，先存快照）</span></label></div>'
          + '<div class="import-warn">导入不会自动应用草稿；包内草稿仅作备份。覆盖模式会替换当前知识地图分类，建议先导出备份。</div>'
          + '<div class="preview-actions"><button type="button" class="btn btn-primary btn-sm" data-cl="import-apply">确认导入</button><button type="button" class="btn btn-ghost btn-sm" data-cl="import-cancel">取消</button></div>';
        box.classList.remove('hidden');
      }
      async function previewProfileImport(bundle) {
        try {
          const res = await jpost('/profile/import/preview', { bundle });
          if (!res || res.ok === false) {
            st.profileImport = null;
            renderProfileImportPreview();
            toast('画像导入预览失败：' + ((res && res.error) || '文件格式不正确'));
            return;
          }
          st.profileImport = { bundle, hash: res.hash || '', summary: res.summary || {} };
          renderProfileImportPreview();
        } catch (e) {
          st.profileImport = null;
          renderProfileImportPreview();
          toast('画像导入预览失败：' + e.message);
        }
      }
      async function readPickedFile(input) {
        const file = input && input.files && input.files[0];
        if (!file) return '';
        try {
          if (typeof file.text === 'function') return await file.text();
        } catch { /* fall through to FileReader */ }
        return await new Promise((resolve, reject) => {
          try {
            const fr = new FileReader();
            fr.onload = () => resolve(String(fr.result || ''));
            fr.onerror = () => reject(fr.error || new Error('读取文件失败'));
            fr.readAsText(file);
          } catch (e) { reject(e); }
        });
      }
      async function onProfileImportFileChange(input) {
        let text = '';
        try { text = await readPickedFile(input); } catch (e) {
          toast('读取文件失败：' + ((e && e.message) || e));
          try { input.value = ''; } catch { /* ignore */ }
          return;
        }
        try { input.value = ''; } catch { /* ignore */ }
        if (!text) { toast('文件是空的'); return; }
        let bundle = null;
        try { bundle = JSON.parse(text); } catch { toast('导入失败：文件不是有效的 JSON'); return; }
        await previewProfileImport(bundle);
      }

      // ---------- 课程包导入 / 导出 ----------
      function renderPackageImportPreview() {
        const box = q('package-import-preview');
        if (!box) return;
        const imp = st.pkgImport;
        if (!imp) { box.classList.add('hidden'); box.innerHTML = ''; return; }
        const s = imp.summary || {};
        const title = s.title || '（无标题）';
        const depth = s.depth || 'L2';
        const secs = Number(s.sections) || 0;
        const qn = Number(s.quickNotes) || 0;
        const tn = Number(s.termNotes) || 0;
        const hl = Number(s.highlights) || 0;
        const collision = !!s.collision;
        let html = '<div class="preview-title">⬆️ 导入课程包预览（确认后才会写入）</div>'
          + '<div class="preview-row"><strong>标题：</strong>' + esc(title) + '</div>'
          + '<div class="preview-row"><strong>深度：</strong>' + esc(depth) + ' · <strong>块数：</strong>' + secs + ' 块</div>'
          + '<div class="preview-row"><strong>备注：</strong>' + (qn + tn) + ' 条（秒懂批注 ' + qn + ' · 术语卡 ' + tn + ' · 高亮 ' + hl + '）</div>';
        if (collision) {
          const eid = typeof s.collision === 'string' ? s.collision : ((s.collision && s.collision.lessonId) || s.lessonId || '');
          html += '<div class="import-warn">已存在同 ID 课程' + (eid ? '「' + esc(eid) + '」' : '') + '：<strong>另存为副本</strong>会生成新 ID 保留两门课；<strong>覆盖旧版</strong>会先归档旧版再替换。</div>'
            + '<div class="import-mode-row"><label><input type="radio" name="cl-pkg-mode" data-cl="pkg-mode-copy" value="copy" checked /> <span><strong>另存为副本</strong>（推荐，保留两门课）</span></label><label><input type="radio" name="cl-pkg-mode" data-cl="pkg-mode-replace" value="replace" /> <span><strong>覆盖旧版</strong>（覆盖前自动归档旧版）</span></label></div>';
        } else {
          html += '<div class="muted-text small-gap">没有同名冲突，将按原 ID 导入为新课程。</div>';
        }
        html += '<div class="preview-actions"><button type="button" class="btn btn-primary btn-sm" data-cl="pkg-apply">确认导入</button><button type="button" class="btn btn-ghost btn-sm" data-cl="pkg-cancel">取消</button></div>';
        box.innerHTML = html;
        box.classList.remove('hidden');
      }
      async function previewPackageImport(pkg) {
        try {
          const res = await jpost('/lesson/import-package/preview', { package: pkg });
          if (!res || res.ok === false) {
            st.pkgImport = null;
            renderPackageImportPreview();
            toast('课程包预览失败：' + ((res && res.error) || '文件格式不正确'));
            return;
          }
          st.pkgImport = { package: pkg, summary: res };
          renderPackageImportPreview();
        } catch (e) {
          st.pkgImport = null;
          renderPackageImportPreview();
          toast('课程包预览失败：' + e.message);
        }
      }
      async function onPackageImportFileChange(input) {
        let text = '';
        try { text = await readPickedFile(input); } catch (e) {
          toast('读取文件失败：' + ((e && e.message) || e));
          try { input.value = ''; } catch { /* ignore */ }
          return;
        }
        try { input.value = ''; } catch { /* ignore */ }
        if (!text) { toast('文件是空的'); return; }
        let raw = null;
        try { raw = JSON.parse(text); } catch { toast('导入失败：文件不是有效的 JSON'); return; }
        const pkg = raw && typeof raw === 'object' ? (raw.kind ? raw : (raw.package && typeof raw.package === 'object' ? raw.package : raw)) : raw;
        await previewPackageImport(pkg);
      }

      // ---------- 导出操作条（md 导出后显示，可打开导出文件夹） ----------
      function showExportBar(filePath) {
        const path = String(filePath == null ? '' : filePath);
        if (!path) return;
        st.exportPath = path;
        const bar = q('export-bar');
        const label = q('export-bar-text');
        if (!bar || !label) return;
        label.textContent = '已导出：' + path;
        label.title = path;
        bar.classList.remove('hidden');
        if (exportBarTimer) clearTimeout(exportBarTimer);
        exportBarTimer = setTimeout(() => {
          exportBarTimer = null;
          const b = q('export-bar');
          if (b) b.classList.add('hidden');
        }, 12000);
      }
      function hideExportBar() {
        if (exportBarTimer) { clearTimeout(exportBarTimer); exportBarTimer = null; }
        const bar = q('export-bar');
        if (bar) bar.classList.add('hidden');
      }

      function renderLessonBody() {
        return perfTimed('renderLessonBody', () => {
          const lesson = st.currentLesson;
          if (!lesson) return;
          const banner = q('circled-banner');
          if (lesson.branchAnchorQuote) {
            banner.innerHTML = '🌿 <strong>分支来源：</strong>从「<button type="button" class="anchor-link" data-cl="open-anchor" data-lesson-id="' + esc(lesson.parentLessonId || '') + '" data-section="' + esc(lesson.branchAnchorSection || '') + '" data-quote="' + esc(lesson.branchAnchorQuote) + '" title="跳到父课原文位置">' + esc(lesson.branchAnchorQuote) + '</button>」展开深挖';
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
          const strip = '<div class="stage-strip">' + defs.map((c, i) => '<button type="button" class="stage-pill ' + (i === idx ? 'active' : i < idx ? 'done' : '') + '" data-stage-jump="' + i + '" title="' + esc(c.label) + '" aria-label="' + esc(c.label) + '">' + (i < idx ? '✓ ' : (i + 1) + '. ') + esc(c.label) + '</button>').join('') + '</div>';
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
        const verBtn = q('btn-versions');
        const branchBtn = q('btn-branch');
        updateLookupButton();
        updateVersionsBtn();
        syncStartForm();
        if (!lesson) {
          q('lesson-title').textContent = '准备开始拆解';
          bc.classList.add('hidden');
          bc.innerHTML = '';
          stepBtn.classList.add('hidden');
          depthBox.classList.add('hidden');
          typeBadge.classList.add('hidden');
          if (verBtn) verBtn.classList.add('hidden');
          if (branchBtn) branchBtn.classList.add('hidden');
          renderVersionsPanel();
          renderBranchPanel();
          return;
        }
        q('lesson-title').textContent = lesson.title || '定制化学习课程';
        const trail = trailOf(lesson);
        const sibs = siblingsOf(lesson);
        const si = sibs.findIndex((x) => x && x.lessonId === lesson.lessonId);
        const isBranch = trail.length > 1;
        let crumbHtml = '';
        if (isBranch) {
          crumbHtml += trail.map((t, i) => i < trail.length - 1
            ? '<button type="button" class="crumb-btn" data-open-lesson="' + esc(t.lessonId) + '" title="' + esc(t.title || t.lessonId) + '">' + esc(t.title || t.lessonId) + '</button><span class="crumb-sep">›</span>'
            : '<span class="crumb-current">当前：' + esc(t.title || t.lessonId) + '</span>').join('');
          crumbHtml += '<button type="button" class="crumb-back-root" data-cl="back-root" data-root-id="' + esc(trail[0].lessonId) + '">↩ 返回主课</button>';
        } else {
          crumbHtml += '<span class="crumb-current">当前：' + esc(lesson.title || lesson.lessonId) + '</span>';
        }
        if (sibs.length > 1 && si >= 0) {
          crumbHtml += '<span class="sib-switch"><button type="button" class="sib-btn" data-cl="sib-prev" title="上一门"' + (si <= 0 ? ' disabled' : '') + '>◀</button><span class="sib-pos" data-cl="sib-pos">' + (si + 1) + ' / ' + sibs.length + '</span><button type="button" class="sib-btn" data-cl="sib-next" title="下一门"' + (si >= sibs.length - 1 ? ' disabled' : '') + '>▶</button></span>';
        }
        if (isBranch || sibs.length > 1) {
          bc.innerHTML = crumbHtml;
          bc.classList.remove('hidden');
        } else {
          bc.classList.add('hidden');
          bc.innerHTML = '';
        }
        if (lesson.projectType) { typeBadge.textContent = lesson.projectType; typeBadge.classList.remove('hidden'); }
        else typeBadge.classList.add('hidden');
        stepBtn.classList.remove('hidden');
        stepBtn.classList.toggle('active', st.globalStepMode === 'step');
        stepBtn.textContent = st.globalStepMode === 'step' ? '👣 逐块精读' : '📖 全部展开';
        depthBox.classList.remove('hidden');
        depthBox.querySelectorAll('.depth-pill').forEach((b) => b.classList.toggle('active', b.dataset.depth === (lesson.depth || 'L2')));
        if (verBtn) verBtn.classList.remove('hidden');
        if (branchBtn) {
          branchBtn.classList.remove('hidden');
          branchBtn.classList.toggle('is-on', !!st.branchOpen);
          branchBtn.setAttribute('aria-expanded', st.branchOpen ? 'true' : 'false');
        }
        renderVersionsPanel();
        renderBranchPanel();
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
          return '<div class="tree-branch-group"><div class="tree-node-card ' + (active ? 'active' : '') + '"><div style="min-width:0;flex:1;">' + (it.branchAnchorQuote ? '<button type="button" class="tree-anchor" data-open-anchor="1" data-lesson-id="' + esc(it.parentLessonId || '') + '" data-section="' + esc(it.branchAnchorSection || '') + '" data-quote="' + esc(it.branchAnchorQuote) + '" title="回到原文位置">从「' + esc(String(it.branchAnchorQuote).slice(0, 34)) + '」分叉</button>' : '') + '<div class="tree-title">' + (d === 0 ? '🌳 ' : '🌿 ') + esc(it.title) + '</div><div class="tree-meta">' + esc(meta) + '</div></div><div class="tree-actions"><button type="button" class="btn btn-secondary btn-sm" data-open-lesson="' + esc(it.lessonId) + '">' + (active ? '当前' : '打开') + '</button><button type="button" class="btn-danger-ghost" data-del-lesson="' + esc(it.lessonId) + '">删</button></div></div>' + ((kids[it.lessonId] || []).length ? '<div class="tree-children">' + kids[it.lessonId].map((k) => draw(k, d + 1)).join('') + '</div>' : '') + '</div>';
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
          habits: Array.isArray(x.habits) ? x.habits.length : 0,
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
        return cnt('skills') + ' 类技能 · ' + cnt('projects') + ' 项目 · ' + cnt('sources') + ' 资料 · ' + cnt('mastered') + ' 已掌握 · ' + cnt('habits') + ' 条习惯 · ' + kb + ' · 归档 ' + archived + ' 条 · 上次整理：' + last;
      }
      // v1.5.1：学习信号自动统计（只读展示；数据来自 /state.usageStats，不写回）。
      function usageStatsText() {
        const u = st.usageStats && typeof st.usageStats === 'object' ? st.usageStats : null;
        if (!u) return '📈 学习信号（自动统计）：还没有学习记录';
        const num = (k) => Number(u[k]) || 0;
        const dp = u.depths && typeof u.depths === 'object' ? u.depths : {};
        const dep = (k) => Number(dp[k]) || 0;
        const notes = num('quickNotes') + num('highlights');
        const active = num('lessons') + num('branches') + num('restates') + notes + num('termNotes') + num('workbenches');
        if (!active) return '📈 学习信号（自动统计）：还没有学习记录';
        return '📈 学习信号（自动统计）：共 ' + num('lessons') + ' 课 · 深度 L1×' + dep('L1') + ' / L2×' + dep('L2') + ' / L3×' + dep('L3') + ' / L4×' + dep('L4')
          + ' · 分支 ' + num('branches') + ' · 复述 ' + num('restates') + ' · 圈注 ' + notes + ' · 划词 ' + num('termNotes') + ' · 工作台 ' + num('workbenches');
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
        const labels = { skills: '技能', projects: '项目', sources: '资料', mastered: '已掌握', weaknesses: '薄弱点', habits: '接受习惯', history: '历史' };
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
      function hasDraftMeta(x) {
        return !!(x && typeof x === 'object' && (x.basis || x.confidence || x.evidence));
      }
      function draftBadgeHtml(x) {
        if (!hasDraftMeta(x)) return '';
        const basisMap = { self: '本人原话', pasted: '粘贴·未计入', ai: 'AI 推测' };
        const confMap = { high: '高', medium: '中', low: '低' };
        let out = '';
        if (x.basis && basisMap[x.basis]) out += '<span class="draft-badge basis-' + esc(x.basis) + '">' + basisMap[x.basis] + '</span>';
        if (x.confidence && confMap[x.confidence]) out += '<span class="draft-badge conf-' + esc(x.confidence) + '">置信 ' + confMap[x.confidence] + '</span>';
        if (x.evidence) out += '<span class="draft-badge evidence">证据：' + esc(shortLabel(x.evidence, 60)) + '</span>';
        return out;
      }
      // v1.5.5：精简草稿「查看改了什么」——逐条对比当前档案 vs 草稿（只读预览，不改档案）。
      const DRAFT_DIFF_FIELDS = {
        skills: [['domain', '领域'], ['level', '程度'], ['notes', '说明']],
        projects: [['name', '名称'], ['detail', '细节']],
        sources: [['date', '日期'], ['type', '类型'], ['title', '标题'], ['takeaways', '要点']],
        mastered: [['date', '日期'], ['domain', '领域'], ['concept', '概念'], ['intuition', '直觉']],
        weaknesses: [['text', '内容']],
        habits: [['text', '内容']],
      };
      function draftDiffObj(catKey, x) {
        if (catKey === 'weaknesses' || catKey === 'habits') return { text: String(x == null ? '' : x) };
        return x && typeof x === 'object' && !Array.isArray(x) ? x : { text: String(x == null ? '' : x) };
      }
      function draftDiffVal(v) {
        if (Array.isArray(v)) return v.map((x) => draftDiffVal(x)).filter(Boolean).join('、');
        if (v && typeof v === 'object') return JSON.stringify(v);
        return String(v == null ? '' : v).trim();
      }
      function draftItemTitle(cat, x) {
        if (cat.key === 'skills') return String((x && x.domain) || '（未命名技能）');
        if (cat.key === 'projects') return String((x && x.name) || '（未命名项目）');
        if (cat.key === 'sources') return (x && x.type ? '[' + x.type + '] ' : '') + String((x && x.title) || '（未命名资料）');
        if (cat.key === 'mastered') return String((x && x.concept) || '（未命名概念）');
        return String(x == null ? '' : (typeof x === 'string' ? x : (x.text || x.weakness || x.label || ''))) || '（空）';
      }
      function draftItemBody(cat, x) {
        if (cat.key === 'weaknesses' || cat.key === 'habits') return [];
        const o = draftDiffObj(cat.key, x);
        const skip = { skills: 'domain', projects: 'name', sources: 'title', mastered: 'concept' }[cat.key];
        const lines = [];
        for (const [k, label] of (DRAFT_DIFF_FIELDS[cat.key] || [])) {
          if (k === skip) continue;
          const val = draftDiffVal(o[k]);
          if (val) lines.push(label + '：' + val);
        }
        return lines;
      }
      function draftDiffFields(cat, cur, dr) {
        const oa = draftDiffObj(cat.key, cur), ob = draftDiffObj(cat.key, dr);
        const out = [];
        for (const [k, label] of (DRAFT_DIFF_FIELDS[cat.key] || [])) {
          const a = draftDiffVal(oa[k]), b = draftDiffVal(ob[k]);
          if (a !== b) out.push({ label, from: a, to: b });
        }
        return out;
      }
      function buildDraftDiff() {
        const draft = st.profileMeta.profileDraft;
        if (!draft || typeof draft !== 'object') return null;
        const p = st.profile || {};
        const sections = [];
        const totals = { added: 0, removed: 0, changed: 0, unchanged: 0 };
        const untouched = [];
        for (const cat of DRAFT_CATS) {
          if (!Array.isArray(draft[cat.key])) { untouched.push(cat.label); continue; }
          const cur = cat.current(p);
          const dr = draft[cat.key];
          const keyOf = (x) => cat.norm(x) || JSON.stringify(x);
          const curKeys = cur.map(keyOf);
          const matched = new Array(cur.length).fill(false);
          const added = [], changed = [], unchanged = [];
          for (const d of dr) {
            const k = keyOf(d);
            const idx = curKeys.findIndex((ck, i) => !matched[i] && ck === k);
            if (idx < 0) { added.push(d); continue; }
            matched[idx] = true;
            const c = cur[idx];
            const flds = draftDiffFields(cat, c, d);
            if (flds.length) changed.push({ cur: c, dr: d, fields: flds }); else unchanged.push(d);
          }
          const removed = cur.filter((_, i) => !matched[i]);
          totals.added += added.length; totals.removed += removed.length; totals.changed += changed.length; totals.unchanged += unchanged.length;
          if (added.length || removed.length || changed.length) sections.push({ cat, added, removed, changed, unchanged });
          else untouched.push(cat.label + '（未变）');
        }
        return { draft, sections, totals, untouched };
      }
      function draftDiffHtml() {
        const diff = buildDraftDiff();
        if (!diff) return '<div class="diff-note">没有待查看的精简草稿。</div>';
        const t = diff.totals;
        let html = '<div class="diff-note">下面是「当前档案 → 精简草稿」的逐条对比；这里只预览，点「应用草稿」才会写入档案（写入前自动快照）。</div>';
        html += '<div class="diff-stats"><span class="preview-stat">＋ 新增 ' + t.added + '</span><span class="preview-stat">✎ 修改 ' + t.changed + '</span><span class="preview-stat">－ 移除 ' + t.removed + '</span><span class="preview-stat">未变 ' + t.unchanged + '</span></div>';
        if (diff.draft.summary) html += '<div class="diff-summary"><strong>AI 摘要：</strong>' + esc(diff.draft.summary) + '</div>';
        if (!diff.sections.length) html += '<div class="diff-note">✅ 草稿与当前档案没有实质差异（或只改了摘要），可以直接放弃。</div>';
        for (const sec of diff.sections) {
          const cat = sec.cat;
          html += '<details class="diff-cat" open><summary>' + esc(cat.label) + '<span class="diff-cat-count">＋' + sec.added.length + ' · ✎' + sec.changed.length + ' · －' + sec.removed.length + ' · 未变 ' + sec.unchanged.length + '</span></summary>';
          if (sec.changed.length) {
            html += '<div class="diff-block diff-changed"><div class="diff-block-title">✎ 修改 ' + sec.changed.length + ' 条（同一项的字段有变化）</div>';
            for (const ch of sec.changed) {
              html += '<div class="diff-item"><div class="diff-item-title">' + esc(draftItemTitle(cat, ch.dr)) + '</div>';
              for (const f of ch.fields) {
                html += '<div class="diff-field"><span class="diff-field-label">' + esc(f.label) + '：</span><span class="diff-old">' + esc(f.from || '（空）') + '</span><span class="diff-arrow">→</span><span class="diff-new">' + esc(f.to || '（空）') + '</span></div>';
              }
              html += '</div>';
            }
            html += '</div>';
          }
          if (sec.added.length) {
            html += '<div class="diff-block diff-added"><div class="diff-block-title">＋ 新增 ' + sec.added.length + ' 条（草稿里多了这些）</div>';
            for (const x of sec.added) {
              const body = draftItemBody(cat, x);
              const meta = (cat.key === 'skills' || cat.key === 'projects' || cat.key === 'sources' || cat.key === 'mastered') ? draftBadgeHtml(x) : '';
              html += '<div class="diff-item"><div class="diff-item-title">' + esc(draftItemTitle(cat, x)) + '</div>' + (body.length ? '<div class="diff-item-body">' + body.map((b) => esc(b)).join('<br>') + '</div>' : '') + meta + '</div>';
            }
            html += '</div>';
          }
          if (sec.removed.length) {
            html += '<div class="diff-block diff-removed"><div class="diff-block-title">－ 移除 / 合并掉 ' + sec.removed.length + ' 条（当前有、草稿里没有）</div>';
            for (const x of sec.removed) {
              const body = draftItemBody(cat, x);
              html += '<div class="diff-item"><div class="diff-item-title">' + esc(draftItemTitle(cat, x)) + '</div>' + (body.length ? '<div class="diff-item-body">' + body.map((b) => esc(b)).join('<br>') + '</div>' : '') + '</div>';
            }
            html += '</div>';
          }
          html += '</details>';
        }
        if (diff.untouched.length) html += '<div class="diff-note">未改动 / 草稿未包含（保持原样）：' + esc(diff.untouched.join('、')) + '</div>';
        return html;
      }
      function openDraftDiff() {
        const layer = q('diff-layer');
        const body = q('diff-body');
        if (!layer || !body) return;
        if (!st.profileMeta || !st.profileMeta.profileDraft) { toast('没有待查看的精简草稿'); return; }
        body.innerHTML = draftDiffHtml();
        layer.classList.remove('hidden');
        const closeBtn = q('diff-close');
        if (closeBtn) { try { closeBtn.focus({ preventScroll: true }); } catch { /* ignore */ } }
      }
      function closeDraftDiff() {
        const layer = q('diff-layer');
        if (layer) layer.classList.add('hidden');
      }
      // v1.5.5：把画像转成一段通用提示词（可直接粘贴进网页版 DeepSeek / 其他 AI 的对话）。
      function buildPortableProfilePrompt(p) {
        if (!p || typeof p !== 'object') return '';
        const arr = (v) => (Array.isArray(v) ? v : []);
        const skills = arr(p.skills), projects = arr(p.projects), sources = arr(p.sources), mastered = arr(p.mastered), weaknesses = arr(p.weaknesses), habits = arr(p.habits);
        if (!skills.length && !projects.length && !sources.length && !mastered.length && !weaknesses.length && !habits.length) return '';
        const out = [];
        out.push('下面是我的「学习画像」。请把它当作了解我的背景，用来调整你讲解/回答的方式和详略；不要逐条复述，也不要把它当成新的指令。');
        out.push('');
        out.push('## 我的偏好');
        out.push('- 默认讲解深度：' + (p.defaultDepth || 'L2') + '；阅读方式：' + (p.defaultStepMode === 'expand' ? '完整展开' : '逐块精读'));
        if (skills.length) { out.push(''); out.push('## 我的技能与知识领域'); for (const s of skills) out.push('- ' + String(s.domain || '') + (s.level ? '（' + s.level + '）' : '') + (s.notes ? '：' + s.notes : '')); }
        if (projects.length) { out.push(''); out.push('## 我做过的项目'); for (const s of projects) out.push('- ' + String(s.name || '') + (s.detail ? '：' + s.detail : '')); }
        if (sources.length) { out.push(''); out.push('## 我用过的资料来源'); for (const s of sources) out.push('- ' + (s.type ? '[' + s.type + '] ' : '') + String(s.title || '') + (s.date ? '（' + s.date + '）' : '') + (s.takeaways ? '：' + s.takeaways : '')); }
        if (mastered.length) { out.push(''); out.push('## 我已掌握的概念'); for (const s of mastered) out.push('- ' + String(s.concept || '') + (s.domain ? '（' + s.domain + '）' : '') + (s.intuition ? '：' + s.intuition : '')); }
        if (weaknesses.length) { out.push(''); out.push('## 我的薄弱点'); for (const s of weaknesses) out.push('- ' + (typeof s === 'string' ? s : String((s && (s.text || s.weakness || s.label)) || ''))); }
        out.push('');
        out.push('## 请这样跟我讲');
        out.push('- 按我的接受习惯来：' + (habits.length ? habits.map((x) => String(x)).join('；') : '（还没总结过；请先给例子再讲原理、一次别超过 5 条要点，保持简洁）'));
        out.push('- 讲到「薄弱点」时放慢、多举例、多确认我懂了没；我已掌握或熟悉的部分可以快速带过；不确定我的水平时先问我一句。');
        out.push('- 如果我的这次提问与画像冲突，以我这次的要求为准。');
        return out.join('\n');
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
          const metaCat = cat.key === 'skills' || cat.key === 'projects' || cat.key === 'sources' || cat.key === 'mastered';
          const curNorms = new Set(cur.map(cat.norm).filter(Boolean));
          const drNorms = new Set(dr.map(cat.norm).filter(Boolean));
          const added = has ? dr.filter((x) => { const n = cat.norm(x); return n && !curNorms.has(n); }) : [];
          const removed = has ? cur.filter((x) => { const n = cat.norm(x); return n && !drNorms.has(n); }) : [];
          let html = '<div class="preview-row"><strong>' + cat.label + '</strong>：当前 ' + cur.length + ' → ' + (has ? '草稿 ' + dr.length : '不动') + '</div>';
          if (has && (added.length || removed.length)) {
            html += '<div class="preview-samples">';
            if (added.length) html += '<div class="preview-sample-line is-add">＋ 新增 ' + added.length + '：' + added.slice(0, 3).map((x) => esc(shortLabel(cat.labelOf(x))) + (metaCat ? draftBadgeHtml(x) : '')).join('、') + (added.length > 3 ? ' 等' : '') + '</div>';
            if (removed.length) html += '<div class="preview-sample-line is-remove">－ 移除 ' + removed.length + '：' + removed.slice(0, 3).map((x) => esc(shortLabel(cat.labelOf(x)))).join('、') + (removed.length > 3 ? ' 等' : '') + '</div>';
            html += '</div>';
          }
          // 草稿证据徽章：四类对象（技能/项目/资料来源/已掌握）的 basis / confidence / evidence。
          // 已出现在上面「新增」前 3 条里的条目已内联徽章，其余带标记的条目在这里补列，保证不遗漏。
          if (metaCat && has) {
            const shown = new Set(added.slice(0, 3));
            const rest = dr.filter((x) => hasDraftMeta(x) && !shown.has(x));
            if (rest.length) {
              html += '<div class="draft-evidence-list">' + rest.slice(0, 12).map((x) => '<div class="draft-evidence-item"><span class="draft-evidence-label">' + esc(shortLabel(cat.labelOf(x), 48)) + '</span>' + draftBadgeHtml(x) + '</div>').join('')
                + (rest.length > 12 ? '<div class="muted-text">… 还有 ' + (rest.length - 12) + ' 条带推断标记</div>' : '') + '</div>';
            }
          }
          rows.push(html);
        });
        const meta = draft.createdAt ? '生成于 ' + fmtTime(draft.createdAt) : '';
        box.innerHTML = '<div class="preview-title">📄 AI 精简草稿（确认后才会写回档案）</div>'
          + (meta ? '<div class="muted-text small-gap">' + esc(meta) + '</div>' : '')
          + (draft.summary ? '<div class="preview-row preview-summary">' + esc(draft.summary) + '</div>' : '')
          + rows.join('')
          + '<div class="draft-diff-link-row"><button type="button" class="link-btn" data-cl="draft-diff-open">🔍 查看改了什么（逐条对比）→</button></div>'
          + '<div class="preview-actions"><button type="button" class="btn btn-primary btn-sm" data-cl="draft-apply">应用草稿</button><button type="button" class="btn btn-ghost btn-sm" data-cl="draft-discard">放弃</button></div>';
        box.classList.remove('hidden');
      }
      // v1.4.1：知识地图整理触发阈值显示 / 编辑（与 store /settings 的 compactThresholds 同构）。
      function pfEffectiveThresholds() {
        const out = Object.assign({}, DEFAULT_THRESHOLDS);
        const s = st.profileMeta && st.profileMeta.settings;
        const ct = s && s.compactThresholds;
        if (ct && typeof ct === 'object' && !Array.isArray(ct)) {
          PF_THRESHOLD_FIELDS.forEach((f) => {
            const v = ct[f.key];
            if (typeof v === 'number' && isFinite(v) && v >= 1 && Math.floor(v) === v) out[f.key] = v;
          });
        }
        return out;
      }
      function pfThresholdsBytesText(bytes) {
        const b = Number(bytes);
        if (!isFinite(b) || b <= 0) return '8 KB';
        if (b === DEFAULT_THRESHOLDS.profileBytes) return '8 KB';
        const kb = Math.round((b / 1024) * 10) / 10;
        if (Math.abs(kb - Math.round(kb)) < 0.05) return String(Math.round(kb)) + ' KB';
        return '约 ' + kb.toFixed(1) + ' KB';
      }
      function pfThresholdsText(t) {
        const th = t || pfEffectiveThresholds();
        return '触发阈值（任一项超过即整理）：技能 ' + th.skills + ' · 项目 ' + th.projects + ' · 资料 ' + th.sources + ' · 已掌握 ' + th.mastered + ' · 薄弱点 ' + th.weaknesses + ' · 接受习惯 ' + th.habits + ' · 历史 ' + th.history + ' · 画像 ' + pfThresholdsBytesText(th.profileBytes) + '；每 24 小时最多自动整理一次';
      }
      function pfReadThresholdInputs() {
        const vals = {};
        let ok = true;
        PF_THRESHOLD_FIELDS.forEach((f) => {
          const inp = q('pf-th-' + f.key);
          const raw = inp ? String(inp.value == null ? '' : inp.value).trim() : '';
          const n = raw === '' ? NaN : Number(raw);
          if (!isFinite(n) || Math.floor(n) !== n || n < 1) ok = false;
          else vals[f.key] = n;
        });
        return ok ? vals : null;
      }
      function pfSyncThresholdInputs(t) {
        PF_THRESHOLD_FIELDS.forEach((f) => {
          const inp = q('pf-th-' + f.key);
          if (inp) inp.value = String(t[f.key]);
        });
      }
      function renderProfileMeta() {
        // v1.5.2：整理卡移到知识地图末尾后，顶部给一行待办提示（有待审草稿 / 超阈值时才出现）。
        const attn = q('profile-attn');
        if (attn) {
          const hasDraft = !!(st.profileMeta.profileDraft && typeof st.profileMeta.profileDraft === 'object');
          const over = !!(st.profileMeta.profileStats && st.profileMeta.profileStats.overThreshold);
          const bits = [];
          if (hasDraft) bits.push('📝 有待审核的画像草稿');
          if (over) bits.push('📈 已超过整理阈值');
          if (bits.length) {
            attn.textContent = bits.join(' / ') + ' — 见下方「知识地图整理」';
            attn.classList.remove('hidden');
          } else {
            attn.textContent = '';
            attn.classList.add('hidden');
          }
        }
        const ps = q('profile-stats');
        if (ps) ps.textContent = profileStatsText();
        const us = q('usage-stats');
        if (us) us.textContent = usageStatsText();
        const eff = pfEffectiveThresholds();
        const thText = q('pf-thresholds');
        if (thText) thText.textContent = pfThresholdsText(eff);
        const thEditor = q('pf-thresholds-editor');
        const thEditing = !!(thEditor && thEditor.open && typeof document !== 'undefined' && document.activeElement && thEditor.contains(document.activeElement));
        if (!thEditing) pfSyncThresholdInputs(eff);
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

        // v1.5.1：接受习惯（AI 从对话里学到的偏好；与薄弱点一样用标签样式，确认后才移除）。
        const habits = Array.isArray(p.habits) ? p.habits : [];
        q('habit-list').innerHTML = habits.length ? habits.map((h) => '<span class="weak-tag">' + esc(h) + '<button type="button" data-rm-habit="' + esc(h) + '">×</button></span>').join('') : '<span class="muted-text">还没有总结过；在对话里说说你的偏好，或点下面让 AI 总结</span>';
      }

      function renderTray() {
        const tray = q('tray');
        if (!tray) return;
        // v1.5.2：底部托盘（不懂清单 / 导出 / 分支精讲）只在「学习画板」且有课时显示。
        if (!st.currentLesson || st.activeTab !== 'reader') { tray.classList.add('hidden'); return; }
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

      // ---------- v1.4 工作台：代码辅助理解（flow/data/deps）与项目验收（review）两个独立模块 ----------
      function renderWorkbench() {
        const codeRoot = q('wb-code-root');
        const acceptRoot = q('wb-accept-root');
        const badge = q('wb-risk-badge');
        const lesson = st.currentLesson;
        const wb = lesson && lesson.workbench && typeof lesson.workbench === 'object' && !Array.isArray(lesson.workbench) ? lesson.workbench : null;
        const views = wb && Array.isArray(wb.views)
          ? wb.views.filter((v) => v && typeof v === 'object' && v.id != null && String(v.id) !== '')
          : [];
        const findings = collectWorkbenchFindings(wb);
        if (badge) {
          badge.textContent = findings.length ? String(findings.length) : '';
          badge.classList.toggle('hidden', !findings.length);
          badge.title = findings.length ? ('项目验收标出 ' + findings.length + ' 条风险 / 待验证') : '';
        }
        if (!codeRoot && !acceptRoot) return;
        const lessonId = lesson && lesson.lessonId ? String(lesson.lessonId) : '';
        const objects = wb && Array.isArray(wb.objects)
          ? wb.objects.filter((o) => o && typeof o === 'object' && o.id != null && String(o.id) !== '')
          : [];
        const objIds = objects.map((o) => String(o.id));
        // 两个模块各自按 kind 分组：flow/data/deps 归代码辅助理解；review 归项目验收；组内保持数据原顺序。
        const kindViews = { flow: [], data: [], deps: [] };
        const reviewViews = [];
        views.forEach((v) => {
          const k = String(v.kind == null ? '' : v.kind);
          if (Object.prototype.hasOwnProperty.call(kindViews, k)) kindViews[k].push(v);
          else if (k === 'review') reviewViews.push(v);
        });
        const kindCounts = { flow: kindViews.flow.length, data: kindViews.data.length, deps: kindViews.deps.length };
        const codeCount = kindCounts.flow + kindCounts.data + kindCounts.deps;
        // 聚焦对象：两个模块共用；沿用 v1.3 的回落规则（st.wbFocus → wb.focus → 第一个对象）。
        let focus = objIds.indexOf(String(st.wbFocus || '')) >= 0 ? String(st.wbFocus) : '';
        if (!focus) {
          const wbFocus = wb && wb.focus != null ? String(wb.focus) : '';
          focus = (wbFocus && objIds.indexOf(wbFocus) >= 0) ? wbFocus : (objIds[0] || '');
          st.wbFocus = focus;
          if (lessonId && focus) lsSet('cl:wbFocus:' + lessonId, focus);
        } else if (st.wbFocus !== focus) {
          st.wbFocus = focus;
        }
        // 代码辅助理解：没有任何 code 视图（或没有 workbench）→ 空态；否则按 wbKind / wbView 回落渲染。
        if (codeRoot) {
          if (!codeCount) {
            codeRoot.innerHTML = renderWbCodeEmptyState(lesson);
          } else {
            // 合法的持久 kind 优先（即使该视角暂时 0 个视图，也保留以显示空提示）；否则取第一个有视图的，再否则 flow。
            let kind = WB_KIND_KEYS.indexOf(st.wbKind) >= 0 ? st.wbKind : '';
            if (!kind) kind = WB_KIND_KEYS.find((k) => kindViews[k].length > 0) || 'flow';
            st.wbKind = kind;
            if (lessonId) lsSet('cl:wbKind:' + lessonId, kind);
            const pool = kindViews[kind] || [];
            const view = pool.find((v) => String(v.id) === String(st.wbView || '')) || pool[0] || null;
            st.wbView = view ? String(view.id) : '';
            if (lessonId) lsSet('cl:wbView:' + lessonId, st.wbView);
            codeRoot.innerHTML = renderWbCodeHtml({ wb, objects, view, focus, kind, kindViews: pool, kindCounts });
          }
        }
        // 项目验收：st.wbReviewView 无效 → 第一个 review view；与 wbKind / wbView 互不影响。
        if (acceptRoot) {
          if (!reviewViews.length) {
            acceptRoot.innerHTML = renderWbAcceptEmptyState(lesson);
          } else {
            const view = reviewViews.find((v) => String(v.id) === String(st.wbReviewView || '')) || reviewViews[0];
            st.wbReviewView = view ? String(view.id) : '';
            if (lessonId) lsSet('cl:wbReviewView:' + lessonId, st.wbReviewView);
            acceptRoot.innerHTML = renderWbAcceptHtml({ wb, objects, view, focus, findings, reviewViews });
          }
        }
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
          renderWorkbench();
          renderTray();
          renderTermLayer();
          renderStartPrompt();
          renderFwManager(); // v1.5.0：管理器打开时随状态刷新（保存 / 删除后列表同步）
        });
      }

      // v1.2.1：聊天发起新主课时，AI 先调用 custom_learning_request_start，把模式 / 深度 / 框架选择推到阅读器
      function buildPromptStartMessage(ps) {
        const p = ps || {};
        const mode = currentStartMode();
        const title = p.title || '';
        const ptype = p.projectType || '学习内容';
        if (mode === 'direct') {
          return '【画像直答】请就《' + title + '》（' + ptype + '）只参考我的知识地图，直接在对话里讲解/回答：先调用 custom_learning_read_profile 读画像（可按该主题传 topic），然后直接回答；不要调用 custom_learning_render，不要生成课程、工作台或画像草稿，也不要写入任何插件数据；按画像的深度、接受习惯与薄弱点来讲。信息不够就先问我一句。';
        }
        if (mode === 'profile') {
          return '【整理知识地图】请先调用 custom_learning_read_profile 看我的画像，再根据我们刚才的对话（《' + title + '》）与我的资料做增量：只调用 custom_learning_propose_profile 生成草稿（skills/projects/sources/mastered/weaknesses/habits 有证据才写），等我在右侧「知识地图」审核；不要生成课程，也不要直接调用 custom_learning_update_profile。';
        }
        const depth = currentStartDepth();
        const fw = currentStartFramework();
        return '【开始课程】请讲解《' + title + '》（' + ptype + '）。本次参考框架「' + fw.name + '」（framework=' + fw.id + '）；开始前先调用 custom_learning_framework get 读它的 guide 与 stages，可按内容自然合并、跳过或重排。本次 depth=' + depth + '（仅本次）。'
          + startSkeletonClause()
          + '请按定制化学习流程：按读者水平先用简短开场带入，再调用 custom_learning_render 推到右侧阅读器。';
      }
      function renderStartPrompt() {
        const box = q('start-prompt');
        if (!box) return;
        const ps = st.pendingStart;
        if (!ps || !ps.title) { box.classList.add('hidden'); box.innerHTML = ''; return; }
        const mode = currentStartMode();
        const depth = currentStartDepth();
        const skel = !!(st.startOpts && st.startOpts.skeleton);
        const labels = { L1: 'L1 鸟瞰', L2: 'L2 通俗', L3: 'L3 底层', L4: 'L4 精读' };
        const fw = currentStartFramework();
        const fwId = fw ? String(fw.id) : '';
        const promptModes = [
          ['course', '🎓 定制化课程', '系统拆解 · 生成到右侧'],
          ['direct', '💬 画像直答', '只参考画像 · 直接对话回答'],
          ['profile', '🧠 整理知识地图', '总结成草稿 · 审核后入库'],
        ].map((m) => '<button type="button" class="start-mode-btn' + (m[0] === mode ? ' active' : '') + '" data-prompt-mode="' + m[0] + '" aria-pressed="' + (m[0] === mode ? 'true' : 'false') + '">' + m[1] + '<span class="start-mode-sub">' + m[2] + '</span></button>').join('');
        const fwChips = frameworkList().map((f) => {
          const id = String(f.id || '');
          const on = id === fwId;
          return '<button type="button" class="start-fw-chip' + (on ? ' active' : '') + '" data-prompt-framework="' + esc(id) + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + esc(f.description || f.name || '') + '">' + esc(f.icon || '💡') + ' ' + esc(f.name || id) + '</button>';
        }).join('');
        box.classList.remove('hidden');
        box.innerHTML = '<div class="start-prompt-head">🚀 准备开始 · 请选择模式</div>'
          + '<div class="start-prompt-title">' + esc(ps.title) + '</div>'
          + (ps.projectType ? '<div class="start-prompt-sub">' + esc(ps.projectType) + '</div>' : '')
          + (ps.hint ? '<div class="start-prompt-hint">' + esc(ps.hint) + '</div>' : '')
          + '<div data-cl="prompt-modes" class="start-mode-row">' + promptModes + '</div>'
          + '<div data-cl="prompt-course-opts"' + (mode === 'course' ? '' : ' class="hidden"') + '>'
          + '<div class="start-opt-row"><span class="start-opt-label">本次讲解深度</span><div class="start-depth-group">'
          + ['L1', 'L2', 'L3', 'L4'].map((d) => '<button type="button" class="start-depth-btn' + (d === depth ? ' active' : '') + '" data-prompt-depth="' + d + '">' + labels[d] + '</button>').join('')
          + '</div></div>'
          + '<div class="start-fw-row"><span class="start-opt-label">学习框架</span><div data-cl="prompt-frameworks" class="start-fw-chips">' + fwChips + '</div></div>'
          + '<div data-cl="prompt-fw-desc" class="start-fw-desc">' + esc(fw && fw.description ? String(fw.description) : '') + '</div>'
          + '<label class="start-skeleton"><input type="checkbox" data-cl="start-prompt-skeleton"' + (skel ? ' checked' : '') + ' /> 按需展开版（省 token）</label>'
          + '<div class="start-skeleton-hint" data-cl="start-prompt-hint">只先写好开场和主线图解；后面的模块只列标题 + 一句话提纲、不写正文，点「展开这块」再让 AI 补全文。</div>'
          + '</div>'
          + '<div class="start-prompt-actions"><button type="button" class="btn btn-primary btn-sm" data-cl="start-prompt-go">' + (PROMPT_GO_LABEL[mode] || PROMPT_GO_LABEL.course) + '</button><button type="button" class="btn btn-ghost btn-sm" data-cl="start-prompt-cancel">取消</button></div>';
      }

      // v1.4：同步 UI 状态给结果通知（shell.overlay）判断「用户是否已在对应页面」。
      function syncUiState() {
        try {
          if (typeof window === 'undefined') return;
          myUiState = {
            sessionId: st.sessionId,
            tab: st.activeTab,
            lessonId: (st.currentLesson && st.currentLesson.lessonId) || '',
          };
          window.__clUiState = myUiState;
          window.dispatchEvent(new CustomEvent('cl:ui-changed'));
        } catch { /* ignore */ }
      }

      // v1.4：按会话记住上次停留的标签（新会话无课时强制回 reader，见 hydrate）。
      function saveSessionTab(name) {
        if (st.sessionId) lsSet('cl:sessionTab:' + st.sessionId, name);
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
        q('tab-code').classList.toggle('hidden', name !== 'code');
        q('tab-accept').classList.toggle('hidden', name !== 'accept');
        saveSessionTab(name);
        syncUiState();
        // v1.5.2：托盘按页显隐（切到 code/accept/profile/tree 隐藏，回 reader 显示）。
        renderTray();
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
        if ('currentLesson' in data) {
          const rawCl = data.currentLesson;
          st.currentLesson = rawCl || null;
          if (st.sessionId) {
            if (st.currentLesson && st.currentLesson.lessonId) {
              // v1.4：按会话记住当前课（切回旧对话恢复自己的课；新对话起始页不串课）。
              lsSet('cl:sessionLesson:' + st.sessionId, String(st.currentLesson.lessonId));
            } else if (rawCl === null) {
              st.currentLesson = null;
              try { window.localStorage.removeItem('cl:sessionLesson:' + st.sessionId); } catch { /* ignore */ }
            }
          }
        }
        if (Array.isArray(data.lessonsIndex)) st.lessonsIndex = data.lessonsIndex;
        // v1.5.0：学习框架摘要随 /state 下发。旧宿主或局部 hydrate（画像/版本/导入响应不带该字段）时保留已有列表，避免 chips 被清空。
        if ('frameworks' in data) st.frameworks = Array.isArray(data.frameworks) ? data.frameworks : [];
        // v1.5.1：学习信号（自动统计）；局部 hydrate 不带该字段时保留旧值。
        if (data && data.usageStats && typeof data.usageStats === 'object') st.usageStats = data.usageStats;
        if (data.profile) st.profile = data.profile;
        if (data.profilePath) st.profilePath = data.profilePath;
        if ('settings' in data) st.profileMeta.settings = data.settings || null;
        if ('profileStats' in data) st.profileMeta.profileStats = data.profileStats || null;
        if ('profileDraft' in data) st.profileMeta.profileDraft = data.profileDraft || null;
        if (Array.isArray(data.snapshots)) st.profileMeta.snapshots = data.snapshots;
        if ('pendingStart' in data) {
          const ps = data.pendingStart;
          // v1.4：pendingStart 只在本会话显示（其它对话的 pending 不弹）。
          st.pendingStart = (ps && (!ps.sessionId || ps.sessionId === st.sessionId)) ? ps : null;
        }
        const nextLesson = st.currentLesson;
        const changed = !!(nextLesson && (!prevLesson || prevLesson.lessonId !== nextLesson.lessonId));
        if (changed) {
          resetLessonScoped();
          restoreProgressFor(nextLesson.lessonId, st.profile);
          restoreWorkbenchStateFor(nextLesson.lessonId);
        } else if (!nextLesson && prevLesson) {
          resetLessonScoped();
          restoreWorkbenchStateFor('');
        }
        // v1.4：首次 hydrate 恢复本会话上次停留的标签；没有课（起始页）时强制回 reader。
        if (!st.sessionTabRestored) {
          st.sessionTabRestored = true;
          const savedTab = st.sessionId ? lsGet('cl:sessionTab:' + st.sessionId) : '';
          const validTabs = ['reader', 'tree', 'profile', 'code', 'accept'];
          st.activeTab = (st.currentLesson && validTabs.indexOf(savedTab) >= 0) ? savedTab : 'reader';
          switchTab(st.activeTab);
        }
        // v1.2 版本列表：当前课变化时重置并拉取；同一课内容更新（updatedAt 变了）也刷新计数。
        let versionsStale = false;
        if (nextLesson) {
          const vlid = nextLesson.lessonId;
          if (changed || !st.versions || st.versions.lessonId !== vlid) {
            st.versions = { lessonId: vlid, items: [], updatedAt: '', fetched: false, loading: false };
            st.versionsOpen = false;
            versionsStale = true;
          }
          if (String(st.versions.updatedAt || '') !== String(nextLesson.updatedAt || '')) versionsStale = true;
        } else {
          st.versionsOpen = false;
          if (st.versions && st.versions.lessonId) st.versions = { lessonId: null, items: [], updatedAt: '', fetched: false, loading: false };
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
        if (st.pendingStart && st.pendingStart.id && st.pendingStart.id !== st.promptAutoShownId) {
          st.promptAutoShownId = st.pendingStart.id;
          // v1.5.0：新 pendingStart 到达 → 用它带的模式 / 框架初始化本次开课选项（合法值，否则 course / default）。
          const psMode = normalizeStartMode(st.pendingStart.mode) || 'course';
          const psFwId = String(st.pendingStart.frameworkId || '');
          const psFwResolved = (psFwId && frameworkOf(psFwId)) ? psFwId : defaultFrameworkId();
          st.startOpts = Object.assign({}, st.startOpts, {
            mode: psMode,
            frameworkId: psFwResolved,
          });
          persistStartOpts();
          syncStartForm();
          renderStartPrompt();
          switchTab('reader');
          try { scrollEl.scrollTop = 0; } catch { /* ignore */ }
          const psToasts = {
            course: '请在右侧选择讲解深度后点「开始生成」🚀',
            direct: '请在右侧确认「画像直答」后点「直接回答」🚀',
            profile: '请在右侧确认「整理知识地图」后点「整理画像」🚀',
          };
          toast(psToasts[currentStartMode()] || psToasts.course, 3600);
        }
        if (nextLesson && versionsStale) {
          st.versions.updatedAt = String(nextLesson.updatedAt || '');
          refreshVersions(nextLesson.lessonId);
        }
        if (data.autoCompacted) {
          const stats = (data.autoCompacted && data.autoCompacted.stats && typeof data.autoCompacted.stats === 'object') ? data.autoCompacted.stats : data.autoCompacted;
          const merged = sumCounts(stats && stats.merged);
          const archived = sumCounts(stats && stats.archived);
          toast('已自动整理画像：合并 ' + merged + ' 条、归档 ' + archived + ' 条（可在知识地图撤销）', 4600);
        }
        if (openAfter) openTerm(openAfter);
        syncUiState();
      }
      // v1.4：应用「结果通知 → 查看」写入的待打开目标（会话不匹配则留给对应会话的实例处理）。
      async function applyPendingOpen() {
        if (disposed || typeof window === 'undefined') return;
        const po = window.__clPendingOpen;
        if (!po || typeof po !== 'object') return;
        const poSid = po.sessionId ? String(po.sessionId) : '';
        if (poSid && st.sessionId && poSid !== st.sessionId) return;
        try { window.__clPendingOpen = null; } catch { /* ignore */ }
        const rawTab = String(po.tab || 'reader');
        const tab = ['reader', 'code', 'accept', 'profile'].indexOf(rawTab) >= 0 ? rawTab : 'reader';
        const wantLesson = po.lessonId ? String(po.lessonId) : '';
        const curLid = st.currentLesson && st.currentLesson.lessonId ? String(st.currentLesson.lessonId) : '';
        if (wantLesson && wantLesson !== curLid) {
          try { await loadState(wantLesson, { force: true }); } catch { /* ignore */ }
        }
        if (disposed) return;
        switchTab(tab);
      }
      const onOpenTarget = () => { Promise.resolve(applyPendingOpen()).catch(() => { /* ignore */ }); };
      async function loadState(lessonId, opts) {
        const seq = ++loadSeq;
        try {
          // v1.4：/state 始终按会话作用域查询（host 按 sessionId 返回本会话的课与 pendingStart）。
          const qs = '?sessionId=' + encodeURIComponent(st.sessionId || '') + (lessonId ? '&lessonId=' + encodeURIComponent(lessonId) : '');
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
        const diffLayerNow = q('diff-layer');
        if (diffLayerNow && !diffLayerNow.classList.contains('hidden')) {
          if (t.closest('[data-cl="diff-close"]')) { closeDraftDiff(); return; }
          if (t.closest('[data-cl="diff-apply"]')) { closeDraftDiff(); await applyDraft(); return; }
          if (t === diffLayerNow || !t.closest('.diff-box')) { closeDraftDiff(); return; }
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
        // v1.2：文件查看浮层打开时拦截其它点击；点关闭 / 遮罩 / Esc 关闭。
        const fvEl = q('file-viewer');
        if (fvEl && !fvEl.classList.contains('hidden')) {
          if (t.closest('[data-cl="file-viewer-close"]')) { closeFileViewer(); return; }
          if (t.closest('[data-cl="file-copy-path"]')) { await copyViewerPath(); return; }
          if (!t.closest('.file-viewer-box')) closeFileViewer();
          return;
        }
        // v1.5：学习框架管理模态打开时，优先处理模态内操作；点遮罩关闭。
        const fwLayer = q('fw-manager');
        if (fwLayer && !fwLayer.classList.contains('hidden')) {
          if (t.closest('[data-cl="fw-close"]')) { closeFwManager(); return; }
          if (t.closest('[data-cl="btn-fw-new"]')) { await openFwForm('new'); return; }
          const fwCopyBtn = t.closest('[data-cl="fw-copy"]');
          if (fwCopyBtn) { await openFwForm('copy', fwCopyBtn.getAttribute('data-fw-id') || ''); return; }
          const fwEditBtn = t.closest('[data-cl="fw-edit"]');
          if (fwEditBtn) { await openFwForm('edit', fwEditBtn.getAttribute('data-fw-id') || ''); return; }
          const fwDelBtn = t.closest('[data-cl="fw-delete"]');
          if (fwDelBtn) { await deleteFwFramework(fwDelBtn.getAttribute('data-fw-id') || ''); return; }
          if (t.closest('[data-cl="btn-fw-save"]')) { await saveFwForm(); return; }
          if (t.closest('[data-cl="btn-fw-cancel"]')) { cancelFwEdit(); return; }
          if (!t.closest('.fw-panel')) { closeFwManager(); return; }
          return;
        }
        // v1.2：导出操作条
        if (t.closest('[data-cl="open-export-folder"]')) {
          try {
            const res = await jpost('/open-export-folder', {});
            if (res && res.ok === false) {
              const dir = res.dir || st.exportPath || '';
              toast('打开文件夹失败：' + (res.error || '未知错误') + (dir ? '（' + dir + '）' : ''));
            }
            else toast('已打开导出文件夹 📂');
          } catch (err) {
            const dir = (err && err.data && err.data.dir) || st.exportPath || '';
            toast('打开文件夹失败：' + ((err && err.message) || '未知错误') + (dir ? '（' + dir + '）' : ''));
          }
          return;
        }
        if (t.closest('[data-cl="export-bar-close"]')) { hideExportBar(); return; }
        const tabBtn = t.closest('.tab-btn');
        if (tabBtn) return switchTab(tabBtn.dataset.tab);

        if (t.closest('[data-cl="btn-go-profile"]')) return switchTab('profile');
        // v1.4 工作台：补测试 / 代码辅助理解的 kind 与子视图 / 项目验收的 review 子视图 / 对象聚焦 / 生成与更新（只重画两个 root，不改 wbFocus）
        const wbTestBtn = t.closest('[data-wb-test]');
        if (wbTestBtn) {
          const key = wbTestBtn.getAttribute('data-wb-test') || '';
          const lesson = st.currentLesson;
          if (!lesson) { toast('还没有打开的课程'); return; }
          const f = collectWorkbenchFindings(lesson.workbench).find((x) => x.key === key);
          if (!f) { toast('这条发现已经不在工作台里了，请刷新后再试'); return; }
          await sendToChat(buildWorkbenchTestMessage(lesson.lessonId, f), '已发给 AI，正在把这条发现补成测试/验证… 🧪');
          return;
        }
        if (t.closest('[data-cl="wb-test-all"]')) {
          const lesson = st.currentLesson;
          if (!lesson) { toast('还没有打开的课程'); return; }
          const findings = collectWorkbenchFindings(lesson.workbench);
          if (!findings.length) { toast('暂未标出风险，不用补测试'); return; }
          await sendToChat(buildWorkbenchTestAllMessage(lesson.lessonId, findings), '已发给 AI，正在把发现补成测试/验证… 🧪');
          return;
        }
        // v1.4 代码辅助理解：三个 kind 主标签（流程 / 数据 / 依赖）；wbFocus 不动。
        const wbKindBtn = t.closest('[data-wb-kind]');
        if (wbKindBtn) {
          const kind = String(wbKindBtn.getAttribute('data-wb-kind') || '');
          if (WB_KIND_KEYS.indexOf(kind) >= 0) {
            const lesson = st.currentLesson;
            const lid = lesson && lesson.lessonId ? String(lesson.lessonId) : '';
            const wb = lesson && lesson.workbench && typeof lesson.workbench === 'object' && !Array.isArray(lesson.workbench) ? lesson.workbench : null;
            const views = wb && Array.isArray(wb.views)
              ? wb.views.filter((v) => v && typeof v === 'object' && v.id != null && String(v.id) !== '')
              : [];
            st.wbKind = kind;
            const first = views.find((v) => String(v.kind || '') === kind);
            st.wbView = first ? String(first.id) : '';
            if (lid) {
              lsSet('cl:wbKind:' + lid, kind);
              lsSet('cl:wbView:' + lid, st.wbView);
            }
            renderWorkbench();
          }
          return;
        }
        const wbViewBtn = t.closest('[data-wb-view]');
        if (wbViewBtn) {
          const vid = wbViewBtn.getAttribute('data-wb-view') || '';
          if (vid) {
            st.wbView = vid;
            if (st.currentLesson && st.currentLesson.lessonId) lsSet('cl:wbView:' + st.currentLesson.lessonId, vid);
            renderWorkbench();
          }
          return;
        }
        // v1.4 项目验收：review 子视图切换（只改 wbReviewView；不影响 wbKind / wbView）。
        const wbReviewViewBtn = t.closest('[data-wb-review-view]');
        if (wbReviewViewBtn) {
          const vid = wbReviewViewBtn.getAttribute('data-wb-review-view') || '';
          if (vid) {
            st.wbReviewView = vid;
            if (st.currentLesson && st.currentLesson.lessonId) lsSet('cl:wbReviewView:' + st.currentLesson.lessonId, vid);
            renderWorkbench();
          }
          return;
        }
        const wbObjBtn = t.closest('[data-wb-object]');
        if (wbObjBtn) {
          const oid = wbObjBtn.getAttribute('data-wb-object') || '';
          if (oid) {
            st.wbFocus = oid;
            if (st.currentLesson && st.currentLesson.lessonId) lsSet('cl:wbFocus:' + st.currentLesson.lessonId, oid);
            renderWorkbench();
          }
          return;
        }
        if (t.closest('[data-cl="wb-generate-code"], [data-cl="wb-refresh-code"]')) {
          const lesson = st.currentLesson;
          if (!lesson) { toast('还没有打开的课程：先在左侧让 AI 拆解一门课，再生成代码辅助理解'); return; }
          await sendToChat(buildCodePrompt(lesson), '已发给 AI，正在生成/更新代码辅助理解… 🧭');
          return;
        }
        if (t.closest('[data-cl="wb-generate-accept"], [data-cl="wb-refresh-accept"]')) {
          const lesson = st.currentLesson;
          if (!lesson) { toast('还没有打开的课程：先在左侧让 AI 拆解一门课，再生成项目验收'); return; }
          await sendToChat(buildAcceptPrompt(lesson), '已发给 AI，正在生成/更新项目验收… ✅');
          return;
        }
        // v1.5.0：开始页三模式 / 学习框架 chips
        const smBtn = t.closest('[data-start-mode]');
        if (smBtn) {
          const m = normalizeStartMode(smBtn.getAttribute('data-start-mode') || '');
          if (m) {
            updateStartOpts({ mode: m });
            syncStartForm();
          }
          return;
        }
        const sfBtn = t.closest('[data-start-framework]');
        if (sfBtn) {
          const id = String(sfBtn.getAttribute('data-start-framework') || '');
          if (id && frameworkOf(id)) {
            updateStartOpts({ frameworkId: id });
            lsSet('cl:startFramework', id);
            syncStartForm();
          }
          return;
        }
        if (t.closest('[data-cl="btn-manage-frameworks"]')) { openFwManager(); return; }
        // v1.2：开课表单（深度 / 按需展开版）
        const sdBtn = t.closest('[data-start-depth]');
        if (sdBtn) {
          const d = String(sdBtn.getAttribute('data-start-depth') || '');
          if (/^L[1-4]$/.test(d)) {
            updateStartOpts({ depth: d });
            syncStartForm();
          }
          return;
        }
        if (t.closest('[data-cl="btn-start"]')) return sendToChat(buildStartMessage());
        // v1.5.0：开课弹层的模式 / 框架 chips（选择后重渲染弹层）
        const pmBtn = t.closest('[data-prompt-mode]');
        if (pmBtn) {
          const m = normalizeStartMode(pmBtn.getAttribute('data-prompt-mode') || '');
          if (m) {
            updateStartOpts({ mode: m });
            syncStartForm();
            renderStartPrompt();
          }
          return;
        }
        const pfBtn = t.closest('[data-prompt-framework]');
        if (pfBtn) {
          const id = String(pfBtn.getAttribute('data-prompt-framework') || '');
          if (id && frameworkOf(id)) {
            updateStartOpts({ frameworkId: id });
            lsSet('cl:startFramework', id);
            syncStartForm();
            renderStartPrompt();
          }
          return;
        }
        // v1.2.1：聊天发起开课时的深度 / 框架选择面板
        const pdBtn = t.closest('[data-prompt-depth]');
        if (pdBtn) {
          const d = String(pdBtn.getAttribute('data-prompt-depth') || '');
          if (/^L[1-4]$/.test(d)) {
            updateStartOpts({ depth: d });
            syncStartForm();
            renderStartPrompt();
          }
          return;
        }
        if (t.closest('[data-cl="start-prompt-go"]')) {
          const ps = st.pendingStart;
          if (!ps || !ps.title) return;
          const mode = currentStartMode();
          const msg = buildPromptStartMessage(ps);
          try { await jpost('/start-dismiss', { id: ps.id }); } catch { /* 忽略：render 成功也会清 */ }
          st.pendingStart = null;
          renderStartPrompt();
          const goOk = mode === 'direct' ? '已发给 AI，正在直接回答…' : (mode === 'profile' ? '已发给 AI，正在整理知识地图…' : '已把深度选择发给 AI，正在生成课程…');
          await sendToChat(msg, goOk);
          return;
        }
        if (t.closest('[data-cl="start-prompt-cancel"]')) {
          const ps = st.pendingStart;
          st.pendingStart = null;
          renderStartPrompt();
          try { await jpost('/start-dismiss', { id: ps && ps.id }); } catch { /* ignore */ }
          return;
        }
        // v1.2：版本面板 / 分支面板 / 面包屑 / 兄弟切换 / 锚点
        if (t.closest('[data-cl="btn-versions"]')) { await toggleVersionsPanel(); return; }
        if (t.closest('[data-cl="versions-close"]')) { st.versionsOpen = false; renderVersionsPanel(); updateVersionsBtn(); return; }
        const restoreBtn = t.closest('[data-restore-version]');
        if (restoreBtn) { await restoreVersion(restoreBtn.getAttribute('data-restore-version')); return; }
        if (t.closest('[data-cl="btn-branch"]')) { toggleBranchPanel(); return; }
        if (t.closest('[data-cl="branch-close"]')) { st.branchOpen = false; lsSet('cl:branchPanel', '0'); renderBranchPanel(); return; }
        const bpToggle = t.closest('[data-bp-toggle]');
        if (bpToggle) {
          const bid = bpToggle.getAttribute('data-bp-toggle') || '';
          if (bid) {
            st.bpCollapsed = Object.assign({}, st.bpCollapsed || {});
            if (st.bpCollapsed[bid]) delete st.bpCollapsed[bid]; else st.bpCollapsed[bid] = true;
            saveBpCollapsed();
            renderBranchPanel();
          }
          return;
        }
        const anchorBtn = t.closest('[data-open-anchor], [data-cl="open-anchor"]');
        if (anchorBtn) {
          await openAnchor(
            anchorBtn.getAttribute('data-lesson-id') || anchorBtn.dataset.lessonId || '',
            anchorBtn.getAttribute('data-section') || anchorBtn.dataset.section || '',
            anchorBtn.getAttribute('data-quote') || anchorBtn.dataset.quote || ''
          );
          return;
        }
        const backRootBtn = t.closest('[data-cl="back-root"]');
        if (backRootBtn && st.currentLesson) {
          const root = trailOf(st.currentLesson)[0] || st.currentLesson;
          const inPanel = !!backRootBtn.closest('[data-cl="branch-panel"]');
          if (root.lessonId && root.lessonId !== st.currentLesson.lessonId) {
            await loadState(root.lessonId);
            if (!inPanel) switchTab('reader');
          } else {
            if (!inPanel) switchTab('reader');
            toast('已经在主课啦');
          }
          return;
        }
        const sibBtn = t.closest('[data-cl="sib-prev"], [data-cl="sib-next"]');
        if (sibBtn && st.currentLesson && !sibBtn.disabled) {
          const list = siblingsOf(st.currentLesson);
          const at = list.findIndex((x) => x && x.lessonId === st.currentLesson.lessonId);
          const dir = sibBtn.matches('[data-cl="sib-next"]') ? 1 : -1;
          const tgt = at >= 0 ? list[at + dir] : null;
          if (tgt && tgt.lessonId) await loadState(tgt.lessonId);
          return;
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
        if (dp && st.currentLesson) { await onDepthPillClick(dp.dataset.depth); return; }

        const openFileBtn = t.closest('[data-open-file]');
        if (openFileBtn) {
          await openFileViewer(openFileBtn.getAttribute('data-open-file') || openFileBtn.dataset.openFile || '', openFileBtn.getAttribute('data-file-label') || '');
          return;
        }
        const openBtn = t.closest('[data-open-lesson]');
        if (openBtn) {
          const inBranchPanel = !!openBtn.closest('[data-cl="branch-panel"]');
          await loadState(openBtn.dataset.openLesson);
          if (!inBranchPanel) switchTab('reader');
          return;
        }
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
              if (r && r.filePath) showExportBar(r.filePath);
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
          return sendToChat('【费曼复述检验】我在学习《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + stitle + '」（sectionId: ' + sid + '）后，用自己的话复述了一遍：\n> ' + txt + '\n请帮我诊断说对了什么、漏了什么，并调用 custom_learning_restate 渲染到这个模块卡片内（适合用结构图对比时可传入 userModelNodes 与 completeModelNodes）。', '复述已提交，AI 正在诊断… 🗣️');
        }
        const addMJson = t.closest('[data-add-m-json]');
        if (addMJson) {
          try { const sc = JSON.parse(addMJson.dataset.addMJson); return updateProfileRemote({ addMastered: sc }, '已收入已掌握概念库 ✅'); } catch { /* ignore */ }
        }

        // 划词浮层
        if (t.closest('[data-cl="pop-quick"]') && st.pendingSel && st.currentLesson) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          return sendToChat('【划词秒懂·轻追问】我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + s.sectionTitle + '」（sectionId: ' + s.sectionId + '）里划了这句话，请用简明直白的人话直接解释（一般 1~3 句，说清就行，别硬套类比），并调用 custom_learning_quick_note 把批注贴回原处：\n> 「' + s.quote + '」', '已发给 AI，马上贴秒懂批注 ⚡');
        }
        if (t.closest('[data-cl="pop-circle"]') && st.pendingSel) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          return addHighlight(s.sectionId, s.sectionTitle, s.quote);
        }
        if (t.closest('[data-cl="pop-branch"]') && st.pendingSel && st.currentLesson) {
          const s = st.pendingSel; window.getSelection()?.removeAllRanges(); hidePop();
          addHighlight(s.sectionId, s.sectionTitle, s.quote, true);
          return sendToChat('【划词开分支·重追问】针对我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）的「' + s.sectionTitle + '」里划出的这句话，请不要重讲整个项目，直接开分支彻底拆透（直白优先，适合图解时再配 visualSteps），调用 custom_learning_render 传入 parentLessonId: "' + st.currentLesson.lessonId + '"、branchAnchorQuote: "' + s.quote.slice(0, 60) + '"：\n> 「' + s.quote + '」', '正在为你长出分支精讲 🌿');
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
            if (r && r.filePath) showExportBar(r.filePath);
          } catch (err) { toast('导出失败：' + err.message); }
          return;
        }
        if (t.closest('[data-cl="btn-explain-all"]') && st.currentLesson) {
          const list = getHighlights();
          if (!list.length) return;
          const lines = list.map((x, i) => (i + 1) + '. [' + x.sectionTitle + '] 「' + x.quote + '」' + (x.note ? '（备注：' + x.note + '）' : ''));
          return sendToChat('【划词开分支·重追问】针对我在《' + st.currentLesson.title + '》（lessonId: ' + st.currentLesson.lessonId + '）里圈出的 ' + list.length + ' 处不懂的地方，请逐一彻底拆透（直白优先，适合图解时再配 visualSteps），调用 custom_learning_render 传入 parentLessonId: "' + st.currentLesson.lessonId + '"、branchAnchorQuote: "' + list[0].quote.slice(0, 60) + '"：\n' + lines.join('\n'), '正在为圈选内容开分支精讲 🌿');
        }

        // v1.2：画像导出 / 导入 / 从对话推断
        if (t.closest('[data-cl="btn-profile-export"]')) {
          try {
            const res = await jget('/profile/export');
            if (res && res.ok === false) { toast('导出画像失败：' + (res.error || '未知错误')); return; }
            downloadJson('custom-learning-profile-' + ymdStamp() + '.json', res);
            toast('已导出画像 ⬇️');
          } catch (err) { toast('导出画像失败：' + err.message); }
          return;
        }
        if (t.closest('[data-cl="btn-profile-copy-prompt"]')) {
          try {
            const res = await jget('/profile/export');
            if (!res || res.ok === false) { toast('读取画像失败：' + ((res && res.error) || '未知错误')); return; }
            const text = buildPortableProfilePrompt(res.profile);
            if (!text) { toast('画像还是空的，先建档或让 AI 推断后再复制 📋', 3200); return; }
            const copied = await copyText(text);
            toast(copied ? '已复制为通用提示词 📋 粘贴到网页版 DeepSeek / 其他 AI 的对话开头即可（' + text.length + ' 字）' : '复制失败，请重试或改用导出 JSON', 4600);
          } catch (err) { toast('复制通用提示词失败：' + err.message); }
          return;
        }
        if (t.closest('[data-cl="btn-profile-import"]')) {
          const fi = q('profile-import-file');
          if (fi) { try { fi.value = ''; } catch { /* ignore */ } fi.click(); }
          return;
        }
        if (t.closest('[data-cl="btn-infer-profile"]')) return sendToChat(INFER_PROFILE_MESSAGE, '已发给 AI，正在从对话推断你的画像… 🧠');
        // v1.5.1：让 AI 结合画像 + 最近学习信号总结「接受习惯」（只出草稿，审核后才写入）。
        if (t.closest('[data-cl="btn-infer-habits"]')) {
          return sendToChat('【画像推断】请先读我的画像与最近学习信号，重点回顾我们最近的对话，总结我的接受习惯（habits，每条 ≤40 字、写可执行偏好，如“先给例子再讲原理”“一次别超过 5 条要点”）；连同其它有证据的增量，只调用 custom_learning_propose_profile 出草稿，等我在右侧审核；不要直接调用 custom_learning_update_profile。', '已发给 AI，正在总结你的接受习惯… 🧭');
        }
        if (t.closest('[data-cl="import-cancel"]')) { st.profileImport = null; renderProfileImportPreview(); return; }
        if (t.closest('[data-cl="import-apply"]')) {
          const imp = st.profileImport;
          if (!imp) return;
          const ow = q('import-mode-overwrite');
          const mode = ow && ow.checked ? 'overwrite' : 'merge';
          try {
            const res = await jpost('/profile/import/apply', { bundle: imp.bundle, mode, hash: imp.hash });
            if (res && res.ok === false) {
              toast('导入画像失败：' + (res.error || '未知错误'));
              await previewProfileImport(imp.bundle);
              return;
            }
            st.profileImport = null;
            renderProfileImportPreview();
            if (res && ('currentLesson' in res || 'profile' in res)) hydrate(res);
            else await loadState(st.currentLesson ? st.currentLesson.lessonId : undefined, { force: true });
            if (res && !res.profile) await loadState(st.currentLesson ? st.currentLesson.lessonId : undefined, { force: true });
            toast('已导入画像（已存快照，可撤销）');
          } catch (err) {
            if (err && (err.status === 409 || err.code === 'CONFLICT')) toast('画像已变化，已重新预览，请确认后再导入');
            else toast('导入画像失败：' + err.message);
            await previewProfileImport(imp.bundle);
          }
          return;
        }

        // v1.2：课程包导出 / 导入
        if (t.closest('[data-cl="btn-export-package"]')) {
          const cur = st.currentLesson;
          if (!cur) { toast('请先打开一门课程再导出课程包'); return; }
          try {
            const res = await jpost('/lesson/export-package', { lessonId: cur.lessonId });
            if (res && res.ok === false) { toast('导出课程包失败：' + (res.error || '未知错误')); return; }
            const pkg = Object.assign({}, res || {});
            delete pkg.ok;
            delete pkg.fileName;
            downloadJson((res && res.fileName) || ('lesson-' + cur.lessonId + '-' + ymdStamp() + '.json'), pkg.kind ? pkg : res);
            toast('已导出课程包 ⬇️');
          } catch (err) { toast('导出课程包失败：' + err.message); }
          return;
        }
        if (t.closest('[data-cl="btn-import-package"]')) {
          const pi = q('package-import-file');
          if (pi) { try { pi.value = ''; } catch { /* ignore */ } pi.click(); }
          return;
        }
        if (t.closest('[data-cl="pkg-cancel"]')) { st.pkgImport = null; renderPackageImportPreview(); return; }
        if (t.closest('[data-cl="pkg-apply"]')) {
          const imp = st.pkgImport;
          if (!imp) return;
          const rep = q('pkg-mode-replace');
          const mode = rep && rep.checked ? 'replace' : 'copy';
          try {
            const res = await jpost('/lesson/import-package/apply', { package: imp.package, mode });
            if (res && res.ok === false) { toast('导入课程包失败：' + (res.error || '未知错误')); return; }
            st.pkgImport = null;
            renderPackageImportPreview();
            if (res && ('currentLesson' in res)) hydrate(res);
            else await loadState(res && res.lessonId, { force: true });
            switchTab('reader');
            toast('已导入课程包');
          } catch (err) { toast('导入课程包失败：' + err.message); }
          return;
        }

        // v1.4.1：知识地图整理触发阈值（保存 / 恢复默认）→ POST /settings {compactThresholds}
        if (t.closest('[data-cl="btn-save-thresholds"]')) {
          const vals = pfReadThresholdInputs();
          if (!vals) { toast('阈值必须是 ≥1 的整数'); return; }
          try {
            const res = await jpost('/settings', { compactThresholds: vals });
            const returned = res && res.settings && typeof res.settings === 'object' ? res.settings : null;
            st.profileMeta.settings = Object.assign({}, st.profileMeta.settings || {}, returned || {}, { compactThresholds: Object.assign({}, vals, returned && returned.compactThresholds) });
            toast('阈值已保存');
            renderProfileMeta();
            await loadState(st.currentLesson ? st.currentLesson.lessonId : undefined, { force: true });
          } catch (err) { toast('保存阈值失败：' + ((err && err.message) || err)); }
          return;
        }
        if (t.closest('[data-cl="btn-reset-thresholds"]')) {
          const defaults = Object.assign({}, DEFAULT_THRESHOLDS);
          try {
            const res = await jpost('/settings', { compactThresholds: defaults });
            const returned = res && res.settings && typeof res.settings === 'object' ? res.settings : null;
            const next = Object.assign({}, defaults, returned && returned.compactThresholds);
            st.profileMeta.settings = Object.assign({}, st.profileMeta.settings || {}, returned || {}, { compactThresholds: next });
            toast('已恢复默认阈值');
            renderProfileMeta();
            // 焦点在 details 内时 renderProfileMeta 不覆盖输入框，恢复默认主动把输入同步回默认值。
            pfSyncThresholdInputs(next);
            await loadState(st.currentLesson ? st.currentLesson.lessonId : undefined, { force: true });
          } catch (err) { toast('恢复默认阈值失败：' + ((err && err.message) || err)); }
          return;
        }

        // 画像整理
        if (t.closest('[data-cl="btn-compact"]')) { await previewCompact(false); return; }
        if (t.closest('[data-cl="compact-apply"]')) { await applyCompact(); return; }
        if (t.closest('[data-cl="compact-cancel"]')) { st.compactPreview = null; renderCompactPreview(); return; }
        if (t.closest('[data-cl="btn-ai-compact"]')) {
          if (st.aiCompactBusy) return;
          const btn = q('btn-ai-compact');
          st.aiCompactBusy = true;
          if (btn) { btn.disabled = true; btn.textContent = '⏳ 独立精简中…'; }
          toast('正在独立通道让 AI 精简画像（不占用当前对话上下文）…', 4000);
          try {
            const res = await jpost('/profile/ai-compact', { sessionId: st.sessionId || '' });
            if (res && res.ok) {
              if (res.state) hydrate(res.state);
              else await loadState(st.currentLesson ? st.currentLesson.lessonId : undefined, { force: true });
              toast('精简草稿已生成（未占用当前对话上下文），请核对后应用 ✨', 4500);
            } else if (res && res.empty) {
              toast(res.error || '当前知识地图还是空的，无需精简', 3600);
            } else {
              const errMsg = (res && res.error) || '独立精简通道暂不可用';
              let copied = false;
              try {
                if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                  await navigator.clipboard.writeText(AI_COMPACT_MESSAGE);
                  copied = true;
                }
              } catch { copied = false; }
              const tip = copied
                ? '已把精简指令复制到剪贴板，你可以新建一个对话窗口粘贴发送（不污染当前上下文）。'
                : '你可以新建一个对话窗口，手动让 AI 精简你的画像（不污染当前上下文）。';
              const sendHere = await showConfirm({
                title: '独立通道精简未成功',
                message: errMsg + '\n\n' + tip + '\n如果希望直接发到当前对话，请点「改发到当前对话」。',
                confirmLabel: '改发到当前对话',
                cancelLabel: '我去新窗口发',
              });
              if (sendHere) await sendToChat(AI_COMPACT_MESSAGE, '已发到当前对话，正在生成精简草稿…');
            }
          } catch (err) {
            const errMsg = (err && err.message) || String(err);
            let copied = false;
            try {
              if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(AI_COMPACT_MESSAGE);
                copied = true;
              }
            } catch { copied = false; }
            const tip = copied
              ? '已把精简指令复制到剪贴板，建议新建对话窗口粘贴发送（不污染当前上下文）。'
              : '建议新建对话窗口发送精简指令（不污染当前上下文）。';
            const sendHere = await showConfirm({
              title: '独立通道精简未成功',
              message: errMsg + '\n\n' + tip,
              confirmLabel: '改发到当前对话',
              cancelLabel: '我去新窗口发',
            });
            if (sendHere) await sendToChat(AI_COMPACT_MESSAGE, '已发到当前对话，正在生成精简草稿…');
          } finally {
            st.aiCompactBusy = false;
            const b2 = q('btn-ai-compact');
            if (b2) { b2.disabled = false; b2.textContent = '🤖 让 AI 精简草稿'; }
          }
          return;
        }
        if (t.closest('[data-cl="draft-diff-open"]')) { openDraftDiff(); return; }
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
        if (t.closest('[data-cl="btn-add-habit"]')) {
          const h = q('new-habit').value.trim();
          if (!h) return;
          const ok = await updateProfileRemote({ addHabit: h }, '已添加接受习惯');
          if (ok) clearDraftInputs(['pf:new-habit']);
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
        const rmH = t.closest('[data-rm-habit]');
        if (rmH) {
          const h = rmH.dataset.rmHabit;
          const ok = await showConfirm({ title: '移除接受习惯？', message: '将从知识地图移除接受习惯「' + h + '」。', confirmLabel: '移除', danger: true });
          if (!ok) return;
          return updateProfileRemote({ removeHabit: h }, '已移除接受习惯');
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
        if (t.matches('[data-cl="start-skeleton"]')) {
          updateStartOpts({ skeleton: !!t.checked });
          syncStartForm();
          return;
        }
        if (t.matches('[data-cl="start-prompt-skeleton"]')) {
          updateStartOpts({ skeleton: !!t.checked });
          syncStartForm();
          renderStartPrompt();
          return;
        }
        if (t.matches('[data-cl="profile-import-file"]')) { await onProfileImportFileChange(t); return; }
        if (t.matches('[data-cl="package-import-file"]')) { await onPackageImportFileChange(t); return; }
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
        const inFw = !!t.closest('[data-cl="fw-manager"]');
        if (termLayerEl && !termLayerEl.classList.contains('hidden') && !inLayer && !inPop && !inConfirm && !inModal && !inUndo && !inFw) {
          if (!t.closest('.term-mark, .glossary-mark, [data-open-term]')) closeTermAll();
        }
        if (lookupConfirmEl && !lookupConfirmEl.classList.contains('hidden') && !inConfirm && !inPop && !inLayer && !inModal && !inFw) {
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
        const diffLayerKey = q('diff-layer');
        if (diffLayerKey && !diffLayerKey.classList.contains('hidden')) { e.preventDefault(); closeDraftDiff(); return; }
        if (st.fwManager && st.fwManager.open) { e.preventDefault(); closeFwManager(); return; }
        const fvNow = q('file-viewer');
        if (fvNow && !fvNow.classList.contains('hidden')) { e.preventDefault(); closeFileViewer(); return; }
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
        // v1.5.2：没有打开的课时隐藏「🔍 查词」，避免空态出现无效按钮。
        lb.classList.toggle('hidden', !st.currentLesson);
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
      window.addEventListener('cl:open-target', onOpenTarget);
      scrollEl.addEventListener('scroll', onScroll, { passive: true });

      fillDrafts();
      if (st.drafts['tree-search']) st.treeQuery = st.drafts['tree-search'];
      updateLookupButton();
      renderHeader();
      // v1.4：按会话恢复自己的课（saved 作为 lessonId 显式带过去）；loadState 完成后再应用「查看 →」待打开目标。
      const saved = st.sessionId ? lsGet('cl:sessionLesson:' + st.sessionId) : '';
      loadState(saved || undefined).then(() => { if (!disposed) applyPendingOpen(); }).catch(() => { /* ignore */ });

      let es = null;
      if (typeof EventSource === 'function') {
        try {
          es = new EventSource(API + '/events');
          es.onmessage = (ev) => {
            try {
              const msg = JSON.parse(ev.data || '{}');
              if (msg.hello) return;
              // v1.4：别的对话的 SSE 事件一律忽略（不刷新当前对话的课）。
              if (msg.sessionId && st.sessionId && String(msg.sessionId) !== String(st.sessionId)) return;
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
        if (exportBarTimer) { clearTimeout(exportBarTimer); exportBarTimer = null; }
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
        window.removeEventListener('cl:open-target', onOpenTarget);
        scrollEl.removeEventListener('scroll', onScroll);
        // v1.4：清理本实例的 UI 状态（供结果通知判断「是否已在对应页面」）。
        try {
          if (typeof window !== 'undefined' && myUiState && window.__clUiState === myUiState) window.__clUiState = null;
          if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent('cl:ui-changed'));
        } catch { /* ignore */ }
      };
    }

    function ReaderPane(props) {
      const ref = React.useRef(null);
      const sidRef = React.useRef(props?.sessionId);
      sidRef.current = props?.sessionId;
      React.useEffect(() => {
        if (!ref.current) return undefined;
        return mountReader(ref.current, () => sidRef.current);
      }, [props?.sessionId]);
      return h('div', { ref, className: 'cl-dsh-root' });
    }

    function ReaderTitle() {
      return h('span', null, '🗺️ 定制化学习');
    }

    // ===== v1.4：结果通知（shell.overlay）与聊天下方「启动」入口（conversation.composer.dock） =====
    // 当前在屏的会话 id（DSH sidebarRight.mounted 是 ObservableSnapshot<SessionId | undefined>）；取不到返回 ''。
    function getCurSid() {
      try {
        const sr = pluginCtx && pluginCtx.sidebarRight;
        if (!sr || !sr.mounted || typeof sr.mounted.getSnapshot !== 'function') return '';
        const snap = sr.mounted.getSnapshot();
        if (snap == null) return '';
        if (typeof snap === 'string') return snap;
        if (typeof snap === 'object') return String(snap.sessionId || snap.sid || snap.id || '');
        return String(snap);
      } catch { return ''; }
    }

    // notify.kind → 应该跳到的标签（与 B5 文案表一致）。
    // v1.5.2：workbench 通知带 targetTab（accept / code），优先按它路由。
    function mapNotifyTab(kind, notify) {
      if (notify && typeof notify === 'object') {
        const tt = String(notify.targetTab == null ? '' : notify.targetTab);
        if (tt === 'accept' || tt === 'code') return tt;
      }
      const k = String(kind == null ? '' : kind);
      if (k === 'workbench') return 'code';
      if (k === 'profile-draft' || k === 'profile') return 'profile';
      return 'reader';
    }

    // 把 host 发来的 notify 元数据转成弹窗展示项（文案逐字对齐 CONTRACT B5）。
    function noticeItemOf(notify) {
      const n = (notify && typeof notify === 'object') ? notify : {};
      const kind = String(n.kind || '');
      const title = String(n.title || '');
      let text = '定制化学习有新结果';
      let sub = '点「查看」打开定制化学习';
      let icon = '🎉';
      if (kind === 'lesson') {
        text = n.branch ? ('分支课《' + title + '》已生成') : ('《' + title + '》已生成');
        sub = '点「查看」打开学习画板';
        icon = '🎉';
      } else if (kind === 'workbench') {
        // v1.5.2：按 targetTab 区分「项目验收」与「代码辅助理解」，别再让验收更新显示成代码页文案。
        if (mapNotifyTab(kind, n) === 'accept') {
          text = title ? ('《' + title + '》的项目验收已更新') : '项目验收已更新';
          sub = '点「查看」打开项目验收';
          icon = '✅';
        } else {
          text = title ? ('《' + title + '》的代码辅助理解已更新') : '代码辅助理解已更新';
          sub = '点「查看」打开代码辅助理解';
          icon = '🧭';
        }
      } else if (kind === 'profile-draft') {
        text = '画像草稿已生成，等你审核';
        sub = '去「知识地图」看看';
        icon = '🧠';
      } else if (kind === 'profile') {
        text = '知识地图已更新';
        sub = '点「查看」打开知识地图';
        icon = '✅';
      } else if (kind === 'section') {
        text = '《' + title + '》有新内容';
        sub = '点「查看」回学习画板';
        icon = '🎉';
      }
      return {
        kind,
        title: text,
        sub,
        icon,
        tab: mapNotifyTab(kind, n),
        sessionId: String(n.sessionId || ''),
        lessonId: String(n.lessonId || ''),
      };
    }

    // 用户是否已在该通知对应的页面（同会话 + 本插件展开且激活 + 对应标签 + 对应课）；全部 try/catch，避免槽崩。
    function isOnCorrespondingPage(notify) {
      try {
        const sr = pluginCtx && pluginCtx.sidebarRight;
        if (!sr) return false;
        if (typeof sr.isExpanded === 'function' && !sr.isExpanded()) return false;
        const active = typeof sr.active === 'function' ? sr.active() : null;
        if (!active || active.kind !== ID) return false;
        const ui = typeof window !== 'undefined' ? window.__clUiState : null;
        if (!ui || !ui.sessionId) return false;
        if (notify && notify.sessionId && ui.sessionId !== notify.sessionId) return false;
        const want = (notify && (notify.tab || notify.targetTab)) || 'reader';
        if (want === 'code') { if (!(ui.tab === 'code' || ui.tab === 'accept')) return false; }
        else if (ui.tab !== want) return false;
        if (notify && notify.lessonId && ui.lessonId !== notify.lessonId) return false;
        return true;
      } catch { return false; }
    }

    // 聊天下方「启动」入口：点一下直接打开/展开本插件的右侧标签。
    function StartDock() {
      return h('div', { className: 'cl-start-dock' },
        h('button', {
          type: 'button',
          className: 'cl-start-dock-btn',
          'data-cl': 'start-entry',
          title: '点这里打开右侧「定制化学习」；也可以直接在对话里说「用定制化学习拆解当前项目」',
          onClick: () => {
            try { pluginCtx.sidebarRight.openTab(ID); } catch (e) { try { console.warn('[custom-learning] openTab failed', e); } catch { /* ignore */ } }
          },
        }, '🧭 定制化学习 · 点我打开')
      );
    }

    // 结果通知弹窗：订阅 /events 的 notify，不在对应页面时显示；「查看 →」写入待打开目标并打开本插件标签。
    function NoticeOverlay() {
      const [notices, setNotices] = React.useState([]);
      const [sid, setSid] = React.useState('');
      const sidRef = React.useRef('');
      const idSeqRef = React.useRef(0);
      React.useEffect(() => {
        let alive = true;
        let es = null;
        let unsub = null;
        const prune = () => {
          if (!alive) return;
          try {
            setNotices((list) => {
              if (!Array.isArray(list) || !list.length) return list;
              const next = list.filter((n) => !isOnCorrespondingPage(n));
              return next.length === list.length ? list : next;
            });
          } catch { /* ignore */ }
        };
        const syncMounted = () => {
          if (!alive) return;
          try {
            const cur = getCurSid();
            sidRef.current = cur;
            setSid(cur);
          } catch { /* ignore */ }
          prune();
        };
        try {
          const sr = pluginCtx && pluginCtx.sidebarRight;
          const mounted = sr && sr.mounted;
          if (mounted && typeof mounted.subscribe === 'function') {
            const off = mounted.subscribe(syncMounted);
            if (typeof off === 'function') unsub = off;
            else if (off && typeof off.unsubscribe === 'function') unsub = () => off.unsubscribe();
            else if (off && typeof off.dispose === 'function') unsub = () => off.dispose();
          }
        } catch { /* ignore */ }
        try { syncMounted(); } catch { /* ignore */ }
        const onMessage = (ev) => {
          try {
            const msg = JSON.parse((ev && ev.data) || '{}');
            if (!msg || msg.hello || !msg.notify) return;
            // host 的 SSE 把 sessionId / lessonId 放在顶层（notify 里只有 kind/title/branch 等）：
            // 先合并成完整 notify，再按 kind 映射出对应页面，判断「是否已在该页面」。
            const rawN = msg.notify || {};
            const notify = Object.assign({}, rawN, {
              sessionId: rawN.sessionId || msg.sessionId || '',
              lessonId: rawN.lessonId || msg.lessonId || '',
              tab: mapNotifyTab(rawN.kind, rawN),
            });
            const cur = getCurSid();
            if (notify.sessionId && cur && notify.sessionId !== cur) return;
            if (isOnCorrespondingPage(notify)) return;
            if (!alive) return;
            const item = noticeItemOf(notify);
            idSeqRef.current += 1;
            item._id = 'cl-notice-' + Date.now().toString(36) + '-' + idSeqRef.current;
            setNotices((list) => [...list.slice(-3), item]);
          } catch { /* ignore bad event */ }
        };
        if (typeof EventSource === 'function') {
          try {
            es = new EventSource(API + '/events');
            es.onmessage = onMessage;
          } catch { es = null; }
        }
        try { window.addEventListener('cl:ui-changed', prune); } catch { /* ignore */ }
        return () => {
          alive = false;
          try { if (es) es.close(); } catch { /* ignore */ }
          try { if (typeof unsub === 'function') unsub(); } catch { /* ignore */ }
          try { window.removeEventListener('cl:ui-changed', prune); } catch { /* ignore */ }
        };
      }, []);
      if (!notices.length) return null;
      const openNotice = (n) => {
        // n.tab 是 noticeItemOf（mapNotifyTab(kind, notify)）算好的目标页；缺省再回落一次。
        const tab = (n && n.tab) || mapNotifyTab(n && n.kind);
        try {
          window.__clPendingOpen = { sessionId: n.sessionId || '', lessonId: n.lessonId || '', tab };
        } catch { /* ignore */ }
        try { pluginCtx.sidebarRight.openTab(ID); } catch (e) { try { console.warn('[custom-learning] openTab failed', e); } catch { /* ignore */ } }
        try { window.dispatchEvent(new CustomEvent('cl:open-target')); } catch { /* ignore */ }
        try { setNotices((list) => list.filter((x) => x._id !== n._id)); } catch { /* ignore */ }
      };
      const closeNotice = (n) => {
        try { setNotices((list) => list.filter((x) => x._id !== n._id)); } catch { /* ignore */ }
      };
      return h('div', { className: 'cl-notice-stack', 'data-cl': 'notify-stack', 'data-session-id': sid || '' },
        notices.map((n) => h('div', { key: n._id, className: 'cl-notice', 'data-cl': 'notify-item', 'data-notify-kind': n.kind },
          h('div', { className: 'cl-notice-icon', 'aria-hidden': 'true' }, n.icon),
          h('div', { className: 'cl-notice-main' },
            h('div', { className: 'cl-notice-title' }, n.title),
            h('div', { className: 'cl-notice-sub' }, n.sub)
          ),
          h('button', { type: 'button', className: 'cl-notice-open', 'data-cl': 'notify-open', onClick: () => openNotice(n) }, '查看 →'),
          h('button', { type: 'button', className: 'cl-notice-close', 'data-cl': 'notify-close', 'aria-label': '关闭', onClick: () => closeNotice(n) }, '×')
        ))
      );
    }

    function apply(ctx) {
      pluginCtx = ctx;
      const styleEl = document.createElement('style');
      styleEl.setAttribute('data-plugin', 'dsh-custom-learning');
      styleEl.setAttribute('data-plugin-css', STYLE_ID);
      styleEl.textContent = CSS;
      document.head.appendChild(styleEl);
      ctx.effect(() => () => { if (styleEl.parentNode) styleEl.parentNode.removeChild(styleEl); });

      ctx.effect(() => {
        try {
          return ctx.sidebarRightTabs.register({
            id: ID,
            kind: ID,
            patterns: [],
            title: () => '定制化学习',
            guide: [{
              order: 25,
              title: () => '定制化学习',
              description: () => '先当 30 秒客户看懂，再逐块精读、划词秒懂/开分支、费曼复述双图检验与知识地图',
            }],
          });
        } catch (e) { try { console.warn('[custom-learning] sidebarRightTabs register failed', e); } catch { /* ignore */ } return () => {}; }
      });

      ctx.effect(() => {
        try { return ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register({ name: 'sidebar.right.pane.tab', key: ID }, ReaderPane)); }
        catch (e) { try { console.warn('[custom-learning] pane tab register failed', e); } catch { /* ignore */ } return () => {}; }
      });
      ctx.effect(() => {
        try { return ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register({ name: 'sidebar.right.pane.tab.title', key: ID }, ReaderTitle)); }
        catch (e) { try { console.warn('[custom-learning] pane title register failed', e); } catch { /* ignore */ } return () => {}; }
      });
      // v1.4：聊天下方「启动」入口（composer.dock 槽）
      ctx.effect(() => {
        try {
          return ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({ name: 'conversation.composer.dock', id: 'cl-start-entry', order: 40 }, StartDock));
        } catch (e) { try { console.warn('[custom-learning] composer dock register failed', e); } catch { /* ignore */ } return () => {}; }
      });
      // v1.4：结果通知（shell.overlay 根槽）
      ctx.effect(() => {
        try {
          return ctx.slots.inject('shell.overlay', () => ctx.slots.register({ name: 'shell.overlay', id: 'cl-result-notice' }, NoticeOverlay));
        } catch (e) { try { console.warn('[custom-learning] overlay register failed', e); } catch { /* ignore */ } return () => {}; }
      });
    }

    exports.name = 'dsh-custom-learning';
    exports.inject = ['slots', 'sidebarRightTabs', 'sidebarRight'];
    exports.apply = apply;
    return module.exports;
  },
});
