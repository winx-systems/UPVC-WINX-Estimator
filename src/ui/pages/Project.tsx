import { useEffect, useMemo, useState } from 'react';
import { useApp, errorText } from '../app';
import { TopBar } from '../Shell';
import { Badge, Combo, Field, GateBadge, Money, NumInput, Select, Tabs, TextInput, saveBytes } from '../components';
import { OpeningSvg } from '../OpeningSvg';
import { RoleItemPicker } from '../RoleItemPicker';
import { QuickSetupDialog } from '../QuickSetup';
import { createQuote, estimateProject, lineDefaultsFor, newLine, saveEstimate, saveProject } from '../../services/estimates';
import { exportEstimateXlsx } from '../../services/exports';
import { pickRecipe } from '../../domain/catalog';
import { catLabel, diagTextFull, FAMILY, GATE, LINE_STATUS, SOURCE, unitLabel } from '../labels';
import { OPENING_FAMILIES, type CostSettings, type EstimateResult, type OpeningLine, type Project, type Recipe } from '../../domain/types';
import { fmtNum } from '../../domain/money';

type Tab = 'openings' | 'costs' | 'rules' | 'results' | 'history';

export function ProjectPage({ id, tab }: { id: string; tab?: string }) {
  const { db, rev, t, lang, toast, go } = useApp();
  const stored = useMemo(() => db.projects.get(id), [db, rev, id]);
  const [cur, setCur] = useState<Tab>((tab as Tab) || 'openings');
  const [asOf, setAsOf] = useState(new Date().toISOString().slice(0, 10));
  const p = stored;
  const result = useMemo(() => {
    if (!p) return null;
    try {
      return estimateProject(db, p, asOf);
    } catch (e) {
      return { error: String((e as Error).message) } as const;
    }
  }, [db, rev, p, asOf]);
  if (!p) return <div className="content">{t('المشروع غير موجود', 'Project not found')}</div>;
  const update = (patch: Partial<Project>) => saveProject(db, { ...p, ...patch });
  const res = result && !('error' in result) ? result : null;
  const blocking = res?.diagnostics.filter((d) => d.severity === 'blocking' || d.severity === 'error').length ?? 0;

  return (
    <>
      <TopBar title={p.name}>
        {res && <GateBadge gate={res.gate} />}
        <button className="btn" onClick={() => go({ page: 'projects' })}>
          {t('كل المشاريع', 'All projects')}
        </button>
        <button
          className="btn primary"
          disabled={!res}
          onClick={() => {
            if (!res) return;
            saveEstimate(db, p, res);
            toast(t('تم حفظ نسخة من التقدير (لن تتغير بتغير الأسعار لاحقاً).', 'Estimate snapshot saved (frozen against later price changes).'));
          }}
        >
          💾 {t('حفظ نسخة من التقدير', 'Save estimate snapshot')}
        </button>
      </TopBar>
      <div className="content stack">
        <div className="card">
          <div className="grid g4">
            <Field label={t('اسم المشروع', 'Project name')}>
              <TextInput value={p.name} onCommit={(v) => update({ name: v || p.name })} />
            </Field>
            <Field label={t('العميل', 'Customer')}>
              <TextInput value={p.customerName} onCommit={(v) => update({ customerName: v })} />
            </Field>
            <Field label={t('تليفون العميل', 'Phone')}>
              <TextInput value={p.customerPhone} className="ltr" onCommit={(v) => update({ customerPhone: v })} />
            </Field>
            <Field label={t('الموقع', 'Site')}>
              <TextInput value={p.site} onCommit={(v) => update({ site: v })} />
            </Field>
          </div>
        </div>
        <Tabs<Tab>
          value={cur}
          onChange={setCur}
          tabs={[
            { id: 'openings', label: t('الفتحات', 'Openings') },
            { id: 'costs', label: t('التكاليف والربح', 'Costs & profit') },
            { id: 'rules', label: t('قيم قواعد التصنيع', 'Rule values'), badge: res && res.diagnostics.some((d) => d.code === 'missing_recipe_parameter') ? <Badge tone="err">!</Badge> : undefined },
            { id: 'results', label: t('النتيجة والحصر', 'Result & BOM'), badge: blocking ? <Badge tone="err">{blocking}</Badge> : undefined },
            { id: 'history', label: t('النسخ المحفوظة وعروض الأسعار', 'Snapshots & quotes') },
          ]}
        />
        {cur === 'openings' && <OpeningsTab p={p} update={update} />}
        {cur === 'costs' && <CostsTab p={p} update={update} />}
        {cur === 'rules' && <RulesTab p={p} update={update} />}
        {cur === 'results' && (result && 'error' in result ? <div className="alert err">{result.error}</div> : res && <ResultsTab p={p} r={res} asOf={asOf} setAsOf={setAsOf} />)}
        {cur === 'history' && <HistoryTab p={p} />}
        {cur !== 'results' && res && (
          <div className={`alert ${GATE[res.gate].tone === 'ok' ? 'ok' : GATE[res.gate].tone === 'warn' ? 'warn' : 'err'}`}>
            <b>{GATE[res.gate][lang]}:</b> {lang === 'ar' ? GATE[res.gate].descAr : GATE[res.gate].descEn}{' '}
            <button className="btn sm" onClick={() => setCur('results')}>
              {t('عرض النتيجة', 'View result')}
            </button>
          </div>
        )}
      </div>
    </>
  );
}

function OpeningsTab({ p, update }: { p: Project; update: (x: Partial<Project>) => void }) {
  const { db, t, lang } = useApp();
  const systems = db.systems.list();
  const brands = new Map(db.brands.list().map((b) => [b.id, b]));
  const colors = db.colors.list();
  const glassMats = db.materials.list({ category: 'glass' }).filter((m) => !m.archived);
  const meshMats = db.materials.list({ category: 'mesh' }).filter((m) => !m.archived);
  const [open, setOpen] = useState<string | null>(null);
  const sysOpts = systems.map((s) => ({ value: s.id, label: s.nameAr, hint: brands.get(s.brandId)?.nameEn }));
  const setLine = (id: string, patch: Partial<OpeningLine>) => update({ lines: p.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const quick = p.mode === 'QUICK_AREA';
  const defSystem = p.lines[0]?.systemId ?? systems.find((s) => s.family === 'sliding')?.id ?? null;
  const addLine = () => update({ lines: [...p.lines, newLine(p, { ...lineDefaultsFor(db), systemId: defSystem, ...(quick ? ({ sharePct: p.lines.length ? '0' : '100' } as never) : {}) })] });
  const shareSum = p.lines.reduce((a, l) => a + Number((l as OpeningLine & { sharePct?: string }).sharePct ?? 0), 0);

  return (
    <div className="stack">
      <div className="card">
        <div className="row">
          <b>{t('طريقة المقايسة:', 'Estimating method:')}</b>
          <button className={`btn sm ${quick ? 'primary' : ''}`} onClick={() => update({ mode: 'QUICK_AREA', quick: p.quick ?? { requestedAreaM2: '', averageWidthMm: 1500, averageHeightMm: 2000, rounding: 'CEILING' } })}>
            📐 {t('سريعة بالمساحة الإجمالية', 'Quick by total area')}
          </button>
          <button className={`btn sm ${!quick ? 'primary' : ''}`} onClick={() => update({ mode: 'DETAILED' })}>
            ▦ {t('تفصيلية بجدول الفتحات', 'Detailed schedule')}
          </button>
        </div>
        {quick && p.quick && (
          <div className="grid g4" style={{ marginTop: 12 }}>
            <Field label={t('المساحة المطلوبة', 'Requested area')}>
              <NumInput value={p.quick.requestedAreaM2 || null} unit="م²" min={0} onCommit={(v) => update({ quick: { ...p.quick!, requestedAreaM2: v ?? '' } })} />
            </Field>
            <Field label={t('متوسط العرض', 'Average width')}>
              <NumInput value={p.quick.averageWidthMm} unit={t('مم', 'mm')} integer min={1} onCommit={(v) => update({ quick: { ...p.quick!, averageWidthMm: Number(v ?? 0) } })} />
            </Field>
            <Field label={t('متوسط الارتفاع', 'Average height')}>
              <NumInput value={p.quick.averageHeightMm} unit={t('مم', 'mm')} integer min={1} onCommit={(v) => update({ quick: { ...p.quick!, averageHeightMm: Number(v ?? 0) } })} />
            </Field>
            <Field label={t('تقريب عدد الفتحات', 'Count rounding')} hint={t('الافتراضي: لأعلى (أمان في الكميات)', 'Default: ceiling')}>
              <Select value={p.quick.rounding} onChange={(v) => update({ quick: { ...p.quick!, rounding: v } })} options={[{ value: 'CEILING', label: t('لأعلى', 'Up') }, { value: 'ROUND', label: t('أقرب رقم', 'Nearest') }, { value: 'FLOOR', label: t('لأسفل', 'Down') }]} />
            </Field>
          </div>
        )}
        {quick && <p className="small muted">{t('في الطريقة السريعة: عرّف نوع الفتحة (أو أكثر مع نسبة كل نوع)، ويُحسب العدد = المساحة ÷ مساحة الفتحة المتوسطة. الأبعاد في الجدول اختيارية لكل نوع.', 'Quick mode: define opening type(s) with share %; count = area ÷ average opening area.')}</p>}
        {quick && p.lines.length > 1 && shareSum !== 100 && <div className="alert err small">{t(`مجموع النسب ${shareSum}% — يجب أن يساوي 100%.`, `Shares sum to ${shareSum}% — must be 100%.`)}</div>}
      </div>

      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>{t('كود', 'Code')}</th>
              <th>{t('النوع', 'Type')}</th>
              <th>{t('النظام (العلامة)', 'System (brand)')}</th>
              <th>{t('اللون', 'Colour')}</th>
              <th>{t('العرض مم', 'Width mm')}</th>
              <th>{t('الارتفاع مم', 'Height mm')}</th>
              <th>{quick ? t('النسبة %', 'Share %') : t('العدد', 'Qty')}</th>
              <th>{t('ضلف زجاج', 'Glass leaves')}</th>
              <th>{t('ضلف سلك', 'Screen leaves')}</th>
              <th>{t('الزجاج', 'Glazing')}</th>
              <th>{t('المساحة م²', 'Area m²')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {p.lines.map((l) => (
              <LineRows key={l.id} l={l} quick={quick} open={open === l.id} toggle={() => setOpen(open === l.id ? null : l.id)} setLine={setLine} sysOpts={sysOpts} colors={colors} glassMats={glassMats} meshMats={meshMats} remove={() => update({ lines: p.lines.filter((x) => x.id !== l.id) })} duplicate={() => update({ lines: [...p.lines, { ...l, id: crypto.randomUUID(), code: `${l.code}-2` }] })} />
            ))}
            {p.lines.length === 0 && (
              <tr>
                <td colSpan={12} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                  {t('أضف أول فتحة.', 'Add the first opening.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="row">
        <button className="btn primary" onClick={addLine}>
          ＋ {quick ? t('إضافة نوع فتحة', 'Add opening type') : t('إضافة فتحة', 'Add opening')}
        </button>
        <span className="small muted">{lang === 'ar' ? 'اضغط ▾ لتفاصيل الزجاج والسلك والرسم.' : 'Click ▾ for glazing, screen and drawing.'}</span>
      </div>
    </div>
  );
}

function LineRows({ l, quick, open, toggle, setLine, sysOpts, colors, glassMats, meshMats, remove, duplicate }: { l: OpeningLine; quick: boolean; open: boolean; toggle: () => void; setLine: (id: string, p: Partial<OpeningLine>) => void; sysOpts: { value: string; label: string; hint?: string }[]; colors: { id: string; nameAr: string; nameEn: string }[]; glassMats: { id: string; nameAr: string }[]; meshMats: { id: string; nameAr: string }[]; remove: () => void; duplicate: () => void }) {
  const { t, lang } = useApp();
  const set = (patch: Partial<OpeningLine>) => setLine(l.id, patch);
  const share = (l as OpeningLine & { sharePct?: string }).sharePct ?? null;
  const area = ((l.widthMm || 0) * (l.heightMm || 0)) / 1e6;
  const glazLabel = { single: t('سنجل', 'Single'), double: t('دبل', 'Double'), triple: t('تريبل', 'Triple') }[l.glazing.type];
  const setGlazingType = (type: 'single' | 'double' | 'triple') => {
    const n = type === 'single' ? 1 : type === 'double' ? 2 : 3;
    const panes = Array.from({ length: n }, (_, i) => l.glazing.paneMaterialIds[i] ?? l.glazing.paneMaterialIds[0] ?? null);
    set({ glazing: { ...l.glazing, type, paneMaterialIds: panes, gapsMm: Array.from({ length: n - 1 }, (_, i) => l.glazing.gapsMm[i] ?? null) } });
  };
  return (
    <>
      <tr>
        <td className="cell-edit" style={{ width: 70 }}>
          <TextInput value={l.code} onCommit={(v) => set({ code: v })} ariaLabel={t('كود', 'Code')} />
        </td>
        <td className="cell-edit">
          <select value={l.family} onChange={(e) => set({ family: e.target.value as OpeningLine['family'] })} aria-label={t('النوع', 'Type')}>
            {OPENING_FAMILIES.map((f) => (
              <option key={f} value={f}>
                {FAMILY[f][lang]}
              </option>
            ))}
          </select>
        </td>
        <td style={{ minWidth: 190 }}>
          <Combo value={l.systemId} options={sysOpts} onChange={(v) => set({ systemId: v, recipeId: null })} ariaLabel={t('النظام', 'System')} />
        </td>
        <td className="cell-edit">
          <select value={l.colorGroup ?? ''} onChange={(e) => set({ colorGroup: e.target.value || null })} aria-label={t('اللون', 'Colour')}>
            <option value="">—</option>
            {colors.map((c) => (
              <option key={c.id} value={c.id}>
                {lang === 'ar' ? c.nameAr : c.nameEn}
              </option>
            ))}
          </select>
        </td>
        <td className="cell-edit" style={{ width: 90 }}>
          <NumInput value={l.widthMm} integer min={1} onCommit={(v) => set({ widthMm: Number(v ?? 0) })} ariaLabel={t('العرض', 'Width')} />
        </td>
        <td className="cell-edit" style={{ width: 90 }}>
          <NumInput value={l.heightMm} integer min={1} onCommit={(v) => set({ heightMm: Number(v ?? 0) })} ariaLabel={t('الارتفاع', 'Height')} />
        </td>
        <td className="cell-edit" style={{ width: 80 }}>
          {quick ? <NumInput value={share} min={0} onCommit={(v) => set({ sharePct: v ?? '0' } as never)} ariaLabel="%" /> : <NumInput value={l.qty} integer min={1} onCommit={(v) => set({ qty: Number(v ?? 0) })} ariaLabel={t('العدد', 'Qty')} />}
        </td>
        <td className="cell-edit" style={{ width: 70 }}>
          <NumInput value={l.glassLeaves} integer min={0} onCommit={(v) => set({ glassLeaves: Number(v ?? 0) })} ariaLabel={t('ضلف زجاج', 'Glass leaves')} />
        </td>
        <td className="cell-edit" style={{ width: 70 }}>
          <NumInput value={l.screenLeaves} integer min={0} onCommit={(v) => set({ screenLeaves: Number(v ?? 0), screen: { ...l.screen, type: Number(v) > 0 && l.screen.type === 'none' ? 'sliding' : Number(v) === 0 ? 'none' : l.screen.type, count: Number(v ?? 0) } })} ariaLabel={t('ضلف سلك', 'Screen leaves')} />
        </td>
        <td className="small">{glazLabel}</td>
        <td className="num small">{fmtNum(quick ? area : area * l.qty, 3)}</td>
        <td>
          <div className="row" style={{ flexWrap: 'nowrap', gap: 2 }}>
            <button className="btn ghost sm" onClick={toggle} aria-expanded={open} title={t('تفاصيل', 'Details')}>
              {open ? '▴' : '▾'}
            </button>
            <button className="btn ghost sm" onClick={duplicate} title={t('نسخ', 'Duplicate')}>
              ⧉
            </button>
            <button className="btn ghost sm" onClick={remove} title={t('حذف', 'Delete')}>
              🗑
            </button>
          </div>
        </td>
      </tr>
      {open && (
        <tr>
          <td colSpan={12} style={{ background: 'var(--surface-2)' }}>
            <div className="row" style={{ alignItems: 'flex-start', gap: 20 }}>
              <div className="designer">
                <OpeningSvg line={l} lang={lang} />
              </div>
              <div className="grid g3 grow">
                <Field label={t('الوصف / المكان', 'Label / location')}>
                  <TextInput value={l.location} onCommit={(v) => set({ location: v })} />
                </Field>
                <Field label={t('عدد المجاري', 'Tracks')}>
                  <NumInput value={l.tracks} integer min={1} onCommit={(v) => set({ tracks: Number(v ?? 1) })} />
                </Field>
                <Field label={t('نوع الزجاج', 'Glazing type')}>
                  <Select value={l.glazing.type} onChange={setGlazingType} options={[{ value: 'single', label: t('سنجل (لوح واحد)', 'Single') }, { value: 'double', label: t('دبل (لوحين)', 'Double') }, { value: 'triple', label: t('تريبل', 'Triple') }]} />
                </Field>
                <Field label={t('طريقة شراء الزجاج', 'Glass purchase')} hint={l.glazing.mode === 'RAW_ASSEMBLY' ? t('ألواح خام + تجميع (فاصل/سيلكون/مجفف).', 'Raw panes + IGU assembly') : t('زجاج دبل جاهز بسعر المتر.', 'Ready-made IGU per m²')}>
                  <Select value={l.glazing.mode} onChange={(v) => set({ glazing: { ...l.glazing, mode: v } })} options={[{ value: 'RAW_ASSEMBLY', label: t('خام + تجميع', 'Raw + assembly') }, { value: 'READY_MADE', label: t('جاهز', 'Ready-made') }]} />
                </Field>
                {l.glazing.mode === 'RAW_ASSEMBLY' ? (
                  l.glazing.paneMaterialIds.map((pm, i) => (
                    <Field key={i} label={`${t('لوح', 'Pane')} ${i + 1}`}>
                      <Combo value={pm} allowEmpty options={glassMats.map((m) => ({ value: m.id, label: m.nameAr }))} onChange={(v) => set({ glazing: { ...l.glazing, paneMaterialIds: l.glazing.paneMaterialIds.map((x, j) => (j === i ? v : x)) } })} />
                    </Field>
                  ))
                ) : (
                  <Field label={t('صنف الزجاج الجاهز', 'Ready-made glass item')}>
                    <Combo value={l.glazing.readyMadeMaterialId} allowEmpty options={glassMats.map((m) => ({ value: m.id, label: m.nameAr }))} onChange={(v) => set({ glazing: { ...l.glazing, readyMadeMaterialId: v } })} />
                  </Field>
                )}
                {l.glazing.type !== 'single' &&
                  l.glazing.gapsMm.map((g, i) => (
                    <Field key={`g${i}`} label={`${t('سمك الفاصل', 'Spacer gap')} ${i + 1}`}>
                      <NumInput value={g} unit={t('مم', 'mm')} min={1} onCommit={(v) => set({ glazing: { ...l.glazing, gapsMm: l.glazing.gapsMm.map((x, j) => (j === i ? (v ? Number(v) : null) : x)) } })} />
                    </Field>
                  ))}
                <Field label={t('نوع السلك', 'Screen type')}>
                  <Select value={l.screen.type} onChange={(v) => set({ screen: { ...l.screen, type: v }, screenLeaves: v === 'none' ? 0 : l.screenLeaves || 1 })} options={[{ value: 'none', label: t('بدون', 'None') }, { value: 'sliding', label: t('جرار', 'Sliding') }, { value: 'fixed', label: t('ثابت', 'Fixed') }, { value: 'hinged', label: t('مفصلي', 'Hinged') }, { value: 'pleated', label: t('بليسيه', 'Pleated') }]} />
                </Field>
                {l.screen.type !== 'none' && (
                  <Field label={t('لفة السلك', 'Mesh roll')}>
                    <Combo value={l.screen.meshMaterialId} allowEmpty options={meshMats.map((m) => ({ value: m.id, label: m.nameAr }))} onChange={(v) => set({ screen: { ...l.screen, meshMaterialId: v } })} />
                  </Field>
                )}
                <Field label={t('ملاحظات', 'Notes')}>
                  <TextInput value={l.notes} onCommit={(v) => set({ notes: v })} />
                </Field>
              </div>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function CostsTab({ p, update }: { p: Project; update: (x: Partial<Project>) => void }) {
  const { t, db, settings, saveSettings, toast } = useApp();
  const s = p.settings;
  const set = (patch: Partial<CostSettings>) => update({ settings: { ...s, ...patch } });
  const money = (k: keyof CostSettings, label: string, unit = 'ج.م', hint?: string) => (
    <Field label={label} hint={hint ?? (s[k] == null ? t('غير محدد — لن يُحسب', 'Not set — not counted') : undefined)}>
      <NumInput value={s[k] as string | null} unit={unit} min={0} onCommit={(v) => set({ [k]: v } as Partial<CostSettings>)} />
    </Field>
  );
  return (
    <div className="stack">
      <div className="card">
        <h2>{t('المصنعية والنقل', 'Labour & transport')}</h2>
        <div className="grid g4">
          {money('laborFabricationPerM2', t('مصنعية التصنيع لكل م²', 'Fabrication per m²'), 'ج.م/م²')}
          {money('laborInstallationPerM2', t('مصنعية التركيب لكل م²', 'Installation per m²'), 'ج.م/م²')}
          {money('laborPerOpening', t('مصنعية إضافية لكل فتحة', 'Extra per opening'), 'ج.م')}
          {money('iguAssemblyLaborPerM2', t('تجميع الزجاج الدبل لكل م²', 'IGU assembly per m²'), 'ج.م/م²')}
          {money('transportFixed', t('النقل (مبلغ ثابت)', 'Transport (fixed)'))}
        </div>
      </div>
      <div className="card">
        <h2>{t('الهالك والقص', 'Waste & cutting')}</h2>
        <div className="grid g4">
          <Field label={t('هالك الزجاج', 'Glass waste')}>
            <NumInput value={s.glassWastePct} unit="%" min={0} allowEmpty={false} onCommit={(v) => set({ glassWastePct: v ?? '0' })} />
          </Field>
          <Field label={t('هالك السلك', 'Mesh waste')}>
            <NumInput value={s.meshWastePct} unit="%" min={0} allowEmpty={false} onCommit={(v) => set({ meshWastePct: v ?? '0' })} />
          </Field>
          <Field label={t('سماحية تلف إضافية للقطاعات', 'Extra profile damage allowance')} hint={t('فوق هالك العيدان الفعلي من خطة القص. الافتراضي 0.', 'On top of actual bar waste. Default 0.')}>
            <NumInput value={s.profileExtraDamagePct} unit="%" min={0} allowEmpty={false} onCommit={(v) => set({ profileExtraDamagePct: v ?? '0' })} />
          </Field>
          <Field label={t('سمك سلاح المنشار (لكل قطعة)', 'Saw kerf per piece')} hint={s.kerfMm == null ? t('مطلوب لحساب عدد العيدان', 'Required for bar counts') : undefined}>
            <NumInput value={s.kerfMm} unit={t('مم', 'mm')} min={0} onCommit={(v) => set({ kerfMm: v == null ? null : Number(v) })} />
          </Field>
          <Field label={t('تشذيب طرفي العود', 'Bar end trim')} hint={s.endTrimMm == null ? t('مطلوب لحساب عدد العيدان', 'Required for bar counts') : undefined}>
            <NumInput value={s.endTrimMm} unit={t('مم', 'mm')} min={0} onCommit={(v) => set({ endTrimMm: v == null ? null : Number(v) })} />
          </Field>
          <Field label={t('أقل باقي يُعاد استخدامه', 'Min reusable remnant')}>
            <NumInput value={s.minReusableRemnantMm} unit={t('مم', 'mm')} min={0} integer allowEmpty={false} onCommit={(v) => set({ minReusableRemnantMm: Number(v ?? 0) })} />
          </Field>
        </div>
      </div>
      <div className="card">
        <h2>{t('الخصم والمصاريف والربح والضريبة', 'Discount, overhead, profit & tax')}</h2>
        <div className="grid g4">
          <Field label={t('خصم المورد', 'Supplier discount')} hint={t('يطبق فقط على الأصناف المسموح بخصمها.', 'Only on discount-eligible items.')}>
            <NumInput value={s.supplierDiscountPct} unit="%" min={0} allowEmpty={false} onCommit={(v) => set({ supplierDiscountPct: v ?? '0' })} />
          </Field>
          {money('overheadPct', t('مصاريف عامة', 'Overhead'), '%')}
          {money('contingencyPct', t('احتياطي', 'Contingency'), '%')}
          <Field label={t('طريقة الربح', 'Pricing method')} hint={s.pricingMode === 'MARKUP' ? t('التكلفة × (1 + النسبة)', 'cost × (1 + rate)') : t('التكلفة ÷ (1 − النسبة)', 'cost ÷ (1 − rate)')}>
            <Select value={s.pricingMode} onChange={(v) => set({ pricingMode: v })} options={[{ value: 'MARKUP', label: t('نسبة على التكلفة (Markup)', 'Markup') }, { value: 'MARGIN', label: t('هامش من سعر البيع (Margin)', 'Margin') }]} />
          </Field>
          <Field label={t('نسبة الربح', 'Profit rate')}>
            <NumInput value={s.pricingRatePct} unit="%" min={0} allowEmpty={false} onCommit={(v) => set({ pricingRatePct: v ?? '0' })} />
          </Field>
          {money('taxPct', t('الضريبة', 'Tax'), '%', t('اتركها فارغة إن لم تكن مطلوبة.', 'Leave empty if not applicable.'))}
        </div>
        <h3>{t('تكاليف أخرى', 'Other costs')}</h3>
        {s.otherCosts.map((o, i) => (
          <div key={i} className="row" style={{ marginBottom: 6 }}>
            <input className="input" style={{ maxWidth: 300 }} value={o.labelAr} onChange={(e) => set({ otherCosts: s.otherCosts.map((x, j) => (j === i ? { ...x, labelAr: e.target.value } : x)) })} />
            <div style={{ width: 180 }}>
              <NumInput value={o.amount} unit="ج.م" min={0} allowEmpty={false} onCommit={(v) => set({ otherCosts: s.otherCosts.map((x, j) => (j === i ? { ...x, amount: v ?? '0' } : x)) })} />
            </div>
            <button className="btn ghost sm" onClick={() => set({ otherCosts: s.otherCosts.filter((_, j) => j !== i) })}>
              🗑
            </button>
          </div>
        ))}
        <button className="btn sm" onClick={() => set({ otherCosts: [...s.otherCosts, { labelAr: t('بند إضافي', 'Extra item'), amount: '0' }] })}>
          ＋ {t('إضافة بند', 'Add item')}
        </button>
      </div>
      <div className="row">
        <button
          className="btn"
          onClick={() => {
            saveSettings({ ...settings, defaultCostSettings: structuredClone(s) });
            toast(t('تم الحفظ كإعدادات افتراضية للمشاريع الجديدة', 'Saved as defaults for new projects'));
          }}
        >
          {t('حفظ كإعدادات افتراضية', 'Save as defaults')}
        </button>
        <button className="btn" onClick={() => update({ settings: structuredClone(db.appSettings?.defaultCostSettings ?? s) })}>
          {t('استرجاع الإعدادات الافتراضية', 'Load defaults')}
        </button>
      </div>
    </div>
  );
}

function RulesTab({ p, update }: { p: Project; update: (x: Partial<Project>) => void }) {
  const { db, t, lang, go } = useApp();
  const cat = db.catalogSnapshot();
  const recipes: Recipe[] = [];
  for (const l of p.lines) {
    const r = pickRecipe(cat, l.systemId, l.family, l.recipeId);
    if (r && !recipes.some((x) => x.id === r.id)) recipes.push(r);
  }
  if (!recipes.length) return <div className="alert warn">{t('لا توجد وصفات تصنيع للأنظمة المختارة. اختر نظاماً في جدول الفتحات أو أنشئ وصفة من صفحة قواعد التصنيع.', 'No recipes for the selected systems.')}</div>;
  const setOv = (rid: string, name: string, value: string | null) => {
    const cur = { ...(p.paramOverrides[rid] ?? {}) };
    if (value == null) delete cur[name];
    else cur[name] = { value: Number(value), source: 'ESTIMATE_ASSUMPTION', note: '' };
    update({ paramOverrides: { ...p.paramOverrides, [rid]: cur } });
  };
  return (
    <div className="stack">
      <div className="alert info small">{t('القيم المعتمدة تأتي من وصفة التصنيع (مستند المصنع أو قياس المصنع). القيم الناقصة يمكنك إدخالها هنا كافتراض لهذا المشروع فقط — وسيظهر التقدير كـ«مبدئي» ولا يصلح كقائمة قص للإنتاج.', 'Verified values come from the recipe. Missing values can be entered here as project assumptions — the estimate becomes provisional and not production-ready.')}</div>
      {recipes.map((r) => {
        const ov = p.paramOverrides[r.id] ?? {};
        const missing = r.params.filter((x) => x.value == null && !ov[x.name]);
        return (
          <div className="card" key={r.id}>
            <div className="row">
              <h2 className="grow">{r.nameAr}</h2>
              <Badge tone={r.status === 'VERIFIED' ? 'ok' : r.status === 'ESTIMATE_ONLY' ? 'warn' : 'neutral'}>{r.status}</Badge>
              <button className="btn sm" onClick={() => go({ page: 'recipes', recipeId: r.id })}>
                {t('فتح الوصفة', 'Open recipe')}
              </button>
              {missing.some((x) => x.suggested != null) && (
                <button
                  className="btn sm accent"
                  onClick={() => {
                    const cur = { ...ov };
                    for (const x of missing) if (x.suggested != null) cur[x.name] = { value: x.suggested, source: 'ESTIMATE_ASSUMPTION', note: 'قيمة مقترحة غير معتمدة' };
                    update({ paramOverrides: { ...p.paramOverrides, [r.id]: cur } });
                  }}
                >
                  {t('استخدام القيم المقترحة كافتراض', 'Use suggested values as assumptions')}
                </button>
              )}
            </div>
            <div className="table-wrap" style={{ maxHeight: 'none' }}>
              <table className="t">
                <thead>
                  <tr>
                    <th>{t('البند', 'Parameter')}</th>
                    <th>{t('القيمة المعتمدة', 'Verified value')}</th>
                    <th>{t('المصدر', 'Source')}</th>
                    <th>{t('افتراض لهذا المشروع', 'Project assumption')}</th>
                    <th>{t('قيمة مقترحة (غير معتمدة)', 'Suggested (unverified)')}</th>
                  </tr>
                </thead>
                <tbody>
                  {r.params.map((x) => (
                    <tr key={x.name}>
                      <td>
                        {lang === 'ar' ? x.labelAr : x.labelEn}
                        {x.helpAr && <div className="small muted">{x.helpAr}</div>}
                      </td>
                      <td className="num">{x.value ?? <Badge tone="err">{t('ناقص', 'Missing')}</Badge>}</td>
                      <td className="small">{x.source ? SOURCE[x.source][lang] : '—'}</td>
                      <td className="cell-edit" style={{ width: 160 }}>
                        <NumInput value={ov[x.name]?.value ?? null} placeholder={x.value == null ? t('أدخل قيمة', 'Enter') : t('اختياري', 'optional')} onCommit={(v) => setOv(r.id, x.name, v)} unit={x.unit === 'mm' ? t('مم', 'mm') : x.unit === 'pct' ? '%' : undefined} />
                      </td>
                      <td className="num small muted">{x.suggested ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        );
      })}
    </div>
  );
}

function ResultsTab({ p, r, asOf, setAsOf }: { p: Project; r: EstimateResult; asOf: string; setAsOf: (s: string) => void }) {
  const { t, lang, db, toast, go, settings } = useApp();
  const [view, setView] = useState<'bom' | 'cuts' | 'diag' | 'assump'>('bom');
  const [quickOpen, setQuickOpen] = useState(false);
  const tot = r.totals;
  const g = GATE[r.gate];
  const diags = r.diagnostics;
  useEffect(() => {
    if (diags.some((d) => d.severity === 'blocking')) setView('diag');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const colors = new Map(db.colors.list().map((c) => [c.id, c.nameAr]));
  return (
    <div className="stack">
      <div className={`alert ${g.tone === 'ok' ? 'ok' : g.tone === 'warn' ? 'warn' : 'err'}`}>
        <div className="row">
          <b>{g[lang]}</b>
          <span className="grow">{lang === 'ar' ? g.descAr : g.descEn}</span>
          {!r.productionAllowed && <Badge tone="warn">{t('ليست قائمة قص للإنتاج', 'Not a production cut list')}</Badge>}
        </div>
      </div>
      {r.gate === 'INCOMPLETE' && (
        <div className="alert info row">
          <span className="grow">
            {settings.quickSetupAppliedAt
              ? t('ما زالت بعض البنود ناقصة — اختر الصنف من القائمة بجانب كل بند ناقص في حصر الخامات.', 'Some lines are still missing — choose the item next to each one in the bill of materials.')
              : t('للتسعير المبدئي السريع بدون إدخال بيانات فنية: شغّل التجهيز السريع مرة واحدة.', 'For fast provisional pricing without technical data: run the quick setup once.')}
          </span>
          {!settings.quickSetupAppliedAt && (
            <button className="btn primary sm" onClick={() => setQuickOpen(true)}>
              ⚡ {t('تجهيز سريع', 'Quick setup')}
            </button>
          )}
        </div>
      )}
      {quickOpen && <QuickSetupDialog onClose={() => setQuickOpen(false)} />}
      <div className="grid g4">
        <div className="kpi">
          <div className="l">{t('المساحة المحسوبة', 'Modeled area')}</div>
          <div className="v num">{fmtNum(r.modeledAreaM2, 2)} م²</div>
          {r.requestedAreaM2 && (
            <div className="small muted">
              {t('المطلوبة', 'requested')} {fmtNum(r.requestedAreaM2)} — {t('عدد الفتحات', 'openings')} {r.modeledCount}
              {r.theoreticalCount ? ` (${t('نظرياً', 'theoretical')} ${fmtNum(r.theoreticalCount, 2)})` : ''}
            </div>
          )}
          {!r.requestedAreaM2 && (
            <div className="small muted">
              {t('عدد الفتحات', 'openings')} {r.modeledCount}
            </div>
          )}
        </div>
        <div className="kpi">
          <div className="l">{tot.materialsComplete ? t('الخامات', 'Materials') : t('الخامات المعروفة فقط (غير مكتمل)', 'Known materials only (incomplete)')}</div>
          <div className="v">
            <Money v={tot.knownMaterials} />
          </div>
          {tot.missingLines > 0 && <div className="small" style={{ color: 'var(--err)' }}>{t(`${tot.missingLines} بند بدون سعر أو بيانات`, `${tot.missingLines} lines missing`)}</div>}
        </div>
        <div className="kpi">
          <div className="l">{t('المصنعية + النقل + أخرى', 'Labour + transport + other')}</div>
          <div className="v">
            <Money v={String(Number(tot.labor) + Number(tot.transport) + Number(tot.otherCosts))} />
          </div>
        </div>
        <div className="kpi">
          <div className="l">{t('سعر البيع الإجمالي', 'Selling total')}</div>
          <div className="v">{tot.sellingTotal ?? tot.sellingNet ? <Money v={tot.sellingTotal ?? tot.sellingNet} /> : <span style={{ color: 'var(--err)', fontSize: 16 }}>{t('غير متاح — البيانات ناقصة', 'Not available — data missing')}</span>}</div>
          {tot.sellPerM2 && (
            <div className="small muted">
              <Money v={tot.sellPerM2} /> / م²
            </div>
          )}
        </div>
      </div>
      <div className="card">
        <table className="t">
          <tbody>
            {[
              [t('خامات معروفة', 'Known materials'), tot.knownMaterials],
              [t('خصم المورد', 'Supplier discount'), tot.supplierDiscount],
              [t('مصنعية', 'Labour'), tot.labor],
              [t('نقل', 'Transport'), tot.transport],
              [t('تكاليف أخرى', 'Other'), tot.otherCosts],
              [t('مصاريف عامة', 'Overhead'), tot.overhead],
              [t('التكلفة', 'Cost'), tot.baseCost],
              [t('احتياطي', 'Contingency'), tot.contingency],
              [t('الربح', 'Profit'), tot.profit],
              [t('سعر البيع قبل الضريبة', 'Selling before tax'), tot.sellingNet],
              [t('الضريبة', 'Tax'), tot.tax],
              [t('الإجمالي', 'Total'), tot.sellingTotal],
            ].map(([l, v]) => (
              <tr key={String(l)}>
                <td>{l}</td>
                <td>
                  <Money v={v as string | null} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!tot.materialsComplete && <p className="small" style={{ color: 'var(--err)' }}>{t(`سعر البيع لا يُحسب لأن الخامات غير مكتملة. التقدير على المعروف فقط = ${tot.knownSellingNet} (للاسترشاد فقط).`, `Selling price not computed: materials incomplete. Known-only = ${tot.knownSellingNet} (indicative).`)}</p>}
      </div>
      <div className="row no-print">
        <Tabs
          value={view}
          onChange={setView}
          tabs={[
            { id: 'bom', label: t('حصر الخامات', 'Bill of materials') },
            { id: 'cuts', label: t('خطة قص العيدان', 'Bar cutting plan') },
            { id: 'diag', label: t('ملاحظات وأخطاء', 'Diagnostics'), badge: diags.length ? <Badge tone={diags.some((d) => d.severity === 'blocking' || d.severity === 'error') ? 'err' : 'warn'}>{diags.length}</Badge> : undefined },
            { id: 'assump', label: t('الافتراضات', 'Assumptions'), badge: <Badge tone="neutral">{r.assumptions.length}</Badge> },
          ]}
        />
        <div className="grow" />
        <Field label={t('أسعار بتاريخ', 'Prices as of')}>
          <input type="date" className="input" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        </Field>
        <button className="btn sm" onClick={async () => saveBytes(`${p.number}-estimate.xlsx`, await exportEstimateXlsx(p.name, r), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>
          ⬇ Excel
        </button>
        <button
          className="btn sm accent"
          disabled={r.gate === 'BLOCKED'}
          onClick={() => {
            try {
              const e = saveEstimate(db, p, r, t('لعرض السعر', 'for quote'));
              const q = createQuote(db, e.id);
              go({ page: 'quote', id: q.id });
            } catch (err) {
              toast(errorText(err, lang), 'err');
            }
          }}
        >
          🧾 {t('عرض سعر للعميل', 'Customer quote')}
        </button>
      </div>
      {view === 'bom' && (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>{t('الفئة', 'Category')}</th>
                <th>{t('الصنف', 'Item')}</th>
                <th>{t('اللون', 'Colour')}</th>
                <th>{t('الكمية الصافية', 'Net qty')}</th>
                <th>{t('كمية الشراء', 'Purchase qty')}</th>
                <th>{t('سعر الوحدة', 'Unit price')}</th>
                <th>{t('التكلفة', 'Cost')}</th>
                <th>{t('الحالة', 'Status')}</th>
                <th>{t('طريقة الحساب', 'Basis')}</th>
              </tr>
            </thead>
            <tbody>
              {r.lines.map((l) => (
                <tr key={l.key}>
                  <td className="small">{catLabel(l.category, lang)}</td>
                  <td>
                    {l.code && <span className="num small muted">{l.code} </span>}
                    {lang === 'ar' ? l.nameAr : l.nameEn || l.nameAr}
                    <div className="small muted">{l.openings.map((o) => `${o.code}×${o.qty}`).join('، ')}</div>
                    {(l.status === 'ambiguous' || l.status === 'missing_material') && l.role && (
                      <div className="no-print" style={{ marginTop: 4 }}>
                        <RoleItemPicker compact role={l.role} colorGroup={l.colorGroup} systemIds={[...new Set(r.openings.filter((o) => l.openings.some((x) => x.code === o.code)).map((o) => o.systemId).filter((x): x is string => !!x))]} />
                      </div>
                    )}
                  </td>
                  <td className="small">{l.colorGroup ? colors.get(l.colorGroup) ?? l.colorGroup : '—'}</td>
                  <td className="num small">
                    {fmtNum(l.netQty, 3)} {unitLabel(l.measureUnit, lang)}
                  </td>
                  <td className="num small">{l.purchaseQty ? `${fmtNum(l.purchaseQty, 3)} ${unitLabel(l.purchaseUnit, lang)}` : '—'}</td>
                  <td>{l.unitPrice ? <Money v={l.unitPrice} /> : '—'}</td>
                  <td>
                    <Money v={l.netCost} />
                  </td>
                  <td>
                    <Badge tone={LINE_STATUS[l.status]?.tone ?? 'neutral'}>{LINE_STATUS[l.status]?.[lang] ?? l.status}</Badge>
                  </td>
                  <td className="small muted" title={l.trace.join('\n')}>
                    {l.basis}
                  </td>
                </tr>
              ))}
              {r.lines.length === 0 && (
                <tr>
                  <td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 20 }}>
                    {t('لا توجد بنود — راجع الملاحظات.', 'No lines — see diagnostics.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {view === 'cuts' && <CutPlans r={r} />}
      {view === 'diag' && (
        <div className="card stack">
          {diags.length === 0 && <p className="muted">{t('لا توجد ملاحظات.', 'No diagnostics.')}</p>}
          {diags.map((d, i) => (
            <div key={i} className={`alert ${d.severity === 'blocking' || d.severity === 'error' ? 'err' : d.severity === 'warning' ? 'warn' : 'info'} small`}>
              {diagTextFull(d.code, d.params as Record<string, unknown>, lang)}
            </div>
          ))}
        </div>
      )}
      {view === 'assump' && (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>{t('البند', 'Item')}</th>
                <th>{t('القيمة', 'Value')}</th>
                <th>{t('المصدر', 'Source')}</th>
                <th>{t('النطاق', 'Scope')}</th>
              </tr>
            </thead>
            <tbody>
              {r.assumptions.map((a, i) => (
                <tr key={i}>
                  <td>{a.labelAr}</td>
                  <td className="num">
                    {a.value} {a.unit}
                  </td>
                  <td>{a.source === 'MISSING' ? <Badge tone="err">{t('ناقص', 'Missing')}</Badge> : <Badge tone={a.source === 'ESTIMATE_ASSUMPTION' ? 'warn' : 'ok'}>{SOURCE[a.source][lang]}</Badge>}</td>
                  <td className="small">{a.scope}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function CutPlans({ r }: { r: EstimateResult }) {
  const { t } = useApp();
  if (!r.cutPlans.length) return <div className="alert info">{t('لا توجد خطة قص (لا توجد قطاعات مسعرة بالعود، أو سمك السلاح/التشذيب غير محدد في التكاليف).', 'No cutting plan (no bar-priced profiles, or kerf/trim not set).')}</div>;
  return (
    <div className="stack">
      {!r.productionAllowed && <div className="alert warn">{t('خطة القص هذه تقديرية لحساب عدد العيدان فقط، وليست قائمة قص معتمدة للإنتاج.', 'This plan estimates bar counts only; it is not an approved production cut list.')}</div>}
      {r.cutPlans.map((p) => (
        <div className="card" key={p.materialId}>
          <div className="row">
            <b className="grow">
              {p.code && <span className="num">{p.code} </span>}
              {p.materialName}
            </b>
            <span className="small muted">
              {t('عيدان جديدة', 'New bars')}: <b className="num">{p.newBars}</b> × {p.stockLengthMm} {t('مم', 'mm')} — {t('هالك', 'waste')} <span className="num">{fmtNum(p.totalWasteMm / 1000, 2)}</span> {t('م', 'm')} — {p.optimality === 'FEASIBLE' ? t('حل ممكن (ليس بالضرورة الأمثل)', 'Feasible (heuristic)') : t('غير ممكن', 'Infeasible')}
            </span>
          </div>
          {p.infeasible.length > 0 && <div className="alert err small">{t('قطع أطول من العود', 'Pieces longer than the bar')}: {p.infeasible.map((x) => x.lengthMm).join(', ')}</div>}
          <div className="stack" style={{ gap: 4, marginTop: 8 }}>
            {p.bars.slice(0, 60).map((b) => (
              <div key={b.index} className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
                <span className="num small muted" style={{ width: 30 }}>
                  {b.index}
                </span>
                <div style={{ display: 'flex', flex: 1, height: 20, border: '1px solid var(--border-strong)', borderRadius: 4, overflow: 'hidden', direction: 'ltr' }} title={b.cuts.map((c) => c.lengthMm).join(' + ')}>
                  {b.cuts.map((c, i) => (
                    <div key={i} style={{ width: `${(c.lengthMm / b.stockLengthMm) * 100}%`, background: i % 2 ? 'var(--teal-400)' : 'var(--teal-600)', color: '#fff', fontSize: 10, textAlign: 'center', borderInlineEnd: '1px solid #fff', overflow: 'hidden' }}>
                      {c.lengthMm}
                    </div>
                  ))}
                  <div style={{ flex: 1, background: b.reusable ? 'var(--wood-50)' : '#f1f1f1', fontSize: 10, textAlign: 'center', color: 'var(--text-3)' }}>{b.leftoverMm}</div>
                </div>
              </div>
            ))}
            {p.bars.length > 60 && <span className="small muted">… {p.bars.length - 60}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

function HistoryTab({ p }: { p: Project }) {
  const { db, rev, t, go } = useApp();
  const ests = useMemo(() => db.estimates.list({ project_id: p.id }).sort((a, b) => b.revision - a.revision), [db, rev, p.id]);
  const quotes = useMemo(() => db.quotes.list({ project_id: p.id }), [db, rev, p.id]);
  return (
    <div className="grid g2">
      <div className="card">
        <h2>{t('نسخ التقدير المحفوظة', 'Saved estimate snapshots')}</h2>
        <table className="t">
          <tbody>
            {ests.map((e) => (
              <tr key={e.id}>
                <td className="num">#{e.revision}</td>
                <td>{e.label}</td>
                <td className="num small">{e.createdAt.slice(0, 16).replace('T', ' ')}</td>
                <td>
                  <GateBadge gate={e.gate} />
                </td>
                <td>
                  <Money v={e.sellingTotal} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!ests.length && <p className="muted">{t('لا توجد نسخ محفوظة.', 'No snapshots.')}</p>}
      </div>
      <div className="card">
        <h2>{t('عروض الأسعار', 'Quotes')}</h2>
        <table className="t">
          <tbody>
            {quotes.map((q) => (
              <tr key={q.id} style={{ cursor: 'pointer' }} onClick={() => go({ page: 'quote', id: q.id })}>
                <td className="num">{q.number}</td>
                <td className="num small">{q.createdAt.slice(0, 10)}</td>
                <td>{(q.snapshot as { provisional?: boolean }).provisional ? <Badge tone="warn">{t('مبدئي', 'Provisional')}</Badge> : <Badge tone="ok">{t('معتمد', 'Verified')}</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!quotes.length && <p className="muted">{t('لا توجد عروض.', 'No quotes.')}</p>}
      </div>
    </div>
  );
}

