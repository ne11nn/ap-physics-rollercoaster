import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import type { SimConfig } from '../../src/physics/types';

const cfg: SimConfig = { g: 9.8, mass: 1, mu: 0, drag: 0 };

describe('speed gates', () => {
  it('samples cart speed at each gate the first time it crosses', () => {
    const t = Track3D.analytic((p) => [p, 5, 0], 0, 100, 4000);
    const sim = new Simulation(t, cfg, 0, 15, {
      gates: [
        { s: 20, gateId: 'g1' },
        { s: 50, gateId: 'g2' },
      ],
    });
    for (let i = 0; i < 200000 && sim.state.s < 60; i++) sim.step(1 / 2000);
    // Flat, frictionless track: v stays at 15 m/s throughout.
    expect(sim.gateSpeeds.g1).toBeCloseTo(15, 1);
    expect(sim.gateSpeeds.g2).toBeCloseTo(15, 1);
  });

  it('a gate not yet reached has no entry', () => {
    const t = Track3D.analytic((p) => [p, 5, 0], 0, 100, 4000);
    const sim = new Simulation(t, cfg, 0, 5, {
      gates: [{ s: 90, gateId: 'far' }],
    });
    for (let i = 0; i < 4000; i++) sim.step(1 / 2000);
    expect(sim.gateSpeeds.far).toBeUndefined();
  });

  it('fires each gate exactly once even if the cart oscillates past it', () => {
    // Cart climbs a hill, stalls, comes back — but should not record gate
    // speed a second time.
    const t = Track3D.analytic(
      (p) => [p, 5 + 0.1 * (p - 20) ** 2, 0],
      0,
      40,
      4000,
    );
    const sim = new Simulation(t, cfg, 0, 5, {
      gates: [{ s: 10, gateId: 'once' }],
    });
    let firstV: number | undefined;
    for (let i = 0; i < 200000 && !sim.done; i++) {
      sim.step(1 / 2000);
      if (firstV === undefined && sim.gateSpeeds.once !== undefined) {
        firstV = sim.gateSpeeds.once;
      }
    }
    expect(firstV).toBeDefined();
    // Even if the cart reversed and passed s=10 again, gateSpeeds.once stays
    // at the first crossing's value.
    expect(sim.gateSpeeds.once).toBeCloseTo(firstV!, 5);
  });
});
