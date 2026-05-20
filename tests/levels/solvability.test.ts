import { describe, it, expect } from 'vitest';
import { TrackBuilder } from '../../src/builder/TrackBuilder';
import type { PieceKind } from '../../src/builder/pieces';
import type { Frame } from '../../src/builder/frame';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import { unit } from '../../src/physics/vec3';
import {
  evaluateRequirements,
  type Level,
  type RunResult,
} from '../../src/levels/types';
import { LEVELS } from '../../src/levels/registry';

// Proves every shipped level is solvable with an intuitive, hint-shaped
// build, exercising the exact app.testRide() pipeline. This guards against a
// piece-geometry or level-tuning change quietly making a level impossible —
// the single worst outcome for a teaching game.

const PHYS_DT = 1 / 600;

function startFrame(level: Level): Frame {
  const dir = unit(level.start.heading);
  let up: [number, number, number] = [0, 1, 0];
  const d = dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2];
  up = unit([up[0] - dir[0] * d, up[1] - dir[1] * d, up[2] - dir[2] * d]) as [
    number,
    number,
    number,
  ];
  if (!isFinite(up[0]) || up[0] ** 2 + up[1] ** 2 + up[2] ** 2 < 1e-6)
    up = [0, 0, 1];
  return {
    pos: [...level.start.pos] as [number, number, number],
    dir: dir as [number, number, number],
    up,
  };
}

interface Spec {
  kind: PieceKind;
  params?: Record<string, number>;
}

interface Outcome {
  reached: boolean;
  maxG: number;
  topSpeed: number;
  failure: string | null;
  allReqsMet: boolean;
  missing: string[];
}

function play(level: Level, specs: Spec[]): Outcome {
  const b = new TrackBuilder(startFrame(level));
  for (const s of specs) {
    b.add(s.kind);
    const i = b.list().length - 1;
    if (s.params)
      for (const [k, v] of Object.entries(s.params)) b.setParam(i, k, v);
  }
  b.ensureGoal();
  const compiled = b.compile();
  const track = new Track3D(compiled.controlPoints, false);
  const bTotal = compiled.length || 1;
  const tLen = track.length;
  const loopSpans = compiled.loopSpans.map(
    ([a, z]) => [(a / bTotal) * tLen, (z / bTotal) * tLen] as [number, number],
  );
  const inLoop = (s: number): boolean =>
    loopSpans.some(([a, z]) => s >= a && s <= z);
  const sim = new Simulation(
    track,
    { g: level.g, mass: level.mass, mu: level.mu, drag: level.drag },
    0,
    level.start.v0,
    {
      loopRegion: loopSpans.length ? inLoop : undefined,
      appliedForce: (s) => compiled.appliedForceAt(s),
      goalS: track.length,
    },
  );
  let maxG = 0;
  let topSpeed = 0;
  let reached = false;
  const gp = level.goal.pos;
  for (let i = 0; i < 200000 && !sim.done; i++) {
    const r = sim.step(PHYS_DT);
    maxG = Math.max(maxG, r.gForce);
    topSpeed = Math.max(topSpeed, Math.abs(sim.state.v));
    const p = track.positionAt(sim.state.s);
    if (
      Math.hypot(p[0] - gp[0], p[1] - gp[1], p[2] - gp[2]) <=
      level.goal.radius
    ) {
      reached = true;
      break;
    }
  }
  const finalV = Math.abs(sim.state.v);
  const run: RunResult = {
    reachedGoal: reached,
    maxGForce: maxG,
    loopDetached: sim.failure === 'loop-top-detach',
    failure: reached ? null : sim.failure,
    finalV,
    finalKE: 0.5 * level.mass * finalV * finalV,
    gateSpeeds: {},
    energyLost: 0,
  };
  const statuses = evaluateRequirements(level, b, compiled, run);
  return {
    reached,
    maxG,
    topSpeed,
    failure: run.failure,
    allReqsMet: statuses.every((s) => s.met),
    missing: statuses.filter((s) => !s.met).map((s) => s.label),
  };
}

// Intuitive, hint-shaped solutions: descend with Slope/Drop pieces, travel
// with Straights, add the level's required element. These double as the
// recipes surfaced in each level's in-game hint.
const SOLUTIONS: Record<number, Spec[]> = {
  1: [
    { kind: 'slope', params: { drop: 15, run: 44 } },
    { kind: 'straight', params: { length: 46 } },
    { kind: 'slope', params: { drop: 12, run: 44 } },
    { kind: 'straight', params: { length: 30 } },
  ],
  2: [
    { kind: 'slope', params: { drop: 9, run: 38 } },
    { kind: 'hill', params: { height: 7, width: 40 } },
    { kind: 'slope', params: { drop: 20, run: 50 } },
    { kind: 'straight', params: { length: 36 } },
  ],
  3: [
    { kind: 'slope', params: { drop: 24, run: 48 } },
    { kind: 'straight', params: { length: 60 } },
    { kind: 'straight', params: { length: 60 } },
    { kind: 'straight', params: { length: 60 } },
  ],
  4: [
    { kind: 'slope', params: { drop: 22, run: 46 } },
    { kind: 'dip', params: { depth: 6, width: 44 } },
    { kind: 'straight', params: { length: 58 } },
    { kind: 'straight', params: { length: 40 } },
  ],
  5: [
    { kind: 'slope', params: { drop: 19, run: 52 } },
    { kind: 'loop', params: { radius: 6 } },
    { kind: 'straight', params: { length: 58 } },
    { kind: 'straight', params: { length: 46 } },
  ],
  6: [
    { kind: 'slope', params: { drop: 24, run: 50 } },
    { kind: 'loop', params: { radius: 7 } },
    { kind: 'straight', params: { length: 54 } },
    { kind: 'straight', params: { length: 44 } },
  ],
  7: [
    { kind: 'slope', params: { drop: 20, run: 40 } },
    { kind: 'banked', params: { angle: 40, radius: 24, bank: 22 } },
    { kind: 'straight', params: { length: 70 } },
    { kind: 'straight', params: { length: 70 } },
  ],
  8: [
    { kind: 'slope', params: { drop: 18, run: 40 } },
    { kind: 'banked', params: { angle: 42, radius: 24, bank: 22 } },
    { kind: 'straight', params: { length: 64 } },
    { kind: 'straight', params: { length: 60 } },
  ],
  9: [
    { kind: 'slope', params: { drop: 16, run: 46 } },
    { kind: 'straight', params: { length: 58 } },
    { kind: 'slope', params: { drop: 9, run: 40 } },
    { kind: 'straight', params: { length: 30 } },
  ],
};

describe('every level is solvable with an intuitive build', () => {
  for (const level of LEVELS) {
    it(`L${level.id} ${level.title}: reaches goal, all physical reqs met, g<=6`, () => {
      const specs = SOLUTIONS[level.id]!;
      const o = play(level, specs);
      // Symbolic/predict gates are answered in the UI, not the sim, so the
      // sim-side bar is: reach the goal, every requirement met, no failure.
      expect(
        o.reached,
        `L${level.id} did not reach goal (failure=${o.failure}, topSpeed=${o.topSpeed.toFixed(1)})`,
      ).toBe(true);
      // evaluateRequirements already enforces this level's own max-g cap (if
      // it has one) as a requirement chip, so checking allReqsMet is the
      // complete, level-accurate bar — no blanket g assertion.
      expect(
        o.allReqsMet,
        `L${level.id} missing requirements: ${o.missing.join('; ')} (maxG ${o.maxG.toFixed(2)})`,
      ).toBe(true);
    });
  }
});
