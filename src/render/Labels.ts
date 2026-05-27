import * as THREE from 'three';
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import type { Track3D } from '../physics/Track3D';
import type { CompiledTrack, PieceInstance } from '../builder/TrackBuilder';
import { renderLabel } from '../builder/characterizations';
import { tex } from '../ui/tex';

// One floating, camera-facing card per fixed primitive, placed above the
// midpoint of the piece's arc-length span. Most cards show the characterization's
// equation (the numbers the FRQ needs); the speed sensor and launch ramp get a
// plain-English name instead of a cryptic readout. Cards whose anchors land close
// together are staggered into vertical lanes so they never overlap.
export class PrimitiveLabels {
  readonly group = new THREE.Group();
  private objects: CSS2DObject[] = [];

  rebuild(
    track: Track3D,
    compiled: CompiledTrack,
    pieces: readonly PieceInstance[],
  ): void {
    this.dispose();

    // First pass: collect the anchor + content for every labelled piece.
    // A piece is labelled if it carries a characterization (the usual case) OR
    // it's a locked preset with no characterization (so the player can see at
    // a glance which segments are pre-placed). The "🔒 Preset" chip is shown
    // ONLY on locked pieces that have no characterization — pieces that already
    // display an equation label are visually identified by the blue locked-rail
    // tint, so adding a chip on top clutters the scene on levels with several
    // locked pieces.
    type Card = { pos: [number, number, number]; html: string; cls: string };
    const cards: Card[] = [];
    let prevS = 0;
    const presetChip =
      '<span class="rc-idcard__name rc-idcard__name--preset">🔒 Preset</span>';
    for (let i = 0; i < compiled.pieceArcEnds.length; i++) {
      const s1 = compiled.pieceArcEnds[i]!;
      const s0 = prevS;
      prevS = s1;
      const inst = pieces[i];
      if (!inst) continue;
      const hasChar = !!inst.characterization;
      const isLocked = !!inst.locked;
      if (!hasChar && !isLocked) continue;
      // Skip start / goal endcaps — they're zero-length markers with no
      // physics card to show. Spring-launcher and speed-gate are ALSO
      // zero-length markers but DO carry a characterization, so they keep
      // their card here.
      if (inst.kind === 'start' || inst.kind === 'goal') continue;
      // Skip locked-but-empty zero-length pieces (no characterization AND
      // no rail to tint) so we don't drop a floating chip with nothing
      // beneath it.
      if (!hasChar && s1 - s0 < 0.5) continue;
      // Pin the launch-ramp label to the START of the ramp piece (s0) so it
      // floats over the ramp entry, not over the launch-lip / catch-pad end.
      const sAnchor = inst.kind === 'launch-ramp' ? s0 : (s0 + s1) / 2;
      const p = track.positionAt(Math.min(sAnchor, track.length));
      const base = hasChar ? cardContent(inst) : { html: '', cls: 'rc-idcard rc-idcard--name' };
      // Show the preset chip only on locked pieces without a characterization;
      // pieces with an equation label are already identified by their rail tint.
      const html = isLocked && !hasChar ? presetChip : base.html;
      const cls = isLocked && !hasChar ? 'rc-idcard rc-idcard--preset' : base.cls;
      cards.push({ pos: [p[0], p[1], p[2]], html, cls });
    }

    // Second pass: lane-stagger anchors that land close in screen-ish space
    // (near in x AND y), so a cluster of fixed pieces reads as a stack of
    // separate cards rather than one unreadable pile.
    let lane = 0;
    let lastX = -1e9;
    let lastY = -1e9;
    for (const c of cards) {
      if (Math.abs(c.pos[0] - lastX) < 11 && Math.abs(c.pos[1] - lastY) < 5) lane += 1;
      else lane = 0;
      lastX = c.pos[0];
      lastY = c.pos[1];

      const el = document.createElement('div');
      el.className = c.cls;
      el.innerHTML = c.html;
      const obj = new CSS2DObject(el);
      obj.position.set(c.pos[0], c.pos[1] + 3.4 + lane * 3.0, c.pos[2]);
      this.group.add(obj);
      this.objects.push(obj);
    }
  }

  dispose(): void {
    for (const o of this.objects) {
      o.element.remove();
      this.group.remove(o);
    }
    this.objects = [];
  }
}

// The card HTML + class for a piece's characterization. The speed gate and launch
// ramp read as named instruments (the cryptic v=…±… / 0°→r=… readouts confused
// first-time players); the rest show their defining equation in KaTeX.
function cardContent(inst: PieceInstance): { html: string; cls: string } {
  const c = inst.characterization!;
  switch (c.kind) {
    case 'variable-force': {
      const L = c.L;
      const e =
        c.shape === 'linear'
          ? `F(s)=${c.F0}\\left(1-\\tfrac{s}{${L}}\\right)`
          : c.shape === 'sinusoidal'
            ? `F(s)=${c.F0}\\sin\\!\\left(\\tfrac{\\pi s}{${L}}\\right)`
            : `F(s)=${c.F0}\\left(1-\\left(\\tfrac{s}{${L}}\\right)^2\\right)`;
      return { html: tex(`${e}\\,\\text{N},\\;0\\le s\\le ${L}`), cls: 'rc-idcard' };
    }
    case 'spring-launcher':
      return { html: tex(`k=${c.k}\\,\\tfrac{N}{m},\\;x_{max}=${c.xMax}\\,m`), cls: 'rc-idcard' };
    case 'friction-zone':
      return { html: tex(`\\mu=${c.mu},\\;L=${c.L}\\,m`), cls: 'rc-idcard' };
    case 'banked-curve':
      return { html: tex(`\\rho=${c.rho}\\,m,\\;\\theta=${c.bankDeg}^\\circ`), cls: 'rc-idcard' };
    case 'precise-loop':
      return { html: tex(`\\text{loop }\\rho=${c.rho}\\,m`), cls: 'rc-idcard' };
    case 'launch-ramp':
      return { html: '<span class="rc-idcard__name">⤴ Launch ramp</span>', cls: 'rc-idcard rc-idcard--name' };
    case 'speed-gate':
      return { html: '<span class="rc-idcard__name">⌖ Speed sensor</span>', cls: 'rc-idcard rc-idcard--name' };
    default:
      return { html: renderLabel(c), cls: 'rc-idcard' };
  }
}
