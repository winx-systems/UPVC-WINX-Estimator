// Customer quote. Shows only what the customer should see (openings, areas, price) —
// never internal costs, supplier prices, discounts or margins.
import { useMemo } from 'react';
import { useApp } from '../app';
import { TopBar } from '../Shell';
import { BRAND } from '../../brand';
import { Money, TextInput } from '../components';
import { FAMILY } from '../labels';
import { fmtNum } from '../../domain/money';
import type { CompanyProfile, QuoteRecord } from '../../data/records';
import type { EstimateTotals, EstimateResult, OpeningLine } from '../../domain/types';

interface Snap {
  company: CompanyProfile | null;
  gate: string;
  provisional: boolean;
  totals: EstimateTotals;
  openings: EstimateResult['openings'];
  projectName: string;
  customerName: string;
  site: string;
  lines: OpeningLine[];
}

export function QuotePage({ id }: { id: string }) {
  const { db, rev, t, lang, go } = useApp();
  const q = useMemo(() => db.quotes.get(id), [db, rev, id]);
  if (!q) return <div className="content">{t('عرض السعر غير موجود', 'Quote not found')}</div>;
  const s = q.snapshot as unknown as Snap;
  const c = s.company;
  const lineById = new Map(s.lines.map((l) => [l.id, l]));
  const total = s.totals.sellingTotal ?? s.totals.sellingNet;
  const setQ = (patch: Partial<QuoteRecord>) => db.quotes.put({ ...q, ...patch });
  const statusOpts: [QuoteRecord['status'], string, string][] = [
    ['DRAFT', 'مسودة', 'Draft'],
    ['ISSUED', 'تم الإرسال', 'Issued'],
    ['ACCEPTED', 'مقبول', 'Accepted'],
    ['REJECTED', 'مرفوض', 'Rejected'],
  ];
  return (
    <>
      <TopBar title={`${t('عرض سعر', 'Quote')} ${q.number}`}>
        <select className="input" style={{ width: 140 }} value={q.status} onChange={(e) => setQ({ status: e.target.value as QuoteRecord['status'] })}>
          {statusOpts.map(([v, ar, en]) => (
            <option key={v} value={v}>
              {lang === 'ar' ? ar : en}
            </option>
          ))}
        </select>
        <button className="btn" onClick={() => go({ page: 'project', id: q.projectId, tab: 'history' })}>
          {t('المشروع', 'Project')}
        </button>
        <button className="btn primary" onClick={() => window.print()}>
          🖨 {t('طباعة / حفظ PDF', 'Print / save PDF')}
        </button>
      </TopBar>
      <div className="content">
        <div className="no-print alert info small" style={{ marginBottom: 12 }}>
          {t('العرض محفوظ كنسخة ثابتة: لن يتغير إذا تغيرت الأسعار لاحقاً. لا يظهر للعميل أي سعر مورد أو تكلفة داخلية أو نسبة ربح.', 'The quote is frozen and never shows supplier prices, internal costs or margins.')}
        </div>
        <div className="quote" dir="rtl" lang="ar">
          <div className="quote-head">
            <div>
              <h1 style={{ margin: 0, color: 'var(--teal-700)' }}>{c?.nameAr || BRAND.company}</h1>
              {c?.nameEn && <div className="ltr small">{c.nameEn}</div>}
              <div className="small">{[c?.phone, c?.address, c?.email].filter(Boolean).join(' — ')}</div>
              {c?.taxNumber && <div className="small">الرقم الضريبي: {c.taxNumber}</div>}
            </div>
            <img src={BRAND.assets.logo256} alt="WINX" />
          </div>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h2 style={{ margin: '0 0 6px' }}>عرض سعر</h2>
              <div>
                رقم العرض: <b className="num">{q.number}</b>
              </div>
              <div>
                التاريخ: <span className="num">{q.createdAt.slice(0, 10)}</span>
              </div>
              {q.validUntil && (
                <div>
                  صالح حتى: <span className="num">{q.validUntil}</span>
                </div>
              )}
            </div>
            <div>
              <div>
                السادة: <b>{s.customerName || '—'}</b>
              </div>
              <div>المشروع: {s.projectName}</div>
              {s.site && <div>الموقع: {s.site}</div>}
            </div>
            {s.provisional && <div className="stamp-prov">سعر مبدئي — قابل للتعديل بعد المعاينة والقياس النهائي</div>}
          </div>
          <table className="t" style={{ marginTop: 16 }}>
            <thead>
              <tr>
                <th>م</th>
                <th>الكود</th>
                <th>البيان</th>
                <th>المقاس (عرض × ارتفاع) مم</th>
                <th>العدد</th>
                <th>المساحة م²</th>
              </tr>
            </thead>
            <tbody>
              {s.openings.map((o, i) => {
                const l = lineById.get(o.lineId);
                const desc = l ? [FAMILY[l.family]?.ar, l.glassLeaves ? `${l.glassLeaves} ضلفة زجاج` : '', l.screenLeaves ? `${l.screenLeaves} ضلفة سلك` : '', l.glazing.type === 'double' ? 'زجاج دبل' : l.glazing.type === 'triple' ? 'زجاج تريبل' : 'زجاج سنجل', l.location].filter(Boolean).join(' — ') : '';
                return (
                  <tr key={o.lineId + i}>
                    <td className="num">{i + 1}</td>
                    <td>{o.code}</td>
                    <td>{desc}</td>
                    <td className="num ltr">{l ? `${l.widthMm} × ${l.heightMm}` : '—'}</td>
                    <td className="num">{o.qty}</td>
                    <td className="num">{fmtNum(o.areaM2, 2)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <table className="t" style={{ marginTop: 12, maxWidth: 420, marginInlineStart: 'auto' }}>
            <tbody>
              <tr>
                <td>إجمالي المساحة</td>
                <td className="num">{fmtNum(s.totals.areaDenominatorM2, 2)} م²</td>
              </tr>
              {s.totals.sellPerM2 && (
                <tr>
                  <td>سعر المتر المربع</td>
                  <td>
                    <Money v={s.totals.sellPerM2} />
                  </td>
                </tr>
              )}
              {s.totals.tax && s.totals.sellingNet && (
                <>
                  <tr>
                    <td>الإجمالي قبل الضريبة</td>
                    <td>
                      <Money v={s.totals.sellingNet} />
                    </td>
                  </tr>
                  <tr>
                    <td>الضريبة</td>
                    <td>
                      <Money v={s.totals.tax} />
                    </td>
                  </tr>
                </>
              )}
              <tr style={{ fontSize: 16 }}>
                <td>
                  <b>الإجمالي</b>
                </td>
                <td>{total ? <b><Money v={total} /></b> : <span style={{ color: 'var(--err)' }}>غير مكتمل — لا يصلح للإرسال</span>}</td>
              </tr>
            </tbody>
          </table>
          {q.terms && (
            <div style={{ marginTop: 16, whiteSpace: 'pre-wrap' }}>
              <b>الشروط:</b>
              <div className="small">{q.terms}</div>
            </div>
          )}
          <div className="no-print" style={{ marginTop: 12 }}>
            <label className="small muted">{t('تعديل الشروط لهذا العرض', 'Edit terms for this quote')}</label>
            <TextInput value={q.terms} onCommit={(v) => setQ({ terms: v })} />
          </div>
          <div className="small muted" style={{ marginTop: 24, borderTop: '1px solid var(--border)', paddingTop: 8, display: 'flex', justifyContent: 'space-between' }}>
            <span>{BRAND.taglineEn}</span>
            <span className="ltr">{BRAND.productNameEn}</span>
          </div>
        </div>
      </div>
    </>
  );
}
