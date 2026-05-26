import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Vec3 } from '../physics/vec3';

// A single floating, camera-facing CAD-style dimension card pinned above the
// selected track piece. It reads out the piece's horizontal run (Δx) and
// vertical change (Δy) plus its arc length — the engineering numbers a player
// tuning a slope/drop needs to satisfy the projectile relationship they
// derived. One reusable CSS2DObject, repositioned on each selection; hidden
// while riding or when nothing is selected.
export class SelectionDims {
  readonly group = new THREE.Group();
  private el: HTMLDivElement;
  private obj: CSS2DObject;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'rc-dimcard';
    this.obj = new CSS2DObject(this.el);
    this.group.add(this.obj);
    this.group.visible = false;
  }

  // mid = world midpoint of the piece; dx = horizontal displacement (m, ≥0);
  // dy = vertical change (m, signed, + up); len = arc length (m).
  show(mid: Vec3, dx: number, dy: number, len: number): void {
    const arrow = dy >= 0 ? '↗' : '↘';
    this.el.innerHTML =
      `<span class="rc-dimcard__row"><b>↔</b> Δx ${f(dx)} m</span>` +
      `<span class="rc-dimcard__row"><b>↕</b> Δy ${sgn(dy)} m</span>` +
      `<span class="rc-dimcard__len">${arrow} ${f(len)} m</span>`;
    this.obj.position.set(mid[0], mid[1] + 3.4, mid[2]);
    this.obj.visible = true;
    this.el.style.display = '';
    this.group.visible = true;
  }

  hide(): void {
    // CSS2DRenderer renders each CSS2DObject by its OWN .visible flag and does
    // not cull by parent-group visibility, so toggling the group alone left the
    // card on screen (it lingered across level switches). Hide the object itself
    // and the element directly.
    this.obj.visible = false;
    this.el.style.display = 'none';
    this.group.visible = false;
  }
}

const f = (x: number): string => (Math.round(x * 10) / 10).toFixed(1);
const sgn = (x: number): string => (x >= 0 ? '+' : '') + f(x);
