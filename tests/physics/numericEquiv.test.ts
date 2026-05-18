import { describe, it, expect } from 'vitest';
import { equivalent, parseExpr } from '../../src/ui/numericEquiv';

// The symbolic gate must accept any algebraically-equivalent derivation while
// rejecting wrong answers and never throwing on garbage input. These tests pin
// that contract: parse-level behaviour plus the random-sample equivalence used
// by the gate itself.

describe('parseExpr — safe parsing without eval', () => {
  it('evaluates basic arithmetic with precedence', () => {
    const f = parseExpr('1 + 2 * 3 ^ 2', []);
    expect(f({})).toBeCloseTo(19, 12);
  });

  it('handles parentheses and unary minus', () => {
    const f = parseExpr('-(3 - 5) * 2', []);
    expect(f({})).toBeCloseTo(4, 12);
  });

  it('resolves variables and the pi / e constants', () => {
    const f = parseExpr('2 * pi * r', ['r']);
    expect(f({ r: 3 })).toBeCloseTo(2 * Math.PI * 3, 12);
    const g = parseExpr('e ^ 1', []);
    expect(g({})).toBeCloseTo(Math.E, 12);
  });

  it('supports sqrt, sin, cos, abs', () => {
    expect(parseExpr('sqrt(g * rho)', ['g', 'rho'])({ g: 4, rho: 9 })).toBeCloseTo(
      6,
      12,
    );
    expect(parseExpr('abs(-7)', [])({})).toBeCloseTo(7, 12);
    expect(parseExpr('sin(0) + cos(0)', [])({})).toBeCloseTo(1, 12);
  });

  it('is whitespace-insensitive', () => {
    const a = parseExpr('g*h*2', ['g', 'h']);
    const b = parseExpr('  g  *  h  *  2 ', ['g', 'h']);
    expect(a({ g: 5, h: 4 })).toBeCloseTo(b({ g: 5, h: 4 }), 12);
  });

  it('throws on malformed input', () => {
    expect(() => parseExpr('g * * h', ['g', 'h'])).toThrow();
    expect(() => parseExpr('(g + h', ['g', 'h'])).toThrow();
    expect(() => parseExpr('g + )', ['g'])).toThrow();
    expect(() => parseExpr('', [])).toThrow();
    expect(() => parseExpr('unknownVar + 1', [])).toThrow();
  });
});

describe('equivalent — numeric equivalence across random samples', () => {
  const ranges: Record<string, [number, number]> = {
    g: [1, 30],
    rho: [1, 20],
    h: [1, 50],
  };

  it('accepts equivalent forms of a square root', () => {
    const canonical = (v: Record<string, number>) =>
      Math.sqrt((v.g as number) * (v.rho as number));
    expect(equivalent('sqrt(g*rho)', canonical, ranges)).toBe(true);
    expect(equivalent('(g*rho)^0.5', canonical, ranges)).toBe(true);
    expect(equivalent('(g*rho)^(1/2)', canonical, ranges)).toBe(true);
  });

  it('accepts algebraic rearrangements', () => {
    const canonical = (v: Record<string, number>) =>
      2 * (v.g as number) * (v.h as number);
    expect(equivalent('2*g*h', canonical, ranges)).toBe(true);
    expect(equivalent('g*h*2', canonical, ranges)).toBe(true);
    expect(equivalent('h*2*g', canonical, ranges)).toBe(true);
  });

  it('rejects a non-equivalent expression', () => {
    const canonical = (v: Record<string, number>) =>
      Math.sqrt((v.g as number) * (v.rho as number));
    expect(equivalent('sqrt(g*rho)', canonical, ranges)).toBe(true);
    expect(equivalent('g*rho', canonical, ranges)).toBe(false);
    expect(equivalent('sqrt(g) * rho', canonical, ranges)).toBe(false);
  });

  it('returns false (no throw) on malformed input', () => {
    const canonical = (v: Record<string, number>) => v.g as number;
    expect(() => equivalent('g * * 2', canonical, ranges)).not.toThrow();
    expect(equivalent('g * * 2', canonical, ranges)).toBe(false);
    expect(equivalent('((g', canonical, ranges)).toBe(false);
    expect(equivalent('g + bogusVar', canonical, ranges)).toBe(false);
    expect(equivalent('', canonical, ranges)).toBe(false);
  });

  it('handles the pi constant in a derivation', () => {
    const canonical = (v: Record<string, number>) =>
      Math.PI * (v.h as number) * (v.h as number);
    expect(equivalent('pi * h^2', canonical, ranges)).toBe(true);
    expect(equivalent('pi * h * h', canonical, ranges)).toBe(true);
    expect(equivalent('3 * h^2', canonical, ranges)).toBe(false);
  });

  it('handles a canonical value of ~0 with absolute tolerance', () => {
    // sin(g) - sin(g) is identically zero; the checker must use absolute
    // tolerance rather than dividing by ~0.
    const canonical = (_v: Record<string, number>) => 0;
    expect(equivalent('sin(g) - sin(g)', canonical, ranges)).toBe(true);
    expect(equivalent('g - g', canonical, ranges)).toBe(true);
    expect(equivalent('g * 0', canonical, ranges)).toBe(true);
    expect(equivalent('h', canonical, ranges)).toBe(false);
  });
});
