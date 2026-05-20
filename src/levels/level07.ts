import type { Level } from './types';

// L7 — Banked Turn. AP Physics C, Unit 3 (Circular motion, force
// decomposition). The goal is offset in z, so the cart must take a turn to
// reach it. On a banked turn the track's normal force tilts inward: its
// horizontal component supplies (part of) the centripetal force while its
// vertical component balances gravity. This level is the hands-on lead-in to
// the symbolic banking derivation in L8 — here the student just has to feel
// that a banked piece lets the cart hold a turn without flying off, keeping
// the g-force under 6.
//
// Solvability: start y = 28, goal at [120, 4, −60] — a genuine 3-D target
// requiring a heading change toward −z. A slope down builds speed, a banked
// piece (default radius 18 m, 80° turn, 25° bank) sweeps the heading and z,
// and straights carry it to the goal. mu = 0, so energy is conserved; the
// 24 m drop (28 → 4) is far more than enough to cover the flat run, and a
// wide banked radius keeps the turn g comfortably under 6.

export const level07: Level = {
  id: 7,
  title: 'Banked Turn',
  concept:
    'On a banked turn the track normal force decomposes into a vertical part ' +
    'that balances gravity and a horizontal part that supplies the ' +
    'centripetal force, letting the cart hold the curve without sideways ' +
    'friction.',
  g: 9.8,
  mass: 1,
  mu: 0,
  drag: 0,
  start: { pos: [0, 28, 0], heading: [1, 0, 0], v0: 3 },
  goal: {
    pos: [120, 4, -60],
    radius: 9,
    description: 'Bank through the turn to reach the offset goal.',
  },
  requirements: [{ kind: 'reach-goal' }, { kind: 'max-g', value: 6 }],
  palette: ['straight', 'slope', 'banked', 'curve', 'hill', 'dip'],
  hint:
    'Build it: a Slope (Drop ≈ 20, Run ≈ 40) to build speed, then a Banked ' +
    'Turn (Turn ≈ +40°, Radius ≈ 24, Bank ≈ 22) — a positive turn swings ' +
    'the track toward the offset goal — then two long Straights (≈ 70 each) ' +
    'out to it. The wide banked radius keeps the turn g well under 6. ' +
    'Misconception to kill: a turn is not held by speed alone — the banked ' +
    'bed redirects the normal force so its horizontal component does the ' +
    'centripetal work.',
};
