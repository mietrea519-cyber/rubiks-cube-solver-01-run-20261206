// Rubik's Cube solver for make.fun rubiks-cube-solver-01-run-20261206.
//
// Herbert Kociemba's two-phase algorithm, implemented here from scratch:
// cubie model, orientation/permutation coordinates, move tables and pruning
// tables built by breadth-first search, then an iterative-deepening search
// that enumerates phase-1 solutions and keeps the shortest complete one
// within a deterministic node budget (never the clock, so two runs agree).
//
// The cube model (facelet order, the six face turns, the half-turn metric)
// follows the competition kit's subject cube; the algorithm itself is the
// public two-phase method (Kociemba; cubejs lineage, MIT). No code is read
// from anywhere but this repository at run time.
//
// Usage (as the grader runs it): node main.ts, reading /input/<id>/cube.txt
// and writing /output/<id>/solution.txt. MAKEFUN_INPUT_DIR and
// MAKEFUN_OUTPUT_DIR override the directories for local runs.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// ---------------------------------------------------------------- cube model

const FACES = 'URFDLB';

// Corners URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB; edges UR, UF, UL, UB, DR,
// DF, DL, DB, FR, FL, BL, BR. A facelet index is 9 * face + position - 1.
const f = (face: string, n: number): number => 9 * FACES.indexOf(face) + n - 1;
const CORNER_FACELET: number[][] = [
  [f('U', 9), f('R', 1), f('F', 3)], [f('U', 7), f('F', 1), f('L', 3)],
  [f('U', 1), f('L', 1), f('B', 3)], [f('U', 3), f('B', 1), f('R', 3)],
  [f('D', 3), f('F', 9), f('R', 7)], [f('D', 1), f('L', 9), f('F', 7)],
  [f('D', 7), f('B', 9), f('L', 7)], [f('D', 9), f('R', 9), f('B', 7)],
];
const EDGE_FACELET: number[][] = [
  [f('U', 6), f('R', 2)], [f('U', 8), f('F', 2)], [f('U', 4), f('L', 2)], [f('U', 2), f('B', 2)],
  [f('D', 6), f('R', 8)], [f('D', 2), f('F', 8)], [f('D', 4), f('L', 8)], [f('D', 8), f('B', 8)],
  [f('F', 6), f('R', 4)], [f('F', 4), f('L', 6)], [f('B', 6), f('L', 4)], [f('B', 4), f('R', 6)],
];
const CORNER_COLOR = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'];
const EDGE_COLOR = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'];

// The six face turns as cubie permutations and orientation changes. A move
// number is face * 3 + power (0 quarter, 1 half, 2 counter-quarter).
const URF = 0, UFL = 1, ULB = 2, UBR = 3, DFR = 4, DLF = 5, DBL = 6, DRB = 7;
const UR = 0, UF = 1, UL = 2, UB = 3, DR = 4, DF = 5, DL = 6, DB = 7, FR = 8, FL = 9, BL = 10, BR = 11;
interface Turn { cp: number[]; co: number[]; ep: number[]; eo: number[] }
const BASIC: Turn[] = [
  { cp: [UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR], co: [2, 0, 0, 1, 1, 0, 0, 2], ep: [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB], co: [1, 2, 0, 0, 2, 1, 0, 0], ep: [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR], eo: [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0] },
  { cp: [URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], co: [0, 0, 0, 0, 0, 0, 0, 0], ep: [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB], co: [0, 1, 2, 0, 0, 2, 1, 0], ep: [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { cp: [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL], co: [0, 0, 1, 2, 0, 0, 2, 1], ep: [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB], eo: [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1] },
];

interface Cube { cp: number[]; co: number[]; ep: number[]; eo: number[] }
const solvedCube = (): Cube => ({
  cp: [0, 1, 2, 3, 4, 5, 6, 7], co: [0, 0, 0, 0, 0, 0, 0, 0],
  ep: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], eo: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
});
const cloneCube = (c: Cube): Cube => ({ cp: c.cp.slice(), co: c.co.slice(), ep: c.ep.slice(), eo: c.eo.slice() });

function cornerMultiply(c: Cube, m: Turn): void {
  const cp = new Array<number>(8); const co = new Array<number>(8);
  for (let to = 0; to < 8; to++) { const from = m.cp[to]; cp[to] = c.cp[from]; co[to] = (c.co[from] + m.co[to]) % 3; }
  c.cp = cp; c.co = co;
}
function edgeMultiply(c: Cube, m: Turn): void {
  const ep = new Array<number>(12); const eo = new Array<number>(12);
  for (let to = 0; to < 12; to++) { const from = m.ep[to]; ep[to] = c.ep[from]; eo[to] = (c.eo[from] + m.eo[to]) % 2; }
  c.ep = ep; c.eo = eo;
}
function turn(c: Cube, m: number): void {
  const face = BASIC[(m / 3) | 0];
  for (let k = 0; k <= m % 3; k++) { cornerMultiply(c, face); edgeMultiply(c, face); }
}
function isSolved(c: Cube): boolean {
  for (let i = 0; i < 8; i++) if (c.cp[i] !== i || c.co[i] !== 0) return false;
  for (let i = 0; i < 12; i++) if (c.ep[i] !== i || c.eo[i] !== 0) return false;
  return true;
}

function fromFacelets(s: string): Cube | null {
  if (typeof s !== 'string' || !/^[URFDLB]{54}$/.test(s)) return null;
  for (let i = 0; i < 6; i++) if (s[9 * i + 4] !== FACES[i]) return null;
  const c = solvedCube();
  const seenC = new Set<number>();
  for (let i = 0; i < 8; i++) {
    let ori = 0;
    while (ori < 3 && s[CORNER_FACELET[i][ori]] !== 'U' && s[CORNER_FACELET[i][ori]] !== 'D') ori++;
    if (ori === 3) return null;
    const col1 = s[CORNER_FACELET[i][(ori + 1) % 3]];
    const col2 = s[CORNER_FACELET[i][(ori + 2) % 3]];
    const j = CORNER_COLOR.findIndex((cc) => cc[0] === s[CORNER_FACELET[i][ori]] && cc[1] === col1 && cc[2] === col2);
    if (j < 0 || seenC.has(j)) return null;
    seenC.add(j); c.cp[i] = j; c.co[i] = ori;
  }
  const seenE = new Set<number>();
  for (let i = 0; i < 12; i++) {
    const a = s[EDGE_FACELET[i][0]]; const b = s[EDGE_FACELET[i][1]];
    let j = EDGE_COLOR.findIndex((ec) => ec[0] === a && ec[1] === b);
    let o = 0;
    if (j < 0) { j = EDGE_COLOR.findIndex((ec) => ec[0] === b && ec[1] === a); o = 1; }
    if (j < 0 || seenE.has(j)) return null;
    seenE.add(j); c.ep[i] = j; c.eo[i] = o;
  }
  return c;
}

const moveName = (m: number): string => FACES[(m / 3) | 0] + ['', '2', "'"][m % 3];

// ---------------------------------------------------------------- combinatorics

const Cnk = (n: number, k: number): number => {
  if (n < k || k < 0) return 0;
  if (k > n / 2) k = n - k;
  let s = 1;
  for (let i = n, j = 1; i !== n - k; i--, j++) { s *= i; s /= j; }
  return s;
};
const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

// Lehmer code of a permutation of 0..n-1 (values are a permutation).
function permToIndex(p: number[]): number {
  let idx = 0;
  for (let i = 0; i < p.length; i++) {
    let smaller = 0;
    for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) smaller++;
    idx += smaller * FACT[p.length - 1 - i];
  }
  return idx;
}
function indexToPerm(idx: number, n: number): number[] {
  const pool = Array.from({ length: n }, (_, i) => i);
  const out = new Array<number>(n);
  for (let i = 0; i < n; i++) { const f = FACT[n - 1 - i]; const k = (idx / f) | 0; idx -= k * f; out[i] = pool.splice(k, 1)[0]; }
  return out;
}

// Combination index (colex order) of 4 chosen positions out of 12.
function combToIndex(pos: number[]): number {
  return Cnk(pos[0], 1) + Cnk(pos[1], 2) + Cnk(pos[2], 3) + Cnk(pos[3], 4);
}
function indexToComb(idx: number): number[] {
  const pos = new Array<number>(4);
  for (let k = 3; k >= 0; k--) {
    let p = k;
    while (Cnk(p + 1, k + 1) <= idx) p++;
    pos[k] = p; idx -= Cnk(p, k + 1);
  }
  return pos;
}

// ---------------------------------------------------------------- coordinates

const N_TWIST = 2187, N_FLIP = 2048, N_SLICE = 495, N_SLICE_FULL = 11880;
const N_CORN = 40320, N_UDEDGE = 40320, N_SPERM = 24;

// Corner orientation index (base 3 of co[0..6]).
function getTwist(c: Cube): number { let v = 0; for (let i = 0; i <= 6; i++) v = 3 * v + c.co[i]; return v; }
function setTwist(c: Cube, t: number): void {
  let parity = 0;
  for (let i = 6; i >= 0; i--) { const o = t % 3; t = (t / 3) | 0; c.co[i] = o; parity += o; }
  c.co[7] = (3 - (parity % 3)) % 3;
}
// Edge orientation index (base 2 of eo[0..10]).
function getFlip(c: Cube): number { let v = 0; for (let i = 0; i <= 10; i++) v = 2 * v + c.eo[i]; return v; }
function setFlip(c: Cube, t: number): void {
  let parity = 0;
  for (let i = 10; i >= 0; i--) { const o = t % 2; t = (t / 2) | 0; c.eo[i] = o; parity += o; }
  c.eo[11] = (2 - (parity % 2)) % 2;
}
// E-slice edges are ep values 8..11. Slice combination: which 4 of the 12
// slots hold them. The combination index is reversed (494 - colex) so the
// solved state — E-slice edges in slots 8..11 — is coordinate 0, as every
// other coordinate's solved state is; the pruning tables are built from 0.
const N_SLICE_MAX = 494;
function getSliceComb(c: Cube): number {
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  return N_SLICE_MAX - combToIndex(pos);
}
function getSlicePerm(c: Cube): number {
  // Only meaningful inside the phase-1 subgroup, where the E-slice edges sit
  // in the E-slice slots 8..11.
  return permToIndex([c.ep[8] - 8, c.ep[9] - 8, c.ep[10] - 8, c.ep[11] - 8]);
}
function getSliceFull(c: Cube): number { return getSliceComb(c) * N_SPERM + getSlicePermInSlots(c); }
function getSlicePermInSlots(c: Cube): number {
  // Permutation of the four E-slice edges as they sit in their slots, in slot
  // order — valid on any cube, since it only looks at where those edges are.
  const pos: number[] = [];
  for (let i = 0; i < 12; i++) if (c.ep[i] >= 8) pos.push(i);
  return permToIndex(pos.map((p) => c.ep[p] - 8));
}
function setSliceFull(c: Cube, idx: number): void {
  const comb = (idx / N_SPERM) | 0; const perm = idx % N_SPERM;
  const pos = indexToComb(N_SLICE_MAX - comb);
  const order = indexToPerm(perm, 4);
  const ud = [0, 1, 2, 3, 4, 5, 6, 7];
  let u = 0;
  for (let i = 0; i < 12; i++) {
    const k = pos.indexOf(i);
    c.ep[i] = k >= 0 ? 8 + order[k] : ud[u++];
    c.eo[i] = 0;
  }
}
// Corner permutation (Lehmer code of cp).
function getCornPerm(c: Cube): number { return permToIndex(c.cp); }
function setCornPerm(c: Cube, idx: number): void { c.cp = indexToPerm(idx, 8); c.co = [0, 0, 0, 0, 0, 0, 0, 0]; }
// Permutation of the eight U/D edges in the U/D slots 0..7. Only meaningful
// inside the phase-1 subgroup, where those edges sit in those slots.
function getUDEdgePerm(c: Cube): number { return permToIndex(c.ep.slice(0, 8)); }
function setUDEdgePerm(c: Cube, idx: number): void {
  const p = indexToPerm(idx, 8);
  for (let i = 0; i < 8; i++) c.ep[i] = p[i];
  for (let i = 8; i < 12; i++) { c.ep[i] = i; c.eo[i] = 0; }
  for (let i = 0; i < 8; i++) c.eo[i] = 0;
}
// Permutation of the four E-slice edges in the E-slice slots (subgroup only).
function setSlicePermOnly(c: Cube, idx: number): void {
  const p = indexToPerm(idx, 4);
  for (let i = 0; i < 4; i++) { c.ep[8 + i] = 8 + p[i]; c.eo[8 + i] = 0; }
}

// ---------------------------------------------------------------- tables

// Phase 2's moves: U, U2, U', R2, F2, D, D2, D', L2, B2.
const MOVES2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];
const IN_MOVES2 = new Uint8Array(18);
for (const m of MOVES2) IN_MOVES2[m] = 1;

// Moves allowed after a move of face f: no face twice running, and opposite
// faces only in the order U D, R L, F B (U D and D U name the same state).
function allowedNext(lastFace: number, moves: number[]): number[] {
  const out: number[] = [];
  for (let k = 0; k < moves.length; k++) {
    const face = (moves[k] / 3) | 0;
    if (lastFace === 6 || (face !== lastFace && face !== lastFace - 3)) out.push(k);
  }
  return out;
}
const ALL18 = Array.from({ length: 18 }, (_, i) => i);
const NEXT1: number[][] = Array.from({ length: 7 }, (_, last) => allowedNext(last, ALL18));
const NEXT2: number[][] = Array.from({ length: 7 }, (_, last) => allowedNext(last, MOVES2));

let twistMove: Int32Array, flipMove: Int32Array, sliceFullMove: Int32Array;
let cornMove: Int32Array, udEdgeMove: Int32Array, slicePermMove: Int32Array;
let sliceTwist: Uint8Array, sliceFlip: Uint8Array, cornSlice: Uint8Array, edgeSlice: Uint8Array;

// Build a move table: for each coordinate value, set a cube to it, then turn
// each face one quarter at a time (a face turn four times is the identity, so
// the cube is reset after the three powers), reading the new coordinate back
// after each quarter turn: the state after p+1 quarter turns is move f*3+p.
function buildMoveTable(size: number, moves: number[], setFn: (c: Cube, i: number) => void, getFn: (c: Cube) => number): Int32Array {
  const table = new Int32Array(size * moves.length);
  const cube = solvedCube();
  for (let i = 0; i < size; i++) {
    setFn(cube, i);
    for (let f = 0; f < 6; f++) {
      for (let p = 0; p < 3; p++) {
        const m = f * 3 + p;
        const k = moves.indexOf(m);
        cornerMultiply(cube, BASIC[f]); edgeMultiply(cube, BASIC[f]);
        if (k >= 0) table[i * moves.length + k] = getFn(cube);
      }
      cornerMultiply(cube, BASIC[f]); edgeMultiply(cube, BASIC[f]); // fourth quarter turn resets the face
    }
  }
  return table;
}

// Breadth-first pruning table over a coordinate product. `next(i, k)` gives
// the product index after move k; unreachable entries stay 255.
function buildPruningTable(size: number, moveCount: number, next: (i: number, k: number) => number): Uint8Array {
  const table = new Uint8Array(size).fill(255);
  const queue = new Int32Array(size);
  let head = 0, tail = 0;
  table[0] = 0; queue[tail++] = 0;
  while (head < tail) {
    const i = queue[head++];
    const d = table[i];
    for (let k = 0; k < moveCount; k++) {
      const j = next(i, k);
      if (table[j] === 255) { table[j] = d + 1; queue[tail++] = j; }
    }
  }
  return table;
}

function initTables(): void {
  twistMove = buildMoveTable(N_TWIST, ALL18, (c, i) => { setTwist(c, i); }, getTwist);
  flipMove = buildMoveTable(N_FLIP, ALL18, (c, i) => { setFlip(c, i); }, getFlip);
  sliceFullMove = buildMoveTable(N_SLICE_FULL, ALL18, (c, i) => { setSliceFull(c, i); }, getSliceFull);
  cornMove = buildMoveTable(N_CORN, MOVES2, (c, i) => { setCornPerm(c, i); }, getCornPerm);
  udEdgeMove = buildMoveTable(N_UDEDGE, MOVES2, (c, i) => { setUDEdgePerm(c, i); }, getUDEdgePerm);
  slicePermMove = buildMoveTable(N_SPERM, MOVES2, (c, i) => {
    setCornPerm(c, 0); setUDEdgePerm(c, 0); setSlicePermOnly(c, i);
  }, getSlicePerm);

  sliceTwist = buildPruningTable(N_TWIST * N_SLICE, 18, (i, m) => {
    const slice = i % N_SLICE; const twist = (i / N_SLICE) | 0;
    return twistMove[twist * 18 + m] * N_SLICE + ((sliceFullMove[slice * N_SPERM * 18 + m] / N_SPERM) | 0);
  });
  sliceFlip = buildPruningTable(N_FLIP * N_SLICE, 18, (i, m) => {
    const slice = i % N_SLICE; const flip = (i / N_SLICE) | 0;
    return flipMove[flip * 18 + m] * N_SLICE + ((sliceFullMove[slice * N_SPERM * 18 + m] / N_SPERM) | 0);
  });
  cornSlice = buildPruningTable(N_CORN * N_SPERM, 10, (i, k) => {
    const slice = i % N_SPERM; const corn = (i / N_SPERM) | 0;
    return cornMove[corn * 10 + k] * N_SPERM + slicePermMove[slice * 10 + k];
  });
  edgeSlice = buildPruningTable(N_UDEDGE * N_SPERM, 10, (i, k) => {
    const slice = i % N_SPERM; const edge = (i / N_SPERM) | 0;
    return udEdgeMove[edge * 10 + k] * N_SPERM + slicePermMove[slice * 10 + k];
  });
}

// ---------------------------------------------------------------- search

const MAX_LENGTH = 22;

function solveCube(cube0: Cube, budget: number): { moves: number[] | null; nodes: number } {
  const flip0 = getFlip(cube0);
  const twist0 = getTwist(cube0);
  const sliceFull0 = getSliceFull(cube0);
  const path = new Int8Array(64);
  let best: number[] | null = null;
  let bestLen = MAX_LENGTH + 1;
  let spent = 0;
  let stop = false;

  const dist1 = (flip: number, twist: number, slice: number): number =>
    Math.max(sliceFlip[flip * N_SLICE + slice], sliceTwist[twist * N_SLICE + slice]);
  const dist2 = (corn: number, edge: number, slice: number): number =>
    Math.max(cornSlice[corn * N_SPERM + slice], edgeSlice[edge * N_SPERM + slice]);

  function phase2(depth: number, togo: number, corn: number, edge: number, slice: number, lastFace: number): boolean {
    if (++spent > budget) { stop = true; return false; }
    if (togo === 0) return dist2(corn, edge, slice) === 0;
    if (dist2(corn, edge, slice) > togo) return false;
    for (const k of NEXT2[lastFace]) {
      const m = MOVES2[k];
      path[depth] = m;
      if (phase2(depth + 1, togo - 1, cornMove[corn * 10 + k], udEdgeMove[edge * 10 + k], slicePermMove[slice * 10 + k], (m / 3) | 0)) return true;
      if (stop) return false;
    }
    return false;
  }

  function startPhase2(d1: number): void {
    const c = cloneCube(cube0);
    for (let i = 0; i < d1; i++) turn(c, path[i]);
    const corn = getCornPerm(c);
    const edge = getUDEdgePerm(c);
    const slice = getSlicePerm(c);
    const lastFace = d1 === 0 ? 6 : (path[d1 - 1] / 3) | 0;
    const d2min = dist2(corn, edge, slice);
    for (let d2 = d2min; d1 + d2 < bestLen; d2++) {
      if (phase2(d1, d2, corn, edge, slice, lastFace)) {
        best = Array.from(path.subarray(0, d1 + d2));
        bestLen = d1 + d2;
        return;
      }
      if (stop) return;
    }
  }

  function phase1(depth: number, togo: number, flip: number, twist: number, sliceFull: number, lastFace: number): void {
    if (++spent > budget) { stop = true; return; }
    if (togo === 0) {
      if (dist1(flip, twist, (sliceFull / N_SPERM) | 0) === 0 && (depth === 0 || !IN_MOVES2[path[depth - 1]])) startPhase2(depth);
      return;
    }
    if (dist1(flip, twist, (sliceFull / N_SPERM) | 0) > togo) return;
    for (const m of NEXT1[lastFace]) {
      path[depth] = m;
      phase1(depth + 1, togo - 1, flipMove[flip * 18 + m], twistMove[twist * 18 + m], sliceFullMove[sliceFull * 18 + m], (m / 3) | 0);
      if (stop) return;
    }
  }

  for (let d1 = 0; d1 < bestLen && !stop; d1++) phase1(0, d1, flip0, twist0, sliceFull0, 6);
  return { moves: best, nodes: spent };
}

// ---------------------------------------------------------------- main

const TOTAL_NODES = 250000000;

function main(): void {
  initTables();
  if (process.env.RUBIK_DEBUG) {
    const unfilled = (t: Uint8Array): number => { let n = 0; for (let i = 0; i < t.length; i++) if (t[i] === 255) n++; return n; };
    console.error(`tables: sliceTwist unfilled ${unfilled(sliceTwist)}/${sliceTwist.length}, sliceFlip ${unfilled(sliceFlip)}/${sliceFlip.length}, cornSlice ${unfilled(cornSlice)}/${cornSlice.length}, edgeSlice ${unfilled(edgeSlice)}/${edgeSlice.length}`);
  }
  const I = process.env.MAKEFUN_INPUT_DIR ?? '/input';
  const O = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  const ids = readdirSync(I).sort();
  let remaining = TOTAL_NODES;
  for (let idx = 0; idx < ids.length; idx++) {
    const id = ids[idx];
    const cube = fromFacelets(readFileSync(join(I, id, 'cube.txt'), 'utf8').trim());
    if (cube === null) throw new Error(`${id}/cube.txt names no cube`);
    const budget = Math.floor(remaining / (ids.length - idx));
    const { moves, nodes } = solveCube(cube, budget);
    remaining -= nodes;
    if (process.env.RUBIK_DEBUG) console.error(`${id}: len=${moves === null ? 'null' : moves.length} nodes=${nodes} remaining=${remaining}`);
    let finalMoves = moves;
    if (finalMoves === null) {
      // Safety net: a first-solution search with a fresh small budget. This
      // should never trigger for 16-18 move scrambles, but a missing answer
      // scores 0 where even a long answer scores, so never leave it empty.
      const retry = solveCube(cube, 500000);
      finalMoves = retry.moves;
      remaining -= retry.nodes;
    }
    mkdirSync(join(O, id), { recursive: true });
    writeFileSync(join(O, id, 'solution.txt'), (finalMoves ?? []).map(moveName).join(' ') + '\n');
  }
}

main();
