import type { Level } from './types';

// L1 — Projectile motion (AP Physics C Unit 1). The cart runs down the track,
// leaves a HORIZONTAL launch lip a height H above the floor, and flies as a
// projectile across a gap D to the pad. What the student CONTROLS by where they
// end the track is exactly H (lip height) and D (lip-to-pad distance) — so the
// FRQ derives the RELATIONSHIP H and D must satisfy for a successful landing,
// rather than a single plug-in number. Once they have D = 2·sqrt(H(y0 - H)),
// they pick any lip height and place the lip the matching distance from the pad.
//
// Key physics: the launch speed is NOT free — the cart earns it by falling from
// the release height y0 (top of track, fixed) to the lip at H. So:
//   (a) fall time             t  = sqrt(2H/g)
//   (b) speed NEEDED for range D  v0 = D/t = D*sqrt(g/(2H))
//   (c) speed AVAILABLE from drop v0 = sqrt(2g(y0 - H))
//   (d) needed = available  =>   D = 2*sqrt(H(y0 - H))     (g cancels)
// The release is fixed at y0 = 26 m above the pad (start.pos.y). One clean
// solution is H = 13, D = 26 (lip at x=36, y=13), which the SOLUTIONS reference
// build hits; D = 2*sqrt(H(y0-H)) is maximised at H = y0/2 = 13, giving D = 26.
export const level01: Level = {
  id: 1,
  title: 'The Launch Gap',
  concept:
    'Projectile motion: integrate $a_y = -g$ twice to get $y(t)$, then combine ' +
    'with the constraint that the cart earns $v_0$ by falling to derive $D(H)$. ' +
    'A single $dD/dH = 0$ pins the optimal lip height — classic AP-C optimization.',
  g: 9.8, mass: 1, mu: 0, drag: 0,
  start: { pos: [0, 26, 0], heading: [1, 0, 0], v0: 0 },
  // Catch pad radius (visual). Mirrors the launch-ramp's catchRadius so what the
  // player sees IS what counts. Tightened 2.5 -> 1.0 m so a 2 m short/long miss
  // can no longer cheat a win — the player has to actually solve for H and D.
  goal: { pos: [62, 0, 0], radius: 1.0, description: 'Land the cart on the catch pad across the gap.' },
  frq: {
    scenario:
      'The cart is released from rest at the top of the track, a height $y_0$ above ' +
      'the floor. It runs down (no friction) and leaves a horizontal launch lip a ' +
      'height $H$ above the floor, then flies as a projectile to a pad on the floor ' +
      'a horizontal distance $D$ from the lip. You decide where the track ends, so ' +
      '$H$ and $D$ are yours to choose. Express answers in terms of $y_0$, $H$, $D$, ' +
      'and $g$.',
    givens: [
      { sym: 'H', label: 'lip height — you set this', unit: 'm', value: 13, range: [4, 16], editable: false, variable: true },
      { sym: 'D', label: 'gap, lip to pad — you set this', unit: 'm', value: 26, range: [12, 30], editable: false, variable: true },
      { sym: 'y0', label: 'release height', unit: 'm', value: 26, range: [22, 30], editable: false },
      { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10], editable: false },
    ],
    freeVar: 'H',
    parts: [
      { id: 'a', kind: 'symbolic', points: 3,
        prompt: 'Derive an expression for the time of flight $t$ from the launch lip down to the pad. Express in terms of $H$ and $g$.',
        canonical: (e) => Math.sqrt(2 * e.H! / e.g!), sampleHint: 'in terms of H, g',
        solution: 'Integrating $\\dot v_y = -g$ from rest gives $v_y(t) = -gt$. Integrating again from $y(0) = H$ gives $y(t) = H - \\tfrac12 gt^2$. Set $y = 0$: $t = \\sqrt{2H/g}$.' },
      { id: 'b', kind: 'symbolic', points: 3,
        prompt: 'Derive an expression for the launch speed $v_0$ the cart would NEED to cover the horizontal gap $D$ in the time of flight from (a). Express in terms of $D$, $H$, $g$.',
        canonical: (e) => e.D! * Math.sqrt(e.g! / (2 * e.H!)), sampleHint: 'in terms of D, H, g',
        solution: 'Horizontal motion is constant-velocity: $D = v_0 t$, so $v_0 = D/t = D\\sqrt{g/(2H)}$.' },
      { id: 'c', kind: 'symbolic', points: 3,
        prompt: 'The cart earns its speed by falling from rest at $y_0$ to the lip at $H$. Derive an expression for the launch speed $v_0$ the cart actually HAS. Express in terms of $g$, $y_0$, $H$.',
        canonical: (e) => Math.sqrt(2 * e.g! * (e.y0! - e.H!)), sampleHint: 'in terms of g, y0, H',
        solution: 'Energy conservation over the drop $y_0 - H$: $\\tfrac12 v_0^2 = g(y_0 - H)$, so $v_0 = \\sqrt{2g(y_0 - H)}$.' },
      { id: 'd', kind: 'symbolic', points: 4,
        prompt: 'Derive an expression for the relationship between $D$ and $H$ for a successful landing. Express $D$ in terms of $H$ and $y_0$.',
        canonical: (e) => 2 * Math.sqrt(e.H! * (e.y0! - e.H!)), sampleHint: 'in terms of H, y0',
        solution: 'Set the speed (b) requires equal to the speed (c) provides: $D\\sqrt{g/(2H)} = \\sqrt{2g(y_0 - H)}$. Square, the $g$ cancels: $D^2 = 4H(y_0 - H)$, so $D = 2\\sqrt{H(y_0 - H)}$.' },
      { id: 'e', kind: 'numeric', points: 4, unit: 'm', tolerance: 0.5,
        prompt: 'Determine the lip height $H^\\ast$ that maximizes the reachable gap. Calculate the numerical value for this level\'s $y_0 = 26$ m.',
        canonical: (e) => e.y0! / 2,
        solution: '$\\dfrac{dD}{dH} = \\dfrac{y_0 - 2H}{\\sqrt{H(y_0 - H)}}$. Setting this to zero gives $H^\\ast = y_0/2$. The endpoints $H = 0$ and $H = y_0$ both give $D = 0$, so this interior critical point is a maximum. For $y_0 = 26$ m: $H^\\ast = 13$ m, and the maximum reachable gap is $D^\\ast = 2\\sqrt{(y_0/2)(y_0/2)} = y_0 = 26$ m.' },
    ],
  },
  fixedPost: [
    {
      kind: 'launch-ramp',
      params: { length: 6, grade: 0 },
      // catchRadius: actual landing tolerance for clear-gap. 2.5 m was too loose
      // (a 2 m short landing still won); 1.0 m punishes a missed derivation while
      // leaving enough slack for normal integrator drift on the reference build.
      characterization: { kind: 'launch-ramp', rampDeg: 0, catchPos: [62, 0, 0], catchRadius: 1.0 },
    },
  ],
  requirements: [
    { kind: 'frq-solved' },
    { kind: 'clear-gap', catchZoneId: 'pad' },
  ],
  palette: ['straight', 'slope', 'hill', 'dip', 'curve'],
  hint:
    'Pick a lip height $H$, then make the lip sit $D = 2\\sqrt{H(y_0-H)}$ from the ' +
    'pad (your part-d relationship). Part (e) proves $D$ is largest at $H = y_0/2 ' +
    '= 13$ m. Build a Slope down to that height, then a Straight to set the ' +
    'distance — the launch ramp is fixed at the end.',
};
