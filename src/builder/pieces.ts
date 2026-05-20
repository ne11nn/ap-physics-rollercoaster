import type { Vec3 } from '../physics/vec3';
import type { Frame } from './frame';
import { sampleStraight, sampleArc } from './frame';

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
    label: 'Slope',
    params: [
      { key: 'length', label: 'Length (m)', min: 6, max: 50, step: 1, default: 18 },
      { key: 'grade', label: 'Grade (°, − = down)', min: -55, max: 55, step: 1, default: -20 },
    ],
    emit: (f, p) => {
      const len = g(p, 'length', 18);
      const ang = g(p, 'grade', -20) * DEG;
      if (Math.abs(ang) < 1e-4) return sampleStraight(f, len);
      const radius = len / Math.abs(ang); // arc length len swept by |ang|
      return sampleArc(f, radius, ang, 'pitch');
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
    ],
    emit: (f, p) => {
      const r = sampleArc(f, g(p, 'radius', 6), 2 * Math.PI, 'pitch');
      return { ...r, isLoop: true };
    },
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
      const bank = g(p, 'bank', 25) * DEG;
      const sign = Math.sign(g(p, 'angle', 80)) || 1;
      const rolled = sampleArc(f, 1, sign * bank, 'roll'); // tilt the bed
      const turn = sampleArc(
        rolled.end,
        g(p, 'radius', 18),
        g(p, 'angle', 80) * DEG,
        'yaw',
      );
      return join(rolled, turn);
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
    ],
    emit: (f, p) => {
      const r = sampleArc(f, g(p, 'radius', 6), 2 * Math.PI, 'pitch');
      return { ...r, isLoop: true };
    },
  },

  // Launch ramp: a short upward slope. When the cart reaches the end, the
  // Simulation switches to ballistic phase (analytic constant-g projectile
  // motion) and lands or fails based on whether it hits the catch zone
  // specified in the PhysicsCharacterization.
  'launch-ramp': {
    kind: 'launch-ramp',
    label: 'Launch Ramp',
    params: [
      { key: 'length', label: 'Length (m)', min: 4, max: 20, step: 1, default: 8 },
      { key: 'grade', label: 'Ramp angle (°)', min: 5, max: 60, step: 1, default: 30 },
    ],
    emit: (f, p) => PIECES.slope.emit(f, p),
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
