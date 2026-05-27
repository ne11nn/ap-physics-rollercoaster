import type { Level } from './types';

// L6 — CAPSTONE (AP Physics C, combined units). The hardest level: one cart, one
// spring, and a full multi-stage energy budget that must survive every stage.
// A spring launches the cart into a vertical loop, across a friction patch, then
// off a horizontal launch lip into a projectile gap onto a catch pad. The single
// design variable the student controls is the spring compression x; the FRQ
// chains across all four stages to derive the compression to BUILD.
//
// The parts are not independent — each stage's exit feeds the next, so the
// student must carry an energy budget the whole way through:
//   (a) Spring -> launch speed:        v1 = x*sqrt(k/m)        (1/2 k x^2 = 1/2 m v1^2)
//   (b) Loop survival -> x_min:        at the top v_top^2 = gR, and energy
//         1/2 k x^2 = 1/2 m (gR) + m g (2R) = (5/2) m g R  =>  x_min = sqrt(5 m g R / k)
//   (c) Friction patch -> v_out, the GENUINELY multi-system step: the cart enters
//         the patch at v1 (the loop returns it to ground level), and
//         1/2 m v_out^2 = 1/2 m v1^2 - mu m g L. Substituting v1 = x*sqrt(k/m):
//         v_out = sqrt(x^2 k/m - 2 mu g L) — the spring constant, mass, loop-free
//         coast, and friction loss all enter one expression.
//   (d) Projectile -> gap D the cart clears from a lip of height H:
//         t = sqrt(2H/g),  D = v_out * t = v_out * sqrt(2H/g).
//   (e) Compression to BUILD: x_min is only the marginal floor (N=0 at the loop
//         top is borderline contact, and real track has friction), so the
//         buildable answer is x_min plus a ~20% margin: x = 1.2*sqrt(5 m g R / k).
//
// At k=1000, m=1, g=9.8, R=5: x_min = sqrt(5*9.8*5/1000) ≈ 0.495 m, so the build
// value is 1.2*0.495 ≈ 0.594 m ≈ 0.6. At x=0.6: v1 = 0.6*sqrt(1000) ≈ 18.97 m/s —
// clears the loop with contact to spare, survives the friction patch, leaves the
// lip (H ≈ 4 m), and lands on the catch pad across the gap.
//
// Engine notes:
//  - k lives only in the spring CHARACTERIZATION, so the k given is NON-editable
//    (the Explore cascade cannot reach a characterization field). Only the
//    compression x cascades (givenDrives -> spring-launcher.compression).
//  - R, mu, L are real piece params (precise-loop.radius, friction-zone.mu/length)
//    so they cascade via givenDrives.
//  - H (launch-lip height) is a fixed given the student reads off the on-screen
//    lip-height readout; it enters the projectile part (d) only. It is not driven,
//    so it has no givenDrives entry — display + symbolic-sampler use only.
//  - A loop is a single 2π primitive sampled only at piece boundaries, so its
//    apex cannot be gated; the loop physics is enforced by `complete-loop`. The
//    launch confirm uses a speed-gate placed immediately after the spring, a real
//    piece boundary where the engine measures speed honestly.
//  - Ranges keep every radicand the symbolic grader samples positive at the given
//    values; the grader (numericEquiv) skips degenerate draws where student and
//    canonical both go non-finite, so the chained sqrt in (c)/(d) grades cleanly.
export const level06: Level = {
  id: 6,
  title: 'The Grand Circuit',
  concept:
    'The full energy budget end to end: spring launch $v_1=x\\sqrt{k/m}$, loop ' +
    'survival $v_{top}^2=gR$, friction loss $\\mu m g L$, then a projectile gap. ' +
    'Every stage spends part of the spring\'s stored energy, and the cart must ' +
    'arrive with enough left for the next.',
  // Low ambient mu/drag so the spring's energy survives the loop: the loop is a
  // tight circle, and ambient friction/drag scale with its high normal force, so
  // even small values would bleed the marginal energy and the cart would detach
  // mid-loop. The pedagogical losses live in the dedicated friction PATCH (its
  // own μ via the friction-zone), not in the ambient terms.
  g: 9.8, mass: 1, mu: 0.02, drag: 0.005,
  start: { pos: [0, 4, 0], heading: [1, 0, 0], v0: 0 },
  // Catch pad placed where the ramp's projectile actually lands (x≈27): a
  // spring-launched cart that just clears the loop and the friction patch leaves
  // the lip with modest speed, so the gap it can clear is short. The launch lip
  // sits at x≈16, y≈4, so the in-game lip-height readout reads H ≈ 4 m.
  goal: { pos: [27, 0, 0], radius: 4, description: 'Run the whole circuit and land on the catch pad.' },
  frq: {
    scenario:
      'A spring of force constant $k$, compressed a distance $x$, launches a cart ' +
      'of mass $m$ into a vertical loop of radius $R$. The cart returns to track ' +
      'level, crosses a friction patch of length $L$ (coefficient $\\mu$), then ' +
      'leaves a horizontal launch lip a height $H$ above the floor and flies as a ' +
      'projectile to a catch pad across a gap. You set the spring compression $x$; ' +
      'everything downstream follows from it. Express algebraic answers in terms ' +
      'of $k$, $m$, $x$, $g$, $R$, $\\mu$, $L$, and $H$.',
    givens: [
      // Default 0.45 m sits BELOW x_min=√(5mgR/k)≈0.495 m, so the cart detaches in
      // the loop until the student derives the part-(e) build value (1.2·x_min ≈
      // 0.594 ≈ 0.6 m) and raises the compression to it.
      { sym: 'x', label: 'spring compression', unit: 'm', value: 0.45, range: [0.4, 0.8], editable: true, variable: true },
      { sym: 'R', label: 'loop radius', unit: 'm', value: 5, range: [4, 7], editable: true },
      { sym: 'mu', label: 'friction patch coefficient', unit: '', value: 0.25, range: [0.1, 0.3], editable: true },
      { sym: 'L', label: 'friction patch length', unit: 'm', value: 10, range: [8, 12], editable: true },
      { sym: 'H', label: 'launch-lip height', unit: 'm', value: 4, range: [3, 6], editable: false },
      { sym: 'k', label: 'spring constant', unit: 'N/m', value: 1000, range: [800, 1300], editable: false },
      { sym: 'm', label: 'cart mass', unit: 'kg', value: 1, range: [0.8, 1.5], editable: false },
      { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10], editable: false },
      // Non-editable: part (d)'s answer is expressed in terms of the prior
      // result v_out, so the symbolic sampler must include it as a usable token.
      // value is the part-(c) result at the BUILD value x≈0.6 (not the slider
      // default 0.45, which sits below x_min and never solves): v_out =
      // √(0.6²·1000 − 2·0.25·9.8·10) = √311 ≈ 17.6 m/s. The range covers v_out
      // across the slider's solvable x window so the symbolic sampler stays
      // finite on every draw.
      { sym: 'v_out', label: 'speed leaving the friction patch (your part-c result)', unit: 'm/s', value: 17.6, range: [12, 24], editable: false },
    ],
    freeVar: 'x',
    parts: [
      { id: 'a', kind: 'symbolic', points: 3,
        prompt: 'Stage 1 — the spring. Derive the launch speed $v_1$ as the spring releases the cart from compression $x$.',
        canonical: (e) => e.x! * Math.sqrt(e.k! / e.m!), sampleHint: 'in terms of x, k, m',
        solution: 'All spring PE becomes KE: $\\tfrac12 k x^2 = \\tfrac12 m v_1^2 \\Rightarrow v_1 = x\\sqrt{k/m}$.' },
      { id: 'b', kind: 'symbolic', points: 5,
        prompt: 'Stage 2 — the loop. For the cart to keep contact at the top of a loop of radius $R$, gravity alone supplies the centripetal force, so $v_{top}^2=gR$. Using energy from the spring up to the loop top, derive the minimum compression $x_{min}$ that just clears the loop.',
        canonical: (e) => Math.sqrt((5 * e.m! * e.g! * e.R!) / e.k!), sampleHint: 'in terms of m, g, R, k',
        solution: 'Top contact: $mg = m v_{top}^2/R \\Rightarrow v_{top}^2=gR$. Energy to the top (height $2R$): $\\tfrac12 k x^2 = \\tfrac12 m(gR) + mg(2R) = \\tfrac52 mgR \\Rightarrow x_{min}=\\sqrt{5 m g R / k}$.' },
      { id: 'c', kind: 'symbolic', points: 5,
        prompt: 'Stage 3 — the friction patch. The loop returns the cart to track level, so it enters the patch at the launch speed $v_1$. Combine your stage-1 result with the friction loss to derive the speed $v_{out}$ leaving the patch, in terms of $x$, $k$, $m$, $\\mu$, $g$, and $L$.',
        canonical: (e) => Math.sqrt((e.x! * e.x! * e.k!) / e.m! - 2 * e.mu! * e.g! * e.L!), sampleHint: 'in terms of x, k, m, mu, g, L',
        solution: 'Work–energy across the patch: $\\tfrac12 m v_{out}^2 = \\tfrac12 m v_1^2 - \\mu m g L$. Sub $v_1^2 = x^2 k/m$: $v_{out}=\\sqrt{x^2 k/m - 2\\mu g L}$.' },
      { id: 'd', kind: 'symbolic', points: 4,
        prompt: 'Stage 4 — the launch. The cart leaves the horizontal lip at height $H$ with the speed $v_{out}$ you found in (c). Derive the horizontal gap $D$ it clears before landing, in terms of $v_{out}$, $H$, and $g$.',
        canonical: (e) => e.v_out! * Math.sqrt(2 * e.H! / e.g!), sampleHint: 'in terms of v_out, H, g',
        solution: 'Vertical (released horizontally): $H=\\tfrac12 g t^2 \\Rightarrow t=\\sqrt{2H/g}$. Horizontal at constant speed: $D=v_{out}\\,t = v_{out}\\sqrt{2H/g}$.' },
      { id: 'e', kind: 'numeric', points: 3, unit: 'm', tolerance: 0.03,
        prompt: 'A real loop is never run at the exact critical speed — track friction and a safety margin demand more. Calculate the compression to BUILD: $20\\%$ above $x_{min}$ for this level\'s $k$, $m$, $g$, and $R$.',
        canonical: (e) => 1.2 * Math.sqrt((5 * e.m! * e.g! * e.R!) / e.k!),
        solution: 'Take a $20\\%$ margin over the part-(b) floor: $x = 1.2\\,x_{min} = 1.2\\sqrt{5 m g R / k}$. The extra energy keeps firm contact at the loop top, still survives the friction patch, and launches the cart onto the catch pad. At $k=1000,\\,m=1,\\,g=9.8,\\,R=5$: $x \\approx 0.59$ m.' },
    ],
    // Confirm the spring launch: the cart crosses the 'launch' gate just after
    // the launcher at the speed (a) predicts.
    confirm: { partId: 'a', measure: 'speed-at-gate', gateId: 'launch',
      canonical: (e) => e.x! * Math.sqrt(e.k! / e.m!), tolerance: 0.6 },
  },
  givenDrives: {
    x: { pieceKind: 'spring-launcher', param: 'compression' },
    R: { pieceKind: 'precise-loop', param: 'radius' },
    mu: { pieceKind: 'friction-zone', param: 'mu' },
    L: { pieceKind: 'friction-zone', param: 'length' },
  },
  fixedPre: [
    {
      kind: 'spring-launcher',
      params: { compression: 0.6 },
      playerEditable: ['compression'],
      characterization: { kind: 'spring-launcher', k: 1000, xMax: 0.8 },
    },
    { kind: 'speed-gate', characterization: { kind: 'speed-gate', gateId: 'launch', targetV: 18.97, tolerance: 0.6 } },
  ],
  fixedPost: [
    { kind: 'precise-loop', params: { radius: 5 }, characterization: { kind: 'precise-loop', rho: 5 } },
    { kind: 'friction-zone', params: { length: 10, mu: 0.25 }, characterization: { kind: 'friction-zone', mu: 0.25, L: 10 } },
    {
      kind: 'launch-ramp',
      params: { length: 6, grade: 0 },
      characterization: { kind: 'launch-ramp', rampDeg: 0, catchPos: [27, 0, 0], catchRadius: 4 },
    },
  ],
  requirements: [
    { kind: 'frq-solved' },
    { kind: 'complete-loop' },
    { kind: 'clear-gap', catchZoneId: 'pad' },
  ],
  palette: [],
  hint:
    'Part (e) is the number to set — $x_{min}$ from (b) plus a $20\\%$ margin, about ' +
    '$0.59$ m here. Below it the cart loses contact in the loop; the launch gate ' +
    'confirms $v_1=x\\sqrt{k/m}$, and the run carries that energy through the loop, ' +
    'the friction patch, and the projectile gap to the pad.',
};
