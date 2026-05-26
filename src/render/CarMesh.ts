import * as THREE from 'three';
import type { Track3D } from '../physics/Track3D';
import type { Vec3 } from '../physics/vec3';

// A low-poly coaster car: a rounded body, a tapered nose cone facing the
// direction of travel (+T), two bucket seats, a safety roll-hoop, and small
// side wheels. The ghost uses the identical shape, translucent, to show the
// ideal frictionless trajectory next to the real run. Parts share materials
// and are lit (so banks/loops read), except the ghost which is unlit-ish via
// transparency. Geometry is tiny so per-instance disposal isn't critical, but
// the shape is built once per CarMesh and reused every frame.
function makeCart(color: number, opacity: number): THREE.Group {
  const g = new THREE.Group();
  const transparent = opacity < 1;

  const bodyMat = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.45,
    metalness: 0.35,
    transparent,
    opacity,
  });
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0x222831,
    roughness: 0.6,
    metalness: 0.4,
    transparent,
    opacity,
  });
  const accentMat = new THREE.MeshStandardMaterial({
    color: 0xf9851f,
    roughness: 0.4,
    metalness: 0.3,
    emissive: 0x140700,
    transparent,
    opacity,
  });

  // Main body — a slightly rounded chassis. Local frame matches place(): the
  // basis is makeBasis(T, U, R) so the car's local X = travel (T), local
  // Y = up (U), local Z = right (R). Length runs along X.
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.92), bodyMat);
  body.position.set(0, 0.55, 0);
  g.add(body);

  // Lower skirt for a heavier, less box-like silhouette.
  const skirt = new THREE.Mesh(
    new THREE.BoxGeometry(1.55, 0.22, 0.78),
    trimMat,
  );
  skirt.position.set(0, 0.34, 0);
  g.add(skirt);

  // Tapered nose cone pointing forward along +X (= +T, direction of travel).
  const nose = new THREE.Mesh(
    new THREE.ConeGeometry(0.46, 0.85, 12),
    bodyMat,
  );
  nose.position.set(0.95, 0.56, 0);
  nose.rotation.z = -Math.PI / 2; // cone axis +Y -> +X
  g.add(nose);

  // Two bucket seats (back rests) sitting in the tub.
  const seatGeo = new THREE.BoxGeometry(0.34, 0.4, 0.62);
  for (const x of [0.18, -0.34]) {
    const seat = new THREE.Mesh(seatGeo, trimMat);
    seat.position.set(x, 0.86, 0);
    g.add(seat);
  }

  // Safety roll-hoop arching over the riders.
  const hoop = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.055, 8, 16, Math.PI),
    accentMat,
  );
  hoop.position.set(-0.08, 0.86, 0);
  hoop.rotation.y = Math.PI / 2; // arch spans across the car (Z), opens down
  g.add(hoop);

  // Four small wheels poking out the sides at rail height.
  const wheelGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.14, 10);
  for (const x of [0.5, -0.5]) {
    for (const z of [0.5, -0.5]) {
      const w = new THREE.Mesh(wheelGeo, trimMat);
      w.position.set(x, 0.3, z);
      w.rotation.x = Math.PI / 2; // cylinder axis -> Z (spins about rail axis)
      g.add(w);
    }
  }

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

  // Place the cart at an arbitrary world point, nosed along its velocity `dir`.
  // Used for the ballistic launch arc, where the cart is no longer track-bound,
  // so it pitches up over the apex and noses down toward the landing.
  placeAtPoint(pos: Vec3, dir: Vec3): void {
    const T = new THREE.Vector3(dir[0], dir[1], dir[2]);
    if (T.lengthSq() < 1e-9) T.set(1, 0, 0);
    T.normalize();
    const U = new THREE.Vector3(0, 1, 0).addScaledVector(T, -T.y);
    if (U.lengthSq() < 1e-9) U.set(0, 0, 1);
    U.normalize();
    const R = new THREE.Vector3().crossVectors(T, U).normalize();
    this.m.makeBasis(T, U, R);
    this.object.position.set(pos[0], pos[1], pos[2]);
    this.object.quaternion.setFromRotationMatrix(this.m);
  }
}
