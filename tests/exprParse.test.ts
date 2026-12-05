import { describe, expect, it } from 'vitest';
import { parseExpr, exprToText, ExprParseError } from '../src/domain/exprParse';
import { evalExpr } from '../src/domain/dsl';
import { RECIPE_TEMPLATES } from '../src/domain/recipeTemplates';
import { Decimal } from '../src/domain/money';

const ev = (src: string, vars: Record<string, number> = {}, params: Record<string, number> = {}) =>
  evalExpr(parseExpr(src, new Set(Object.keys(params))), new Map(Object.entries(vars).map(([k, v]) => [k, new Decimal(v)])), new Map(Object.entries(params))).toNumber();

describe('formula parser', () => {
  it('respects precedence and parentheses', () => {
    expect(ev('2 + 3 * 4')).toBe(14);
    expect(ev('(2 + 3) * 4')).toBe(20);
    expect(ev('W - 2 * [deduct]', { W: 1500 }, { deduct: 30 })).toBe(1440);
    expect(ev('W × 2 ÷ 4 − 1', { W: 100 })).toBe(49);
  });
  it('supports functions, comparisons and Arabic digits', () => {
    expect(ev('ceil(W / 1000)', { W: 1500 })).toBe(2);
    expect(ev('if(screen_leaves > 0, 2, 0)', { screen_leaves: 1 })).toBe(2);
    expect(ev('max(1, 2, 3)')).toBe(3);
    expect(ev('٢ + ٣')).toBe(5);
    expect(ev('and(1, not(0))')).toBe(1);
  });
  it('bare names listed as params become param refs', () => {
    expect(parseExpr('W - deduct', new Set(['deduct']))).toEqual({ op: 'sub', args: [{ var: 'W' }, { param: 'deduct' }] });
  });
  it('rejects malformed input without evaluating anything', () => {
    for (const bad of ['2 +', '(1', 'alert(1)', 'W; x', '[a b]', 'ceil(1,2)', '']) expect(() => parseExpr(bad)).toThrow(ExprParseError);
  });
  it('round-trips every template formula', () => {
    for (const t of RECIPE_TEMPLATES) {
      const exprs = [...t.derived.map((d) => d.expr), ...t.components.flatMap((c) => [c.count, c.lengthMm, c.widthMm, c.heightMm, c.quantity, c.condition].filter(Boolean))];
      for (const e of exprs) expect(parseExpr(exprToText(e!))).toEqual(e);
    }
  });
});
