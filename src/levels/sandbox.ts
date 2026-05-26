import type { Level } from './types';

// Sandbox (id 9) — Free build. Every piece, full physics, only one
// requirement (reach-goal) so nothing constrains the design. Generous
// start/goal so almost any sane track wins. There is no gravity slider in v2
// yet, so g is fixed at 9.8; the concept text invites the student to mentally
// vary parameters and watch the energy budget and g-force respond rather than
// promising a control that does not exist.

export const sandbox: Level = {
  id: 9,
  title: 'Sandbox',
  concept:
    'Free build with every piece and full physics. Recreate any earlier ' +
    'idea, push it past its limits, and watch the stacked energy bar (KE / ' +
    'PE / thermal) and the g-force readout respond to your design choices.',
  g: 9.8,
  mass: 1,
  mu: 0,
  drag: 0,
  start: { pos: [0, 30, 0], heading: [1, 0, 0], v0: 3 },
  goal: {
    pos: [150, 3, 0],
    radius: 6,
    description: 'Anywhere you like — just reach the pad.',
  },
  requirements: [{ kind: 'reach-goal' }],
  palette: [
    'straight',
    'slope',
    'hill',
    'dip',
    'curve',
    'loop',
    'banked',
    'brake',
    'booster',
    'var-booster',
    'var-brake',
    'friction-zone',
    'precise-loop',
    'speed-gate',
  ],
  hint:
    'No required elements — free build. A simple win: Slope (Drop ≈ 16, ' +
    'Run ≈ 46), Straight (≈ 58), Slope (Drop ≈ 9, Run ≈ 40), short Straight. ' +
    'The 30 m release is a big energy budget, so almost any descending path ' +
    'reaches the pad. Try a Loop (needs ≈ 2.5ρ of height above its bottom), ' +
    'a Banked Turn, or a Booster and watch the energy bar and g-force ' +
    'respond. Misconception to explore: brakes and friction remove energy ' +
    'permanently; boosters add it — neither is free.',
};
