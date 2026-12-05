// Parse a human formula (as typed in the recipe editor) into the safe Expr AST.
// Grammar: numbers, variable names, [param] references, + - * / × ÷ −, parentheses,
// comparisons (> >= < <= = !=) and the functions ceil floor round abs not min max and or if.
// No eval: this is a hand-written recursive-descent parser producing JSON data only.
import type { Expr } from './types';

export class ExprParseError extends Error {
  constructor(public pos: number, msg: string) {
    super(`parse_error@${pos}: ${msg}`);
  }
}

type Tok = { k: 'num'; v: number; p: number } | { k: 'id'; v: string; p: number } | { k: 'param'; v: string; p: number } | { k: 'op'; v: string; p: number };

const FUNCS = new Set(['ceil', 'floor', 'round', 'abs', 'not', 'min', 'max', 'and', 'or', 'if']);

function tokenize(src: string): Tok[] {
  const s = src.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660)).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/≠/g, '!=');
  const out: Tok[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(c)) {
      const m = /^[0-9]*\.?[0-9]+/.exec(s.slice(i));
      if (!m) throw new ExprParseError(i, 'bad number');
      out.push({ k: 'num', v: Number(m[0]), p: i });
      i += m[0].length;
      continue;
    }
    if (c === '[') {
      const j = s.indexOf(']', i);
      if (j < 0) throw new ExprParseError(i, 'unclosed [');
      const name = s.slice(i + 1, j).trim();
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new ExprParseError(i, 'bad parameter name');
      out.push({ k: 'param', v: name, p: i });
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(s.slice(i))!;
      out.push({ k: 'id', v: m[0], p: i });
      i += m[0].length;
      continue;
    }
    const two = s.slice(i, i + 2);
    if (['>=', '<=', '!=', '=='].includes(two)) {
      out.push({ k: 'op', v: two === '==' ? '=' : two, p: i });
      i += 2;
      continue;
    }
    if ('+-*/()<>=,'.includes(c)) {
      out.push({ k: 'op', v: c, p: i });
      i++;
      continue;
    }
    throw new ExprParseError(i, `unexpected '${c}'`);
  }
  return out;
}

/** Parse; `params` lists names that may be written without brackets and become param refs. */
export function parseExpr(src: string, params: Set<string> = new Set()): Expr {
  const toks = tokenize(src);
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v: string) => peek()?.k === 'op' && peek()!.v === v;
  const expect = (v: string) => {
    if (!isOp(v)) throw new ExprParseError(peek()?.p ?? src.length, `expected '${v}'`);
    i++;
  };
  const cmp = (): Expr => {
    const a = additive();
    const t = peek();
    const map: Record<string, 'gt' | 'gte' | 'lt' | 'lte' | 'eq' | 'neq'> = { '>': 'gt', '>=': 'gte', '<': 'lt', '<=': 'lte', '=': 'eq', '!=': 'neq' };
    if (t?.k === 'op' && map[t.v]) {
      i++;
      return { op: map[t.v], args: [a, additive()] };
    }
    return a;
  };
  // Chains of the same operator become one n-ary node (a - b - c = sub[a, b, c], left fold),
  // matching how recipe templates are written; parenthesized groups stay nested.
  const chain = (next: () => Expr, ops: Record<string, 'add' | 'sub' | 'mul' | 'div'>): Expr => {
    let args: Expr[] = [next()];
    let op: 'add' | 'sub' | 'mul' | 'div' | null = null;
    while (peek()?.k === 'op' && ops[peek()!.v]) {
      const o = ops[(toks[i++] as { v: string }).v];
      if (op && o !== op) args = [{ op, args }];
      op = o;
      args.push(next());
    }
    return op ? { op, args } : args[0];
  };
  const additive = (): Expr => chain(term, { '+': 'add', '-': 'sub' });
  const term = (): Expr => chain(unary, { '*': 'mul', '/': 'div' });
  const unary = (): Expr => {
    if (isOp('-')) {
      i++;
      const x = unary();
      return 'lit' in x ? { lit: -x.lit } : { op: 'neg', args: [x] };
    }
    return atom();
  };
  const atom = (): Expr => {
    const t = peek();
    if (!t) throw new ExprParseError(src.length, 'unexpected end');
    i++;
    if (t.k === 'num') return { lit: t.v };
    if (t.k === 'param') return { param: t.v };
    if (t.k === 'id') {
      if (FUNCS.has(t.v) && isOp('(')) {
        i++;
        const args: Expr[] = [cmp()];
        while (isOp(',')) {
          i++;
          args.push(cmp());
        }
        expect(')');
        const n = args.length;
        if (['ceil', 'floor', 'round', 'abs', 'not'].includes(t.v)) {
          if (n !== 1) throw new ExprParseError(t.p, `${t.v} takes 1 argument`);
          return { op: t.v as 'ceil', args: [args[0]] };
        }
        if (t.v === 'if') {
          if (n !== 3) throw new ExprParseError(t.p, 'if takes 3 arguments');
          return { op: 'if', args: [args[0], args[1], args[2]] };
        }
        if (n < 2) throw new ExprParseError(t.p, `${t.v} takes 2+ arguments`);
        return { op: t.v as 'min', args };
      }
      return params.has(t.v) ? { param: t.v } : { var: t.v };
    }
    if (t.v === '(') {
      const e = cmp();
      expect(')');
      return e;
    }
    throw new ExprParseError(t.p, `unexpected '${t.v}'`);
  };
  const e = cmp();
  if (i < toks.length) throw new ExprParseError(toks[i].p, 'unexpected trailing input');
  return e;
}

/** Inverse of parseExpr: plain ASCII formula that round-trips. */
export function exprToText(e: Expr): string {
  if ('lit' in e) return String(e.lit);
  if ('var' in e) return e.var;
  if ('param' in e) return `[${e.param}]`;
  const f = exprToText;
  const sym: Record<string, string> = { add: ' + ', sub: ' - ', mul: ' * ', div: ' / ', gt: ' > ', gte: ' >= ', lt: ' < ', lte: ' <= ', eq: ' = ', neq: ' != ' };
  if (sym[e.op]) {
    const s = e.args.map(f).join(sym[e.op]);
    return e.op === 'mul' || e.op === 'div' || e.op === 'add' || e.op === 'sub' ? `(${s})` : s;
  }
  if (e.op === 'neg') return `-(${f(e.args[0])})`;
  return `${e.op}(${e.args.map(f).join(', ')})`;
}
