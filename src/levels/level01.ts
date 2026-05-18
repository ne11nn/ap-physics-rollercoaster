import type { Level } from './types';

// L1 — Energy basics. AP Physics C, Unit 1 (Kinematics) → Unit 2 (Work–Energy).
// The cart is released from rest on a high platform; with mu = 0 the only
// energy it ever has is the gravitational PE of its release height. Build a
// path that trades that height for speed and rolls into the goal pad below.
//
// Solvability: start y = 30, goal y = 3. Released from rest, KE at the goal =
// m·g·(30 − 3) = 264.6 J/kg > 0, so any descending path that bridges the
// 120 m horizontal gap wins. A single steep slope down then a flat straight
// keeps curvature tiny so g-force stays ≈ 1 g (well under the 6 g cap).

export const level01: Level = {
  id: 1,
  title: 'Energy Basics',
  concept:
    'Mechanical energy is conserved with no friction: the gravitational PE ' +
    'of the release height converts entirely into kinetic energy, so a lower ' +
    'goal is always reachable when start height exceeds goal height.',
  g: 9.8,
  mass: 1,
  mu: 0,
  drag: 0,
  start: { pos: [0, 30, 0], heading: [1, 0, 0], v0: 0 },
  goal: { pos: [120, 3, 0], radius: 5, description: 'Roll into the goal pad.' },
  requirements: [{ kind: 'reach-goal' }, { kind: 'max-g', value: 6 }],
  palette: ['straight', 'slope', 'hill', 'dip', 'curve'],
  hint:
    'Solve it: add one steep slope (grade ≈ −40°, length ≈ 45 m) to drop ' +
    'from 30 m down toward ground, then append straights (length 60) until ' +
    'you reach the pad ~120 m out. Keep the slope gentle enough that the ' +
    'pull-out curvature stays small so g-force never nears 6. Misconception ' +
    'to kill: speed does not "run out" on flat ground with no friction — ' +
    'height alone sets the speed, and it is conserved.',
};
