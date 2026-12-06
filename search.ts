// search.ts — two-phase Kociemba, 3-axis round-robin anytime, budget node count.
// Ditulis dari nol untuk entry-v10. Budget SELALU node count (tanpa wall clock).
// Deterministik: semua urutan dan alokasi adalah fungsi dari input + node count.
// Hot loop: tabel di-locals, heuristik inline + short-circuit, iterasi move
// lewat bitmask (tanpa pemanggilan fungsi per percobaan), replay daun tanpa alokasi.

import { copyCubie, applyMoveInPlace, twistOf, flipOf, sliceOf, cornOf, edgeOf, slicePermOf, canonicalize, mapMovesBack, invertSeq, rotateFaceletsRelabeled, fromFacelets, toFacelets, invertCubie, solvedCubie, ROT_A, ROT_B } from './cube.ts';
import type { Cubie, Rotation } from './cube.ts';
import { P2_MOVES } from './tables.ts';
import type { Tables } from './tables.ts';

export const CHUNK = 250_000; // node per giliran satu sumbu
const MAX_L1 = 13; // kedalaman phase-1 maksimum
const OPP = [3, 4, 5, 0, 1, 2]; // face berlawanan: U<->D, R<->L, F<->B

// Langkah diizinkan setelah `last`: bukan face yang sama; face berlawanan
// hanya bila indeks move lebih besar (pasangan komutatif dienumerasi sekali).
function allowed(m: number, last: number): boolean {
  if (last < 0) return true;
  const f = (m / 3) | 0; const lf = (last / 3) | 0;
  if (f === lf) return false;
  if (f === OPP[lf] && m < last) return false;
  return true;
}

// Bitmask move yang diizinkan setelah move `last` (index last+1; 0 = awal).
const ALLOWED_MASK = new Int32Array(19);
for (let last = -1; last < 18; last++) {
  let mask = 0;
  for (let m = 0; m < 18; m++) if (allowed(m, last)) mask |= (1 << m);
  ALLOWED_MASK[last + 1] = mask;
}
// Bitmask atas indeks k (0..9) di P2_MOVES.
const P2_ALLOWED_MASK = new Int32Array(19);
for (let last = -1; last < 18; last++) {
  let mask = 0;
  for (let k = 0; k < 10; k++) if (allowed(P2_MOVES[k], last)) mask |= (1 << k);
  P2_ALLOWED_MASK[last + 1] = mask;
}

export interface Phase2Result { found: boolean; cutoff: boolean; seq: number[]; nodes: number; }

// Stack fase-2 dipakai ulang (modul-level; pemanggilan sinkron, tidak reentrant).
const P2_MAXD = 24;
const p2C = new Int32Array(P2_MAXD + 1); const p2E = new Int32Array(P2_MAXD + 1); const p2S = new Int32Array(P2_MAXD + 1);
const p2Last = new Int32Array(P2_MAXD + 1); const p2Mask = new Int32Array(P2_MAXD + 1); const p2Seq = new Int32Array(P2_MAXD + 1);

// IDA* fase-2: dari (corn, edge, sliceP) ke (0,0,0), maks dMax langkah.
// Node budget: kalau habis di tengah -> cutoff (pemanggil antre ulang).
export function phase2(t: Tables, corn0: number, edge0: number, sp0: number, dMax: number, nodeBudget: number): Phase2Result {
  // Diameter fase-2 = 18 langkah; batas lebih besar tidak pernah diperlukan.
  if (dMax > 18) dMax = 18;
  const cornMove = t.cornMove; const edgeMove = t.edgeMove; const slicePermMove = t.slicePermMove;
  const pCS = t.pCornSlice; const pES = t.pEdgeSlice;
  p2C[0] = corn0; p2E[0] = edge0; p2S[0] = sp0; p2Last[0] = -1; p2Mask[0] = P2_ALLOWED_MASK[0];
  let d = 0; let nodes = 0;
  if (corn0 === 0 && edge0 === 0 && sp0 === 0) return { found: true, cutoff: false, seq: [], nodes: 0 };
  for (;;) {
    if (d > 0 && p2C[d] === 0 && p2E[d] === 0 && p2S[d] === 0) {
      return { found: true, cutoff: false, seq: Array.from(p2Seq.slice(0, d)), nodes };
    }
    let mask = p2Mask[d];
    if (mask === 0) {
      if (d === 0) return { found: false, cutoff: false, seq: [], nodes };
      d--;
      continue;
    }
    const bit = mask & -mask;
    const k = 31 - Math.clz32(bit);
    mask &= mask - 1;
    p2Mask[d] = mask;
    const m = P2_MOVES[k];
    const nc = cornMove[p2C[d] * 10 + k];
    const ne = edgeMove[p2E[d] * 10 + k];
    const ns = slicePermMove[p2S[d] * 10 + k];
    const lim = dMax - d - 1;
    if (pCS[nc * 24 + ns] > lim) continue;
    if (pES[ne * 24 + ns] > lim) continue;
    nodes++;
    if (nodes > nodeBudget) return { found: false, cutoff: true, seq: [], nodes };
    d++;
    p2C[d] = nc; p2E[d] = ne; p2S[d] = ns; p2Last[d] = m; p2Mask[d] = P2_ALLOWED_MASK[m + 1]; p2Seq[d - 1] = m;
  }
}

export interface CubeShared {
  best: number; // panjang solusi terbaik sejauh ini (canonicalized)
  bestSeq: number[] | null; // dalam frame ASLI (sudah dipetakan balik)
  pending: PendingLeaf[];
  // Diagnostik (tidak memengaruhi hasil; untuk TEST_REPORT).
  p1Nodes: number;
  p2Nodes: number;
  leafCount: number;
  p2Calls: number;
}

export interface PendingLeaf {
  corn: number; edge: number; sliceP: number;
  seq1: number[]; // fase-1, dalam frame sumbu `rot` (+ invers bila `inv`)
  L1: number;
  rot: Rotation | null;
  inv: boolean;
}

// Ubah kandidat (dalam frame sumbu) menjadi solusi frame ASLI.
function toOriginalFrame(cand: number[], rot: Rotation | null, inv: boolean): number[] {
  if (rot) cand = canonicalize(mapMovesBack(cand, rot));
  if (inv) cand = canonicalize(invertSeq(cand));
  return cand;
}

function h1loc(pTS: Uint8Array, pFS: Uint8Array, pTF: Uint8Array, tw: number, fl: number, sl: number): number {
  const a = pTS[tw * 495 + sl];
  const b = pFS[fl * 495 + sl];
  const c = pTF[tw * 2048 + fl];
  return a > b ? (a > c ? a : c) : (b > c ? b : c);
}

// Satu sumbu: enumerasi phase-1 panjang TEPAT L1, resumable per chunk.
// `inv` = sumbu ini bekerja pada kubus INVERS (solusi dibalik ke frame asli).
export class AxisSession {
  t: Tables;
  root: Cubie;
  rot: Rotation | null;
  inv: boolean;
  rootTwist: number; rootFlip: number; rootSlice: number;
  L1: number;
  done = false;
  started = false;
  d = 0;
  stT = new Int32Array(16); stF = new Int32Array(16); stS = new Int32Array(16);
  stMask = new Int32Array(16); stSeq = new Int32Array(16);
  seqBuf = new Int32Array(16);
  scratch: Cubie;

  constructor(t: Tables, root: Cubie, rot: Rotation | null, inv = false) {
    this.t = t; this.root = root; this.rot = rot; this.inv = inv;
    this.rootTwist = twistOf(root.co);
    this.rootFlip = flipOf(root.eo);
    this.rootSlice = sliceOf(root.ep);
    this.L1 = h1loc(t.pTwistSlice, t.pFlipSlice, t.pTwistFlip, this.rootTwist, this.rootFlip, this.rootSlice);
    this.scratch = solvedCubie();
  }

  advanceLevel(best: number): boolean {
    this.L1++;
    if (this.L1 > Math.min(MAX_L1, best - 1)) return false;
    this.stT[0] = this.rootTwist; this.stF[0] = this.rootFlip; this.stS[0] = this.rootSlice;
    this.stMask[0] = ALLOWED_MASK[0]; this.d = 0;
    return true;
  }

  runChunk(shared: CubeShared, nodeBudget: number): number {
    if (this.done || nodeBudget <= 0) return 0;
    const t = this.t;
    const twistMove = t.twistMove; const flipMove = t.flipMove; const sliceMove = t.sliceMove;
    const pTS = t.pTwistSlice; const pFS = t.pFlipSlice; const pTF = t.pTwistFlip;
    const stT = this.stT; const stF = this.stF; const stS = this.stS;
    const stMask = this.stMask; const stSeq = this.stSeq;
    let nodes = 0;
    let d = this.d;
    let L1 = this.L1;
    let best = shared.best;
    let p1 = 0; let leaves = 0; let p2n = 0; let p2c = 0;
    if (!this.started) {
      stT[0] = this.rootTwist; stF[0] = this.rootFlip; stS[0] = this.rootSlice;
      stMask[0] = ALLOWED_MASK[0]; d = 0; this.started = true;
    }
    for (;;) {
      if (nodes >= nodeBudget) break;
      if (L1 >= best) { this.done = true; break; }
      if (d === L1) {
        // Daun: solusi phase-1 (koordinat dijamin 0 oleh pruning saat push).
        leaves++;
        for (let i = 0; i < L1; i++) this.seqBuf[i] = stSeq[i];
        copyCubie(this.scratch, this.root);
        for (let i = 0; i < L1; i++) applyMoveInPlace(this.scratch, this.seqBuf[i]);
        const corn = cornOf(this.scratch.cp); const edge = edgeOf(this.scratch.ep); const sp = slicePermOf(this.scratch.ep);
        const pCS = t.pCornSlice; const pES = t.pEdgeSlice;
        const hh = pCS[corn * 24 + sp] > pES[edge * 24 + sp] ? pCS[corn * 24 + sp] : pES[edge * 24 + sp];
        if (L1 + hh < best) {
          p2c++;
          const res = phase2(t, corn, edge, sp, best - 1 - L1, nodeBudget - nodes);
          nodes += res.nodes;
          p2n += res.nodes;
          if (res.found) {
            const seq1 = Array.from(this.seqBuf.slice(0, L1));
            let cand = toOriginalFrame(canonicalize(seq1.concat(res.seq)), this.rot, this.inv);
            if (cand.length < best) {
              best = cand.length;
              shared.best = best;
              shared.bestSeq = cand;
            }
          } else if (res.cutoff) {
            const seq1 = Array.from(this.seqBuf.slice(0, L1));
            shared.pending.push({ corn, edge, sliceP: sp, seq1, L1, rot: this.rot, inv: this.inv });
            // Mundur ke parent DULU supaya resume tidak memproses daun yang
            // sama lagi; antrean pending dikuras oleh CubeSession setelah chunk.
            d--;
            if (d < 0) {
              if (!this.advanceLevel(best)) this.done = true;
              else d = 0;
              L1 = this.L1;
            }
            this.d = d;
            shared.p1Nodes += p1; shared.leafCount += leaves; shared.p2Nodes += p2n; shared.p2Calls += p2c;
            return nodes;
          }
        }
        d--;
        if (d < 0) {
          if (!this.advanceLevel(best)) { this.done = true; break; }
          d = 0;
          L1 = this.L1;
          continue;
        }
        continue;
      }
      let mask = stMask[d];
      if (mask === 0) {
        d--;
        if (d < 0) {
          if (!this.advanceLevel(best)) { this.done = true; break; }
          d = 0;
          L1 = this.L1;
          continue;
        }
        continue;
      }
      const bit = mask & -mask;
      const m = 31 - Math.clz32(bit);
      mask &= mask - 1;
      stMask[d] = mask;
      const nt = twistMove[stT[d] * 18 + m];
      const nf = flipMove[stF[d] * 18 + m];
      const ns = sliceMove[stS[d] * 18 + m];
      const lim = L1 - d - 1;
      if (pTF[nt * 2048 + nf] > lim) continue;
      if (pTS[nt * 495 + ns] > lim) continue;
      if (pFS[nf * 495 + ns] > lim) continue;
      nodes++;
      p1++;
      d++;
      stT[d] = nt; stF[d] = nf; stS[d] = ns;
      stMask[d] = ALLOWED_MASK[m + 1]; stSeq[d - 1] = m;
    }
    this.d = d;
    shared.p1Nodes += p1; shared.leafCount += leaves; shared.p2Nodes += p2n; shared.p2Calls += p2c;
    return nodes;
  }
}

// Satu kubus: 3 sumbu (identitas, F->U, R->U) + best bersama + antrean pending.
export class CubeSession {
  t: Tables;
  axes: AxisSession[];
  shared: CubeShared;
  rootLB: number;
  nodesUsed = 0;

  constructor(t: Tables, facelets: string, initialBest = 22, rots: (Rotation | null)[] = [null, ROT_A, ROT_B], includeInverse = true) {
    this.t = t;
    const root = fromFacelets(facelets);
    if (!root) throw new Error('facelets tidak valid: ' + facelets);
    const rootA = fromFacelets(rotateFaceletsRelabeled(facelets, ROT_A));
    const rootB = fromFacelets(rotateFaceletsRelabeled(facelets, ROT_B));
    if (!rootA || !rootB) throw new Error('rotasi gagal');
    const roots = new Map<Rotation | null, Cubie>([[null, root], [ROT_A, rootA], [ROT_B, rootB]]);
    this.axes = rots.map((r) => new AxisSession(t, roots.get(r)!, r, false));
    if (includeInverse) {
      // Kubus invers: solusi invers dibalik menjadi solusi kubus asli.
      // Memberi 3 gambar independen lagi dari distribusi panjang solusi.
      const invFacelets = toFacelets(invertCubie(root));
      const invRoot = fromFacelets(invFacelets);
      if (!invRoot) throw new Error('kubus invers gagal');
      const invA = fromFacelets(rotateFaceletsRelabeled(invFacelets, ROT_A));
      const invB = fromFacelets(rotateFaceletsRelabeled(invFacelets, ROT_B));
      if (!invA || !invB) throw new Error('rotasi invers gagal');
      const invRoots = new Map<Rotation | null, Cubie>([[null, invRoot], [ROT_A, invA], [ROT_B, invB]]);
      for (const r of rots) this.axes.push(new AxisSession(t, invRoots.get(r)!, r, true));
    }
    this.rootLB = Math.min(...this.axes.map((a) => h1loc(t.pTwistSlice, t.pFlipSlice, t.pTwistFlip, a.rootTwist, a.rootFlip, a.rootSlice)));
    this.shared = { best: initialBest, bestSeq: null, pending: [], p1Nodes: 0, p2Nodes: 0, leafCount: 0, p2Calls: 0 };
  }

  get done(): boolean {
    return (this.shared.bestSeq !== null && this.shared.best <= this.rootLB) || this.axes.every((a) => a.done);
  }

  drainPending(nodeBudget: number): number {
    let nodes = 0;
    const t = this.t;
    while (this.shared.pending.length > 0 && nodes < nodeBudget) {
      const leaf = this.shared.pending[0];
      const pCS = t.pCornSlice; const pES = t.pEdgeSlice;
      const hh = pCS[leaf.corn * 24 + leaf.sliceP] > pES[leaf.edge * 24 + leaf.sliceP] ? pCS[leaf.corn * 24 + leaf.sliceP] : pES[leaf.edge * 24 + leaf.sliceP];
      if (leaf.L1 + hh >= this.shared.best) {
        this.shared.pending.shift();
        continue;
      }
      const res = phase2(t, leaf.corn, leaf.edge, leaf.sliceP, this.shared.best - 1 - leaf.L1, nodeBudget - nodes);
      nodes += res.nodes;
      this.shared.p2Nodes += res.nodes;
      this.shared.p2Calls++;
      this.shared.pending.shift();
      if (res.found) {
        let cand = toOriginalFrame(canonicalize(leaf.seq1.concat(res.seq)), leaf.rot, leaf.inv);
        if (cand.length < this.shared.best) {
          this.shared.best = cand.length;
          this.shared.bestSeq = cand;
        }
      } else if (res.cutoff) {
        this.shared.pending.push(leaf);
        break;
      }
    }
    return nodes;
  }

  // Jalankan hingga nodeBudget habis / kubus selesai. Round-robin 3 sumbu.
  runChunk(nodeBudget: number): number {
    let used = 0;
    if (nodeBudget <= 0 || this.done) return 0;
    used += this.drainPending(nodeBudget - used);
    let guard = 0;
    while (used < nodeBudget && !this.done && guard++ < 100000) {
      let progressed = false;
      for (const ax of this.axes) {
        if (used >= nodeBudget || this.done) break;
        const n = ax.runChunk(this.shared, Math.min(CHUNK, nodeBudget - used));
        used += n;
        if (n > 0) progressed = true;
        if (this.shared.pending.length > 0 && used < nodeBudget) {
          used += this.drainPending(nodeBudget - used);
        }
      }
      if (!progressed && this.shared.pending.length === 0) break;
    }
    this.nodesUsed += used;
    return used;
  }
}
