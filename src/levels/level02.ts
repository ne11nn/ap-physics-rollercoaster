import type { Level } from './types';

// L2 — Newton's laws + circular motion (AP Physics C Unit 2). A frictionless
// vertical loop of radius R sits at ground level. The cart is released from rest
// at the top of a LAUNCH TOWER whose height h the student sets by dragging it
// (the FRQ's free variable). A locked descent carries the cart from the tower to
// the loop at base level, so h is exactly the release height above the loop
// bottom. The FRQ walks the AP arc: justify the top-of-loop minimum-contact
// condition (N>=0 => v_top,min^2 = gR), convert it via energy conservation into
// a minimum release height (h_min = 2.5R), derive the rider's felt g at the loop
// bottom (1 + 2h/R), and CALCULATE h_min for this R. Then set the tower to it.
//
// Worked chain: top, N=0: mg = m v_top^2/R => v_top^2 = gR (b). Energy to top:
// 1/2 v_top^2 = g(h-2R) => v_top = sqrt(2g(h-2R)) (c). Equate: h_min = 2.5R (d).
// Energy to bottom: v_entry = sqrt(2gh) (e). Bottom N - mg = m v_entry^2/R with
// v_entry^2 = 2gh => felt g N/mg = 1 + 2h/R (f). For R=6: h_min = 15 m,
// v_entry(h=16) ~ 17.7, felt-g at bottom ~ 6.3.
//
// Tower model: the tower defaults to 13 m (BELOW h_min=15), so the loop does NOT
// complete until the student derives h_min and raises the tower. The locked
// descent slope's drop tracks the tower height (app cascade on the `h` given) so
// the loop stays at base level. The confirm reads the loop-entry speed against
// v_entry = sqrt(2gh) for the tower's actual height.
export const level02: Level = {
  id: 2,
  title: 'The Vertical Loop',
  concept:
    'At the top of a vertical loop, gravity alone can supply the centripetal ' +
    'force only if the cart is fast enough: $N\\ge0$ forces $v_{top}^2\\ge gR$. ' +
    'Energy conservation turns that speed floor into a release-height floor, ' +
    '$h_{min}=2.5R$ — set the launch tower to it.',
  g: 9.8, mass: 1, mu: 0, drag: 0,
  // Start Y = the tower's default height (13 m, below h_min=15 so the loop fails
  // until the student raises it). The app seeds the builder start height + the
  // locked descent's drop from the `h` given's default on load.
  start: { pos: [0, 13, 0], heading: [1, 0, 0], v0: 0 },
  // Goal is the green catch pad on the run-out PAST the loop, so finishing means
  // the cart actually arrives there, not merely survives the loop.
  goal: { pos: [50, 0, 0], radius: 6, description: 'Complete the loop and roll out to the green goal pad beyond it.' },
  towerHeight: { descentParam: true },
  frq: {
    scenario:
      'A cart of mass $m$ is released from rest at the top of a launch tower a ' +
      'height $h$ above the bottom of a frictionless vertical loop of radius $R$. ' +
      'Point B is the side of the loop (height $R$); point C is the top (height ' +
      '$2R$). You set the tower height $h$. Express algebraic answers in terms of ' +
      '$m$, $h$, $R$, and $g$.',
    givens: [
      // Default 13 m: above 2R=12 (so the cart reaches the loop top with real
      // speed and part (c) stays finite) but below h_min=15, so the loop fails
      // until the student derives h_min and raises the tower. Range floor 12 m
      // keeps h >= 2R for the whole R what-if range [4,6] (2R <= 12).
      { sym: 'h', label: 'tower height (release height)', unit: 'm', value: 13, range: [12, 22], editable: true, variable: true },
      { sym: 'R', label: 'loop radius', unit: 'm', value: 6, range: [4, 6], editable: true },
      { sym: 'm', label: 'cart mass', unit: 'kg', value: 1, range: [0.5, 2], editable: false },
      { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10], editable: false },
    ],
    freeVar: 'h',
    parts: [
      { id: 'a', kind: 'choice', points: 2,
        prompt: 'While the cart passes point B (the side of the loop, height $R$) on the way up, its acceleration vector points:',
        choices: ['straight up', 'straight down', 'horizontally toward the center', 'down and toward the center'],
        correct: 3,
        solution: 'The net force is gravity (down, $mg$) plus the normal force (horizontal toward center at B). Their sum has a downward component and a centripetal component, so $\\vec a$ points down and toward the center.' },
      { id: 'b', kind: 'symbolic', points: 4,
        prompt: 'At point C (top of the loop), the track can only push ($N\\ge0$). Derive the minimum speed $v_{top}$ at C for the cart to keep contact.',
        canonical: (e) => Math.sqrt(e.g! * e.R!), sampleHint: 'in terms of g, R',
        solution: 'Radially inward at C: $N + mg = m\\,v_{top}^2/R$. Contact requires $N\\ge0$, so $m\\,v_{top}^2/R \\ge mg$, giving $v_{top}^2 \\ge gR$. The minimum (with $N=0$) is $v_{top}=\\sqrt{gR}$.' },
      { id: 'c', kind: 'symbolic', points: 3,
        prompt: 'Derive $v_{top}$ from release at height $h$ to point C (height $2R$) in terms of $h$, $R$, $g$.',
        canonical: (e) => Math.sqrt(2 * e.g! * (e.h! - 2 * e.R!)), sampleHint: 'in terms of g, h, R',
        solution: 'No friction: $mgh = mg(2R) + \\tfrac12 m\\,v_{top}^2$. Solve: $v_{top}^2 = 2g(h-2R)$, so $v_{top}=\\sqrt{2g(h-2R)}$.' },
      { id: 'd', kind: 'symbolic', points: 4,
        prompt: 'Derive the minimum release height $h_{min}$ in terms of $R$.',
        canonical: (e) => 2.5 * e.R!, sampleHint: 'in terms of R',
        solution: 'Set $2g(h_{min}-2R) = gR$. The $g$ cancels: $h_{min}-2R = R/2$, so $h_{min} = \\tfrac52 R = 2.5R$.' },
      { id: 'e', kind: 'symbolic', points: 3,
        prompt: 'Derive the entry speed $v_{entry}$ as the cart enters the loop at the bottom, in terms of $h$ and $g$.',
        canonical: (e) => Math.sqrt(2 * e.g! * e.h!), sampleHint: 'in terms of g, h',
        solution: 'From rest at height $h$ to the loop bottom: $mgh = \\tfrac12 m\\,v_{entry}^2$, so $v_{entry}=\\sqrt{2gh}$.' },
      { id: 'f', kind: 'symbolic', points: 4,
        prompt: 'Derive the g-force the rider feels at the loop bottom, $N/(mg)$, in terms of $h$ and $R$.',
        canonical: (e) => 1 + 2 * e.h! / e.R!, sampleHint: 'in terms of h, R',
        solution: 'At the bottom (center up): $N - mg = m\\,v_{entry}^2/R$, so $N = mg + m\\,v_{entry}^2/R$. With $v_{entry}^2 = 2gh$: $N = mg(1 + 2h/R)$, so the felt g-force is $N/(mg) = 1 + 2h/R$.' },
      { id: 'g', kind: 'numeric', points: 2, unit: 'm', tolerance: 0.3,
        prompt: 'Calculate the minimum release height $h_{min}$ for this level\'s loop radius $R$ — the value to set the tower to.',
        canonical: (e) => 2.5 * e.R!,
        solution: 'For $R=6$ m: $h_{min}=2.5R = 15$ m. Raise the tower to at least 15 m.' },
    ],
    // Confirm energy conservation: the loop-entry speed measured at the 'entry'
    // gate must match sqrt(2 g h) (part e) for the tower's actual height.
    confirm: { partId: 'e', measure: 'speed-at-gate', gateId: 'entry',
      canonical: (e) => Math.sqrt(2 * e.g! * e.h!), tolerance: 0.8 },
  },
  givenDrives: { R: { pieceKind: 'precise-loop', param: 'radius' } },
  fixedPre: [
    // Locked descent from the tower to the loop. Its drop tracks the tower height
    // (app cascade on `h`) so the loop bottom stays at base level. Fully locked —
    // the tower slider is the only control.
    { kind: 'slope', params: { drop: 13, run: 34 } },
  ],
  fixedPost: [
    { kind: 'speed-gate', characterization: { kind: 'speed-gate', gateId: 'entry', targetV: 17.15, tolerance: 0.8 } },
    { kind: 'precise-loop', params: { radius: 6 }, characterization: { kind: 'precise-loop', rho: 6 } },
    { kind: 'straight', params: { length: 14 } },
  ],
  requirements: [
    { kind: 'frq-solved' },
    { kind: 'complete-loop' },
    // The loop-entry speed pins h to the FRQ-derived h_min window. v=√(2g·h_min)
    // = √(2·9.8·15) = 17.15 m/s at h=15. Tolerance ±0.5 m/s admits h ∈ ~[14.13,
    // 15.91] — the cart must enter at the predicted speed, so going higher (or
    // lower than h_min, which would also fail complete-loop) doesn't trivially
    // win. This is what turns the level from a half-plane into a window.
    { kind: 'speed-at-gate', gateId: 'entry', target: 17.15, tolerance: 0.5 },
    { kind: 'reach-goal' },
  ],
  // Palette restored so the player can actually extend the track: a Straight to
  // lay run-out, a Curve (yaw arc) to redirect after the loop, and a Hill (pitch
  // arc) for an airtime feature. The fixed pieces still drive the loop physics —
  // these just make building POSSIBLE around them.
  palette: ['straight', 'curve', 'hill'],
  hint:
    'Part (d) gives $h_{min}=2.5R$ and part (g) the number: 15 m for $R=6$. Drag ' +
    'the launch tower to at least that — the loop won\'t complete below it. Going ' +
    'much higher makes the loop-bottom g-force ($1+2h/R$) climb fast, so aim just ' +
    'above $h_{min}$.',
};
