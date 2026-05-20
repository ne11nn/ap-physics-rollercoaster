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
import { Cameras, CAM_MODES, type CamMode } from './render/Cameras';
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
import { RideSummary, type RideStats, type RideOutcome } from './ui/RideSummary';
import { Onboarding } from './ui/Onboarding';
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
  private goalBeacon: THREE.Group;
  private startPad: THREE.Group;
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
  // Ride stats (post-ride summary).
  private topSpeed = 0;
  private peakHeight = 0;
  private airtime = 0;
  private rideTime = 0;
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
  private summary!: RideSummary;
  private onboarding!: Onboarding;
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
      new THREE.CylinderGeometry(1, 1, 0.4, 36),
      new THREE.MeshStandardMaterial({
        color: 0x37e0a0,
        emissive: 0x0c7d54,
        emissiveIntensity: 0.6,
        transparent: true,
        opacity: 0.85,
      }),
    );
    this.scene.scene.add(this.goalMesh);
    this.goalBeacon = this.makeGoalBeacon();
    this.scene.scene.add(this.goalBeacon);
    this.startPad = this.makeStartPad();
    this.scene.scene.add(this.startPad);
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
        this.summary.hide();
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
      onCamMode: (m) => this.setCamMode(m),
      onRecenter: () => {
        this.setCamMode('orbit');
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
    this.installTrackPicker();

    this.summary = new RideSummary({
      onNext: () => {
        const idx = LEVELS.findIndex((l) => l.id === this.level.id);
        const nxt = LEVELS[idx + 1];
        if (nxt) this.load(nxt);
      },
      onRetry: () => {
        if (this.mode !== 'RIDE') this.testRide();
      },
      onDismiss: () => {},
      hasNext: () => {
        const idx = LEVELS.findIndex((l) => l.id === this.level.id);
        return idx >= 0 && idx < LEVELS.length - 1;
      },
    });
    this.onboarding = new Onboarding();

    const rightZone = document.createElement('aside');
    rightZone.className = 'rc-root rc-zone rc-zone--right';
    rightZone.setAttribute('aria-label', 'Objective and tutorial');
    rightZone.append(this.objective.el, this.pieceProps.el);

    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.append(
      this.drawer.el,
      rightZone,
      this.dock.el,
      this.sceneEditor.label,
      this.summary.el,
      this.onboarding.helpBtn,
      this.onboarding.el,
    );
    mount.append(hud);

    // Layout preview switcher — lets Brian try 4 distinct "room for the
    // coaster" directions live without separate gallery pages. Removed once
    // a direction is picked and hardened in.
    const layouts: { id: string; label: string }[] = [
      { id: 'original', label: 'Original' },
      { id: 'cinema', label: 'Cinema' },
      { id: 'edge', label: 'Edge tab' },
      { id: 'ribbon', label: 'Ribbon' },
      { id: 'compact', label: 'Compact' },
    ];
    let saved = 'original';
    try {
      const v = localStorage.getItem('rc-layout-preview');
      if (v && layouts.some((l) => l.id === v)) saved = v;
    } catch {}
    hud.setAttribute('data-layout', saved);
    const sw = document.createElement('div');
    sw.className = 'rc-root rc-layout-sw';
    sw.setAttribute('aria-label', 'Layout preview');
    for (const l of layouts) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rc-layout-sw__btn';
      b.textContent = l.label;
      b.dataset.id = l.id;
      b.dataset.active = saved === l.id ? 'true' : 'false';
      b.addEventListener('click', () => {
        hud.setAttribute('data-layout', l.id);
        try {
          localStorage.setItem('rc-layout-preview', l.id);
        } catch {}
        sw.querySelectorAll<HTMLButtonElement>('button').forEach((x) => {
          x.dataset.active = x.dataset.id === l.id ? 'true' : 'false';
        });
      });
      sw.append(b);
    }
    hud.append(sw);

    requestAnimationFrame((t) => {
      this.last = t;
      this.loop(t);
    });
  }

  // --- World markers ------------------------------------------------------
  private makeGoalBeacon(): THREE.Group {
    const g = new THREE.Group();
    // Tall translucent column visible across the whole park — the player can
    // always see WHERE to build toward, the #1 thing the old build lacked.
    const col = new THREE.Mesh(
      new THREE.CylinderGeometry(1.4, 1.4, 70, 24, 1, true),
      new THREE.MeshBasicMaterial({
        color: 0x37e0a0,
        transparent: true,
        opacity: 0.16,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      }),
    );
    col.position.y = 35;
    const core = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 70, 8),
      new THREE.MeshBasicMaterial({
        color: 0x9bffd9,
        transparent: true,
        opacity: 0.5,
        fog: false,
      }),
    );
    core.position.y = 35;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(4.4, 5.2, 48),
      new THREE.MeshBasicMaterial({
        color: 0x37e0a0,
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
      }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.06;
    g.add(col, core, ring);
    return g;
  }

  private makeStartPad(): THREE.Group {
    const g = new THREE.Group();
    const deck = new THREE.Mesh(
      new THREE.BoxGeometry(7, 0.5, 6),
      new THREE.MeshStandardMaterial({ color: 0x2c3650, roughness: 0.8 }),
    );
    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(7.3, 0.16, 6.3),
      new THREE.MeshStandardMaterial({
        color: 0xf9851f,
        emissive: 0x582700,
        emissiveIntensity: 0.4,
        roughness: 0.5,
      }),
    );
    trim.position.y = 0.28;
    g.add(deck, trim);
    return g;
  }

  // --- Camera modes -------------------------------------------------------
  private setCamMode(m: CamMode): void {
    this.cameras.setMode(m);
    this.dock.setCamMode(m);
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
    this.summary.hide();
    this.goalMesh.position.set(
      level.goal.pos[0],
      level.goal.pos[1] + 0.22,
      level.goal.pos[2],
    );
    this.goalMesh.scale.set(level.goal.radius, 1, level.goal.radius);
    this.goalBeacon.position.set(level.goal.pos[0], level.goal.pos[1], level.goal.pos[2]);
    this.startPad.position.set(
      level.start.pos[0],
      level.start.pos[1] - 0.3,
      level.start.pos[2],
    );

    // Build mode starts with the scene clear — the lab opens on a ride, or
    // when the player taps the left edge tab (the status line points to it
    // for gated levels). Keeps the build/edit area unoccluded.
    this.drawer.setOpen(false);
    this.objective.setLevel(level);
    this.objective.setProgress(
      LEVELS.findIndex((l) => l.id === level.id) + 1,
      LEVELS.length,
    );
    this.dock.setKinds(this.level.palette);
    this.setupGate();
    this.recompile(true);
    this.afterSelectionChange();
    this.setCamMode('orbit');
    // Frame the WHOLE picture: start pad + track + goal beacon.
    this.cameras.setFocusPoints([
      level.start.pos as [number, number, number],
      level.goal.pos as [number, number, number],
    ]);
    if (this.track) this.cameras.frame(this.track);
    const gated = !!this.level.gate;
    this.objective.setStatus(
      gated
        ? 'Build a track from the start to the green goal beacon. This level also has a Challenge — open the Physics Lab (left edge) to answer it.'
        : 'Build a track from the start platform to the green goal beacon, then press Test Ride.',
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
    // Don't force the (wide) lab open over the build area — the status line
    // points the student to it. The lab still auto-opens for the ride.
  }

  // structural = an add / remove / level-load: rebuild the props DOM. A live
  // slider/drag tweak passes false so the user's orbit view stays put and the
  // control being dragged is not destroyed by a props re-render.
  private recompile(structural: boolean): void {
    this.compiled = this.builder.compile(this.level?.mass ?? 1);
    this.track = new Track3D(this.compiled.controlPoints, false);
    if (this.trackMesh) {
      this.scene.scene.remove(this.trackMesh.group);
      this.scene.scene.remove(this.trackMesh.pickGroup);
      this.scene.scene.remove(this.trackMesh.outlineGroup);
      this.trackMesh.dispose();
    }
    if (this.supports) {
      this.scene.scene.remove(this.supports.group);
      this.supports.dispose();
    }
    this.trackMesh = new TrackMesh(this.track, this.compiled);
    this.supports = new Supports(this.track);
    this.scene.scene.add(this.trackMesh.group);
    this.scene.scene.add(this.trackMesh.pickGroup);
    this.scene.scene.add(this.trackMesh.outlineGroup);
    this.scene.scene.add(this.supports.group);
    this.placeCars(0, 0);
    this.syncSelection();
    if (structural) {
      this.pieceProps.render(this.builder.list(), this.selected);
      this.dock.setSelected(this.builder.list()[this.selected] ?? null);
    }
  }

  private scheduleParamRecompile(): void {
    if (this.recompilePending) return;
    this.recompilePending = true;
    requestAnimationFrame(() => {
      this.recompilePending = false;
      this.recompile(false);
    });
  }

  // Canvas pointer-click ⇒ pick the piece under the cursor. Bubble-phase, so
  // an arrow-grab in SceneEditor (capture-phase) has already stopImmediate-d
  // before we run; same with the existing edit gizmo. Click-vs-drag is
  // disambiguated by total movement between down and up (> 5px = OrbitControls
  // drag, not a click).
  private installTrackPicker(): void {
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const canvas = this.scene.canvas;
    let downX = 0;
    let downY = 0;
    let armed = false;
    const computeNdc = (e: PointerEvent): void => {
      const r = canvas.getBoundingClientRect();
      ndc.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -(((e.clientY - r.top) / r.height) * 2 - 1),
      );
    };
    canvas.addEventListener('pointerdown', (e) => {
      if (this.mode === 'RIDE') {
        armed = false;
        return;
      }
      armed = true;
      downX = e.clientX;
      downY = e.clientY;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (!armed) return;
      armed = false;
      if (Math.hypot(e.clientX - downX, e.clientY - downY) > 5) return;
      if (!this.trackMesh) return;
      computeNdc(e);
      raycaster.setFromCamera(ndc, this.cameras.camera);
      const hits = raycaster.intersectObjects(this.trackMesh.pickGroup.children, true);
      if (hits.length === 0) {
        // Click on empty space deselects.
        if (this.selected !== -1) {
          this.selected = -1;
          this.afterSelectionChange();
        }
        return;
      }
      let o: THREE.Object3D | null = hits[0]!.object;
      while (o && o.userData['pieceIndex'] === undefined) o = o.parent;
      const idx = o?.userData['pieceIndex'];
      if (typeof idx !== 'number' || idx === this.selected) return;
      this.selected = idx;
      this.afterSelectionChange();
    });
  }

  private syncSelection(): void {
    const list = this.builder.list();
    const piece = list[this.selected] ?? null;
    let endFrame: Frame | null = null;
    if (
      piece &&
      piece.kind !== 'start' &&
      piece.kind !== 'goal' &&
      this.compiled
    ) {
      endFrame = this.compiled.pieceEndFrames[this.selected] ?? null;
    }
    this.sceneEditor.setTarget(this.selected, piece, endFrame);
    if (this.trackMesh) this.trackMesh.setSelectedPiece(this.selected);
  }

  private afterSelectionChange(): void {
    this.pieceProps.render(this.builder.list(), this.selected);
    this.dock.setSelected(this.builder.list()[this.selected] ?? null);
    this.syncSelection();
  }

  // --- Ride ---------------------------------------------------------------
  private testRide(): void {
    if (this.builder.count() === 0) {
      this.objective.setStatus(
        'Add at least one track piece first — a Slope angled downhill is the usual start.',
        'info',
      );
      return;
    }
    this.summary.hide();
    this.builder.ensureGoal();
    this.recompile(true);
    if (!this.track) return;
    const L = this.level;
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
    this.topSpeed = 0;
    this.peakHeight = this.track.positionAt(0)[1];
    this.airtime = 0;
    this.rideTime = 0;
    const gp = this.level.gate;
    this.checkpointS =
      gp && gp.kind === 'predict'
        ? gp.checkpointFraction * this.track.length
        : Infinity;
    this.drawer.bar.reset(budget(this.sim.state, this.track, this.sim.cfg).total);
    this.drawer.calcViz.reset();
    this.sceneEditor.setTarget(-1, null, null);
    this.drawer.setOpen(true);
    this.setCamMode('chase');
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
    this.setCamMode('orbit');
    this.dock.setRiding(false);
    this.syncSelection();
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

  private rideStats(): RideStats {
    return {
      topSpeed: this.topSpeed,
      maxG: this.maxG,
      peakHeight: this.peakHeight,
      rideTime: this.rideTime,
      trackLength: this.track ? this.track.length : 0,
      thermalLost: this.sim ? this.sim.state.eThermal : 0,
      airtime: this.airtime,
    };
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
      // The cart never really got moving — the classic "flat track from rest"
      // misconception. Teach it instead of the cryptic engine message.
      const barelyMoved =
        this.topSpeed < 0.6 && st.s < Math.max(6, this.track.length * 0.04);
      if (barelyMoved) {
        const msg =
          'The cart never got moving. It starts at rest, so it needs to go DOWNHILL first — gravity converts height into speed. Add a Slope piece angled downward (negative grade) right after the start. Flat or uphill track from a standstill goes nowhere.';
        this.objective.setStatus(msg, 'fail');
        this.summary.show('failed', 'The cart did not move', msg, null);
        return;
      }
      const diag = diagnose(run.failure as FailureKind, {
        v: st.v,
        s: st.s,
        height: this.track.positionAt(st.s)[1],
        eThermal: st.eThermal,
        rho: fr.kappa > 1e-6 ? 1 / fr.kappa : 999,
        vHave2: v2,
        vNeed2: need2,
        dh: Math.max(0, (need2 - v2) / (2 * this.level.g)),
        gForce: this.maxG,
      });
      this.objective.setStatus(`Run failed. ${diag}`, 'fail');
      this.summary.show('failed', 'Run failed', diag, this.rideStats());
      return;
    }

    if (allMet && this.symbolicRequired && !this.symbolicPassed) {
      const msg =
        'Track works — now derive the formula and enter it in the Physics Lab Challenge (left edge) to clear this level.';
      this.objective.setStatus(msg, 'info');
      this.summary.show('gate', 'Track works — one step left', msg, this.rideStats());
      return;
    }

    if (allMet) {
      const msg = `Every requirement met. Energy lost to heat: ${this.sim.state.eThermal.toFixed(0)} J.`;
      this.objective.setStatus(`Cleared! ${msg}`, 'ok');
      const outcome: RideOutcome = 'cleared';
      this.summary.show(
        outcome,
        `Level ${this.level.id} cleared — ${this.level.title}`,
        msg,
        this.rideStats(),
      );
      return;
    }

    const missing = statuses.filter((s) => !s.met).map((s) => s.label);
    const msg = `Reached the end, but still missing: ${missing.join('; ')}.`;
    this.objective.setStatus(msg, 'info');
    this.summary.show('reached', 'Almost there', msg, this.rideStats());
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
    this.rideTime += PHYS_DT;
    if (this.ghost && !this.ghost.done) this.ghost.step(PHYS_DT);
    const st = this.sim.state;
    this.topSpeed = Math.max(this.topSpeed, Math.abs(st.v));
    this.peakHeight = Math.max(
      this.peakHeight,
      this.track.positionAt(st.s)[1],
    );
    if (r.gForce < 0.25) this.airtime += PHYS_DT;
    if (
      this.checkpointKE === null &&
      st.s >= this.checkpointS &&
      this.checkpointS !== Infinity
    ) {
      this.checkpointKE = budget(st, this.track, this.sim.cfg).ke;
    }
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

  // Open the first-run intro once the UI is mounted.
  start(): void {
    this.onboarding.maybeAutoOpen();
  }
}
