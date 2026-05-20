import type { Vec3 } from '../physics/vec3';
import type { PieceKind } from '../builder/pieces';
import type { TrackBuilder, CompiledTrack } from '../builder/TrackBuilder';

// v2: levels are BUILD-CHALLENGES. The student appends prefab pieces to get a
// cart from the fixed start to the goal while satisfying required elements and
// physics constraints. Pedagogy (symbolic / predict gates) is unchanged.

// --- Gates (unchanged from v1 — pedagogy preserved) -----------------------
export interface PredictGateSpec {
  kind: 'predict';
  checkpointFraction: number; // where along the track to predict KE
  prompt: string;
}
export interface SymbolicGateSpec {
  kind: 'symbolic';
  prompt: string;
  vars: Record<string, [number, number]>;
  canonical: (vars: Record<string, number>) => number;
  sampleHint: string;
}
export type LevelGate = PredictGateSpec | SymbolicGateSpec;

// --- Requirements ---------------------------------------------------------
export type Requirement =
  | { kind: 'reach-goal' }
  | { kind: 'has-loop' }
  | { kind: 'has-peak' }
  | { kind: 'uses-brake' }
  | { kind: 'uses-booster' }
  | { kind: 'max-g'; value: number }
  | { kind: 'complete-loop' } // a loop present AND not detached at the top
  // Precise end-state requirements. Tolerance is absolute (same units as target).
  | { kind: 'final-velocity'; target: number; tolerance: number }
  | { kind: 'final-ke'; target: number; tolerance: number }
  | { kind: 'speed-at-gate'; gateId: string; target: number; tolerance: number }
  | { kind: 'clear-gap'; catchZoneId: string }
  | { kind: 'energy-lost'; target: number; tolerance: number };

export interface Level {
  id: number;
  title: string;
  concept: string; // the AP idea this challenge targets
  g: number;
  mass: number;
  mu: number;
  drag: number;
  start: { pos: Vec3; heading: Vec3; v0: number };
  goal: { pos: Vec3; radius: number; description: string };
  requirements: Requirement[];
  palette: PieceKind[]; // pieces available this level
  gate?: LevelGate;
  hint: string;
}

// Result of one test ride, produced by the app and fed to requirement eval.
export interface RunResult {
  reachedGoal: boolean;
  maxGForce: number;
  loopDetached: boolean; // true if a loop-top-detach occurred
  failure: string | null;
  // Precise end-state measurements for the new requirement variants.
  finalV: number; // m/s at termination
  finalKE: number; // J at termination
  gateSpeeds: Record<string, number>; // gateId -> measured v at gate (m/s)
  landedAt?: [number, number, number]; // world coords when ballistic phase ends
  energyLost: number; // total non-conservative energy loss over the run (J)
}

export interface RequirementStatus {
  req: Requirement;
  label: string;
  met: boolean;
  measured?: number; // value the cart actually achieved (when relevant)
  delta?: number; // signed (measured - target); + = overshot, - = undershot
}

const hasPiece = (b: TrackBuilder, k: PieceKind): boolean =>
  b.list().some((p) => p.kind === k);

// True if the compiled track has an interior crest — its highest point is well
// inside the track and rises clearly above both ends. Robust to dense sampling
// and to whatever pieces built it.
function hasPeak(c: CompiledTrack): boolean {
  const ys = c.controlPoints.map((p) => p[1]);
  const n = ys.length;
  if (n < 5) return false;
  let maxI = 0;
  for (let i = 1; i < n; i++) if (ys[i]! > ys[maxI]!) maxI = i;
  const interior = maxI > n * 0.1 && maxI < n * 0.9;
  const rise = ys[maxI]! - Math.max(ys[0]!, ys[n - 1]!);
  return interior && rise > 1;
}

export function evaluateRequirements(
  level: Level,
  builder: TrackBuilder,
  compiled: CompiledTrack,
  run: RunResult,
): RequirementStatus[] {
  return level.requirements.map((req): RequirementStatus => {
    let met = false;
    let label = '';
    let measured: number | undefined;
    let delta: number | undefined;
    switch (req.kind) {
      case 'reach-goal':
        label = 'Cart reaches the goal';
        met = run.reachedGoal;
        break;
      case 'has-loop':
        label = 'Track includes a vertical loop';
        met = compiled.loopSpans.length > 0;
        break;
      case 'complete-loop':
        label = 'Cart completes a loop (stays on track at the top)';
        met = compiled.loopSpans.length > 0 && !run.loopDetached;
        break;
      case 'has-peak':
        label = 'Track includes a peak (a hill the cart goes over)';
        met = hasPeak(compiled);
        break;
      case 'uses-brake':
        label = 'Track uses a brake';
        met = hasPiece(builder, 'brake');
        break;
      case 'uses-booster':
        label = 'Track uses a booster';
        met = hasPiece(builder, 'booster');
        break;
      case 'max-g':
        label = `Rider g-force stays under ${req.value} g`;
        met = run.reachedGoal && run.maxGForce <= req.value;
        break;
      case 'final-velocity':
        label = `Arrive at goal with v = ${req.target} ± ${req.tolerance} m/s`;
        measured = run.finalV;
        delta = measured - req.target;
        met = run.reachedGoal && Math.abs(delta) <= req.tolerance;
        break;
      case 'final-ke':
        label = `Arrive at goal with KE = ${req.target} ± ${req.tolerance} J`;
        measured = run.finalKE;
        delta = measured - req.target;
        met = run.reachedGoal && Math.abs(delta) <= req.tolerance;
        break;
      case 'speed-at-gate': {
        label = `Pass gate '${req.gateId}' at v = ${req.target} ± ${req.tolerance} m/s`;
        const v = run.gateSpeeds[req.gateId];
        if (v === undefined) {
          met = false;
        } else {
          measured = v;
          delta = v - req.target;
          met = Math.abs(delta) <= req.tolerance;
        }
        break;
      }
      case 'clear-gap':
        label = `Clear the gap and land in catch zone '${req.catchZoneId}'`;
        met = !!run.landedAt && !run.failure;
        break;
      case 'energy-lost':
        label = `Total energy lost = ${req.target} ± ${req.tolerance} J`;
        measured = run.energyLost;
        delta = measured - req.target;
        met = Math.abs(delta) <= req.tolerance;
        break;
    }
    return { req, label, met, measured, delta };
  });
}
