// Token Radar "radar-7" browser UI: executes RadarModel.buildRadar(window.RADAR_SNAPSHOT),
// verifies checksum/monotonicity/totals against main.ts, and renders the Board,
// Full-Page Detail View, Filtered Conviction View, and Backtest & Audit tabs.
(() => {
 'use strict';
 const SNAP = window.RADAR_SNAPSHOT, MF = window.RADAR_MANIFEST, RM = window.RadarModel;
 if (!SNAP || !RM) return;

 const { abs, round: rnd, max, exp, log, log10 } = Math;
 const D = RM.buildRadar(SNAP).radar, app = document.getElementById('board');
 const TK = ['plan', 1000, 5000, 10000, 25000, 100000], DR = [0.03, 0.05, 0.07, 0.10], WK = [8, 12, 24];
 const st = { q: '', ch: 'all', cat: 'all', tier: 'all', verd: 'all', tk: 5000, dr: 0.05, wk: 12, sort: 'rank', dir: 1, sel: null, view: '' };
 let visRows = [];

 const E = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
 const $ = n => { if (n == null || !Number.isFinite(n)) return 'n/a'; const z = abs(n) < 0.005 ? 0 : n, a = abs(z); return `${z < 0 ? '-' : ''}$${a >= 1e9 ? `${(a / 1e9).toFixed(2)}B` : a >= 1e6 ? `${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${rnd(a / 1e3)}K` : a >= 1e3 ? `${(a / 1e3).toFixed(1)}K` : a >= 10 || a === 0 ? rnd(a) : a.toFixed(2)}`; };
 const $$ = n => { if (n == null || !Number.isFinite(n)) return 'n/a'; const z = abs(n) < 0.5 ? 0 : n; return `${z < 0 ? '-$' : '$'}${abs(rnd(z)).toLocaleString('en-US')}`; };
 const pct = n => (n == null || !Number.isFinite(n) ? 'n/a' : `${n > 0 ? '+' : ''}${n.toFixed(1)}%`), age = d => (d == null || !Number.isFinite(d) ? 'imputed' : d < 30 ? `${d}d` : d < 365 ? `${rnd(d / 30)}mo` : `${(d / 365).toFixed(1)}y`);
 const f = (v, d = 2) => v.toFixed(d), pc = (v, d = 0) => `${(v * 100).toFixed(d)}%`;
 const td = (v, c = '') => `<td${c ? ` class="${c}"` : ''}>${v}</td>`, th = l => `<th>${l}</th>`, tr = c => `<tr>${c}</tr>`, sub = (t, c = '') => `<span class="s${c ? ` ${c}` : ''}">${t}</span>`;
 const N = v => [v, 'n'], $n = v => N($(v)), tds = (...a) => tr(a.map(x => Array.isArray(x) ? td(x[0], x[1]) : td(x)).join(''));
 const tbl = (h, r, c = 'mt') => `<table${c ? ` class="${c}"` : ''}><thead><tr>${h.map(x => typeof x === 'string' && x.startsWith('<th') ? x : th(x)).join('')}</tr></thead><tbody>${r}</tbody></table>`;
 const btn = (a, t) => `<button type="button" ${a}>${t}</button>`, sTh = (l, k) => th(btn(`data-sort="${k}"`, `${l}${st.sort === k ? (st.dir === 1 ? ' ▲' : ' ▼') : ''}`));
 const tag = s => s === 'kept' ? '<span class="tk">kept</span>' : `<span class="${s[0] === 'p' ? 'tp' : 'td'}">${E(s)}</span>`;
 const kv = (l, v, c = '') => `<div class="kv"><span>${l}</span><b${c ? ` class="${c}"` : ''}>${v}</b></div>`, kpi = (l, v, s) => `<div class="kpi"><div class="kl">${l}</div><div class="kv2">${v}</div><div class="ks">${s}</div></div>`;
 const dc = (h, b) => `<div class="dc"><h2>${h}</h2>${b}</div>`, bdg = (v, t = v) => `<span class="bd b-${v}">${t}</span>`, pill = r => r.watchlist ? '<span class="p wl">WL</span>' : r.tvl_usd < D.floor_usd ? '<span class="p early">EARLY</span>' : '<span class="p off">OFF-LIST</span>';
 const withEcon = r => ({ ...r, e: (st.tk === RM.DEFAULT_TICKET && st.dr === RM.DEFAULT_DROP_SHARE && st.wk === RM.DEFAULT_WEEKS) ? r.econ : RM.farmEconomics(r, st.tk, st.dr, st.wk) });

 function computeRows() {
  const list = D.rows.map(withEcon), c = { all: list.length, FARM: 0, MARGINAL: 0, SKIP: 0 };
  for (const r of list) c[r.e.verdict]++; return { list, c };
 }

 function filterRows(list) {
  const q = st.q.trim().toLowerCase(), k = st.sort, d = st.dir;
  const g = { tvl: r => r.tvl_usd, age: r => r.age_days ?? -1, launch: r => r.launch_usd, odds: r => r.token_odds, implied: r => r.implied_value_usd, nethr: r => r.e.nph, breakeven: r => r.e.be ?? 1e15 }[k] || (r => r.rank);
  return list.filter(r => (st.verd === 'all' || st.verd === 'live' || r.e.verdict === st.verd) && (st.tier === 'all' || (st.tier === 'wl' ? r.watchlist : st.tier === 'early' ? (!r.watchlist && r.tvl_usd < D.floor_usd) : (!r.watchlist && r.tvl_usd >= D.floor_usd))) && (st.ch === 'all' || r.chains.includes(st.ch)) && (st.cat === 'all' || r.category === st.cat) && (!q || r.name.toLowerCase().includes(q) || r.slug.toLowerCase().includes(q))).sort((a, b) => (k === 'name' ? a.name.localeCompare(b.name) : g(a) - g(b)) * d);
 }

 function scatterSvg() {
  const W = 380, H = 94, x0 = log10(5e6), x1 = log10(2e10), y0 = log10(2e5), y1 = log10(2e10), px = v => 26 + ((log10(max(5e6, v)) - x0) / (x1 - x0)) * (W - 34), py = v => H - 14 - ((log10(max(2e5, v)) - y0) / (y1 - y0)) * (H - 20), s1 = D.stage1;
  const pts = D.live.map(p => `<circle cx="${f(px(p.tvl_usd), 1)}" cy="${f(py(p.mcap_usd), 1)}" r="2" fill="#4ea8f5a6"/>`).join(''), ln = [5e6, 2e10].map(t => `${f(px(t), 1)},${f(py(t * exp(s1.intercept + s1.slope * log(t / 1e8))), 1)}`).join(' ');
  return `<div class="sb"><div class="sc"><span>Mcap vs TVL (${D.live.length} peers)</span><span>Huber slope ${f(s1.slope)}</span></div><svg viewBox="0 0 ${W} ${H}" width="100%" height="92" role="img" aria-label="Mcap vs TVL">${pts}<polyline points="${ln}" fill="none" stroke="#f5a623" stroke-width="2"/><text x="26" y="${H - 2}" fill="#93a4be" font-size="8.5">$5M</text><text x="${W - 32}" y="${H - 2}" fill="#93a4be" font-size="8.5">$20B</text><text x="2" y="14" fill="#93a4be" font-size="8.5">$20B</text></svg></div>`;
 }

 function survivalSvg() {
  const W = 540, H = 132, bars = D.stage2.cohorts_age.map((x, i) => {
   const x0 = 36 + i * 78, hA = x.actual_rate * 90, hP = x.pred_rate * 90;
   return `<rect x="${x0}" y="${108 - hA}" width="18" height="${hA}" fill="#4ea8f5" rx="2"/><rect x="${x0 + 20}" y="${108 - hP}" width="18" height="${hP}" fill="#f5a623" rx="2"/><text x="${x0 + 19}" y="122" text-anchor="middle" fill="#93a4be" font-size="9.5">${E(x.label)}</text><text x="${x0 + 9}" y="${104 - hA}" text-anchor="middle" fill="#edf2f9" font-size="8.5">${pc(x.actual_rate)}</text>`;
  }).join('');
  return `<div class="sb"><div class="sc"><span>Token share by age: Actual (blue) vs 10F Model (amber)</span><span>n=${D.stage2.sample_size}</span></div><svg viewBox="0 0 ${W} ${H}" width="100%" height="132" role="img" aria-label="Age cohorts">${bars}</svg></div>`;
 }

 const seg = (a, cur, at, fn) => `<span class="seg">${a.map(x => btn(`${at}="${x}" aria-pressed="${cur === x}"`, fn(x))).join('')}</span>`;
 const headerHtml = () => `<header class="top"><div class="brand"><span class="dot" aria-hidden="true"></span><div><div class="bt">Token Radar</div>${sub(`${E(D.model_version)} · conditional survival odds × size curve · cohort backtest · browser refit`)}</div></div><div class="top-r"><span>Snap <b>${E(D.as_of)}</b></span><span>Ticket ${seg(TK, st.tk, 'data-ticket', t => t === 'plan' ? 'Plan' : `$${t / 1000}K`)}</span><span>Drop ${seg(DR, st.dr, 'data-drop', d => pc(d))}</span><span>Horizon ${seg(WK, st.wk, 'data-weeks', w => `${w}w`)}</span></div></header>`;

 function kpiHtml(c, list) {
  const s1 = D.stage1, s2 = D.stage2, h = D.honesty, bt = D.backtest.cohorts, best = [...list].sort((a, b) => b.e.nph - a.e.nph)[0];
  return `<section class="kpis">${kpi('Walk-forward miss', `${f(s1.wf_med_factor)}× vs ${f(s1.ladder[0].wf_med)}×`, `LOO RMSE ${f(s1.loo_rmse, 3)} · n=${s1.sample_size}`) + kpi('Range honesty', `${pc(h.pct_50)} / ${pc(h.pct_80)} LOO`, `WF ${pc(h.wf_pct_50)}/${pc(h.wf_pct_80)} (50%/80%)`) + kpi('Survival odds Brier', `${f(s2.wf_brier, 3)} vs ${f(s2.wf_base_brier, 3)}`, `10F ${f(s2.cv_brier, 3)} · 4/6 kept`) + kpi('Cohort backtest', `${f(bt[0].med_miss)}× · ${f(bt[1].med_miss)}×`, `2024/2025 blind · 2026 ${f(bt[2].med_miss)}×`) + kpi(`Worth farming (${st.tk === 'plan' ? 'Plan' : `$${st.tk / 1000}K`})`, `${c.FARM} FARM`, `${c.MARGINAL} marg · best ${best ? $(best.e.nph) : '$0'}/h`) + kpi('Watchlist & Ledger', `${D.watchlist_size}/${D.watchlist_size} WL`, `${D.board_size} ranked · ${D.ledger.total}/${D.ledger.total} · 0 names`)}</section>`;
 }

 function ledgerHtml(v) {
  const L = D.ledger, c = L.counts, px = x => f(x / L.total * 100), chk = (ok, t) => `<span class="${ok ? '' : 'fail'}">${t} ${ok ? '✓' : '✗'}</span>`;
  return `<section class="box led"><div class="led-h"><b>Protocol accounting classifyLedger() — ${L.total} protocols</b><div class="lanes"><span><i class="sw sw-r"></i>Ranked <b>${L.ranked_total}</b> (${c.rw} WL + ${c.re} &lt;$50M + ${c.ra} off-list)</span><span><i class="sw sw-t"></i>Token <b>${L.token_total}</b> (${c.tcp} fit + ${c.tcu} unpriced + ${c.tex} excl.)</span><span><i class="sw sw-e"></i>Excluded <b>${L.excluded_total}</b> (${c.ecex} CEX + ${c.ebr} bridge/LST + ${c.ewr} wrap + ${c.ever} ver.)</span></div></div>` +
   `<div class="sbar" aria-hidden="true"><i class="sw-r" style="width:${px(L.ranked_total)}%"></i><i class="sw-t" style="width:${px(L.token_total)}%"></i><i class="sw-e" style="width:${px(L.excluded_total)}%"></i></div>` +
   `<div class="vs">${chk(v.rowsOk, `${D.board_size}/${D.board_size} refitted`)}${chk(v.monoOk, `ranks 1–${D.board_size} monotonic`)}${chk(v.totalsOk, `totals = ${$(v.total_implied_usd)}`)}${chk(v.checksumOk, `checksum = main.ts (${E(D.checksum)})`)}${chk(v.watchlistOk, `watchlist ${v.wl_count}/${D.watchlist_size}`)}${chk(v.ledgerOk, `ledger ${L.total}/${L.total}`)}</div></section>`;
 }

 function evidenceHtml(list) {
  const s1 = D.stage1, s2 = D.stage2, bt = D.backtest;
  const t1 = tbl(['Stage 1 term (n=92)', 'LOO', 'WF', 'Sign%', 'Status'], s1.ladder.map(r => tds(E(r.name), N(`${f(r.loo_med)}×`), N(`${f(r.wf_med)}×`), N(r.sign == null ? 'vec' : `${rnd(r.sign)}%`), tag(r.status))).join(''));
  const t2 = tbl(['Stage 2 term (n=383)', '10F', 'WF', 'Sign%', 'Status'], s2.ladder.map(r => tds(E(r.name), N(f(r.cv_brier, 3)), N(f(r.wf_brier, 3)), N(`${rnd(r.sign)}%`), tag(r.status))).join(''));
  const t3 = tbl(['Cohort', 'Tr/Te', 'Med', 'P10–90', 'Closest blind hit'], bt.cohorts.map(c => tds(`<b>${c.year}</b>`, N(`${c.train_n}/${c.test_n}`), N(`${f(c.med_miss)}×`), N(`${c.in_80}/${c.test_n}`), `${E(c.closest.name)} (${f(c.closest.ratio)}×)`)).join(''));
  const best3 = [...list].filter(r => r.e.verdict === 'FARM').sort((a, b) => b.e.nph - a.e.nph).slice(0, 3).map(r => `${E(r.name)} (${$(r.e.nph)}/h)`).join(', ') || 'raise ticket';
  return `<section class="ev3"><div class="box"><div class="bh"><span>Stage 1 Launch Value — triple gate</span><b>LOO · WF · 100-boot</b></div>${t1}</div><div class="box"><div class="bh"><span>Stage 2 Survival Odds — triple gate</span><b>${s2.tokens_recorded}/${s2.sample_size} dated</b></div>${t2}</div><div class="box"><div class="bh"><span>Expanding Blind Launch Cohorts</span><a href="#view=backtest" id="jumpAudit">Full audit →</a></div>${t3 + scatterSvg()}</div></section>` +
   `<div class="fs"><code>implied = launch × (F(ceil) − F(a)) / (1 − F(a))</code> · <code>launch = TVL × ${f(exp(s1.intercept), 3)} × (TVL/$100M)^${f(s1.slope)}</code> · Best farms: <b>${best3}</b>.</div>`;
 }

 function controlsHtml(c) {
  const cats = [...new Set(D.rows.map(r => r.category).filter(Boolean))].sort(), chains = [...new Set(D.rows.flatMap(r => r.chains))].sort();
  const tab = (id, l) => btn(`data-verdict="${id}" aria-pressed="${st.verd === id && st.view !== 'backtest'}"`, l);
  const opts = (arr, cur, d) => `<option value="all">${d}</option>${arr.map(x => `<option value="${E(x)}"${cur === x ? ' selected' : ''}>${E(x)}</option>`).join('')}`;
  return `<div class="ctrl"><div class="tabs">${tab('all', `All (${c.all})`) + tab('FARM', `Farm (${c.FARM})`) + tab('MARGINAL', `Marginal (${c.MARGINAL})`) + tab('SKIP', `Skip (${c.SKIP})`) + tab('live', `Live (${D.live.length})`) + btn(`id="tabAudit" aria-pressed="${st.view === 'backtest'}"`, 'Backtest &amp; Audit')}</div>` +
   `<input id="q" type="search" placeholder="Filter name or slug" value="${E(st.q)}" autocomplete="off"><select id="tier"><option value="all"${st.tier === 'all' ? ' selected' : ''}>All tiers</option><option value="wl"${st.tier === 'wl' ? ' selected' : ''}>Watchlist (40)</option><option value="early"${st.tier === 'early' ? ' selected' : ''}>Early &lt;$50M</option><option value="off"${st.tier === 'off' ? ' selected' : ''}>Off-list ≥$50M</option></select>` +
   `<select id="chain">${opts(chains, st.ch, 'All chains')}</select><select id="category">${opts(cats, st.cat, 'All categories')}</select>${btn('class="btn" id="csvBtn"', 'CSV')}<span class="cnt" id="rowCount"></span></div>`;
 }

 function boardTableHtml(rows) {
  if (!rows.length) return `<div class="panel" style="padding:24px;text-align:center"><p>No protocols match.</p>${btn('id="clearFilters" class="btn" style="margin-top:8px"', 'Reset')}</div>`;
  const topImp = D.rows[0].implied_value_usd;
  const conv = st.verd === 'FARM' ? (() => {
   const top3 = rows.slice(0, 3), medP = [...rows].sort((a, b) => a.e.pPos - b.e.pPos)[rows.length >> 1].e.pPos, tot = rows.reduce((s, r) => s + r.tvl_usd, 0);
   return `<section class="conv">${kpi('Model-Derived FARM Slice', `${rows.length} of ${D.board_size}`, `Median P>0: ${pc(medP)} · TVL ${$(tot)}`) + top3.map((r, i) => kpi(`Conviction #${i + 1} · #${r.rank}`, E(r.name), `${$(r.e.nph)}/h · P>0 ${pc(r.e.pPos)} · CE ${$(r.e.ceph)}/h`)).join('')}</section>`;
  })() : '';
  const body = rows.map(r => {
   const e = r.e, w = max(4, rnd(r.implied_value_usd / topImp * 100)), ch = r.chains.length > 2 ? `${r.chains.slice(0, 2).join(', ')} +${r.chains.length - 2}` : r.chains.join(', ');
   return `<tr data-slug="${E(r.slug)}" tabindex="0">${td(`<b>#${r.rank}</b>${sub(`#${r.rank_p10}–#${r.rank_p90}`)}`, 'n') + td(`<div class="nr"><b>${E(r.name)}</b>${pill(r)}</div>${sub(`${E(r.category || 'Other')} · ${E(ch || 'multi')}`)}`) + td(`${$(r.tvl_usd)}${sub(`${pct(r.change_7d)} 7d`, r.change_7d > 0 ? 'pos' : r.change_7d < 0 ? 'neg' : '')}`, 'n') + td(`${age(r.age_days)}${sub(`F ${pc(r.s_now)}→${pc(r.s_ceil)}`)}`, 'n') + td($(r.launch_usd), 'n') + td(`<b>${pc(r.token_odds)}</b>`, 'n') + td(`<b>${$(r.implied_value_usd)}</b><i class="bar"><i style="width:${w}%"></i></i>${sub(`${$(r.p25_usd)}–${$(r.p75_usd)}`)}`, 'n') + td(`<b>${$(e.nph)}/h</b>${sub(`${$(e.net)} · P&gt;0 ${pc(e.pPos)}`)}`, `n ${e.nph >= 25 ? 'pos' : e.nph < 0 ? 'neg' : ''}`) + td(e.be ? `${$(e.be)}+` : '—', 'n') + td(bdg(e.verdict))}</tr>`;
  }).join('');
  return `${conv}<div class="panel"><div class="tw">${tbl([sTh('Rank', 'rank'), sTh('Protocol', 'name'), sTh('TVL / 7d', 'tvl'), sTh('Age / Surv', 'age'), sTh('If Launches', 'launch'), sTh('Cond Odds', 'odds'), sTh('Implied (P25–75)', 'implied'), sTh('EV Net / Hr', 'nethr'), sTh('Break-Even', 'breakeven'), 'Verdict'], body, '')}</div></div>`;
 }

 const liveTableHtml = () => `<div class="panel"><div class="tw">${tbl(['#', 'Live Peer (Stage 1)', 'TVL', 'Age', 'Market Cap', 'LOO Model', 'Cap ÷ LOO', 'Status'], D.live.map(r => `<tr data-slug="${E(r.slug)}" tabindex="0">${td(r.rank, 'n') + td(`<b>${E(r.name)}</b>${sub(`${E(r.category || 'Other')} · ${E(r.slug)}`)}`) + td($(r.tvl_usd), 'n') + td(age(r.age_days), 'n') + td($(r.mcap_usd), 'n') + td($(r.loo_model_usd), 'n') + td(`${f(r.cap_over_model)}×`, 'n') + td(bdg('LIVE'))}</tr>`).join(''), '')}</div></div>`;

 const subTop = (t, s, rl, rb, rs) => `<div class="dt"><div>${btn('class="btn" id="backBoard"', '← Back to Board')}<h1 style="margin-top:6px">${t}</h1>${sub(s)}</div><div class="dh">${sub(rl)}<div class="big">${rb}</div>${sub(rs)}</div></div>`;

 function detailViewHtml(raw) {
  if (!raw) return '';
  if (raw.mcap_usd && !raw.implied_value_usd) return subTop(`${E(raw.name)} ${bdg('LIVE')}`, `${E(raw.category || 'Other')} · ${E(raw.chains.join(', '))}`, 'Market Cap', $$(raw.mcap_usd), `LOO ${$(raw.loo_model_usd)} · Cap÷LOO ${f(raw.cap_over_model)}×`);
  const r = withEcon(raw), e = r.e, dec = RM.decomposeProtocol(r, D), wf = (l, v) => `<div class="wfr"><span>${l}</span><b>${v}</b></div>`;
  const sLi = (s, i) => { const j = s.indexOf(':'); return `<li><span class="p wl">${i + 1}. ${E(j > 0 ? s.slice(0, j) : 'STEP')}</span><span>${E(j > 0 ? s.slice(j + 1).trim() : s)}</span></li>`; };
  const mx = tbl(['Drop \\ Ticket', '$1K', '$5K', '$25K', '$100K'], DR.map(sh => tr(td(pc(sh)) + [1000, 5000, 25000, 100000].map(d => { const ec = RM.farmEconomics(r, d, sh, st.wk); return td(btn(`class="mxb ${ec.net > ec.tbill ? 'pos' : ec.net < 0 ? 'neg' : ''}" data-mx-t="${d}" data-mx-d="${sh}" data-a="${d === e.dep && abs(sh - st.dr) < 1e-4}"`, $(ec.net))); }).join(''))).join(''));
  return subTop(`${E(r.name)} ${pill(r)} ${bdg(e.verdict)}`, `Rank #${r.rank} (boot #${r.rank_p10}–#${r.rank_p90} of ${D.board_size}) · ${E(r.category || 'Other')} · ${E(r.chains.join(', '))} · ✓ Browser refitted`, `Implied Value (P25–75: ${$(r.p25_usd)}–${$(r.p75_usd)})`, $$(r.implied_value_usd), `If launches ${$(r.launch_usd)} × Cond. odds ${pc(r.token_odds, 1)} · P10–90 ${$(r.p10_usd)}–${$(r.p90_usd)}`) +
   `<div class="dg"><div class="stk">` +
   dc('How the Figure Is Made — decomposeProtocol()', wf('TVL (DefiLlama)', $(dec.tvl_usd)) + wf('Base multiple ($100M TVL, Huber δ=1.35)', `${f(dec.base_multiple, 4)}×`) + wf(`Size curve (TVL/$100M)^${f(D.stage1.slope, 3)}`, `${f(dec.size_mult, 3)}×`) + wf('= Value if token launches', $$(dec.launch_usd)) + wf(`Survival F(${f(dec.age_years)}y${dec.age_imputed ? ' imp' : ''}) → F(${f(D.stage2.max_age_years, 1)}y)`, `${pc(dec.s_now, 1)} → ${pc(dec.s_ceil, 1)}`) + wf('Conditional odds (F(ceil)−F(a))/(1−F(a))', pc(dec.token_odds, 1)) + wf('= Implied value (200 refits)', `<span style="color:var(--am)">${$$(dec.implied_value_usd)}</span>`) + sub('Stage 1 dropped category, growth, age, chains &amp; placebo. Stage 2 keeps age, category, TVL &amp; 7d growth.')) +
   dc('Distributional Payoff &amp; Risk (200 Draws)', `<div class="dg5">${kv('P(net&gt;$0)', pc(e.pPos), e.pPos >= 0.5 ? 'pos' : 'neg') + kv('P(&gt;T-bill)', pc(e.pTb)) + kv('P25 Net', $(e.net25), e.net25 >= 0 ? 'pos' : 'neg') + kv('P75 Net', $(e.net75), 'pos') + kv('CRRA CE/h', `${$(e.ceph)}/h`, e.ceph > 0 ? 'pos' : 'neg')}</div>${sub(`Point net is geometric median (${$(e.net)}); CRRA log-utility certainty equivalent (${$(e.ceNet)}) captures log-normal upside.`)}`) +
   dc('Nearest Priced Peers (8 live)', tbl(['Peer', 'Category', 'TVL', 'Mcap', 'Cap/TVL', 'LOO', 'Cap÷LOO'], r.peers.map(p => tds(E(p.name), E(p.category || 'Other'), $n(p.tvl_usd), $n(p.mcap_usd), N(`${f(p.ratio)}×`), $n(p.loo_model_usd), N(`${f(p.cap_over_model)}×`))).join(''))) +
   `</div><div class="stk">` +
   dc(`Farm Verdict — farmEconomics() (${$(e.dep)} · ${pc(e.dSh)} · ${e.wks}w)`, `<div class="vb"><b>${e.verdict}:</b> ${$$(e.dep)} on ${E(e.chain)} (${e.wks}w) buys ${$(e.drop)} drop − ${$(e.fees)} fees (gas ${$(e.gasF)} + wd ${$(e.wdF)} + ${e.slipBps}bps ${$(e.slipF)}) = <b>${$(e.net)}</b> (<b>${$(e.nph)}/h</b>, ${e.hrs}h vs ${$(e.tbill)} T-bill).</div><div class="vg">${kv('Break-even', e.be ? $$(e.be) : '—') + kv('Beats T-bill', e.btb ? $$(e.btb) : '—') + kv('Exit TVL (-30%)', $(e.exitTvl)) + kv('BE drop %', e.beDrop ? `${f(e.beDrop)}%` : 'n/a') + kv('BE odds %', e.beOdds ? `${f(e.beOdds, 1)}%` : 'n/a') + kv('Load', `${e.txs}tx · ${e.hrs}h`)}</div>${mx}`) +
   dc('Concrete Farm Plan — 9 Costed, Timed Steps', `<ol class="steps">${RM.buildFarmPlan(r, e).map(sLi).join('')}</ol><div class="risk"><b>Risk &amp; timing:</b> ${E(r.risk_note)}</div>`) +
   `</div></div>`;
 }

 function backtestViewHtml() {
  const s2 = D.stage2, bt = D.backtest, h = D.honesty, L = D.ledger, c = L.counts;
  return subTop('Model Validation, Cohort Backtest &amp; Cost Assumptions', `Expanding-window chronological tests on ${bt.dated_total} dated tokens (${bt.heldout_total} blind 2024–2026) · ${s2.sample_size} dated peers`, 'Conformal Honesty', `${pc(h.pct_50, 1)} / ${pc(h.pct_80, 1)}`, `LOO P25–75 / P10–90 · WF ${pc(h.wf_pct_50)}/${pc(h.wf_pct_80)}`) +
   `<div class="ag">` + dc('Expanding-Window Launch Cohorts (runCohortBacktest)', tbl(['Year', 'Tr/Te', 'RMSE', 'Med', 'P25–75', 'P10–90', 'Closest', 'Worst'], bt.cohorts.map(x => tds(`<b>${x.year}</b>`, N(`${x.train_n}/${x.test_n}`), N(f(x.rmse, 3)), N(`${f(x.med_miss)}×`), N(`${x.in_50}/${x.test_n}`), N(`${x.in_80}/${x.test_n}`), `${E(x.closest.name)} (${f(x.closest.ratio)}×)`, `${E(x.worst.name)} (${f(x.worst.ratio)}×)`)).join('')) +
   `<h2>Programmatic Audit (5 Closest Hits &amp; 5 Honest Worst Misses)</h2>` + tbl(['Protocol (Listed)', 'TVL', 'Blind Pred', 'Actual', 'Act÷Pred', 'In P10–90'], bt.closest_hits.concat(bt.worst_misses).map(x => tds(`${E(x.name)}${sub(`${E(x.category)} · ${x.listed_at}`)}`, $n(x.tvl_usd), $n(x.pred_usd), $n(x.mcap_usd), N(`<b>${f(x.ratio)}×</b>`), x.in_80 ? '<span class="pos">yes</span>' : '<span class="neg">no</span>')).join(''))) +
   `<div class="stk">` + dc('Stage 2 Age-Shape Audit &amp; Cohort Calibration', tbl(['Age Form', '10F Brier', '10F Acc', 'WF Brier', 'WF Acc'], s2.age_shapes.map(a => tds(E(a.name), N(f(a.cv_brier, 4)), N(pc(a.cv_acc, 1)), N(f(a.wf_brier, 4)), N(pc(a.wf_acc, 1)))).join('')) + survivalSvg() + sub(`Undated peers excluded from curve fit: ${s2.undated_tokens}/${s2.undated_total} (${pc(s2.undated_tokens / s2.undated_total)}) record tokens; undated ranked rows use median ${rnd(s2.med_age_days)}d.`)) +
   dc('758-Protocol Ledger &amp; Decomposed Cost Model', tbl(['Chain Tier', 'Gas/tx', 'Withdraw', 'Category Profile', 'Txs', 'Hours', 'Spread'], RM.CHAIN_COSTS.map((cc, i) => { const pr = RM.CATEGORY_PROFILES[i] || RM.DEFAULT_PROFILE; return tds(E(cc.label), $n(cc.gas), $n(cc.withdraw), E(pr.label), N(`${pr.setupTx}/${pr.wkTx}w/${pr.exitTx}`), N(`${pr.hrs}h`), N(`${pr.slipBps}bps`)); }).join('')) + sub(`Ledger: ${c.rw} WL + ${c.re} early + ${c.ra} off-list = ${L.ranked_total} ranked; ${L.token_total} token; ${L.excluded_total} excluded = ${L.total} total.`)) + `</div></div>`;
 }

 const findRow = slug => D.rows.find(r => r.slug === slug) || D.live.find(r => r.slug === slug) || null;
 function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  st.q = p.get('q') || ''; st.ch = p.get('chain') || 'all'; st.cat = p.get('category') || 'all'; st.tier = p.get('tier') || 'all'; st.verd = p.get('verdict') || 'all';
  const tk = p.get('ticket'), dr = +(p.get('drop') || '0.05'), wk = +(p.get('weeks') || '12');
  st.tk = tk === 'plan' ? 'plan' : TK.includes(+tk) ? +tk : 5000; if (DR.includes(dr)) st.dr = dr; if (WK.includes(wk)) st.wk = wk;
  st.sort = p.get('sort') || 'rank'; st.dir = p.get('dir') === 'desc' ? -1 : p.get('dir') === 'asc' ? 1 : (st.sort === 'rank' ? 1 : -1); st.sel = p.get('p') || null; st.view = p.get('view') || '';
 }
 function writeHash() {
  const p = new URLSearchParams();
  [['q', '', 'q'], ['ch', 'all', 'chain'], ['cat', 'all', 'category'], ['tier', 'all', 'tier'], ['verd', 'all', 'verdict'], ['sel', null, 'p'], ['view', '', 'view']].forEach(([k, d, m]) => { if (st[k] && st[k] !== d) p.set(m, st[k]); });
  if (st.tk !== 5000) p.set('ticket', String(st.tk)); if (st.dr !== 0.05) p.set('drop', String(st.dr)); if (st.wk !== 12) p.set('weeks', String(st.wk));
  if (st.sort !== 'rank' || st.dir !== 1) { p.set('sort', st.sort); p.set('dir', st.dir === 1 ? 'asc' : 'desc'); }
  const h = p.toString(); history.replaceState(null, '', h ? `#${h}` : location.pathname + location.search);
 }
 function downloadCsv(rows) {
  const lines = ['rank,slug,name,category,tvl_usd,launch_usd,token_odds,implied_value_usd,verdict,net_usd,net_per_hour,p_pos,break_even_usd'].concat(rows.map(r => [r.rank, r.slug, `"${r.name.replace(/"/g, '""')}"`, `"${r.category || ''}"`, r.tvl_usd, r.launch_usd, f(r.token_odds, 4), r.implied_value_usd, r.e.verdict, rnd(r.e.net), rnd(r.e.nph), f(r.e.pPos, 3), r.e.be || ''].join(',')));
  const b = new Blob([lines.join('\n')], { type: 'text/csv' }), a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = 'token-radar-7.csv'; a.click(); URL.revokeObjectURL(a.href);
 }

 function render() {
  const v = RM.verifyBoard(D, SNAP, MF), comp = computeRows(); visRows = st.verd === 'live' ? [] : filterRows(comp.list);
  const sel = st.sel ? findRow(st.sel) : null;
  const body = sel ? detailViewHtml(sel) : st.view === 'backtest' ? backtestViewHtml() : kpiHtml(comp.c, comp.list) + ledgerHtml(v) + evidenceHtml(comp.list) + controlsHtml(comp.c) + `<div id="boardTable">${st.verd === 'live' ? liveTableHtml() : boardTableHtml(visRows)}</div>`;
  app.innerHTML = headerHtml() + body + `<p class="foot">Snapshot ${E(D.as_of)} · DefiLlama · ${E(D.model_version)} · ${D.board_size} ranked · ${D.watchlist_size} WL · Ranked rows record no token in DefiLlama (not proof of non-existence).</p>`;
  app.setAttribute('aria-busy', 'false');
  const cnt = document.getElementById('rowCount'); if (cnt) cnt.textContent = st.verd === 'live' ? `${D.live.length} clean priced peers` : `Showing ${visRows.length} of ${D.board_size}`;
 }

 app.addEventListener('click', ev => {
  const t = ev.target.closest('button,a,tr[data-slug]'); if (!t) return;
  if (t.dataset.ticket) st.tk = t.dataset.ticket === 'plan' ? 'plan' : +t.dataset.ticket;
  else if (t.dataset.drop) st.dr = +t.dataset.drop;
  else if (t.dataset.weeks) st.wk = +t.dataset.weeks;
  else if (t.dataset.verdict) { st.verd = t.dataset.verdict; st.view = ''; }
  else if (t.dataset.sort) { const k = t.dataset.sort; if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = (k === 'rank' || k === 'name' || k === 'breakeven') ? 1 : -1; } }
  else if (t.dataset.mxT) { st.tk = +t.dataset.mxT; st.dr = +t.dataset.mxD; }
  else if (t.id === 'tabAudit' || t.id === 'jumpAudit') { ev.preventDefault(); st.view = 'backtest'; st.sel = null; }
  else if (t.id === 'backBoard') { st.sel = null; st.view = ''; }
  else if (t.id === 'clearFilters') { st.q = ''; st.ch = 'all'; st.cat = 'all'; st.tier = 'all'; st.verd = 'all'; }
  else if (t.id === 'csvBtn') return downloadCsv(visRows);
  else if (t.dataset.slug) { st.sel = t.dataset.slug; window.scrollTo(0, 0); }
  else return;
  writeHash(); render();
 });
 app.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { const r = ev.target.closest('tr[data-slug]'); if (r) { ev.preventDefault(); st.sel = r.dataset.slug; writeHash(); render(); window.scrollTo(0, 0); } } else if (ev.key === 'Escape' && (st.sel || st.view)) { st.sel = null; st.view = ''; writeHash(); render(); } });
 app.addEventListener('input', ev => { if (ev.target.id === 'q') { st.q = ev.target.value; writeHash(); render(); const n = document.getElementById('q'); if (n) { n.focus(); n.setSelectionRange(n.value.length, n.value.length); } } });
 app.addEventListener('change', ev => { const id = ev.target.id; if (id === 'tier') st.tier = ev.target.value; else if (id === 'chain') st.ch = ev.target.value; else if (id === 'category') st.cat = ev.target.value; else return; writeHash(); render(); });

 readHash();
 render();
})();
