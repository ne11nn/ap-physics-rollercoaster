import type { SymbolicGateSpec } from '../levels/types';
import { equivalent } from './numericEquiv';

// A symbolic gate forces the student to derive a formula instead of guessing
// with sliders. The student's expression is checked by numeric equivalence
// against the canonical answer — the answer itself is never revealed.
export class SymbolicGate {
  readonly el: HTMLElement;
  private input: HTMLInputElement;
  private result: HTMLDivElement;
  private passed = false;

  constructor(spec: SymbolicGateSpec, onPass: () => void) {
    this.el = document.createElement('div');
    this.el.className = 'gate symbolic-gate';

    const prompt = document.createElement('div');
    prompt.className = 'gate-prompt';
    prompt.textContent = spec.prompt;
    this.el.append(prompt);

    const hint = document.createElement('div');
    hint.className = 'gate-hint';
    hint.textContent = spec.sampleHint;
    this.el.append(hint);

    const row = document.createElement('div');
    row.className = 'gate-row';

    this.input = document.createElement('input');
    this.input.type = 'text';
    this.input.className = 'gate-input';
    this.input.placeholder = 'enter your derived expression';
    this.input.spellcheck = false;
    this.input.autocomplete = 'off';

    const checkBtn = document.createElement('button');
    checkBtn.className = 'gate-btn';
    checkBtn.textContent = 'Check';

    row.append(this.input, checkBtn);
    this.el.append(row);

    this.result = document.createElement('div');
    this.result.className = 'gate-result info';
    this.el.append(this.result);

    const submit = () => {
      if (this.passed) return;
      const expr = this.input.value.trim();
      if (expr.length === 0) {
        this.setResult('Enter an expression to check.', 'info');
        return;
      }
      const ok = equivalent(expr, spec.canonical, spec.vars);
      if (ok) {
        this.passed = true;
        this.input.disabled = true;
        checkBtn.disabled = true;
        this.setResult('Correct — derivation accepted.', 'ok');
        onPass();
      } else {
        this.setResult(
          'Not equivalent — try again. Re-derive from the physics; check your algebra.',
          'fail',
        );
      }
    };

    checkBtn.addEventListener('click', submit);
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
  }

  private setResult(text: string, kind: 'ok' | 'fail' | 'info'): void {
    this.result.className = `gate-result ${kind}`;
    this.result.textContent = text;
  }
}
