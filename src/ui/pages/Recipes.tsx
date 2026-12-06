import { useMemo, useState } from 'react';
import { useApp } from '../app';
import { TopBar } from '../Shell';
import { Badge, Combo, Field, NumInput, Select, TechBadge, TextInput } from '../components';
import { OPENING_VARIABLES, MissingParamError, evalExpr, orderDerived, validateRecipe } from '../../domain/dsl';
import { exprToText, parseExpr } from '../../domain/exprParse';
import { ROLES, roleLabel } from '../../domain/roles';
import { instantiateTemplate, templateForFamily } from '../../domain/recipeTemplates';
import { newId } from '../../data/db';
import { resolveRole } from '../../domain/catalog';
import { RoleItemPicker } from '../RoleItemPicker';
import { Decimal } from '../../domain/money';
import { FAMILY, SOURCE, TECH } from '../labels';
import type { ComponentKind, Expr, Recipe, RecipeComponent, RecipeParam, SourceKind, TechStatus } from '../../domain/types';

const KIND: Record<ComponentKind, { ar: string; en: string }> = {
  profile: { ar: 'قطاع', en: 'Profile' },
  reinforcement: { ar: 'حديد تسليح', en: 'Reinforcement' },
  glass: { ar: 'زجاج', en: 'Glass' },
  mesh: { ar: 'سلك', en: 'Mesh' },
  hardware: { ar: 'إكسسوار', en: 'Hardware' },
  consumable: { ar: 'مستهلكات', en: 'Consumable' },
};

const ISSUE: Record<string, string> = {
  param_bad_name: 'اسم بند غير صالح',
  duplicate_name: 'اسم مكرر',
  param_bad_value: 'قيمة غير صالحة',
  derived_bad_name: 'اسم قيمة محسوبة غير صالح',
  derived_cycle: 'قيم محسوبة تعتمد على بعضها في دائرة',
  component_missing_role: 'مكوّن بدون دور',
  component_missing_length: 'قطاع بدون معادلة طول',
  component_missing_size: 'زجاج/سلك بدون مقاس',
  unknown_var: 'متغير غير معروف',
  unknown_param: 'بند غير معروف',
};

export function RecipesPage({ recipeId }: { recipeId?: string }) {
  const { db, rev, t, lang, go } = useApp();
  const recipes = useMemo(() => db.recipes.list(), [db, rev]);
  const systems = useMemo(() => new Map(db.systems.list().map((s) => [s.id, s])), [db, rev]);
  const brands = useMemo(() => new Map(db.brands.list().map((b) => [b.id, b])), [db, rev]);
  const [q, setQ] = useState('');
  const sel = recipes.find((r) => r.id === recipeId) ?? null;
  const label = (r: Recipe) => {
    const s = r.systemId ? systems.get(r.systemId) : null;
    const b = s ? brands.get(s.brandId)?.nameAr ?? '' : t('عام', 'Generic');
    return r.nameAr.includes(b) ? r.nameAr : `${b} — ${r.nameAr}`;
  };
  const list = recipes.filter((r) => label(r).includes(q)).sort((a, b) => label(a).localeCompare(label(b), 'ar'));
  return (
    <>
      <TopBar title={t('قواعد التصنيع (الوصفات)', 'Manufacturing rules (recipes)')} />
      <div className="content stack">
        <div className="alert info small">{t('الوصفة تحدد القطع المطلوبة لكل فتحة: عدد كل قطاع وطوله، مقاس الزجاج والسلك، والإكسسوارات. كل قيمة رقمية (خصومات، تداخلات) يجب أن تأتي من مستند المصنع أو قياس فعلي في الورشة. القيم المقترحة للاسترشاد فقط ولا تُستخدم تلقائياً.', 'A recipe defines the pieces per opening. Every numeric value must come from the manufacturer or a factory measurement. Suggested values are hints only.')}</div>
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <div className="card" style={{ width: 320, flexShrink: 0 }}>
            <input className="input" placeholder={t('بحث', 'Search')} value={q} onChange={(e) => setQ(e.target.value)} />
            <div className="stack" style={{ gap: 4, marginTop: 8, maxHeight: '70vh', overflow: 'auto' }}>
              {list.map((r) => {
                const missing = r.params.filter((p) => p.value == null).length;
                return (
                  <button key={r.id} className={`nav-item light ${sel?.id === r.id ? 'active' : ''}`} style={{ textAlign: 'start' }} onClick={() => go({ page: 'recipes', recipeId: r.id })}>
                    <span className="grow">{label(r)}</span>
                    <TechBadge status={r.status} />
                    {missing > 0 && <Badge tone="err">{missing}</Badge>}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="grow" style={{ minWidth: 0 }}>{sel ? <RecipeEditor key={sel.id} r={sel} /> : <div className="card muted">{t('اختر وصفة من القائمة.', 'Choose a recipe.')}</div>}</div>
        </div>
      </div>
      {lang === 'en' && null}
    </>
  );
}

function FormulaInput({ value, params, onCommit, placeholder }: { value: Expr | undefined; params: Set<string>; onCommit: (e: Expr | undefined) => void; placeholder?: string }) {
  const [text, setText] = useState(value ? exprToText(value) : '');
  const [err, setErr] = useState<string | null>(null);
  const commit = () => {
    if (!text.trim()) {
      setErr(null);
      onCommit(undefined);
      return;
    }
    try {
      onCommit(parseExpr(text, params));
      setErr(null);
    } catch (e) {
      setErr(String((e as Error).message));
    }
  };
  return (
    <div>
      <input className={`input ltr mono ${err ? 'invalid' : ''}`} value={text} placeholder={placeholder} onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && commit()} style={{ fontSize: 12 }} />
      {err && <div className="small" style={{ color: 'var(--err)' }}>{err}</div>}
    </div>
  );
}

function RecipeEditor({ r }: { r: Recipe }) {
  const { db, t, lang, toast } = useApp();
  const paramNames = new Set(r.params.map((p) => p.name));
  const issues = validateRecipe(r);
  const save = (patch: Partial<Recipe>) => {
    const next: Recipe = { ...r, ...patch, updatedAt: new Date().toISOString() };
    // A verified recipe that changes goes back to "estimate only" until re-verified.
    if (r.status === 'VERIFIED' && !('status' in patch)) {
      next.status = 'ESTIMATE_ONLY';
      next.version = r.version + 1;
      toast(t('تم تعديل وصفة معتمدة: أصبحت «للتقدير فقط» حتى تعتمدها مرة أخرى.', 'Verified recipe changed: now "estimate only" until re-verified.'));
    }
    db.recipes.put(next);
    db.logAudit({ entity: 'recipe', entityId: r.id, action: 'update', summary: r.nameAr });
  };
  const setParam = (name: string, patch: Partial<RecipeParam>) => save({ params: r.params.map((p) => (p.name === name ? { ...p, ...patch } : p)) });
  const setComp = (id: string, patch: Partial<RecipeComponent>) => save({ components: r.components.map((c) => (c.id === id ? { ...c, ...patch } : c)) });
  const missing = r.params.filter((p) => p.value == null);
  const assumed = r.params.filter((p) => p.value != null && p.source === 'ESTIMATE_ASSUMPTION');
  const canVerify = missing.length === 0 && assumed.length === 0 && issues.length === 0 && r.productionAllowed;
  const setStatus = (s: TechStatus) => {
    if (s === 'VERIFIED' && !canVerify) {
      toast(t('لا يمكن الاعتماد: يجب إدخال كل القيم من مصدر موثق (مستند المصنع أو قياس الورشة) وبدون أخطاء.', 'Cannot verify: all values must come from a documented source, with no errors.'), 'err');
      return;
    }
    if (s === 'ESTIMATE_ONLY' && missing.length) {
      toast(t('أكمل كل القيم أولاً (يمكن أن تكون افتراضات).', 'Fill all values first (assumptions allowed).'), 'err');
      return;
    }
    save({ status: s, version: r.version + 1 });
  };
  const resetFromTemplate = () => {
    const tp = templateForFamily(r.family);
    if (!tp) return;
    const fresh = instantiateTemplate(tp, { id: r.id, systemId: r.systemId, key: r.key, status: 'DRAFT', now: new Date().toISOString(), nameSuffix: '' });
    // keep values the owner already entered for parameters that still exist
    const params = fresh.params.map((p) => {
      const old = r.params.find((x) => x.name === p.name);
      return old ? { ...p, value: old.value, source: old.source, evidence: old.evidence } : p;
    });
    save({ components: fresh.components, derived: fresh.derived, params, status: 'DRAFT', version: r.version + 1 });
  };
  return (
    <div className="stack">
      <div className="card">
        <div className="row">
          <h2 className="grow" style={{ margin: 0 }}>
            {r.nameAr} <span className="small muted">v{r.version}</span>
          </h2>
          <TechBadge status={r.status} />
          {!r.productionAllowed && <Badge tone="warn">{t('شكل تقديري — غير صالح للإنتاج', 'Indicative geometry — not for production')}</Badge>}
        </div>
        <div className="grid g4" style={{ marginTop: 10 }}>
          <Field label={t('الاسم', 'Name')}>
            <TextInput value={r.nameAr} onCommit={(v) => v && save({ nameAr: v })} />
          </Field>
          <Field label={t('نوع الفتحة', 'Opening family')}>
            <span>{FAMILY[r.family][lang]}</span>
          </Field>
          <Field label={t('الحالة', 'Status')} hint={canVerify ? undefined : t('الاعتماد يتطلب كل القيم من مصدر موثق', 'Verification needs documented values')}>
            <Select value={r.status} onChange={setStatus} options={(Object.keys(TECH) as TechStatus[]).map((k) => ({ value: k, label: TECH[k][lang] }))} />
          </Field>
          <Field label={t('المراجع (من اعتمد القيم)', 'Reviewer')}>
            <TextInput value={r.reviewer ?? ''} onCommit={(v) => save({ reviewer: v || null })} />
          </Field>
          <Field label={t('المصدر / المستند', 'Source document')}>
            <TextInput value={r.source ?? ''} onCommit={(v) => save({ source: v || null })} />
          </Field>
          <Field label={t('ملاحظات', 'Notes')}>
            <TextInput value={r.notes} onCommit={(v) => save({ notes: v })} />
          </Field>
        </div>
        <div className="row small" style={{ marginTop: 8 }}>
          {missing.length > 0 && <Badge tone="err">{t(`${missing.length} قيمة ناقصة`, `${missing.length} missing`)}</Badge>}
          {assumed.length > 0 && <Badge tone="warn">{t(`${assumed.length} قيمة افتراضية`, `${assumed.length} assumed`)}</Badge>}
          {issues.length > 0 && <Badge tone="err">{t(`${issues.length} خطأ في المعادلات`, `${issues.length} formula errors`)}</Badge>}
          <div className="grow" />
          <button className="btn sm" onClick={resetFromTemplate}>
            ↺ {t('إعادة المكونات من القالب', 'Reset components from template')}
          </button>
        </div>
        {issues.length > 0 && (
          <div className="alert err small" style={{ marginTop: 8 }}>
            {issues.map((i, k) => (
              <div key={k}>
                {ISSUE[i.code] ?? i.code}: <span className="ltr mono">{i.detail}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h2>{t('القيم الفنية (الخصومات والتداخلات والكميات)', 'Technical values')}</h2>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table className="t">
            <thead>
              <tr>
                <th>{t('البند', 'Parameter')}</th>
                <th>{t('القيمة', 'Value')}</th>
                <th>{t('المصدر', 'Source')}</th>
                <th>{t('الدليل (صفحة/مستند/من قاس)', 'Evidence')}</th>
                <th>{t('مقترح (غير معتمد)', 'Suggested (unverified)')}</th>
              </tr>
            </thead>
            <tbody>
              {r.params.map((p) => (
                <tr key={p.name}>
                  <td>
                    {lang === 'ar' ? p.labelAr : p.labelEn}
                    <div className="small muted ltr mono">[{p.name}]</div>
                    {p.helpAr && <div className="small muted">{p.helpAr}</div>}
                  </td>
                  <td className="cell-edit" style={{ width: 130 }}>
                    <NumInput value={p.value} unit={p.unit === 'mm' ? t('مم', 'mm') : p.unit === 'pct' ? '%' : undefined} onCommit={(v) => setParam(p.name, { value: v == null ? null : Number(v), source: v == null ? null : p.source ?? 'OWNER_INPUT' })} />
                  </td>
                  <td className="cell-edit" style={{ width: 200 }}>
                    <select value={p.source ?? ''} disabled={p.value == null} onChange={(e) => setParam(p.name, { source: (e.target.value || null) as SourceKind | null })}>
                      <option value="">—</option>
                      {(Object.keys(SOURCE) as SourceKind[]).map((k) => (
                        <option key={k} value={k}>
                          {SOURCE[k][lang]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="cell-edit">
                    <TextInput value={p.evidence ?? ''} onCommit={(v) => setParam(p.name, { evidence: v || null })} />
                  </td>
                  <td className="small">
                    {p.suggested != null ? (
                      <>
                        <span className="num muted">{p.suggested}</span>{' '}
                        {p.value == null && (
                          <button className="btn ghost sm" onClick={() => setParam(p.name, { value: p.suggested, source: 'ESTIMATE_ASSUMPTION', evidence: 'قيمة مقترحة غير معتمدة' })}>
                            {t('استخدم كافتراض', 'Use as assumption')}
                          </button>
                        )}
                      </>
                    ) : (
                      '—'
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {r.derived.length > 0 && (
        <div className="card">
          <h2>{t('قيم محسوبة', 'Derived values')}</h2>
          {r.derived.map((d, i) => (
            <div key={d.name} className="row" style={{ marginBottom: 6 }}>
              <span style={{ width: 220 }}>
                {d.labelAr ?? d.name} <span className="small muted ltr mono">{d.name}</span>
              </span>
              <div className="grow">
                <FormulaInput value={d.expr} params={paramNames} onCommit={(e) => e && save({ derived: r.derived.map((x, j) => (j === i ? { ...x, expr: e } : x)) })} />
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <div className="row">
          <h2 className="grow">{t('مكونات الفتحة', 'Components per opening')}</h2>
          <button className="btn sm primary" onClick={() => save({ components: [...r.components, { id: newId('cmp'), role: '', kind: 'profile', labelAr: t('مكوّن جديد', 'New component'), labelEn: '', count: { lit: 1 }, lengthMm: { var: 'W' }, cutAngle: 'MITER_45' }] })}>
            ＋ {t('مكوّن', 'Component')}
          </button>
        </div>
        <p className="small muted">
          {t('المتغيرات المتاحة:', 'Variables:')}{' '}
          {Object.entries(OPENING_VARIABLES).map(([k, v]) => (
            <span key={k} title={lang === 'ar' ? v.ar : v.en} className="ltr mono" style={{ marginInlineEnd: 8 }}>
              {k}
            </span>
          ))}
          — {t('البنود تُكتب بين أقواس مربعة مثل', 'Parameters in brackets, e.g.')} <span className="ltr mono">[frame_deduction]</span>. {t('الدوال:', 'Functions:')} <span className="ltr mono">ceil floor round min max if</span>
        </p>
        <div className="table-wrap" style={{ maxHeight: 'none' }}>
          <table className="t">
            <thead>
              <tr>
                <th>{t('المكوّن', 'Component')}</th>
                <th>{t('النوع', 'Kind')}</th>
                <th>{t('الدور (يربطه بالصنف)', 'Role (links to item)')}</th>
                <th>{t('العدد', 'Count')}</th>
                <th>{t('الطول / العرض مم', 'Length / width mm')}</th>
                <th>{t('الارتفاع مم', 'Height mm')}</th>
                <th>{t('الزاوية', 'Angle')}</th>
                <th>{t('شرط', 'Condition')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {r.components.map((c) => (
                <tr key={c.id}>
                  <td className="cell-edit" style={{ minWidth: 140 }}>
                    <TextInput value={c.labelAr} onCommit={(v) => setComp(c.id, { labelAr: v })} />
                  </td>
                  <td className="cell-edit">
                    <select value={c.kind} onChange={(e) => setComp(c.id, { kind: e.target.value as ComponentKind })}>
                      {(Object.keys(KIND) as ComponentKind[]).map((k) => (
                        <option key={k} value={k}>
                          {KIND[k][lang]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td style={{ minWidth: 180 }}>
                    <Combo value={c.role || null} options={ROLES.map((x) => ({ value: x.key, label: lang === 'ar' ? x.ar : x.en }))} onChange={(v) => setComp(c.id, { role: v ?? '' })} ariaLabel={roleLabel(c.role, lang)} />
                  </td>
                  <td style={{ width: 130 }}>
                    <FormulaInput value={c.count} params={paramNames} onCommit={(e) => e && setComp(c.id, { count: e })} />
                  </td>
                  <td style={{ minWidth: 170 }}>
                    {c.kind === 'hardware' || c.kind === 'consumable' ? (
                      <span className="small muted">—</span>
                    ) : (
                      <FormulaInput value={c.kind === 'glass' || c.kind === 'mesh' ? c.widthMm : c.lengthMm} params={paramNames} onCommit={(e) => setComp(c.id, c.kind === 'glass' || c.kind === 'mesh' ? { widthMm: e } : { lengthMm: e })} />
                    )}
                  </td>
                  <td style={{ minWidth: 150 }}>{c.kind === 'glass' || c.kind === 'mesh' ? <FormulaInput value={c.heightMm} params={paramNames} onCommit={(e) => setComp(c.id, { heightMm: e })} /> : <span className="small muted">—</span>}</td>
                  <td className="cell-edit">
                    {c.kind === 'profile' || c.kind === 'reinforcement' ? (
                      <select value={c.cutAngle ?? 'SQUARE_90'} onChange={(e) => setComp(c.id, { cutAngle: e.target.value as RecipeComponent['cutAngle'] })}>
                        <option value="MITER_45">45°</option>
                        <option value="SQUARE_90">90°</option>
                      </select>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td style={{ width: 150 }}>
                    <FormulaInput value={c.condition} params={paramNames} placeholder={t('دائماً', 'always')} onCommit={(e) => setComp(c.id, { condition: e })} />
                  </td>
                  <td>
                    <button className="btn ghost sm" onClick={() => save({ components: r.components.filter((x) => x.id !== c.id) })}>
                      🗑
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      {r.systemId && <RoleLinks r={r} systemId={r.systemId} />}
      <RecipeTester r={r} />
    </div>
  );
}

/** Evaluate the recipe for a sample opening so the owner can check each formula against a real job. */
function RecipeTester({ r }: { r: Recipe }) {
  const { t, lang } = useApp();
  const [W, setW] = useState(1500);
  const [H, setH] = useState(1200);
  const [gl, setGl] = useState(2);
  const [sl, setSl] = useState(1);
  const out = useMemo(() => {
    const vars = new Map<string, Decimal>();
    const set = (k: string, v: number) => vars.set(k, new Decimal(v));
    set('W', W);
    set('H', H);
    set('glass_leaves', gl);
    set('screen_leaves', sl);
    set('leaf_count', gl + sl);
    set('track_count', sl > 0 ? 3 : 2);
    set('glass_layers', 2);
    set('glass_total_thickness', 24);
    set('has_screen', sl > 0 ? 1 : 0);
    set('perimeter_mm', 2 * (W + H));
    set('area_m2', (W * H) / 1e6);
    const params = new Map(r.params.map((p) => [p.name, p.value]));
    const errs: string[] = [];
    const { order, cycle } = orderDerived(r.derived);
    if (cycle) return { rows: [], errs: [`cycle: ${cycle}`] };
    for (const n of order) {
      const d = r.derived.find((x) => x.name === n)!;
      try {
        vars.set(n, evalExpr(d.expr, vars, params));
      } catch (e) {
        if (!(e instanceof MissingParamError)) errs.push(`${n}: ${(e as Error).message}`);
      }
    }
    const rows = r.components.map((c) => {
      const ev = (e?: Expr) => {
        if (!e) return '—';
        try {
          return evalExpr(e, vars, params).toDecimalPlaces(1).toString();
        } catch (err) {
          if (err instanceof MissingParamError) {
            const p = r.params.find((x) => x.name === err.param);
            return `❓ ${p ? (lang === 'ar' ? p.labelAr : p.labelEn) : err.param}`;
          }
          return `⚠ ${(err as Error).message}`;
        }
      };
      const cond = c.condition ? ev(c.condition) : '1';
      return { c, active: cond !== '0', count: ev(c.count), a: ev(c.kind === 'glass' || c.kind === 'mesh' ? c.widthMm : c.lengthMm), b: ev(c.heightMm) };
    });
    return { rows, errs };
  }, [r, W, H, gl, sl, lang]);
  return (
    <div className="card">
      <h2>{t('تجربة الوصفة على فتحة', 'Test the recipe on an opening')}</h2>
      <div className="grid g4">
        <Field label={t('العرض', 'Width')}>
          <NumInput value={W} integer min={1} unit={t('مم', 'mm')} allowEmpty={false} onCommit={(v) => setW(Number(v))} />
        </Field>
        <Field label={t('الارتفاع', 'Height')}>
          <NumInput value={H} integer min={1} unit={t('مم', 'mm')} allowEmpty={false} onCommit={(v) => setH(Number(v))} />
        </Field>
        <Field label={t('ضلف زجاج', 'Glass leaves')}>
          <NumInput value={gl} integer min={0} allowEmpty={false} onCommit={(v) => setGl(Number(v))} />
        </Field>
        <Field label={t('ضلف سلك', 'Screen leaves')}>
          <NumInput value={sl} integer min={0} allowEmpty={false} onCommit={(v) => setSl(Number(v))} />
        </Field>
      </div>
      {out.errs.map((e, i) => (
        <div key={i} className="alert err small">
          {e}
        </div>
      ))}
      <table className="t" style={{ marginTop: 8 }}>
        <thead>
          <tr>
            <th>{t('المكوّن', 'Component')}</th>
            <th>{t('العدد', 'Count')}</th>
            <th>{t('الطول/العرض', 'Length/width')}</th>
            <th>{t('الارتفاع', 'Height')}</th>
          </tr>
        </thead>
        <tbody>
          {out.rows
            .filter((x) => x.active)
            .map(({ c, count, a, b }) => (
              <tr key={c.id}>
                <td>
                  {c.labelAr} <span className="small muted">({KIND[c.kind][lang]})</span>
                </td>
                <td className="num">{count}</td>
                <td className="num">{a}</td>
                <td className="num">{b}</td>
              </tr>
            ))}
        </tbody>
      </table>
      <p className="small muted">{t('❓ = قيمة ناقصة في الوصفة. الأرقام هنا للمراجعة فقط.', '❓ = missing value. For review only.')}</p>
    </div>
  );
}


/** Which catalog item fills each component of this system. Automatic when exactly one item matches. */
function RoleLinks({ r, systemId }: { r: Recipe; systemId: string }) {
  const { db, rev, t, lang } = useApp();
  const cat = useMemo(() => db.catalogSnapshot(), [db, rev]);
  const roles = [...new Map(r.components.filter((c) => c.role && c.kind !== 'glass').map((c) => [c.role, c])).values()];
  return (
    <div className="card">
      <h2>{t('ربط المكونات بأصناف الكتالوج', 'Link components to catalog items')}</h2>
      <p className="small muted">{t('لكل مكوّن يحدد البرنامج الصنف تلقائياً إذا وُجد صنف واحد مطابق. إذا وُجد أكثر من صنف أو لا يوجد، اختر الصنف المستخدم فعلاً — يُحفظ لهذا النظام ويُستخدم في كل المقايسات.', 'One matching item is used automatically. When several or none match, choose the item actually used; it is saved for this system.')}</p>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="t">
          <thead>
            <tr>
              <th>{t('المكوّن', 'Component')}</th>
              <th>{t('الحالة', 'Status')}</th>
              <th>{t('الصنف المستخدم', 'Item used')}</th>
            </tr>
          </thead>
          <tbody>
            {roles.map((c) => {
              const res = resolveRole(cat, c.role, systemId, null);
              // Profiles exist once per colour: report the per-colour resolution when there is no colour-free item.
              const perColor = res.kind === 'missing' ? cat.colors.map((col) => resolveRole(cat, c.role, systemId, col.id)) : [];
              if (perColor.some((x) => x.kind === 'ambiguous'))
                return (
                  <tr key={c.role}>
                    <td>
                      {roleLabel(c.role, lang)}
                      <div className="small muted">{c.labelAr}</div>
                    </td>
                    <td>
                      <Badge tone="warn">{t('أكثر من صنف لنفس اللون — اختر', 'Several items per colour — choose')}</Badge>
                    </td>
                    <td>
                      <RoleItemPicker role={c.role} colorGroup={null} systemIds={[systemId]} />
                    </td>
                  </tr>
                );
              if (perColor.some((x) => x.kind === 'ok'))
                return (
                  <tr key={c.role}>
                    <td>
                      {roleLabel(c.role, lang)}
                      <div className="small muted">{c.labelAr}</div>
                    </td>
                    <td>
                      <Badge tone="ok">{t(`يُختار حسب لون الفتحة (${perColor.filter((x) => x.kind === 'ok').length} لون)`, `Picked by opening colour (${perColor.filter((x) => x.kind === 'ok').length} colours)`)}</Badge>
                    </td>
                    <td className="small muted">—</td>
                  </tr>
                );
              return (
                <tr key={c.role}>
                  <td>
                    {roleLabel(c.role, lang)}
                    <div className="small muted">{c.labelAr}</div>
                  </td>
                  <td>
                    {res.kind === 'ok' ? (
                      <Badge tone="ok">
                        {t('مربوط', 'Linked')}: {res.material.code ? `${res.material.code} — ` : ''}
                        {res.material.nameAr}
                      </Badge>
                    ) : res.kind === 'ambiguous' ? (
                      <Badge tone="warn">{t(`${res.candidates.length} أصناف مطابقة — اختر واحداً`, `${res.candidates.length} matches — choose one`)}</Badge>
                    ) : (
                      <Badge tone="err">{t('لا يوجد صنف', 'No item')}</Badge>
                    )}
                  </td>
                  <td>
                    <RoleItemPicker role={c.role} colorGroup={null} systemIds={[systemId]} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="small muted">{t('ملاحظة: القطاعات الملونة تُختار تلقائياً حسب لون الفتحة. الزجاج يُختار من تفاصيل كل فتحة.', 'Coloured profiles are picked by the opening colour; glass is chosen per opening.')}</p>
    </div>
  );
}
