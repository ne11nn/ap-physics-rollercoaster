import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import { budget } from '../../src/physics/energy';
import type { SimConfig } from '../../src/physics/types';

// GATE 7: the integrator must be SYMPLECTIC. In a frictionless valley the car
// oscillates indefinitely; energy must stay in a bounded band and must NOT
// secularly drift (a linear regression of E vs t has ~zero slope). This is the
// test that fails for RK4 and is the reason the core uses Velocity Verlet.
//
// Circular valley: r(θ) = (R sinθ, R - R cosθ, 0), θ ∈ [-1.2, 1.2].
// θ=0 is the bottom (height 0); arc length s = R·(θ + 1.2).
describe('Gate 7: symplectic — bounded energy, no secular drift (120 s)', () => {
  it('energy band is tight and the E-vs-t regression slope ≈ 0', () => {
    const R = 10;
    const track = Track3D.analytic(
      (th) => [R * Math.sin(th), R - R * Math.cos(th), 0],
      -1.2,
      1.2,
      6000,
    );
    const cfg: SimConfig = { g: 9.8, mass: 1, mu: 0, drag: 0 };
    const s0 = R * (-0.8 + 1.2); // release from rest at θ = -0.8 (interior)
    const sim = new Simulation(track, cfg, s0, 0);

    const dt = 1 / 240;
    const steps = 120 * 240;
    const ts: number[] = [];
    const es: number[] = [];
    let lo = Infinity;
    let hi = -Infinity;
    for (let i = 0; i < steps; i++) {
      sim.step(dt);
      const E = budget(sim.state, track, cfg).total;
      ts.push(i * dt);
      es.push(E);
      lo = Math.min(lo, E);
      hi = Math.max(hi, E);
    }
    expect(sim.failure).toBe(null); // never ran off the arc

    const n = es.length;
    const meanE = es.reduce((a, b) => a + b, 0) / n;

    // (1) bounded band
    expect((hi - lo) / Math.abs(meanE)).toBeLessThan(1e-3);

    // (2) no secular drift: least-squares slope of E vs t ≈ 0
    const meanT = ts.reduce((a, b) => a + b, 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (let i = 0; i < n; i++) {
      const dx = ts[i]! - meanT;
      sxy += dx * (es[i]! - meanE);
      sxx += dx * dx;
    }
    const slope = sxy / sxx; // J per second
    const relDriftOverRun = (Math.abs(slope) * (steps * dt)) / Math.abs(meanE);
    expect(relDriftOverRun).toBeLessThan(1e-4);
  });
});
