import { describe, it, expect } from 'vitest';
import {
  checkPart,
  givensEnv,
  varRangesFromGivens,
  evaluateConfirm,
  type ConfirmSpec,
} from '../../src/levels/frq';

const givens = [
  { sym: 'R', label: 'loop radius', unit: 'm', value: 8, range: [4, 12] as [number, number], editable: true },
  { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10] as [number, number], editable: false },
];

describe('frq helpers', () => {
  it('builds an env from given values', () => {
    expect(givensEnv(givens)).toEqual({ R: 8, g: 9.8 });
  });
  it('builds sampling ranges from givens', () => {
    expect(varRangesFromGivens(givens)).toEqual({ R: [4, 12], g: [9, 10] });
  });
  it('grades a correct symbolic answer and rejects a wrong one', () => {
    const part = {
      id: 'c', kind: 'symbolic' as const, prompt: 'h_min', points: 4, solution: 'h=2.5R',
      canonical: (v: Record<string, number>) => 2.5 * v.R!, sampleHint: 'in terms of R',
    };
    expect(checkPart(part, '2.5*R', givens)).toBe(true);
    expect(checkPart(part, '2*R', givens)).toBe(false);
  });
  it('grades a numeric answer within tolerance', () => {
    const part = {
      id: 'd', kind: 'numeric' as const, prompt: 'h_min value', points: 2, solution: '20 m',
      canonical: (v: Record<string, number>) => 2.5 * v.R!, tolerance: 0.5, unit: 'm',
    };
    expect(checkPart(part, '20', givens)).toBe(true);   // 2.5*8 = 20
    expect(checkPart(part, '20.4', givens)).toBe(true);
    expect(checkPart(part, '22', givens)).toBe(false);
  });
  it('grades a choice answer', () => {
    const part = {
      id: 'a', kind: 'choice' as const, prompt: 'direction', points: 2, solution: 'down-left',
      choices: ['up', 'down and toward center', 'toward center'], correct: 1,
    };
    expect(checkPart(part, 1, givens)).toBe(true);
    expect(checkPart(part, 0, givens)).toBe(false);
  });
});

describe('evaluateConfirm', () => {
  const cGivens = [
    { sym: 'g', label: 'gravity', unit: 'm/s^2', value: 9.8, range: [9, 10] as [number, number], editable: false },
    { sym: 'R', label: 'radius', unit: 'm', value: 8, range: [4, 12] as [number, number], editable: true },
  ];
  const confirm: ConfirmSpec = {
    partId: 'b', measure: 'speed-at-gate', gateId: 'top',
    canonical: (e) => Math.sqrt(e.g! * e.R!), tolerance: 0.5,
  };
  it('passes when the measured value matches the derived value', () => {
    const truth = Math.sqrt(9.8 * 8);
    expect(evaluateConfirm(confirm, cGivens, truth).met).toBe(true);
    expect(evaluateConfirm(confirm, cGivens, truth + 0.3).met).toBe(true);
    expect(evaluateConfirm(confirm, cGivens, truth + 2).met).toBe(false);
  });
  it('uses run-supplied extras (release height) when present', () => {
    const c2: ConfirmSpec = {
      partId: 'b', measure: 'final-velocity',
      canonical: (e) => Math.sqrt(2 * e.g! * (e.h! - 2 * e.R!)), tolerance: 0.5,
    };
    const h = 20;
    const truth = Math.sqrt(2 * 9.8 * (h - 16));
    expect(evaluateConfirm(c2, cGivens, truth, { h }).met).toBe(true);
  });
});
