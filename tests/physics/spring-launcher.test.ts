import { describe, it, expect } from 'vitest';
import type { Frame } from '../../src/builder/frame';
import { TrackBuilder } from '../../src/builder/TrackBuilder';

describe('spring launcher', () => {
  it('v0 = x * sqrt(k/m), so KE_launch = (1/2) * k * x^2', () => {
    const f0: Frame = { pos: [0, 5, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const tb = new TrackBuilder(f0);
    tb.add('spring-launcher');
    const idx = tb
      .list()
      .findIndex((p) => p.kind === 'spring-launcher');
    expect(idx).toBeGreaterThanOrEqual(0);
    tb.setCharacterization(idx, {
      kind: 'spring-launcher',
      k: 200,
      xMax: 1,
    });
    tb.setParam(idx, 'compression', 0.4);
    tb.add('straight');
    tb.ensureGoal();

    const mass = 2;
    const c = tb.compile(mass);
    expect(c.springLauncher).toBeDefined();
    const sl = c.springLauncher!;
    expect(sl.k).toBe(200);
    expect(sl.x).toBeCloseTo(0.4);
    // v0 = 0.4 * sqrt(200/2) = 0.4 * 10 = 4 m/s
    expect(sl.v0).toBeCloseTo(4);
    // KE = 0.5 * m * v0^2 = 16 J; also equal to 0.5 * k * x^2.
    const KE = 0.5 * mass * sl.v0 * sl.v0;
    expect(KE).toBeCloseTo(16);
    expect(KE).toBeCloseTo(0.5 * 200 * 0.4 ** 2);
  });

  it('without a characterization, springLauncher is undefined', () => {
    const f0: Frame = { pos: [0, 5, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const tb = new TrackBuilder(f0);
    tb.add('straight');
    tb.ensureGoal();
    const c = tb.compile(1);
    expect(c.springLauncher).toBeUndefined();
  });
});
