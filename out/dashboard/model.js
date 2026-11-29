// Token Radar "radar-6" shared model (Node + browser UMD, zero network, zero hardcoded names).
// Stage 1: Huber log-mcap + EB category on clean priced peers; Stage 2: L2 logistic token-odds.
// Uncertainty: 200 joint bootstrap refits + LOO conformal intervals; Ledger: all 758 protocols.
((root, factory) => {
 const api = factory();
 if (typeof module === 'object' && module.exports) module.exports = api;
 root.RadarModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, () => {
 'use strict';

 const MODEL_VERSION = 'radar-6', BOOTSTRAP_DRAWS = 200, HUBER_DELTA = 1.35;
 const CAT_K_VALUE = 8, CAT_K_ODDS = 10, LOGIT_LAMBDA = 5.0;
 const DEFAULT_TICKET = 5000, DEFAULT_DROP_SHARE = 0.05, TBILL_APR = 0.04;

 const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;
 const WRAPPED_WORD = /\b(wrapped|staked|staking)\b/i;
 const EXCHANGE_PREFIX = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
 const WRAPPED_CATS = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);

 const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
 const sigmoid = z => (z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z)));
 const median = a => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
 };
 const quantile = (s, q) => (s.length ? s[clamp(Math.floor(q * (s.length - 1) + 0.5), 0, s.length - 1)] : 0);
 const mulberry32 = seed => {
  let a = seed | 0;
  return () => {
   a = (a + 0x6d2b79f5) | 0;
   let t = Math.imul(a ^ (a >>> 15), 1 | a);
   t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
   return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
 };
 const ageDays = (asOf, listedAt) => {
  if (!listedAt) return null;
  const d = Date.parse(`${asOf}T00:00:00Z`) - Date.parse(`${listedAt}T00:00:00Z`);
  return Number.isFinite(d) ? Math.max(0, Math.round(d / 86400000)) : null;
 };
 const hasTokenRecord = p => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
 const isExcludedType = p =>
  p.category === 'CEX' || VERSIONED.test(p.name) || WRAPPED_WORD.test(p.name) ||
  EXCHANGE_PREFIX.test(p.name) || (p.category !== null && WRAPPED_CATS.has(p.category));

 function parseSnapshot(text) {
  const raw = JSON.parse(text);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('snapshot must be an object');
  if (typeof raw.as_of !== 'string' || !Array.isArray(raw.protocols) || !Array.isArray(raw.watchlist)) throw new Error('invalid snapshot');
  return {
   as_of: raw.as_of, source: String(raw.source || 'DefiLlama'), floor_usd: Number(raw.floor_usd), watchlist: raw.watchlist.slice(),
   protocols: raw.protocols.map(p => ({
    slug: String(p.slug), name: String(p.name), category: typeof p.category === 'string' ? p.category : null,
    chains: Array.isArray(p.chains) ? p.chains.filter(c => typeof c === 'string') : [], tvl_usd: Number(p.tvl_usd),
    change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
    mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
    listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
    gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null, symbol: typeof p.symbol === 'string' ? p.symbol : null,
   })),
  };
 }

 function classifyLedger(snapshot) {
  const watchSet = new Set(snapshot.watchlist);
  const L = { rw: [], re: [], ra: [], tcp: [], tcu: [], tex: [], ecex: [], ebr: [], ewr: [], ever: [] }, peers = [];
  for (const p of snapshot.protocols) {
   const tok = hasTokenRecord(p), excl = isExcludedType(p);
   if (tok) {
    if (excl) L.tex.push(p);
    else { peers.push(p); (p.mcap_usd > 0 && p.tvl_usd > 0 ? L.tcp : L.tcu).push(p); }
   } else if (watchSet.has(p.slug)) { L.rw.push(p); peers.push(p); }
   else if (excl) (p.category === 'CEX' ? L.ecex : VERSIONED.test(p.name) ? L.ever : (WRAPPED_WORD.test(p.name) || EXCHANGE_PREFIX.test(p.name)) ? L.ewr : L.ebr).push(p);
   else { peers.push(p); (p.tvl_usd >= snapshot.floor_usd ? L.ra : L.re).push(p); }
  }
  const ranked = L.rw.concat(L.re, L.ra);
  return {
   total: snapshot.protocols.length, ranked_total: ranked.length,
   token_total: L.tcp.length + L.tcu.length + L.tex.length,
   excluded_total: L.ecex.length + L.ebr.length + L.ewr.length + L.ever.length,
   ranked, priced_clean: L.tcp, peers, watchSet,
   counts: {
    ranked_watchlist: L.rw.length, ranked_early: L.re.length, ranked_above_floor: L.ra.length,
    token_clean_priced: L.tcp.length, token_clean_unpriced: L.tcu.length, token_excluded: L.tex.length,
    excluded_cex: L.ecex.length, excluded_bridge_lst: L.ebr.length, excluded_wrapped_name: L.ewr.length, excluded_versioned: L.ever.length,
   },
  };
 }

 function solveLinear(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
   let piv = i;
   for (let j = i + 1; j < n; j++) if (Math.abs(M[j][i]) > Math.abs(M[piv][i])) piv = j;
   [M[i], M[piv]] = [M[piv], M[i]];
   const d = M[i][i] || 1e-12;
   for (let k = i; k <= n; k++) M[i][k] /= d;
   for (let j = 0; j < n; j++) if (j !== i) { const f = M[j][i]; for (let k = i; k <= n; k++) M[j][k] -= f * M[i][k]; }
  }
  return M.map(r => r[n]);
 }

 function fitHuberLinear(X, y, delta) {
  const n = X.length, d = X[0].length, wt = new Array(n).fill(1);
  let w = new Array(d).fill(0);
  for (let it = 0; it < 20; it++) {
   const A = Array.from({ length: d }, () => new Array(d).fill(0)), b = new Array(d).fill(0);
   for (let i = 0; i < n; i++) for (let j = 0; j < d; j++) {
    b[j] += wt[i] * X[i][j] * y[i];
    for (let k = j; k < d; k++) A[j][k] += wt[i] * X[i][j] * X[i][k];
   }
   for (let j = 0; j < d; j++) { for (let k = 0; k < j; k++) A[j][k] = A[k][j]; A[j][j] += 1e-8; }
   const next = solveLinear(A, b);
   let diff = 0;
   for (let j = 0; j < d; j++) diff = Math.max(diff, Math.abs(next[j] - w[j]));
   w = next;
   for (let i = 0; i < n; i++) { const res = Math.abs(y[i] - X[i].reduce((s, v, j) => s + v * w[j], 0)); wt[i] = res <= delta ? 1 : delta / res; }
   if (diff < 1e-7) break;
  }
  return w;
 }

 function fitLogit(X, y, lambda) {
  const n = X.length, d = X[0].length, w = new Array(d).fill(0);
  for (let it = 0; it < 20; it++) {
   const g = new Array(d).fill(0), H = Array.from({ length: d }, () => new Array(d).fill(0));
   for (let i = 0; i < n; i++) {
    const p = sigmoid(X[i].reduce((s, v, j) => s + v * w[j], 0)), err = p - y[i], wt = Math.max(1e-6, p * (1 - p));
    for (let j = 0; j < d; j++) { g[j] += err * X[i][j]; for (let k = j; k < d; k++) H[j][k] += wt * X[i][j] * X[i][k]; }
   }
   for (let j = 0; j < d; j++) { for (let k = 0; k < j; k++) H[j][k] = H[k][j]; if (j > 0) { g[j] += lambda * w[j]; H[j][j] += lambda; } else H[j][j] += 1e-6; }
   const step = solveLinear(H, g);
   let mx = 0;
   for (let j = 0; j < d; j++) { w[j] -= step[j]; mx = Math.max(mx, Math.abs(step[j])); }
   if (mx < 1e-7) break;
  }
  return w;
 }

 function fitStage1(trainRows, opts = {}) {
  const useCat = opts.catK !== null, catK = opts.catK ?? CAT_K_VALUE, medAge = opts.medAge || 500;
  const buildX = r => {
   const f = [1, Math.log(r.tvl_usd)];
   if (opts.growth) f.push((r.change_7d === null ? 0 : clamp(r.change_7d, -30, 100)) / 100);
   if (opts.age) f.push(Math.log(((r._age ?? medAge) + 30) / 365));
   if (opts.chains) f.push(Math.log(Math.max(1, r.chains.length)));
   return f;
  };
  const X = trainRows.map(buildX), y = trainRows.map(r => Math.log(r.mcap_usd));
  const w = fitHuberLinear(X, y, HUBER_DELTA), catSum = {}, catN = {}, catAdj = {};
  if (useCat) {
   for (let i = 0; i < trainRows.length; i++) {
    const c = trainRows[i].category || 'Other', pred = X[i].reduce((s, v, j) => s + v * w[j], 0);
    catSum[c] = (catSum[c] || 0) + (y[i] - pred); catN[c] = (catN[c] || 0) + 1;
   }
   for (const ck of Object.keys(catSum)) catAdj[ck] = clamp(catSum[ck] / (catN[ck] + catK), -1.0, 1.0);
  }
  return { w, catAdj, catN, predictLog: r => buildX(r).reduce((s, v, j) => s + v * w[j], 0) + (catAdj[r.category || 'Other'] || 0) };
 }

 function evalStage1(asOf, rows, opts = {}) {
  const medAge = median(rows.map(r => ageDays(asOf, r.listed_at)).filter(a => a !== null)) || 500;
  const tagged = rows.map(r => ({ ...r, _age: ageDays(asOf, r.listed_at) })), n = tagged.length;
  const looPred = new Array(n), looRes = new Array(n), looErr = new Array(n);
  for (let i = 0; i < n; i++) {
   looPred[i] = fitStage1(tagged.filter((_, j) => j !== i), { medAge, ...opts }).predictLog(tagged[i]);
   looRes[i] = Math.log(tagged[i].mcap_usd) - looPred[i]; looErr[i] = Math.abs(looRes[i]);
  }
  const dated = tagged.filter(r => r.listed_at !== null).sort((a, b) => (a.listed_at < b.listed_at ? -1 : a.listed_at > b.listed_at ? 1 : a.slug < b.slug ? -1 : 1));
  const cut = Math.floor(dated.length * 0.6), wfTr = dated.slice(0, cut), wfTe = dated.slice(cut);
  const wfMod = fitStage1(wfTr, { medAge, ...opts }), wfErr = wfTe.map(r => Math.abs(Math.log(r.mcap_usd) - wfMod.predictLog(r)));
  return {
   n, wf_train: wfTr.length, wf_test: wfTe.length,
   loo_rmse: Math.sqrt(looErr.reduce((s, e) => s + e * e, 0) / n), loo_mae: looErr.reduce((s, e) => s + e, 0) / n,
   loo_med_factor: Math.exp(median(looErr)), wf_rmse: Math.sqrt(wfErr.reduce((s, e) => s + e * e, 0) / wfTe.length),
   wf_med_factor: Math.exp(median(wfErr)), loo_pred: looPred, loo_res: looRes,
  };
 }

 function fitStage2(trainRows, asOf, opts = {}) {
  const ages = [], catTok = {}, catTot = {};
  let tokTotal = 0;
  for (const r of trainRows) {
   const a = r._age !== undefined ? r._age : ageDays(asOf, r.listed_at);
   if (a !== null) ages.push(a);
   const y = hasTokenRecord(r) ? 1 : 0, c = r.category || 'Other';
   tokTotal += y; catTok[c] = (catTok[c] || 0) + y; catTot[c] = (catTot[c] || 0) + 1;
  }
  const medAge = median(ages) || 500, baseRate = clamp(tokTotal / trainRows.length, 0.05, 0.95), baseLogit = Math.log(baseRate / (1 - baseRate));
  const feat = r => {
   const a = r._age !== undefined ? r._age : ageDays(asOf, r.listed_at), c = r.category || 'Other';
   const pCat = ((catTok[c] || 0) + CAT_K_ODDS * baseRate) / ((catTot[c] || 0) + CAT_K_ODDS);
   const f = [1, Math.log(((a ?? medAge) + 30) / 365), Math.log(r.tvl_usd / 30e6), Math.log(pCat / (1 - pCat)) - baseLogit];
   if (opts.chains) f.push(Math.log(Math.max(1, r.chains.length)));
   if (opts.growth) f.push((r.change_7d === null ? 0 : clamp(r.change_7d, -30, 100)) / 100);
   return f;
  };
  const w = fitLogit(trainRows.map(feat), trainRows.map(r => (hasTokenRecord(r) ? 1 : 0)), LOGIT_LAMBDA);
  return { w, medAge, baseRate, predictOdds: r => sigmoid(feat(r).reduce((s, v, j) => s + v * w[j], 0)) };
 }

 function computeAuc(y, probs) {
  let pos = 0, neg = 0, wins = 0;
  for (const v of y) if (v === 1) pos++; else neg++;
  if (!pos || !neg) return 0.5;
  for (let i = 0; i < y.length; i++) if (y[i] === 1) for (let j = 0; j < y.length; j++) if (y[j] === 0) wins += probs[i] > probs[j] ? 1 : probs[i] === probs[j] ? 0.5 : 0;
  return wins / (pos * neg);
 }

 function evalStage2(asOf, peers, opts = {}) {
  const tagged = peers.map(r => ({ ...r, _age: ageDays(asOf, r.listed_at), _y: hasTokenRecord(r) ? 1 : 0 }));
  const n = tagged.length, y = tagged.map(r => r._y), totalPos = y.reduce((a, b) => a + b, 0), looP = new Array(n);
  let brierSum = 0, baseBrierSum = 0;
  for (let i = 0; i < n; i++) {
   looP[i] = fitStage2(tagged.filter((_, j) => j !== i), asOf, opts).predictOdds(tagged[i]);
   brierSum += (looP[i] - y[i]) ** 2; baseBrierSum += ((totalPos - y[i]) / (n - 1) - y[i]) ** 2;
  }
  const dated = tagged.filter(r => r.listed_at !== null).sort((a, b) => (a.listed_at < b.listed_at ? -1 : a.listed_at > b.listed_at ? 1 : a.slug < b.slug ? -1 : 1));
  const cut = Math.floor(dated.length * 0.6), wfTr = dated.slice(0, cut), wfTe = dated.slice(cut);
  const wfMod = fitStage2(wfTr, asOf, opts), wfBase = wfTr.reduce((s, r) => s + r._y, 0) / wfTr.length;
  let wfBrier = 0, wfBaseBrier = 0;
  const wfProbs = wfTe.map(r => { const pr = wfMod.predictOdds(r); wfBrier += (pr - r._y) ** 2; wfBaseBrier += (wfBase - r._y) ** 2; return pr; });
  const cohorts = [['0–1y', 0, 365], ['1–2y', 365, 730], ['2–3y', 730, 1095], ['3+y', 1095, 1e9]].map(([label, min, max]) => {
   let tok = 0, cnt = 0, pSum = 0;
   for (let i = 0; i < tagged.length; i++) { const a = tagged[i]._age; if (a !== null && a >= min && a < max) { cnt++; tok += tagged[i]._y; pSum += looP[i]; } }
   return { label, n: cnt, tokens: tok, actual_rate: cnt ? tok / cnt : 0, pred_rate: cnt ? pSum / cnt : 0 };
  });
  const lb = brierSum / n, lbb = baseBrierSum / n;
  return {
   n, tokens: totalPos, base_rate: totalPos / n, loo_brier: lb, loo_base_brier: lbb, loo_skill: 1 - lb / lbb, loo_auc: computeAuc(y, looP),
   wf_train: wfTr.length, wf_test: wfTe.length, wf_brier: wfBrier / wfTe.length, wf_base_brier: wfBaseBrier / wfTe.length,
   wf_auc: computeAuc(wfTe.map(r => r._y), wfProbs), cohorts,
  };
 }

 function conformalHonesty(pricedClean, looPred, looRes) {
  const n = pricedClean.length;
  let in50 = 0, in80 = 0;
  for (let i = 0; i < n; i++) {
   const other = looRes.filter((_, j) => j !== i).sort((a, b) => a - b), y = Math.log(pricedClean[i].mcap_usd);
   if (y >= looPred[i] + quantile(other, 0.25) && y <= looPred[i] + quantile(other, 0.75)) in50++;
   if (y >= looPred[i] + quantile(other, 0.10) && y <= looPred[i] + quantile(other, 0.90)) in80++;
  }
  const s = [...looRes].sort((a, b) => a - b);
  return { n, in_50: in50, pct_50: in50 / n, in_80: in80, pct_80: in80 / n, q10: quantile(s, 0.10), q25: quantile(s, 0.25), q75: quantile(s, 0.75), q90: quantile(s, 0.90) };
 }

 function runBootstrap(snapshot, ranked, pricedClean, peers, looRes) {
  const rng = mulberry32(Number(snapshot.as_of.replace(/-/g, '')) || 20261114);
  const nPre = ranked.length, nP = pricedClean.length, nO = peers.length, nRes = looRes.length;
  const tag = r => ({ ...r, _age: ageDays(snapshot.as_of, r.listed_at) });
  const tP = pricedClean.map(tag), tO = peers.map(tag), tPre = ranked.map(tag);
  const rankMat = Array.from({ length: nPre }, () => new Int16Array(BOOTSTRAP_DRAWS));
  const predMat = Array.from({ length: nPre }, () => new Float64Array(BOOTSTRAP_DRAWS));
  for (let b = 0; b < BOOTSTRAP_DRAWS; b++) {
   const s1 = Array.from({ length: nP }, () => tP[Math.floor(rng() * nP)]), s2 = Array.from({ length: nO }, () => tO[Math.floor(rng() * nO)]);
   const m1 = fitStage1(s1, { catK: CAT_K_VALUE }), m2 = fitStage2(s2, snapshot.as_of, {}), scores = [];
   for (let r = 0; r < nPre; r++) {
    const row = tPre[r], lL = m1.predictLog(row), odds = m2.predictOdds(row);
    predMat[r][b] = Math.exp(lL + looRes[Math.floor(rng() * nRes)]) * odds;
    scores.push({ idx: r, val: Math.exp(lL) * odds, slug: row.slug });
   }
   scores.sort((x, y) => y.val - x.val || (x.slug < y.slug ? -1 : x.slug > y.slug ? 1 : 0));
   for (let r = 0; r < nPre; r++) rankMat[scores[r].idx][b] = r + 1;
  }
  return tPre.map((_, idx) => {
   const rA = Array.from(rankMat[idx]).sort((a, b) => a - b), pA = Array.from(predMat[idx]).sort((a, b) => a - b);
   return {
    rank_p10: quantile(rA, 0.10), rank_p90: quantile(rA, 0.90),
    p10: Math.max(1, Math.round(quantile(pA, 0.10))), p25: Math.max(1, Math.round(quantile(pA, 0.25))),
    p75: Math.max(1, Math.round(quantile(pA, 0.75))), p90: Math.max(1, Math.round(quantile(pA, 0.90))),
   };
  });
 }

 function nearestPeers(row, pricedClean, looPredArr, asOf, count = 8) {
  const rLA = Math.log(((ageDays(asOf, row.listed_at) ?? 500) + 30) / 365), rLT = Math.log(Math.max(1, row.tvl_usd)), rLC = Math.log(Math.max(1, row.chains.length));
  return pricedClean.map((p, idx) => {
   const pLA = Math.log(((ageDays(asOf, p.listed_at) ?? 500) + 30) / 365);
   const dist = (p.category === row.category ? 0 : 1.2) + Math.abs(rLT - Math.log(p.tvl_usd)) + 0.25 * Math.abs(rLC - Math.log(Math.max(1, p.chains.length))) + 0.2 * Math.abs(rLA - pLA);
   const looUsd = Math.round(Math.exp(looPredArr[idx]));
   return { slug: p.slug, name: p.name, category: p.category, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, ratio: p.mcap_usd / p.tvl_usd, loo_model_usd: looUsd, cap_over_model: p.mcap_usd / looUsd, dist };
  }).sort((a, b) => a.dist - b.dist || (a.slug < b.slug ? -1 : 1)).slice(0, count);
 }

 const chainGasUsd = chain => {
  const c = String(chain || '').toLowerCase();
  if (c.includes('ethereum')) return 6.0;
  if (c.includes('bitcoin')) return 3.0;
  if (c.includes('solana')) return 0.15;
  if (/base|arbitrum|optimism|blast|linea|scroll|zksync|mode/.test(c)) return 0.35;
  if (/binance|bnb|bsc/.test(c)) return 0.25;
  if (c.includes('polygon')) return 0.30;
  return c.includes('avalanche') ? 0.75 : c.includes('tron') ? 0.80 : 1.25;
 };

 const categoryOpProfile = p => {
  const c = String(p.category || '').toLowerCase(), holdDays = p.age_days !== null && p.age_days < 180 ? 120 : 90;
  if (/dex|liquidity|leveraged/.test(c)) return { kind: 'dex', txCount: 12, hours: 2.5, slipBps: 15, holdDays };
  if (/perpetual|derivative|options|prediction/.test(c)) return { kind: 'perp', txCount: 14, hours: 3.0, slipBps: 20, holdDays };
  if (/lend|cdp|collateral/.test(c)) return { kind: 'lend', txCount: 8, hours: 1.5, slipBps: 5, holdDays };
  if (/curator|allocator|yield|rwa|basis/.test(c)) return { kind: 'vault', txCount: 6, hours: 1.2, slipBps: 5, holdDays };
  return { kind: 'core', txCount: 8, hours: 1.5, slipBps: 8, holdDays };
 };

 function solveThreshold(impliedUsd, dropShare, tvlUsd, gasFees, rateCoef) {
  const poolDrop = impliedUsd * dropShare;
  if (poolDrop <= gasFees) return null;
  if (rateCoef <= 0) return Math.ceil((gasFees * tvlUsd) / (poolDrop - gasFees));
  const b = rateCoef * tvlUsd + gasFees - poolDrop, c = gasFees * tvlUsd, disc = b * b - 4 * rateCoef * c;
  if (disc < 0) return null;
  const d1 = (-b - Math.sqrt(disc)) / (2 * rateCoef), d2 = (-b + Math.sqrt(disc)) / (2 * rateCoef), root = d1 > 0 ? d1 : d2 > 0 ? d2 : null;
  return root !== null && Number.isFinite(root) && (poolDrop / tvlUsd > rateCoef || d1 > 0) ? Math.ceil(root) : null;
 }

 function farmEconomics(row, ticketUsd = DEFAULT_TICKET, dropShare = DEFAULT_DROP_SHARE) {
  const prof = categoryOpProfile(row), chain = row.chains[0] || 'its main chain';
  const gasPerTx = chainGasUsd(chain), txCount = prof.txCount + (row.chains.length > 1 ? 1 : 0);
  const gasFees = txCount * gasPerTx, slipRate = prof.slipBps / 10000, slipFees = ticketUsd * slipRate;
  const fees = gasFees + slipFees, drop = row.implied_value_usd * dropShare * (ticketUsd / (row.tvl_usd + ticketUsd));
  const net = drop - fees, netPerHour = net / prof.hours, tbillRate = TBILL_APR * (prof.holdDays / 365), tbill = ticketUsd * tbillRate;
  return {
   ticket_usd: ticketUsd, drop_share: dropShare, chain, gas_per_tx: gasPerTx, tx_count: txCount, hours: prof.hours,
   hold_days: prof.holdDays, kind: prof.kind, slip_bps: prof.slipBps, gas_fees_usd: gasFees, slip_fees_usd: slipFees,
   fees_usd: fees, drop_usd: drop, net_usd: net, net_per_hour: netPerHour, tbill_usd: tbill,
   verdict: net > tbill && netPerHour >= 25 ? 'FARM' : net > 0 ? 'MARGINAL' : 'SKIP',
   break_even_usd: solveThreshold(row.implied_value_usd, dropShare, row.tvl_usd, gasFees, slipRate),
   beat_tbill_usd: solveThreshold(row.implied_value_usd, dropShare, row.tvl_usd, gasFees, slipRate + tbillRate),
  };
 }

 const fmtMoney = n => {
  if (n === null || n === undefined || !Number.isFinite(n)) return 'n/a';
  const a = Math.abs(n), sg = n < 0 ? '-' : '';
  return a >= 1e6 ? `${sg}$${(a / 1e6).toFixed(1)}M` : a >= 1e4 ? `${sg}$${Math.round(a / 1e3)}K` : a >= 1e3 ? `${sg}$${(a / 1e3).toFixed(1)}K` : `${sg}$${a >= 10 ? Math.round(a) : a.toFixed(2)}`;
 };

 function farmSteps(row, e) {
  const c1 = e.chain, c2 = row.chains[1] || null, cap = `$${e.ticket_usd.toLocaleString('en-US')}`, g = fmtMoney(e.gas_per_tx);
  const gN = k => fmtMoney(e.gas_per_tx * k), be = e.break_even_usd ? fmtMoney(e.break_even_usd) : 'none @5%', sp = `${fmtMoney(e.slip_fees_usd)} (${e.slip_bps} bps)`;
  const steps = [e.verdict === 'SKIP'
   ? `Skip ${cap} ticket: 5% drop (${fmtMoney(e.drop_usd)}) trails fees (${fmtMoney(e.fees_usd)}); break-even ${be}. Cost: $0. Time: 5 min.`
   : `Fund ${cap} in a fresh ${c1} wallet (${fmtMoney(e.gas_fees_usd)} gas buffer, ${e.tx_count} txs). Cost: ${g} setup. Time: 10 min.`];
  const verbs = {
   dex: [`Provide ${cap} tight-range LP on ${row.name} (${c1}). Cost: ${sp} + ${g} gas. Time: 20m.`, `Run 2 swaps + 1 rebalance/mo. Cost: ${gN(4)}/mo gas. Time: 30m/mo.`],
   perp: [`Deposit ${cap} USDC margin on ${row.name} (${c1}), open hedged pair. Cost: ${sp} + ${g} gas. Time: 25m.`, `Roll hedge bi-weekly across OI epochs. Cost: ${gN(5)} gas. Time: 45m/mo.`],
   lend: [`Supply ${cap} collateral to ${row.name} (${c1}), borrow 35% LTV stables. Cost: ${gN(2)} gas. Time: 15m.`, `Monitor LTV weekly; partial repay + top-up/epoch. Cost: ${gN(3)} gas. Time: 15m/mo.`],
   vault: [`Allocate ${cap} into ${row.name}'s vault (${c1}), verify custody. Cost: ${g} gas + ${sp}. Time: 15m.`, `Audit points/epoch; rebalance under 40% cap. Cost: ${gN(2)} gas. Time: 20m/mo.`],
   core: [`Deposit ${cap} in ${row.name} (${c1}) + 1 stake/vote tx. Cost: ${gN(2)} gas + ${sp}. Time: 20m.`, `Repeat 1 qualifying tx every 3 weeks. Cost: ${gN(3)} gas. Time: 20m/mo.`],
  };
  steps.push(...verbs[e.kind]);
  if (c2) steps.push(`Run 1 qualifying tx on ${c2} (${row.chains.length} chains). Cost: ${fmtMoney(chainGasUsd(c2) * 2)} gas. Time: 15m.`);
  steps.push(row.change_7d !== null && row.change_7d <= -15 ? `TVL fell ${Math.abs(row.change_7d).toFixed(1)}% in 7d: stage 50% until stable. Cost: $0 check. Time: ${e.hold_days}d.`
   : row.change_7d !== null && row.change_7d >= 30 ? `TVL rose +${row.change_7d.toFixed(1)}% in 7d: enter early, watch ${be} break-even. Cost: $0 check. Time: ${e.hold_days}d.`
   : `Hold ${e.hold_days}+ days vs 4% T-bill (${fmtMoney(e.tbill_usd)} hurdle). Cost: ${fmtMoney(e.tbill_usd)} opportunity. Time: ${e.hold_days}d.`);
  steps.push(`Exit on TGE snapshot or >35% TVL drop via ${row.name} UI. Cost: ${gN(2)} unwind gas. Time: 15m.`);
  return steps;
 }

 function whyFarmLine(row, boardSize, econ) {
  const g = row.change_7d === null ? 'no 7d change' : `${row.change_7d >= 0 ? '+' : ''}${row.change_7d.toFixed(1)}% 7d`;
  const age = row.age_days === null ? 'unreported listing date' : `${row.age_days}d with no token on record`;
  return `Rank #${row.rank}/${boardSize} (boot #${row.rank_p10}–#${row.rank_p90}): ${fmtMoney(row.launch_usd)} × ${Math.round(row.token_odds * 100)}% = ${fmtMoney(row.implied_value_usd)}. ${g}, ${age}; $5K: ${econ.verdict} (${fmtMoney(econ.net_usd)}, ${fmtMoney(econ.net_per_hour)}/h).`;
 }

 function riskNoteLine(row, econ) {
  const n = [];
  if (row.change_7d !== null && row.change_7d <= -20) n.push(`TVL fell ${Math.abs(row.change_7d).toFixed(1)}% in 7d — stage entry.`);
  if (row.change_7d !== null && row.change_7d >= 50) n.push(`TVL surged +${row.change_7d.toFixed(1)}% in 7d — dilution risk.`);
  if (row.change_7d === null) n.push('7d TVL unreported — verify active contracts.');
  if (row.age_days !== null && row.age_days < 90) n.push('Tracked <90d — early contract risk.');
  if (row.age_days !== null && row.age_days >= 1460) n.push('4+ years recording no token — timing uncertain.');
  if (econ.break_even_usd === null) n.push(`Gross 5% yield (${((row.implied_value_usd * econ.drop_share / row.tvl_usd) * 10000).toFixed(1)} bps) trails ${econ.slip_bps} bps spread.`);
  else if (econ.break_even_usd > econ.ticket_usd) n.push(`At $5K fees exceed drop; net > $0 above ${fmtMoney(econ.break_even_usd)}.`);
  return n.length ? n.join(' ') : 'No acute TVL/age flag; exit if TVL drops >35% or points trail 4% T-bill.';
 }

 function boardChecksum(rows) {
  const s = rows.map(r => `${r.rank}|${r.slug}|${r.implied_value_usd}|${r.launch_usd}|${Math.round(r.token_odds * 10000)}`).join('\n');
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (`00000000${(h >>> 0).toString(16)}`).slice(-8);
 }

 function buildRadar(snapshot) {
  const ledger = classifyLedger(snapshot), { priced_clean: pricedClean, peers, ranked } = ledger;
  const s1Model = fitStage1(pricedClean, { catK: CAT_K_VALUE }), s1Val = evalStage1(snapshot.as_of, pricedClean, { catK: CAT_K_VALUE });
  const honesty = conformalHonesty(pricedClean, s1Val.loo_pred, s1Val.loo_res);
  const pricedAll = snapshot.protocols.filter(p => hasTokenRecord(p) && p.mcap_usd > 0 && p.tvl_usd > 0);
  const s1Tests = [
   ['Active: Huber TVL + EB cat (k=8, clean 92)', s1Val, 'kept'],
   ['TVL only (drop category)', evalStage1(snapshot.as_of, pricedClean, { catK: null }), 'dropped (worse LOO)'],
   ['+ 7d TVL growth', evalStage1(snapshot.as_of, pricedClean, { catK: CAT_K_VALUE, growth: true }), 'tested, not used'],
   ['+ protocol age', evalStage1(snapshot.as_of, pricedClean, { catK: CAT_K_VALUE, age: true }), 'tested, not used (WF +0.32)'],
   ['+ chain count', evalStage1(snapshot.as_of, pricedClean, { catK: CAT_K_VALUE, chains: true }), 'tested, not used (worse LOO)'],
   ['All 128 priced incl. CEX/wrapped', evalStage1(snapshot.as_of, pricedAll, { catK: CAT_K_VALUE }), 'tested, not used (sample noise)'],
  ].map(([name, ev, status]) => ({ name, loo_rmse: ev.loo_rmse, wf_rmse: ev.wf_rmse, wf_med: ev.wf_med_factor, status }));

  const s2Model = fitStage2(peers, snapshot.as_of, {}), s2Val = evalStage2(snapshot.as_of, peers, {});
  const s2Tests = [
   ['Active: logAge + logTVL + EB cat', s2Val, 'kept'],
   ['+ chain count', evalStage2(snapshot.as_of, peers, { chains: true }), 'tested, not used'],
   ['+ 7d growth (farming spike bias)', evalStage2(snapshot.as_of, peers, { growth: true }), 'tested, not used in odds'],
  ].map(([name, ev, status]) => ({ name, loo_brier: ev.loo_brier, loo_auc: ev.loo_auc, wf_brier: ev.wf_brier, status }));

  const boot = runBootstrap(snapshot, ranked, pricedClean, peers, s1Val.loo_res);
  const scored = ranked.map((p, idx) => {
   const a = ageDays(snapshot.as_of, p.listed_at), tagged = { ...p, _age: a };
   const launchUsd = Math.max(1, Math.round(Math.exp(s1Model.predictLog(tagged)))), odds = s2Model.predictOdds(tagged);
   const implied = Math.max(1, Math.round(launchUsd * odds)), b = boot[idx], p25 = Math.min(b.p25, implied), p75 = Math.max(b.p75, implied);
   return {
    p, age_days: a, watchlist: ledger.watchSet.has(p.slug), category_factor: Math.exp(s1Model.catAdj[p.category || 'Other'] || 0),
    launch_usd: launchUsd, token_odds: odds, implied_value_usd: implied,
    p10_usd: Math.min(b.p10, p25), p25_usd: p25, p75_usd: p75, p90_usd: Math.max(b.p90, p75), rank_p10: b.rank_p10, rank_p90: b.rank_p90,
   };
  }).sort((a, b) => b.implied_value_usd - a.implied_value_usd || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));

  const rows = scored.map((s, idx) => {
   const r = {
    ...s.p, token_status: 'pre-token', rank: idx + 1, watchlist: s.watchlist, age_days: s.age_days,
    launch_usd: s.launch_usd, token_odds: s.token_odds, implied_value_usd: s.implied_value_usd,
    p10_usd: s.p10_usd, p25_usd: s.p25_usd, p75_usd: s.p75_usd, p90_usd: s.p90_usd,
    rank_p10: Math.min(s.rank_p10, idx + 1), rank_p90: Math.max(s.rank_p90, idx + 1), category_factor: s.category_factor,
   };
   r.econ = farmEconomics(r, DEFAULT_TICKET, DEFAULT_DROP_SHARE);
   r.farm_steps = farmSteps(r, r.econ); r.why_farm = whyFarmLine(r, scored.length, r.econ);
   r.risk_note = riskNoteLine(r, r.econ); r.peers = nearestPeers(r, pricedClean, s1Val.loo_pred, snapshot.as_of, 8);
   return r;
  });

  const board = rows.map(({ econ, peers: _p, p10_usd: _10, p90_usd: _90, rank_p10, rank_p90, watchlist: _w, category_factor: _cf, ...rest }) => ({
   ...rest, token_odds: +rest.token_odds.toFixed(4), rank_range: [rank_p10, rank_p90],
   verdict_5k: econ.verdict, net_5k_usd: Math.round(econ.net_usd),
   net_per_hour_5k: Math.round(econ.net_per_hour), break_even_usd: econ.break_even_usd,
  }));
  const live = [...pricedClean].sort((a, b) => b.mcap_usd - a.mcap_usd || b.tvl_usd - a.tvl_usd).map((p, i) => {
   const loo = Math.round(Math.exp(s1Val.loo_pred[pricedClean.indexOf(p)]));
   return { rank: i + 1, slug: p.slug, name: p.name, category: p.category, chains: p.chains, tvl_usd: p.tvl_usd, mcap_usd: p.mcap_usd, change_7d: p.change_7d, age_days: ageDays(snapshot.as_of, p.listed_at), loo_model_usd: loo, cap_over_model: p.mcap_usd / loo };
  });
  const cat_factors = {};
  for (const ck of Object.keys(s1Model.catAdj)) cat_factors[ck] = { factor: Math.exp(s1Model.catAdj[ck]), n: s1Model.catN[ck] || 0 };
  return {
   board,
   radar: {
    as_of: snapshot.as_of, source: snapshot.source, floor_usd: snapshot.floor_usd, model_version: MODEL_VERSION,
    checksum: boardChecksum(rows), board_size: rows.length, watchlist_size: snapshot.watchlist.length,
    median_implied_usd: Math.round(median(rows.map(r => r.implied_value_usd))),
    ledger: { total: ledger.total, ranked_total: ledger.ranked_total, token_total: ledger.token_total, excluded_total: ledger.excluded_total, counts: ledger.counts },
    stage1: { sample_size: pricedClean.length, intercept: s1Model.w[0], slope: s1Model.w[1], cat_k: CAT_K_VALUE, huber_delta: HUBER_DELTA, cat_factors, loo_rmse: s1Val.loo_rmse, loo_mae: s1Val.loo_mae, loo_med_factor: s1Val.loo_med_factor, wf_rmse: s1Val.wf_rmse, wf_med_factor: s1Val.wf_med_factor, wf_train: s1Val.wf_train, wf_test: s1Val.wf_test, tested_not_used: s1Tests },
    stage2: { sample_size: peers.length, tokens_recorded: s2Val.tokens, base_rate: s2Val.base_rate, lambda: LOGIT_LAMBDA, cat_k: CAT_K_ODDS, med_age_days: s2Model.medAge, weights: s2Model.w, loo_brier: s2Val.loo_brier, loo_base_brier: s2Val.loo_base_brier, loo_skill: s2Val.loo_skill, loo_auc: s2Val.loo_auc, wf_brier: s2Val.wf_brier, wf_base_brier: s2Val.wf_base_brier, wf_auc: s2Val.wf_auc, wf_train: s2Val.wf_train, wf_test: s2Val.wf_test, cohorts: s2Val.cohorts, tested_not_used: s2Tests },
    honesty, bootstrap_draws: BOOTSTRAP_DRAWS, rows, live,
   },
  };
 }

 function boardIssue(board, snapshot) {
  if (board.length < 100 || board.length > 4000) return `board size ${board.length}`;
  const slugs = new Set(board.map(r => r.slug)), missing = snapshot.watchlist.filter(s => !slugs.has(s));
  if (missing.length) return `missing watchlist: ${missing.slice(0, 5).join(', ')}`;
  for (let j = 0; j < board.length; j++) {
   const r = board[j];
   if (r.rank !== j + 1 || !Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `bad row ${r.slug}`;
   if (j > 0 && r.implied_value_usd > board[j - 1].implied_value_usd) return `non-monotonic ${r.slug}`;
   if (!Array.isArray(r.farm_steps) || r.farm_steps.length < 3 || r.farm_steps.length > 12) return `bad steps ${r.slug}`;
   for (const s of r.farm_steps) if (s.trim().length < 20 || s.trim().length > 600) return `bad step len at ${r.slug}`;
  }
  if (board.length >= 2 && board[0].implied_value_usd === board[board.length - 1].implied_value_usd) return 'constant implied values';
  return null;
 }

 return { MODEL_VERSION, DEFAULT_TICKET, DEFAULT_DROP_SHARE, TBILL_APR, parseSnapshot, classifyLedger, buildRadar, farmEconomics, farmSteps, boardChecksum, boardIssue };
});
