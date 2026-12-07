// Rubik's Cube solver entry point: reads every instance under the input
// directory (/input/<id>/cube.txt, or $MAKEFUN_INPUT_DIR), solves each
// cube with the two-phase search in solver.mjs, and writes the move
// sequence to /output/<id>/solution.txt ($MAKEFUN_OUTPUT_DIR overrides).
//
// The set shares one 60-second wall in the grading container, so the work
// is rationed by deterministic node budgets, never by the clock: the same
// input always produces the same output, byte for byte.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { moveName, pruning, tables } from './cube.mjs';
import { solveCubeString } from './solver.mjs';

const INPUT_DIR = process.env.MAKEFUN_INPUT_DIR ?? '/input';
const OUTPUT_DIR = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// Node caps per cube and per attempt (forward, inverse, each rotated
// re-aiming). Sized so the whole set, table building included, stays far
// inside the shared wall on one CPU: the caps bind only on the hardest
// cubes, where they cut a shortening proof short and keep the incumbent.
// Measured on the practice set: caps 12M/8M/8M score 702,366 in ~17 s
// for the set; larger caps gain nothing there.
const CAPS = { forward: 12_000_000, inverse: 8_000_000, rotate: 8_000_000 };

// Building the coordinate and pruning tables once, up front, is part of
// the deterministic work every run performs.
tables();
pruning();

for (const id of readdirSync(INPUT_DIR).sort()) {
  const text = readFileSync(join(INPUT_DIR, id, 'cube.txt'), 'utf8').trim();
  const moves = solveCubeString(text, CAPS);
  if (moves === null) throw new Error(`${id}: no solution within budget`);
  mkdirSync(join(OUTPUT_DIR, id), { recursive: true });
  writeFileSync(join(OUTPUT_DIR, id, 'solution.txt'), moves.map(moveName).join(' ') + '\n');
}
