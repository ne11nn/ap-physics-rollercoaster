import type { EnergyBudget } from '../physics/energy';

// The single most important UI element (spec). A fixed-height stacked bar:
// the TOTAL fill height is pinned to the initial total energy, so if mechanical
// energy is conserved the bar stays exactly full and segments just trade size.
// Friction makes the orange thermal slice grow while KE+PE shrink — energy
// conservation is then viscerally obvious, not a number to read.
export class EnergyBar {
  readonly el: HTMLDivElement;
  private pe: HTMLDivElement;
  private ke: HTMLDivElement;
  private th: HTMLDivElement;
  private cap: HTMLDivElement;
  private e0 = 1;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'energybar';
    this.el.innerHTML = `
      <div class="energybar-title">ENERGY BUDGET</div>
      <div class="energybar-track">
        <div class="seg th"></div>
        <div class="seg ke"></div>
        <div class="seg pe"></div>
      </div>
      <div class="energybar-cap">—</div>
      <div class="energybar-legend">
        <span><i style="background:#4f8cff"></i>PE</span>
        <span><i style="background:#ff5a3c"></i>KE</span>
        <span><i style="background:#ffa83c"></i>Thermal</span>
      </div>`;
    this.pe = this.el.querySelector('.seg.pe')!;
    this.ke = this.el.querySelector('.seg.ke')!;
    this.th = this.el.querySelector('.seg.th')!;
    this.cap = this.el.querySelector('.energybar-cap')!;
  }

  reset(initialTotal: number): void {
    this.e0 = Math.max(1e-6, initialTotal);
  }

  update(b: EnergyBudget): void {
    const pct = (x: number) => `${Math.max(0, (x / this.e0) * 100)}%`;
    this.pe.style.height = pct(b.pe);
    this.ke.style.height = pct(b.ke);
    this.th.style.height = pct(b.thermal);
    const drift = ((b.total - this.e0) / this.e0) * 100;
    this.cap.textContent = `Σ ${b.total.toFixed(0)} J  (drift ${drift >= 0 ? '+' : ''}${drift.toFixed(2)}%)`;
  }
}
