# Rubik's Cube Solver — v4

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/bangfadli121-arch/rubiks-cube-solver-20261206-entry/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/bangfadli121-arch/rubiks-cube-solver-20261206-entry/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)

A Kociemba two-phase solver written from scratch for the make.fun
`rubiks-cube-solver-01` competition. No solver code is copied from the kit
baseline, min2phase, kociemba, or any other solver.

## How it works

- **Coordinate-level model.** The cube is kept as corner/edge orientation and
  permutation coordinates (twist 2187, flip 2048, slice 495, corner perm
  40320, UD-edge perm 40320, slice-edge perm 24). All move tables are built
  at runtime from the six basic face turns, and all pruning tables are built
  by breadth-first search from the solved state.
- **Phase 1 (to the G1 subgroup).** A depth-first search enumerates leaves
  (states in G1) up to a fixed depth, deduplicated by their G1 coordinates.
  Phase-1 distance is estimated by the max of three pair tables
  (slice×twist, slice×flip, twist×flip).
- **Phase 2 (inside G1).** An iterative-deepening A* (IDA*) search solves
  each leaf with the ten G1 moves, guided by the max of five tables (three
  singles plus the corner×slice-edge and UD-edge×slice-edge pairs).
- **Anytime driver, node budgets only.** The solver never reads a clock.
  Three passes share a global budget of 300,000,000 nodes:
  - Pass 0 — depth-11 leaves, all 6 variants (3 rotation axes ×
    direct/inverse), every cube. Guarantees a valid solution for every cube.
  - Rescue — only for a cube still unsolved after pass 0 (a pathologically
    hard phase-2, e.g. the Superflip, whose leaves' h2 badly underestimates
    the true distance): its best leaves are retried with a much larger
    per-leaf cap (3,000,000 nodes). Normal cubes never trigger this.
  - Pass 1 — depth-12 leaves, UD-axis variants, cubes worst-first.
  - Pass 2 — depth-12 leaves, R/F-axis variants, cubes worst-first.
  Cubes are ordered by move count (worst first); unsolved cubes sort first.
  The best solution found is kept and returned when the budget is spent.
- **Symmetry variants.** Each cube is also solved in relabelled frames (the
  24 cube rotations, three distinct U/D axes) and in its inverse; solutions
  are mapped back to the original frame and verified against the original
  cube before being accepted.

## Files

- `main.ts` — I/O and orchestration. Reads `/input/<id>/cube.txt`, writes
  `/output/<id>/solution.txt` (moves separated by whitespace). The harness
  may override the directories with `MAKEFUN_INPUT_DIR` /
  `MAKEFUN_OUTPUT_DIR` (paths only). Each solution is verified against its
  cube before it is written; a cube that is already solved gets an empty
  solution file.
- `solver.ts` — the whole solver (cube model, move/pruning tables, search,
  pass driver). Deterministic: two runs on the same input produce
  byte-identical output.
- `TEST_REPORT.md` — measured results (practice set, 100 random scrambles,
  Superflip, solved state) and what was tried and failed.

## Run

```sh
node main.ts
```

Node 22, no dependencies, no network, no installs. One run solves a set of
10 cubes in about 24 seconds on the development VM (limit: 60 seconds).
