import { describe, it, expect } from 'vitest';
import {
  advanceStraight,
  sampleArc,
  type Frame,
} from '../../src/builder/frame';
import { norm, dot } from '../../src/physics/vec3';
import { TrackBuilder } from '../../src/builder/TrackBuilder';

const F0 = (): Frame => ({ pos: [0, 10, 0], dir: [1, 0, 0], up: [0, 1, 0] });

describe('builder frame', () => {
  it('straight preserves heading & up, advances position', () => {
    const f1 = advanceStraight(F0(), 5);
    expect(f1.pos[0]).toBeCloseTo(5, 9);
    expect(f1.pos[1]).toBeCloseTo(10, 9);
    expect(f1.dir).toEqual([1, 0, 0]);
    expect(f1.up).toEqual([0, 1, 0]);
  });

  it('pitch arc turns heading by the swept angle, up stays unit', () => {
    const f0: Frame = { pos: [0, 0, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const r = sampleArc(f0, 5, Math.PI / 2, 'pitch');
    expect(Math.abs(norm(r.end.up) - 1)).toBeLessThan(1e-9);
    expect(Math.abs(norm(r.end.dir) - 1)).toBeLessThan(1e-9);
    expect(dot(r.end.dir, f0.dir)).toBeCloseTo(0, 4); // turned ~90°
    expect(r.length).toBeCloseTo((Math.PI / 2) * 5, 1); // arc length = Rθ
  });

  it('full vertical loop (2π pitch) returns to original heading & up', () => {
    const f0: Frame = { pos: [0, 0, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const r = sampleArc(f0, 6, 2 * Math.PI, 'pitch');
    expect(dot(r.end.dir, f0.dir)).toBeCloseTo(1, 2);
    expect(dot(r.end.up, f0.up)).toBeCloseTo(1, 2);
  });

  it('up never flips sign across a loop (continuous frame)', () => {
    const f0: Frame = { pos: [0, 0, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const { ups } = sampleArc(f0, 6, 2 * Math.PI, 'pitch');
    for (let i = 1; i < ups.length; i++) {
      // adjacent up vectors rotate by a small step → dot stays well > 0
      expect(dot(ups[i - 1]!, ups[i]!)).toBeGreaterThan(0.9);
    }
  });

  it('roll tilts up about dir without moving the path', () => {
    const f0: Frame = { pos: [2, 3, 4], dir: [1, 0, 0], up: [0, 1, 0] };
    const r = sampleArc(f0, 1, Math.PI / 4, 'roll');
    expect(r.end.pos).toEqual([2, 3, 4]); // no translation
    expect(dot(r.end.dir, f0.dir)).toBeCloseTo(1, 9); // heading unchanged
    expect(dot(r.end.up, f0.up)).toBeCloseTo(Math.cos(Math.PI / 4), 4);
  });
});

describe('TrackBuilder.compile', () => {
  const start: Frame = { pos: [0, 5, 0], dir: [1, 0, 0], up: [0, 1, 0] };

  it('compiles start+straight+loop+straight+goal to a valid track', () => {
    const b = new TrackBuilder(start);
    b.add('straight'); // default length 20
    b.add('loop'); // default radius 6
    b.add('straight');
    b.ensureGoal();
    const c = b.compile();
    expect(c.controlPoints.length).toBeGreaterThan(10);
    expect(c.ups.length).toBe(c.controlPoints.length);
    // length ≈ 20 + 2π·6 + 20
    expect(c.length).toBeCloseTo(20 + 2 * Math.PI * 6 + 20, 0);
    expect(c.loopSpans.length).toBe(1);
    const [a, z] = c.loopSpans[0]!;
    expect(z - a).toBeCloseTo(2 * Math.PI * 6, 0);
  });

  it('appliedForceAt is 0 except inside a brake/booster span', () => {
    const b = new TrackBuilder(start);
    b.add('straight'); // 20 m
    b.add('booster'); // length 12, force +1200
    b.add('straight');
    const c = b.compile();
    expect(c.appliedForceAt(5)).toBe(0); // in first straight
    expect(c.appliedForceAt(26)).toBe(1200); // inside booster (20..32)
    expect(c.appliedForceAt(40)).toBe(0); // after booster
  });

  it('brake span carries a negative force', () => {
    const b = new TrackBuilder(start);
    b.add('brake');
    const c = b.compile();
    expect(c.appliedForceAt(6)).toBeLessThan(0);
  });

  it('upAt stays unit and continuous through a loop (no flip)', () => {
    const b = new TrackBuilder(start);
    b.add('straight');
    b.add('loop');
    b.add('straight');
    const c = b.compile();
    let prev = c.upAt(0);
    for (let s = 0; s <= c.length; s += c.length / 300) {
      const u = c.upAt(s);
      expect(Math.abs(norm(u) - 1)).toBeLessThan(1e-6);
      expect(dot(prev, u)).toBeGreaterThan(0.2); // never flips sign
      prev = u;
    }
  });

  it('removeLast keeps start and goal', () => {
    const b = new TrackBuilder(start);
    b.add('straight');
    b.add('curve');
    b.ensureGoal();
    b.removeLast();
    const kinds = b.list().map((p) => p.kind);
    expect(kinds[0]).toBe('start');
    expect(kinds[kinds.length - 1]).toBe('goal');
    expect(kinds).not.toContain('curve');
    expect(kinds).toContain('straight');
  });
});
