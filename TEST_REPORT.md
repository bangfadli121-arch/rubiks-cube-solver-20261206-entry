# Test Report — Rubik's Cube solver (practice set)

Date: 2026-12-06. Kit: `rubiks-cube-solver-01-run-20261206`, practice set
(drawn from drand round 34540713). Scorer: the kit's own
`program/scorer/score.ts` + `program/scorer/checker/check.mjs`.

## Final run (configuration as submitted)

Command (from `entry/`):

```
MAKEFUN_INPUT_DIR=../kit/practice/input MAKEFUN_OUTPUT_DIR=/tmp/rubiks-out node main.ts
MAKEFUN_OUTPUT_DIR=/tmp/rubiks-out MAKEFUN_REFERENCE_DIR=../kit/practice/reference \
  MAKEFUN_SCORES_DIR=/tmp/rubiks-scores node ../kit/program/scorer/score.ts
```

Scorer output (`scores.json`):

```json
{"score":662415,"passed":1,"answered":10,"instances":10,
 "i001":767313,"i002":592000,"i003":650000,"i004":592000,"i005":767313,
 "i006":634349,"i007":664399,"i008":698615,"i009":650000,"i010":608163}
```

## Per-cube results

| cube | par (L) | moves | points (x1000) | solution |
|------|---------|-------|----------------|----------|
| i001 | 16 (18) | 19 | 767 | D' B' R D L' D2 L R2 F U D B R F2 R F2 L2 D2 B2 |
| i002 | 14 (16) | 20 | 592 | D2 U' B R B' R2 B D B2 U F L2 B2 U' F2 D R2 D' U2 R2 |
| i003 | 15 (17) | 20 | 650 | U' L2 D R' F2 R' F D U2 L D2 R' D B2 L2 D' L2 U' L2 R2 |
| i004 | 14 (16) | 20 | 592 | U' B' U2 L2 B F2 D' F' L' B U F2 R D2 R U2 B2 L' F2 R |
| i005 | 16 (18) | 19 | 767 | L2 D2 R B R D L R' D' R2 U F2 L2 D2 B2 L2 U2 B2 D' |
| i006 | 14 (16) | 19 | 634 | R U L' U' B' D2 B U' R B D R2 U2 F L2 U2 F' L2 F |
| i007 | 16 (18) | 21 | 664 | R' D L' R' U' D2 F' U F' D' F L2 B2 U2 D2 F' U2 L2 D2 L2 B |
| i008 | 15 (17) | 19 | 699 | U2 F L2 U F2 R' D2 L2 F L2 F2 D2 R2 B2 U2 L2 B2 L2 U' |
| i009 | 15 (17) | 20 | 650 | D L B' R' F U B2 L' B2 L B2 U' F2 U R2 D2 L2 R2 U L2 |
| i010 | 15 (17) | 21 | 608 | F2 R2 B' D' F2 L B D' B F' L U2 L2 R2 D' B2 D U' R2 U R2 |

(Solutions above are the final files' contents; each was verified to solve
its cube by the kit checker — `passed: 1`, all 10 answered.)

- Total score: **662,415** (mean 662.4 points/cube).
- House baseline (two-phase 1.0.0) practice score: 585,405 — beaten by 77,010.
- Average solution length: 19.8 moves (par average 15.1).

## Timing

- Full set (10 cubes, 3 slice axes each): **~18.7 s** wall on this VM
  (Node 24; budget is 60 s). Table build (BFS pruning tables) is included
  in that time.
- No wall-clock use in any search decision (fixed node budgets only).

## Determinism

Two consecutive runs on the practice set, outputs compared with `diff -r`:

```
BYTE-IDENTICAL (2 runs)
```

## Repository size

`du -sb` on `entry/`: ~33 KB (limit 1,048,576 bytes).

## Model verification done during development

- Facelet <-> cubie round-trip exact on all 10 practice cubes.
- All 6 base moves match an independent 3D-rotation derivation, and each
  applied 4x returns to solved.
- Coordinate move tables (twist/flip/slice, phase-2 perms) match direct
  cubie application on 300-500 random states each.
- Pruning tables: BFS distances verified consistent
  (twist max 6, flip max 7, slice max 5, corner max 13, edge max 8).
- Rotation machinery (3 slice axes): move maps verified by conjugation on
  a scrambled test cube; every rotated solve mapped back and checked to
  solve the original cube.

## Revision history (this session)

1. v1: plain two-phase, separate pruning tables — 8/10 solved, then all 10
   at 20.7 moves avg, score ~625k (after fixing 3 facelet-table entries,
   the slice-0 convention, an L edge-permutation error and a phase-2
   move-table construction bug).
2. v2: combined twist+flip and corner/edge+slice pruning tables — all 10
   solved in 2.7 s, 20.7 moves avg, score 632,291.
3. v3: many more phase-1 candidates (up to depth d1+3) — score 636,474.
4. v4 (final): three slice axes (UD/FB/RL) with a fair per-axis node
   budget — 19.8 moves avg, **score 662,415**, ~18.7 s, deterministic.

## Known limitation

The two-phase decomposition plateaus around 19-21 moves on this set
(phase-2 minima for random G1 states are ~11-13 moves). Reaching the
stated 700k target (avg ~18.5 moves) would need a near-optimal solver
(pattern-database IDA*), which is out of scope for this build; 662,415
still beats the house baseline by a clear margin.
