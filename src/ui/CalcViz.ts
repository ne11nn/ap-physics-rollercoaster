import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';

// Calculus-visibility panel (spec "Calculus Visibility — Non-Negotiable"):
// makes ∫F·ds, the f·v = dE_thermal/dt identity, and dv/dt = d²s/dt²
// literally visible alongside the sim. Mirrors EnergyGraph's uPlot usage:
// `import uPlot from 'uplot'`, `import 'uplot/dist/uPlot.min.css'`, an
// `opts: uPlot.Options` object, and `plot.setData(...)` per frame.
//
// The work integral is shown by plotting F(s) with a filled series — uPlot
// shades the area between the series and its baseline, which is exactly the
// swept area ∫F·ds. The running integral is accumulated by trapezoid rule
// across the samples the caller streams in.
export interface CalcVizData {
  s: number; // arc-length position (m)
  v: number; // ds/dt (m/s)
  accel: number; // dv/dt = d²s/dt² along the track (m/s²)
  tangentialForce: number; // net tangential force F(s) (N)
  frictionPower: number; // |f|·|v| (W)
  dEthermal_dt: number; // d(eThermal)/dt supplied by caller (W)
}

export class CalcViz {
  readonly el: HTMLDivElement;
  private plot: uPlot;
  private s: number[] = [];
  private f: number[] = [];
  private work = 0; // running ∫F·ds (J) by trapezoid rule
  private lastS: number | null = null;
  private lastF = 0;

  private workEl: HTMLSpanElement;
  private fvEl: HTMLSpanElement;
  private dEdtEl: HTMLSpanElement;
  private diffEl: HTMLSpanElement;
  private identityEl: HTMLSpanElement;
  private accelEl: HTMLSpanElement;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'calcviz';
    this.el.innerHTML = `
      <div class="calcviz-title">CALCULUS VISIBILITY</div>
      <div class="calcviz-plot"></div>
      <div class="calcviz-row">
        <b>∫F·ds</b><span class="calcviz-work">0.0 J</span>
        <span class="calcviz-note">work integral = shaded area</span>
      </div>
      <div class="calcviz-title">IDENTITY: f·v = dE_thermal/dt</div>
      <div class="calcviz-row">
        <b>f·v</b><span class="calcviz-fv">0.00 W</span>
      </div>
      <div class="calcviz-row">
        <b>dE_th/dt</b><span class="calcviz-dedt">0.00 W</span>
      </div>
      <div class="calcviz-row">
        <b>Δ</b><span class="calcviz-diff">0.00 W</span>
        <span class="calcviz-identity">—</span>
      </div>
      <div class="calcviz-title">ACCELERATION ALONG TRACK</div>
      <div class="calcviz-row">
        <b>dv/dt = d²s/dt²</b><span class="calcviz-accel">0.00 m/s²</span>
      </div>`;

    const host = this.el.querySelector('.calcviz-plot') as HTMLDivElement;
    const opts: uPlot.Options = {
      width: 360,
      height: 170,
      title: 'F vs s  (∫F·ds = shaded area)',
      cursor: { show: false },
      legend: { show: false },
      scales: { x: { time: false } },
      axes: [
        { stroke: '#8a93a6', grid: { stroke: '#1d2640' } },
        { stroke: '#8a93a6', grid: { stroke: '#1d2640' } },
      ],
      series: [
        {},
        {
          label: 'F (N)',
          stroke: '#5ee0a0',
          width: 2,
          // Filled series → uPlot shades the area down to the baseline,
          // which is the running work integral ∫F·ds made visible.
          fill: 'rgba(94, 224, 160, 0.22)',
        },
      ],
    };
    this.plot = new uPlot(opts, [[], []], host);

    this.workEl = this.el.querySelector('.calcviz-work') as HTMLSpanElement;
    this.fvEl = this.el.querySelector('.calcviz-fv') as HTMLSpanElement;
    this.dEdtEl = this.el.querySelector('.calcviz-dedt') as HTMLSpanElement;
    this.diffEl = this.el.querySelector('.calcviz-diff') as HTMLSpanElement;
    this.identityEl = this.el.querySelector(
      '.calcviz-identity',
    ) as HTMLSpanElement;
    this.accelEl = this.el.querySelector('.calcviz-accel') as HTMLSpanElement;
  }

  reset(): void {
    this.s = [];
    this.f = [];
    this.work = 0;
    this.lastS = null;
    this.lastF = 0;
    this.plot.setData([[], []]);
    this.workEl.textContent = '0.0 J';
    this.fvEl.textContent = '0.00 W';
    this.dEdtEl.textContent = '0.00 W';
    this.diffEl.textContent = '0.00 W';
    this.identityEl.textContent = '—';
    this.identityEl.className = 'calcviz-identity';
    this.accelEl.textContent = '0.00 m/s²';
  }

  update(d: CalcVizData): void {
    // Accumulate ∫F·ds by the trapezoid rule between the previous and current
    // sample. ds may be negative (car running backwards) — the signed work
    // is correct either way.
    if (this.lastS !== null) {
      const ds = d.s - this.lastS;
      this.work += 0.5 * (this.lastF + d.tangentialForce) * ds;
    }
    this.lastS = d.s;
    this.lastF = d.tangentialForce;

    this.s.push(d.s);
    this.f.push(d.tangentialForce);
    // Keep the curve bounded so it stays a F-vs-s window, not an ever-growing
    // buffer. 600 samples ≈ 10 s at 60 fps.
    if (this.s.length > 600) {
      this.s.shift();
      this.f.shift();
    }
    this.plot.setData([this.s, this.f]);
    this.workEl.textContent = `${this.work.toFixed(1)} J`;

    const fv = d.frictionPower;
    const dedt = d.dEthermal_dt;
    const diff = fv - dedt;
    this.fvEl.textContent = `${fv.toFixed(2)} W`;
    this.dEdtEl.textContent = `${dedt.toFixed(2)} W`;
    this.diffEl.textContent = `${diff.toFixed(2)} W`;

    // Identity holds when |f·v − dE_th/dt| is within 1% of the larger
    // magnitude (with a tiny absolute floor so 0 ≈ 0 reads as identical).
    const scale = Math.max(Math.abs(fv), Math.abs(dedt), 1e-6);
    if (Math.abs(diff) <= 0.01 * scale || Math.abs(diff) < 1e-4) {
      this.identityEl.textContent = '✓ identical';
      this.identityEl.className = 'calcviz-identity ok';
    } else {
      this.identityEl.textContent = '✗ mismatch';
      this.identityEl.className = 'calcviz-identity bad';
    }

    // dv/dt and d²s/dt² are the same scalar — the rate of change of speed
    // along the 1-D track coordinate. Labelled as one quantity on purpose.
    this.accelEl.textContent = `${d.accel.toFixed(2)} m/s²`;
  }
}
