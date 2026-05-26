import { EnergyBar } from './EnergyBar';
import './v2.css';

// Bottom-left Physics Lab card (Quiet Paper, "Gauge Rows"), collapsible — the
// quantitative hub. It is mode-aware: while BUILDING it shows the build geometry
// the player needs (distance to the target, track length, launch-lip height/gap,
// and the selected piece's horizontal/vertical displacement); while RIDING it
// streams live Physics C telemetry (speed, height, KE, PE, normal force,
// g-force, dv/dt, airtime) as labelled rows, each with a thin gauge bar that
// fills with the live magnitude, above the stacked energy-budget bar.
// Self-contained DOM, styled by v2.css.

const SVG = 'http://www.w3.org/2000/svg';
function svg(d: string, sw = '2.2'): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', sw);
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', 'rc-icon');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = d;
  return el;
}

const IC_BEAKER =
  '<path d="M9 3h6"/><path d="M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/>';
const IC_CHEVRON = '<path d="M6 9l6 6 6-6"/>';

// Build-mode geometry. lipH/lipD are null on non-launch levels (the rows hide);
// sel is null when nothing is selected.
export interface BuildInfo {
  distToGoal: number;
  trackLength: number;
  lipH: number | null;
  lipD: number | null;
  sel: { dx: number; dy: number; len: number } | null;
}

// Ride-mode live telemetry (one frame).
export interface LiveTelemetry {
  v: number; // speed (m/s)
  h: number; // height (m)
  ke: number; // kinetic energy (J)
  pe: number; // gravitational PE (J)
  normalForce: number; // |N| from the track (N)
  gForce: number; // |N| / (m g) felt by rider
  accel: number; // dv/dt (m/s²)
  airtime: number; // accumulated airtime (s)
}

type Mode = 'build' | 'ride';

// One gauge row: a value cell plus an optional fill bar normalised to `max`.
interface GaugeRow {
  v: HTMLElement;
  fill: HTMLElement | null;
  max: number;
}

export class PhysicsDrawer {
  readonly el: HTMLElement;
  readonly bar: EnergyBar;

  private chev: HTMLButtonElement;
  private buildHost: HTMLElement;
  private liveHost: HTMLElement;
  // build rows
  private bDist: HTMLElement;
  private bLen: HTMLElement;
  private bLipRow: HTMLElement;
  private bLipH: HTMLElement;
  private bGapRow: HTMLElement;
  private bGapD: HTMLElement;
  private bSel: HTMLElement;
  // live gauge rows
  private gv: Record<string, GaugeRow> = {};
  private open = true;
  private mode: Mode = 'build';

  constructor() {
    this.bar = new EnergyBar();

    this.el = document.createElement('section');
    this.el.className = 'rc-root rc-lab rc-card';
    this.el.dataset['collapsed'] = 'false';
    this.el.dataset['mode'] = 'build';
    this.el.setAttribute('aria-label', 'Physics lab');

    // --- card head: beaker icon + title + LIVE badge + chevron ----------
    const head = document.createElement('div');
    head.className = 'rc-card__head';
    head.append(svg(IC_BEAKER));
    const title = document.createElement('h2');
    title.textContent = 'Physics Lab';
    const badge = document.createElement('span');
    badge.className = 'rc-badge';
    badge.textContent = 'LIVE';
    this.chev = document.createElement('button');
    this.chev.type = 'button';
    this.chev.className = 'rc-card__chev';
    this.chev.setAttribute('aria-label', 'Collapse physics lab');
    this.chev.setAttribute('aria-expanded', 'true');
    this.chev.append(svg(IC_CHEVRON, '2.6'));
    head.append(title, badge, this.chev);
    head.addEventListener('click', () => this.toggle());

    // --- collapsible body -----------------------------------------------
    const wrap = document.createElement('div');
    wrap.className = 'rc-card__bodywrap';
    const clip = document.createElement('div');
    clip.className = 'rc-card__clip';
    const body = document.createElement('div');
    body.className = 'rc-card__body';

    // Build block: geometry rows the player needs while laying track.
    this.buildHost = document.createElement('div');
    this.buildHost.className = 'rc-lab__build';
    const bSec = document.createElement('div');
    bSec.className = 'rc-lab__sec';
    bSec.textContent = 'Build';
    this.buildHost.append(bSec);
    this.bDist = this.geoRow('Dist to target');
    this.bLen = this.geoRow('Track length');
    this.bLipH = this.geoRow('Launch lip H');
    this.bLipRow = this.bLipH.closest('.rc-lab__grow') as HTMLElement;
    this.bGapD = this.geoRow('Gap to pad D');
    this.bGapRow = this.bGapD.closest('.rc-lab__grow') as HTMLElement;
    this.bSel = this.geoRow('Selected Δ');

    // Live block: gauge rows + energy bar (ride only).
    this.liveHost = document.createElement('div');
    this.liveHost.className = 'rc-lab__live';
    const lSec = document.createElement('div');
    lSec.className = 'rc-lab__sec';
    lSec.textContent = 'Live telemetry';
    this.liveHost.append(lSec);
    this.gaugeRow('v', 'Speed', 25, false);
    this.gaugeRow('h', 'Height', 40, false);
    this.gaugeRow('ke', 'Kinetic energy', 500, false);
    this.gaugeRow('pe', 'Potential energy', 500, false);
    this.gaugeRow('N', 'Normal force |N|', 80, true);
    this.gaugeRow('g', 'g-force', 6, true);
    this.gaugeRow('a', 'dv/dt', 30, false);
    this.gaugeRow('air', 'Airtime', 3, false);
    this.liveHost.append(this.bar.el);

    body.append(this.buildHost, this.liveHost);
    clip.append(body);
    wrap.append(clip);
    this.el.append(head, wrap);
    this.setMode('build');
  }

  // A build geometry row (label + value, no bar). Returns the value element.
  private geoRow(label: string): HTMLElement {
    const r = document.createElement('div');
    r.className = 'rc-lab__grow';
    const top = document.createElement('div');
    top.className = 'rc-lab__gtop';
    const k = document.createElement('span');
    k.className = 'rc-lab__gk';
    k.textContent = label;
    const v = document.createElement('span');
    v.className = 'rc-lab__gv';
    v.textContent = '—';
    top.append(k, v);
    r.append(top);
    this.buildHost.append(r);
    return v;
  }

  // A live telemetry row (label + value + gauge bar). Stored under `key`.
  private gaugeRow(key: string, label: string, max: number, accent: boolean): void {
    const r = document.createElement('div');
    r.className = 'rc-lab__grow';
    const top = document.createElement('div');
    top.className = 'rc-lab__gtop';
    const k = document.createElement('span');
    k.className = 'rc-lab__gk';
    k.textContent = label;
    const v = document.createElement('span');
    v.className = 'rc-lab__gv';
    v.textContent = '—';
    top.append(k, v);
    const barEl = document.createElement('div');
    barEl.className = 'rc-lab__gbar';
    const fill = document.createElement('span');
    fill.className = accent ? 'rc-lab__gfill rc-lab__gfill--acc' : 'rc-lab__gfill';
    fill.style.width = '0%';
    barEl.append(fill);
    r.append(top, barEl);
    this.liveHost.append(r);
    this.gv[key] = { v, fill, max };
  }

  private setGauge(key: string, text: string, value: number): void {
    const row = this.gv[key];
    if (!row) return;
    row.v.innerHTML = text;
    if (row.fill) {
      const pct = Math.max(0, Math.min(100, (value / row.max) * 100));
      row.fill.style.width = `${pct}%`;
    }
  }

  setMode(m: Mode): void {
    this.mode = m;
    this.el.dataset['mode'] = m;
    this.buildHost.hidden = m !== 'build';
    this.liveHost.hidden = m !== 'ride';
  }

  setBuildInfo(info: BuildInfo): void {
    this.bDist.innerHTML = `${fmt1(info.distToGoal)}<small> m</small>`;
    this.bLen.innerHTML = `${fmt1(info.trackLength)}<small> m</small>`;
    const launch = info.lipH != null && info.lipD != null;
    this.bLipRow.hidden = !launch;
    this.bGapRow.hidden = !launch;
    if (launch) {
      this.bLipH.innerHTML = `${fmt1(info.lipH!)}<small> m</small>`;
      this.bGapD.innerHTML = `${fmt1(info.lipD!)}<small> m</small>`;
    }
    if (info.sel) {
      const { dx, dy, len } = info.sel;
      this.bSel.innerHTML =
        `↔ ${fmt1(dx)} &nbsp; ↕ ${signed(dy)}<small> m</small> ` +
        `&nbsp; <span class="rc-lab__gsub">len ${fmt1(len)}</span>`;
    } else {
      this.bSel.innerHTML = '<span class="rc-lab__gsub">tap a piece</span>';
    }
  }

  setLive(t: LiveTelemetry): void {
    this.setGauge('v', `${fmt1(t.v)}<small> m/s</small>`, t.v);
    this.setGauge('h', `${fmt1(t.h)}<small> m</small>`, t.h);
    this.setGauge('ke', `${fmt0(t.ke)}<small> J</small>`, t.ke);
    this.setGauge('pe', `${fmt0(t.pe)}<small> J</small>`, t.pe);
    this.setGauge('N', `${fmt0(t.normalForce)}<small> N</small>`, t.normalForce);
    this.setGauge('g', `${fmt1(t.gForce)}<small> g</small>`, t.gForce);
    this.setGauge('a', `${fmt1(t.accel)}<small> m/s²</small>`, Math.abs(t.accel));
    this.setGauge('air', `${fmt1(t.airtime)}<small> s</small>`, t.airtime);
  }

  // No symbolic/predict gate exists in the FRQ curriculum — kept as a no-op so
  // the app's generic level-setup path (which may call it) stays valid.
  mountGate(_node: HTMLElement | null): void {}

  setOpen(open: boolean): void {
    this.open = open;
    this.el.dataset['collapsed'] = String(!open);
    this.chev.setAttribute('aria-expanded', String(open));
  }

  toggle(): void {
    this.setOpen(!this.open);
  }
}

const fmt1 = (x: number): string => (Math.round(x * 10) / 10).toFixed(1);
const fmt0 = (x: number): string => String(Math.round(x));
const signed = (x: number): string => (x >= 0 ? '+' : '') + fmt1(x);
