import * as THREE from 'three';
import type { PieceInstance } from '../builder/TrackBuilder';
import type { Frame } from '../builder/frame';
import { PIECES } from '../builder/pieces';
import './v2.css';

// Direct manipulation, Industrial CAD style. A three-axis gizmo (vertical
// orange = primary, tangent cream = forward, arc blue = turn) sits at the
// selected piece's end. Each arrow is its own raycast target — grabbing one
// drags the param that arrow controls, in screen space along the arrow's own
// projected direction. OrbitControls is locked for the duration so the drag
// edits the piece, not the camera.

export interface SceneEditorHooks {
  onDrag: (index: number, key: string, value: number) => void;
  onCommit: () => void;
  lockCamera: () => void;
  unlockCamera: () => void;
}

type Axis = 'V' | 'T' | 'A';
interface AxisDef {
  key: string; // piece param key this axis edits
  color: number;
  dir: THREE.Vector3; // 3D direction in world space (for shaft + drag projection)
}

// Per-piece axis layout. V=vertical orange (primary), T=tangent cream
// (forward), A=arc blue (rotational). Empty for start/goal/loop-only-radius.
const AXES_PER_KIND: Record<string, { V?: string; T?: string; A?: string }> = {
  straight: { T: 'length' },
  slope: { V: 'drop', T: 'run' },
  hill: { V: 'height', T: 'width' },
  dip: { V: 'depth', T: 'width' },
  curve: { T: 'radius', A: 'angle' },
  loop: { V: 'radius' },
  banked: { V: 'bank', T: 'radius', A: 'angle' },
  'spring-launcher': { V: 'compression' },
  brake: { V: 'force', T: 'length' },
  booster: { V: 'force', T: 'length' },
};

// Keys whose "more = downward" semantic means the V arrow should point DOWN
// so a downward drag = an increasing value = the visible track end (or valley
// floor) moves with the cursor. Without this flip, the slope inverts: the
// mouse goes down but the track rises, which feels wrong.
const V_POINTS_DOWN = new Set(['drop', 'depth']);

const COLOR_V = 0xf9851f; // safety orange
const COLOR_T = 0xeef1f7; // cream / off-white
const COLOR_A = 0x4f8cff; // blue

export class SceneEditor {
  readonly group: THREE.Group;
  readonly label: HTMLElement;
  private canvas: HTMLElement;
  private camera: THREE.PerspectiveCamera;
  private hooks: SceneEditorHooks;
  private idx = -1;
  private piece: PieceInstance | null = null;
  private endFrame: Frame | null = null;
  private worldPos = new THREE.Vector3();
  private dragging = false;
  private dragAxis: Axis | null = null;
  private dragKey = '';
  private startX = 0;
  private startY = 0;
  private startVal = 0;
  private startMin = 0;
  private startMax = 1;
  private startStep = 1;
  private startLabel = '';
  private startScreenDir = new THREE.Vector2(0, -1);
  // Screen pixels per ONE unit (1m for distance params, 1° for angle params)
  // along the drag axis at the gizmo's current depth. Set on pointerdown so
  // the cursor and the visible track edit move together — small mouse, small
  // change; big mouse, big change. Keeps the drag in 1:1 world space.
  private startPxPerUnit = 1;
  private vTmp = new THREE.Vector3();
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private arrowV: THREE.Group;
  private arrowT: THREE.Group;
  private arrowA: THREE.Group;

  constructor(
    canvas: HTMLElement,
    camera: THREE.PerspectiveCamera,
    hooks: SceneEditorHooks,
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.hooks = hooks;

    this.group = new THREE.Group();
    this.group.visible = false;
    this.group.renderOrder = 999;

    this.arrowV = makeArrow(COLOR_V);
    this.arrowV.userData['axis'] = 'V';
    this.arrowT = makeArrow(COLOR_T);
    this.arrowT.userData['axis'] = 'T';
    this.arrowA = makeArrow(COLOR_A, true);
    this.arrowA.userData['axis'] = 'A';

    this.group.add(this.arrowV, this.arrowT, this.arrowA);

    this.label = document.createElement('div');
    this.label.className = 'rc-root rc-drag-label';
    this.label.hidden = true;

    // Capture phase: run before OrbitControls' own pointerdown on the
    // same canvas so an arrow grab suppresses orbiting entirely.
    canvas.addEventListener('pointerdown', this.onDown, true);
    addEventListener('pointermove', this.onMove);
    addEventListener('pointerup', this.onUp);
  }

  // Backwards-compatible alias for code that still adds `sceneEditor.handle`
  // to the scene; the gizmo group IS the handle now.
  get handle(): THREE.Group {
    return this.group;
  }

  setTarget(
    index: number,
    piece: PieceInstance | null,
    endFrame: Frame | null,
  ): void {
    this.idx = index;
    this.piece = piece;
    this.endFrame = endFrame;
    const editable =
      !!piece &&
      !!endFrame &&
      piece.kind !== 'start' &&
      piece.kind !== 'goal' &&
      this.axes(piece).length > 0;
    this.group.visible = !!editable;
    if (editable && endFrame) {
      const p = endFrame.pos;
      this.worldPos.set(p[0], p[1], p[2]);
      this.group.position.copy(this.worldPos);
      this.orientArrows(piece!, endFrame);
      this.refreshLabel();
      this.label.hidden = false;
    } else {
      this.label.hidden = true;
    }
  }

  private axes(piece: PieceInstance): { axis: Axis; key: string }[] {
    const map = AXES_PER_KIND[piece.kind] ?? {};
    const out: { axis: Axis; key: string }[] = [];
    const allow = (key?: string): boolean =>
      !!key && (!piece.locked || (piece.editableKeys ?? []).includes(key));
    if (map.V && allow(map.V)) out.push({ axis: 'V', key: map.V });
    if (map.T && allow(map.T)) out.push({ axis: 'T', key: map.T });
    if (map.A && allow(map.A)) out.push({ axis: 'A', key: map.A });
    return out;
  }

  private axisDef(piece: PieceInstance, axis: Axis): AxisDef | null {
    const map = AXES_PER_KIND[piece.kind] ?? {};
    const key = map[axis];
    if (!key || !this.endFrame) return null;
    const tan = new THREE.Vector3(...this.endFrame.dir).normalize();
    if (axis === 'V') {
      const ySign = V_POINTS_DOWN.has(key) ? -1 : 1;
      return { key, color: COLOR_V, dir: new THREE.Vector3(0, ySign, 0) };
    }
    if (axis === 'T') return { key, color: COLOR_T, dir: tan };
    const yaw = new THREE.Vector3()
      .crossVectors(new THREE.Vector3(0, 1, 0), tan)
      .normalize();
    return { key, color: COLOR_A, dir: yaw };
  }

  private orientArrows(piece: PieceInstance, endFrame: Frame): void {
    const axes = this.axes(piece);
    const has = (a: Axis): boolean => axes.some((x) => x.axis === a);

    this.arrowV.visible = has('V');
    this.arrowT.visible = has('T');
    this.arrowA.visible = has('A');

    const tan = new THREE.Vector3(...endFrame.dir).normalize();
    pointArrow(this.arrowT, tan);
    // V arrow points down for "drop / depth" keys so its visual direction
    // matches the natural motion of the track when the param increases —
    // dragging in the arrow's direction then visibly moves the track end (or
    // valley floor) WITH the cursor instead of against it.
    const vKey = AXES_PER_KIND[piece.kind]?.V;
    const vDir =
      vKey && V_POINTS_DOWN.has(vKey)
        ? new THREE.Vector3(0, -1, 0)
        : new THREE.Vector3(0, 1, 0);
    pointArrow(this.arrowV, vDir);
    const yaw = new THREE.Vector3()
      .crossVectors(new THREE.Vector3(0, 1, 0), tan)
      .normalize();
    pointArrow(this.arrowA, yaw);
  }

  private project(world: THREE.Vector3): {
    x: number;
    y: number;
    behind: boolean;
  } {
    this.vTmp.copy(world).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return {
      x: r.left + ((this.vTmp.x + 1) / 2) * r.width,
      y: r.top + ((1 - this.vTmp.y) / 2) * r.height,
      behind: this.vTmp.z > 1,
    };
  }

  private ndc(e: PointerEvent): void {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      -(((e.clientY - r.top) / r.height) * 2 - 1),
    );
  }

  private onDown = (e: PointerEvent): void => {
    if (!this.piece || this.idx < 0 || !this.group.visible) return;
    if (!this.endFrame) return;
    this.ndc(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);

    const targets = [this.arrowV, this.arrowT, this.arrowA].filter(
      (g) => g.visible,
    );
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length === 0) return;
    let g: THREE.Object3D | null = hits[0]!.object;
    while (g && !g.userData['axis']) g = g.parent;
    if (!g) return;
    const axis = g.userData['axis'] as Axis;
    const def = this.axisDef(this.piece, axis);
    if (!def) return;
    const pr = PIECES[this.piece.kind].params.find((p) => p.key === def.key);
    if (!pr) return;

    // Arrow's screen-space direction so drag projects onto it, AND the
    // pixels-per-world-unit at the gizmo's depth so the drag stays 1:1 with
    // the cursor. `len` IS the pixel length of one world-unit along the axis;
    // store it for the move handler.
    const a3 = this.worldPos.clone();
    const b3 = this.worldPos.clone().addScaledVector(def.dir, 1);
    const a2 = this.project(a3);
    const b2 = this.project(b3);
    const dx = b2.x - a2.x;
    const dy = b2.y - a2.y;
    const len = Math.hypot(dx, dy) || 1;
    this.startScreenDir.set(dx / len, dy / len);
    // Clamp the pixel-per-unit floor: when the arrow points nearly into the
    // camera, len shrinks to a couple of pixels and the drag would explode.
    // 8px keeps the worst-case sensitivity bounded.
    this.startPxPerUnit = Math.max(8, len);

    this.dragging = true;
    this.dragAxis = axis;
    this.dragKey = def.key;
    this.startX = e.clientX;
    this.startY = e.clientY;
    this.startVal = this.piece.params[def.key] ?? pr.default;
    this.startMin = pr.min;
    this.startMax = pr.max;
    this.startStep = pr.step;
    this.startLabel = pr.label;
    this.hooks.lockCamera();
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.dragging || !this.piece) return;
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    // Screen-pixel projection along the arrow's screen direction. Drag IN the
    // arrow direction is positive; drag opposite is negative.
    const proj = dx * this.startScreenDir.x + dy * this.startScreenDir.y;
    // Convert screen pixels to world units along the axis at the gizmo's
    // depth — this is the "1:1" mapping: drag 1m on screen = 1m of world
    // movement along the arrow, no matter the camera zoom.
    const worldDelta = proj / this.startPxPerUnit;
    // Most params are measured in metres (drop, run, height, depth, length,
    // width, radius), so 1m of world drag = 1m of param change. The two
    // exceptions are calibrated per key:
    //   - angle (°): a curve at radius R rotates by Δθ when its endpoint
    //     travels an arc of length R·Δθ along the yaw. So Δθ = drag / R.
    //   - force (N): no world analog. ~120N per metre of drag means the
    //     200–4000N range maps to ~32m of drag distance, which at a typical
    //     gizmo scale is the full length of a piece — controllable and fine.
    let paramDelta = worldDelta;
    if (this.dragKey === 'angle') {
      const r = (this.piece.params['radius'] ?? 14) || 14;
      paramDelta = (worldDelta / r) * (180 / Math.PI);
    } else if (this.dragKey === 'force') {
      paramDelta = worldDelta * 120;
    } else if (this.dragKey === 'bank') {
      paramDelta = worldDelta * 8; // 1m drag ≈ 8° of bank
    } else if (this.dragKey === 'compression') {
      paramDelta = worldDelta * 0.25; // 1m drag ≈ 0.25m of spring compression
    }
    const raw = this.startVal + paramDelta;
    const stepped = Math.round(raw / this.startStep) * this.startStep;
    const v = Math.max(this.startMin, Math.min(this.startMax, stepped));
    this.label.textContent = `${this.startLabel}  ${fmt(v, this.startStep)}`;
    this.hooks.onDrag(this.idx, this.dragKey, v);
  };

  private onUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.dragAxis = null;
    this.hooks.unlockCamera();
    this.hooks.onCommit();
  };

  private refreshLabel(): void {
    if (!this.piece) return;
    const axes = this.axes(this.piece);
    if (axes.length === 0) return;
    const pick = axes.find((x) => x.axis === 'V') ?? axes[0]!;
    const pr = PIECES[this.piece.kind].params.find((p) => p.key === pick.key);
    if (!pr) return;
    const v = this.piece.params[pick.key] ?? pr.default;
    this.label.textContent = `${pr.label}  ${fmt(v, pr.step)}`;
  }

  // Called each frame: keep the gizmo a constant apparent size and keep the
  // floating label glued to its screen position as the camera orbits.
  update(): void {
    if (!this.group.visible) return;
    const d = this.camera.position.distanceTo(this.worldPos);
    const s = Math.max(0.5, d * 0.035);
    this.group.scale.setScalar(s);
    if (this.label.hidden) return;
    const p = this.project(this.worldPos);
    if (p.behind) {
      this.label.style.opacity = '0';
      return;
    }
    this.label.style.opacity = '1';
    this.label.style.left = `${p.x}px`;
    this.label.style.top = `${p.y - 28 * s - 6}px`;
  }
}

// One arrow = shaft (cylinder) + tip (cone), built along +Y in local space
// then re-pointed at runtime via lookAt. If `arc` is true the shaft is drawn
// as a quarter-circle torus segment so it reads as a rotational handle.
function makeArrow(color: number, arc = false): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({
    color,
    depthTest: false,
    toneMapped: false,
  });
  if (arc) {
    const torusGeo = new THREE.TorusGeometry(0.55, 0.06, 10, 24, Math.PI / 2);
    const torus = new THREE.Mesh(torusGeo, mat);
    torus.rotation.z = Math.PI / 2;
    g.add(torus);
    const tipGeo = new THREE.ConeGeometry(0.16, 0.36, 16);
    const tip = new THREE.Mesh(tipGeo, mat);
    tip.position.set(0, 0.55, 0);
    tip.rotation.z = -Math.PI / 2;
    g.add(tip);
  } else {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.07, 0.07, 0.95, 14),
      mat,
    );
    shaft.position.y = 0.475;
    g.add(shaft);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.36, 16), mat);
    tip.position.y = 1.13;
    g.add(tip);
    // A dim mirror stub on the negative side (matches the direction-A mockup:
    // the arrow reads as bidirectional so it's obvious you can drag either
    // way to increase or decrease the param).
    const dimMat = new THREE.MeshBasicMaterial({
      color: mat.color,
      depthTest: false,
      toneMapped: false,
      transparent: true,
      opacity: 0.45,
    });
    const stubShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.05, 0.42, 12),
      dimMat,
    );
    stubShaft.position.y = -0.24;
    g.add(stubShaft);
    const stubTip = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.24, 14), dimMat);
    stubTip.position.y = -0.55;
    stubTip.rotation.z = Math.PI;
    g.add(stubTip);
  }
  g.renderOrder = 1000;
  return g;
}

// Reorient an arrow group (its local +Y is the shaft axis) to point along
// `dir` in the group's parent space.
function pointArrow(g: THREE.Group, dir: THREE.Vector3): void {
  const target = new THREE.Vector3().copy(dir).normalize();
  const up = new THREE.Vector3(0, 1, 0);
  if (target.distanceTo(up) < 1e-4) {
    g.quaternion.identity();
    return;
  }
  if (target.distanceTo(new THREE.Vector3(0, -1, 0)) < 1e-4) {
    g.quaternion.setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI);
    return;
  }
  const q = new THREE.Quaternion().setFromUnitVectors(up, target);
  g.quaternion.copy(q);
}

function fmt(v: number, step: number): string {
  return Number.isInteger(step) ? String(Math.round(v)) : v.toFixed(1);
}
