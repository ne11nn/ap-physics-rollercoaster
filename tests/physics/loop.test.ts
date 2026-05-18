import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import { normalForceMag } from '../../src/physics/forces';
import type { SimConfig } from '../../src/physics/types';

// A pure vertical circular loop, radius R, in the x-y plane. The car enters at
// the bottom (θ≈0) with the speed it would have after descending from release
// height H on a frictionless lead-in: v0 = sqrt(2 g H). This isolates the loop
// physics exactly. param = θ ∈ [0, 2π]; r(θ) = (R sinθ, R - R cosθ, 0):
//   θ=0    bottom  (0, 0)
//   θ=π    top     (0, 2R)
//   θ=2π   bottom  (back)
const R = 5;
const G = 9.8;
const loopTrack = () =>
  Track3D.analytic(
    (th) => [R * Math.sin(th), R - R * Math.cos(th), 0],
    0,
    2 * Math.PI,
    6000,
  );

interface RunOut {
  completed: boolean;
  failure: string | null;
  minTopN: number; // smallest |N| seen while in the top region (θ near π)
}

function runLoop(H: number): RunOut {
  const track = loopTrack();
  const cfg: SimConfig = { g: G, mass: 1, mu: 0, drag: 0 };
  const v0 = Math.sqrt(2 * G * H);
  const sim = new Simulation(track, cfg, 1e-6, v0, {
    loopRegion: () => true,
    goalS: track.length - 1e-3,
  });
  const dt = 1 / 4000;
  let minTopN = Infinity;
  for (let i = 0; i < 200000 && !sim.done; i++) {
    const r = sim.step(dt);
    // top region: within ±0.25 rad of θ=π  (s = Rθ)
    const theta = sim.state.s / R;
    if (Math.abs(theta - Math.PI) < 0.25) {
      minTopN = Math.min(minTopN, r.normalForce);
    }
  }
  const completed = sim.failure === null && sim.state.s >= track.length - 1e-2;
  return { completed, failure: sim.failure, minTopN };
}

describe('Gate 2: vertical loop completion threshold (ρ=5 m)', () => {
  it('release h=12.5 m completes the loop', () => {
    const out = runLoop(12.5);
    expect(out.failure).toBe(null);
    expect(out.completed).toBe(true);
  });
  it('release h=12.4 m fails at the top with loop-top-detach', () => {
    const out = runLoop(12.4);
    expect(out.failure).toBe('loop-top-detach');
    expect(out.completed).toBe(false);
  });
  it('the critical release height is ≈ 2.5R = 12.5 m', () => {
    // Bisection on completion ∈ [12.0, 13.0]
    let lo = 12.0;
    let hi = 13.0;
    for (let k = 0; k < 22; k++) {
      const mid = (lo + hi) / 2;
      if (runLoop(mid).completed) hi = mid;
      else lo = mid;
    }
    expect((lo + hi) / 2).toBeCloseTo(2.5 * R, 1); // within 0.05 m
  });
});

describe('Gate 5: loop-top normal force → 0 as v_top → √(gρ)', () => {
  it('|N| at the top shrinks toward 0 at the critical height and grows with H', () => {
    const nCrit = runLoop(12.5).minTopN; // ~ critical: N_top → 0
    const nHi = runLoop(20).minTopN; // well above critical: N_top large
    expect(nCrit).toBeLessThan(0.5); // newtons, mass=1
    expect(nHi).toBeGreaterThan(nCrit + 5);
    // monotone increasing in H
    const seq = [12.6, 14, 16, 18, 20].map((h) => runLoop(h).minTopN);
    for (let i = 1; i < seq.length; i++) {
      expect(seq[i]!).toBeGreaterThan(seq[i - 1]!);
    }
  });
});

// Direct analytic check that normalForceMag collapses at the loop top when
// v_top^2 = gρ (independent of the integrator).
describe('Gate 5 (analytic): N(top) = 0 exactly at v_top² = gρ', () => {
  it('normalForceMag ≈ 0 at θ=π with v² = gR', () => {
    const track = loopTrack();
    const cfg: SimConfig = { g: G, mass: 1, mu: 0, drag: 0 };
    const sTop = R * Math.PI;
    const frame = track.frameAt(sTop);
    const vTop = Math.sqrt(G * R);
    expect(normalForceMag(frame, vTop, cfg)).toBeLessThan(1e-2);
  });
});
