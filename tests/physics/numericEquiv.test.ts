import { describe, it, expect } from 'vitest';
import { equivalent, parseExpr, exprToLatex } from '../../src/ui/numericEquiv';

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

describe('implicit multiplication — adjacent atoms multiply', () => {
  it('multiplies a coefficient and a variable written together (2H = 2*H)', () => {
    expect(parseExpr('2H', ['H'])({ H: 5 })).toBeCloseTo(10, 12);
    expect(parseExpr('2.5R', ['R'])({ R: 4 })).toBeCloseTo(10, 12);
    expect(parseExpr('2H', ['H'])({ H: 5 })).toBeCloseTo(
      parseExpr('2*H', ['H'])({ H: 5 }),
      12,
    );
  });

  it('handles paren adjacency: 2(H), (2)(H), H(D), (g)(h)', () => {
    expect(parseExpr('2(H)', ['H'])({ H: 5 })).toBeCloseTo(10, 12);
    expect(parseExpr('(2)(H)', ['H'])({ H: 5 })).toBeCloseTo(10, 12);
    expect(parseExpr('H(D)', ['H', 'D'])({ H: 3, D: 4 })).toBeCloseTo(12, 12);
    expect(parseExpr('(g)(h)', ['g', 'h'])({ g: 3, h: 4 })).toBeCloseTo(12, 12);
  });

  it('reads a run of single-letter variables as a product (mgh = m*g*h)', () => {
    expect(parseExpr('mgh', ['m', 'g', 'h'])({ m: 2, g: 3, h: 4 })).toBeCloseTo(24, 12);
    expect(parseExpr('2gH', ['g', 'H'])({ g: 3, H: 4 })).toBeCloseTo(24, 12);
    expect(parseExpr('5mgR', ['m', 'g', 'R'])({ m: 1, g: 2, R: 3 })).toBeCloseTo(30, 12);
  });

  it('multiplies space-separated atoms (D sqrt(...), m g s)', () => {
    expect(parseExpr('D sqrt(g)', ['D', 'g'])({ D: 3, g: 16 })).toBeCloseTo(12, 12);
    expect(parseExpr('m g s', ['m', 'g', 's'])({ m: 2, g: 3, s: 4 })).toBeCloseTo(24, 12);
  });

  it('keeps multi-character names intact, never splitting them into a product', () => {
    expect(parseExpr('mu', ['mu'])({ mu: 0.3 })).toBeCloseTo(0.3, 12);
    expect(parseExpr('2mu', ['mu'])({ mu: 0.3 })).toBeCloseTo(0.6, 12);
    expect(parseExpr('v0', ['v0'])({ v0: 7 })).toBeCloseTo(7, 12);
    expect(parseExpr('2v0', ['v0'])({ v0: 7 })).toBeCloseTo(14, 12);
    expect(parseExpr('v_in', ['v_in'])({ v_in: 5 })).toBeCloseTo(5, 12);
    expect(parseExpr('2v_in', ['v_in'])({ v_in: 5 })).toBeCloseTo(10, 12);
    // pi is the constant, not p*i; 2pi reads as 2*pi.
    expect(parseExpr('2pi', [])({})).toBeCloseTo(2 * Math.PI, 12);
  });

  it('prefers the longest known name when splitting a run', () => {
    // 'mu' wins over m*u even when m and u are both variables.
    expect(parseExpr('mu', ['m', 'u', 'mu'])({ m: 2, u: 3, mu: 7 })).toBeCloseTo(7, 12);
    // v0 is taken whole, then x: v0*x, not v*0*x.
    expect(parseExpr('v0x', ['v0', 'x'])({ v0: 3, x: 4 })).toBeCloseTo(12, 12);
  });

  it('still throws when a run cannot be fully matched to known names', () => {
    expect(() => parseExpr('2Q', ['H'])).toThrow();
    expect(() => parseExpr('xyz', ['x'])).toThrow();
    expect(() => parseExpr('gk', ['g'])).toThrow(); // k unknown
  });

  it('renders implicit products in the live preview the same way (\\cdot)', () => {
    expect(exprToLatex('2H', ['H'])).toBe('2 \\cdot H');
    expect(exprToLatex('mgh', ['m', 'g', 'h'])).toBe('m \\cdot g \\cdot h');
  });

  it('accepts the actual level answers typed without explicit * signs', () => {
    // L1 (a): t = sqrt(2H/g)
    expect(
      equivalent('sqrt(2H/g)', (e) => Math.sqrt((2 * e.H!) / e.g!), {
        H: [4, 10],
        g: [9, 10],
      }),
    ).toBe(true);
    // L2 (c): h_min = 2.5R
    expect(equivalent('2.5R', (e) => 2.5 * e.R!, { R: [4, 9] })).toBe(true);
    // L3 (a): W_fric = mu m g L
    expect(
      equivalent('mu m g L', (e) => e.mu! * e.m! * e.g! * e.L!, {
        mu: [0.1, 0.4],
        m: [0.5, 2],
        g: [9, 10],
        L: [8, 18],
      }),
    ).toBe(true);
    // L4 (c): T = 2 pi sqrt(m/k)
    expect(
      equivalent('2 pi sqrt(m/k)', (e) => 2 * Math.PI * Math.sqrt(e.m! / e.k!), {
        m: [0.5, 2],
        k: [400, 1200],
      }),
    ).toBe(true);
    // L6 (c): v_out = sqrt(v_in^2 - 2 mu g L)
    expect(
      equivalent(
        'sqrt(v_in^2 - 2 mu g L)',
        (e) => Math.sqrt(e.v_in! * e.v_in! - 2 * e.mu! * e.g! * e.L!),
        { v_in: [14, 24], mu: [0.1, 0.4], g: [9, 10], L: [8, 15] },
      ),
    ).toBe(true);
  });
});
