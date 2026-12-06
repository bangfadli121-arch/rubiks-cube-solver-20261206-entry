// search.ts — two-phase Kociemba solver: 6 instances (3 slice axes x {cube,
// inverse}) sharing one global bound, synchronised iterative deepening on the
// phase-1 length, bounded phase-2 IDA*. The phase-1 DFS uses an explicit stack
// so a session can be paused and resumed exactly (zero wasted nodes), which is
// what makes the big-chunk hard-cube mitigation cheap.
// Written from scratch for entry-v8.
import { applyMove, applyMoves, cloneCube, conjugateByRotation, invertCube, invertMove, moveFace, unrotateMoves } from './cube.ts';
import { cornPermOf, slicePermOf, twistOf, flipOf, sliceOf, udEdgePermOf } from './tables.ts';

// Phase-2 move numbers (must match tables.ts P2) and their faces.
export const P2 = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];
const P2_FACE = [0, 0, 0, 3, 3, 3, 1, 4, 2, 5];

// Merge adjacent same-face turns (U U -> U2, U U' -> cancel, ...).
export function canonicalize(moves) {
  const st = [];
  for (const m of moves) {
    const f = (m / 3) | 0, t = (m % 3) + 1;
    if (st.length && st[st.length - 1][0] === f) {
      const nt = (st[st.length - 1][1] + t) % 4;
      if (nt === 0) st.pop();
      else st[st.length - 1][1] = nt;
    } else st.push([f, t]);
  }
  return st.map(([f, t]) => f * 3 + (t - 1));
}

export function pointsFor(moves, par) {
  if (moves <= par) return 1000;
  return 200 + 800 * (par / moves) * (par / moves);
}

// One search session for a single cube. All budgets are node counts.
export function makeSession(cube, tables, par) {
  const instances = [];
  for (let r = 0; r < 3; r++) {
    const rot = conjugateByRotation(cube, r);
    for (let inv = 0; inv < 2; inv++) {
      const c = inv ? invertCube(rot) : rot;
      const tw = twistOf(c), fl = flipOf(c), sl = sliceOf(c);
      const minLB = Math.max(
        tables.pr.pTwistSlice[tw * 495 + sl],
        tables.pr.pFlipSlice[fl * 495 + sl],
        tables.pr.pTwistFlip[tw * 2048 + fl]);
      instances.push({ cube: c, rot: r, inv: !!inv, twist: tw, flip: fl, slice: sl, minLB });
    }
  }
  let minL = 99;
  for (const inst of instances) if (inst.minLB < minL) minL = inst.minLB;
  return {
    tables, par,
    instances,
    best: 21, bestSeq: null, firstSolvedAt: -1,
    L: minL, k: 0,
    d: 0, inPair: false,
    tw: new Int16Array(40), fl: new Int16Array(40), sl: new Int16Array(40),
    mv: new Int8Array(40), nxt: new Uint8Array(40),
    nodes: 0, nodeLimit: 0, aborted: false, pending: null,
    done: false, fallback: false,
    hardGrants: 0, stallChunks: 0,
    stats: { candidates: 0, phase2runs: 0, phase2nodes: 0, phase2Aborts: 0, phase2Wasted: 0, rounds: {} },
  };
}

function startPair(sess) {
  // Advance (L,k) to the next pair that can contribute (L >= instance minLB).
  // Only called when NOT mid-pair: it (re)initialises the DFS root state.
  while (true) {
    const maxL = sess.fallback ? 16 : 13;
    if (sess.L > maxL || sess.L > sess.best - 1) { sess.done = true; return false; }
    if (sess.best <= sess.par) { sess.done = true; return false; }
    const inst = sess.instances[sess.k];
    if (sess.L >= inst.minLB) {
      sess.d = 0;
      sess.tw[0] = inst.twist; sess.fl[0] = inst.flip; sess.sl[0] = inst.slice;
      sess.nxt[0] = 0;
      sess.inPair = true;
      return true;
    }
    sess.k++;
    if (sess.k === 6) { sess.k = 0; sess.L++; }
  }
}

// Make sure a usable pair is open before the DFS runs. If we are mid-pair,
// the DFS state is left exactly as it was (no reset — this is what makes
// resume exact); the pair is only abandoned when it can no longer contribute
// (best dropped below L+1, or L passed the max).
function ensurePair(sess) {
  if (sess.inPair) {
    const maxL = sess.fallback ? 16 : 13;
    if (sess.L <= maxL && sess.L <= sess.best - 1 && sess.best > sess.par) return true;
    sess.inPair = false;
  }
  return startPair(sess);
}

function advancePair(sess) {
  sess.inPair = false;
  sess.k++;
  if (sess.k === 6) { sess.k = 0; sess.L++; }
  return startPair(sess);
}

// Phase-2 IDA* on coordinates. Returns the move sequence (instance frame) or null.
function phase2Search(sess, cp, ep, sp, lb, maxD) {
  const { cornPermMove, udEdgeMove, slicePermMove } = sess.tables.mt;
  const { pCornSlice, pEdgeSlice } = sess.tables.pr;
  const stack = new Array(32);
  const dfs = (c0, e0, s0, depth, lastFace, d) => {
    if (sess.nodes >= sess.nodeLimit) { sess.aborted = true; return null; }
    if (depth === 0) return (c0 === 0 && e0 === 0 && s0 === 0) ? stack.slice(0, d) : null;
    const h = pCornSlice[c0 * 24 + s0] > pEdgeSlice[e0 * 24 + s0]
      ? pCornSlice[c0 * 24 + s0] : pEdgeSlice[e0 * 24 + s0];
    if (h > depth) return null;
    for (let k = 0; k < 10; k++) {
      const f = P2_FACE[k];
      if (f === lastFace) continue;
      if (lastFace === 0 && f === 3) continue;
      if (lastFace === 1 && f === 4) continue;
      if (lastFace === 2 && f === 5) continue;
      sess.nodes++;
      sess.stats.phase2nodes++;
      const nc = cornPermMove[c0 * 10 + k];
      const ne = udEdgeMove[e0 * 10 + k];
      const ns = slicePermMove[s0 * 10 + k];
      stack[d] = P2[k];
      const r = dfs(nc, ne, ns, depth - 1, f, d + 1);
      if (r !== null) return r;
      if (sess.aborted) return null;
    }
    return null;
  };
  const entryNodes = sess.nodes;
  for (let d = lb; d <= maxD; d++) {
    sess.stats.phase2runs++;
    const r = dfs(cp, ep, sp, d, -1, 0);
    if (r !== null) return r;
    if (sess.aborted) { sess.stats.phase2Aborts++; sess.stats.phase2Wasted += sess.nodes - entryNodes; return null; }
  }
  return null;
}

// A phase-1 solution was found at depth L: try to complete it in phase 2.
// `seq` is the phase-1 move list (instance frame), (cp, ep, sp) the phase-2
// coordinates, lb the phase-2 lower bound, instIdx the instance it came from.
// If the phase-2 search is cut off by the node limit, the candidate is stored
// in sess.pending instead of being lost or re-enumerated: the next chunk
// retries it first, so resuming wastes zero nodes.
function tryCandidateSeq(sess, seq, cp, ep, sp, lb, instIdx) {
  const L = seq.length;
  const inst = sess.instances[instIdx];
  if (L + lb >= sess.best) return;
  const q = phase2Search(sess, cp, ep, sp, lb, sess.best - 1 - L);
  if (q === null) {
    if (sess.aborted) sess.pending = { seq, cp, ep, sp, lb, inst: instIdx };
    return;
  }
  const full = canonicalize(seq.concat(q));
  if (full.length < sess.best) {
    if (sess.bestSeq === null) sess.firstSolvedAt = sess.nodes;
    sess.best = full.length;
    let back = full;
    if (inst.inv) back = back.slice().reverse().map(invertMove);
    sess.bestSeq = unrotateMoves(back, inst.rot);
  }
}

function tryCandidate(sess) {
  const L = sess.L;
  const inst = sess.instances[sess.k];
  sess.stats.candidates++;
  const seq = new Array(L);
  for (let i = 0; i < L; i++) seq[i] = sess.mv[i];
  const c = cloneCube(inst.cube);
  applyMoves(c, seq);
  // Safety: the leaf heuristic guarantees this, but never trust it blindly —
  // the phase-2 coordinates are only defined inside G1.
  if (twistOf(c) !== 0 || flipOf(c) !== 0 || sliceOf(c) !== 0) return;
  const cp = cornPermOf(c), ep = udEdgePermOf(c), sp = slicePermOf(c);
  const lb = Math.max(sess.tables.pr.pCornSlice[cp * 24 + sp], sess.tables.pr.pEdgeSlice[ep * 24 + sp]);
  tryCandidateSeq(sess, seq, cp, ep, sp, lb, sess.k);
}

// Run the session until it has spent `nodeLimit` nodes in total, or finishes.
// Returns true when the session still has work left.
export function runChunk(sess, nodeLimit) {
  sess.nodeLimit = nodeLimit;
  sess.aborted = false;
  if (sess.done) return false;
  // Retry a candidate whose phase-2 search was cut off by the previous
  // chunk's budget, before resuming the DFS. If it is cut off again, keep it
  // pending and stop this chunk (the DFS state is untouched).
  if (sess.pending) {
    const p = sess.pending;
    sess.pending = null;
    tryCandidateSeq(sess, p.seq, p.cp, p.ep, p.sp, p.lb, p.inst);
    if (sess.aborted) { sess.pending = p; return true; }
  }
  if (!ensurePair(sess)) return false;
  const { twistMove, flipMove, sliceMove } = sess.tables.mt;
  const { pTwistSlice, pFlipSlice, pTwistFlip } = sess.tables.pr;
  while (sess.nodes < nodeLimit) {
    const L = sess.L;
    if (sess.d === L) {
      // Leaf: the child heuristic already guarantees (0,0,0) here.
      const lastFace = L > 0 ? moveFace(sess.mv[L - 1]) : -1;
      if (lastFace !== 0 && lastFace !== 3) tryCandidate(sess);
      // If the phase-2 search was cut off, the candidate is stored in
      // sess.pending; backtrack from this leaf (it is consumed) and stop the
      // chunk. The next chunk retries the candidate, then resumes the DFS
      // exactly here — no node is ever spent twice on the same leaf.
      if (sess.aborted) { if (sess.d > 0) sess.d--; break; }
      if (sess.d === 0) { if (!advancePair(sess)) return false; continue; }
      sess.d--;
      continue;
    }
    const d = sess.d;
    if (sess.nxt[d] < 18) {
      const m = sess.nxt[d]++;
      if (d > 0) {
        const lastFace = moveFace(sess.mv[d - 1]);
        const f = moveFace(m);
        if (f === lastFace) continue;
        if (lastFace === 0 && f === 3) continue;
        if (lastFace === 1 && f === 4) continue;
        if (lastFace === 2 && f === 5) continue;
      }
      const nt = twistMove[sess.tw[d] * 18 + m];
      const nf = flipMove[sess.fl[d] * 18 + m];
      const ns = sliceMove[sess.sl[d] * 18 + m];
      sess.nodes++;
      const rem = L - d - 1;
      if (pTwistSlice[nt * 495 + ns] > rem) continue;
      if (pFlipSlice[nf * 495 + ns] > rem) continue;
      if (pTwistFlip[nt * 2048 + nf] > rem) continue;
      sess.tw[d + 1] = nt; sess.fl[d + 1] = nf; sess.sl[d + 1] = ns;
      sess.mv[d] = m; sess.nxt[d + 1] = 0; sess.d = d + 1;
      continue;
    }
    if (sess.d === 0) { if (!advancePair(sess)) return false; continue; }
    sess.d--;
  }
  // If the sweep ended with no solution at all, extend into the fallback:
  // deeper phase-1 rounds with a looser bound, so an unsolved cube still
  // gets an answer instead of scoring 0.
  if (sess.done && sess.bestSeq === null && !sess.fallback) {
    sess.fallback = true;
    sess.best = 25;
    sess.L = 14;
    sess.k = 0;
    sess.inPair = false;
    sess.done = false;
    return true;
  }
  return !sess.done;
}

// ---- Budget allocator across a set of sessions (node counts only). ----
// Phase A gives every cube a base grant. Phase B then spends the rest in
// chunks: cubes with no solution yet come first (the hard-cube mitigation —
// a cube that has already spent a lot without a solution gets a LARGE chunk,
// because resuming is exact here a big chunk is what a hard cube needs to
// reach its first solution); otherwise the chunk goes to the cube with the
// highest expected marginal gain, discounted by how many chunks it has taken
// without improving (so a cube that never improves stops hogging the budget).
export function solveSet(sessions, totalNodes, opts) {
  const baseGrant = opts.baseGrant;
  const chunk = opts.chunk;
  const hardGrant = opts.hardGrant;
  const spent = () => { let s = 0; for (const x of sessions) s += x.nodes; return s; };
  for (const s of sessions) {
    if (spent() >= totalNodes) break;
    const g = Math.min(baseGrant, totalNodes - spent());
    if (g > 0) runChunk(s, s.nodes + g);
  }
  while (spent() < totalNodes) {
    const unsolved = sessions.filter((s) => s.bestSeq === null && !s.done);
    if (unsolved.length > 0) {
      // The unsolved cube that has spent the most (closest to a solution).
      let pick = unsolved[0];
      for (const s of unsolved) if (s.nodes > pick.nodes) pick = s;
      const big = pick.nodes >= 6000000 && pick.hardGrants < 2;
      const g = Math.min(big ? hardGrant : chunk, totalNodes - spent());
      if (g <= 0) break;
      if (big) pick.hardGrants++;
      runChunk(pick, pick.nodes + g);
      continue;
    }
    let pick = null, bestAdj = -1;
    for (const s of sessions) {
      if (s.done || s.best <= s.par) continue;
      const gain = pointsFor(s.best - 1, s.par) - pointsFor(s.best, s.par);
      const adj = gain / (1 + s.stallChunks);
      if (adj > bestAdj) { bestAdj = adj; pick = s; }
    }
    if (!pick) break;
    const g = Math.min(chunk, totalNodes - spent());
    if (g <= 0) break;
    const before = pick.best;
    runChunk(pick, pick.nodes + g);
    if (pick.best < before) pick.stallChunks = 0;
    else pick.stallChunks++;
  }
  return sessions;
}
