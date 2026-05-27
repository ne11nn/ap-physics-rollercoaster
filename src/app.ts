import * as THREE from 'three';
import { Track3D } from './physics/Track3D';
import { Simulation } from './physics/Simulation';
import { budget } from './physics/energy';
import { diagnose } from './physics/diagnose';
import type { FailureKind, StepResult } from './physics/types';
import { unit } from './physics/vec3';
import { Scene } from './render/Scene';
import { TrackMesh } from './render/TrackMesh';
import { Supports } from './render/Supports';
import { CarMesh } from './render/CarMesh';
import { Cameras, CAM_MODES, type CamMode } from './render/Cameras';
import { PrimitiveDecor } from './render/Primitives';
import { PrimitiveLabels } from './render/Labels';
import { TrackBuilder } from './builder/TrackBuilder';
import { PIECES } from './builder/pieces';
import type { Frame } from './builder/frame';
import { Objective } from './ui/Objective';
import { PhysicsDrawer } from './ui/PhysicsDrawer';
import { Dock } from './ui/Dock';
import { SceneEditor } from './ui/SceneEditor';
import { SymbolicGate } from './ui/SymbolicGate';
import { PredictGate } from './ui/PredictGate';
import {
  RideSummary,
  type RideStats,
  type RideOutcome,
  type BuildMatchSummary,
} from './ui/RideSummary';
import { Onboarding } from './ui/Onboarding';
import { Shortcuts } from './ui/Shortcuts';
import { evaluateRequirements, type Level, type RunResult } from './levels/types';
import { LEVELS, getLevel } from './levels/registry';
import { BUILD_TARGETS } from './levels/buildTargets';
import { FRQPanel } from './ui/FRQPanel';
import { evaluateConfirm } from './levels/frq';
import { AudioManager } from './audio/AudioManager';
import { MuteButton } from './ui/MuteButton';
import { SelectionDims } from './render/SelectionDims';
import { CartExplosion } from './render/CartExplosion';
import { DragHandles } from './render/DragHandles';

const PHYS_DT = 1 / 600;
const MAX_FRAME = 0.05;

type Mode = 'BUILD' | 'RIDE';

// Bug C: progress persistence. Versioned key so future format bumps don't collide.
const PROGRESS_KEY = 'rc-progress-v5';
type Progress = { completed: number[] };

function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (
        parsed &&
        typeof parsed === 'object' &&
        'completed' in parsed &&
        Array.isArray((parsed as Progress).completed)
      ) {
        return parsed as Progress;
      }
    }
  } catch {
    // localStorage unavailable or JSON corrupt — fall back to empty
  }
  return { completed: [] };
}

function saveProgress(p: Progress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p));
  } catch {
    // localStorage unavailable — ignore
  }
}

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
  // Progress persistence (Bug C).
  private progress: Progress = loadProgress();
  // Ballistic launch flight: after the cart leaves a launch ramp the sim hands
  // back the whole projectile arc at once; these animate the cart along it (with
  // a held side-on camera) before the run resolves, so the player SEES it fly.
  private flying = false;
  private flightSamples: [number, number, number][] = [];
  private flightT = 0;
  private flightDur = 0;
  private flightHold = 0;
  private flightFailure: FailureKind | null = null;
  // Gates
  private symbolicGate: SymbolicGate | null = null;
  private predictGate: PredictGate | null = null;
  private symbolicRequired = false;
  private symbolicPassed = false;
  private checkpointS = Infinity;
  private checkpointKE: number | null = null;
  // UI
  private objective: Objective;
  private frqPanel: FRQPanel;
  private frqSolved = false;
  private drawer: PhysicsDrawer;
  private levelChip!: HTMLElement;
  private levelSelect!: HTMLSelectElement;
  private levelLv!: HTMLElement;
  private dock!: Dock;
  private sceneEditor!: SceneEditor;
  private summary!: RideSummary;
  private onboarding!: Onboarding;
  private shortcuts!: Shortcuts;
  private recompilePending = false;
  private decor = new PrimitiveDecor();
  private labels = new PrimitiveLabels();
  private dims = new SelectionDims();
  private explosion = new CartExplosion();
  private audio = new AudioManager();
  private muteBtn!: MuteButton;
  // 3D drag-handle gizmos for the level's primary design variable. Synced
  // bidirectionally with the FRQ-panel slider via applyGivenChange and the
  // gizmo's own onChange callback below.
  private handles!: DragHandles;
  // Latest physics step (drives live telemetry), rail-clack pacing cursor, and a
  // guard so a ballistic miss isn't double-exploded (touchdown + run-resolve).
  private lastStep: StepResult | null = null;
  private clackS = 0;
  private explodedThisRun = false;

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

    this.objective = new Objective();
    this.levelChip = this.makeLevelChip();
    this.frqPanel = new FRQPanel({
      onSolvedChange: (solved) => {
        this.frqSolved = solved;
        if (this.finished) this.evaluateAndReport(this.lastRun(), false);
        else this.refreshObjectiveChips();
      },
      onGivenChange: (sym, value) => this.applyGivenChange(sym, value),
      onCheck: (correct) => correct ? this.audio.frqCorrect() : this.audio.frqIncorrect(),
      onUiClick: () => this.audio.uiClick(),
    });
    this.drawer = new PhysicsDrawer();

    this.dock = new Dock({
      onPick: (k) => {
        this.audio.placePiece();
        const at = this.builder.add(k);
        this.selected = at;
        this.recompile(true);
        this.summary.hide();
      },
      onUndo: () => {
        this.audio.undo();
        this.builder.removeLast();
        this.selected = -1;
        this.recompile(true);
      },
      onTestRide: () => {
        this.audio.uiClick();
        if (this.mode === 'RIDE') {
          this.finished = true;
          this.endRide(false, null);
        } else this.testRide();
      },
      onCamMode: (m) => { this.audio.uiClick(); this.setCamMode(m); },
      onRecenter: () => {
        this.audio.uiClick();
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
    this.scene.scene.add(this.decor.group);
    this.scene.scene.add(this.labels.group);
    this.scene.scene.add(this.dims.group);
    this.scene.scene.add(this.explosion.group);
    this.installTrackPicker();
    // 3D drag-handle gizmos. A drag on the gizmo updates the panel given
    // (slider follows) AND the geometry. The reverse path is handled in
    // applyGivenChange — moving the panel slider calls handles.setValue so
    // the gizmo position tracks the slider thumb.
    this.handles = new DragHandles({
      scene: this.scene.scene,
      camera: this.cameras.camera,
      domElement: this.scene.canvas,
    });
    this.handles.onChange((sym, v) => {
      this.frqPanel.setGivenValue(sym, v);
      this.applyGivenChange(sym, v);
    });

    this.summary = new RideSummary({
      onNext: () => {
        this.audio.uiClick();
        const idx = LEVELS.findIndex((l) => l.id === this.level.id);
        const nxt = LEVELS[idx + 1];
        if (nxt) this.load(nxt);
      },
      onRideAgain: () => {
        this.audio.uiClick();
        if (this.mode !== 'RIDE') this.testRide();
      },
      onKeepBuilding: () => {
        // Failed run: dismiss the dialog and stay in build mode. The user wants
        // to tweak their knob/build, NOT re-run the same failing scenario.
        this.audio.uiClick();
      },
      onDismiss: () => { this.audio.uiClick(); },
      hasNext: () => {
        const idx = LEVELS.findIndex((l) => l.id === this.level.id);
        return idx >= 0 && idx < LEVELS.length - 1;
      },
    });
    this.onboarding = new Onboarding();

    this.shortcuts = new Shortcuts({
      addPaletteIndex: (i) => {
        const k = this.level.palette[i];
        if (!k) return;
        this.audio.placePiece();
        const at = this.builder.add(k);
        this.selected = at;
        this.recompile(true);
        this.afterSelectionChange();
        this.summary.hide();
      },
      deleteSelected: () => {
        if (this.selected < 0 || this.builder.isLocked(this.selected)) return;
        this.audio.deletePiece();
        this.builder.removeAt(this.selected);
        this.selected = -1;
        this.recompile(true);
        this.afterSelectionChange();
      },
      nudge: (axis, dir) => { this.audio.nudgeTick(); this.nudgeSelected(axis, dir); },
      undo: () => {
        this.audio.undo();
        this.builder.removeLast();
        this.selected = -1;
        this.recompile(true);
        this.afterSelectionChange();
      },
      deselect: () => { this.selected = -1; this.afterSelectionChange(); },
      testRide: () => {
        this.audio.uiClick();
        if (this.mode === 'RIDE') { this.finished = true; this.endRide(false, null); }
        else this.testRide();
      },
      recenter: () => {
        this.audio.uiClick();
        this.setCamMode('orbit');
        if (this.track) this.cameras.frame(this.track);
      },
      cycleCamera: () => {
        this.audio.uiClick();
        const i = CAM_MODES.indexOf(this.cameras.mode);
        this.setCamMode(CAM_MODES[(i + 1) % CAM_MODES.length]!);
      },
    });

    // Corner-docked HUD: Objectives top-left, Free-Response top-right, Physics
    // Lab bottom-left, build dock bottom-centre, level chip top-centre. Each
    // panel positions itself via its own .rc-* class. The FRQ panel starts
    // hidden and is shown per-level in load() only when the level ships an FRQ.
    this.frqPanel.el.hidden = true;

    this.muteBtn = new MuteButton(this.audio);

    const hud = document.createElement('div');
    hud.className = 'hud';
    hud.append(
      this.levelChip,
      this.objective.el,
      this.frqPanel.el,
      this.drawer.el,
      this.dock.el,
      this.sceneEditor.label,
      this.summary.el,
      this.onboarding.helpBtn,
      this.onboarding.el,
      this.shortcuts.chip,
      this.muteBtn.el,
    );
    mount.append(hud);

    // Lazy-init AudioContext on first user gesture (browser policy).
    const initAudio = (): void => {
      this.audio.init();
      window.removeEventListener('click', initAudio, true);
      window.removeEventListener('keydown', initAudio, true);
    };
    window.addEventListener('click', initAudio, true);
    window.addEventListener('keydown', initAudio, true);
    // Debug-only: expose AudioManager on window for smoke tests.
    (window as unknown as Record<string, unknown>)['__audioMgr'] = this.audio;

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

  // Place the start deck under the release point at height `y` (the tower top on
  // tower levels). Columns/legs are drawn automatically by Supports along the
  // descent, so the deck just needs to sit on top.
  private positionStartPad(y: number): void {
    this.startPad.position.set(
      this.level.start.pos[0],
      y - 0.3,
      this.level.start.pos[2],
    );
  }

  // Top-centre level chip: a coral LV badge + a level dropdown. Replaces the
  // old in-panel selector so the Objectives card stays clean.
  private makeLevelChip(): HTMLElement {
    const chip = document.createElement('div');
    chip.className = 'rc-root rc-levelchip';
    chip.setAttribute('aria-label', 'Level');
    this.levelLv = document.createElement('span');
    this.levelLv.className = 'rc-levelchip__lv';
    this.levelLv.textContent = 'LV 1';
    this.levelSelect = document.createElement('select');
    this.levelSelect.className = 'rc-levelchip__select';
    this.levelSelect.setAttribute('aria-label', 'Select level');
    for (const lv of LEVELS) {
      const o = document.createElement('option');
      o.value = String(lv.id);
      // Bug C: mark completed levels in the dropdown with a check prefix.
      const done = this.progress.completed.includes(lv.id);
      o.textContent = done ? `✓ ${lv.title}` : lv.title;
      if (done) o.dataset['completed'] = 'true';
      this.levelSelect.append(o);
    }
    this.levelSelect.addEventListener('change', () => {
      this.audio.uiClick();
      this.load(getLevel(Number(this.levelSelect.value)));
    });
    chip.append(this.levelLv, this.levelSelect);
    return chip;
  }

  // Bug C: update a single option in the level dropdown to show it as complete.
  private markLevelComplete(id: number): void {
    const opt = Array.from(this.levelSelect.options).find(
      (o) => Number(o.value) === id,
    );
    if (opt && !opt.dataset['completed']) {
      opt.textContent = `✓ ${opt.textContent}`;
      opt.dataset['completed'] = 'true';
    }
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
    this.builder = new TrackBuilder(this.startFrame(), {
      fixedPre: level.fixedPre,
      fixedPost: level.fixedPost,
    });
    // Launch-tower levels: seed the start height + locked descent from the `h`
    // given's default so the geometry matches the knob on first paint.
    if (level.towerHeight && level.frq) {
      const hG = level.frq.givens.find((g) => g.sym === 'h');
      if (hG) {
        this.builder.setStartHeight(hG.value);
        if (level.towerHeight.descentParam) {
          this.builder.setLockedParam('slope', 'drop', hG.value);
        }
      }
    }
    // Slope-steepness levels: seed the descent drop + start height from `s`.
    if (level.steepnessKnob && level.frq) {
      const sG = level.frq.givens.find((g) => g.sym === 's');
      if (sG) {
        const run = level.steepnessKnob.run;
        const drop = (run * sG.value) / Math.sqrt(Math.max(1e-3, 1 - sG.value * sG.value));
        this.builder.setStartHeight(drop);
        this.builder.setLockedParam('slope', 'drop', drop);
      }
    }
    this.selected = -1;
    this.mode = 'BUILD';
    this.finished = false;
    this.summary.reset();
    this.goalMesh.position.set(
      level.goal.pos[0],
      level.goal.pos[1] + 0.22,
      level.goal.pos[2],
    );
    this.goalMesh.scale.set(level.goal.radius, 1, level.goal.radius);
    this.goalBeacon.position.set(level.goal.pos[0], level.goal.pos[1], level.goal.pos[2]);
    // Position the start deck at the actual release height (the seeded tower
    // height on tower levels, else the level's fixed start Y).
    this.positionStartPad(this.builder.startHeight());

    // The compact lab is a small bottom-left corner card now (not the old wide
    // left drawer), so it stays expanded — the stat grid + energy bars read at
    // a glance and fill live during a ride. The player can collapse it via the
    // header chevron if they want the corner clear.
    this.drawer.setOpen(true);
    this.objective.setLevel(level);
    if (level.frq) {
      this.frqPanel.el.hidden = false;
      this.frqPanel.setFRQ(level.frq, level.hint);
      this.frqPanel.setBuildTarget(BUILD_TARGETS[level.id] ?? null);
      this.frqSolved = false;
    } else {
      this.frqPanel.el.hidden = true;
      this.frqPanel.setBuildTarget(null);
      this.frqSolved = true; // sandbox / non-FRQ levels are not gated on solving
    }
    const idx = LEVELS.findIndex((l) => l.id === level.id);
    this.levelLv.textContent = `LV ${idx + 1}`;
    this.levelSelect.value = String(level.id);
    this.drawer.setMode('build');
    this.dims.hide();
    this.explosion.clear();
    this.car.object.visible = true;
    this.dock.setKinds(this.level.palette);
    this.setupGate();
    this.recompile(true);
    this.refreshObjectiveChips();
    this.afterSelectionChange();
    this.setCamMode('orbit');
    // Frame the WHOLE picture: start pad + track + goal beacon.
    this.cameras.setFocusPoints([
      level.start.pos as [number, number, number],
      level.goal.pos as [number, number, number],
    ]);
    if (this.track) this.cameras.frame(this.track);
    // Attach the 3D drag-handle gizmo for whichever primary design variable
    // this level exposes (`h` / `x` / `s`). Sandbox + non-FRQ levels skip it.
    this.handles.attach(this.level, this.builder, this.frqPanel.liveGivens());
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
        if (this.finished) this.evaluateAndReport(this.lastRun(), false);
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
    this.trackMesh = new TrackMesh(this.track, this.compiled, this.builder.list());
    this.supports = new Supports(this.track);
    this.scene.scene.add(this.trackMesh.group);
    this.scene.scene.add(this.trackMesh.pickGroup);
    this.scene.scene.add(this.trackMesh.outlineGroup);
    this.scene.scene.add(this.supports.group);
    this.placeCars(0, 0);
    if (this.track) {
      this.decor.rebuild(this.track, this.compiled, this.builder.list());
      this.labels.rebuild(this.track, this.compiled, this.builder.list());
    }
    this.updateBuildReadouts();
    this.syncSelection();
  }

  // Refresh every build-phase quantitative readout: straight-line distance from
  // the end of the built track to the target, total track length, the launch
  // lip's height (H) and horizontal gap to the pad (D) on launch levels, and the
  // selected piece's horizontal/vertical displacement (shown both in the Physics
  // Lab and as a floating CAD dimension card on the piece). Called on every
  // recompile and selection change so the numbers the player needs are always on
  // screen — not hidden behind solving the FRQ. The FRQ panel's own post-solve
  // lip readout is kept in sync too.
  private updateBuildReadouts(): void {
    if (!this.compiled || !this.level) return;
    const goal = this.level.goal.pos;
    const endPos = this.endFramePos();
    const distToGoal = Math.hypot(
      endPos[0] - goal[0],
      endPos[1] - goal[1],
      endPos[2] - goal[2],
    );
    const trackLength = this.compiled.length;
    // Launch-lip geometry (launch-ramp levels only).
    let lipH: number | null = null;
    let lipD: number | null = null;
    const lr = this.compiled.launchRamp;
    if (this.level.frq && lr) {
      lipH = lr.pos[1] - lr.catchPos[1];
      lipD = Math.hypot(lr.catchPos[0] - lr.pos[0], lr.catchPos[2] - lr.pos[2]);
    }
    // Selected-piece displacement (general: end frame minus start frame).
    let sel: { dx: number; dy: number; len: number } | null = null;
    const i = this.selected;
    const frames = this.compiled.pieceEndFrames;
    const arc = this.compiled.pieceArcEnds;
    const piece = this.builder.list()[i];
    if (i >= 0 && piece && piece.kind !== 'start' && piece.kind !== 'goal' && frames[i]) {
      const end = frames[i]!.pos;
      const start = (i > 0 && frames[i - 1] ? frames[i - 1]!.pos : this.level.start.pos);
      const dx = Math.hypot(end[0] - start[0], end[2] - start[2]);
      const dy = end[1] - start[1];
      const len = (arc[i] ?? 0) - (i > 0 ? (arc[i - 1] ?? 0) : 0);
      sel = { dx, dy, len };
      if (this.mode === 'BUILD') {
        this.dims.show(
          [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2, (start[2] + end[2]) / 2],
          dx, dy, len,
        );
      } else this.dims.hide();
    } else {
      this.dims.hide();
    }
    // Bug D (physics-lab-refactor): setBuildInfo now only uses trackLength and sel.
    // The old fields distToGoal, lipH, lipD were removed from PhysicsDrawer on
    // 2026-05-27 (they duplicated the FRQ Set & Confirm tab). Call site cleaned up.
    this.drawer.setBuildInfo({ trackLength, sel });
    // Feed the FRQ Build tab the live geometry it compares against the derived
    // equation: release height above the goal level, launch-lip H/D, current
    // spring compression, and track length.
    const startY = this.track ? this.track.positionAt(0)[1] : this.level.start.pos[1];
    this.frqPanel.updateBuild({
      env: this.frqPanel.givenValues(),
      m: {
        releaseHeight: startY - goal[1],
        lipH,
        lipD,
        springX: this.springCompression(),
        trackLength,
      },
    });
  }

  // Current spring-launcher compression on this level (null if no spring piece).
  private springCompression(): number | null {
    const sp = this.builder.list().find((p) => p.kind === 'spring-launcher');
    const x = sp?.params['compression'];
    return typeof x === 'number' ? x : null;
  }

  // World position of the end of the built track (last real piece's end frame),
  // i.e. the launch lip / track endpoint the distance-to-target is measured from.
  private endFramePos(): [number, number, number] {
    const frames = this.compiled.pieceEndFrames;
    for (let i = frames.length - 1; i >= 0; i--) {
      const f = frames[i];
      if (f) return f.pos as [number, number, number];
    }
    return this.level.start.pos as [number, number, number];
  }

  // Blow the cart apart at its current resting point — debris burst + boom — and
  // hide the intact mesh. Fired on any genuine crash or missed landing.
  private explodeCart(): void {
    if (this.explodedThisRun) return;
    const p = this.car.object.position;
    this.explosion.burst([p.x, p.y, p.z]);
    this.car.object.visible = false;
    this.audio.explode();
    this.explodedThisRun = true;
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
      this.audio.selectPiece();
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
    this.syncSelection();
    this.updateBuildReadouts();
  }

  // Arrow-key precision tuning: ↑/↓ change the selected piece's primary param
  // (first draggable axis), ←/→ the secondary, by one param step. Replaces the
  // removed dock steppers.
  private nudgeSelected(axis: 'primary' | 'secondary', dir: -1 | 1): void {
    if (this.selected < 0) return;
    const piece = this.builder.list()[this.selected];
    if (!piece) return;
    const editable = piece.locked ? (piece.editableKeys ?? []) : null;
    const def = PIECES[piece.kind];
    const keys = def.params
      .map((p) => p.key)
      .filter((k) => !editable || editable.includes(k));
    const key = axis === 'primary' ? keys[0] : (keys[1] ?? keys[0]);
    if (!key) return;
    const meta = def.params.find((p) => p.key === key)!;
    const cur = piece.params[key] ?? meta.default;
    const next = Math.max(meta.min, Math.min(meta.max, cur + dir * meta.step));
    this.builder.setParam(this.selected, key, next);
    this.recompile(false);
    this.afterSelectionChange();
  }

  // --- Ride ---------------------------------------------------------------
  private testRide(): void {
    // v5 guard: only block when the level genuinely requires player-placed track
    // to connect the start to the fixed back-half. Knob/tower levels (L2–L6) tune
    // an editable FRQ given via a slider that ripples into the locked geometry,
    // so the circuit is rideable with zero player pieces — regardless of whether
    // the locked track lives in fixedPre or fixedPost. L1 has only display-only
    // givens (the lip height is read from the BUILD itself), so it must retain
    // the guard. Marker: `editable: true` on any given ⇒ knob-driven ⇒ skip.
    const hasEditableKnob = this.level.frq?.givens.some((g) => g.editable) ?? false;
    if (this.builder.count() === 0 && !hasEditableKnob) {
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
        kappaCap: (s) => this.compiled.loopKappaCap((s * bTotal) / tLen),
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
    this.flying = false;
    this.flightHold = 0;
    this.drawer.setMode('ride');
    this.dims.hide();
    // Stow the 3D drag-handle gizmo while the cart is on the rails — endRide()
    // brings it back when the run resolves.
    this.handles.hide();
    this.explosion.clear();
    this.car.object.visible = true;
    this.explodedThisRun = false;
    this.clackS = 0;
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
    this.sceneEditor.setTarget(-1, null, null);
    this.drawer.setOpen(true);
    this.setCamMode('chase');
    this.dock.setRiding(true);
    this.objective.setStatus(`Riding ${L.title}…`, 'info');
    this.audio.testRideStart();
    this.audio.startRolling(0);
  }

  // The world Y the cart is released from = the top of the built track (control
  // point 0). Confirm specs that reference release height as `h` read this so a
  // derivation graded against the build's actual geometry stays self-consistent
  // (peakHeight is seeded from this same value in testRide).
  private releaseHeight(): number {
    return this.track ? this.track.positionAt(0)[1] : 0;
  }

  // Explore mode: a changed given flows into any locked piece parameterized by
  // it, then a recompile rebuilds geometry, decor, and labels so the student
  // sees the whole scenario react to the variable they moved.
  private applyGivenChange(sym: string, value: number): void {
    // Keep the 3D drag-handle gizmo in sync with the panel slider on every
    // cascade. setValue is a no-op when sym doesn't match the active handle,
    // so non-primary givens (R, μ, L, …) cost nothing here.
    if (this.handles) this.handles.setValue(sym, value);
    // Special case: launch-tower height `h`. The cart releases from the start, so
    // `h` IS the start-frame Y; a locked descent slope drops by `h` to keep the
    // loop/patch at base level. Dragging the tower moves both and recompiles.
    if (sym === 'h' && this.level.towerHeight) {
      this.builder.setStartHeight(value);
      if (this.level.towerHeight.descentParam) {
        this.builder.setLockedParam('slope', 'drop', value);
      }
      this.recompile(true);
      this.positionStartPad(value);
      return;
    }
    // Special case: slope steepness `s = sin θ`. Derive the locked descent's drop
    // from s over the fixed run and raise the start to match (descent ends at base
    // level), so steeper ⇒ taller + faster, with terminal speed v_term=√(mgs/b).
    if (sym === 's' && this.level.steepnessKnob) {
      const run = this.level.steepnessKnob.run;
      const drop = (run * value) / Math.sqrt(Math.max(1e-3, 1 - value * value));
      this.builder.setStartHeight(drop);
      this.builder.setLockedParam('slope', 'drop', drop);
      this.recompile(true);
      this.positionStartPad(drop);
      return;
    }
    // Special case: quadratic-drag coefficient `b` is a SIM/level param, not a
    // piece param (F_drag = drag * v^2). Explore on `b` must update the level's
    // drag and recompile so the next ride uses the new resistive force.
    if (sym === 'b') {
      this.level.drag = value;
      this.recompile(true);
      return;
    }
    const map = this.level.givenDrives?.[sym];
    if (map) {
      this.builder.setLockedParam(map.pieceKind, map.param, value);
      this.recompile(true);
    }
  }

  // Refresh the objective chips/counter from current state WITHOUT a ride, so
  // the "solve every part" chip lights the moment the FRQ is solved (and on
  // level load) instead of only after a Test Ride. Only `frq-solved` is knowable
  // before a ride; every ride/measurement requirement (reach-goal, complete-loop,
  // clear-gap, speed-at-gate, ...) stays "not met" until the cart actually rides.
  // (A zeroed run would mis-report complete-loop as met, since loopDetached
  // defaults false — so we light only frq-solved here rather than evaluating.)
  private refreshObjectiveChips(): void {
    if (!this.compiled) return;
    if (this.finished) {
      this.objective.setChips(
        evaluateRequirements(this.level, this.builder, this.compiled, this.lastRun(), {
          frqSolved: this.frqSolved,
        }),
      );
      return;
    }
    const statuses = this.level.requirements.map((req) => ({
      req,
      label: '',
      met: req.kind === 'frq-solved' ? this.frqSolved : false,
    }));
    this.objective.setChips(statuses);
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
      maxSpeed: this.topSpeed,
      airtime: this.airtime,
    };
  }
  private lastReached = false;
  private lastFailure: FailureKind | null = null;

  private endRide(reached: boolean, failure: FailureKind | null): void {
    this.finished = true;
    this.flying = false;
    this.mode = 'BUILD';
    this.audio.stopRolling();
    this.drawer.setMode('build');
    this.setCamMode('orbit'); // also clears the held flight camera
    // Reframe to the establishing angle so the orbit cam doesn't inherit the
    // chase rig's stale target (which left the view pointing straight up at the
    // sky after the cart finished its run, esp. after a ballistic flight).
    if (this.track) this.cameras.frame(this.track);
    this.dock.setRiding(false);
    this.syncSelection();
    // Bring the 3D drag-handle gizmo back for the next iteration of build.
    this.handles.show();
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
      buildMatch: this.buildMatchSummary(),
    };
  }

  // Compute the "your value vs target" pair for the end card: pull the live
  // BuildCtx the FRQ Build tab uses, then evaluate the BuildRow.value(ctx) for
  // the row whose id matches BUILD_TARGETS[levelN].match.builtId ("yours") and
  // for match.targetId (the equation target). Returns null on levels without
  // a build target. The symbol comes from the row label up to the em-dash
  // (e.g. "h" from "h — tower height").
  private buildMatchSummary(): BuildMatchSummary | null {
    if (!this.level || !this.compiled || !this.track) return null;
    const target = BUILD_TARGETS[this.level.id];
    if (!target) return null;
    const goal = this.level.goal.pos;
    const startY = this.track.positionAt(0)[1];
    const lr = this.compiled.launchRamp;
    let lipH: number | null = null;
    let lipD: number | null = null;
    if (this.level.frq && lr) {
      lipH = lr.pos[1] - lr.catchPos[1];
      lipD = Math.hypot(lr.catchPos[0] - lr.pos[0], lr.catchPos[2] - lr.pos[2]);
    }
    const ctx = {
      env: this.frqPanel.givenValues(),
      m: {
        releaseHeight: startY - goal[1],
        lipH,
        lipD,
        springX: this.springCompression(),
        trackLength: this.compiled.length,
      },
    };
    const builtRow = target.rows.find((r) => r.id === target.match.builtId);
    const targetRow = target.rows.find((r) => r.id === target.match.targetId);
    if (!builtRow || !targetRow) return null;
    const symbol = builtRow.label.split('—')[0]?.trim() || builtRow.id;
    return {
      symbol,
      yourValue: builtRow.value(ctx),
      targetValue: targetRow.value(ctx),
      unit: target.match.unit,
    };
  }

  // `fromRide` distinguishes a fresh test-ride (show the full run summary
  // dialog) from a re-evaluation triggered by solving an FRQ part or the
  // symbolic gate. On a non-ride re-eval we only refresh the requirement chips
  // and never re-pop the previous run's summary — popping a stale "Run failed"
  // dialog after every answer submission was a bug. The lone exception is when
  // solving just completed the level, which falls through to the cleared branch.
  private evaluateAndReport(run: RunResult, fromRide = true): void {
    if (!this.sim || !this.track) return;
    const statuses = evaluateRequirements(
      this.level,
      this.builder,
      this.compiled,
      run,
      { frqSolved: this.frqSolved },
    );
    this.objective.setChips(statuses);
    if (this.level.frq) {
      const cf = this.level.frq.confirm;
      if (cf) {
        const measured =
          cf.measure === 'speed-at-gate' && cf.gateId
            ? (run.gateSpeeds[cf.gateId] ?? 0)
            : cf.measure === 'final-velocity'
              ? run.finalV
              : run.reachedGoal
                ? 1
                : 0;
        // Evaluate against the LIVE given values (the knob the student set, in
        // sync with the geometry), not the level defaults — otherwise a spring/
        // tower set away from its default would confirm against the wrong value.
        // The geometry-derived release height overrides `h`.
        const { expected, met } = evaluateConfirm(
          cf,
          this.frqPanel.liveGivens(),
          measured,
          { h: this.releaseHeight() },
        );
        this.frqPanel.setConfirm(met, expected, measured);
      }
    }
    const allMet = statuses.every((s) => s.met);

    // FRQ/gate re-eval that did not just complete the level: chips are already
    // refreshed above, so stop here — no run-summary dialog.
    if (!fromRide && !allMet) return;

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
        this.audio.runFailed();
        this.summary.show('failed', 'The cart did not move', msg, null);
        return;
      }
      // For a missed projectile landing, the diagnostic reports how far OUTSIDE
      // the catch pad the cart touched down — distance from the landing point to
      // the pad centre, less the pad radius. Without this the template printed a
      // meaningless "off by 0.00 m".
      let dist = 0;
      const lr = this.compiled.launchRamp;
      if (run.landedAt && lr) {
        const [lx, ly, lz] = run.landedAt;
        const [cx, cy, cz] = lr.catchPos;
        const toCentre = Math.hypot(lx - cx, ly - cy, lz - cz);
        dist = Math.max(0, toCentre - lr.catchRadius);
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
        dist,
      });
      this.objective.setStatus(`Run failed. ${diag}`, 'fail');
      this.explodeCart();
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
      this.audio.levelCleared();
      // Bug C: persist the completed level id (deduped) to localStorage.
      if (!this.progress.completed.includes(this.level.id)) {
        this.progress.completed.push(this.level.id);
        saveProgress(this.progress);
        this.markLevelComplete(this.level.id);
      }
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
    this.car.object.visible = true;
    this.ghostCar.object.visible = this.mode === 'RIDE';
    if (this.ghost && this.mode === 'RIDE')
      this.ghostCar.place(this.track, gs, this.compiled.upAt(gs));
  }

  private rideStep(): void {
    if (!this.sim || !this.track || this.finished || this.flying) return;
    const r = this.sim.step(PHYS_DT);
    this.lastStep = r;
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
    if (this.sim.done) {
      // A launch ramp hands back the whole projectile arc at once: play it as a
      // flight before resolving, so the cart visibly arcs to (or past) the pad.
      if (this.sim.ballistic) this.beginFlight();
      else this.endRide(false, this.sim.failure);
    }
  }

  // Enter the ballistic flight phase: animate the cart along the sim's computed
  // arc, then resolve the run at touchdown. The camera keeps whatever mode the
  // ride was in — in Follow the chase rig carries onto the cart through the arc
  // (stepFlight -> cameras.followPoint); in Orbit the player keeps their framing.
  private beginFlight(): void {
    if (!this.sim?.ballistic) {
      this.endRide(false, this.sim?.failure ?? null);
      return;
    }
    this.flying = true;
    this.flightSamples = this.sim.ballistic.samples as [number, number, number][];
    this.flightT = 0;
    this.flightHold = 0;
    this.flightFailure = this.sim.failure;
    this.audio.stopRolling();
    this.audio.launchWhoosh();
    // Samples are generated at ~60/s; replay in real time, min 0.6 s so even a
    // short hop reads.
    this.flightDur = Math.max(0.6, (this.flightSamples.length - 1) / 60);
    this.ghostCar.object.visible = false;
  }

  private flightPosAt(u: number): [number, number, number] {
    const n = this.flightSamples.length;
    if (n === 0) return [0, 0, 0];
    if (n === 1) return this.flightSamples[0]!;
    const f = Math.max(0, Math.min(1, u)) * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const k = f - i;
    const a = this.flightSamples[i]!;
    const b = this.flightSamples[i + 1]!;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }

  private stepFlight(dt: number): void {
    if (this.finished || this.flightSamples.length === 0) return;
    this.flightT += dt;
    const u = this.flightDur > 0 ? this.flightT / this.flightDur : 1;
    const pos = this.flightPosAt(u);
    const ahead = this.flightPosAt(Math.min(1, u + 0.02));
    const dir: [number, number, number] = [
      ahead[0] - pos[0],
      ahead[1] - pos[1],
      ahead[2] - pos[2],
    ];
    this.car.placeAtPoint(pos, dir);
    this.cameras.followPoint(pos, dir, dt);
    if (u >= 1) {
      // First touchdown frame: a clean catch thuds, a miss blows up on impact.
      // Then linger a beat so the player reads where it came down.
      if (this.flightHold === 0) {
        if (this.flightFailure != null) this.explodeCart();
        else this.audio.landThud();
      }
      this.flightHold += dt;
      if (this.flightHold > 0.55) {
        this.flying = false;
        this.endRide(false, this.flightFailure);
      }
    }
  }

  private loop = (t: number): void => {
    const dt = Math.min(MAX_FRAME, (t - this.last) / 1000);
    this.last = t;
    if (this.flying) {
      this.stepFlight(dt);
      // Bug B fix: keep the energy bar live during ballistic flight. The sim's
      // eThermal is frozen at the last on-track frame (no friction in the air).
      // KE and PE continue to trade as the cart arcs; derive them from the
      // flight position and velocity interpolated from the sample array.
      if (this.sim && this.flightSamples.length >= 2) {
        const u = this.flightDur > 0 ? this.flightT / this.flightDur : 1;
        const pos = this.flightPosAt(u);
        // Velocity from adjacent samples: v ≈ Δpos / Δt (samples at ~60/s).
        const uNext = Math.min(1, u + 1 / (this.flightSamples.length - 1));
        const posNext = this.flightPosAt(uNext);
        const sampleDt = this.flightDur / Math.max(1, this.flightSamples.length - 1);
        const vx = (posNext[0] - pos[0]) / sampleDt;
        const vy = (posNext[1] - pos[1]) / sampleDt;
        const vz = (posNext[2] - pos[2]) / sampleDt;
        const speed2 = vx * vx + vy * vy + vz * vz;
        const cfg = this.sim.cfg;
        const flightKE = 0.5 * cfg.mass * speed2;
        const flightPE = cfg.mass * cfg.g * pos[1];
        const flightThermal = this.sim.state.eThermal; // frozen at last on-track value
        this.drawer.bar.update({ ke: flightKE, pe: flightPE, thermal: flightThermal, total: flightKE + flightPE + flightThermal });
      }
    } else if (this.mode === 'RIDE' && !this.finished && this.sim && this.track) {
      this.acc += dt;
      let n = 0;
      while (this.acc >= PHYS_DT && n < 600 && !this.finished && !this.flying) {
        this.rideStep();
        this.acc -= PHYS_DT;
        n++;
      }
      if (!this.flying && this.sim && this.track) {
        this.placeCars(this.sim.state.s, this.ghost?.state.s ?? 0);
        const b = budget(this.sim.state, this.track, this.sim.cfg);
        this.drawer.bar.update(b);
        const curSpeed = Math.abs(this.sim.state.v);
        this.audio.updateRolling(curSpeed);
        const st = this.sim.state;
        // Live HUD post-2026-05-26: only speed + g-force (plus the energy bar
        // updated above). Height / |N| / dv/dt / KE / PE / airtime were cut.
        this.drawer.setLive({
          v: curSpeed,
          gForce: this.lastStep?.gForce ?? 0,
        });
        // Wheel-over-rail clacks, paced by distance so cadence rises with speed
        // without machine-gunning.
        if (Math.abs(st.s - this.clackS) > 4.5 && curSpeed > 3) {
          this.clackS = st.s;
          this.audio.railClack();
        }
      }
    }
    if (!this.flying) {
      this.cameras.update(
        this.track ??
          new Track3D([
            [0, 0, 0],
            [1, 0, 0],
          ]),
        this.sim?.state.s ?? 0,
        dt,
      );
    }
    this.explosion.update(dt);
    this.sceneEditor.update();
    this.scene.render(this.cameras.camera);
    requestAnimationFrame(this.loop);
  };

  // Open the first-run intro once the UI is mounted.
  start(): void {
    this.onboarding.maybeAutoOpen();
  }
}
