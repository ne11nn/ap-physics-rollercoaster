import type { Level } from './types';

// L4 — Friction Over a Curve. AP Physics C, Unit 2 (Work–Energy) + Unit 3
// (Circular motion). In a dip the path curves: the normal force is no longer
// |N| ≈ mg but |N| = mg + mv²κ at the bottom of the valley (the track must
// also supply the centripetal force). Because W_fric = ∫μ|N| ds, friction
// bites HARDER through a curved valley than along flat ground — the same μ
// removes more energy where the cart presses into the track. Capping g at 6
// also limits how tight the dip can be.
//
// Solvability: start y = 30, goal y = 4 (Δh = 26 m → 254.8 J/kg). A dip
// (default depth 8 m, width 28 m) plus a ~140 m run at mu = 0.05 loses
// ≈ μ·g·s ≈ 0.05·9.8·160 ≈ 78 J/kg plus a modest curved-section surcharge —
// well inside the budget, so it wins with margin while the curved loss is
// visible on the energy bar.

export const level04: Level = {
  id: 4,
  title: 'Friction Over a Curve',
  concept:
    'In a curved valley the normal force grows to |N| = mg + mv²κ because the ' +
    'track also supplies the centripetal force. Since W_fric = ∫μ|N| ds, ' +
    'friction drains MORE energy through a dip than along equal flat ground.',
  g: 9.8,
  mass: 1,
  mu: 0.05,
  drag: 0,
  start: { pos: [0, 30, 0], heading: [1, 0, 0], v0: 3 },
  goal: {
    pos: [165, 4, 0],
    radius: 7,
    description: 'Ride through the valley and reach the goal.',
  },
  requirements: [{ kind: 'reach-goal' }, { kind: 'max-g', value: 6 }],
  palette: ['straight', 'slope', 'dip', 'hill', 'curve'],
  hint:
    'Build it: a big Slope (Drop ≈ 22, Run ≈ 46) to build speed, then a wide ' +
    'Dip (Depth ≈ 6, Width ≈ 44) — keep it wide so the bottom-of-valley ' +
    'g-force stays under 6 — then two Straights (≈ 58, ≈ 40) to the goal ' +
    '~165 m out. Misconception to kill: friction loss is NOT just ' +
    'μmg·distance everywhere — through the dip |N| spikes above mg, so the ' +
    'same μ eats a bigger bite of energy exactly where the track curves.',
};
