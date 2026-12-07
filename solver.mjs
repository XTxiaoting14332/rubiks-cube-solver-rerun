// Two-phase search (Kociemba's algorithm) over the coordinates in cube.mjs.
//
// Phase 1 searches (twist, flip, slice) with all 18 moves, guided by the
// max of the twist/slice and flip/slice pruning tables, until the cube is
// in the subgroup G1 = <U, D, R2, L2, F2, B2>: orientations solved and the
// slice edges in the middle layer. Phase 2 then searches (cornerPerm,
// udEdgePerm, slicePerm) with only the 10 subgroup moves, guided by the
// max of the corner/slicePerm and edge/slicePerm tables, until solved.
//
// The driver tries the phase-1 length d1 from 0 up: for each d1 an
// exact-depth phase-1 search hands every G1 state it reaches to phase 2
// with the moves the total limit leaves. The first solution found at a
// given total limit is taken; the limit is then lowered under the
// incumbent and the search repeats. A completed search at a limit proves
// no two-phase solution of that length exists, so the first fruitless
// completed search ends the shortening. The same is then tried on the
// inverse cube (a solution of the inverse, inverted, solves the original,
// and the two searches often differ by a move). All budgets are node
// counts, never the clock, so runs are byte-for-byte repeatable.

import {
  ALL_MOVES, ROT_X, ROT_Z, SLICE_HOME, SUBGROUP_MOVES,
  copyCube, cubeFromFacelets, doMoves, faceletsUnderRotation,
  cornerPermOf, sliceOf, slicePermOf, twistOf, flipOf, udEdgePermOf,
  invertCube, invertMoves, mapMovesBack, solved, tables, pruning,
} from './cube.mjs';

const AXIS = [0, 1, 2, 0, 1, 2]; // U,D -> 0; R,L -> 1; F,B -> 2
const IN_SUBGROUP = new Set(SUBGROUP_MOVES);

// Move-sequence pruning shared by both phases: never turn the same face
// twice in a row (the three powers are enumerated, so a repeat is a
// merge), keep opposite-face pairs in one canonical order (they commute),
// and skip a same-axis sandwich X opp(X) X (it merges into a shorter
// sequence to the same state). These only remove duplicate routes to a
// state.
function allowed(mv, prev, prevPrev) {
  if (prev < 0) return true;
  const face = (mv / 3) | 0;
  const pFace = (prev / 3) | 0;
  if (face === pFace) return false;
  if (AXIS[face] === AXIS[pFace] && face < pFace) return false;
  if (prevPrev >= 0) {
    const ppFace = (prevPrev / 3) | 0;
    if (face === ppFace && AXIS[pFace] === AXIS[face]) return false;
  }
  return true;
}

class OutOfBudget extends Error {}

// Merges a phase-1 prefix and a phase-2 completion into one move list,
// fusing the boundary when both sides turn the same face there.
function join(p1, p2) {
  if (p1.length === 0) return p2.slice();
  if (p2.length === 0) return p1.slice();
  const a = p1[p1.length - 1], b = p2[0];
  if (((a / 3) | 0) !== ((b / 3) | 0)) return [...p1, ...p2];
  const q = ((a % 3) + 1 + ((b % 3) + 1)) % 4; // combined quarter turns
  const head = p1.slice(0, -1);
  if (q === 0) return [...head, ...p2.slice(1)];
  return [...head, ((a / 3) | 0) * 3 + (q - 1), ...p2.slice(1)];
}

// Full two-phase solve of one cubie cube within a node budget.
// Returns the move array, or null when the budget ran out first.
export function solveOne(root, budget) {
  const T = tables();
  const P = pruning();
  const path1 = new Int32Array(48);
  const path2 = new Int32Array(48);
  let nodes = 0;
  let found = null;
  let candidate = null;
  let len2 = 0;

  function tick() {
    if ((++nodes & 1023) === 0 && nodes > budget) throw new OutOfBudget();
  }

  // Phase 2 IDA* from the given coordinates; on success len2 holds the
  // completion's length and path2 its moves.
  function searchPhase2(cp, ep, sp, depth, limit, prev, prevPrev) {
    tick();
    const h = Math.max(P.cornerSlice[cp * 24 + sp], P.edgeSlice[ep * 24 + sp]);
    if (depth + h > limit) return false;
    if (cp === 0 && ep === 0 && sp === 0) { len2 = depth; return true; }
    for (const mv of SUBGROUP_MOVES) {
      if (!allowed(mv, prev, prevPrev)) continue;
      path2[depth] = mv;
      if (searchPhase2(
        T.corner[cp * 18 + mv], T.udEdge[ep * 18 + mv], T.slicePerm[sp * 18 + mv],
        depth + 1, limit, mv, prev,
      )) return true;
    }
    return false;
  }

  // Hands the cube reached by the current phase-1 prefix to phase 2. When
  // the prefix ends on a subgroup move, phase 2 gets one extra move of
  // room, because its first move may fuse with that last prefix move.
  // Only a joined solution that fits maxLen stops the search; one a move
  // longer (bonus granted but no fusion at the boundary) is kept as a
  // candidate and the search goes on, since a fitting solution may still
  // lie deeper in the tree. Stopping at the first over-long solution
  // would leave shorter ones undiscovered and end the shortening early.
  function tryPhase2(depth, maxLen) {
    const c = copyCube(root);
    doMoves(c, Array.from(path1.subarray(0, depth)));
    const last = depth > 0 ? path1[depth - 1] : -1;
    const bonus = last >= 0 && IN_SUBGROUP.has(last) ? 1 : 0;
    const ok = searchPhase2(
      cornerPermOf(c), udEdgePermOf(c), slicePermOf(c),
      0, maxLen - depth + bonus, -1, -1,
    );
    if (!ok) return false;
    const joined = join(
      Array.from(path1.subarray(0, depth)),
      Array.from(path2.subarray(0, len2)),
    );
    if (joined.length <= maxLen) { found = joined; return true; }
    if (!candidate || joined.length < candidate.length) candidate = joined;
    return false;
  }

  // Exact-depth phase 1 search: reaches G1 in exactly d1 moves (states in
  // G1 met on the way are handed to phase 2 as well), the whole attempt
  // bounded by the total length maxLen.
  function searchPhase1(twist, flip, slice, depth, d1, maxLen, prev, prevPrev) {
    tick();
    const h = Math.max(P.twistSlice[twist * 495 + slice], P.flipSlice[flip * 495 + slice]);
    if (depth + h > d1) return false;
    if (twist === 0 && flip === 0 && slice === SLICE_HOME && tryPhase2(depth, maxLen)) return true;
    if (depth >= d1) return false;
    for (const mv of ALL_MOVES) {
      if (!allowed(mv, prev, prevPrev)) continue;
      path1[depth] = mv;
      if (searchPhase1(
        T.twist[twist * 18 + mv], T.flip[flip * 18 + mv], T.slice[slice * 18 + mv],
        depth + 1, d1, maxLen, mv, prev,
      )) return true;
    }
    return false;
  }

  // Exhaustive search for a solution of total length at most maxLen.
  // 'found' means a solution of length <= maxLen was found; 'none' means
  // the whole space was searched and no such solution exists (a candidate
  // one move longer may be attached); 'exhausted' means the node budget
  // ran out first (a candidate may be attached).
  function findWithin(maxLen) {
    found = null;
    candidate = null;
    try {
      const tw = twistOf(root), fl = flipOf(root), sl = sliceOf(root);
      for (let d1 = 0; d1 <= maxLen; d1++) {
        if (searchPhase1(tw, fl, sl, 0, d1, maxLen, -1, -1)) {
          return { status: 'found', moves: found };
        }
      }
      return { status: 'none', moves: candidate };
    } catch (e) {
      if (e instanceof OutOfBudget) return { status: 'exhausted', moves: candidate };
      throw e;
    }
  }

  if (solved(root)) return [];

  let best = null;
  for (const limit of [22, 24, 26]) {
    const r = findWithin(limit);
    if (r.moves && (!best || r.moves.length < best.length)) best = r.moves;
    if (r.status === 'found') break; // a fitting solution exists; shorten it
    if (r.status === 'exhausted') {
      if (best) return best; // keep the incumbent
      continue; // no solution at all yet: a higher limit may find one
    }
    // 'none': no solution <= limit exists. A candidate of length
    // limit + 1 is the shortest two-phase solution, so stop; with no
    // candidate, a solution may still hide at a higher limit (its
    // phase-1 part longer than this limit), so keep going.
    if (r.status === 'none' && best) return best;
  }
  if (!best) return null;

  for (let limit = best.length - 1; limit >= 12; limit--) {
    const r = findWithin(limit);
    if (r.moves && r.moves.length < best.length) best = r.moves;
    if (r.status === 'found') { limit = best.length; continue; }
    break; // 'none' proves the incumbent optimal; 'exhausted' ends the budget
  }
  return best;
}

// Solves a cubie cube: forward first, then the inverse cube with its own
// budget, keeping the shorter of the two results.
export function solveWithInverse(root, budgetForward, budgetInverse) {
  const fwd = solveOne(root, budgetForward);
  if (!fwd) return null;
  const invSol = solveOne(invertCube(root), budgetInverse);
  if (invSol && invSol.length < fwd.length) return invertMoves(invSol);
  return fwd;
}

// Solves a facelet string by trying, in order: the cube as it stands, its
// inverse, and the cube re-aimed by the two whole-cube rotations (which
// put the R/L and F/B layers into the two-phase slice role). Each attempt
// has its own node cap; the shortest result wins. Attempts stop early
// once the incumbent is at most 18 moves, where the remaining upside is
// a move at most.
export function solveCubeString(facelets, caps) {
  const root = cubeFromFacelets(facelets);
  if (root === null) return null;
  if (solved(root)) return [];
  let best = solveWithInverse(root, caps.forward, caps.inverse);
  if (!best) return null;
  for (const rot of [ROT_Z, ROT_X]) {
    if (best.length <= 18) break;
    if (rot === ROT_X && best.length <= 19) break;
    const rc = cubeFromFacelets(faceletsUnderRotation(facelets, rot));
    const sol = solveOne(rc, caps.rotate);
    if (sol && sol.length > 0) {
      const mapped = mapMovesBack(sol, rot);
      if (mapped.length < best.length) best = mapped;
    }
  }
  return best;
}
