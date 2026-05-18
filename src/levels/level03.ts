import type { Level } from './types';

// L3 — Friction Introduced. AP Physics C, Unit 2 (Work–Energy, non-conservative
// forces). With mu > 0 the work–energy theorem reads ½mv_f² = mg·Δh − W_fric,
// where W_fric = ∫μ|N| ds is energy turned irreversibly to heat. On nearly
// flat ground |N| ≈ mg, so the loss grows ≈ μmg per metre — distance now
// costs energy. The predict gate (verbatim from v1 level03) forces the
// student to account for the heat already removed before they run.
//
// Solvability: start y = 30, goal y = 3 (Δh = 27 m → 264.6 J/kg released).
// Goal is 230 m out. Worst-case friction loss along a near-flat run at
// mu = 0.06 ≈ μ·g·s ≈ 0.06·9.8·230 ≈ 135 J/kg, leaving ~130 J/kg of kinetic
// margin at the goal — winnable on a steep-drop-then-long-flat layout, with
// the thermal slice of the energy bar visibly growing the whole way.

export const level03: Level = {
  id: 3,
  title: 'Friction Introduced',
  concept:
    'Friction is non-conservative: ½mv_f² = mg·Δh − W_fric, with ' +
    'W_fric = ∫μ|N| ds removed from mechanical energy as heat. On flat ground ' +
    '|N| ≈ mg, so the loss grows ≈ μmg per metre — distance now costs energy.',
  g: 9.8,
  mass: 1,
  mu: 0.06,
  drag: 0,
  start: { pos: [0, 30, 0], heading: [1, 0, 0], v0: 0 },
  goal: {
    pos: [230, 3, 0],
    radius: 5,
    description: 'Cross the long friction flat and reach the goal.',
  },
  requirements: [{ kind: 'reach-goal' }],
  palette: ['straight', 'slope', 'hill', 'dip', 'curve'],
  gate: {
    kind: 'predict',
    checkpointFraction: 0.55,
    prompt:
      'Before running: predict the car’s kinetic energy (J) when it is ' +
      '55% along the track — out on the long friction flat. Account for the ' +
      'energy friction has already removed, not just the height drop.',
  },
  hint:
    'Solve it: one steep slope (grade ≈ −45°, length ≈ 40 m) to convert the ' +
    '27 m drop into speed fast, then chain straights (length 60) for the ' +
    '~190 m flat run to the goal. Watch the thermal slice grow ≈ μmg per ' +
    'metre — that area is ∫μ|N| ds. Misconception to kill: "friction just ' +
    'slows you a little" — over a long flat it drains a large, ' +
    'unrecoverable chunk of the energy, so the kinetic margin at the goal ' +
    'is thin.',
};
