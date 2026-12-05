import { useMemo, useState } from 'react';
import { useApp, errorText } from '../app';
import { TopBar } from '../Shell';
import { Badge, Confirm, FileButton, GateBadge, Money, saveBytes } from '../components';
import { duplicateProject, newLine, newProject, saveProject } from '../../services/estimates';
import { exportProjects, importProjectArchive, PROJECT_EXT } from '../../data/archive';

export function ProjectsPage() {
  const { db, rev, t, go, toast, lang } = useApp();
  const [q, setQ] = useState('');
  const [showArchived, setShowArchived] = useState(false);
  const [del, setDel] = useState<string | null>(null);
  const list = useMemo(() => {
    const est = db.estimates.list();
    const last = new Map<string, (typeof est)[number]>();
    for (const e of est) if (!last.get(e.projectId) || last.get(e.projectId)!.revision < e.revision) last.set(e.projectId, e);
    return db.projects
      .list({}, 'updated_at DESC')
      .filter((p) => (showArchived ? true : p.status !== 'ARCHIVED') && `${p.name} ${p.customerName} ${p.number} ${p.site}`.toLowerCase().includes(q.toLowerCase()))
      .map((p) => ({ p, e: last.get(p.id) ?? null }));
  }, [db, rev, q, showArchived]);
  const create = (mode: 'QUICK_AREA' | 'DETAILED') => {
    const p = newProject(db, { name: t('مقايسة جديدة', 'New estimate'), mode, quick: mode === 'QUICK_AREA' ? { requestedAreaM2: '', averageWidthMm: 1500, averageHeightMm: 2000, rounding: 'CEILING' } : null });
    // Start with one sliding opening on the first brand that has data, so the screen is never empty.
    const sys = db.systems.list().find((x) => x.family === 'sliding' && db.brands.get(x.brandId)?.status === 'ACTIVE') ?? db.systems.list().find((x) => x.family === 'sliding');
    saveProject(db, { ...p, lines: [newLine(p, { systemId: sys?.id ?? null, ...(mode === 'QUICK_AREA' ? { sharePct: '100' } : {}) } as never)] });
    go({ page: 'project', id: p.id });
  };
  const statusLabel: Record<string, string> = { DRAFT: t('مسودة', 'Draft'), QUOTED: t('تم إرسال عرض', 'Quoted'), WON: t('تم التعاقد', 'Won'), LOST: t('لم يتم', 'Lost'), ARCHIVED: t('مؤرشف', 'Archived') };
  return (
    <>
      <TopBar title={t('المقايسات والمشاريع', 'Projects & estimates')}>
        <button className="btn primary" onClick={() => create('QUICK_AREA')}>
          📐 {t('مقايسة سريعة بالمساحة', 'Quick estimate by area')}
        </button>
        <button className="btn" onClick={() => create('DETAILED')}>
          ▦ {t('مقايسة تفصيلية بالفتحات', 'Detailed openings schedule')}
        </button>
      </TopBar>
      <div className="content stack">
        <div className="card row">
          <input className="input" style={{ maxWidth: 360 }} placeholder={t('بحث بالاسم أو العميل أو الرقم', 'Search name, customer, number')} value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="row small">
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> {t('إظهار المؤرشف', 'Show archived')}
          </label>
          <div className="grow" />
          <button className="btn sm" onClick={() => saveBytes(`winx-projects-${new Date().toISOString().slice(0, 10)}${PROJECT_EXT}`, JSON.stringify(exportProjects(db, 'all')), 'application/json')}>
            ⬇ {t('تصدير كل المشاريع', 'Export all projects')}
          </button>
          <FileButton
            className="sm"
            accept={`${PROJECT_EXT},.json`}
            onFile={async (f) => {
              try {
                const rep = importProjectArchive(db, JSON.parse(await f.text()));
                toast(t(`تم استيراد ${rep.projectsAdded} مشروع`, `${rep.projectsAdded} projects imported`));
              } catch (e) {
                toast(errorText(e, lang), 'err');
              }
            }}
          >
            ⬆ {t('استيراد مشاريع', 'Import projects')}
          </FileButton>
        </div>
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>{t('رقم', 'No.')}</th>
                <th>{t('المشروع', 'Project')}</th>
                <th>{t('العميل', 'Customer')}</th>
                <th>{t('النوع', 'Type')}</th>
                <th>{t('آخر تقدير', 'Last estimate')}</th>
                <th>{t('الإجمالي', 'Total')}</th>
                <th>{t('الحالة', 'Status')}</th>
                <th>{t('آخر تعديل', 'Updated')}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {list.map(({ p, e }) => (
                <tr key={p.id}>
                  <td className="num small">{p.number}</td>
                  <td>
                    <a href={`#/project?id=${p.id}`}>{p.name}</a>
                    {p.isTestOnly && <Badge tone="warn">TEST</Badge>}
                  </td>
                  <td className="small">{p.customerName}</td>
                  <td className="small">{p.mode === 'QUICK_AREA' ? t('بالمساحة', 'By area') : t('تفصيلي', 'Detailed')}</td>
                  <td>{e ? <GateBadge gate={e.gate} /> : <span className="muted small">—</span>}</td>
                  <td>{e ? <Money v={e.sellingTotal} /> : '—'}</td>
                  <td className="small">{statusLabel[p.status]}</td>
                  <td className="num small">{p.updatedAt.slice(0, 10)}</td>
                  <td>
                    <div className="row" style={{ flexWrap: 'nowrap', gap: 2 }}>
                      <button className="btn ghost sm" title={t('نسخ', 'Duplicate')} onClick={() => go({ page: 'project', id: duplicateProject(db, p.id).id })}>
                        ⧉
                      </button>
                      <button className="btn ghost sm" title={t('تصدير', 'Export')} onClick={() => saveBytes(`${p.number}-${p.name}${PROJECT_EXT}`, JSON.stringify(exportProjects(db, [p.id])), 'application/json')}>
                        ⬇
                      </button>
                      <button className="btn ghost sm" title={p.status === 'ARCHIVED' ? t('استرجاع', 'Restore') : t('أرشفة', 'Archive')} onClick={() => setDel(p.id)}>
                        🗄
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {list.length === 0 && (
                <tr>
                  <td colSpan={9} className="muted" style={{ textAlign: 'center', padding: 30 }}>
                    {t('لا توجد مشاريع. ابدأ مقايسة جديدة.', 'No projects. Start a new estimate.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      {del && (
        <Confirm
          text={db.projects.get(del)?.status === 'ARCHIVED' ? t('استرجاع المشروع؟', 'Restore project?') : t('أرشفة المشروع؟ يمكن استرجاعه لاحقاً.', 'Archive project? It can be restored.')}
          onNo={() => setDel(null)}
          onYes={() => {
            const p = db.projects.get(del)!;
            db.projects.put({ ...p, status: p.status === 'ARCHIVED' ? 'DRAFT' : 'ARCHIVED', updatedAt: new Date().toISOString() });
            setDel(null);
          }}
        />
      )}
    </>
  );
}
