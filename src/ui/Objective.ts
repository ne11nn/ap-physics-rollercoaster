import type { Level, RequirementStatus } from '../levels/types';
import './v2.css';

// Top objective banner: a level selector, the AP concept line, the goal line,
// and requirement chips that flip to a "met" state. A status pill reports the
// last run's outcome. Self-contained DOM, fully styled by v2.css.

const SVG = 'http://www.w3.org/2000/svg';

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

export interface ObjectiveOpts {
  levels: { id: number; title: string }[];
  onSelectLevel: (id: number) => void;
}

export class Objective {
  readonly el: HTMLElement;
  private select: HTMLSelectElement;
  private concept: HTMLElement;
  private goal: HTMLElement;
  private status: HTMLElement;
  private chips: HTMLElement;
  private hintWrap: HTMLDetailsElement;
  private hintBody: HTMLElement;
  private progress: HTMLElement;

  constructor(opts: ObjectiveOpts) {
    this.el = document.createElement('header');
    this.el.className = 'rc-root rc-obj rc-panel';
    this.el.setAttribute('aria-label', 'Level objective');

    const top = document.createElement('div');
    top.className = 'rc-obj__top';

    this.progress = document.createElement('span');
    this.progress.className = 'rc-obj__progress';

    this.select = document.createElement('select');
    this.select.className = 'rc-obj__select';
    this.select.setAttribute('aria-label', 'Select level');
    for (const lv of opts.levels) {
      const o = document.createElement('option');
      o.value = String(lv.id);
      o.textContent = `Level ${lv.id} · ${lv.title}`;
      this.select.append(o);
    }
    this.select.addEventListener('change', () =>
      opts.onSelectLevel(Number(this.select.value)),
    );

    top.append(this.select, this.progress);

    this.goal = document.createElement('div');
    this.goal.className = 'rc-obj__goal';
    this.goal.textContent = 'Pick a level to begin';

    this.concept = document.createElement('p');
    this.concept.className = 'rc-obj__concept';
    this.concept.textContent = '';

    this.chips = document.createElement('div');
    this.chips.className = 'rc-obj__chips';
    this.chips.setAttribute('aria-label', 'Level requirements');

    this.status = document.createElement('div');
    this.status.className = 'rc-obj__status';
    this.status.setAttribute('role', 'status');
    this.status.setAttribute('aria-live', 'polite');
    this.status.dataset['kind'] = 'info';
    this.status.textContent = 'Pick a level, then build a track to the goal.';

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

    // Stacked rows: [select | eyebrow], goal headline, concept, chips, hint,
    // status. Nothing in the flex row carries unbounded nowrap text, so the
    // concept can never collapse to a one-word-per-line column again.
    this.el.append(
      top,
      this.goal,
      this.concept,
      this.chips,
      this.hintWrap,
      this.status,
    );
  }

  setLevel(level: Level): void {
    this.select.value = String(level.id);
    this.concept.textContent = level.concept;
    this.concept.title = level.concept;
    this.goal.textContent = level.goal.description;
    this.goal.title = level.goal.description;
    this.hintBody.textContent = level.hint;
    this.hintWrap.open = false;
    this.setChips(
      level.requirements.map((req) => ({ req, label: '', met: false })),
    );
    this.setStatus(
      'Build a track from the start platform to the green goal, then Test Ride.',
      'info',
    );
  }

  setProgress(n: number, total: number): void {
    this.progress.textContent = `${n} / ${total}`;
  }

  setChips(statuses: RequirementStatus[]): void {
    this.chips.replaceChildren();
    for (const s of statuses) {
      const chip = document.createElement('span');
      chip.className = 'rc-chip';
      chip.dataset['met'] = String(s.met);

      const m = document.createElement('span');
      m.className = 'rc-chip__mark';
      m.append(mark(s.met));

      const txt = document.createElement('span');
      txt.textContent = s.label || requirementLabel(s.req);

      chip.append(m, txt);
      chip.setAttribute(
        'aria-label',
        `${txt.textContent} — ${s.met ? 'met' : 'not met'}`,
      );
      this.chips.append(chip);
    }
  }

  setStatus(msg: string, kind: 'ok' | 'fail' | 'info'): void {
    this.status.textContent = msg;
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
    default:
      return 'Requirement';
  }
}
