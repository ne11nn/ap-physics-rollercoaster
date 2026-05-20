import * as THREE from 'three';
import { Track3D } from './physics/Track3D';
import { Simulation } from './physics/Simulation';
import { budget } from './physics/energy';
import { diagnose } from './physics/diagnose';
import { frictionAccelMag, dragAccelMag } from './physics/forces';
import type { FailureKind } from './physics/types';
import { unit } from './physics/vec3';
import { Scene } from './render/Scene';
import { TrackMesh } from './render/TrackMesh';
import { Supports } from './render/Supports';
import { CarMesh } from './render/CarMesh';
import { Cameras, CAM_MODES } from './render/Cameras';
import { TrackBuilder } from './builder/TrackBuilder';
import { PIECES } from './builder/pieces';
import type { Frame } from './builder/frame';
import { Objective } from './ui/Objective';
import { PieceProps } from './ui/PieceProps';
import { PhysicsDrawer } from './ui/PhysicsDrawer';
import { Dock } from './ui/Dock';
import { SceneEditor } from './ui/SceneEditor';
import { SymbolicGate } from './ui/SymbolicGate';
import { PredictGate } from './ui/PredictGate';
import { evaluateRequirements, type Level, type RunResult } from './levels/types';
import { LEVELS, getLevel } from './levels/registry';

const PHYS_DT = 1 / 600;
const MAX_FRAME = 0.05;

type Mode = 'BUILD' | 'RIDE';

export class Game {
  private scene: Scene;
  private cameras: Cameras;
  private level!: Level;
  private builder!: TrackBuilder;
  private track: Track3D | null = null;
  private compiled!: ReturnType<TrackBuilder['compile']>;
  private trackMesh: TrackMesh | null = null;
  private supports: Supports | null = null;
  private car = new CarMesh(0xff5a3c, 1);
  private ghostCar = new CarMesh(0x6cf0c2, 0.32);
  private goalMesh: THREE.Mesh;
  private sim: Simulation | null = null;
  private ghost: Simulation | null = null;
  private mode: Mode = 'BUILD';
  private selected = -1;
  private last = 0;
  private acc = 0;
  private lastAccel = 0;
  private maxG = 0;
  private prevEThermal = 0;
  private finished = false;
  // Gates
  private symbolicGate: SymbolicGate | null = null;
  private predictGate: PredictGate | null = null;
  private symbolicRequired = false;
  private symbolicPassed = false;
  private checkpointS = Infinity;
  private checkpointKE: number | null = null;
  // UI
  private objective: Objective;
  private pieceProps: PieceProps;
  private drawer: PhysicsDrawer;
  private dock!: Dock;
  private sceneEditor!: SceneEditor;
  private recompilePending = false;

  constructor(mount: HTMLElement) {
    this.scene = new Scene(mount);
    this.cameras = new Cameras(
      new Track3D([
        [0, 1, 0],
        [10, 1, 0],
      ]),
      this.scene.canvas,
    );
    this.goalMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(1, 1, 0.5, 28),
      new THREE.MeshBasicMaterial({
        color: 0x5ee0a0,
        transparent: true,
        opacity: 0.55,
      }),
    );
    this.scene.scene.add(this.goalMesh);
    this.scene.scene.add(this.car.object);
    this.scene.scene.add(this.ghostCar.object);

    this.objective = new Objective({
      levels: LEVELS.map((l) => ({ id: l.id, title: l.title })),
      onSelectLevel: (id) => this.load(getLevel(id)),
    });
    this.pieceProps = new PieceProps({
      onSetParam: (i, key, val) => {
        this.builder.setParam(i, key, val);
        this.scheduleParamRecompile();
      },
      onSelect: (i) => {
        this.selected = i;
        this.afterSelectionChange();
      },
      onDelete: (i) => {
        this.builder.removeAt(i);
        this.selected = -1;
        this.recompile(true);
      },
    });
    this.drawer = new PhysicsDrawer();

    this.dock = new Dock({
      onPick: (k) => {
        this.builder.add(k);
        this.selected = this.builder.list().length - 1;
        this.recompile(true);
      },
      onUndo: () => {
        this.builder.removeLast();
        this.selected = -1;
        this.recompile(true);
      },
      onStep: (key, dir) => {
        const piece = this.builder.list()[this.selected];
        if (!piece) return;
        const meta = PIECES[piece.kind].params.find((p) => p.key === key);
        if (!meta) return;
        const cur = piece.params[key] ?? meta.default;
        const next = Math.max(
          meta.min,
          Math.min(meta.max, cur + dir * meta.step),
        );
        this.builder.setParam(this.selected, key, next);
        this.recompile(true);
      },
      onTestRide: () => {
        if (this.mode === 'RIDE') {
          this.finished = true;
          this.endRide(false, null);
        } else this.testRide();
      },
      onCam: () => {
        const i = CAM_MODES.indexOf(this.cameras.mode);
        this.cameras.setMode(CAM_MODES[(i + 1) % CAM_MODES.length]!);
      },
      onRecenter: () => {
        this.cameras.setMode('orbit');
        if (this.track) this.cameras.frame(this.track);
      },
    });

    this.sceneEditor = new SceneEditor(
      this.scene.canvas,
      this.cameras.camera,
      {
        onDrag: (i, key, val) => {
          this.builder.setParam(i, key, val);
          this.scheduleParamRecompile();
        },
        onCommit: () => {
          this.recompile(false);
          this.afterSelectionChange();
        },
        lockCamera: () => this.cameras.setControlsEnabled(false),
        unlockCamera: () => this.cameras.setControlsEnabled(true),
      },
    );
    this.scene.scene.add(this.sceneEditor.handle);

    const rightZone = document.createElement('aside');
    rightZone.className = 'rc-root rc-zone rc-zone--right';
    rightZone.setAttribute('aria-label', 'Objective and tutorial');
    const help = document.createElement('div');
    help.className = 'rc-howto';
    help.innerHTML =
      '<b>How it works</b>' +
      '<span>1 — Add pieces from the dock to extend the track toward the green goal.</span>' +
      '<span>2 — Click a placed piece, then drag its orange handle in the scene (or use the dock steppers).</span>' +
      '<span>3 — Press Test Ride. Drag to orbit, scroll to zoom.</span>';
    rightZone.append(this.objective.el, help, this.pieceProps.el);

    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.append(
      this.drawer.el,
      rightZone,
      this.dock.el,
      this.sceneEditor.label,
    );
    mount.append(hud);

    requestAnimationFrame((t) => {
      this.last = t;
      this.loop(t);
    });
  }

  // --- Level / builder ----------------------------------------------------
  private startFrame(): Frame {
    const dir = unit(this.level.start.heading);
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
      pos: [...this.level.start.pos] as [number, number, number],
      dir: dir as [number, number, number],
      up,
    };
  }

  load(level: Level): void {
    this.level = level;
    this.builder = new TrackBuilder(this.startFrame());
    this.selected = -1;
    this.mode = 'BUILD';
    this.finished = false;
    this.goalMesh.position.set(
      level.goal.pos[0],
      level.goal.pos[1] + 0.25,
      level.goal.pos[2],
    );
    this.goalMesh.scale.set(level.goal.radius, 1, level.goal.radius);

    this.objective.setLevel(level);
    this.dock.setKinds(this.level.palette);
    this.setupGate();
    this.recompile(true);
    this.afterSelectionChange();
    this.cameras.setMode('orbit');
    if (this.track) this.cameras.frame(this.track); // initial framing only
    this.objective.setStatus(
      'Build a track from the start to the green goal, then Test Ride.',
      'info',
    );
  }

  private setupGate(): void {
    this.symbolicGate = null;
    this.predictGate = null;
    this.symbolicRequired = false;
    this.symbolicPassed = false;
    this.checkpointS = Infinity;
    this.checkpointKE = null;
    const g = this.level.gate;
    if (!g) {
      this.drawer.mountGate(null);
      return;
    }
    if (g.kind === 'symbolic') {
      this.symbolicRequired = true;
      this.symbolicGate = new SymbolicGate(g, () => {
        this.symbolicPassed = true;
        if (this.finished) this.evaluateAndReport(this.lastRun());
      });
      this.drawer.mountGate(this.symbolicGate.el);
    } else {
      this.predictGate = new PredictGate(g, () => {});
      this.drawer.mountGate(this.predictGate.el);
    }
    this.drawer.setOpen(true); // a gated level needs the lab visible
  }

  // structural = an add / remove / level-load: it's fine to reframe the
  // camera and rebuild the props DOM. A live slider tweak passes false so the
  // user's current orbit view stays put and the slider being dragged is not
  // destroyed by a props re-render.
  private recompile(structural: boolean): void {
    this.compiled = this.builder.compile(this.level?.mass ?? 1);
    this.track = new Track3D(this.compiled.controlPoints, false);
    if (this.trackMesh) {
      this.scene.scene.remove(this.trackMesh.group);
      this.trackMesh.dispose();
    }
    if (this.supports) {
      this.scene.scene.remove(this.supports.group);
      this.supports.dispose();
    }
    this.trackMesh = new TrackMesh(this.track);
    this.supports = new Supports(this.track);
    this.scene.scene.add(this.trackMesh.group);
    this.scene.scene.add(this.supports.group);
    this.placeCars(0, 0);
    this.syncSelection();
    if (structural) {
      // No camera reframe here — snapping the view back on every add/edit is
      // what made the camera feel uncontrollable. The view only reframes on
      // level load and the explicit Recenter button.
      this.pieceProps.render(this.builder.list(), this.selected);
      this.dock.setSelected(this.builder.list()[this.selected] ?? null);
    }
  }

  // Drags (scene handle or dock steppers) route here: coalesce the heavy
  // track rebuild to one per animation frame so editing stays smooth, and
  // never reframe the camera or rebuild the props/dock DOM mid-interaction.
  private scheduleParamRecompile(): void {
    if (this.recompilePending) return;
    this.recompilePending = true;
    requestAnimationFrame(() => {
      this.recompilePending = false;
      this.recompile(false);
    });
  }

  // Move the scene-editor handle onto the selected piece's end control point.
  private syncSelection(): void {
    const list = this.builder.list();
    const piece = list[this.selected] ?? null;
    let endPos: [number, number, number] | null = null;
    if (
      piece &&
      piece.kind !== 'start' &&
      piece.kind !== 'goal' &&
      this.compiled
    ) {
      const ci = this.compiled.pieceEnds[this.selected];
      const c = ci != null ? this.compiled.controlPoints[ci] : undefined;
      if (c) endPos = [c[0], c[1], c[2]];
    }
    this.sceneEditor.setTarget(this.selected, piece, endPos);
  }

  // Selection changed (clicked a placed piece): refresh both the right-zone
  // props list and the dock steppers, and move the handle.
  private afterSelectionChange(): void {
    this.pieceProps.render(this.builder.list(), this.selected);
    this.dock.setSelected(this.builder.list()[this.selected] ?? null);
    this.syncSelection();
  }

  // --- Ride ---------------------------------------------------------------
  private testRide(): void {
    if (this.builder.list().length === 0) {
      this.objective.setStatus(
        'Add at least one track piece in Step 1, then Test Ride.',
        'info',
      );
      return;
    }
    this.builder.ensureGoal();
    this.recompile(true);
    if (!this.track) return;
    const L = this.level;
    // loopSpans are in TrackBuilder piece-length units; the Simulation works
    // in Track3D's Catmull-Rom arc length (a different total). Map by FRACTION
    // of total length — robust to the difference, since the spline preserves
    // relative arc-length spacing of near-uniform control points.
    const bTotal = this.compiled.length || 1;
    const tLen = this.track.length;
    const loopSpans = this.compiled.loopSpans.map(
      ([a, b]) => [(a / bTotal) * tLen, (b / bTotal) * tLen] as [number, number],
    );
    const inLoop = (s: number): boolean =>
      loopSpans.some(([a, b]) => s >= a && s <= b);
    // Map builder-length s to track-length s using the same fraction-of-total
    // remap as loopSpans.
    const remap = (sBuilder: number): number => (sBuilder / bTotal) * tLen;
    // Spring launcher (when present) replaces the level's release-from-rest v0
    // with the launch speed v0 = x * sqrt(k/m). Computed in TrackBuilder.compile.
    const v0 = this.compiled.springLauncher?.v0 ?? L.start.v0;
    // Friction zones: muAt is keyed by builder s; convert track s back before lookup.
    const muOverride = this.compiled.muAt
      ? (s: number): number | null =>
          this.compiled.muAt((s * bTotal) / tLen)
      : undefined;
    // Speed gates: remap their s into track-length space.
    const gates = this.compiled.speedGates.map((g) => ({
      s: remap(g.s),
      gateId: g.gateId,
    }));
    // Launch ramp: remap sEnd; pos/dir come from world space, no remap.
    const launchRamp = this.compiled.launchRamp
      ? {
          sEnd: remap(this.compiled.launchRamp.sEnd),
          pos: this.compiled.launchRamp.pos,
          dir: this.compiled.launchRamp.dir,
          catchPos: this.compiled.launchRamp.catchPos,
          catchRadius: this.compiled.launchRamp.catchRadius,
        }
      : undefined;
    this.sim = new Simulation(
      this.track,
      { g: L.g, mass: L.mass, mu: L.mu, drag: L.drag },
      0,
      v0,
      {
        loopRegion: loopSpans.length ? inLoop : undefined,
        appliedForce: (s) => this.compiled.appliedForceAt((s * bTotal) / tLen),
        goalS: this.track.length,
        muOverride,
        gates: gates.length ? gates : undefined,
        launchRamp,
      },
    );
    this.ghost = new Simulation(
      this.track,
      { g: L.g, mass: L.mass, mu: 0, drag: 0 },
      0,
      v0,
      { goalS: this.track.length },
    );
    this.mode = 'RIDE';
    this.finished = false;
    this.maxG = 0;
    this.acc = 0;
    this.prevEThermal = 0;
    this.checkpointKE = null;
    const gp = this.level.gate;
    this.checkpointS =
      gp && gp.kind === 'predict'
        ? gp.checkpointFraction * this.track.length
        : Infinity;
    this.drawer.bar.reset(budget(this.sim.state, this.track, this.sim.cfg).total);
    this.drawer.calcViz.reset();
    this.sceneEditor.setTarget(-1, null, null); // no handle while riding
    this.drawer.setOpen(true); // the lab's live data is the point of a ride
    this.cameras.setMode('chase');
    this.dock.setRiding(true);
    this.objective.setStatus(`Riding ${L.title}…`, 'info');
  }

  private lastRun(): RunResult {
    const finalV = this.sim?.state.v ?? 0;
    const finalKE = 0.5 * this.level.mass * finalV * finalV;
    return {
      reachedGoal: this.lastReached,
      maxGForce: this.maxG,
      loopDetached: this.lastFailure === 'loop-top-detach',
      failure: this.lastFailure,
      finalV,
      finalKE,
      gateSpeeds: { ...(this.sim?.gateSpeeds ?? {}) },
      landedAt: this.sim?.ballistic?.landingPos as
        | [number, number, number]
        | undefined,
      energyLost: this.sim?.state.eThermal ?? 0,
    };
  }
  private lastReached = false;
  private lastFailure: FailureKind | null = null;

  private endRide(reached: boolean, failure: FailureKind | null): void {
    this.finished = true;
    this.mode = 'BUILD';
    this.cameras.setMode('orbit');
    this.dock.setRiding(false);
    this.syncSelection(); // restore the edit handle for the selected piece
    this.lastReached = reached;
    this.lastFailure = failure;
    if (this.predictGate)
      this.predictGate.reveal(
        this.checkpointKE ??
          (this.sim && this.track
            ? budget(this.sim.state, this.track, this.sim.cfg).ke
            : 0),
      );
    this.evaluateAndReport(this.lastRun());
  }

  private evaluateAndReport(run: RunResult): void {
    if (!this.sim || !this.track) return;
    const statuses = evaluateRequirements(
      this.level,
      this.builder,
      this.compiled,
      run,
    );
    this.objective.setChips(statuses);
    const allMet = statuses.every((s) => s.met);
    if (run.failure) {
      const st = this.sim.state;
      const fr = this.track.frameAt(st.s);
      const v2 = st.v * st.v;
      const need2 = Math.max(0, (-this.level.g * fr.N[1]) / (fr.kappa || 1e-9));
      this.objective.setStatus(
        `Failed (${run.failure}). ` +
          diagnose(run.failure as FailureKind, {
            v: st.v,
            s: st.s,
            height: this.track.positionAt(st.s)[1],
            eThermal: st.eThermal,
            rho: fr.kappa > 1e-6 ? 1 / fr.kappa : 999,
            vHave2: v2,
            vNeed2: need2,
            dh: Math.max(0, (need2 - v2) / (2 * this.level.g)),
            gForce: this.maxG,
          }),
        'fail',
      );
      return;
    }
    if (allMet && this.symbolicRequired && !this.symbolicPassed) {
      this.objective.setStatus(
        'Track works — now derive and enter the formula in the Physics Lab to clear this level.',
        'info',
      );
      return;
    }
    if (allMet) {
      this.objective.setStatus(
        `Cleared! Every requirement met. Thermal lost ${this.sim.state.eThermal.toFixed(0)} J.`,
        'ok',
      );
      return;
    }
    const missing = statuses.filter((s) => !s.met).map((s) => s.label);
    this.objective.setStatus(
      `Reached the end, but missing: ${missing.join('; ')}.`,
      'info',
    );
  }

  private placeCars(s: number, gs: number): void {
    if (!this.track) return;
    this.car.place(this.track, s, this.compiled.upAt(s));
    this.ghostCar.object.visible = this.mode === 'RIDE';
    if (this.ghost && this.mode === 'RIDE')
      this.ghostCar.place(this.track, gs, this.compiled.upAt(gs));
  }

  private rideStep(): void {
    if (!this.sim || !this.track || this.finished) return;
    const r = this.sim.step(PHYS_DT);
    this.lastAccel = r.accel;
    this.maxG = Math.max(this.maxG, r.gForce);
    if (this.ghost && !this.ghost.done) this.ghost.step(PHYS_DT);
    const st = this.sim.state;
    if (
      this.checkpointKE === null &&
      st.s >= this.checkpointS &&
      this.checkpointS !== Infinity
    ) {
      this.checkpointKE = budget(st, this.track, this.sim.cfg).ke;
    }
    // Feed the calculus-visibility panel.
    const cfg = this.sim.cfg;
    const fr = this.track.frameAt(st.s);
    const resistive =
      cfg.mass *
      (frictionAccelMag(fr, st.v, cfg) + dragAccelMag(st.v, cfg));
    this.drawer.calcViz.update({
      s: st.s,
      v: st.v,
      accel: r.accel,
      tangentialForce: cfg.mass * r.accel,
      frictionPower: resistive * Math.abs(st.v),
      dEthermal_dt: (st.eThermal - this.prevEThermal) / PHYS_DT,
    });
    this.prevEThermal = st.eThermal;
    const p = this.track.positionAt(st.s);
    const gp = this.level.goal.pos;
    if (
      Math.hypot(p[0] - gp[0], p[1] - gp[1], p[2] - gp[2]) <=
      this.level.goal.radius
    ) {
      this.endRide(true, null);
      return;
    }
    if (this.sim.done) this.endRide(false, this.sim.failure);
  }

  private loop = (t: number): void => {
    const dt = Math.min(MAX_FRAME, (t - this.last) / 1000);
    this.last = t;
    if (this.mode === 'RIDE' && !this.finished && this.sim && this.track) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= PHYS_DT && n < 600 && !this.finished) {
        this.rideStep();
        this.acc -= PHYS_DT;
        n++;
      }
      if (this.sim && this.track) {
        this.placeCars(this.sim.state.s, this.ghost?.state.s ?? 0);
        const b = budget(this.sim.state, this.track, this.sim.cfg);
        this.drawer.bar.update(b);
        const fr = this.track.frameAt(this.sim.state.s);
        const Nmag = Math.abs(
          this.sim.cfg.mass * this.sim.state.v * this.sim.state.v * fr.kappa +
            this.sim.cfg.mass * this.sim.cfg.g * fr.N[1],
        );
        this.drawer.readouts.update({
          v: this.sim.state.v,
          h: this.track.positionAt(this.sim.state.s)[1],
          normalForce: Nmag,
          gForce: Nmag / (this.sim.cfg.mass * this.sim.cfg.g),
          dvdt: this.lastAccel,
        });
      }
    }
    this.cameras.update(
      this.track ??
        new Track3D([
          [0, 0, 0],
          [1, 0, 0],
        ]),
      this.sim?.state.s ?? 0,
      dt,
    );
    this.sceneEditor.update();
    this.scene.render(this.cameras.camera);
    requestAnimationFrame(this.loop);
  };
}
