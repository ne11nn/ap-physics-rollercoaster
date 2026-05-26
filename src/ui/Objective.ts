import type { Level, RequirementStatus } from '../levels/types';
import { renderMixed } from './tex';
import './v2.css';

// The Objectives card (Arcade Cabinet), docked top-left and collapsible. The
// .rc-card__head carries a checklist icon, the "OBJECTIVES" title, the
// requirement-progress badge (met / total), and a collapse chevron. The body
// holds a progress meter (one segment per requirement), the goal text, the
// requirement chips, the AP concept line, a collapsible hint, and the
// run-status pill. Level switching now lives in the top-centre level chip, so
// the panel carries no selector. Self-contained DOM, fully styled by v2.css.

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

// Mock's checklist glyph for the card head.
const IC_CHECKLIST =
  '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>';
const IC_CHEVRON = '<path d="M6 9l6 6 6-6"/>';

function mark(met: boolean): SVGSVGElement {
  const el = document.createElementNS(SVG, 'svg');
  el.setAttribute('viewBox', '0 0 24 24');
  el.setAttribute('fill', 'none');
  el.setAttribute('stroke', 'currentColor');
  el.setAttribute('stroke-width', '3');
  el.setAttribute('stroke-linecap', 'round');
  el.setAttribute('stroke-linejoin', 'round');
  el.setAttribute('class', 'rc-icon');
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = met
    ? '<polyline points="4 12 10 18 20 6"/>'
    : '<circle cx="12" cy="12" r="7"/>';
  return el;
}

export class Objective {
  readonly el: HTMLElement;
  private concept: HTMLElement;
  private goal: HTMLElement;
  private status: HTMLElement;
  private chips: HTMLElement;
  private hintWrap: HTMLDetailsElement;
  private hintBody: HTMLElement;
  private progress: HTMLElement;
  private meter: HTMLElement;
  private chev: HTMLButtonElement;
  private total = 0;

  constructor() {
    this.el = document.createElement('header');
    this.el.className = 'rc-root rc-obj rc-card';
    this.el.dataset['collapsed'] = 'false';
    this.el.setAttribute('aria-label', 'Level objective');

    // --- card head: checklist icon + title + progress badge + chevron ----
    const head = document.createElement('div');
    head.className = 'rc-card__head';
    head.append(svg(IC_CHECKLIST));
    const title = document.createElement('h2');
    title.textContent = 'Objectives';
    this.progress = document.createElement('span');
    this.progress.className = 'rc-badge rc-obj__progress';
    this.progress.textContent = '0 / 0';
    this.chev = document.createElement('button');
    this.chev.type = 'button';
    this.chev.className = 'rc-card__chev';
    this.chev.setAttribute('aria-label', 'Collapse objectives');
    this.chev.setAttribute('aria-expanded', 'true');
    this.chev.append(svg(IC_CHEVRON, '2.6'));
    head.append(title, this.progress, this.chev);
    head.addEventListener('click', () => this.toggle());

    // --- collapsible body wrapper --------------------------------------
    const wrap = document.createElement('div');
    wrap.className = 'rc-card__bodywrap';
    const clip = document.createElement('div');
    clip.className = 'rc-card__clip';
    const body = document.createElement('div');
    body.className = 'rc-card__body rc-obj__body';

    // progress meter — one segment per requirement, lit as each is met
    this.meter = document.createElement('div');
    this.meter.className = 'rc-obj__meter';
    this.meter.setAttribute('aria-hidden', 'true');

    this.goal = document.createElement('p');
    this.goal.className = 'rc-obj__goal rc-obj__text';
    this.goal.textContent = 'Pick a level to begin';

    this.chips = document.createElement('div');
    this.chips.className = 'rc-obj__chips';
    this.chips.setAttribute('aria-label', 'Level requirements');

    this.concept = document.createElement('p');
    this.concept.className = 'rc-obj__concept';
    this.concept.textContent = '';

    // Collapsible hint — every level ships a concrete "how to solve it"
    // walkthrough; surfacing it (closed by default) means a stuck student is
    // never abandoned, without spoiling it for those who want to figure it out.
    this.hintWrap = document.createElement('details');
    this.hintWrap.className = 'rc-obj__hint';
    const sum = document.createElement('summary');
    sum.textContent = 'Stuck? Show a hint';
    this.hintBody = document.createElement('div');
    this.hintBody.className = 'rc-obj__hintbody';
    this.hintWrap.append(sum, this.hintBody);

    this.status = document.createElement('div');
    this.status.className = 'rc-obj__status';
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');
    this.status.dataset['kind'] = 'info';
    this.status.textContent = 'Pick a level, then build a track to the goal.';

    body.append(
      this.meter,
      this.goal,
      this.chips,
      this.concept,
      this.hintWrap,
      this.status,
    );

    clip.append(body);
    wrap.append(clip);
    this.el.append(head, wrap);
  }

  private toggle(): void {
    const collapsed = this.el.dataset['collapsed'] === 'true';
    this.el.dataset['collapsed'] = String(!collapsed);
    this.chev.setAttribute('aria-expanded', String(collapsed));
  }

  setLevel(level: Level): void {
    this.concept.innerHTML = renderMixed(level.concept);
    this.concept.title = level.concept;
    this.goal.innerHTML = renderMixed(level.goal.description);
    this.goal.title = level.goal.description;
    this.hintBody.innerHTML = renderMixed(level.hint);
    this.hintWrap.open = false;
    this.total = level.requirements.length;
    this.buildMeter();
    this.setProgress(0);
    this.setChips(
      level.requirements.map((req) => ({ req, label: '', met: false })),
    );
    this.setStatus(
      'Build a track from the start platform to the green goal, then Test Ride.',
      'info',
    );
  }

  private buildMeter(): void {
    this.meter.replaceChildren();
    for (let i = 0; i < this.total; i++) {
      this.meter.append(document.createElement('span'));
    }
  }

  // Light `met` segments and write the met/total badge.
  private setProgress(met: number): void {
    this.progress.textContent = `${met} / ${this.total}`;
    const segs = this.meter.children;
    for (let i = 0; i < segs.length; i++) {
      (segs[i] as HTMLElement).className = i < met ? 'on' : '';
    }
  }

  setChips(statuses: RequirementStatus[]): void {
    this.chips.replaceChildren();
    let met = 0;
    for (const s of statuses) {
      if (s.met) met++;
      const chip = document.createElement('span');
      chip.className = 'rc-chip';
      chip.dataset['met'] = String(s.met);

      // Mock's chip: a square .box on the left, then the label. When met the
      // box fills (lime) and shows a check; when not, an empty bone square.
      const box = document.createElement('span');
      box.className = 'rc-chip__box';
      if (s.met) box.append(mark(true));

      const txt = document.createElement('span');
      txt.className = 'rc-chip__label';
      txt.innerHTML = renderMixed(s.label || requirementLabel(s.req));

      chip.append(box, txt);
      chip.setAttribute(
        'aria-label',
        `${s.label || requirementLabel(s.req)} — ${s.met ? 'met' : 'not met'}`,
      );
      this.chips.append(chip);
    }
    this.setProgress(met);
  }

  setStatus(msg: string, kind: 'ok' | 'fail' | 'info'): void {
    this.status.innerHTML = renderMixed(msg);
    this.status.dataset['kind'] = kind;
  }
}

// Fallback labels mirror evaluateRequirements() so chips read clearly before
// the first run produces real RequirementStatus labels.
function requirementLabel(req: RequirementStatus['req']): string {
  switch (req.kind) {
    case 'reach-goal':
      return 'Reach the goal';
    case 'has-loop':
      return 'Include a loop';
    case 'complete-loop':
      return 'Complete a loop';
    case 'has-peak':
      return 'Include a peak';
    case 'uses-brake':
      return 'Use a brake';
    case 'uses-booster':
      return 'Use a booster';
    case 'max-g':
      return `Stay under ${req.value} g`;
    case 'final-velocity':
      return `Arrive at $v = ${req.target} \\pm ${req.tolerance}$ m/s`;
    case 'final-ke':
      return `Arrive at $KE = ${req.target} \\pm ${req.tolerance}$ J`;
    case 'speed-at-gate':
      return `Pass the gate at $v = ${req.target} \\pm ${req.tolerance}$ m/s`;
    case 'clear-gap':
      return 'Clear the gap into the catch pad';
    case 'energy-lost':
      return `Lose $${req.target} \\pm ${req.tolerance}$ J to friction`;
    case 'frq-solved':
      return 'Solve every part';
    default:
      return 'Requirement';
  }
}
