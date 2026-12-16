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

/* =========================================================================
 * v1 visual system — quiet editorial reading room
 * A light overlay over the legacy primitives: semantic DSH variables first,
 * display serif for reading moments, compact sans for controls, mono for
 * metadata. Every colour still follows the host light/dark categories.
 * ========================================================================= */
.mcb-page, .mcb-settings, .mcb-dock {
  --mcb-font-ui: "Noto Sans SC", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  --mcb-font-display: "Noto Serif SC", "Songti SC", "STSong", "SimSun", Georgia, serif;
  --mcb-font-mono: "DM Mono", "SFMono-Regular", ui-monospace, Menlo, Consolas, monospace;
  --mcb-bg: var(--dsw-alias-bg-base);
  --mcb-surface: var(--dsw-alias-bg-layer-1);
  --mcb-surface-2: var(--dsw-alias-bg-layer-2);
  --mcb-panel: color-mix(in srgb, var(--dsw-alias-bg-base) 96%, var(--dsw-alias-label-primary));
  --mcb-sidebar: var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-base));
  --mcb-muted-fill: color-mix(in srgb, var(--dsw-alias-bg-base) 93%, var(--dsw-alias-label-primary));
  --mcb-line: var(--dsw-alias-border-l1);
  --mcb-line-strong: var(--dsw-alias-border-l2);
  --mcb-ink: var(--dsw-alias-label-primary);
  --mcb-body: color-mix(in srgb, var(--dsw-alias-label-primary) 78%, var(--dsw-alias-label-secondary));
  --mcb-muted: var(--dsw-alias-label-secondary);
  --mcb-faint: color-mix(in srgb, var(--dsw-alias-label-secondary) 66%, transparent);
  --mcb-accent: var(--dsw-alias-brand-primary);
  --mcb-accent-soft: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-1));
  --mcb-accent-line: color-mix(in srgb, var(--dsw-alias-brand-primary) 32%, var(--dsw-alias-border-l2));
  --mcb-success: var(--dsw-alias-state-success-primary);
  --mcb-success-soft: color-mix(in srgb, var(--dsw-alias-state-success-primary) 11%, var(--dsw-alias-bg-layer-1));
  --mcb-warn: var(--dsw-alias-state-warn-primary);
  --mcb-warn-soft: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 12%, var(--dsw-alias-bg-layer-1));
  --mcb-danger: var(--dsw-alias-state-error-primary);
  --mcb-danger-soft: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, var(--dsw-alias-bg-layer-1));
  --mcb-info: var(--dsw-alias-state-idle-primary, var(--dsw-alias-label-secondary));
  --mcb-info-soft: color-mix(in srgb, var(--dsw-alias-state-idle-primary, var(--dsw-alias-brand-primary)) 11%, var(--dsw-alias-bg-layer-1));
  --mcb-shadow: 0 28px 80px -28px rgba(2, 14, 10, .46), 0 5px 20px rgba(2, 14, 10, .10);
  --mcb-card-shadow: 0 10px 26px -20px rgba(2, 14, 10, .34);
  --mcb-ease: cubic-bezier(.2, .8, .2, 1);
}

.mcb-page { font-family: var(--mcb-font-ui); font-size: 13.5px; color: var(--mcb-ink); background: var(--mcb-panel); }
.mcb-page[data-view="settings"] { background: var(--mcb-panel); }
.mcb-settings { font-family: var(--mcb-font-ui); font-size: 13.5px; color: var(--mcb-ink); background: var(--mcb-panel); }
.mcb-page ::selection { background: color-mix(in srgb, var(--mcb-accent) 20%, transparent); }
.mcb-page button:focus-visible, .mcb-page [role="button"]:focus-visible, .mcb-page a:focus-visible, .mcb-settings button:focus-visible, .mcb-dock button:focus-visible { outline: 2px solid var(--mcb-accent); outline-offset: 2px; }
.mcb-page button, .mcb-page input, .mcb-page select, .mcb-page textarea, .mcb-dock button, .mcb-dock input { font-family: var(--mcb-font-ui); }
.mcb-hint-text { font-size: 12px; line-height: 1.68; color: var(--mcb-muted); }
.mcb-code, .mcb-pre { font-family: var(--mcb-font-mono); }
.mcb-code { padding: 2px 6px; border-radius: 6px; background: var(--mcb-muted-fill); font-size: 11px; }
.mcb-error-text { margin: 0; padding: 8px 11px; border: 1px solid color-mix(in srgb, var(--mcb-danger) 30%, transparent); border-radius: 9px; background: var(--mcb-danger-soft); font-size: 12px; line-height: 1.62; color: var(--mcb-danger); overflow-wrap: anywhere; }
.mcb-ok-text { margin: 0; font-size: 12px; color: var(--mcb-success); }

/* ---- buttons ---- */
.mcb-btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; height: 36px; padding: 0 14px; border: 1px solid var(--mcb-line-strong); border-radius: 10px; background: var(--mcb-surface); color: var(--mcb-ink); cursor: pointer; white-space: nowrap; font-family: var(--mcb-font-ui); font-size: 13px; font-weight: 500; line-height: 1; box-shadow: 0 1px 1px rgba(0, 0, 0, .02); transition: background .15s var(--mcb-ease), border-color .15s var(--mcb-ease), color .15s var(--mcb-ease), box-shadow .15s var(--mcb-ease), transform .1s var(--mcb-ease), filter .15s var(--mcb-ease); }
.mcb-btn:hover { background: var(--mcb-muted-fill); border-color: var(--mcb-accent-line); color: var(--mcb-ink); }
.mcb-btn:active { transform: translateY(.5px); }
.mcb-btn:disabled { opacity: .45; cursor: not-allowed; box-shadow: none; transform: none; filter: none; }
.mcb-btn svg { flex: none; }
.mcb-btn-sm { height: 32px; padding: 0 11px; border-radius: 8px; font-size: 12.5px; gap: 5px; }
.mcb-btn-primary { background: var(--dsw-alias-brand-primary); border-color: transparent; color: var(--dsw-alias-bg-base); font-weight: 600; box-shadow: 0 10px 24px -14px color-mix(in srgb, var(--dsw-alias-brand-primary) 80%, transparent), inset 0 1px 0 color-mix(in srgb, var(--dsw-alias-bg-base) 18%, transparent); }
.mcb-btn-primary:hover { background: var(--dsw-alias-brand-primary); border-color: transparent; color: var(--dsw-alias-bg-base); filter: brightness(1.06); box-shadow: 0 12px 26px -12px color-mix(in srgb, var(--dsw-alias-brand-primary) 78%, transparent); }
.mcb-btn-primary:active { filter: brightness(.98); }
.mcb-btn-danger { background: var(--dsw-alias-state-error-primary); border-color: transparent; color: var(--dsw-alias-bg-base); font-weight: 600; box-shadow: 0 10px 24px -14px color-mix(in srgb, var(--dsw-alias-state-error-primary) 80%, transparent); }
.mcb-btn-danger:hover { background: var(--dsw-alias-state-error-primary); border-color: transparent; color: var(--dsw-alias-bg-base); filter: brightness(1.06); }
.mcb-btn-ghost { border-color: transparent; background: transparent; color: var(--mcb-body); box-shadow: none; }
.mcb-btn-ghost:hover { background: var(--mcb-accent-soft); border-color: transparent; color: var(--mcb-accent); }
.mcb-iconbtn { display: inline-flex; align-items: center; justify-content: center; width: 32px; height: 32px; padding: 0; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--mcb-muted); cursor: pointer; flex: none; transition: background .15s var(--mcb-ease), color .15s var(--mcb-ease), border-color .15s var(--mcb-ease); }
.mcb-iconbtn:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-iconbtn:disabled { opacity: .42; cursor: default; }
.mcb-star { color: var(--mcb-faint); }
.mcb-star[data-on="true"] { color: var(--mcb-accent); }
.mcb-star[data-on="true"] svg { fill: color-mix(in srgb, var(--mcb-accent) 92%, transparent); }
.mcb-textbtn { display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 26px; padding: 0 7px; border: none; border-radius: 7px; background: transparent; color: var(--mcb-accent); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 12.5px; font-weight: 500; line-height: 1; white-space: nowrap; transition: background .15s var(--mcb-ease), color .15s var(--mcb-ease); }
.mcb-textbtn:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-textbtn:disabled { opacity: .48; cursor: default; }
.mcb-textbtn[data-tone="danger"] { color: var(--mcb-danger); }
.mcb-textbtn[data-tone="danger"]:hover { background: var(--mcb-danger-soft); }
.mcb-linkbtn { padding: 0; border: none; background: transparent; color: var(--mcb-accent); cursor: pointer; font-size: inherit; text-decoration: underline; text-decoration-thickness: 1px; text-underline-offset: 3px; }
.mcb-linkbtn:hover { color: var(--mcb-accent); text-decoration-thickness: 2px; }
.mcb-countpill { display: inline-flex; align-items: center; justify-content: center; min-width: 21px; height: 20px; padding: 0 5px; border-radius: 6px; background: var(--mcb-accent-soft); color: var(--mcb-accent); font-family: var(--mcb-font-mono); font-size: 10.5px; font-weight: 500; line-height: 1; }

/* ---- inputs ---- */
.mcb-input, .mcb-select, .mcb-textarea { width: 100%; border: 1px solid var(--mcb-line-strong); border-radius: 10px; background: var(--mcb-surface); color: var(--mcb-ink); padding: 7px 11px; font-family: var(--mcb-font-ui); font-size: 13px; line-height: 1.5; outline: none; transition: border-color .15s var(--mcb-ease), box-shadow .15s var(--mcb-ease), background .15s var(--mcb-ease); }
.mcb-input { height: 36px; padding: 0 11px; }
.mcb-select { height: 34px; padding: 0 10px; cursor: pointer; }
.mcb-textarea { min-height: 96px; line-height: 1.72; resize: vertical; }
.mcb-input::placeholder, .mcb-textarea::placeholder { color: var(--mcb-faint); }
.mcb-input:hover, .mcb-select:hover, .mcb-textarea:hover { border-color: var(--mcb-accent-line); }
.mcb-input:focus, .mcb-select:focus, .mcb-textarea:focus { border-color: var(--mcb-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--mcb-accent) 16%, transparent); background: var(--mcb-surface); }
.mcb-input:disabled, .mcb-select:disabled, .mcb-textarea:disabled { opacity: .55; cursor: default; }
.mcb-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.mcb-field-label { font-size: 12px; font-weight: 600; color: var(--mcb-body); line-height: 1.4; }
.mcb-field-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.mcb-field-row .mcb-input { flex: 1 1 110px; min-width: 0; }
.mcb-field-row .mcb-hint-text { flex: none; font-size: 11.5px; }
.mcb-checklabel { display: inline-flex; align-items: center; gap: 7px; font-size: 12.5px; color: var(--mcb-body); cursor: pointer; }
.mcb-checklabel input[type="checkbox"], .mcb-checklabel input[type="radio"] { width: 15px; height: 15px; accent-color: var(--mcb-accent); }
.mcb-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }

/* ---- top bar ---- */
.mcb-topbar { flex: none; display: flex; align-items: center; gap: 20px; height: 78px; padding: 0 24px 0 0; border-bottom: 1px solid var(--mcb-line); background: var(--mcb-surface); z-index: 20; }
.mcb-brand { display: flex; align-items: center; gap: 9px; flex: none; width: 260px; height: 100%; padding: 0 16px 0 22px; border-right: 1px solid var(--mcb-line); min-width: 0; }
.mcb-brandmark, .mcb-settings-mark { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 36px; height: 36px; border-radius: 10px; background: var(--mcb-accent); color: var(--dsw-alias-bg-base); box-shadow: 0 8px 18px -10px color-mix(in srgb, var(--mcb-accent) 80%, transparent); }
.mcb-brandtext { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.mcb-title { margin: 0; font-family: var(--mcb-font-ui); font-size: 20px; font-weight: 650; letter-spacing: -.2px; line-height: 1.16; color: var(--mcb-ink); white-space: nowrap; }
.mcb-brand-eyebrow { display: block; font-family: var(--mcb-font-mono); font-size: 8.5px; font-weight: 400; letter-spacing: .12em; line-height: 1.2; color: var(--mcb-muted); white-space: nowrap; }
.mcb-nav-toggle { flex: none; width: 30px; height: 30px; padding: 0; border: 0; background: transparent; color: var(--mcb-muted); box-shadow: none; }
.mcb-nav-toggle:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-nav-toggle span { display: none; }
.mcb-tree-toggle { display: none; flex: none; }
.mcb-searchwrap { flex: 1 1 300px; min-width: 170px; max-width: 560px; display: flex; flex-direction: column; gap: 3px; }
.mcb-searchbox { position: relative; display: flex; align-items: center; }
.mcb-search-icon { position: absolute; left: 13px; z-index: 1; display: inline-flex; align-items: center; color: var(--mcb-accent); pointer-events: none; }
.mcb-search { width: 100%; height: 40px; padding: 0 56px 0 38px; border: 1px solid var(--mcb-line-strong); border-radius: 11px; background: var(--mcb-muted-fill); color: var(--mcb-ink); font-family: var(--mcb-font-ui); font-size: 13.5px; line-height: 1; outline: none; transition: border-color .16s var(--mcb-ease), box-shadow .16s var(--mcb-ease), background .16s var(--mcb-ease); }
.mcb-search::placeholder { color: var(--mcb-muted); opacity: .86; }
.mcb-search:hover { border-color: var(--mcb-accent-line); background: var(--mcb-surface); }
.mcb-search:focus, .mcb-search:focus-visible { border-color: var(--mcb-accent); background: var(--mcb-surface); box-shadow: 0 0 0 3px color-mix(in srgb, var(--mcb-accent) 14%, transparent); outline: none; }
.mcb-search-clear { position: absolute; right: 5px; z-index: 1; width: 30px; height: 30px; }
.mcb-search-kbd { position: absolute; right: 9px; display: inline-flex; align-items: center; justify-content: center; height: 24px; padding: 0 8px; border: 1px solid var(--mcb-line); border-radius: 6px; background: var(--mcb-surface); color: var(--mcb-muted); font-family: var(--mcb-font-mono); font-size: 9.5px; line-height: 1; pointer-events: none; }
.mcb-searchwrap:focus-within .mcb-search-kbd { display: none; }
.mcb-search-scope { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 6px; min-height: 15px; padding-left: 3px; font-size: 10.5px; line-height: 1.45; color: var(--mcb-muted); white-space: nowrap; }
.mcb-search-scope .mcb-linkbtn { font-size: 10.5px; text-decoration: none; }
.mcb-search-scope .mcb-linkbtn:hover { text-decoration: underline; }
.mcb-topactions { margin-left: auto; display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex: none; flex-wrap: nowrap; }
.mcb-topactions .mcb-btn { height: 38px; padding: 0 13px; border-radius: 10px; font-size: 13.5px; gap: 6px; }
.mcb-topactions .mcb-btn-primary { padding: 0 16px; }
.mcb-topactions .mcb-btn-ghost { border-color: transparent; box-shadow: none; }
.mcb-topactions .mcb-topbtn { background: var(--mcb-muted-fill); border-color: transparent; box-shadow: none; color: var(--mcb-body); }
.mcb-topactions .mcb-topbtn:hover { background: var(--mcb-accent-soft); border-color: transparent; color: var(--mcb-accent); }
.mcb-topactions .mcb-topbtn > svg { color: var(--mcb-muted); }
.mcb-settingbtn { padding: 0 10px; }

/* ---- library navigation ---- */
.mcb-main { position: relative; flex: 1 1 auto; min-height: 0; display: flex; overflow: hidden; background: var(--mcb-panel); }
.mcb-tree { width: 260px; flex: none; overflow: auto; padding: 20px 12px 36px; border-right: 1px solid var(--mcb-line); background: var(--mcb-sidebar); scrollbar-width: thin; }
.mcb-tree > .mcb-tree-section:first-child { margin-top: 0; }
.mcb-tree-section { margin: 18px 10px 6px; padding: 0; font-family: var(--mcb-font-mono); font-size: 10px; font-weight: 400; letter-spacing: .12em; line-height: 1.5; color: var(--mcb-muted); }
.mcb-tree-heading { display: flex; align-items: center; justify-content: space-between; margin-top: 16px; margin-bottom: 4px; padding-right: 6px; }
.mcb-tree-heading .mcb-tree-section { margin: 0 10px; }
.mcb-tree-add { width: 26px; height: 26px; border: 1px solid var(--mcb-line); border-radius: 8px; background: var(--mcb-surface); color: var(--mcb-muted); }
.mcb-tree-add:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-tree-row { position: relative; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 36px; padding: 0 10px; border: none; border-radius: 10px; background: transparent; color: var(--mcb-ink); cursor: pointer; text-align: left; font-size: 13.5px; line-height: 1.35; transition: background .15s var(--mcb-ease), color .15s var(--mcb-ease), box-shadow .15s var(--mcb-ease); }
.mcb-tree-row > svg { flex: none; color: var(--mcb-muted); }
.mcb-tree-row:hover { background: color-mix(in srgb, var(--mcb-surface) 68%, transparent); color: var(--mcb-ink); }
.mcb-tree-row[data-selected="true"] { background: var(--mcb-accent-soft); color: var(--mcb-accent); box-shadow: inset 3px 0 0 var(--mcb-accent); font-weight: 600; }
.mcb-tree-row[data-selected="true"] > svg { color: var(--mcb-accent); }
.mcb-tree-row[data-depth="1"] { padding-left: 18px; }
.mcb-tree-row[data-depth="2"] { padding-left: 36px; }
.mcb-tree-section + .mcb-tree-row { margin-top: 0; }
.mcb-tree-caret { display: inline-flex; align-items: center; justify-content: center; flex: none; width: 20px; height: 24px; padding: 0; border: none; border-radius: 6px; background: transparent; color: var(--mcb-muted); cursor: pointer; transition: background .15s var(--mcb-ease), transform .15s var(--mcb-ease); }
.mcb-tree-caret:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-tree-caret[data-open="true"] { transform: rotate(90deg); }
.mcb-tree-spacer { flex: none; width: 20px; }
.mcb-tree-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mcb-tree-count, .mcb-tree-info { flex: none; padding: 0 2px; font-family: var(--mcb-font-mono); font-size: 10.5px; font-weight: 400; line-height: 1.4; color: var(--mcb-muted); font-variant-numeric: tabular-nums; }
.mcb-tree-row[data-selected="true"] .mcb-tree-count { color: var(--mcb-accent); }
.mcb-tree-more { width: 24px; height: 24px; opacity: 0; }
.mcb-tree-row:hover .mcb-tree-more, .mcb-tree-more:focus-visible { opacity: 1; }
.mcb-tree-system { margin-top: 2px; }
.mcb-tree-empty { padding: 6px 10px 8px; font-size: 11.5px; line-height: 1.7; color: var(--mcb-muted); }
.mcb-tree-group { margin-top: 14px; }
.mcb-tree-row.mcb-tree-group { min-height: 34px; font-weight: 600; }
.mcb-tree-scrim, .mcb-detail-scrim { display: none; }
.mcb-notice { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 10px 24px 0; padding: 8px 10px 8px 14px; border: 1px solid var(--mcb-line-strong); border-radius: 11px; background: var(--mcb-surface); font-size: 12.5px; line-height: 1.55; box-shadow: 0 2px 8px rgba(0, 0, 0, .02); }
.mcb-notice[data-tone="warn"] { border-color: color-mix(in srgb, var(--mcb-warn) 28%, var(--mcb-line)); background: var(--mcb-warn-soft); }
.mcb-notice[data-tone="error"] { border-color: color-mix(in srgb, var(--mcb-danger) 30%, var(--mcb-line)); background: var(--mcb-danger-soft); color: var(--mcb-danger); }
.mcb-notice[data-tone="ok"] { border-color: color-mix(in srgb, var(--mcb-success) 28%, var(--mcb-line)); background: var(--mcb-success-soft); }

/* ---- persistent toast / dynamic island ---- */
.mcb-island { border-radius: 999px; min-height: 38px; padding: 6px 8px 6px 14px; gap: 9px; font-family: var(--mcb-font-ui); font-size: 13px; font-weight: 500; letter-spacing: .05px; box-shadow: 0 18px 38px -14px rgba(0, 0, 0, .48), 0 4px 12px rgba(0, 0, 0, .18), inset 0 1px 0 color-mix(in srgb, var(--dsw-alias-bg-base) 16%, transparent); }
.mcb-island-mark { width: 19px; height: 19px; background: color-mix(in srgb, var(--dsw-alias-bg-base) 14%, transparent); }
.mcb-island-close { width: 24px; height: 24px; }

/* ---- library content, toolbar & filter sheet ---- */
.mcb-content { flex: 1 1 auto; min-width: 0; overflow: auto; padding: 26px 32px 64px; background: var(--mcb-panel); scrollbar-width: thin; }
.mcb-content-head { display: flex; align-items: flex-end; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 16px; }
.mcb-crumb { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; min-width: 0; }
.mcb-crumb-eyebrow { font-family: var(--mcb-font-mono); font-size: 10px; line-height: 1.5; letter-spacing: .11em; color: var(--mcb-accent); }
.mcb-crumb-name { margin: 0; font-family: var(--mcb-font-display); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.4px; color: var(--mcb-ink); overflow-wrap: anywhere; text-wrap: balance; }
.mcb-crumb-count { font-size: 12.5px; line-height: 1.5; color: var(--mcb-muted); }
.mcb-headactions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.mcb-headactions .mcb-btn { color: var(--mcb-muted); }
.mcb-toolbar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px; }
.mcb-toolbar .mcb-btn-sm { height: 34px; padding: 0 12px; border-radius: 9px; font-size: 12.5px; }
.mcb-toolbar-spacer { flex: 1 1 auto; min-width: 0; }
.mcb-sortlabel { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; line-height: 1; color: var(--mcb-muted); white-space: nowrap; }
.mcb-sortlabel .mcb-select { width: auto; min-width: 104px; height: 34px; padding: 0 9px; border-color: var(--mcb-line-strong); border-radius: 9px; background: var(--mcb-surface); color: var(--mcb-ink); font-size: 12.5px; font-weight: 500; }
.mcb-seg { display: inline-flex; align-items: center; gap: 2px; min-height: 36px; padding: 3px; border: 1px solid var(--mcb-line); border-radius: 10px; background: var(--mcb-muted-fill); }
.mcb-seg > button { display: inline-flex; align-items: center; justify-content: center; gap: 5px; min-height: 28px; padding: 0 10px; border: 0; border-radius: 7px; background: transparent; color: var(--mcb-muted); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 12px; line-height: 1; white-space: nowrap; transition: background .15s var(--mcb-ease), color .15s var(--mcb-ease), box-shadow .15s var(--mcb-ease); }
.mcb-seg > button:hover { color: var(--mcb-ink); }
.mcb-seg > button[data-on="true"] { background: var(--mcb-surface); color: var(--mcb-ink); font-weight: 600; box-shadow: 0 1px 3px rgba(0, 0, 0, .12), 0 0 0 1px var(--mcb-line); }
.mcb-toolbar .mcb-seg { height: 36px; }
.mcb-chips { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 0 0 12px; }
.mcb-chip-remove { display: inline-flex; align-items: center; gap: 4px; height: 28px; padding: 0 4px 0 10px; border: 1px solid var(--mcb-line-strong); border-radius: 999px; background: var(--mcb-surface); color: var(--mcb-body); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 12px; line-height: 1; transition: border-color .15s var(--mcb-ease), background .15s var(--mcb-ease), color .15s var(--mcb-ease); }
.mcb-chip-remove:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-chip-x { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; border-radius: 50%; background: var(--mcb-muted-fill); color: var(--mcb-muted); font-size: 13px; line-height: 1; }
.mcb-filterpanel { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 14px 18px; margin: 0 0 16px; padding: 16px 18px; border: 1px solid var(--mcb-line-strong); border-radius: 14px; background: var(--mcb-surface); box-shadow: var(--mcb-card-shadow); }
.mcb-filterpanel .mcb-seg { align-self: flex-start; }
.mcb-filteractions { display: flex; grid-column: 1 / -1; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; padding-top: 2px; }
.mcb-filteractions .mcb-actions { margin-left: auto; }
.mcb-chip { display: inline-flex; align-items: center; gap: 4px; min-height: 22px; padding: 1px 8px; border: 1px solid var(--mcb-line); border-radius: 999px; background: var(--mcb-muted-fill); color: var(--mcb-muted); font-family: var(--mcb-font-ui); font-size: 11px; line-height: 1.35; white-space: nowrap; }
.mcb-chip[data-tone="ok"] { border-color: color-mix(in srgb, var(--mcb-success) 28%, transparent); background: var(--mcb-success-soft); color: var(--mcb-success); }
.mcb-chip[data-tone="warn"] { border-color: color-mix(in srgb, var(--mcb-warn) 32%, transparent); background: var(--mcb-warn-soft); color: var(--mcb-warn); }
.mcb-chip[data-tone="busy"] { border-color: color-mix(in srgb, var(--mcb-info) 30%, transparent); background: var(--mcb-info-soft); color: var(--mcb-info); }
.mcb-chip[data-tone="info"] { border-color: color-mix(in srgb, var(--mcb-info) 28%, transparent); background: var(--mcb-info-soft); color: var(--mcb-info); }

/* ---- search results ---- */
.mcb-searchhead { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin: 2px 0 12px; font-size: 12.5px; line-height: 1.6; color: var(--mcb-muted); }
.mcb-searchhead strong { font-family: var(--mcb-font-mono); font-size: 15px; font-weight: 500; color: var(--mcb-accent); }
.mcb-results { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.mcb-result { display: flex; flex-direction: row; align-items: flex-start; gap: 13px; padding: 14px 16px; border: 1px solid var(--mcb-line); border-radius: 14px; background: var(--mcb-surface); cursor: pointer; outline: none; transition: border-color .16s var(--mcb-ease), box-shadow .16s var(--mcb-ease), background .16s var(--mcb-ease); }
.mcb-result:hover { border-color: var(--mcb-accent-line); box-shadow: var(--mcb-card-shadow); }
.mcb-result[data-selected="true"] { border-color: var(--mcb-accent); background: color-mix(in srgb, var(--mcb-accent) 4%, var(--mcb-surface)); box-shadow: inset 3px 0 0 var(--mcb-accent); }
.mcb-result > .mcb-cover { width: 62px; flex: none; border-radius: 8px; margin-top: 1px; }
.mcb-result-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
.mcb-result-title { margin: 0; font-family: var(--mcb-font-ui); font-size: 15.5px; font-weight: 600; line-height: 1.42; color: var(--mcb-ink); overflow-wrap: anywhere; }
.mcb-result-path { font-size: 11.5px; line-height: 1.5; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-match { display: flex; align-items: baseline; gap: 8px; font-size: 12.5px; line-height: 1.65; color: var(--mcb-body); }
.mcb-match-field { flex: none; display: inline-flex; align-items: center; justify-content: center; min-width: 42px; padding: 0 6px; border: 1px solid var(--mcb-line); border-radius: 6px; background: var(--mcb-muted-fill); color: var(--mcb-muted); font-size: 10.5px; line-height: 19px; }
.mcb-match-snippet { min-width: 0; overflow-wrap: anywhere; }
.mcb-page mark, .mcb-dock mark { padding: 1px 2px; border-radius: 3px; background: color-mix(in srgb, var(--mcb-accent) 24%, transparent); color: inherit; }

/* ---- empty & loading ---- */
.mcb-empty { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 10px; min-height: 420px; padding: 62px 24px 68px; text-align: center; color: var(--mcb-muted); }
.mcb-empty-art { display: inline-flex; align-items: center; justify-content: center; width: 92px; height: 92px; margin-bottom: 12px; border: 1px solid var(--mcb-accent-line); border-radius: 50%; background: var(--mcb-accent-soft); color: var(--mcb-accent); opacity: 1; box-shadow: 0 0 0 14px color-mix(in srgb, var(--mcb-accent-soft) 52%, transparent), 0 16px 36px -22px color-mix(in srgb, var(--mcb-accent) 66%, transparent); }
.mcb-empty-title { margin: 0; font-family: var(--mcb-font-display); font-size: 25px; font-weight: 600; line-height: 1.4; letter-spacing: -.2px; color: var(--mcb-ink); overflow-wrap: anywhere; text-wrap: balance; }
.mcb-empty-desc { margin: 0; max-width: 500px; font-size: 13px; line-height: 1.82; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-empty-actions { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 9px; margin-top: 12px; }
.mcb-empty-actions .mcb-btn { height: 38px; padding: 0 16px; border-radius: 10px; }
.mcb-loading { padding: 56px 20px; text-align: center; font-size: 13px; line-height: 1.7; color: var(--mcb-muted); }

/* ---- collection cards ---- */
.mcb-cards { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.mcb-cards-item { margin: 0; padding: 0; }
.mcb-card { position: relative; display: flex; align-items: flex-start; gap: 14px; padding: 14px 16px; border: 1px solid var(--mcb-line); border-radius: 14px; background: var(--mcb-surface); cursor: pointer; outline: none; transition: border-color .16s var(--mcb-ease), box-shadow .16s var(--mcb-ease), background .16s var(--mcb-ease), transform .16s var(--mcb-ease); }
.mcb-card:hover { border-color: var(--mcb-accent-line); box-shadow: var(--mcb-card-shadow); }
.mcb-card[data-selected="true"] { border-color: var(--mcb-accent); background: color-mix(in srgb, var(--mcb-accent) 4%, var(--mcb-surface)); box-shadow: inset 3px 0 0 var(--mcb-accent); }
.mcb-card > .mcb-cover { flex: none; width: 64px; aspect-ratio: 3 / 4; border: 1px solid var(--mcb-line); border-radius: 8px; background: var(--mcb-muted-fill); color: var(--mcb-faint); margin-top: 1px; }
.mcb-cardmain { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.mcb-cardtitle-row { display: flex; align-items: flex-start; gap: 8px; min-width: 0; }
.mcb-cardtitle { flex: 1 1 auto; min-width: 0; margin: 0; font-family: var(--mcb-font-ui); font-size: 15.5px; font-weight: 600; line-height: 1.44; letter-spacing: -.1px; color: var(--mcb-ink); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.mcb-cardaside { flex: none; display: flex; align-items: center; gap: 1px; margin: -5px -7px 0 0; color: var(--mcb-muted); }
.mcb-cardaside .mcb-iconbtn { width: 28px; height: 28px; border-radius: 8px; }
.mcb-cardmeta { display: flex; align-items: center; flex-wrap: wrap; gap: 1px 6px; min-width: 0; font-size: 12px; line-height: 1.55; color: var(--mcb-muted); }
.mcb-cardmeta > span { overflow-wrap: anywhere; }
.mcb-dot { color: var(--mcb-faint); opacity: .8; }
.mcb-cardbottom { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 7px 12px; min-width: 0; margin-top: 1px; }
.mcb-cardterms { display: flex; align-items: center; flex-wrap: wrap; gap: 5px 7px; flex: 1 1 auto; min-width: 0; }
.mcb-cardstatus { display: flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 4px 9px; flex: none; margin-left: auto; }
.mcb-cardstatus .mcb-chip { display: inline-flex; align-items: center; gap: 4px; min-height: 0; padding: 0; border: none; border-radius: 0; background: transparent; font-size: 11px; line-height: 1.5; color: var(--mcb-muted); white-space: nowrap; }
.mcb-cardstatus .mcb-chip::before { content: ''; width: 5px; height: 5px; border-radius: 50%; flex: none; background: currentColor; opacity: .9; }
.mcb-cardstatus .mcb-chip[data-tone="ok"] { color: var(--mcb-success); }
.mcb-cardstatus .mcb-chip[data-tone="warn"] { color: var(--mcb-warn); }
.mcb-cardstatus .mcb-chip[data-tone="busy"] { color: var(--mcb-info); }
.mcb-noteflag { display: inline-flex; align-items: center; gap: 3px; font-size: 11px; line-height: 1.4; color: var(--mcb-muted); white-space: nowrap; }
.mcb-noteflag svg { color: var(--mcb-accent); }
.mcb-catbtn { display: inline-flex; align-items: center; gap: 3px; max-width: 100%; height: 24px; padding: 0 9px; border: 1px solid var(--mcb-line); border-radius: 8px; background: var(--mcb-muted-fill); color: var(--mcb-body); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 11.5px; font-weight: 500; line-height: 1; white-space: nowrap; transition: background .15s var(--mcb-ease), border-color .15s var(--mcb-ease), color .15s var(--mcb-ease); }
.mcb-catbtn:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-tagrow { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 5px; min-width: 0; }
.mcb-tagchip, .mcb-tagmore { display: inline-flex; align-items: center; gap: 2px; height: 24px; max-width: 100%; padding: 0 4px; border: 0; border-radius: 6px; background: transparent; color: var(--mcb-muted); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 11.5px; line-height: 1; white-space: nowrap; transition: background .15s var(--mcb-ease), color .15s var(--mcb-ease); }
.mcb-tagchip:hover, .mcb-tagmore:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-tagprefix { color: var(--mcb-accent); font-size: 10.5px; line-height: 1; }
.mcb-tagmore { color: var(--mcb-faint); font-family: var(--mcb-font-mono); font-size: 10.5px; }
.mcb-cover { position: relative; display: flex; align-items: center; justify-content: center; overflow: hidden; border: 1px solid var(--mcb-line); border-radius: 8px; background: var(--mcb-muted-fill); color: var(--mcb-faint); }
.mcb-cover img { display: block; width: 100%; height: 100%; object-fit: cover; }
.mcb-cover-duration { position: absolute; right: 4px; bottom: 4px; padding: 0 4px; border-radius: 4px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 80%, transparent); color: var(--dsw-alias-bg-base); font-family: var(--mcb-font-mono); font-size: 8.5px; line-height: 1.55; letter-spacing: -.02em; white-space: nowrap; }
.mcb-suggest { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 4px; margin-top: 1px; padding: 2px 6px; border-radius: 8px; font-size: 11.5px; line-height: 1.55; color: var(--mcb-muted); transition: background .15s var(--mcb-ease); }
.mcb-suggest[data-tone="ready"] { width: fit-content; max-width: 100%; background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-suggest-text { overflow-wrap: anywhere; }
.mcb-suggest[data-tone="ready"] .mcb-suggest-text { color: var(--mcb-accent); font-weight: 500; }
.mcb-suggest .mcb-textbtn { height: 22px; padding: 0 5px; border-radius: 6px; font-size: 11px; }
.mcb-suggest[data-tone="ready"] .mcb-textbtn:first-of-type { background: var(--mcb-surface); color: var(--mcb-accent); box-shadow: 0 0 0 1px color-mix(in srgb, var(--mcb-accent) 18%, transparent); }

/* ---- wall ---- */
.mcb-wall { display: grid; grid-template-columns: repeat(auto-fill, minmax(196px, 1fr)); gap: 14px; }
.mcb-wallcard { position: relative; display: flex; flex-direction: column; align-items: stretch; gap: 7px; min-width: 0; padding: 10px; border: 1px solid var(--mcb-line); border-radius: 14px; background: var(--mcb-surface); cursor: pointer; outline: none; transition: border-color .16s var(--mcb-ease), box-shadow .16s var(--mcb-ease), background .16s var(--mcb-ease); }
.mcb-wallcard:hover { border-color: var(--mcb-accent-line); box-shadow: var(--mcb-card-shadow); }
.mcb-wallcard[data-selected="true"] { border-color: var(--mcb-accent); background: color-mix(in srgb, var(--mcb-accent) 4%, var(--mcb-surface)); box-shadow: inset 3px 0 0 var(--mcb-accent); }
.mcb-wallcard > .mcb-cover { width: 100%; aspect-ratio: 3 / 4; border-radius: 9px; border-color: var(--mcb-line); }
.mcb-wallcard > .mcb-cover .mcb-cover-duration { right: 6px; bottom: 6px; padding: 1px 5px; font-size: 9px; }
.mcb-wallstar { position: absolute; top: 15px; right: 15px; z-index: 2; display: inline-flex; }
.mcb-wallstar .mcb-iconbtn { width: 28px; height: 28px; border-radius: 50%; background: color-mix(in srgb, var(--mcb-surface) 88%, transparent); color: var(--mcb-faint); box-shadow: 0 2px 7px rgba(0, 0, 0, .14); backdrop-filter: blur(4px); }
.mcb-wallstar .mcb-iconbtn:hover { background: var(--mcb-surface); color: var(--mcb-accent); }
.mcb-wallstar .mcb-star[data-on="true"] { color: var(--mcb-accent); }
.mcb-wallcard .mcb-cardtitle { margin: 2px 2px 0; font-size: 14.5px; line-height: 1.42; }
.mcb-wallcard .mcb-cardmeta { padding: 0 2px; font-size: 11px; }
.mcb-wallcard .mcb-cardmeta, .mcb-wallcard .mcb-cardbottom, .mcb-wallcard .mcb-cardterms { flex: 0 0 auto; }
.mcb-wallcard .mcb-cardbottom { flex-direction: column; align-items: flex-start; gap: 4px; padding: 0 2px; }
.mcb-wallcard .mcb-cardstatus { justify-content: flex-start; margin-left: 0; gap: 3px 8px; }
.mcb-wallcard .mcb-suggest { margin: 0 2px; padding-left: 0; padding-right: 0; }
.mcb-wallcard .mcb-suggest[data-tone="ready"] { padding: 2px 5px; }
.mcb-wallfoot { display: flex; align-items: center; justify-content: flex-start; gap: 6px; margin-top: 1px; padding: 2px 2px 0; font-size: 11px; line-height: 1.4; color: var(--mcb-muted); }
.mcb-wallfoot .mcb-iconbtn { width: 26px; height: 26px; }
.mcb-wallfoot .mcb-noteflag { font-size: 10.5px; }

/* ---- tag center ---- */
.mcb-tagcenter { margin-bottom: 16px; }
.mcb-tagcenter-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 10px 16px; }
.mcb-tagcenter-heading { min-width: 0; }
.mcb-tagcenter-sub { margin: 2px 0 0; font-size: 12.5px; line-height: 1.65; }
.mcb-tagcenter-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.mcb-tagcenter-actions .mcb-select { width: auto; max-width: 240px; min-width: 120px; height: 34px; }
.mcb-tagcenter-grid { display: grid; grid-template-columns: minmax(240px, .48fr) minmax(0, 1fr); align-items: stretch; gap: 16px; margin-top: 12px; }
.mcb-tagstats, .mcb-tagvocab { min-width: 0; padding: 18px; border: 1px solid var(--mcb-line); border-radius: 16px; background: var(--mcb-surface); box-shadow: 0 1px 0 rgba(0, 0, 0, .015); }
.mcb-tagstats { display: flex; flex-direction: column; justify-content: center; gap: 12px; }
.mcb-tagvocab { display: flex; flex-direction: column; min-height: 180px; }
.mcb-tagvocab-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.mcb-tagvocab-head .mcb-input { flex: 1 1 130px; min-width: 0; height: 34px; border-radius: 9px; background: var(--mcb-muted-fill); }
.mcb-tagvocab-count { flex: none; font-family: var(--mcb-font-mono); font-size: 10.5px; color: var(--mcb-muted); white-space: nowrap; }
.mcb-tagvocab-list { display: flex; flex-direction: row; flex-wrap: wrap; align-content: flex-start; align-items: flex-start; gap: 7px; margin-top: 11px; max-height: 310px; overflow: auto; padding: 1px 3px 2px 1px; }
.mcb-tagvocab-item { display: inline-flex; align-items: center; justify-content: flex-start; gap: 8px; width: auto; min-height: 32px; padding: 4px 11px; border: 1px solid var(--mcb-line); border-radius: 999px; background: var(--mcb-panel); color: var(--mcb-body); cursor: pointer; text-align: left; font-family: var(--mcb-font-ui); font-size: 12px; line-height: 1.3; transition: border-color .15s var(--mcb-ease), background .15s var(--mcb-ease), color .15s var(--mcb-ease); }
.mcb-tagvocab-item:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-tagvocab-item[data-selected="true"] { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); font-weight: 600; }
.mcb-tagvocab-name { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mcb-tagvocab-n { flex: none; font-family: var(--mcb-font-mono); font-size: 10.5px; color: var(--mcb-muted); font-variant-numeric: tabular-nums; }
.mcb-tagfilters { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; margin: 12px 0; min-height: 30px; }
.mcb-tagfilters-label { font-size: 12px; color: var(--mcb-muted); }
.mcb-tagfilters-count { margin-left: auto; font-size: 11.5px; color: var(--mcb-muted); font-variant-numeric: tabular-nums; }
.mcb-ringwrap { position: relative; width: 164px; height: 164px; max-width: 100%; margin: 0 auto; flex: none; }
.mcb-ring { display: block; width: 100%; height: 100%; }
.mcb-ringcenter strong { font-family: var(--mcb-font-display); font-size: 27px; font-weight: 600; line-height: 1.15; font-variant-numeric: tabular-nums; color: var(--mcb-ink); }
.mcb-ringcenter span { font-size: 11px; color: var(--mcb-muted); }
.mcb-ringcenter small { margin-top: 4px; font-family: var(--mcb-font-mono); font-size: 9px; color: var(--mcb-muted); }
.mcb-legend { display: flex; flex-direction: column; gap: 2px; }
.mcb-legend-item { display: flex; align-items: center; gap: 7px; width: 100%; min-height: 28px; padding: 2px 5px; border: none; border-radius: 7px; background: transparent; color: var(--mcb-body); cursor: pointer; text-align: left; font-family: var(--mcb-font-ui); font-size: 12px; }
button.mcb-legend-item:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-legend-item[data-active="true"] { background: var(--mcb-accent-soft); color: var(--mcb-accent); font-weight: 600; }
.mcb-legend-other { color: var(--mcb-muted); cursor: default; }
.mcb-legend-count { margin-left: auto; flex: none; font-family: var(--mcb-font-mono); font-size: 10.5px; color: var(--mcb-muted); font-variant-numeric: tabular-nums; }
.mcb-tagprogress { height: 4px; border-radius: 99px; background: var(--mcb-muted-fill); overflow: hidden; margin-top: 4px; }
.mcb-tagprogress > div { height: 100%; border-radius: inherit; background: var(--mcb-accent); }

/* ---- reading panel ---- */
.mcb-detail { display: flex; flex-direction: column; flex: none; width: 486px; min-height: 0; overflow: hidden; border-left: 1px solid var(--mcb-line); background: var(--mcb-surface); color: var(--mcb-ink); }
.mcb-detail-head { position: static; z-index: auto; display: flex; flex-direction: column; gap: 9px; padding: 20px 26px 18px; border-bottom: 1px solid var(--mcb-line); background: var(--mcb-surface); }
.mcb-detail-toprow { display: flex; align-items: center; justify-content: space-between; gap: 6px; min-height: 32px; margin-bottom: 0; }
.mcb-detail-toprow-left, .mcb-detail-toprow-right { display: flex; align-items: center; gap: 5px; }
.mcb-detail-back { display: none; }
.mcb-detail-toprow .mcb-btn-sm { height: 30px; padding: 0 9px; border: 1px solid var(--mcb-line); border-radius: 8px; background: var(--mcb-surface); color: var(--mcb-muted); font-size: 12px; }
.mcb-detail-toprow .mcb-btn-sm:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-detail-toprow .mcb-iconbtn { width: 30px; height: 30px; border: 1px solid var(--mcb-line); border-radius: 8px; background: var(--mcb-surface); }
.mcb-detail-title { margin: 2px 0 0; font-family: var(--mcb-font-display); font-size: 28px; font-weight: 600; line-height: 1.4; letter-spacing: -.2px; color: var(--mcb-ink); overflow-wrap: anywhere; word-break: keep-all; text-wrap: balance; }
.mcb-detail-summary { margin: 0; font-size: 14px; line-height: 1.8; color: var(--mcb-body); overflow-wrap: anywhere; }
.mcb-presentation-row { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 7px; margin-top: 1px; font-size: 11.5px; line-height: 1.55; color: var(--mcb-muted); }
.mcb-presentation-note { display: inline-flex; align-items: center; width: fit-content; padding: 2px 8px; border-radius: 8px; background: var(--mcb-accent-soft); color: var(--mcb-accent); font-size: 11px; line-height: 1.55; overflow-wrap: anywhere; }
.mcb-presentation-row .mcb-textbtn { height: 24px; font-size: 11.5px; }
.mcb-detail-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 9px; padding-top: 1px; font-size: 12px; line-height: 1.6; color: var(--mcb-muted); }
.mcb-detail-meta > span { white-space: nowrap; }
.mcb-detail-meta a, .mcb-inline-link { color: var(--mcb-accent); text-decoration: none; display: inline-flex; align-items: center; gap: 3px; }
.mcb-detail-meta a:hover, .mcb-inline-link:hover { text-decoration: underline; text-underline-offset: 3px; }
.mcb-detail-tags { margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; }
.mcb-detail-tags-head { display: flex; align-items: center; flex-wrap: wrap; gap: 6px 8px; }
.mcb-detail-tags-head > .mcb-field-label { flex: none; padding-top: 4px; font-size: 11px; font-weight: 500; color: var(--mcb-muted); }
.mcb-detail-tags-list { display: flex; align-items: center; flex-wrap: wrap; flex: 1 1 auto; gap: 5px 6px; min-width: 0; padding-top: 4px; }
.mcb-detail-tags .mcb-hint-text { margin: 5px 0 0; font-size: 11px; }
.mcb-tagpill { display: inline-flex; align-items: center; gap: 3px; max-width: 100%; min-height: 23px; padding: 1px 8px; border: 1px solid var(--mcb-line); border-radius: 7px; background: var(--mcb-surface); color: var(--mcb-body); font-family: var(--mcb-font-ui); font-size: 11.5px; line-height: 18px; white-space: nowrap; }
.mcb-tagpill[data-source="ai"] { border-style: dashed; }
.mcb-tagpill[data-source="both"] { border-color: var(--mcb-accent-line); }
.mcb-tagpill[data-source="removed"] { opacity: .65; text-decoration: line-through; }
.mcb-tagx { width: 18px; height: 18px; border-radius: 6px; color: var(--mcb-muted); }
.mcb-tagx:hover { background: var(--mcb-danger-soft); color: var(--mcb-danger); }
.mcb-removed-tags { display: flex; align-items: center; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
.mcb-inlinebtn { display: inline-flex; align-items: center; gap: 3px; padding: 1px 5px; border: none; border-radius: 6px; background: transparent; color: var(--mcb-accent); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 11.5px; line-height: 1.5; }
.mcb-inlinebtn:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-detail-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin-top: 3px; }
.mcb-detail-actions > .mcb-btn { height: 38px; padding: 0 14px; border-radius: 10px; font-size: 13px; }
.mcb-detail-actions > .mcb-btn:first-child { border-color: transparent; background: var(--mcb-accent-soft); color: var(--mcb-accent); font-weight: 600; box-shadow: 0 1px 0 color-mix(in srgb, var(--mcb-accent) 12%, transparent); }
.mcb-detail-actions > .mcb-btn:first-child:hover { background: color-mix(in srgb, var(--mcb-accent) 16%, var(--mcb-surface)); color: var(--mcb-accent); }
.mcb-detail-actions > .mcb-btn-ghost { height: 34px; padding: 0 8px; border-color: transparent; background: transparent; color: var(--mcb-muted); }
.mcb-detail-actions > .mcb-btn-ghost:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-detail-actions .mcb-iconbtn { width: 36px; height: 36px; border: 1px solid var(--mcb-line); border-radius: 10px; background: var(--mcb-surface); color: var(--mcb-muted); }
.mcb-detail-actions .mcb-iconbtn:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-detail-body { display: flex; flex-direction: column; gap: 13px; padding: 15px 26px 64px; }
.mcb-detail .mcb-suggest { margin: 0; padding: 9px 11px; border: 1px solid var(--mcb-accent-line); border-radius: 10px; background: var(--mcb-accent-soft); font-size: 12px; line-height: 1.55; }
.mcb-detail .mcb-suggest[data-tone="ready"] { width: auto; max-width: none; }
.mcb-detail .mcb-suggest .mcb-textbtn { height: 26px; padding: 0 8px; border-radius: 7px; font-size: 11.5px; }
.mcb-detail .mcb-suggest .mcb-textbtn:first-of-type { background: var(--mcb-accent); color: var(--dsw-alias-bg-base); font-weight: 600; box-shadow: none; }
.mcb-detail .mcb-suggest .mcb-textbtn:first-of-type:hover { background: var(--mcb-accent); color: var(--dsw-alias-bg-base); filter: brightness(1.06); }
.mcb-detail .mcb-suggest .mcb-textbtn:not(:first-of-type) { color: var(--mcb-accent); }
.mcb-origin { overflow: hidden; border: 1px solid var(--mcb-line); border-radius: 11px; background: var(--mcb-panel); }
.mcb-origin-toggle { display: flex; align-items: center; gap: 7px; width: 100%; padding: 9px 11px; border: 0; border-radius: 10px; background: transparent; color: var(--mcb-muted); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 12px; line-height: 1.4; text-align: left; }
.mcb-origin-toggle:hover { background: var(--mcb-accent-soft); }
.mcb-origin-label { font-weight: 600; color: var(--mcb-ink); }
.mcb-origin-count { font-family: var(--mcb-font-mono); font-size: 10.5px; color: var(--mcb-muted); font-variant-numeric: tabular-nums; }
.mcb-origin-action { margin-left: auto; color: var(--mcb-accent); font-size: 11.5px; }
.mcb-origin-text { padding: 10px 12px 12px; border-top: 1px solid var(--mcb-line); background: var(--mcb-surface); color: var(--mcb-body); font-size: 13px; line-height: 1.82; white-space: pre-wrap; overflow-wrap: anywhere; user-select: text; }
.mcb-tabs { display: flex; align-items: center; gap: 18px; margin-top: 2px; border-bottom: 1px solid var(--mcb-line); }
.mcb-tab { display: inline-flex; align-items: center; gap: 5px; height: 42px; padding: 0 2px; margin-bottom: -1px; border: none; border-bottom: 2px solid transparent; background: transparent; color: var(--mcb-muted); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 13.5px; line-height: 1; white-space: nowrap; }
.mcb-tab:hover { color: var(--mcb-ink); }
.mcb-tab[aria-selected="true"] { border-bottom-color: var(--mcb-accent); color: var(--mcb-ink); font-weight: 600; }
.mcb-tab-count { display: inline-flex; align-items: center; justify-content: center; min-width: 19px; height: 18px; padding: 0 5px; border-radius: 99px; background: var(--mcb-muted-fill); color: var(--mcb-muted); font-family: var(--mcb-font-mono); font-size: 9.5px; font-weight: 400; font-variant-numeric: tabular-nums; }
.mcb-tabpanel { display: flex; flex-direction: column; gap: 13px; min-height: 140px; padding-top: 17px; }
.mcb-txmeta { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px 8px; }
.mcb-txsource { font-size: 11.5px; line-height: 1.55; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-txwarning { font-size: 12px; line-height: 1.65; color: var(--mcb-warn); }
.mcb-findrow { display: flex; align-items: center; gap: 6px; }
.mcb-findrow .mcb-input { flex: 1 1 auto; height: 32px; border-radius: 8px; background: var(--mcb-muted-fill); font-size: 12px; }
.mcb-findcount { font-family: var(--mcb-font-mono); font-size: 10px; color: var(--mcb-muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
.mcb-transcript { display: flex; flex-direction: column; gap: 5px; }
.mcb-para { display: flex; gap: 12px; margin: 0; padding: 6px 8px; border-radius: 9px; font-family: var(--mcb-font-display); font-size: 15.5px; line-height: 1.92; color: var(--mcb-ink); overflow-wrap: anywhere; }
.mcb-para[data-hit="true"] { background: color-mix(in srgb, var(--mcb-warn) 11%, transparent); }
.mcb-para-time { flex: none; width: 38px; padding-top: 6px; font-family: var(--mcb-font-mono); font-size: 10px; line-height: 1.6; letter-spacing: -.02em; color: var(--mcb-muted); font-variant-numeric: tabular-nums; }
.mcb-para-text { min-width: 0; white-space: pre-wrap; }
.mcb-inline-link { font-family: var(--mcb-font-ui); font-size: 12px; color: var(--mcb-accent); text-decoration: none; }
.mcb-callout { display: flex; flex-direction: column; gap: 8px; padding: 12px 13px; border: 1px solid var(--mcb-line-strong); border-radius: 11px; background: var(--mcb-panel); font-size: 12.5px; line-height: 1.68; color: var(--mcb-muted); }
.mcb-callout[data-tone="warn"] { border-color: color-mix(in srgb, var(--mcb-warn) 32%, var(--mcb-line)); background: var(--mcb-warn-soft); }
.mcb-callout[data-tone="error"] { border-color: color-mix(in srgb, var(--mcb-danger) 32%, var(--mcb-line)); background: var(--mcb-danger-soft); }
.mcb-callout-title { font-family: var(--mcb-font-ui); font-size: 13px; font-weight: 600; color: var(--mcb-ink); }
.mcb-callout-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.mcb-banner-strip { height: 3px; margin-top: 4px; border-radius: 2px; background: color-mix(in srgb, var(--mcb-accent) 18%, transparent); }
.mcb-banner-strip::after { border-radius: 2px; background: var(--mcb-accent); }
.mcb-comments-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.mcb-comments-meta { font-size: 11.5px; line-height: 1.55; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-more-note { padding: 0; border: none; background: transparent; color: var(--mcb-accent); cursor: pointer; font-family: var(--mcb-font-ui); font-size: 12px; text-decoration: underline; text-underline-offset: 3px; }
.mcb-comment { display: flex; gap: 10px; padding: 12px 0 13px; border-bottom: 1px solid var(--mcb-line); }
.mcb-comment:last-child { border-bottom: none; }
.mcb-comment[data-hit="true"] { padding-left: 6px; padding-right: 6px; border-radius: 8px; background: color-mix(in srgb, var(--mcb-warn) 10%, transparent); }
.mcb-rank { flex: none; width: 22px; padding-top: 1px; font-family: var(--mcb-font-mono); font-size: 10.5px; font-weight: 500; line-height: 1.8; color: var(--mcb-accent); font-variant-numeric: tabular-nums; }
.mcb-comment-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.mcb-comment-text { margin: 0; font-family: var(--mcb-font-display); font-size: 15px; line-height: 1.82; color: var(--mcb-ink); white-space: pre-wrap; overflow-wrap: anywhere; }
.mcb-comment-text[data-clamped="true"] { display: -webkit-box; -webkit-line-clamp: 4; -webkit-box-orient: vertical; overflow: hidden; }
.mcb-comment-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 2px 8px; font-size: 11px; line-height: 1.5; color: var(--mcb-muted); }
.mcb-comment-author { font-weight: 600; color: var(--mcb-body); }
.mcb-pinned { display: inline-block; padding: 0 6px; border: 1px solid var(--mcb-line); border-radius: 999px; font-size: 10px; line-height: 16px; color: var(--mcb-muted); }
.mcb-note-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.mcb-note-hint { font-size: 11.5px; line-height: 1.65; color: var(--mcb-muted); }
.mcb-savestate { display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--mcb-muted); }
.mcb-savestate[data-tone="error"] { color: var(--mcb-danger); }
.mcb-notes-area { min-height: 240px; padding: 13px 14px; font-family: var(--mcb-font-display); font-size: 15.5px; line-height: 1.86; border-radius: 11px; background: var(--mcb-panel); }
.mcb-related { display: flex; flex-direction: column; gap: 7px; padding-top: 10px; border-top: 1px solid var(--mcb-line); }
.mcb-related-title { margin: 4px 0 0; font-family: var(--mcb-font-mono); font-size: 10px; font-weight: 400; line-height: 1.6; letter-spacing: .08em; color: var(--mcb-muted); }
.mcb-related-item { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 9px 11px; border: 1px solid var(--mcb-line); border-radius: 10px; background: var(--mcb-panel); }
.mcb-related-name { min-width: 0; font-size: 12.5px; line-height: 1.5; color: var(--mcb-ink); overflow-wrap: anywhere; }
.mcb-related-side { display: flex; align-items: center; gap: 8px; flex: none; }
.mcb-related-date { font-family: var(--mcb-font-mono); font-size: 10px; color: var(--mcb-muted); }
.mcb-related-unavailable { font-size: 11px; color: var(--mcb-muted); }
.mcb-detail[data-expanded="true"] { position: absolute; inset: 0; width: auto; z-index: 60; border-left: none; box-shadow: none; background: var(--mcb-surface); }
.mcb-detail[data-expanded="true"] .mcb-detail-head { padding-left: max(26px, calc(50% - 410px)); padding-right: max(26px, calc(50% - 410px)); padding-top: 28px; }
.mcb-detail[data-expanded="true"] .mcb-detail-body { width: 100%; max-width: 820px; margin: 0 auto; padding-left: 24px; padding-right: 24px; }
.mcb-detail[data-expanded="true"] .mcb-detail-title { font-size: 34px; line-height: 1.35; }
.mcb-detail[data-expanded="true"] .mcb-detail-summary { font-size: 15.5px; }
.mcb-detail[data-expanded="true"] .mcb-para, .mcb-detail[data-expanded="true"] .mcb-comment-text { font-size: 16.5px; }

/* ---- popover menus ---- */
.mcb-menu { position: fixed; z-index: 400; min-width: 196px; max-width: 286px; padding: 6px; display: flex; flex-direction: column; gap: 2px; border: 1px solid var(--mcb-line-strong); border-radius: 13px; background: var(--mcb-surface); box-shadow: var(--mcb-shadow); animation: mcb-pop .14s var(--mcb-ease); }
.mcb-menu-item { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; min-height: 34px; padding: 6px 10px; border: none; border-radius: 8px; background: transparent; color: var(--mcb-ink); cursor: pointer; text-align: left; font-family: var(--mcb-font-ui); font-size: 13px; line-height: 1.4; }
.mcb-menu-item:hover { background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-menu-item:disabled { opacity: .42; cursor: default; }
.mcb-menu-item[data-danger="true"] { color: var(--mcb-danger); }
.mcb-menu-item[data-danger="true"]:hover { background: var(--mcb-danger-soft); color: var(--mcb-danger); }
.mcb-menu-sep { height: 1px; margin: 4px 5px; background: var(--mcb-line); }

/* ---- dialogs ---- */
.mcb-overlay { position: fixed; inset: 0; z-index: 300; display: flex; align-items: center; justify-content: center; padding: 24px; background: rgba(10, 20, 16, .38); backdrop-filter: blur(5px) saturate(.92); animation: mcb-fade .16s ease; }
.mcb-modal { width: min(560px, 100%); max-height: min(90vh, 920px); overflow: auto; display: flex; flex-direction: column; gap: 14px; padding: 26px 30px 24px; border: 1px solid var(--mcb-line-strong); border-radius: 22px; background: var(--mcb-surface); color: var(--mcb-ink); box-shadow: var(--mcb-shadow); animation: mcb-pop .2s var(--mcb-ease); outline: none; scrollbar-width: thin; }
.mcb-modal[data-size="sm"] { width: min(448px, 100%); }
.mcb-modal[data-size="lg"] { width: min(820px, 100%); }
.mcb-modal-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.mcb-modal-heading { display: flex; flex-direction: column; gap: 5px; min-width: 0; }
.mcb-modal-eyebrow { font-family: var(--mcb-font-mono); font-size: 10px; line-height: 1.5; letter-spacing: .12em; color: var(--mcb-accent); }
.mcb-modal-title { margin: 0; font-family: var(--mcb-font-display); font-size: 29px; font-weight: 600; line-height: 1.35; letter-spacing: -.2px; color: var(--mcb-ink); overflow-wrap: anywhere; text-wrap: balance; }
.mcb-modal-headtools { display: flex; align-items: center; gap: 10px; flex: none; }
.mcb-modal-headtools > .mcb-iconbtn { width: 34px; height: 34px; border: 1px solid var(--mcb-line); border-radius: 10px; background: var(--mcb-surface); color: var(--mcb-muted); }
.mcb-modal-headtools > .mcb-iconbtn:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-modal-desc { margin: 0; font-size: 13px; line-height: 1.78; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-modal-foot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px 14px; margin-top: 2px; padding-top: 16px; border-top: 1px solid var(--mcb-line); }
.mcb-modal-foothint { display: inline-flex; align-items: center; gap: 6px; flex: 1 1 200px; font-size: 11.5px; line-height: 1.6; color: var(--mcb-muted); }
.mcb-modal-foothint svg { flex: none; color: var(--mcb-accent); }
.mcb-modal-footactions { display: inline-flex; align-items: center; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-left: auto; }
.mcb-modal-foot .mcb-btn { height: 38px; padding: 0 18px; border-radius: 10px; }
.mcb-options { display: flex; flex-direction: column; gap: 5px; max-height: 300px; overflow: auto; padding: 1px; }
.mcb-option { display: flex; align-items: center; gap: 9px; width: 100%; min-height: 38px; padding: 8px 11px; border: 1px solid transparent; border-radius: 9px; background: transparent; color: var(--mcb-body); cursor: pointer; text-align: left; font-family: var(--mcb-font-ui); font-size: 13px; line-height: 1.5; }
.mcb-option:hover { border-color: var(--mcb-line); background: var(--mcb-panel); color: var(--mcb-ink); }
.mcb-option[data-selected="true"] { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); font-weight: 600; }
.mcb-option:disabled { opacity: .5; cursor: default; }
.mcb-option-name { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
.mcb-option-tag { flex: none; padding: 1px 7px; border-radius: 999px; background: var(--mcb-surface); color: var(--mcb-accent); font-family: var(--mcb-font-ui); font-size: 10px; line-height: 1.55; white-space: nowrap; }
.mcb-newcat-toggle { margin-top: 5px; align-self: flex-start; }
.mcb-newcat-row { margin-top: 6px; }
.mcb-catlist { max-height: 300px; }

/* ---- add content ---- */
.mcb-add-steps { display: inline-flex; align-items: center; gap: 2px; padding: 3px; border: 1px solid var(--mcb-line); border-radius: 9px; background: var(--mcb-muted-fill); font-family: var(--mcb-font-mono); font-size: 10px; letter-spacing: .02em; }
.mcb-add-steps span { display: inline-flex; align-items: center; height: 24px; padding: 0 8px; border-radius: 6px; color: var(--mcb-muted); white-space: nowrap; }
.mcb-add-steps span[data-state="current"] { background: var(--mcb-surface); color: var(--mcb-accent); font-weight: 500; box-shadow: 0 1px 3px rgba(0, 0, 0, .10); }
.mcb-add-steps span[data-state="done"] { color: var(--mcb-accent); opacity: .84; }
.mcb-add-desc { margin-top: -3px; }
.mcb-add-labelrow { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 4px 10px; }
.mcb-add-labelrow .mcb-field-label { font-size: 12.5px; font-weight: 600; color: var(--mcb-ink); }
.mcb-add-labelrow .mcb-hint-text { font-size: 11.5px; }
.mcb-textarea.mcb-add-text { min-height: 174px; padding: 15px 17px; border: 1px solid var(--mcb-accent-line); border-radius: 14px; background: var(--mcb-surface); font-size: 14.5px; line-height: 1.82; box-shadow: inset 0 1px 2px rgba(0, 0, 0, .015); }
.mcb-textarea.mcb-add-text:focus { border-color: var(--mcb-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--mcb-accent) 14%, transparent); }
.mcb-add-editorfoot { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 5px 10px; padding-top: 2px; }
.mcb-add-editorfoot .mcb-hint-text { font-size: 11px; }
.mcb-add-editorfoot .mcb-textbtn { height: 24px; font-size: 11.5px; }
.mcb-add-note .mcb-field-label { font-size: 12px; font-weight: 600; color: var(--mcb-body); }
.mcb-add-note .mcb-input { height: 38px; background: var(--mcb-panel); }
.mcb-candidates { display: flex; flex-direction: column; gap: 10px; }
.mcb-cand { display: flex; align-items: flex-start; gap: 12px; padding: 12px; border: 1px solid var(--mcb-line); border-radius: 12px; background: var(--mcb-panel); transition: border-color .15s var(--mcb-ease), background .15s var(--mcb-ease), box-shadow .15s var(--mcb-ease); }
.mcb-cand:has(.mcb-cand-check:checked) { border-color: var(--mcb-accent); background: var(--mcb-accent-soft); box-shadow: inset 3px 0 0 var(--mcb-accent); }
.mcb-cand[data-disabled="true"] { opacity: .86; }
.mcb-cand-main { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 5px; }
.mcb-cand-title { font-family: var(--mcb-font-ui); font-size: 14px; font-weight: 600; line-height: 1.48; color: var(--mcb-ink); overflow-wrap: anywhere; }
.mcb-cand-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 3px 8px; font-size: 11.5px; line-height: 1.55; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-cand-reason { font-size: 11.5px; line-height: 1.68; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-cand .mcb-cover { width: 64px; flex: none; border-radius: 8px; background: var(--mcb-surface); }
.mcb-cand-check { flex: none; width: 16px; height: 16px; margin-top: 4px; accent-color: var(--mcb-accent); }
.mcb-add-note { display: flex; flex-direction: column; gap: 5px; }

/* ---- task drawer ---- */
.mcb-scrim { position: fixed; inset: 0; z-index: 290; padding: 0; border: none; background: rgba(8, 18, 14, .38); backdrop-filter: blur(2px); cursor: default; }
.mcb-drawer { position: fixed; top: 0; right: 0; bottom: 0; z-index: 295; width: min(488px, 96vw); display: flex; flex-direction: column; border-left: 1px solid var(--mcb-line); background: var(--mcb-surface); box-shadow: -26px 0 70px -22px rgba(0, 0, 0, .42); animation: mcb-slide-in .2s var(--mcb-ease); }
.mcb-drawer-head { flex: none; display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 22px 24px 14px; border-bottom: 0; }
.mcb-drawer-headmain { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.mcb-drawer-title { display: flex; align-items: center; gap: 8px; margin: 0; font-family: var(--mcb-font-display); font-size: 25px; font-weight: 600; line-height: 1.35; color: var(--mcb-ink); }
.mcb-drawer-title svg { color: var(--mcb-accent); flex: none; }
.mcb-drawer-sub { margin: 0; font-family: var(--mcb-font-mono); font-size: 10.5px; line-height: 1.6; letter-spacing: .02em; color: var(--mcb-muted); }
.mcb-drawer-head > .mcb-iconbtn { width: 34px; height: 34px; border: 1px solid var(--mcb-line); border-radius: 10px; background: var(--mcb-surface); }
.mcb-drawer-head > .mcb-iconbtn:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-drawer-body { flex: 1 1 auto; overflow: auto; display: flex; flex-direction: column; gap: 12px; padding: 6px 24px 48px; }
.mcb-task { display: flex; flex-direction: column; gap: 10px; padding: 15px 16px; border: 1px solid var(--mcb-line); border-radius: 14px; background: var(--mcb-surface); box-shadow: 0 1px 0 rgba(0, 0, 0, .015); }
.mcb-task-head { display: flex; align-items: flex-start; justify-content: flex-start; flex-wrap: nowrap; gap: 11px; }
.mcb-task-head > .mcb-cover { flex: none; width: 44px; aspect-ratio: 3 / 4; margin-top: 1px; border-radius: 6px; background: var(--mcb-muted-fill); }
.mcb-task-headmain { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 4px; }
.mcb-task-titleline { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 6px 8px; min-width: 0; }
.mcb-task-title { margin: 0; font-family: var(--mcb-font-ui); font-size: 14px; font-weight: 600; line-height: 1.5; color: var(--mcb-ink); overflow-wrap: anywhere; }
.mcb-task-title .mcb-linkbtn { color: var(--mcb-ink); font-weight: 600; text-decoration: none; text-align: left; }
.mcb-task-title .mcb-linkbtn:hover { color: var(--mcb-accent); text-decoration: underline; }
.mcb-task-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 3px 8px; font-size: 11px; line-height: 1.6; color: var(--mcb-muted); }
.mcb-task-head .mcb-chip { border-color: transparent; }
.mcb-steps { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; list-style: none; margin: 0; padding: 0; }
.mcb-step { display: inline-flex; align-items: center; gap: 4px; padding: 3px 9px; border: 1px solid var(--mcb-line); border-radius: 8px; background: var(--mcb-panel); font-family: var(--mcb-font-ui); font-size: 11px; line-height: 1.55; color: var(--mcb-muted); white-space: normal; }
.mcb-step[data-tone="ok"] { border-color: color-mix(in srgb, var(--mcb-success) 26%, transparent); background: var(--mcb-success-soft); color: var(--mcb-success); }
.mcb-step[data-tone="busy"] { border-color: color-mix(in srgb, var(--mcb-info) 28%, transparent); background: var(--mcb-info-soft); color: var(--mcb-info); }
.mcb-step[data-tone="warn"] { border-color: color-mix(in srgb, var(--mcb-danger) 28%, transparent); background: var(--mcb-danger-soft); color: var(--mcb-danger); }
.mcb-failure { display: flex; flex-direction: column; gap: 7px; padding: 11px 12px; border: 1px solid color-mix(in srgb, var(--mcb-warn) 28%, transparent); border-radius: 10px; background: var(--mcb-warn-soft); font-size: 12px; line-height: 1.68; }
.mcb-failure-msg { color: var(--mcb-ink); font-weight: 600; overflow-wrap: anywhere; }
.mcb-failure-hint { color: var(--mcb-muted); font-size: 11.5px; overflow-wrap: anywhere; }
.mcb-task-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding-top: 1px; }
.mcb-task-actions .mcb-btn { height: 32px; border-radius: 9px; font-size: 12px; }
.mcb-drawer .mcb-empty { min-height: 380px; padding: 40px 12px; }
.mcb-drawer .mcb-empty-art { width: 76px; height: 76px; margin-bottom: 8px; box-shadow: 0 0 0 10px color-mix(in srgb, var(--mcb-accent-soft) 55%, transparent); }
.mcb-drawer .mcb-empty-title { font-size: 22px; }

/* ---- settings ---- */
.mcb-settings { background: var(--mcb-panel); }
.mcb-settings-head { flex: none; display: flex; align-items: center; gap: 16px; flex-wrap: nowrap; min-height: 76px; padding: 0 24px; border-bottom: 1px solid var(--mcb-line); background: var(--mcb-surface); }
.mcb-settings-headmain { display: flex; align-items: center; gap: 12px; min-width: 0; }
.mcb-settings-back { height: 34px; padding: 0 10px; border-radius: 9px; color: var(--mcb-body); font-size: 13px; gap: 6px; }
.mcb-settings-divider { flex: none; width: 1px; height: 24px; background: var(--mcb-line-strong); }
.mcb-settings-mark { width: 36px; height: 36px; }
.mcb-settings-heading { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.mcb-settings-title { margin: 0; font-family: var(--mcb-font-ui); font-size: 21px; font-weight: 650; line-height: 1.2; color: var(--mcb-ink); }
.mcb-settings-eyebrow { font-family: var(--mcb-font-mono); font-size: 8.5px; line-height: 1.2; letter-spacing: .1em; color: var(--mcb-muted); white-space: nowrap; }
.mcb-settings-headhint { margin-left: auto; flex: none; font-size: 11.5px; color: var(--mcb-muted); white-space: nowrap; }
.mcb-settings-body { flex: 1 1 auto; min-height: 0; overflow: hidden; display: flex; background: var(--mcb-panel); }
.mcb-settings-nav { flex: none; width: 240px; padding: 24px 14px 28px; display: flex; flex-direction: column; gap: 6px; overflow: auto; border-right: 1px solid var(--mcb-line); background: var(--mcb-sidebar); counter-reset: mcb-set-nav; }
.mcb-settings-navbtn { position: relative; display: flex; align-items: center; width: 100%; min-height: 48px; padding: 0 14px 0 42px; border: none; border-radius: 11px; background: transparent; color: var(--mcb-body); cursor: pointer; text-align: left; font-family: var(--mcb-font-ui); font-size: 14px; font-weight: 500; white-space: nowrap; transition: background .15s var(--mcb-ease), color .15s var(--mcb-ease); }
.mcb-settings-navbtn::before { counter-increment: mcb-set-nav; content: '0' counter(mcb-set-nav); position: absolute; left: 15px; top: 50%; transform: translateY(-50%); font-family: var(--mcb-font-mono); font-size: 10px; font-weight: 400; letter-spacing: .03em; color: var(--mcb-muted); }
.mcb-settings-navbtn:hover { background: color-mix(in srgb, var(--mcb-surface) 66%, transparent); color: var(--mcb-ink); }
.mcb-settings-navbtn[aria-current="true"] { background: var(--mcb-accent-soft); color: var(--mcb-accent); font-weight: 650; box-shadow: inset 3px 0 0 var(--mcb-accent); }
.mcb-settings-navbtn[aria-current="true"]::before { color: var(--mcb-accent); }
.mcb-settings-main { flex: 1 1 auto; min-width: 0; overflow: auto; padding: 26px 32px 68px; scrollbar-width: thin; container-type: inline-size; }
.mcb-settings-inner { max-width: 1120px; display: flex; flex-direction: column; gap: 16px; }
.mcb-healthsum { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0; padding: 8px 6px; border: 1px solid var(--mcb-line); border-radius: 15px; background: var(--mcb-surface); box-shadow: 0 1px 0 rgba(0, 0, 0, .015); font-size: 12px; }
.mcb-healthline { display: grid; grid-template-columns: 5px auto minmax(0, 1fr); align-items: baseline; gap: 2px 6px; min-width: 0; padding: 8px 16px; border-right: 1px solid var(--mcb-line); line-height: 1.65; }
.mcb-healthline:nth-child(3n) { border-right: none; }
.mcb-healthline:nth-child(n+4) { border-top: 1px solid var(--mcb-line); }
.mcb-healthline::before { content: ''; align-self: center; width: 5px; height: 5px; border-radius: 50%; background: var(--mcb-accent); }
.mcb-healthline-key { color: var(--mcb-muted); font-size: 11.5px; white-space: nowrap; }
.mcb-healthline-val { color: var(--mcb-ink); font-size: 11.5px; font-weight: 550; overflow-wrap: anywhere; min-width: 0; }
.mcb-settings-hero { display: flex; flex-direction: column; gap: 6px; padding: 2px 2px 0; }
.mcb-settings-hero-eyebrow { font-family: var(--mcb-font-mono); font-size: 10px; line-height: 1.55; letter-spacing: .11em; color: var(--mcb-accent); }
.mcb-settings-hero-title { margin: 0; font-family: var(--mcb-font-display); font-size: 32px; font-weight: 600; line-height: 1.25; letter-spacing: -.4px; color: var(--mcb-ink); }
.mcb-settings-hero-desc { margin: 0; max-width: 720px; font-size: 13px; line-height: 1.75; color: var(--mcb-muted); }
.mcb-card-block { display: flex; flex-direction: column; gap: 13px; padding: 18px 20px; border: 1px solid var(--mcb-line); border-radius: 16px; background: var(--mcb-surface); box-shadow: 0 1px 0 rgba(0, 0, 0, .015); }
.mcb-block-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px 10px; }
.mcb-block-head > h3, .mcb-card-block > h3 { margin: 0; font-family: var(--mcb-font-ui); font-size: 16px; font-weight: 650; line-height: 1.4; letter-spacing: -.1px; color: var(--mcb-ink); }
.mcb-card-block > .mcb-hint-text, .mcb-card-block > p.mcb-hint-text { line-height: 1.75; }
.mcb-provider { display: flex; flex-direction: column; gap: 10px; padding: 13px 14px; border: 1px solid var(--mcb-line); border-radius: 12px; background: var(--mcb-panel); }
.mcb-provider-head { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.mcb-provider-prio { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; color: var(--mcb-muted); white-space: nowrap; }
.mcb-prio-badge { display: inline-flex; align-items: center; padding: 2px 8px; border: 0; border-radius: 6px; background: var(--mcb-accent-soft); color: var(--mcb-accent); font-family: var(--mcb-font-ui); font-size: 10.5px; font-weight: 500; line-height: 1.55; }
.mcb-provider-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 12px; }
.mcb-provider .mcb-field-label { display: block; margin-bottom: 4px; font-size: 11px; font-weight: 500; color: var(--mcb-muted); }
.mcb-provider-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.mcb-provider-actions .mcb-btn, .mcb-card-block .mcb-btn { border-radius: 9px; }
.mcb-kv { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 2px 0; font-size: 12px; line-height: 1.6; color: var(--mcb-muted); }
.mcb-cap-list { display: flex; flex-direction: column; gap: 7px; margin: 0; padding: 0; list-style: none; }
.mcb-cap { display: flex; align-items: baseline; flex-wrap: wrap; gap: 8px; padding: 1px 0; font-size: 12.5px; line-height: 1.65; }
.mcb-cap-label { min-width: 110px; font-weight: 550; color: var(--mcb-body); }
.mcb-cap .mcb-hint-text { flex: 1 1 200px; font-size: 11.5px; }
.mcb-healthitems { display: flex; flex-direction: column; gap: 0; margin: 0; padding: 0; list-style: none; }
.mcb-healthitem { display: flex; align-items: flex-start; flex-wrap: wrap; gap: 9px; padding: 11px 0; border-bottom: 1px solid var(--mcb-line); }
.mcb-healthitem:last-child { border-bottom: none; }
.mcb-healthitem-main { flex: 1 1 220px; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
.mcb-healthitem-label { font-size: 12.5px; font-weight: 600; color: var(--mcb-ink); }
.mcb-healthitem-msg { font-size: 11.5px; line-height: 1.65; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-bullets { display: flex; flex-direction: column; gap: 6px; margin: 0; padding-left: 18px; font-size: 12.5px; line-height: 1.75; color: var(--mcb-muted); }
.mcb-bullets strong { color: var(--mcb-body); font-weight: 600; }

/* ---- composer dock card ---- */
.mcb-dock { width: 100%; font-family: var(--mcb-font-ui); }
.mcb-dockcard { display: flex; align-items: center; flex-wrap: wrap; gap: 10px; padding: 10px 12px; border: 1px solid var(--mcb-line); border-radius: 13px; background: var(--mcb-surface); color: var(--mcb-ink); font-size: 12px; line-height: 1.55; box-shadow: var(--mcb-card-shadow); }
.mcb-dockmain { display: flex; flex-direction: column; gap: 2px; flex: 1 1 180px; min-width: 0; }
.mcb-docktitle { font-size: 12.5px; font-weight: 600; color: var(--mcb-ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.mcb-docksub { font-size: 11px; line-height: 1.55; color: var(--mcb-muted); overflow-wrap: anywhere; }
.mcb-dockactions { display: flex; align-items: center; flex-wrap: wrap; flex: none; gap: 6px; }
.mcb-dockactions .mcb-btn { height: 30px; padding: 0 10px; border-radius: 8px; font-size: 12px; }
.mcb-dockactions .mcb-btn-primary { border-color: transparent; color: var(--dsw-alias-bg-base); }

/* =========================================================================
 * v1.1 — exact pen palette and geometry
 *
 * The first UI pass mapped every colour onto DSH's neutral shell tokens.
 * The pen file is the visual authority, so the collection page now uses the
 * pen's own light palette. Dark mode keeps the same semantic roles with a
 * contrast-checked adaptation; the surrounding DSH shell remains untouched.
 * ========================================================================= */
.mcb-page, .mcb-settings, .mcb-dock {
  --mcb-bg: #FAFAF7;
  --mcb-surface: #FFFFFF;
  --mcb-surface-2: #F5F6F1;
  --mcb-panel: #FAFAF7;
  --mcb-sidebar: #EDF0E9;
  --mcb-muted-fill: #F5F6F1;
  --mcb-line: #E3E7DE;
  --mcb-line-strong: #D2D9CE;
  --mcb-ink: #1E251F;
  --mcb-body: #3F4A42;
  --mcb-muted: #6D786F;
  --mcb-faint: #99A299;
  --mcb-accent: #1C5B4F;
  --mcb-accent-strong: #15473E;
  --mcb-accent-soft: #E3EFEA;
  --mcb-accent-line: #B5D0C7;
  --mcb-on-accent: #F7FCF9;
  --mcb-selected-fill: #F3F8F4;
  --mcb-success: #2F7359;
  --mcb-success-soft: #E7F1EC;
  --mcb-warn: #9A651C;
  --mcb-warn-soft: #FBF0DD;
  --mcb-danger: #AE4438;
  --mcb-danger-soft: #FAE9E5;
  --mcb-on-danger: #FFFFFF;
  --mcb-info: #3E6C8E;
  --mcb-info-soft: #E8F0F6;
  --mcb-shadow: 0 24px 64px -28px rgba(15, 27, 22, .42), 0 6px 20px rgba(15, 27, 22, .08);
  --mcb-card-shadow: 0 12px 28px -22px rgba(15, 27, 22, .26);
}
body[data-ds-dark-theme] .mcb-page, body[data-ds-dark-theme] .mcb-settings, body[data-ds-dark-theme] .mcb-dock {
  --mcb-bg: #161B17;
  --mcb-surface: #202621;
  --mcb-surface-2: #2A332C;
  --mcb-panel: #181D19;
  --mcb-sidebar: #141914;
  --mcb-muted-fill: #252D27;
  --mcb-line: #2E3831;
  --mcb-line-strong: #3D4A41;
  --mcb-ink: #E9EFEA;
  --mcb-body: #C5D0C8;
  --mcb-muted: #94A298;
  --mcb-faint: #6C7A70;
  --mcb-accent: #6DB79F;
  --mcb-accent-strong: #A5D8C6;
  --mcb-accent-soft: #1F3A31;
  --mcb-accent-line: #3B6556;
  --mcb-on-accent: #0C1A14;
  --mcb-selected-fill: #1C3028;
  --mcb-success: #73BE9B;
  --mcb-success-soft: #1B342A;
  --mcb-warn: #DDA95B;
  --mcb-warn-soft: #382D1C;
  --mcb-danger: #E28B7F;
  --mcb-danger-soft: #3A211F;
  --mcb-on-danger: #1C0D0A;
  --mcb-info: #8DB8D7;
  --mcb-info-soft: #1D2D3B;
}
.mcb-page, .mcb-settings { background: var(--mcb-panel); }
.mcb-btn { height: 36px; padding: 0 14px; border-radius: 10px; background: var(--mcb-surface); color: var(--mcb-ink); box-shadow: none; }
.mcb-btn:hover { border-color: var(--mcb-accent-line); background: var(--mcb-surface-2); color: var(--mcb-ink); }
.mcb-btn-primary { background: var(--mcb-accent); border-color: transparent; color: var(--mcb-on-accent); box-shadow: none; }
.mcb-btn-primary:hover { border-color: transparent; background: var(--mcb-accent); color: var(--mcb-on-accent); filter: brightness(1.05); box-shadow: none; }
.mcb-btn-danger { background: var(--mcb-danger); border-color: transparent; color: var(--mcb-on-danger); box-shadow: none; }
.mcb-btn-danger:hover { background: var(--mcb-danger); color: var(--mcb-on-danger); filter: brightness(1.04); }
.mcb-btn-ghost { border-color: transparent; background: transparent; color: var(--mcb-body); }
.mcb-btn-ghost:hover { border-color: transparent; background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-btn-sm { height: 32px; padding: 0 11px; border-radius: 8px; font-size: 12.5px; }
.mcb-countpill { font-family: var(--mcb-font-ui); font-size: 11px; font-weight: 600; color: var(--mcb-accent); background: var(--mcb-accent-soft); }
.mcb-brandmark, .mcb-settings-mark { width: 36px; height: 36px; border-radius: 10px; background: var(--mcb-accent-strong); color: var(--mcb-on-accent); box-shadow: none; }

/* Header: 80px, 260px brand bay with a short divider, no spare helper row. */
.mcb-topbar { height: 80px; gap: 20px; padding: 0 24px 0 0; border-bottom: 1px solid var(--mcb-line); background: var(--mcb-surface); }
.mcb-brand { position: relative; display: flex; align-items: center; gap: 10px; flex: none; width: 260px; height: 100%; padding: 0 0 0 24px; border-right: 0; }
.mcb-brand::after { content: ""; position: absolute; top: 25px; right: 39px; width: 1px; height: 30px; background: var(--mcb-line); }
.mcb-brandtext { gap: 1px; }
.mcb-title { font-family: var(--mcb-font-ui); font-size: 20px; font-weight: 600; line-height: 1.25; letter-spacing: 0; }
.mcb-brand-eyebrow { font-family: var(--mcb-font-mono); font-size: 9.5px; line-height: 1.2; letter-spacing: 1.1px; color: var(--mcb-muted); }
.mcb-nav-toggle { display: inline-flex; flex: none; width: 30px; height: 30px; padding: 0; }
.mcb-nav-toggle span { display: none; }
.mcb-searchwrap { gap: 0; }
.mcb-search-scope { display: none; }
.mcb-search { height: 40px; padding: 0 58px 0 40px; border-color: var(--mcb-line-strong); border-radius: 11px; background: var(--mcb-muted-fill); font-size: 13.5px; }
.mcb-search::placeholder { color: var(--mcb-muted); opacity: 1; }
.mcb-search-icon { left: 13px; color: var(--mcb-accent); }
.mcb-search-kbd { right: 8px; width: 46px; height: 24px; padding: 0; border-color: var(--mcb-line); border-radius: 6px; background: var(--mcb-surface); color: var(--mcb-muted); font-size: 10px; }
.mcb-search-clear { right: 5px; }
.mcb-topactions { gap: 8px; }
.mcb-topactions .mcb-btn { height: 38px; padding: 0 12px; border-color: var(--mcb-line-strong); border-radius: 10px; background: var(--mcb-surface); color: var(--mcb-ink); font-size: 13.5px; box-shadow: none; }
.mcb-topactions .mcb-topbtn { border-color: var(--mcb-line-strong); background: var(--mcb-surface); color: var(--mcb-ink); }
.mcb-topactions .mcb-topbtn:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-topactions .mcb-topbtn > svg { color: var(--mcb-body); }
.mcb-topactions .mcb-settingbtn { padding: 0 10px; border-color: transparent; background: transparent; box-shadow: none; }
.mcb-topactions .mcb-settingbtn:hover { border-color: transparent; background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-topactions .mcb-btn-primary { padding: 0 16px; border-color: transparent; background: var(--mcb-accent); color: var(--mcb-on-accent); font-weight: 600; }
.mcb-topactions .mcb-btn-primary:hover { background: var(--mcb-accent); color: var(--mcb-on-accent); }

/* Catalog / content split from the pen's 260 + flexible columns. */
.mcb-tree { display: flex; flex-direction: column; width: 260px; padding: 24px 12px 20px; border-right: 1px solid var(--mcb-line); background: var(--mcb-sidebar); }
.mcb-tree-section { margin: 0 10px 6px; font-family: var(--mcb-font-mono); font-size: 10.5px; line-height: 1.35; letter-spacing: 1.1px; color: var(--mcb-muted); }
.mcb-tree > .mcb-tree-row.mcb-navrow:first-of-type { margin-bottom: 2px; }
.mcb-tree-heading { margin-top: 15px; margin-bottom: 5px; padding-right: 0; }
.mcb-tree-heading .mcb-tree-section { margin: 0 10px; }
.mcb-tree-add { width: 26px; height: 26px; border: 1px solid var(--mcb-line-strong); border-radius: 8px; background: var(--mcb-surface); color: var(--mcb-muted); }
.mcb-tree-row { min-height: 36px; padding: 0 10px; border-radius: 10px; font-size: 13.5px; }
.mcb-tree-row.mcb-navrow { min-height: 36px; padding-left: 14px; }
.mcb-tree-row[data-selected="true"] { min-height: 40px; background: var(--mcb-accent-soft); color: var(--mcb-accent-strong); box-shadow: none; font-weight: 600; }
.mcb-tree-row[data-selected="true"]::before { content: ""; position: absolute; left: 0; top: 50%; width: 3px; height: 20px; border-radius: 2px; background: var(--mcb-accent); transform: translateY(-50%); }
.mcb-tree-row[data-selected="true"] > svg { color: var(--mcb-accent); }
.mcb-tree-row:hover { background: color-mix(in srgb, var(--mcb-surface) 72%, transparent); }
.mcb-tree-count, .mcb-tree-info { font-size: 10.5px; }
.mcb-tree-dot { flex: none; width: 6px; height: 6px; margin: 0 6px 0 4px; border-radius: 50%; background: var(--mcb-warn); }
.mcb-tree-navbadge { display: inline-flex; align-items: center; justify-content: center; flex: none; min-width: 25px; height: 20px; padding: 0 6px; border-radius: 6px; background: var(--mcb-warn-soft); color: var(--mcb-warn); font-family: var(--mcb-font-ui); font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; }
.mcb-tree-footer { display: flex; align-items: flex-start; gap: 8px; flex: none; margin-top: auto; padding: 16px 10px 0; border-top: 1px solid var(--mcb-line); color: var(--mcb-muted); }
.mcb-tree-footer svg { flex: none; margin-top: 2px; color: var(--mcb-success); }
.mcb-tree-footer-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.mcb-tree-footer-title { font-size: 12px; line-height: 1.4; color: var(--mcb-muted); }
.mcb-tree-footer-sub { font-size: 10.5px; line-height: 1.4; color: var(--mcb-faint); }
.mcb-tree-collapse { flex: none; width: 26px; height: 26px; margin-left: auto; color: var(--mcb-faint); }
.mcb-tree-collapse:hover { color: var(--mcb-accent); }
.mcb-content { padding: 27px 36px 72px; background: var(--mcb-panel); }
.mcb-content-head { align-items: flex-end; margin-bottom: 18px; }
.mcb-content-head > .mcb-headactions { display: none; }
.mcb-crumb { gap: 2px; }
.mcb-crumb-eyebrow { font-size: 10.5px; line-height: 1.5; letter-spacing: 1.1px; color: var(--mcb-accent); }
.mcb-crumb-name { font-family: var(--mcb-font-display); font-size: 34px; font-weight: 600; line-height: 1.35; letter-spacing: 0; }
.mcb-crumb-count { font-size: 12.5px; line-height: 1.5; }
.mcb-toolbar { gap: 8px; margin-bottom: 22px; }
.mcb-toolbar .mcb-btn-sm { height: 36px; padding: 0 12px; border-radius: 9px; font-size: 13px; font-weight: 500; }
.mcb-sortlabel { gap: 7px; font-size: 11.5px; }
.mcb-sortlabel .mcb-select { height: 36px; padding: 0 10px; border-radius: 9px; font-size: 12.5px; }
.mcb-seg { min-height: 36px; padding: 3px; border-radius: 10px; background: var(--mcb-surface-2); }
.mcb-seg > button { min-height: 28px; padding: 0 10px; border-radius: 7px; font-size: 12px; }
.mcb-seg > button[data-on="true"] { background: var(--mcb-surface); box-shadow: 0 2px 4px rgba(0, 0, 0, .07); }
.mcb-toolbar .mcb-seg { height: 36px; }

/* List cards: 64x86 cover, 16px title, soft 12px category pill and a short accent line. */
.mcb-cards { gap: 12px; }
.mcb-card { position: relative; min-height: 116px; align-items: flex-start; gap: 16px; padding: 14px; overflow: hidden; border: 1px solid var(--mcb-line); border-radius: 14px; background: var(--mcb-surface); }
.mcb-card:hover { border-color: var(--mcb-accent-line); box-shadow: var(--mcb-card-shadow); }
.mcb-card[data-selected="true"] { border-color: var(--mcb-accent); border-width: 1.5px; background: var(--mcb-selected-fill); box-shadow: none; }
.mcb-card[data-selected="true"]::before { content: ""; position: absolute; left: 0; top: 30px; width: 3px; height: 56px; border-radius: 2px; background: var(--mcb-accent); }
.mcb-card > .mcb-cover { width: 64px; aspect-ratio: 64 / 86; margin-top: 1px; border-radius: 8px; }
.mcb-cardmain { gap: 5px; }
.mcb-cardtitle-row { align-items: flex-start; }
.mcb-cardtitle { font-size: 16px; font-weight: 600; line-height: 1.35; letter-spacing: 0; }
.mcb-cardaside { margin: -7px -7px 0 0; }
.mcb-cardmeta { gap: 1px 6px; font-size: 12.5px; line-height: 1.5; }
.mcb-cardbottom { gap: 7px 10px; margin-top: 3px; }
.mcb-cardterms { gap: 2px 6px; }
.mcb-catbtn { height: 24px; padding: 0 10px; border: 0; border-radius: 12px; background: var(--mcb-muted-fill); color: var(--mcb-body); font-size: 11.5px; font-weight: 500; }
.mcb-catbtn:hover { border: 0; background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-catbtn[data-uncategorized="true"] { background: var(--mcb-warn-soft); color: var(--mcb-warn); }
.mcb-tagrow { gap: 0 2px; }
.mcb-card .mcb-tagprefix, .mcb-wallcard .mcb-tagprefix { display: none; }
.mcb-tagchip, .mcb-tagmore { height: 24px; padding: 0 3px; font-size: 12px; }
.mcb-card .mcb-tagchip + .mcb-tagchip::before, .mcb-wallcard .mcb-tagchip + .mcb-tagchip::before { content: "·"; margin-right: 4px; color: var(--mcb-faint); }
.mcb-cardstatus { gap: 4px 8px; }
.mcb-cardstatus .mcb-chip { font-size: 11.5px; font-weight: 500; }
.mcb-cardstatus .mcb-chip::before { width: 6px; height: 6px; }
.mcb-cover-duration { right: auto; bottom: 5px; left: 50%; min-width: 33px; padding: 0 5px; border-radius: 5px; background: rgba(27, 41, 35, .9); color: #FFFFFF; font-size: 9.5px; line-height: 18px; text-align: center; transform: translateX(-50%); }
.mcb-card .mcb-suggest { flex: 1 1 100%; width: 100%; margin-top: 4px; padding: 6px 0 0; border-top: 1px solid var(--mcb-line); border-radius: 0; background: transparent; color: var(--mcb-accent-strong); font-size: 12px; }
.mcb-card .mcb-suggest[data-tone="ready"] { width: 100%; max-width: none; background: transparent; }
.mcb-card .mcb-suggest[data-tone="ready"] .mcb-suggest-text { color: var(--mcb-accent-strong); font-weight: 500; }
.mcb-card .mcb-suggest .mcb-textbtn { height: 26px; padding: 0 8px; border-radius: 7px; font-size: 11.5px; }
.mcb-card .mcb-suggest .mcb-textbtn:first-of-type { background: var(--mcb-accent); color: var(--mcb-on-accent); font-weight: 500; }
.mcb-wallcard { gap: 6px; padding: 10px; border-radius: 14px; }
.mcb-wallcard > .mcb-cover { aspect-ratio: 165 / 210; border-radius: 10px; }
.mcb-wallcard .mcb-tagrow { display: none; }
.mcb-wallcard .mcb-cardbottom { flex-direction: row; align-items: center; justify-content: space-between; gap: 6px; padding: 0; }
.mcb-wallcard .mcb-cardterms { flex: 1 1 auto; flex-wrap: nowrap; min-width: 0; }
.mcb-wallcard .mcb-cardstatus { flex: 0 0 auto; justify-content: flex-end; margin-left: auto; gap: 4px 6px; }
.mcb-wallcard .mcb-cardstatus .mcb-chip { font-size: 11px; }
.mcb-wallstar { top: 20px; right: auto; left: 20px; }
.mcb-wallstar .mcb-iconbtn { width: 26px; height: 26px; }
.mcb-wallcard[data-selected="true"] { border-color: var(--mcb-accent); background: var(--mcb-selected-fill); box-shadow: none; }
.mcb-wallcard > .mcb-cover .mcb-cover-duration { right: auto; bottom: 6px; left: 50%; font-size: 9.5px; }

/* Reading panel: the inspected 486px surface and its own scroll body. */
.mcb-detail { width: 486px; border-left: 1px solid var(--mcb-line-strong); background: var(--mcb-surface); color: var(--mcb-ink); }
.mcb-detail-head { gap: 8px; padding: 20px 28px 16px; border-bottom: 0; background: var(--mcb-surface); }
.mcb-detail-toprow { min-height: 32px; }
.mcb-detail-toprow-left { min-width: 0; }
.mcb-detail-eyebrow { font-family: var(--mcb-font-mono); font-size: 10.5px; line-height: 1.5; letter-spacing: 1.1px; color: var(--mcb-accent); white-space: nowrap; }
.mcb-detail-toprow-right { gap: 6px; }
.mcb-detail-toprow .mcb-iconbtn { width: 32px; height: 32px; border: 1px solid var(--mcb-line); border-radius: 9px; background: var(--mcb-surface-2); color: var(--mcb-body); }
.mcb-detail-toprow .mcb-iconbtn:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-detail-title { margin: 4px 0 0; font-family: var(--mcb-font-display); font-size: 27px; font-weight: 600; line-height: 1.38; letter-spacing: -.2px; }
.mcb-detail-summary { font-size: 14.5px; line-height: 1.72; color: var(--mcb-body); }
.mcb-presentation-row { margin-top: 0; font-size: 11px; }
.mcb-ai-chip { display: inline-flex; align-items: center; flex: none; height: 22px; padding: 0 8px; border-radius: 11px; background: var(--mcb-accent-soft); color: var(--mcb-accent); font-family: var(--mcb-font-ui); font-size: 10.5px; font-weight: 600; line-height: 1; }
.mcb-presentation-note { padding: 0; border-radius: 0; background: transparent; color: var(--mcb-muted); font-size: 11px; }
.mcb-detail-meta { gap: 3px 9px; padding-top: 0; font-size: 11.5px; }
.mcb-detail-tags { margin-top: 1px; }
.mcb-detail-actions { gap: 8px; margin-top: 1px; }
.mcb-detail-actions > .mcb-btn { height: 38px; padding: 0 13px; border-radius: 10px; font-size: 13.5px; }
.mcb-detail-actions > .mcb-btn:first-child { border-color: transparent; background: var(--mcb-accent-soft); color: var(--mcb-accent); font-weight: 600; box-shadow: none; }
.mcb-detail-actions > .mcb-btn:first-child:hover { border-color: transparent; background: color-mix(in srgb, var(--mcb-accent) 16%, var(--mcb-surface)); color: var(--mcb-accent); }
.mcb-detail-actions > .mcb-btn-ghost { width: 38px; height: 38px; padding: 0; border: 1px solid var(--mcb-line-strong); border-radius: 10px; background: var(--mcb-surface); color: var(--mcb-body); }
.mcb-detail-actions > .mcb-btn-ghost:hover { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-detail-actions .mcb-iconbtn { width: 38px; height: 38px; border: 1px solid var(--mcb-line-strong); border-radius: 10px; background: var(--mcb-surface); color: var(--mcb-body); }
.mcb-detail-actions .mcb-iconbtn[data-on="true"] { border-color: var(--mcb-accent-line); background: var(--mcb-accent-soft); color: var(--mcb-accent); }
.mcb-detail-actions > .mcb-iconbtn:last-child { border-color: var(--mcb-line-strong); background: var(--mcb-surface); color: var(--mcb-body); }
.mcb-detail-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; padding: 16px 28px 80px; gap: 12px; }
.mcb-detail .mcb-suggest { border-color: var(--mcb-accent-line); border-radius: 11px; background: var(--mcb-accent-soft); }
.mcb-detail .mcb-suggest .mcb-textbtn:first-of-type { background: var(--mcb-accent); color: var(--mcb-on-accent); }
.mcb-detail .mcb-suggest .mcb-textbtn:first-of-type:hover { background: var(--mcb-accent); color: var(--mcb-on-accent); }
.mcb-tabs { gap: 28px; margin-top: 2px; }
.mcb-tab { height: 42px; padding: 0; border-bottom-width: 3px; font-size: 14px; }
.mcb-tab[aria-selected="true"] { border-bottom-color: var(--mcb-accent); }
.mcb-tab-count { min-width: 24px; height: 20px; border-radius: 7px; background: var(--mcb-muted-fill); color: var(--mcb-muted); font-family: var(--mcb-font-ui); font-size: 10.5px; font-weight: 500; }
.mcb-tabpanel { flex: none; gap: 13px; padding-top: 14px; }
.mcb-txsource { font-size: 11.5px; }
.mcb-transcript { gap: 12px; }
.mcb-para { gap: 10px; margin: 0; padding: 0; border-radius: 6px; font-family: var(--mcb-font-ui); font-size: 15px; line-height: 1.72; color: var(--mcb-body); }
.mcb-para-time { width: 36px; padding-top: 4px; font-family: var(--mcb-font-mono); font-size: 10.5px; line-height: 1.7; }
.mcb-origin { border-radius: 11px; background: var(--mcb-surface-2); }
.mcb-origin-toggle { padding: 10px 12px; font-size: 11.5px; }
.mcb-origin-text { font-size: 13px; line-height: 1.72; }
.mcb-comment-text { font-family: var(--mcb-font-ui); font-size: 14.5px; line-height: 1.72; color: var(--mcb-body); }
.mcb-related { flex: none; padding-top: 12px; }
.mcb-related-title { font-family: var(--mcb-font-ui); font-size: 12.5px; font-weight: 600; letter-spacing: 0; color: var(--mcb-body); }
.mcb-detail[data-expanded="true"] .mcb-detail-head { padding-top: 24px; }
.mcb-detail[data-expanded="true"] .mcb-detail-body { max-width: 860px; padding-left: 28px; padding-right: 28px; }
.mcb-detail[data-expanded="true"] .mcb-detail-title { font-size: 36px; line-height: 1.35; }
.mcb-detail[data-expanded="true"] .mcb-para { font-size: 16px; }

/* Dialogs: the add flow is the pen's 920px sheet. */
.mcb-modal { gap: 14px; border-radius: 22px; background: var(--mcb-surface); color: var(--mcb-ink); }
.mcb-modal[data-size="lg"] { width: min(920px, 100%); }
.mcb-modal-title { font-family: var(--mcb-font-display); font-size: 30px; line-height: 1.35; }
.mcb-modal-desc { font-size: 13.5px; line-height: 1.7; }
.mcb-modal-foot { padding-top: 16px; border-top: 1px solid var(--mcb-line); }
.mcb-modal-foot .mcb-btn { height: 40px; padding: 0 18px; border-radius: 10px; }
.mcb-settings-navbtn { flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; min-height: 56px; padding: 8px 14px 8px 42px; font-size: 14px; }
.mcb-settings-navlabel { font-weight: 550; line-height: 1.4; }
.mcb-settings-navsub { font-size: 10.5px; font-weight: 400; line-height: 1.4; color: var(--mcb-muted); }
.mcb-settings-navbtn[aria-current="true"] .mcb-settings-navsub { color: var(--mcb-accent); opacity: .78; }

/* ---- responsive: reading overlay, drawer tree, narrow dialogs ---- */
@media (min-width: 1780px) {
  .mcb-settings-inner { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .mcb-settings-inner > .mcb-settings-hero, .mcb-settings-inner > .mcb-healthsum { grid-column: 1 / -1; }
}
@media (max-width: 1779px) {
  .mcb-tree { width: 240px; padding-left: 10px; padding-right: 10px; }
  .mcb-brand { width: 240px; padding-left: 18px; padding-right: 12px; }
  .mcb-detail { position: absolute; top: 0; right: 0; bottom: 0; z-index: 40; width: min(486px, 94%); border-left: 1px solid var(--mcb-line-strong); box-shadow: -20px 0 56px -20px rgba(0, 0, 0, .34); }
  .mcb-detail-scrim { display: block; position: absolute; inset: 0; z-index: 35; border: none; padding: 0; background: rgba(8, 18, 14, .26); backdrop-filter: blur(1px); cursor: default; }
  .mcb-detail-scrim[data-expanded="true"] { display: none; }
  .mcb-detail-back { display: inline-flex; }
  .mcb-detail[data-expanded="true"] { position: absolute; inset: 0; z-index: 60; width: auto; border-left: none; box-shadow: none; }
  .mcb-content { padding: 24px 26px 64px; }
}
@media (max-width: 920px) {
  .mcb-topbar { flex-wrap: wrap; gap: 8px 12px; height: auto; min-height: 64px; padding: 10px 14px; }
  .mcb-brand { width: auto; height: auto; flex: 0 1 auto; gap: 8px; padding: 0; border-right: none; }
  .mcb-brand .mcb-tree-toggle { display: inline-flex; width: 32px; height: 32px; border: 1px solid var(--mcb-line); border-radius: 9px; background: var(--mcb-surface); color: var(--mcb-body); }
  .mcb-brand .mcb-nav-toggle { display: none; }
  .mcb-brand-eyebrow { display: none; }
  .mcb-brandmark { width: 32px; height: 32px; border-radius: 9px; }
  .mcb-title { font-size: 18px; }
  .mcb-searchwrap { order: 10; flex: 1 1 100%; min-width: 0; max-width: none; }
  .mcb-topactions { flex: 1 1 auto; gap: 6px; }
  .mcb-topactions .mcb-topbtn { height: 34px; padding: 0 10px; font-size: 12.5px; }
  .mcb-main[data-nav-collapsed="true"] .mcb-tree { display: block; }
  .mcb-tree { position: absolute; left: 0; top: 0; bottom: 0; z-index: 45; display: block; width: 272px; max-width: 84vw; padding: 18px 12px 32px; background: var(--mcb-surface); border-right: 1px solid var(--mcb-line-strong); box-shadow: 16px 0 48px -16px rgba(0, 0, 0, .34); transform: translateX(-104%); transition: transform .2s var(--mcb-ease); }
  .mcb-tree[data-open="true"] { transform: none; }
  .mcb-tree-scrim { display: block; position: absolute; inset: 0; z-index: 44; padding: 0; border: none; background: rgba(8, 18, 14, .28); backdrop-filter: blur(2px); cursor: default; }
  .mcb-content { padding: 20px 18px 60px; }
  .mcb-crumb-name { font-size: 28px; }
  .mcb-wall { grid-template-columns: repeat(auto-fill, minmax(160px, 1fr)); gap: 11px; }
  .mcb-settings-body { flex-direction: column; overflow: auto; }
  .mcb-settings-nav { flex-direction: row; width: auto; gap: 4px; padding: 8px 10px; overflow-x: auto; border-right: none; border-bottom: 1px solid var(--mcb-line); counter-reset: none; }
  .mcb-settings-navbtn { width: auto; min-height: 36px; padding: 0 12px; font-size: 12.5px; }
  .mcb-settings-navbtn::before { display: none; }
  .mcb-settings-main { overflow: visible; padding: 18px 16px 58px; }
  .mcb-settings-head { min-height: 64px; gap: 10px; padding: 0 14px; }
  .mcb-settings-headhint { display: none; }
  .mcb-settings-divider, .mcb-settings-eyebrow { display: none; }
  .mcb-settings-title { font-size: 18px; }
  .mcb-settings-mark { width: 32px; height: 32px; border-radius: 9px; }
  .mcb-settings-back { padding: 0 6px; font-size: 12.5px; }
  .mcb-overlay { padding: 12px; }
  .mcb-modal { max-height: 92vh; gap: 12px; padding: 20px 18px 18px; border-radius: 18px; }
  .mcb-modal-title { font-size: 24px; }
  .mcb-modal-headtools { gap: 6px; }
  .mcb-add-steps { display: none; }
  .mcb-modal-foot { padding-top: 12px; }
  .mcb-drawer { width: min(100%, 468px); }
  .mcb-drawer-head { padding: 16px 16px 10px; }
  .mcb-drawer-body { padding: 6px 16px 36px; }
  .mcb-empty { min-height: 360px; padding: 46px 16px 50px; }
  .mcb-detail { width: 100%; max-width: 496px; }
  .mcb-detail-head { padding: 18px 20px 16px; }
  .mcb-detail-body { padding: 14px 20px 54px; }
  .mcb-detail[data-expanded="true"] .mcb-detail-head { padding: 22px 20px 16px; }
}
@media (max-width: 640px) {
  .mcb-topactions { flex: 1 1 100%; justify-content: flex-start; }
  .mcb-settingbtn { margin-left: auto; }
  .mcb-title { font-size: 17px; }
  .mcb-content { padding: 16px 13px 56px; }
  .mcb-content-head { align-items: flex-start; }
  .mcb-crumb-name { font-size: 25px; }
  .mcb-search-kbd { display: none; }
  .mcb-toolbar { gap: 6px; }
  .mcb-toolbar-spacer { flex-basis: 100%; height: 0; }
  .mcb-card { gap: 10px; padding: 11px; }
  .mcb-card > .mcb-cover { width: 56px; }
  .mcb-cardtitle { font-size: 14.5px; }
  .mcb-cardaside .mcb-noteflag { display: none; }
  .mcb-cardstatus { margin-left: 0; justify-content: flex-start; }
  .mcb-wall { grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 10px; }
  .mcb-tagcenter-grid { grid-template-columns: minmax(0, 1fr); gap: 12px; }
  .mcb-tagstats, .mcb-tagvocab { padding: 14px; border-radius: 14px; }
  .mcb-filterpanel { padding: 13px; border-radius: 12px; }
  .mcb-healthsum { grid-template-columns: 1fr; gap: 8px; padding: 10px 14px; }
  .mcb-healthline { padding: 0; border-right: none; border-top: none !important; }
  .mcb-settings-hero-title { font-size: 27px; }
  .mcb-card-block { padding: 15px 14px; border-radius: 14px; }
  .mcb-provider-grid { grid-template-columns: 1fr; }
  .mcb-modal-footactions { width: 100%; }
  .mcb-modal-footactions .mcb-btn { flex: 1 1 auto; }
  .mcb-modal-foothint { flex-basis: 100%; }
  .mcb-detail { max-width: none; left: 0; }
  .mcb-detail-head { padding: 16px 15px 14px; }
  .mcb-detail-body { padding: 13px 15px 50px; }
  .mcb-detail-title { font-size: 25px; }
  .mcb-detail[data-expanded="true"] .mcb-detail-head { padding: 18px 15px 14px; }
  .mcb-detail[data-expanded="true"] .mcb-detail-body { padding: 14px 15px 50px; }
  .mcb-detail[data-expanded="true"] .mcb-detail-title { font-size: 28px; }
  .mcb-para { gap: 8px; padding-left: 2px; padding-right: 2px; font-size: 15px; }
  .mcb-empty-title { font-size: 22px; }
  .mcb-tagcenter-actions .mcb-select { max-width: 180px; }
}
@media (min-width: 1480px) and (max-width: 1779px) {
  .mcb-settings-inner { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
  .mcb-settings-inner > .mcb-settings-hero, .mcb-settings-inner > .mcb-healthsum { grid-column: 1 / -1; }
  .mcb-healthsum { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .mcb-healthline:nth-child(3n) { border-right: 1px solid var(--mcb-line); }
  .mcb-healthline:nth-child(4n) { border-right: none; }
  .mcb-healthline:nth-child(n+4) { border-top: 1px solid var(--mcb-line); }
  .mcb-tree { width: 260px; padding: 24px 12px 20px; }
  .mcb-brand { width: 260px; padding: 0 0 0 24px; }
  .mcb-content { padding: 27px 36px 72px; }
  .mcb-detail:not([data-expanded="true"]) { position: relative; top: auto; right: auto; bottom: auto; z-index: 10; width: 486px; max-width: none; border-left: 1px solid var(--mcb-line-strong); box-shadow: none; }
  .mcb-detail-scrim { display: none; }
  .mcb-detail-back { display: none; }
}
@media (max-width: 1479px) {
  .mcb-detail-eyebrow { display: none; }
}
@media (max-width: 920px) {
  .mcb-settings-navbtn { flex-direction: row; align-items: center; justify-content: flex-start; gap: 0; min-height: 36px; padding: 0 12px; }
  .mcb-settings-navsub { display: none; }
}
@media (min-width: 1780px) {
  .mcb-healthsum { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .mcb-healthline:nth-child(3n) { border-right: 1px solid var(--mcb-line); }
  .mcb-healthline:nth-child(4n) { border-right: none; }
  .mcb-healthline:nth-child(n+4) { border-top: 1px solid var(--mcb-line); }
}
`
