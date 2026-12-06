// tables.ts — move tables + pruning tables two-phase Kociemba.
// Semua tabel dibangun saat startup dari kode (repo hanya berisi source).
// Ditulis dari nol untuk entry-v10.

import { solvedCubie, cloneCubie, applyMove, twistOf, twistToCo, flipOf, flipToEo, sliceOf, sliceToEp, cornOf, cornToCp, edgeOf, edgeToArr, slicePermOf, slicePermToArr } from './cube.ts';

// 18 move; 10 move fase-2: U U2 U' D D2 D' R2 L2 F2 B2
export const P2_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

export interface Tables {
  twistMove: Int16Array; // 2187*18
  flipMove: Int16Array;  // 2048*18
  sliceMove: Int16Array; // 495*18
  cornMove: Uint16Array; // 40320*10
  edgeMove: Uint16Array; // 40320*10
  slicePermMove: Uint8Array; // 24*10
  pTwistSlice: Uint8Array; // 2187*495
  pFlipSlice: Uint8Array;  // 2048*495
  pTwistFlip: Uint8Array;  // 2187*2048
  pCornSlice: Uint8Array;  // 40320*24
  pEdgeSlice: Uint8Array;  // 40320*24
}

function buildMoveTables(): Omit<Tables, 'pTwistSlice' | 'pFlipSlice' | 'pTwistFlip' | 'pCornSlice' | 'pEdgeSlice'> {
  const twistMove = new Int16Array(2187 * 18);
  const flipMove = new Int16Array(2048 * 18);
  const sliceMove = new Int16Array(495 * 18);
  for (let t = 0; t < 2187; t++) {
    const co = twistToCo(t);
    for (let m = 0; m < 18; m++) {
      const c = solvedCubie(); c.co = co.slice();
      applyMove(c, m);
      twistMove[t * 18 + m] = twistOf(c.co);
    }
  }
  for (let f = 0; f < 2048; f++) {
    const eo = flipToEo(f);
    for (let m = 0; m < 18; m++) {
      const c = solvedCubie(); c.eo = eo.slice();
      applyMove(c, m);
      flipMove[f * 18 + m] = flipOf(c.eo);
    }
  }
  for (let s = 0; s < 495; s++) {
    const ep = sliceToEp(s);
    for (let m = 0; m < 18; m++) {
      const c = solvedCubie(); c.ep = ep.slice();
      applyMove(c, m);
      sliceMove[s * 18 + m] = sliceOf(c.ep);
    }
  }
  const cornMove = new Uint16Array(40320 * 10);
  const edgeMove = new Uint16Array(40320 * 10);
  const slicePermMove = new Uint8Array(24 * 10);
  for (let p = 0; p < 40320; p++) {
    const cp = cornToCp(p);
    for (let k = 0; k < 10; k++) {
      const c = solvedCubie(); c.cp = cp.slice();
      applyMove(c, P2_MOVES[k]);
      cornMove[p * 10 + k] = cornOf(c.cp);
    }
  }
  for (let p = 0; p < 40320; p++) {
    const arr = edgeToArr(p);
    for (let k = 0; k < 10; k++) {
      // Representasi: edge UD di posisi 0..7 sesuai arr, edge slice solved di 8..11.
      const c = solvedCubie();
      c.ep = [...arr, 8, 9, 10, 11];
      applyMove(c, P2_MOVES[k]);
      edgeMove[p * 10 + k] = edgeOf(c.ep);
    }
  }
  for (let p = 0; p < 24; p++) {
    const arr = slicePermToArr(p);
    for (let k = 0; k < 10; k++) {
      const c = solvedCubie();
      c.ep = [0, 1, 2, 3, 4, 5, 6, 7, ...arr.map((x) => x + 8)];
      applyMove(c, P2_MOVES[k]);
      slicePermMove[p * 10 + k] = slicePermOf(c.ep);
    }
  }
  return { twistMove, flipMove, sliceMove, cornMove, edgeMove, slicePermMove };
}

// BFS generik: state di-encode jadi satu index; moveFn(idx, move) -> idx tetangga.
function bfs(size: number, moveCount: number, moveFn: (idx: number, mv: number) => number): Uint8Array {
  const tab = new Uint8Array(size).fill(255);
  const q = new Int32Array(size);
  tab[0] = 0;
  let head = 0; let tail = 0;
  q[tail++] = 0;
  while (head < tail) {
    const cur = q[head++];
    const d = tab[cur];
    for (let mv = 0; mv < moveCount; mv++) {
      const nx = moveFn(cur, mv);
      if (tab[nx] === 255) { tab[nx] = d + 1; q[tail++] = nx; }
    }
  }
  return tab;
}

export function buildTables(): Tables {
  const mt = buildMoveTables();
  const { twistMove, flipMove, sliceMove, cornMove, edgeMove, slicePermMove } = mt;

  const pTwistSlice = bfs(2187 * 495, 18, (idx, mv) => {
    const tw = (idx / 495) | 0; const sl = idx % 495;
    return twistMove[tw * 18 + mv] * 495 + sliceMove[sl * 18 + mv];
  });
  const pFlipSlice = bfs(2048 * 495, 18, (idx, mv) => {
    const fl = (idx / 495) | 0; const sl = idx % 495;
    return flipMove[fl * 18 + mv] * 495 + sliceMove[sl * 18 + mv];
  });
  const pTwistFlip = bfs(2187 * 2048, 18, (idx, mv) => {
    const tw = (idx / 2048) | 0; const fl = idx % 2048;
    return twistMove[tw * 18 + mv] * 2048 + flipMove[fl * 18 + mv];
  });
  const pCornSlice = bfs(40320 * 24, 10, (idx, mv) => {
    const cp = (idx / 24) | 0; const sp = idx % 24;
    return cornMove[cp * 10 + mv] * 24 + slicePermMove[sp * 10 + mv];
  });
  const pEdgeSlice = bfs(40320 * 24, 10, (idx, mv) => {
    const ep = (idx / 24) | 0; const sp = idx % 24;
    return edgeMove[ep * 10 + mv] * 24 + slicePermMove[sp * 10 + mv];
  });
  return { ...mt, pTwistSlice, pFlipSlice, pTwistFlip, pCornSlice, pEdgeSlice };
}

export function h1(t: Tables, twist: number, flip: number, slice: number): number {
  const a = t.pTwistSlice[twist * 495 + slice];
  const b = t.pFlipSlice[flip * 495 + slice];
  const c = t.pTwistFlip[twist * 2048 + flip];
  return a > b ? (a > c ? a : c) : (b > c ? b : c);
}

export function h2(t: Tables, corn: number, edge: number, sliceP: number): number {
  const a = t.pCornSlice[corn * 24 + sliceP];
  const b = t.pEdgeSlice[edge * 24 + sliceP];
  return a > b ? a : b;
}

// Statistik tabel untuk TEST_REPORT.
export function tableStats(t: Tables): { name: string; entries: number; bytes: number; maxDepth: number; unvisited: number }[] {
  const out: { name: string; entries: number; bytes: number; maxDepth: number; unvisited: number }[] = [];
  const entries: [string, Uint8Array][] = [
    ['pTwistSlice', t.pTwistSlice], ['pFlipSlice', t.pFlipSlice], ['pTwistFlip', t.pTwistFlip],
    ['pCornSlice', t.pCornSlice], ['pEdgeSlice', t.pEdgeSlice],
  ];
  for (const [name, tab] of entries) {
    let mx = 0; let unv = 0;
    for (let i = 0; i < tab.length; i++) { if (tab[i] === 255) unv++; else if (tab[i] > mx) mx = tab[i]; }
    out.push({ name, entries: tab.length, bytes: tab.length, maxDepth: mx, unvisited: unv });
  }
  return out;
}
