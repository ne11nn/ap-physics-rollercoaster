import type { Level } from './types';

// L3 — Work–energy theorem with non-conservative kinetic friction (AP Physics C
// Unit 2). The cart is released from a LAUNCH TOWER of height h (the free
// variable), runs down a locked frictionless descent, crosses a flat patch of
// length L with kinetic-friction coefficient mu, and must arrive at the goal
// just past the patch at a required speed v_g. The FRQ derives the friction
// work, the exit speed, and the exact tower height that produces v_g — and a
// speed sensor at the goal enforces it, so getting the friction accounting wrong
// (or just over-dropping) misses the target. THIS is what makes friction bite:
// the drop you need is set entirely by how much energy the patch removes.
//
// Worked physics (release height h, frictionless descent, flat patch then goal):
//   (a) On flat ground N⊥motion, so W_N = 0 (only friction does work).
//   (b) W_fric = f L = mu m g L (energy removed on the patch).
//   (c) Work–energy, release to patch exit:  1/2 m v_f^2 = mgh - mu m g L
//         => v_f = sqrt(2g(h - mu L)).
//   (d) Set v_f = v_g and solve for the tower height: h = mu L + v_g^2/(2g).
//   (e) Calculate it. At mu=0.25, L=12, g=9.8, v_g=10: h = 3 + 5.10 = 8.10 m.
// The tower defaults to 5 m (below 8.10), so the cart arrives UNDER v_g until the
// student derives h and raises the tower. The 'after' speed gate confirms v_f and
// also enforces the v_g objective.
export const level03: Level = {
  id: 3,
  title: 'The Friction Flat',
  concept:
    'Friction is non-conservative — apply the work–energy theorem with the ' +
    'friction term. The drop the cart needs to hit the goal speed is set by ' +
    'how much energy the patch removes.',
  g: 9.8, mass: 1, mu: 0.0, drag: 0,
  // Start Y = the tower's default height (5 m, below h=8.1 so the cart arrives
  // under v_g until the student derives + raises it).
  start: { pos: [0, 5, 0], heading: [1, 0, 0], v0: 0 },
  // Green goal pad just past the patch + the speed sensor; arriving here at v_g
  // is the objective.
  goal: { pos: [56, 0, 0], radius: 5, description: 'Cross the friction patch and reach the green goal at the required speed.' },
  towerHeight: { descentParam: true },
  frq: {
    scenario:
      'A cart of mass $m$ is released from rest at the top of a launch tower a ' +
      'height $h$ above a flat friction patch of length $L$ and coefficient $\\mu$. ' +
      'A frictionless descent leads into the patch; the goal sits immediately past ' +
      'the patch on frictionless track, so the speed at the goal equals the speed ' +
      'at the patch exit $v_f$. The goal demands an arrival speed $v_g$. You set ' +
      'the tower height $h$. Express algebraic answers in terms of $m$, $g$, $h$, ' +
      '$L$, $\\mu$, and $v_g$.',
    givens: [
      { sym: 'h', label: 'tower height (release height)', unit: 'm', value: 5, range: [3, 16], editable: true, variable: true },
      { sym: 'mu', label: 'patch friction coefficient', unit: '', value: 0.25, range: [0.15, 0.35], editable: true },
      { sym: 'L', label: 'patch length', unit: 'm', value: 12, range: [8, 16], editable: true },
      { sym: 'vg', label: 'required speed at the goal', unit: 'm/s', value: 10, range: [6, 14], editable: false },
      { sym: 'm', label: 'cart mass', unit: 'kg', value: 1, range: [0.5, 2], editable: false },
      { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10], editable: false },
    ],
    freeVar: 'h',
    parts: [
      { id: 'a', kind: 'choice', points: 2,
        prompt: 'While the cart crosses the flat patch, the work done on it by the normal force $N$ is:',
        choices: [
          'positive, because $N$ supports the cart',
          'negative, because $N$ opposes the motion',
          'zero, because $N$ is perpendicular to the displacement',
          'equal in magnitude to the friction work',
        ],
        correct: 2,
        solution: 'On flat ground $\\vec N$ points straight up while the displacement is horizontal, so $\\vec N \\cdot \\vec d = 0$. Only friction does work.' },
      { id: 'b', kind: 'symbolic', points: 4,
        prompt: 'Derive an expression for the magnitude of the work done by friction on the cart as it crosses the patch. Express in terms of $\\mu$, $m$, $g$, $L$.',
        canonical: (e) => e.mu! * e.m! * e.g! * e.L!, sampleHint: 'in terms of mu, m, g, L',
        solution: 'On the flat patch $|N| = mg$, so the kinetic friction is $f = \\mu m g$ — constant along the patch. The work integral is $W_{fric} = \\int_0^L f\\,dx = \\mu m g \\cdot L$. Friction acts opposite the motion, so the work on the cart is $-\\mu m g L$; the magnitude is $\\mu m g L$.' },
      { id: 'c', kind: 'symbolic', points: 4,
        prompt: 'Derive an expression for the cart\'s speed $v_f$ as it exits the patch. Express in terms of $h$, $\\mu$, $L$, $g$.',
        canonical: (e) => Math.sqrt(2 * e.g! * (e.h! - e.mu! * e.L!)), sampleHint: 'in terms of g, h, mu, L',
        solution: 'Work-energy theorem from release to patch exit: $\\tfrac12 m v_f^2 = mgh - \\mu m g L \\Rightarrow v_f = \\sqrt{2g(h - \\mu L)}$. The mass cancels.' },
      { id: 'd', kind: 'symbolic', points: 4,
        prompt: 'Derive an expression for the tower height $h$ required for the cart to arrive at exactly $v_g$. Express in terms of $\\mu$, $L$, $v_g$, $g$.',
        canonical: (e) => e.mu! * e.L! + (e.vg! * e.vg!) / (2 * e.g!), sampleHint: 'in terms of mu, L, vg, g',
        solution: 'Set $\\sqrt{2g(h - \\mu L)} = v_g$, square: $2g(h - \\mu L) = v_g^2$, so $h = \\mu L + \\dfrac{v_g^2}{2g}$.' },
      { id: 'e', kind: 'numeric', points: 3, unit: 'm', tolerance: 0.2,
        prompt: 'Calculate the numerical value of the tower height $h$ for this level\'s values.',
        canonical: (e) => e.mu! * e.L! + (e.vg! * e.vg!) / (2 * e.g!),
        solution: '$h = \\mu L + v_g^2/(2g) = 0.25(12) + 10^2/(2 \\cdot 9.8) = 3 + 5.10 \\approx 8.10$ m.' },
    ],
    // Confirm the exit speed at the gate just past the patch matches v_f for the
    // tower's actual height.
    confirm: { partId: 'c', measure: 'speed-at-gate', gateId: 'after',
      canonical: (e) => Math.sqrt(2 * e.g! * (e.h! - e.mu! * e.L!)), tolerance: 0.3 },
  },
  givenDrives: { mu: { pieceKind: 'friction-zone', param: 'mu' }, L: { pieceKind: 'friction-zone', param: 'length' } },
  fixedPre: [
    // Locked frictionless descent; its drop tracks the tower height.
    { kind: 'slope', params: { drop: 5, run: 30 } },
  ],
  fixedPost: [
    { kind: 'friction-zone', params: { length: 12, mu: 0.25 }, characterization: { kind: 'friction-zone', mu: 0.25, L: 12 } },
    { kind: 'speed-gate', characterization: { kind: 'speed-gate', gateId: 'after', targetV: 10, tolerance: 0.3 } },
    { kind: 'straight', params: { length: 12 } },
  ],
  requirements: [
    { kind: 'frq-solved' },
    { kind: 'speed-at-gate', gateId: 'after', target: 10, tolerance: 0.3 },
    { kind: 'reach-goal' },
  ],
  palette: ['straight', 'curve', 'hill'],
  hint:
    'Part (e) gives the tower height: $h = \\mu L + v_g^2/(2g) \\approx 8.1$ m. Too ' +
    'low and friction bleeds the cart below $v_g$; too high and it overshoots. The ' +
    'amber thermal slice on the energy bar is the friction loss $\\mu m g L$ — the ' +
    'integral you evaluated in (b).',
};
