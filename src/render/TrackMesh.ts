import * as THREE from 'three';
import type { Track3D } from '../physics/Track3D';

// Adapts our arc-length Track3D to a THREE.Curve so TubeGeometry can sweep a
// tube precisely along the true curve (t in [0,1] -> arc length t*L).
class TrackCurve extends THREE.Curve<THREE.Vector3> {
  constructor(private track: Track3D) {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const r = this.track.positionAt(t * this.track.length);
    return target.set(r[0], r[1], r[2]);
  }
}

export class TrackMesh {
  readonly group = new THREE.Group();

  constructor(track: Track3D) {
    const curve = new TrackCurve(track);
    const segments = Math.max(200, Math.round(track.length * 4));
    const tube = new THREE.TubeGeometry(curve, segments, 0.35, 12, false);
    const mat = new THREE.MeshStandardMaterial({
      color: 0x6c8cff,
      roughness: 0.85,
      metalness: 0.0,
    });
    this.group.add(new THREE.Mesh(tube, mat));

    // Two thin rails on either side for a coaster read, plus sleepers.
    const railMat = new THREE.MeshStandardMaterial({
      color: 0x9fb4ff,
      roughness: 0.6,
    });
    for (const off of [-0.45, 0.45]) {
      const railCurve = new TrackCurve(track);
      const g = new THREE.TubeGeometry(railCurve, segments, 0.06, 6, false);
      const mesh = new THREE.Mesh(g, railMat);
      mesh.position.z = off;
      this.group.add(mesh);
    }
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        (o.material as THREE.Material).dispose();
      }
    });
  }
}
