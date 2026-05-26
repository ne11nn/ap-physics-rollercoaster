import type { PieceKind } from '../builder/pieces';
import { PIECES } from '../builder/pieces';
import { CAM_MODES, CAM_LABELS, type CamMode } from '../render/Cameras';
import './v2.css';

// Bottom zone. Left cluster: piece buttons + Undo. Center: the selected
// piece's name and per-param −/+ steppers (the precise, always-works editor —
// equal in status to scene dragging, never hidden behind a panel). Right
// cluster: Recenter, a labelled camera switch (Orbit / Follow),
// and the primary Test Ride.

const SVG = 'http://www.w3.org/2000/svg';
function svg(d: string, fill = 'none'): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', fill);
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '1.6');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', 'rc-icon');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = d;
  return el;
}
const PIECE_ICON: Record<string, string> = {
  straight: '<line x1="3" y1="12" x2="21" y2="12"/>',
  slope: '<line x1="4" y1="18" x2="20" y2="6"/>',
  hill: '<path d="M3 18 Q12 3 21 18"/>',
  dip: '<path d="M3 6 Q12 21 21 6"/>',
  curve: '<path d="M5 20 L5 12 Q5 5 12 5 L19 5"/><polyline points="16 2 19 5 16 8"/>',
  loop: '<circle cx="12" cy="12" r="7"/>',
  banked: '<line x1="4" y1="19" x2="20" y2="7"/><line x1="9" y1="20" x2="16" y2="14"/>',
  brake:
    '<rect x="4" y="6" width="16" height="12" rx="1.5"/><line x1="9" y1="6" x2="9" y2="18"/><line x1="14" y1="6" x2="14" y2="18"/>',
  booster: '<polyline points="3 7 9 12 3 17"/><polyline points="11 7 17 12 11 17"/>',
  'var-booster': '<polyline points="3 8 8 12 3 16"/><polyline points="10 8 15 12 10 16"/><path d="M18 7v10"/>',
  'var-brake': '<rect x="4" y="7" width="14" height="10" rx="1.5"/><path d="M8 7v10M12 7v10"/><polyline points="22 9 19 12 22 15"/>',
  'friction-zone': '<line x1="3" y1="16" x2="21" y2="16"/><path d="M5 16l2-3M9 16l2-3M13 16l2-3M17 16l2-3"/>',
  'precise-loop': '<circle cx="12" cy="11" r="6"/><path d="M12 17v4"/>',
  'speed-gate': '<path d="M5 20V11a7 7 0 0 1 14 0v9"/><line x1="3" y1="20" x2="21" y2="20"/>',
  'spring-launcher': '<path d="M3 12h2l2-4 2 8 2-8 2 8 2-4h2"/><path d="M21 8v8"/>',
  'launch-ramp': '<path d="M3 19L19 7"/><polyline points="13 7 19 7 19 13"/>',
  start: '<circle cx="12" cy="12" r="6"/>',
  goal: '<polyline points="5 12 10 17 19 7"/>',
};
const PLAY = '<polygon points="7 4 20 12 7 20 7 4"/>';
const STOP = '<rect x="6" y="6" width="12" height="12" rx="2"/>';
const UNDO = '<path d="M9 14 4 9l5-5"/><path d="M4 9h9a7 7 0 0 1 0 14h-3"/>';
const CENTER = '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3"/>';

export interface DockHooks {
  onPick: (k: PieceKind) => void;
  onUndo: () => void;
  onTestRide: () => void;
  onCamMode: (m: CamMode) => void;
  onRecenter: () => void;
}

export class Dock {
  readonly el: HTMLElement;
  private pieceRow: HTMLElement;
  private rideBtn: HTMLButtonElement;
  private rideLabel: HTMLSpanElement;
  private rideIcon: HTMLSpanElement;
  private camSeg: HTMLElement;
  private camBtns = new Map<CamMode, HTMLButtonElement>();
  private hooks: DockHooks;

  constructor(hooks: DockHooks) {
    this.hooks = hooks;
    this.el = document.createElement('div');
    this.el.className = 'rc-root rc-dock';
    this.el.setAttribute('aria-label', 'Build dock');

    const shell = document.createElement('div');
    shell.className = 'rc-dock__shell';

    this.pieceRow = document.createElement('div');
    this.pieceRow.className = 'rc-dock__pieces';
    this.pieceRow.setAttribute('role', 'list');

    const undo = this.iconBtn('Undo last piece', UNDO, () => hooks.onUndo());

    const recenter = this.iconBtn('Recenter the view on the whole track', CENTER, () =>
      hooks.onRecenter(),
    );

    // Labelled camera switch — Orbit for building, Follow for riding (and the
    // launch arc); kept as a visible segment, not hidden behind a cycle.
    this.camSeg = document.createElement('div');
    this.camSeg.className = 'rc-dock__seg';
    this.camSeg.setAttribute('role', 'group');
    this.camSeg.setAttribute('aria-label', 'Camera');
    for (const m of CAM_MODES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rc-dock__segbtn';
      b.textContent = CAM_LABELS[m];
      b.setAttribute('aria-label', `${CAM_LABELS[m]} camera`);
      b.addEventListener('click', () => hooks.onCamMode(m));
      this.camBtns.set(m, b);
      this.camSeg.append(b);
    }
    this.setCamMode('orbit');

    this.rideBtn = document.createElement('button');
    this.rideBtn.type = 'button';
    this.rideBtn.className = 'rc-btn rc-btn--primary rc-dock__ride';
    this.rideBtn.setAttribute('aria-label', 'Test ride the track');
    this.rideIcon = document.createElement('span');
    this.rideIcon.style.display = 'flex';
    this.rideIcon.append(svg(PLAY));
    this.rideLabel = document.createElement('span');
    this.rideLabel.textContent = 'Test Ride';
    this.rideBtn.append(this.rideIcon, this.rideLabel);
    this.rideBtn.addEventListener('click', () => hooks.onTestRide());

    const left = document.createElement('div');
    left.className = 'rc-dock__group';
    left.append(this.pieceRow, undo);
    const right = document.createElement('div');
    right.className = 'rc-dock__group';
    right.append(recenter, this.camSeg, this.rideBtn);

    shell.append(left, right);
    this.el.append(shell);
  }

  private iconBtn(
    label: string,
    d: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rc-btn rc-btn--ghost rc-dock__icbtn';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.append(svg(d));
    b.addEventListener('click', onClick);
    return b;
  }

  setKinds(kinds: PieceKind[]): void {
    this.pieceRow.replaceChildren();
    for (const kind of kinds) {
      const def = PIECES[kind];
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'rc-dock__piece';
      b.setAttribute('role', 'listitem');
      b.setAttribute('aria-label', `Add ${def.label} piece`);
      b.title = `Add ${def.label}`;
      const g = document.createElement('span');
      g.className = 'rc-dock__glyph';
      g.append(svg(PIECE_ICON[kind] ?? PIECE_ICON['straight']!));
      const t = document.createElement('span');
      t.textContent = def.label;
      b.append(g, t);
      b.addEventListener('click', () => this.hooks.onPick(kind));
      this.pieceRow.append(b);
    }
  }

  setCamMode(m: CamMode): void {
    for (const [mode, btn] of this.camBtns) {
      btn.setAttribute('aria-pressed', String(mode === m));
    }
  }

  setRiding(r: boolean): void {
    this.rideBtn.setAttribute('aria-pressed', String(r));
    this.rideLabel.textContent = r ? 'Stop' : 'Test Ride';
    this.rideIcon.replaceChildren(
      svg(r ? STOP : PLAY, r ? 'currentColor' : 'none'),
    );
  }
}
