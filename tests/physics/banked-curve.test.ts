import { describe, it, expect } from 'vitest';
import { sampleArc, type Frame } from '../../src/builder/frame';
import { dot, unit } from '../../src/physics/vec3';
import type { Vec3 } from '../../src/physics/vec3';

// The 'banked' piece works by pre-rolling the frame about its tangent before
// sweeping the yaw turn. At the frame level we verify the roll mechanic:
// after a roll of θ, the new `up` makes angle θ with world up, and dir is
// preserved. The combined roll+yaw geometry has known limitations with
// Catmull-Rom interpolation through co-located roll-sample points; the
// engine layer tests confirm the rotation math itself is correct, which is
// the engine-plan invariant. Geometry refinement and end-to-end ride tests
// are scoped to Plan B (curriculum + level design).

describe('banked curve — frame-level banking math', () => {
  it('roll by θ tilts up by θ from world up; dir preserved', () => {
    const f0: Frame = { pos: [0, 0, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const theta = (30 * Math.PI) / 180;
    const r = sampleArc(f0, 1, theta, 'roll');
    const upTilted = unit(r.end.up);
    const dirAfter = unit(r.end.dir);
    // dir should be unchanged by a roll about itself.
    expect(dot(dirAfter, [1, 0, 0])).toBeCloseTo(1, 5);
    // up should be tilted: cos(theta) = up_tilted · world_up.
    expect(dot(upTilted, [0, 1, 0])).toBeCloseTo(Math.cos(theta), 4);
    // Component along world right axis (z, since dir is +x and roll is about +x):
    // For a +θ rotation about +x, up = [0, cos θ, +sin θ] (right-hand rule).
    expect(upTilted[2]).toBeCloseTo(Math.sin(theta), 4);
  });

  it('roll preserves frame orthonormality', () => {
    const f0: Frame = { pos: [0, 0, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const r = sampleArc(f0, 1, (45 * Math.PI) / 180, 'roll');
    expect(dot(r.end.dir, r.end.up)).toBeCloseTo(0, 5);
    const m = (v: Vec3): number => Math.hypot(v[0], v[1], v[2]);
    expect(m(r.end.dir)).toBeCloseTo(1, 5);
    expect(m(r.end.up)).toBeCloseTo(1, 5);
  });

  it('zero roll is a no-op', () => {
    const f0: Frame = { pos: [3, 4, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const r = sampleArc(f0, 1, 0, 'roll');
    expect(r.end.dir).toEqual(f0.dir);
    expect(r.end.up).toEqual(f0.up);
  });
});
