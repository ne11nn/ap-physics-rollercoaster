import type { Vec3 } from './vec3';

export interface BallisticResult {
  landed: boolean;
  r: Vec3; // landing (or final) position
  v: Vec3; // velocity at termination
  t: number; // time elapsed
  samples: Vec3[]; // trajectory samples for rendering
}

// Closed-form projectile motion under constant gravity (+y up). Drag is
// intentionally absent — this is the AP-Physics-C projectile primitive where
// the student computes range = v0²·sin(2θ)/g and we want the simulation to
// match the textbook answer.
//
// Termination: y(t) <= groundY. Back-solve the exact crossing time from the
// quadratic y(t) = r0[1] + v0[1]·t − 0.5·g·t².
export function integrateBallistic(
  r0: Vec3,
  v0: Vec3,
  g: number,
  groundY: number,
): BallisticResult {
  // (g/2)·t² − v0[1]·t − (r0[1] − groundY) = 0
  const A = 0.5 * g;
  const B = -v0[1];
  const C = -(r0[1] - groundY);
  const disc = B * B - 4 * A * C;
  let tLand: number;
  if (disc < 0) {
    // Already below ground — degenerate; treat as immediate landing at r0.
    tLand = 0;
  } else {
    const sqrtD = Math.sqrt(disc);
    const t1 = (-B - sqrtD) / (2 * A);
    const t2 = (-B + sqrtD) / (2 * A);
    tLand = Math.max(t1, t2);
    if (tLand < 0) tLand = 0;
  }

  const samples: Vec3[] = [];
  const N = Math.max(16, Math.ceil(tLand * 60));
  for (let i = 0; i <= N; i++) {
    const t = N > 0 ? (tLand * i) / N : 0;
    samples.push([
      r0[0] + v0[0] * t,
      r0[1] + v0[1] * t - 0.5 * g * t * t,
      r0[2] + v0[2] * t,
    ]);
  }
  const r: Vec3 = samples[samples.length - 1]!;
  const v: Vec3 = [v0[0], v0[1] - g * tLand, v0[2]];
  return { landed: true, r, v, t: tLand, samples };
}
