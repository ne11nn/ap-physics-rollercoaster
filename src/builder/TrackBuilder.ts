import type { Vec3 } from '../physics/vec3';
import { add, scale, unit } from '../physics/vec3';
import type { Frame } from './frame';
import type { PieceKind } from './pieces';
import { PIECES, pieceDefault } from './pieces';
import type { PhysicsCharacterization } from './characterizations';
import { evalVariableForce } from './characterizations';

export interface PieceInstance {
  kind: PieceKind;
  params: Record<string, number>;
  characterization?: PhysicsCharacterization;
}

export interface CompiledTrack {
  controlPoints: Vec3[];
  ups: Vec3[]; // one per control point
  // controlPoints index of each piece's last point, aligned 1:1 with list().
  // Lets the editor place a drag handle exactly on a selected piece's end.
  pieceEnds: number[];
  // Arc-length s at each piece's end, aligned 1:1 with list(). The scene
  // picker needs this to map a raycast hit-point's nearest s back to a piece.
  pieceArcEnds: number[];
  // End frame of each piece (position + tangent + up) for placing the gizmo
  // arrows correctly oriented to the local track direction. 1:1 with list().
  pieceEndFrames: Frame[];
  length: number;
  loopSpans: [number, number][]; // arc-length windows of loop pieces
  endFrame: Frame;
  upAt: (s: number) => Vec3;
  appliedForceAt: (s: number) => number;
  // Spring launcher info, populated when a spring-launcher piece carries a
  // matching PhysicsCharacterization. v0 = x * sqrt(k / mass).
  springLauncher?: { k: number; x: number; v0: number };
  // Returns the per-piece mu at arc-length s if a friction-zone covers s;
  // null = use the global cfg.mu. Defaults to a function that always returns
  // null so existing callers see no behaviour change.
  muAt: (s: number) => number | null;
  // Launch ramp info, populated when a launch-ramp piece carries a matching
  // PhysicsCharacterization. When the cart reaches sEnd, Simulation swaps
  // from track-bound integration to analytic ballistic motion.
  launchRamp?: {
    sEnd: number; // arc-length at the end of the ramp
    pos: Vec3; // launch position (end of ramp)
    dir: Vec3; // launch direction (unit tangent at end of ramp)
    catchPos: Vec3; // target landing centre
    catchRadius: number; // landing tolerance (m)
  };
  // Speed-gate checkpoints. Simulation samples the cart's speed at each
  // gate's arc-length s the first time it crosses, then exposes the value
  // via Simulation.gateSpeeds[gateId].
  speedGates: { s: number; gateId: string; targetV: number; tolerance: number }[];
}

// Holds the ordered piece list and folds it into the geometry the unchanged
// physics core consumes. Pure (zero Three.js) and unit-testable.
export class TrackBuilder {
  private pieces: PieceInstance[] = [];

  constructor(private startFrame: Frame) {
    this.pieces.push({ kind: 'start', params: {} });
  }

  list(): readonly PieceInstance[] {
    return this.pieces;
  }
  // Indices of editable pieces (everything except the seeded start marker).
  add(kind: PieceKind): void {
    // Keep the goal marker (if any) last.
    const goalIdx = this.pieces.findIndex((p) => p.kind === 'goal');
    const inst = { kind, params: pieceDefault(kind) };
    if (goalIdx >= 0) this.pieces.splice(goalIdx, 0, inst);
    else this.pieces.push(inst);
  }
  removeLast(): void {
    // Remove the last non-start, non-goal piece.
    for (let i = this.pieces.length - 1; i >= 0; i--) {
      const k = this.pieces[i]!.kind;
      if (k !== 'start' && k !== 'goal') {
        this.pieces.splice(i, 1);
        return;
      }
    }
  }
  removeAt(i: number): void {
    const k = this.pieces[i]?.kind;
    if (!k || k === 'start' || k === 'goal') return;
    this.pieces.splice(i, 1);
  }
  setParam(i: number, key: string, val: number): void {
    const inst = this.pieces[i];
    if (inst) inst.params[key] = val;
  }
  setCharacterization(i: number, c: PhysicsCharacterization): void {
    const inst = this.pieces[i];
    if (inst) inst.characterization = c;
  }
  ensureGoal(): void {
    if (!this.pieces.some((p) => p.kind === 'goal'))
      this.pieces.push({ kind: 'goal', params: {} });
  }
  count(): number {
    return this.pieces.filter(
      (p) => p.kind !== 'start' && p.kind !== 'goal',
    ).length;
  }

  compile(mass: number = 1): CompiledTrack {
    let frame = this.startFrame;
    const points: Vec3[] = [];
    const ups: Vec3[] = [];
    const pieceEnds: number[] = []; // last controlPoints index per piece
    const pieceArcEnds: number[] = []; // arc-length s at each piece's end
    const pieceEndFrames: Frame[] = []; // each piece's end frame
    const cumLen: number[] = []; // cumulative arc length at each control point
    const loopSpans: [number, number][] = [];
    const forces: { from: number; to: number; n: number }[] = [];
    const variableForces: {
      from: number;
      to: number;
      evalAt: (sGlobal: number) => number;
    }[] = [];
    let springLauncher: CompiledTrack['springLauncher'] = undefined;
    let launchRamp: CompiledTrack['launchRamp'] = undefined;
    const frictionZones: { from: number; to: number; mu: number }[] = [];
    const speedGates: CompiledTrack['speedGates'] = [];
    let total = 0;

    for (const inst of this.pieces) {
      const r = PIECES[inst.kind].emit(frame, inst.params);
      const startLen = total;
      // First point of a piece coincides with the previous piece's end —
      // drop it after the first piece to avoid zero-length spline segments.
      const startIdx = points.length === 0 ? 0 : 1;
      for (let i = startIdx; i < r.points.length; i++) {
        points.push(r.points[i]!);
        ups.push(r.ups[i] ?? frame.up);
        cumLen.push(total + estLen(r, i));
      }
      pieceEnds.push(Math.max(0, points.length - 1));
      total += r.length;
      pieceArcEnds.push(total);
      pieceEndFrames.push(r.end);
      if (r.isLoop) loopSpans.push([startLen, total]);
      if (r.force !== undefined && r.length > 0)
        forces.push({ from: startLen, to: total, n: r.force });
      if (
        inst.characterization?.kind === 'variable-force' &&
        r.length > 0
      ) {
        const c = inst.characterization;
        // var-brake opposes +s; var-booster pushes forward.
        const sign = inst.kind === 'var-brake' ? -1 : 1;
        const pieceStart = startLen;
        variableForces.push({
          from: startLen,
          to: total,
          evalAt: (sGlobal: number) =>
            sign * evalVariableForce(c, sGlobal - pieceStart),
        });
      }
      if (
        inst.kind === 'spring-launcher' &&
        inst.characterization?.kind === 'spring-launcher'
      ) {
        const c = inst.characterization;
        const x = inst.params.compression ?? 0;
        const v0 = x * Math.sqrt(c.k / mass);
        springLauncher = { k: c.k, x, v0 };
      }
      if (inst.kind === 'friction-zone' && r.length > 0) {
        const mu =
          inst.characterization?.kind === 'friction-zone'
            ? inst.characterization.mu
            : (inst.params.mu ?? 0.25);
        frictionZones.push({ from: startLen, to: total, mu });
      }
      if (
        inst.kind === 'launch-ramp' &&
        inst.characterization?.kind === 'launch-ramp'
      ) {
        const c = inst.characterization;
        launchRamp = {
          sEnd: total,
          pos: r.end.pos,
          dir: r.end.dir,
          catchPos: c.catchPos,
          catchRadius: c.catchRadius,
        };
      }
      if (
        inst.kind === 'speed-gate' &&
        inst.characterization?.kind === 'speed-gate'
      ) {
        const c = inst.characterization;
        speedGates.push({
          s: total,
          gateId: c.gateId,
          targetV: c.targetV,
          tolerance: c.tolerance,
        });
      }
      frame = r.end;
    }
    if (points.length < 2) {
      // Degenerate (only start/goal markers) — emit a tiny stub so Track3D is
      // valid; the level still won't be satisfiable until pieces are added.
      points.push(add(this.startFrame.pos, scale(this.startFrame.dir, 1)));
      ups.push(this.startFrame.up);
      cumLen.push(1);
      total = Math.max(total, 1);
    }

    const upAt = (s: number): Vec3 => {
      const sc = clamp(s, 0, total);
      let lo = 0;
      for (let i = 1; i < cumLen.length; i++) {
        if (cumLen[i]! >= sc) {
          lo = i - 1;
          break;
        }
        lo = i;
      }
      const hi = Math.min(lo + 1, ups.length - 1);
      const a = cumLen[lo] ?? 0;
      const b = cumLen[hi] ?? a + 1;
      const t = b > a ? (sc - a) / (b - a) : 0;
      const ua = ups[lo]!;
      const ub = ups[hi]!;
      return unit([
        ua[0] + (ub[0] - ua[0]) * t,
        ua[1] + (ub[1] - ua[1]) * t,
        ua[2] + (ub[2] - ua[2]) * t,
      ]);
    };
    const appliedForceAt = (s: number): number => {
      let f = 0;
      for (const w of forces) if (s >= w.from && s <= w.to) f += w.n;
      for (const w of variableForces)
        if (s >= w.from && s <= w.to) f += w.evalAt(s);
      return f;
    };
    const muAt = (s: number): number | null => {
      for (const z of frictionZones) if (s >= z.from && s <= z.to) return z.mu;
      return null;
    };

    return {
      controlPoints: points,
      ups,
      pieceEnds,
      pieceArcEnds,
      pieceEndFrames,
      length: total,
      loopSpans,
      endFrame: frame,
      upAt,
      appliedForceAt,
      springLauncher,
      muAt,
      launchRamp,
      speedGates,
    };
  }
}

function estLen(r: { points: Vec3[]; length: number }, i: number): number {
  // Approximate cumulative length within a piece by point fraction (control
  // points are emitted at near-uniform spacing by frame.ts).
  const n = r.points.length - 1;
  return n > 0 ? (r.length * i) / n : 0;
}
const clamp = (x: number, lo: number, hi: number): number =>
  x < lo ? lo : x > hi ? hi : x;
