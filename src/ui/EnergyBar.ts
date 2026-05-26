import type { EnergyBudget } from '../physics/energy';

// The Energy card visual (Arcade Cabinet). Three bar-rows — Kinetic (coral),
// Potential (lime), Thermal (muted). Each row is a label line (name + a live
// mono value) over a row of 10 segmented blocks; the number of lit blocks is
// the channel's share of the INITIAL total energy, so as height becomes speed
// the lit blocks trade between KE and PE, and friction lights the thermal row.
// Energy conservation stays viscerally obvious — the total lit blocks across
// the three rows hold ~constant (drifting down only as the cap reports loss).
//
// Inputs are unchanged from the original stacked bar: reset(initialTotal) pins
// the scale; update(EnergyBudget) feeds the live KE/PE/thermal/total numbers.
const BLOCKS = 10;

interface Row {
  value: HTMLElement;
  blocks: HTMLElement[];
  channel: 'ke' | 'pe' | 'th';
}

export class EnergyBar {
  readonly el: HTMLDivElement;
  private rows: Record<'ke' | 'pe' | 'th', Row>;
  private cap: HTMLDivElement;
  private e0 = 1;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'energybar rc-bars';

    const bars = document.createElement('div');
    bars.className = 'rc-bars__rows';

    const ke = this.makeRow('Kinetic', 'ke');
    const pe = this.makeRow('Potential', 'pe');
    const th = this.makeRow('Thermal', 'th');
    bars.append(ke.el, pe.el, th.el);
    this.rows = { ke: ke.row, pe: pe.row, th: th.row };

    this.cap = document.createElement('div');
    this.cap.className = 'energybar-cap rc-bars__cap';
    this.cap.textContent = '—';

    this.el.append(bars, this.cap);
  }

  private makeRow(
    name: string,
    channel: 'ke' | 'pe' | 'th',
  ): { el: HTMLElement; row: Row } {
    const wrap = document.createElement('div');
    wrap.className = 'rc-bar-row';

    const top = document.createElement('div');
    top.className = 'rc-bar-row__top';
    const label = document.createElement('span');
    label.textContent = name;
    const value = document.createElement('b');
    value.className = 'mono rc-bar-row__val';
    value.textContent = '0 J';
    top.append(label, value);

    const blocksHost = document.createElement('div');
    blocksHost.className = 'rc-blocks';
    const blocks: HTMLElement[] = [];
    for (let i = 0; i < BLOCKS; i++) {
      const b = document.createElement('span');
      blocksHost.append(b);
      blocks.push(b);
    }

    wrap.append(top, blocksHost);
    return { el: wrap, row: { value, blocks, channel } };
  }

  reset(initialTotal: number): void {
    this.e0 = Math.max(1e-6, initialTotal);
  }

  update(b: EnergyBudget): void {
    this.paint(this.rows.ke, b.ke);
    this.paint(this.rows.pe, b.pe);
    this.paint(this.rows.th, b.thermal);
    const drift = ((b.total - this.e0) / this.e0) * 100;
    this.cap.textContent = `Σ ${b.total.toFixed(0)} J  (drift ${drift >= 0 ? '+' : ''}${drift.toFixed(2)}%)`;
  }

  // Light the proportional number of blocks for this channel's share of the
  // pinned initial total. A non-zero value always shows at least one block.
  private paint(row: Row, value: number): void {
    row.value.textContent = `${Math.round(value)} J`;
    const frac = Math.max(0, value) / this.e0;
    let lit = Math.round(frac * BLOCKS);
    if (value > 0 && lit === 0) lit = 1;
    if (lit > BLOCKS) lit = BLOCKS;
    for (let i = 0; i < BLOCKS; i++) {
      row.blocks[i]!.className = i < lit ? row.channel : '';
    }
  }
}
