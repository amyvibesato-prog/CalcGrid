export interface EvalSuccess {
  ok: true;
  value: number;
}

export interface EvalError {
  ok: false;
  error: 'Помилка';
}

export type EvalResult = EvalSuccess | EvalError;

type TokenType = 'NUMBER' | 'OP' | 'LPAREN' | 'RPAREN' | 'PERCENT';

interface Token {
  type: TokenType;
  value: string;
}

interface ExprNodeValue {
  value: number;
  /** True when a term has no * or / and ends in a trailing % (used for A + B% = A + A*(B/100)) */
  isAdditivePercent: boolean;
}

const BINARY_OPS = new Set(['+', '-', '*', '/']);

/**
 * Normalize floating-point artifacts (e.g., 0.1 + 0.2 -> 0.3, -0 -> 0)
 * and cap precision cleanly up to 10 significant decimals.
 */
export function normalizeFloat(num: number): number {
  if (!Number.isFinite(num)) {
    return NaN;
  }
  if (num === 0 || Object.is(num, -0)) {
    return 0;
  }

  // Strip binary IEEE-754 representation dust (e.g. 0.30000000000000004)
  const precisionCleaned = Number(num.toPrecision(12));
  if (Math.abs(precisionCleaned) < 1e-12) {
    return 0;
  }

  // Cap decimal places cleanly to at most 10 digits for standard-range numbers
  if (Math.abs(precisionCleaned) < 1e12) {
    const rounded = Number(precisionCleaned.toFixed(10));
    return rounded === 0 ? 0 : rounded;
  }

  return precisionCleaned;
}

/**
 * Tokenize a raw math expression string into structured tokens.
 * Supports canonical (+, -, *, /) and visual (−, ×, ÷) operators as well as comma decimals.
 */
function tokenize(rawInput: string): Token[] | null {
  const input = rawInput
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-');

  const tokens: Token[] = [];
  let i = 0;

  while (i < input.length) {
    const ch = input[i];

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      let dotCount = 0;

      while (i < input.length && ((input[i] >= '0' && input[i] <= '9') || input[i] === '.')) {
        if (input[i] === '.') {
          dotCount += 1;
          if (dotCount > 1) {
            return null;
          }
        }
        numStr += input[i];
        i += 1;
      }

      if (numStr === '.') {
        return null;
      }

      tokens.push({ type: 'NUMBER', value: numStr });
      continue;
    }

    if (BINARY_OPS.has(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i += 1;
      continue;
    }

    if (ch === '(') {
      tokens.push({ type: 'LPAREN', value: '(' });
      i += 1;
      continue;
    }

    if (ch === ')') {
      tokens.push({ type: 'RPAREN', value: ')' });
      i += 1;
      continue;
    }

    if (ch === '%') {
      tokens.push({ type: 'PERCENT', value: '%' });
      i += 1;
      continue;
    }

    // Any unexpected character is a syntax error
    return null;
  }

  return tokens;
}

/**
 * Pure recursive-descent math expression parser and evaluator.
 * Strictly avoids eval() and new Function().
 */
export function evaluateExpression(rawInput: string): EvalResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: true, value: 0 };
  }

  const tokens = tokenize(trimmed);
  if (!tokens || tokens.length === 0) {
    return { ok: false, error: 'Помилка' };
  }

  let pos = 0;

  const peek = (): Token | undefined => tokens[pos];
  const consume = (): Token => {
    const token = tokens[pos];
    pos += 1;
    return token;
  };

  function parseExpression(): number {
    return parseAdditive();
  }

  function parseAdditive(): number {
    let left = parseMultiplicative().value;

    while (peek()?.type === 'OP' && (peek()?.value === '+' || peek()?.value === '-')) {
      const op = consume().value;
      const right = parseMultiplicative();

      if (right.isAdditivePercent) {
        // Calculator percentage behavior: 200 + 10% -> 200 + (200 * 0.1) = 220
        const delta = left * right.value;
        left = op === '+' ? left + delta : left - delta;
      } else {
        left = op === '+' ? left + right.value : left - right.value;
      }

      if (!Number.isFinite(left)) {
        throw new Error('Overflow');
      }
    }

    return left;
  }

  function parseMultiplicative(): ExprNodeValue {
    let leftNode = parseUnary();
    let value = leftNode.value;
    let isAdditivePercent = leftNode.isAdditivePercent;

    while (true) {
      const next = peek();
      const isExplicitMulDiv = next?.type === 'OP' && (next.value === '*' || next.value === '/');
      // Implicit multiplication before '(' (e.g. 2(3+4) or (2+3)(4+5) or 50%(200))
      const isImplicitMul = next?.type === 'LPAREN';

      if (!isExplicitMulDiv && !isImplicitMul) {
        break;
      }

      const op = isExplicitMulDiv ? consume().value : '*';
      const rightNode = parseUnary();

      if (op === '*') {
        value *= rightNode.value;
      } else {
        if (rightNode.value === 0) {
          throw new Error('Division by zero');
        }
        value /= rightNode.value;
      }

      if (!Number.isFinite(value)) {
        throw new Error('Invalid numeric result');
      }

      isAdditivePercent = false;
    }

    return { value, isAdditivePercent };
  }

  function parseUnary(): ExprNodeValue {
    const next = peek();
    if (next?.type === 'OP' && (next.value === '+' || next.value === '-')) {
      const op = consume().value;
      const inner = parseUnary();
      return {
        value: op === '-' ? -inner.value : inner.value,
        isAdditivePercent: inner.isAdditivePercent,
      };
    }
    return parsePostfix();
  }

  function parsePostfix(): ExprNodeValue {
    let value = parsePrimary();
    let percentCount = 0;

    while (peek()?.type === 'PERCENT') {
      consume();
      value /= 100;
      percentCount += 1;
    }

    return {
      value,
      isAdditivePercent: percentCount === 1,
    };
  }

  function parsePrimary(): number {
    const next = peek();
    if (!next) {
      throw new Error('Unexpected end of expression');
    }

    if (next.type === 'NUMBER') {
      consume();
      const parsed = Number(next.value);
      if (!Number.isFinite(parsed)) {
        throw new Error('Invalid number');
      }
      return parsed;
    }

    if (next.type === 'LPAREN') {
      consume();
      const inner = parseExpression();
      const closing = peek();
      if (!closing || closing.type !== 'RPAREN') {
        throw new Error('Missing closing parenthesis');
      }
      consume();
      return inner;
    }

    throw new Error('Unexpected token');
  }

  try {
    const rawValue = parseExpression();
    if (pos !== tokens.length) {
      return { ok: false, error: 'Помилка' };
    }
    const cleanValue = normalizeFloat(rawValue);
    if (!Number.isFinite(cleanValue)) {
      return { ok: false, error: 'Помилка' };
    }
    return { ok: true, value: cleanValue };
  } catch {
    return { ok: false, error: 'Помилка' };
  }
}

/**
 * Evaluates an in-progress expression for live display and total sum without
 * flashing "Помилка" while the user is mid-typing (e.g. trailing operator or unclosed parenthesis).
 * Returns { kind: 'error' } only for real math errors like division by zero.
 */
export function evaluateLivePreview(
  rawInput: string
): { kind: 'valid'; value: number } | { kind: 'incomplete' } | { kind: 'error' } {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { kind: 'valid', value: 0 };
  }

  const direct = evaluateExpression(trimmed);
  if (direct.ok) {
    return { kind: 'valid', value: direct.value };
  }

  // Detect explicit division by zero even before pressing "="
  const compact = trimmed.replace(/\s+/g, '');
  const lastChar = compact[compact.length - 1];
  const isTrailingOperatorOrOpenParen =
    BINARY_OPS.has(lastChar) || lastChar === '(' || lastChar === '.' || lastChar === ',';

  if (isTrailingOperatorOrOpenParen) {
    return { kind: 'incomplete' };
  }

  // Check if auto-closing open parentheses yields a valid value
  let openParens = 0;
  for (const ch of compact) {
    if (ch === '(') openParens += 1;
    if (ch === ')') openParens -= 1;
  }

  if (openParens > 0) {
    const closedAttempt = evaluateExpression(compact + ')'.repeat(openParens));
    if (closedAttempt.ok) {
      return { kind: 'valid', value: closedAttempt.value };
    }
    return { kind: 'incomplete' };
  }

  // Complete syntax that failed (e.g. division by zero like 10/0 or invalid syntax like 5))
  return { kind: 'error' };
}

/**
 * Formats a number using Ukrainian formatting: non-breaking space thousand separators
 * and comma decimal separator (e.g., 9 200,5, -1 450, 0).
 */
export function formatNumberUa(value: number): string {
  if (!Number.isFinite(value)) {
    return 'Помилка';
  }

  const normalized = normalizeFloat(value);
  if (normalized === 0) {
    return '0';
  }

  // Very large or very small numbers fall back to clean exponential notation with Ukrainian comma
  if (Math.abs(normalized) >= 1e15 || (Math.abs(normalized) > 0 && Math.abs(normalized) < 1e-9)) {
    return normalized.toExponential(6).replace('.', ',');
  }

  const isNegative = normalized < 0;
  const absStr = Math.abs(normalized).toString();

  if (absStr.includes('e') || absStr.includes('E')) {
    const fixed = Math.abs(normalized).toFixed(10).replace(/\.?0+$/, '');
    const [intPart, decPart] = fixed.split('.');
    const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
    const sign = isNegative ? '−' : '';
    return decPart ? `${sign}${groupedInt},${decPart}` : `${sign}${groupedInt}`;
  }

  const [intPart, decPart] = absStr.split('.');
  const groupedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0');
  const sign = isNegative ? '−' : '';
  return decPart !== undefined ? `${sign}${groupedInt},${decPart}` : `${sign}${groupedInt}`;
}

/**
 * Formats a raw numeric value suitable for copying to clipboard (clean decimal dot, no spaces).
 */
export function formatRawNumber(value: number): string {
  const normalized = normalizeFloat(value);
  if (!Number.isFinite(normalized)) {
    return '0';
  }
  return String(normalized);
}

/**
 * Formats a canonical expression string for crisp display:
 * - spaces around binary operators
 * - ×, ÷, − symbols
 * - space thousands separators & comma decimal separators on numeric literals
 */
export function formatExpressionForDisplay(expr: string): string {
  if (!expr) {
    return '';
  }

  const tokens: string[] = [];
  let i = 0;

  while (i < expr.length) {
    const ch = expr[i];

    if (ch === ' ') {
      i += 1;
      continue;
    }

    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let numStr = '';
      while (i < expr.length && ((expr[i] >= '0' && expr[i] <= '9') || expr[i] === '.')) {
        numStr += expr[i];
        i += 1;
      }

      const [intPart, decPart] = numStr.split('.');
      const groupedInt = intPart ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, '\u00A0') : '';
      if (numStr.includes('.')) {
        tokens.push(`${groupedInt},${decPart ?? ''}`);
      } else {
        tokens.push(groupedInt);
      }
      continue;
    }

    if (ch === '*') {
      tokens.push(' × ');
    } else if (ch === '/') {
      tokens.push(' ÷ ');
    } else if (ch === '+') {
      tokens.push(' + ');
    } else if (ch === '-') {
      const prev = tokens[tokens.length - 1];
      const isUnary =
        !prev ||
        prev === '(' ||
        prev === ' + ' ||
        prev === ' − ' ||
        prev === ' × ' ||
        prev === ' ÷ ';
      tokens.push(isUnary ? '−' : ' − ');
    } else {
      tokens.push(ch);
    }

    i += 1;
  }

  return tokens.join('').trim();
}

/**
 * Appends a digit to the current expression, preventing leading redundant zeroes like "00".
 */
export function appendDigit(expr: string, digit: string): string {
  // Find trailing numeric segment
  const match = expr.match(/([0-9.]+)$/);
  if (match) {
    const currentNum = match[1];
    if (currentNum === '0') {
      return expr.slice(0, -1) + digit;
    }
  }
  const lastChar = expr[expr.length - 1];
  if (lastChar === ')' || lastChar === '%') {
    return `${expr}*${digit}`;
  }
  return expr + digit;
}

/**
 * Appends a decimal point safely (at most one per numeric token).
 */
export function appendDecimal(expr: string): string {
  const match = expr.match(/([0-9.]+)$/);
  if (match) {
    if (match[1].includes('.')) {
      return expr;
    }
    return expr + '.';
  }

  const lastChar = expr[expr.length - 1];
  if (lastChar === ')' || lastChar === '%') {
    return `${expr}*0.`;
  }

  return expr + '0.';
}

/**
 * Appends a binary operator (+, -, *, /), replacing a previous trailing binary operator
 * or allowing unary minus after '(' or start of expression.
 */
export function appendOperator(expr: string, op: '+' | '-' | '*' | '/'): string {
  if (!expr) {
    return op === '-' ? '-' : '0' + op;
  }

  const lastChar = expr[expr.length - 1];

  if (lastChar === '.') {
    return expr.slice(0, -1) + op;
  }

  if (lastChar === '(') {
    return op === '-' ? expr + '-' : expr;
  }

  if (BINARY_OPS.has(lastChar)) {
    // Allow negative sign right after * or /? Better to cleanly replace operator unless it's already a single unary '-'
    if (expr.length === 1 && lastChar === '-') {
      return op === '-' ? '-' : '';
    }
    const prevChar = expr[expr.length - 2];
    if (lastChar === '-' && prevChar === '(') {
      return op === '-' ? expr : expr.slice(0, -1);
    }
    return expr.slice(0, -1) + op;
  }

  return expr + op;
}

/**
 * Appends '%' safely after a number, closing parenthesis, or another '%'.
 */
export function appendPercent(expr: string): string {
  if (!expr) {
    return '';
  }
  const lastChar = expr[expr.length - 1];
  if ((lastChar >= '0' && lastChar <= '9') || lastChar === ')' || lastChar === '%') {
    return expr + '%';
  }
  return expr;
}

/**
 * Inserts either '(' or ')' based on balanced parenthesis depth and trailing token.
 */
export function insertSmartParenthesis(expr: string): string {
  let openCount = 0;
  for (const ch of expr) {
    if (ch === '(') openCount += 1;
    if (ch === ')') openCount -= 1;
  }

  if (!expr) {
    return '(';
  }

  const lastChar = expr[expr.length - 1];
  const endsWithValue =
    (lastChar >= '0' && lastChar <= '9') || lastChar === ')' || lastChar === '%';

  if (openCount > 0 && endsWithValue) {
    return expr + ')';
  }

  if (endsWithValue) {
    return expr + '*(';
  }

  if (lastChar === '.') {
    return expr.slice(0, -1) + '*(';
  }

  return expr + '(';
}

/**
 * Appends an explicit '(' from keyboard input, inserting implicit '*' after a value.
 */
export function appendOpenParen(expr: string): string {
  if (!expr) {
    return '(';
  }
  const lastChar = expr[expr.length - 1];
  const endsWithValue =
    (lastChar >= '0' && lastChar <= '9') || lastChar === ')' || lastChar === '%';
  if (endsWithValue) {
    return expr + '*(';
  }
  if (lastChar === '.') {
    return expr.slice(0, -1) + '*(';
  }
  return expr + '(';
}

/**
 * Appends an explicit ')' from keyboard input when there is an unclosed '(' and valid preceding token.
 */
export function appendCloseParen(expr: string): string {
  let openCount = 0;
  for (const ch of expr) {
    if (ch === '(') openCount += 1;
    if (ch === ')') openCount -= 1;
  }
  if (openCount <= 0 || !expr) {
    return expr;
  }
  const lastChar = expr[expr.length - 1];
  const endsWithValue =
    (lastChar >= '0' && lastChar <= '9') || lastChar === ')' || lastChar === '%';
  return endsWithValue ? expr + ')' : expr;
}

/**
 * Toggles the sign (+/-) of the trailing number or entire single-value expression.
 */
export function toggleSign(expr: string): string {
  if (!expr) {
    return '-';
  }

  if (expr === '-') {
    return '';
  }

  // Case 1: ends with (-123.45) -> unwrap to 123.45
  const wrappedNegMatch = expr.match(/\(-([0-9.]+)\)$/);
  if (wrappedNegMatch) {
    return expr.slice(0, -wrappedNegMatch[0].length) + wrappedNegMatch[1];
  }

  // Case 2: entire expression is a single negative number "-123.45" -> "123.45"
  const fullNegMatch = expr.match(/^-([0-9.]+)$/);
  if (fullNegMatch) {
    return fullNegMatch[1];
  }

  // Case 3: entire expression is a single positive number "123.45" -> "-123.45"
  const fullPosMatch = expr.match(/^([0-9.]+)$/);
  if (fullPosMatch) {
    return `-${fullPosMatch[1]}`;
  }

  // Case 4: expression ends with an unclosed "(-123.45" -> "(123.45"
  const openParenNegMatch = expr.match(/\(-([0-9.]+)$/);
  if (openParenNegMatch) {
    return expr.slice(0, -openParenNegMatch[0].length) + `(${openParenNegMatch[1]}`;
  }

  // Case 5: expression ends with a positive number after an operator -> wrap in (-num)
  const trailingNumMatch = expr.match(/([0-9.]+)$/);
  if (trailingNumMatch) {
    const prefix = expr.slice(0, -trailingNumMatch[1].length);
    const prevChar = prefix[prefix.length - 1];
    if (prevChar === '(') {
      return `${prefix}-${trailingNumMatch[1]}`;
    }
    return `${prefix}(-${trailingNumMatch[1]})`;
  }

  return expr;
}

/**
 * Inserts a numeric value from history into the current expression:
 * - If the active expression is ongoing and ends with a binary operator or '(', append the value.
 * - Otherwise start a fresh expression with that value.
 */
export function applyHistoryValue(
  expr: string,
  value: number,
  justEvaluated: boolean,
  hasError: boolean
): string {
  const rawVal = formatRawNumber(value);
  if (hasError || justEvaluated || !expr.trim()) {
    return rawVal;
  }

  const trimmedEnd = expr.trimEnd();
  const lastChar = trimmedEnd[trimmedEnd.length - 1];

  if (BINARY_OPS.has(lastChar) || lastChar === '(') {
    if (value < 0 && lastChar !== '(') {
      return `${trimmedEnd}(${rawVal})`;
    }
    return `${trimmedEnd}${rawVal}`;
  }

  return rawVal;
}
