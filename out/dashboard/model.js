// Token Radar "radar-7" shared model (Node + browser UMD, zero network, zero hardcoded names).
// Stage 1: Huber log-mcap/TVL size curve; Stage 2: Conditional survival odds (ln(1+years),
// EB category, TVL, 7d growth); Triple-gate validation + expanding cohort backtest;
// Distributional payoff economics (200 draws, CRRA CE $/hr) + 9-step costed farm plans.
((r, f) => { const a = f(); if (typeof module === 'object' && module.exports) module.exports = a; r.RadarModel = a; })(typeof globalThis !== 'undefined' ? globalThis : window, () => {
 'use strict';

 const MODEL_VERSION = 'radar-7', BOOTSTRAP_DRAWS = 200, SIGN_BOOT_DRAWS = 100, HUBER_DELTA = 1.35;
 const CAT_K_ODDS = 12, LOGIT_LAMBDA = 4.0, DEFAULT_TICKET = 5000, DEFAULT_DROP_SHARE = 0.05, DEFAULT_WEEKS = 12, TBILL_APR = 0.04;
 const VER = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/, WRP = /\b(wrapped|staked|staking)\b/i, EXP = /^(Binance|Coinbase|Bybit|Kraken|Bitget|OKX|Bitfinex|Gemini)\b/i;
 const WCAT = new Set(['Bridge', 'Canonical Bridge', 'Liquid Staking', 'Liquid Restaking', 'Restaked BTC']);
 const CHAIN_COSTS = [['ethereum', 'Ethereum', 4.5, 5.0], ['bitcoin', 'Bitcoin', 2.5, 3.5], ['solana', 'Solana', 0.05, 0.5], ['base|arbitrum|optimism|blast|linea|scroll|zksync|mode|ink|monad|plasma|manta|world|katana|unichain|hyperliquid|plume|flare|sui', 'L2 / Alt-L1', 0.10, 1.0], ['binance|bnb|bsc|polygon', 'BNB / Polygon', 0.15, 1.0]].map(([match, label, gas, withdraw]) => ({ match, label, gas, withdraw })), DEFAULT_CHAIN_COST = { label: 'Other L1', gas: 0.40, withdraw: 1.5 };
 const CATEGORY_PROFILES = [['dex', 'DEX / LP', /dex|liquidity|leveraged/, 3, 1.0, 2, 3.2, 12], ['perp', 'Perps / Deriv', /perpetual|derivative|options|prediction/, 3, 1.5, 2, 3.8, 15], ['lend', 'Lending / CDP', /lend|cdp|collateral/, 2, 0.5, 2, 2.2, 2], ['vault', 'Vault / RWA', /curator|allocator|yield|rwa|basis|staking/, 2, 0.5, 2, 2.0, 2]].map(([kind, label, match, setupTx, wkTx, exitTx, hrs, slipBps]) => ({ kind, label, match, setupTx, wkTx, exitTx, hrs, slipBps })), DEFAULT_PROFILE = { kind: 'core', label: 'Core', setupTx: 2, wkTx: 0.5, exitTx: 2, hrs: 2.4, slipBps: 4 };

 const { log: ln, exp, abs, round: rnd, sqrt, max, min, floor, ceil } = Math;
 const mk = (n, fn) => Array.from({ length: n }, fn), zA = (n, v = 0) => new Array(n).fill(v), clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x), sig = z => (z >= 0 ? 1 / (1 + exp(-z)) : exp(z) / (1 + exp(z)));
 const med = a => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
 const qtl = (s, q) => (s.length ? s[clamp(floor(q * (s.length - 1) + 0.5), 0, s.length - 1)] : 0);
 const dot = (a, b) => a.reduce((s, v, j) => s + v * b[j], 0);
 const rng32 = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
 const ageD = (aO, d0) => { if (!d0) return null; const d = Date.parse(`${aO}T00:00:00Z`) - Date.parse(`${d0}T00:00:00Z`); return Number.isFinite(d) ? max(0, rnd(d / 86400000)) : null; };
 const hasTok = p => p.mcap_usd !== null || p.gecko_id !== null || p.symbol !== null;
 const isExcl = p => p.category === 'CEX' || VER.test(p.name) || WRP.test(p.name) || EXP.test(p.name) || (p.category !== null && WCAT.has(p.category));
 const bySlug = (a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
 const byChron = (a, b) => (a.listed_at < b.listed_at ? -1 : a.listed_at > b.listed_at ? 1 : a.slug < b.slug ? -1 : 1);

 function deterministicPlacebo(slug) {
  let h=2166136261;for(let i=0;i<slug.length;i++){h^=slug.charCodeAt(i);h=Math.imul(h,16777619);}
  return ((h>>>0)/4294967296-0.5)*2;
 }

 function parseSnapshot(text) {
  const r=JSON.parse(text),num=v=>(typeof v==='number'&&Number.isFinite(v)?v:null),str=v=>(typeof v==='string'?v:null);
  if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.as_of!=='string'||!Array.isArray(r.protocols)||!Array.isArray(r.watchlist))throw new Error('invalid snapshot');
  return {as_of:r.as_of,source:String(r.source||'DefiLlama'),floor_usd:+r.floor_usd,watchlist:r.watchlist.slice(),protocols:r.protocols.map(p=>({slug:String(p.slug),name:String(p.name),category:str(p.category),chains:Array.isArray(p.chains)?p.chains.filter(c=>typeof c==='string'):[],tvl_usd:+p.tvl_usd,change_7d:num(p.change_7d),mcap_usd:num(p.mcap_usd),listed_at:str(p.listed_at),gecko_id:str(p.gecko_id),symbol:str(p.symbol)}))};
 }

 function classifyLedger(snap) {
  const watchSet=new Set(snap.watchlist),peers=[],L={},counts={};
  for(const k of ['rw','re','ra','tcp','tcu','tex','ecex','ebr','ewr','ever'])L[k]=[];
  for(const p of snap.protocols){
   const tok=hasTok(p),ex=isExcl(p);
   if(tok){if(ex)L.tex.push(p);else{peers.push(p);(p.mcap_usd>0&&p.tvl_usd>0?L.tcp:L.tcu).push(p);}}
   else if(watchSet.has(p.slug)){L.rw.push(p);peers.push(p);}
   else if(ex)(p.category==='CEX'?L.ecex:VER.test(p.name)?L.ever:(WRP.test(p.name)||EXP.test(p.name))?L.ewr:L.ebr).push(p);
   else{peers.push(p);(p.tvl_usd>=snap.floor_usd?L.ra:L.re).push(p);}
  }
  for(const k in L)counts[k]=L[k].length;
  const ranked=L.rw.concat(L.re,L.ra);
  return {total:snap.protocols.length,ranked_total:ranked.length,token_total:counts.tcp+counts.tcu+counts.tex,excluded_total:counts.ecex+counts.ebr+counts.ewr+counts.ever,ranked,priced_clean:L.tcp,peers,watchSet,counts};
 }

 function solveLin(A, b) {
  const n=b.length,M=A.map((r,i)=>[...r,b[i]]);
  for(let i=0;i<n;i++){
   let p=i;for(let j=i+1;j<n;j++)if(abs(M[j][i])>abs(M[p][i]))p=j;
   [M[i],M[p]]=[M[p],M[i]];const d=M[i][i]||1e-12;for(let k=i;k<=n;k++)M[i][k]/=d;
   for(let j=0;j<n;j++)if(j!==i){const f=M[j][i];for(let k=i;k<=n;k++)M[j][k]-=f*M[i][k];}
  }
  return M.map(r=>r[n]);
 }

 function fitHuber(X, y, delta) {
  const n=X.length,d=X[0].length,wt=zA(n,1);let w=zA(d);
  for(let it=0;it<25;it++){
   const A=mk(d,()=>zA(d)),b=zA(d);
   for(let i=0;i<n;i++)for(let j=0;j<d;j++){b[j]+=wt[i]*X[i][j]*y[i];for(let k=j;k<d;k++)A[j][k]+=wt[i]*X[i][j]*X[i][k];}
   for(let j=0;j<d;j++){for(let k=0;k<j;k++)A[j][k]=A[k][j];A[j][j]+=1e-8;}
   const nx=solveLin(A,b);let df=0;for(let j=0;j<d;j++)df=max(df,abs(nx[j]-w[j]));w=nx;
   for(let i=0;i<n;i++){const r=abs(y[i]-dot(X[i],w));wt[i]=r<=delta?1:delta/r;}
   if(df<1e-8)break;
  }
  return w;
 }

 function fitLogit(X, y, lam) {
  const n=X.length,d=X[0].length,w=zA(d);
  for(let it=0;it<25;it++){
   const g=zA(d),H=mk(d,()=>zA(d));
   for(let i=0;i<n;i++){const p=sig(dot(X[i],w)),e=p-y[i],wt=max(1e-6,p*(1-p));for(let j=0;j<d;j++){g[j]+=e*X[i][j];for(let k=j;k<d;k++)H[j][k]+=wt*X[i][j]*X[i][k];}}
   for(let j=0;j<d;j++){for(let k=0;k<j;k++)H[j][k]=H[k][j];if(j>0){g[j]+=lam*w[j];H[j][j]+=lam;}else H[j][j]+=1e-6;}
   const st=solveLin(H,g);let mx=0;for(let j=0;j<d;j++){w[j]-=st[j];mx=max(mx,abs(st[j]));}
   if(mx<1e-8)break;
  }
  return w;
 }

 function fitLaunchValue(rows, o = {}) {
  const mA=o.medAge||500,uS=o.size!==false;
  const bX=r=>{
   const f=[1];if(uS)f.push(ln(r.tvl_usd/1e8));if(o.growth)f.push(clamp(r.change_7d??0,-40,100)/100);
   if(o.age)f.push(ln(((r._age??mA)+30)/365));if(o.chains)f.push(ln(max(1,r.chains.length)));
   if(o.placebo)f.push(r._noise??deterministicPlacebo(r.slug));return f;
  };
  const X=rows.map(bX),y=rows.map(r=>ln(r.mcap_usd/r.tvl_usd)),w=fitHuber(X,y,HUBER_DELTA),cA={};
  if(o.catK){
   const cS={},cN={};for(let i=0;i<rows.length;i++){const c=rows[i].category||'Other';cS[c]=(cS[c]||0)+(y[i]-dot(X[i],w));cN[c]=(cN[c]||0)+1;}
   for(const k of Object.keys(cS))cA[k]=clamp(cS[k]/(cN[k]+o.catK),-0.8,0.8);
  }
  return {w,predictLogMcap:r=>ln(r.tvl_usd)+dot(bX(r),w)+(cA[r.category||'Other']||0)};
 }

 function fitTokenCurve(rows, asOf, o = {}) {
  const ageFn=o.ageFn||(y=>ln(1+y)),ages=[],cT={},cN={};let tok=0;
  const tg=rows.map(r=>{const a=r._age!==undefined?r._age:ageD(asOf,r.listed_at),y=hasTok(r)?1:0,c=r.category||'Other';if(a!==null)ages.push(a);tok+=y;cT[c]=(cT[c]||0)+y;cN[c]=(cN[c]||0)+1;return{r,a,y};});
  const medAgeDays=med(ages)||558,baseRate=clamp(tok/rows.length,0.05,0.95),baseL=ln(baseRate/(1-baseRate));
  const bF=(r,yO,gO,aK)=>{
   const a=aK!==undefined?aK:(r._age!==undefined?r._age:ageD(asOf,r.listed_at)),yrs=yO!==undefined?yO:(a!==null?a:medAgeDays)/365,c=r.category||'Other';
   const pC=((cT[c]||0)+CAT_K_ODDS*baseRate)/((cN[c]||0)+CAT_K_ODDS),f=[1];
   if(o.age!==false)f.push(ageFn(yrs));if(o.cat)f.push(ln(pC/(1-pC))-baseL);if(o.tvl)f.push(ln(r.tvl_usd/1e8));
   if(o.growth)f.push(clamp(gO!==undefined?gO:(r.change_7d??0),-40,100)/100);
   if(o.chains)f.push(ln(max(1,r.chains.length)));if(o.placebo)f.push(r._noise??deterministicPlacebo(r.slug));return f;
  };
  const w=fitLogit(tg.map(x=>bF(x.r,undefined,undefined,x.a)),tg.map(x=>x.y),LOGIT_LAMBDA);
  return {w,medAgeDays,baseRate,predictAt:(r,yO,gO)=>sig(dot(bF(r,yO,gO),w))};
 }

 function conditionalLaunchOdds(curve, row, maxY) {
  const yN=(row.age_days!==null?row.age_days:curve.medAgeDays)/365, sNow=curve.predictAt(row,yN,row.change_7d??0), sCeil=curve.predictAt(row,max(maxY,yN+1),0);
  return { s_now:sNow, s_ceil:sCeil, token_odds:clamp((max(sCeil,sNow+0.02)-sNow)/max(0.05,1-sNow),0.08,0.92), yrs_now:yN };
 }

 function bootSign(rows, fitFn, getC) {
  const fv=getC(fitFn(rows)), fs=fv>=0?1:-1, rng=rng32(20261114); let same=0;
  for(let b=0;b<SIGN_BOOT_DRAWS;b++) if((getC(fitFn(mk(rows.length,()=>rows[floor(rng()*rows.length)])))>=0?1:-1)===fs) same++;
  return (same/SIGN_BOOT_DRAWS)*100;
 }

 function evalS1(tP, o) {
  const mA=med(tP.map(r=>r._age).filter(a=>a!==null))||500, n=tP.length, looP=zA(n), looR=zA(n), looE=zA(n);
  for(let i=0;i<n;i++){looP[i]=fitLaunchValue(tP.filter((_,j)=>j!==i),{medAge:mA,...o}).predictLogMcap(tP[i]);looR[i]=ln(tP[i].mcap_usd)-looP[i];looE[i]=abs(looR[i]);}
  const dt=tP.filter(r=>r.listed_at!==null).sort(byChron), cut=floor(dt.length*0.6), wfTr=dt.slice(0,cut), wfTe=dt.slice(cut);
  const wfM=fitLaunchValue(wfTr,{medAge:mA,...o}), wfP=wfTe.map(r=>wfM.predictLogMcap(r)), wfE=wfTe.map((r,i)=>abs(ln(r.mcap_usd)-wfP[i]));
  return { loo_rmse:sqrt(looE.reduce((s,e)=>s+e*e,0)/n), loo_med:exp(med(looE)), wf_rmse:sqrt(wfE.reduce((s,e)=>s+e*e,0)/wfTe.length), wf_med:exp(med(wfE)), loo_pred:looP, loo_res:looR, wf_tr_res:wfTr.map(r=>ln(r.mcap_usd)-wfM.predictLogMcap(r)), wf_pred:wfP, wf_te:wfTe, sign:o.catK?null:bootSign(tP,s=>fitLaunchValue(s,{medAge:mA,...o}),m=>m.w[m.w.length-1]) };
 }

 function evalS2(asOf, tD, o) {
  const sr=[...tD].sort(bySlug), n=sr.length, cvP=zA(n); let b10=0,ba10=0,r10=0,wfB=0,wfBa=0,wfR=0;
  for(let f=0;f<10;f++){const m=fitTokenCurve(sr.filter((_,i)=>i%10!==f),asOf,o);for(let i=0;i<n;i++)if(i%10===f){const r=sr[i],p=m.predictAt(r);cvP[i]=p;b10+=(p-r._y)**2;ba10+=(m.baseRate-r._y)**2;if((p>=0.5?1:0)===r._y)r10++;}}
  const ch=[...tD].sort(byChron), cut=floor(ch.length*0.6), wfTr=ch.slice(0,cut), wfTe=ch.slice(cut), wfM=fitTokenCurve(wfTr,asOf,o);
  for(const r of wfTe){const p=wfM.predictAt(r);wfB+=(p-r._y)**2;wfBa+=(wfM.baseRate-r._y)**2;if((p>=0.5?1:0)===r._y)wfR++;}
  return { cv_brier:b10/n, cv_base:ba10/n, cv_acc:r10/n, wf_brier:wfB/wfTe.length, wf_base:wfBa/wfTe.length, wf_acc:wfR/wfTe.length, cv_probs:cvP, sorted:sr, sign:bootSign(tD,s=>fitTokenCurve(s,asOf,o),m=>m.w[m.w.length-1]) };
 }

 function conformalHonesty(pC, s1) {
  const n=pC.length, {loo_pred:lp,loo_res:lr,wf_tr_res:tr,wf_pred:wp,wf_te:te}=s1; let in50=0,in80=0,w50=0,w80=0;
  const hit=(y,p,s)=>[y>=p+qtl(s,0.25)&&y<=p+qtl(s,0.75),y>=p+qtl(s,0.10)&&y<=p+qtl(s,0.90)];
  for(let i=0;i<n;i++){const [a,b]=hit(ln(pC[i].mcap_usd),lp[i],lr.filter((_,j)=>j!==i).sort((x,y)=>x-y));if(a)in50++;if(b)in80++;}
  const sTr=[...tr].sort((a,b)=>a-b);
  for(let i=0;i<te.length;i++){const [a,b]=hit(ln(te[i].mcap_usd),wp[i],sTr);if(a)w50++;if(b)w80++;}
  return { n, in_50:in50, pct_50:in50/n, in_80:in80, pct_80:in80/n, wf_n:te.length, wf_pct_50:w50/te.length, wf_pct_80:w80/te.length };
 }

 function runDualValidation(snap, pC, dPeers) {
  const tP=pC.map(r=>({...r,_age:ageD(snap.as_of,r.listed_at),_noise:deterministicPlacebo(r.slug)})), tD=dPeers.map(r=>({...r,_age:ageD(snap.as_of,r.listed_at),_y:hasTok(r)?1:0,_noise:deterministicPlacebo(r.slug)}));
  const s1L=[['Flat multiple',{size:false},'baseline'],['+ Size ln(TVL/$100M)',{size:true},'kept'],['+ Category EB (k=32)',{size:true,catK:32},'dropped (WF)'],['+ 7d TVL growth',{size:true,growth:true},'dropped (both)'],['+ Protocol age',{size:true,age:true},'dropped (both)'],['+ Chain count',{size:true,chains:true},'dropped (med)'],['+ Placebo noise',{size:true,placebo:true},'placebo rejected']]
   .map(([name,o,status])=>{const e=evalS1(tP,o);return {name,ev:e,loo_med:e.loo_med,wf_med:e.wf_med,sign:e.sign,status};});
  const b2={age:true,cat:true,tvl:true,growth:true};
  const s2L=[['Base rate',{age:false},'baseline'],['+ Age ln(1 + years)',{age:true},'kept'],['+ Category EB (k=12)',{age:true,cat:true},'kept'],['+ TVL ln(TVL/$100M)',{age:true,cat:true,tvl:true},'kept'],['+ 7d TVL growth',b2,'kept'],['+ Chain count',{...b2,chains:true},'dropped (both)'],['+ Placebo noise',{...b2,placebo:true},'placebo rejected']]
   .map(([name,o,status])=>{const e=evalS2(snap.as_of,tD,o);return {name,ev:e,cv_brier:e.cv_brier,wf_brier:e.wf_brier,sign:e.sign,status};});
  const s1S=s1L[1].ev, s2A=s2L[4].ev;
  const ageShapes=[['ln(1 + years) [active]',y=>ln(1+y)],['Linear years',y=>y],['ln((days + 30) / 365)',y=>ln(y+30/365)]].map(([name,ageFn])=>{const e=evalS2(snap.as_of,tD,{...b2,ageFn});return {name,cv_brier:e.cv_brier,wf_brier:e.wf_brier,cv_acc:e.cv_acc,wf_acc:e.wf_acc};});
  const cohortsAge=[['0–6m',0,180],['6–12m',180,365],['1–2y',365,730],['2–3y',730,1095],['3–4y',1095,1460],['4y+',1460,1e9]].map(([label,mn,mx])=>{
   let tok=0,cnt=0,pS=0;for(let i=0;i<s2A.sorted.length;i++){const a=s2A.sorted[i]._age;if(a>=mn&&a<mx){cnt++;tok+=s2A.sorted[i]._y;pS+=s2A.cv_probs[i];}}
   return {label,n:cnt,tokens:tok,actual_rate:cnt?tok/cnt:0,pred_rate:cnt?pS/cnt:0};
  });
  return { s1_active:s1S, s1_ladder:s1L.map(({ev:_e,...x})=>x), s2_active:s2A, s2_ladder:s2L.map(({ev:_e,...x})=>x), age_shapes:ageShapes, cohorts_age:cohortsAge, honesty:conformalHonesty(pC,s1S) };
 }

 function runCohortBacktest(pC) {
  const dated=pC.filter(r=>r.listed_at!==null).sort(byChron), all=[];
  const cohorts=['2024','2025','2026'].map(yr=>{
   const tr=dated.filter(r=>r.listed_at.slice(0,4)<yr), te=dated.filter(r=>r.listed_at.slice(0,4)===yr), m=fitLaunchValue(tr,{size:true});
   const tR=tr.map(r=>ln(r.mcap_usd)-m.predictLogMcap(r)).sort((a,b)=>a-b), q10=qtl(tR,0.10), q25=qtl(tR,0.25), q75=qtl(tR,0.75), q90=qtl(tR,0.90);
   let in50=0,in80=0,sq=0;
   const rows=te.map(r=>{
    const lp=m.predictLogMcap(r), pred=rnd(exp(lp)), err=ln(r.mcap_usd)-lp, absE=abs(err), h50=err>=q25&&err<=q75, h80=err>=q10&&err<=q90;
    if(h50)in50++;if(h80)in80++;sq+=err*err;
    const rec={slug:r.slug,name:r.name,category:r.category||'Other',listed_at:r.listed_at,tvl_usd:r.tvl_usd,pred_usd:pred,mcap_usd:r.mcap_usd,ratio:r.mcap_usd/pred,abs_err:absE,in_80:h80};
    all.push(rec);return rec;
   });
   const byE=[...rows].sort((a,b)=>a.abs_err-b.abs_err);
   return {year:yr,train_n:tr.length,test_n:te.length,rmse:sqrt(sq/te.length),med_miss:exp(med(rows.map(x=>x.abs_err))),in_50:in50,in_80:in80,closest:byE[0],worst:byE[byE.length-1]};
  });
  const sA=[...all].sort((a,b)=>a.abs_err-b.abs_err||bySlug(a,b));
  return { dated_total:dated.length, heldout_total:all.length, cohorts, closest_hits:sA.slice(0,5), worst_misses:sA.slice(-5).reverse() };
 }

 function runJointBootstrap(snap, ranked, pC, dP, looRes, maxY) {
  const rng=rng32(Number(snap.as_of.replace(/-/g,''))||20261114), nPre=ranked.length, nP=pC.length, nD=dP.length, nR=looRes.length;
  const tag=r=>({...r,_age:ageD(snap.as_of,r.listed_at)}), tP=pC.map(tag), tD=dP.map(tag), tPre=ranked.map(tag);
  const rM=mk(nPre,()=>new Int16Array(BOOTSTRAP_DRAWS)), pM=mk(nPre,()=>new Float64Array(BOOTSTRAP_DRAWS));
  for(let b=0;b<BOOTSTRAP_DRAWS;b++){
   const m1=fitLaunchValue(mk(nP,()=>tP[floor(rng()*nP)]),{size:true}), m2=fitTokenCurve(mk(nD,()=>tD[floor(rng()*nD)]),snap.as_of,{age:true,cat:true,tvl:true,growth:true}), sc=[];
   for(let r=0;r<nPre;r++){const row=tPre[r],lL=m1.predictLogMcap(row),od=conditionalLaunchOdds(m2,{...row,age_days:row._age},maxY).token_odds;pM[r][b]=exp(lL+looRes[floor(rng()*nR)])*od;sc.push({idx:r,val:exp(lL)*od,slug:row.slug});}
   sc.sort((x,y)=>y.val-x.val||bySlug(x,y));
   for(let r=0;r<nPre;r++) rM[sc[r].idx][b]=r+1;
  }
  return tPre.map((_,i)=>{
   const rA=Array.from(rM[i]).sort((a,b)=>a-b), dr=Array.from(pM[i]).sort((a,b)=>a-b);
   return {rank_p10:qtl(rA,0.10),rank_p90:qtl(rA,0.90),p10:max(1,rnd(qtl(dr,0.10))),p25:max(1,rnd(qtl(dr,0.25))),p75:max(1,rnd(qtl(dr,0.75))),p90:max(1,rnd(qtl(dr,0.90))),draws_implied:dr};
  });
 }

 function nearestPeers(row, pC, looP, asOf, count = 8) {
  const rLA=ln(((ageD(asOf,row.listed_at)??558)+30)/365), rLT=ln(max(1,row.tvl_usd)), rLC=ln(max(1,row.chains.length));
  return pC.map((p,i)=>{
   const pLA=ln(((ageD(asOf,p.listed_at)??558)+30)/365), loo=rnd(exp(looP[i]));
   return {slug:p.slug,name:p.name,category:p.category,tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,ratio:p.mcap_usd/p.tvl_usd,loo_model_usd:loo,cap_over_model:p.mcap_usd/loo,dist:(p.category===row.category?0:1.2)+abs(rLT-ln(p.tvl_usd))+0.25*abs(rLC-ln(max(1,p.chains.length)))+0.2*abs(rLA-pLA)};
  }).sort((a,b)=>a.dist-b.dist||bySlug(a,b)).slice(0,count);
 }

 const chainCost = ch => CHAIN_COSTS.find(r => new RegExp(r.match).test(String(ch || '').toLowerCase())) || DEFAULT_CHAIN_COST;
 const catProfile = cat => CATEGORY_PROFILES.find(r => r.match.test(String(cat || '').toLowerCase())) || DEFAULT_PROFILE;

 function solveThresh(imp, dSh, tvl, fixF, rC) {
  const pool=imp*dSh;if(pool<=fixF)return null;if(rC<=0)return ceil((fixF*tvl)/(pool-fixF));
  const b=rC*tvl+fixF-pool,c=fixF*tvl,d=b*b-4*rC*c;if(d<0)return null;
  const d1=(-b-sqrt(d))/(2*rC),d2=(-b+sqrt(d))/(2*rC),rt=d1>0?d1:d2>0?d2:null;
  return rt!==null&&Number.isFinite(rt)&&(pool/tvl>rC||d1>0)?ceil(rt):null;
 }

 function farmEconomics(row, tkMode = DEFAULT_TICKET, dSh = DEFAULT_DROP_SHARE, wks = DEFAULT_WEEKS) {
  const dep=tkMode==='plan'?clamp(rnd((row.tvl_usd*0.0002)/500)*500,1000,20000):+tkMode,chain=row.chains[0]||'Ethereum',cc=chainCost(chain),pr=catProfile(row.category);
  const exTx=row.chains.length>1?2:0,txs=rnd(pr.setupTx+pr.wkTx*wks+pr.exitTx+exTx),gasF=txs*cc.gas,wdF=cc.withdraw,sR=pr.slipBps/10000,slipF=dep*sR,fees=gasF+wdF+slipF;
  const sh=dep/(row.tvl_usd+dep),drop=row.implied_value_usd*dSh*sh,net=drop-fees,hrs=+(pr.hrs*(wks/12)).toFixed(1),nph=net/hrs,tR=TBILL_APR*((wks*7)/365),tbill=dep*tR;
  const draws=row.draws_implied||[row.implied_value_usd],dN=new Array(draws.length);let nPos=0,nTb=0,lU=0;
  for(let i=0;i<draws.length;i++){const dn=draws[i]*dSh*sh-fees;dN[i]=dn;if(dn>0)nPos++;if(dn>tbill)nTb++;lU+=ln(max(0.01,(dep+dn)/dep));}
  dN.sort((a,b)=>a-b);const ceNet=dep*(exp(lU/draws.length)-1),pPos=nPos/draws.length;
  return {dep,dSh,wks,chain,gasTx:cc.gas,txs,exTx,suTx:pr.setupTx,exT:pr.exitTx,hrs,kind:pr.kind,slipBps:pr.slipBps,gasF,wdF,slipF,fees,drop,net,nph,tbill,pPos,pTb:nTb/draws.length,net25:qtl(dN,0.25),net75:qtl(dN,0.75),ceNet,ceph:ceNet/hrs,verdict:net>tbill&&nph>=25&&pPos>=0.50?'FARM':net>0?'MARGINAL':'SKIP',be:solveThresh(row.implied_value_usd,dSh,row.tvl_usd,gasF+wdF,sR),btb:solveThresh(row.implied_value_usd,dSh,row.tvl_usd,gasF+wdF,sR+tR),beDrop:row.implied_value_usd*sh>0?(fees/(row.implied_value_usd*sh))*100:null,beOdds:row.launch_usd*dSh*sh>0?(fees/(row.launch_usd*dSh*sh))*100:null,exitTvl:rnd(row.tvl_usd*0.70)};
 }

 const f$ = n => (n == null || !Number.isFinite(n) ? 'n/a' : `${n < 0 ? '-' : ''}$${abs(n) >= 1e6 ? `${(abs(n) / 1e6).toFixed(1)}M` : abs(n) >= 1e4 ? `${rnd(abs(n) / 1e3)}K` : abs(n) >= 1e3 ? `${(abs(n) / 1e3).toFixed(1)}K` : abs(n) >= 10 ? rnd(abs(n)) : abs(n).toFixed(2)}`);

 function buildFarmPlan(row, e) {
  const c1 = e.chain, c2 = row.chains[1] || null, dep = `$${e.dep.toLocaleString('en-US')}`, pct = ((e.dep / (row.tvl_usd + e.dep)) * 100).toFixed(4);
  const gN = k => f$(e.gasTx * k), sp = `${f$(e.slipF)} (${e.slipBps}bps)`, be = e.be ? f$(e.be) : '—', wkTx = max(1, e.txs - e.suTx - e.exT - e.exTx);
  const core = { dex: `CORE: Supply ${dep} (${pct}% TVL) LP on ${row.name} (${c1})+swap. Cost: ${sp}+${gN(e.suTx)}. Time: 25m.`, perp: `CORE: Post ${dep} (${pct}% TVL) margin on ${row.name} (${c1}), hedged. Cost: ${sp}+${gN(e.suTx)}. Time: 30m.`, lend: `CORE: Supply ${dep} (${pct}% TVL) on ${row.name} (${c1}), 35% LTV. Cost: ${sp}+${gN(e.suTx)}. Time: 20m.`, vault: `CORE: Deposit ${dep} (${pct}% TVL) in ${row.name} vault (${c1}). Cost: ${sp}+${gN(e.suTx)}. Time: 20m.`, core: `CORE: Deposit ${dep} (${pct}% TVL) on ${row.name} (${c1})+stake. Cost: ${sp}+${gN(e.suTx)}. Time: 20m.` };
  const risk = row.change_7d !== null && row.change_7d <= -15 ? `RISK: TVL fell ${abs(row.change_7d).toFixed(1)}% 7d; stage 50/50 14d. Cost: $0. Time: 10m.` : row.change_7d !== null && row.change_7d >= 30 ? `RISK: TVL surged +${row.change_7d.toFixed(1)}% 7d; check ${be} BE. Cost: $0. Time: 10m.` : `RISK: Audit ${row.name} custody & ${row.category || 'core'} docs (${c1}). Cost: $0. Time: 10m.`;
  const depth = c2 ? `MULTI-CHAIN: Run 1 tx on ${c2} (${row.chains.length} chains). Cost: ${f$(chainCost(c2).gas * 2)} gas. Time: 15m.` : `RECEIPT: Verify points on ${row.name} after 24h (<=1.35x). Cost: $0. Time: 10m.`;
  return [`SETUP: Fund ${c1} wallet with ${f$(e.gasF)} gas (${e.txs} txs). Cost: ${gN(1)}. Time: 10m.`, `VERIFY: Open ${row.name} via slug "${row.slug}" & bookmark docs. Cost: $0. Time: 5m.`, `FUND: Withdraw ${dep} to ${c1} skipping bridges. Cost: ${f$(e.wdF)}. Time: 15m.`, risk, core[e.kind], depth, `CADENCE: Touch (${wkTx} txs/${e.wks}w, ${row.age_days === null ? 'age imputed' : `${row.age_days}d pre-token`}). Cost: ${gN(wkTx)}. Time: ${e.hrs}h.`, `EXIT: Unwind on TGE, TVL<${f$(e.exitTvl)} (-30%), or <${f$(e.tbill)} T-bill. Cost: ${gN(e.exT)}. Time: 15m.`, `LEDGER: Log hashes (${e.verdict}: EV ${f$(e.net)}, P>0 ${rnd(e.pPos * 100)}%, BE ${be}). Cost: $0. Time: 10m.`];
 }

 const whyFarm = (r, n, e) => `Rank #${r.rank}/${n} (boot #${r.rank_p10}–#${r.rank_p90}): ${f$(r.launch_usd)}×${rnd(r.token_odds * 100)}% = ${f$(r.implied_value_usd)}. $5K: ${e.verdict} (${f$(e.net)}, ${f$(e.nph)}/h).`;
 function riskNote(r, e) {
  const n = [];
  if (r.change_7d !== null && r.change_7d <= -20) n.push(`TVL fell ${abs(r.change_7d).toFixed(1)}% 7d.`); if (r.change_7d !== null && r.change_7d >= 50) n.push(`TVL surged +${r.change_7d.toFixed(1)}% 7d.`);
  if (r.change_7d === null) n.push('7d TVL unreported.'); if (r.age_days !== null && r.age_days < 90) n.push('Tracked <90d.'); if (r.age_days !== null && r.age_days >= 1460) n.push('4+ years recording no token.');
  if (e.be === null) n.push(`Gross 5% trails ${e.slipBps}bps spread.`); else if (e.be > e.dep) n.push(`Net > $0 above ${f$(e.be)}.`);
  return n.length ? n.join(' ') : `Exit below ${f$(e.exitTvl)} TVL (-30%) or behind ${f$(e.tbill)} T-bill.`;
 }

 const decomposeProtocol=(r,rad)=>({tvl_usd:r.tvl_usd,base_multiple:exp(rad.stage1.intercept),size_mult:exp(rad.stage1.slope*ln(r.tvl_usd/1e8)),launch_usd:r.launch_usd,age_years:(r.age_days!==null?r.age_days:rad.stage2.med_age_days)/365,age_imputed:r.age_imputed,s_now:r.s_now,s_ceil:r.s_ceil,token_odds:r.token_odds,implied_value_usd:r.implied_value_usd});

 function boardChecksum(rows) {
  const s=rows.map(r=>`${r.rank}|${r.slug}|${r.implied_value_usd}|${r.launch_usd}|${rnd(r.token_odds*10000)}`).join('\n');
  let h=0x811c9dc5;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,0x01000193);}
  return (`00000000${(h>>>0).toString(16)}`).slice(-8);
 }

 function verifyBoard(rad, snap, mf) {
  const rows=rad.rows,L=rad.ledger,wl=rows.filter(r=>r.watchlist).length,tot=rows.reduce((s,r)=>s+r.implied_value_usd,0);
  return {rowsOk:!mf||rows.length===mf.board_size,monoOk:rows.every((r,i)=>r.rank===i+1&&(i===0||r.implied_value_usd<=rows[i-1].implied_value_usd)),totalsOk:!mf||!mf.total_implied_usd||tot===mf.total_implied_usd,checksumOk:!mf||rad.checksum===mf.checksum,watchlistOk:wl===rad.watchlist_size,ledgerOk:L.ranked_total+L.token_total+L.excluded_total===L.total&&L.total===snap.protocols.length,total_implied_usd:tot,wl_count:wl};
 }

 function buildRadar(snap) {
  const ledger=classifyLedger(snap),{priced_clean:pC,peers,ranked}=ledger,dP=peers.filter(r=>r.listed_at!==null);
  const maxY=max(...dP.map(r=>ageD(snap.as_of,r.listed_at)||0))/365,val=runDualValidation(snap,pC,dP),bt=runCohortBacktest(pC);
  const s1M=fitLaunchValue(pC,{size:true}),s2M=fitTokenCurve(dP,snap.as_of,{age:true,cat:true,tvl:true,growth:true});
  const boot=runJointBootstrap(snap,ranked,pC,dP,val.s1_active.loo_res,maxY);

  const scored=ranked.map((p,idx)=>{
   const a=ageD(snap.as_of,p.listed_at),lUsd=max(1,rnd(exp(s1M.predictLogMcap(p)))),sv=conditionalLaunchOdds(s2M,{...p,age_days:a},maxY),imp=max(1,rnd(lUsd*sv.token_odds)),b=boot[idx],p25=min(b.p25,imp),p75=max(b.p75,imp);
   return {...p,token_status:'pre-token',age_days:a,age_imputed:a===null,watchlist:ledger.watchSet.has(p.slug),launch_usd:lUsd,s_now:sv.s_now,s_ceil:sv.s_ceil,token_odds:sv.token_odds,implied_value_usd:imp,p10_usd:min(b.p10,p25),p25_usd:p25,p75_usd:p75,p90_usd:max(b.p90,p75),rank_p10:b.rank_p10,rank_p90:b.rank_p90,draws_implied:b.draws_implied};
  }).sort((a,b)=>b.implied_value_usd-a.implied_value_usd||bySlug(a,b));

  const rows=scored.map((r,i)=>{
   r.rank=i+1;r.rank_p10=min(r.rank_p10,i+1);r.rank_p90=max(r.rank_p90,i+1);
   r.econ=farmEconomics(r,DEFAULT_TICKET,DEFAULT_DROP_SHARE,DEFAULT_WEEKS);r.farm_steps=buildFarmPlan(r,r.econ);
   r.why_farm=whyFarm(r,scored.length,r.econ);r.risk_note=riskNote(r,r.econ);r.peers=nearestPeers(r,pC,val.s1_active.loo_pred,snap.as_of,8);
   return r;
  });

  const board=rows.map(({econ:e,peers:_p,draws_implied:_d,p10_usd:_10,p90_usd:_90,rank_p10,rank_p90,watchlist:_w,age_imputed:_ai,s_now,s_ceil,...rest})=>({
   ...rest,s_now:+s_now.toFixed(4),s_ceil:+s_ceil.toFixed(4),token_odds:+rest.token_odds.toFixed(4),rank_range:[rank_p10,rank_p90],
   verdict_5k:e.verdict,net_5k_usd:rnd(e.net),net_per_hour_5k:rnd(e.nph),p_pos_5k:+e.pPos.toFixed(3),ce_per_hour_5k:rnd(e.ceph),break_even_usd:e.be,
  }));
  const live=[...pC].sort((a,b)=>b.mcap_usd-a.mcap_usd||b.tvl_usd-a.tvl_usd).map((p,i)=>{
   const loo=rnd(exp(val.s1_active.loo_pred[pC.indexOf(p)]));
   return {rank:i+1,slug:p.slug,name:p.name,category:p.category,chains:p.chains,tvl_usd:p.tvl_usd,mcap_usd:p.mcap_usd,age_days:ageD(snap.as_of,p.listed_at),loo_model_usd:loo,cap_over_model:p.mcap_usd/loo};
  });
  const und=peers.filter(r=>r.listed_at===null);

  return {
   board,
   radar: {
    as_of:snap.as_of,source:snap.source,floor_usd:snap.floor_usd,model_version:MODEL_VERSION,checksum:boardChecksum(rows),
    board_size:rows.length,watchlist_size:snap.watchlist.length,total_implied_usd:rows.reduce((s,r)=>s+r.implied_value_usd,0),median_implied_usd:rnd(med(rows.map(r=>r.implied_value_usd))),
    ledger:{total:ledger.total,ranked_total:ledger.ranked_total,token_total:ledger.token_total,excluded_total:ledger.excluded_total,counts:ledger.counts},
    stage1:{sample_size:pC.length,intercept:s1M.w[0],slope:s1M.w[1],loo_rmse:val.s1_active.loo_rmse,loo_med_factor:val.s1_active.loo_med,wf_rmse:val.s1_active.wf_rmse,wf_med_factor:val.s1_active.wf_med,ladder:val.s1_ladder},
    stage2:{sample_size:dP.length,tokens_recorded:dP.filter(hasTok).length,med_age_days:s2M.medAgeDays,max_age_years:maxY,undated_total:und.length,undated_tokens:und.filter(hasTok).length,cv_brier:val.s2_active.cv_brier,cv_base_brier:val.s2_active.cv_base,wf_brier:val.s2_active.wf_brier,wf_base_brier:val.s2_active.wf_base,ladder:val.s2_ladder,age_shapes:val.age_shapes,cohorts_age:val.cohorts_age},
    honesty:val.honesty,backtest:bt,bootstrap_draws:BOOTSTRAP_DRAWS,rows,live,
   },
  };
 }

 function boardIssue(board, snap) {
  if(board.length<100||board.length>4000)return `board size ${board.length}`;
  const slugs=new Set(board.map(r=>r.slug)),missing=snap.watchlist.filter(s=>!slugs.has(s));
  if(missing.length)return `missing watchlist: ${missing.slice(0,5).join(', ')}`;
  for(let j=0;j<board.length;j++){
   const r=board[j];
   if(r.rank!==j+1||!Number.isSafeInteger(r.implied_value_usd)||r.implied_value_usd<=0)return `bad row ${r.slug}`;
   if(j>0&&r.implied_value_usd>board[j-1].implied_value_usd)return `non-monotonic ${r.slug}`;
   if(!Array.isArray(r.farm_steps)||r.farm_steps.length<3||r.farm_steps.length>12)return `bad steps ${r.slug}`;
   for(const s of r.farm_steps)if(s.trim().length<20||s.trim().length>600)return `bad step len at ${r.slug}`;
  }
  if(board.length>=2&&board[0].implied_value_usd===board[board.length-1].implied_value_usd)return 'constant implied values';
  return null;
 }

 return { MODEL_VERSION, DEFAULT_TICKET, DEFAULT_DROP_SHARE, DEFAULT_WEEKS, TBILL_APR, CHAIN_COSTS, DEFAULT_CHAIN_COST, CATEGORY_PROFILES, DEFAULT_PROFILE, parseSnapshot, classifyLedger, deterministicPlacebo, fitLaunchValue, fitTokenCurve, conditionalLaunchOdds, runDualValidation, runCohortBacktest, runJointBootstrap, farmEconomics, buildFarmPlan, decomposeProtocol, verifyBoard, boardChecksum, boardIssue, buildRadar };
});
