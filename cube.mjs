// Cubie model + Kociemba coordinates for the two-phase solver in solver.mjs.
//
// Numbering (Kociemba's, same as the kit's subject cube):
//   corners 0..7: URF UFL ULB UBR DFR DLF DBL DRB
//   edges   0..11: UR UF UL UB DR DF DL DB FR FL BL BR
// A state is (cp, co, ep, eo): corner/edge permutation and orientation.
// A move is face*3 + power, faces U R F D L B = 0..5, power 0 = quarter
// turn clockwise seen from outside that face, 1 = half turn, 2 = counter.
//
// Coordinates used by the search:
//   twist      0..2186   corner orientation, base 3 over the first 7 corners
//   flip       0..2047   edge orientation, base 2 over the first 11 edges
//   slice      0..494    combination of the 4 slice-edge positions
//   cornerPerm 0..40319  permutation of the 8 corners
//   udEdgePerm 0..40319  permutation of the 8 U/D edges (positions 0..7)
//   slicePerm  0..23     permutation of the 4 slice edges within the slice
// Phase 1 drives (twist, flip, slice) to (0, 0, 494); phase 2 then drives
// (cornerPerm, udEdgePerm, slicePerm) to (0, 0, 0) with the subgroup moves
// that leave phase 1's result intact.

export const FACES = 'URFDLB';

// The six clockwise quarter turns. move.cp[i] is the cubie that ends up
// on corner position i, move.co[i] the twist it picks up there; same for
// edges. This is the one physical description of a cube in this numbering
// (it agrees with cubejs and with the kit's own subject cube).
const QUARTER = [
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

export function solvedCube() {
  return {
    cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
    ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  };
}

export function copyCube(c) {
  return { cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() };
}

// c := c followed by one clockwise quarter turn of `face`, in place.
function turnQuarter(c, face) {
  const m = QUARTER[face];
  const cp = new Array(8), co = new Array(8), ep = new Array(12), eo = new Array(12);
  for (let i = 0; i < 8; i++) {
    cp[i] = c.cp[m.cp[i]];
    co[i] = (c.co[m.cp[i]] + m.co[i]) % 3;
  }
  for (let i = 0; i < 12; i++) {
    ep[i] = c.ep[m.ep[i]];
    eo[i] = (c.eo[m.ep[i]] + m.eo[i]) % 2;
  }
  c.cp = cp; c.co = co; c.ep = ep; c.eo = eo;
  return c;
}

// Applies move mv (face*3 + power, power 0/1/2 = 1/2/3 quarter turns).
export function doMove(c, mv) {
  const face = (mv / 3) | 0;
  const times = (mv % 3) + 1;
  for (let k = 0; k < times; k++) turnQuarter(c, face);
  return c;
}

export function doMoves(c, moves) {
  for (const mv of moves) doMove(c, mv);
  return c;
}

export function solved(c) {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

// --- facelet conversion ----------------------------------------------------
// Facelet k of a face is at index 9*face + k, row-major as the face is seen
// from outside. f(face, n) is the 0-based index of facelet n (1-based) of
// that face in the 54-char string (faces in U R F D L B order).
const f = (face, n) => 9 * FACES.indexOf(face) + n - 1;
const CORNER_STICKERS = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_STICKERS = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOURS = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOURS = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// Parses a 54-letter facelet string into a cubie cube, or null if invalid.
export function cubeFromFacelets(s) {
  if (typeof s !== 'string' || s.length !== 54) return null;
  const c = solvedCube();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_STICKERS[i][ori]] !== 'U' && s[CORNER_STICKERS[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const key = s[CORNER_STICKERS[i][ori]] + s[CORNER_STICKERS[i][(ori + 1) % 3]] + s[CORNER_STICKERS[i][(ori + 2) % 3]];
    const j = CORNER_COLOURS.indexOf(key);
    if (j < 0) return null;
    c.cp[i] = j;
    c.co[i] = ori;
  }
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_STICKERS[i][0]], b = s[EDGE_STICKERS[i][1]];
    let j = EDGE_COLOURS.indexOf(a + b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOURS.indexOf(b + a); o = 1; }
    if (j < 0) return null;
    c.ep[i] = j;
    c.eo[i] = o;
  }
  return c;
}

export function cubeToFacelets(c) {
  const out = new Array(54);
  for (let i = 0; i < 6; i++) out[9 * i + 4] = FACES[i];
  for (let i = 0; i < 8; i++) {
    for (let n = 0; n < 3; n++) out[CORNER_STICKERS[i][(n + c.co[i]) % 3]] = CORNER_COLOURS[c.cp[i]][n];
  }
  for (let i = 0; i < 12; i++) {
    for (let n = 0; n < 2; n++) out[EDGE_STICKERS[i][(n + c.eo[i]) % 2]] = EDGE_COLOURS[c.ep[i]][n];
  }
  return out.join('');
}

// The state that undoes c.
export function invertCube(c) {
  const inv = solvedCube();
  for (let i = 0; i < 8; i++) inv.cp[c.cp[i]] = i;
  for (let i = 0; i < 8; i++) inv.co[i] = (3 - c.co[inv.cp[i]]) % 3;
  for (let i = 0; i < 12; i++) inv.ep[c.ep[i]] = i;
  for (let i = 0; i < 12; i++) inv.eo[i] = c.eo[inv.ep[i]];
  return inv;
}

// --- coordinates -----------------------------------------------------------
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040];
function choose(n, k) {
  if (n < k || k < 0) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return r;
}

export function twistOf(c) {
  let t = 0;
  for (let i = 0; i < 7; i++) t = t * 3 + c.co[i];
  return t;
}
export function setTwist(c, t) {
  let sum = 0;
  for (let i = 6; i >= 0; i--) { c.co[i] = t % 3; sum += c.co[i]; t = (t / 3) | 0; }
  c.co[7] = (3 - (sum % 3)) % 3;
}

export function flipOf(c) {
  let x = 0;
  for (let i = 0; i < 11; i++) x = x * 2 + c.eo[i];
  return x;
}
export function setFlip(c, x) {
  let sum = 0;
  for (let i = 10; i >= 0; i--) { c.eo[i] = x % 2; sum += c.eo[i]; x = (x / 2) | 0; }
  c.eo[11] = (2 - (sum % 2)) % 2;
}

// Rank of the slice-edge positions (cubies 8..11) as a combination:
// rank = C(p0,1) + C(p1,2) + C(p2,3) + C(p3,4) over sorted positions p.
export const SLICE_HOME = 494; // positions {8,9,10,11}
export function sliceOf(c) {
  let rank = 0, k = 0;
  for (let j = 0; j < 12; j++) {
    if (c.ep[j] >= 8) { k++; rank += choose(j, k); }
  }
  return rank;
}
export function setSlice(c, rank) {
  const pos = [0, 0, 0, 0];
  let r = rank;
  for (let k = 4; k >= 1; k--) {
    let p = 11;
    while (choose(p, k) > r) p--;
    pos[k - 1] = p;
    r -= choose(p, k);
  }
  const inSlice = new Set(pos);
  let nextSlice = 8, nextOther = 0;
  for (let j = 0; j < 12; j++) c.ep[j] = inSlice.has(j) ? nextSlice++ : nextOther++;
}

function rankPerm(a) {
  let rank = 0;
  const n = a.length;
  for (let i = 0; i < n; i++) {
    let cnt = 0;
    for (let j = i + 1; j < n; j++) if (a[j] < a[i]) cnt++;
    rank += cnt * FACT[n - 1 - i];
  }
  return rank;
}
function unrankPerm(rank, n) {
  const a = [];
  const pool = Array.from({ length: n }, (_, i) => i);
  for (let i = 0; i < n; i++) {
    const fct = FACT[n - 1 - i];
    const idx = (rank / fct) | 0;
    rank -= idx * fct;
    a.push(pool.splice(idx, 1)[0]);
  }
  return a;
}

export function cornerPermOf(c) { return rankPerm(c.cp); }
export function setCornerPerm(c, rank) { c.cp = unrankPerm(rank, 8); }
export function udEdgePermOf(c) { return rankPerm(c.ep.slice(0, 8)); }
export function setUDEdgePerm(c, rank) {
  const p = unrankPerm(rank, 8);
  for (let i = 0; i < 8; i++) c.ep[i] = p[i];
}
export function slicePermOf(c) { return rankPerm(c.ep.slice(8, 12).map((x) => x - 8)); }
export function setSlicePerm(c, rank) {
  const p = unrankPerm(rank, 4);
  for (let i = 0; i < 4; i++) c.ep[8 + i] = p[i] + 8;
}

// --- coordinate move tables ------------------------------------------------
// For every value of a coordinate and every one of the 18 moves, the
// coordinate after the move. Built by applying the move to a representative
// cube carrying that coordinate value.
function makeMoveTable(size, setter, getter, moves) {
  const table = new Int32Array(size * 18);
  const c = solvedCube();
  for (let v = 0; v < size; v++) {
    setter(c, v);
    for (const mv of moves) {
      const d = copyCube(c);
      doMove(d, mv);
      table[v * 18 + mv] = getter(d);
    }
  }
  return table;
}

export const ALL_MOVES = Array.from({ length: 18 }, (_, i) => i);
// Moves that stay inside the phase-1 subgroup G1: U and D turns of any
// power, half turns of R, L, F, B.
export const SUBGROUP_MOVES = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

let moveTables = null;
export function tables() {
  if (moveTables) return moveTables;
  const twist = makeMoveTable(2187, setTwist, twistOf, ALL_MOVES);
  const flip = makeMoveTable(2048, setFlip, flipOf, ALL_MOVES);
  const slice = makeMoveTable(495, setSlice, sliceOf, ALL_MOVES);
  const corner = makeMoveTable(40320, setCornerPerm, cornerPermOf, ALL_MOVES);
  const udEdge = makeMoveTable(40320, setUDEdgePerm, udEdgePermOf, SUBGROUP_MOVES);
  const slicePerm = makeMoveTable(24, setSlicePerm, slicePermOf, SUBGROUP_MOVES);
  moveTables = { twist, flip, slice, corner, udEdge, slicePerm };
  return moveTables;
}

// --- pruning tables --------------------------------------------------------
// Breadth-first distances over a pair of coordinates, from the goal pair.
// A value is the exact move count to a state where both coordinates are at
// goal, so the max of two such tables is an admissible heuristic for the
// joint search.
function makePruning(sizeA, sizeB, moveA, moveB, moves, goalA, goalB) {
  const dist = new Int8Array(sizeA * sizeB).fill(-1);
  const start = goalA * sizeB + goalB;
  dist[start] = 0;
  let frontier = [start];
  let depth = 0;
  while (frontier.length > 0) {
    const next = [];
    depth++;
    for (const idx of frontier) {
      const a = (idx / sizeB) | 0;
      const b = idx - a * sizeB;
      const aRow = a * 18, bRow = b * 18;
      for (const mv of moves) {
        const nIdx = moveA[aRow + mv] * sizeB + moveB[bRow + mv];
        if (dist[nIdx] === -1) {
          dist[nIdx] = depth;
          next.push(nIdx);
        }
      }
    }
    frontier = next;
  }
  return dist;
}

let pruneTables = null;
export function pruning() {
  if (pruneTables) return pruneTables;
  const t = tables();
  const twistSlice = makePruning(2187, 495, t.twist, t.slice, ALL_MOVES, 0, SLICE_HOME);
  const flipSlice = makePruning(2048, 495, t.flip, t.slice, ALL_MOVES, 0, SLICE_HOME);
  const cornerSlice = makePruning(40320, 24, t.corner, t.slicePerm, SUBGROUP_MOVES, 0, 0);
  const edgeSlice = makePruning(40320, 24, t.udEdge, t.slicePerm, SUBGROUP_MOVES, 0, 0);
  pruneTables = { twistSlice, flipSlice, cornerSlice, edgeSlice };
  return pruneTables;
}

// --- whole-cube rotations, for re-aiming the two-phase axis ----------------
// The two-phase split favours the U/D axis (its slice is the middle
// layer). Solving the same cube under a whole-cube rotation that moves
// another axis into the U/D role often shortens the result by a move or
// two; the solution's moves are then mapped back through the rotation.
//
// A facelet has a 3D position (its cubie's coordinates) and a normal (the
// face it sits on). A rotation is a signed permutation of the axes applied
// to both. Coordinates: x toward R, y toward U, z toward F.
//
// FACE_GEOM[face] = [normal, rowDir, colDir]: the face's outward normal,
// the direction of increasing row and of increasing column in the facelet
// numbering, as the net in the input format fixes them.
const FACE_GEOM = [
  [[0, 1, 0], [0, 0, 1], [1, 0, 0]],   // U: rows run toward F, columns toward R
  [[1, 0, 0], [0, -1, 0], [0, 0, -1]], // R: rows run down, columns toward B
  [[0, 0, 1], [0, -1, 0], [1, 0, 0]],  // F: rows run down, columns toward R
  [[0, -1, 0], [0, 0, -1], [1, 0, 0]], // D: rows run toward B, columns toward R
  [[-1, 0, 0], [0, -1, 0], [0, 0, 1]], // L: rows run down, columns toward F
  [[0, 0, -1], [0, -1, 0], [-1, 0, 0]],// B: rows run down, columns toward L
];
const STICKER_POS = [];
const STICKER_NORMAL = [];
for (let face = 0; face < 6; face++) {
  const [n, rd, cd] = FACE_GEOM[face];
  for (let k = 0; k < 9; k++) {
    const r = (k / 3) | 0, c = k % 3;
    STICKER_POS.push([
      n[0] + rd[0] * (r - 1) + cd[0] * (c - 1),
      n[1] + rd[1] * (r - 1) + cd[1] * (c - 1),
      n[2] + rd[2] * (r - 1) + cd[2] * (c - 1),
    ]);
    STICKER_NORMAL.push(n);
  }
}
const vecKey = (v) => v.join(',');

// Builds a rotation from a map on 3D vectors: the facelet permutation
// (img[i] = where facelet i lands), the face renaming (faceImage[old] =
// new) and its inverse (faceFrom[new] = old).
function makeRotation(mapVec) {
  const byKey = new Map();
  for (let i = 0; i < 54; i++) byKey.set(vecKey(STICKER_POS[i]) + '|' + vecKey(STICKER_NORMAL[i]), i);
  const img = new Int32Array(54);
  for (let i = 0; i < 54; i++) {
    const j = byKey.get(vecKey(mapVec(STICKER_POS[i])) + '|' + vecKey(mapVec(STICKER_NORMAL[i])));
    if (j === undefined) throw new Error('rotation geometry is inconsistent');
    img[i] = j;
  }
  const faceImage = new Int32Array(6);
  for (let face = 0; face < 6; face++) {
    const n = mapVec(FACE_GEOM[face][0]);
    faceImage[face] = FACE_GEOM.findIndex((g) => vecKey(g[0]) === vecKey(n));
  }
  const faceFrom = new Int32Array(6);
  for (let face = 0; face < 6; face++) faceFrom[faceImage[face]] = face;
  return { img, faceImage, faceFrom };
}

// Turn about the F/B axis carrying the U/D axis onto the R/L axis (U -> R).
export const ROT_Z = makeRotation(([x, y, z]) => [y, -x, z]);
// Turn about the R/L axis carrying the U/D axis onto the F/B axis (U -> F).
export const ROT_X = makeRotation(([x, y, z]) => [x, -z, y]);

// The facelet string of the cube seen under rotation `rot` (centres
// renamed back to the standard faces, so the result parses as usual).
export function faceletsUnderRotation(s, rot) {
  const out = new Array(54);
  for (let i = 0; i < 54; i++) {
    out[rot.img[i]] = FACES[rot.faceImage[FACES.indexOf(s[i])]];
  }
  return out.join('');
}

// Maps moves that solve the rotated cube back to moves solving the
// original: a turn of a face in the rotated frame is the turn of the face
// that rotated into it, with the same power.
export function mapMovesBack(moves, rot) {
  return moves.map((mv) => rot.faceFrom[(mv / 3) | 0] * 3 + (mv % 3));
}

export const moveName = (mv) => FACES[(mv / 3) | 0] + ['', '2', "'"][mv % 3];
export const invertMove = (mv) => ((mv / 3) | 0) * 3 + [2, 1, 0][mv % 3];
export function invertMoves(moves) {
  return moves.slice().reverse().map(invertMove);
}
