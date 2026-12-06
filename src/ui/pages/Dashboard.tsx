import { useMemo } from 'react';
import { useApp } from '../app';
import { TopBar } from '../Shell';
import { GateBadge, Badge } from '../components';
import { brandReadiness } from '../../services/catalog';
import { batchSummary } from '../../services/imports';
import { lineDefaultsFor, newLine, newProject, saveProject } from '../../services/estimates';
import { QuickSetupCard } from '../QuickSetup';
import { BRAND } from '../../brand';

export function Dashboard() {
  const { db, rev, t, go, lang, settings } = useApp();
  const data = useMemo(() => {
    const projects = db.projects.list({}, 'updated_at DESC').filter((p) => !p.isTestOnly).slice(0, 6);
    const lastEst = new Map(db.estimates.list().map((e) => [e.projectId, e]));
    const batches = db.importBatches.list().filter((b) => b.status === 'STAGED' || b.status === 'PARTIAL');
    const brands = db.brands.list().filter((b) => b.status !== 'ARCHIVED').map((b) => ({ b, r: brandReadiness(db, b.id) }));
    return { projects, lastEst, batches, brands, materials: db.materials.count({ archived: 0 }), prices: db.prices.count({ status: 'APPROVED' }) };
  }, [db, rev]);

  const startEstimate = () => {
    const p = newProject(db, { name: t('مقايسة جديدة', 'New estimate'), mode: 'QUICK_AREA', quick: { requestedAreaM2: '', averageWidthMm: 1500, averageHeightMm: 2000, rounding: 'CEILING' } as never });
    if (settings.quickSetupAppliedAt) {
      // after the quick setup a new estimate starts with one opening type, so sales only enter the area
      const sys = db.systems.list().find((s) => s.family === 'sliding');
      saveProject(db, { ...p, lines: [newLine(p, { ...lineDefaultsFor(db), systemId: sys?.id ?? null, ...({ sharePct: '100' } as object) })] });
    }
    go({ page: 'project', id: p.id });
  };
  const levelTone = { empty: 'neutral', prices_only: 'warn', estimate_ready: 'teal', verified: 'ok' } as const;
  const levelText = {
    empty: t('بدون بيانات', 'No data'),
    prices_only: t('أسعار فقط', 'Prices only'),
    estimate_ready: t('جاهز للتقدير', 'Estimate ready'),
    verified: t('معتمد', 'Verified'),
  };

  return (
    <>
      <TopBar title={t('الرئيسية', 'Home')} />
      <div className="content stack">
        <div className="row" style={{ gap: 16 }}>
          <img src={BRAND.assets.wordmarkColor} alt="WINX" style={{ height: 40 }} />
          <div className="muted">{t('ابدأ بأحد الإجراءات الثلاثة:', 'Start with one of three actions:')}</div>
        </div>
        <div className="hero">
          <button className="action-card" onClick={startEstimate}>
            <span className="big">📐</span>
            <b>{t('مقايسة جديدة', 'New estimate')}</b>
            <span className="muted small">{t('بالمساحة الإجمالية أو بجدول الفتحات (عرض × ارتفاع × عدد).', 'By total area or by an openings schedule.')}</span>
          </button>
          <button className="action-card" onClick={() => go({ page: 'import' })}>
            <span className="big">📄</span>
            <b>{t('إضافة قطاع أو رفع ملف', 'Add a product or upload a file')}</b>
            <span className="muted small">{t('ارفع قائمة أسعار PDF أو Excel أو صورة، وراجع الأصناف قبل الاعتماد.', 'Upload a PDF/Excel/image price list and review before approving.')}</span>
          </button>
          <button className="action-card" onClick={() => go({ page: 'catalog' })}>
            <span className="big">💲</span>
            <b>{t('تحديث الأسعار', 'Update prices')}</b>
            <span className="muted small">{t('ابحث عن صنف وعدّل سعره، أو زوّد الأسعار بنسبة لمجموعة أصناف.', 'Edit a price or bulk-update by percentage.')}</span>
          </button>
        </div>

        {!settings.quickSetupAppliedAt && <QuickSetupCard />}

        <div className="grid g4">
          <div className="kpi">
            <div className="v num">{data.materials}</div>
            <div className="l">{t('صنف في الكتالوج', 'catalog items')}</div>
          </div>
          <div className="kpi">
            <div className="v num">{data.prices}</div>
            <div className="l">{t('سعر معتمد (بكل الإصدارات)', 'approved price versions')}</div>
          </div>
          <div className="kpi">
            <div className="v num">{db.projects.count({ is_test: 0 })}</div>
            <div className="l">{t('مشروع', 'projects')}</div>
          </div>
          <div className="kpi">
            <div className="v num">{data.batches.length}</div>
            <div className="l">{t('ملف بانتظار المراجعة', 'files awaiting review')}</div>
          </div>
        </div>

        <div className="grid g2">
          <div className="card">
            <h2>{t('آخر المشاريع', 'Recent projects')}</h2>
            {data.projects.length === 0 && <p className="muted">{t('لا توجد مشاريع بعد.', 'No projects yet.')}</p>}
            <table className="t">
              <tbody>
                {data.projects.map((p) => {
                  const e = data.lastEst.get(p.id);
                  return (
                    <tr key={p.id} style={{ cursor: 'pointer' }} onClick={() => go({ page: 'project', id: p.id })}>
                      <td className="num small muted">{p.number}</td>
                      <td>{p.name}</td>
                      <td className="small muted">{p.customerName}</td>
                      <td>{e ? <GateBadge gate={e.gate} /> : <Badge tone="neutral">{t('لم تُحسب', 'Not run')}</Badge>}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="card">
            <h2>{t('جاهزية العلامات التجارية', 'Brand readiness')}</h2>
            <table className="t">
              <tbody>
                {data.brands.map(({ b, r }) => (
                  <tr key={b.id} style={{ cursor: 'pointer' }} onClick={() => go({ page: 'brands', brandId: b.id })}>
                    <td>
                      <b>{lang === 'ar' ? b.nameAr : b.nameEn || b.nameAr}</b>
                    </td>
                    <td className="small muted">
                      {r.priced}/{r.materials} {t('مسعّر', 'priced')}
                    </td>
                    <td>
                      <Badge tone={levelTone[r.level]}>{levelText[r.level]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {data.batches.length > 0 && (
              <>
                <h3>{t('ملفات بانتظار المراجعة', 'Files awaiting review')}</h3>
                {data.batches.map((b) => {
                  const s = batchSummary(db, b.id);
                  return (
                    <div key={b.id} className="row" style={{ cursor: 'pointer' }} onClick={() => go({ page: 'import', batchId: b.id })}>
                      <span className="grow">📄 {b.filename}</span>
                      <span className="small muted">
                        {s.approved}/{s.total} {t('معتمد', 'approved')}
                      </span>
                    </div>
                  );
                })}
              </>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
