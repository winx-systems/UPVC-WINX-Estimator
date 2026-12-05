// Safe, allowlisted formula DSL for manufacturing recipes.
// No eval / Function / dynamic code. Expressions are typed JSON ASTs, validated
// before saving and evaluated deterministically with Decimal arithmetic.
import { Decimal } from './money';
import type { Expr, Recipe } from './types';

export const MAX_EXPR_NODES = 200;
export const MAX_EXPR_DEPTH = 24;

const NARY = new Set(['add', 'sub', 'mul', 'div', 'min', 'max', 'and', 'or']);
const UNARY = new Set(['ceil', 'floor', 'round', 'neg', 'abs', 'not']);
const BINARY = new Set(['gt', 'gte', 'lt', 'lte', 'eq', 'neq']);

/** Variables supplied by the opening context. Recipes may only reference these, params or derived names. */
export const OPENING_VARIABLES: Record<string, { ar: string; en: string }> = {
  W: { ar: 'عرض الفتحة (مم)', en: 'Opening width (mm)' },
  H: { ar: 'ارتفاع الفتحة (مم)', en: 'Opening height (mm)' },
  glass_leaves: { ar: 'عدد الضلف الزجاج', en: 'Glazed leaves' },
  screen_leaves: { ar: 'عدد ضلف السلك', en: 'Screen leaves' },
  leaf_count: { ar: 'إجمالي الضلف', en: 'Total leaves' },
  track_count: { ar: 'عدد المجاري', en: 'Tracks' },
  glass_layers: { ar: 'عدد طبقات الزجاج', en: 'Glass layers' },
  glass_total_thickness: { ar: 'سمك الزجاج الكلي (مم)', en: 'Glass total thickness (mm)' },
  has_screen: { ar: 'يوجد سلك (1/0)', en: 'Has screen (1/0)' },
  perimeter_mm: { ar: 'محيط الفتحة (مم)', en: 'Opening perimeter (mm)' },
  area_m2: { ar: 'مساحة الفتحة (م²)', en: 'Opening area (m²)' },
};

export class DslError extends Error {
  constructor(public code: string, public detail: string) {
    super(`${code}: ${detail}`);
  }
}

export class MissingParamError extends Error {
  constructor(public param: string) {
    super(`missing_param: ${param}`);
  }
}

export interface ValidationIssue {
  code: string;
  detail: string;
}

export function validateExpr(e: unknown, known: Set<string>, params: Set<string>, issues: ValidationIssue[], depth = 0, counter = { n: 0 }): void {
  counter.n++;
  if (counter.n > MAX_EXPR_NODES) {
    issues.push({ code: 'expr_too_complex', detail: `>${MAX_EXPR_NODES} nodes` });
    return;
  }
  if (depth > MAX_EXPR_DEPTH) {
    issues.push({ code: 'expr_too_deep', detail: `depth>${MAX_EXPR_DEPTH}` });
    return;
  }
  if (!e || typeof e !== 'object' || Array.isArray(e)) {
    issues.push({ code: 'expr_invalid', detail: JSON.stringify(e)?.slice(0, 60) ?? 'undefined' });
    return;
  }
  const o = e as Record<string, unknown>;
  const keys = Object.keys(o);
  if ('lit' in o) {
    if (keys.length !== 1 || typeof o.lit !== 'number' || !Number.isFinite(o.lit)) issues.push({ code: 'expr_bad_literal', detail: String(o.lit) });
    return;
  }
  if ('var' in o) {
    if (keys.length !== 1 || typeof o.var !== 'string' || !known.has(o.var)) issues.push({ code: 'expr_unknown_variable', detail: String(o.var) });
    return;
  }
  if ('param' in o) {
    if (keys.length !== 1 || typeof o.param !== 'string' || !params.has(o.param)) issues.push({ code: 'expr_unknown_param', detail: String(o.param) });
    return;
  }
  if (typeof o.op !== 'string' || !Array.isArray(o.args) || keys.some((k) => k !== 'op' && k !== 'args')) {
    issues.push({ code: 'expr_invalid', detail: JSON.stringify(o).slice(0, 60) });
    return;
  }
  const n = o.args.length;
  if (NARY.has(o.op)) {
    if (n < 1) issues.push({ code: 'expr_arity', detail: o.op });
  } else if (UNARY.has(o.op)) {
    if (n !== 1) issues.push({ code: 'expr_arity', detail: o.op });
  } else if (BINARY.has(o.op)) {
    if (n !== 2) issues.push({ code: 'expr_arity', detail: o.op });
  } else if (o.op === 'if') {
    if (n !== 3) issues.push({ code: 'expr_arity', detail: o.op });
  } else {
    issues.push({ code: 'expr_unknown_operator', detail: o.op });
    return;
  }
  for (const a of o.args) validateExpr(a, known, params, issues, depth + 1, counter);
}

export function exprRefs(e: Expr, out = new Set<string>()): Set<string> {
  if ('var' in e) out.add(e.var);
  else if ('op' in e) for (const a of e.args) exprRefs(a, out);
  return out;
}

/** Topologically order derived variables; detects cycles. */
export function orderDerived(derived: Recipe['derived']): { order: string[]; cycle: string | null } {
  const names = new Set(derived.map((d) => d.name));
  const deps = new Map(derived.map((d) => [d.name, [...exprRefs(d.expr)].filter((r) => names.has(r))]));
  const order: string[] = [];
  const state = new Map<string, 1 | 2>();
  let cycle: string | null = null;
  const visit = (n: string) => {
    if (cycle) return;
    const s = state.get(n);
    if (s === 2) return;
    if (s === 1) {
      cycle = n;
      return;
    }
    state.set(n, 1);
    for (const d of deps.get(n) ?? []) visit(d);
    state.set(n, 2);
    order.push(n);
  };
  for (const d of derived) visit(d.name);
  return { order, cycle };
}

export function validateRecipe(r: Recipe): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const params = new Set(r.params.map((p) => p.name));
  const derivedNames = r.derived.map((d) => d.name);
  const known = new Set([...Object.keys(OPENING_VARIABLES), ...derivedNames]);
  const seen = new Set<string>();
  for (const p of r.params) {
    if (!/^[a-z][a-z0-9_]{0,48}$/.test(p.name)) issues.push({ code: 'param_bad_name', detail: p.name });
    if (seen.has(p.name)) issues.push({ code: 'duplicate_name', detail: p.name });
    seen.add(p.name);
    if (p.value != null && !Number.isFinite(p.value)) issues.push({ code: 'param_bad_value', detail: p.name });
  }
  for (const d of r.derived) {
    if (!/^[a-z][a-z0-9_]{0,48}$/.test(d.name) || d.name in OPENING_VARIABLES) issues.push({ code: 'derived_bad_name', detail: d.name });
    if (seen.has(d.name)) issues.push({ code: 'duplicate_name', detail: d.name });
    seen.add(d.name);
    validateExpr(d.expr, known, params, issues);
  }
  const { cycle } = orderDerived(r.derived);
  if (cycle) issues.push({ code: 'derived_cycle', detail: cycle });
  for (const c of r.components) {
    if (!c.role) issues.push({ code: 'component_missing_role', detail: c.id });
    for (const k of ['count', 'lengthMm', 'widthMm', 'heightMm', 'quantity', 'condition'] as const) {
      const ex = c[k];
      if (ex !== undefined) validateExpr(ex, known, params, issues);
    }
    if ((c.kind === 'profile' || c.kind === 'reinforcement') && !c.lengthMm) issues.push({ code: 'component_missing_length', detail: c.id });
    if ((c.kind === 'glass' || c.kind === 'mesh') && (!c.widthMm || !c.heightMm)) issues.push({ code: 'component_missing_size', detail: c.id });
  }
  return issues;
}

export type Scope = Map<string, Decimal>;

/** Evaluate; throws MissingParamError when a referenced param has no value. Booleans are 1/0. */
export function evalExpr(e: Expr, vars: Scope, params: Map<string, number | null>): Decimal {
  if ('lit' in e) return new Decimal(e.lit);
  if ('var' in e) {
    const v = vars.get(e.var);
    if (v === undefined) throw new DslError('unknown_variable', e.var);
    return v;
  }
  if ('param' in e) {
    const v = params.get(e.param);
    if (v === undefined) throw new DslError('unknown_param', e.param);
    if (v === null) throw new MissingParamError(e.param);
    return new Decimal(v);
  }
  const a = e.args.map((x) => () => evalExpr(x, vars, params));
  const b = (d: Decimal) => (d.isZero() ? 0 : 1);
  switch (e.op) {
    case 'add':
      return a.reduce((s, f) => s.plus(f()), new Decimal(0));
    case 'sub':
      return a.slice(1).reduce((s, f) => s.minus(f()), a[0]());
    case 'mul':
      return a.reduce((s, f) => s.times(f()), new Decimal(1));
    case 'div': {
      let s = a[0]();
      for (const f of a.slice(1)) {
        const d = f();
        if (d.isZero()) throw new DslError('division_by_zero', JSON.stringify(e).slice(0, 80));
        s = s.div(d);
      }
      return s;
    }
    case 'min':
      return Decimal.min(...a.map((f) => f()));
    case 'max':
      return Decimal.max(...a.map((f) => f()));
    case 'ceil':
      return a[0]().ceil();
    case 'floor':
      return a[0]().floor();
    case 'round':
      return a[0]().toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
    case 'neg':
      return a[0]().neg();
    case 'abs':
      return a[0]().abs();
    case 'not':
      return new Decimal(b(a[0]()) ? 0 : 1);
    case 'and':
      return new Decimal(a.every((f) => b(f())) ? 1 : 0);
    case 'or':
      return new Decimal(a.some((f) => b(f())) ? 1 : 0);
    case 'gt':
      return new Decimal(a[0]().gt(a[1]()) ? 1 : 0);
    case 'gte':
      return new Decimal(a[0]().gte(a[1]()) ? 1 : 0);
    case 'lt':
      return new Decimal(a[0]().lt(a[1]()) ? 1 : 0);
    case 'lte':
      return new Decimal(a[0]().lte(a[1]()) ? 1 : 0);
    case 'eq':
      return new Decimal(a[0]().eq(a[1]()) ? 1 : 0);
    case 'neq':
      return new Decimal(a[0]().eq(a[1]()) ? 0 : 1);
    case 'if':
      return b(a[0]()) ? a[1]() : a[2]();
  }
}

/** Human-readable formula (for the visual editor preview and traces). */
export function formatExpr(e: Expr, labels: (name: string) => string = (n) => n): string {
  if ('lit' in e) return String(e.lit);
  if ('var' in e) return labels(e.var);
  if ('param' in e) return `[${labels(e.param)}]`;
  const f = (x: Expr) => formatExpr(x, labels);
  const sym: Record<string, string> = { add: ' + ', sub: ' − ', mul: ' × ', div: ' ÷ ', gt: ' > ', gte: ' ≥ ', lt: ' < ', lte: ' ≤ ', eq: ' = ', neq: ' ≠ ', and: ' و ', or: ' أو ' };
  if (sym[e.op]) return `(${e.args.map(f).join(sym[e.op])})`;
  if (e.op === 'if') return `إذا ${f(e.args[0])} ← ${f(e.args[1])} وإلا ${f(e.args[2])}`;
  return `${e.op}(${e.args.map(f).join(', ')})`;
}

// Small builder helpers used by recipe templates and the visual formula builder.
export const lit = (n: number): Expr => ({ lit: n });
export const v = (name: string): Expr => ({ var: name });
export const p = (name: string): Expr => ({ param: name });
export const add = (...args: Expr[]): Expr => ({ op: 'add', args });
export const sub = (...args: Expr[]): Expr => ({ op: 'sub', args });
export const mul = (...args: Expr[]): Expr => ({ op: 'mul', args });
export const div = (...args: Expr[]): Expr => ({ op: 'div', args });
export const ceil = (a: Expr): Expr => ({ op: 'ceil', args: [a] });
export const gt = (a: Expr, b: Expr): Expr => ({ op: 'gt', args: [a, b] });
export const iff = (c: Expr, a: Expr, b: Expr): Expr => ({ op: 'if', args: [c, a, b] });
