import * as THREE from 'three';
import type { PieceInstance } from '../builder/TrackBuilder';
import { PIECES } from '../builder/pieces';
import './v2.css';

// Direct manipulation: a glowing handle sits on the selected piece's end.
// Grabbing it (pointerdown within reach) and dragging vertically changes that
// piece's primary parameter live, with a floating value label. Orbit input is
// suspended for the duration so the drag edits the piece, not the camera.

export interface SceneEditorHooks {
  onDrag: (index: number, key: string, value: number) => void;
  onCommit: () => void;
  lockCamera: () => void;
  unlockCamera: () => void;
}

const GRAB_PX = 64; // pointer must land this close to the handle to grab it

// The parameter the scene handle drags, per piece — the one a player thinks
// of as "the shape": a slope's angle, a brake's force. Others fall back to
// the piece's first param (length / height / radius / turn angle).
const PRIMARY_KEY: Record<string, string> = {
  slope: 'grade',
  brake: 'force',
  booster: 'force',
};

export class SceneEditor {
  readonly handle: THREE.Group;
  readonly label: HTMLElement;
  private canvas: HTMLElement;
  private camera: THREE.PerspectiveCamera;
  private hooks: SceneEditorHooks;
  private idx = -1;
  private piece: PieceInstance | null = null;
  private worldPos = new THREE.Vector3();
  private dragging = false;
  private startY = 0;
  private startVal = 0;
  private vTmp = new THREE.Vector3();

  constructor(
    canvas: HTMLElement,
    camera: THREE.PerspectiveCamera,
    hooks: SceneEditorHooks,
  ) {
    this.canvas = canvas;
    this.camera = camera;
    this.hooks = hooks;

    this.handle = new THREE.Group();
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.16, 12, 32),
      new THREE.MeshBasicMaterial({ color: 0xf9851f, depthTest: false }),
    );
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(0.46, 18, 14),
      new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false }),
    );
    this.handle.add(ring, core);
    this.handle.visible = false;
    this.handle.renderOrder = 999;

    this.label = document.createElement('div');
    this.label.className = 'rc-root rc-drag-label';
    this.label.hidden = true;

    // Capture phase: this runs before OrbitControls' own pointerdown on the
    // same canvas, so a handle grab can suppress orbiting entirely.
    canvas.addEventListener('pointerdown', this.onDown, true);
    addEventListener('pointermove', this.onMove);
    addEventListener('pointerup', this.onUp);
  }

  setTarget(
    index: number,
    piece: PieceInstance | null,
    endPos: [number, number, number] | null,
  ): void {
    this.idx = index;
    this.piece = piece;
    const editable =
      !!piece &&
      piece.kind !== 'start' &&
      piece.kind !== 'goal' &&
      !!endPos &&
      !!this.primary(piece);
    this.handle.visible = editable;
    if (editable && endPos) {
      this.worldPos.set(endPos[0], endPos[1], endPos[2]);
      this.handle.position.copy(this.worldPos);
      this.refreshLabel();
      this.label.hidden = false;
    } else {
      this.label.hidden = true;
    }
  }

  private primary(
    piece: PieceInstance,
  ):
    | { key: string; label: string; min: number; max: number; step: number; def: number }
    | null {
    const params = PIECES[piece.kind].params;
    const want = PRIMARY_KEY[piece.kind];
    const p = (want && params.find((x) => x.key === want)) || params[0];
    return p
      ? {
          key: p.key,
          label: p.label,
          min: p.min,
          max: p.max,
          step: p.step,
          def: p.default,
        }
      : null;
  }

  private project(): { x: number; y: number; behind: boolean } {
    this.vTmp.copy(this.worldPos).project(this.camera);
    const r = this.canvas.getBoundingClientRect();
    return {
      x: r.left + ((this.vTmp.x + 1) / 2) * r.width,
      y: r.top + ((1 - this.vTmp.y) / 2) * r.height,
      behind: this.vTmp.z > 1,
    };
  }

  private onDown = (e: PointerEvent): void => {
    if (!this.piece || this.idx < 0 || !this.handle.visible) return;
    const pr = this.primary(this.piece);
    if (!pr) return;
    const p = this.project();
    if (p.behind) return;
    if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > GRAB_PX) return;
    // It's a handle grab — take the gesture entirely; OrbitControls (a bubble
    // listener on this same canvas) must not also see this pointerdown.
    this.dragging = true;
    this.startY = e.clientY;
    this.startVal = this.piece.params[pr.key] ?? pr.def;
    this.hooks.lockCamera();
    e.preventDefault();
    e.stopImmediatePropagation();
  };

  private onMove = (e: PointerEvent): void => {
    if (!this.dragging || !this.piece) return;
    const pr = this.primary(this.piece);
    if (!pr) return;
    const range = pr.max - pr.min || 1;
    const raw = this.startVal + ((this.startY - e.clientY) / 230) * range;
    const stepped = Math.round(raw / pr.step) * pr.step;
    const v = Math.max(pr.min, Math.min(pr.max, stepped));
    this.label.textContent = `${pr.label}  ${fmt(v, pr.step)}`;
    this.hooks.onDrag(this.idx, pr.key, v);
  };

  private onUp = (): void => {
    if (!this.dragging) return;
    this.dragging = false;
    this.hooks.unlockCamera();
    this.hooks.onCommit();
  };

  private refreshLabel(): void {
    if (!this.piece) return;
    const pr = this.primary(this.piece);
    if (!pr) return;
    const v = this.piece.params[pr.key] ?? pr.def;
    this.label.textContent = `${pr.label}  ${fmt(v, pr.step)}`;
  }

  // Called each frame: keep the handle a constant apparent size and keep the
  // label glued to its screen position as the camera orbits.
  update(): void {
    if (!this.handle.visible) return;
    const d = this.camera.position.distanceTo(this.worldPos);
    const s = Math.max(0.5, d * 0.035);
    this.handle.scale.setScalar(s);
    if (this.label.hidden) return;
    const p = this.project();
    if (p.behind) {
      this.label.style.opacity = '0';
      return;
    }
    this.label.style.opacity = '1';
    this.label.style.left = `${p.x}px`;
    this.label.style.top = `${p.y - 26 * s}px`;
  }
}

function fmt(v: number, step: number): string {
  return Number.isInteger(step) ? String(Math.round(v)) : v.toFixed(1);
}
