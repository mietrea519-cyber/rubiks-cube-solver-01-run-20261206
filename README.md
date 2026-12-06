# Rubik's Cube Solver — 6 December 2026

[![make.fun](https://make.fun/badge/rubiks-cube-solver-01-run-20261206.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261206)
[![rank](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/mietrea519-cyber/rubiks-cube-solver-01-run-20261206/rank.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261206)
[![reward](https://make.fun/badge/rubiks-cube-solver-01-run-20261206/mietrea519-cyber/rubiks-cube-solver-01-run-20261206/reward.svg)](https://make.fun/c/rubiks-cube-solver-01-run-20261206)

A Rubik's Cube solver for the [make.fun Rubik's Cube solver bounty](https://make.fun/c/rubiks-cube-solver-01-run-20261206): one program answers 10 scrambled 3×3×3 cubes in a single run, with a move string per cube that solves it as short as possible in the half-turn metric.

## How it works

`main.ts` (Node 22, no dependencies) implements Herbert Kociemba's two-phase
algorithm from scratch:

- **Cubie model** — corner/edge permutation and orientation, with the six face
  turns from the kit's cube model.
- **Coordinates** — corner twist (2187), edge flip (2048), E-slice combination
  (495) and permutation (24), corner permutation (40320) and U/D edge
  permutation (40320).
- **Tables** — every move table and pruning table is built at startup by
  breadth-first search from the solved state, so the search is guided by exact
  distances in each projected space.
- **Search** — iterative deepening over phase-1 solutions; for each one, a
  phase-2 search inside the subgroup. It keeps the shortest complete solution
  found within a deterministic node budget (never the clock, so two runs write
  the same bytes).

## Practice results

On the kit's practice set (10 cubes, par 14–16): **score 667,388 / 1,000,000**,
all 10 answered, solutions of 18–21 moves, in ~17 s — against the house
two-phase baseline's 585,405 on the same set. A second, freshly drawn set of
10 random 16–18 move scrambles scored 625,663.

## Run it

```sh
mkdir -p out
MAKEFUN_INPUT_DIR=practice/input MAKEFUN_OUTPUT_DIR=out node main.ts
```

Reads `/input/<id>/cube.txt` (or `MAKEFUN_INPUT_DIR`) and writes
`/output/<id>/solution.txt` (or `MAKEFUN_OUTPUT_DIR`). Never deletes the
output directory itself.
