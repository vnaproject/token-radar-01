// Token Radar entry (Node 22, standard library only) -- model "radar-7".
//
// Reads the sealed snapshot (default /input/snapshot.json, or --input
// <snapshot.json|directory>), executes the shared two-stage conditional-survival
// model in ./dashboard/model.js (the exact same code the dashboard runs in the
// browser to refit and verify all 198 rows), writes /output/board.json,
// writes the compact snapshot + manifest to /output/data.js, copies
// dashboard/ and screenshots/ into /output, and writes /output/dossier.json
// with the vendored make.fun library.
//
// Local run:
//   MAKEFUN_OUTPUT_DIR=out node main.ts --input ../token-radar-01/kit/token-radar-01-kit/input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const require = createRequire(import.meta.url);
const RadarModel = require('./dashboard/model.js');

const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq === undefined ? fallback : eq.slice(name.length + 3);
}

function fail(message: string): never {
  process.stderr.write(`token radar: ${message}\n`);
  process.exit(1);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  fail(`no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input`);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = RadarModel.parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = RadarModel.buildRadar(snapshot);
const issue = RadarModel.boardIssue(board, snapshot);
if (issue !== null) fail(`the model wrote a board the gate refuses: ${issue}`);

const manifest = {
  model_version: radar.model_version,
  checksum: radar.checksum,
  board_size: radar.board_size,
  watchlist_size: radar.watchlist_size,
  ledger_total: radar.ledger.total,
  total_implied_usd: radar.total_implied_usd,
  top_implied_usd: board[0]!.implied_value_usd,
  median_implied_usd: radar.median_implied_usd,
};

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(
  join(out, 'data.js'),
  `window.RADAR_SNAPSHOT=${JSON.stringify(snapshot)};\nwindow.RADAR_MANIFEST=${JSON.stringify(manifest)};\n`,
);

function copyFlat(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from).sort()) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

const dashFiles = copyFlat(join(here, 'dashboard'), join(out, 'dashboard'));
if (!dashFiles.includes('index.html')) fail('dashboard/ holds no index.html');
const shots = copyFlat(join(here, 'screenshots'), join(out, 'screenshots'));
if (shots.length < 3) {
  fail(`screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3-4 screenshots`);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) fail(`screenshots/${name}: invalid screenshot filename`);
}

writeFileSync(
  join(out, 'dossier.json'),
  buildDossier(out, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: SCREENSHOT_CAPS,
    dashboard: { max_files: 400, max_bytes: 4_194_304 },
  }),
);

let nFarm = 0;
let nMarg = 0;
let nSkip = 0;
for (const r of board) {
  if (r.verdict_5k === 'FARM') nFarm++;
  else if (r.verdict_5k === 'MARGINAL') nMarg++;
  else nSkip++;
}

const cohStr = radar.backtest.cohorts
  .map((c: { year: string; med_miss: number }) => `${c.year}:${c.med_miss.toFixed(2)}x`)
  .join(' ');

process.stdout.write(
  `token radar: ledger ${radar.ledger.ranked_total} ranked + ${radar.ledger.token_total} token + ${radar.ledger.excluded_total} excluded = ${radar.ledger.total} (${radar.watchlist_size}/${radar.watchlist_size} watchlist)\n` +
    `token radar: Stage 1 (n=${radar.stage1.sample_size} clean priced) slope=${radar.stage1.slope.toFixed(4)} LOO RMSE=${radar.stage1.loo_rmse.toFixed(4)} WF RMSE=${radar.stage1.wf_rmse.toFixed(4)} (med ${radar.stage1.wf_med_factor.toFixed(2)}x)\n` +
    `token radar: Stage 2 (n=${radar.stage2.sample_size} dated peers, ${radar.stage2.tokens_recorded} tokens) 10F Brier=${radar.stage2.cv_brier.toFixed(4)} vs base ${radar.stage2.cv_base_brier.toFixed(4)}, WF Brier=${radar.stage2.wf_brier.toFixed(4)} vs base ${radar.stage2.wf_base_brier.toFixed(4)}\n` +
    `token radar: Cohort backtest [${cohStr}]; Honesty LOO ${radar.honesty.in_50}/${radar.honesty.n} (${(radar.honesty.pct_50 * 100).toFixed(1)}%) / ${radar.honesty.in_80}/${radar.honesty.n} (${(radar.honesty.pct_80 * 100).toFixed(1)}%), WF ${(radar.honesty.wf_pct_50 * 100).toFixed(1)}%/${(radar.honesty.wf_pct_80 * 100).toFixed(1)}%\n` +
    `token radar: $5K verdicts: ${nFarm} FARM / ${nMarg} MARGINAL / ${nSkip} SKIP; total_implied=$${radar.total_implied_usd}; checksum=${radar.checksum}\n`,
);
