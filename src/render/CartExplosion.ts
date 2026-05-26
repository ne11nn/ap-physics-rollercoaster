import * as THREE from 'three';
import type { Vec3 } from '../physics/vec3';

// A throwaway debris-burst effect for a crashed / missed cart: the cart mesh is
// hidden by the app and this scatters a cloud of small fragments (in the cart's
// own colours) plus bright sparks and a quick expanding flash. Everything is
// animated by update(dt) from the render loop, falls under its own gravity,
// bounces once off the ground, and fades out; geometries/materials are disposed
// when the burst ends. burst() is re-entrant — calling it clears any prior one.
const G = 26; // debris gravity (m/s²) — snappier than world g for punch
const DUR = 1.5; // total lifetime (s)
const FADE_FROM = 0.7; // start fading opacity at this fraction of DUR

interface Frag {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  bounced: boolean;
}

export class CartExplosion {
  readonly group = new THREE.Group();
  private frags: Frag[] = [];
  private flash: THREE.Mesh;
  private flashMat: THREE.MeshBasicMaterial;
  private active = false;
  private t = 0;

  constructor() {
    this.flashMat = new THREE.MeshBasicMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      fog: false,
    });
    this.flash = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12), this.flashMat);
    this.flash.visible = false;
    this.group.add(this.flash);
  }

  get isActive(): boolean {
    return this.active;
  }

  burst(at: Vec3): void {
    this.clearFrags();
    const origin = new THREE.Vector3(at[0], Math.max(0.4, at[1]), at[2]);

    // Chunky chassis fragments in the cart palette, plus a few bright sparks.
    const palette = [0xff5a3c, 0xf9851f, 0x222831, 0xffc04a, 0xe34a2a];
    const FRAGS = 26;
    for (let i = 0; i < FRAGS; i++) {
      const spark = i >= FRAGS - 8;
      const size = spark ? 0.12 + Math.random() * 0.1 : 0.16 + Math.random() * 0.34;
      const geo = spark
        ? new THREE.TetrahedronGeometry(size)
        : new THREE.BoxGeometry(size, size * (0.5 + Math.random()), size * (0.6 + Math.random()));
      const color = spark ? 0xffe08a : palette[i % palette.length]!;
      const mat = new THREE.MeshStandardMaterial({
        color,
        emissive: spark ? 0xff9b3a : 0x140700,
        emissiveIntensity: spark ? 1.4 : 0.3,
        roughness: 0.5,
        metalness: 0.3,
        transparent: true,
        opacity: 1,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(origin).add(
        new THREE.Vector3(rand(0.5), rand(0.5), rand(0.5)),
      );
      // Outward burst with a strong upward bias so it reads as an explosion.
      const speed = spark ? 9 + Math.random() * 9 : 5 + Math.random() * 8;
      const dir = new THREE.Vector3(rand(1), 0.4 + Math.random() * 1.1, rand(1)).normalize();
      this.frags.push({
        mesh,
        vel: dir.multiplyScalar(speed),
        spin: new THREE.Vector3(rand(12), rand(12), rand(12)),
        bounced: false,
      });
      this.group.add(mesh);
    }

    this.flash.position.copy(origin);
    this.flash.scale.setScalar(0.4);
    this.flashMat.opacity = 0.9;
    this.flash.visible = true;
    this.active = true;
    this.t = 0;
  }

  update(dt: number): void {
    if (!this.active) return;
    this.t += dt;
    const k = Math.min(1, this.t / DUR);
    const fade =
      k < FADE_FROM ? 1 : 1 - (k - FADE_FROM) / (1 - FADE_FROM);

    for (const fr of this.frags) {
      fr.vel.y -= G * dt;
      fr.mesh.position.addScaledVector(fr.vel, dt);
      if (fr.mesh.position.y < 0.1 && !fr.bounced && fr.vel.y < 0) {
        fr.mesh.position.y = 0.1;
        fr.vel.y = -fr.vel.y * 0.4;
        fr.vel.x *= 0.6;
        fr.vel.z *= 0.6;
        fr.bounced = true;
      }
      fr.mesh.rotation.x += fr.spin.x * dt;
      fr.mesh.rotation.y += fr.spin.y * dt;
      fr.mesh.rotation.z += fr.spin.z * dt;
      (fr.mesh.material as THREE.MeshStandardMaterial).opacity = fade;
    }

    // Flash: punch outward fast, then fade within the first ~0.3 s.
    const fk = Math.min(1, this.t / 0.3);
    this.flash.scale.setScalar(0.4 + fk * 5.5);
    this.flashMat.opacity = 0.9 * (1 - fk);
    if (fk >= 1) this.flash.visible = false;

    if (k >= 1) this.clearFrags();
  }

  clear(): void {
    this.clearFrags();
  }

  private clearFrags(): void {
    for (const fr of this.frags) {
      this.group.remove(fr.mesh);
      fr.mesh.geometry.dispose();
      (fr.mesh.material as THREE.Material).dispose();
    }
    this.frags = [];
    this.flash.visible = false;
    this.flashMat.opacity = 0;
    this.active = false;
  }
}

// uniform random in [-m, m]
const rand = (m: number): number => (Math.random() * 2 - 1) * m;
