// tables.ts — two-phase coordinates, move tables and pruning tables (all built
// at runtime by BFS; nothing is shipped precomputed).
// Written from scratch for entry-v8.
//
// Phase-1 coordinates (relative to the UD axis):
//   twist  0..2186  corner orientations, sum 0 mod 3 (corner 7 determined)
//   flip   0..2047  edge orientations, sum 0 mod 2 (edge 11 determined)
//   slice  0..494   positions of the 4 UD-slice edges (FR,FL,BL,BR) among 12
// Phase-2 coordinates (inside G1 = <U,D,R2,L2,F2,B2>):
//   cornPerm 0..40319  permutation of the 8 corners
//   udEdge   0..40319  permutation of the 8 UD edges (UR,UF,UL,UB,DR,DF,DL,DB)
//   slicePerm 0..23    permutation of the 4 slice edges among their 4 slots
import { BASIC, composedMove, SLICE_EDGES } from './cube.ts';

// ---------- small combinatorics ----------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
const Cnk = (() => {
  const t = [];
  for (let n = 0; n <= 12; n++) {
    t[n] = [];
    for (let k = 0; k <= 4; k++) {
      if (k === 0) t[n][k] = 1;
      else if (k > n) t[n][k] = 0;
      else t[n][k] = t[n - 1][k - 1] + t[n - 1][k];
    }
  }
  return t;
})();

// Lehmer code of a permutation (values 0..n-1, all distinct).
function permToIndex(p) {
  const n = p.length;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[n - 1 - i];
  }
  return idx;
}
function indexToPerm(idx, n, out) {
  const avail = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (idx / f) | 0;
    idx -= q * f;
    out[i] = avail[q];
    avail.splice(q, 1);
  }
  return out;
}

// ---------- coordinate encode / decode from a cubie state ----------
export function twistOf(c) {
  let t = 0;
  for (let i = 6; i >= 0; i--) t = t * 3 + c.co[i];
  return t;
}
export function flipOf(c) {
  let f = 0;
  for (let i = 10; i >= 0; i--) f = f * 2 + c.eo[i];
  return f;
}
// Slice coordinate: combination rank of the 4 slots holding slice edges, with
// the slot index reversed (q = 11 - slot) so the solved state ranks 0: the
// solved slice edges sit at slots 8,9,10,11, which reverse to 3,2,1,0.
export function sliceOf(c) {
  const q = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) q.push(11 - i);
  q.sort((a, b) => a - b);
  return Cnk[q[0]][1] + Cnk[q[1]][2] + Cnk[q[2]][3] + Cnk[q[3]][4];
}
export function cornPermOf(c) { return permToIndex(c.cp); }
export function udEdgePermOf(c) {
  // UD edges (values 0..7) at slots 0..7, in slot order.
  const p = new Array(8);
  for (let i = 0; i < 8; i++) p[i] = c.ep[i];
  return permToIndex(p);
}
export function slicePermOf(c) {
  const p = new Array(4);
  for (let i = 0; i < 4; i++) p[i] = c.ep[8 + i] - 8;
  return permToIndex(p);
}

// Decode helpers (used only while building move tables).
function decodeTwist(t, co) {
  let s = 0;
  for (let i = 0; i < 7; i++) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3;
}
function decodeFlip(f, eo) {
  let s = 0;
  for (let i = 0; i < 11; i++) { eo[i] = f % 2; s += eo[i]; f = (f / 2) | 0; }
  eo[11] = s % 2;
}
function decodeSlice(s, slots) {
  // Inverse of the reversed combination ranking: decode q1<q2<q3<q4 with
  // s = C(q1,1)+C(q2,2)+C(q3,3)+C(q4,4) (greedy from k=4 down), then the
  // actual slots are 11 - q in reverse order.
  let rem = s;
  let upper = 12;
  const q = new Array(4);
  for (let k = 4; k >= 1; k--) {
    let p = upper - 1;
    while (Cnk[p][k] > rem) p--;
    q[k - 1] = p;
    rem -= Cnk[p][k];
    upper = p;
  }
  for (let k = 0; k < 4; k++) slots[k] = 11 - q[3 - k];
}

// ---------- move tables ----------
// All 18 moves (face*3+power). Built by composing the six quarter-turns.
export function buildMoveTables() {
  const moves = [];
  for (let f = 0; f < 6; f++) for (let p = 0; p < 3; p++) moves.push(composedMove(f, p));

  const twistMove = new Int16Array(2187 * 18);
  const flipMove = new Int16Array(2048 * 18);
  const sliceMove = new Int16Array(495 * 18);
  const co = new Array(8), co2 = new Array(8);
  const eo = new Array(12), eo2 = new Array(12);
  const occ = new Array(12), occ2 = new Array(12);
  const slots = new Array(4);
  for (let t = 0; t < 2187; t++) {
    decodeTwist(t, co);
    for (let m = 0; m < 18; m++) {
      const mv = moves[m];
      for (let to = 0; to < 8; to++) co2[to] = (co[mv.cp[to]] + mv.co[to]) % 3;
      let nt = 0;
      for (let i = 6; i >= 0; i--) nt = nt * 3 + co2[i];
      twistMove[t * 18 + m] = nt;
    }
  }
  for (let f = 0; f < 2048; f++) {
    decodeFlip(f, eo);
    for (let m = 0; m < 18; m++) {
      const mv = moves[m];
      for (let to = 0; to < 12; to++) eo2[to] = (eo[mv.ep[to]] + mv.eo[to]) % 2;
      let nf = 0;
      for (let i = 10; i >= 0; i--) nf = nf * 2 + eo2[i];
      flipMove[f * 18 + m] = nf;
    }
  }
  for (let s = 0; s < 495; s++) {
    decodeSlice(s, slots);
    for (let i = 0; i < 12; i++) occ[i] = 0;
    for (let k = 0; k < 4; k++) occ[slots[k]] = 1;
    for (let m = 0; m < 18; m++) {
      const mv = moves[m];
      // New slot set: to is occupied after the move iff mv.ep[to] was occupied.
      for (let to = 0; to < 12; to++) occ2[to] = occ[mv.ep[to]];
      // Encode with the reversed ranking: scan slots from 11 down so the
      // reversed indices come out ascending.
      let ns = 0, k = 0;
      for (let to = 11; to >= 0; to--) if (occ2[to]) { ns += Cnk[11 - to][k + 1]; k++; }
      sliceMove[s * 18 + m] = ns;
    }
  }

  // Phase-2 moves: U,U2,U',D,D2,D',R2,L2,F2,B2 (10 moves).
  // Move numbers are face*3+power with faces U=0,R=1,F=2,D=3,L=4,B=5.
  const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16]; // U,U2,U',D,D2,D',R2,L2,F2,B2
  const cornPermMove = new Uint16Array(40320 * 10);
  const udEdgeMove = new Uint16Array(40320 * 10);
  const slicePermMove = new Uint8Array(24 * 10);
  const cp = new Array(8), cp2 = new Array(8);
  const ep = new Array(8), ep2 = new Array(8);
  const sp = new Array(4), sp2 = new Array(4);
  for (let i = 0; i < 40320; i++) {
    indexToPerm(i, 8, cp);
    for (let k = 0; k < 10; k++) {
      const mv = moves[P2[k]];
      for (let to = 0; to < 8; to++) cp2[to] = cp[mv.cp[to]];
      cornPermMove[i * 10 + k] = permToIndex(cp2);
    }
  }
  for (let i = 0; i < 40320; i++) {
    indexToPerm(i, 8, ep);
    for (let k = 0; k < 10; k++) {
      const mv = moves[P2[k]];
      for (let to = 0; to < 8; to++) ep2[to] = ep[mv.ep[to]];
      udEdgeMove[i * 10 + k] = permToIndex(ep2);
    }
  }
  for (let i = 0; i < 24; i++) {
    indexToPerm(i, 4, sp);
    for (let k = 0; k < 10; k++) {
      const mv = moves[P2[k]];
      for (let to = 0; to < 4; to++) sp2[to] = sp[mv.ep[8 + to] - 8];
      slicePermMove[i * 10 + k] = permToIndex(sp2);
    }
  }
  return { twistMove, flipMove, sliceMove, cornPermMove, udEdgeMove, slicePermMove, P2 };
}

// ---------- pruning tables (BFS over a pair of coordinates) ----------
// state = a * nB + b; neighbours via move tables moveA (nA x nMoves) and
// moveB (nB x nMoves). dist is Uint8 (255 = unvisited; max depth < 20 here).
function bfsPair(nA, nB, moveA, moveB, nMoves) {
  const N = nA * nB;
  const dist = new Uint8Array(N).fill(255);
  const q = new Int32Array(N);
  dist[0] = 0;
  q[0] = 0;
  let head = 0, tail = 1;
  while (head < tail) {
    const s = q[head++];
    const a = (s / nB) | 0;
    const b = s - a * nB;
    const d = dist[s] + 1;
    const baseA = a * nMoves, baseB = b * nMoves;
    for (let m = 0; m < nMoves; m++) {
      const ns = moveA[baseA + m] * nB + moveB[baseB + m];
      if (dist[ns] === 255) { dist[ns] = d; q[tail++] = ns; }
    }
  }
  return dist;
}

export function buildPruning(mt) {
  const pTwistSlice = bfsPair(2187, 495, mt.twistMove, mt.sliceMove, 18);
  const pFlipSlice = bfsPair(2048, 495, mt.flipMove, mt.sliceMove, 18);
  const pTwistFlip = bfsPair(2187, 2048, mt.twistMove, mt.flipMove, 18);
  const pCornSlice = bfsPair(40320, 24, mt.cornPermMove, mt.slicePermMove, 10);
  const pEdgeSlice = bfsPair(40320, 24, mt.udEdgeMove, mt.slicePermMove, 10);
  return { pTwistSlice, pFlipSlice, pTwistFlip, pCornSlice, pEdgeSlice };
}

export function maxPruning(p) {
  let mx = 0;
  for (let i = 0; i < p.length; i++) if (p[i] !== 255 && p[i] > mx) mx = p[i];
  return mx;
}
