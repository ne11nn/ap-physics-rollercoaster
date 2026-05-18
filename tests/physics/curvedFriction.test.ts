import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import { budget } from '../../src/physics/energy';
import { normalForceMag } from '../../src/physics/forces';
import type { SimConfig } from '../../src/physics/types';

// GATE 4: friction work on a CURVED path must be the path integral ∫μ|N| ds,
// NOT μ m g Δx_horizontal (the explicit anti-requirement). Quarter-pipe arc,
// radius R, car slides from near-rest at the top to the bottom.
//   r(θ) = (R sinθ, R cosθ, 0),  θ ∈ [0, π/2]   (s = Rθ)
//   θ=0 top (height R), θ=π/2 bottom (height 0)
describe('Gate 4: path-integral friction on a curved arc', () => {
  const R = 10;
  const G = 9.8;
  const MU = 0.15;
  const M = 1;

  it('closed energy accounting holds, eThermal = ∫μ|N|ds, and ≠ μmgΔx', () => {
    const track = Track3D.analytic(
      (th) => [R * Math.sin(th), R * Math.cos(th), 0],
      0,
      Math.PI / 2,
      6000,
    );
    const cfg: SimConfig = { g: G, mass: M, mu: MU, drag: 0 };
    const th0 = 0.05;
    const s0 = R * th0;
    const sim = new Simulation(track, cfg, s0, 0);
    const E0 = budget(sim.state, track, cfg).total;

    const sHist: number[] = [sim.state.s];
    const vHist: number[] = [sim.state.v];
    let maxRel = 0;
    const dt = 1 / 4000;
    for (let i = 0; i < 200000 && !sim.done; i++) {
      sim.step(dt);
      sHist.push(sim.state.s);
      vHist.push(sim.state.v);
      const E = budget(sim.state, track, cfg).total;
      maxRel = Math.max(maxRel, Math.abs(E - E0) / Math.abs(E0));
    }

    // (1) Closed accounting: KE+PE+E_thermal conserved.
    expect(maxRel).toBeLessThan(2e-3);

    // (2) Independent recomputation of the path integral ∫ μ|N| ds from the
    // recorded trajectory (trapezoid), compared to the sim's accumulated heat.
    let integral = 0;
    for (let i = 1; i < sHist.length; i++) {
      const sA = sHist[i - 1]!;
      const sB = sHist[i]!;
      const vA = vHist[i - 1]!;
      const vB = vHist[i]!;
      const nA = normalForceMag(track.frameAt(sA), vA, cfg);
      const nB = normalForceMag(track.frameAt(sB), vB, cfg);
      integral += MU * 0.5 * (nA + nB) * Math.abs(sB - sA);
    }
    const eThermal = sim.state.eThermal;
    expect(Math.abs(eThermal - integral) / integral).toBeLessThan(1.5e-2);

    // (3) Negative control: the FORBIDDEN flat-ground formula μ m g Δx must be
    // materially different from the correct path integral.
    const dxHoriz = Math.abs(
      track.positionAt(sim.state.s)[0] - track.positionAt(s0)[0],
    );
    const wrong = MU * M * G * dxHoriz;
    expect(Math.abs(eThermal - wrong) / eThermal).toBeGreaterThan(0.05);
    expect(eThermal).toBeGreaterThan(0);
  });
});
