import { EnergyBar } from './EnergyBar';
import { Readouts } from './Readouts';
import { CalcViz } from './CalcViz';
import './v2.css';

// Left collapsible drawer (collapsed by default; auto-opens on a ride). It
// re-houses only the components the app actually drives: the energy budget
// bar, the live readouts, and the calculus-visibility panel, plus a gate
// slot. Each section gets one plain sentence so the numbers are not bare.
// (The old Energy-vs-Time and Graph-Matching panels were never fed data in
// v2 — they only added clutter — so they are no longer mounted here.)

const SVG = 'http://www.w3.org/2000/svg';
function svg(d: string, fill = 'none', sw = '2'): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', fill);
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', sw);
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', 'rc-icon');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = d;
  return el;
}

const IC = {
  chevron: '<polyline points="9 6 15 12 9 18"/>',
  close: '<line x1="6" y1="6" x2="18" y2="18"/><line x1="18" y1="6" x2="6" y2="18"/>',
  beaker:
    '<path d="M9 3h6"/><path d="M10 3v6l-5 9a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-9V3"/>',
  gauge:
    '<path d="M4 18a8 8 0 1 1 16 0"/><line x1="12" y1="18" x2="16" y2="11"/>',
  sigma: '<path d="M18 5H7l6 7-6 7h11"/>',
  flag: '<path d="M5 21V4"/><path d="M5 5h11l-2 4 2 4H5"/>',
};

function section(
  iconPath: string,
  label: string,
  blurb: string,
  child: HTMLElement,
  extraClass = '',
): HTMLElement {
  const sec = document.createElement('section');
  sec.className = `rc-section ${extraClass}`.trim();
  const head = document.createElement('div');
  head.className = 'rc-section__head';
  head.append(svg(iconPath));
  const lbl = document.createElement('span');
  lbl.className = 'rc-eyebrow';
  lbl.textContent = label;
  head.append(lbl);
  const note = document.createElement('p');
  note.className = 'rc-section__note';
  note.textContent = blurb;
  const body = document.createElement('div');
  body.className = 'rc-section__body';
  body.append(child);
  sec.append(head, note, body);
  return sec;
}

export class PhysicsDrawer {
  readonly el: HTMLElement;
  readonly bar: EnergyBar;
  readonly readouts: Readouts;
  readonly calcViz: CalcViz;

  private panel: HTMLElement;
  private gateSlot: HTMLElement;
  private gateSection: HTMLElement;
  private handleBtn: HTMLButtonElement;
  private open = false;

  constructor() {
    this.bar = new EnergyBar();
    this.readouts = new Readouts();
    this.calcViz = new CalcViz();

    this.el = document.createElement('div');
    this.el.className = 'rc-root rc-drawer';
    this.el.dataset['open'] = 'false';

    this.panel = document.createElement('aside');
    this.panel.className = 'rc-drawer__panel';
    this.panel.setAttribute('aria-label', 'Physics lab');
    this.panel.setAttribute('aria-hidden', 'true');

    const bar = document.createElement('div');
    bar.className = 'rc-drawer__bar';
    const heading = document.createElement('div');
    heading.className = 'rc-drawer__heading';
    const eyebrow = document.createElement('span');
    eyebrow.className = 'rc-eyebrow';
    eyebrow.textContent = 'Physics Lab';
    const strong = document.createElement('strong');
    strong.textContent = 'Live energy & motion';
    heading.append(eyebrow, strong);

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'rc-drawer__close';
    closeBtn.setAttribute('aria-label', 'Collapse physics lab');
    closeBtn.append(svg(IC.close));
    closeBtn.addEventListener('click', () => this.setOpen(false));
    bar.append(heading, closeBtn);

    const scroll = document.createElement('div');
    scroll.className = 'rc-drawer__scroll';

    this.gateSlot = document.createElement('div');
    this.gateSlot.className = 'rc-gate-slot';
    this.gateSection = section(
      IC.flag,
      'Challenge',
      'Answer this to clear the level once the track works.',
      this.gateSlot,
    );
    this.gateSection.hidden = true;

    scroll.append(
      this.gateSection,
      section(
        IC.beaker,
        'Energy Budget',
        'Height becomes speed: blue is potential, red is kinetic, amber is energy lost to friction. The total only ever shrinks.',
        this.bar.el,
        'rc-section--energybar',
      ),
      section(
        IC.gauge,
        'Live Readouts',
        'The cart right now — speed, height, the track’s push on it, and g-force.',
        this.readouts.el,
      ),
      section(
        IC.sigma,
        'Calculus View',
        'The same ride as derivatives and integrals: net force = m·dv/dt, and heat = ∫ friction·ds.',
        this.calcViz.el,
      ),
    );

    this.panel.append(bar, scroll);

    this.handleBtn = document.createElement('button');
    this.handleBtn.type = 'button';
    this.handleBtn.className = 'rc-drawer__handle';
    this.handleBtn.setAttribute('aria-label', 'Open physics lab');
    this.handleBtn.setAttribute('aria-expanded', 'false');
    this.handleBtn.append(svg(IC.beaker));
    const hl = document.createElement('span');
    hl.className = 'rc-drawer__handle-label';
    hl.textContent = 'Physics Lab';
    this.handleBtn.append(hl);
    this.handleBtn.append(svg(IC.chevron));
    this.handleBtn.addEventListener('click', () => this.toggle());

    this.el.append(this.panel, this.handleBtn);
  }

  // Swap the gate widget. Pass null to clear (the section then hides).
  mountGate(node: HTMLElement | null): void {
    this.gateSlot.replaceChildren();
    if (node) {
      this.gateSlot.append(node);
      this.gateSection.hidden = false;
    } else {
      this.gateSection.hidden = true;
    }
  }

  setOpen(open: boolean): void {
    this.open = open;
    this.el.dataset['open'] = String(open);
    this.panel.setAttribute('aria-hidden', String(!open));
    this.handleBtn.setAttribute('aria-expanded', String(open));
  }

  toggle(): void {
    this.setOpen(!this.open);
  }
}
