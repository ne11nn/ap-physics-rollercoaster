// Per-level "Build tab" specs. After a student solves every FRQ part, the
// Free-Response panel flips to a Build tab that turns the derivation into the
// concrete numbers to build against: the INDEPENDENT variable they set by
// building, the DEPENDENT variable their build produces, and the value the
// derived EQUATION predicts. A match pill compares what they built to the
// target so they can tune the track until it lands.
//
// Each row's `value` is a pure function of the build context: `env` (the FRQ
// given values, with variable givens at their current setting) and `m` (live
// geometry the app measures from the compiled track). Keeping the display spec
// here — one file, not six level files — keeps the physics-to-UI mapping in one
// readable place and the level definitions untouched.

// Live geometry the app measures from the current build, fed to every row fn.
export interface BuildMeasure {
  releaseHeight: number; // height of the release point above the goal level (m)
  lipH: number | null; // launch-lip height above the pad (launch levels) (m)
  lipD: number | null; // horizontal gap, lip to pad (launch levels) (m)
  springX: number | null; // current spring-launcher compression, if any (m)
  trackLength: number; // total compiled track length (m)
}

export interface BuildCtx {
  env: Record<string, number>; // FRQ given values (variable givens at current setting)
  m: BuildMeasure;
}

export type TripRole = 'ind' | 'dep' | 'eq'; // independent / dependent / equation

export interface BuildRow {
  id: string;
  role: TripRole;
  label: string; // e.g. "H — independent"
  sub: string; // e.g. "lip height you built"
  unit: string;
  value: (c: BuildCtx) => number;
}

export interface BuildMatch {
  builtId: string; // row whose value is "what you built"
  targetId: string; // row whose value is the equation target
  mode: 'equal' | 'atLeast'; // equal: built should match; atLeast: built >= target
  tol: number; // tolerance for a "good" verdict
  unit: string;
}

export interface BuildTarget {
  equationTex: string; // KaTeX of the relationship driving the build
  lede: string; // one-line instruction shown above the rows
  rows: BuildRow[];
  match: BuildMatch;
}

export const BUILD_TARGETS: Record<number, BuildTarget> = {
  // L1 — projectile gap. Player sets H (lip height) and D (gap); equation locks
  // them together. The textbook three-row case.
  1: {
    equationTex: 'D = 2\\sqrt{H\\,(y_0 - H)}',
    lede: 'All parts solved. Build until your gap D matches what the equation needs for the lip height H you chose.',
    rows: [
      { id: 'H', role: 'ind', label: 'H — independent', sub: 'lip height you built', unit: 'm', value: (c) => c.m.lipH ?? 0 },
      { id: 'D', role: 'dep', label: 'D — dependent', sub: 'gap you built', unit: 'm', value: (c) => c.m.lipD ?? 0 },
      { id: 'Deq', role: 'eq', label: 'D — from equation', sub: 'target at your H', unit: 'm',
        value: (c) => { const H = c.m.lipH ?? 0; return 2 * Math.sqrt(Math.max(0, H * (c.env['y0']! - H))); } },
    ],
    match: { builtId: 'D', targetId: 'Deq', mode: 'equal', tol: 1.5, unit: 'm' },
  },

  // L2 — vertical loop. Release height must clear h_min = 2.5R to keep contact
  // at the top (and stay under the g-cap, so don't over-drop).
  2: {
    equationTex: 'h_{\\min} = 2.5\\,R',
    lede: 'All parts solved. Raise the launch tower so its height h clears h_min — h_min is the bare theoretical floor (N=0 at the top), so set it a hair above for firm contact.',
    rows: [
      { id: 'h', role: 'ind', label: 'h — tower height', sub: 'release height you set', unit: 'm', value: (c) => c.m.releaseHeight },
      { id: 'hmin', role: 'eq', label: 'h_min — from equation', sub: 'minimum for a clean loop (2.5R)', unit: 'm', value: (c) => 2.5 * c.env['R']! },
    ],
    match: { builtId: 'h', targetId: 'hmin', mode: 'atLeast', tol: 0.4, unit: 'm' },
  },

  // L3 — friction flat. Release height must clear h_min so the cart still has
  // the goal speed after the patch eats friction work.
  3: {
    equationTex: 'h = \\mu L + \\dfrac{v_g^{2}}{2g}',
    lede: 'All parts solved. Set the tower to h so the cart arrives at exactly v_g — too low and friction starves it, too high and it overshoots.',
    rows: [
      { id: 'h', role: 'ind', label: 'h — tower height', sub: 'release height you set', unit: 'm', value: (c) => c.m.releaseHeight },
      { id: 'heq', role: 'eq', label: 'h — from equation', sub: 'for arrival at v_g', unit: 'm',
        value: (c) => c.env['mu']! * c.env['L']! + (c.env['vg']! * c.env['vg']!) / (2 * c.env['g']!) },
    ],
    match: { builtId: 'h', targetId: 'heq', mode: 'equal', tol: 0.6, unit: 'm' },
  },

  // L4 — spring launcher. Compression must clear x_min to crest the apex. Shows
  // the launch speed the compression produces as the dependent.
  4: {
    equationTex: 'x_{\\min} = \\sqrt{\\dfrac{2 g h\\,m}{k}}',
    lede: 'All parts solved. Set the spring compression above x_min so the launch just crests the apex — more gives margin.',
    rows: [
      { id: 'x', role: 'ind', label: 'x — compression', sub: 'spring compression you set', unit: 'm', value: (c) => c.m.springX ?? 0 },
      { id: 'v0', role: 'dep', label: 'v_0 — launch speed', sub: 'from your compression', unit: 'm/s', value: (c) => (c.m.springX ?? 0) * Math.sqrt(c.env['k']! / c.env['m']!) },
      { id: 'xmin', role: 'eq', label: 'x_min — from equation', sub: 'minimum to crest the hill', unit: 'm', value: (c) => Math.sqrt(2 * c.env['g']! * c.env['h']! * c.env['m']! / c.env['k']!) },
    ],
    match: { builtId: 'x', targetId: 'xmin', mode: 'atLeast', tol: 0.02, unit: 'm' },
  },

  // L5 — terminal velocity. Build a descent long enough to settle to v_term;
  // the equation gives the speed the ride flattens to and the length to reach it.
  5: {
    equationTex: 'v_{term} = \\sqrt{\\dfrac{m g s}{b}}',
    lede: 'All parts solved. Set the steepness, then watch the live Speed flatten to v_term on the ride — the descent is long enough to settle.',
    rows: [
      { id: 'vterm', role: 'eq', label: 'v_term — terminal speed', sub: 'what the ride settles to', unit: 'm/s', value: (c) => Math.sqrt(c.env['m']! * c.env['g']! * c.env['s']! / c.env['b']!) },
      { id: 'len', role: 'ind', label: 'descent built', sub: 'total track length', unit: 'm', value: (c) => c.m.trackLength },
      { id: 'len99', role: 'eq', label: 'length for 99% v_term', sub: 'from part (e)', unit: 'm', value: (c) => (c.env['m']! / (2 * c.env['b']!)) * Math.log(1 / (1 - 0.99 * 0.99)) },
    ],
    match: { builtId: 'len', targetId: 'len99', mode: 'atLeast', tol: 1.5, unit: 'm' },
  },

  // L6 — grand circuit. Build the spring compression to the part (e) value:
  // x_min plus a 20% margin. Shows the projectile reach the launch produces.
  6: {
    equationTex: 'x = 1.2\\sqrt{\\dfrac{5 m g R}{k}}',
    lede: 'All parts solved. Set the spring compression to the part (e) value — enough to survive the loop with margin and still clear the final gap to the pad.',
    rows: [
      { id: 'x', role: 'ind', label: 'x — compression', sub: 'spring compression you set', unit: 'm', value: (c) => c.m.springX ?? 0 },
      { id: 'D', role: 'dep', label: 'D — gap from the lip', sub: 'reach = v_out·√(2H/g)', unit: 'm', value: (c) => c.env['v_out']! * Math.sqrt(2 * c.env['H']! / c.env['g']!) },
      { id: 'xt', role: 'eq', label: 'x — from equation', sub: 'x_min + 20% margin', unit: 'm', value: (c) => 1.2 * Math.sqrt(5 * c.env['m']! * c.env['g']! * c.env['R']! / c.env['k']!) },
    ],
    match: { builtId: 'x', targetId: 'xt', mode: 'equal', tol: 0.04, unit: 'm' },
  },
};
