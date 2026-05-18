import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import type { SimConfig } from '../../src/physics/types';

// GATE 3: flat track, μ=0.1 — measured deceleration equals μg within tolerance.
// Flat ⇒ κ=0, N_y=1 ⇒ |N| = mg ⇒ a_fric = μg = 0.98 m/s².
describe('Gate 3: flat-track friction deceleration = μg', () => {
  it('deceleration ≈ μg within 0.5%', () => {
    const track = Track3D.analytic((p) => [p, 5, 0], 0, 2000, 4000);
    const cfg: SimConfig = { g: 9.8, mass: 1, mu: 0.1, drag: 0 };
    const v0 = 30;
    const sim = new Simulation(track, cfg, 0, v0);
    const dt = 1 / 2000;
    const tMeasure = 5; // seconds, well before the car stops (~30.6 s)
    const steps = Math.round(tMeasure / dt);
    for (let i = 0; i < steps; i++) sim.step(dt);
    const decel = (v0 - sim.state.v) / tMeasure;
    expect(decel).toBeCloseTo(0.98, 2); // μg = 0.98, within 0.01
    expect(Math.abs(decel - 0.98) / 0.98).toBeLessThan(5e-3);
  });
});
