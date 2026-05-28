// Safe symbolic-equivalence checker for the symbolic gate.
//
// We never run eval / new Function on a student string. Instead we tokenize,
// convert to RPN with a shunting-yard pass, and evaluate the RPN against a set
// of random variable samples. Two expressions are "equivalent" when they agree
// numerically on every sample within tolerance.

type TokKind = 'num' | 'var' | 'op' | 'lparen' | 'rparen' | 'func' | 'comma';

interface Token {
  kind: TokKind;
  value: string;
  num?: number;
}

const FUNCS = new Set([
  'sqrt', 'abs',
  'sin', 'cos', 'tan',
  'asin', 'acos', 'atan',
  'sinh', 'cosh', 'tanh',
  'asinh', 'acosh', 'atanh',
  'exp', 'ln', 'log',
]);
const CONSTS: Record<string, number> = { pi: Math.PI, e: Math.E };

// Binary operator metadata: precedence and associativity.
const OPS: Record<string, { prec: number; rightAssoc: boolean }> = {
  '+': { prec: 2, rightAssoc: false },
  '-': { prec: 2, rightAssoc: false },
  '*': { prec: 3, rightAssoc: false },
  '/': { prec: 3, rightAssoc: false },
  '^': { prec: 4, rightAssoc: true },
};

// Unary minus is given its own internal token 'u-' with high precedence.
const UNARY_MINUS = 'u-';

function isDigit(c: string): boolean {
  return c >= '0' && c <= '9';
}
function isIdentStart(c: string): boolean {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c === '_';
}
function isIdentPart(c: string): boolean {
  return isIdentStart(c) || isDigit(c);
}

// Classify one identifier name as a function, constant, or known variable.
// Returns null when it matches none, so the caller can try a greedy split.
function classifyName(name: string, known: Set<string>): Token | null {
  const lower = name.toLowerCase();
  if (FUNCS.has(lower)) return { kind: 'func', value: lower };
  if (lower in CONSTS) return { kind: 'num', value: lower, num: CONSTS[lower] };
  if (known.has(name)) return { kind: 'var', value: name };
  return null;
}

// Emit tokens for one identifier RUN. A run that is itself a known name stays
// intact (so multi-letter variables `mu`, `v0`, `v_in`, the constant `pi`, and
// functions like `sqrt` are never split). Otherwise greedily split it
// left-to-right into the longest known names, so physics shorthand reads as an
// implicit product: `mgh` -> m*g*h, the `gH` in `2gH` -> g*H. Throws only when
// a leftover matches nothing (a genuine unknown identifier).
function emitIdentRun(run: string, known: Set<string>, out: Token[]): void {
  const whole = classifyName(run, known);
  if (whole) {
    out.push(whole);
    return;
  }
  let i = 0;
  while (i < run.length) {
    let matched: Token | null = null;
    let matchedLen = 0;
    for (let len = run.length - i; len >= 1; len--) {
      const t = classifyName(run.slice(i, i + len), known);
      if (t) {
        matched = t;
        matchedLen = len;
        break;
      }
    }
    if (!matched) throw new Error(`Unknown identifier: ${run}`);
    out.push(matched);
    i += matchedLen;
  }
}

// Insert an explicit `*` wherever two atoms sit adjacent with no operator
// between them — "2H", "2(H)", "H(D)", "(g)(h)", "D sqrt(...)", and the
// var-var pairs produced by emitIdentRun ("mgh"). An atom ENDS with a number,
// variable, or ')'; the next atom STARTS with a number, variable, function, or
// '('. Run after the lexer so unary-minus detection (which reads the raw token
// stream) is unaffected, and so both the checker and the preview see the same
// implicit products.
function insertImplicitMul(tokens: Token[]): Token[] {
  const out: Token[] = [];
  for (const cur of tokens) {
    const prev = out[out.length - 1];
    if (prev) {
      const ends =
        prev.kind === 'num' || prev.kind === 'var' || prev.kind === 'rparen';
      const starts =
        cur.kind === 'num' ||
        cur.kind === 'var' ||
        cur.kind === 'func' ||
        cur.kind === 'lparen';
      if (ends && starts) out.push({ kind: 'op', value: '*' });
    }
    out.push(cur);
  }
  return out;
}

function tokenize(src: string, vars: string[]): Token[] {
  const known = new Set(vars);
  const out: Token[] = [];
  let i = 0;
  const n = src.length;

  while (i < n) {
    const c = src[i] as string;

    if (c === ' ' || c === '\t' || c === '\n' || c === '\r') {
      i++;
      continue;
    }

    if (isDigit(c) || (c === '.' && i + 1 < n && isDigit(src[i + 1] as string))) {
      let j = i;
      let seenDot = false;
      let seenExp = false;
      while (j < n) {
        const d = src[j] as string;
        if (isDigit(d)) {
          j++;
        } else if (d === '.' && !seenDot && !seenExp) {
          seenDot = true;
          j++;
        } else if ((d === 'e' || d === 'E') && !seenExp && j > i) {
          // Only treat as scientific notation when followed by digits or a
          // signed digit; otherwise 'e' is the constant.
          const k = j + 1;
          const after = k < n ? (src[k] as string) : '';
          const after2 = k + 1 < n ? (src[k + 1] as string) : '';
          if (
            isDigit(after) ||
            ((after === '+' || after === '-') && isDigit(after2))
          ) {
            seenExp = true;
            j = isDigit(after) ? k : k + 1;
          } else {
            break;
          }
        } else {
          break;
        }
      }
      const text = src.slice(i, j);
      const value = Number(text);
      if (!Number.isFinite(value)) {
        throw new Error(`Bad number: ${text}`);
      }
      out.push({ kind: 'num', value: text, num: value });
      i = j;
      continue;
    }

    if (isIdentStart(c)) {
      let j = i;
      while (j < n && isIdentPart(src[j] as string)) j++;
      emitIdentRun(src.slice(i, j), known, out);
      i = j;
      continue;
    }

    if (c === '(') {
      out.push({ kind: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (c === ')') {
      out.push({ kind: 'rparen', value: ')' });
      i++;
      continue;
    }
    if (c === ',') {
      out.push({ kind: 'comma', value: ',' });
      i++;
      continue;
    }

    if (c === '+' || c === '-' || c === '*' || c === '/' || c === '^') {
      // Decide unary vs binary minus from the previous significant token.
      const prev = out[out.length - 1];
      const isUnaryContext =
        prev === undefined ||
        prev.kind === 'op' ||
        prev.kind === 'lparen' ||
        prev.kind === 'comma';
      if (c === '-' && isUnaryContext) {
        out.push({ kind: 'op', value: UNARY_MINUS });
      } else if (c === '+' && isUnaryContext) {
        // Unary plus is a no-op; skip it entirely.
      } else {
        out.push({ kind: 'op', value: c });
      }
      i++;
      continue;
    }

    throw new Error(`Unexpected character: ${c}`);
  }

  return insertImplicitMul(out);
}

// Shunting-yard: token stream -> RPN.
function toRPN(tokens: Token[]): Token[] {
  const output: Token[] = [];
  const stack: Token[] = [];

  for (const tok of tokens) {
    switch (tok.kind) {
      case 'num':
      case 'var':
        output.push(tok);
        break;
      case 'func':
        stack.push(tok);
        break;
      case 'comma': {
        while (
          stack.length &&
          (stack[stack.length - 1] as Token).kind !== 'lparen'
        ) {
          output.push(stack.pop() as Token);
        }
        if (!stack.length) throw new Error('Misplaced comma');
        break;
      }
      case 'op': {
        if (tok.value === UNARY_MINUS) {
          // Unary minus binds tighter than ^ for our purposes; push directly
          // but allow stacked unary minuses.
          while (
            stack.length &&
            (stack[stack.length - 1] as Token).kind === 'op' &&
            (stack[stack.length - 1] as Token).value === UNARY_MINUS
          ) {
            output.push(stack.pop() as Token);
          }
          stack.push(tok);
          break;
        }
        const o1 = OPS[tok.value];
        if (!o1) throw new Error(`Unknown operator: ${tok.value}`);
        while (stack.length) {
          const top = stack[stack.length - 1] as Token;
          if (top.kind === 'func') {
            output.push(stack.pop() as Token);
            continue;
          }
          if (top.kind !== 'op') break;
          if (top.value === UNARY_MINUS) {
            output.push(stack.pop() as Token);
            continue;
          }
          const o2 = OPS[top.value];
          if (!o2) break;
          if (
            (!o1.rightAssoc && o1.prec <= o2.prec) ||
            (o1.rightAssoc && o1.prec < o2.prec)
          ) {
            output.push(stack.pop() as Token);
          } else {
            break;
          }
        }
        stack.push(tok);
        break;
      }
      case 'lparen':
        stack.push(tok);
        break;
      case 'rparen': {
        let foundParen = false;
        while (stack.length) {
          const top = stack.pop() as Token;
          if (top.kind === 'lparen') {
            foundParen = true;
            break;
          }
          output.push(top);
        }
        if (!foundParen) throw new Error('Mismatched parentheses');
        const maybeFunc = stack[stack.length - 1];
        if (maybeFunc && maybeFunc.kind === 'func') {
          output.push(stack.pop() as Token);
        }
        break;
      }
    }
  }

  while (stack.length) {
    const top = stack.pop() as Token;
    if (top.kind === 'lparen' || top.kind === 'rparen') {
      throw new Error('Mismatched parentheses');
    }
    output.push(top);
  }

  return output;
}

// Walk the RPN once tracking only the operand-stack depth. This catches
// structurally-invalid expressions (missing operands, dangling operators like
// "g * * h", trailing junk) at parse time without evaluating anything.
function validateRPN(rpn: Token[]): void {
  let depth = 0;
  for (const tok of rpn) {
    switch (tok.kind) {
      case 'num':
      case 'var':
        depth += 1;
        break;
      case 'func':
        if (depth < 1) throw new Error('Function missing argument');
        // pops 1, pushes 1 — net zero
        break;
      case 'op':
        if (tok.value === UNARY_MINUS) {
          if (depth < 1) throw new Error('Unary minus missing operand');
          // pops 1, pushes 1 — net zero
        } else {
          if (depth < 2) throw new Error('Operator missing operands');
          depth -= 1; // pops 2, pushes 1
        }
        break;
      default:
        throw new Error(`Unexpected token in RPN: ${tok.kind}`);
    }
  }
  if (depth !== 1) throw new Error('Malformed expression');
}

function applyFunc(name: string, x: number): number {
  switch (name) {
    case 'sqrt': return Math.sqrt(x);
    case 'abs':  return Math.abs(x);
    case 'sin':  return Math.sin(x);
    case 'cos':  return Math.cos(x);
    case 'tan':  return Math.tan(x);
    case 'asin': return Math.asin(x);
    case 'acos': return Math.acos(x);
    case 'atan': return Math.atan(x);
    case 'sinh': return Math.sinh(x);
    case 'cosh': return Math.cosh(x);
    case 'tanh': return Math.tanh(x);
    case 'asinh': return Math.asinh(x);
    case 'acosh': return Math.acosh(x);
    case 'atanh': return Math.atanh(x);
    case 'exp':  return Math.exp(x);
    case 'ln':   return Math.log(x);
    case 'log':  return Math.log10(x);
    default:
      throw new Error(`Unknown function: ${name}`);
  }
}

function evalRPN(rpn: Token[], env: Record<string, number>): number {
  const st: number[] = [];
  for (const tok of rpn) {
    switch (tok.kind) {
      case 'num':
        st.push(tok.num as number);
        break;
      case 'var': {
        const v = env[tok.value];
        if (v === undefined) throw new Error(`Unbound variable: ${tok.value}`);
        st.push(v);
        break;
      }
      case 'func': {
        if (st.length < 1) throw new Error('Function missing argument');
        const a = st.pop() as number;
        st.push(applyFunc(tok.value, a));
        break;
      }
      case 'op': {
        if (tok.value === UNARY_MINUS) {
          if (st.length < 1) throw new Error('Unary minus missing operand');
          st.push(-(st.pop() as number));
          break;
        }
        if (st.length < 2) throw new Error('Operator missing operands');
        const b = st.pop() as number;
        const a = st.pop() as number;
        switch (tok.value) {
          case '+':
            st.push(a + b);
            break;
          case '-':
            st.push(a - b);
            break;
          case '*':
            st.push(a * b);
            break;
          case '/':
            st.push(a / b);
            break;
          case '^':
            st.push(Math.pow(a, b));
            break;
          default:
            throw new Error(`Unknown operator: ${tok.value}`);
        }
        break;
      }
      default:
        throw new Error(`Unexpected token in RPN: ${tok.kind}`);
    }
  }
  if (st.length !== 1) throw new Error('Malformed expression');
  return st[0] as number;
}

/**
 * Parse `src` into an evaluator closure. Throws on any parse error so tests can
 * assert on parsing behaviour directly.
 *
 * @param src  the expression string
 * @param vars the list of allowed variable names
 */
export function parseExpr(
  src: string,
  vars: string[],
): (env: Record<string, number>) => number {
  const tokens = tokenize(src, vars);
  if (tokens.length === 0) throw new Error('Empty expression');
  const rpn = toRPN(tokens);
  validateRPN(rpn);
  return (env: Record<string, number>) => evalRPN(rpn, env);
}

// ---------------------------------------------------------------------------
// LaTeX rendering of a student expression, for the live "reads as" preview in
// the FRQ panel. Reuses the SAME tokenizer + shunting-yard as the checker, so
// anything that previews also parses (and a typo that won't parse shows the
// student a "can't read that" hint instead of a wrong-looking equation).
// ---------------------------------------------------------------------------

const PREC_ADD = 1;
const PREC_MUL = 2;
const PREC_NEG = 3;
const PREC_POW = 4;
const PREC_ATOM = 5;

interface LNode {
  tex: string;
  prec: number;
}

const GREEK = new Set([
  'alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta',
  'lambda', 'mu', 'nu', 'xi', 'rho', 'sigma', 'tau', 'phi', 'chi', 'psi', 'omega',
]);

// 'mu' -> \mu, 'v0' -> v_{0}, 'v_in' -> v_{in}, 'R' -> R.
function varToLatex(name: string): string {
  let base = name;
  let sub = '';
  const u = name.indexOf('_');
  if (u >= 0) {
    base = name.slice(0, u);
    sub = name.slice(u + 1);
  } else {
    const m = /^([A-Za-z]+)(\d+)$/.exec(name);
    if (m) {
      base = m[1] as string;
      sub = m[2] as string;
    }
  }
  const b = GREEK.has(base.toLowerCase()) ? '\\' + base.toLowerCase() : base;
  return sub ? `${b}_{${sub}}` : b;
}

// Wrap a child in \left(…\right) when its precedence is below the parent's.
// `strict` wraps on equal precedence too (right operand of subtraction).
function paren(n: LNode, need: number, strict = false): string {
  const over = strict ? n.prec <= need : n.prec < need;
  return over ? `\\left(${n.tex}\\right)` : n.tex;
}

function rpnToLatex(rpn: Token[]): string {
  const st: LNode[] = [];
  for (const t of rpn) {
    if (t.kind === 'num') {
      st.push({ tex: t.value === 'pi' ? '\\pi' : t.value, prec: PREC_ATOM });
      continue;
    }
    if (t.kind === 'var') {
      st.push({ tex: varToLatex(t.value), prec: PREC_ATOM });
      continue;
    }
    if (t.kind === 'func') {
      const a = st.pop() as LNode;
      let tex: string;
      if (t.value === 'sqrt') tex = `\\sqrt{${a.tex}}`;
      else if (t.value === 'abs') tex = `\\left|${a.tex}\\right|`;
      else if (t.value === 'exp') tex = `e^{${a.tex}}`;
      else if (t.value === 'ln') tex = `\\ln\\!\\left(${a.tex}\\right)`;
      else if (t.value === 'log') tex = `\\log\\!\\left(${a.tex}\\right)`;
      else if (t.value === 'asin') tex = `\\arcsin\\!\\left(${a.tex}\\right)`;
      else if (t.value === 'acos') tex = `\\arccos\\!\\left(${a.tex}\\right)`;
      else if (t.value === 'atan') tex = `\\arctan\\!\\left(${a.tex}\\right)`;
      else if (t.value === 'asinh') tex = `\\operatorname{arsinh}\\!\\left(${a.tex}\\right)`;
      else if (t.value === 'acosh') tex = `\\operatorname{arcosh}\\!\\left(${a.tex}\\right)`;
      else if (t.value === 'atanh') tex = `\\operatorname{artanh}\\!\\left(${a.tex}\\right)`;
      else tex = `\\${t.value}\\!\\left(${a.tex}\\right)`; // sin, cos, tan, sinh, cosh, tanh
      st.push({ tex, prec: PREC_ATOM });
      continue;
    }
    // op
    if (t.value === UNARY_MINUS) {
      const a = st.pop() as LNode;
      st.push({ tex: `-${paren(a, PREC_NEG)}`, prec: PREC_NEG });
      continue;
    }
    const b = st.pop() as LNode;
    const a = st.pop() as LNode;
    switch (t.value) {
      case '+':
        st.push({ tex: `${paren(a, PREC_ADD)} + ${paren(b, PREC_ADD)}`, prec: PREC_ADD });
        break;
      case '-':
        st.push({ tex: `${paren(a, PREC_ADD)} - ${paren(b, PREC_ADD, true)}`, prec: PREC_ADD });
        break;
      case '*':
        st.push({ tex: `${paren(a, PREC_MUL)} \\cdot ${paren(b, PREC_MUL)}`, prec: PREC_MUL });
        break;
      case '/':
        st.push({ tex: `\\frac{${a.tex}}{${b.tex}}`, prec: PREC_MUL });
        break;
      case '^':
        st.push({ tex: `${paren(a, PREC_POW)}^{${b.tex}}`, prec: PREC_POW });
        break;
      default:
        throw new Error(`Unknown operator: ${t.value}`);
    }
  }
  if (st.length !== 1) throw new Error('Malformed expression');
  return (st[0] as LNode).tex;
}

/**
 * Render a student expression to a LaTeX string. Throws on any parse error
 * (same tokenizer/validation as parseExpr) so the caller can show a hint.
 *
 * @param src  the expression string
 * @param vars the list of allowed variable names (the FRQ givens)
 */
export function exprToLatex(src: string, vars: string[]): string {
  const tokens = tokenize(src, vars);
  if (tokens.length === 0) throw new Error('Empty expression');
  const rpn = toRPN(tokens);
  validateRPN(rpn);
  return rpnToLatex(rpn);
}

/**
 * Numeric equivalence check used by the symbolic gate.
 *
 * Safely parses `studentExpr` (no eval / Function on the user string) and
 * compares it to `canonical` across `trials` random samples drawn uniformly
 * from `varRanges`. Returns true only when every sample agrees within `tol`
 * (relative, falling back to absolute when the canonical value is ~0).
 * Any parse / evaluation failure returns false rather than throwing.
 */
export function equivalent(
  studentExpr: string,
  canonical: (vars: Record<string, number>) => number,
  varRanges: Record<string, [number, number]>,
  trials = 200,
  tol = 1e-6,
): boolean {
  const varNames = Object.keys(varRanges);
  let evalFn: (env: Record<string, number>) => number;
  try {
    evalFn = parseExpr(studentExpr, varNames);
  } catch {
    return false;
  }

  try {
    for (let t = 0; t < trials; t++) {
      const env: Record<string, number> = {};
      for (const name of varNames) {
        const range = varRanges[name] as [number, number];
        const [lo, hi] = range;
        env[name] = lo + Math.random() * (hi - lo);
      }

      const student = evalFn(env);
      const truth = canonical(env);

      if (!Number.isFinite(student) || !Number.isFinite(truth)) {
        // Skip degenerate samples (e.g. sqrt of a negative draw) so a single
        // domain edge doesn't sink an otherwise-correct answer.
        if (Number.isNaN(student) !== Number.isNaN(truth)) return false;
        continue;
      }

      const denom = Math.abs(truth);
      const err = Math.abs(student - truth);
      const ok = denom < 1e-9 ? err <= tol : err / denom <= tol;
      if (!ok) return false;
    }
  } catch {
    return false;
  }

  return true;
}
