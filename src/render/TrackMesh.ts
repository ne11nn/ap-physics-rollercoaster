import * as THREE from 'three';
import type { Track3D } from '../physics/Track3D';
import type { CompiledTrack, PieceInstance } from '../builder/TrackBuilder';

// A readable coaster track: a steel structural spine running down the centre,
// two bright safety-orange running rails offset left/right along the track's
// own banking frame (so they stay correct through banks and loops), and evenly
// spaced cross-ties. The ties are a single InstancedMesh so a long track stays
// one cheap draw call. Rebuilt on every edit, so dispose() must free all GPU
// resources.
//
// In addition to the visible mesh, TrackMesh exposes two sibling groups:
//   - pickGroup: one invisible fat tube per piece carrying userData.pieceIndex,
//     so a canvas raycast can resolve "the point I clicked" to a piece index.
//   - outlineGroup: one per-piece tube rendered with BackSide bright orange,
//     hidden by default. setSelectedPiece(i) reveals the i-th tube so the
//     selected piece picks up a crisp orange rim.
class CurveAlong extends THREE.Curve<THREE.Vector3> {
  constructor(
    private track: Track3D,
    private offset: number, // metres along the banking right-vector
    private lift: number, // metres along the banking up-vector
    private s0: number = 0,
    private s1: number | null = null,
  ) {
    super();
  }
  override getPoint(t: number, target = new THREE.Vector3()): THREE.Vector3 {
    const a = this.s0;
    const b = this.s1 ?? this.track.length;
    const s = a + t * (b - a);
    const f = this.track.frameAt(s);
    target.set(f.r[0], f.r[1], f.r[2]);
    if (this.offset === 0 && this.lift === 0) return target;
    const T = new THREE.Vector3(f.T[0], f.T[1], f.T[2]).normalize();
    const up = new THREE.Vector3(0, 1, 0);
    if (Math.abs(T.y) > 0.999) up.set(0, 0, 1);
    const R = new THREE.Vector3().crossVectors(T, up).normalize();
    const U = new THREE.Vector3().crossVectors(R, T).normalize();
    target.addScaledVector(R, this.offset).addScaledVector(U, this.lift);
    return target;
  }
}

export class TrackMesh {
  readonly group = new THREE.Group();
  readonly pickGroup = new THREE.Group();
  readonly outlineGroup = new THREE.Group();
  private geoms: THREE.BufferGeometry[] = [];
  private mats: THREE.Material[] = [];
  private outlineMeshes: THREE.Mesh[] = [];
  private selectedIdx = -1;

  constructor(
    track: Track3D,
    compiled: CompiledTrack | null = null,
    pieces: readonly PieceInstance[] = [],
  ) {
    const segments = Math.max(220, Math.round(track.length * 4));
    const railGap = 0.62; // half-distance between the two running rails

    // Structural spine — a steel/blue box-tube down the centre.
    const spineMat = new THREE.MeshStandardMaterial({
      color: 0x4a5e87,
      roughness: 0.7,
      metalness: 0.35,
    });
    const spineGeo = new THREE.TubeGeometry(
      new CurveAlong(track, 0, -0.18),
      segments,
      0.22,
      8,
      false,
    );
    this.addMesh(spineGeo, spineMat);

    // Two bright running rails (safety-orange) offset along the banking frame
    // so they ride correctly through banks, hills and vertical loops.
    const railMat = new THREE.MeshStandardMaterial({
      color: 0xf9851f,
      roughness: 0.35,
      metalness: 0.55,
      emissive: 0x140700,
    });
    for (const off of [-railGap, railGap]) {
      const g = new THREE.TubeGeometry(
        new CurveAlong(track, off, 0.16),
        segments,
        0.075,
        7,
        false,
      );
      this.addMesh(g, railMat);
    }

    // Cross-ties / sleepers: one InstancedMesh, a short steel bar spanning the
    // two rails, sampled at a fixed spacing along arc length and oriented to
    // the local banking frame so they roll with the track.
    const spacing = 2.4; // metres between ties
    const count = Math.max(2, Math.floor(track.length / spacing));
    const tieGeo = new THREE.BoxGeometry(railGap * 2 + 0.28, 0.12, 0.34);
    const tieMat = new THREE.MeshStandardMaterial({
      color: 0x707d92,
      roughness: 0.75,
      metalness: 0.25,
    });
    this.geoms.push(tieGeo);
    this.mats.push(tieMat);
    const ties = new THREE.InstancedMesh(tieGeo, tieMat, count);
    ties.frustumCulled = false;

    const mtx = new THREE.Matrix4();
    const basis = new THREE.Matrix4();
    const p = new THREE.Vector3();
    const T = new THREE.Vector3();
    const up = new THREE.Vector3();
    const R = new THREE.Vector3();
    const U = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    const q = new THREE.Quaternion();
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.5) * track.length) / count;
      const f = track.frameAt(s);
      p.set(f.r[0], f.r[1], f.r[2]);
      T.set(f.T[0], f.T[1], f.T[2]).normalize();
      up.set(0, 1, 0);
      if (Math.abs(T.y) > 0.999) up.set(0, 0, 1);
      R.crossVectors(T, up).normalize();
      U.crossVectors(R, T).normalize();
      // Box local axes: X across rails -> R, Y -> U (down a touch), Z -> T.
      basis.makeBasis(R, U, T);
      q.setFromRotationMatrix(basis);
      p.addScaledVector(U, -0.02);
      mtx.compose(p, q, one);
      ties.setMatrixAt(i, mtx);
    }
    ties.instanceMatrix.needsUpdate = true;
    this.group.add(ties);

    // Per-piece pickable + outline geometry. Built only when compiled metadata
    // is available — keeps unit tests / headless builds working without it.
    if (compiled) this.buildPerPiece(track, compiled, pieces);
  }

  private buildPerPiece(
    track: Track3D,
    compiled: CompiledTrack,
    pieces: readonly PieceInstance[],
  ): void {
    const pickMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mats.push(pickMat);

    // Outline reads against orange rails by being a BRIGHTER, near-white
    // hot-orange so the rim halo pops as a highlight rather than blending in.
    // FrontSide + renderOrder above the rails so the halo is the topmost
    // ribbon — BackSide gets occluded by the rails' own front face at most
    // viewing angles, leaving the selection invisible.
    const outlineMat = new THREE.MeshBasicMaterial({
      color: 0xffd6a8,
      transparent: true,
      opacity: 0.55,
      depthTest: true,
      depthWrite: false,
      toneMapped: false,
    });
    this.mats.push(outlineMat);

    // Preset-piece rail tint: pieces flagged `locked: true` (level-shipped fixed
    // pieces the player cannot edit) get a blue rail overlay so it's visually
    // obvious which segments are pre-placed vs. the player's own work. The blue
    // tubes sit at the rail position with a slightly larger radius than the
    // default 0.075 orange rails, so they MASK the orange beneath, leaving only
    // the rails (not ties or supports) tinted — the highlight reads as
    // "this segment is locked," not "this piece is a different type."
    const presetRailMat = new THREE.MeshStandardMaterial({
      color: 0x3a78c8,
      roughness: 0.35,
      metalness: 0.55,
      emissive: 0x0a1f3a,
    });
    this.mats.push(presetRailMat);

    let prevS = 0;
    for (let i = 0; i < compiled.pieceArcEnds.length; i++) {
      const s1 = compiled.pieceArcEnds[i]!;
      const s0 = prevS;
      prevS = s1;
      if (s1 - s0 < 0.5) continue; // skip start/goal zero-length markers

      const subSeg = Math.max(12, Math.round((s1 - s0) * 4));

      // Fat invisible pick tube — wide enough to forgive off-rail clicks
      // even when the spline sags between projected piece-end points. The
      // visible track is ~1.5m wide rail-to-rail; 1.8m radius gives the
      // cursor room either side without overlapping adjacent pieces (which
      // are at least 4m long per the piece param mins).
      const pickGeo = new THREE.TubeGeometry(
        new CurveAlong(track, 0, 0, s0, s1),
        subSeg,
        1.8,
        8,
        false,
      );
      this.geoms.push(pickGeo);
      const pickMesh = new THREE.Mesh(pickGeo, pickMat);
      pickMesh.userData['pieceIndex'] = i;
      pickMesh.frustumCulled = false;
      this.pickGroup.add(pickMesh);

      // Outline ribbons: two slightly-inflated rail tubes drawn ON TOP of the
      // rails with a near-white-orange overlay material so the selected
      // piece's rails read as a bright glowing ribbon (matches the mockup's
      // "crisp orange rim").
      for (const off of [-0.62, 0.62]) {
        const oGeo = new THREE.TubeGeometry(
          new CurveAlong(track, off, 0.16, s0, s1),
          subSeg,
          0.14, // sits just outside the 0.075 rail tube
          7,
          false,
        );
        this.geoms.push(oGeo);
        const oMesh = new THREE.Mesh(oGeo, outlineMat);
        oMesh.visible = false;
        oMesh.renderOrder = 50; // above rails, below gizmo (renderOrder 999)
        oMesh.userData['pieceIndex'] = i;
        oMesh.frustumCulled = false;
        this.outlineGroup.add(oMesh);
        this.outlineMeshes.push(oMesh);
      }

      // Locked / preset overlay: two blue rail tubes drawn at the rail
      // position with a slightly larger radius (0.082 vs the default 0.075)
      // so they fully mask the orange rails underneath. Only the rails are
      // tinted; ties, spine, and supports keep their default look so the
      // blue reads as a "preset segment" highlight, not a different piece
      // type.
      const inst = pieces[i];
      if (inst?.locked) {
        for (const off of [-0.62, 0.62]) {
          const pGeo = new THREE.TubeGeometry(
            new CurveAlong(track, off, 0.16, s0, s1),
            subSeg,
            0.082,
            7,
            false,
          );
          this.geoms.push(pGeo);
          const pMesh = new THREE.Mesh(pGeo, presetRailMat);
          pMesh.frustumCulled = false;
          this.group.add(pMesh);
        }
      }
    }
  }

  // Toggle the orange rim outline so it covers only the selected piece.
  setSelectedPiece(idx: number): void {
    if (idx === this.selectedIdx) return;
    this.selectedIdx = idx;
    for (const m of this.outlineMeshes) {
      m.visible = m.userData['pieceIndex'] === idx;
    }
  }

  // Register a mesh and track its geometry/material for disposal.
  private addMesh(geo: THREE.BufferGeometry, mat: THREE.Material): void {
    this.geoms.push(geo);
    if (!this.mats.includes(mat)) this.mats.push(mat);
    this.group.add(new THREE.Mesh(geo, mat));
  }

  dispose(): void {
    for (const g of this.geoms) g.dispose();
    for (const m of this.mats) m.dispose();
    this.geoms = [];
    this.mats = [];
    this.outlineMeshes = [];
    this.group.clear();
    this.pickGroup.clear();
    this.outlineGroup.clear();
  }
}
