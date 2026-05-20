import { describe, it, expect } from 'vitest';
import {
  type PhysicsCharacterization,
  evalVariableForce,
  renderLabel,
  totalWork,
} from '../../src/builder/characterizations';

describe('PhysicsCharacterization', () => {
  describe('evalVariableForce', () => {
    it('linear: F(s) = F0·(1 − s/L); at s=0 returns F0, at s=L returns 0', () => {
      const c: PhysicsCharacterization = {
        kind: 'variable-force',
        shape: 'linear',
        F0: 50,
        L: 8,
      };
      expect(evalVariableForce(c, 0)).toBeCloseTo(50);
      expect(evalVariableForce(c, 8)).toBeCloseTo(0);
      expect(evalVariableForce(c, 4)).toBeCloseTo(25);
    });
    it('sinusoidal: F(s) = F0·sin(πs/L); peaks at s=L/2', () => {
      const c: PhysicsCharacterization = {
        kind: 'variable-force',
        shape: 'sinusoidal',
        F0: 30,
        L: 10,
      };
      expect(evalVariableForce(c, 0)).toBeCloseTo(0);
      expect(evalVariableForce(c, 5)).toBeCloseTo(30);
      expect(evalVariableForce(c, 10)).toBeCloseTo(0, 5);
    });
    it('quadratic: F(s) = F0·(1 − (s/L)²); at s=L returns 0', () => {
      const c: PhysicsCharacterization = {
        kind: 'variable-force',
        shape: 'quadratic',
        F0: 60,
        L: 6,
      };
      expect(evalVariableForce(c, 0)).toBeCloseTo(60);
      expect(evalVariableForce(c, 6)).toBeCloseTo(0);
      expect(evalVariableForce(c, 3)).toBeCloseTo(45);
    });
    it('returns 0 outside [0, L]', () => {
      const c: PhysicsCharacterization = {
        kind: 'variable-force',
        shape: 'linear',
        F0: 50,
        L: 8,
      };
      expect(evalVariableForce(c, -1)).toBe(0);
      expect(evalVariableForce(c, 9)).toBe(0);
    });
  });

  describe('renderLabel', () => {
    it('variable-force linear renders F0/L equation', () => {
      const c: PhysicsCharacterization = {
        kind: 'variable-force',
        shape: 'linear',
        F0: 50,
        L: 8,
      };
      expect(renderLabel(c)).toMatch(/F\(s\) = 50.*\(1 . s\/8\).*N/);
    });
    it('friction-zone renders mu and L', () => {
      expect(
        renderLabel({ kind: 'friction-zone', mu: 0.25, L: 8 }),
      ).toMatch(/μ = 0\.25.*L = 8/);
    });
  });

  describe('totalWork', () => {
    it('linear: W = F0·L/2', () => {
      expect(
        totalWork({ kind: 'variable-force', shape: 'linear', F0: 50, L: 8 }),
      ).toBeCloseTo(200);
    });
    it('sinusoidal: W = 2·F0·L/π', () => {
      expect(
        totalWork({ kind: 'variable-force', shape: 'sinusoidal', F0: 30, L: 10 }),
      ).toBeCloseTo((2 * 30 * 10) / Math.PI);
    });
    it('quadratic: W = 2·F0·L/3', () => {
      expect(
        totalWork({ kind: 'variable-force', shape: 'quadratic', F0: 60, L: 6 }),
      ).toBeCloseTo((2 * 60 * 6) / 3);
    });
  });
});
