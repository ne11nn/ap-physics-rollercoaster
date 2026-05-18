import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import { budget } from '../../src/physics/energy';
import type { SimConfig } from '../../src/physics/types';

// Brake/booster pieces add a non-conservative tangential force. The closed sum
// KE+PE+eThermal must change by EXACTLY the work done by that force, ∫F·ds,
// and behaviour with no applied force must be unchanged (7 gates regression).
describe('applied force (brake / booster)', () => {
  const cfg: SimConfig = { g: 9.8, mass: 1, mu: 0, drag: 0 };
  const flat = () => Track3D.analytic((p) => [p, 5, 0], 0, 400, 4000);

  it('booster over s∈[10,30] adds energy = F·Δs = 8·20 = 160 J', () => {
    const t = flat();
    const sim = new Simulation(t, cfg, 0, 5, {
      appliedForce: (s) => (s >= 10 && s <= 30 ? 8 : 0),
    });
    const E0 = budget(sim.state, t, cfg).total;
    for (let i = 0; i < 120000 && sim.state.s < 60; i++) sim.step(1 / 2000);
    const E1 = budget(sim.state, t, cfg).total;
    expect(E1 - E0).toBeCloseTo(160, 0);
  });

  it('brake over s∈[10,30] removes energy = |F|·Δs = 12·20 = 240 J', () => {
    const t = flat();
    const sim = new Simulation(t, cfg, 0, 30, {
      appliedForce: (s) => (s >= 10 && s <= 30 ? -12 : 0),
    });
    const E0 = budget(sim.state, t, cfg).total;
    for (let i = 0; i < 120000 && sim.state.s < 60 && sim.state.v > 0.01; i++)
      sim.step(1 / 2000);
    const E1 = budget(sim.state, t, cfg).total;
    expect(E0 - E1).toBeCloseTo(240, 0);
  });

  it('no appliedForce → energy exactly conserved (gate regression)', () => {
    const t = flat();
    const sim = new Simulation(t, cfg, 0, 12);
    const E0 = budget(sim.state, t, cfg).total;
    let maxRel = 0;
    for (let i = 0; i < 20000 && sim.state.s < 60; i++) {
      sim.step(1 / 2000);
      const E = budget(sim.state, t, cfg).total;
      maxRel = Math.max(maxRel, Math.abs(E - E0) / Math.abs(E0));
    }
    expect(maxRel).toBeLessThan(1e-4);
  });
});
