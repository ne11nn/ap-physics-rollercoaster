import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import type { SimConfig } from '../../src/physics/types';

const cfg: SimConfig = { g: 9.8, mass: 1, mu: 0, drag: 0 };

describe('friction zone', () => {
  it('on a flat track, eThermal gained = μ·m·g·L over a zone of length L', () => {
    const t = Track3D.analytic((p) => [p, 5, 0], 0, 100, 4000);
    const mu = 0.25;
    const L = 10;
    const from = 20;
    const to = from + L;
    const sim = new Simulation(t, cfg, 0, 8, {
      muOverride: (s) => (s >= from && s <= to ? mu : null),
    });
    for (
      let i = 0;
      i < 200000 && sim.state.s < to + 5 && sim.state.v > 0.01;
      i++
    ) {
      sim.step(1 / 2000);
    }
    const expected = mu * cfg.mass * cfg.g * L; // 0.25 · 1 · 9.8 · 10 = 24.5 J
    // eThermal accumulates ∫|f|·ds; for a flat zone with cfg.mu=0 outside,
    // all of it comes from the friction zone.
    expect(sim.state.eThermal).toBeCloseTo(expected, 0);
  });

  it('without a muOverride, behaviour matches the constant-mu baseline', () => {
    const t = Track3D.analytic((p) => [p, 5, 0], 0, 100, 4000);
    // Baseline: cfg.mu=0, no override → no friction loss anywhere.
    const sim = new Simulation(t, cfg, 0, 8);
    for (let i = 0; i < 20000 && sim.state.s < 60; i++) sim.step(1 / 2000);
    expect(sim.state.eThermal).toBeCloseTo(0, 5);
  });

  it('muOverride returning null falls back to cfg.mu (= 0 here)', () => {
    const t = Track3D.analytic((p) => [p, 5, 0], 0, 100, 4000);
    const sim = new Simulation(t, cfg, 0, 8, { muOverride: () => null });
    for (let i = 0; i < 20000 && sim.state.s < 60; i++) sim.step(1 / 2000);
    expect(sim.state.eThermal).toBeCloseTo(0, 5);
  });
});
