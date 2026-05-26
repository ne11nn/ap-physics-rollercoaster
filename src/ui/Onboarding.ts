import './v2.css';
import { tex } from './tex';

// A short, skippable first-run intro. Research on coaster games is clear:
// tutorials that overstay are the #1 complaint, so this is four tight cards
// teaching only the core loop, remembered via localStorage, reopenable from
// a small "?" button so it never gets in the way again.

const KEY = 'rc_onboarded_v2';

interface Slide {
  title: string;
  body: string;
  html?: string; // when set, render rich HTML (code chips + KaTeX) over plain body
}
const SLIDES: Slide[] = [
  {
    title: 'Solve the physics, then make it real',
    body: 'Every level is an AP Physics C free-response question. Work it out in the panel, set the coaster to the value you derived, then ride to confirm the cart does exactly what your math predicted.',
  },
  {
    title: 'Work the question',
    body: '', // unused — this slide renders via html
    html:
      '<p class="rc-onboard__lead">The Free-Response panel (top-right) reveals one part at a time. Solve each and type your answer — a live preview shows how it reads.</p>' +
      '<p class="rc-onboard__syntax">Type algebra like a calculator: ' +
      '<code>^</code> power · <code>sqrt( )</code> root · <code>*</code> times · ' +
      '<code>/</code> over · <code>pi</code></p>' +
      '<div class="rc-onboard__eg"><code>sqrt(2*g*h)</code>' +
      '<span class="rc-onboard__egarrow">reads as</span>' +
      tex('\\sqrt{2\\cdot g\\cdot h}') +
      '</div>',
  },
  {
    title: 'Set your control to your answer',
    body: 'Most levels give you one control — a launch-tower height, a spring compression, a slope steepness — shown as a slider beside the givens. Drag it to the value you derived. (A few levels, like the first, you build the track from the bottom dock instead.)',
  },
  {
    title: 'Test Ride to confirm',
    body: 'Press Test Ride. A speed sensor checks the cart against your derivation, and the Physics Lab shows energy move between height, speed, and heat live. Clear every objective to beat the level.',
  },
];

export class Onboarding {
  readonly el: HTMLElement;
  readonly helpBtn: HTMLButtonElement;
  private i = 0;
  private body: HTMLElement;
  private title: HTMLElement;
  private dots: HTMLElement;
  private nextBtn: HTMLButtonElement;
  private step: HTMLElement;

  constructor() {
    this.el = document.createElement('div');
    this.el.className = 'rc-root rc-onboard';
    this.el.dataset['show'] = 'false';

    const card = document.createElement('div');
    card.className = 'rc-onboard__card';

    this.step = document.createElement('div');
    this.step.className = 'rc-eyebrow';

    this.title = document.createElement('h2');
    this.title.className = 'rc-onboard__title';

    this.body = document.createElement('div');
    this.body.className = 'rc-onboard__body';

    this.dots = document.createElement('div');
    this.dots.className = 'rc-onboard__dots';
    for (let k = 0; k < SLIDES.length; k++) {
      const d = document.createElement('span');
      d.className = 'rc-onboard__dot';
      this.dots.append(d);
    }

    const actions = document.createElement('div');
    actions.className = 'rc-onboard__actions';
    const skip = document.createElement('button');
    skip.type = 'button';
    skip.className = 'rc-btn rc-btn--ghost';
    skip.textContent = 'Skip';
    skip.addEventListener('click', () => this.finish());
    this.nextBtn = document.createElement('button');
    this.nextBtn.type = 'button';
    this.nextBtn.className = 'rc-btn rc-btn--primary';
    this.nextBtn.textContent = 'Next';
    this.nextBtn.addEventListener('click', () => {
      if (this.i >= SLIDES.length - 1) this.finish();
      else this.go(this.i + 1);
    });
    actions.append(skip, this.nextBtn);

    card.append(this.step, this.title, this.body, this.dots, actions);
    this.el.append(card);

    // Persistent reopen affordance.
    this.helpBtn = document.createElement('button');
    this.helpBtn.type = 'button';
    this.helpBtn.className = 'rc-root rc-help';
    this.helpBtn.setAttribute('aria-label', 'How to play');
    this.helpBtn.title = 'How to play';
    this.helpBtn.textContent = '?';
    this.helpBtn.addEventListener('click', () => this.open());
  }

  maybeAutoOpen(): void {
    let seen = false;
    try {
      seen = localStorage.getItem(KEY) === '1';
    } catch {
      seen = false;
    }
    if (!seen) this.open();
  }

  open(): void {
    this.go(0);
    this.el.dataset['show'] = 'true';
  }

  private go(i: number): void {
    this.i = Math.max(0, Math.min(SLIDES.length - 1, i));
    const s = SLIDES[this.i]!;
    this.step.textContent = `Step ${this.i + 1} of ${SLIDES.length}`;
    this.title.textContent = s.title;
    if (s.html) this.body.innerHTML = s.html;
    else this.body.textContent = s.body;
    this.nextBtn.textContent =
      this.i >= SLIDES.length - 1 ? 'Start building' : 'Next';
    Array.from(this.dots.children).forEach((d, k) =>
      d.classList.toggle('is-on', k === this.i),
    );
  }

  private finish(): void {
    this.el.dataset['show'] = 'false';
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* private mode — fine, just shows again next time */
    }
  }
}
