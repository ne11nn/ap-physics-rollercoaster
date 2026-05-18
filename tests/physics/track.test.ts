import { describe, it, expect } from 'vitest';
import { cross, dot, norm, unit } from '../../src/physics/vec3';
import { Track3D } from '../../src/physics/Track3D';

describe('vec3', () => {
  it('cross of x,y = z', () => expect(cross([1, 0, 0], [0, 1, 0])).toEqual([0, 0, 1]));
  it('unit normalizes', () => expect(norm(unit([3, 0, 4]))).toBeCloseTo(1, 12));
  it('dot orthogonal = 0', () => expect(dot([1, 0, 0], [0, 1, 0])).toBe(0));
});

describe('Track3D', () => {
  it('straight 45° ramp: tangent constant, kappa≈0', () => {
    const t = new Track3D([
      [0, 10, 0],
      [5, 5, 0],
      [10, 0, 0],
      [15, -5, 0],
    ]);
    const f = t.frameAt(t.length * 0.5);
    expect(f.kappa).toBeLessThan(1e-3);
    expect(Math.abs(f.T[1] / f.T[0])).toBeCloseTo(1, 2); // 45° => |Ty/Tx| = 1
  });

  it('circle of radius R has kappa≈1/R', () => {
    const R = 5;
    const pts: [number, number, number][] = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * 2 * Math.PI;
      pts.push([R * Math.cos(a), R * Math.sin(a) + R, 0]);
    }
    const t = new Track3D(pts, true);
    const f = t.frameAt(t.length * 0.5);
    expect(f.kappa).toBeCloseTo(1 / R, 1);
  });

  it('arc-length param: |dr/ds| ≈ 1', () => {
    const t = new Track3D([
      [0, 0, 0],
      [10, 5, 0],
      [20, 0, 0],
      [30, 5, 0],
    ]);
    const a = t.positionAt(2);
    const b = t.positionAt(2.001);
    const d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    expect(d / 0.001).toBeCloseTo(1, 2);
  });
});
