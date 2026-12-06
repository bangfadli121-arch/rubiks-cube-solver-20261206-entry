# Rubik's Cube Solver v8

[![make.fun · rubiks-cube-solver-01-run-20261206](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/bangfadli121-arch/rubiks-cube-solver-20261206-entry/rank.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/bangfadli121-arch/rubiks-cube-solver-20261206-entry/reward.svg)](https://make.fun/bounty/rubiks-cube-solver-01-run-20261206?utm_source=github&utm_medium=readme&utm_campaign=rubiks-cube-solver-01-run-20261206)


Two-phase Kociemba solver for the make.fun `rubiks-cube-solver-01-run-20261206`
competition. One program answers all 10 cubes of a set in a single run
(`node /bot/main.ts`), writing `solution.txt` per cube.

## Design

- **6 instances, one global bound.** For each cube we search 3 slice axes
  (UD, FB, LR) × {cube, inverse}, sharing a single best length. The inverse
  instance is a genuinely different problem (a premove decomposition); the 16
  symmetries that fix the UD axis are provably redundant and are not used.
- **Synchronised iterative deepening on phase-1 length.** For L = minLB..13,
  all 6 instances enumerate every phase-1 solution of exactly length L before
  moving to L+1, so a good bound found in one instance prunes the others
  immediately. At a phase-1 solution the bounded phase-2 IDA* runs only when
  `L + phase2LowerBound < best`, which kills the overwhelming majority of
  candidates before any phase-2 work.
- **Pruning tables (built at runtime, ~1.4 s):** twist/slice (1.08M),
  flip/slice (1.01M), twist/flip (4.48M), corner/slice (0.97M) and
  edge/slice (0.97M) — one byte per entry, ~10 MB RAM total.
- **Opposite-face pruning:** after U no D (after D, U is allowed), after R no
  L, after F no B. U and D commute, so only one of the two orders is ever
  explored; the same rule applies in phase 2. A phase-1 solution ending in a
  U/D move is skipped as a duplicate of a shorter phase-1 solution.
- **Exact-resume sessions.** The phase-1 DFS uses an explicit stack, so a
  session can be paused and resumed with zero wasted nodes. This is what
  makes the hard-cube mitigation cheap (see below).
- **Budget allocation (node counts only — no wall clock is read).**
  Total 250M nodes for the set (~18 s on the dev VM). Every cube gets a
  25M-node base grant; the rest is handed out in 5M chunks by expected
  marginal gain (points gained by saving one move). A cube with no solution
  yet comes first and, once it has spent 6M nodes without one, receives a
  LARGE 12M chunk (at most 2 such grants) instead of small chunks — a hard
  cube's first solution can sit ~17M nodes deep, and small resumed chunks
  used to waste ~1M nodes per resume by redoing the (L, instance) pair in
  progress. If a sweep still finds nothing, the session falls back to deeper
  phase-1 rounds (L = 14..16) with a looser bound so a cube never scores 0.
- **par is estimated, not known.** The program only sees `cube.txt`; the
  scramble (and hence par) is never shown. The allocator uses par = 15 for
  every cube (the middle of 14–16). This only steers priorities and the
  early-exit test, and it is safe: a cube at its true cap always stops, and
  a par-16 cube at 16 moves merely keeps searching for 15.

## Results (kit practice set, official scorer)

Score **716,323** — lengths 19, 20, 19, 19, 19, 19, 20, 18, 19, 16
(average 18.80 moves), 10/10 valid. Runtime ~18 s on the dev VM, 2 runs
byte-identical, repo ~55 KB. See `TEST_REPORT.md` for the full verification
(100 random scrambles, hard-cube handling, determinism).

## Files

- `main.ts` — entrypoint: IO + budget allocation.
- `cube.ts` — cubie model, facelet conversion, whole-cube rotations.
- `tables.ts` — coordinates, move tables, pruning tables (BFS).
- `search.ts` — the two-phase search + sessions + allocator.
- `README.md`, `LICENSE` (MIT), `TEST_REPORT.md`.
