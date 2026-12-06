// main.ts — Rubik's Cube two-phase solver (Kociemba), written from scratch.
// Runs as: node /bot/main.ts  (Node 22+, plain JavaScript in a .ts file)
// Reads $MAKEFUN_INPUT_DIR/<id>/cube.txt (default /input), writes
// $MAKEFUN_OUTPUT_DIR/<id>/solution.txt (default /output).
// No dependencies, no network, no clock, no randomness: every decision is
// driven by fixed node budgets, so two runs write byte-identical outputs.
//
// Method (from theory, implemented here from zero):
//  * Cubie representation: corner/edge permutation + orientation.
//  * Phase 1: reach the subgroup G1 = <U,D,R2,L2,F2,B2> (all pieces oriented,
//    UD-slice edges in the middle layer) with IDA* over the coordinates
//    twist (3^7), flip (2^11) and slice (C(12,4)), each with its own BFS
//    pruning table built at startup.
//  * Phase 2: solve inside G1 with IDA* over corner permutation (8!),
//    U/D-edge permutation (8!) and slice permutation (4!), again with BFS
//    pruning tables. Several phase-1 solutions are tried and the shortest
//    total is kept.

import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// ---------------------------------------------------------------------------
// Cube model
// ---------------------------------------------------------------------------
// Corner positions: 0 URF, 1 UFL, 2 ULB, 3 UBR, 4 DFR, 5 DLF, 6 DBL, 7 DRB
// Edge positions:   0 UR, 1 UF, 2 UL, 3 UB, 4 DR, 5 DF, 6 DL, 7 DB,
//                   8 FR, 9 FL, 10 BL, 11 BR
// Facelet indices are 0-based in the 54-char string, faces in Kociemba order
// U(0..8) R(9..17) F(18..26) D(27..35) L(36..44) B(45..53).

const cornerFacelet = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const edgeFacelet = [
  [5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25],
  [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14],
];
// Colours of each cubie, listed in the order of its home position's facelets.
const cornerColors = [
  ['U', 'R', 'F'], ['U', 'F', 'L'], ['U', 'L', 'B'], ['U', 'B', 'R'],
  ['D', 'F', 'R'], ['D', 'L', 'F'], ['D', 'B', 'L'], ['D', 'R', 'B'],
];
const edgeColors = [
  ['U', 'R'], ['U', 'F'], ['U', 'L'], ['U', 'B'],
  ['D', 'R'], ['D', 'F'], ['D', 'L'], ['D', 'B'],
  ['F', 'R'], ['F', 'L'], ['B', 'L'], ['B', 'R'],
];

const cornerByKey = {};
const edgeByKey = {};
for (let i = 0; i < 8; i++) cornerByKey[[...cornerColors[i]].sort().join('')] = i;
for (let i = 0; i < 12; i++) edgeByKey[[...edgeColors[i]].sort().join('')] = i;

// Base moves (clockwise quarter turns), faces U=0 R=1 F=2 D=3 L=4 B=5.
// newCp[i] = cp[moveCp[f][i]]; newCo[i] = (co[moveCp[f][i]] + moveCo[f][i]) % 3
// newEp[i] = ep[moveEp[f][i]]; newEo[i] = eo[moveEp[f][i]] ^ moveEo[f][i]
const moveCp = [
  [3, 0, 1, 2, 4, 5, 6, 7],
  [4, 1, 2, 0, 7, 5, 6, 3],
  [1, 5, 2, 3, 0, 4, 6, 7],
  [0, 1, 2, 3, 5, 6, 7, 4],
  [0, 2, 6, 3, 4, 1, 5, 7],
  [0, 1, 3, 7, 4, 5, 2, 6],
];
const moveCo = [
  [0, 0, 0, 0, 0, 0, 0, 0],
  [2, 0, 0, 1, 1, 0, 0, 2],
  [1, 2, 0, 0, 2, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 2, 0, 0, 2, 1, 0],
  [0, 0, 1, 2, 0, 0, 2, 1],
];
const moveEp = [
  [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11],
  [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0],
  [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11],
  [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11],
  [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11],
  [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7],
];
const moveEo = [
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
];

// 18 moves: m = face*3 + pow, pow 0 = CW, 1 = 180, 2 = CCW.
const MOVE_NAMES = [];
for (let f = 0; f < 6; f++) {
  for (let p = 0; p < 3; p++) MOVE_NAMES.push('URFDLB'[f] + ['', '2', "'"][p]);
}

// ---------------------------------------------------------------------------
// Facelet <-> cubie conversion
// ---------------------------------------------------------------------------

function fromFacelets(s) {
  const f = s.trim().split('');
  if (f.length !== 54) throw new Error('cube.txt is not 54 facelets');
  const cp = new Array(8);
  const co = new Array(8);
  const ep = new Array(12);
  const eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    const c0 = f[cornerFacelet[i][0]];
    const c1 = f[cornerFacelet[i][1]];
    const c2 = f[cornerFacelet[i][2]];
    cp[i] = cornerByKey[[c0, c1, c2].sort().join('')];
    if (cp[i] === undefined) throw new Error('bad corner colours');
    // Orientation: index of the facelet carrying the U/D colour.
    co[i] = (c0 === 'U' || c0 === 'D') ? 0 : (c1 === 'U' || c1 === 'D') ? 1 : 2;
  }
  for (let i = 0; i < 12; i++) {
    const c0 = f[edgeFacelet[i][0]];
    const c1 = f[edgeFacelet[i][1]];
    ep[i] = edgeByKey[[c0, c1].sort().join('')];
    if (ep[i] === undefined) throw new Error('bad edge colours');
    // Reference colour: the U/D colour if the edge has one, else F/B.
    const hasUD = c0 === 'U' || c0 === 'D' || c1 === 'U' || c1 === 'D';
    const ref = hasUD ? (c0 === 'U' || c0 === 'D' ? c0 : c1)
      : (c0 === 'F' || c0 === 'B' ? c0 : c1);
    eo[i] = c0 === ref ? 0 : 1;
  }
  return { cp, co, ep, eo };
}

function toFacelets(st) {
  const f = new Array(54);
  // Centres never move.
  f[4] = 'U'; f[13] = 'R'; f[22] = 'F'; f[31] = 'D'; f[40] = 'L'; f[49] = 'B';
  for (let i = 0; i < 8; i++) {
    const cols = cornerColors[st.cp[i]];
    const o = st.co[i];
    for (let j = 0; j < 3; j++) f[cornerFacelet[i][j]] = cols[(j - o + 3) % 3];
  }
  for (let i = 0; i < 12; i++) {
    const cols = edgeColors[st.ep[i]];
    const o = st.eo[i];
    for (let j = 0; j < 2; j++) f[edgeFacelet[i][j]] = cols[(j - o + 2) % 2];
  }
  return f.join('');
}

function isSolved(st) {
  for (let i = 0; i < 8; i++) if (st.cp[i] !== i || st.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (st.ep[i] !== i || st.eo[i] !== 0) return false;
  return true;
}

function applyBaseMove(st, f) {
  const ncp = new Array(8);
  const nco = new Array(8);
  const nep = new Array(12);
  const neo = new Array(12);
  const p = moveCp[f];
  const o = moveCo[f];
  const q = moveEp[f];
  const r = moveEo[f];
  for (let i = 0; i < 8; i++) { ncp[i] = st.cp[p[i]]; nco[i] = (st.co[p[i]] + o[i]) % 3; }
  for (let i = 0; i < 12; i++) { nep[i] = st.ep[q[i]]; neo[i] = st.eo[q[i]] ^ r[i]; }
  return { cp: ncp, co: nco, ep: nep, eo: neo };
}

function applyMove(st, m) {
  const f = (m / 3) | 0;
  const times = (m % 3) + 1;
  let s = st;
  for (let k = 0; k < times; k++) s = applyBaseMove(s, f);
  return s;
}

function applyMoves(st, moves) {
  let s = st;
  for (const m of moves) s = applyMove(s, m);
  return s;
}

// ---------------------------------------------------------------------------
// Coordinates
// ---------------------------------------------------------------------------

const POW3 = [1, 3, 9, 27, 81, 243, 729];
const POW2 = [1, 2, 4, 8, 16, 32, 64, 128, 256, 512, 1024];
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
// Binomial coefficients C(n,k) for n<=12, k<=4.
const C = [];
for (let n = 0; n <= 12; n++) {
  C.push([]);
  for (let k = 0; k <= 4; k++) {
    if (k < 0 || k > n) C[n][k] = 0;
    else if (k === 0 || k === n) C[n][k] = 1;
    else C[n][k] = C[n - 1][k - 1] + C[n - 1][k];
  }
}

function twistOf(co) {
  let t = 0;
  for (let i = 0; i < 7; i++) t += co[i] * POW3[i];
  return t;
}
function twistToCo(t) {
  const co = new Array(8);
  let sum = 0;
  for (let i = 0; i < 7; i++) { co[i] = (t / POW3[i] | 0) % 3; sum += co[i]; }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
function flipOf(eo) {
  let f = 0;
  for (let i = 0; i < 11; i++) f += eo[i] * POW2[i];
  return f;
}
function flipToEo(f) {
  const eo = new Array(12);
  let sum = 0;
  for (let i = 0; i < 11; i++) { eo[i] = (f / POW2[i] | 0) % 2; sum += eo[i]; }
  eo[11] = sum % 2;
  return eo;
}
// Slice coordinate: rank of the positions of the 4 middle-layer edges (8..11).
// Stored as 494 - rank so the solved cube (edges at 8,9,10,11, rank 494) is 0.
function sliceOf(ep) {
  let s = 0;
  let k = 0;
  for (let i = 0; i < 12; i++) {
    if (ep[i] >= 8) { s += C[i][k + 1]; k++; }
  }
  return 494 - s;
}
function sliceToPos(s) {
  const pos = [];
  let rem = 494 - s;
  for (let k = 3; k >= 0; k--) {
    let p = 0;
    for (let n = 11; n >= 0; n--) {
      if (C[n][k + 1] <= rem) { p = n; break; }
    }
    pos.push(p);
    rem -= C[p][k + 1];
  }
  return pos.reverse();
}

// Lehmer code (factorial number system) for a permutation of 0..n-1.
function permToIndex(p) {
  let idx = 0;
  for (let i = 0; i < p.length; i++) {
    let c = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) c++;
    idx += c * FACT[p.length - 1 - i];
  }
  return idx;
}
function indexToPerm(idx, n, out) {
  let mask = (1 << n) - 1;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const c = (idx / f) | 0;
    idx -= c * f;
    let cnt = -1;
    let bit = -1;
    for (let b = 0; b < n; b++) {
      if (mask & (1 << b)) {
        cnt++;
        if (cnt === c) { bit = b; break; }
      }
    }
    out[i] = bit;
    mask &= ~(1 << bit);
  }
  return out;
}

// Apply a base move to a corner-orientation array (orientation update needs
// no permutation state: newCo[i] = (co[moveCp[f][i]] + moveCo[f][i]) % 3).
function applyBaseToCo(co, f) {
  const nco = new Array(8);
  const p = moveCp[f];
  const o = moveCo[f];
  for (let i = 0; i < 8; i++) nco[i] = (co[p[i]] + o[i]) % 3;
  return nco;
}
function applyBaseToEo(eo, f) {
  const neo = new Array(12);
  const q = moveEp[f];
  const r = moveEo[f];
  for (let i = 0; i < 12; i++) neo[i] = eo[q[i]] ^ r[i];
  return neo;
}
function applyBaseToEp(ep, f) {
  const nep = new Array(12);
  const q = moveEp[f];
  for (let i = 0; i < 12; i++) nep[i] = ep[q[i]];
  return nep;
}
function applyBaseToCp(cp, f) {
  const ncp = new Array(8);
  const p = moveCp[f];
  for (let i = 0; i < 8; i++) ncp[i] = cp[p[i]];
  return ncp;
}

// ---------------------------------------------------------------------------
// Move tables (built once at startup)
// ---------------------------------------------------------------------------

function buildCoordMoveTables() {
  const twistMove = new Int32Array(2187 * 18);
  const flipMove = new Int32Array(2048 * 18);
  const sliceMove = new Int32Array(495 * 18);
  for (let t = 0; t < 2187; t++) {
    const co0 = twistToCo(t);
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      let co = co0;
      for (let k = 0; k <= (m % 3); k++) co = applyBaseToCo(co, f);
      twistMove[t * 18 + m] = twistOf(co);
    }
  }
  for (let f0 = 0; f0 < 2048; f0++) {
    const eo0 = flipToEo(f0);
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      let eo = eo0;
      for (let k = 0; k <= (m % 3); k++) eo = applyBaseToEo(eo, f);
      flipMove[f0 * 18 + m] = flipOf(eo);
    }
  }
  for (let s = 0; s < 495; s++) {
    const pos = sliceToPos(s);
    const isSlice = new Array(12).fill(0);
    for (const p of pos) isSlice[p] = 1;
    // Represent as an edge permutation with slice edges as 8..11 in order.
    const ep0 = new Array(12);
    let si = 8;
    let ui = 0;
    for (let i = 0; i < 12; i++) ep0[i] = isSlice[i] ? si++ : ui++;
    for (let m = 0; m < 18; m++) {
      const f = (m / 3) | 0;
      let ep = ep0;
      for (let k = 0; k <= (m % 3); k++) ep = applyBaseToEp(ep, f);
      sliceMove[s * 18 + m] = sliceOf(ep);
    }
  }
  return { twistMove, flipMove, sliceMove };
}

// Phase-2 moves: U U2 U' D D2 D' R2 L2 F2 B2 (18-move indices).
const P2MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2FACE = P2MOVES.map((m) => (m / 3) | 0);

function buildPhase2MoveTables() {
  const cornerMove = new Int32Array(40320 * 10);
  const edgeMove = new Int32Array(40320 * 10);
  const sliceMove2 = new Int32Array(24 * 10);
  const tmp = new Array(8);
  const tmp2 = new Array(8);
  for (let c = 0; c < 40320; c++) {
    indexToPerm(c, 8, tmp);
    for (let k = 0; k < 10; k++) {
      const m = P2MOVES[k];
      const f = (m / 3) | 0;
      let cp = tmp;
      for (let t = 0; t <= (m % 3); t++) cp = applyBaseToCp(cp, f);
      cornerMove[c * 10 + k] = permToIndex(cp);
    }
  }
  for (let e = 0; e < 40320; e++) {
    indexToPerm(e, 8, tmp);
    for (let k = 0; k < 10; k++) {
      const m = P2MOVES[k];
      const f = (m / 3) | 0;
      // Apply the composed move to the full 12-edge array (a base quarter
      // turn mixes U/D slots with slice slots; only the composed G1 move
      // keeps them apart), then read back slots 0..7.
      let ep = [...tmp, 8, 9, 10, 11];
      for (let t = 0; t <= (m % 3); t++) ep = applyBaseToEp(ep, f);
      edgeMove[e * 10 + k] = permToIndex(ep.slice(0, 8));
    }
  }
  for (let s = 0; s < 24; s++) {
    indexToPerm(s, 4, tmp2);
    for (let k = 0; k < 10; k++) {
      const m = P2MOVES[k];
      const f = (m / 3) | 0;
      // Same: apply to the full array, then read back slots 8..11.
      let ep = [0, 1, 2, 3, 4, 5, 6, 7, ...tmp2.map((v) => v + 8)];
      for (let t = 0; t <= (m % 3); t++) ep = applyBaseToEp(ep, f);
      sliceMove2[s * 10 + k] = permToIndex(ep.slice(8).map((v) => v - 8));
    }
  }
  return { cornerMove, edgeMove, sliceMove2 };
}

// BFS pruning table: exact distance in the coordinate under the move set.
function bfsPrune(moveTable, nStates, nMoves) {
  const dist = new Int16Array(nStates).fill(-1);
  dist[0] = 0;
  let frontier = [0];
  let d = 0;
  while (frontier.length > 0) {
    d++;
    const next = [];
    for (const s of frontier) {
      const base = s * nMoves;
      for (let m = 0; m < nMoves; m++) {
        const ns = moveTable[base + m];
        if (dist[ns] < 0) { dist[ns] = d; next.push(ns); }
      }
    }
    frontier = next;
  }
  return dist;
}

// ---------------------------------------------------------------------------
// Search budgets (deterministic node counts, never the clock)
// ---------------------------------------------------------------------------
const P1_ENUM_NODE_CAP = 15000000;  // nodes per phase-1 enumeration
const P1_MAX_SOLS = 3000;          // phase-1 solutions collected per depth
const P2_ATTEMPT_NODE_CAP = 5000000; // nodes per phase-2 attempt
const CUBE_NODE_CAP = 30000000;    // total nodes per cube PER AXIS (fair share)

let twistMove, flipMove, sliceMove;
let twistFlipP, sliceP;
let cornerMove, edgeMove, sliceMove2;
let cornerSliceP, edgeSliceP;

// Combined pruning tables (much stronger than the max of separate tables):
//  * twistFlip: (twist, flip) pair, 2187*2048 states, for phase 1.
//  * cornerSlice / edgeSlice: (perm, slicePerm) pairs, 40320*24 states, for phase 2.
// Built by BFS with on-the-fly moves from the single-coordinate move tables.
function bfsTwistFlip() {
  const N = 2187 * 2048;
  const dist = new Int8Array(N).fill(-1);
  const queue = new Int32Array(N);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  let d = 0;
  while (head < tail) {
    const levelEnd = tail;
    d++;
    while (head < levelEnd) {
      const s = queue[head++];
      const tw = (s / 2048) | 0;
      const fl = s - tw * 2048;
      const twBase = tw * 18;
      const flBase = fl * 18;
      for (let m = 0; m < 18; m++) {
        const ns = (twistMove[twBase + m] << 11) | flipMove[flBase + m];
        if (dist[ns] < 0) { dist[ns] = d; queue[tail++] = ns; }
      }
    }
  }
  return dist;
}

function bfsCornerSlice() {
  const N = 40320 * 24;
  const dist = new Int16Array(N).fill(-1);
  const queue = new Int32Array(N);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  let d = 0;
  while (head < tail) {
    const levelEnd = tail;
    d++;
    while (head < levelEnd) {
      const s = queue[head++];
      const cp = (s / 24) | 0;
      const sp = s - cp * 24;
      const cpBase = cp * 10;
      const spBase = sp * 10;
      for (let k = 0; k < 10; k++) {
        const ns = cornerMove[cpBase + k] * 24 + sliceMove2[spBase + k];
        if (dist[ns] < 0) { dist[ns] = d; queue[tail++] = ns; }
      }
    }
  }
  return dist;
}

function bfsEdgeSlice() {
  const N = 40320 * 24;
  const dist = new Int16Array(N).fill(-1);
  const queue = new Int32Array(N);
  let head = 0, tail = 0;
  dist[0] = 0;
  queue[tail++] = 0;
  let d = 0;
  while (head < tail) {
    const levelEnd = tail;
    d++;
    while (head < levelEnd) {
      const s = queue[head++];
      const ep = (s / 24) | 0;
      const sp = s - ep * 24;
      const epBase = ep * 10;
      const spBase = sp * 10;
      for (let k = 0; k < 10; k++) {
        const ns = edgeMove[epBase + k] * 24 + sliceMove2[spBase + k];
        if (dist[ns] < 0) { dist[ns] = d; queue[tail++] = ns; }
      }
    }
  }
  return dist;
}

let nodes1 = 0;
let nodes2 = 0;
let nodesTotal = 0;

// Phase-1 exact-depth enumeration. Returns 'done' when maxSols collected,
// 'cap' when the node cap was hit, null otherwise.
function enumPhase1(tw, fl, sl, depth, maxDepth, lastFace, path, sols, maxSols) {
  nodes1++;
  nodesTotal++;
  if (nodes1 > P1_ENUM_NODE_CAP) return 'cap';
  if (depth === maxDepth) {
    if (tw === 0 && fl === 0 && sl === 0) {
      sols.push(path.slice());
      return sols.length >= maxSols ? 'done' : null;
    }
    return null;
  }
  const h = Math.max(twistFlipP[tw * 2048 + fl], sliceP[sl]);
  if (depth + h > maxDepth) return null;
  for (let m = 0; m < 18; m++) {
    const f = (m / 3) | 0;
    if (f === lastFace) continue;
    // Opposite faces commute: never take D after U, L after R, B after F.
    if (lastFace >= 0) {
      if ((f === 3 && lastFace === 0) || (f === 4 && lastFace === 1) || (f === 5 && lastFace === 2)) continue;
    }
    path[depth] = m;
    const r = enumPhase1(
      twistMove[tw * 18 + m], flipMove[fl * 18 + m], sliceMove[sl * 18 + m],
      depth + 1, maxDepth, f, path, sols, maxSols,
    );
    if (r) return r;
  }
  return null;
}

// Phase-2 depth-first search at exact depth. Returns 'found', 'cap' or null.
function dfs2(cp, ep, sp, depth, maxDepth, lastK, path) {
  nodes2++;
  nodesTotal++;
  if (nodes2 > P2_ATTEMPT_NODE_CAP) return 'cap';
  if (depth === maxDepth) return (cp === 0 && ep === 0 && sp === 0) ? 'found' : null;
  const h = Math.max(cornerSliceP[cp * 24 + sp], edgeSliceP[ep * 24 + sp]);
  if (depth + h > maxDepth) return null;
  for (let k = 0; k < 10; k++) {
    const f = P2FACE[k];
    if (lastK >= 0) {
      if (f === P2FACE[lastK]) continue;
      if ((f === 3 && P2FACE[lastK] === 0) || (f === 4 && P2FACE[lastK] === 1) || (f === 5 && P2FACE[lastK] === 2)) continue;
    }
    path[depth] = k;
    const r = dfs2(cornerMove[cp * 10 + k], edgeMove[ep * 10 + k], sliceMove2[sp * 10 + k], depth + 1, maxDepth, k, path);
    if (r) return r;
  }
  return null;
}

// Phase-2 iterative deepening from the heuristic up to maxDepth.
// Returns an array of P2 move indices, or null.
function phase2Search(cp0, ep0, sp0, maxDepth) {
  const h = Math.max(cornerSliceP[cp0 * 24 + sp0], edgeSliceP[ep0 * 24 + sp0]);
  for (let d = h; d <= maxDepth; d++) {
    nodes2 = 0;
    const path = new Array(d);
    const r = dfs2(cp0, ep0, sp0, 0, d, -1, path);
    if (r === 'found') return path.slice();
    if (r === 'cap') return null;
  }
  return null;
}

// Solve one cube (facelet string) -> array of 18-move indices, or null.
// nodesTotal is reset per axis by the caller, so each axis gets a fair
// share of the node budget.
function solveOne(facelets) {
  const init = fromFacelets(facelets);
  if (isSolved(init)) return [];

  const tw0 = twistOf(init.co);
  const fl0 = flipOf(init.eo);
  const sl0 = sliceOf(init.ep);
  const h0 = Math.max(twistFlipP[tw0 * 2048 + fl0], sliceP[sl0]);

  // --- Phase 1: collect solutions at minimal depth, then one deeper. ---
  let d1 = h0;
  let sols = [];
  while (d1 <= 12) {
    nodes1 = 0;
    sols = [];
    enumPhase1(tw0, fl0, sl0, 0, d1, -1, new Array(d1), sols, P1_MAX_SOLS);
    if (sols.length > 0) break;
    d1++;
  }
  if (sols.length === 0) return null;
  let sols2 = [];
  if (d1 < 12) {
    nodes1 = 0;
    enumPhase1(tw0, fl0, sl0, 0, d1 + 1, -1, new Array(d1 + 1), sols2, P1_MAX_SOLS);
  }
  let sols3 = [];
  if (d1 < 11) {
    nodes1 = 0;
    enumPhase1(tw0, fl0, sl0, 0, d1 + 2, -1, new Array(d1 + 2), sols3, P1_MAX_SOLS);
  }
  let sols4 = [];
  if (d1 < 10) {
    nodes1 = 0;
    enumPhase1(tw0, fl0, sl0, 0, d1 + 3, -1, new Array(d1 + 3), sols4, 1000);
  }

  // --- Build distinct phase-2 problems, most promising first. ---
  const cands = [];
  const seen = new Set();
  for (const s of [...sols, ...sols2, ...sols3, ...sols4]) {
    const end = applyMoves(init, s);
    const cp2 = permToIndex(end.cp);
    const ep2 = permToIndex(end.ep.slice(0, 8));
    const sp2 = permToIndex(end.ep.slice(8).map((v) => v - 8));
    const key = cp2 + ',' + ep2 + ',' + sp2;
    if (seen.has(key)) continue;
    seen.add(key);
    const h2 = Math.max(cornerSliceP[cp2 * 24 + sp2], edgeSliceP[ep2 * 24 + sp2]);
    cands.push({ moves: s, p1: s.length, cp: cp2, ep: ep2, sp: sp2, h2 });
  }
  cands.sort((a, b) => (a.p1 + a.h2) - (b.p1 + b.h2));

  // --- Phase 2: try each candidate, keep the shortest total. ---
  let best = null;
  for (const c of cands) {
    if (nodesTotal > CUBE_NODE_CAP) break;
    if (best && c.p1 + c.h2 >= best.len) continue;
    const maxD2 = best ? best.len - c.p1 - 1 : 15;
    if (maxD2 < c.h2) continue;
    const sol2 = phase2Search(c.cp, c.ep, c.sp, maxD2);
    if (sol2) {
      const total = c.p1 + sol2.length;
      if (!best || total < best.len) {
        best = { len: total, moves: [...c.moves, ...sol2.map((k) => P2MOVES[k])] };
      }
    }
  }
  // Safety net: if nothing was found (should not happen), retry the best
  // candidate with a deeper phase-2 bound.
  if (!best && cands.length > 0) {
    const c = cands[0];
    const sol2 = phase2Search(c.cp, c.ep, c.sp, 18);
    if (sol2) best = { len: c.p1 + sol2.length, moves: [...c.moves, ...sol2.map((k) => P2MOVES[k])] };
  }
  return best ? best.moves : null;
}

// ---------------------------------------------------------------------------
// Cube rotations: solve on three slice axes (UD, FB, RL) and keep the best.
// A rotation relabels the cube (facelets permuted + colours relabelled); the
// solver runs unchanged on the relabelled cube, and each solution move is
// mapped back through the rotation (conjugation by a rotation sends face
// moves to face moves). The three rotations below send, respectively,
// nothing, F->U and R->U, so the solver's UD-slice becomes the FB- and
// RL-slice. Facelet geometry (3D) derives the permutations; the move maps
// were verified against the conjugation identity on a scrambled test cube.
// ---------------------------------------------------------------------------

function faceletGeom(idx) {
  const face = (idx / 9) | 0, r = ((idx % 9) / 3) | 0, c = idx % 3;
  switch (face) {
    case 0: return { p: [c - 1, 1, r - 1], n: [0, 1, 0] };
    case 1: return { p: [1, 1 - r, 1 - c], n: [1, 0, 0] };
    case 2: return { p: [c - 1, 1 - r, 1], n: [0, 0, 1] };
    case 3: return { p: [c - 1, -1, 1 - r], n: [0, -1, 0] };
    case 4: return { p: [-1, 1 - r, c - 1], n: [-1, 0, 0] };
    default: return { p: [1 - c, 1 - r, -1], n: [0, 0, -1] };
  }
}
const ROT_FNS = [
  (p) => [p[0], p[1], p[2]],
  (p) => [p[0], p[2], -p[1]],
  (p) => [-p[1], p[0], p[2]],
];
const FACE_NORMALS = { U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1] };
const NORMAL_FACE = {};
for (const [k, v] of Object.entries(FACE_NORMALS)) NORMAL_FACE[v.join(',')] = k;
// ROT_MOVE[r][m'] = original-cube move for rotated-cube move m'.
const ROT_MOVE = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17],
  [6, 7, 8, 3, 4, 5, 9, 10, 11, 15, 16, 17, 12, 13, 14, 0, 1, 2],
  [3, 4, 5, 9, 10, 11, 6, 7, 8, 12, 13, 14, 0, 1, 2, 15, 16, 17],
];
let ROT_PERM = null;
let ROT_COLOR = null;
function buildRotations() {
  const geomKey = new Map();
  for (let i = 0; i < 54; i++) {
    const g = faceletGeom(i);
    geomKey.set(g.p.join(',') + '|' + g.n.join(','), i);
  }
  ROT_PERM = [];
  ROT_COLOR = [];
  for (const rf of ROT_FNS) {
    const perm = new Array(54);
    for (let i = 0; i < 54; i++) {
      const g = faceletGeom(i);
      perm[i] = geomKey.get(rf(g.p).join(',') + '|' + rf(g.n).join(','));
    }
    const colorMap = {};
    for (const [c, n] of Object.entries(FACE_NORMALS)) colorMap[c] = NORMAL_FACE[rf(n).join(',')];
    ROT_PERM.push(perm);
    ROT_COLOR.push(colorMap);
  }
}
function rotateFacelets(S, r) {
  const arr = S.split('');
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[ROT_PERM[r][i]] = ROT_COLOR[r][arr[i]];
  return out.join('');
}

// Solve one cube trying all three slice axes; keep the shortest solution.
function solveCubeMultiAxis(facelets) {
  const init = fromFacelets(facelets);
  if (isSolved(init)) return [];
  let best = null;
  for (let r = 0; r < 3; r++) {
    nodesTotal = 0; // fair per-axis budget
    const moves = solveOne(rotateFacelets(facelets, r));
    if (!moves) continue;
    const back = moves.map((m) => ROT_MOVE[r][m]);
    if (!isSolved(applyMoves(init, back))) continue;
    if (!best || back.length < best.length) best = back;
  }
  return best;
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------

function main() {
  const t = buildCoordMoveTables();
  twistMove = t.twistMove; flipMove = t.flipMove; sliceMove = t.sliceMove;
  twistFlipP = bfsTwistFlip();
  sliceP = bfsPrune(sliceMove, 495, 18);
  const p2 = buildPhase2MoveTables();
  cornerMove = p2.cornerMove; edgeMove = p2.edgeMove; sliceMove2 = p2.sliceMove2;
  cornerSliceP = bfsCornerSlice();
  edgeSliceP = bfsEdgeSlice();
  buildRotations();

  const ids = readdirSync(INPUT_DIR)
    .filter((n) => /^i\d{3}$/.test(n))
    .sort();
  for (const id of ids) {
    const cubeTxt = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8');
    nodesTotal = 0;
    const moves = solveCubeMultiAxis(cubeTxt);
    if (moves === null) throw new Error('no solution found for ' + id);
    const sol = moves.map((m) => MOVE_NAMES[m]).join(' ');
    // Internal sanity check: the solution must solve the cube.
    const check = applyMoves(fromFacelets(cubeTxt), moves);
    if (!isSolved(check)) throw new Error('internal check failed for ' + id);
    const outDir = join(OUTPUT_DIR, id);
    mkdirSync(outDir, { recursive: true });
    writeFileSync(join(outDir, 'solution.txt'), sol + '\n', 'utf8');
  }
}

main();
