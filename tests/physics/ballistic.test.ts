import { describe, it, expect } from 'vitest';
import { integrateBallistic } from '../../src/physics/ballistic';
import type { Vec3 } from '../../src/physics/vec3';

describe('ballistic projectile', () => {
  it('45° launch at 14 m/s from y=10 lands at y=10, range = v²·sin(2θ)/g = 20 m', () => {
    const r0: Vec3 = [0, 10, 0];
    const v0Mag = 14;
    const theta = Math.PI / 4;
    const v0: Vec3 = [
      v0Mag * Math.cos(theta),
      v0Mag * Math.sin(theta),
      0,
    ];
    const result = integrateBallistic(r0, v0, 9.8, 10);
    expect(result.landed).toBe(true);
    expect(result.r[0]).toBeCloseTo(20, 0);
    expect(result.r[1]).toBeCloseTo(10, 0);
  });

  it('returns trajectory samples starting at r0', () => {
    const r0: Vec3 = [0, 5, 0];
    const v0: Vec3 = [10, 5, 0];
    const result = integrateBallistic(r0, v0, 9.8, 0);
    expect(result.samples.length).toBeGreaterThan(5);
    expect(result.samples[0]).toEqual(r0);
  });

  it('terminal velocity has correct vy at landing', () => {
    // Drop from 10m straight down: v_y(t) = -g*t; t_land = sqrt(2h/g)
    const r0: Vec3 = [0, 10, 0];
    const v0: Vec3 = [0, 0, 0];
    const g = 9.8;
    const result = integrateBallistic(r0, v0, g, 0);
    const tLand = Math.sqrt(20 / g);
    expect(result.t).toBeCloseTo(tLand, 4);
    expect(result.v[1]).toBeCloseTo(-g * tLand, 4);
  });
});
