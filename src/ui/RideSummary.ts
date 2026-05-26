import './v2.css';

// A focused post-ride card: the headline outcome, the ride stats every
// coaster game shows (top speed, max g, airtime, length, time) plus the
// physics-class stat (energy lost to heat), and the next action. Appears
// after a run, dismisses on the next build/ride action. Not a hard modal —
// it sits in the clear central band above the dock so the coaster stays
// visible behind it.

const SVG = 'http://www.w3.org/2000/svg';
function icon(d: string): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '2');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', 'rc-icon');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = d;
  return el;
}
const IC = {
  trophy:
    '<path d="M8 21h8M12 17v4M7 4h10v4a5 5 0 0 1-10 0V4Z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>',
  retry: '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>',
  next: '<path d="M5 12h14"/><path d="M13 6l6 6-6 6"/>',
  warn: '<path d="M12 9v4M12 17h.01M10.3 3.8 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.8a2 2 0 0 0-3.4 0Z"/>',
  build: '<path d="M3 18h18M6 18V9l6-5 6 5v9"/>',
};

export interface RideStats {
  topSpeed: number; // m/s
  maxG: number; // g
  peakHeight: number; // m
  rideTime: number; // s
  trackLength: number; // m
  thermalLost: number; // J
  airtime: number; // s (cumulative time under ~0.25 g)
}

export type RideOutcome = 'cleared' | 'reached' | 'failed' | 'gate';

export interface RideSummaryHooks {
  onNext: () => void;
  onRetry: () => void;
  onDismiss: () => void;
  hasNext: () => boolean;
}

export class RideSummary {
  readonly el: HTMLElement;
  private hooks: RideSummaryHooks;
  private card: HTMLElement;

  constructor(hooks: RideSummaryHooks) {
    this.hooks = hooks;
    this.el = document.createElement('div');
    this.el.className = 'rc-root rc-summary';
    this.el.dataset['show'] = 'false';
    this.card = document.createElement('div');
    this.card.className = 'rc-summary__card';
    this.el.append(this.card);
  }

  hide(): void {
    this.el.dataset['show'] = 'false';
  }

  // Hide AND clear the card content, so a level switch can never flash the
  // previous level's run stats if the card is ever re-shown.
  reset(): void {
    this.el.dataset['show'] = 'false';
    this.card.replaceChildren();
    delete this.card.dataset['outcome'];
  }

  show(
    outcome: RideOutcome,
    title: string,
    detail: string,
    stats: RideStats | null,
  ): void {
    this.card.replaceChildren();
    this.card.dataset['outcome'] = outcome;

    const head = document.createElement('div');
    head.className = 'rc-summary__head';
    const badge = document.createElement('span');
    badge.className = 'rc-summary__badge';
    badge.append(
      icon(
        outcome === 'cleared'
          ? IC.trophy
          : outcome === 'failed'
            ? IC.warn
            : IC.build,
      ),
    );
    const htext = document.createElement('div');
    const eyebrow = document.createElement('div');
    eyebrow.className = 'rc-eyebrow';
    eyebrow.textContent =
      outcome === 'cleared'
        ? 'Level cleared'
        : outcome === 'gate'
          ? 'Track works'
          : outcome === 'failed'
            ? 'Run failed'
            : 'Run complete';
    const h = document.createElement('div');
    h.className = 'rc-summary__title';
    h.textContent = title;
    htext.append(eyebrow, h);
    head.append(badge, htext);

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'rc-summary__close';
    close.setAttribute('aria-label', 'Dismiss summary');
    close.append(
      icon('<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>'),
    );
    close.addEventListener('click', () => {
      this.hide();
      this.hooks.onDismiss();
    });
    head.append(close);
    this.card.append(head);

    const det = document.createElement('p');
    det.className = 'rc-summary__detail';
    det.textContent = detail;
    this.card.append(det);

    if (stats) {
      const grid = document.createElement('div');
      grid.className = 'rc-summary__stats';
      const stat = (label: string, value: string): void => {
        const cell = document.createElement('div');
        cell.className = 'rc-summary__stat';
        const v = document.createElement('span');
        v.className = 'rc-summary__statval';
        v.textContent = value;
        const l = document.createElement('span');
        l.className = 'rc-summary__statlabel';
        l.textContent = label;
        cell.append(v, l);
        grid.append(cell);
      };
      stat('Top speed', `${(stats.topSpeed * 3.6).toFixed(0)} km/h`);
      stat('Max g-force', `${stats.maxG.toFixed(2)} g`);
      stat('Peak height', `${stats.peakHeight.toFixed(1)} m`);
      stat('Airtime', `${stats.airtime.toFixed(1)} s`);
      stat('Ride time', `${stats.rideTime.toFixed(1)} s`);
      stat('Track length', `${stats.trackLength.toFixed(0)} m`);
      stat('Energy → heat', `${stats.thermalLost.toFixed(0)} J`);
      const topV = document.createElement('div');
      topV.className = 'rc-summary__stat';
      const tv = document.createElement('span');
      tv.className = 'rc-summary__statval';
      tv.textContent = `${stats.topSpeed.toFixed(1)} m/s`;
      const tl = document.createElement('span');
      tl.className = 'rc-summary__statlabel';
      tl.textContent = 'Top speed (SI)';
      topV.append(tv, tl);
      grid.append(topV);
      this.card.append(grid);
    }

    const actions = document.createElement('div');
    actions.className = 'rc-summary__actions';
    if (outcome === 'cleared' && this.hooks.hasNext()) {
      const next = document.createElement('button');
      next.type = 'button';
      next.className = 'rc-btn rc-btn--primary';
      next.append(icon(IC.next));
      const ns = document.createElement('span');
      ns.textContent = 'Next level';
      next.append(ns);
      next.addEventListener('click', () => {
        this.hide();
        this.hooks.onNext();
      });
      actions.append(next);
    }
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'rc-btn';
    retry.append(icon(outcome === 'cleared' ? IC.retry : IC.build));
    const rs = document.createElement('span');
    rs.textContent = outcome === 'cleared' ? 'Ride again' : 'Keep building';
    retry.append(rs);
    retry.addEventListener('click', () => {
      this.hide();
      this.hooks.onRetry();
    });
    actions.append(retry);
    this.card.append(actions);

    this.el.dataset['show'] = 'true';
  }
}
