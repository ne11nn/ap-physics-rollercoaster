import * as THREE from 'three';
import type { Track3D } from '../physics/Track3D';

// Thin pillars dropped from the track to the ground every few metres — the
// structural read that makes it look like a built coaster, not a floating line.
export class Supports {
  readonly group = new THREE.Group();

  constructor(track: Track3D) {
    const mat = new THREE.MeshLambertMaterial({ color: 0x9aa3b2 });
    const spacing = 7;
    const n = Math.max(2, Math.floor(track.length / spacing));
    for (let i = 1; i < n; i++) {
      const s = (track.length * i) / n;
      const p = track.positionAt(s);
      const h = p[1];
      if (h < 1.2) continue; // on/near the ground — no pillar needed
      const post = new THREE.Mesh(
        new THREE.BoxGeometry(0.35, h, 0.35),
        mat,
      );
      post.position.set(p[0], h / 2, p[2]);
      this.group.add(post);
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
  }
}
