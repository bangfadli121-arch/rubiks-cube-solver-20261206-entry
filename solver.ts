// solver.ts — Kociemba two-phase Rubik's cube solver, written from scratch.
//
// Coordinate-level representation (corner/edge orientation & permutation),
// move tables and pruning tables built at runtime from the move definitions,
// phase-1 DFS with a leaf pool + phase-2 IDA*, and a pass-based anytime
// driver whose budget is a NODE count (deterministic; this program never
// reads a clock, a file, or the environment for variation).
//
// No code is copied from the kit baseline, min2phase, kociemba, or any other
// solver. The cube model (cubie coordinates and the 18 quarter-turn moves)
// follows the public facelet specification used by the kit's cube model.

export const FACES = 'URFDLB';

function f(face: string, n: number): number {
  return 9 * FACES.indexOf(face) + n - 1;
}

export const CORNER_FACELET: number[][] = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
export const EDGE_FACELET: number[][] = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// BASIC face turns as cubie permutations (cubejs convention).
// cp[to] = piece now at `to` came from cp[to]; co[to] added (mod 3).
const URF = 0, UFL = 1, ULB = 2, UBR = 3, DFR = 4, DLF = 5, DBL = 6, DRB = 7;
const UR = 0, UF = 1, UL = 2, UB = 3, DR = 4, DF = 5, DL = 6, DB = 7, FR = 8, FL = 9, BL = 10, BR = 11;
export type Basic = { cp: number[]; co: number[]; ep: number[]; eo: number[] };
export const BASIC: Basic[] = [
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

export function moveName(m: number): string {
  return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];
}
export const G1_MOVES = [0, 1, 2, 9, 10, 11, 4, 7, 13, 16]; // U U2 U' D D2 D' R2 F2 L2 B2

// ---------- small combinatorics ----------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function Cnk(n: number, k: number): number {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}
// Lehmer-code rank of a permutation p[0..n-1] of 0..n-1.
export function permRank(p: number[]): number {
  let r = 0;
  const n = p.length;
  for (let i = 0; i < n; i++) {
    let c = 0;
    for (let j = i + 1; j < n; j++) if (p[j] < p[i]) c++;
    r += c * FACT[n - 1 - i];
  }
  return r;
}
export function permUnrank(rank: number, n: number, out: number[]): number[] {
  const avail: number[] = [];
  for (let i = 0; i < n; i++) avail.push(i);
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i];
    const q = (rank / f) | 0;
    rank -= q * f;
    out[i] = avail[q];
    avail.splice(q, 1);
  }
  return out;
}
// Combination rank of sorted positions pos[0..3] (0..11), C(p0,1)+C(p1,2)+C(p2,3)+C(p3,4).
export function combRank(pos: number[]): number {
  return Cnk(pos[0], 1) + Cnk(pos[1], 2) + Cnk(pos[2], 3) + Cnk(pos[3], 4);
}
export function combUnrank(rank: number, out: number[]): number[] {
  let r = rank;
  for (let k = 4; k >= 1; k--) {
    let p = k - 1;
    while (Cnk(p + 1, k) <= r) p++;
    out[k - 1] = p;
    r -= Cnk(p, k);
  }
  return out;
}

// ---------- coordinate encode/decode ----------
// twist: co[0..6] base-3 (co[7] determined by sum 0 mod 3).
export function twistEncode(co: number[]): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + co[i];
  return t;
}
export function twistDecode(t: number, co: number[]): number[] {
  let s = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; s += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (s % 3)) % 3;
  return co;
}
// flip: eo[0..10] bits (eo[11] = parity).
export function flipEncode(eo: number[]): number {
  let v = 0;
  for (let i = 0; i < 11; i++) v = v * 2 + eo[i];
  return v;
}
export function flipDecode(v: number, eo: number[]): number[] {
  let s = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = v & 1; s += eo[i]; v >>= 1; }
  eo[11] = s & 1;
  return eo;
}

// ---------- move tables (built at runtime from BASIC) ----------
export type MoveTables = {
  twistMove: Uint16Array; flipMove: Uint16Array; sliceMove: Uint16Array;
  cpMove: Uint16Array; cpMove2: Uint16Array; epuMove: Uint16Array; epsMove: Uint8Array;
};

export function buildMoveTables(): MoveTables {
  const co = new Array<number>(8), co2 = new Array<number>(8);
  const eo = new Array<number>(12), eo2 = new Array<number>(12);
  const cp = new Array<number>(8), cp2 = new Array<number>(8);
  const twistMove = new Uint16Array(2187 * 18);
  const flipMove = new Uint16Array(2048 * 18);
  const sliceMove = new Uint16Array(495 * 18);
  const cpMove = new Uint16Array(40320 * 18);
  const epuMove = new Uint16Array(40320 * 10); // G1 moves only
  const epsMove = new Uint8Array(24 * 10);
  const pos = new Array<number>(4), pos2 = new Array<number>(4);
  // twist / flip / slice
  for (let t = 0; t < 2187; t++) {
    twistDecode(t, co);
    for (let m = 0; m < 18; m++) {
      const b = BASIC[(m / 3) | 0];
      const k = (m % 3) + 1;
      for (let r = 0; r < k; r++) {
        for (let i = 0; i < 8; i++) { cp2[i] = co[b.cp[i]]; co2[i] = (co[b.cp[i]] + b.co[i]) % 3; }
        for (let i = 0; i < 8; i++) co[i] = co2[i];
      }
      twistMove[t * 18 + m] = twistEncode(co);
      twistDecode(t, co); // restore
    }
  }
  for (let v = 0; v < 2048; v++) {
    flipDecode(v, eo);
    for (let m = 0; m < 18; m++) {
      const b = BASIC[(m / 3) | 0];
      const k = (m % 3) + 1;
      for (let r = 0; r < k; r++) {
        for (let i = 0; i < 12; i++) eo2[i] = (eo[b.ep[i]] + b.eo[i]) & 1;
        for (let i = 0; i < 12; i++) eo[i] = eo2[i];
      }
      flipMove[v * 18 + m] = flipEncode(eo);
      flipDecode(v, eo);
    }
  }
  // slice: positions of middle edges (pieces 8..11) among 12 slots.
  for (let s = 0; s < 495; s++) {
    combUnrank(s, pos);
    const occ = new Array<boolean>(12).fill(false);
    for (let i = 0; i < 4; i++) occ[pos[i]] = true;
    for (let m = 0; m < 18; m++) {
      const b = BASIC[(m / 3) | 0];
      const k = (m % 3) + 1;
      const cur = occ.slice();
      for (let r = 0; r < k; r++) {
        const nxt = new Array<boolean>(12).fill(false);
        for (let to = 0; to < 12; to++) if (cur[b.ep[to]]) nxt[to] = true;
        for (let i = 0; i < 12; i++) cur[i] = nxt[i];
      }
      let j = 0;
      for (let i = 0; i < 12; i++) if (cur[i]) pos2[j++] = i;
      sliceMove[s * 18 + m] = combRank(pos2);
    }
  }
  // corner perm
  for (let r = 0; r < 40320; r++) {
    permUnrank(r, 8, cp);
    for (let m = 0; m < 18; m++) {
      const b = BASIC[(m / 3) | 0];
      const k = (m % 3) + 1;
      const cur = cp.slice();
      for (let rep = 0; rep < k; rep++) {
        for (let i = 0; i < 8; i++) cp2[i] = cur[b.cp[i]];
        for (let i = 0; i < 8; i++) cur[i] = cp2[i];
      }
      cpMove[r * 18 + m] = permRank(cur);
    }
  }
  // UD-edge perm (pieces 0..7) and slice-edge perm (pieces 8..11), G1 moves only.
  // For G1 moves, UD slots (0..7) permute among themselves, slice slots (8..11)
  // among themselves. Build via a full 12-edge array: a half turn leaves G1
  // midway, so the move must be applied whole to the full array, then the
  // UD/slice parts read off.
  const ep2 = new Array<number>(12);
  const sp = new Array<number>(4);
  for (let r = 0; r < 24; r++) {
    permUnrank(r, 4, sp);
    const full = new Array<number>(12);
    for (let i = 0; i < 8; i++) full[i] = i;
    for (let i = 0; i < 4; i++) full[8 + i] = 8 + sp[i];
    for (let gi = 0; gi < 10; gi++) {
      const m = G1_MOVES[gi];
      const b = BASIC[(m / 3) | 0];
      const k = (m % 3) + 1;
      const cur = full.slice();
      for (let rep = 0; rep < k; rep++) {
        for (let i = 0; i < 12; i++) ep2[i] = cur[b.ep[i]];
        for (let i = 0; i < 12; i++) cur[i] = ep2[i];
      }
      epsMove[r * 10 + gi] = permRank(cur.slice(8, 12).map((x) => x - 8));
    }
  }
  for (let r = 0; r < 40320; r++) {
    permUnrank(r, 8, cp); // UD-edge pieces 0..7 in UD slots; slice pieces solved.
    const full = new Array<number>(12);
    for (let i = 0; i < 8; i++) full[i] = cp[i];
    for (let i = 8; i < 12; i++) full[i] = i;
    for (let gi = 0; gi < 10; gi++) {
      const m = G1_MOVES[gi];
      const b = BASIC[(m / 3) | 0];
      const k = (m % 3) + 1;
      const cur = full.slice();
      for (let rep = 0; rep < k; rep++) {
        for (let i = 0; i < 12; i++) ep2[i] = cur[b.ep[i]];
        for (let i = 0; i < 12; i++) cur[i] = ep2[i];
      }
      epuMove[r * 10 + gi] = permRank(cur.slice(0, 8));
    }
  }
  const cpMove2 = new Uint16Array(40320 * 10); // corner perm, G1 moves only
  for (let r = 0; r < 40320; r++) {
    permUnrank(r, 8, cp);
    for (let gi = 0; gi < 10; gi++) cpMove2[r * 10 + gi] = cpMove[r * 18 + G1_MOVES[gi]];
  }
  return { twistMove, flipMove, sliceMove, cpMove, cpMove2, epuMove, epsMove };
}

// ---------- pruning tables (BFS) ----------
// All move tables in a pair share one stride; `cols` lists the columns tried.
// BFS starts at `start` (the solved state's index).
export type BfsResult = { dist: Int8Array; maxd: number; reached: number };
function bfsPair(tabA: Uint16Array | Uint8Array, nA: number, tabB: Uint16Array | Uint8Array, nB: number, stride: number, cols: number[], start: number): BfsResult {
  const N = nA * nB;
  const dist = new Int8Array(N).fill(-1);
  dist[start] = 0;
  const q = new Int32Array(N);
  let qh = 0, qt = 0;
  q[qt++] = start;
  let maxd = 0;
  while (qh < qt) {
    const s = q[qh++];
    const a = (s / nB) | 0, b = s % nB;
    const d = dist[s];
    for (let ci = 0; ci < cols.length; ci++) {
      const col = cols[ci];
      const na = tabA[a * stride + col];
      const nb = tabB[b * stride + col];
      const ns = na * nB + nb;
      if (dist[ns] < 0) { dist[ns] = d + 1; if (d + 1 > maxd) maxd = d + 1; q[qt++] = ns; }
    }
  }
  return { dist, maxd, reached: qt };
}
function bfsSingle(tab: Uint16Array | Uint8Array, n: number, stride: number, cols: number[], start: number): BfsResult {
  const dist = new Int8Array(n).fill(-1);
  dist[start] = 0;
  const q = new Int32Array(n);
  let qh = 0, qt = 0;
  q[qt++] = start;
  let maxd = 0;
  while (qh < qt) {
    const s = q[qh++];
    const d = dist[s];
    for (let ci = 0; ci < cols.length; ci++) {
      const ns = tab[s * stride + cols[ci]];
      if (dist[ns] < 0) { dist[ns] = d + 1; if (d + 1 > maxd) maxd = d + 1; q[qt++] = ns; }
    }
  }
  return { dist, maxd, reached: qt };
}

// ---------- cubie state: parse / apply / verify ----------
// A cube state: {cp[8], co[8], ep[12], eo[12]} (kit convention).
export type CubieState = { cp: number[]; co: number[]; ep: number[]; eo: number[] };
export function solvedState(): CubieState {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
export function cloneState(s: CubieState): CubieState {
  return { cp: s.cp.slice(), co: s.co.slice(), ep: s.ep.slice(), eo: s.eo.slice() };
}
export function isSolvedState(s: CubieState): boolean {
  for (let i = 0; i < 8; i++) if (s.cp[i] !== i || s.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (s.ep[i] !== i || s.eo[i] !== 0) return false;
  return true;
}
// Apply one basic face turn (face 0..5) `k` times (k=1,2,3 quarter turns).
export function applyBasic(s: CubieState, face: number, k: number): CubieState {
  const b = BASIC[face];
  for (let r = 0; r < k; r++) {
    const cp = new Array<number>(8), co = new Array<number>(8), ep = new Array<number>(12), eo = new Array<number>(12);
    for (let i = 0; i < 8; i++) { cp[i] = s.cp[b.cp[i]]; co[i] = (s.co[b.cp[i]] + b.co[i]) % 3; }
    for (let i = 0; i < 12; i++) { ep[i] = s.ep[b.ep[i]]; eo[i] = (s.eo[b.ep[i]] + b.eo[i]) & 1; }
    s.cp = cp; s.co = co; s.ep = ep; s.eo = eo;
  }
  return s;
}
// Apply a move number m (face*3+power) once.
export function applyMove(s: CubieState, m: number): CubieState { return applyBasic(s, (m / 3) | 0, (m % 3) + 1); }
export function applyMoves(s: CubieState, moves: number[]): CubieState { for (const m of moves) applyMove(s, m); return s; }
export function invertMove(m: number): number { const p = m % 3; return p === 1 ? m : m + (p === 0 ? 2 : -2); }
export function invertMoves(moves: number[]): number[] { return moves.map(invertMove).reverse(); }

export function toFacelets(s: CubieState): string {
  const out = new Array<string>(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + s.co[i]) % 3]] = CORNER_COLOR[s.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + s.eo[i]) % 2]] = EDGE_COLOR[s.ep[i]][n];
  return out.join('');
}
export function fromFacelets(str: string): CubieState | null {
  if (typeof str !== 'string' || !/^[URFDLB]{54}$/.test(str)) return null;
  for (let i = 0; i < 6; i++) if (str[9 * i + 4] !== FACES[i]) return null;
  const c = solvedState();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && str[CORNER_FACELET[i][ori]] !== 'U' && str[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = str[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = str[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === str[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = str[EDGE_FACELET[i][0]];
    const b = str[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== str) return null;
  return c;
}
// Coordinates of a cubie state.
export type Coords = { twist: number; flip: number; slice: number; cp: number; epu: number; eps: number };
export function coordsOf(s: CubieState): Coords {
  const twist = twistEncode(s.co);
  const flip = flipEncode(s.eo);
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (s.ep[i] >= 8) pos.push(i);
  const slice = combRank(pos);
  const cp = permRank(s.cp);
  const ud: number[] = [];
  for (let i = 0; i < 8; i++) ud.push(s.ep[i]);
  const epu = permRank(ud);
  const sl: number[] = [];
  for (let i = 8; i < 12; i++) sl.push(s.ep[i] - 8);
  const eps = permRank(sl);
  return { twist, flip, slice, cp, epu, eps };
}

// ---------- relabelling: the 24 cube rotations ----------
// Face geometry: normal, up (decreasing row), right (increasing col).
const FACE_GEO = [
  { n: [0, 1, 0], up: [0, 0, -1], right: [1, 0, 0] },  // U
  { n: [1, 0, 0], up: [0, 1, 0], right: [0, 0, -1] },  // R
  { n: [0, 0, 1], up: [0, 1, 0], right: [1, 0, 0] },  // F
  { n: [0, -1, 0], up: [0, 0, 1], right: [1, 0, 0] },  // D
  { n: [-1, 0, 0], up: [0, 1, 0], right: [0, 0, 1] },  // L
  { n: [0, 0, -1], up: [0, 1, 0], right: [-1, 0, 0] },  // B
];
function rotVec(R: number[][], v: number[]): number[] {
  const out = [0, 0, 0];
  for (let i = 0; i < 3; i++) out[R[i][0]] += R[i][1] * v[i];
  return out;
}
function vecKey(v: number[]): string { return v.join(','); }
export type Rotation = { R: number[][]; faceletPerm: number[]; newFaceOf: number[]; oldFaceOf: number[] };
function buildRotations(): Rotation[] {
  const perms = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const signs = [[1, 1, 1], [1, 1, -1], [1, -1, 1], [1, -1, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1]];
  const rotations: Rotation[] = [];
  const normalToFace = new Map<string, number>();
  for (let f = 0; f < 6; f++) normalToFace.set(vecKey(FACE_GEO[f].n), f);
  for (const p of perms) {
    let inv = 0;
    for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) if (p[i] > p[j]) inv++;
    const pSign = inv % 2 === 0 ? 1 : -1;
    for (const s of signs) {
      const det = pSign * s[0] * s[1] * s[2];
      if (det !== 1) continue;
      const R = [0, 1, 2].map((i) => [p[i], s[i]]);
      const faceletPerm = new Array<number>(54);
      const newFaceOf = new Array<number>(6);
      for (let f = 0; f < 6; f++) {
        const g = FACE_GEO[f];
        const n2 = rotVec(R, g.n);
        const f2 = normalToFace.get(vecKey(n2)) as number;
        newFaceOf[f] = f2;
        for (let row = 0; row < 3; row++) {
          for (let col = 0; col < 3; col++) {
            const pos = [g.n[0] + g.up[0] * (1 - row) + g.right[0] * (col - 1),
                         g.n[1] + g.up[1] * (1 - row) + g.right[1] * (col - 1),
                         g.n[2] + g.up[2] * (1 - row) + g.right[2] * (col - 1)];
            const pos2 = rotVec(R, pos);
            const g2 = FACE_GEO[f2];
            const row2 = 1 - (pos2[0] * g2.up[0] + pos2[1] * g2.up[1] + pos2[2] * g2.up[2]);
            const col2 = 1 + (pos2[0] * g2.right[0] + pos2[1] * g2.right[1] + pos2[2] * g2.right[2]);
            faceletPerm[9 * f + 3 * row + col] = 9 * f2 + 3 * row2 + col2;
          }
        }
      }
      const oldFaceOf = new Array<number>(6);
      for (let f = 0; f < 6; f++) oldFaceOf[newFaceOf[f]] = f;
      rotations.push({ R, faceletPerm, newFaceOf, oldFaceOf });
    }
  }
  return rotations;
}
export const ROTATIONS: Rotation[] = buildRotations();
function mustState(s: CubieState | null): CubieState {
  if (s === null) throw new Error('invalid cube state');
  return s;
}
export function relabelState(s: CubieState, rot: Rotation): CubieState {
  // Relabel by rotation: sticker at slot i moves to slot faceletPerm[i] AND
  // its colour is renamed by the same rotation (newFaceOf). Both are needed:
  // positions alone would leave the wrong colour on each face centre.
  const fl = toFacelets(s);
  const out = new Array<string>(54);
  for (let i = 0; i < 54; i++) out[rot.faceletPerm[i]] = FACES[rot.newFaceOf[FACES.indexOf(fl[i])]];
  return mustState(fromFacelets(out.join('')));
}
// Map a move (relabeled frame) back to the original frame: face F -> oldFaceOf[F].
export function mapMoveBack(m: number, rot: Rotation): number {
  const face = (m / 3) | 0;
  return rot.oldFaceOf[face] * 3 + (m % 3);
}
export function invertState(s: CubieState): CubieState {
  const inv = solvedState();
  for (let i = 0; i < 8; i++) { inv.cp[s.cp[i]] = i; inv.co[s.cp[i]] = (3 - s.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { inv.ep[s.ep[i]] = i; inv.eo[s.ep[i]] = s.eo[i]; }
  return inv;
}
export function verifySolution(orig: CubieState, moves: number[]): boolean {
  const c = cloneState(orig);
  applyMoves(c, moves);
  return isSolvedState(c);
}

// ---------- pruning tables ----------
export type PruneTables = {
  p1_st: BfsResult; p1_sf: BfsResult; p1_tf: BfsResult;
  p2_cp: BfsResult; p2_epu: BfsResult; p2_eps: BfsResult;
  p2_cpEps: BfsResult; p2_epuEps: BfsResult;
};
export function buildPruning(T: MoveTables): PruneTables {
  const ALL18 = [...Array(18).keys()];
  const G10 = [...Array(10).keys()];
  const p1_st = bfsPair(T.sliceMove, 495, T.twistMove, 2187, 18, ALL18, 494 * 2187);
  const p1_sf = bfsPair(T.sliceMove, 495, T.flipMove, 2048, 18, ALL18, 494 * 2048);
  const p1_tf = bfsPair(T.twistMove, 2187, T.flipMove, 2048, 18, ALL18, 0);
  const p2_cp = bfsSingle(T.cpMove2, 40320, 10, G10, 0);
  const p2_epu = bfsSingle(T.epuMove, 40320, 10, G10, 0);
  const p2_eps = bfsSingle(T.epsMove, 24, 10, G10, 0);
  const p2_cpEps = bfsPair(T.cpMove2, 40320, T.epsMove, 24, 10, G10, 0);
  const p2_epuEps = bfsPair(T.epuMove, 40320, T.epsMove, 24, 10, G10, 0);
  return { p1_st, p1_sf, p1_tf, p2_cp, p2_epu, p2_eps, p2_cpEps, p2_epuEps };
}
export function h1(P: PruneTables, twist: number, flip: number, slice: number): number {
  const a = P.p1_st.dist[slice * 2187 + twist];
  const b = P.p1_sf.dist[slice * 2048 + flip];
  const c = P.p1_tf.dist[twist * 2048 + flip];
  return a > b ? (a > c ? a : c) : (b > c ? b : c);
}
export function h2(P: PruneTables, cp: number, epu: number, eps: number): number {
  let h = P.p2_cp.dist[cp];
  const b = P.p2_epu.dist[epu]; if (b > h) h = b;
  const c = P.p2_eps.dist[eps]; if (c > h) h = c;
  const d = P.p2_cpEps.dist[cp * 24 + eps]; if (d > h) h = d;
  const e = P.p2_epuEps.dist[epu * 24 + eps]; if (e > h) h = e;
  return h;
}

// ---------- search ----------
// allowed-next-move masks: after move m, forbid same face and the reverse
// opposite face (after D forbid U, after L forbid R, after B forbid F).
const REVERSE_OPP: Record<number, number> = { 3: 0, 4: 1, 5: 2 }; // face -> forbidden face after it
const ALLOWED_NEXT = new Array<number>(18).fill(0);
for (let m = 0; m < 18; m++) {
  const f = (m / 3) | 0;
  let mask = 0;
  for (let n = 0; n < 18; n++) {
    const nf = (n / 3) | 0;
    if (nf === f) continue;
    if (REVERSE_OPP[f] !== undefined && nf === REVERSE_OPP[f]) continue;
    mask |= 1 << n;
  }
  ALLOWED_NEXT[m] = mask;
}
// G1 version: indices into G1_MOVES.
const G1_FACE = G1_MOVES.map((m) => (m / 3) | 0);
const ALLOWED_G1 = new Array<number>(10).fill(0);
for (let gi = 0; gi < 10; gi++) {
  const f = G1_FACE[gi];
  let mask = 0;
  for (let gj = 0; gj < 10; gj++) {
    const nf = G1_FACE[gj];
    if (nf === f) continue;
    if (REVERSE_OPP[f] !== undefined && nf === REVERSE_OPP[f]) continue;
    mask |= 1 << gj;
  }
  ALLOWED_G1[gi] = mask;
}

export type Variant = { rot: Rotation | null; inv: boolean };
export type Leaf = {
  d1: number; moves: number[]; cp: number; epu: number; eps: number;
  h2: number; variant: number; variantDef: Variant;
};
export type SearchCtx = {
  T: MoveTables; P: PruneTables; nodes: number; limit: number;
  leaves: Map<number, Leaf>; variant: number; variantDef: Variant;
};
export type Best = { moves: number[]; len: number } | null;

function leafSort(a: Leaf, b: Leaf): number {
  const la = a.d1 + a.h2, lb = b.d1 + b.h2;
  if (la !== lb) return la - lb;
  if (a.d1 !== b.d1) return a.d1 - b.d1;
  const sa = a.moves.join(','), sb = b.moves.join(',');
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

// Phase-1 DFS: enumerate G1 leaves of `cube` (variant frame) up to maxD1.
// Leaves recorded with replay. Returns true when the node budget is exhausted.
export function phase1DFS(ctx: SearchCtx, cube: CubieState, maxD1: number): boolean {
  const { T, P } = ctx;
  const tm = T.twistMove, fm = T.flipMove, sm = T.sliceMove;
  const c0 = coordsOf(cube);
  const path = new Int32Array(16);
  const leaves = ctx.leaves;
  let aborted = false;
  function recordLeaf(d: number): void {
    // replay path on the variant cube to get full coords
    const st = cloneState(cube);
    for (let i = 0; i < d; i++) applyMove(st, path[i]);
    const c = coordsOf(st);
    const key = (c.cp * 40320 + c.epu) * 24 + c.eps;
    const prev = leaves.get(key);
    if (prev !== undefined && prev.d1 <= d) return;
    const h = h2(P, c.cp, c.epu, c.eps);
    leaves.set(key, { d1: d, moves: Array.from(path.slice(0, d)), cp: c.cp, epu: c.epu, eps: c.eps, h2: h, variant: ctx.variant, variantDef: ctx.variantDef });
  }
  function dfs(twist: number, flip: number, slice: number, depth: number, lastMask: number): void {
    if (aborted) return;
    if (++ctx.nodes > ctx.limit) { aborted = true; return; }
    if (twist === 0 && flip === 0 && slice === 494) { recordLeaf(depth); return; }
    if (depth === maxD1) return;
    const h = h1(P, twist, flip, slice);
    if (depth + h > maxD1) return;
    for (let m = 0; m < 18; m++) {
      if (!(lastMask & (1 << m))) continue;
      path[depth] = m;
      dfs(tm[twist * 18 + m], fm[flip * 18 + m], sm[slice * 18 + m], depth + 1, ALLOWED_NEXT[m]);
      if (aborted) return;
    }
  }
  dfs(c0.twist, c0.flip, c0.slice, 0, (1 << 18) - 1);
  return aborted;
}

// Phase-2 IDA*: shortest G1 solution for leaf coords, total < bestLen.
// Returns move array (G1 indices) or null. ctx.nodes/limit shared.
export function phase2Search(ctx: SearchCtx, leaf: Leaf, bestLen: number): number[] | null {
  const { T, P } = ctx;
  const cm = T.cpMove2, em = T.epuMove, sm = T.epsMove;
  const limit = bestLen - leaf.d1 - 1; // need d2 <= limit
  if (limit < leaf.h2) return null;
  const path = new Int32Array(24);
  let aborted = false;
  let found: number[] | null = null;
  function dfs(cp: number, epu: number, eps: number, depth: number, lastMask: number, maxD: number): void {
    if (found !== null || aborted) return;
    if (++ctx.nodes > ctx.limit) { aborted = true; return; }
    if (cp === 0 && epu === 0 && eps === 0) { found = Array.from(path.slice(0, depth)); return; }
    if (depth === maxD) return;
    const h = h2(P, cp, epu, eps);
    if (depth + h > maxD) return;
    for (let gi = 0; gi < 10; gi++) {
      if (!(lastMask & (1 << gi))) continue;
      path[depth] = gi;
      dfs(cm[cp * 10 + gi], em[epu * 10 + gi], sm[eps * 10 + gi], depth + 1, ALLOWED_G1[gi], maxD);
      if (found !== null || aborted) return;
    }
  }
  for (let d = leaf.h2; d <= limit; d++) {
    dfs(leaf.cp, leaf.epu, leaf.eps, 0, (1 << 10) - 1, d);
    if (found !== null || aborted) break;
  }
  return found;
}

// Map a leaf's phase-1 + phase-2 moves back to the original frame.
function mapLeafSolution(leaf: Leaf, p2: number[]): number[] {
  const v = leaf.variantDef;
  let moves = leaf.moves.concat(p2.map((gi) => G1_MOVES[gi]));
  if (v.inv) moves = invertMoves(moves);
  if (v.rot) moves = moves.map((m) => mapMoveBack(m, v.rot));
  return moves;
}

// collectLeaves: phase-1 enumeration for `variants` up to maxD1, merging into
// leafMap (dedup by G1 state, shortest d1 wins). Shared node budget across variants.
export function collectLeaves(orig: CubieState, T: MoveTables, P: PruneTables, variants: Variant[], maxD1: number, leafMap: Map<number, Leaf>, budget: number): number {
  const ctx: SearchCtx = { T, P, nodes: 0, limit: budget, leaves: leafMap, variant: 0, variantDef: { rot: null, inv: false } };
  for (let vi = 0; vi < variants.length; vi++) {
    const v = variants[vi];
    let vc = orig;
    if (v.rot) vc = relabelState(vc, v.rot);
    if (v.inv) vc = invertState(vc);
    ctx.variant = vi;
    ctx.variantDef = v;
    if (phase1DFS(ctx, vc, maxD1)) break; // budget exhausted
  }
  return ctx.nodes;
}
// improveFromLeaves: phase-2 on pooled leaves (best lower bound first), updating best.
// best = {moves, len} or null. Returns {best, nodes}.
export function improveFromLeaves(orig: CubieState, T: MoveTables, P: PruneTables, leafMap: Map<number, Leaf>, best: Best, budget: number, leafP2Cap: number): { best: Best; nodes: number } {
  const ctx: SearchCtx = { T, P, nodes: 0, limit: budget, leaves: leafMap, variant: 0, variantDef: { rot: null, inv: false } };
  let bestLen = best === null ? 99 : best.len;
  let bestMoves = best === null ? null : best.moves;
  const leaves = Array.from(leafMap.values());
  leaves.sort(leafSort);
  for (let li = 0; li < leaves.length; li++) {
    const leaf = leaves[li];
    if (leaf.d1 + leaf.h2 >= bestLen) continue;
    if (ctx.nodes >= budget) break;
    const saveLimit = ctx.limit;
    ctx.limit = Math.min(budget, ctx.nodes + leafP2Cap);
    const p2 = phase2Search(ctx, leaf, bestLen);
    ctx.limit = saveLimit;
    if (p2 === null) continue;
    const total = leaf.d1 + p2.length;
    if (total >= bestLen) continue;
    const moves = mapLeafSolution(leaf, p2);
    if (!verifySolution(orig, moves)) continue;
    bestMoves = moves;
    bestLen = total;
  }
  return { best: bestMoves === null ? null : { moves: bestMoves, len: bestLen }, nodes: ctx.nodes };
}

// ---------- solveSet: anytime driver over a set of cubes ----------
// Pass 0: depth-11 leaves, all 6 variants (3 axes x direct/inverse).
// Pass 1: depth-12 leaves, UD axis variants, worst-first.
// Pass 2: depth-12 leaves, R/F axis variants, worst-first.
// Ordering uses move count only (par is not in /input at grading time):
// worst = most moves, ties by id. Unsolved cubes sort first.
// All budgets are NODE counts (deterministic). No clock is read.
export const TOTAL_NODE_BUDGET = 300000000;
export const LEAF_P2_CAP = 20000;
export type SetCube = { id: string; cube: CubieState };
export type SetResult = { results: { id: string; moves: number[] | null }[]; nodesUsed: number };

export function solveSet(cubes: SetCube[], T: MoveTables, P: PruneTables): SetResult {
  const rotR = ROTATIONS.find((r) => r.newFaceOf[0] === 1) as Rotation;
  const rotF = ROTATIONS.find((r) => r.newFaceOf[0] === 2) as Rotation;
  const VAR_URF: Variant[] = [
    { rot: null, inv: false }, { rot: null, inv: true },
    { rot: rotR, inv: false }, { rot: rotR, inv: true },
    { rot: rotF, inv: false }, { rot: rotF, inv: true },
  ];
  const VAR_UD: Variant[] = [{ rot: null, inv: false }, { rot: null, inv: true }];
  const VAR_RF: Variant[] = [
    { rot: rotR, inv: false }, { rot: rotR, inv: true },
    { rot: rotF, inv: false }, { rot: rotF, inv: true },
  ];
  let used = 0;
  const state = cubes.map((c) => ({ id: c.id, cube: c.cube, leafMap: new Map<number, Leaf>(), best: null as Best }));
  const worstFirst = () => state.slice().sort((a, b) => {
    const la = a.best === null ? 1e9 : a.best.len;
    const lb = b.best === null ? 1e9 : b.best.len;
    if (la !== lb) return lb - la; // most moves first
    return a.id < b.id ? -1 : 1;
  });
  // Pass 0
  for (const s of state) {
    if (isSolvedState(s.cube)) { s.best = { moves: [], len: 0 }; continue; }
    used += collectLeaves(s.cube, T, P, VAR_URF, 11, s.leafMap, Math.min(12000000, TOTAL_NODE_BUDGET - used));
    const r = improveFromLeaves(s.cube, T, P, s.leafMap, s.best, 20000000, LEAF_P2_CAP);
    used += r.nodes;
    s.best = r.best;
  }
  // Rescue: a cube still without a solution after pass 0 has a pathologically
  // hard phase-2 (its leaves' h2 badly underestimates the true distance, so
  // the 20k per-leaf cap aborts every leaf). Retry its best leaves with a
  // much larger per-leaf cap. This only ever triggers for such cubes — normal
  // cubes always have a solution by now, so it costs them nothing.
  for (const s of state) {
    if (s.best !== null) continue;
    if (used >= TOTAL_NODE_BUDGET) break;
    const r = improveFromLeaves(s.cube, T, P, s.leafMap, s.best, Math.min(12000000, TOTAL_NODE_BUDGET - used), 3000000);
    used += r.nodes;
    s.best = r.best;
  }
  // Pass 1
  for (const s of worstFirst()) {
    if (used >= TOTAL_NODE_BUDGET) break;
    used += collectLeaves(s.cube, T, P, VAR_UD, 12, s.leafMap, Math.min(20000000, TOTAL_NODE_BUDGET - used));
    const r = improveFromLeaves(s.cube, T, P, s.leafMap, s.best, 20000000, LEAF_P2_CAP);
    used += r.nodes;
    s.best = r.best;
  }
  // Pass 2
  for (const s of worstFirst()) {
    if (used >= TOTAL_NODE_BUDGET) break;
    used += collectLeaves(s.cube, T, P, VAR_RF, 12, s.leafMap, Math.min(40000000, TOTAL_NODE_BUDGET - used));
    const r = improveFromLeaves(s.cube, T, P, s.leafMap, s.best, 20000000, LEAF_P2_CAP);
    used += r.nodes;
    s.best = r.best;
  }
  return { results: state.map((s) => ({ id: s.id, moves: s.best === null ? null : s.best.moves })), nodesUsed: used };
}
