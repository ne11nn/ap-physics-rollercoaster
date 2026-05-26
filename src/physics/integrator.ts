import type { CarState, SimConfig, TrackFrame } from './types';
import type { Track3D } from './Track3D';
import {
  gravityTangential,
  frictionAccelMag,
  dragAccelMag,
  normalForceMag,
} from './forces';

// Velocity Verlet. The conservative tangential acceleration depends only on
// position (s), which makes the scheme symplectic in the frictionless case:
// energy oscillates within a bounded band and does NOT secularly drift (the
// property mandatory test 7 checks, and the reason we use Verlet over RK4).
//
// Friction and quadratic drag are velocity-dependent and non-conservative. We
// evaluate them at the half-step velocity so they do not break the symplectic
// behaviour of the conservative part while still removing energy correctly.

const aConservative = (track: Track3D, s: number, cfg: SimConfig): number =>
  gravityTangential(track.frameAt(s), cfg.g);

// Replace the Frenet-frame curvature with the loop's design value. A loop is a
// circle of constant curvature 1/radius, but the Catmull-Rom track spline only
// APPROXIMATES it: it overshoots ~1.4x at the bottom seam (phantom high g and
// friction) AND undershoots toward ~0 at points near the apex (phantom early
// loop-top detach). Substituting the exact design curvature inside the loop
// makes the normal force, g-force, friction and the detach test match the
// analytic loop the physics gates validate. Outside loops (cap = null) the frame
// is returned unchanged.
const capFrame = (f: TrackFrame, cap: number | null): TrackFrame =>
  cap !== null ? { ...f, kappa: cap } : f;

const aDissipative = (
  track: Track3D,
  s: number,
  vel: number,
  cfg: SimConfig,
  mu: number,
  cap: number | null,
): number => {
  if (vel === 0) return 0;
  const f = capFrame(track.frameAt(s), cap);
  const mag = frictionAccelMag(f, vel, cfg, mu) + dragAccelMag(vel, cfg);
  return -Math.sign(vel) * mag;
};

// Optional track-applied tangential force in newtons, a function of arc length:
// positive = forward (booster), negative = opposes +s (brake fins / LIMs). It
// is non-conservative and position-dependent (like the conservative term it
// depends only on s, so it doesn't break the symplectic structure when zero).
//
// The optional muOverride lets callers (Simulation, when a friction-zone covers
// the current position) supply a per-position mu that takes precedence over
// cfg.mu. When both appliedForce and muOverride are omitted, behaviour is
// byte-identical to before, so the 7 mandatory gates are unaffected.
export function velocityVerletStep(
  track: Track3D,
  st: CarState,
  dt: number,
  cfg: SimConfig,
  appliedForce?: (s: number) => number,
  muOverride?: (s: number) => number | null,
  kappaCap?: (s: number) => number | null,
): CarState {
  const aApp = (s: number): number =>
    appliedForce ? appliedForce(s) / cfg.mass : 0;
  const muAt = (s: number): number => muOverride?.(s) ?? cfg.mu;
  const capAt = (s: number): number | null => kappaCap?.(s) ?? null;
  const aC0 = aConservative(track, st.s, cfg);
  const aD0 = aDissipative(track, st.s, st.v, cfg, muAt(st.s), capAt(st.s));
  const a0 = aC0 + aD0 + aApp(st.s);

  const sNew = st.s + st.v * dt + 0.5 * a0 * dt * dt;
  const vHalf = st.v + 0.5 * a0 * dt;

  const aC1 = aConservative(track, sNew, cfg);
  const aD1 = aDissipative(track, sNew, vHalf, cfg, muAt(sNew), capAt(sNew));
  const a1 = aC1 + aD1 + aApp(sNew);

  const vNew = st.v + 0.5 * (a0 + a1) * dt;

  // Thermal energy = ∫|f| ds accumulated over the actual path step (path
  // integral, never μ m g Δx_horizontal). Evaluate the resistive force at the
  // start-of-step state; |ds| = |sNew - s|.
  const f0 = capFrame(track.frameAt(st.s), capAt(st.s));
  const ds = Math.abs(sNew - st.s);
  const muStart = muAt(st.s);
  const fricForce =
    muStart > 0 ? muStart * normalForceMag(f0, st.v, cfg) : 0;
  const dragForce = cfg.drag > 0 ? cfg.drag * st.v * st.v : 0;
  const dThermal = (fricForce + dragForce) * ds;

  return { s: sNew, v: vNew, eThermal: st.eThermal + dThermal };
}
