import type { Vec3 } from './vec3';

// Frenet-Serret frame at an arc-length station s on the track.
// T = unit tangent (direction of increasing s), N = principal normal
// (toward the centre of curvature), B = binormal = T x N, kappa = 1/rho.
export interface TrackFrame {
  r: Vec3;
  T: Vec3;
  N: Vec3;
  B: Vec3;
  kappa: number;
}

// The car is a point constrained to the track. Dynamics are 1-D along s.
export interface CarState {
  s: number; // arc-length position (m)
  v: number; // ds/dt (m/s); sign = direction along the track
  eThermal: number; // accumulated heat from friction + drag (J)
}

export interface SimConfig {
  g: number; // gravitational field strength, downward, m/s^2 (positive)
  mass: number; // kg
  mu: number; // kinetic friction coefficient (0 = frictionless)
  drag: number; // quadratic drag coefficient = 0.5*rho_air*C_d*A; F_drag = drag*v^2 (0 = off)
}

export type FailureKind =
  | 'loop-top-detach'
  | 'insufficient-energy-to-summit'
  | 'exceeded-track-end'
  | 'excessive-g-force'
  | 'landed-outside-catch';

export interface StepResult {
  state: CarState;
  frame: TrackFrame;
  normalForce: number; // |N| supplied by the track (N)
  accel: number; // measured dv/dt over the step (m/s^2)
  gForce: number; // |N| / (m g), felt by the rider
  failure: FailureKind | null;
}

// World "up" is +Y. Gravitational PE uses height y = r[1].
export const ZHAT: Vec3 = [0, 1, 0];
