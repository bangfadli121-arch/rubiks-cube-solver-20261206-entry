# Rubik's Cube Solver v10 — 6-Instance Anytime Two-Phase Kociemba

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/bangfadli121-arch/rubiks-cube-solver-20261206-entry/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/bangfadli121-arch/rubiks-cube-solver-20261206-entry/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)


Pure TypeScript (Node 22), no dependencies. Implements Herbert Kociemba's
two-phase algorithm with typed-array coordinates and pruning tables built at
startup, plus a 6-instance round-robin anytime search with a shared improving
bound (all budgets are node counts — the program never reads the wall clock,
so two runs are byte-identical).

## How it works

- **Coordinates (phase 1):** twist (2,187), flip (2,048), slice (495).
  **Phase 2:** corner permutation (40,320), UD-edge permutation (40,320),
  slice permutation (24).
- **Pruning tables:** max of three pair tables in phase 1
  (twist/slice, flip/slice, twist/flip) and two pair tables in phase 2
  (corner/slice, edge/slice). All built at startup by BFS (~3 dtk,
  ~9,8 MB RAM — well inside the 60 s / 512 MB sandbox).
- **6 instances:** the cube is solved in three orientations (UD, F→U, R→U),
  each on the cube AND on its inverse (a solution of the inverse, reversed,
  solves the original). All six share one global best and run round-robin
  in fixed node chunks. The first solution of length L found tightens the
  bound for every instance to L−1.
- **Whole-cube rotation done right:** rotating the facelets and re-parsing
  gives an *unsolvable* cubie (the centres move, so corner/edge parity no
  longer matches). The rotated roots are therefore built by rotating the
  facelets and then *relabeling the colours* so the centres return to their
  standard positions; solutions are mapped back with the inverse face map.
- **Budget (node counts only):** total 70M nodes. Even base grant of 2M per
  cube, then 3M chunks to the cube with the *largest current best* (furthest
  from par — the cheapest to improve; a points-gain allocator starves the
  worst cubes). A cube with no solution yet gets large 12M-node hard grants
  (max 2x) instead of small chunks, so a hard cube cannot come home empty.
  A phase-2 search cut off by its node budget is queued and retried later
  instead of being dropped.

## Results (practice set, kit checker)

- **Score 726.090** (avg 18,60 moves; v8 live entry: 716.323).
  Per cube: 19, 19, 19, 19, 19, 19, 19, 18, 19, 16.
- Runtime ~50 dtk for the whole set (tables + search), deterministic:
  two runs produce byte-identical outputs.
- 100 random scrambles (16–18 moves, seed 20261206): see TEST_REPORT.md.

## Files

- `main.ts` — entry point: I/O + budget allocator.
- `cube.ts` — cubie model, Kociemba coordinates, whole-cube rotations
  (with colour relabeling), inverse cube.
- `tables.ts` — move tables + pruning-table BFS.
- `search.ts` — resumable phase-1 enumerator, bounded phase-2 IDA*,
  6-instance sessions, hard-cube mitigation, pending-leaf queue.

## License

MIT — see `LICENSE`.
