import * as THREE from 'three';
import type { Track3D } from '../physics/Track3D';

// Real coaster substructure: steel-grey columns dropped from the track to the
// ground at a regular spacing, each with a small square footing, plus an
// occasional diagonal cross-brace tying neighbouring columns together. All
// three element types are instanced (3 draw calls total regardless of track
// length). Columns shorter than ~1.2 m are skipped — the track is effectively
// on the ground there. Rebuilt on every edit, so dispose() frees everything.
export class Supports {
  readonly group = new THREE.Group();
  private geoms: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];

  constructor(track: Track3D) {
    const steel = new THREE.MeshStandardMaterial({
      color: 0x9aa3b2,
      roughness: 0.55,
      metalness: 0.6,
    });
    const footMat = new THREE.MeshStandardMaterial({
      color: 0x6f7686,
      roughness: 0.8,
      metalness: 0.2,
    });
    this.mats.push(steel, footMat);

    const spacing = 6;
    const n = Math.max(2, Math.floor(track.length / spacing));

    // First pass: collect the columns we will actually draw.
    const cols: { x: number; y: number; z: number; h: number }[] = [];
    for (let i = 1; i < n; i++) {
      const s = (track.length * i) / n;
      const p = track.positionAt(s);
      const h = p[1];
      if (h < 1.2) continue; // on/near the ground — no column needed
      cols.push({ x: p[0], y: h, z: p[2], h });
    }

    if (cols.length === 0) return;

    // Columns: unit-tall box scaled per instance so one geometry serves all.
    const colGeo = new THREE.BoxGeometry(0.32, 1, 0.32);
    const colMesh = new THREE.InstancedMesh(colGeo, steel, cols.length);
    colMesh.frustumCulled = false;
    this.geoms.push(colGeo);

    // Footings: a flat square pad at the base of every column.
    const footGeo = new THREE.BoxGeometry(0.95, 0.22, 0.95);
    const footMesh = new THREE.InstancedMesh(footGeo, footMat, cols.length);
    footMesh.frustumCulled = false;
    this.geoms.push(footGeo);

    const mtx = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    cols.forEach((cidx, i) => {
      pos.set(cidx.x, cidx.h / 2, cidx.z);
      scl.set(1, cidx.h, 1);
      mtx.compose(pos, q, scl);
      colMesh.setMatrixAt(i, mtx);

      pos.set(cidx.x, 0.11, cidx.z);
      mtx.compose(pos, q, new THREE.Vector3(1, 1, 1));
      footMesh.setMatrixAt(i, mtx);
    });
    colMesh.instanceMatrix.needsUpdate = true;
    footMesh.instanceMatrix.needsUpdate = true;
    this.group.add(colMesh, footMesh);

    // Cross-braces: a thin diagonal strut between consecutive tall-ish columns
    // that are reasonably close together. Built into a single instanced mesh
    // (unit-length bar along +Y, scaled/oriented per brace).
    const braces: { mid: THREE.Vector3; q: THREE.Quaternion; len: number }[] =
      [];
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (let i = 1; i < cols.length; i++) {
      const c0 = cols[i - 1]!;
      const c1 = cols[i]!;
      if (c0.h < 3 || c1.h < 3) continue; // only brace meaningful height
      a.set(c0.x, c0.h * 0.5, c0.z);
      b.set(c1.x, c1.h * 0.92, c1.z);
      const len = a.distanceTo(b);
      if (len > 9 || len < 0.5) continue; // skip if columns too far apart
      const mid = new THREE.Vector3()
        .addVectors(a, b)
        .multiplyScalar(0.5);
      dir.subVectors(b, a).normalize();
      const bq = new THREE.Quaternion().setFromUnitVectors(yAxis, dir);
      braces.push({ mid, q: bq, len });
    }

    if (braces.length > 0) {
      const braceGeo = new THREE.BoxGeometry(0.16, 1, 0.16);
      const braceMesh = new THREE.InstancedMesh(
        braceGeo,
        steel,
        braces.length,
      );
      braceMesh.frustumCulled = false;
      this.geoms.push(braceGeo);
      braces.forEach((br, i) => {
        mtx.compose(br.mid, br.q, new THREE.Vector3(1, br.len, 1));
        braceMesh.setMatrixAt(i, mtx);
      });
      braceMesh.instanceMatrix.needsUpdate = true;
      this.group.add(braceMesh);
    }
  }

  dispose(): void {
    for (const g of this.geoms) g.dispose();
    for (const m of this.mats) m.dispose();
    this.geoms = [];
    this.mats = [];
    this.group.clear();
  }
}
