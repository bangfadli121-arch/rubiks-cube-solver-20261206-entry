// cube.ts — cubie model of the 3x3x3, facelet conversion, whole-cube rotations.
// Written from scratch for entry-v8. The cube definition (face order U,R,F,D,L,B,
// Kociemba facelet order, the six quarter-turns) follows the kit checker's cube model.

export const FACES = 'URFDLB';
export const FACE_IDX = { U: 0, R: 1, F: 2, D: 3, L: 4, B: 5 };

// Corner positions URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB.
// Edge positions UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR.
export const SLICE_EDGES = [8, 9, 10, 11]; // FR, FL, BL, BR

// The six face quarter-turns as cubie permutations + orientation deltas.
// cp[to] = cubie that moves into position `to`; co[to] added (mod 3).
// ep/eo likewise for edges (mod 2). Convention matches the kit checker:
// applying move m to cube c gives cp'[to] = cp[m.cp[to]], co'[to] = (co[m.cp[to]] + m.co[to]) % 3.
export const BASIC = [
  // U
  { cp: [3, 0, 1, 2, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [3, 0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // R
  { cp: [4, 1, 2, 0, 7, 5, 6, 3], co: [2, 0, 0, 1, 1, 0, 0, 2],
    ep: [8, 1, 2, 3, 11, 5, 6, 7, 4, 9, 10, 0], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // F
  { cp: [1, 5, 2, 3, 0, 4, 6, 7], co: [1, 2, 0, 0, 2, 1, 0, 0],
    ep: [0, 9, 2, 3, 4, 8, 6, 7, 1, 5, 10, 11], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  // D
  { cp: [0, 1, 2, 3, 5, 6, 7, 4], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 5, 6, 7, 4, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // L
  { cp: [0, 2, 6, 3, 4, 1, 5, 7], co: [0, 1, 2, 0, 0, 2, 1, 0],
    ep: [0, 1, 10, 3, 4, 5, 9, 7, 8, 2, 6, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  // B
  { cp: [0, 1, 3, 7, 4, 5, 2, 6], co: [0, 0, 1, 2, 0, 0, 2, 1],
    ep: [0, 1, 2, 11, 4, 5, 6, 10, 8, 9, 3, 7], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

// Move number m = face * 3 + power; power 0 = quarter CW, 1 = half, 2 = CCW.
export function moveFace(m) { return (m / 3) | 0; }
export function movePower(m) { return m % 3; }
export function moveName(m) { return FACES[(m / 3) | 0] + ['', '2', "'"][m % 3]; }
export function parseMoveToken(tok) {
  const mm = /^([URFDLB])([2']?)$/.exec(tok);
  if (!mm) return -1;
  return FACES.indexOf(mm[1]) * 3 + (mm[2] === '' ? 0 : mm[2] === '2' ? 1 : 2);
}
export function invertMove(m) { return (m / 3 | 0) * 3 + (m % 3 === 1 ? 1 : 2 - (m % 3)); }

// A cube state: plain arrays. cp[i] = corner cubie at position i, co[i] its twist.
// ep[i] = edge cubie at position i, eo[i] its flip.
export function solvedCube() {
  return { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
           ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
}
export function cloneCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}
export function isSolved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// Compose two cubie transforms a and b (as {cp,co,ep,eo}) into a*b:
// (a*b)[to] applies b first, then a — the same convention as the kit checker.
export function mulCube(a, b) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let to = 0; to < 8; to++) {
    const from = b.cp[to];
    cp[to] = a.cp[from];
    co[to] = (a.co[from] + b.co[to]) % 3;
  }
  for (let to = 0; to < 12; to++) {
    const from = b.ep[to];
    ep[to] = a.ep[from];
    eo[to] = (a.eo[from] + b.eo[to]) % 2;
  }
  return { cp, co, ep, eo };
}

// The composed transform of face `f` turned (power+1) quarter turns.
export function composedMove(f, power) {
  let out = { cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
              ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  for (let k = 0; k <= power; k++) out = mulCube(out, BASIC[f]);
  return out;
}

// Apply move m to cube c in place.
export function applyMove(c, m) {
  const f = (m / 3) | 0, n = (m % 3) + 1;
  for (let k = 0; k < n; k++) {
    const b = BASIC[f];
    const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
    for (let to = 0; to < 8; to++) {
      const from = b.cp[to];
      cp[to] = c.cp[from];
      co[to] = (c.co[from] + b.co[to]) % 3;
    }
    for (let to = 0; to < 12; to++) {
      const from = b.ep[to];
      ep[to] = c.ep[from];
      eo[to] = (c.eo[from] + b.eo[to]) % 2;
    }
    c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
  }
  return c;
}
export function applyMoves(c, moves) {
  for (const m of moves) applyMove(c, m);
  return c;
}

export function invertCube(c) {
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) { cp[c.cp[i]] = i; co[c.cp[i]] = (3 - c.co[i]) % 3; }
  for (let i = 0; i < 12; i++) { ep[c.ep[i]] = i; eo[c.ep[i]] = c.eo[i]; }
  return { cp, co, ep, eo };
}

// ---- Facelets (Kociemba order: faces U,R,F,D,L,B, 9 facelets each, row-major
// as seen from outside with U up for the side faces, F at the bottom of U and
// F at the top of D). ----
const fIdx = (face, n) => 9 * FACES.indexOf(face) + n - 1;
export const CORNER_FACELET = [
  [fIdx('U', 9), fIdx('R', 1), fIdx('F', 3)], [fIdx('U', 7), fIdx('F', 1), fIdx('L', 3)],
  [fIdx('U', 1), fIdx('L', 1), fIdx('B', 3)], [fIdx('U', 3), fIdx('B', 1), fIdx('R', 3)],
  [fIdx('D', 3), fIdx('F', 9), fIdx('R', 7)], [fIdx('D', 1), fIdx('L', 9), fIdx('F', 7)],
  [fIdx('D', 7), fIdx('B', 9), fIdx('L', 7)], [fIdx('D', 9), fIdx('R', 9), fIdx('B', 7)],
];
export const EDGE_FACELET = [
  [fIdx('U', 6), fIdx('R', 2)], [fIdx('U', 8), fIdx('F', 2)], [fIdx('U', 4), fIdx('L', 2)], [fIdx('U', 2), fIdx('B', 2)],
  [fIdx('D', 6), fIdx('R', 8)], [fIdx('D', 2), fIdx('F', 8)], [fIdx('D', 4), fIdx('L', 8)], [fIdx('D', 8), fIdx('B', 8)],
  [fIdx('F', 6), fIdx('R', 4)], [fIdx('F', 4), fIdx('L', 6)], [fIdx('B', 6), fIdx('L', 4)], [fIdx('B', 4), fIdx('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

export function toFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++)
    for (let n = 0; n < 3; n++)
      out[CORNER_FACELET[i][(n + c.co[i]) % 3]] = CORNER_COLOR[c.cp[i]][n];
  for (let i = 0; i < 12; i++)
    for (let n = 0; n < 2; n++)
      out[EDGE_FACELET[i][(n + c.eo[i]) % 2]] = EDGE_COLOR[c.ep[i]][n];
  return out.join('');
}

export function fromFacelets(s) {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j);
    c.cp[i] = j;
    c.co[i] = ori;
  }
  const seenE = new Set();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]];
    const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) {
      j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a);
      o = 1;
    }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j);
    c.ep[i] = j;
    c.eo[i] = o;
  }
  if (toFacelets(c) !== s) return null;
  return c;
}

// ---- Whole-cube rotations, built directly as cubie transforms. ----
// A rotation moves the centres, so it cannot be built through fromFacelets
// (which assumes fixed centres). But as a permutation of the 20 movable cubies
// it is well defined: each corner/edge cubie moves to the position whose faces
// are the rotated faces, with an orientation delta fixed by where its U/D (or
// first-colour) facelet lands. Conjugation by it is what the 6 instances need.
//
// Rotation matrices (right-hand rule):
//   AXIS_A: +90 deg about the x axis (R-L axis): (x,y,z) -> (x,-z,y). U -> F.
//   AXIS_B: +90 deg about the z axis (F-B axis): (x,y,z) -> (-y,x,z). U -> L.
const ROT_MATS = [
  [[1, 0, 0], [0, 1, 0], [0, 0, 1]],   // identity: UD axis stays UD
  [[1, 0, 0], [0, 0, -1], [0, 1, 0]],  // about x: UD axis becomes FB axis
  [[0, -1, 0], [1, 0, 0], [0, 0, 1]],  // about z: UD axis becomes LR axis
];

function matVec(M, v) {
  return [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2],
          M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2],
          M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
}

// Face of a facelet index, and the face set of a corner/edge position.
const faceOf = (fi) => (fi / 9) | 0;
const CORNER_FACES = CORNER_FACELET.map((fl) => fl.map(faceOf).sort().join(''));
const EDGE_FACES = EDGE_FACELET.map((fl) => fl.map(faceOf).sort().join(''));

// For rotation r: facePerm[r][f] = face that face f's stickers move to.
// invFacePerm[r][f] = its inverse. state = the rotation as a cubie transform.
function buildRotation(r) {
  const M = ROT_MATS[r];
  const normals = [[0, 1, 0], [1, 0, 0], [0, 0, 1], [0, -1, 0], [-1, 0, 0], [0, 0, -1]];
  const facePerm = new Array(6), invFacePerm = new Array(6);
  for (let f = 0; f < 6; f++) {
    const n2 = matVec(M, normals[f]);
    const g = normals.findIndex((n) => n[0] === n2[0] && n[1] === n2[1] && n[2] === n2[2]);
    facePerm[f] = g;
    invFacePerm[g] = f;
  }
  // Cubie transform of the rotation.
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let j = 0; j < 8; j++) {
    // Corner cubie j has colours CORNER_COLOR[j]; its faces rotate by facePerm.
    const faces = CORNER_COLOR[j].split('').map((ch) => facePerm[FACES.indexOf(ch)]).sort().join('');
    const p = CORNER_FACES.indexOf(faces);
    cp[p] = j;
    // Orientation: the cubie's U/D-coloured facelet is CORNER_COLOR[j][0];
    // after rotation it sits on face facePerm of that colour. co[p] is the
    // index (in CORNER_FACELET[p] order) of the facelet on that face.
    const udFace = facePerm[FACES.indexOf(CORNER_COLOR[j][0])];
    co[p] = CORNER_FACELET[p].findIndex((fi) => faceOf(fi) === udFace);
  }
  for (let j = 0; j < 12; j++) {
    const faces = EDGE_COLOR[j].split('').map((ch) => facePerm[FACES.indexOf(ch)]).sort().join('');
    const p = EDGE_FACES.indexOf(faces);
    ep[p] = j;
    // Orientation: eo[p] = 0 iff the cubie's first-colour facelet lands on
    // slot 0 of the new position.
    const firstFace = facePerm[FACES.indexOf(EDGE_COLOR[j][0])];
    eo[p] = faceOf(EDGE_FACELET[p][0]) === firstFace ? 0 : 1;
  }
  return { state: { cp, co, ep, eo }, facePerm, invFacePerm };
}
export const ROTATIONS = [buildRotation(0), buildRotation(1), buildRotation(2)];

// Conjugate cube c by rotation r: s^-1 * c * s (in mulCube order). This is the
// direction that maps a scramble to its face-permuted image (verified: for
// r=1, s^-1 * U * s = F, matching facePerm U -> F). The rotated cube's UD axis
// is the original cube's r-th axis.
export function conjugateByRotation(c, r) {
  const s = ROTATIONS[r].state;
  return mulCube(mulCube(invertCube(s), c), s);
}
// Map a move sequence back from instance frame (rotation r) to the original
// frame: apply the inverse face permutation to every move's face.
export function unrotateMoves(moves, r) {
  const inv = ROTATIONS[r].invFacePerm;
  return moves.map((m) => inv[(m / 3) | 0] * 3 + (m % 3));
}
// Rotate a move sequence INTO instance frame r (used by tests).
export function rotateMoves(moves, r) {
  const fp = ROTATIONS[r].facePerm;
  return moves.map((m) => fp[(m / 3) | 0] * 3 + (m % 3));
}
