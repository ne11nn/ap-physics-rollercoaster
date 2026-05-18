import type { PredictGateSpec } from '../levels/types';

// A predict gate makes the student commit to an expected kinetic energy at a
// checkpoint *before* the run. After the run, reveal() shows the prediction
// against the simulated truth so the misconception surfaces explicitly.
export class PredictGate {
  readonly el: HTMLElement;
  private input: HTMLInputElement;
  private result: HTMLDivElement;
  private predicted: number | null = null;
  private submitted = false;

  constructor(spec: PredictGateSpec, onSubmit: (predictedKE: number) => void) {
    this.el = document.createElement('div');
    this.el.className = 'gate predict-gate';

    const prompt = document.createElement('div');
    prompt.className = 'gate-prompt';
    prompt.textContent = spec.prompt;
    this.el.append(prompt);

    const row = document.createElement('div');
    row.className = 'gate-row';

    this.input = document.createElement('input');
    this.input.type = 'number';
    this.input.className = 'gate-input';
    this.input.placeholder = 'predicted KE (J)';
    this.input.step = 'any';
    this.input.min = '0';

    const submitBtn = document.createElement('button');
    submitBtn.className = 'gate-btn';
    submitBtn.textContent = 'Submit';

    row.append(this.input, submitBtn);
    this.el.append(row);

    this.result = document.createElement('div');
    this.result.className = 'gate-result info';
    this.el.append(this.result);

    const submit = () => {
      if (this.submitted) return;
      const value = Number(this.input.value);
      if (this.input.value.trim() === '' || !Number.isFinite(value)) {
        this.setResult('Enter a numeric prediction in Joules.', 'info');
        return;
      }
      this.predicted = value;
      this.submitted = true;
      this.input.disabled = true;
      submitBtn.disabled = true;
      this.setResult(
        `Prediction locked: ${fmtJ(value)}. Run the simulation to compare.`,
        'info',
      );
      onSubmit(value);
    };

    submitBtn.addEventListener('click', submit);
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
  }

  // Show the predicted-vs-actual comparison once the run has produced a real
  // KE at the checkpoint.
  reveal(actualKE: number): void {
    if (this.predicted === null) {
      this.setResult(
        `Actual KE at checkpoint: ${fmtJ(actualKE)} (no prediction submitted).`,
        'info',
      );
      return;
    }
    const delta = actualKE - this.predicted;
    const sign = delta >= 0 ? '+' : '−';
    const pct =
      Math.abs(actualKE) < 1e-9
        ? this.predicted === 0
          ? 0
          : Infinity
        : (Math.abs(delta) / Math.abs(actualKE)) * 100;
    const pctText = Number.isFinite(pct) ? `${pct.toFixed(1)}%` : 'n/a';
    const kind = pct <= 10 ? 'ok' : 'fail';
    this.setResult(
      `Predicted ${fmtJ(this.predicted)} · Actual ${fmtJ(actualKE)} · ` +
        `Δ ${sign}${fmtJ(Math.abs(delta))} (${pctText} off)`,
      kind,
    );
  }

  private setResult(text: string, kind: 'ok' | 'fail' | 'info'): void {
    this.result.className = `gate-result ${kind}`;
    this.result.textContent = text;
  }
}

function fmtJ(j: number): string {
  const abs = Math.abs(j);
  if (abs !== 0 && (abs >= 1e5 || abs < 1e-2)) {
    return `${j.toExponential(2)} J`;
  }
  return `${j.toFixed(2)} J`;
}
