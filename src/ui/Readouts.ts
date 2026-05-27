// Numeric readouts: speed and the rider g-force. Brian cut height, |N|, and
// dv/dt from the live HUD on 2026-05-26 — the bar was overloaded mid-ride.
// Energy bar lives in a separate component (EnergyBar) and is unaffected.
export interface ReadoutData {
  v: number;
  gForce: number;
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
      <div><b>g-force</b><span>${d.gForce.toFixed(2)} g</span></div>`;
  }
}
