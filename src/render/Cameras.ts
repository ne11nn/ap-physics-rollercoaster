import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Track3D } from '../physics/Track3D';

// Three camera modes:
//  orbit  — free OrbitControls (drag-orbit, right-drag pan, wheel zoom,
//           damped, distance-clamped). Default while BUILDING. Intonada feel.
//  chase  — smoothed side-on follow during a ride (keeps hill+loop + the
//           energy overlay readable; a tangent-locked chase whips through loops)
//  rider  — on-board POV looking down the track
export type CamMode = 'orbit' | 'chase' | 'rider';
export const CAM_MODES: CamMode[] = ['orbit', 'chase', 'rider'];

export class Cameras {
  readonly camera: THREE.PerspectiveCamera;
  mode: CamMode = 'orbit';
  private controls: OrbitControls;
  private center = new THREE.Vector3();
  private radius = 30;
  private chasePos = new THREE.Vector3();

  constructor(track: Track3D, dom: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(
      60,
      innerWidth / innerHeight,
      0.1,
      3000,
    );
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.zoomSpeed = 1.1;
    this.controls.rotateSpeed = 1.0;
    this.controls.panSpeed = 1.0;
    this.controls.screenSpacePanning = true; // pan in the view plane (intuitive)
    // Wide freedom: orbit almost all the way over the top and down near
    // ground level, no auto re-clamp fighting the player.
    this.controls.minPolarAngle = 0.05;
    this.controls.maxPolarAngle = Math.PI * 0.92;
    this.frame(track);
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    });
  }

  // Re-frame on a new/edited track: recompute centre + a sensible orbit start.
  frame(track: Track3D): void {
    const box = new THREE.Box3();
    const steps = 90;
    for (let i = 0; i <= steps; i++) {
      const r = track.positionAt((track.length * i) / steps);
      box.expandByPoint(new THREE.Vector3(r[0], r[1], r[2]));
    }
    box.getCenter(this.center);
    this.radius = Math.max(24, box.getSize(new THREE.Vector3()).length() * 0.7);
    this.controls.target.copy(this.center);
    this.controls.minDistance = this.radius * 0.1;
    this.controls.maxDistance = this.radius * 8;
    if (this.mode === 'orbit') {
      this.camera.position.set(
        this.center.x + this.radius * 0.9,
        this.center.y + this.radius * 0.55,
        this.center.z + this.radius * 1.1,
      );
      this.controls.update();
    }
  }

  setMode(m: CamMode): void {
    this.mode = m;
    this.controls.enabled = m === 'orbit';
  }

  // Temporarily suspend orbit input (used while dragging a piece handle so the
  // drag edits the piece instead of orbiting the camera).
  setControlsEnabled(on: boolean): void {
    this.controls.enabled = on && this.mode === 'orbit';
  }

  update(track: Track3D, s: number, dt: number): void {
    if (this.mode === 'orbit') {
      this.controls.enabled = true;
      this.controls.update();
      return;
    }
    this.controls.enabled = false;
    const f = track.frameAt(s);
    const pos = new THREE.Vector3(f.r[0], f.r[1], f.r[2]);
    const T = new THREE.Vector3(f.T[0], f.T[1], f.T[2]).normalize();
    if (this.mode === 'chase') {
      const want = pos
        .clone()
        .add(new THREE.Vector3(0, this.radius * 0.18, this.radius * 0.9));
      if (this.chasePos.lengthSq() === 0) this.chasePos.copy(want);
      this.chasePos.lerp(want, Math.min(1, dt * 2.5));
      this.camera.position.copy(this.chasePos);
      this.camera.lookAt(pos.x, pos.y, pos.z);
    } else {
      const eye = pos.clone().add(new THREE.Vector3(0, 0.9, 0));
      this.camera.position.copy(eye);
      this.camera.lookAt(eye.clone().addScaledVector(T, 6));
    }
  }
}
