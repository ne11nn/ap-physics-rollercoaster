import './v2.css';

// A short, skippable first-run intro. Research on coaster games is clear:
// tutorials that overstay are the #1 complaint, so this is four tight cards
// teaching only the core loop, remembered via localStorage, reopenable from
// a small "?" button so it never gets in the way again.

const KEY = 'rc_onboarded_v1';

interface Slide {
  title: string;
  body: string;
}
const SLIDES: Slide[] = [
  {
    title: 'Build a roller coaster, learn the physics',
    body: 'Your cart starts on a high platform. Build a track down to the glowing goal beacon. The cart is powered only by physics — height becomes speed, speed carries it forward.',
  },
  {
    title: 'Add pieces from the dock',
    body: 'Click a piece in the bottom dock to extend the track. Start with a Slope angled downhill: a cart sitting still needs a drop to get moving — flat track from rest goes nowhere.',
  },
  {
    title: 'Shape each piece',
    body: 'Click a placed piece, then drag its orange handle in the scene — or use the − / + steppers in the dock for precise control. Watch the goal distance shrink as you reach toward it.',
  },
  {
    title: 'Test Ride & read the lab',
    body: 'Press Test Ride to send the cart. Open the Physics Lab (left edge) to watch energy move between height, speed, and heat in real time. Clear every requirement to beat the level.',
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

    this.body = document.createElement('p');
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
    this.body.textContent = s.body;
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
