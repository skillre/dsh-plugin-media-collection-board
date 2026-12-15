/**
 * Collection board styles — "a quiet editing room".
 *
 * Every colour comes from a verified DSH category token (`--dsw-alias-*` /
 * `--dsw-specific-sidebar-fill`) so the page follows light/dark categories. Filled
 * primary/danger buttons use `bg-base` as their foreground: brand and error
 * fills invert between light and dark, and so does `bg-base`, while a literal
 * white text colour disappears on the near-white dark-category brand fill.
 * Classes are plugin-prefixed with `mcb-` and the sheet is rendered inside the
 * page (and the dock card) so unloading the plugin removes it.
 */
export const MCB_CSS = `
.mcb-page { position: relative; height: 100%; min-height: 0; display: flex; flex-direction: column; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 13px; line-height: 1.55; overflow: hidden; -webkit-font-smoothing: antialiased; }
.mcb-page *, .mcb-page *::before, .mcb-page *::after, .mcb-dock, .mcb-dock *, .mcb-dock *::before, .mcb-dock *::after { box-sizing: border-box; }
.mcb-page button, .mcb-page input, .mcb-page select, .mcb-page textarea, .mcb-dock button { font: inherit; }
.mcb-page input[type="checkbox"], .mcb-page input[type="radio"] { accent-color: var(--dsw-alias-brand-primary); }
.mcb-page a { color: var(--dsw-alias-brand-primary); }

/* ---- buttons & inputs ---- */
.mcb-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 11px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); cursor: pointer; white-space: nowrap; font-size: 12.5px; line-height: 1; transition: background .12s ease, border-color .12s ease, color .12s ease; }
.mcb-btn:hover { background: var(--dsw-alias-bg-layer-2); }
.mcb-btn:disabled { opacity: .5; cursor: default; }
.mcb-btn-primary { background: var(--dsw-alias-brand-primary); border-color: transparent; color: var(--dsw-alias-bg-base); font-weight: 600; }
.mcb-btn-primary:hover { background: var(--dsw-alias-brand-primary); filter: brightness(1.07); }
.mcb-btn-ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }
.mcb-btn-ghost:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.mcb-btn-danger { background: var(--dsw-alias-state-error-primary); border-color: transparent; color: var(--dsw-alias-bg-base); font-weight: 600; }
.mcb-btn-sm { height: 26px; padding: 0 8px; font-size: 12px; border-radius: 7px; }
.mcb-iconbtn { display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px; padding: 0; border: none; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; flex: none; transition: background .12s ease, color .12s ease; }
.mcb-iconbtn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.mcb-iconbtn:disabled { opacity: .45; cursor: default; }
.mcb-textbtn { display: inline-flex; align-items: center; gap: 3px; height: 22px; padding: 0 6px; border: none; background: transparent; color: var(--dsw-alias-brand-primary); border-radius: 5px; cursor: pointer; font-size: 12px; line-height: 1; white-space: nowrap; }
.mcb-textbtn:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 12%, transparent); }
.mcb-textbtn:disabled { opacity: .5; cursor: default; }
.mcb-textbtn[data-tone="danger"] { color: var(--dsw-alias-state-error-primary); }
.mcb-linkbtn { padding: 0; border: none; background: transparent; color: var(--dsw-alias-brand-primary); cursor: pointer; font-size: inherit; text-decoration: underline; text-underline-offset: 2px; }
.mcb-input, .mcb-select, .mcb-textarea { width: 100%; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); padding: 6px 9px; font-size: 12.5px; line-height: 1.5; outline: none; }
.mcb-input { height: 30px; padding: 0 9px; }
.mcb-select { height: 30px; padding: 0 6px; }
.mcb-textarea { resize: vertical; min-height: 84px; }
.mcb-input:focus-visible, .mcb-select:focus-visible, .mcb-textarea:focus-visible { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent); }
.mcb-input::placeholder, .mcb-textarea::placeholder { color: var(--dsw-alias-label-secondary); opacity: .65; }
.mcb-btn:focus-visible, .mcb-iconbtn:focus-visible, .mcb-linkbtn:focus-visible, .mcb-textbtn:focus-visible, .mcb-tab:focus-visible, .mcb-card:focus-visible, .mcb-wallcard:focus-visible, .mcb-result:focus-visible, .mcb-tree-row:focus-visible, .mcb-option:focus-visible, .mcb-menu-item:focus-visible, .mcb-chip-remove:focus-visible, .mcb-more-note:focus-visible, .mcb-origin-toggle:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }

/* ---- top bar ---- */
.mcb-topbar { flex: none; display: flex; align-items: center; gap: 12px; padding: 12px 16px 10px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); }
.mcb-title { margin: 0; font-size: 20px; font-weight: 650; letter-spacing: .2px; white-space: nowrap; line-height: 1.3; }
.mcb-searchwrap { flex: 1 1 260px; min-width: 150px; max-width: 560px; display: flex; flex-direction: column; gap: 2px; }
.mcb-searchbox { position: relative; display: flex; align-items: center; }
.mcb-search-icon { position: absolute; left: 9px; display: inline-flex; color: var(--dsw-alias-label-secondary); pointer-events: none; }
.mcb-search { width: 100%; height: 32px; padding: 0 32px 0 30px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12.5px; outline: none; transition: border-color .12s ease, box-shadow .12s ease; }
.mcb-search::placeholder { color: var(--dsw-alias-label-secondary); opacity: .65; }
.mcb-search::-webkit-search-cancel-button, .mcb-search::-webkit-search-decoration { -webkit-appearance: none; appearance: none; }
.mcb-search:focus-visible { border-color: var(--dsw-alias-brand-primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary) 18%, transparent); }
.mcb-search-clear { position: absolute; right: 2px; width: 26px; height: 26px; }
.mcb-search-scope { min-height: 17px; padding-left: 2px; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 11px; color: var(--dsw-alias-label-secondary); line-height: 1.35; }
.mcb-topactions { margin-left: auto; display: flex; align-items: center; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
.mcb-tree-toggle { display: none; }
.mcb-notice { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 8px 16px 0; padding: 7px 8px 7px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); font-size: 12.5px; }
.mcb-notice[data-tone="ok"] { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 45%, transparent); }
.mcb-notice[data-tone="error"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 50%, transparent); color: var(--dsw-alias-state-error-primary); }
.mcb-notice[data-tone="warn"] { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 45%, transparent); }
.mcb-notice-text { min-width: 0; overflow-wrap: anywhere; line-height: 1.55; }

/* ---- transient toast ("dynamic island"): floats over the main area ---- */
.mcb-island-wrap { position: absolute; top: 12px; left: 50%; z-index: 70; display: flex; justify-content: center; width: max-content; max-width: calc(100% - 24px); transform: translateX(-50%); pointer-events: none; }
.mcb-island { pointer-events: auto; display: flex; align-items: center; gap: 8px; min-width: 0; max-width: 100%; min-height: 34px; padding: 6px 6px 6px 11px; border-radius: 999px; background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-base); box-shadow: 0 14px 34px -12px rgba(0, 0, 0, .44), 0 2px 8px rgba(0, 0, 0, .14), inset 0 1px 0 color-mix(in srgb, var(--dsw-alias-bg-base) 20%, transparent); font-size: 12.5px; line-height: 1.45; animation: mcb-island-in .28s cubic-bezier(.22, .86, .26, 1.16); }
.mcb-island-mark { flex: none; width: 18px; height: 18px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; background: color-mix(in srgb, var(--dsw-alias-bg-base) 16%, transparent); color: var(--dsw-alias-bg-base); }
.mcb-island-dot { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.mcb-island-bang { font-size: 12px; font-weight: 700; line-height: 1; }
.mcb-island-text { min-width: 0; max-width: min(600px, calc(100vw - 110px)); overflow-wrap: anywhere; }
.mcb-island-close { flex: none; width: 22px; height: 22px; display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; border-radius: 50%; background: transparent; color: inherit; cursor: pointer; opacity: .58; transition: background .12s ease, opacity .12s ease; }
.mcb-island-close:hover { opacity: 1; background: color-mix(in srgb, var(--dsw-alias-bg-base) 15%, transparent); }
.mcb-island-close:focus-visible { outline: 2px solid var(--dsw-alias-bg-base); outline-offset: 1px; opacity: 1; }

/* ---- three-column layout ---- */
.mcb-main { position: relative; flex: 1 1 auto; min-height: 0; display: flex; overflow: hidden; }
.mcb-tree { width: 240px; flex: none; overflow: auto; padding: 10px 8px 40px; border-right: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base)); }
.mcb-tree-section { margin: 10px 8px 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); letter-spacing: .4px; }
.mcb-tree-row { position: relative; display: flex; align-items: center; gap: 2px; width: 100%; min-height: 30px; padding: 0 4px 0 8px; border: none; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font-size: 13px; line-height: 1.3; }
.mcb-tree-row:hover { background: var(--dsw-alias-bg-layer-1); }
.mcb-tree-row[data-selected="true"] { background: var(--dsw-alias-bg-layer-2); box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary); font-weight: 600; }
.mcb-tree-row[data-depth="1"] { padding-left: 20px; }
.mcb-tree-row[data-depth="2"] { padding-left: 40px; }
.mcb-tree-caret { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 22px; padding: 0; border: none; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; border-radius: 4px; flex: none; transition: transform .15s ease; }
.mcb-tree-caret[data-open="true"] { transform: rotate(90deg); }
.mcb-tree-caret:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 0; }
.mcb-tree-spacer { width: 18px; flex: none; }
.mcb-tree-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mcb-tree-count { flex: none; padding: 0 4px; font-size: 11px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; font-weight: 400; }
.mcb-tree-more { width: 24px; height: 24px; opacity: .6; }
.mcb-tree-row:hover .mcb-tree-more, .mcb-tree-more:focus-visible { opacity: 1; }
.mcb-tree-empty { padding: 8px 10px; font-size: 12px; color: var(--dsw-alias-label-secondary); }

.mcb-content { flex: 1 1 auto; min-width: 0; overflow: auto; overscroll-behavior: contain; padding: 14px 18px 64px; }
.mcb-content-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin-bottom: 10px; }
.mcb-crumb { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; min-width: 0; }
.mcb-crumb-name { font-size: 14px; font-weight: 650; line-height: 1.4; }
.mcb-crumb-count { font-size: 12px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.mcb-headactions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.mcb-toolbar { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 8px; }
.mcb-toolbar-spacer { flex: 1 1 auto; }
.mcb-sortlabel { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mcb-sortlabel .mcb-select { width: auto; min-width: 108px; }
.mcb-seg { display: inline-flex; align-items: center; gap: 2px; padding: 2px; border-radius: 9px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); }
.mcb-seg button { display: inline-flex; align-items: center; gap: 4px; height: 24px; padding: 0 8px; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 12px; white-space: nowrap; }
.mcb-seg button[data-on="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-weight: 600; }
.mcb-seg button:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 0; }
.mcb-chips { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-bottom: 10px; }
.mcb-chip { display: inline-flex; align-items: center; gap: 4px; max-width: 100%; padding: 1px 8px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; font-size: 11.5px; line-height: 18px; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-1); white-space: nowrap; }
.mcb-chip[data-tone="ok"] { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 38%, transparent); }
.mcb-chip[data-tone="warn"] { color: var(--dsw-alias-state-warn-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 38%, transparent); }
.mcb-chip[data-tone="busy"] { color: var(--dsw-alias-state-idle-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 38%, transparent); }
.mcb-chip[data-tone="error"] { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 38%, transparent); }
.mcb-chip[data-tone="muted"] { color: var(--dsw-alias-label-secondary); }
.mcb-chip-remove { display: inline-flex; align-items: center; gap: 5px; height: 24px; padding: 0 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 11.5px; cursor: pointer; white-space: nowrap; }
.mcb-chip-remove:hover { background: var(--dsw-alias-bg-layer-2); }
.mcb-chip-x { color: var(--dsw-alias-label-secondary); font-size: 13px; line-height: 1; }
.mcb-filterpanel { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 10px 14px; padding: 12px; margin-bottom: 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); }
.mcb-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.mcb-field-label { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.mcb-field-row { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.mcb-field-row .mcb-input { flex: 1 1 80px; min-width: 0; }
.mcb-checklabel { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; cursor: pointer; }
.mcb-filteractions { grid-column: 1 / -1; display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }

/* ---- cards ---- */
.mcb-cards { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.mcb-cards-item { margin: 0; padding: 0; }
.mcb-card { display: flex; gap: 12px; padding: 11px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); cursor: pointer; outline: none; transition: border-color .12s ease, background .12s ease, box-shadow .12s ease; }
.mcb-card:hover { border-color: var(--dsw-alias-border-l2); }
.mcb-card[data-selected="true"] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 6%, var(--dsw-alias-bg-layer-1)); box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary); }
.mcb-cover { position: relative; flex: none; width: 66px; aspect-ratio: 3 / 4; border: 1px solid var(--dsw-alias-border-l1); border-radius: 7px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); display: flex; align-items: center; justify-content: center; }
.mcb-cover img { display: block; width: 100%; height: 100%; object-fit: cover; }
.mcb-cardmain { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.mcb-cardtitle { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.38; color: var(--dsw-alias-label-primary); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.mcb-cardmeta { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); min-width: 0; }
.mcb-cardmeta > span { overflow-wrap: anywhere; }
.mcb-dot { opacity: .5; }
.mcb-cardstatus { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.mcb-star { color: var(--dsw-alias-label-secondary); }
.mcb-star[data-on="true"] { color: var(--dsw-alias-brand-primary); }
.mcb-suggest { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 4px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.mcb-suggest-text { overflow-wrap: anywhere; }
.mcb-suggest[data-tone="ready"] .mcb-suggest-text { color: var(--dsw-alias-label-primary); }
.mcb-cardaside { flex: none; display: flex; flex-direction: column; align-items: flex-end; justify-content: space-between; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; }
.mcb-noteflag { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mcb-wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 12px; }
.mcb-wallcard { display: flex; flex-direction: column; gap: 8px; padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); cursor: pointer; outline: none; transition: border-color .12s ease; }
.mcb-wallcard:hover { border-color: var(--dsw-alias-border-l2); }
.mcb-wallcard[data-selected="true"] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, var(--dsw-alias-bg-layer-1)); box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary); }
.mcb-wallcard .mcb-cover { width: 100%; aspect-ratio: 3 / 4; }
.mcb-wallcard .mcb-cardtitle { font-size: 14px; }
.mcb-wallfoot { display: flex; align-items: center; justify-content: space-between; gap: 6px; }

/* ---- search results ---- */
.mcb-searchhead { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; font-size: 12.5px; color: var(--dsw-alias-label-secondary); }
.mcb-results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.mcb-result { display: flex; flex-direction: column; gap: 6px; padding: 11px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); cursor: pointer; outline: none; }
.mcb-result:hover { border-color: var(--dsw-alias-border-l2); }
.mcb-result[data-selected="true"] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, transparent); box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary); }
.mcb-result-title { margin: 0; font-size: 14.5px; font-weight: 600; line-height: 1.4; overflow-wrap: anywhere; }
.mcb-result-path { font-size: 11.5px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.mcb-match { display: flex; align-items: baseline; gap: 8px; font-size: 12.5px; line-height: 1.6; color: var(--dsw-alias-label-primary); }
.mcb-match-field { flex: none; display: inline-block; min-width: 44px; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; font-size: 11px; line-height: 18px; color: var(--dsw-alias-label-secondary); text-align: center; }
.mcb-match-snippet { min-width: 0; overflow-wrap: anywhere; }
.mcb-page mark, .mcb-dock mark { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 26%, transparent); color: inherit; border-radius: 3px; padding: 0 1px; }

/* ---- empty / loading ---- */
.mcb-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; padding: 46px 20px 40px; text-align: center; color: var(--dsw-alias-label-secondary); }
.mcb-empty-art { color: var(--dsw-alias-label-secondary); opacity: .55; margin-bottom: 2px; }
.mcb-empty-title { margin: 0; font-size: 15px; font-weight: 650; color: var(--dsw-alias-label-primary); }
.mcb-empty-desc { margin: 0; font-size: 12.5px; max-width: 380px; line-height: 1.7; }
.mcb-empty-actions { display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; margin-top: 4px; }
.mcb-loading { padding: 40px 20px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12.5px; }

/* ---- detail panel ---- */
.mcb-detail-scrim { display: none; }
.mcb-tree-scrim { display: none; }
.mcb-detail[data-expanded="true"] { position: absolute; inset: 0; width: auto; z-index: 60; border-left: none; box-shadow: none; background: var(--dsw-alias-bg-base); }
.mcb-detail[data-expanded="true"] .mcb-detail-head { padding-left: max(14px, calc(50% - 410px)); padding-right: max(14px, calc(50% - 410px)); }
.mcb-detail[data-expanded="true"] .mcb-detail-body { width: 100%; max-width: 820px; margin: 0 auto; }
.mcb-detail { flex: none; width: 440px; min-width: 0; display: flex; flex-direction: column; overflow: auto; overscroll-behavior: contain; border-left: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); position: relative; z-index: 10; animation: mcb-slide-in .18s ease; }
.mcb-detail-head { position: sticky; top: 0; z-index: 6; padding: 10px 14px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); display: flex; flex-direction: column; gap: 6px; }
.mcb-detail-toprow { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 28px; }
.mcb-detail-toprow-left, .mcb-detail-toprow-right { display: flex; align-items: center; gap: 4px; }
.mcb-detail-back { display: none; }
.mcb-detail-title { margin: 0; font-size: 19px; font-weight: 650; line-height: 1.4; overflow-wrap: anywhere; }
.mcb-detail-summary { margin: 0; font-size: 13px; line-height: 1.65; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.mcb-presentation-row { display: flex; align-items: center; flex-wrap: wrap; gap: 3px 5px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.mcb-presentation-note { line-height: 1.5; overflow-wrap: anywhere; }
.mcb-presentation-row .mcb-textbtn { height: 20px; padding: 0 4px; }
.mcb-origin { border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
.mcb-origin-toggle { display: flex; align-items: center; gap: 7px; width: 100%; padding: 8px 10px; border: 0; border-radius: 10px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: inherit; font-size: 12px; text-align: left; }
.mcb-origin-toggle:hover { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 5%, transparent); }
.mcb-origin-label { font-weight: 600; color: var(--dsw-alias-label-primary); }
.mcb-origin-count { font-size: 11.5px; font-variant-numeric: tabular-nums; }
.mcb-origin-action { margin-left: auto; color: var(--dsw-alias-brand-primary); }
.mcb-origin-text { padding: 9px 11px 11px; border-top: 1px solid var(--dsw-alias-border-l1); font-size: 13px; line-height: 1.7; color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.mcb-detail-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 3px 10px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.mcb-detail-meta a, .mcb-inline-link { color: var(--dsw-alias-brand-primary); text-decoration: none; display: inline-flex; align-items: center; gap: 3px; }
.mcb-detail-meta a:hover, .mcb-inline-link:hover { text-decoration: underline; }
.mcb-detail-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.mcb-detail-body { padding: 12px 14px 60px; display: flex; flex-direction: column; gap: 12px; }
.mcb-tabs { display: flex; align-items: center; gap: 2px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.mcb-tab { display: inline-flex; align-items: center; gap: 5px; height: 34px; padding: 0 10px; border: none; border-bottom: 2px solid transparent; margin-bottom: -1px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 13px; white-space: nowrap; }
.mcb-tab[aria-selected="true"] { color: var(--dsw-alias-label-primary); border-bottom-color: var(--dsw-alias-brand-primary); font-weight: 650; }
.mcb-tab-count { font-size: 11px; font-weight: 400; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mcb-tabpanel { display: flex; flex-direction: column; gap: 10px; min-height: 120px; }
.mcb-txmeta { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.mcb-txsource { font-size: 12px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.mcb-txwarning { font-size: 12px; color: var(--dsw-alias-state-warn-primary); line-height: 1.6; }
.mcb-findrow { display: flex; align-items: center; gap: 6px; }
.mcb-findrow .mcb-input { flex: 1 1 auto; height: 28px; }
.mcb-findcount { font-size: 11.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; font-variant-numeric: tabular-nums; }
.mcb-transcript { display: flex; flex-direction: column; gap: 2px; }
.mcb-para { display: flex; gap: 10px; margin: 0; padding: 3px 4px; border-radius: 6px; font-size: 15px; line-height: 1.8; overflow-wrap: anywhere; }
.mcb-para[data-hit="true"] { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 10%, transparent); }
.mcb-para-time { flex: none; width: 42px; padding-top: 4px; font-size: 11.5px; line-height: 1.5; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mcb-para-text { min-width: 0; white-space: pre-wrap; }
.mcb-callout { display: flex; flex-direction: column; gap: 8px; padding: 11px 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
.mcb-callout[data-tone="warn"] { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 40%, transparent); }
.mcb-callout[data-tone="error"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 45%, transparent); }
.mcb-callout-title { font-size: 13px; font-weight: 600; color: var(--dsw-alias-label-primary); }
.mcb-callout-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.mcb-banner-strip { height: 2px; border-radius: 2px; background: color-mix(in srgb, var(--dsw-alias-brand-primary) 22%, transparent); overflow: hidden; position: relative; margin-top: 4px; }
.mcb-banner-strip::after { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 34%; border-radius: 2px; background: var(--dsw-alias-brand-primary); animation: mcb-progress 1.4s ease-in-out infinite; }

/* ---- comments ---- */
.mcb-comments-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.mcb-comments-meta { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.5; overflow-wrap: anywhere; }
.mcb-more-note { border: none; background: transparent; padding: 0; color: var(--dsw-alias-brand-primary); cursor: pointer; font-size: 12px; text-decoration: underline; text-underline-offset: 2px; }
.mcb-comment { padding: 10px 0 11px; border-bottom: 1px solid var(--dsw-alias-border-l1); display: flex; gap: 8px; }
.mcb-comment:last-child { border-bottom: none; }
.mcb-comment[data-hit="true"] { background: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 9%, transparent); border-radius: 6px; padding-left: 4px; padding-right: 4px; }
.mcb-rank { flex: none; width: 22px; padding-top: 1px; font-size: 12px; font-weight: 650; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mcb-comment-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.mcb-comment-text { margin: 0; font-size: 14px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.mcb-comment-text[data-clamped="true"] { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.mcb-comment-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 2px 9px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.mcb-comment-author { font-weight: 600; color: var(--dsw-alias-label-primary); }
.mcb-pinned { display: inline-block; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; font-size: 10.5px; line-height: 17px; color: var(--dsw-alias-label-secondary); }

/* ---- notes / related ---- */
.mcb-note-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.mcb-note-hint { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.mcb-savestate { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.mcb-savestate[data-tone="error"] { color: var(--dsw-alias-state-error-primary); }
.mcb-notes-area { min-height: 220px; line-height: 1.75; font-size: 14px; }
.mcb-related { display: flex; flex-direction: column; gap: 6px; padding-top: 4px; border-top: 1px solid var(--dsw-alias-border-l1); }
.mcb-related-title { margin: 6px 0 0; font-size: 12.5px; font-weight: 600; color: var(--dsw-alias-label-secondary); }
.mcb-related-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 7px 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); }
.mcb-related-name { font-size: 12.5px; overflow-wrap: anywhere; min-width: 0; }
.mcb-related-side { display: flex; align-items: center; gap: 8px; flex: none; }
.mcb-related-date { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mcb-related-unavailable { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }

/* ---- dropdown menus ---- */
.mcb-menu { position: fixed; z-index: 400; min-width: 170px; max-width: 280px; padding: 4px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); box-shadow: 0 10px 30px rgba(0, 0, 0, .22); display: flex; flex-direction: column; gap: 1px; }
.mcb-menu-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 30px; padding: 4px 9px; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font-size: 12.5px; }
.mcb-menu-item:hover { background: var(--dsw-alias-bg-layer-2); }
.mcb-menu-item:disabled { opacity: .45; cursor: default; }
.mcb-menu-item[data-danger="true"] { color: var(--dsw-alias-state-error-primary); }
.mcb-menu-sep { height: 1px; margin: 3px 4px; background: var(--dsw-alias-border-l1); }

/* ---- modal / overlay ---- */
.mcb-overlay { position: fixed; inset: 0; z-index: 300; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(0, 0, 0, .4); animation: mcb-fade .12s ease; }
.mcb-modal { width: min(540px, 100%); max-height: min(88vh, 920px); overflow: auto; display: flex; flex-direction: column; gap: 12px; padding: 18px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 14px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); box-shadow: 0 24px 70px rgba(0, 0, 0, .32); animation: mcb-pop .14s ease; outline: none; }
.mcb-modal[data-size="sm"] { width: min(420px, 100%); }
.mcb-modal[data-size="lg"] { width: min(680px, 100%); }
.mcb-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.mcb-modal-title { margin: 0; font-size: 16px; font-weight: 650; line-height: 1.45; overflow-wrap: anywhere; }
.mcb-modal-desc { margin: 0; font-size: 12.5px; line-height: 1.7; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.mcb-modal-foot { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.mcb-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mcb-error-text { font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-state-error-primary); overflow-wrap: anywhere; margin: 0; }
.mcb-hint-text { font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; margin: 0; }
.mcb-ok-text { font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-state-success-primary); overflow-wrap: anywhere; margin: 0; }
.mcb-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; padding: 1px 5px; border-radius: 4px; background: var(--dsw-alias-bg-layer-2); overflow-wrap: anywhere; word-break: break-all; }
.mcb-pre { margin: 0; padding: 10px; max-height: 240px; overflow: auto; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-base); font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11.5px; line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--dsw-alias-label-primary); }
.mcb-options { display: flex; flex-direction: column; gap: 4px; max-height: 260px; overflow: auto; }
.mcb-option { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 8px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font-size: 12.5px; line-height: 1.4; }
.mcb-option:hover { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); }
.mcb-option[data-selected="true"] { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 8%, transparent); }
.mcb-option:disabled { opacity: .5; cursor: default; }
.mcb-option-name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.mcb-option-tag { font-size: 11px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mcb-seg-inline { display: flex; flex-wrap: wrap; gap: 4px; }

/* ---- dock card ---- */
.mcb-dock { width: 100%; }
.mcb-dockcard { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; padding: 7px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-size: 12px; line-height: 1.5; }
.mcb-dockmain { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 180px; }
.mcb-docktitle { font-weight: 600; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mcb-docksub { font-size: 11px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.mcb-dockactions { display: flex; align-items: center; gap: 6px; flex: none; flex-wrap: wrap; }
.mcb-dock button { font: inherit; }

/* ---- settings ---- */
.mcb-settings { position: relative; flex: 1 1 auto; min-height: 0; height: 100%; display: flex; flex-direction: column; overflow: hidden; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
.mcb-settings-head { flex: none; display: flex; align-items: center; gap: 10px; padding: 12px 18px; border-bottom: 1px solid var(--dsw-alias-border-l1); flex-wrap: wrap; }
.mcb-settings-title { margin: 0; font-size: 18px; font-weight: 650; }
.mcb-settings-body { flex: 1 1 auto; min-height: 0; overflow: hidden; display: flex; gap: 0; }
.mcb-settings-nav { flex: none; width: 200px; padding: 14px 10px; border-right: 1px solid var(--dsw-alias-border-l1); display: flex; flex-direction: column; gap: 2px; overflow: auto; }
.mcb-settings-navbtn { display: flex; align-items: center; gap: 8px; width: 100%; min-height: 32px; padding: 0 10px; border: none; border-radius: 7px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; text-align: left; font-size: 13px; white-space: nowrap; }
.mcb-settings-navbtn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.mcb-settings-navbtn[aria-current="true"] { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: inset 3px 0 0 var(--dsw-alias-brand-primary); }
.mcb-settings-navbtn:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.mcb-settings-main { flex: 1 1 auto; min-width: 0; overflow: auto; padding: 16px 22px 60px; }
.mcb-settings-inner { max-width: 820px; display: flex; flex-direction: column; gap: 14px; }
.mcb-healthsum { display: grid; grid-template-columns: repeat(auto-fit, minmax(210px, 1fr)); gap: 6px 14px; padding: 11px 13px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); font-size: 12px; }
.mcb-healthline { display: flex; align-items: baseline; gap: 6px; min-width: 0; line-height: 1.55; }
.mcb-healthline-key { color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mcb-healthline-val { overflow-wrap: anywhere; }
.mcb-card-block { display: flex; flex-direction: column; gap: 10px; padding: 14px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); }
.mcb-block-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.mcb-block-head > h3 { margin: 0; font-size: 14px; font-weight: 650; }
.mcb-card-block > h3 { margin: 0; font-size: 14px; font-weight: 650; }
.mcb-provider { display: flex; flex-direction: column; gap: 9px; padding: 11px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-base); }
.mcb-provider-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mcb-provider-prio { display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mcb-prio-badge { display: inline-block; padding: 0 6px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; font-size: 10.5px; line-height: 17px; color: var(--dsw-alias-label-secondary); }
.mcb-provider-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px 10px; }
.mcb-provider .mcb-field-label { display: block; margin-bottom: 3px; }
.mcb-provider-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.mcb-kv { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 12px; color: var(--dsw-alias-label-secondary); }
.mcb-cap-list { display: flex; flex-direction: column; gap: 5px; margin: 0; padding: 0; list-style: none; }
.mcb-cap { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; font-size: 12.5px; line-height: 1.55; }
.mcb-cap-label { min-width: 96px; font-weight: 550; }
.mcb-healthitems { display: flex; flex-direction: column; gap: 2px; margin: 0; padding: 0; list-style: none; }
.mcb-healthitem { display: flex; align-items: flex-start; gap: 8px; flex-wrap: wrap; padding: 8px 0; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.mcb-healthitem:last-child { border-bottom: none; }
.mcb-healthitem-main { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.mcb-healthitem-label { font-size: 12.5px; font-weight: 550; }
.mcb-healthitem-msg { font-size: 12px; color: var(--dsw-alias-label-secondary); line-height: 1.55; overflow-wrap: anywhere; }
.mcb-bullets { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; line-height: 1.65; color: var(--dsw-alias-label-secondary); }
.mcb-bullets strong { color: var(--dsw-alias-label-primary); font-weight: 600; }

/* ---- task drawer ---- */
.mcb-scrim { position: fixed; inset: 0; z-index: 290; background: rgba(0, 0, 0, .28); border: none; padding: 0; cursor: default; }
.mcb-drawer { position: fixed; top: 0; right: 0; bottom: 0; width: min(460px, 94vw); z-index: 295; display: flex; flex-direction: column; background: var(--dsw-alias-bg-layer-1); border-left: 1px solid var(--dsw-alias-border-l2); box-shadow: -16px 0 44px rgba(0, 0, 0, .24); animation: mcb-slide-in .16s ease; }
.mcb-drawer-head { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 13px 16px; border-bottom: 1px solid var(--dsw-alias-border-l1); }
.mcb-drawer-title { margin: 0; font-size: 16px; font-weight: 650; }
.mcb-drawer-body { flex: 1 1 auto; overflow: auto; padding: 12px 16px 40px; display: flex; flex-direction: column; gap: 10px; }
.mcb-task { display: flex; flex-direction: column; gap: 8px; padding: 11px 12px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; background: var(--dsw-alias-bg-base); }
.mcb-task-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.mcb-task-title { margin: 0; font-size: 13.5px; font-weight: 600; line-height: 1.45; overflow-wrap: anywhere; }
.mcb-task-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 3px 8px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.mcb-steps { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; list-style: none; margin: 0; padding: 0; }
.mcb-step { display: inline-flex; align-items: center; gap: 4px; padding: 1px 7px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; font-size: 11px; line-height: 18px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mcb-step[data-tone="ok"] { color: var(--dsw-alias-state-success-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 38%, transparent); }
.mcb-step[data-tone="busy"] { color: var(--dsw-alias-state-idle-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-idle-primary) 38%, transparent); }
.mcb-step[data-tone="warn"] { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 38%, transparent); }
.mcb-failure { display: flex; flex-direction: column; gap: 5px; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--dsw-alias-state-error-primary) 38%, transparent); border-radius: 8px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 5%, transparent); font-size: 12px; line-height: 1.6; }
.mcb-failure-msg { color: var(--dsw-alias-label-primary); overflow-wrap: anywhere; }
.mcb-failure-hint { color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.mcb-task-actions { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }

/* ---- add content dialog ---- */
.mcb-add-text { min-height: 110px; font-size: 13.5px; line-height: 1.65; resize: vertical; }
.mcb-candidates { display: flex; flex-direction: column; gap: 8px; }
.mcb-cand { display: flex; gap: 10px; padding: 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 10px; background: var(--dsw-alias-bg-base); align-items: flex-start; }
.mcb-cand[data-disabled="true"] { opacity: .84; }
.mcb-cand-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.mcb-cand-title { font-size: 13.5px; font-weight: 600; line-height: 1.45; overflow-wrap: anywhere; }
.mcb-cand-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 8px; font-size: 12px; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.mcb-cand-reason { font-size: 12px; line-height: 1.6; color: var(--dsw-alias-label-secondary); overflow-wrap: anywhere; }
.mcb-cand .mcb-cover { width: 56px; }
.mcb-cand-check { flex: none; margin-top: 4px; }
.mcb-add-note { display: flex; flex-direction: column; gap: 4px; }

/* ---- v0.3 navigation, categories and tags ---- */
.mcb-nav-toggle { display: inline-flex; }
.mcb-tree-heading { display: flex; align-items: center; justify-content: space-between; gap: 6px; padding-right: 2px; }
.mcb-tree-heading .mcb-tree-section { margin-right: 0; }
.mcb-tree-add { width: 24px; height: 24px; }
.mcb-tree-group { width: 100%; display: flex; align-items: center; justify-content: space-between; border: none; background: transparent; cursor: pointer; text-align: left; margin: 14px 8px 4px; padding: 0; }
.mcb-tree-group:hover { color: var(--dsw-alias-label-primary); }
.mcb-tree-group-caret { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.mcb-tree-system { gap: 6px; padding-left: 8px; }
.mcb-tree-system > svg { flex: none; color: var(--dsw-alias-label-secondary); }
.mcb-navrow > svg { flex: none; color: var(--dsw-alias-label-secondary); }
.mcb-tree-info { display: inline-flex; align-items: center; justify-content: center; width: 20px; height: 20px; padding: 0; border: none; border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 12px; flex: none; }
.mcb-tree-info:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.mcb-tree-info:focus-visible, .mcb-tree-add:focus-visible, .mcb-tree-group:focus-visible, .mcb-tagchip:focus-visible, .mcb-tagmore:focus-visible, .mcb-catbtn:focus-visible, .mcb-inlinebtn:focus-visible, .mcb-tagx:focus-visible, .mcb-legend-item:focus-visible, .mcb-tagvocab-item:focus-visible, .mcb-ring:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 1px; }
.mcb-catbtn { display: inline-flex; align-items: center; gap: 2px; max-width: 100%; padding: 1px 5px; margin: 0 -2px; border: none; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: inherit; line-height: 1.4; }
.mcb-catbtn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.mcb-inlinebtn { display: inline-flex; align-items: center; gap: 2px; padding: 1px 5px; border: none; border-radius: 5px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font: inherit; }
.mcb-inlinebtn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.mcb-tagrow, .mcb-detail-tags-list { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 6px; min-width: 0; }
.mcb-tagchip, .mcb-tagpill { display: inline-flex; align-items: center; gap: 3px; max-width: 100%; min-height: 22px; padding: 1px 7px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 18px; white-space: nowrap; }
.mcb-tagchip { cursor: pointer; }
.mcb-tagchip:hover { border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); }
.mcb-tagchip[data-source="ai"], .mcb-tagpill[data-source="ai"] { border-style: dashed; }
.mcb-tagchip[data-source="both"], .mcb-tagpill[data-source="both"] { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l2)); }
.mcb-tagpill[data-source="removed"] { opacity: .7; text-decoration: line-through; }
.mcb-tagprefix { opacity: .8; font-size: 11px; }
.mcb-tagmore { height: 22px; padding: 0 6px; border: 1px dashed var(--dsw-alias-border-l2); border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 11px; }
.mcb-tagmore:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-brand-primary); }
.mcb-tagx { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: none; border-radius: 50%; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer; font-size: 13px; line-height: 1; }
.mcb-tagx:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.mcb-detail-tags { margin: 2px 0 10px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); }
.mcb-detail-tags-head { display: flex; align-items: flex-start; gap: 8px; }
.mcb-detail-tags-head > .mcb-field-label { flex: none; padding-top: 2px; }
.mcb-detail-tags-list { flex: 1 1 auto; }
.mcb-detail-tags .mcb-hint-text { margin: 5px 0 0; }
.mcb-removed-tags { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin-top: 5px; }

.mcb-tagcenter { margin-bottom: 12px; }
.mcb-tagcenter-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.mcb-tagcenter-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mcb-tagcenter-actions .mcb-select { width: auto; max-width: 220px; min-width: 110px; }
.mcb-tagcenter-grid { display: grid; grid-template-columns: minmax(240px, 290px) minmax(0, 1fr); gap: 16px; align-items: stretch; margin-top: 8px; }
.mcb-tagstats, .mcb-tagvocab { min-width: 0; padding: 12px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 11px; background: var(--dsw-alias-bg-layer-1); }
.mcb-tagstats { display: flex; flex-direction: column; gap: 9px; }
.mcb-ringwrap { position: relative; width: 156px; height: 156px; max-width: 100%; margin: 0 auto; }
.mcb-ring { width: 100%; height: 100%; display: block; }
.mcb-ring circle { transition: stroke-dasharray .18s ease; }
.mcb-ring-seg-0 { stroke: var(--dsw-alias-brand-primary); }
.mcb-ring-seg-1 { stroke: color-mix(in srgb, var(--dsw-alias-brand-primary) 70%, var(--dsw-alias-label-secondary)); }
.mcb-ring-seg-2 { stroke: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-bg-layer-2)); }
.mcb-ring-seg-3 { stroke: color-mix(in srgb, var(--dsw-alias-label-primary) 55%, var(--dsw-alias-bg-layer-2)); }
.mcb-ring-seg-4 { stroke: color-mix(in srgb, var(--dsw-alias-label-secondary) 55%, var(--dsw-alias-bg-layer-2)); }
.mcb-ring-other { stroke: var(--dsw-alias-border-l2); }
.mcb-ringcenter { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; pointer-events: none; }
.mcb-ringcenter strong { font-size: 22px; line-height: 1.1; font-weight: 650; font-variant-numeric: tabular-nums; }
.mcb-ringcenter span { font-size: 11.5px; color: var(--dsw-alias-label-secondary); }
.mcb-ringcenter small { font-size: 10.5px; color: var(--dsw-alias-label-secondary); margin-top: 3px; }
.mcb-legend { display: flex; flex-direction: column; gap: 2px; }
.mcb-legend-item { display: flex; align-items: center; gap: 7px; width: 100%; min-height: 27px; padding: 2px 5px; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font-size: 12px; }
button.mcb-legend-item:hover { background: var(--dsw-alias-bg-layer-2); }
.mcb-legend-item[data-active="true"] { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.mcb-legend-other { color: var(--dsw-alias-label-secondary); cursor: default; }
.mcb-legend-dot { width: 8px; height: 8px; border-radius: 50%; flex: none; background: var(--dsw-alias-border-l2); }
.mcb-legend-dot-0 { background: var(--dsw-alias-brand-primary); }
.mcb-legend-dot-1 { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 70%, var(--dsw-alias-label-secondary)); }
.mcb-legend-dot-2 { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-bg-layer-2)); }
.mcb-legend-dot-3 { background: color-mix(in srgb, var(--dsw-alias-label-primary) 55%, var(--dsw-alias-bg-layer-2)); }
.mcb-legend-dot-4 { background: color-mix(in srgb, var(--dsw-alias-label-secondary) 55%, var(--dsw-alias-bg-layer-2)); }
.mcb-legend-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mcb-legend-count { flex: none; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mcb-tagvocab { display: flex; flex-direction: column; min-height: 156px; }
.mcb-tagvocab-head { display: flex; align-items: center; gap: 8px; }
.mcb-tagvocab-head .mcb-input { flex: 1 1 auto; min-width: 0; }
.mcb-tagvocab-count { flex: none; font-size: 11.5px; color: var(--dsw-alias-label-secondary); white-space: nowrap; }
.mcb-tagvocab-list { display: flex; flex-direction: column; gap: 2px; margin-top: 8px; max-height: 290px; overflow: auto; padding-right: 3px; }
.mcb-tagvocab-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; width: 100%; min-height: 29px; padding: 3px 7px; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-primary); cursor: pointer; text-align: left; font-size: 12.5px; }
.mcb-tagvocab-item:hover { background: var(--dsw-alias-bg-layer-2); }
.mcb-tagvocab-item[data-selected="true"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1)); font-weight: 600; }
.mcb-tagvocab-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mcb-tagvocab-n { flex: none; font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mcb-tagfilters { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 10px 0 10px; min-height: 28px; }
.mcb-tagfilters-label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.mcb-tagfilters-count { margin-left: auto; font-size: 11.5px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
.mcb-newcat-toggle { margin-top: 3px; }
.mcb-newcat-row { margin-top: 5px; }
.mcb-catlist { max-height: 280px; overflow: auto; }
.mcb-notice-actions { display: inline-flex; align-items: center; gap: 8px; flex: none; flex-wrap: wrap; justify-content: flex-end; }
.mcb-migration-note { flex-wrap: wrap; }
.mcb-migration-groups { display: flex; flex-direction: column; gap: 8px; margin: 10px 0; }
.mcb-migration-groups h4 { margin: 4px 0 0; font-size: 13px; }
.mcb-migration-group { display: flex; flex-direction: column; gap: 5px; padding: 8px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-layer-1); }
.mcb-migration-group-name { font-size: 12.5px; font-weight: 600; }
.mcb-migration-group .mcb-bullets { margin: 0; }

@media (min-width: 760px) {
  .mcb-main[data-nav-collapsed="true"] .mcb-tree { display: none; }
}
@media (max-width: 759px) {
  .mcb-nav-toggle { display: none; }
}
@media (max-width: 1099px) {
  .mcb-tagcenter-grid { grid-template-columns: minmax(220px, 260px) minmax(0, 1fr); gap: 12px; }
  .mcb-nav-toggle span { display: none; }
}
@media (max-width: 860px) {
  .mcb-tagcenter-grid { grid-template-columns: minmax(0, 1fr); }
  .mcb-tagvocab-list { max-height: 220px; }
}

/* ---- motion ---- */
@keyframes mcb-fade { from { opacity: 0; } to { opacity: 1; } }
@keyframes mcb-pop { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
@keyframes mcb-slide-in { from { opacity: 0; transform: translateX(14px); } to { opacity: 1; transform: none; } }
@keyframes mcb-progress { 0% { left: -34%; } 100% { left: 100%; } }
@keyframes mcb-island-in { 0% { opacity: 0; transform: translateY(-10px) scale(.84); } 58% { opacity: 1; transform: translateY(0) scale(1.025); } 100% { opacity: 1; transform: translateY(0) scale(1); } }

@media (max-width: 1099px) {
  .mcb-tree { width: 220px; }
  .mcb-detail { position: absolute; top: 0; right: 0; bottom: 0; width: min(480px, 94%); z-index: 40; border-left: 1px solid var(--dsw-alias-border-l2); box-shadow: -16px 0 44px rgba(0, 0, 0, .22); }
  .mcb-detail-scrim { display: block; position: absolute; inset: 0; z-index: 35; background: rgba(0, 0, 0, .22); }
  .mcb-detail-scrim[data-expanded="true"] { display: none; }
  .mcb-detail-back { display: inline-flex; }
  .mcb-detail[data-expanded="true"] { position: absolute; inset: 0; width: auto; z-index: 60; border-left: none; box-shadow: none; }
}
@media (max-width: 759px) {
  .mcb-topbar { flex-wrap: wrap; gap: 8px; padding: 10px 12px 8px; }
  .mcb-title { font-size: 18px; }
  .mcb-tree-toggle { display: inline-flex; }
  .mcb-searchwrap { order: 10; flex-basis: 100%; max-width: none; }
  .mcb-topactions { flex: 1 1 auto; }
  .mcb-tree { position: absolute; left: 0; top: 0; bottom: 0; width: 256px; z-index: 45; display: block; background: var(--dsw-alias-bg-layer-1); border-right: 1px solid var(--dsw-alias-border-l2); box-shadow: 14px 0 44px rgba(0, 0, 0, .24); transform: translateX(-104%); transition: transform .18s ease; }
  .mcb-tree[data-open="true"] { transform: none; }
  .mcb-tree-scrim { display: block; position: absolute; inset: 0; z-index: 44; border: none; padding: 0; background: rgba(0, 0, 0, .25); }
  .mcb-content { padding: 12px 12px 60px; }
  .mcb-detail { position: absolute; inset: 0; width: auto; z-index: 50; border-left: none; box-shadow: none; }
  .mcb-detail-scrim { display: none; }
  .mcb-wall { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
  .mcb-settings-body { flex-direction: column; overflow: auto; }
  .mcb-settings-nav { width: auto; flex-direction: row; border-right: none; border-bottom: 1px solid var(--dsw-alias-border-l1); padding: 8px 10px; overflow-x: auto; }
  .mcb-settings-navbtn { width: auto; }
  .mcb-settings-main { overflow: visible; padding: 12px 12px 50px; }
  .mcb-overlay { padding: 10px; }
  .mcb-modal { max-height: 92vh; padding: 14px; }
}
@media (prefers-reduced-motion: reduce) {
  .mcb-page *, .mcb-page *::before, .mcb-page *::after, .mcb-dock * { animation-duration: .001ms !important; animation-iteration-count: 1 !important; transition-duration: .001ms !important; }
  .mcb-banner-strip::after { animation: none; left: 0; width: 100%; opacity: .5; }
}
`
