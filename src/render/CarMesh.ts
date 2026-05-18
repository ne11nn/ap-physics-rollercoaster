import * as THREE from 'three';
import type { Track3D } from '../physics/Track3D';
import type { Vec3 } from '../physics/vec3';

// A simple low-poly cart. The ghost is the same shape, translucent, showing the
// ideal frictionless trajectory alongside the actual run.
function makeCart(color: number, opacity: number): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.4, 0.7, 0.9),
    new THREE.MeshStandardMaterial({
      color,
      roughness: 0.5,
      transparent: opacity < 1,
      opacity,
    }),
  );
  body.position.y = 0.55;
  g.add(body);
  return g;
}

export class CarMesh {
  readonly object: THREE.Group;
  private m = new THREE.Matrix4();

  constructor(color = 0xff5a3c, opacity = 1) {
    this.object = makeCart(color, opacity);
  }

  // Orient the cart from the tangent + the builder's CONTINUOUS up vector
  // (parallel-transported per piece). This is the cart-flip fix: the Frenet
  // principal normal flips sign at curvature inflections and is undefined on
  // straights, which made the cart snap between riding on top and underneath.
  // `up` comes from CompiledTrack.upAt(s) and never flips.
  place(track: Track3D, s: number, up: Vec3): void {
    const f = track.frameAt(s);
    const pos = new THREE.Vector3(f.r[0], f.r[1], f.r[2]);
    const T = new THREE.Vector3(f.T[0], f.T[1], f.T[2]).normalize();
    let U = new THREE.Vector3(up[0], up[1], up[2]);
    // Orthonormalize U against T (Gram-Schmidt); fall back to world-up.
    U.addScaledVector(T, -U.dot(T));
    if (U.lengthSq() < 1e-9) {
      U.set(0, 1, 0).addScaledVector(T, -T.y);
    }
    U.normalize();
    const R = new THREE.Vector3().crossVectors(T, U).normalize();
    this.m.makeBasis(T, U, R);
    // Sit the cart slightly above the rail along its own up.
    this.object.position.copy(pos).addScaledVector(U, 0.05);
    this.object.quaternion.setFromRotationMatrix(this.m);
  }
}
