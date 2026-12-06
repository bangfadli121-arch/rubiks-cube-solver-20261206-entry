// cube.ts — model kubie 3x3x3 + koordinat Kociemba + rotasi sumbu.
// Ditulis dari nol untuk entry-v10. Tidak membaca/menyalin kode entry lama.
// Data dasar (tabel BASIC, facelet) adalah definisi standar Kociemba/cubejs
// yang juga dipakai kit (kit/program/scorer/checker/cube.mjs).

export const FACES = 'URFDLB';

// Enam putaran dasar (searah jarum jam, dilihat dari luar face).
// cp/co: 8 corner; ep/eo: 12 edge. Urutan corner: URF UFL ULB UBR DFR DLF DBL DRB.
// Urutan edge: UR UF UL UB DR DF DL DB FR FL BL BR.
export const BASIC = [
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

const CORNER_FACELET = [
  [8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11],
  [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51],
];
const EDGE_FACELET = [
  [5, 10], [7, 19], [3, 37], [1, 46],
  [32, 16], [28, 25], [30, 43], [34, 52],
  [23, 12], [21, 41], [50, 39], [48, 14],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

export function parseMoves(text: string): number[] | null {
  const out: number[] = [];
  for (const tok of text.split(/\s+/)) {
    if (tok === '') continue;
    const m = /^([URFDLB])([2']?)$/.exec(tok);
    if (m === null) return null;
    out.push(FACES.indexOf(m[1]) * 3 + (m[2] === '' ? 0 : m[2] === '2' ? 1 : 2));
  }
  return out;
}

// ---- Cubie state (plain number arrays; dipakai untuk setup/rotasi) ----
export interface Cubie { cp: number[]; co: number[]; ep: number[]; eo: number[]; }

export function solvedCubie(): Cubie {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}

export function cloneCubie(c: Cubie): Cubie {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

// Terapkan satu putaran dasar (face 0..5) ke cubie (mengalokasi array baru).
export function applyBase(c: Cubie, face: number): void {
  const b = BASIC[face];
  const cp = new Array(8); const co = new Array(8);
  const ep = new Array(12); const eo = new Array(12);
  for (let i = 0; i < 8; i++) { const f = b.cp[i]; cp[i] = c.cp[f]; co[i] = (c.co[f] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = b.ep[i]; ep[i] = c.ep[f]; eo[i] = (c.eo[f] + b.eo[i]) % 2; }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
}

// Varian in-place (tanpa alokasi) untuk replay di daun pencarian.
// Aman karena sinkron dan tidak reentrant (dipakai satu daun dalam satu waktu).
const _tcp = new Array(8); const _tco = new Array(8); const _tep = new Array(12); const _teo = new Array(12);
export function applyBaseInPlace(c: Cubie, face: number): void {
  const b = BASIC[face];
  for (let i = 0; i < 8; i++) { const f = b.cp[i]; _tcp[i] = c.cp[f]; _tco[i] = (c.co[f] + b.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { const f = b.ep[i]; _tep[i] = c.ep[f]; _teo[i] = (c.eo[f] + b.eo[i]) % 2; }
  for (let i = 0; i < 8; i++) { c.cp[i] = _tcp[i]; c.co[i] = _tco[i]; }
  for (let i = 0; i < 12; i++) { c.ep[i] = _tep[i]; c.eo[i] = _teo[i]; }
}
export function applyMoveInPlace(c: Cubie, m: number): void {
  const face = (m / 3) | 0; const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) applyBaseInPlace(c, face);
}
export function copyCubie(dst: Cubie, src: Cubie): void {
  for (let i = 0; i < 8; i++) { dst.cp[i] = src.cp[i]; dst.co[i] = src.co[i]; }
  for (let i = 0; i < 12; i++) { dst.ep[i] = src.ep[i]; dst.eo[i] = src.eo[i]; }
}

// Kubus invers: c' sehingga c' ∘ c = identitas. Dipakai untuk pencarian
// pada kubus invers (solusi invers -> dibalik -> solusi kubus asli).
export function invertCubie(c: Cubie): Cubie {
  const cp = new Array(8); const co = new Array(8);
  const ep = new Array(12); const eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return { cp, co, ep, eo };
}

// Balik urutan langkah (solusi kubus invers -> solusi kubus asli).
export function invertSeq(seq: number[]): number[] {
  const out = new Array(seq.length);
  for (let i = 0; i < seq.length; i++) {
    const m = seq[seq.length - 1 - i];
    out[i] = ((m / 3) | 0) * 3 + (2 - (m % 3));
  }
  return out;
}

// Terapkan move 0..17 (face*3+power; power 0=90cw, 1=180, 2=90ccw).
export function applyMove(c: Cubie, m: number): void {
  const face = (m / 3) | 0;
  const times = (m % 3) + 1;
  for (let k = 0; k < times; k++) applyBase(c, face);
}

export function applyMoves(c: Cubie, moves: number[]): void {
  for (const m of moves) applyMove(c, m);
}

export function isSolved(c: Cubie): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

export function toFacelets(c: Cubie): string {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) for (let n = 0; n < 3; n++) out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++) for (let n = 0; n < 2; n++) out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

export function fromFacelets(s: string): Cubie | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  return fromFaceletsLoose(s);
}

// Seperti fromFacelets, tapi tanpa syarat center di posisi standar —
// untuk string hasil rotasi seluruh kubus (center ikut berpindah).
// Validasi round-trip memakai center asli dari string.
export function fromFaceletsLoose(s: string): Cubie | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  const c = solvedCubie();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]]; const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j; c.eo[i] = o;
  }
  const t = toFacelets(c).split('');
  for (let i = 0; i < 6; i++) t[9 * i + 4] = s[9 * i + 4];
  if (t.join('') !== s) return null;
  return c;
}

// ---- Binomial & faktorial ----
const CNK: number[][] = [];
for (let n = 0; n <= 12; n++) {
  CNK.push(new Array(13).fill(0));
  CNK[n][0] = 1;
  for (let k = 1; k <= n; k++) CNK[n][k] = CNK[n - 1][k - 1] + CNK[n - 1][k];
}
export const cnk = (n: number, k: number): number => (k < 0 || k > n ? 0 : CNK[n][k]);
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

// ---- Koordinat Kociemba (encode/decode, self-consistent) ----
export function twistOf(co: number[]): number {
  return ((((((co[0] * 3 + co[1]) * 3 + co[2]) * 3 + co[3]) * 3 + co[4]) * 3 + co[5]) * 3 + co[6]);
}
export function twistToCo(t: number): number[] {
  const co = new Array(8).fill(0);
  let sum = 0;
  for (let i = 6; i >= 0; i--) { co[i] = t % 3; sum += co[i]; t = (t / 3) | 0; }
  co[7] = (3 - (sum % 3)) % 3;
  return co;
}
export function flipOf(eo: number[]): number {
  let f = 0;
  for (let i = 0; i < 11; i++) f = f * 2 + eo[i];
  return f;
}
export function flipToEo(f: number): number[] {
  const eo = new Array(12).fill(0);
  let sum = 0;
  for (let i = 10; i >= 0; i--) { eo[i] = f % 2; sum += eo[i]; f = (f / 2) | 0; }
  eo[11] = sum % 2;
  return eo;
}

// Slice: colex rank posisi 8 edge UD (ep<8). Solved (posisi 0..7) -> 0. Range 0..494.
export function sliceOf(ep: number[]): number {
  let rank = 0; let j = 0;
  for (let i = 0; i < 12; i++) {
    if (ep[i] < 8) { rank += cnk(i, j + 1); j++; if (j === 8) break; }
  }
  return rank;
}
export function sliceToEp(s: number): number[] {
  // Unrank: cari posisi 8 edge UD (terbesar dulu), sisanya edge slice 8..11 berurutan.
  const pos: number[] = [];
  let rem = s;
  for (let j = 7; j >= 0; j--) {
    let p = j; // posisi minimal
    while (cnk(p + 1, j + 1) <= rem) p++;
    pos.unshift(p);
    rem -= cnk(p, j + 1);
  }
  const ep = new Array(12).fill(-1);
  for (let k = 0; k < 8; k++) ep[pos[k]] = k;
  let sIdx = 8;
  for (let i = 0; i < 12; i++) if (ep[i] === -1) ep[i] = sIdx++;
  return ep;
}
export function cornOf(cp: number[]): number {
  let r = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    for (let j = i + 1; j < 8; j++) if (cp[j] < cp[i]) c++;
    r += c * FACT[7 - i];
  }
  return r;
}
export function cornToCp(p: number): number[] {
  const avail = [0, 1, 2, 3, 4, 5, 6, 7];
  const cp = new Array(8);
  for (let i = 0; i < 8; i++) {
    const f = FACT[7 - i];
    const idx = (p / f) | 0;
    p -= idx * f;
    cp[i] = avail.splice(idx, 1)[0];
  }
  return cp;
}
// Permutasi 8 edge UD (nilai 0..7) dalam urutan posisi.
export function edgeOf(ep: number[]): number {
  const a: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] < 8) a.push(ep[i]);
  let r = 0;
  for (let i = 0; i < 8; i++) {
    let c = 0;
    for (let j = i + 1; j < 8; j++) if (a[j] < a[i]) c++;
    r += c * FACT[7 - i];
  }
  return r;
}
export function edgeToArr(p: number): number[] {
  const avail = [0, 1, 2, 3, 4, 5, 6, 7];
  const a = new Array(8);
  for (let i = 0; i < 8; i++) {
    const f = FACT[7 - i];
    const idx = (p / f) | 0;
    p -= idx * f;
    a[i] = avail.splice(idx, 1)[0];
  }
  return a;
}
// Permutasi 4 edge slice (nilai 8..11 -> 0..3) dalam urutan posisi.
export function slicePermOf(ep: number[]): number {
  const a: number[] = [];
  for (let i = 0; i < 12; i++) if (ep[i] >= 8) a.push(ep[i] - 8);
  let r = 0;
  for (let i = 0; i < 4; i++) {
    let c = 0;
    for (let j = i + 1; j < 4; j++) if (a[j] < a[i]) c++;
    r += c * FACT[3 - i];
  }
  return r;
}
export function slicePermToArr(p: number): number[] {
  const avail = [0, 1, 2, 3];
  const a = new Array(4);
  for (let i = 0; i < 4; i++) {
    const f = FACT[3 - i];
    const idx = (p / f) | 0;
    p -= idx * f;
    a[i] = avail.splice(idx, 1)[0];
  }
  return a;
}

// ---- Rotasi seluruh kubus (diturunkan dari geometri 3D saat load) ----
// Posisi (x,y,z) + normal tiap facelet, dari urutan facelet Kociemba.
// U: x=c-1, y=+1, z=r-1. R: z=1-c, y=1-r. F: x=c-1, y=1-r.
// D: x=c-1, z=1-r. L: z=c-1, y=1-r. B: x=1-c, y=1-r.
const FACELET_POS: number[][] = [];
const FACELET_NRM: number[][] = [];
{
  const defs = [
    { n: [0, 1, 0], f: (r: number, c: number): number[] => [c - 1, 1, r - 1] },
    { n: [1, 0, 0], f: (r: number, c: number): number[] => [1, 1 - r, 1 - c] },
    { n: [0, 0, 1], f: (r: number, c: number): number[] => [c - 1, 1 - r, 1] },
    { n: [0, -1, 0], f: (r: number, c: number): number[] => [c - 1, -1, 1 - r] },
    { n: [-1, 0, 0], f: (r: number, c: number): number[] => [-1, 1 - r, c - 1] },
    { n: [0, 0, -1], f: (r: number, c: number): number[] => [1 - c, 1 - r, -1] },
  ];
  for (let face = 0; face < 6; face++) {
    for (let i = 0; i < 9; i++) {
      const r = (i / 3) | 0; const c = i % 3;
      FACELET_POS.push(defs[face].f(r, c));
      FACELET_NRM.push(defs[face].n);
    }
  }
}
function posKey(p: number[]): string { return p[0] + ',' + p[1] + ',' + p[2]; }
const POS_INDEX = new Map<string, number>();
for (let i = 0; i < 54; i++) POS_INDEX.set(posKey(FACELET_POS[i]) + '|' + posKey(FACELET_NRM[i]), i);

export interface Rotation {
  faceletPerm: number[]; // facelet i pindah ke posisi faceletPerm[i]
  faceMap: number[];     // face lama f berakhir di face faceMap[f]
  faceMapInv: number[];  // face di posisi f' berasal dari faceMapInv[f']
}
function buildRotation(rot: (p: number[]) => number[]): Rotation {
  const faceletPerm = new Array(54);
  for (let i = 0; i < 54; i++) {
    const j = POS_INDEX.get(posKey(rot(FACELET_POS[i])) + '|' + posKey(rot(FACELET_NRM[i])));
    if (j === undefined) throw new Error('rotation: facelet tidak ketemu');
    faceletPerm[i] = j;
  }
  // Face mapping dari normal.
  const nrm2face = new Map<string, number>([['0,1,0', 0], ['1,0,0', 1], ['0,0,1', 2], ['0,-1,0', 3], ['-1,0,0', 4], ['0,0,-1', 5]]);
  const faceNrm = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  const faceMap = new Array(6); const faceMapInv = new Array(6);
  for (let f = 0; f < 6; f++) {
    const nf = nrm2face.get(posKey(rot(faceNrm[f])))!;
    faceMap[f] = nf; faceMapInv[nf] = f;
  }
  return { faceletPerm, faceMap, faceMapInv };
}
// rotA: F -> U  (x,y,z) -> (x,z,-y). rotB: R -> U  (x,y,z) -> (-y,x,z).
export const ROT_A: Rotation = buildRotation((p) => [p[0], p[2], -p[1]]);
export const ROT_B: Rotation = buildRotation((p) => [-p[1], p[0], p[2]]);

export function rotateFacelets(s: string, rot: Rotation): string {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) out[rot.faceletPerm[i]] = s[i];
  return out.join('');
}

// Rotasi + relabel warna agar center kembali ke posisi standar.
// PENTING: rotateFacelets saja menghasilkan kubie yang TIDAK VALID
// (center ikut berpindah -> paritas corner/edge tidak cocok -> tidak ada
// solusi). Dengan relabel warna f -> faceMap[f], center kembali standar
// dan kubie hasil parse adalah state valid dalam frame terotasi; solusi
// di frame itu dipetakan balik dengan mapMovesBack.
export function rotateFaceletsRelabeled(s: string, rot: Rotation): string {
  const rotated = rotateFacelets(s, rot);
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    const f = FACES.indexOf(rotated[i]);
    out[i] = FACES[rot.faceMap[f]];
  }
  return out.join('');
}

// Petakan solusi di frame terotasi kembali ke frame asli:
// move di face f' (frame rotasi) = move di face faceMapInv[f'] (frame asli), power sama.
export function mapMovesBack(moves: number[], rot: Rotation): number[] {
  return moves.map((m) => {
    const face = (m / 3) | 0; const pw = m % 3;
    return rot.faceMapInv[face] * 3 + pw;
  });
}

// Gabungkan putaran se-face yang berurutan (R R2 -> R', R R' -> hilang, dst).
// Hanya memendekkan; tidak pernah mengubah state akhir.
export function canonicalize(moves: number[]): number[] {
  const out: number[] = [];
  for (const m of moves) {
    const face = (m / 3) | 0; const pw = (m % 3) + 1; // 1..3 quarter turn
    if (out.length > 0 && ((out[out.length - 1] / 3) | 0) === face) {
      const prev = out.pop()!;
      const tot = (((prev % 3) + 1) + pw) % 4;
      if (tot !== 0) out.push(face * 3 + (tot - 1));
    } else {
      out.push(m);
    }
  }
  return out;
}
