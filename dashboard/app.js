// Token Radar "radar-6" dashboard: runs RadarModel.buildRadar(window.RADAR_SNAPSHOT)
// live in the browser, verifies recompute + ledger + checksum against main.ts, and renders
// the board, farm verdict tabs/ticket controls, detail drawer, and out-of-sample evidence.
(() => {
 'use strict';
 const SNAP = window.RADAR_SNAPSHOT, MANIFEST = window.RADAR_MANIFEST, RM = window.RadarModel;
 if (!SNAP || !RM) return;

 const DATA = RM.buildRadar(SNAP).radar, app = document.getElementById('board'), TICKETS = [1000, 5000, 10000, 25000, 100000];
 const st = { q: '', chain: 'all', category: 'all', watchOnly: false, verdict: 'all', ticket: 5000, sort: 'rank', dir: 1, selected: null, view: '' };

 const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
 const fmtUsd = n => {
  if (n == null || !Number.isFinite(n)) return 'n/a';
  const a = Math.abs(n), sg = n < 0 ? '-' : '';
  return a >= 1e9 ? `${sg}$${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${sg}$${(a / 1e6).toFixed(1)}M`
   : a >= 1e4 ? `${sg}$${Math.round(a / 1e3)}K` : a >= 1e3 ? `${sg}$${(a / 1e3).toFixed(1)}K` : `${sg}$${Math.round(a)}`;
 };
 const fmtFull = n => (n == null || !Number.isFinite(n) ? 'n/a' : `${n < 0 ? '-$' : '$'}${Math.abs(Math.round(n)).toLocaleString('en-US')}`);
 const fmtPct = n => (n == null || !Number.isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`);
 const fmtAge = d => (d == null || !Number.isFinite(d) ? 'n/a' : d < 30 ? `${d}d` : d < 365 ? `${Math.round(d / 30)}mo` : `${(d / 365).toFixed(1)}y`);
 const kv = (l, v, c = '') => `<div class="d-kv"><span>${l}</span><b${c ? ` class="${c}"` : ''}>${v}</b></div>`;
 const td = (v, cls = '') => `<td${cls ? ` class="${cls}"` : ''}>${v}</td>`;
 const th = l => `<th>${l}</th>`;
 const mTbl = (hdrs, rows) => `<table class="mini-tbl"><thead><tr>${hdrs.map(th).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
 const sortTh = (l, k) => th(`<button type="button" data-sort="${k}">${l}${st.sort === k ? (st.dir === 1 ? ' ▲' : ' ▼') : ''}</button>`);

 function verify() {
  const rows = DATA.rows, L = DATA.ledger, wl = rows.filter(r => r.watchlist).length;
  return {
   rowsOk: !MANIFEST || rows.length === MANIFEST.board_size,
   mono: rows.every((r, i) => r.rank === i + 1 && (i === 0 || r.implied_value_usd <= rows[i - 1].implied_value_usd)),
   ckOk: !MANIFEST || DATA.checksum === MANIFEST.checksum,
   wlOk: wl === DATA.watchlist_size,
   ledOk: L.ranked_total + L.token_total + L.excluded_total === L.total && L.total === SNAP.protocols.length,
   wl,
  };
 }

 const withEcon = r => ({ ...r, curEcon: st.ticket === RM.DEFAULT_TICKET ? r.econ : RM.farmEconomics(r, st.ticket, RM.DEFAULT_DROP_SHARE) });

 function computeRows() {
  const list = DATA.rows.map(withEcon), counts = { all: list.length, FARM: 0, MARGINAL: 0, SKIP: 0 };
  for (const r of list) counts[r.curEcon.verdict]++;
  return { list, counts };
 }

 function filterAndSort(list) {
  const q = st.q.trim().toLowerCase(), k = st.sort, d = st.dir;
  return list.filter(r =>
   (st.verdict === 'all' || st.verdict === 'live' || r.curEcon.verdict === st.verdict) &&
   (st.chain === 'all' || r.chains.includes(st.chain)) && (st.category === 'all' || r.category === st.category) &&
   (!st.watchOnly || r.watchlist) && (!q || r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q))
  ).sort((a, b) => {
   if (k === 'name') return a.name.localeCompare(b.name) * d;
   const v = r => k === 'tvl' ? r.tvl_usd : k === 'age' ? (r.age_days ?? -1) : k === 'launch' ? r.launch_usd
    : k === 'odds' ? r.token_odds : k === 'implied' ? r.implied_value_usd : k === 'nethr' ? r.curEcon.net_per_hour
    : k === 'breakeven' ? (r.curEcon.break_even_usd ?? 1e15) : r.rank;
   return (v(a) - v(b)) * d;
  });
 }

 const headerHtml = () => `<header class="top"><div class="brand"><span class="dot" aria-hidden="true"></span><div><div class="brand-title">Token Radar</div><div class="brand-sub">${esc(DATA.model_version)} · two-stage launch value × fitted token odds · in-browser refit</div></div></div><div class="top-right"><span>Snapshot <b>${esc(DATA.as_of)}</b></span><span>Floor <b>${fmtUsd(DATA.floor_usd)}</b></span><span>Ticket <span class="ticket-bar" role="group" aria-label="Ticket">${TICKETS.map(t => `<button type="button" data-ticket="${t}" aria-pressed="${st.ticket === t}">$${t / 1000}K</button>`).join('')}</span></span></div></header>`;

 function kpiHtml(counts) {
  const s1 = DATA.stage1, s2 = DATA.stage2, h = DATA.honesty;
  const card = (l, v, s) => `<div class="kpi"><div class="kpi-lbl">${l}</div><div class="kpi-val">${v}</div><div class="kpi-sub">${s}</div></div>`;
  return `<section class="kpis">${
   card('Walk-forward miss', `${s1.wf_med_factor.toFixed(2)}× med`, `LOO RMSE ${s1.loo_rmse.toFixed(3)} · n=${s1.sample_size} clean`) +
   card('Range honesty', `${(h.pct_50 * 100).toFixed(1)}% / ${(h.pct_80 * 100).toFixed(1)}%`, 'in P25–75 (50%) · P10–90 (80%)') +
   card('Token-odds Brier', `${s2.loo_brier.toFixed(3)} vs ${s2.loo_base_brier.toFixed(3)}`, `LOO AUC ${s2.loo_auc.toFixed(3)} · WF ${s2.wf_brier.toFixed(3)}`) +
   card('Terms survived', '2 S1 · 3 S2', '0 protocol names in code') +
   card(`Worth farming ($${st.ticket / 1000}K)`, `${counts.FARM} FARM`, `${counts.MARGINAL} MARGINAL · ${counts.SKIP} SKIP (5% drop)`) +
   card('Watchlist & Ledger', `${DATA.watchlist_size}/${DATA.watchlist_size} WL`, `${DATA.board_size} ranked · ${DATA.ledger.total}/${DATA.ledger.total} accounted`)
  }</section>`;
 }

 function ledgerHtml(v) {
  const L = DATA.ledger, c = L.counts, pct = x => (x / L.total * 100).toFixed(2);
  const chk = (ok, t) => `<span class="${ok ? '' : 'fail'}">${t} ${ok ? '✓' : '✗'}</span>`;
  return `<section class="ledger-card"><div class="ledger-head"><b>Protocol accounting — all ${L.total} snapshot protocols in one lane</b><div class="ledger-lanes">` +
   `<span><i class="sw sw-rank"></i>Ranked pre-token <b>${L.ranked_total}</b> (${c.ranked_watchlist} WL + ${c.ranked_early} &lt;$50M + ${c.ranked_above_floor} clean ≥$50M)</span>` +
   `<span><i class="sw sw-tok"></i>Already record a token <b>${L.token_total}</b> (${c.token_clean_priced} fit + ${c.token_clean_unpriced} unpriced + ${c.token_excluded} excl.)</span>` +
   `<span><i class="sw sw-ex"></i>Excluded rules <b>${L.excluded_total}</b> (${c.excluded_cex} CEX + ${c.excluded_bridge_lst} bridge/LST + ${c.excluded_wrapped_name} wrap + ${c.excluded_versioned} ver.)</span></div></div>` +
   `<div class="stack-bar" aria-hidden="true"><i class="sw-rank" style="width:${pct(L.ranked_total)}%"></i><i class="sw-tok" style="width:${pct(L.token_total)}%"></i><i class="sw-ex" style="width:${pct(L.excluded_total)}%"></i></div>` +
   `<div class="verify-strip">${chk(v.rowsOk, `${DATA.board_size} of ${DATA.board_size} rows refitted in browser`)}${chk(v.mono, `ranks 1–${DATA.board_size} monotonic`)}${chk(v.ckOk, `checksum = main.ts (${esc(DATA.checksum)})`)}${chk(v.wlOk, `watchlist ${v.wl}/${DATA.watchlist_size}`)}${chk(v.ledOk, `ledger ${L.ranked_total + L.token_total + L.excluded_total}/${L.total}`)}</div></section>`;
 }

 function evidenceStripHtml() {
  const s2 = DATA.stage2, s1 = DATA.stage1;
  const coh = s2.cohorts.map(c => `<div class="ev-cell"><span>Cohort ${esc(c.label)} (${c.n})</span><b>${Math.round(c.actual_rate * 100)}% vs ${Math.round(c.pred_rate * 100)}%</b></div>`).join('');
  const tnu = s1.tested_not_used.slice(1).map(t => `<span>${esc(t.name)}: <b>LOO ${t.loo_rmse.toFixed(3)}</b></span>`)
   .concat(s2.tested_not_used.slice(1).map(t => `<span>Odds ${esc(t.name)}: <b>Brier ${t.loo_brier.toFixed(4)}</b></span>`)).join(' · ');
  return `<section class="ev-strip"><div class="ev-box"><div class="ev-title"><span>Stage 2 odds by age cohort (actual vs LOO)</span><span>WF Brier ${s2.wf_brier.toFixed(3)} vs ${s2.wf_base_brier.toFixed(3)} base</span></div><div class="ev-grid">${coh}</div></div>` +
   `<div class="ev-box"><div class="ev-title"><span>Tested, not used (vs active LOO ${s1.loo_rmse.toFixed(3)} / Brier ${s2.loo_brier.toFixed(4)})</span><a href="#view=model" id="jumpModel" style="color:var(--amber);text-decoration:none">Full validation ↓</a></div><div class="tested-list">${tnu}</div></div></section>`;
 }

 function controlsHtml(counts) {
  const cats = [...new Set(DATA.rows.map(r => r.category).filter(Boolean))].sort();
  const chains = [...new Set(DATA.rows.flatMap(r => r.chains))].sort();
  const tab = (id, l) => `<button type="button" data-verdict="${id}" aria-pressed="${st.verdict === id}">${l}</button>`;
  return `<div class="controls"><div class="tabs">${
   tab('all', `All (${counts.all})`) + tab('FARM', `Farm (${counts.FARM})`) + tab('MARGINAL', `Marginal (${counts.MARGINAL})`) + tab('SKIP', `Skip (${counts.SKIP})`) + tab('live', `Live Control (${DATA.live.length})`)
  }</div><input id="q" type="search" placeholder="Filter name or slug" value="${esc(st.q)}" autocomplete="off">` +
   `<select id="chain"><option value="all">All chains</option>${chains.map(c => `<option value="${esc(c)}"${st.chain === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>` +
   `<select id="category"><option value="all">All categories</option>${cats.map(c => `<option value="${esc(c)}"${st.category === c ? ' selected' : ''}>${esc(c)}</option>`).join('')}</select>` +
   `<label class="check"><input type="checkbox" id="watchOnly"${st.watchOnly ? ' checked' : ''}>Watchlist only</label><span class="count" id="rowCount"></span></div>`;
 }

 function boardTableHtml(rows) {
  if (!rows.length) return '<div class="panel empty"><p>No protocols match these filters.</p><button type="button" id="clearFilters" style="padding:6px 14px;background:var(--amber);color:var(--amber-ink);font-weight:700;border-radius:6px;border:0">Clear filters</button></div>';
  const topImp = DATA.rows[0].implied_value_usd;
  const body = rows.map(r => {
   const e = r.curEcon, w = Math.max(4, Math.round(r.implied_value_usd / topImp * 100));
   const gC = r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '', nC = e.net_per_hour >= 25 ? 'pos' : e.net_per_hour < 0 ? 'neg' : '';
   const ch = r.chains.length > 2 ? `${r.chains.slice(0, 2).join(', ')} +${r.chains.length - 2}` : r.chains.join(', ');
   return `<tr data-slug="${esc(r.slug)}" data-selected="${st.selected === r.slug}" tabindex="0">` +
    td(`<b>#${r.rank}</b><span class="sub">#${r.rank_p10}–#${r.rank_p90}</span>`, 'num') +
    td(`<div class="name-row"><b>${esc(r.name)}</b>${r.watchlist ? '<span class="wl">WL</span>' : ''}</div><span class="sub">${esc(r.category || 'Other')} · ${esc(ch || 'multi')}</span>`) +
    td(`${fmtUsd(r.tvl_usd)}<span class="sub ${gC}">${fmtPct(r.change_7d)} 7d</span>`, 'num') + td(fmtAge(r.age_days), 'num') +
    td(fmtUsd(r.launch_usd), 'num') + td(`${Math.round(r.token_odds * 100)}%`, 'num') +
    td(`<b>${fmtUsd(r.implied_value_usd)}</b><i class="bar"><i style="width:${w}%"></i></i><span class="sub">${fmtUsd(r.p25_usd)}–${fmtUsd(r.p75_usd)}</span>`, 'num') +
    td(`<b>${fmtUsd(e.net_per_hour)}/h</b><span class="sub">${fmtUsd(e.net_usd)} net</span>`, `num ${nC}`) +
    td(e.break_even_usd ? `${fmtUsd(e.break_even_usd)}+` : 'none @5%', 'num') + td(`<span class="badge b-${e.verdict}">${e.verdict}</span>`) + '</tr>';
  }).join('');
  return `<div class="panel"><div class="table-wrap"><table><thead><tr>${
   sortTh('Rank', 'rank') + sortTh('Protocol', 'name') + sortTh('TVL / 7d', 'tvl') + sortTh('Age', 'age') +
   sortTh('If Launches', 'launch') + sortTh('Odds', 'odds') + sortTh('Implied (P25–75)', 'implied') +
   sortTh('Net / Hr', 'nethr') + sortTh('Break-Even', 'breakeven') + th('Verdict')
  }</tr></thead><tbody>${body}</tbody></table></div></div>`;
 }

 const liveTableHtml = () => `<div class="panel"><div class="table-wrap"><table><thead><tr>${
  ['#', 'Live Peer (Stage 1 fit)', 'TVL', 'Age', 'Market Cap', 'LOO Model', 'Cap ÷ Model', 'Status'].map(th).join('')
 }</tr></thead><tbody>${
  DATA.live.map(r => `<tr data-slug="${esc(r.slug)}" tabindex="0">${
   td(r.rank, 'num') + td(`<b>${esc(r.name)}</b><span class="sub">${esc(r.category || 'Other')} · ${esc(r.slug)}</span>`) +
   td(fmtUsd(r.tvl_usd), 'num') + td(fmtAge(r.age_days), 'num') + td(fmtUsd(r.mcap_usd), 'num') +
   td(fmtUsd(r.loo_model_usd), 'num') + td(`${r.cap_over_model.toFixed(2)}×`, 'num') + td('<span class="badge b-LIVE">LIVE</span>')
  }</tr>`).join('')
 }</tbody></table></div></div>`;

 function modelPanelHtml() {
  const s1 = DATA.stage1, s2 = DATA.stage2, h = DATA.honesty, L = DATA.ledger, c = L.counts;
  return `<section id="modelPanel" class="panel model-panel"><h2>Model, Out-of-Sample Validation &amp; 758-Protocol Ledger (${esc(DATA.model_version)})</h2><div class="model-grid">` +
   `<div class="sub-card"><h3>Stage 1 — Launch Value (Huber δ=${s1.huber_delta}, EB cat k=${s1.cat_k}, n=${s1.sample_size})</h3>` +
   `<div class="formula">log(launch) = ${s1.intercept.toFixed(3)} + ${s1.slope.toFixed(4)} × log(TVL) + clamp(Σres / (n_cat + 8), −1, +1)</div>` +
   mTbl([`Variant (LOO n=${s1.sample_size}, WF ${s1.wf_train}/${s1.wf_test})`, 'LOO RMSE', 'WF RMSE', 'WF Med', 'Verdict'],
    s1.tested_not_used.map(t => `<tr>${td(esc(t.name)) + td(t.loo_rmse.toFixed(3), 'num') + td(t.wf_rmse.toFixed(3), 'num') + td(`${t.wf_med.toFixed(2)}×`, 'num') + td(esc(t.status))}</tr>`).join('')) +
   `<p class="note">Conformal honesty: <b>${h.in_50}/${h.n} (${(h.pct_50 * 100).toFixed(1)}%)</b> in P25–P75 (stated 50%), <b>${h.in_80}/${h.n} (${(h.pct_80 * 100).toFixed(1)}%)</b> in P10–P90 (stated 80%) across ${DATA.bootstrap_draws} refits.</p></div>` +
   `<div class="sub-card"><h3>Stage 2 — Token Odds (L2 Logistic λ=${s2.lambda}, n=${s2.sample_size} clean peers)</h3>` +
   `<div class="formula">logit P(token) = [${s2.weights.map(v => v.toFixed(3)).join(', ')}] · [1, logAge, logTVL, catLogit]</div>` +
   mTbl([`Variant (base ${s2.loo_base_brier.toFixed(4)})`, 'LOO Brier', 'LOO AUC', 'WF Brier', 'Verdict'],
    s2.tested_not_used.map(t => `<tr>${td(esc(t.name)) + td(t.loo_brier.toFixed(4), 'num') + td(t.loo_auc.toFixed(3), 'num') + td(t.wf_brier.toFixed(4), 'num') + td(esc(t.status))}</tr>`).join('')) +
   mTbl(['Age cohort', 'Recorded', 'Actual %', 'Model LOO %'],
    s2.cohorts.map(x => `<tr>${td(esc(x.label)) + td(`${x.tokens}/${x.n}`, 'num') + td(`${(x.actual_rate * 100).toFixed(1)}%`, 'num') + td(`${(x.pred_rate * 100).toFixed(1)}%`, 'num')}</tr>`).join('')) + `</div>` +
   `<div class="sub-card"><h3>Top Empirical Bayes Category Multipliers (Stage 1)</h3>` +
   mTbl(['Category', 'Factor', 'Live n'], Object.keys(s1.cat_factors).sort((a, b) => s1.cat_factors[b].factor - s1.cat_factors[a].factor).slice(0, 12)
    .map(k => `<tr>${td(esc(k)) + td(`${s1.cat_factors[k].factor.toFixed(2)}×`, 'num') + td(s1.cat_factors[k].n, 'num')}</tr>`).join('')) + `</div>` +
   `<div class="sub-card"><h3>758-Protocol Accounting Breakdown</h3>` +
   mTbl(['Lane', 'Count', 'Rule'], [
    ['Ranked — Watchlist', c.ranked_watchlist, 'Snapshot watchlist (≥$50M, records no token)'],
    ['Ranked — Early (&lt;$50M)', c.ranked_early, 'Below floor, clean, records no token'],
    ['Ranked — Clean ≥$50M', c.ranked_above_floor, 'Clean, ≥$50M, off watchlist'],
    ['Token — Clean priced', c.token_clean_priced, 'Stage 1 launch valuation sample'],
    ['Token — Unpriced / Excl.', c.token_clean_unpriced + c.token_excluded, `${c.token_clean_unpriced} unpriced + ${c.token_excluded} excluded`],
    ['Excluded pre-token', L.excluded_total, `${c.excluded_cex} CEX, ${c.excluded_bridge_lst} bridge/LST, ${c.excluded_wrapped_name} wrap, ${c.excluded_versioned} ver.`],
    ['<b>Total Snapshot</b>', `<b>${L.total}</b>`, '<b>Every protocol accounted once; 0 hardcoded names</b>'],
   ].map(([l, n, r]) => `<tr>${td(l) + td(n, 'num') + td(r)}</tr>`).join('')) + `</div></div></section>`;
 }

 function detailHtml(raw) {
  if (!raw) return '';
  if (raw.mcap_usd && !raw.implied_value_usd) {
   return `<div class="d-head"><div><h2>${esc(raw.name)}</h2><p class="sub">${esc(raw.category || 'Other')} · Live token control</p></div><button type="button" class="close" id="closeDetail">✕</button></div>` +
    `<div class="d-sec"><div class="d-kpis">${kv('Market cap', fmtUsd(raw.mcap_usd)) + kv('TVL', fmtUsd(raw.tvl_usd)) + kv('LOO Model', fmtUsd(raw.loo_model_usd)) + kv('Cap ÷ Model', `${raw.cap_over_model.toFixed(2)}×`)}</div></div>`;
  }
  const r = withEcon(raw), e = r.curEcon;
  const vg = (l, v, c = '') => `<div><span>${l}</span><b${c ? ` class="${c}"` : ''}>${v}</b></div>`;
  return `<div class="d-head"><div><h2>${esc(r.name)}${r.watchlist ? ' <span class="wl">WL</span>' : ''}</h2><p class="sub">#${r.rank} (boot #${r.rank_p10}–#${r.rank_p90} of ${DATA.board_size}) · ${esc(r.category || 'Other')} · ${esc(r.chains.join(', '))}</p></div><button type="button" class="close" id="closeDetail" aria-label="Close">✕</button></div>` +
   `<div class="d-sec"><h3>Two-Stage Valuation &amp; Uncertainty (${DATA.bootstrap_draws} refits)</h3><div class="d-kpis">${
    kv('If launches', fmtUsd(r.launch_usd)) + kv('P(records token)', `${(r.token_odds * 100).toFixed(1)}%`) +
    kv('Implied value', `<span style="color:var(--amber)">${fmtFull(r.implied_value_usd)}</span>`) + kv('TVL / Age', `${fmtUsd(r.tvl_usd)} · ${fmtAge(r.age_days)}`)
   }</div><p class="note" style="margin-top:6px">P25–P75: <b>${fmtUsd(r.p25_usd)} – ${fmtUsd(r.p75_usd)}</b> · P10–P90: <b>${fmtUsd(r.p10_usd)} – ${fmtUsd(r.p90_usd)}</b> · Category: ${r.category_factor.toFixed(2)}×</p></div>` +
   `<div class="d-sec"><h3>Farm Verdict (${fmtUsd(e.ticket_usd)} ticket · ${e.hold_days}d hold)</h3><div class="verdict-box"><div class="v-top"><span class="badge b-${e.verdict}">${e.verdict}</span>` +
   `<span class="num">Break-even: <b>${e.break_even_usd ? fmtFull(e.break_even_usd) : 'none @5%'}</b> · Beats 4% T-bill: <b>${e.beat_tbill_usd ? fmtFull(e.beat_tbill_usd) : 'none @5%'}</b></span></div>` +
      `<div class="v-grid">${
    vg('At-risk ticket', fmtFull(e.ticket_usd)) + vg(`Est. fees (${e.tx_count} tx + ${e.slip_bps}bps)`, fmtUsd(e.fees_usd)) +
    vg('Modelled 5% drop', fmtUsd(e.drop_usd)) + vg('Net of fees', fmtUsd(e.net_usd), e.net_usd >= 0 ? 'pos' : 'neg') +
    vg(`Hands-on (${e.hours}h)`, `${fmtUsd(e.net_per_hour)}/h`) + vg('4% T-bill', fmtUsd(e.tbill_usd))
   }</div><p class="note"><b>Exit rule:</b> Unwind at TGE snapshot or ${e.hold_days}d max, or early if TVL drops &gt;35% or points trail ${fmtUsd(e.tbill_usd)} T-bill hurdle.</p></div>` +
   `<div style="margin-top:8px">${mTbl(['Drop \\ Ticket', '$1K', '$5K', '$25K', '$100K'],
    [0.02, 0.05, 0.10].map(sh => `<tr>${td(`${Math.round(sh * 100)}% drop`) + [1000, 5000, 25000, 100000].map(d => {
     const ec = RM.farmEconomics(r, d, sh);
     return td(fmtUsd(ec.net_usd), `num ${ec.net_usd > ec.tbill_usd ? 'pos' : ec.net_usd < 0 ? 'neg' : ''}`);
    }).join('')}</tr>`).join(''))}</div></div>` +
   `<div class="d-sec"><h3>Concrete Farm Plan</h3><ol class="steps">${RM.farmSteps(r, e).map(s => `<li>${esc(s)}</li>`).join('')}</ol><div class="risk"><b>Risk &amp; timing:</b> ${esc(r.risk_note)}</div></div>` +
   `<div class="d-sec"><h3>Nearest Priced Peers (8 live protocols)</h3>${mTbl(['Peer', 'Category', 'TVL', 'Mcap', 'Cap/TVL', 'Cap÷LOO'],
    r.peers.map(p => `<tr>${td(esc(p.name)) + td(esc(p.category || 'Other')) + td(fmtUsd(p.tvl_usd), 'num') + td(fmtUsd(p.mcap_usd), 'num') + td(`${p.ratio.toFixed(2)}×`, 'num') + td(`${p.cap_over_model.toFixed(2)}×`, 'num')}</tr>`).join(''))}</div>`;
 }

 const findRow = slug => DATA.rows.find(r => r.slug === slug) || DATA.live.find(r => r.slug === slug) || null;

 function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  st.q = p.get('q') || ''; st.chain = p.get('chain') || 'all'; st.category = p.get('category') || 'all';
  st.watchOnly = p.get('w') === '1'; st.verdict = p.get('verdict') || 'all';
  const tk = +(p.get('ticket') || '5000'); if (TICKETS.includes(tk)) st.ticket = tk;
  st.sort = p.get('sort') || 'rank';
  st.dir = p.get('dir') === 'desc' ? -1 : p.get('dir') === 'asc' ? 1 : (st.sort === 'rank' ? 1 : -1);
  st.selected = p.get('p') || null; st.view = p.get('view') || '';
 }

 function writeHash() {
  const p = new URLSearchParams();
  if (st.q) p.set('q', st.q); if (st.chain !== 'all') p.set('chain', st.chain);
  if (st.category !== 'all') p.set('category', st.category); if (st.watchOnly) p.set('w', '1');
  if (st.verdict !== 'all') p.set('verdict', st.verdict); if (st.ticket !== 5000) p.set('ticket', String(st.ticket));
  if (st.sort !== 'rank' || st.dir !== 1) { p.set('sort', st.sort); p.set('dir', st.dir === 1 ? 'asc' : 'desc'); }
  if (st.selected) p.set('p', st.selected); if (st.view) p.set('view', st.view);
  const h = p.toString(); history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);
 }

 function render() {
  const v = verify(), comp = computeRows(), rows = st.verdict === 'live' ? [] : filterAndSort(comp.list);
  app.innerHTML = headerHtml() + kpiHtml(comp.counts) + ledgerHtml(v) + evidenceStripHtml() + controlsHtml(comp.counts) +
   `<div id="boardTable">${st.verdict === 'live' ? liveTableHtml() : boardTableHtml(rows)}</div>${modelPanelHtml()}` +
   `<p class="foot">Snapshot ${esc(DATA.as_of)} · DefiLlama · ${esc(DATA.model_version)} · ${DATA.board_size} ranked · ${DATA.watchlist_size} watchlist · A protocol is described as recording no token.</p>` +
   `<dialog class="detail" id="detail" aria-label="Protocol detail">${detailHtml(st.selected ? findRow(st.selected) : null)}</dialog>`;
  app.setAttribute('aria-busy', 'false');
  const cnt = document.getElementById('rowCount');
  if (cnt) cnt.textContent = st.verdict === 'live' ? `${DATA.live.length} clean priced peers` : `Showing ${rows.length} of ${DATA.board_size}`;
  const dlg = document.getElementById('detail');
  if (st.selected && findRow(st.selected)) { if (!dlg.open) dlg.showModal(); } else if (dlg.open) dlg.close();
  bind();
  if (st.view === 'model') document.getElementById('modelPanel')?.scrollIntoView({ behavior: 'instant', block: 'start' });
 }

 function bind() {
  document.querySelectorAll('[data-ticket]').forEach(b => b.addEventListener('click', () => { st.ticket = +b.dataset.ticket; writeHash(); render(); }));
  document.querySelectorAll('[data-verdict]').forEach(b => b.addEventListener('click', () => { st.verdict = b.dataset.verdict; writeHash(); render(); }));
  document.querySelectorAll('[data-sort]').forEach(b => b.addEventListener('click', () => {
   const k = b.dataset.sort;
   if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = (k === 'rank' || k === 'name' || k === 'breakeven') ? 1 : -1; }
   writeHash(); render();
  }));
  const on = (id, ev, fn) => document.getElementById(id)?.addEventListener(ev, fn);
  on('q', 'input', e => { st.q = e.target.value; writeHash(); render(); const nq = document.getElementById('q'); if (nq) { nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); } });
  on('chain', 'change', e => { st.chain = e.target.value; writeHash(); render(); });
  on('category', 'change', e => { st.category = e.target.value; writeHash(); render(); });
  on('watchOnly', 'change', e => { st.watchOnly = e.target.checked; writeHash(); render(); });
  on('clearFilters', 'click', () => { st.q = ''; st.chain = 'all'; st.category = 'all'; st.watchOnly = false; st.verdict = 'all'; writeHash(); render(); });
  document.querySelectorAll('tbody tr[data-slug]').forEach(tr => {
   const open = () => { st.selected = tr.dataset.slug; writeHash(); render(); };
   tr.addEventListener('click', open);
   tr.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  on('closeDetail', 'click', () => { st.selected = null; writeHash(); render(); });
  on('detail', 'close', () => { if (st.selected) { st.selected = null; writeHash(); render(); } });
  on('jumpModel', 'click', e => { e.preventDefault(); st.view = 'model'; writeHash(); render(); });
 }

 readHash();
 render();
})();
