import { useEffect, useMemo, useState } from 'react';
import { useApp, errorText } from '../app';
import { TopBar } from '../Shell';
import { Badge, Combo, Confirm, Field, Modal, Money, NumInput, Progress, Select, TextInput } from '../components';
import { approveBatch, batchSummary, discardBatch, editRows, effectiveRow, previewRowEdits, rowIssues, setRowDecision, stageDocument, undoBatchApproval, updateBatch, type ApproveReport, type EditPreview } from '../../services/imports';
import { CATEGORY, ISSUE_AR, STOCK_STATUS, UNIT, catLabel } from '../labels';
import { MATERIAL_CATEGORIES, UNITS, type Unit } from '../../domain/types';
import { flagLabelAr } from '../../importer/interpret';
import { ROLES } from '../../domain/roles';
import type { CandidateEdits, ImportRow } from '../../data/records';
import { MAX_IMPORT_BYTES } from '../../importer';
import { fmtNum } from '../../domain/money';

export function ImportPage({ batchId }: { batchId?: string }) {
  return batchId ? <BatchReview batchId={batchId} /> : <Upload />;
}

function Upload() {
  const { db, rev, t, go, toast, lang } = useApp();
  const [busy, setBusy] = useState<{ name: string; done: number; total: number } | null>(null);
  const [over, setOver] = useState(false);
  const batches = useMemo(() => db.importBatches.list({}, 'created_at DESC').filter((b) => b.status !== 'DISCARDED'), [db, rev]);
  const handle = async (f: File) => {
    if (f.size > MAX_IMPORT_BYTES) return toast(errorText(new Error('file_too_large'), lang), 'err');
    setBusy({ name: f.name, done: 0, total: 1 });
    try {
      const bytes = new Uint8Array(await f.arrayBuffer());
      const r = await stageDocument(db, f.name, bytes, { onProgress: (done, total) => setBusy({ name: f.name, done, total }) });
      if (r.duplicateOf) toast(t('هذا الملف مرفوع من قبل — تم فتح المراجعة السابقة.', 'This file was already uploaded — opening the existing review.'));
      else toast(t(`تم استخراج ${r.rows.length} صنف — راجعها قبل الاعتماد.`, `${r.rows.length} items extracted — review before approving.`));
      go({ page: 'import', batchId: r.batch.id });
    } catch (e) {
      toast(errorText(e, lang), 'err');
    } finally {
      setBusy(null);
    }
  };
  return (
    <>
      <TopBar title={t('رفع ملف أسعار أو كتالوج', 'Import a price list or catalog')} />
      <div className="content stack">
        <div
          className={`drop ${over ? 'over' : ''}`}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            const f = e.dataTransfer.files[0];
            if (f) void handle(f);
          }}
          onClick={() => document.getElementById('imp-file')?.click()}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => e.key === 'Enter' && document.getElementById('imp-file')?.click()}
        >
          <div style={{ fontSize: 40 }}>📄</div>
          <h2>{t('اسحب الملف هنا أو اضغط للاختيار', 'Drop a file here or click to choose')}</h2>
          <p className="muted">{t('PDF (قوائم أسعار)، Excel ‏(xlsx)، CSV، أو صورة ممسوحة (JPG/PNG).', 'PDF price lists, Excel (xlsx), CSV or scanned images (JPG/PNG).')}</p>
          <p className="small muted">{t('لا يتم تفعيل أي سعر قبل مراجعتك واعتمادك. لا يتم اختراع أي سعر غير موجود في الملف.', 'Nothing is activated before your review. No price is invented.')}</p>
          <input id="imp-file" type="file" hidden accept=".pdf,.xlsx,.xlsm,.csv,.tsv,.txt,.png,.jpg,.jpeg" onChange={(e) => e.target.files?.[0] && void handle(e.target.files[0])} />
        </div>
        {busy && (
          <div className="card">
            <b>{busy.name}</b> — {t('جاري القراءة والاستخراج…', 'Reading and extracting…')}
            <Progress value={busy.total ? busy.done / busy.total : 0} />
          </div>
        )}
        <div className="card">
          <h2>{t('الملفات المرفوعة', 'Uploaded files')}</h2>
          {batches.length === 0 && <p className="muted">{t('لا توجد ملفات بعد.', 'No files yet.')}</p>}
          <table className="t">
            <tbody>
              {batches.map((b) => {
                const s = batchSummary(db, b.id);
                const brand = b.brandId ? db.brands.get(b.brandId) : null;
                return (
                  <tr key={b.id} style={{ cursor: 'pointer' }} onClick={() => go({ page: 'import', batchId: b.id })}>
                    <td>📄 {b.filename}</td>
                    <td className="small">{brand?.nameAr ?? t('بدون علامة', 'No brand')}</td>
                    <td className="num small">{b.effectiveDate ?? '—'}</td>
                    <td className="small">
                      {s.approved}/{s.total} {t('معتمد', 'approved')}
                    </td>
                    <td>
                      <Badge tone={b.status === 'APPROVED' ? 'ok' : b.status === 'PARTIAL' ? 'warn' : 'info'}>{b.status === 'APPROVED' ? t('معتمد', 'Approved') : b.status === 'PARTIAL' ? t('معتمد جزئياً', 'Partial') : t('بانتظار المراجعة', 'In review')}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}

type Filter = 'all' | 'attention' | 'ready' | 'approved' | 'rejected';

function BatchReview({ batchId }: { batchId: string }) {
  const { db, rev, t, lang, toast, go } = useApp();
  const batch = db.importBatches.get(batchId);
  const [filter, setFilter] = useState<Filter>('attention');
  const [page, setPage] = useState<string>('');
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<null | { edits: CandidateEdits; preview: EditPreview[]; title: string }>(null);
  const [report, setReport] = useState<ApproveReport | null>(null);
  const [preview, setPreview] = useState<{ page: number; url: string | null } | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const rows = useMemo(() => db.importRows.list({ batch_id: batchId }), [db, rev, batchId]);
  const summary = useMemo(() => (batch ? batchSummary(db, batchId) : null), [db, rev, batchId, batch]);
  useEffect(() => {
    if (summary && summary.withIssues === 0 && filter === 'attention' && summary.pending + summary.accepted > 0) setFilter('all');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [batchId]);
  if (!batch || !summary) return <div className="content">{t('غير موجود', 'Not found')}</div>;
  const colors = db.colors.list();
  const brands = db.brands.list();
  const suppliers = db.suppliers.list();
  const systems = db.systems.list().filter((s) => s.brandId === batch.brandId);
  const pages = [...new Set(rows.map((r) => r.candidate.page).filter((p): p is number => p != null))].sort((a, b) => a - b);

  const visible = rows.filter((r) => {
    if (page && String(r.candidate.page) !== page) return false;
    const issues = rowIssues(batch, r, effectiveRow(db, batch, r));
    if (filter === 'attention') return !r.resultMaterialId && r.decision !== 'REJECT' && (issues.length > 0 || r.candidate.flags.some((f) => f !== 'no_discount'));
    if (filter === 'ready') return !r.resultMaterialId && r.decision !== 'REJECT' && issues.length === 0;
    if (filter === 'approved') return !!r.resultMaterialId;
    if (filter === 'rejected') return r.decision === 'REJECT';
    return true;
  });
  const selIds = [...sel].filter((id) => visible.some((r) => r.id === id));
  const act = (fn: () => void, ok?: string) => {
    try {
      fn();
      if (ok) toast(ok);
    } catch (e) {
      toast(errorText(e, lang), 'err');
    }
  };
  const askBulk = (edits: CandidateEdits, title: string) => setBulk({ edits, title, preview: previewRowEdits(db, selIds, edits) });
  const approve = () => {
    const pendingSel = rows.filter((r) => r.decision === 'PENDING' && !r.resultMaterialId);
    act(() => {
      if (pendingSel.length && !rows.some((r) => r.decision === 'ACCEPT' && !r.resultMaterialId)) setRowDecision(db, pendingSel.map((r) => r.id), 'ACCEPT');
      setReport(approveBatch(db, batchId));
    });
  };
  const openPreview = async (p: number) => {
    setPreview({ page: p, url: null });
    try {
      const bytes = batch.documentId ? db.getDocumentFile(batch.documentId) : null;
      if (!bytes || batch.fileKind !== 'pdf') return setPreview({ page: p, url: '' });
      const { renderPdfPagePreview } = await import('../../importer/items');
      setPreview({ page: p, url: await renderPdfPagePreview(bytes, p) });
    } catch {
      setPreview({ page: p, url: '' });
    }
  };
  const colorName = (id: string | null) => (id ? colors.find((c) => c.id === id)?.nameAr ?? id : '—');
  const flt: { id: Filter; ar: string; en: string; n: number }[] = [
    { id: 'attention', ar: 'يحتاج مراجعة', en: 'Needs attention', n: rows.filter((r) => !r.resultMaterialId && r.decision !== 'REJECT' && (rowIssues(batch, r).length > 0 || r.candidate.flags.some((f) => f !== 'no_discount'))).length },
    { id: 'ready', ar: 'جاهز للاعتماد', en: 'Ready', n: rows.filter((r) => !r.resultMaterialId && r.decision !== 'REJECT' && rowIssues(batch, r).length === 0).length },
    { id: 'approved', ar: 'معتمد', en: 'Approved', n: summary.approved },
    { id: 'rejected', ar: 'مرفوض', en: 'Rejected', n: summary.rejected },
    { id: 'all', ar: 'الكل', en: 'All', n: summary.total },
  ];

  return (
    <>
      <TopBar title={`${t('مراجعة', 'Review')}: ${batch.filename}`}>
        <button className="btn" onClick={() => go({ page: 'import' })}>
          {t('رجوع', 'Back')}
        </button>
        {(batch.status === 'APPROVED' || batch.status === 'PARTIAL') && (
          <button className="btn danger" onClick={() => act(() => undoBatchApproval(db, batchId), t('تم إلغاء الاعتماد — عادت الأسعار السابقة', 'Approval undone — previous prices restored'))}>
            ↶ {t('إلغاء الاعتماد', 'Undo approval')}
          </button>
        )}
        {batch.status === 'STAGED' && (
          <button className="btn danger" onClick={() => setConfirmDiscard(true)}>
            {t('تجاهل الملف', 'Discard')}
          </button>
        )}
        <button className="btn primary" onClick={approve}>
          ✔ {t('اعتماد الصفوف المقبولة', 'Approve accepted rows')}
        </button>
      </TopBar>
      <div className="content stack">
        <div className="card">
          <div className="grid g4">
            <Field label={t('العلامة التجارية', 'Brand')} hint={batch.identityNotes.find((n) => n.startsWith('العلامة'))}>
              <Combo value={batch.brandId} allowEmpty emptyLabel={t('بدون علامة (إكسسوارات عامة)', 'No brand (generic accessories)')} options={brands.map((b) => ({ value: b.id, label: b.nameAr }))} onChange={(v) => act(() => updateBatch(db, batchId, { brandId: v }))} />
            </Field>
            <Field label={t('المورد', 'Supplier')}>
              <Combo value={batch.supplierId} allowEmpty options={suppliers.map((s) => ({ value: s.id, label: s.nameAr }))} onChange={(v) => act(() => updateBatch(db, batchId, { supplierId: v }))} />
            </Field>
            <Field label={t('تاريخ سريان الأسعار *', 'Effective date *')} hint={batch.identityNotes.find((n) => n.startsWith('التاريخ'))}>
              <input type="date" className="input" value={batch.effectiveDate ?? ''} onChange={(e) => act(() => updateBatch(db, batchId, { effectiveDate: e.target.value || null }))} />
            </Field>
            <Field label={t('العملة', 'Currency')}>
              <input className="input" value={batch.currency} onChange={(e) => act(() => updateBatch(db, batchId, { currency: e.target.value.toUpperCase() }))} />
            </Field>
          </div>
          {batch.identityNotes
            .filter((n) => !n.startsWith('العلامة') && !n.startsWith('التاريخ'))
            .map((n) => (
              <div key={n} className="alert warn small" style={{ marginTop: 8 }}>
                {n}
              </div>
            ))}
          {batch.errors.length > 0 && <div className="alert err small" style={{ marginTop: 8 }}>{batch.errors.map((e) => importErrorText(e, lang)).join(' — ')}</div>}
          <div className="row small muted" style={{ marginTop: 10 }}>
            <span>
              {t('الصفحات', 'Pages')}: {String((batch.stats as { pages?: number }).pages ?? '—')}
            </span>
            {((batch.stats as { pagesWithoutRows?: number[] }).pagesWithoutRows ?? []).length > 0 && (
              <Badge tone="warn">
                {t('صفحات بدون صفوف', 'Pages without rows')}: {(batch.stats as { pagesWithoutRows: number[] }).pagesWithoutRows.join(', ')}
              </Badge>
            )}
            {((batch.stats as { pagesFailed?: number[] }).pagesFailed ?? []).length > 0 && (
              <Badge tone="err">
                {t('صفحات تعذرت قراءتها', 'Unreadable pages')}: {(batch.stats as { pagesFailed: number[] }).pagesFailed.join(', ')}
              </Badge>
            )}
            <span>
              {t('صفوف', 'Rows')}: {summary.total} — {t('معتمد', 'approved')} {summary.approved} — {t('مرفوض', 'rejected')} {summary.rejected} — {t('بها مشاكل', 'with issues')} {summary.withIssues} — {t('مطابق لأصناف موجودة', 'matching existing items')} {summary.matched}
            </span>
          </div>
        </div>

        <div className="card">
          <div className="row">
            <div className="tabs" style={{ marginBottom: 0, border: 0 }}>
              {flt.map((f) => (
                <button key={f.id} className={`tab ${filter === f.id ? 'active' : ''}`} onClick={() => setFilter(f.id)}>
                  {lang === 'ar' ? f.ar : f.en} <span className="badge neutral">{f.n}</span>
                </button>
              ))}
            </div>
            <div className="grow" />
            <Select value={page} onChange={setPage} ariaLabel={t('الصفحة', 'Page')} options={[{ value: '', label: t('كل الصفحات', 'All pages') }, ...pages.map((p) => ({ value: String(p), label: `${t('صفحة', 'Page')} ${p}` }))]} />
            {page && batch.fileKind === 'pdf' && (
              <button className="btn sm" onClick={() => void openPreview(Number(page))}>
                👁 {t('عرض الصفحة الأصلية', 'View source page')}
              </button>
            )}
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <span className="small muted">
              {selIds.length} {t('محدد', 'selected')}
            </span>
            <button className="btn sm" disabled={!selIds.length} onClick={() => act(() => setRowDecision(db, selIds, 'ACCEPT'))}>
              ✔ {t('قبول', 'Accept')}
            </button>
            <button className="btn sm" disabled={!selIds.length} onClick={() => act(() => setRowDecision(db, selIds, 'REJECT'))}>
              ✖ {t('رفض', 'Reject')}
            </button>
            <button className="btn sm" disabled={!selIds.length} onClick={() => askBulk({ stockLengthConfirmed: true }, t('تأكيد طول العود', 'Confirm bar length'))}>
              📏 {t('تأكيد طول العود', 'Confirm bar length')}
            </button>
            <select className="select" style={{ width: 'auto' }} disabled={!selIds.length} value="" onChange={(e) => e.target.value && askBulk({ priceUnit: e.target.value as Unit }, `${t('تحديد الوحدة', 'Set unit')}: ${UNIT[e.target.value as Unit][lang]}`)}>
              <option value="">{t('تحديد الوحدة…', 'Set unit…')}</option>
              {UNITS.filter((u) => u !== 'unknown').map((u) => (
                <option key={u} value={u}>
                  {UNIT[u][lang]}
                </option>
              ))}
            </select>
            <select className="select" style={{ width: 'auto' }} disabled={!selIds.length} value="" onChange={(e) => e.target.value && askBulk({ category: e.target.value as never }, `${t('تحديد الفئة', 'Set category')}: ${catLabel(e.target.value, lang)}`)}>
              <option value="">{t('تحديد الفئة…', 'Set category…')}</option>
              {MATERIAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY[c][lang]}
                </option>
              ))}
            </select>
            <select className="select" style={{ width: 'auto' }} disabled={!selIds.length} value="" onChange={(e) => e.target.value && askBulk({ colorGroup: e.target.value === '__none' ? null : e.target.value }, t('تحديد اللون', 'Set colour'))}>
              <option value="">{t('تحديد اللون…', 'Set colour…')}</option>
              <option value="__none">{t('بدون لون', 'No colour')}</option>
              {colors.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameAr}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="table-wrap" style={{ maxHeight: '62vh' }}>
          <table className="t">
            <thead>
              <tr>
                <th>
                  <input type="checkbox" aria-label={t('تحديد الكل', 'Select all')} checked={visible.length > 0 && visible.every((r) => sel.has(r.id))} onChange={(e) => setSel(e.target.checked ? new Set(visible.map((r) => r.id)) : new Set())} />
                </th>
                <th>{t('ص', 'p')}</th>
                <th>{t('الكود', 'Code')}</th>
                <th>{t('اسم الصنف', 'Name')}</th>
                <th>{t('اللون', 'Colour')}</th>
                <th>{t('الفئة / الدور', 'Category / role')}</th>
                <th>{t('السعر المطبوع', 'Printed price')}</th>
                <th>{t('الوحدة', 'Unit')}</th>
                <th>{t('طول العود', 'Bar length')}</th>
                <th>{t('ملاحظات المراجعة', 'Review notes')}</th>
                <th>{t('القرار', 'Decision')}</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <ReviewRow key={r.id} r={r} selected={sel.has(r.id)} onSel={() => setSel((s) => { const n = new Set(s); if (n.has(r.id)) n.delete(r.id); else n.add(r.id); return n; })} systems={systems} colorName={colorName} onPreview={openPreview} />
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={11} className="muted" style={{ textAlign: 'center', padding: 24 }}>
                    {t('لا توجد صفوف في هذا التصنيف.', 'No rows in this view.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {bulk && (
        <Modal
          title={`${bulk.title} — ${t('معاينة قبل/بعد', 'before/after preview')}`}
          onClose={() => setBulk(null)}
          wide
          footer={
            <>
              <button className="btn" onClick={() => setBulk(null)}>
                {t('إلغاء', 'Cancel')}
              </button>
              <button
                className="btn primary"
                onClick={() => {
                  act(() => editRows(db, bulk.preview.map((p) => p.rowId), bulk.edits), t('تم التعديل', 'Updated'));
                  setBulk(null);
                }}
              >
                {t(`تطبيق على ${bulk.preview.length} صف`, `Apply to ${bulk.preview.length} rows`)}
              </button>
            </>
          }
        >
          <div className="table-wrap" style={{ maxHeight: '55vh' }}>
            <table className="t">
              <thead>
                <tr>
                  <th>{t('الصنف', 'Item')}</th>
                  <th>{t('قبل', 'Before')}</th>
                  <th>{t('بعد', 'After')}</th>
                </tr>
              </thead>
              <tbody>
                {bulk.preview.map((p) => (
                  <tr key={p.rowId}>
                    <td>{p.name}</td>
                    <td className="small">{Object.entries(p.before).map(([k, v]) => `${k}: ${fmtVal(v, lang)}`).join(' · ') || '—'}</td>
                    <td className="small">
                      <b>{Object.entries(p.after).map(([k, v]) => `${k}: ${fmtVal(v, lang)}`).join(' · ') || t('بدون تغيير', 'No change')}</b>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Modal>
      )}
      {report && (
        <Modal title={t('نتيجة الاعتماد', 'Approval result')} onClose={() => setReport(null)} footer={<button className="btn primary" onClick={() => setReport(null)}>{t('تم', 'OK')}</button>}>
          <div className="stack">
            <div className="alert ok">
              {t(`تم اعتماد ${report.approved} صف: ${report.createdMaterials} صنف جديد، ${report.updatedMaterials} صنف محدث، ${report.newPrices} سعر جديد، ${report.unchangedPrices} سعر بدون تغيير.`, `${report.approved} rows approved: ${report.createdMaterials} new, ${report.updatedMaterials} updated, ${report.newPrices} new prices, ${report.unchangedPrices} unchanged.`)}
            </div>
            {report.skippedWithIssues.length > 0 && (
              <div className="alert warn">
                {t(`لم يتم اعتماد ${report.skippedWithIssues.length} صف لوجود مشاكل تحتاج قرارك (انظر «يحتاج مراجعة»).`, `${report.skippedWithIssues.length} rows were not approved because they need your decision.`)}
              </div>
            )}
          </div>
        </Modal>
      )}
      {preview && (
        <Modal title={`${t('الصفحة الأصلية', 'Source page')} ${preview.page}`} onClose={() => setPreview(null)} wide>
          {preview.url === null ? <p>{t('جاري العرض…', 'Rendering…')}</p> : preview.url ? <img src={preview.url} alt="" style={{ width: '100%', border: '1px solid var(--border)' }} /> : <p className="muted">{t('المعاينة غير متاحة لهذا الملف.', 'Preview not available.')}</p>}
        </Modal>
      )}
      {confirmDiscard && (
        <Confirm
          danger
          text={t('تجاهل هذا الملف؟ لن يتم حذف أي صنف معتمد.', 'Discard this file? No approved data is deleted.')}
          onNo={() => setConfirmDiscard(false)}
          onYes={() => {
            act(() => discardBatch(db, batchId));
            go({ page: 'import' });
          }}
        />
      )}
    </>
  );
}

function fmtVal(v: unknown, lang: 'ar' | 'en'): string {
  if (v == null) return '—';
  if (typeof v === 'string' && UNIT[v as Unit]) return UNIT[v as Unit][lang];
  if (typeof v === 'string' && STOCK_STATUS[v as keyof typeof STOCK_STATUS]) return STOCK_STATUS[v as keyof typeof STOCK_STATUS][lang];
  return String(v);
}

function ReviewRow({ r, selected, onSel, systems, colorName, onPreview }: { r: ImportRow; selected: boolean; onSel: () => void; systems: { id: string; nameAr: string }[]; colorName: (id: string | null) => string; onPreview: (p: number) => void }) {
  const { db, t, lang, toast } = useApp();
  const batch = db.importBatches.get(r.batchId)!;
  const eff = effectiveRow(db, batch, r);
  const issues = rowIssues(batch, r, eff);
  const c = r.candidate;
  const locked = !!r.resultMaterialId;
  const edit = (e: CandidateEdits) => {
    try {
      editRows(db, [r.id], e);
    } catch (err) {
      toast(errorText(err, lang), 'err');
    }
  };
  return (
    <tr className={`${selected ? 'sel' : ''} ${r.decision === 'REJECT' ? 'dim' : ''}`}>
      <td>
        <input type="checkbox" checked={selected} onChange={onSel} aria-label={c.name} />
      </td>
      <td className="num small">
        {c.page != null ? (
          <button className="btn ghost sm" title={t('عرض الصفحة', 'View page')} onClick={() => onPreview(c.page!)}>
            {c.page}
          </button>
        ) : (
          '—'
        )}
      </td>
      <td className="cell-edit" style={{ minWidth: 110 }}>
        {locked ? <span className="num small">{eff.code ?? '—'}</span> : <TextInput value={eff.code ?? ''} className="ltr" ariaLabel={t('الكود', 'Code')} onCommit={(v) => edit({ code: v || null })} />}
        {c.codeRaw && c.codeRaw !== eff.code && <div className="small muted num">{t('مطبوع', 'printed')}: {c.codeRaw}</div>}
      </td>
      <td className="cell-edit" style={{ minWidth: 220 }}>
        {locked ? eff.name : <TextInput value={eff.name} ariaLabel={t('الاسم', 'Name')} onCommit={(v) => edit({ name: v })} />}
        {c.notes && <div className="small muted">{c.notes}</div>}
      </td>
      <td className="small">{colorName(eff.colorGroup)}</td>
      <td className="cell-edit small" style={{ minWidth: 150 }}>
        <select value={eff.category} disabled={locked} aria-label={t('الفئة', 'Category')} onChange={(e) => edit({ category: e.target.value as never })}>
          {MATERIAL_CATEGORIES.map((k) => (
            <option key={k} value={k}>
              {CATEGORY[k][lang]}
            </option>
          ))}
        </select>
        <select value={eff.role ?? ''} disabled={locked} aria-label={t('الدور', 'Role')} onChange={(e) => edit({ role: e.target.value || null })}>
          <option value="">{t('— بدون دور —', '— no role —')}</option>
          {ROLES.map((x) => (
            <option key={x.key} value={x.key}>
              {lang === 'ar' ? x.ar : x.en}
            </option>
          ))}
        </select>
        {systems.length > 0 && (eff.category === 'profile' || eff.category === 'reinforcement') && (
          <select value={eff.systemId ?? ''} disabled={locked} aria-label={t('النظام', 'System')} onChange={(e) => edit({ systemId: e.target.value || null })}>
            <option value="">{t('— بدون نظام —', '— no system —')}</option>
            {systems.map((s) => (
              <option key={s.id} value={s.id}>
                {s.nameAr}
              </option>
            ))}
          </select>
        )}
      </td>
      <td className="small" style={{ minWidth: 140 }}>
        {c.pricePerBar && (
          <div>
            <Money v={c.pricePerBar} /> <span className="muted">/{t('عود', 'bar')}</span>
          </div>
        )}
        {c.pricePerM && (
          <div className="muted">
            <Money v={c.pricePerM} /> /{t('متر', 'm')}
          </div>
        )}
        {c.priceOther && !c.pricePerBar && !c.pricePerM && <Money v={c.priceOther} />}
        {!locked && (issues.includes('no_price') || issues.includes('ambiguous_number') || r.edits.price !== undefined) && (
          <div className="cell-edit">
            <NumInput value={r.edits.price ?? null} placeholder={t('أدخل السعر', 'Enter price')} min={0} onCommit={(v) => edit({ price: v })} />
          </div>
        )}
        {r.edits.price != null && <Badge tone="warn">{t('سعر معدل يدوياً', 'Manually edited')}</Badge>}
      </td>
      <td className="cell-edit" style={{ width: 100 }}>
        <select value={eff.unit} disabled={locked} aria-label={t('الوحدة', 'Unit')} onChange={(e) => edit({ priceUnit: e.target.value as Unit })}>
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {UNIT[u][lang]}
            </option>
          ))}
        </select>
        {eff.unit === 'pack' && <NumInput value={eff.packSize} integer min={1} unit={t('قطعة', 'pcs')} onCommit={(v) => edit({ packSize: v ? Number(v) : null })} />}
      </td>
      <td className="small" style={{ minWidth: 120 }}>
        {eff.stockLengthMm ? <span className="num">{fmtNum(eff.stockLengthMm / 1000)} {t('م', 'm')}</span> : <span className="muted">—</span>}
        <div>
          <Badge tone={eff.stockLengthStatus === 'confirmed' || eff.stockLengthStatus === 'stated_in_document' ? 'ok' : eff.stockLengthStatus === 'unknown' ? 'neutral' : 'warn'}>{STOCK_STATUS[eff.stockLengthStatus][lang]}</Badge>
        </div>
        {!locked && eff.stockLengthStatus === 'inferred_from_price_ratio' && (
          <button className="btn sm" onClick={() => edit({ stockLengthConfirmed: true })}>
            {t('تأكيد', 'Confirm')}
          </button>
        )}
      </td>
      <td className="small" style={{ minWidth: 200 }}>
        {issues.map((i) => (
          <div key={i}>
            <Badge tone="err">{ISSUE_AR[i]?.[lang] ?? i}</Badge>
          </div>
        ))}
        {c.flags
          .filter((f) => !['stock_length_inferred', 'unit_unconfirmed', 'no_price', 'ambiguous_number'].includes(f) || !issues.length)
          .map((f) => (
            <div key={f} title={flagLabelAr(f)}>
              <Badge tone={f === 'no_discount' ? 'info' : 'warn'}>{flagLabelAr(f).split('—')[0].slice(0, 46)}</Badge>
            </div>
          ))}
        {r.matchMaterialId && <div className="muted">↻ {t('سيحدّث صنفاً موجوداً', 'updates an existing item')}</div>}
      </td>
      <td>
        {locked ? (
          <Badge tone="ok">{t('معتمد', 'Approved')}</Badge>
        ) : (
          <div className="row" style={{ flexWrap: 'nowrap', gap: 2 }}>
            <button className={`btn sm ${r.decision === 'ACCEPT' ? 'primary' : ''}`} aria-pressed={r.decision === 'ACCEPT'} onClick={() => setRowDecision(db, [r.id], r.decision === 'ACCEPT' ? 'PENDING' : 'ACCEPT')}>
              ✔
            </button>
            <button className={`btn sm ${r.decision === 'REJECT' ? 'danger' : ''}`} aria-pressed={r.decision === 'REJECT'} onClick={() => setRowDecision(db, [r.id], r.decision === 'REJECT' ? 'PENDING' : 'REJECT')}>
              ✖
            </button>
          </div>
        )}
      </td>
    </tr>
  );
}


const IMPORT_ERR: Record<string, [string, string]> = {
  ocr_unavailable: ['هذه الصفحات صورة بدون نص، وقراءة الصور (OCR) غير مفعلة في هذه النسخة. استخدم برنامج ويندوز، أو فعّل القراءة من الإعدادات (النسخة التجريبية تحتاج إنترنت لتحميل محرك القراءة مرة واحدة)، أو أدخل الأسعار يدوياً.', 'Image-only pages and OCR is not enabled here. Use the Windows app, enable OCR in Settings (beta needs internet once), or enter prices manually.'],
  unsupported_file_type: ['نوع الملف غير مدعوم. الأنواع المدعومة: PDF وExcel وCSV والصور.', 'Unsupported file type. Use PDF, Excel, CSV or images.'],
  no_rows_found: ['لم يتم العثور على جدول أسعار في الملف.', 'No price table found.'],
};
function importErrorText(e: string, lang: 'ar' | 'en'): string {
  const m = IMPORT_ERR[e] ?? (e.startsWith('page_failed') ? ['تعذرت قراءة صفحة: ' + e, 'Page failed: ' + e] : null);
  return m ? m[lang === 'ar' ? 0 : 1] : e;
}
