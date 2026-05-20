import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type { Track3D } from '../physics/Track3D';

// Three camera modes, each with a human label for the dock toggle:
//  orbit  — free OrbitControls (drag-orbit, right-drag pan, wheel zoom,
//           damped, distance-clamped). Default while BUILDING.
//  chase  — cinematic follow during a ride: behind-and-above the cart,
//           smoothed, framed so the hill/loop and the coaster read.
//  rider  — on-board POV looking down the track (the beloved on-ride cam).
export type CamMode = 'orbit' | 'chase' | 'rider';
export const CAM_MODES: CamMode[] = ['orbit', 'chase', 'rider'];
export const CAM_LABELS: Record<CamMode, string> = {
  orbit: 'Orbit',
  chase: 'Follow',
  rider: 'On-Ride',
};

export class Cameras {
  readonly camera: THREE.PerspectiveCamera;
  mode: CamMode = 'orbit';
  private controls: OrbitControls;
  private center = new THREE.Vector3();
  private radius = 30;
  private chasePos = new THREE.Vector3();
  private chaseLook = new THREE.Vector3();
  private riderPos = new THREE.Vector3();
  private riderLook = new THREE.Vector3();
  // Extra world points (start pad, goal pad) the framing must always include
  // so the player can see where they are building from and to.
  private focus: THREE.Vector3[] = [];

  constructor(track: Track3D, dom: HTMLElement) {
    this.camera = new THREE.PerspectiveCamera(
      58,
      innerWidth / innerHeight,
      0.1,
      4000,
    );
    this.controls = new OrbitControls(this.camera, dom);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.085;
    this.controls.zoomSpeed = 1.05;
    this.controls.rotateSpeed = 0.85;
    this.controls.panSpeed = 0.9;
    this.controls.screenSpacePanning = true; // pan in the view plane (intuitive)
    // Wide freedom: orbit almost all the way over the top and down near
    // ground level, no auto re-clamp fighting the player.
    this.controls.minPolarAngle = 0.04;
    this.controls.maxPolarAngle = Math.PI * 0.93;
    this.frame(track);
    addEventListener('resize', () => {
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    });
  }

  // Points that must stay in view regardless of track shape (start + goal).
  setFocusPoints(pts: [number, number, number][]): void {
    this.focus = pts.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
  }

  // Re-frame on level load / Recenter: fit the WHOLE picture — every track
  // sample plus the start and goal pads — into a comfortable 3/4 view that
  // sits in the open central band (the side panels overlay the edges, so we
  // pull back enough and aim a touch left of dead-centre to stay clear).
  frame(track: Track3D): void {
    const box = new THREE.Box3();
    const steps = 120;
    for (let i = 0; i <= steps; i++) {
      const r = track.positionAt((track.length * i) / steps);
      box.expandByPoint(new THREE.Vector3(r[0], r[1], r[2]));
    }
    for (const p of this.focus) box.expandByPoint(p);
    if (box.isEmpty()) box.expandByPoint(new THREE.Vector3(0, 0, 0));

    box.getCenter(this.center);
    const size = box.getSize(new THREE.Vector3());
    // Fit the bounding sphere into the FOV, then add headroom so the picture
    // is never jammed against the panel edges. The clear central band is
    // roughly half the viewport, so we frame as if the FOV were tighter.
    const span = Math.max(size.length(), 24);
    const vFov = (this.camera.fov * Math.PI) / 180;
    const fit = span / 2 / Math.tan(vFov / 2);
    this.radius = Math.max(26, fit * 1.5);

    this.controls.target.copy(this.center);
    this.controls.minDistance = this.radius * 0.06;
    this.controls.maxDistance = this.radius * 9;
    if (this.mode === 'orbit') {
      // A classic theme-park establishing angle: off to one side, looking
      // slightly down the length of the track.
      this.camera.position.set(
        this.center.x - this.radius * 0.55,
        this.center.y + this.radius * 0.62,
        this.center.z + this.radius * 1.05,
      );
      // Screen-space bias: shift the whole picture left of dead-centre so it
      // lands in the clear band between the left lab tab and the right panel
      // (panels overlay the scene edges). Moving camera AND target by the same
      // vector is a pure pan — view direction is unchanged.
      const fwd = new THREE.Vector3()
        .subVectors(this.center, this.camera.position)
        .normalize();
      const right = new THREE.Vector3()
        .crossVectors(fwd, new THREE.Vector3(0, 1, 0))
        .normalize();
      const bias = right.multiplyScalar(this.radius * 0.2);
      this.camera.position.add(bias);
      this.controls.target.copy(this.center).add(bias);
      this.controls.update();
    } else {
      this.controls.update();
    }
  }

  setMode(m: CamMode): void {
    this.mode = m;
    this.controls.enabled = m === 'orbit';
    // Re-seed the smoothed rig so a mode switch never snaps from a stale pose.
    if (m !== 'orbit') {
      this.chasePos.set(0, 0, 0);
      this.chaseLook.set(0, 0, 0);
    }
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
    const k = Math.min(1, dt * 3.2); // smoothing factor (frame-rate safe)

    if (this.mode === 'chase') {
      // Behind and above the cart, biased to keep the surrounding track in
      // shot. Looks ahead of the cart so the player sees what's coming.
      const back = T.clone().multiplyScalar(-9);
      const want = pos
        .clone()
        .add(back)
        .add(new THREE.Vector3(0, 4.4, 0));
      const wantLook = pos.clone().add(T.clone().multiplyScalar(7));
      wantLook.y += 1;
      if (this.chasePos.lengthSq() === 0) {
        this.chasePos.copy(want);
        this.chaseLook.copy(wantLook);
      }
      this.chasePos.lerp(want, k);
      this.chaseLook.lerp(wantLook, k);
      this.camera.position.copy(this.chasePos);
      this.camera.lookAt(this.chaseLook);
    } else {
      // On-ride POV: just above the rail at the cart, looking down-track.
      const up = new THREE.Vector3(0, 1, 0);
      const eyeWant = pos.clone().addScaledVector(up, 1.15);
      const lookWant = pos
        .clone()
        .addScaledVector(T, 9)
        .addScaledVector(up, 0.6);
      if (this.riderPos.lengthSq() === 0) {
        this.riderPos.copy(eyeWant);
        this.riderLook.copy(lookWant);
      }
      this.riderPos.lerp(eyeWant, Math.min(1, dt * 9));
      this.riderLook.lerp(lookWant, Math.min(1, dt * 9));
      this.camera.position.copy(this.riderPos);
      this.camera.lookAt(this.riderLook);
    }
  }
}
