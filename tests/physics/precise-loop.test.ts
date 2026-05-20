import { describe, it, expect } from 'vitest';
import type { Frame } from '../../src/builder/frame';
import { TrackBuilder } from '../../src/builder/TrackBuilder';

// The precise-loop piece is a vertical loop with the radius set by the level
// designer. We verify:
//   1. Its arc length matches 2·π·ρ for the chosen radius.
//   2. CompiledTrack.loopSpans includes the precise-loop span.

describe('precise loop', () => {
  it('emits an arc of length 2·π·ρ for the chosen radius', () => {
    const f0: Frame = { pos: [0, 5, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const tb = new TrackBuilder(f0);
    tb.add('precise-loop');
    const idx = tb.list().findIndex((p) => p.kind === 'precise-loop');
    expect(idx).toBeGreaterThanOrEqual(0);
    tb.setCharacterization(idx, { kind: 'precise-loop', rho: 7 });
    // Mirror the level-loader convention: also write radius into params so
    // the piece's emit reads it.
    tb.setParam(idx, 'radius', 7);
    tb.ensureGoal();
    const c = tb.compile(1);

    expect(c.loopSpans.length).toBe(1);
    const [from, to] = c.loopSpans[0]!;
    expect(to - from).toBeCloseTo(2 * Math.PI * 7, 0);
  });

  it('uses the designer-locked radius regardless of default', () => {
    const f0: Frame = { pos: [0, 5, 0], dir: [1, 0, 0], up: [0, 1, 0] };
    const tb = new TrackBuilder(f0);
    tb.add('precise-loop');
    const idx = tb.list().findIndex((p) => p.kind === 'precise-loop');
    tb.setCharacterization(idx, { kind: 'precise-loop', rho: 10 });
    tb.setParam(idx, 'radius', 10);
    tb.ensureGoal();
    const c = tb.compile(1);
    const [from, to] = c.loopSpans[0]!;
    expect(to - from).toBeCloseTo(2 * Math.PI * 10, 0);
  });
});
