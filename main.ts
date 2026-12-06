// main.ts — entrypoint: read the 10 cubes, solve them with the shared node
// budget, write one solution.txt per cube. Deterministic: every budget is a
// node count, no wall clock is read anywhere.
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fromFacelets, moveName } from './cube.ts';
import { buildMoveTables, buildPruning } from './tables.ts';
import { makeSession, solveSet } from './search.ts';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const IDS = ['i001', 'i002', 'i003', 'i004', 'i005', 'i006', 'i007', 'i008', 'i009', 'i010'];
// par (scramble length - 2) is NOT given to the program: the input holds only
// cube.txt, and the scramble is never shown. So the allocator uses the middle
// estimate par = 15 for every cube. It is only a priority heuristic plus the
// early-exit test (best <= par): with 15, a cube at its true cap always stops
// (par 14 at 15 moves is already 1000 points; par 15 at 15 stops exactly),
// and a par-16 cube at 16 merely keeps searching for 15 — never underspent.
const PAR_EST = 15;

// Total node budget for the whole set (tables are built once, outside it).
// Measured on the dev VM at ~12-17M nodes/s: 250M nodes is ~18 s of search.
const TOTAL_NODES = 250000000;
const BASE_GRANT = 25000000;
const CHUNK = 5000000;
const HARD_GRANT = 12000000;

const tables = { mt: buildMoveTables(), pr: null };
tables.pr = buildPruning(tables.mt);

const sessions = [];
for (const id of IDS) {
  const facelets = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const cube = fromFacelets(facelets);
  sessions.push(makeSession(cube, tables, PAR_EST));
}
solveSet(sessions, TOTAL_NODES, { baseGrant: BASE_GRANT, chunk: CHUNK, hardGrant: HARD_GRANT });

for (let i = 0; i < IDS.length; i++) {
  const id = IDS[i];
  const sess = sessions[i];
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  const text = sess.bestSeq ? sess.bestSeq.map(moveName).join(' ') : '';
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), text + '\n', 'utf8');
}
