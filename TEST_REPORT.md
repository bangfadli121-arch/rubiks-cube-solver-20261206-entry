# TEST_REPORT.md — Rubik's Cube solver v4

Entry: `entry-v4/` (`main.ts`, `solver.ts`, `README.md`, `LICENSE`, this file).
All numbers below were measured by running the entry itself (or the dev
harness with identical code) on this VM, Node v24.22.1. Nothing is claimed
without a measured run.

## Practice set (kit checker, `score.mjs`)

| | v1 (submitted) | v2 | v3 | **v4** |
|---|---|---|---|---|
| Score | 662.415 | 697.298 | 711.462 | **716.323** |
| Avg moves | 19.80 | 19.20 | 18.90 | **18.80** |
| Valid | 10/10 | 10/10 | 10/10 | **10/10** |
| Time / run | ~20 s | ~36 s | ~25–27 s | **24.1–24.7 s** |

v4 per cube (kit checker, run 1 of 2 — run 2 byte-identical):

| Cube | par | moves | points |
|---|---|---|---|
| i001 | 16 | 19 | 767.3 |
| i002 | 14 | 20 | 592.0 |
| i003 | 15 | 19 | 698.6 |
| i004 | 14 | 19 | 634.3 |
| i005 | 16 | 19 | 767.3 |
| i006 | 14 | 19 | 634.3 |
| i007 | 16 | 20 | 712.0 |
| i008 | 15 | 18 | 755.6 |
| i009 | 15 | 19 | 698.6 |
| i010 | 15 | 16 | 903.1 |

- **Determinism: 2 runs byte-identical** (`diff -r` clean). Total node budget
  300,017,786 nodes (cap 300,000,000 + the in-flight leaf searches).
- **v4 beats v3 by +4,861** (+0.7%). It does NOT reach the practice top
  (838.982) — gap −122,659. See "What did not work" below.

## Solved state

Input `UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB` →
`solution.txt` is 0 bytes (empty), exit status 0, no loop. The empty
solution is the full-points answer for a solved cube (checker: 0 moves →
share 1 → 1000 points).

## 100 random scrambles

Scrambles generated with the **kit's own generator**
(`kit/program/generator/subject/generate.mjs`, L 16–18, no cancelling
neighbours, reverse-opposite order U D / R L / F B), deterministic seeds,
10 batches of 10 cubes run through `main.ts` exactly as the harness runs it.

- **Valid: 100/100 (100%)**
- Avg moves: **18.03**
- Avg points: **763.4** (score on the same 1000-scale: 763)
- Avg time per batch of 10: **27.1 s** (first run) / **27.7 s** (re-run after
  the rescue revision); total 271–277 s for 100 cubes. Slowest single batch
  31.6 s — inside the 60 s limit with margin.
- 0 of the 100 scrambles has phase-1 distance > 11 (measured: depth-11
  leaf enumeration finds leaves for all 100).

## Superflip

Position derived by applying the standard superflip sequence
`U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2` to a solved cube with
the kit's `cube.mjs` (verified: corners identity + orientation 0, edges
identity, all 12 edges flipped, not solved).

- **First version: FAILED — no solution (0 moves, invalid).** Root cause
  (diagnosed, not guessed): the Superflip's phase-1 distance is only 10 and
  depth-11 enumeration finds 52,608 leaves in ~2M nodes — but its phase-2
  is pathologically hard: the best leaf needs **~1,497,937 nodes** of IDA*
  (h2 = 6, true phase-2 distance 14), while the per-leaf cap was 20,000
  nodes, so every leaf aborted and the solver returned nothing.
- **Fix (the one real revision after the first test): a rescue pass.**
  After pass 0, any cube still without a solution retries its best leaves
  with a 3,000,000-node per-leaf cap (12,000,000-node budget, drawn from
  the same 300M global budget). It only triggers for such cubes — normal
  cubes always have a solution by then, so it costs them nothing.
- **After the fix: Superflip solved in 23 moves, valid** (kit checker with
  reference L = 20, par = 18: **690.0 points**; optimal is 20). Solution:
  `R L B L2 U' D F2 R F B' L2 U B2 R2 B2 D' L2 U F2 R2 B2 U D2`.
  Time 20.6–24.0 s. Practice score unchanged (716.323) and the 100-scramble
  benchmark unchanged (100/100, 18.03 avg) after the revision.

## Repo size

`entry-v4/` = **38,826 bytes** (before this report) — far under the 1 MiB
limit (1,048,576 bytes).

## What was tried and what failed

- **Two-phase with a fixed per-variant budget (v1/v2 style):** 697.298.
  Phase-1 budget cuts the DFS prefix arbitrarily; the leaf pool was too
  small (178–2,996 leaves). Replaced by the pass-based pool (see below).
- **Bigger phase-1 depth (maxD1 12 → 13):** identical score. Depth-13
  enumeration is 78M nodes per variant and finds nothing new.
- **More phase-2 leaves (leafP2Cap 20k → 50k):** identical score
  (716.323). The per-leaf cap is not the bottleneck for normal cubes.
- **Smaller total budget (300M → 250M nodes):** 711.462 — the RF depth-12
  pass no longer reaches the cube that needs it (i003). 300M is required.
- **Segment shortening / suffix re-solve:** 0 moves saved on the practice
  set (v3 finding, confirmed in v4's leaf pool: no leaf pair shortens).
- **PDB corner 88M:** does not fit the runtime/repo limits (v2 finding).
- **IDA\* optimal search:** tree at depth 17–19 is tens of millions of
  nodes per cube (v2 finding) — infeasible in 60 s for 10 cubes.
- **Pass structure that worked:** Pass 0 depth-11 all 6 variants
  (700.906) → Pass 1 depth-12 UD worst-first (711.462 = v3's score) →
  Pass 2 depth-12 RF worst-first (**716.323**). The full depth-12 run over
  all 6 variants at once gives the same 716.323 but takes 32.4 s; the
  pass structure reaches it in ~24 s by spending the depth-12 budget only
  where the score is worst.
- **Honest ceiling:** this is the two-phase ceiling with these tables.
  Reaching the top (838.982, ~17.3 avg moves) needs a near-optimal solver
  that does not fit the 60 s / 1 CPU / 1 MiB envelope with this approach.

## Determinism / rules compliance

- No clock is read anywhere in the entry (no `Date.now`,
  `performance.now`, no time-based cutoff). All budgets are node counts.
- No file or environment value outside `/input`, `/output` (and the
  `MAKEFUN_INPUT_DIR` / `MAKEFUN_OUTPUT_DIR` path overrides the harness
  itself uses) influences the output.
- No code copied from the kit baseline, min2phase, kociemba, or any solver.
  Move/pruning tables are built at runtime from the six basic face turns.
- Every shipped solution is verified against its own cube before writing
  (solver-internal `verifySolution` plus a final check in `main.ts`).
