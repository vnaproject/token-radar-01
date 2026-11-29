# Token Radar — `radar-6`

A deterministic, zero-network crypto token launch radar built for Node 22+ (standard library only) and the browser.

## What `radar-6` does

- **Single shared model (`dashboard/model.js`)**: Both `main.ts` (via `createRequire`) and `dashboard/index.html` execute the exact same UMD model code. The browser refits the model live from `window.RADAR_SNAPSHOT`, recomputes all 198 rows, and verifies the checksum (`a51fcac8`), monotonicity, watchlist coverage (`40/40`), and ledger total (`758/758`) against `main.ts`.
- **Two-stage implied value (`launch_usd × token_odds`)**:
  - **Stage 1 (Launch Valuation)** — Huber IRLS regression (`δ = 1.35`) of `log(mcap)` on `log(TVL)` plus Empirical Bayes shrunk category residuals (`k = 8`, clamped `[−1, +1]`), fitted on the `92` clean priced live peers (`slope = 0.4023`). Out-of-sample LOO RMSE `1.9358`, walk-forward (`42/28` temporal split) RMSE `2.2479` (`2.40×` median miss). Growth, age, chain count, and noisy CEX/wrapped protocols (`n = 128`) were tested held-out and excluded from Stage 1.
  - **Stage 2 (Token Odds)** — L2-regularized logistic regression (`λ = 5.0`) on `logAge` (median-neutral imputation), `logTVL`, and Empirical Bayes smoothed category log-odds (`k = 10`), fitted on all `442` clean peers (`244` recording a token, `198` recording no token). LOO Brier `0.2078` vs `0.2484` base rate (`AUC 0.723`); walk-forward (`229/154` split) Brier `0.2207` vs `0.3025` base rate (`AUC 0.643`).
  - **Uncertainty & Honesty Calibration** — `200` deterministic joint bootstrap refits (seeded Mulberry32) paired with nested LOO conformal residual intervals: `45/92` (`48.9%`) fall inside `P25–P75` (stated `50%`) and `72/92` (`78.3%`) inside `P10–P90` (stated `80%`).
- **758-protocol accounting ledger**: Partitions every protocol in `snapshot.json` into exactly one lane: `198` ranked pre-token (`40` watchlist + `138` early `<$50M` + `20` clean `≥$50M`), `416` already recording a token (`92` Stage-1 fit + `152` unpriced + `172` excluded-type), and `144` excluded pre-token (`42` CEX + `65` bridge/LST + `26` wrapped/exchange-prefixed + `11` versioned). Zero hardcoded protocol names.
- **Farm verdicts & category-specific plans**: Computes `drop = implied × 5% × deposit / (TVL + deposit)`, chain-aware gas + category slippage (`fees`), `net`, `net/hour`, 4% T-bill benchmark, closed-form break-even deposit, and `FARM` / `MARGINAL` / `SKIP` verdicts across `$1K / $5K / $10K / $25K / $100K` tickets (`19 FARM / 104 MARGINAL / 75 SKIP` at `$5K`).

## Local run

```bash
MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01/kit/token-radar-01-kit/input/snapshot.json
```

Outputs written to `out/`: `board.json` (`198` rows), `data.js`, `dashboard/` (`4` files, `64,722` bytes — zero truncation in `dossier.json`), `screenshots/` (`4` PNGs at `1440×900`), and `dossier.json`.

## License

MIT (`LICENSE`).
