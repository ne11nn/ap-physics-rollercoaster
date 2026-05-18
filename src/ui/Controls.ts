import type { CamMode } from '../render/Cameras';

export interface ControlsHooks {
  onPlayPause: () => void;
  onReset: () => void;
  onStep: () => void;
  onCamera: () => void;
  onFriction: (mu: number) => void;
  onGravity: (g: number) => void;
  onSelectLevel: (id: number) => void;
  onExportCsv: () => void;
  onExportJson: () => void;
  onToggleCalc: () => void;
  onToggleGraphMatch: () => void;
}

export interface ControlsOpts {
  friction: boolean;
  gravity: boolean;
  levels: { id: number; title: string }[];
  currentId: number;
}

const G_PRESETS: [string, number][] = [
  ['Earth 9.8', 9.8],
  ['Mars 3.71', 3.71],
  ['Moon 1.62', 1.62],
  ['Jupiter 24.79', 24.79],
];

export class Controls {
  readonly el: HTMLDivElement;
  // Gate panel (symbolic / predict) is mounted here by the app per level.
  readonly gateSlot: HTMLDivElement;
  private playBtn: HTMLButtonElement;
  private camBtn: HTMLButtonElement;
  private status: HTMLDivElement;

  constructor(hooks: ControlsHooks, opts: ControlsOpts) {
    this.el = document.createElement('div');
    this.el.className = 'controls';

    // Level selector (always present) so all 8 levels + sandbox are reachable.
    const lvlSel = document.createElement('select');
    lvlSel.className = 'levelsel';
    for (const l of opts.levels) {
      const o = document.createElement('option');
      o.value = String(l.id);
      o.textContent = `${l.id}. ${l.title}`;
      if (l.id === opts.currentId) o.selected = true;
      lvlSel.append(o);
    }
    lvlSel.addEventListener('change', () => hooks.onSelectLevel(+lvlSel.value));
    this.el.append(lvlSel);

    const row = document.createElement('div');
    row.className = 'controls-row';
    this.playBtn = btn('▶ Play', () => hooks.onPlayPause());
    this.camBtn = btn('Cam: chase', () => hooks.onCamera());
    row.append(
      this.playBtn,
      btn('⟲ Reset', () => hooks.onReset()),
      btn('⏭ Step', () => hooks.onStep()),
      this.camBtn,
      btn('⤓ CSV', () => hooks.onExportCsv()),
      btn('⤓ Track', () => hooks.onExportJson()),
      btn('∫ Calc viz', () => hooks.onToggleCalc()),
      btn('📈 Graph-match', () => hooks.onToggleGraphMatch()),
    );
    this.el.append(row);

    if (opts.friction) {
      const wrap = document.createElement('label');
      wrap.className = 'slider';
      wrap.innerHTML = `<span>Friction μ</span><output>0.00</output>`;
      const slide = document.createElement('input');
      slide.type = 'range';
      slide.min = '0';
      slide.max = '0.5';
      slide.step = '0.01';
      slide.value = '0';
      const out = wrap.querySelector('output')!;
      slide.addEventListener('input', () => {
        out.textContent = (+slide.value).toFixed(2);
        hooks.onFriction(+slide.value);
      });
      wrap.append(slide);
      this.el.append(wrap);
    }

    if (opts.gravity) {
      const sel = document.createElement('select');
      sel.className = 'gravity';
      for (const [label, g] of G_PRESETS) {
        const o = document.createElement('option');
        o.value = String(g);
        o.textContent = label;
        sel.append(o);
      }
      sel.addEventListener('change', () => hooks.onGravity(+sel.value));
      this.el.append(sel);
    }

    this.gateSlot = document.createElement('div');
    this.gateSlot.className = 'gate-slot';
    this.el.append(this.gateSlot);

    this.status = document.createElement('div');
    this.status.className = 'status';
    this.el.append(this.status);
  }

  mountGate(node: HTMLElement | null): void {
    this.gateSlot.replaceChildren();
    if (node) this.gateSlot.append(node);
  }
  setPlaying(p: boolean): void {
    this.playBtn.textContent = p ? '⏸ Pause' : '▶ Play';
  }
  setCamera(m: CamMode): void {
    this.camBtn.textContent = `Cam: ${m}`;
  }
  setStatus(html: string, kind: 'ok' | 'fail' | 'info' = 'info'): void {
    this.status.className = `status ${kind}`;
    this.status.innerHTML = html;
  }
}

function btn(label: string, on: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.addEventListener('click', on);
  return b;
}
