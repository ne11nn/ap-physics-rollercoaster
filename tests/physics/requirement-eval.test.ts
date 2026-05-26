import { describe, it, expect } from 'vitest';
import {
  evaluateRequirements,
  type Level,
  type RunResult,
} from '../../src/levels/types';
import type { TrackBuilder, CompiledTrack } from '../../src/builder/TrackBuilder';

// Minimal stubs — none of the new requirement kinds read from builder or compiled.
const stubBuilder = { list: () => [] } as unknown as TrackBuilder;
const stubCompiled = {
  controlPoints: [],
  loopSpans: [],
} as unknown as CompiledTrack;

function lvl(req: Level['requirements']): Level {
  return {
    id: 99,
    title: 't',
    concept: 'c',
    g: 9.8,
    mass: 1,
    mu: 0,
    drag: 0,
    start: { pos: [0, 0, 0], heading: [1, 0, 0], v0: 0 },
    goal: { pos: [10, 0, 0], radius: 1, description: '' },
    requirements: req,
    palette: [],
    hint: '',
  };
}

function runOk(overrides: Partial<RunResult> = {}): RunResult {
  return {
    reachedGoal: true,
    maxGForce: 1,
    loopDetached: false,
    failure: null,
    finalV: 0,
    finalKE: 0,
    gateSpeeds: {},
    energyLost: 0,
    maxSpeed: 0,
    airtime: 0,
    ...overrides,
  };
}

describe('evaluateRequirements — precise end-state kinds', () => {
  it('final-velocity within tolerance is met; outside reports signed delta', () => {
    const l = lvl([{ kind: 'final-velocity', target: 12, tolerance: 0.5 }]);
    const good = evaluateRequirements(l, stubBuilder, stubCompiled, runOk({ finalV: 11.8 }));
    expect(good[0]!.met).toBe(true);
    expect(good[0]!.measured).toBeCloseTo(11.8);
    expect(good[0]!.delta).toBeCloseTo(-0.2);

    const bad = evaluateRequirements(l, stubBuilder, stubCompiled, runOk({ finalV: 13.4 }));
    expect(bad[0]!.met).toBe(false);
    expect(bad[0]!.delta).toBeCloseTo(1.4);
  });

  it('final-ke grades J with tolerance', () => {
    const l = lvl([{ kind: 'final-ke', target: 200, tolerance: 5 }]);
    const good = evaluateRequirements(l, stubBuilder, stubCompiled, runOk({ finalKE: 197 }));
    expect(good[0]!.met).toBe(true);
    expect(good[0]!.delta).toBeCloseTo(-3);
  });

  it('speed-at-gate reads gateSpeeds[gateId]; missing gate is not met', () => {
    const l = lvl([{ kind: 'speed-at-gate', gateId: 'g1', target: 8, tolerance: 0.5 }]);
    const got = evaluateRequirements(
      l, stubBuilder, stubCompiled,
      runOk({ gateSpeeds: { g1: 7.7 } }),
    );
    expect(got[0]!.met).toBe(true);

    const missing = evaluateRequirements(l, stubBuilder, stubCompiled, runOk());
    expect(missing[0]!.met).toBe(false);
  });

  it('clear-gap is met iff landedAt is set and there is no failure', () => {
    const l = lvl([{ kind: 'clear-gap', catchZoneId: 'cz1' }]);
    const ok = evaluateRequirements(
      l, stubBuilder, stubCompiled,
      runOk({ landedAt: [50, 5, 0] }),
    );
    expect(ok[0]!.met).toBe(true);

    const fail = evaluateRequirements(
      l, stubBuilder, stubCompiled,
      runOk({ landedAt: undefined, failure: 'exceeded-track-end' }),
    );
    expect(fail[0]!.met).toBe(false);
  });

  it('energy-lost grades non-conservative loss with tolerance', () => {
    const l = lvl([{ kind: 'energy-lost', target: 50, tolerance: 5 }]);
    const ok = evaluateRequirements(
      l, stubBuilder, stubCompiled,
      runOk({ energyLost: 48 }),
    );
    expect(ok[0]!.met).toBe(true);
    expect(ok[0]!.delta).toBeCloseTo(-2);
  });
});
