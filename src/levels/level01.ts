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
    'Projectile motion: horizontal and vertical kinematics are independent. The ' +
    'cart only earns its launch speed by falling, so the gap $D$ it can clear and ' +
    'the lip height $H$ are locked together by one relationship.',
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
      'height $H$ above the floor, then flies as a projectile to a pad a horizontal ' +
      'distance $D$ from the lip. You decide where the track ends, so $H$ and $D$ are ' +
      'yours to choose. Express answers in terms of $y_0$, $H$, $D$, and $g$.',
    givens: [
      { sym: 'H', label: 'lip height — you set this', unit: 'm', value: 13, range: [4, 16], editable: false, variable: true },
      { sym: 'D', label: 'gap, lip to pad — you set this', unit: 'm', value: 26, range: [12, 30], editable: false, variable: true },
      { sym: 'y0', label: 'release height', unit: 'm', value: 26, range: [22, 30], editable: false },
      { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10], editable: false },
    ],
    freeVar: 'H',
    parts: [
      { id: 'a', kind: 'symbolic', points: 3,
        prompt: 'Find the time of flight $t$ from the launch lip down to the pad.',
        canonical: (e) => Math.sqrt(2 * e.H! / e.g!), sampleHint: 'in terms of H, g',
        solution: 'Vertical, released horizontally at the lip: $H=\\tfrac12 g t^2 \\Rightarrow t=\\sqrt{2H/g}$.' },
      { id: 'b', kind: 'symbolic', points: 3,
        prompt: 'What launch speed $v_0$ would the cart NEED to cover the horizontal gap $D$ in that time?',
        canonical: (e) => e.D! * Math.sqrt(e.g! / (2 * e.H!)), sampleHint: 'in terms of D, H, g',
        solution: 'Horizontal at constant speed: $D = v_0 t \\Rightarrow v_0 = D/t = D\\sqrt{g/(2H)}$.' },
      { id: 'c', kind: 'symbolic', points: 3,
        prompt: 'The cart earns its speed by falling. Released from rest at $y_0$ and reaching the lip at $H$, what launch speed $v_0$ does it actually HAVE?',
        canonical: (e) => Math.sqrt(2 * e.g! * (e.y0! - e.H!)), sampleHint: 'in terms of g, y0, H',
        solution: 'Energy over the drop $y_0-H$: $\\tfrac12 v_0^2 = g(y_0-H) \\Rightarrow v_0=\\sqrt{2g(y_0-H)}$.' },
      { id: 'd', kind: 'symbolic', points: 5,
        prompt: 'For a successful landing, what relationship must the gap $D$ satisfy? Give $D$ in terms of $H$ and $y_0$.',
        canonical: (e) => 2 * Math.sqrt(e.H! * (e.y0! - e.H!)), sampleHint: 'D in terms of H, y0',
        solution: 'Set $D\\sqrt{g/(2H)}=\\sqrt{2g(y_0-H)}$, square, and the $g$ cancels: $D^2 = 4H(y_0-H) \\Rightarrow D = 2\\sqrt{H(y_0-H)}$.' },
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
    'pad (your part-d relationship). Build a Slope down to that height, then a ' +
    'Straight to set the distance — the launch ramp is fixed at the end. Tip: ' +
    '$D$ is largest at $H = y_0/2 = 13$ m. Add an airtime hill on the way down ' +
    'for some airtime.',
};
