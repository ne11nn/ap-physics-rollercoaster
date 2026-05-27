import { describe, it, expect } from 'vitest';
import { TrackBuilder } from '../../src/builder/TrackBuilder';
import type { PieceKind } from '../../src/builder/pieces';
import type { Frame } from '../../src/builder/frame';
import { Track3D } from '../../src/physics/Track3D';
import { Simulation } from '../../src/physics/Simulation';
import { unit } from '../../src/physics/vec3';
import { type Level } from '../../src/levels/types';
import { LEVELS } from '../../src/levels/registry';
import { checkPart, givensEnv } from '../../src/levels/frq';

// Validation oracle for the six AP-Physics-C FRQ levels. For every level that
// ships an `.frq`, it proves all FOUR properties the curriculum depends on:
//
//   1. FRQ self-consistency — each part's `canonical` answer, fed back through
//      the same grader the UI uses, grades correct (numeric) / is finite
//      (symbolic). A typo in a canonical formula or a tolerance too tight to
//      admit the exact answer fails here.
//   2. Reference build reaches the objective WITH realism on — a hand-authored
//      SOLUTIONS recipe of palette pieces (plus the level's fixed pieces, with
//      any fixed free-var like a spring compression set as a `fixed:true` spec),
//      run through the exact app.testRide() pipeline, gives failure === null and
//      satisfies the level's physics objective.
//   3. Confirm matches derivation — the simulation measurement the confirm spec
//      names (speed at a gate, or final velocity) lands within tolerance of the
//      confirm's canonical evaluated at the build's actual release height.
//
// This guards against a piece-geometry, engine, or level-tuning change quietly
// making a level impossible or mis-graded — the worst outcomes for a
// teaching game.

const PHYS_DT = 1 / 600;

function startFrame(level: Level): Frame {
  const dir = unit(level.start.heading);
  let up: [number, number, number] = [0, 1, 0];
  const d = dir[0] * up[0] + dir[1] * up[1] + dir[2] * up[2];
  up = unit([up[0] - dir[0] * d, up[1] - dir[1] * d, up[2] - dir[2] * d]) as [
    number,
    number,
    number,
  ];
  if (!isFinite(up[0]) || up[0] ** 2 + up[1] ** 2 + up[2] ** 2 < 1e-6)
    up = [0, 0, 1];
  return {
    pos: [...level.start.pos] as [number, number, number],
    dir: dir as [number, number, number],
    up,
  };
}

interface Spec {
  kind: PieceKind;
  params?: Record<string, number>;
  // When true: find the matching locked piece in fixedPre/fixedPost and set
  // params on it (e.g. a spring's compression), instead of adding a new piece.
  fixed?: boolean;
  // Launch-tower levels: set the start (release) height to this and, when the
  // level uses a locked descent (towerHeight.descentParam), set that slope's
  // drop to match — mirroring the app's `h` cascade. `kind` is a filler.
  towerH?: number;
  // Slope-steepness levels: set the descent steepness s = sin θ; the start height
  // + locked slope drop are derived from it over steepnessKnob.run.
  steepS?: number;
}

interface Outcome {
  reached: boolean; // goal-proximity reached OR a clean ballistic landing
  failure: string | null;
  finalV: number; // speed at termination (m/s)
  gateSpeeds: Record<string, number>; // gateId -> measured v (m/s)
  landedAt: [number, number, number] | undefined; // ballistic landing pos
  loopCompleted: boolean; // a loop is present AND did not detach
  maxG: number;
  maxSpeed: number;
  airtime: number; // seconds at near-weightlessness (g < 0.25)
  releaseHeight: number; // world Y of control point 0 (= start height)
  springX: number | null; // the build's spring compression, if any
  builder: TrackBuilder;
}

// Mirrors app.testRide() exactly: start frame, fixedPre/fixedPost (fixed free
// vars set via setParam on the locked piece), compile, builder-s -> track-s
// remap, spring v0, friction muOverride, loop curvature cap, speed gates,
// launch ramp, goal-distance reach check, ballistic finish.
function play(level: Level, specs: Spec[]): Outcome {
  const b = new TrackBuilder(startFrame(level), {
    fixedPre: level.fixedPre,
    fixedPost: level.fixedPost,
  });
  for (const s of specs) {
    if (s.towerH !== undefined) {
      b.setStartHeight(s.towerH);
      if (level.towerHeight?.descentParam) b.setLockedParam('slope', 'drop', s.towerH);
      continue;
    }
    if (s.steepS !== undefined && level.steepnessKnob) {
      const run = level.steepnessKnob.run;
      const drop = (run * s.steepS) / Math.sqrt(Math.max(1e-3, 1 - s.steepS * s.steepS));
      b.setStartHeight(drop);
      b.setLockedParam('slope', 'drop', drop);
      continue;
    }
    if (s.fixed) {
      const i = b.list().findIndex((p) => p.kind === s.kind && p.locked);
      if (i >= 0 && s.params)
        for (const [k, v] of Object.entries(s.params)) b.setParam(i, k, v);
      continue;
    }
    const at = b.add(s.kind);
    if (s.params) for (const [k, v] of Object.entries(s.params)) b.setParam(at, k, v);
  }
  b.ensureGoal();
  const compiled = b.compile(level.mass);
  const track = new Track3D(compiled.controlPoints, false);

  const bTotal = compiled.length || 1;
  const tLen = track.length;
  const remap = (sB: number): number => (sB / bTotal) * tLen;
  const loopSpans = compiled.loopSpans.map(
    ([a, z]) => [remap(a), remap(z)] as [number, number],
  );
  const inLoop = (s: number): boolean => loopSpans.some(([a, z]) => s >= a && s <= z);
  const v0 = compiled.springLauncher?.v0 ?? level.start.v0;
  const muOverride = compiled.muAt
    ? (s: number): number | null => compiled.muAt((s * bTotal) / tLen)
    : undefined;
  const gates = compiled.speedGates.map((g) => ({ s: remap(g.s), gateId: g.gateId }));
  const launchRamp = compiled.launchRamp
    ? {
        sEnd: remap(compiled.launchRamp.sEnd),
        pos: compiled.launchRamp.pos,
        dir: compiled.launchRamp.dir,
        catchPos: compiled.launchRamp.catchPos,
        catchRadius: compiled.launchRamp.catchRadius,
      }
    : undefined;
  const sim = new Simulation(
    track,
    { g: level.g, mass: level.mass, mu: level.mu, drag: level.drag },
    0,
    v0,
    {
      loopRegion: loopSpans.length ? inLoop : undefined,
      appliedForce: (s) => compiled.appliedForceAt((s * bTotal) / tLen),
      goalS: track.length,
      muOverride,
      gates: gates.length ? gates : undefined,
      launchRamp,
      kappaCap: (s) => compiled.loopKappaCap((s * bTotal) / tLen),
    },
  );

  let maxG = 0;
  let maxSpeed = 0;
  let airtime = 0;
  let reached = false;
  const gp = level.goal.pos;
  for (let i = 0; i < 400000 && !sim.done; i++) {
    const r = sim.step(PHYS_DT);
    maxG = Math.max(maxG, r.gForce);
    maxSpeed = Math.max(maxSpeed, Math.abs(sim.state.v));
    if (r.gForce < 0.25) airtime += PHYS_DT;
    const p = track.positionAt(sim.state.s);
    if (Math.hypot(p[0] - gp[0], p[1] - gp[1], p[2] - gp[2]) <= level.goal.radius) {
      reached = true;
      break;
    }
  }
  // Launch-ramp levels terminate in the air, not by goal proximity.
  const reachedFinal = reached || (!!sim.ballistic && !sim.failure);
  return {
    reached: reachedFinal,
    failure: reachedFinal ? null : sim.failure,
    finalV: Math.abs(sim.state.v),
    gateSpeeds: { ...sim.gateSpeeds },
    landedAt: sim.ballistic?.landingPos as [number, number, number] | undefined,
    loopCompleted: loopSpans.length > 0 && sim.failure !== 'loop-top-detach',
    maxG,
    maxSpeed,
    airtime,
    releaseHeight: track.positionAt(0)[1],
    springX: b.list().find((p) => p.kind === 'spring-launcher')?.params['compression'] ?? null,
    builder: b,
  };
}

// True when the level's physics objective is met (objective reading per its
// requirements): reach-goal -> reached; complete-loop -> loop traversed without
// detaching; clear-gap -> a clean ballistic landing.
function objectiveMet(level: Level, o: Outcome): { ok: boolean; label: string } {
  const reqs = level.requirements.map((r) => r.kind);
  if (reqs.includes('complete-loop')) {
    return {
      ok: o.loopCompleted && o.failure === null,
      label: `complete-loop (loopCompleted=${o.loopCompleted}, failure=${o.failure})`,
    };
  }
  if (reqs.includes('clear-gap')) {
    return {
      ok: !!o.landedAt && o.failure === null,
      label: `clear-gap (landedAt=${o.landedAt ? 'yes' : 'no'}, failure=${o.failure})`,
    };
  }
  for (const r of level.requirements) {
    if (r.kind === 'speed-at-gate') {
      const v = o.gateSpeeds[r.gateId];
      return {
        ok: v !== undefined && Math.abs(v - r.target) <= r.tolerance && o.reached && o.failure === null,
        label: `speed-at-gate ${r.gateId} (v=${v?.toFixed(2)} vs ${r.target}±${r.tolerance}, reached=${o.reached}, failure=${o.failure})`,
      };
    }
    if (r.kind === 'final-velocity') {
      return {
        ok: o.reached && o.failure === null && Math.abs(o.finalV - r.target) <= r.tolerance,
        label: `final-velocity (v=${o.finalV.toFixed(2)} vs ${r.target}±${r.tolerance}, reached=${o.reached}, failure=${o.failure})`,
      };
    }
  }
  return {
    ok: o.reached && o.failure === null,
    label: `reach-goal (reached=${o.reached}, failure=${o.failure})`,
  };
}

// Reference builds. Palette pieces only (read each level file's `palette`); the
// fixed pieces are auto-included by the builder, and a fixed free-var (spring
// compression) is set via a {fixed:true} spec the way app.testRide does. These
// double as each level's worked-build hint.
const SOLUTIONS: Record<number, Spec[]> = {
  // L1 — Projectile gap. Drop ~13 m so the cart reaches the launch lip at the
  // derived v0 ≈ 16.27 m/s, then a short straight to the ramp; it arcs onto the
  // catch pad. The airtime over the drop's pull-out is a bonus.
  1: [
    { kind: 'slope', params: { drop: 13, run: 26 } },
    { kind: 'straight', params: { length: 4 } },
  ],
  // L2 — Vertical loop (launch-tower model). Raise the tower to 16 m (just above
  // the critical h_min = 2.5R = 15 m for R=6) so the cart clears the loop top
  // with margin and rolls out to the goal pad beyond it.
  2: [{ kind: 'start', towerH: 16 }],
  // L3 — Friction flat (launch-tower model). Set the tower to h = μL + v_g²/2g ≈
  // 8.1 m so the cart leaves the patch at exactly v_g = 10 m/s and arrives at the
  // goal sensor on target.
  3: [{ kind: 'start', towerH: 8.1 }],
  // L4 — Spring launcher (locked apex + run-out sensor). Set compression to x_min ≈
  // 0.272 m (just above the analytical x_min=0.271 to clear the apex with margin);
  // the run-out sensor at the goal requires v = 7.67 ± 0.3 m/s.
  4: [{ kind: 'spring-launcher', params: { compression: 0.272 }, fixed: true }],
  // L5 — Terminal velocity + binding gate. Steepness s=0.25 gives v_term = 7.0 m/s
  // (= v_target), satisfying the base speed gate within tolerance 0.3 m/s.
  5: [{ kind: 'start', steepS: 0.25 }],
  // L6 — Capstone circuit. Set the spring compression to the scenario value
  // (above x_min) so the launch confirm matches and the cart clears the loop
  // with margin, survives the friction patch, and launches off the ramp onto
  // the catch pad.
  6: [{ kind: 'spring-launcher', params: { compression: 0.6 }, fixed: true }],
};

describe('every FRQ level is solvable, self-consistent, and confirmed', () => {
  for (const level of LEVELS) {
    if (!level.frq) continue; // sandbox / non-FRQ levels are not graded here
    const frq = level.frq;

    it(`L${level.id} ${level.title}: FRQ parts are self-consistent`, () => {
      const env = givensEnv(frq.givens);
      for (const part of frq.parts) {
        if (part.kind === 'numeric') {
          const answer = String(part.canonical!(env));
          expect(
            checkPart(part, answer, frq.givens),
            `L${level.id} part ${part.id}: canonical answer ${answer} fails its own grader (tolerance too tight?)`,
          ).toBe(true);
        } else if (part.kind === 'symbolic') {
          expect(
            Number.isFinite(part.canonical!(env)),
            `L${level.id} part ${part.id}: canonical is not finite at the given values`,
          ).toBe(true);
        } else {
          // choice: a correct index must be defined and in range
          expect(
            typeof part.correct === 'number' &&
              part.correct >= 0 &&
              (part.choices?.length ?? 0) > part.correct,
            `L${level.id} part ${part.id}: choice has no valid correct index`,
          ).toBe(true);
        }
      }
    });

    it(`L${level.id} ${level.title}: reference build reaches the objective with realism on`, () => {
      const o = play(level, SOLUTIONS[level.id]!);
      expect(
        o.failure,
        `L${level.id} reference build failed: ${o.failure} (maxG ${o.maxG.toFixed(2)}, finalV ${o.finalV.toFixed(2)})`,
      ).toBe(null);
      const obj = objectiveMet(level, o);
      expect(obj.ok, `L${level.id} objective not met: ${obj.label}`).toBe(true);
    });

    if (frq.confirm) {
      const confirm = frq.confirm;
      it(`L${level.id} ${level.title}: confirm matches the derivation`, () => {
        const o = play(level, SOLUTIONS[level.id]!);
        const measured =
          confirm.measure === 'speed-at-gate' && confirm.gateId
            ? o.gateSpeeds[confirm.gateId]
            : o.finalV;
        expect(
          measured,
          `L${level.id} confirm measurement '${confirm.gateId ?? 'final-velocity'}' was never recorded`,
        ).toBeTypeOf('number');
        const expected = confirm.canonical({
          ...givensEnv(frq.givens),
          h: o.releaseHeight,
          // Mirror the app: confirm against the build's actual spring compression,
          // not the level default (the player sets it via the knob).
          ...(o.springX !== null ? { x: o.springX } : {}),
        });
        expect(
          Math.abs((measured as number) - expected),
          `L${level.id} confirm off: measured ${(measured as number).toFixed(2)} vs expected ${expected.toFixed(2)} (tol ${confirm.tolerance})`,
        ).toBeLessThanOrEqual(confirm.tolerance);
      });
    }
  }
});
