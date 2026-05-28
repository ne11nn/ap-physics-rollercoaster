import type { FRQ, FRQPart, Given } from '../levels/frq';
import { checkPart, givensEnv } from '../levels/frq';
import { renderMixed, tex } from './tex';
import { exprToLatex } from './numericEquiv';
import type { BuildTarget, BuildCtx } from '../levels/buildTargets';

// The FRQ question panel: the AP "question sheet" the student works through,
// styled as the Quiet Paper quiz card. A .rc-card__head ("Free-Response" + doc
// icon) over a Question / Build tab strip. The Question tab stacks the scenario,
// the givens, each part (coral letter tag + question + dashed separators) with
// its own input/options and instant check, a worked-solution reveal, and the
// confirm status. The Build tab unlocks once every
// part is solved and turns the derivation into the concrete numbers to build
// against — the independent variable, the dependent variable, and the value the
// equation predicts — with a live match pill.
// Pure DOM; styled by v2.css. The app owns physics; the panel owns the question.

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
// Mock's document glyph for the card head, and the info glyph for the note.
const IC_DOC =
  '<path d="M7 3h7l5 5v13a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1Z"/><path d="M14 3v5h5M9.5 13h5M9.5 17h3"/>';
const IC_INFO = '<circle cx="12" cy="12" r="9"/><path d="M12 8h.01M11 12h1v4h1"/>';
const IC_CHEVRON = '<path d="M6 9l6 6 6-6"/>';
const IC_LOCK = '<rect x="5" y="11" width="14" height="9" rx="1.6"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>';

export interface FRQPanelOpts {
  onSolvedChange: (allSolved: boolean) => void; // fires when frq-solved flips
  onGivenChange: (sym: string, value: number) => void; // Explore-mode cascade
  onCheck?: (correct: boolean) => void; // fires after each Check press
  onUiClick?: () => void; // fires on chevron, explore, show-solution clicks
}

interface PartView {
  part: FRQPart;
  solved: boolean;
  input: HTMLInputElement | null; // symbolic/numeric
  choiceInputs: HTMLInputElement[]; // choice radios
  status: HTMLElement;
  reveal: HTMLElement;
  item: HTMLElement; // the accordion item (carries the locked/open state)
}

export class FRQPanel {
  readonly el: HTMLElement;
  private frq: FRQ | null = null;
  private givens: Given[] = [];
  private partsHost: HTMLElement;
  private givensHost: HTMLElement;
  private scenario: HTMLElement;
  private views: PartView[] = [];
  private exploreOn = false;
  private confirmStatus: HTMLElement;
  private confirmText: HTMLElement;
  private explore: HTMLButtonElement;
  private chev: HTMLButtonElement;
  // Question / Build tabs and the Build-tab content.
  private qTab!: HTMLButtonElement;
  private bTab!: HTMLButtonElement;
  private buildTarget: BuildTarget | null = null;
  private buildLede!: HTMLElement;
  private buildEq!: HTMLElement;
  private buildTriple!: HTMLElement;
  private buildPill!: HTMLElement;
  private buildRowVals: Record<string, HTMLElement> = {};
  private hint = '';
  private opts: FRQPanelOpts;

  constructor(opts: FRQPanelOpts) {
    this.opts = opts;
    this.el = document.createElement('section');
    this.el.className = 'rc-root rc-frq rc-card';
    this.el.dataset['collapsed'] = 'false';
    this.el.setAttribute('aria-label', 'Physics question');

    // --- card head: doc icon + title + total-points badge + chevron -----
    const head = document.createElement('div');
    head.className = 'rc-card__head';
    head.append(svg(IC_DOC));
    const title = document.createElement('h2');
    title.textContent = 'Free-Response';
    this.chev = document.createElement('button');
    this.chev.type = 'button';
    this.chev.className = 'rc-card__chev';
    this.chev.setAttribute('aria-label', 'Collapse free-response');
    this.chev.setAttribute('aria-expanded', 'true');
    this.chev.append(svg(IC_CHEVRON, '2.6'));
    head.append(title, this.chev);
    head.addEventListener('click', () => this.toggle());

    // --- Question / Build tabs (Build unlocks once every part is solved) ---
    const tabs = document.createElement('div');
    tabs.className = 'rc-frq__tabs';
    this.qTab = document.createElement('button');
    this.qTab.type = 'button';
    this.qTab.className = 'rc-frq__tab rc-frq__tab--on';
    this.qTab.textContent = 'Question';
    this.qTab.addEventListener('click', () => this.selectTab('question', true));
    this.bTab = document.createElement('button');
    this.bTab.type = 'button';
    this.bTab.className = 'rc-frq__tab';
    this.bTab.textContent = 'Set & Confirm';
    this.bTab.disabled = true;
    this.bTab.addEventListener('click', () => this.selectTab('build', true));
    tabs.append(this.qTab, this.bTab);

    // --- card body: quiz column built below into Question / Build panes --
    this.scenario = document.createElement('p');
    this.scenario.className = 'rc-frq__scenario';

    // Givens block: a compact header ("Givens" + an Explore toggle docked on
    // the right, beside what it controls) over the lime pills. The toggle used
    // to be an orphaned control row above the scenario, wasting the top of the
    // panel; here it lives with the variables it explores.
    const givensBlock = document.createElement('div');
    givensBlock.className = 'rc-frq__givensblock';
    const givensHead = document.createElement('div');
    givensHead.className = 'rc-frq__givenshead';
    const givensLabel = document.createElement('span');
    givensLabel.className = 'rc-frq__givenslabel';
    givensLabel.textContent = 'Givens';
    this.explore = document.createElement('button');
    this.explore.className = 'rc-frq__explore';
    this.explore.type = 'button';
    this.explore.textContent = 'What if…?';
    this.explore.title =
      'Change a fixed value and watch every answer and the geometry react';
    this.explore.addEventListener('click', () => this.toggleExplore());
    givensHead.append(givensLabel, this.explore);

    this.givensHost = document.createElement('div');
    this.givensHost.className = 'rc-frq__givens';
    givensBlock.append(givensHead, this.givensHost);

    this.partsHost = document.createElement('div');
    this.partsHost.className = 'rc-frq__parts rc-frq__acc';

    // Confirm status as the mock's .note box (info icon + dashed box). The
    // text node is separate so the icon survives setConfirm()'s innerHTML.
    this.confirmStatus = document.createElement('div');
    this.confirmStatus.className = 'rc-frq__confirm';
    this.confirmStatus.dataset['state'] = 'pending';
    this.confirmStatus.append(svg(IC_INFO));
    this.confirmText = document.createElement('span');
    this.confirmText.className = 'rc-frq__confirmtext';
    this.confirmStatus.append(this.confirmText);

    // Question pane: scenario, givens, the part accordion, confirm.
    const qpane = document.createElement('div');
    qpane.className = 'rc-frq__qpane';
    qpane.append(
      this.scenario, givensBlock, this.partsHost,
      this.confirmStatus,
    );

    // Build pane: revealed once every part is solved. Turns the derivation into
    // the concrete numbers to build against — the independent variable, the
    // dependent variable, and the value the equation predicts — with a live
    // match pill. Populated by setBuildTarget / updateBuild from the app.
    const bpane = document.createElement('div');
    bpane.className = 'rc-frq__bpane';
    const buildWrap = document.createElement('div');
    buildWrap.className = 'rc-frq__buildwrap';
    this.buildLede = document.createElement('p');
    this.buildLede.className = 'rc-frq__buildlede';
    this.buildEq = document.createElement('div');
    this.buildEq.className = 'rc-frq__eqline';
    this.buildTriple = document.createElement('div');
    this.buildTriple.className = 'rc-frq__triple';
    this.buildPill = document.createElement('span');
    this.buildPill.className = 'rc-frq__matchpill';
    buildWrap.append(this.buildLede, this.buildEq, this.buildTriple, this.buildPill);
    bpane.append(buildWrap);

    const inner = document.createElement('div');
    inner.className = 'rc-frq__inner';
    inner.append(qpane, bpane);

    const body = document.createElement('div');
    body.className = 'rc-card__body rc-frq__body';
    body.append(tabs, inner);

    const wrap = document.createElement('div');
    wrap.className = 'rc-card__bodywrap';
    const clip = document.createElement('div');
    clip.className = 'rc-card__clip';
    clip.append(body);
    wrap.append(clip);
    this.el.append(head, wrap);
    this.el.dataset['tab'] = 'question';
  }

  private toggle(): void {
    this.opts.onUiClick?.();
    const collapsed = this.el.dataset['collapsed'] === 'true';
    this.el.dataset['collapsed'] = String(!collapsed);
    this.chev.setAttribute('aria-expanded', String(collapsed));
  }

  setFRQ(frq: FRQ, hint = ''): void {
    this.frq = frq;
    this.hint = hint;
    this.givens = frq.givens.map((g) => ({ ...g })); // local mutable copy for Explore
    // The What-if toggle only governs SECONDARY editable givens; the primary
    // design-variable always shows its slider, so hide the toggle when there are
    // no secondary editable givens.
    this.explore.hidden = !this.givens.some((g) => g.editable && !g.variable);
    this.scenario.innerHTML = renderMixed(frq.scenario);
    this.selectTab('question'); // start on the question; Build re-locks until solved
    this.renderGivens();
    this.renderParts();
    this.applyReveal(); // lock all but part (a); relock the Build tab
    this.confirmStatus.dataset['state'] = 'pending';
    this.confirmText.innerHTML = renderMixed(
      'Build the track, then Test Ride — the simulation will confirm your derivation.',
    );
    this.opts.onSolvedChange(false);
  }

  // Progressive reveal: the student sees only part (a) at first; each solved
  // part unlocks the next, and once all are solved the Build tab unlocks. The
  // frontier is the first unsolved part — everything up to and including it is
  // interactable, the rest are locked. Re-applies state without rebuilding the
  // DOM, so solved parts keep their Correct status and shown solutions.
  private applyReveal(): void {
    let solved = 0;
    while (solved < this.views.length && this.views[solved]!.solved) solved++;
    const unlocked = Math.min(this.views.length, solved + 1);
    this.views.forEach((v, i) => {
      const locked = i >= unlocked;
      v.item.dataset['locked'] = String(locked);
      if (locked) v.item.dataset['open'] = 'false';
    });
    // Unlock the Build tab once every part is solved, and slide into it so the
    // "now build it" numbers are the natural next step after the derivation.
    const allSolved = this.views.length > 0 && solved >= this.views.length;
    this.bTab.disabled = !allSolved;
    if (allSolved && this.el.dataset['tab'] !== 'build') this.selectTab('build');
  }

  // Switch between the Question and Build tabs. `user` true plays the UI click
  // and is set by the tab buttons; the auto-switch on full solve passes false.
  private selectTab(name: 'question' | 'build', user = false): void {
    if (name === 'build' && this.bTab.disabled) return;
    if (user) this.opts.onUiClick?.();
    this.el.dataset['tab'] = name;
    this.qTab.classList.toggle('rc-frq__tab--on', name === 'question');
    this.bTab.classList.toggle('rc-frq__tab--on', name === 'build');
  }

  private renderGivens(): void {
    this.givensHost.replaceChildren();
    for (const g of this.givens) {
      // One clean row per given: a symbol badge on the left, the meaning in prose
      // (sans, wraps freely), and the value on the right in mono. Constants read
      // green and show their value; design variables read coral and show a quiet
      // "you set" tag instead (the color + tag say the student chooses it, so the
      // verbose "— you set this" label suffix is stripped). In Explore mode,
      // editable givens grow a slider and show the live value.
      const row = document.createElement('div');
      row.className = 'rc-frq__given';
      if (g.variable) row.dataset['variable'] = 'true';
      row.title = g.label;

      const sym = document.createElement('span');
      sym.className = 'rc-frq__givensym';
      sym.innerHTML = tex(symTex(g.sym));

      const desc = document.createElement('span');
      desc.className = 'rc-frq__givendesc';
      desc.textContent = cleanGivenLabel(g.label);

      const val = document.createElement('span');
      val.className = 'rc-frq__givenval';
      row.append(sym, desc, val);

      // The PRIMARY design variable (editable AND variable) is the level's main
      // control — the launch tower / spring compression / slope steepness — so it
      // always shows a slider, no toggle needed (undiscoverable controls were the
      // top usability complaint). Secondary editable givens (a what-if R, μ, L, b)
      // only grow a slider when the "What if…?" toggle is on.
      const primaryKnob = g.editable && !!g.variable;
      const showSlider = primaryKnob || (this.exploreOn && g.editable);
      if (showSlider) {
        const showVal = (): void => {
          val.textContent = fmtVal(g.value, g.unit);
        };
        showVal();
        if (primaryKnob) {
          val.classList.add('rc-frq__givenval--knob');
          row.dataset['knob'] = 'true';
        }
        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'rc-frq__slider';
        slider.min = String(g.range[0]);
        slider.max = String(g.range[1]);
        const step = sliderStep(g.range);
        slider.step = String(step);
        slider.value = String(g.value);
        slider.addEventListener('input', () => {
          // Snap to the display precision so what the student SEES equals what the
          // grader uses — no "set x to 0.5 but the slider is really 0.505" trap.
          g.value = Math.round(Number(slider.value) / step) * step;
          g.value = Math.round(g.value * 1000) / 1000;
          showVal();
          this.refreshSolutions();
          this.opts.onGivenChange(g.sym, g.value);
        });
        row.append(slider);
      } else if (g.variable) {
        val.classList.add('rc-frq__givenval--set');
        val.textContent = 'you set';
      } else {
        val.textContent = fmtVal(g.value, g.unit);
      }

      this.givensHost.append(row);
    }
  }

  private renderParts(): void {
    this.partsHost.replaceChildren();
    this.views = [];
    if (!this.frq) return;
    this.frq.parts.forEach((part, idx) => {
      // Accordion item: a bar (coral letter tag + prompt + points + chevron)
      // over a collapsible panel holding the answer field/choices and checks.
      // One part is open at a time — the panel stays compact in its corner.
      const item = document.createElement('div');
      item.className = 'rc-frq__accitem';
      item.dataset['open'] = idx === 0 ? 'true' : 'false';

      const bar = document.createElement('button');
      bar.type = 'button';
      bar.className = 'rc-frq__accbar';
      const tag = document.createElement('span');
      tag.className = 'rc-frq__parttag';
      tag.textContent = part.id;
      const lbl = document.createElement('span');
      lbl.className = 'rc-frq__acclbl';
      lbl.innerHTML = renderMixed(part.prompt); // one-line closed, full when open
      // Locked parts hide their prompt behind this placeholder until the prior
      // part is solved, so the question reveals one step at a time.
      const lockLbl = document.createElement('span');
      lockLbl.className = 'rc-frq__acclocklbl';
      lockLbl.textContent =
        idx === 0 ? 'Locked' : `Solve part (${this.frq!.parts[idx - 1]!.id}) to unlock`;
      const accChev = svg(IC_CHEVRON, '2.6');
      accChev.classList.add('rc-frq__accchev');
      const lockIcon = svg(IC_LOCK, '2');
      lockIcon.classList.add('rc-frq__acclockicon');
      bar.append(tag, lbl, lockLbl, accChev, lockIcon);
      bar.addEventListener('click', () => this.togglePart(item));

      const panel = document.createElement('div');
      panel.className = 'rc-frq__accpanel';
      const panelClip = document.createElement('div');
      const inner = document.createElement('div');
      inner.className = 'rc-frq__accinner';

      const status = document.createElement('div');
      status.className = 'rc-frq__partstatus';
      const reveal = document.createElement('div');
      reveal.className = 'rc-frq__reveal';
      reveal.hidden = true;

      const view: PartView = { part, solved: false, input: null, choiceInputs: [], status, reveal, item };

      if (part.kind === 'choice') {
        const opts = document.createElement('div');
        opts.className = 'rc-frq__choices';
        (part.choices ?? []).forEach((c, i) => {
          const label = document.createElement('label');
          label.className = 'rc-frq__choice';
          const radio = document.createElement('input');
          radio.type = 'radio';
          radio.name = `frq-${part.id}`;
          radio.value = String(i);
          const fauxRadio = document.createElement('span');
          fauxRadio.className = 'rc-frq__radio';
          const txt = document.createElement('span');
          txt.className = 'rc-frq__choicetxt';
          txt.innerHTML = renderMixed(c);
          label.append(radio, fauxRadio, txt);
          opts.append(label);
          view.choiceInputs.push(radio);
        });
        inner.append(opts);
      } else {
        // Mock .field — uppercase mono label + input w/ inset shadow; numeric
        // parts get a unit suffix in a relative wrap.
        const numeric = part.kind === 'numeric';
        const field = document.createElement('div');
        field.className = numeric ? 'rc-frq__field rc-frq__field--unit' : 'rc-frq__field';
        const label = document.createElement('label');
        label.className = 'rc-frq__fieldlabel';
        label.textContent = numeric
          ? 'Answer — numeric'
          : `Answer — ${part.id}`;
        const wrapEl = document.createElement('div');
        wrapEl.className = 'rc-frq__fieldwrap';
        const input = document.createElement('input');
        input.type = numeric ? 'number' : 'text';
        input.className = 'rc-frq__input';
        input.placeholder =
          part.kind === 'symbolic'
            ? (part.sampleHint ? `expression ${part.sampleHint}` : 'expression, e.g. sqrt(2gh)')
            : (numeric ? '0.0' : 'number');
        const labelId = `frq-${part.id}-label`;
        label.id = labelId;
        input.setAttribute('aria-labelledby', labelId);
        input.addEventListener('keydown', (e) => {
          if (e.key === 'Enter') this.checkOne(view);
        });
        wrapEl.append(input);
        if (numeric && part.unit) {
          const unit = document.createElement('span');
          unit.className = 'rc-frq__unit';
          unit.textContent = part.unit;
          wrapEl.append(unit);
        }
        field.append(label, wrapEl);

        // Symbolic answers are typed as plain ASCII (sqrt(), ^, and implicit
        // products like 2gh). The intro teaches the notation, so the field stays
        // uncluttered and carries only a live "reads as" KaTeX preview: the
        // expression forms as the student types, and a mistyped bracket shows a
        // hint before they hit Check.
        if (part.kind === 'symbolic') {
          const preview = document.createElement('div');
          preview.className = 'rc-frq__preview';
          preview.hidden = true;
          const varNames = this.givens.map((g) => g.sym);
          const updatePreview = (): void => {
            const val = input.value.trim();
            if (!val) {
              preview.hidden = true;
              return;
            }
            preview.hidden = false;
            try {
              const latex = exprToLatex(val, varNames);
              preview.classList.remove('rc-frq__preview--bad');
              preview.innerHTML =
                '<span class="rc-frq__previewcap">reads as</span>' + tex(latex);
            } catch {
              preview.classList.add('rc-frq__preview--bad');
              preview.textContent =
                'Can’t read that yet — check your symbols and brackets.';
            }
          };
          input.addEventListener('input', updatePreview);
          field.append(preview);
        }

        view.input = input;
        inner.append(field);
      }

      const btns = document.createElement('div');
      btns.className = 'rc-frq__btns';
      const check = document.createElement('button');
      check.type = 'button';
      check.className = 'gate-btn';
      check.textContent = 'Check';
      check.addEventListener('click', () => this.checkOne(view));
      const show = document.createElement('button');
      show.type = 'button';
      show.className = 'rc-frq__showsol';
      show.textContent = 'Show solution';
      show.addEventListener('click', () => this.showSolution(view));
      // Dev-only shortcut: mark this part solved (filling the right answer where
      // it is a single value) and cascade the reveal to the next part.
      const dbg = document.createElement('button');
      dbg.type = 'button';
      dbg.className = 'rc-frq__debug';
      dbg.textContent = 'Debug: solve';
      dbg.title = 'Dev only — mark this part solved and reveal the next';
      dbg.addEventListener('click', () => this.debugSolve(view));
      btns.append(check, show, dbg);

      inner.append(btns, status, reveal);
      panelClip.append(inner);
      panel.append(panelClip);
      item.append(bar, panel);
      this.partsHost.append(item);
      this.views.push(view);
    });
  }

  // Single-open accordion: open the clicked part, collapse the rest. Locked
  // parts don't open — they reveal as earlier parts are solved.
  private togglePart(item: HTMLElement): void {
    if (item.dataset['locked'] === 'true') return;
    const open = item.dataset['open'] === 'true';
    this.partsHost
      .querySelectorAll<HTMLElement>('.rc-frq__accitem')
      .forEach((i) => (i.dataset['open'] = 'false'));
    item.dataset['open'] = String(!open);
  }

  private currentAnswer(view: PartView): string | number | null {
    if (view.part.kind === 'choice') {
      const sel = view.choiceInputs.findIndex((r) => r.checked);
      return sel < 0 ? null : sel;
    }
    return view.input?.value ?? null;
  }

  private checkOne(view: PartView): void {
    const ans = this.currentAnswer(view);
    if (ans === null || ans === '') {
      view.status.textContent = 'Enter an answer first.';
      view.status.dataset['kind'] = 'info';
      return;
    }
    const ok = checkPart(view.part, ans, this.givens);
    this.opts.onCheck?.(ok);
    if (ok) {
      this.finishSolve(view, 'Correct.');
    } else {
      view.solved = false;
      view.status.textContent = 'Not yet — check your work.';
      view.status.dataset['kind'] = 'fail';
      this.opts.onSolvedChange(this.allSolved());
    }
  }

  // Dev shortcut: force a part to its solved state without grading. Reflects the
  // answer in the field where it is a single value (choice radio, numeric value);
  // symbolic parts just reveal the worked solution. Cascades like a real solve.
  private debugSolve(view: PartView): void {
    const part = view.part;
    if (part.kind === 'choice' && part.correct !== undefined) {
      view.choiceInputs.forEach((r, i) => (r.checked = i === part.correct));
    } else if (part.kind === 'numeric' && part.canonical && view.input) {
      view.input.value = round(part.canonical(givensEnv(this.givens)));
    }
    this.finishSolve(view, 'Solved (debug).');
  }

  // Shared post-solve cascade: mark solved, reveal the worked solution, unlock
  // and slide open the next part, and report the new all-solved state. Used by a
  // correct Check and by the debug solve.
  private finishSolve(view: PartView, statusText: string): void {
    view.solved = true;
    view.status.textContent = statusText;
    view.status.dataset['kind'] = 'ok';
    if (view.part.solution) this.showSolution(view);
    this.applyReveal();
    const next = this.views.findIndex((v) => !v.solved);
    if (next >= 0) this.togglePartOpen(this.views[next]!.item);
    this.opts.onSolvedChange(this.allSolved());
  }

  // Open one part (collapse the rest) without the click-toggle semantics, used
  // when a solved part auto-advances to the next.
  private togglePartOpen(item: HTMLElement): void {
    if (item.dataset['locked'] === 'true') return;
    this.partsHost
      .querySelectorAll<HTMLElement>('.rc-frq__accitem')
      .forEach((i) => (i.dataset['open'] = 'false'));
    item.dataset['open'] = 'true';
  }

  private showSolution(view: PartView): void {
    if (!view.part.solution) return;
    this.opts.onUiClick?.();
    view.reveal.hidden = false;
    view.reveal.innerHTML = '<b>Solution.</b> ' + renderMixed(view.part.solution);
  }

  // Re-render the solution reveals against the current given values (Explore).
  private refreshSolutions(): void {
    for (const view of this.views) {
      if (!view.reveal.hidden && view.part.solution) this.showSolution(view);
    }
  }

  private allSolved(): boolean {
    return this.views.length > 0 && this.views.every((v) => v.solved);
  }

  private toggleExplore(): void {
    this.opts.onUiClick?.();
    this.exploreOn = !this.exploreOn;
    this.el.classList.toggle('rc-frq--explore', this.exploreOn);
    // Turning Explore OFF resets every SECONDARY editable given back to its
    // level default (the primary knob — `editable && variable` — is preserved;
    // it's the main design slider and is always live). For each reset, fire
    // the cascade so the geometry, characterization, label, and worked
    // solutions all snap back to the canonical scenario.
    if (!this.exploreOn && this.frq) {
      for (const def of this.frq.givens) {
        if (!def.editable || def.variable) continue;
        const live = this.givens.find((g) => g.sym === def.sym);
        if (!live || live.value === def.value) continue;
        live.value = def.value;
        this.opts.onGivenChange(def.sym, def.value);
      }
      this.refreshSolutions();
    }
    this.renderGivens();
  }

  // Current given values (for the app to seed the build geometry / confirm).
  givenValues(): Record<string, number> {
    return givensEnv(this.givens);
  }

  // The live given objects (values reflect the student's slider settings). The
  // app evaluates the confirm against these so a knob set away from its default
  // confirms against what the student actually built.
  liveGivens(): Given[] {
    return this.givens;
  }

  // External set: a 3D drag-handle gizmo dragged the value, so the panel must
  // catch up. Updates the matching given (snapped to the slider step so what the
  // student SEES equals what the grader uses), moves the slider thumb, and
  // refreshes any open worked solutions. Does NOT fire onGivenChange — the
  // caller has already routed the geometry update directly, so firing here
  // would double-recompile.
  setGivenValue(sym: string, v: number): void {
    const g = this.givens.find((x) => x.sym === sym);
    if (!g) return;
    const step = sliderStep(g.range);
    let snapped = Math.round(v / step) * step;
    snapped = Math.max(g.range[0], Math.min(g.range[1], snapped));
    snapped = Math.round(snapped * 1000) / 1000;
    if (snapped === g.value) return;
    g.value = snapped;
    // Re-skin the matching row's value text + slider thumb without rebuilding
    // the whole givens block (rebuilding would lose focus and feel jittery).
    const rows = this.givensHost.querySelectorAll<HTMLElement>('.rc-frq__given');
    const idx = this.givens.findIndex((x) => x.sym === sym);
    const row = rows[idx];
    if (row) {
      const valEl = row.querySelector<HTMLElement>('.rc-frq__givenval');
      if (valEl && !valEl.classList.contains('rc-frq__givenval--set'))
        valEl.textContent = fmtVal(g.value, g.unit);
      const slider = row.querySelector<HTMLInputElement>('.rc-frq__slider');
      if (slider) slider.value = String(g.value);
    }
    this.refreshSolutions();
  }

  // Install this level's Build-tab spec: the equation line, the lede, and the
  // independent/dependent/equation rows (values filled live by updateBuild).
  setBuildTarget(target: BuildTarget | null): void {
    this.buildTarget = target;
    this.buildRowVals = {};
    this.buildTriple.replaceChildren();
    this.buildPill.textContent = '';
    this.buildPill.className = 'rc-frq__matchpill';
    if (!target) {
      this.buildLede.textContent = '';
      this.buildEq.innerHTML = '';
      return;
    }
    this.buildLede.innerHTML = subify(target.lede);
    this.buildEq.innerHTML = tex(target.equationTex);
    for (const row of target.rows) {
      const r = document.createElement('div');
      r.className = `rc-frq__trip rc-frq__trip--${row.role}`;
      const left = document.createElement('div');
      const k = document.createElement('div');
      k.className = 'rc-frq__tripk';
      k.innerHTML = subify(row.label);
      const sub = document.createElement('div');
      sub.className = 'rc-frq__tripsub';
      sub.innerHTML = subify(row.sub);
      left.append(k, sub);
      const val = document.createElement('div');
      val.className = 'rc-frq__tripval';
      val.textContent = '—';
      r.append(left, val);
      this.buildTriple.append(r);
      this.buildRowVals[row.id] = val;
    }
  }

  // Refresh the Build tab's live values + match pill from the current build.
  updateBuild(ctx: BuildCtx): void {
    if (!this.buildTarget) return;
    const vals: Record<string, number> = {};
    for (const row of this.buildTarget.rows) {
      const x = row.value(ctx);
      vals[row.id] = x;
      const el = this.buildRowVals[row.id];
      if (el) el.textContent = `${round(x)} ${row.unit}`;
    }
    const m = this.buildTarget.match;
    const built = vals[m.builtId] ?? 0;
    const target = vals[m.targetId] ?? 0;
    const diff = built - target;
    let ok: boolean;
    let msg: string;
    if (m.mode === 'atLeast') {
      ok = built >= target - m.tol;
      msg = ok
        ? `clears by ${round(Math.max(0, diff))} ${m.unit}`
        : `${round(-diff)} ${m.unit} short — build more`;
    } else {
      ok = Math.abs(diff) <= m.tol;
      msg = ok
        ? 'on target'
        : diff < 0
          ? `${round(-diff)} ${m.unit} short`
          : `${round(diff)} ${m.unit} over`;
    }
    this.buildPill.textContent = msg;
    this.buildPill.className = `rc-frq__matchpill rc-frq__matchpill--${ok ? 'ok' : 'off'}`;
  }

  setConfirm(met: boolean, expected: number, measured: number, unit = 'm/s'): void {
    this.confirmStatus.dataset['state'] = met ? 'ok' : 'fail';
    this.confirmText.innerHTML = renderMixed(
      met
        ? `Confirmed. Your derivation predicted $${round(expected)}\\ \\mathrm{${unit}}$ and the cart measured $${round(measured)}\\ \\mathrm{${unit}}$.`
        : `Off target. You predicted $${round(expected)}\\ \\mathrm{${unit}}$ but the cart measured $${round(measured)}\\ \\mathrm{${unit}}$ — adjust the build.`,
    );
  }

}

function round(x: number): string {
  return (Math.round(x * 100) / 100).toString();
}

// A given's value as plain mono text ("26 m", "9.8 m/s²") — not KaTeX. Keeps the
// numbers in JetBrains Mono (scheme B), consistent with the Physics Lab readouts,
// instead of pulling in the serif math font for a simple value. Caret exponents
// in the unit become real superscripts.
function fmtVal(value: number, unit: string): string {
  const u = unit.replace(/\^2/g, '²').replace(/\^3/g, '³');
  return u ? `${round(value)} ${u}` : round(value);
}

// A clean slider step for a given's range, so the thumb lands on tidy values
// AND on the value the FRQ derives the student to set. Step 0.5 was snapping
// L3's derived h = 8.10 to 8.5 (which gives v_exit = 10.38, outside the
// speed-gate tolerance of 10.0 ± 0.3) — the student would derive the right
// answer and STILL lose. Bumped medium spans to step 0.1 so any FRQ-derived
// number with 1-decimal precision actually lands on the slider. Very small
// spans (spring compression x ∈ [0.1, 0.8]) get 0.005 because the spring
// constant amplifies x → v dramatically (Δv = Δx·√(k/m) ≈ 28·Δx for k=800):
// step 0.01 maps to Δv ≈ 0.28 m/s, almost the entire gate tolerance, so the
// slider would lock to a single winning position. 0.005 cuts that in half.
function sliderStep(range: [number, number]): number {
  const span = range[1] - range[0];
  if (span <= 1) return 0.005;
  if (span <= 30) return 0.1;
  return 0.5;
}

// Strip the redundant "— you set this…" suffix from a design-variable's label.
// The coral row + the "you set" tag already say the student chooses it, so the
// trailing phrase (and its longer "…by how high you build the drop" variants) is
// pure clutter in the compact panel. The full label survives on the row's title.
function cleanGivenLabel(s: string): string {
  return s.replace(/\s*[—–-]\s*you set\b.*$/i, '').trim();
}

// Render short variable subscripts in a plain label: "v_term", "x_min", "v_0"
// become "v<sub>term</sub>" etc., so the Build-tab keys show a proper subscript
// instead of a literal underscore. Only the short token after "_" is lowered —
// the rule keeps subscripts compact, not full descriptive words.
function subify(s: string): string {
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/_\{([^}]+)\}|_([A-Za-z0-9]+)/g, (_m, braced, bare) => `<sub>${braced ?? bare}</sub>`);
}

// Map a parser-legal given symbol to its LaTeX display form so subscripts render
// in the givens pills: 'y0' → 'y_{0}', 'vg' → 'v_{g}', 'v_out' → 'v_{out}'. Greek
// names ('mu') and plain single letters pass through. Display-only — the raw sym
// stays the grading/identifier token, so answers and env lookups are untouched.
function symTex(sym: string): string {
  if (sym === 'mu') return '\\mu'; // friction coefficient → Greek μ, matching the scenario
  if (sym.includes('_')) return sym.replace(/_(\w+)/g, '_{$1}');
  const digit = /^([A-Za-z])(\d+)$/.exec(sym); // letter + digit suffix → subscript
  if (digit) return `${digit[1]}_{${digit[2]}}`;
  if (sym === 'vg') return 'v_{g}';
  return sym;
}
