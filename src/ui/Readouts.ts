// Numeric readouts: speed, height, |N| (and the rider g-force), and dv/dt —
// the live first derivative that makes this Physics C, not Physics 1.
export interface ReadoutData {
  v: number;
  h: number;
  normalForce: number;
  gForce: number;
  dvdt: number;
}

export class Readouts {
  readonly el: HTMLDivElement;
  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'readouts';
  }
  update(d: ReadoutData): void {
    this.el.innerHTML = `
      <div><b>v</b><span>${d.v.toFixed(2)} m/s</span></div>
      <div><b>h</b><span>${d.h.toFixed(2)} m</span></div>
      <div><b>|N|</b><span>${d.normalForce.toFixed(1)} N</span></div>
      <div><b>g-force</b><span>${d.gForce.toFixed(2)} g</span></div>
      <div><b>dv/dt</b><span>${d.dvdt.toFixed(2)} m/s²</span></div>`;
  }
}
