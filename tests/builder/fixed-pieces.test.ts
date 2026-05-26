import { describe, it, expect } from 'vitest';
import { TrackBuilder } from '../../src/builder/TrackBuilder';
import type { Frame } from '../../src/builder/frame';

const F: Frame = { pos: [0, 10, 0], dir: [1, 0, 0], up: [0, 1, 0] };

describe('TrackBuilder fixed pieces', () => {
  it('seeds fixedPre after start and fixedPost before goal, marked locked', () => {
    const b = new TrackBuilder(F, {
      fixedPre: [{ kind: 'spring-launcher', playerEditable: ['compression'] }],
      fixedPost: [{ kind: 'friction-zone', params: { length: 8, mu: 0.3 } }],
    });
    const kinds = b.list().map((p) => p.kind);
    expect(kinds[0]).toBe('start');
    expect(kinds[1]).toBe('spring-launcher');
    expect(kinds[kinds.length - 1]).toBe('friction-zone');
    expect(b.list()[1]!.locked).toBe(true);
    expect(b.list()[1]!.editableKeys).toEqual(['compression']);
  });

  it('add() inserts player pieces between fixedPre and fixedPost', () => {
    const b = new TrackBuilder(F, {
      fixedPre: [{ kind: 'spring-launcher' }],
      fixedPost: [{ kind: 'friction-zone' }],
    });
    b.add('slope');
    b.add('straight');
    const kinds = b.list().map((p) => p.kind);
    expect(kinds).toEqual(['start', 'spring-launcher', 'slope', 'straight', 'friction-zone']);
  });

  it('add() returns the inserted index', () => {
    const b = new TrackBuilder(F, { fixedPost: [{ kind: 'friction-zone' }] });
    const i = b.add('slope');
    expect(b.list()[i]!.kind).toBe('slope');
  });

  it('removeAt / removeLast never removes a locked piece', () => {
    const b = new TrackBuilder(F, { fixedPost: [{ kind: 'friction-zone' }] });
    b.add('slope');
    b.removeAt(b.list().findIndex((p) => p.kind === 'friction-zone'));
    expect(b.list().some((p) => p.kind === 'friction-zone')).toBe(true);
    b.removeLast();
    expect(b.list().some((p) => p.kind === 'slope')).toBe(false);
    expect(b.list().some((p) => p.kind === 'friction-zone')).toBe(true);
  });

  it('count() excludes locked pieces and markers', () => {
    const b = new TrackBuilder(F, { fixedPost: [{ kind: 'friction-zone' }] });
    b.add('slope');
    expect(b.count()).toBe(1);
  });

  it('isLocked reports locked indices', () => {
    const b = new TrackBuilder(F, { fixedPre: [{ kind: 'spring-launcher' }] });
    b.add('slope');
    expect(b.isLocked(1)).toBe(true);
    expect(b.isLocked(2)).toBe(false);
  });

  it('still works with no opts (back-compat)', () => {
    const b = new TrackBuilder(F);
    const i = b.add('slope');
    expect(b.list().map((p) => p.kind)).toEqual(['start', 'slope']);
    expect(i).toBe(1);
  });
});
