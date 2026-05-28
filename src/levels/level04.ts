import type { Level } from './types';

// L4 — Springs / Simple Harmonic Motion (AP Physics C Unit 3). A spring of
// constant k, compressed a distance x, launches a cart of mass m horizontally
// onto a frictionless track. The student sets the compression x (the spring knob)
// and must launch hard enough to crest a LOCKED apex hill a height h above the
// launch level on the way to the goal. The FRQ derives the launch speed two
// independent ways (energy AND SHM), the speed needed to crest the apex, and the
// minimum compression — then the student sets x to it. The apex is a fixed piece
// of exactly height h, so the derived x_min is the real threshold the cart must
// beat (the sim stalls the cart on the hill if x is too small).
//
// Worked physics (g, k, m, h fixed; x is the design variable):
//   (a) energy:   1/2 k x^2 = 1/2 m v^2  => v = x*sqrt(k/m)
//   (b) SHM:      m·xi'' = -k·xi  =>  T = 2·pi·sqrt(m/k); launch v = A·omega = x·sqrt(k/m)
//   (c) barrier:  to just crest an apex h above launch level, v_min = sqrt(2 g h)
//   (d) combine:  x*sqrt(k/m) = sqrt(2 g h) => x_min = sqrt(2 g h m / k)
//   (e) numeric:  x_min for this level
// At k=800, m=1, g=9.8, h=3: x_min = sqrt(2*9.8*3/800) ≈ 0.271 m. The spring
// defaults to 0.2 m (below x_min), so the cart stalls on the apex until the
// student derives x_min and raises the compression.
export const level04: Level = {
  id: 4,
  title: 'The Spring Launcher',
  concept:
    'A compressed spring stores $U = \\tfrac12 k x^2$. Released, it launches a ' +
    'mass at $v = x\\sqrt{k/m}$. The same $F = -kx$ written as $\\ddot{x} + ' +
    '(k/m) x = 0$ identifies the motion as simple harmonic with period $T = ' +
    '2\\pi\\sqrt{m/k}$ — the launch speed equals the SHM maximum speed $A\\omega$.',
  g: 9.8, mass: 1, mu: 0, drag: 0,
  start: { pos: [0, 4, 0], heading: [1, 0, 0], v0: 0 },
  // Goal at launch level past the locked apex hill; reaching it means the launch
  // cleared the crest.
  goal: { pos: [46, 4, 0], radius: 5, description: 'Launch hard enough to crest the hill and reach the goal.' },
  frq: {
    scenario:
      'A spring of force constant $k$, compressed a distance $x$, launches a cart ' +
      'of mass $m$ horizontally onto a frictionless track. Between the launcher and ' +
      'the goal the cart must ride over an apex a height $h$ above the launch level. ' +
      'You set the compression $x$. Express algebraic answers in terms of $k$, $m$, ' +
      '$g$, $h$, and $x$.',
    givens: [
      { sym: 'x', label: 'spring compression', unit: 'm', value: 0.2, range: [0.1, 0.8], editable: true, variable: true },
      { sym: 'k', label: 'spring constant', unit: 'N/m', value: 800, range: [400, 1200], editable: false },
      { sym: 'm', label: 'cart mass', unit: 'kg', value: 1, range: [0.5, 2], editable: false },
      { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10], editable: false },
      { sym: 'h', label: 'apex height above launch level', unit: 'm', value: 3, range: [2, 6], editable: false },
    ],
    freeVar: 'x',
    parts: [
      { id: 'a', kind: 'symbolic', points: 3,
        prompt: 'Derive an expression for the launch speed $v$ the cart leaves the spring with. Express in terms of $x$, $k$, $m$.',
        canonical: (e) => e.x! * Math.sqrt(e.k! / e.m!), sampleHint: 'in terms of x, k, m',
        solution: 'All the stored elastic PE becomes kinetic energy: $\\tfrac12 k x^2 = \\tfrac12 m v^2 \\Rightarrow v = x\\sqrt{k/m}$.' },
      { id: 'b', kind: 'symbolic', points: 4,
        prompt: 'Let $\\xi(t)$ denote the cart\'s displacement from the spring\'s natural length while in contact with the spring. Show that $\\xi(t)$ obeys an equation of the form $\\ddot{\\xi} + \\omega^2 \\xi = 0$, and derive an expression for the period $T$ in terms of $m$ and $k$.',
        canonical: (e) => 2 * Math.PI * Math.sqrt(e.m! / e.k!), sampleHint: 'period T, in terms of m, k',
        solution: 'Newton\'s 2nd law on the cart in contact with the spring: $m\\ddot{\\xi} = -k\\xi \\Rightarrow \\ddot{\\xi} + (k/m)\\xi = 0$, the SHM equation with $\\omega^2 = k/m$. The period is $T = 2\\pi/\\omega = 2\\pi\\sqrt{m/k}$. The cart starts at $\\xi(0) = -x$ (compressed by $x$) and separates from the spring at $\\xi = 0$ (natural length — the spring can push, but not pull, a free cart), so the motion is one quarter-cycle of SHM with amplitude $A = x$. At separation, $\\xi = 0$ coincides with the SHM equilibrium where the speed is maximum: $v_{\\max} = A\\omega = x\\sqrt{k/m}$ — identical to (a).' },
      { id: 'c', kind: 'symbolic', points: 4,
        prompt: 'On the frictionless track the cart must just crest an apex a height $h$ above the launch level. Derive an expression for the minimum launch speed $v_{\\min}$ in terms of $g$ and $h$.',
        canonical: (e) => Math.sqrt(2 * e.g! * e.h!), sampleHint: 'in terms of g, h',
        solution: 'Energy from launch to the apex: $\\tfrac12 m v_{\\min}^2 = m g h \\Rightarrow v_{\\min} = \\sqrt{2 g h}$ (it reaches the crest with zero speed).' },
      { id: 'd', kind: 'symbolic', points: 4,
        prompt: 'Derive an expression for the minimum spring compression $x_{\\min}$ such that the cart just crests the apex. Express in terms of $g$, $h$, $m$, $k$.',
        canonical: (e) => Math.sqrt(2 * e.g! * e.h! * e.m! / e.k!), sampleHint: 'in terms of g, h, m, k',
        solution: 'Equate the launch speed (a) with the minimum speed (c): $x_{\\min}\\sqrt{k/m} = \\sqrt{2gh}$, so $x_{\\min} = \\sqrt{2 g h\\,m/k}$.' },
      { id: 'e', kind: 'numeric', points: 3, unit: 'm', tolerance: 0.02,
        prompt: 'Calculate the minimum compression $x_{\\min}$ for this level\'s values — the floor to set the spring above.',
        canonical: (e) => Math.sqrt(2 * e.g! * e.h! * e.m! / e.k!),
        solution: 'Plug in: $x_{\\min} = \\sqrt{2(9.8)(3)(1)/800} \\approx 0.27$ m. Set the compression above this floor.' },
    ],
    // Confirm the launch: the cart crosses the 'launch' gate (just after the
    // launcher) at the speed (a) predicts.
    confirm: { partId: 'a', measure: 'speed-at-gate', gateId: 'launch',
      canonical: (e) => e.x! * Math.sqrt(e.k! / e.m!), tolerance: 0.6 },
  },
  givenDrives: { x: { pieceKind: 'spring-launcher', param: 'compression' } },
  fixedPre: [
    {
      kind: 'spring-launcher',
      params: { compression: 0.2 },
      characterization: { kind: 'spring-launcher', k: 800, xMax: 1 },
    },
    // targetV reflects the speed at x_min ≈ 0.271 m, the value the FRQ guides
    // the student to derive (v0 = x_min·√(k/m) = √(2gh) ≈ 7.67 m/s). The launch
    // gate's confirm uses canonical(env) against the LIVE x, not this stored
    // targetV, so this value is metadata only — but keep it consistent with the
    // run-out gate so the level's intent is unambiguous.
    { kind: 'speed-gate', characterization: { kind: 'speed-gate', gateId: 'launch', targetV: 7.67, tolerance: 0.6 } },
  ],
  fixedPost: [
    // Locked apex of exactly height h above launch level — the real barrier the
    // launch must clear.
    { kind: 'straight', params: { length: 8 } },
    { kind: 'hill', params: { height: 3, width: 28 } },
    // Speed sensor right after the hill: frictionless track at launch level, so
    // v here = v_launch. Placed before the final straight so the gate fires
    // well before goal-proximity breaks the simulation.
    { kind: 'speed-gate', characterization: { kind: 'speed-gate', gateId: 'run-out', targetV: 7.67, tolerance: 0.3 } },
    { kind: 'straight', params: { length: 10 } },
  ],
  requirements: [
    { kind: 'frq-solved' },
    // Win window in v ≈ [7.07, 8.27] ⇒ x ≈ [0.250, 0.292]. The 3 m apex
    // already enforces x ≥ x_min = √(2gh·m/k) ≈ 0.271 as the lower physical
    // floor (cart stalls below it), so the speed gate's job is just to
    // prevent trivial maxed-compression wins. Tolerance 0.3 was too tight —
    // x=0.28 was the only slider position that crested AND stayed under the
    // ceiling; 0.6 matches the launch confirm and gives ~4 winning slider
    // positions at the new 0.005 step.
    { kind: 'speed-at-gate', gateId: 'run-out', target: 7.67, tolerance: 0.6 },
    { kind: 'reach-goal' },
  ],
  palette: ['straight', 'hill'],
  hint:
    'Part (e) gives the floor: $x_{\\min} = \\sqrt{2gh\\,m/k} \\approx 0.27$ m just ' +
    'clears the apex. Set the spring above it — too weak and the cart stalls on the ' +
    'hill and slides back. The launch gate confirms $v = x\\sqrt{k/m}$ matches your ' +
    'part (a).',
};
