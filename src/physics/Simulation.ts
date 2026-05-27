import type { CarState, SimConfig, StepResult, FailureKind } from './types';
import type { Track3D } from './Track3D';
import type { Vec3 } from './vec3';
import { velocityVerletStep } from './integrator';
import { normalForceMag } from './forces';
import { makeCar } from './Car';
import { integrateBallistic } from './ballistic';

export interface SimOptions {
  // Arc-length window(s) where the car threads the INSIDE of a loop. There the
  // track can only push toward the centre of curvature; if the required normal
  // force goes negative the car leaves the track (loop-top-detach).
  //
  // Outside any loop region the track is treated as bilateral support (a hill
  // or valley the car rides on), so gentle crests in the energy-conservation
  // levels never spuriously "detach". A loop top and a hill crest have the
  // same Frenet frame but opposite constraints, so which side the car rides on
  // is a property of the track design, supplied here — not guessable pointwise.
  loopRegion?: (s: number) => boolean;
  // Optional goal arc-length; reaching it ends the run successfully and lets
  // the stall detector report 'insufficient-energy-to-summit' if the car
  // reverses before getting there.
  goalS?: number;
  // Optional track-applied tangential force (N) vs arc length: + forward
  // (booster), - opposing +s (brake). Non-conservative external work, so
  // KE+PE+eThermal changes by exactly ∫F·ds (energy injected/removed).
  appliedForce?: (s: number) => number;
  // Optional per-arc-length friction coefficient. Returning a number takes
  // precedence over cfg.mu; returning null means "use the global cfg.mu".
  // Used for friction-zone primitives that override mu over a span.
  muOverride?: (s: number) => number | null;
  // Optional launch ramp. When the cart's arc-length reaches sEnd, Simulation
  // swaps from track-bound integration to analytic ballistic motion and
  // terminates the run (success if landing within catchRadius of catchPos,
  // else failure with 'landed-outside-catch').
  launchRamp?: {
    sEnd: number;
    pos: Vec3;
    dir: Vec3;
    catchPos: Vec3;
    catchRadius: number;
  };
  // Optional speed gates. Each gate's speed is sampled the first time the
  // cart crosses gate.s and stored in Simulation.gateSpeeds[gateId].
  gates?: { s: number; gateId: string }[];
  // Optional per-arc-length curvature ceiling. Inside a loop the design
  // curvature is the constant 1/radius; the Catmull-Rom spline overshoots it at
  // the bottom seam, so clamping to this cap makes the loop's normal force,
  // g-force and friction match the circle it approximates. Returns null where
  // no cap applies (outside loops), leaving the spline curvature untouched.
  kappaCap?: (s: number) => number | null;
}

export class Simulation {
  state: CarState;
  failure: FailureKind | null = null;
  done = false;
  t = 0;
  // Populated when the cart leaves the launch ramp; samples are for rendering.
  ballistic?: { samples: Vec3[]; landingPos: Vec3 };
  // Speed sampled at each gate the first time the cart crosses it (gateId → v).
  gateSpeeds: Record<string, number> = {};
  private firedGates: Set<string> = new Set();
  private opts: SimOptions;

  constructor(
    public track: Track3D,
    public cfg: SimConfig,
    s0 = 0,
    v0 = 0,
    opts: SimOptions = {},
  ) {
    this.state = makeCar(s0, v0);
    this.opts = opts;
  }

  // Signed normal force for the inside-of-loop constraint. The Frenet normal N
  // points toward the centre of curvature; on the inside of a loop the track
  // pushes the car in +N. Newton's 2nd law along N:
  //   N_track + (gravity . N) = m v^2 kappa
  //   N_track = m v^2 kappa + m g N_y     (gravity = (0, -mg, 0))
  // N_track < 0 would require the track to pull -> contact lost.
  private signedNormal(st: CarState): number {
    const f = this.track.frameAt(st.s);
    const kappa = this.cappedKappa(st.s, f.kappa);
    const centripetal = this.cfg.mass * st.v * st.v * kappa;
    const gComp = this.cfg.mass * this.cfg.g * f.N[1];
    return centripetal + gComp;
  }

  // Substitute the loop's design curvature where one applies (see
  // SimOptions.kappaCap) — both the bottom-seam overshoot and the near-apex
  // undershoot are replaced by the true 1/radius of the circle the loop draws.
  private cappedKappa(s: number, kappa: number): number {
    const cap = this.opts.kappaCap?.(s) ?? null;
    return cap !== null ? cap : kappa;
  }

  step(dt: number): StepResult {
    const prev = this.state;
    const next = velocityVerletStep(
      this.track,
      prev,
      dt,
      this.cfg,
      this.opts.appliedForce,
      this.opts.muOverride,
      this.opts.kappaCap,
    );
    const fRaw = this.track.frameAt(next.s);
    const f =
      this.cappedKappa(next.s, fRaw.kappa) !== fRaw.kappa
        ? { ...fRaw, kappa: this.cappedKappa(next.s, fRaw.kappa) }
        : fRaw;
    const Nmag = normalForceMag(f, next.v, this.cfg);
    const gForce = Nmag / (this.cfg.mass * this.cfg.g);

    let failure: FailureKind | null = null;
    const inLoop = this.opts.loopRegion?.(next.s) ?? false;

    // Speed-gate sampling: record cart's v the first time it crosses each gate.
    if (this.opts.gates) {
      for (const gate of this.opts.gates) {
        if (this.firedGates.has(gate.gateId)) continue;
        if (prev.s < gate.s && next.s >= gate.s) {
          const denom = next.s - prev.s;
          const t = denom > 0 ? (gate.s - prev.s) / denom : 0;
          this.gateSpeeds[gate.gateId] = prev.v + t * (next.v - prev.v);
          this.firedGates.add(gate.gateId);
        } else if (gate.s <= prev.s && next.s >= prev.s) {
          // Gate at (or behind) the cart's starting station — e.g. a launch gate
          // immediately after a zero-length spring-launcher, which compiles to
          // s=0 where the car already starts. The crossing test above can never
          // fire it (prev.s is never < 0), yet the gate is meant to capture the
          // launch speed. Record the current speed on the first step the cart is
          // moving forward past it.
          this.gateSpeeds[gate.gateId] = prev.v;
          this.firedGates.add(gate.gateId);
        }
      }
    }

    // Ballistic phase swap: when the cart reaches the end of a launch ramp,
    // swap from track-bound integration to analytic projectile motion.
    if (
      this.opts.launchRamp &&
      !this.ballistic &&
      next.s >= this.opts.launchRamp.sEnd
    ) {
      const lr = this.opts.launchRamp;
      const v0Vec: Vec3 = [
        next.v * lr.dir[0],
        next.v * lr.dir[1],
        next.v * lr.dir[2],
      ];
      const groundY = lr.catchPos[1];
      const ball = integrateBallistic(lr.pos, v0Vec, this.cfg.g, groundY);
      const dx = ball.r[0] - lr.catchPos[0];
      const dz = ball.r[2] - lr.catchPos[2];
      const dist = Math.sqrt(dx * dx + dz * dz);
      this.ballistic = { samples: ball.samples, landingPos: ball.r };
      this.done = true;
      this.failure = dist > lr.catchRadius ? 'landed-outside-catch' : null;
      this.state = next;
      this.t += dt;
      return {
        state: next,
        frame: f,
        normalForce: 0,
        accel: 0,
        gForce: 0,
        failure: this.failure,
      };
    }

    if (next.s >= this.track.length || next.s <= 0) {
      // Reaching an explicit goal is success, not a failure.
      const reachedGoal =
        this.opts.goalS !== undefined && next.s >= this.opts.goalS;
      if (!reachedGoal) failure = 'exceeded-track-end';
      this.done = true;
    } else if (
      inLoop &&
      this.signedNormal(next) < -this.cfg.mass * this.cfg.g * 2e-2
    ) {
      // Deadband: ~2% of mg, large enough to swallow the helix-loop quirk
      // (precise-loop now adds a small lateral pitch, so the spline's
      // Frenet normal at the apex is tilted ~0.5° from straight-down; with
      // kappaCap at 1/R_design but f.N[1] still spline-derived, the signed
      // normal at the EXACT FRQ-predicted h_min can read a few-mN negative).
      // A real energy deficit (releasing below 2.5R) drives signed normal
      // many newtons negative — orders of magnitude past this bound — so the
      // wider deadband does not let real detaches through.
      failure = 'loop-top-detach';
      this.done = true;
    } else if (gForce > 6) {
      failure = 'excessive-g-force';
    } else if (
      this.opts.goalS !== undefined &&
      Math.sign(next.v) !== Math.sign(prev.v) &&
      prev.v !== 0 &&
      next.s < this.opts.goalS
    ) {
      // Velocity reversed before the goal: the car stalled on a rise.
      failure = 'insufficient-energy-to-summit';
      this.done = true;
    } else if (
      this.opts.goalS !== undefined &&
      next.s >= this.opts.goalS
    ) {
      this.done = true;
    }

    this.state = next;
    this.failure = failure;
    this.t += dt;
    return {
      state: next,
      frame: f,
      normalForce: Nmag,
      accel: (next.v - prev.v) / dt,
      gForce,
      failure,
    };
  }
}
