import type { Vec3 } from '../physics/vec3';

// A physics characterization is the level-designer-facing physics data a piece
// carries beyond its geometry. It is the data the student must read off the
// in-world label and use to do the calculation that wins the level.

export type ForceShape = 'linear' | 'sinusoidal' | 'quadratic';

export type PhysicsCharacterization =
  | {
      kind: 'variable-force';
      shape: ForceShape;
      F0: number; // newtons peak/initial
      L: number; // length over which it applies (m)
    }
  | { kind: 'spring-launcher'; k: number /* N/m */; xMax: number /* m */ }
  | { kind: 'friction-zone'; mu: number; L: number /* m */ }
  | {
      kind: 'banked-curve';
      bankDeg: number; // bank angle in degrees, positive = tilted inward
      rho: number; // radius (m)
      arcDeg: number; // sweep of the curve (degrees)
    }
  | { kind: 'precise-loop'; rho: number /* m */ }
  | {
      kind: 'launch-ramp';
      rampDeg: number; // angle of the launch ramp above horizontal
      catchPos: Vec3; // world-space landing target centre
      catchRadius: number; // m — landing tolerance
    }
  | {
      kind: 'speed-gate';
      gateId: string; // unique id within a level
      targetV: number; // m/s
      tolerance: number; // m/s (absolute)
    };

// Evaluate the tangential force a variable-force piece applies at local arc
// length s_local (0 at the piece's entry, L at its exit). Returns 0 outside.
export function evalVariableForce(
  c: Extract<PhysicsCharacterization, { kind: 'variable-force' }>,
  sLocal: number,
): number {
  if (sLocal < 0 || sLocal > c.L) return 0;
  switch (c.shape) {
    case 'linear':
      return c.F0 * (1 - sLocal / c.L);
    case 'sinusoidal':
      return c.F0 * Math.sin((Math.PI * sLocal) / c.L);
    case 'quadratic':
      return c.F0 * (1 - (sLocal / c.L) ** 2);
  }
}

// Closed-form total work done by a variable-force piece over its length L.
// Used by unit tests and (later) by the in-world label "expected ΔKE" hint.
export function totalWork(
  c: Extract<PhysicsCharacterization, { kind: 'variable-force' }>,
): number {
  switch (c.shape) {
    case 'linear':
      return (c.F0 * c.L) / 2;
    case 'sinusoidal':
      return (2 * c.F0 * c.L) / Math.PI;
    case 'quadratic':
      return (2 * c.F0 * c.L) / 3;
  }
}

// Short human-readable label for the in-world ID card. Plan B will use this
// in CSS2D labels; in Plan A it's only used by tests for now.
export function renderLabel(c: PhysicsCharacterization): string {
  switch (c.kind) {
    case 'variable-force': {
      const { shape, F0, L } = c;
      const expr =
        shape === 'linear'
          ? `${F0}·(1 − s/${L})`
          : shape === 'sinusoidal'
            ? `${F0}·sin(πs/${L})`
            : `${F0}·(1 − (s/${L})²)`;
      return `F(s) = ${expr} N,  0 ≤ s ≤ ${L}`;
    }
    case 'spring-launcher':
      return `Spring: k = ${c.k} N/m,  x_max = ${c.xMax} m`;
    case 'friction-zone':
      return `μ = ${c.mu},  L = ${c.L} m`;
    case 'banked-curve': {
      const vstar = Math.sqrt(
        9.8 * c.rho * Math.tan((c.bankDeg * Math.PI) / 180),
      );
      return `ρ = ${c.rho} m,  bank = ${c.bankDeg}°,  v* ≈ ${vstar.toFixed(1)} m/s`;
    }
    case 'precise-loop':
      return `Loop: ρ = ${c.rho} m`;
    case 'launch-ramp':
      return `Launch: ${c.rampDeg}° → catch at (${c.catchPos[0]}, ${c.catchPos[1]}, ${c.catchPos[2]}), r = ${c.catchRadius} m`;
    case 'speed-gate':
      return `Pass at v = ${c.targetV.toFixed(1)} ± ${c.tolerance} m/s`;
  }
}
