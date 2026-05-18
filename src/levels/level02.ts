import type { Level } from './types';

// L2 — Hills. AP Physics C, Unit 2 (Work–Energy). The cart must go OVER an
// interior peak before reaching the goal. To crest the hill it needs enough
// PE in reserve: at the top KE ≥ 0 requires start height > crest height.
// With mu = 0 energy is conserved, so the only constraint is geometric — the
// release platform must sit above the hill's apex.
//
// Solvability: start y = 32. A 'hill' piece (default crest height 9 m, width
// 28 m) placed after an initial slope down has its apex well below the 32 m
// release, so the cart clears it with KE to spare, then descends to the
// y = 4 goal 130 m out. Gentle slope keeps g-force ≈ 1 g (< 6 cap).

export const level02: Level = {
  id: 2,
  title: 'Hills',
  concept:
    'To pass over a hill the cart must arrive with enough kinetic energy to ' +
    'reach the crest: by energy conservation (mu = 0) it crests only if its ' +
    'release height exceeds the crest height, with the surplus becoming KE.',
  g: 9.8,
  mass: 1,
  mu: 0,
  drag: 0,
  start: { pos: [0, 32, 0], heading: [1, 0, 0], v0: 0 },
  goal: { pos: [130, 4, 0], radius: 5, description: 'Reach the goal past the hill.' },
  requirements: [
    { kind: 'reach-goal' },
    { kind: 'has-peak' },
    { kind: 'max-g', value: 6 },
  ],
  palette: ['straight', 'slope', 'hill', 'dip', 'curve'],
  hint:
    'Solve it: slope down (grade ≈ −35°, length ≈ 40 m) to build speed, then ' +
    'add a hill piece (default crest 9 m — far below the 32 m release so the ' +
    'cart clears it), then slope/straight down to the goal ~130 m out. The ' +
    'hill satisfies has-peak. Misconception to kill: a hill does not need a ' +
    '"running start" of speed for its own sake — what matters is that the ' +
    'release height is above the crest so PE can pay for the climb.',
};
