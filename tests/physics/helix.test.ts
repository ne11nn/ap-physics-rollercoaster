import { describe, it, expect } from 'vitest';
import { Track3D } from '../../src/physics/Track3D';

// GATE 6: a 3-D helical track. The car's position derived from arc length s
// must stay on the true analytic curve to within 1 mm over 100 traversals —
// i.e. the arc-length LUT inversion is accurate over a long 3-D curve and does
// not accumulate parametric drift.
//
// Helix: r(t) = (Rcos t, c·t, Rsin t),  c = pitch / 2π.
// For a helix |dr/dt| = sqrt(R² + c²) is constant, so the exact arc length is
// s = t·sqrt(R²+c²)  ⇒  t(s) = s / sqrt(R²+c²).
describe('Gate 6: helical-track parametric stability', () => {
  it('positionAt(s) stays within 1 mm of the analytic helix over 100 turns', () => {
    const R = 4;
    const pitch = 3;
    const c = pitch / (2 * Math.PI);
    const turns = 100;
    const tMax = turns * 2 * Math.PI;
    const helix = (t: number): [number, number, number] => [
      R * Math.cos(t),
      c * t,
      R * Math.sin(t),
    ];
    const track = Track3D.analytic(helix, 0, tMax, 200000);

    const speed = Math.sqrt(R * R + c * c); // |dr/dt|
    const exactLenPerT = speed;
    let maxErr = 0;
    const N = 4000;
    for (let i = 0; i <= N; i++) {
      const s = (track.length * i) / N;
      const p = track.positionAt(s);
      const tExpected = s / exactLenPerT;
      const e = helix(tExpected);
      const d = Math.hypot(p[0] - e[0], p[1] - e[1], p[2] - e[2]);
      maxErr = Math.max(maxErr, d);
    }
    expect(track.length).toBeCloseTo(tMax * speed, 2);
    expect(maxErr).toBeLessThan(1e-3); // < 1 mm
  });
});
