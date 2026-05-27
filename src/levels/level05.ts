import type { Level } from './types';

// L5 — Drag / resistive forces (AP Physics C, quadratic air drag with a genuine
// separable-ODE step). A real quadratic drag force F = b*V^2 acts the whole run.
// The free variable is the slope STEEPNESS s = sin θ, which the student sets by
// dragging the steepness knob: the locked descent's drop is derived from s over a
// fixed run, and a steeper slope means a higher terminal speed v_term=√(mgs/b)
// and a taller descent. The cart settles to v_term over the long descent, which
// the final-velocity confirm checks against the student's derivation.
//
// Worked physics. Quadratic drag F = b*V^2, deceleration a = b*V^2/m. Along an
// incline of steepness s: m dv/dt = m g s - b v^2. Terminal: m g s = b v_term^2
// => v_term = √(m g s / b). With dv/dt = v dv/dx, integrating from rest gives
// v^2(x) = v_term^2 (1 - e^{-2bx/m}), characteristic length L = m/(2b); reaching
// 99% of v_term needs x = L·ln(1/(1-0.99^2)) ≈ 3.92 L. At b=0.05, m=1, g=9.8,
// s=0.5: v_term ≈ 9.90 m/s, L = 10 m, x_99 ≈ 39.2 m of slope.
export const level05: Level = {
  id: 5,
  title: 'Terminal Velocity',
  concept:
    'Quadratic drag $F = b V^2$ grows with the square of speed, so down a slope ' +
    'the cart settles to a terminal speed where $m g s = b\\,v_{term}^2$. ' +
    'Integrating $m\\,v\\,dv/dx = m g s - b v^2$ shows it only closes on that speed ' +
    'over a long descent — set the steepness and watch the speed flatten.',
  g: 9.8, mass: 1, mu: 0, drag: 0.05,
  // Start Y = the descent drop for the default steepness (s=0.5 over run 40 →
  // drop ≈ 23 m). The app seeds it from the `s` given on load.
  start: { pos: [0, 23, 0], heading: [1, 0, 0], v0: 0 },
  // Goal at the foot of the descent (the locked slope always ends at base level,
  // x ≈ run), where the cart has settled to terminal speed.
  goal: { pos: [40, 0, 0], radius: 8, description: 'Ride the descent and reach the goal at terminal speed.' },
  steepnessKnob: { run: 40 },
  frq: {
    scenario:
      'A cart of mass $m$ descends from rest down a long, constant slope of ' +
      'steepness $\\sin\\theta = s$ against a quadratic drag force $F = b V^2$ that ' +
      'opposes its motion. You set the steepness $s$. Take $x$ as distance along ' +
      'the slope from release. Express algebraic answers in terms of $b$, $V$, $m$, ' +
      '$g$, $s$, $x$, and $v_{target}$ as needed.',
    givens: [
      { sym: 's', label: 'slope steepness sin θ', unit: '', value: 0.5, range: [0.15, 0.5], editable: true, variable: true },
      { sym: 'b', label: 'drag coefficient', unit: 'N·s²/m²', value: 0.05, range: [0.03, 0.1], editable: true },
      // Non-editable: part (f) carries v_target in the answer, so the symbolic
      // sampler needs a non-degenerate range — otherwise numerical substitutions
      // like 49·b/(mg) would also grade as equivalent at v_target=7. value =
      // the required arrival speed used in the numeric check.
      { sym: 'v_target', label: 'required terminal speed', unit: 'm/s', value: 7.0, range: [5, 9], editable: false },
      { sym: 'm', label: 'cart mass', unit: 'kg', value: 1, range: [0.5, 2], editable: false },
      { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10], editable: false },
      // Non-editable: parts (a)/(b) carry V in the answer, so the symbolic sampler
      // must include V. value = a representative instantaneous speed.
      { sym: 'V', label: 'instantaneous speed', unit: 'm/s', value: 10, range: [4, 16], editable: false },
    ],
    freeVar: 's',
    parts: [
      { id: 'a', kind: 'symbolic', points: 3,
        prompt: 'At an instant when the cart moves at speed $V$, derive the magnitude of the deceleration $a_{drag}$ that drag alone produces.',
        canonical: (e) => (e.b! * e.V! * e.V!) / e.m!, sampleHint: 'in terms of b, V, m',
        solution: 'Newton along the track, drag only: $a_{drag} = F/m = b V^2 / m$.' },
      { id: 'b', kind: 'symbolic', points: 4,
        prompt: 'Derive the terminal speed $v_{term}$ at which the cart stops accelerating, in terms of $m$, $g$, $s$, and $b$.',
        canonical: (e) => Math.sqrt((e.m! * e.g! * e.s!) / e.b!), sampleHint: 'in terms of m, g, s, b',
        solution: 'Set $dv/dt = 0$: $m g s = b v_{term}^2 \\Rightarrow v_{term} = \\sqrt{m g s / b}$.' },
      { id: 'c', kind: 'symbolic', points: 5,
        prompt: 'Show that $v^2 = v_{term}^2\\left(1 - e^{-x/L}\\right)$ along the descent and derive the characteristic length $L$ in terms of $m$ and $b$.',
        canonical: (e) => e.m! / (2 * e.b!), sampleHint: 'in terms of m, b',
        solution: 'With $a = v\\,dv/dx$: $m v\\,dv/dx = b(v_{term}^2 - v^2)$. Let $u=v^2$: $\\tfrac{m}{2}\\,du/dx = b(v_{term}^2 - u)$. Integrating from rest: $\\ln\\frac{v_{term}^2}{v_{term}^2 - u} = \\frac{2b}{m}x$, i.e. $v^2 = v_{term}^2(1 - e^{-2bx/m})$. Matching $e^{-x/L}=e^{-2bx/m}$ gives $L = m/(2b)$.' },
      { id: 'd', kind: 'numeric', points: 3, unit: 'm/s', tolerance: 0.5,
        prompt: 'Calculate the terminal speed $v_{term}$ for this level\'s values.',
        canonical: (e) => Math.sqrt((e.m! * e.g! * e.s!) / e.b!),
        solution: 'Plug in: $v_{term} = \\sqrt{m g s / b} = \\sqrt{(1)(9.8)(0.5)/0.05} \\approx 9.90$ m/s.' },
      { id: 'e', kind: 'numeric', points: 4, unit: 'm', tolerance: 1.5,
        prompt: 'Calculate the slope length needed to reach $99\\%$ of $v_{term}$. (The descent is built at least this long.)',
        canonical: (e) => (e.m! / (2 * e.b!)) * Math.log(1 / (1 - 0.99 * 0.99)),
        solution: 'Set $0.99^2 = 1 - e^{-2bx/m}$: $e^{-2bx/m} = 0.0199$, so $x = \\frac{m}{2b}\\ln\\frac{1}{0.0199} = L(3.92) \\approx 39.2$ m.' },
      { id: 'f', kind: 'symbolic', points: 3,
        prompt: 'The arrival check at the foot of the descent requires the cart to reach the goal at $v_{target} = 7.0$ m/s. Since the descent is long enough for the cart to settle to its terminal speed, derive the slope steepness $s$ that makes $v_{term} = v_{target}$, in terms of $v_{target}$, $b$, $m$, and $g$.',
        canonical: (e) => (e.v_target! * e.v_target! * e.b!) / (e.m! * e.g!), sampleHint: 'in terms of v_target, b, m, g',
        solution: 'Set $v_{term} = v_{target}$ and rearrange (b): $v_{target}^2 = mgs/b \\Rightarrow s = b\\,v_{target}^2/(mg) = 0.05\\cdot49/(1\\cdot9.8) = 0.25$.' },
    ],
    // Confirm terminal velocity: the cart settles toward v_term over the long
    // descent. Back-compute actual s from the measured release height (h) so the
    // expected value matches the student's chosen steepness, not the default.
    // Tolerance 0.6: the descent eases to horizontal at the foot, so the cart
    // settles slightly below ideal constant-slope v_term.
    confirm: { partId: 'b', measure: 'final-velocity',
      canonical: (e) => {
        const d = e.h!;              // release height = descent drop
        const run = 40;              // fixed run length (steepnessKnob.run)
        const s = d / Math.sqrt(run * run + d * d); // s = sin θ from drop + run
        return Math.sqrt((e.m! * e.g! * s) / e.b!);
      }, tolerance: 0.6 },
  },
  fixedPost: [
    // Locked descent; drop derived from the steepness s over the fixed run (40 m,
    // long enough that the cart reaches ~99% of v_term by the foot).
    { kind: 'slope', params: { drop: 23, run: 40 } },
  ],
  requirements: [
    { kind: 'frq-solved' },
    // The cart must arrive at v_target = 7.0 m/s (± 0.6 to account for track
    // curvature at the foot), binding the student to set the s from part (f).
    { kind: 'final-velocity', target: 7.0, tolerance: 0.6 },
    { kind: 'reach-goal' },
  ],
  palette: ['straight', 'curve'],
  hint:
    'From (d), $v_{term} = \\sqrt{mgs/b} \\approx 9.9$ m/s at the default steepness — ' +
    'the speed the confirm checks. Watch the live Speed readout flatten as drag and ' +
    'gravity balance. Steeper $s$ raises $v_{term}$; the descent is already long ' +
    'enough (part e ≈ 39 m) for the cart to settle.',
};
