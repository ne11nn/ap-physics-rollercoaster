import uPlot from 'uplot';
import 'uplot/dist/uPlot.min.css';

// Live energies vs time, 5-second rolling window. uPlot streams at 60 fps where
// Chart.js would drop frames (spec rationale).
export class EnergyGraph {
  readonly el: HTMLDivElement;
  private plot: uPlot;
  private t: number[] = [];
  private ke: number[] = [];
  private pe: number[] = [];
  private mech: number[] = [];
  private th: number[] = [];
  private readonly windowS = 5;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'energygraph';
    const opts: uPlot.Options = {
      width: 360,
      height: 170,
      title: 'Energy vs time (5 s)',
      cursor: { show: false },
      legend: { show: true },
      scales: { x: { time: false } },
      axes: [
        { stroke: '#8a93a6', grid: { stroke: '#1d2640' } },
        { stroke: '#8a93a6', grid: { stroke: '#1d2640' } },
      ],
      series: [
        {},
        { label: 'KE', stroke: '#ff5a3c', width: 2 },
        { label: 'PE', stroke: '#4f8cff', width: 2 },
        { label: 'E_mech', stroke: '#5ee0a0', width: 2, dash: [4, 3] },
        { label: 'E_therm', stroke: '#ffa83c', width: 2 },
      ],
    };
    this.plot = new uPlot(opts, [[], [], [], [], []], this.el);
  }

  reset(): void {
    this.t = [];
    this.ke = [];
    this.pe = [];
    this.mech = [];
    this.th = [];
  }

  push(time: number, ke: number, pe: number, thermal: number): void {
    this.t.push(time);
    this.ke.push(ke);
    this.pe.push(pe);
    this.mech.push(ke + pe);
    this.th.push(thermal);
    const tMin = time - this.windowS;
    while (this.t.length > 2 && this.t[0]! < tMin) {
      this.t.shift();
      this.ke.shift();
      this.pe.shift();
      this.mech.shift();
      this.th.shift();
    }
    this.plot.setData([this.t, this.ke, this.pe, this.mech, this.th]);
  }
}
