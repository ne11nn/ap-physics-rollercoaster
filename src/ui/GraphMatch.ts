import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';

// Graph-matching mini-mode (spec "Calculus Visibility — Non-Negotiable":
// "v–t graph with tangent line = acceleration"). The student edits a v(t)
// curve via control-point sliders; x(t) = ∫v dt and a(t) = dv/dt recompute in
// real time so the integral/derivative relationships are felt, not stated.
//
// Self-contained: its own panel, no sim coupling. Mirrors EnergyGraph's uPlot
// usage (default import + min.css, `opts: uPlot.Options`, `setData`).
const CONTROL_TS = [0, 1, 2, 3, 4, 5] as const; // control-point times (s)
const SAMPLES = 121; // dense grid: 0..5 s at 24 samples/s for smooth curves

export class GraphMatch {
  readonly el: HTMLDivElement;
  private vPlot: uPlot;
  private xPlot: uPlot;
  private aPlot: uPlot;
  private sliders: HTMLInputElement[] = [];
  private valEls: HTMLSpanElement[] = [];
  // Control-point v values (m/s) at CONTROL_TS; defaults make a non-trivial
  // curve so all three graphs show something on first paint.
  private vCtrl: number[] = [0, 4, 6, 5, 8, 3];
  private tGrid: number[] = [];

  constructor() {
    for (let i = 0; i < SAMPLES; i++) this.tGrid.push((i / (SAMPLES - 1)) * 5);

    this.el = document.createElement('div');
    this.el.className = 'graphmatch';

    const sliderRows = CONTROL_TS.map(
      (t, i) => `
      <div class="graphmatch-ctrl">
        <label>v(${t}s)</label>
        <input type="range" min="-10" max="10" step="0.5"
               value="${this.vCtrl[i] ?? 0}" data-i="${i}" />
        <span class="graphmatch-val">${(this.vCtrl[i] ?? 0).toFixed(1)}</span>
      </div>`,
    ).join('');

    this.el.innerHTML = `
      <div class="graphmatch-title">GRAPH MATCHING — v, x, a</div>
      <div class="graphmatch-caption">
        Drag the sliders to shape v(t). x is the area under v (∫v dt);
        a is the slope of v (dv/dt).
      </div>
      <div class="graphmatch-plot vplot"></div>
      <div class="graphmatch-plot xplot"></div>
      <div class="graphmatch-plot aplot"></div>
      <div class="graphmatch-controls">${sliderRows}</div>`;

    const mkOpts = (
      title: string,
      label: string,
      color: string,
    ): uPlot.Options => ({
      width: 360,
      height: 130,
      title,
      cursor: { show: false },
      legend: { show: false },
      scales: { x: { time: false } },
      axes: [
        { stroke: '#8a93a6', grid: { stroke: '#1d2640' } },
        { stroke: '#8a93a6', grid: { stroke: '#1d2640' } },
      ],
      series: [{}, { label, stroke: color, width: 2 }],
    });

    const vHost = this.el.querySelector('.vplot') as HTMLDivElement;
    const xHost = this.el.querySelector('.xplot') as HTMLDivElement;
    const aHost = this.el.querySelector('.aplot') as HTMLDivElement;

    this.vPlot = new uPlot(
      {
        ...mkOpts('v(t)  (edit me)', 'v (m/s)', '#ff5a3c'),
        series: [
          {},
          { label: 'v (m/s)', stroke: '#ff5a3c', width: 2 },
        ],
      },
      [[], []],
      vHost,
    );
    this.xPlot = new uPlot(
      {
        ...mkOpts('x(t) = ∫v dt', 'x (m)', '#4f8cff'),
        series: [
          {},
          {
            label: 'x (m)',
            stroke: '#4f8cff',
            width: 2,
            fill: 'rgba(79, 140, 255, 0.18)',
          },
        ],
      },
      [[], []],
      xHost,
    );
    this.aPlot = new uPlot(
      mkOpts('a(t) = dv/dt', 'a (m/s²)', '#ffa83c'),
      [[], []],
      aHost,
    );

    const inputs = Array.from(
      this.el.querySelectorAll<HTMLInputElement>('input[type=range]'),
    );
    const vals = Array.from(
      this.el.querySelectorAll<HTMLSpanElement>('.graphmatch-val'),
    );
    this.sliders = inputs;
    this.valEls = vals;
    for (const inp of inputs) {
      inp.addEventListener('input', () => this.onInput(inp));
    }

    this.recompute();
  }

  private onInput(inp: HTMLInputElement): void {
    const i = Number(inp.dataset['i']);
    const val = Number(inp.value);
    if (Number.isFinite(i) && i >= 0 && i < this.vCtrl.length) {
      this.vCtrl[i] = val;
      const lbl = this.valEls[i];
      if (lbl) lbl.textContent = val.toFixed(1);
      this.recompute();
    }
  }

  // Linear interpolation of the control points onto the dense time grid.
  private vAt(t: number): number {
    const seg = Math.min(Math.floor(t), CONTROL_TS.length - 2);
    const t0 = CONTROL_TS[seg] ?? 0;
    const t1 = CONTROL_TS[seg + 1] ?? t0 + 1;
    const v0 = this.vCtrl[seg] ?? 0;
    const v1 = this.vCtrl[seg + 1] ?? v0;
    const span = t1 - t0 || 1;
    const f = (t - t0) / span;
    return v0 + (v1 - v0) * f;
  }

  private recompute(): void {
    const t = this.tGrid;
    const n = t.length;
    const v: number[] = new Array(n);
    const x: number[] = new Array(n);
    const a: number[] = new Array(n);

    for (let i = 0; i < n; i++) v[i] = this.vAt(t[i] ?? 0);

    // x(t): cumulative trapezoid integral of v.
    x[0] = 0;
    for (let i = 1; i < n; i++) {
      const dt = (t[i] ?? 0) - (t[i - 1] ?? 0);
      x[i] = (x[i - 1] ?? 0) + 0.5 * ((v[i] ?? 0) + (v[i - 1] ?? 0)) * dt;
    }

    // a(t): finite-difference derivative of v (central interior, one-sided ends).
    for (let i = 0; i < n; i++) {
      if (i === 0) {
        const dt = (t[1] ?? 1) - (t[0] ?? 0) || 1;
        a[i] = ((v[1] ?? 0) - (v[0] ?? 0)) / dt;
      } else if (i === n - 1) {
        const dt = (t[n - 1] ?? 0) - (t[n - 2] ?? 0) || 1;
        a[i] = ((v[n - 1] ?? 0) - (v[n - 2] ?? 0)) / dt;
      } else {
        const dt = (t[i + 1] ?? 0) - (t[i - 1] ?? 0) || 1;
        a[i] = ((v[i + 1] ?? 0) - (v[i - 1] ?? 0)) / dt;
      }
    }

    this.vPlot.setData([t, v]);
    this.xPlot.setData([t, x]);
    this.aPlot.setData([t, a]);
  }
}
