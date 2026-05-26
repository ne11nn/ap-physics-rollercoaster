import * as THREE from 'three';
import type { Track3D } from '../physics/Track3D';
import type { CompiledTrack, PieceInstance } from '../builder/TrackBuilder';

// Visual-only decoration so each pre-placed primitive reads as a distinct
// physics object: friction = amber band over the rails, speed-gate = glowing
// arch, launch-ramp catch zone = landing pad, var-force = colored glow band.
// Rebuilt on every recompile; dispose() frees GPU resources.
export class PrimitiveDecor {
  readonly group = new THREE.Group();
  private geoms: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  rebuild(
    track: Track3D,
    compiled: CompiledTrack,
    pieces: readonly PieceInstance[],
  ): void {
    this.dispose();
    let prevS = 0;
    for (let i = 0; i < compiled.pieceArcEnds.length; i++) {
      const s1 = compiled.pieceArcEnds[i]!;
      const s0 = prevS;
      prevS = s1;
      const inst = pieces[i];
      if (!inst) continue;
      if (inst.kind === 'friction-zone') this.band(track, s0, s1, 0xffb24d);
      else if (inst.kind === 'var-booster') this.band(track, s0, s1, 0x5ee0a0);
      else if (inst.kind === 'var-brake') this.band(track, s0, s1, 0xff6b6b);
      else if (inst.kind === 'speed-gate') this.arch(track, s1);
    }
    if (compiled.launchRamp)
      this.pad(compiled.launchRamp.catchPos, compiled.launchRamp.catchRadius);
  }

  private band(track: Track3D, s0: number, s1: number, color: number): void {
    const seg = Math.max(8, Math.round((s1 - s0) * 4));
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= seg; k++) {
      const s = s0 + ((s1 - s0) * k) / seg;
      const p = track.positionAt(Math.min(s, track.length));
      pts.push(new THREE.Vector3(p[0], p[1] + 0.28, p[2]));
    }
    if (pts.length < 2) return;
    const curve = new THREE.CatmullRomCurve3(pts);
    const geo = new THREE.TubeGeometry(curve, seg, 0.95, 8, false);
    const mat = new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.32, depthWrite: false,
    });
    this.geoms.push(geo); this.mats.push(mat);
    this.group.add(new THREE.Mesh(geo, mat));
  }

  private arch(track: Track3D, s: number): void {
    const p = track.positionAt(Math.min(s, track.length));
    const geo = new THREE.TorusGeometry(2.2, 0.12, 10, 28);
    const mat = new THREE.MeshBasicMaterial({ color: 0x6cf0ff, transparent: true, opacity: 0.8 });
    this.geoms.push(geo); this.mats.push(mat);
    const ring = new THREE.Mesh(geo, mat);
    ring.position.set(p[0], p[1] + 2.0, p[2]);
    ring.rotation.y = Math.PI / 2;
    this.group.add(ring);
  }

  private pad(center: readonly number[], radius: number): void {
    const geo = new THREE.CylinderGeometry(radius, radius, 0.3, 36);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x6cf0c2, emissive: 0x0c7d54, emissiveIntensity: 0.6,
      transparent: true, opacity: 0.85,
    });
    this.geoms.push(geo); this.mats.push(mat);
    const pad = new THREE.Mesh(geo, mat);
    pad.position.set(center[0]!, center[1]! + 0.16, center[2]!);
    this.group.add(pad);
  }

  dispose(): void {
    for (const g of this.geoms) g.dispose();
    for (const m of this.mats) m.dispose();
    this.geoms = []; this.mats = [];
    this.group.clear();
  }
}
