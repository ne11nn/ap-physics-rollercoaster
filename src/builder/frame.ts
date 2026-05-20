import type { Vec3 } from '../physics/vec3';
import { add, sub, scale, cross, dot, norm, unit } from '../physics/vec3';

// A running frame the builder carries from one piece to the next.
//   pos  current end position
//   dir  unit tangent (forward / +s direction)
//   up   unit "up" of the track bed (carries banking) — orthogonal to dir
// The right/binormal is implied: right = dir × up.
//
// `up` is propagated by rotating it with the SAME incremental rotation as
// `dir` (a rotation-minimizing / parallel-transport frame), so it never flips
// sign at curvature inflections — this is what fixes the cart-flip bug: the
// cart is oriented from this continuous `up`, not the Frenet principal normal.
export interface Frame {
  pos: Vec3;
  dir: Vec3;
  up: Vec3;
}

// Rodrigues rotation of v about a UNIT axis k by angle θ.
export function rotateAbout(v: Vec3, k: Vec3, theta: number): Vec3 {
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  return add(
    add(scale(v, c), scale(cross(k, v), s)),
    scale(k, dot(k, v) * (1 - c)),
  );
}

export type ArcAxis = 'pitch' | 'yaw' | 'roll';

// The rotation axis for an arc, in world space, from the current frame:
//  pitch — about right (dir×up): track noses up/down (hills, loops)
//  yaw   — about up:             track turns left/right (curves)
//  roll  — about dir:            track banks (up tilts; no path change)
function arcAxis(f: Frame, axis: ArcAxis): Vec3 {
  if (axis === 'pitch') return unit(cross(f.dir, f.up));
  if (axis === 'yaw') return unit(f.up);
  return unit(f.dir);
}

export function advanceStraight(f: Frame, len: number): Frame {
  return { pos: add(f.pos, scale(f.dir, len)), dir: f.dir, up: f.up };
}

// Sample a circular arc of the given radius through `angle` radians about the
// chosen axis. Integrated in small steps so dir AND up rotate together (frame
// stays orthonormal and continuous). For a pure pitch/yaw the axis is
// invariant, so the end frame equals a single rotation by `angle`. `roll`
// rotates only `up` (the path does not move).
// Every piece samples geometry at this uniform arc-length spacing. A single
// shared spacing across arcs AND straights means the Catmull-Rom track spline
// always sees evenly spaced control points, so it never overshoots into a
// phantom curvature spike at a piece seam (those read as bogus 100+ g forces).
const SAMPLE_DS = 0.7; // metres between control points

export function sampleArc(
  f: Frame,
  radius: number,
  angle: number,
  axis: ArcAxis,
  step = 0.08, // radians per sub-step — used only for roll (no path length)
): { points: Vec3[]; ups: Vec3[]; length: number; end: Frame } {
  const arcLen = radius * Math.abs(angle);
  const n =
    axis === 'roll'
      ? Math.max(2, Math.ceil(Math.abs(angle) / step))
      : Math.max(2, Math.ceil(arcLen / SAMPLE_DS));
  const dTheta = angle / n;
  let cur: Frame = { pos: f.pos, dir: f.dir, up: f.up };
  const points: Vec3[] = [cur.pos];
  const ups: Vec3[] = [cur.up];
  let length = 0;
  const ds = axis === 'roll' ? 0 : radius * Math.abs(dTheta);
  for (let i = 0; i < n; i++) {
    const k = arcAxis(cur, axis);
    const dir = unit(rotateAbout(cur.dir, k, dTheta));
    const up = unit(rotateAbout(cur.up, k, dTheta));
    // Advance along the mean of old/new heading for a smooth circular path.
    const meanDir =
      axis === 'roll' ? cur.dir : unit(add(cur.dir, dir));
    const pos = add(cur.pos, scale(meanDir, ds));
    cur = { pos, dir, up };
    points.push(pos);
    ups.push(up);
    length += ds;
  }
  return { points, ups, length, end: cur };
}

export function sampleStraight(
  f: Frame,
  len: number,
): { points: Vec3[]; ups: Vec3[]; length: number; end: Frame } {
  const end = advanceStraight(f, len);
  // Same uniform spacing as sampleArc so a straight spliced next to an arc
  // never creates the Catmull-Rom spacing jump that spikes curvature.
  const n = Math.max(2, Math.round(len / SAMPLE_DS));
  const points: Vec3[] = [];
  const ups: Vec3[] = [];
  for (let i = 0; i <= n; i++) {
    points.push(add(f.pos, scale(f.dir, (len * i) / n)));
    ups.push(f.up);
  }
  return { points, ups, length: len, end };
}

// Re-orthonormalize a frame (guard against accumulated float drift).
export function ortho(f: Frame): Frame {
  const dir = unit(f.dir);
  const right = unit(cross(dir, f.up));
  const up = unit(cross(right, dir));
  return { pos: f.pos, dir, up };
}

export const frameLen = (a: Vec3, b: Vec3): number => norm(sub(b, a));
