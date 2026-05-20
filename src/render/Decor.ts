import * as THREE from 'three';

// Sparse low-poly park dressing for context and scale: gently rolling grass
// hills near the horizon plus instanced conifer-ish trees. Everything is kept
// OUT of the play volume (a typical track spans x ~0..230, y up to ~35,
// z within ~±60) so decor never collides with the coaster. Two InstancedMeshes
// (foliage cone + trunk) keep the whole forest at two draw calls.
//
// Static for the lifetime of the Scene — built once, not rebuilt on edits — but
// dispose() is provided for symmetry / future teardown.
export class Decor {
  readonly group = new THREE.Group();
  private disposables: { dispose(): void }[] = [];

  constructor() {
    this.group.add(this.buildHills());
    this.group.add(this.buildTrees());
  }

  // A ring of broad, low, vertex-shaded mounds sitting just past the play
  // volume. Cheap: one cone per hill, smooth-ish with a baked color gradient
  // from base (deeper green) to crown (sunlit green).
  private buildHills(): THREE.Group {
    const g = new THREE.Group();
    const lo = new THREE.Color(0x3f6f33);
    const hi = new THREE.Color(0x76a04e);
    const hills: { x: number; z: number; r: number; h: number }[] = [
      { x: -120, z: -40, r: 130, h: 26 },
      { x: 40, z: -210, r: 170, h: 34 },
      { x: 250, z: -150, r: 150, h: 30 },
      { x: 360, z: 10, r: 140, h: 28 },
      { x: 300, z: 200, r: 160, h: 32 },
      { x: 90, z: 260, r: 150, h: 27 },
      { x: -150, z: 200, r: 140, h: 25 },
      { x: -210, z: 60, r: 130, h: 24 },
    ];
    for (const hl of hills) {
      const geo = new THREE.ConeGeometry(hl.r, hl.h, 14, 1);
      const posAttr = geo.attributes.position!;
      const colors = new Float32Array(posAttr.count * 3);
      const c = new THREE.Color();
      for (let i = 0; i < posAttr.count; i++) {
        const t = THREE.MathUtils.clamp(
          (posAttr.getY(i) + hl.h / 2) / hl.h,
          0,
          1,
        );
        c.copy(lo).lerp(hi, t);
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
      this.disposables.push(geo, mat);
      const m = new THREE.Mesh(geo, mat);
      // Sink the cone so only the rounded top shows above the ground plane.
      m.position.set(hl.x, hl.h / 2 - hl.h * 0.55, hl.z);
      g.add(m);
    }
    return g;
  }

  // Deterministic pseudo-random scatter (no Math.random so the park is stable
  // across reloads) of trees on a band around — but never inside — the play
  // volume. Two instanced meshes total.
  private buildTrees(): THREE.Group {
    const g = new THREE.Group();
    const slots: { x: number; z: number; s: number }[] = [];
    let seed = 1337;
    const rnd = (): number => {
      // xorshift-ish LCG, plenty random for placement
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    const inPlay = (x: number, z: number): boolean =>
      x > -35 && x < 265 && z > -85 && z < 85;
    let guard = 0;
    while (slots.length < 130 && guard < 4000) {
      guard++;
      const x = -240 + rnd() * 740; // -240..500
      const z = -260 + rnd() * 520; // -260..260
      if (inPlay(x, z)) continue;
      const s = 0.75 + rnd() * 0.9;
      slots.push({ x, z, s });
    }

    const trunkGeo = new THREE.CylinderGeometry(0.32, 0.42, 3.4, 5);
    const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2f });
    const foliageGeo = new THREE.ConeGeometry(2.4, 7.5, 7, 1);
    const foliageMat = new THREE.MeshLambertMaterial({ color: 0x35702f });
    this.disposables.push(trunkGeo, trunkMat, foliageGeo, foliageMat);

    const trunks = new THREE.InstancedMesh(
      trunkGeo,
      trunkMat,
      slots.length,
    );
    const foliage = new THREE.InstancedMesh(
      foliageGeo,
      foliageMat,
      slots.length,
    );
    trunks.frustumCulled = false;
    foliage.frustumCulled = false;

    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sv = new THREE.Vector3();
    const tint = new THREE.Color();
    slots.forEach((sl, i) => {
      // trunk
      sv.set(sl.s, sl.s, sl.s);
      mtx.compose(
        new THREE.Vector3(sl.x, (3.4 * sl.s) / 2, sl.z),
        q,
        sv,
      );
      trunks.setMatrixAt(i, mtx);
      // foliage cone sits on top of the trunk
      mtx.compose(
        new THREE.Vector3(sl.x, (3.4 + 7.5 / 2) * sl.s, sl.z),
        q,
        sv,
      );
      foliage.setMatrixAt(i, mtx);
      // subtle per-tree green variation so the forest isn't a flat block
      tint.setHSL(0.3, 0.45, 0.32 + ((i * 37) % 11) / 90);
      foliage.setColorAt(i, tint);
    });
    trunks.instanceMatrix.needsUpdate = true;
    foliage.instanceMatrix.needsUpdate = true;
    if (foliage.instanceColor) foliage.instanceColor.needsUpdate = true;

    g.add(trunks, foliage);
    return g;
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
  }
}
