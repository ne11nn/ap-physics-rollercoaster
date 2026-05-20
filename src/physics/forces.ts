import type { TrackFrame, SimConfig } from './types';
import { dot } from './vec3';

// All forces are resolved against the Frenet frame and reduced to the single
// tangential degree of freedom (motion along s). The normal direction is a
// constraint, not a free coordinate, so the "normal force" is whatever the
// track must supply to keep the car on the curve.

// Tangential acceleration from gravity: the component of -g (downward, -y)
// along the unit tangent T. dv/dt|_gravity = -g * (T . ŷ).
export const gravityTangential = (frame: TrackFrame, g: number): number =>
  -g * dot(frame.T, [0, 1, 0]);

// Magnitude of the constraint normal force the track actually supplies.
// Newton's 2nd law along the principal normal N (which points toward the centre
// of curvature):  N_track + gravity·N = m v^2 kappa, with gravity = (0,-mg,0)
// so gravity·N = -m g N_y. Hence the signed track force is
//   N_track = m v^2 kappa + m g N_y
// and the contact-force magnitude (rider g-force, friction) is |N_track|.
// This correctly collapses to ~0 at a loop top as v^2 -> g*rho (gate 5),
// to m g cos(theta) on an incline, and to m g + m v^2/rho at a valley floor.
export const normalForceMag = (
  frame: TrackFrame,
  v: number,
  cfg: SimConfig,
): number => {
  const centripetal = cfg.mass * v * v * frame.kappa;
  const gComp = cfg.mass * cfg.g * dot(frame.N, [0, 1, 0]);
  return Math.abs(centripetal + gComp);
};

// Kinetic-friction deceleration magnitude: a_fric = μ|N|/m. Always opposes motion.
// The optional muOverride lets callers (the integrator, when a friction-zone
// covers the current position) supply a per-position mu that takes precedence
// over cfg.mu.
export const frictionAccelMag = (
  frame: TrackFrame,
  v: number,
  cfg: SimConfig,
  muOverride?: number,
): number => {
  const mu = muOverride ?? cfg.mu;
  return mu <= 0 ? 0 : (mu * normalForceMag(frame, v, cfg)) / cfg.mass;
};

// Quadratic air-drag deceleration magnitude: a_drag = (drag * v^2)/m.
export const dragAccelMag = (v: number, cfg: SimConfig): number =>
  cfg.drag <= 0 ? 0 : (cfg.drag * v * v) / cfg.mass;
