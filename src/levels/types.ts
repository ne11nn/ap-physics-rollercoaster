import type { Vec3 } from '../physics/vec3';
import type { PieceKind } from '../builder/pieces';
import type { TrackBuilder, CompiledTrack } from '../builder/TrackBuilder';
import type { PhysicsCharacterization } from '../builder/characterizations';
import type { FRQ } from './frq';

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
  | { kind: 'energy-lost'; target: number; tolerance: number }
  | { kind: 'frq-solved' }; // every FRQ part answered correctly

// A pre-placed, locked piece a level ships with. The student cannot move or
// delete it; it carries the physics characterization they must read and use.
// `playerEditable` lists param keys the student MAY drag (e.g. a spring's
// compression). Omitted ⇒ fully locked.
export interface FixedPiece {
  kind: PieceKind;
  params?: Record<string, number>;
  characterization?: PhysicsCharacterization;
  playerEditable?: string[];
}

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
  // Pre-placed locked pieces. fixedPre sit right after the start (e.g. a
  // spring launcher); fixedPost sit right before the goal (e.g. a friction
  // zone the student must hit at a computed speed). The player builds the
  // connecting track in between.
  fixedPre?: FixedPiece[];
  fixedPost?: FixedPiece[];
  gate?: LevelGate;
  hint: string;
  frq?: FRQ; // the parametric AP question this level is built around
  // Explore-mode cascade: which given symbol drives which locked-piece param.
  // When the student moves a given's slider, the matching locked piece's param
  // updates and the track recompiles so the geometry reacts to the variable.
  givenDrives?: Record<string, { pieceKind: PieceKind; param: string }>;
  // Launch-tower levels (release-height curriculum): the FRQ's free variable is
  // the release height `h`, which the student sets by dragging the start tower.
  // `h` drives BOTH the start-frame Y and a locked descent slope's `drop`, so the
  // loop/patch stay at base level and `h` is the exact release-above-base. The
  // app handles the `h` given as a special cascade case (like the drag `b`).
  // `descentParam` true ⇒ also set the locked `slope` piece's `drop` to `h`.
  towerHeight?: { descentParam?: boolean };
  // Slope-steepness levels (terminal velocity): the free variable is the slope
  // steepness `s = sin θ`. The app derives the locked descent's drop from `s` over
  // a fixed `run` (drop = run·s/√(1−s²)) and raises the start to match, so the
  // descent always ends at base level and steeper ⇒ a taller, faster descent.
  steepnessKnob?: { run: number };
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
  maxSpeed: number; // peak speed reached during the run (m/s)
  airtime: number; // seconds at near-weightlessness (g < 0.25) over the run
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

// True if the track has an interior CREST the cart rides over: a local
// maximum, well inside the track, that rises clearly above the dips on BOTH
// sides of it. (Checking the global max would never fire on these levels —
// the cart is released from a height, so the start is always the highest
// point; a hill placed mid-track is necessarily lower than the release.)
function hasPeak(c: CompiledTrack): boolean {
  const ys = c.controlPoints.map((p) => p[1]);
  const n = ys.length;
  if (n < 7) return false;
  const lo = Math.floor(n * 0.08);
  const hi = Math.ceil(n * 0.92);
  for (let i = lo + 1; i < hi - 1; i++) {
    // Local maximum at i?
    if (ys[i]! < ys[i - 1]! || ys[i]! < ys[i + 1]!) continue;
    // Lowest point to the left and to the right of this candidate crest.
    let leftMin = ys[i]!;
    for (let j = i - 1; j >= 0; j--) leftMin = Math.min(leftMin, ys[j]!);
    let rightMin = ys[i]!;
    for (let j = i + 1; j < n; j++) rightMin = Math.min(rightMin, ys[j]!);
    // A real "go over a hill": the cart comes UP at least 3 m from a dip
    // before this crest and goes back DOWN at least 3 m after it.
    if (ys[i]! - leftMin > 3 && ys[i]! - rightMin > 3) return true;
  }
  return false;
}

export function evaluateRequirements(
  level: Level,
  builder: TrackBuilder,
  compiled: CompiledTrack,
  run: RunResult,
  extras: { frqSolved?: boolean } = {},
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
      case 'frq-solved':
        label = 'Solve every part of the question';
        met = extras.frqSolved === true;
        break;
    }
    return { req, label, met, measured, delta };
  });
}
