import { describe, it, expect } from 'vitest';
import { integrateBallistic } from '../../src/physics/ballistic';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import type { SimConfig } from '../../src/physics/types';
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

describe('ballistic phase via Simulation', () => {
  const cfg: SimConfig = { g: 9.8, mass: 1, mu: 0, drag: 0 };
  const flat = (): Track3D =>
    Track3D.analytic((p) => [p, 10, 0], 0, 50, 4000);

  it('cart leaving a horizontal ramp at the right speed lands in the catch zone', () => {
    const t = flat();
    // Horizontal launch from (20, 10) — falls to y=0.
    // 10 = 0.5·g·t²  ⇒  t = √(20/g);  x_range = v0 · t.
    const v0 = 10;
    const xRange = v0 * Math.sqrt(20 / cfg.g);
    const sim = new Simulation(t, cfg, 19, v0, {
      launchRamp: {
        sEnd: 20,
        pos: [20, 10, 0],
        dir: [1, 0, 0],
        catchPos: [20 + xRange, 0, 0],
        catchRadius: 1,
      },
    });
    for (let i = 0; i < 200000 && !sim.done; i++) sim.step(1 / 2000);
    expect(sim.done).toBe(true);
    expect(sim.ballistic).toBeDefined();
    expect(sim.failure).toBeNull();
    expect(sim.ballistic!.landingPos[1]).toBeCloseTo(0, 4);
    expect(sim.ballistic!.landingPos[0]).toBeCloseTo(20 + xRange, 0);
  });

  it('landing outside catch zone produces landed-outside-catch failure', () => {
    const t = flat();
    const sim = new Simulation(t, cfg, 19, 10, {
      launchRamp: {
        sEnd: 20,
        pos: [20, 10, 0],
        dir: [1, 0, 0],
        catchPos: [100, 0, 0], // far from the actual landing
        catchRadius: 1,
      },
    });
    for (let i = 0; i < 200000 && !sim.done; i++) sim.step(1 / 2000);
    expect(sim.done).toBe(true);
    expect(sim.failure).toBe('landed-outside-catch');
  });
});
