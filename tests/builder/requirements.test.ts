import { describe, it, expect } from 'vitest';
import { TrackBuilder } from '../../src/builder/TrackBuilder';
import type { Frame } from '../../src/builder/frame';
import { evaluateRequirements, type Level, type RunResult } from '../../src/levels/types';

const start: Frame = { pos: [0, 5, 0], dir: [1, 0, 0], up: [0, 1, 0] };
const baseLevel = (reqs: Level['requirements']): Level => ({
  id: 1,
  title: 't',
  concept: 'c',
  g: 9.8,
  mass: 1,
  mu: 0,
  drag: 0,
  start: { pos: [0, 5, 0], heading: [1, 0, 0], v0: 0 },
  goal: { pos: [50, 5, 0], radius: 4, description: 'g' },
  requirements: reqs,
  palette: ['straight', 'loop', 'brake'],
  hint: 'h',
});

describe('evaluateRequirements', () => {
  it('has-loop / complete-loop / reach-goal / max-g', () => {
    const b = new TrackBuilder(start);
    b.add('straight');
    b.add('loop');
    b.add('straight');
    const c = b.compile();
    const run: RunResult = {
      reachedGoal: true,
      maxGForce: 4.2,
      loopDetached: false,
      failure: null,
      finalV: 0,
      finalKE: 0,
      gateSpeeds: {},
      energyLost: 0,
      maxSpeed: 0,
      airtime: 0,
    };
    const lvl = baseLevel([
      { kind: 'reach-goal' },
      { kind: 'has-loop' },
      { kind: 'complete-loop' },
      { kind: 'max-g', value: 6 },
    ]);
    const st = evaluateRequirements(lvl, b, c, run);
    expect(st.every((s) => s.met)).toBe(true);
  });

  it('fails complete-loop on detach and max-g when exceeded', () => {
    const b = new TrackBuilder(start);
    b.add('loop');
    const c = b.compile();
    const run: RunResult = {
      reachedGoal: false,
      maxGForce: 7.5,
      loopDetached: true,
      failure: 'loop-top-detach',
      finalV: 0,
      finalKE: 0,
      gateSpeeds: {},
      energyLost: 0,
      maxSpeed: 0,
      airtime: 0,
    };
    const lvl = baseLevel([
      { kind: 'complete-loop' },
      { kind: 'max-g', value: 6 },
      { kind: 'reach-goal' },
    ]);
    const st = evaluateRequirements(lvl, b, c, run);
    expect(st.find((s) => s.req.kind === 'complete-loop')!.met).toBe(false);
    expect(st.find((s) => s.req.kind === 'max-g')!.met).toBe(false);
    expect(st.find((s) => s.req.kind === 'reach-goal')!.met).toBe(false);
  });

  it('has-peak detects a hill piece crest; uses-brake detects brake', () => {
    const b = new TrackBuilder(start);
    b.add('hill');
    b.add('brake');
    const c = b.compile();
    const run: RunResult = {
      reachedGoal: true,
      maxGForce: 2,
      loopDetached: false,
      failure: null,
      finalV: 0,
      finalKE: 0,
      gateSpeeds: {},
      energyLost: 0,
      maxSpeed: 0,
      airtime: 0,
    };
    const lvl = baseLevel([{ kind: 'has-peak' }, { kind: 'uses-brake' }]);
    const st = evaluateRequirements(lvl, b, c, run);
    expect(st.every((s) => s.met)).toBe(true);
  });
});
