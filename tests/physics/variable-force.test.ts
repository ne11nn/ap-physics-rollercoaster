import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import { budget } from '../../src/physics/energy';
import type { SimConfig } from '../../src/physics/types';
import {
  evalVariableForce,
  totalWork,
} from '../../src/builder/characterizations';

const cfg: SimConfig = { g: 9.8, mass: 1, mu: 0, drag: 0 };

// Drive the cart through a flat track containing a variable-force segment over
// s ∈ [pieceStart, pieceStart + L]. Returns ΔE (J) accumulated during the run,
// which should equal the closed-form ∫F·ds = totalWork(c).
function runVariableForce(
  shape: 'linear' | 'sinusoidal' | 'quadratic',
  F0: number,
  L: number,
  v0 = 5,
): { dE: number; expected: number } {
  const pieceStart = 10;
  const t = Track3D.analytic((p) => [p, 5, 0], 0, 100, 4000);
  const c = { kind: 'variable-force' as const, shape, F0, L };
  const sim = new Simulation(t, cfg, 0, v0, {
    appliedForce: (s) => evalVariableForce(c, s - pieceStart),
  });
  const E0 = budget(sim.state, t, cfg).total;
  for (let i = 0; i < 200000 && sim.state.s < pieceStart + L + 5; i++) {
    sim.step(1 / 2000);
  }
  const E1 = budget(sim.state, t, cfg).total;
  return { dE: E1 - E0, expected: totalWork(c) };
}

describe('variable force F(s) — closed-form work integrals', () => {
  it('linear: ΔE = F0·L/2', () => {
    const { dE, expected } = runVariableForce('linear', 50, 8);
    expect(expected).toBeCloseTo(200);
    expect(dE).toBeCloseTo(expected, 0);
  });

  it('sinusoidal: ΔE = 2·F0·L/π', () => {
    const { dE, expected } = runVariableForce('sinusoidal', 30, 10);
    expect(expected).toBeCloseTo((2 * 30 * 10) / Math.PI);
    expect(dE).toBeCloseTo(expected, 0);
  });

  it('quadratic: ΔE = 2·F0·L/3', () => {
    const { dE, expected } = runVariableForce('quadratic', 60, 6);
    expect(expected).toBeCloseTo((2 * 60 * 6) / 3);
    expect(dE).toBeCloseTo(expected, 0);
  });
});
