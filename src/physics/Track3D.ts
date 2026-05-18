import type { Vec3 } from './vec3';
import { add, sub, scale, cross, dot, norm, unit } from './vec3';
import type { TrackFrame } from './types';
import { ZHAT } from './types';

// A 3-D track exposes, at any arc-length station s:
//   r(s)      position
//   T(s)      unit tangent (direction of increasing s)
//   N(s)      unit principal normal (toward the centre of curvature)
//   B(s)      binormal = T x N
//   kappa(s)  curvature = 1/rho = |r' x r''| / |r'|^3
//
// Physics needs arc-length parameterization so v = ds/dt is a real speed, but
// the underlying curve uses a unitless raw parameter p. We bridge the two with a
// dense cumulative-length lookup table (LUT) built once: given s, binary-search
// the LUT for the matching p, then evaluate the curve.
//
// Two curve sources, one public API:
//   - control points  -> uniform Catmull-Rom (the game; the track editor
//     manipulates these points)
//   - analytic r(p)   -> an exact parametric function (the physics unit tests,
//     where a true circle / helix is required to test tight tolerances)
//
// On straight / zero-curvature sections the principal normal is undefined, so we
// fall back to world-up projected perpendicular to T to keep a stable frame.
export class Track3D {
  private _length = 0;
  private evalRaw!: (p: number) => Vec3;
  private pMin = 0;
  private pMax = 0;
  private lut: { s: number; p: number }[] = [];

  // Catmull-Rom track through control points (the game / editor path).
  constructor(controlPoints: Vec3[], closed = false, samplesPerSeg = 200) {
    if (controlPoints.length < 2)
      throw new Error('Track3D needs >= 2 control points');
    const pts = controlPoints.map((p) => [p[0], p[1], p[2]] as Vec3);
    const n = pts.length;
    const segCount = closed ? n : n - 1;
    const idx = (k: number) =>
      closed ? ((k % n) + n) % n : Math.max(0, Math.min(n - 1, k));
    const cr = (p0: Vec3, p1: Vec3, p2: Vec3, p3: Vec3, t: number): Vec3 => {
      const t2 = t * t;
      const t3 = t2 * t;
      const a = scale(p1, 2);
      const b = scale(sub(p2, p0), t);
      const c = scale(
        add(add(scale(p0, 2), scale(p1, -5)), add(scale(p2, 4), scale(p3, -1))),
        t2,
      );
      const d = scale(
        add(add(scale(p0, -1), scale(p1, 3)), add(scale(p2, -3), p3)),
        t3,
      );
      return scale(add(add(a, b), add(c, d)), 0.5);
    };
    const evalRaw = (p: number): Vec3 => {
      let seg = Math.floor(p);
      if (seg >= segCount) seg = segCount - 1;
      if (seg < 0) seg = 0;
      const t = p - seg;
      return cr(
        pts[idx(seg - 1)]!,
        pts[idx(seg)]!,
        pts[idx(seg + 1)]!,
        pts[idx(seg + 2)]!,
        t,
      );
    };
    this.build(evalRaw, 0, segCount, segCount * samplesPerSeg);
  }

  // Exact analytic curve r(p), p in [pMin, pMax]. Used by the physics gates.
  static analytic(
    rOfP: (p: number) => Vec3,
    pMin: number,
    pMax: number,
    samples = 4000,
  ): Track3D {
    const t = Object.create(Track3D.prototype) as Track3D;
    t.build(rOfP, pMin, pMax, samples);
    return t;
  }

  get length(): number {
    return this._length;
  }

  private build(
    evalRaw: (p: number) => Vec3,
    pMin: number,
    pMax: number,
    samples: number,
  ): void {
    this.evalRaw = evalRaw;
    this.pMin = pMin;
    this.pMax = pMax;
    // Accumulate TRUE arc length by integrating speed |dr/dp| (trapezoid),
    // not by summing position chords. Chord sums systematically underestimate
    // arc length on curved spans and would make s a slightly distorted
    // coordinate (so v = ds/dt would not be a true speed). Integrating speed
    // is exact for constant-speed curves and O(dp^2) accurate otherwise.
    const lut: { s: number; p: number }[] = [{ s: 0, p: pMin }];
    let acc = 0;
    const dp = (pMax - pMin) / samples;
    let prevSpeed = norm(this.deriv(pMin).d1);
    for (let i = 1; i <= samples; i++) {
      const p = pMin + dp * i;
      const speed = norm(this.deriv(p).d1);
      acc += 0.5 * (prevSpeed + speed) * dp;
      lut.push({ s: acc, p });
      prevSpeed = speed;
    }
    this.lut = lut;
    this._length = acc;
  }

  // Speed of the raw parameterization, |dr/dp|. Arc length S(p) satisfies
  // dS/dp = speed(p), which is what the Newton refinement below inverts.
  private speedAt(p: number): number {
    return norm(this.deriv(p).d1);
  }

  // Arc length from p0 to p1 by composite Simpson on |dr/dp| (exact for the
  // short LUT-bracketed spans this is used on).
  private arcLen(p0: number, p1: number, sub = 16): number {
    if (p1 === p0) return 0;
    const h = (p1 - p0) / sub;
    let acc = this.speedAt(p0) + this.speedAt(p1);
    for (let i = 1; i < sub; i++) {
      acc += (i % 2 === 0 ? 2 : 4) * this.speedAt(p0 + i * h);
    }
    return (Math.abs(h) / 3) * acc;
  }

  // Fast linear arc-length -> raw-param map. Used by frameAt for the physics
  // step: the integrator works directly in s, and the 7 gate tests confirm the
  // resulting force/curvature error is far below tolerance at default LUT
  // density. Returns the bracketing nodes too so the refined map can reuse them.
  private bracket(s: number): { aL: { s: number; p: number }; bL: { s: number; p: number }; sc: number } {
    const L = this.lut;
    const sc = Math.max(0, Math.min(this._length, s));
    let lo = 0;
    let hi = L.length - 1;
    while (lo + 1 < hi) {
      const m = (lo + hi) >> 1;
      if (L[m]!.s < sc) lo = m;
      else hi = m;
    }
    return { aL: L[lo]!, bL: L[hi]!, sc };
  }

  private pAtS(s: number): number {
    const { aL, bL, sc } = this.bracket(s);
    const span = bL.s - aL.s || 1e-9;
    return aL.p + (bL.p - aL.p) * ((sc - aL.s) / span);
  }

  // High-accuracy arc-length -> raw-param map for geometry: rendering position,
  // ghost path, and CSV export. Newton on arcLen(aL.p -> p) = s - aL.s makes
  // accuracy independent of LUT density (sub-mm even on a 2.5 km, 100-turn
  // helix). Only called a handful of times per frame, so the cost is fine.
  private pAtSRefined(s: number): number {
    const { aL, bL, sc } = this.bracket(s);
    const span = bL.s - aL.s || 1e-9;
    let p = aL.p + (bL.p - aL.p) * ((sc - aL.s) / span);
    const want = sc - aL.s;
    for (let k = 0; k < 3; k++) {
      const f = this.arcLen(aL.p, p) - want;
      const sp = this.speedAt(p);
      if (sp < 1e-12) break;
      p -= f / sp;
      if (p < aL.p) p = aL.p;
      else if (p > bL.p) p = bL.p;
    }
    return p;
  }

  // 2nd-order central differences. The step is range*1e-6: small enough that
  // the O(h^2) bias in the speed integral (which sets the arc-length LUT and
  // the tangent) is far below tolerance even on a 2.5 km curve, yet large
  // enough that subtractive round-off is negligible at these magnitudes.
  private deriv(p: number): { d1: Vec3; d2: Vec3 } {
    const range = this.pMax - this.pMin || 1;
    const h = range * 1e-6;
    const pm = Math.max(this.pMin, p - h);
    const pp = Math.min(this.pMax, p + h);
    const hh = (pp - pm) / 2 || h;
    const a = this.evalRaw(pm);
    const b = this.evalRaw(p);
    const c = this.evalRaw(pp);
    const d1 = scale(sub(c, a), 1 / (2 * hh));
    const d2 = scale(add(sub(c, scale(b, 2)), a), 1 / (hh * hh));
    return { d1, d2 };
  }

  positionAt(s: number): Vec3 {
    return this.evalRaw(this.pAtSRefined(s));
  }

  frameAt(s: number): TrackFrame {
    const p = this.pAtS(s);
    const { d1, d2 } = this.deriv(p);
    const sp = norm(d1) || 1e-9;
    const T = unit(d1);
    const d2perp = sub(d2, scale(T, dot(d2, T))); // component of r'' perp to T
    const kappa = norm(d2perp) / (sp * sp);
    let N: Vec3;
    if (norm(d2perp) > 1e-9) {
      N = unit(d2perp);
    } else {
      const upProj = sub(ZHAT, scale(T, dot(ZHAT, T)));
      N = norm(upProj) > 1e-9 ? unit(upProj) : unit(cross(T, [1, 0, 0]));
    }
    const B = unit(cross(T, N));
    return { r: this.evalRaw(p), T, N, B, kappa };
  }
}
