import { useMemo, useState } from 'react';
import { useApp, errorText } from '../app';
import { TopBar } from '../Shell';
import { Badge, Combo, Field, Modal, Money, NumInput, Select, TextInput, saveBytes, TechBadge } from '../components';
import { applyBulkPrice, applyPaste, catalogRows, createMaterial, duplicateMaterial, planPaste, previewBulkPrice, priceHistory, setArchived, setPrice, updateMaterial, type BulkMode, type BulkPreviewRow, type PastePlanRow } from '../../services/catalog';
import { CATEGORY, catLabel, PRICE_STATUS, SOURCE, STOCK_STATUS, UNIT, unitLabel } from '../labels';
import { MATERIAL_CATEGORIES, UNITS, type Material, type MaterialCategory, type Unit } from '../../domain/types';
import { fmtMoney, fmtNum } from '../../domain/money';
import { ROLES } from '../../domain/roles';
import { exportCatalogXlsx, catalogCsv } from '../../services/exports';
import { createBackup } from '../../data/archive';

export function CatalogPage({ brandId, materialId }: { brandId?: string | null; materialId?: string }) {
  const { db, rev, t, lang, toast, go } = useApp();
  const [brand, setBrand] = useState<string | null | undefined>(brandId === undefined ? undefined : brandId === '' ? null : brandId);
  const [cat, setCat] = useState<string>('');
  const [q, setQ] = useState('');
  const [archived, setArchivedF] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [modal, setModal] = useState<null | { kind: 'add' } | { kind: 'history'; id: string } | { kind: 'bulk' } | { kind: 'paste' } | { kind: 'edit'; id: string }>(materialId ? { kind: 'edit', id: materialId } : null);
  const brands = useMemo(() => db.brands.list(), [db, rev]);
  const colors = useMemo(() => db.colors.list(), [db, rev]);
  const rows = useMemo(() => catalogRows(db, { brandId: brand === undefined ? undefined : brand, category: cat || undefined, search: q, includeArchived: archived }), [db, rev, brand, cat, q, archived]);
  const brandOpts = [{ value: '__all', label: t('كل العلامات', 'All brands') }, { value: '__none', label: t('بدون علامة (إكسسوارات عامة)', 'No brand (generic)') }, ...brands.map((b) => ({ value: b.id, label: lang === 'ar' ? b.nameAr : b.nameEn || b.nameAr }))];
  const brandVal = brand === undefined ? '__all' : brand === null ? '__none' : brand;
  const colorName = (id: string | null) => (id ? (colors.find((c) => c.id === id)?.[lang === 'ar' ? 'nameAr' : 'nameEn'] ?? id) : '—');

  const run = (fn: () => void, ok?: string) => {
    try {
      fn();
      if (ok) toast(ok);
    } catch (e) {
      toast(errorText(e, lang), 'err');
    }
  };
  const toggle = (id: string) => setSel((s) => {
    const n = new Set(s);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });

  return (
    <>
      <TopBar title={t('الأصناف والأسعار', 'Catalog & prices')}>
        <button className="btn primary" onClick={() => setModal({ kind: 'add' })}>
          ＋ {t('صنف جديد', 'New item')}
        </button>
        <button className="btn" onClick={() => setModal({ kind: 'paste' })}>
          📋 {t('لصق أسعار من Excel', 'Paste prices from Excel')}
        </button>
        <button className="btn" onClick={() => go({ page: 'import' })}>
          ⇪ {t('رفع ملف', 'Upload file')}
        </button>
      </TopBar>
      <div className="content stack">
        <div className="card">
          <div className="grid g4">
            <Field label={t('العلامة التجارية', 'Brand')}>
              <Combo value={brandVal} options={brandOpts} onChange={(v) => setBrand(v === '__all' || v == null ? undefined : v === '__none' ? null : v)} />
            </Field>
            <Field label={t('الفئة', 'Category')}>
              <Select value={cat} onChange={setCat} options={[{ value: '', label: t('كل الفئات', 'All categories') }, ...MATERIAL_CATEGORIES.map((c) => ({ value: c, label: catLabel(c, lang) }))]} />
            </Field>
            <Field label={t('بحث بالاسم أو الكود', 'Search by name or code')}>
              <input className="input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('مثال: حلق 3 مجرى أو KL-S732', 'e.g. KL-S732')} />
            </Field>
            <Field label={t('عرض', 'Show')}>
              <label className="row small">
                <input type="checkbox" checked={archived} onChange={(e) => setArchivedF(e.target.checked)} /> {t('إظهار المؤرشف', 'Include archived')}
              </label>
            </Field>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <span className="muted small grow">
              {rows.length} {t('صنف', 'items')} — {sel.size} {t('محدد', 'selected')}
            </span>
            <button className="btn sm" disabled={!sel.size} onClick={() => setModal({ kind: 'bulk' })}>
              ٪ {t('تحديث جماعي للأسعار', 'Bulk price update')}
            </button>
            <button className="btn sm" disabled={!sel.size} onClick={() => run(() => sel.forEach((id) => setArchived(db, id, true)), t('تمت الأرشفة', 'Archived'))}>
              {t('أرشفة المحدد', 'Archive selected')}
            </button>
            <button className="btn sm" onClick={async () => saveBytes(`winx-catalog-${new Date().toISOString().slice(0, 10)}.xlsx`, await exportCatalogXlsx(db, rows), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')}>
              ⬇ Excel
            </button>
            <button className="btn sm" onClick={() => saveBytes(`winx-catalog-${new Date().toISOString().slice(0, 10)}.csv`, catalogCsv(rows), 'text/csv')}>
              ⬇ CSV
            </button>
          </div>
        </div>

        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>
                  <input type="checkbox" aria-label={t('تحديد الكل', 'Select all')} checked={rows.length > 0 && rows.every((r) => sel.has(r.material.id))} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.material.id)) : new Set())} />
                </th>
                <th>{t('الكود', 'Code')}</th>
                <th>{t('اسم الصنف', 'Name')}</th>
                <th>{t('العلامة / النظام', 'Brand / system')}</th>
                <th>{t('اللون', 'Colour')}</th>
                <th>{t('الفئة', 'Category')}</th>
                <th>{t('وحدة البيع', 'Sale unit')}</th>
                <th>{t('طول العود', 'Bar length')}</th>
                <th>{t('السعر الحالي', 'Current price')}</th>
                <th>{t('سعر المتر المطبوع', 'Printed price/m')}</th>
                <th>{t('بتاريخ', 'Since')}</th>
                <th>{t('الحالة', 'Status')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ material: m, price, brandName, systemName }) => (
                <tr key={m.id} className={`${sel.has(m.id) ? 'sel' : ''} ${m.archived ? 'dim' : ''}`}>
                  <td>
                    <input type="checkbox" checked={sel.has(m.id)} onChange={() => toggle(m.id)} aria-label={m.nameAr} />
                  </td>
                  <td className="num small">{m.code ?? '—'}</td>
                  <td className="cell-edit" style={{ minWidth: 220 }}>
                    <TextInput value={m.nameAr} ariaLabel={t('اسم الصنف', 'Name')} onCommit={(v) => run(() => updateMaterial(db, m.id, { nameAr: v }))} />
                  </td>
                  <td className="small">
                    {brandName || <span className="muted">{t('عام', 'generic')}</span>}
                    {systemName && <div className="muted">{systemName}</div>}
                  </td>
                  <td className="small">{colorName(m.colorGroup)}</td>
                  <td className="small">{catLabel(m.category, lang)}</td>
                  <td className="cell-edit">
                    <select value={m.saleUnit} aria-label={t('وحدة البيع', 'Sale unit')} onChange={(e) => run(() => updateMaterial(db, m.id, { saleUnit: e.target.value as Unit }))}>
                      {UNITS.map((u) => (
                        <option key={u} value={u}>
                          {UNIT[u][lang]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="small">
                    {m.stockLengthMm ? (
                      <>
                        <span className="num">{fmtNum(m.stockLengthMm / 1000)} {t('م', 'm')}</span>
                        {m.stockLengthStatus !== 'confirmed' && m.stockLengthStatus !== 'stated_in_document' && (
                          <div>
                            <Badge tone="warn">{STOCK_STATUS[m.stockLengthStatus][lang]}</Badge>
                          </div>
                        )}
                      </>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td className="cell-edit" style={{ minWidth: 130 }}>
                    <NumInput value={price?.price ?? null} ariaLabel={t('السعر', 'Price')} unit={`/${unitLabel(price?.unit ?? m.saleUnit, lang)}`} min={0} allowEmpty={false} onCommit={(v) => v && run(() => setPrice(db, m.id, { price: v, unit: m.saleUnit === 'unknown' ? price?.unit : m.saleUnit }), t('تم حفظ السعر كإصدار جديد', 'Price saved as a new version'))} />
                  </td>
                  <td className="num small">{price?.referencePricePerM ? fmtMoney(price.referencePricePerM) : '—'}</td>
                  <td className="num small">{price?.effectiveDate ?? '—'}</td>
                  <td>
                    <TechBadge status={m.status} />
                    {!price && (
                      <div>
                        <Badge tone="err">{t('بدون سعر', 'No price')}</Badge>
                      </div>
                    )}
                  </td>
                  <td>
                    <div className="row" style={{ flexWrap: 'nowrap', gap: 2 }}>
                      <button className="btn ghost sm" title={t('تفاصيل', 'Details')} onClick={() => setModal({ kind: 'edit', id: m.id })}>
                        ✎
                      </button>
                      <button className="btn ghost sm" title={t('سجل الأسعار', 'Price history')} onClick={() => setModal({ kind: 'history', id: m.id })}>
                        🕘
                      </button>
                      <button className="btn ghost sm" title={t('نسخ', 'Duplicate')} onClick={() => run(() => duplicateMaterial(db, m.id), t('تم النسخ', 'Duplicated'))}>
                        ⧉
                      </button>
                      <button className="btn ghost sm" title={m.archived ? t('استرجاع', 'Restore') : t('أرشفة', 'Archive')} onClick={() => run(() => setArchived(db, m.id, !m.archived))}>
                        {m.archived ? '↺' : '🗄'}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && (
                <tr>
                  <td colSpan={13} className="muted" style={{ textAlign: 'center', padding: 30 }}>
                    {t('لا توجد أصناف. ارفع قائمة أسعار أو أضف صنفاً.', 'No items. Upload a price list or add an item.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {modal?.kind === 'add' && <MaterialModal onClose={() => setModal(null)} defaultBrand={brand ?? null} />}
      {modal?.kind === 'edit' && <MaterialModal onClose={() => setModal(null)} id={modal.id} defaultBrand={null} />}
      {modal?.kind === 'history' && <HistoryModal id={modal.id} onClose={() => setModal(null)} />}
      {modal?.kind === 'bulk' && <BulkModal ids={[...sel]} onClose={() => setModal(null)} />}
      {modal?.kind === 'paste' && <PasteModal brandId={brand} onClose={() => setModal(null)} />}
    </>
  );
}

function MaterialModal({ id, onClose, defaultBrand }: { id?: string; onClose: () => void; defaultBrand: string | null }) {
  const { db, t, lang, toast } = useApp();
  const cur = id ? db.materials.get(id) : null;
  const [m, setM] = useState<Partial<Material>>(cur ?? { nameAr: '', category: 'profile', saleUnit: 'bar', brandId: defaultBrand, colorGroup: null, status: 'ESTIMATE_ONLY' });
  const [price, setPriceV] = useState<string | null>(null);
  const set = (p: Partial<Material>) => setM((x) => ({ ...x, ...p }));
  const brands = db.brands.list();
  const systems = db.systems.list().filter((s) => !m.brandId || s.brandId === m.brandId);
  const save = () => {
    try {
      if (cur) updateMaterial(db, cur.id, m, cur.version);
      else {
        const nm = createMaterial(db, m as Material);
        if (price) setPrice(db, nm.id, { price, unit: nm.saleUnit });
      }
      toast(t('تم الحفظ', 'Saved'));
      onClose();
    } catch (e) {
      toast(errorText(e, lang), 'err');
    }
  };
  return (
    <Modal
      title={cur ? t('بيانات الصنف', 'Item details') : t('صنف جديد', 'New item')}
      onClose={onClose}
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('إلغاء', 'Cancel')}
          </button>
          <button className="btn primary" onClick={save}>
            {t('حفظ', 'Save')}
          </button>
        </>
      }
    >
      <div className="grid g2">
        <Field label={t('اسم الصنف (عربي) *', 'Name (Arabic) *')}>
          <input className="input" value={m.nameAr ?? ''} onChange={(e) => set({ nameAr: e.target.value })} autoFocus />
        </Field>
        <Field label={t('الاسم بالإنجليزية', 'English name')}>
          <input className="input" value={m.nameEn ?? ''} onChange={(e) => set({ nameEn: e.target.value })} />
        </Field>
        <Field label={t('الكود', 'Code')} hint={t('كود المصنع/المورد كما هو مطبوع', 'Supplier code as printed')}>
          <input className="input ltr" value={m.code ?? ''} onChange={(e) => set({ code: e.target.value || null })} />
        </Field>
        <Field label={t('الفئة', 'Category')}>
          <Select value={(m.category ?? 'other') as MaterialCategory} onChange={(v) => set({ category: v })} options={MATERIAL_CATEGORIES.map((c) => ({ value: c, label: CATEGORY[c][lang] }))} />
        </Field>
        <Field label={t('العلامة التجارية', 'Brand')}>
          <Combo value={m.brandId ?? null} allowEmpty emptyLabel={t('عام (بدون علامة)', 'Generic')} options={brands.map((b) => ({ value: b.id, label: lang === 'ar' ? b.nameAr : b.nameEn || b.nameAr }))} onChange={(v) => set({ brandId: v, systemId: null })} />
        </Field>
        <Field label={t('النظام', 'System')}>
          <Combo value={m.systemId ?? null} allowEmpty options={systems.map((s) => ({ value: s.id, label: s.nameAr }))} onChange={(v) => set({ systemId: v })} />
        </Field>
        <Field label={t('اللون', 'Colour')}>
          <Combo value={m.colorGroup ?? null} allowEmpty emptyLabel={t('كل الألوان / بدون لون', 'Any colour')} options={db.colors.list().map((c) => ({ value: c.id, label: lang === 'ar' ? c.nameAr : c.nameEn }))} onChange={(v) => set({ colorGroup: v })} />
        </Field>
        <Field label={t('الدور في وصفة التصنيع', 'Role in recipes')} hint={t('يربط الصنف بمكوّن في قواعد التصنيع (مثال: حلق جرار 3 مجرى).', 'Links the item to a recipe component.')}>
          <Combo value={m.role ?? null} allowEmpty options={ROLES.map((r) => ({ value: r.key, label: lang === 'ar' ? r.ar : r.en, hint: r.key }))} onChange={(v) => set({ role: v })} />
        </Field>
        <Field label={t('وحدة البيع', 'Sale unit')}>
          <Select value={(m.saleUnit ?? 'unknown') as Unit} onChange={(v) => set({ saleUnit: v })} options={UNITS.map((u) => ({ value: u, label: UNIT[u][lang] }))} />
        </Field>
        {m.saleUnit === 'pack' && (
          <Field label={t('عدد القطع في العبوة', 'Pieces per pack')}>
            <NumInput value={m.packSize ?? null} integer min={1} onCommit={(v) => set({ packSize: v ? Number(v) : null })} />
          </Field>
        )}
        {(m.category === 'profile' || m.category === 'reinforcement' || m.saleUnit === 'bar') && (
          <Field label={t('طول العود', 'Bar length')} hint={m.stockLengthStatus ? STOCK_STATUS[m.stockLengthStatus][lang] : undefined}>
            <NumInput value={m.stockLengthMm ?? null} unit={t('مم', 'mm')} integer min={1} onCommit={(v) => set({ stockLengthMm: v ? Number(v) : null, stockLengthStatus: v ? 'confirmed' : 'unknown' })} />
          </Field>
        )}
        {m.category === 'reinforcement' && (
          <Field label={t('وزن المتر (كجم/م)', 'Weight (kg/m)')} hint={t('مطلوب إذا كان السعر بالكيلو.', 'Required when priced per kg.')}>
            <NumInput value={m.kgPerM ?? null} unit="kg/m" min={0} onCommit={(v) => set({ kgPerM: v })} />
          </Field>
        )}
        {m.category === 'mesh' && (
          <>
            <Field label={t('عرض اللفة', 'Roll width')}>
              <NumInput value={m.rollWidthMm ?? null} unit={t('مم', 'mm')} integer min={1} onCommit={(v) => set({ rollWidthMm: v ? Number(v) : null })} />
            </Field>
            <Field label={t('طول اللفة', 'Roll length')}>
              <NumInput value={m.rollLengthMm ?? null} unit={t('مم', 'mm')} integer min={1} onCommit={(v) => set({ rollLengthMm: v ? Number(v) : null })} />
            </Field>
          </>
        )}
        {m.category === 'glass' && (
          <Field label={t('سمك الزجاج', 'Glass thickness')}>
            <NumInput value={m.thicknessMm ?? null} unit={t('مم', 'mm')} min={1} onCommit={(v) => set({ thicknessMm: v ? Number(v) : null })} />
          </Field>
        )}
        <Field label={t('يدخل في خصم المورد؟', 'Supplier discount applies?')}>
          <Select value={m.discountEligible == null ? 'u' : m.discountEligible ? 'y' : 'n'} onChange={(v) => set({ discountEligible: v === 'u' ? null : v === 'y' })} options={[{ value: 'u', label: t('غير معروف', 'Unknown') }, { value: 'y', label: t('نعم', 'Yes') }, { value: 'n', label: t('لا (بدون خصم)', 'No (net)') }]} />
        </Field>
        {!cur && (
          <Field label={t('السعر (اختياري)', 'Price (optional)')}>
            <NumInput value={price} min={0} unit={`/${unitLabel(m.saleUnit, lang)}`} onCommit={setPriceV} />
          </Field>
        )}
        <Field label={t('ملاحظات', 'Notes')}>
          <input className="input" value={m.notes ?? ''} onChange={(e) => set({ notes: e.target.value })} />
        </Field>
      </div>
      {cur?.source && (
        <p className="small muted">
          {t('المصدر:', 'Source:')} {db.documents.get(cur.source.documentId ?? '')?.originalFilename ?? '—'} {cur.source.page ? `— ${t('صفحة', 'page')} ${cur.source.page}` : ''}
        </p>
      )}
    </Modal>
  );
}

function HistoryModal({ id, onClose }: { id: string; onClose: () => void }) {
  const { db, t, lang } = useApp();
  const m = db.materials.get(id)!;
  const hist = priceHistory(db, id);
  return (
    <Modal title={`${t('سجل أسعار', 'Price history')}: ${m.nameAr}`} onClose={onClose} wide>
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>{t('تاريخ السريان', 'Effective')}</th>
              <th>{t('السعر', 'Price')}</th>
              <th>{t('الوحدة', 'Unit')}</th>
              <th>{t('الحالة', 'Status')}</th>
              <th>{t('المصدر', 'Source')}</th>
              <th>{t('المستند', 'Document')}</th>
              <th>{t('ملاحظة', 'Note')}</th>
              <th>{t('أُضيف في', 'Added')}</th>
            </tr>
          </thead>
          <tbody>
            {hist.map((p) => (
              <tr key={p.id} className={p.status === 'ARCHIVED' ? 'dim' : ''}>
                <td className="num">{p.effectiveDate}</td>
                <td>
                  <Money v={p.price} />
                </td>
                <td>{unitLabel(p.unit, lang)}</td>
                <td>{PRICE_STATUS[p.status][lang]}</td>
                <td className="small">{SOURCE[p.source][lang]}</td>
                <td className="small">
                  {p.sourceRef?.documentId ? db.documents.get(p.sourceRef.documentId)?.originalFilename : '—'}
                  {p.sourceRef?.page ? ` (${t('ص', 'p')}${p.sourceRef.page})` : ''}
                </td>
                <td className="small">{p.note}</td>
                <td className="num small">{p.createdAt.slice(0, 16).replace('T', ' ')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Modal>
  );
}

function BulkModal({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const { db, t, lang, toast } = useApp();
  const [kind, setKind] = useState<BulkMode['kind']>('percent');
  const [value, setValue] = useState<string | null>('5');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [preview, setPreview] = useState<BulkPreviewRow[] | null>(null);
  const doPreview = () => value && setPreview(previewBulkPrice(db, ids, { kind, value }));
  const apply = async () => {
    if (!preview) return;
    try {
      await createBackup(db, 'auto:before-bulk-price');
      const n = applyBulkPrice(db, preview, { effectiveDate: date, note: note || t('تحديث جماعي', 'Bulk update') });
      toast(t(`تم تحديث ${n} سعر (إصدارات جديدة، والقديمة محفوظة)`, `${n} prices updated (old versions kept)`));
      onClose();
    } catch (e) {
      toast(errorText(e, lang), 'err');
    }
  };
  return (
    <Modal
      title={t(`تحديث جماعي لأسعار ${ids.length} صنف`, `Bulk update ${ids.length} prices`)}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('إلغاء', 'Cancel')}
          </button>
          <button className="btn" onClick={doPreview}>
            {t('معاينة', 'Preview')}
          </button>
          <button className="btn primary" disabled={!preview} onClick={apply}>
            {t('تطبيق', 'Apply')}
          </button>
        </>
      }
    >
      <div className="grid g4">
        <Field label={t('طريقة التعديل', 'Mode')}>
          <Select value={kind} onChange={(v) => { setKind(v); setPreview(null); }} options={[{ value: 'percent', label: t('زيادة/خفض بنسبة %', 'Percent ±') }, { value: 'absolute', label: t('زيادة/خفض بمبلغ', 'Amount ±') }, { value: 'set', label: t('سعر ثابت للكل', 'Set a fixed price') }]} />
        </Field>
        <Field label={t('القيمة', 'Value')} hint={t('استخدم سالب للتخفيض، مثال: -3', 'Negative to decrease')}>
          <NumInput value={value} unit={kind === 'percent' ? '%' : t('ج.م', 'EGP')} onCommit={(v) => { setValue(v); setPreview(null); }} />
        </Field>
        <Field label={t('تاريخ السريان', 'Effective date')}>
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} />
        </Field>
        <Field label={t('سبب التعديل', 'Reason')}>
          <input className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder={t('مثال: زيادة المورد يناير', 'e.g. supplier increase')} />
        </Field>
      </div>
      {preview && (
        <div className="table-wrap" style={{ marginTop: 12, maxHeight: '50vh' }}>
          <table className="t">
            <thead>
              <tr>
                <th>{t('الصنف', 'Item')}</th>
                <th>{t('قبل', 'Before')}</th>
                <th>{t('بعد', 'After')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {preview.map((r) => (
                <tr key={r.materialId} className={r.skipped ? 'dim' : ''}>
                  <td>
                    {r.code && <span className="num small muted">{r.code} </span>}
                    {r.name}
                  </td>
                  <td>
                    <Money v={r.before} />
                  </td>
                  <td>
                    <b>
                      <Money v={r.after} />
                    </b>
                  </td>
                  <td className="small">{r.skipped === 'no_price' ? t('بدون سعر — لن يُعدل', 'No price — skipped') : r.skipped === 'negative' ? t('سالب — لن يُعدل', 'Negative — skipped') : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="small muted">{t('سيتم أخذ نسخة احتياطية تلقائية قبل التطبيق. الأسعار القديمة تبقى في السجل والعروض السابقة لا تتغير.', 'An automatic backup is taken first. Old prices stay in history; existing quotes do not change.')}</p>
    </Modal>
  );
}

function PasteModal({ brandId, onClose }: { brandId: string | null | undefined; onClose: () => void }) {
  const { db, t, lang, toast } = useApp();
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<PastePlanRow[] | null>(null);
  const errLabel: Record<string, string> = { no_match: t('لا يوجد صنف مطابق', 'No match'), ambiguous_match: t('أكثر من صنف مطابق', 'Ambiguous'), no_price: t('لا يوجد سعر', 'No price') };
  return (
    <Modal
      title={t('لصق أسعار من Excel', 'Paste prices from Excel')}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('إلغاء', 'Cancel')}
          </button>
          <button className="btn" onClick={() => setPlan(planPaste(db, text, { brandId }))}>
            {t('معاينة المطابقة', 'Preview matches')}
          </button>
          <button
            className="btn primary"
            disabled={!plan}
            onClick={() => {
              try {
                const n = applyPaste(db, plan!);
                toast(t(`تم تحديث ${n} سعر`, `${n} prices updated`));
                onClose();
              } catch (e) {
                toast(errorText(e, lang), 'err');
              }
            }}
          >
            {t('تطبيق الأسعار المطابقة', 'Apply matched prices')}
          </button>
        </>
      }
    >
      <p className="small muted">{t('انسخ من Excel أعمدة: الكود | الاسم | السعر (أو الاسم | السعر) ثم الصق هنا. يتم المطابقة بالكود ثم بالاسم، ولا يُنشأ أي صنف جديد.', 'Copy columns Code | Name | Price from Excel and paste. Matching by code then name; no items are created.')}</p>
      <textarea className="input ltr" rows={8} value={text} onChange={(e) => { setText(e.target.value); setPlan(null); }} placeholder={'KL-S732\tحلق 3 مجرى\t942.97'} />
      {plan && (
        <div className="table-wrap" style={{ marginTop: 12, maxHeight: '40vh' }}>
          <table className="t">
            <thead>
              <tr>
                <th>#</th>
                <th>{t('الكود', 'Code')}</th>
                <th>{t('الاسم', 'Name')}</th>
                <th>{t('السعر الحالي', 'Current')}</th>
                <th>{t('السعر الجديد', 'New')}</th>
                <th>{t('النتيجة', 'Result')}</th>
              </tr>
            </thead>
            <tbody>
              {plan.map((r) => (
                <tr key={r.line} className={r.error ? 'dim' : ''}>
                  <td className="num">{r.line}</td>
                  <td className="num">{r.code ?? '—'}</td>
                  <td>{r.name}</td>
                  <td>
                    <Money v={r.oldPrice} />
                  </td>
                  <td>
                    <Money v={r.newPrice} />
                  </td>
                  <td>{r.error ? <Badge tone="err">{errLabel[r.error] ?? r.error}</Badge> : <Badge tone="ok">{r.match === 'code' ? t('مطابق بالكود', 'By code') : t('مطابق بالاسم', 'By name')}</Badge>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}
