# Token Radar — `radar-7`

A deterministic, zero-network crypto token launch radar built for Node 22+ (standard library only) and the browser.

## What `radar-7` does

- **Single shared model (`dashboard/model.js`)**: Both `main.ts` (via `createRequire`) and `dashboard/index.html` execute the exact same UMD model code. The browser refits the model live from `window.RADAR_SNAPSHOT`, recomputes all 198 rows, and verifies the checksum (`644e66b0`), monotonicity, watchlist coverage (`40/40`), and ledger total (`758/758`) against `main.ts`.
- **Two-stage implied value (`launch_usd × conditional_token_odds`)**:
  - **Stage 1 (Launch Valuation)** — Huber IRLS regression (`δ = 1.35`) of `log(mcap)` on `log(TVL)` fitted on `92` clean priced live peers (`slope = -0.5977` on `mcap/TVL`, i.e. `+0.4023` on `mcap`). Triple-gate selection (LOO + chronological walk-forward + 100-draw bootstrap sign hold + deterministic FNV-1a noise placebo control) keeps `[1, ln(TVL/$100M)]` (`LOO RMSE 1.9613`, `WF RMSE 2.2372`, `2.32×` median miss vs `3.84×` baseline) and drops Category EB, 7d growth, age, chains, and placebo noise.
  - **Stage 2 (Conditional Survival Launch Odds)** — L2-regularized logistic regression (`λ = 4.0`) on `ln(1 + years)` (verified against linear years and `ln((days+30)/365)`), Category EB (`k = 12`), `ln(TVL/$100M)`, and `7d TVL growth` across `383` dated clean peers (`192` tokens). Triple-gate keeps all 4 genuine predictors (`10F Brier 0.2022` vs `0.2520` base; `WF Brier 0.1986` vs `0.3025` base; `100%` sign hold) and rejects chains and placebo noise. Launch odds use conditional survival `(F(ceil) − F(a)) / (1 − F(a))` given survival to current age `a` with no recorded token.
  - **Expanding-Window Launch Cohort Backtest & Conformal Honesty** — Out-of-time cohort evaluation on `2024` (`2.08×` median miss), `2025` (`2.04×`), and `2026` (`6.92×`) cohorts, programmatic 5 closest hits / 5 worst misses audit, and `200` seeded joint bootstrap refits + conformal calibration (`45/92 = 48.9%` in `P25–P75`, `72/92 = 78.3%` in `P10–P90`).
- **758-protocol accounting ledger**: Partitions every protocol in `snapshot.json` into exactly one lane: `198` ranked pre-token (`40` watchlist + `138` early `<$50M` + `20` clean `≥$50M`), `416` already recording a token (`92` Stage-1 fit + `152` unpriced + `172` excluded-type), and `144` excluded pre-token (`42` CEX + `65` bridge/LST + `26` wrapped/exchange-prefixed + `11` versioned). Zero hardcoded protocol names.
- **Distributional farm verdicts & 9-step plans**: Evaluates each protocol across all `200` bootstrap+conformal draws (`P(net > $0)`, `P(> T-bill)`, `P25–P75` net, CRRA `γ = 1` log-utility Certainty-Equivalent `$/hr`), decomposed chain/category costs (`gas + withdraw + spread`), closed-form break-even deposit, `4×4` sensitivity matrix, and `9` concrete costed/timed farm steps (`17 FARM / 120 MARGINAL / 61 SKIP` at `$5K`).

## Local run

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01/kit/token-radar-01-kit/input/snapshot.json
```

Outputs written to `out/`: `board.json` (`198` rows), `data.js`, `dashboard/` (`4` files, `64,090` bytes — zero truncation in `dossier.json`), `screenshots/` (`4` PNGs at `1440×900`: `1-board.png`, `2-detail.png`, `3-filtered.png`, `4-backtest.png`), and `dossier.json`.

## License

MIT (`LICENSE`).
