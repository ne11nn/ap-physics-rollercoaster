import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import { budget } from '../../src/physics/energy';
import type { SimConfig } from '../../src/physics/types';

// GATE 1: frictionless straight 45° ramp — total mechanical energy conserved
// to better than 0.01% over 10 s. (Verlet integrates a linear potential
// essentially exactly, so this is a strong pass and a sanity floor.)
describe('Gate 1: frictionless 45° ramp energy conservation', () => {
  it('|ΔE|/E0 < 1e-4 over 10 s', () => {
    const H = 600;
    // Arc-length-parameterized 45° descending line: |dr/dp| = 1 so s = p.
    const track = Track3D.analytic(
      (p) => [p / Math.SQRT2, H - p / Math.SQRT2, 0],
      0,
      800,
      8000,
    );
    const cfg: SimConfig = { g: 9.8, mass: 1, mu: 0, drag: 0 };
    const sim = new Simulation(track, cfg, 0, 0);
    const E0 = budget(sim.state, track, cfg).total;
    let maxRel = 0;
    const dt = 1 / 600;
    for (let i = 0; i < 6000; i++) {
      sim.step(dt);
      const E = budget(sim.state, track, cfg).total;
      maxRel = Math.max(maxRel, Math.abs(E - E0) / Math.abs(E0));
    }
    expect(maxRel).toBeLessThan(1e-4);
  });
});
