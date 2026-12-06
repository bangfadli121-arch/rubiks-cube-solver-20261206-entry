# Rubik's Cube Solver — make.fun entry

Two-phase (Kociemba) solver written from scratch in plain JavaScript
(`main.ts`, no dependencies, Node built-ins only). Solves all 10 cubes of a
set in one run, deterministically, well inside the 60-second wall budget.

## How it works

- **Cubie model**: corner/edge permutation + orientation, derived from the
  54-facelet string (Kociemba order U,R,F,D,L,B). Move tables are the
  standard cubie tables, re-derived here and verified against independent
  3D rotations of the cube.
- **Phase 1** (IDA*): reach the subgroup G1 = <U,D,R2,L2,F2,B2> using the
  coordinates twist (3^7), flip (2^11) and slice C(12,4), with a **combined
  twist+flip pruning table** (2187 x 2048, built by BFS at startup) plus a
  slice table. Many phase-1 solutions are collected (minimal depth, +1, +2,
  +3), deduplicated by their phase-2 problem.
- **Phase 2** (IDA*): solve inside G1 over corner permutation (8!), U/D-edge
  permutation (8!) and slice permutation (4!), with **combined
  corner+slice and edge+slice pruning tables** (40320 x 24 each, BFS at
  startup). Every candidate is tried; the shortest total wins.
- **Three slice axes**: the whole solve is repeated with the cube rotated so
  the slice axis is UD, FB and RL, and the shortest of the three is kept.
  (A rotation relabels facelets/colours; solution moves are mapped back
  through the rotation.)
- **Determinism**: all search is driven by fixed node budgets, never by the
  wall clock and never by randomness, so two runs write byte-identical
  outputs.

## Run

```
node /bot/main.ts
```

Reads `$MAKEFUN_INPUT_DIR/<id>/cube.txt` (default `/input`), writes
`$MAKEFUN_OUTPUT_DIR/<id>/solution.txt` (default `/output`).

## Practice results (kit practice set)

| cube | par | moves | points |
|------|-----|-------|--------|
| i001 | 16  | 19    | 767 |
| i002 | 14  | 20    | 592 |
| i003 | 15  | 20    | 650 |
| i004 | 14  | 20    | 592 |
| i005 | 16  | 19    | 767 |
| i006 | 14  | 19    | 634 |
| i007 | 16  | 21    | 664 |
| i008 | 15  | 19    | 699 |
| i009 | 15  | 20    | 650 |
| i010 | 15  | 21    | 608 |

**Total score: 662,415** (house baseline two-phase 1.0.0: 585,405).
Average solution length 19.8 moves. Runtime ~18.7 s for the whole set on
this machine (budget 60 s). Two consecutive runs produce byte-identical
outputs. Repository size ~33 KB (limit 1 MiB).

See `TEST_REPORT.md` for the full verification log.
