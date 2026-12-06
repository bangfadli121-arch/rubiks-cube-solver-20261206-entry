// main.ts — entry point for the Rubik's cube solver.
//
// Contract (kit RULES.txt): read /input/<id>/cube.txt (54-letter facelet
// string), write /output/<id>/solution.txt (move string, moves separated by
// whitespace, at most 1024 bytes). The harness may override the directories
// with MAKEFUN_INPUT_DIR / MAKEFUN_OUTPUT_DIR (paths only, never a source of
// variation). One run solves a whole set of 10 cubes within a 60-second
// budget; this program never reads a clock — its budget is a node count,
// so two runs on the same input produce byte-identical output.
//
// All solving code lives in solver.ts in this same repo; nothing is read
// from outside /bot, /input, /output, or /tmp.

import { readFileSync, readdirSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import {
  buildMoveTables, buildPruning, fromFacelets, solveSet, moveName,
  verifySolution, isSolvedState,
} from './solver.ts';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

function main(): void {
  // Instance ids: subdirectories of the input dir, sorted (deterministic).
  const ids = readdirSync(INPUT_DIR, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();
  const cubes: { id: string; cube: ReturnType<typeof fromFacelets> }[] = [];
  const unparsed = new Set<string>();
  for (const id of ids) {
    try {
      const text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
      const cube = fromFacelets(text);
      if (cube === null) { unparsed.add(id); continue; }
      cubes.push({ id, cube });
    } catch {
      unparsed.add(id);
    }
  }
  const T = buildMoveTables();
  const P = buildPruning(T);
  const { results } = solveSet(
    cubes.map((c) => ({ id: c.id, cube: c.cube as NonNullable<typeof c.cube> })),
    T, P,
  );
  const byId = new Map(results.map((r) => [r.id, r.moves]));
  for (const id of ids) {
    const outDir = join(OUTPUT_DIR, id);
    mkdirSync(outDir, { recursive: true });
    let text = '';
    if (!unparsed.has(id)) {
      const entry = cubes.find((c) => c.id === id);
      const moves = byId.get(id) ?? null;
      if (entry !== undefined && moves !== null && moves.length > 0) {
        // Final safety net: never ship a move sequence that does not solve
        // the cube it was built for. (The solver verifies internally too.)
        if (verifySolution(entry.cube as NonNullable<typeof entry.cube>, moves)) {
          text = moves.map(moveName).join(' ');
        }
      } else if (entry !== undefined && moves !== null && moves.length === 0 && isSolvedState(entry.cube as NonNullable<typeof entry.cube>)) {
        text = ''; // solved state: empty solution is the full-points answer
      }
    }
    writeFileSync(join(outDir, 'solution.txt'), text, 'utf8');
  }
}

main();
