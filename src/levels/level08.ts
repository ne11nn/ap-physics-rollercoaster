import type { Level } from './types';

// L8 — Design the Banking Angle. AP Physics C, Unit 3 (Circular motion, full
// force decomposition). The capstone: on a frictionless banked turn of radius
// R taken at speed v, the IDEAL bank angle is the one where the normal force
// alone supplies the exact centripetal force. Free body:
//   vertical:   N cosθ = mg
//   horizontal: N sinθ = mv²/R   (the centripetal force)
//   divide:     tan θ = v²/(gR)
// The symbolic gate (verbatim from v1 level08) makes the student derive
// tan θ in terms of v, g, R. The numeric checker has no atan, so the gate
// asks for the atan-free quantity tan θ.
//
// Solvability: start y = 26, goal at [110, 4, −55] — a 3-D target needing a
// banked turn toward −z. mu = 0 so energy is conserved; the 22 m drop
// (26 → 4) far exceeds the flat-run need. A slope down to gain speed, a
// banked piece to sweep heading and z, then straights to the goal.

export const level08: Level = {
  id: 8,
  title: 'Design the Banking Angle',
  concept:
    'Decompose the track normal force on a frictionless banked turn. The ' +
    'vertical component balances gravity (N cosθ = mg); the horizontal ' +
    'component is the centripetal force (N sinθ = mv²/R). Dividing gives the ' +
    'ideal bank: tanθ = v²/(gR).',
  g: 9.8,
  mass: 1,
  mu: 0,
  drag: 0,
  start: { pos: [0, 26, 0], heading: [1, 0, 0], v0: 0 },
  goal: {
    pos: [110, 4, -55],
    radius: 6,
    description:
      'Derive the ideal banking angle, then ride the banked turn to the goal.',
  },
  requirements: [{ kind: 'reach-goal' }],
  palette: ['straight', 'slope', 'banked', 'curve', 'hill', 'dip'],
  gate: {
    kind: 'symbolic',
    prompt:
      'A car takes a frictionless banked turn of radius R at speed v under ' +
      'gravity g. For the track normal force alone to supply the centripetal ' +
      'force (no sideways friction needed), what is tan θ of the ideal ' +
      'banking angle? Enter tan(θ) in terms of v, g, and R.',
    vars: { v: [5, 30], g: [1, 30], R: [5, 40] },
    // tan θ = v² / (g R). Atan-free so numericEquiv (sqrt/sin/cos/abs/^ only)
    // can validate the student's parsed expression against this canonical.
    canonical: (vars: Record<string, number>) =>
      (vars.v! * vars.v!) / (vars.g! * vars.R!),
    sampleHint: 'enter tan(θ) in terms of v, g, R  (e.g. v^2/(g*R))',
  },
  hint:
    'Solve it: slope down (grade ≈ −35°, length ≈ 40 m) to build speed, add ' +
    'a banked piece (default radius 18 m, ≈ −90° turn toward −z, bank ' +
    '≈ 25°), then straights to the goal at z ≈ −55. For the gate: draw the ' +
    'free body — normal force N perpendicular to the tilted bed and weight ' +
    'mg. Vertical: N cosθ = mg. Horizontal: N sinθ = mv²/R. Divide; mass ' +
    'and N cancel, leaving tan θ = v²/(gR). Misconception to kill: the ideal ' +
    'angle depends on speed and radius, not on mass.',
};
