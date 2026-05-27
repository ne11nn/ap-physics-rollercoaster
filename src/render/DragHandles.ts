import * as THREE from 'three';
import type { Level } from '../levels/types';
import type { Given } from '../levels/frq';
import type { TrackBuilder } from '../builder/TrackBuilder';

// 3D drag-handle gizmos for a level's primary design variable. The student
// drags the handle directly in world space and the same change ripples through
// the FRQ-panel slider, so the panel value and the geometry stay in lock-step
// either way the student manipulates them.
//
// One handle is active at a time, picked by which given is { editable, variable }:
//   - `h` (tower height, L2/L3)   → vertical double-arrow at the start platform
//   - `x` (spring compression, L4/L6) → horizontal arrow at the spring plunger
//   - `s` (slope steepness, L5)   → tilt-arc in the slope's vertical plane
//
// The handle picks up `setValue(sym, v)` from the panel (external slider moves
// the gizmo) and reports drags via `onChange(cb)`. Hidden during a ride and
// re-shown when the ride ends, so it never overlaps the cart in flight.

type Handle =
  | { kind: 'tower'; range: [number, number]; step: number; anchorXZ: [number, number]; value: number }
  | { kind: 'spring'; range: [number, number]; step: number; anchor: THREE.Vector3; axis: THREE.Vector3; value: number }
  | { kind: 'steepness'; range: [number, number]; step: number; pivot: THREE.Vector3; planeNormal: THREE.Vector3; value: number };

const COLOR_IDLE = 0xf0a020;
const COLOR_HOVER = 0xffc060;
const COLOR_DRAG = 0xffe040;

export interface DragHandlesOpts {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
}

export class DragHandles {
  readonly group: THREE.Group;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private dom: HTMLElement;

  // The picked handle's logical record + its three.js mesh root.
  private handle: Handle | null = null;
  private sym: string | null = null;
  private mesh: THREE.Group | null = null;
  // Material(s) whose color reflects idle / hover / drag.
  private mats: THREE.MeshStandardMaterial[] = [];

  // Pointer state.
  private dragging = false;
  private hovering = false;
  private startVal = 0;
  private startClientX = 0;
  private startClientY = 0;
  // Screen-space unit vector along the drag axis at the gizmo's depth, plus
  // pixels-per-world-unit so the drag stays 1:1 with the cursor (mirrors the
  // SceneEditor convention so direct manipulation feels consistent).
  private screenDir = new THREE.Vector2(0, -1);
  private pxPerUnit = 1;
  // For steepness: anchor angle at pointerdown so the drag is incremental.
  private startAngle = 0;
  private startTangent = new THREE.Vector2(1, 0);

  private raycaster = new THREE.Raycaster();
  private ndc = new THREE.Vector2();

  private onChangeCb: (sym: string, v: number) => void = () => {};

  constructor(opts: DragHandlesOpts) {
    this.scene = opts.scene;
    this.camera = opts.camera;
    this.dom = opts.domElement;
    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.renderOrder = 998;
    this.scene.add(this.group);

    // Capture-phase pointerdown so it runs before OrbitControls' own handler;
    // a successful hit suppresses the orbit drag.
    this.dom.addEventListener('pointerdown', this.onDown, true);
    this.dom.addEventListener('pointermove', this.onHoverMove);
    addEventListener('pointermove', this.onDragMove);
    addEventListener('pointerup', this.onUp);
  }

  onChange(cb: (sym: string, v: number) => void): void {
    this.onChangeCb = cb;
  }

  // Pick the primary design variable from the level's givens and build the
  // matching gizmo at its current value. Detaches any previous handle first.
  attach(level: Level, builder: TrackBuilder, givens: Given[]): void {
    this.detach();
    const primary = givens.find((g) => g.editable && g.variable);
    if (!primary) return;
    const sym = primary.sym;
    const step = sliderStep(primary.range);
    if (sym === 'h' && level.towerHeight) {
      this.handle = {
        kind: 'tower',
        range: primary.range,
        step,
        anchorXZ: [level.start.pos[0], level.start.pos[2]],
        value: primary.value,
      };
      this.sym = 'h';
      this.mesh = this.buildTowerMesh();
      this.group.add(this.mesh);
      this.placeTower();
    } else if (sym === 'x') {
      // The spring-launcher piece is a zero-length marker; its end frame sits at
      // the launch position with `dir` pointing along the cart's heading. The
      // visual "forward" of the plunger is the direction the cart will leave
      // (so the spring sits BEHIND the cart, plunger pushing forward).
      const list = builder.list();
      const idx = list.findIndex((p) => p.kind === 'spring-launcher');
      if (idx < 0) return;
      const compiled = builder.compile();
      const frame = compiled.pieceEndFrames[idx];
      if (!frame) return;
      const anchor = new THREE.Vector3(frame.pos[0], frame.pos[1], frame.pos[2]);
      const axis = new THREE.Vector3(frame.dir[0], frame.dir[1], frame.dir[2]).normalize();
      this.handle = {
        kind: 'spring',
        range: primary.range,
        step,
        anchor,
        axis,
        value: primary.value,
      };
      this.sym = 'x';
      this.mesh = this.buildSpringMesh(axis);
      this.group.add(this.mesh);
      this.placeSpring();
    } else if (sym === 's' && level.steepnessKnob) {
      // Anchor at the slope's foot (where it meets the ground), with the arc
      // swinging in the vertical plane containing the cart heading.
      const run = level.steepnessKnob.run;
      const pivot = new THREE.Vector3(
        level.start.pos[0] + run,
        level.start.pos[1] - (() => {
          const sVal = primary.value;
          return (run * sVal) / Math.sqrt(Math.max(1e-3, 1 - sVal * sVal));
        })() + (level.start.pos[1] - level.goal.pos[1]),
        level.start.pos[2],
      );
      // Simpler: anchor at the goal's base — the slope foot.
      pivot.set(level.goal.pos[0], level.goal.pos[1], level.goal.pos[2]);
      // Heading is along +X for L5; the slope's vertical plane is the XY plane.
      // Plane normal = Z.
      const heading = new THREE.Vector3(
        level.start.heading[0],
        0,
        level.start.heading[2],
      ).normalize();
      const planeNormal = new THREE.Vector3(0, 1, 0).cross(heading).normalize();
      this.handle = {
        kind: 'steepness',
        range: primary.range,
        step,
        pivot,
        planeNormal,
        value: primary.value,
      };
      this.sym = 's';
      this.mesh = this.buildSteepnessMesh(heading, planeNormal);
      this.group.add(this.mesh);
      this.placeSteepness();
    }
    this.group.visible = !!this.mesh;
    this.refreshColor();
  }

  detach(): void {
    if (this.mesh) {
      this.group.remove(this.mesh);
      disposeGroup(this.mesh);
    }
    this.mesh = null;
    this.handle = null;
    this.sym = null;
    this.mats = [];
    this.dragging = false;
    this.hovering = false;
    this.group.visible = false;
    this.dom.classList.remove('rc-dragging', 'rc-grab');
  }

  hide(): void {
    this.group.visible = false;
  }
  show(): void {
    if (this.handle) this.group.visible = true;
  }

  // Called when the FRQ panel slider moves — the gizmo must follow, but DO NOT
  // fire onChange (would loop back into the panel).
  setValue(sym: string, v: number): void {
    if (!this.handle || this.sym !== sym) return;
    this.handle.value = v;
    if (this.handle.kind === 'tower') this.placeTower();
    else if (this.handle.kind === 'spring') this.placeSpring();
    else this.placeSteepness();
  }

  // --- Mesh builders ------------------------------------------------------
  private buildTowerMesh(): THREE.Group {
    // Vertical double-arrow ~3m tall: shaft + cone caps on both ends.
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: COLOR_IDLE,
      emissive: 0x6a4400,
      emissiveIntensity: 0.6,
      metalness: 0.15,
      roughness: 0.45,
      transparent: true,
      opacity: 0.95,
    });
    this.mats.push(mat);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 2.4, 18), mat);
    shaft.position.y = 0;
    const tipUp = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.7, 18), mat);
    tipUp.position.y = 1.55;
    const tipDn = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.7, 18), mat);
    tipDn.position.y = -1.55;
    tipDn.rotation.x = Math.PI;
    g.add(shaft, tipUp, tipDn);
    g.userData['handle'] = true;
    return g;
  }

  private buildSpringMesh(axis: THREE.Vector3): THREE.Group {
    // Single horizontal arrow pointing in `axis` direction, ~2.4m long. Group
    // is positioned/oriented at place-time; geometry is built along +Y in
    // local space then rotated.
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: COLOR_IDLE,
      emissive: 0x6a4400,
      emissiveIntensity: 0.6,
      metalness: 0.15,
      roughness: 0.45,
      transparent: true,
      opacity: 0.95,
    });
    this.mats.push(mat);
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 1.8, 18), mat);
    shaft.position.y = 0.9;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.7, 18), mat);
    tip.position.y = 2.05;
    // Dim mirror stub on the negative side so the bidirectionality reads.
    const dimMat = new THREE.MeshStandardMaterial({
      color: COLOR_IDLE,
      emissive: 0x6a4400,
      emissiveIntensity: 0.4,
      metalness: 0.15,
      roughness: 0.55,
      transparent: true,
      opacity: 0.55,
    });
    this.mats.push(dimMat);
    const stubShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.13, 0.7, 14), dimMat);
    stubShaft.position.y = -0.35;
    const stubTip = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.5, 14), dimMat);
    stubTip.position.y = -0.95;
    stubTip.rotation.x = Math.PI;
    g.add(shaft, tip, stubShaft, stubTip);
    // Orient the group so local +Y aligns with `axis`.
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.clone().normalize());
    g.quaternion.copy(q);
    g.userData['handle'] = true;
    return g;
  }

  private buildSteepnessMesh(heading: THREE.Vector3, planeNormal: THREE.Vector3): THREE.Group {
    // Torus segment lying in the heading/up plane: 2m radius, 90° arc swept
    // from the horizontal up. Tangent-drag rotates the slope angle.
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({
      color: COLOR_IDLE,
      emissive: 0x6a4400,
      emissiveIntensity: 0.6,
      metalness: 0.15,
      roughness: 0.45,
      transparent: true,
      opacity: 0.95,
    });
    this.mats.push(mat);
    // TorusGeometry(radius, tube, radialSeg, tubularSeg, arc): we use a ~75°
    // sweep so the arc reads as "the angle you can change".
    const torus = new THREE.Mesh(
      new THREE.TorusGeometry(2.0, 0.13, 12, 36, (Math.PI / 180) * 75),
      mat,
    );
    // The torus, by default, lies in the XY plane with its arc spanning from
    // angle 0 (along +X) sweeping counter-clockwise. We need it in the plane
    // whose normal is `planeNormal`, with the arc starting along the heading
    // (the ground line going BACK from the foot, toward the start), so the arc
    // sweeps up into the angle the slope makes.
    // First place the torus so its X axis = -heading (back toward start) and
    // its Y axis = world up. Build a basis: x' = -heading, y' = up, z' = normal.
    const xPrime = heading.clone().multiplyScalar(-1).normalize();
    const yPrime = new THREE.Vector3(0, 1, 0);
    const zPrime = planeNormal.clone().normalize();
    const basis = new THREE.Matrix4().makeBasis(xPrime, yPrime, zPrime);
    torus.applyMatrix4(basis);
    g.add(torus);
    // A small angle indicator: a stubby cone tangent to the arc at its midpoint
    // so the player sees where to grab.
    const tipMat = mat;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 14), tipMat);
    // Midpoint of the arc at 37.5° in local space:
    const midAngle = (Math.PI / 180) * 37.5;
    const tipLocal = new THREE.Vector3(Math.cos(midAngle) * 2.0, Math.sin(midAngle) * 2.0, 0);
    const tipWorld = tipLocal.clone().applyMatrix4(basis);
    tip.position.copy(tipWorld);
    // Point the tip tangent to the arc.
    const tan = new THREE.Vector3(-Math.sin(midAngle), Math.cos(midAngle), 0);
    const tanWorld = tan.clone().transformDirection(basis);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tanWorld);
    tip.quaternion.copy(q);
    g.add(tip);
    g.userData['handle'] = true;
    return g;
  }

  // --- Positioning -------------------------------------------------------
  private placeTower(): void {
    if (!this.mesh || !this.handle || this.handle.kind !== 'tower') return;
    this.mesh.position.set(
      this.handle.anchorXZ[0],
      this.handle.value + 1.7, // sit ABOVE the start deck so the shaft is visible
      this.handle.anchorXZ[1],
    );
  }

  private placeSpring(): void {
    if (!this.mesh || !this.handle || this.handle.kind !== 'spring') return;
    // Offset the gizmo slightly off the rail so it doesn't z-fight with the track.
    const off = new THREE.Vector3(0, 0.8, 0);
    this.mesh.position.copy(this.handle.anchor).add(off);
  }

  private placeSteepness(): void {
    if (!this.mesh || !this.handle || this.handle.kind !== 'steepness') return;
    this.mesh.position.copy(this.handle.pivot);
  }

  // --- Colour states -----------------------------------------------------
  private refreshColor(): void {
    const c = this.dragging ? COLOR_DRAG : (this.hovering ? COLOR_HOVER : COLOR_IDLE);
    for (const m of this.mats) m.color.setHex(c);
  }

  // --- Pointer handlers --------------------------------------------------
  private computeNdc(e: PointerEvent): void {
    const r = this.dom.getBoundingClientRect();
    this.ndc.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -(((e.clientY - r.top) / r.height) * 2 - 1),
    );
  }

  private project(world: THREE.Vector3): { x: number; y: number; behind: boolean } {
    const v = world.clone().project(this.camera);
    const r = this.dom.getBoundingClientRect();
    return {
      x: r.left + ((v.x + 1) / 2) * r.width,
      y: r.top + ((1 - v.y) / 2) * r.height,
      behind: v.z > 1,
    };
  }

  // Idle hover: highlight the handle when the cursor crosses it (only when not
  // already dragging, so the drag colour persists through the move).
  private onHoverMove = (e: PointerEvent): void => {
    if (this.dragging || !this.mesh || !this.group.visible) return;
    this.computeNdc(e);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.mesh, true);
    const over = hits.length > 0;
    if (over !== this.hovering) {
      this.hovering = over;
      this.dom.classList.toggle('rc-grab', over);
      this.refreshColor();
    }
  };

  private onDown = (e: PointerEvent): void => {
    if (!this.handle || !this.mesh || !this.group.visible) return;
    this.computeNdc(e);
    this.raycaster.setFromCamera(this.ndc, this.camera);
    const hits = this.raycaster.intersectObject(this.mesh, true);
    if (hits.length === 0) return;
    // Lock for drag.
    this.dragging = true;
    this.startClientX = e.clientX;
    this.startClientY = e.clientY;
    this.startVal = this.handle.value;
    // Drag-axis screen direction + pixels-per-unit at the gizmo's depth.
    const center = this.mesh.getWorldPosition(new THREE.Vector3());
    if (this.handle.kind === 'tower') {
      const a = this.project(center);
      const b = this.project(center.clone().add(new THREE.Vector3(0, 1, 0)));
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      this.screenDir.set(dx / len, dy / len);
      this.pxPerUnit = Math.max(8, len);
    } else if (this.handle.kind === 'spring') {
      const a = this.project(center);
      const b = this.project(center.clone().add(this.handle.axis));
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      this.screenDir.set(dx / len, dy / len);
      this.pxPerUnit = Math.max(8, len);
    } else {
      // Steepness: drag is rotational. Record the angle from the pivot to the
      // pointer at start; each move computes a new angle and the delta updates s.
      const p = this.project(this.handle.pivot);
      const vx = e.clientX - p.x;
      const vy = e.clientY - p.y;
      this.startAngle = Math.atan2(-vy, vx); // screen Y inverted so up = +
      // Theta at start from s: sin θ = s ⇒ θ = asin(s).
      this.startTangent.set(Math.cos(this.startAngle), Math.sin(this.startAngle));
    }
    try {
      (e.target as Element).setPointerCapture?.(e.pointerId);
    } catch {
      // setPointerCapture rejects if the target lost the implicit capture;
      // we still keep our own `dragging` flag, so the move handler works.
    }
    this.dom.classList.add('rc-dragging');
    this.refreshColor();
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  private onDragMove = (e: PointerEvent): void => {
    if (!this.dragging || !this.handle) return;
    const dx = e.clientX - this.startClientX;
    const dy = e.clientY - this.startClientY;
    let next = this.handle.value;
    if (this.handle.kind === 'tower') {
      // Drag IN the screen direction of +Y (which projects mostly upward on
      // screen, so dy is negative) = positive value delta.
      const proj = dx * this.screenDir.x + dy * this.screenDir.y;
      const worldDelta = proj / this.pxPerUnit;
      next = this.startVal + worldDelta;
    } else if (this.handle.kind === 'spring') {
      const proj = dx * this.screenDir.x + dy * this.screenDir.y;
      const worldDelta = proj / this.pxPerUnit;
      // 1m of drag along the axis ≈ 0.1m of compression — calibrated so the
      // full 0.1..0.8m range fits ~7m of drag on screen.
      next = this.startVal + worldDelta * 0.1;
    } else {
      // Steepness: re-project current pointer to an angle from the pivot, take
      // the delta from startAngle and add to the start theta (θ0 = asin(s)).
      const p = this.project(this.handle.pivot);
      const vx = e.clientX - p.x;
      const vy = e.clientY - p.y;
      const ang = Math.atan2(-vy, vx);
      const dAng = ang - this.startAngle;
      const theta0 = Math.asin(Math.max(-1, Math.min(1, this.startVal)));
      const theta = theta0 + dAng;
      const sinT = Math.sin(theta);
      next = sinT;
    }
    next = Math.max(this.handle.range[0], Math.min(this.handle.range[1], next));
    next = Math.round(next / this.handle.step) * this.handle.step;
    next = Math.round(next * 1000) / 1000;
    if (next !== this.handle.value) {
      this.handle.value = next;
      if (this.handle.kind === 'tower') this.placeTower();
      else if (this.handle.kind === 'spring') this.placeSpring();
      else this.placeSteepness();
      if (this.sym) this.onChangeCb(this.sym, next);
    }
  };

  private onUp = (e: PointerEvent): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.dom.classList.remove('rc-dragging');
    try {
      (e.target as Element).releasePointerCapture?.(e.pointerId);
    } catch {
      // Already released — ignore.
    }
    this.refreshColor();
  };
}

// Snap step matching FRQPanel's slider step so the gizmo lands on the same
// values the panel grades against. Mirrors FRQPanel.sliderStep.
function sliderStep(range: [number, number]): number {
  const span = range[1] - range[0];
  if (span <= 1.2) return 0.05;
  if (span <= 4) return 0.1;
  return 0.5;
}

function disposeGroup(g: THREE.Object3D): void {
  g.traverse((obj) => {
    if ((obj as THREE.Mesh).geometry) (obj as THREE.Mesh).geometry.dispose();
    const m = (obj as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(m)) m.forEach((x) => x.dispose());
    else if (m) m.dispose();
  });
}
