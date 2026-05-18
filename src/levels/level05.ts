import type { Level } from './types';

// L5 — The Loop & the Minimum Height. AP Physics C, Unit 3 (Circular motion)
// + Unit 2 (Energy). At the very top of a vertical loop the minimum speed is
// set by gravity alone supplying the centripetal force: mg = mv_top²/ρ, so
// v_top² ≥ gρ. Conserving energy from a frictionless release height h above
// the loop bottom through a rise of 2ρ gives the famous result h_min = 2.5ρ
// — and it is INDEPENDENT of g (stronger gravity demands a faster top speed
// but also delivers more falling energy; they cancel). The symbolic gate
// (verbatim from v1 level05) makes the student state h_min(ρ).
//
// Solvability: start y = 25, mu = 0. A loop piece at default radius ρ = 6
// needs h_min = 2.5·6 = 15 m of release height above the loop's bottom. The
// loop bottom sits near ground after an initial descent, so a 25 m release
// gives a comfortable margin over 15 m — the cart completes the loop and
// coasts to the y = 3 goal beyond it. Slope into the loop keeps entry kink-
// free; reasonable defaults keep g under control.

export const level05: Level = {
  id: 5,
  title: 'The Loop & the Minimum Height',
  concept:
    'The loop condition v_top² ≥ gρ combined with energy conservation fixes ' +
    'a minimum release height h_min = 2.5ρ measured above the loop bottom. ' +
    'The surprise: h_min is independent of g — stronger gravity demands a ' +
    'faster top speed but also delivers more falling energy, and they cancel.',
  g: 9.8,
  mass: 1,
  mu: 0,
  drag: 0,
  start: { pos: [0, 25, 0], heading: [1, 0, 0], v0: 0 },
  goal: {
    pos: [150, 3, 0],
    radius: 5,
    description: 'Complete the loop and coast to the goal beyond it.',
  },
  requirements: [{ kind: 'complete-loop' }, { kind: 'reach-goal' }],
  palette: ['straight', 'slope', 'loop', 'hill', 'dip', 'curve'],
  gate: {
    kind: 'symbolic',
    prompt:
      'A frictionless car is released from rest at height h above the bottom ' +
      'of a vertical loop of radius ρ. Derive the MINIMUM release height ' +
      'h_min (measured above the loop bottom) needed to just maintain contact ' +
      'at the top. Express h_min in terms of g and ρ.',
    // h_min = 2.5*rho. It is g-INDEPENDENT — that is the teaching point — but
    // g is still exposed so the numeric-equivalence sampler varies it and
    // confirms the student's answer truly does not depend on g. Accepted
    // equivalents: "5*rho/2", "rho*2.5", "(5/2)*rho", "5/2*rho", etc.
    vars: { g: [1, 30], rho: [3, 12] },
    canonical: (vars: Record<string, number>) => 2.5 * (vars.rho ?? 0),
    sampleHint: "h_min in terms of ρ (use 'rho'); it does not depend on g.",
  },
  hint:
    'Solve it: slope down (grade ≈ −40°, length ≈ 38 m) to drop to near ' +
    'ground, append a loop piece (default ρ = 6, needs only 15 m of release ' +
    'above its bottom — the 25 m platform clears it easily), then slope/' +
    'straight to the goal ~150 m out. At the loop top gravity alone must ' +
    'supply the centripetal force: g = v_top²/ρ ⇒ v_top² = gρ; conserve ' +
    'energy through the 2ρ rise to get h_min = 2.5ρ. Misconception to kill: ' +
    'the answer does NOT depend on g — the g terms cancel.',
};
