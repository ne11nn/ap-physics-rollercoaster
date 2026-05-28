import './v2.css';

// A focused post-ride card. Brian cut this to four rows on 2026-05-26: the
// verdict (cleared / not), the player's knob value vs the equation target,
// peak speed, and max g. Everything else (airtime, ride time, track length,
// energy-to-heat, peak height) was removed — overloaded the moment of payoff.
// The card sits in the clear central band above the dock so the coaster stays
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

// Symbol + value pair pulled from BUILD_TARGETS at summary time: the row whose
// id == match.builtId is "yours", the row whose id == match.targetId is the
// target. Both values come from the same BuildRow.value(ctx) used by the live
// Build tab, so the end-card number always matches what the panel shows.
export interface BuildMatchSummary {
  symbol: string; // e.g. "h"
  yourValue: number;
  targetValue: number;
  unit: string; // e.g. "m"
}

export interface RideStats {
  topSpeed: number; // m/s (displayed in km/h)
  maxG: number; // g
  buildMatch: BuildMatchSummary | null; // null for levels without a build target
}

export type RideOutcome = 'cleared' | 'reached' | 'failed' | 'gate';

export interface RideSummaryHooks {
  onNext: () => void;
  onRideAgain: () => void;   // post-win "Ride again" — re-trigger testRide
  onKeepBuilding: () => void; // post-fail "Keep building" — return to build mode, don't auto-ride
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
    eyebrow.textContent = 'Run report';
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

    // Four-row rundown: Verdict, your value vs target, peak speed, max g.
    // Verdict line always renders so failed/gate/reached runs still get the
    // headline. Stats-driven rows only render when a ride actually happened.
    const list = document.createElement('div');
    list.className = 'rc-summary__rows';

    const verdictText =
      outcome === 'cleared'
        ? 'Cleared!'
        : outcome === 'gate'
          ? 'Track works — derivation pending'
          : outcome === 'failed'
            ? 'Not cleared'
            : 'Not cleared';
    list.append(
      makeRow('Verdict', verdictText, `rc-summary__row--verdict rc-summary__row--${outcome}`),
    );

    if (stats) {
      if (stats.buildMatch) {
        const m = stats.buildMatch;
        const yours = `${fmtVal(m.yourValue)} ${m.unit}`;
        const target = `${fmtVal(m.targetValue)} ${m.unit}`;
        list.append(
          makeRow(
            `Your ${m.symbol} vs target`,
            `${yours}  (target: ${target})`,
          ),
        );
      }
      list.append(makeRow('Peak speed', `${(stats.topSpeed * 3.6).toFixed(0)} km/h`));
      list.append(makeRow('Max g-force', `${stats.maxG.toFixed(2)} g`));
    }

    this.card.append(list);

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
      if (outcome === 'cleared') this.hooks.onRideAgain();
      else this.hooks.onKeepBuilding();
    });
    actions.append(retry);
    this.card.append(actions);

    this.el.dataset['show'] = 'true';
  }
}

// One row in the summary list: label on the left, value on the right.
function makeRow(label: string, value: string, extraClass = ''): HTMLDivElement {
  const row = document.createElement('div');
  row.className = `rc-summary__row${extraClass ? ' ' + extraClass : ''}`;
  const l = document.createElement('span');
  l.className = 'rc-summary__rowlabel';
  l.textContent = label;
  const v = document.createElement('span');
  v.className = 'rc-summary__rowval';
  v.textContent = value;
  row.append(l, v);
  return row;
}

// Compact value formatter: decimals scale with magnitude so a fine-step knob
// (spring x at 0.005 steps) renders distinguishably — 0.275 ≠ 0.280 in the
// "Your x vs target" row. >=100 → 0 dp, >=10 → 1 dp, >=1 → 2 dp, <1 → 3 dp.
function fmtVal(x: number): string {
  if (!Number.isFinite(x)) return '—';
  const a = Math.abs(x);
  if (a >= 100) return x.toFixed(0);
  if (a >= 10) return x.toFixed(1);
  if (a >= 1) return x.toFixed(2);
  return x.toFixed(3);
}
