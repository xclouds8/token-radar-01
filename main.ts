// Token Radar v2.4 — the entry program (Node 22, standard library only).
// v2.4 replaces the v2 factor model with a fitted one: the launch value is a
// size curve fitted on the 128 priced comps (ln(mcap) on ln(TVL)), the token
// odds are a logistic fit on the 383 dated peers, both with a held-out
// ladder that tests every term twice and keeps only what both blind tests
// improve, and the farm verdicts are costed (slice, gas, hours, net/hour).
// The board now ranks all 198 rankable pre-token protocols (watchlist 40 +
// 138 below the floor + 20 above it), and the dashboard carries the
// integrity strip (KPI strip, formula, accounting, checks) and the evidence
// section both ladders print on. Category multiples are still computed and
// shown, but as a tested term the ladder did not keep — the price is the
// fitted curve, not the category median.
// v2.3 changes the farm-step templates in lib/model.ts (step 2 tags the
// points claim Speculative, step 3 names one concrete weekly action) and the
// dashboard/ presentation (6-column board, farm cell, n=1 badge, sensitivity
// line, calibration order, formula block). The four factors, the calibration
// and the board's ranks and implied values are v2's, byte-identical in logic;
// only board.json's farm_steps and the model version string move.
// v2.2 fixes the crash that rejected v2's grade run (exit 1): main.ts used to
// copy every file in screenshots/ to /output, but the repository keeps older
// versions' shots as history (9 files at the v2.1 head), and buildDossier
// refuses more than 4 — so the grader's run died in buildDossier while local
// runs (3 shots in the working copy) passed. Only the three files named in
// SCREENSHOTS below are copied now; the rest of screenshots/ is history.
//
// v2 changes nothing in the run: the model and the board are v1's; only the
// dashboard/ files (farm column, inline maths, farm-plan pills) are new.
//
// Reads the sealed snapshot from /input/snapshot.json (or --input <file|dir>),
// scores every pre-token protocol with the model in lib/model.ts, writes the
// ranked board to /output/board.json and the dashboard's data beside it, copies
// this repository's dashboard/ and screenshots/ to /output, and writes
// /output/dossier.json with the vendored make.fun library.
//
// The dashboard is a static page, no framework and no network:
// dashboard/index.html, dashboard/app.css and dashboard/app.js read the
// data.js this program writes from the same board.
//
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input ../input/snapshot.json

import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { boardIssue, buildRadar, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const here = fileURLToPath(new URL('.', import.meta.url));

/** The scorer's own caps: the text cap shapes the bytes, the rest refuse. */
const TEXT_MAX_BYTES = 65_536;
const SCREENSHOT_CAPS = { max: 4, max_bytes: 524_288 };
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

/** The screenshots this submission hands in: the current version's three views.
 * screenshots/ keeps older versions as history, so copying the whole directory
 * would hand the scorer 9 images and buildDossier refuses more than 4. */
const SCREENSHOTS = ['1-board-v2.4.jpg', '2-detail-v2.4.jpg', '3-filtered-v2.4.jpg'];

/** --name <value> out of the arguments, or the fallback. */
function arg(name: string, fallback: string): string {
  const at = process.argv.indexOf(`--${name}`);
  if (at >= 0 && at + 1 < process.argv.length) return process.argv[at + 1]!;
  const withEquals = process.argv.find((a) => a.startsWith(`--${name}=`));
  return withEquals === undefined ? fallback : withEquals.slice(name.length + 3);
}

const inputArg = arg('input', '/input');
const inputFile = inputArg.endsWith('.json') ? inputArg : join(inputArg, 'snapshot.json');
if (!existsSync(inputFile)) {
  process.stderr.write(`token radar: no snapshot at ${inputFile}: pass --input <snapshot.json|directory> or mount the sealed /input\n`);
  process.exit(2);
}
const out = arg('output', process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

const snapshot = parseSnapshot(readFileSync(inputFile, 'utf8'));
const { board, radar } = buildRadar(snapshot);
const issue = boardIssue(board, snapshot);
if (issue !== null) {
  process.stderr.write(`token radar: the model wrote a board the gate refuses: ${issue}\n`);
  process.exit(1);
}

mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'board.json'), `${JSON.stringify({ rows: board })}\n`);
writeFileSync(join(out, 'data.js'), dataScript(radar));

/** Copy one directory's regular files into `to`, skipping names that start with a dot. */
function copyFiles(from: string, to: string): string[] {
  if (!existsSync(from)) return [];
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of readdirSync(from)) {
    if (name.startsWith('.')) continue;
    const path = join(from, name);
    if (!statSync(path).isFile()) continue;
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

/** Copy exactly the named files from `from` into `to`; a missing or non-file entry is a hard error, not a silent skip. */
function copyNamed(from: string, to: string, names: string[]): string[] {
  mkdirSync(to, { recursive: true });
  const copied: string[] = [];
  for (const name of names) {
    const path = join(from, name);
    if (!existsSync(path) || !statSync(path).isFile()) {
      process.stderr.write(`token radar: screenshots/${name}: the submission's screenshot is missing from the repository\n`);
      process.exit(1);
    }
    copyFileSync(path, join(to, name));
    copied.push(name);
  }
  return copied;
}

copyFiles(join(here, 'dashboard'), join(out, 'dashboard'));
const shots = copyNamed(join(here, 'screenshots'), join(out, 'screenshots'), SCREENSHOTS);
if (shots.length < 3) {
  process.stderr.write(`token radar: screenshots/ holds ${shots.length} image${shots.length === 1 ? '' : 's'}: hand in 3, the board, a detail view and a filtered view\n`);
  process.exit(1);
}
for (const name of shots) {
  if (!IMAGE_NAME.test(name)) {
    process.stderr.write(`token radar: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters\n`);
    process.exit(1);
  }
}

// The dossier is written last: the scorer rebuilds it from this /output and compares bytes.
writeFileSync(join(out, 'dossier.json'), buildDossier(out, { text_max_bytes: TEXT_MAX_BYTES, screenshots: SCREENSHOT_CAPS, dashboard: { max_files: 400, max_bytes: 4_194_304 } }));

process.stdout.write(
  `token radar: ${snapshot.protocols.length} protocols, ${snapshot.watchlist.length} on the watchlist, ${board.length} rows scored (${radar.early_size} early + ${radar.offlist_size} off-list, ${radar.live_size} live set aside)\n` +
    `token radar: wrote ${join(out, 'board.json')}, ${join(out, 'data.js')}, ${join(out, 'dashboard')} (3 files), ${join(out, 'screenshots')} (${shots.length} images) and ${join(out, 'dossier.json')}\n`,
);
