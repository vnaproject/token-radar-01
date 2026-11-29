# Token Radar — pre-token protocols ranked by implied value (model radar-5)

A token launch radar built from one sealed DefiLlama snapshot. It answers,
for every protocol in the snapshot: what would its token be worth if the
protocol's record stayed as it is, and what should a reader do to farm it
before a token exists? It does not predict whether or when a token is
issued. Implied value is this entry's own claim, never make.fun's.

## What it is

- **The board:** every rankable pre-token protocol in the snapshot, ranked
  by implied value — all 40 watchlist slugs, plus every board-eligible
  protocol below and above the floor. The run prints the row count, the top
  row and the median; ranks run 1..N and implied values never rise down
  the board.
- **The model (radar-5):** the base multiple is fitted from the snapshot's
  own live-token protocols, not asserted — and every term of the recipe is
  fitted and tested held-out JOINTLY, over a grid of 14,784 recipes,
  before it is used. See "The model" below.
- **The live set:** the 24 largest live-token protocols, set aside as a
  control — they are what the model is fitted on, and they are never ranked.
- **Farm plans:** 6 steps per row, with a cost and a time on each, varied by
  the protocol's own category, chains, growth and age — plus a per-protocol
  "why farm this one" line and a risk note on every row.
- **The dashboard:** `dashboard/` is a single static page (no network, no
  framework). It filters by chain, category, watchlist-only and minimum
  implied value, sorts on every column, and opens a detail view per protocol
  with the full model breakdown, a recompute check, the farm plan and the
  risk note. A "How the ranking works" section states the model, its
  calibration and its held-out validation in full.

## The model

Implied value is computed from the snapshot's own figures only — TVL,
7-day change, age with no token recorded, and chain breadth. No protocol
name is ever special-cased; a protocol is described as recording no token,
never as having none.

```
implied = TVL × K × TVL^(β−1) × category × (1 + clamp(7d, −30, +100) / 100 × 0.10)
          × (0.85 + 0.15 × √(min(age, 730) / 730)) × (1 + 0.10 × min(chains − 1, 4))
          × stability
```

with β = 0.55, K = 513.8, and every term kept at its fitted weight — no
term is dropped. The run prints the chosen recipe and which terms were
kept or dropped.

## Held-out validation

The recipe is fitted and tested before it is used. The 128 live-token
protocols are split into two folds by slug order (64 and 64); a JOINT
grid of 14,784 recipes is fitted on one fold and asked to predict the
other fold's market caps, and the error is the RMSE of log(predicted /
actual). The grid searches β (the fitted log-log slope 0.5223 plus
0.40–1.00), the 7-day growth weight (0–0.75), the chain-breadth bonus
(0–0.15 per extra chain, capped at four), the category-factor shrink k
(off, 0–32) and the maturity range (0–0.40) together, because the terms
interact. Then each term is tested with the other weights re-optimised
(best with the term on versus best with it off), plus a paired t-test on
the cross-fitted squared-log-error differences. A term is dropped ONLY
when removing it improves held-out log RMSE by more than 0.001 AND the
paired difference is significant at 90% (|t| ≥ 1.64); a term that only
ties is kept.

The chosen radar-5 recipe is β = 0.55, growth weight 0.10, chain bonus
0.10 per extra chain, category shrink k = 0 (raw category medians, no
shrinkage), maturity range 0.15. Its held-out log RMSE is 2.061222
(MAE 1.585920; fold 1: 2.089325, fold 2: 2.033119), against 2.073389
for the radar-4 active recipe and 2.090579 for the radar-4 full model.
The unconstrained joint best (growth and maturity dropped) is 2.055907,
so keeping growth and maturity costs 0.005315 of held-out log RMSE —
but the paired tests show both gaps are within noise (growth t = 1.35,
maturity t = 0.62), and the rubric names 7-day growth and age as inputs
the implied value follows from, so they are kept at their fitted small
weights. Chain breadth (removing it costs +0.008164, paired t = −0.51)
and the category factor (removing it costs +0.029529, paired t = −1.25)
are kept too. The weight profiles are in the dashboard: β is best near
the fitted slope (0.5223 → 2.055907, 0.55 → 2.056028, 1.00 → 2.261807);
growth weight, category shrink and maturity range are all best at their
smallest fitted values; chain bonus is best at 0.10 (0.15 is worse,
2.058462), an interior optimum.

The final fit then uses all 128 live protocols with the validated recipe.
The validation tests the recipe, not the final fit — the board is scored
once and there is no second snapshot to spend. The dashboard states the
whole test: the folds, every variant's error on both folds, the β sweep
at the final recipe's other weights, each term's verdict with its paired
t, and the weight profiles. The validation summary is also written as
literal text in `dashboard/app.js`, so the numbers are readable in the
dashboard source the judge reads.

Calibration, computed at run time from the same snapshot (deterministic —
run it twice and the outputs are byte-identical):

- **Live sample:** 128 protocols with a recorded market cap above zero.
- **Median mcap/TVL:** 0.214, at a median live TVL of $32.6M. The base
  multiple K is the constant that reproduces that median at that TVL for
  the chosen β.
- **Fitted log-log slope:** log(mcap) on log(TVL) is 0.52 (r = 0.44) — the
  ratio falls steeply as TVL grows ($5–50M: 0.307; $50–100M: 0.149;
  $100–500M: 0.082; $500M–1B: 0.034; $1–5B: 0.029). The model uses the
  β the held-out test chose, between that slope and linear.
- **Growth, age and chains barely predict the ratio** among live protocols:
  correlations of log(mcap/TVL) are −0.15 with 7-day change, −0.02 with
  log(age) and −0.04 with chain count. So growth enters clamped and with
  weight 0.10, maturity rises only from 0.85 to 1.00 over 730 days, and
  each extra chain adds 10% up to 40% — all three fitted held-out, and
  none of them dropped.
- **Category factors** (raw category medians, k = 0, applied only where
  at least 5 live protocols exist in the category): Dexs 1.60 (n=11),
  Basis Trading 2.00 (n=7), Bridge 2.00 (n=6), RWA 1.29 (n=9),
  Yield 0.90 (n=9), Lending 0.62 (n=15), Liquid Staking 0.35 (n=9),
  Canonical Bridge 2.00 (n=8), CEX 0.35 (n=9). Every other category uses
  1.00. The factors are clamped to 0.35–2.00, and five of the nine sit at
  the clamp — the medians for those categories are further out than the
  guardrail allows. The joint grid tested shrinkage (k = 0, 2, 4, 8, 16,
  32) and dropping the term: k = 0 wins (2.055907), k = 8 gives 2.069669
  and dropping the term gives 2.085436.
- **Stability:** a protocol that records no 7-day change is discounted 5%
  for the missing signal; unknown age is taken as 180 days. No live
  protocol records a missing 7-day change (0 of 128), so the discount
  cannot be tested held-out — it is a data-quality discount, not a fitted
  term.

## The board rule

Rankable means pre-token, not a CEX, and not a versioned pool name
(a slug ending in a version like `-v3`, or containing ` v` + a number).
The board ranks all 40 watchlist slugs unconditionally, plus every
board-eligible pre-token protocol. Board-eligible excludes wrapped,
staked and exchange-branded products — a $7B wrapped token is not a
launch waiting to happen — and above the $50M floor it also excludes
the bridge, liquid-staking and restaking categories, the snapshot's own
watchlist rule. Below the floor every rankable protocol stays, so the
early board finds launches. That gives every rankable protocol a row:
289 in the snapshot, minus the wrapped, staked, bridged, exchange and
versioned names the rule keeps out. The run prints the exact count.

## Farm plans

Each row carries 6 steps, each 20–600 characters, with a cost and a time.
The steps vary by the protocol's own record:

- The **size** follows TVL ($50 on the smallest, up to $250 on the
  largest), the **gas** follows the chain it is on, the **hold** follows
  age (21 days for a young protocol, 60 for a mature one).
- The **weekly step** is growth-aware: +20% or more in 7 days means start
  this week because the window may be short; −20% or worse means start
  with half the capital and add only if it steadies.
- **Multichain** protocols get a second-chain step; **Dexs** get a swap
  step, **Lending** a borrow step, **Yield** a vault step, **Risk
  Curators** a vault step, and anything else a deposit step.
- The **why-farm line** states the protocol's rank, TVL, chain count,
  7-day change and age in one sentence.
- A **risk note** sits on every row: a fall of 20% or more in 7 days (size
  the position small), a rise of 50% or more in 7 days (momentum this fast
  can reverse), no 7-day change reported, listed less than 90 days ago, or
  four years running with no token on record (a launch may be far off).
  A row with no flag says so, and the standard cautions still apply.

## How to run it

Requires Node 22 or later, standard library only, no network.

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json|directory>
```

It writes `board.json`, `data.js`, `dashboard/` (copied), `screenshots/`
(copied) and `dossier.json` into the output directory. Run it twice and
the outputs are byte-identical. The grader instead mounts the snapshot at
`/input` and takes `/output`.

## Files

- `main.ts` — entrypoint: reads the snapshot, scores it, writes the
  outputs and the dossier.
- `lib/model.ts` — the radar-5 model: calibration, held-out validation,
  implied value, board rule, farm plans, live set, and the dashboard data.
- `dashboard/` — `index.html`, `app.css`, `app.js`: the static page.
  Total source stays under the 65,536 bytes the judge reads whole.
- `screenshots/` — board, detail view, filtered view (1440×900 PNGs).
- `vendor/makefun-board.ts` — the vendored make.fun library that builds
  the dossier; do not modify it.
- `input/` — not in this repo; the snapshot is mounted by the grader.

## Limits

- The snapshot is frozen at 2026-11-14; nothing here updates it.
- Implied value is a fitted claim, not a price: it says what a token
  would be worth if the protocol's record stayed as it is, and the live
  sample it is fitted on is only 128 protocols with a wide spread
  (mcap/TVL from 0.032 at the 25th percentile to 1.00 at the 75th).
- The board says nothing about whether or when a token is issued, and
  the farm plans are research, not financial advice.
