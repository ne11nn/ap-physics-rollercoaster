import type { Vec3 } from '../physics/vec3';
import { add, cross, scale, sub, unit } from '../physics/vec3';
import type { Frame } from './frame';
import { sampleStraight, sampleArc, rotateAbout } from './frame';

// A piece is a parametric track segment. emit() continues from the running
// frame and returns the geometry it adds plus the frame the next piece starts
// from. `force` (N) is set only by brake/booster (signed: + forward booster,
// - braking against +s). start/goal are zero-length markers.
export type PieceKind =
  | 'start'
  | 'straight'
  | 'slope'
  | 'hill'
  | 'dip'
  | 'curve'
  | 'loop'
  | 'banked'
  | 'brake'
  | 'booster'
  | 'var-booster'
  | 'var-brake'
  | 'spring-launcher'
  | 'friction-zone'
  | 'precise-loop'
  | 'launch-ramp'
  | 'speed-gate'
  | 'goal';

export interface PieceParam {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  default: number;
}

export interface EmitResult {
  points: Vec3[];
  ups: Vec3[];
  length: number;
  end: Frame;
  force?: number; // newtons over this piece (brake/booster only)
  isLoop?: boolean;
}

export interface PieceDef {
  kind: PieceKind;
  label: string;
  params: PieceParam[];
  emit: (start: Frame, p: Record<string, number>) => EmitResult;
}

const DEG = Math.PI / 180;
const g = (p: Record<string, number>, k: string, d: number): number =>
  p[k] ?? d;
const marker = (f: Frame): EmitResult => ({
  points: [f.pos],
  ups: [f.up],
  length: 0,
  end: f,
});

// A vertical loop with a gentle lateral helix so the entry rail and the exit
// rail do not overlap visibly. The natural pitch-axis circle (sampleArc with
// 2π pitch) is sheared linearly along the start frame's local right vector
// (R = dir × up): sample i of n gets (i/n)·lateralOffset added in R. Entry is
// at start.pos (shear = 0); exit lands at start.pos + lateralOffset·R. The end
// frame's dir/up remain whatever the pitch arc returns (a full 2π closes the
// rotation back to the entry orientation), only end.pos shifts laterally so the
// next piece tees off cleanly on the offset side. Length is recomputed as
// sqrt((2πR)² + offset²) so loopSpans and total arc length stay self-consistent
// (loopKappaCap = 1/R is still a valid upper bound — the helix has slightly
// LOWER curvature than the pure circle, so the cap is safe).
function helicalLoop(
  start: Frame,
  radius: number,
  lateralOffset: number,
): EmitResult {
  const base = sampleArc(start, radius, 2 * Math.PI, 'pitch');
  const right = unit(cross(start.dir, start.up));
  const n = base.points.length;
  const shearedPoints: Vec3[] = base.points.map((p, i) => {
    const t = n > 1 ? i / (n - 1) : 0;
    return add(p, scale(right, t * lateralOffset));
  });
  const endPos = shearedPoints[shearedPoints.length - 1] ?? base.end.pos;
  const helixLen = Math.sqrt(
    (2 * Math.PI * radius) ** 2 + lateralOffset * lateralOffset,
  );
  return {
    points: shearedPoints,
    ups: base.ups,
    length: helixLen,
    end: { pos: endPos, dir: base.end.dir, up: base.end.up },
    isLoop: true,
  };
}

export const PIECES: Record<PieceKind, PieceDef> = {
  start: { kind: 'start', label: 'Start', params: [], emit: (f) => marker(f) },
  goal: { kind: 'goal', label: 'Goal', params: [], emit: (f) => marker(f) },

  straight: {
    kind: 'straight',
    label: 'Straight',
    params: [
      { key: 'length', label: 'Length (m)', min: 4, max: 60, step: 1, default: 20 },
    ],
    emit: (f, p) => sampleStraight(f, g(p, 'length', 20)),
  },

  slope: {
    kind: 'slope',
    label: 'Slope / Drop',
    params: [
      { key: 'drop', label: 'Drop (m)', min: 2, max: 28, step: 1, default: 12 },
      { key: 'run', label: 'Run (m)', min: 10, max: 60, step: 1, default: 26 },
    ],
    emit: (f, p) => {
      // A drop that ENDS HORIZONTAL, like a real coaster descent: an arc down
      // then a matching arc back to level. "Slope then Straight" therefore
      // reads exactly as a player expects — the straight is flat at the lower
      // height, not plunging underground. Two equal arcs (same structure as
      // the proven Dip piece) keep control-point spacing uniform, so the
      // spline never overshoots into a phantom g-spike.
      //
      // Geometry of two equal arcs radius R each sweeping α (down, then up):
      //   run  ≈ 2R·sinα,  drop ≈ 2R·(1−cosα)  ⇒  tan(α/2) = drop/run.
      const drop = Math.max(0.5, g(p, 'drop', 12));
      const run = Math.max(6, g(p, 'run', 26));
      // Asymmetric: a SHARPER entry arc (the cart is slow here, so the tighter
      // curve costs little g, and it reaches a real downhill angle within the
      // first metre — so a cart released from REST immediately out-pulls track
      // friction instead of sitting stuck on a too-gentle lead-in) and a
      // GENEROUS exit arc (the cart is fast here, so a gentle curve keeps the
      // pull-out g low). Both share the swept angle α, so the piece still ends
      // perfectly level: "Slope then Straight" stays flat, never plunging.
      //   run = (R_in+R_out)·sinα,  drop = (R_in+R_out)·(1−cosα)
      //   ⇒  α = 2·atan2(drop, run),  split the total radius 28 / 72.
      const alpha = Math.min(1.2, 2 * Math.atan2(drop, run));
      if (alpha < 1e-3) return sampleStraight(f, run);
      const rTot = run / Math.max(1e-3, Math.sin(alpha));
      // Tight, SHORT entry (≤ ~11 m) so the track reaches a real downhill
      // angle within the first metre — a cart released from rest then beats
      // track friction immediately instead of sitting stuck on a shallow
      // lead-in. The cart is ~stationary here so the tight curve costs ≈0 g.
      const rIn = Math.max(6, Math.min(11, rTot * 0.16));
      // Exit takes the rest of the radius budget (large ⇒ gentle pull-out at
      // high speed ⇒ low g). rIn+rOut = rTot keeps drop/run exact.
      const rOut = Math.max(12, rTot - rIn);
      const down = sampleArc(f, rIn, -alpha, 'pitch');
      const up = sampleArc(down.end, rOut, alpha, 'pitch');
      return join(down, up);
    },
  },

  hill: {
    kind: 'hill',
    label: 'Hill / Peak',
    params: [
      { key: 'height', label: 'Crest height (m)', min: 3, max: 22, step: 1, default: 9 },
      { key: 'width', label: 'Width (m)', min: 12, max: 60, step: 1, default: 28 },
    ],
    emit: (f, p) => {
      // True crest: climb (+α), arc over the top (−2α), level out (+α).
      // Net heading restored; altitude returns near the start; apex in the
      // middle so it reads as a peak the cart goes over.
      const h = g(p, 'height', 9);
      const w = g(p, 'width', 28);
      const alpha = Math.min(1.1, Math.atan2(2 * h, w) * 2);
      const radius = w / 4 / Math.max(0.05, alpha);
      const a = sampleArc(f, radius, alpha, 'pitch');
      const b = sampleArc(a.end, radius, -2 * alpha, 'pitch');
      const c = sampleArc(b.end, radius, alpha, 'pitch');
      return join(join(a, b), c);
    },
  },

  dip: {
    kind: 'dip',
    label: 'Dip / Valley',
    params: [
      { key: 'depth', label: 'Depth (m)', min: 3, max: 22, step: 1, default: 8 },
      { key: 'width', label: 'Width (m)', min: 12, max: 60, step: 1, default: 28 },
    ],
    emit: (f, p) => {
      const d = g(p, 'depth', 8);
      const w = g(p, 'width', 28);
      const alpha = Math.min(1.1, Math.atan2(2 * d, w) * 2);
      const radius = w / 4 / Math.max(0.05, alpha);
      const a = sampleArc(f, radius, -alpha, 'pitch');
      const b = sampleArc(a.end, radius, 2 * alpha, 'pitch');
      const c = sampleArc(b.end, radius, -alpha, 'pitch');
      return join(join(a, b), c);
    },
  },

  curve: {
    kind: 'curve',
    label: 'Curve',
    params: [
      { key: 'angle', label: 'Turn (°, − = left)', min: -180, max: 180, step: 5, default: 90 },
      { key: 'radius', label: 'Radius (m)', min: 6, max: 45, step: 1, default: 14 },
    ],
    emit: (f, p) =>
      sampleArc(f, g(p, 'radius', 14), g(p, 'angle', 90) * DEG, 'yaw'),
  },

  loop: {
    kind: 'loop',
    label: 'Vertical Loop',
    params: [
      { key: 'radius', label: 'Radius (m)', min: 4, max: 12, step: 0.5, default: 6 },
      { key: 'lateralOffset', label: 'Lateral exit (m)', min: 0, max: 8, step: 0.5, default: 2.5 },
    ],
    emit: (f, p) =>
      helicalLoop(f, g(p, 'radius', 6), g(p, 'lateralOffset', 2.5)),
  },

  banked: {
    kind: 'banked',
    label: 'Banked Turn',
    params: [
      { key: 'angle', label: 'Turn (°, − = left)', min: -150, max: 150, step: 5, default: 80 },
      { key: 'radius', label: 'Radius (m)', min: 8, max: 45, step: 1, default: 18 },
      { key: 'bank', label: 'Bank (°)', min: 0, max: 60, step: 1, default: 25 },
    ],
    emit: (f, p) => {
      // A FLAT horizontal turn whose BED is tilted (banked). Previously this
      // rolled the frame first, then yawed about the now-tilted up — so the
      // turn corkscrewed steeply uphill and never pointed at the goal. The
      // correct read: the PATH stays level (yaw about world-up), and only the
      // bed `up` is rolled about the local tangent for the bank, so the cart
      // visibly leans into a turn it can actually hold to the offset goal.
      const angle = g(p, 'angle', 80) * DEG;
      const radius = g(p, 'radius', 18);
      const bank = g(p, 'bank', 25) * DEG;
      const turn = sampleArc(f, radius, angle, 'yaw');
      const sign = Math.sign(angle) || 1;
      const ups = turn.ups.map((u, i) => {
        const a = turn.points[Math.max(0, i - 1)]!;
        const b = turn.points[Math.min(turn.points.length - 1, i + 1)]!;
        const tan = unit(sub(b, a));
        return unit(rotateAbout(u, tan, -sign * bank));
      });
      const endUp = ups[ups.length - 1] ?? turn.end.up;
      return {
        points: turn.points,
        ups,
        length: turn.length,
        end: { pos: turn.end.pos, dir: turn.end.dir, up: endUp },
      };
    },
  },

  brake: {
    kind: 'brake',
    label: 'Brake',
    params: [
      { key: 'length', label: 'Length (m)', min: 4, max: 30, step: 1, default: 12 },
      { key: 'force', label: 'Braking force (N)', min: 200, max: 4000, step: 50, default: 1200 },
    ],
    emit: (f, p) => ({
      ...sampleStraight(f, g(p, 'length', 12)),
      force: -Math.abs(g(p, 'force', 1200)),
    }),
  },

  booster: {
    kind: 'booster',
    label: 'Booster',
    params: [
      { key: 'length', label: 'Length (m)', min: 4, max: 30, step: 1, default: 12 },
      { key: 'force', label: 'Boost force (N)', min: 200, max: 4000, step: 50, default: 1200 },
    ],
    emit: (f, p) => ({
      ...sampleStraight(f, g(p, 'length', 12)),
      force: Math.abs(g(p, 'force', 1200)),
    }),
  },

  // Variable booster / brake: the actual F(s) law comes from the piece
  // instance's PhysicsCharacterization (read by TrackBuilder.appliedForceAt).
  // These params are only for tuning when no characterization is attached.
  'var-booster': {
    kind: 'var-booster',
    label: 'Variable Booster',
    params: [
      { key: 'length', label: 'Length L (m)', min: 4, max: 30, step: 1, default: 10 },
      { key: 'F0', label: 'F0 (N)', min: 5, max: 200, step: 1, default: 50 },
    ],
    emit: (f, p) => sampleStraight(f, g(p, 'length', 10)),
  },
  'var-brake': {
    kind: 'var-brake',
    label: 'Variable Brake',
    params: [
      { key: 'length', label: 'Length L (m)', min: 4, max: 30, step: 1, default: 10 },
      { key: 'F0', label: 'F0 (N)', min: 5, max: 200, step: 1, default: 50 },
    ],
    emit: (f, p) => sampleStraight(f, g(p, 'length', 10)),
  },

  // Spring launcher: zero-length marker piece at the start. The level supplies
  // k and xMax via PhysicsCharacterization; the player chooses compression x
  // via the 'compression' param. The launch v0 = x * sqrt(k / mass) is computed
  // by TrackBuilder.compile(mass) and exposed on CompiledTrack.springLauncher.
  'spring-launcher': {
    kind: 'spring-launcher',
    label: 'Spring Launcher',
    params: [
      { key: 'compression', label: 'Compression x (m)', min: 0, max: 1, step: 0.01, default: 0.5 },
    ],
    emit: (f) => marker(f),
  },

  // Friction zone: a straight track segment that overrides the global mu over
  // its arc-length span. mu/L can be set via params for ad-hoc placement, or
  // via PhysicsCharacterization (which takes precedence when present).
  'friction-zone': {
    kind: 'friction-zone',
    label: 'Friction Zone',
    params: [
      { key: 'length', label: 'Length L (m)', min: 4, max: 30, step: 1, default: 8 },
      { key: 'mu', label: 'μ', min: 0.05, max: 0.6, step: 0.01, default: 0.25 },
    ],
    emit: (f, p) => sampleStraight(f, g(p, 'length', 8)),
  },

  // Precise-radius loop: a vertical loop with the radius locked by the level
  // designer (via PhysicsCharacterization, mirrored to params.radius at load
  // time). Same geometry as 'loop' but the radius is treated as fixed —
  // levels can demand a specific entry speed knowing h_min = 2.5·rho.
  'precise-loop': {
    kind: 'precise-loop',
    label: 'Precise Loop',
    params: [
      { key: 'radius', label: 'Radius ρ (m)', min: 4, max: 12, step: 0.5, default: 6 },
      { key: 'lateralOffset', label: 'Lateral exit (m)', min: 0, max: 8, step: 0.5, default: 2.5 },
    ],
    emit: (f, p) =>
      helicalLoop(f, g(p, 'radius', 6), g(p, 'lateralOffset', 2.5)),
  },

  // Launch ramp: a flat straight lip. When the cart reaches the end, the
  // Simulation switches to ballistic phase (analytic constant-g projectile
  // motion) and the cart launches HORIZONTALLY at its incoming speed, then
  // falls into the catch zone specified in the PhysicsCharacterization.
  // The flat emit (not a slope) is intentional: the level teaches horizontal
  // projectile launch — v_x = v0, v_y = 0 at launch.
  'launch-ramp': {
    kind: 'launch-ramp',
    label: 'Launch Ramp',
    params: [
      { key: 'length', label: 'Length (m)', min: 4, max: 20, step: 1, default: 8 },
      { key: 'grade', label: 'Ramp angle (°)', min: 5, max: 60, step: 1, default: 30 },
    ],
    emit: (f, p) => sampleStraight(f, g(p, 'length', 8)),
  },

  // Speed gate: a zero-length checkpoint on the track. Simulation records the
  // cart's speed the first time it crosses; the gateId / targetV / tolerance
  // come from the PhysicsCharacterization and are matched by speed-at-gate
  // requirements.
  'speed-gate': {
    kind: 'speed-gate',
    label: 'Speed Gate',
    params: [],
    emit: (f) => marker(f),
  },
};

// Concatenate two emit results sharing the join point/up.
function join(a: EmitResult, b: EmitResult): EmitResult {
  return {
    points: [...a.points, ...b.points.slice(1)],
    ups: [...a.ups, ...b.ups.slice(1)],
    length: a.length + b.length,
    end: b.end,
  };
}

export const pieceDefault = (kind: PieceKind): Record<string, number> => {
  const o: Record<string, number> = {};
  for (const pr of PIECES[kind].params) o[pr.key] = pr.default;
  return o;
};
