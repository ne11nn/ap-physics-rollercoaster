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

const FUNCS = new Set(['sqrt', 'sin', 'cos', 'abs']);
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
      const name = src.slice(i, j);
      const lower = name.toLowerCase();
      if (FUNCS.has(lower)) {
        out.push({ kind: 'func', value: lower });
      } else if (lower in CONSTS) {
        out.push({ kind: 'num', value: lower, num: CONSTS[lower] });
      } else if (known.has(name)) {
        out.push({ kind: 'var', value: name });
      } else {
        throw new Error(`Unknown identifier: ${name}`);
      }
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

  return out;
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
    case 'sqrt':
      return Math.sqrt(x);
    case 'sin':
      return Math.sin(x);
    case 'cos':
      return Math.cos(x);
    case 'abs':
      return Math.abs(x);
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
