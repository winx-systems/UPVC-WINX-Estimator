import { useMemo, useState } from 'react';
import { useApp } from '../app';
import { TopBar } from '../Shell';
import { Badge, Combo, Field, GateBadge, Money, NumInput, Tabs } from '../components';
import { compareSystems, priceScenario, type ComparisonEntry, type ScenarioItem } from '../../services/estimates';
import { fmtNum } from '../../domain/money';

export function ComparePage() {
  const { t } = useApp();
  const [tab, setTab] = useState<'systems' | 'scenario'>('systems');
  return (
    <>
      <TopBar title={t('مقارنة العلامات والأنظمة', 'Compare brands & systems')} />
      <div className="content stack">
        <Tabs
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'systems', label: t('مقارنة نفس المشروع بأنظمة مختلفة', 'Same project, different systems') },
            { id: 'scenario', label: t('مقارنة أسعار فقط (كميات يدوية)', 'Price-only comparison (manual quantities)') },
          ]}
        />
        {tab === 'systems' ? <SystemsCompare /> : <ScenarioCompare />}
      </div>
    </>
  );
}

function SystemsCompare() {
  const { db, rev, t, go } = useApp();
  const projects = useMemo(() => db.projects.list({}, 'updated_at DESC').filter((p) => p.status !== 'ARCHIVED'), [db, rev]);
  const systems = useMemo(() => db.systems.list(), [db, rev]);
  const brands = useMemo(() => new Map(db.brands.list().map((b) => [b.id, b])), [db, rev]);
  const [pid, setPid] = useState<string | null>(projects[0]?.id ?? null);
  const [sel, setSel] = useState<string[]>([]);
  const [res, setRes] = useState<ComparisonEntry[] | null>(null);
  const p = pid ? db.projects.get(pid) : null;
  const fam = p?.lines[0] ? systems.find((s) => s.id === p.lines[0].systemId)?.family : undefined;
  const candidates = systems.filter((s) => !fam || s.family === fam);
  return (
    <div className="stack">
      <div className="alert info small">{t('نفس الفتحات ونفس المواصفات تُحسب لكل نظام. البديل غير المكتمل لا يظهر كأرخص بديل أبداً.', 'Same openings and specs are estimated for each system. Incomplete alternatives are never ranked cheapest.')}</div>
      <div className="card grid g2">
        <Field label={t('المشروع', 'Project')}>
          <Combo value={pid} options={projects.map((x) => ({ value: x.id, label: x.name, hint: x.number }))} onChange={(v) => (setPid(v), setRes(null))} />
        </Field>
        <Field label={t('الأنظمة المطلوب مقارنتها', 'Systems to compare')}>
          <div className="row" style={{ gap: 6 }}>
            {candidates.map((s) => (
              <label key={s.id} className="chip">
                <input type="checkbox" checked={sel.includes(s.id)} onChange={(e) => setSel(e.target.checked ? [...sel, s.id] : sel.filter((x) => x !== s.id))} /> {brands.get(s.brandId)?.nameAr} — {s.nameAr}
              </label>
            ))}
          </div>
        </Field>
      </div>
      <div className="row">
        <button className="btn primary" disabled={!p || sel.length < 1} onClick={() => p && setRes(compareSystems(db, p, sel))}>
          ⇄ {t('قارن', 'Compare')}
        </button>
        {p && (
          <button className="btn" onClick={() => go({ page: 'project', id: p.id })}>
            {t('فتح المشروع', 'Open project')}
          </button>
        )}
      </div>
      {res && (
        <div className="table-wrap">
          <table className="t">
            <thead>
              <tr>
                <th>#</th>
                <th>{t('العلامة / النظام', 'Brand / system')}</th>
                <th>{t('الحالة', 'Gate')}</th>
                <th>{t('الخامات المعروفة', 'Known materials')}</th>
                <th>{t('سعر البيع', 'Selling')}</th>
                <th>{t('للمتر', 'Per m²')}</th>
                <th>{t('بنود ناقصة', 'Missing lines')}</th>
              </tr>
            </thead>
            <tbody>
              {res.map((e, i) => (
                <tr key={e.systemId}>
                  <td className="num">{e.materialsComplete && e.sellingNet ? i + 1 : '—'}</td>
                  <td>
                    {e.brandName} — {e.systemName}
                  </td>
                  <td>
                    <GateBadge gate={e.gate} />
                  </td>
                  <td>
                    <Money v={e.knownMaterials} /> {!e.materialsComplete && <Badge tone="err">{t('غير مكتمل', 'incomplete')}</Badge>}
                  </td>
                  <td>{e.sellingNet ? <Money v={e.sellingNet} /> : <span className="muted">{t('غير متاح', 'n/a')}</span>}</td>
                  <td>{e.sellPerM2 ? <Money v={e.sellPerM2} /> : '—'}</td>
                  <td className="num">{e.missingLines}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ScenarioCompare() {
  const { db, rev, t } = useApp();
  const mats = useMemo(() => db.materials.list().filter((m) => !m.archived), [db, rev]);
  const brands = useMemo(() => new Map(db.brands.list().map((b) => [b.id, b.nameAr])), [db, rev]);
  const opts = mats.map((m) => ({ value: m.id, label: `${m.code ? m.code + ' — ' : ''}${m.nameAr}`, hint: m.brandId ? brands.get(m.brandId) : undefined }));
  const [alts, setAlts] = useState(2);
  const [items, setItems] = useState<ScenarioItem[]>([{ labelAr: t('بند 1', 'Item 1'), qty: '1', materialIds: [null, null] }]);
  const res = useMemo(() => priceScenario(db, items, alts), [db, rev, items, alts]);
  const setItem = (i: number, patch: Partial<ScenarioItem>) => setItems(items.map((x, j) => (j === i ? { ...x, ...patch } : x)));
  return (
    <div className="stack">
      <div className="alert warn small">{res.noticeAr}</div>
      <div className="row">
        <Field label={t('عدد البدائل', 'Alternatives')}>
          <NumInput value={alts} integer min={2} allowEmpty={false} onCommit={(v) => setAlts(Math.min(6, Math.max(2, Number(v))))} />
        </Field>
      </div>
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>{t('البند', 'Item')}</th>
              <th>{t('الكمية (بوحدة السعر)', 'Qty (price unit)')}</th>
              {Array.from({ length: alts }, (_, a) => (
                <th key={a}>
                  {t('بديل', 'Alt')} {a + 1}
                </th>
              ))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((it, i) => (
              <tr key={i}>
                <td className="cell-edit">
                  <input value={it.labelAr} onChange={(e) => setItem(i, { labelAr: e.target.value })} />
                </td>
                <td className="cell-edit" style={{ width: 110 }}>
                  <NumInput value={it.qty} min={0} allowEmpty={false} onCommit={(v) => setItem(i, { qty: v ?? '0' })} />
                </td>
                {Array.from({ length: alts }, (_, a) => {
                  const cell = res.rows[i]?.cells[a];
                  return (
                    <td key={a} style={{ minWidth: 220 }}>
                      <Combo value={it.materialIds[a] ?? null} allowEmpty options={opts} onChange={(v) => setItem(i, { materialIds: Array.from({ length: alts }, (_, k) => (k === a ? v : it.materialIds[k] ?? null)) })} />
                      {cell ? (
                        <div className="small muted">
                          <Money v={cell.unitPrice} /> × {it.qty} = <Money v={cell.subtotal} />
                        </div>
                      ) : (
                        it.materialIds[a] && <div className="small" style={{ color: 'var(--err)' }}>{t('لا يوجد سعر معتمد', 'No approved price')}</div>
                      )}
                    </td>
                  );
                })}
                <td>
                  <button className="btn ghost sm" onClick={() => setItems(items.filter((_, j) => j !== i))}>
                    🗑
                  </button>
                </td>
              </tr>
            ))}
            <tr>
              <td colSpan={2}>
                <b>{t('الإجمالي', 'Total')}</b>
              </td>
              {res.alternatives.map((a, k) => (
                <td key={k}>
                  <b>
                    <Money v={a.subtotal} />
                  </b>
                  {!a.complete && <Badge tone="err">{t('ناقص', 'incomplete')}</Badge>}
                  {k > 0 && res.differences[k].pctOfFirst && (
                    <div className="small muted">
                      {t('أرخص من البديل 1 بـ', 'Cheaper than alt 1 by')} <Money v={res.differences[k].vsFirst} /> ({fmtNum(res.differences[k].pctOfFirst, 2)}%)
                    </div>
                  )}
                </td>
              ))}
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="row">
        <button className="btn" onClick={() => setItems([...items, { labelAr: `${t('بند', 'Item')} ${items.length + 1}`, qty: '1', materialIds: Array(alts).fill(null) }])}>
          ＋ {t('بند', 'Item')}
        </button>
      </div>
    </div>
  );
}
