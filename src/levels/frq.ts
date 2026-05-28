import { equivalent } from '../ui/numericEquiv';

// A symbolic given: a named variable with a current value and a range used both
// for the Explore-mode slider and for the symbolic-equivalence sampler.
export interface Given {
  sym: string; // 'R','m','k','mu','b','V','s','h','x',... (single-token, parser-legal)
  label: string;
  unit: string;
  value: number;
  range: [number, number];
  editable: boolean; // can the student drag it in Explore mode?
  // A DESIGN VARIABLE the student controls by where they build (e.g. L1's lip
  // height H and gap D), as opposed to a fixed constant. Rendered as a bare
  // symbol + label (no "= value"), since the question asks for a relationship
  // among these, not a plug-in value. `value`/`range` are still used to sample
  // the symbolic grader. Display-only — does not affect grading.
  variable?: boolean;
}

export type FRQPartKind = 'symbolic' | 'numeric' | 'choice';

// One part of an FRQ (a, b, c, ...). `canonical` is the answer as a function of
// the givens' env: symbolic parts grade the typed expression against it for any
// sampled values; numeric parts grade the typed number against canonical(env)
// evaluated at the level's actual given values.
export interface FRQPart {
  id: string;
  kind: FRQPartKind;
  prompt: string; // LaTeX-bearing prose (rendered with renderMixed)
  points: number;
  solution?: string; // worked-solution reveal (LaTeX-bearing)
  // symbolic + numeric:
  canonical?: (env: Record<string, number>) => number;
  sampleHint?: string; // e.g. 'in terms of g, h, R'
  // numeric only:
  tolerance?: number;
  unit?: string;
  // choice only:
  choices?: string[];
  correct?: number;
}

// Ties a derived part to a simulation measurement so a correct build CONFIRMS
// the student's derivation. `canonical` is evaluated with the level's givens
// PLUS any run-supplied extras (e.g. the actual build release height as `h`).
export interface ConfirmSpec {
  partId: string;
  measure: 'speed-at-gate' | 'final-velocity' | 'clear-gap';
  gateId?: string;
  canonical: (env: Record<string, number>) => number;
  tolerance: number;
}

export interface FRQ {
  scenario: string; // LaTeX-bearing prose with the diagram description
  givens: Given[];
  freeVar?: string; // the build-controlled symbol (e.g. release height 'h')
  parts: FRQPart[];
  confirm?: ConfirmSpec;
}

// The single source of truth for how a given's range maps to a slider/drag
// step. EVERY UI surface that lets the student modify a given — the FRQ-panel
// slider AND the 3D drag-handle gizmo — snaps with this exact function, so a
// value reachable on one is reachable on the other. Drift between the two has
// burned us before: L4's drag handle used to snap at 0.05 while the panel
// slider used 0.005, putting ZERO drag positions inside the win window.
//
// Very small spans (≤ 1, e.g. spring compression x ∈ [0.1, 0.8]) get 0.005
// because high-amplification knobs (k=800 amplifies Δx → Δv ≈ 28·Δx) map step
// 0.01 to almost the entire gate tolerance. Medium spans get 0.1 so any FRQ-
// derived 1-decimal number lands on the slider (L3's h=8.10). Large spans get
// 0.5 because finer granularity would feel jittery on long sliders.
export function sliderStep(range: [number, number]): number {
  const span = range[1] - range[0];
  if (span <= 1) return 0.005;
  if (span <= 30) return 0.1;
  return 0.5;
}

// Decimal places to render a step-snapped value WITHOUT losing the step's
// information. step 0.005 ⇒ 3 dp (so 0.275 shows as "0.275", not "0.28");
// step 0.1 ⇒ 1 dp; step 0.5 / 1 / 5 ⇒ 0 dp. Used by FRQPanel and RideSummary.
export function decimalsForStep(step: number): number {
  if (step >= 1) return 0;
  if (step >= 0.1) return 1;
  if (step >= 0.01) return 2;
  return 3;
}

// Concrete env { sym: value } from the givens' current values.
export function givensEnv(givens: Given[]): Record<string, number> {
  const env: Record<string, number> = {};
  for (const g of givens) env[g.sym] = g.value;
  return env;
}

// Sampling ranges { sym: [lo,hi] } for the symbolic checker.
export function varRangesFromGivens(givens: Given[]): Record<string, [number, number]> {
  const r: Record<string, [number, number]> = {};
  for (const g of givens) r[g.sym] = g.range;
  return r;
}

// Grade one part. `answer` is a string for symbolic/numeric, a number index for choice.
export function checkPart(part: FRQPart, answer: string | number, givens: Given[]): boolean {
  if (part.kind === 'choice') {
    return typeof answer === 'number' && answer === part.correct;
  }
  if (part.kind === 'symbolic') {
    if (!part.canonical || typeof answer !== 'string') return false;
    return equivalent(answer, part.canonical, varRangesFromGivens(givens));
  }
  // numeric
  if (!part.canonical || typeof answer !== 'string') return false;
  const v = Number(answer.trim());
  if (!Number.isFinite(v)) return false;
  const truth = part.canonical(givensEnv(givens));
  const tol = part.tolerance ?? Math.max(0.01, Math.abs(truth) * 0.02);
  return Math.abs(v - truth) <= tol;
}

// Evaluate a confirm spec against a measured value. `extra` carries run-derived
// quantities (e.g. the actual release height) merged over the givens' env.
export function evaluateConfirm(
  confirm: ConfirmSpec,
  givens: Given[],
  measured: number,
  extra: Record<string, number> = {},
): { expected: number; met: boolean } {
  const env = { ...givensEnv(givens), ...extra };
  const expected = confirm.canonical(env);
  return { expected, met: Math.abs(measured - expected) <= confirm.tolerance };
}
