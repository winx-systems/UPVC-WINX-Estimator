import { useMemo, useState } from 'react';
import { useApp, errorText } from '../app';
import { TopBar } from '../Shell';
import { Badge, Field, Modal, NumInput, Select, TechBadge, TextInput } from '../components';
import { brandReadiness, createBrand, createSystem, updateBrand, upsertSupplier } from '../../services/catalog';
import { SYSTEM_FAMILY, TECH } from '../labels';
import type { Brand, ProfileSystem, SystemFamily, TechStatus } from '../../domain/types';

const LEVEL: Record<string, { ar: string; en: string; tone: string }> = {
  empty: { ar: 'لا توجد بيانات', en: 'No data', tone: 'neutral' },
  prices_only: { ar: 'أسعار فقط — قواعد التصنيع ناقصة', en: 'Prices only — rules incomplete', tone: 'warn' },
  estimate_ready: { ar: 'جاهزة للتقدير المبدئي', en: 'Ready for provisional estimates', tone: 'info' },
  verified: { ar: 'معتمدة', en: 'Verified', tone: 'ok' },
};

export function BrandsPage({ brandId }: { brandId?: string }) {
  const { db, rev, t, lang, go, toast } = useApp();
  const brands = useMemo(() => db.brands.list(), [db, rev]);
  const suppliers = useMemo(() => db.suppliers.list(), [db, rev]);
  const [adding, setAdding] = useState(false);
  const [addSys, setAddSys] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const sel = brands.find((b) => b.id === brandId) ?? null;
  const visible = brands.filter((b) => showArchived || b.status !== 'ARCHIVED');

  return (
    <>
      <TopBar title={t('العلامات التجارية والأنظمة والموردون', 'Brands, systems & suppliers')}>
        <button className="btn primary" onClick={() => setAdding(true)}>
          ＋ {t('علامة جديدة', 'New brand')}
        </button>
      </TopBar>
      <div className="content stack">
        <div className="alert info small">{t('يمكنك إضافة أي عدد من العلامات بدون أي تعديل في البرنامج. العلامة الجديدة تبدأ فارغة: ارفع قائمة أسعارها ثم أكمل قواعد التصنيع لأنظمتها.', 'Add any number of brands without code changes. A new brand starts empty: import its price list, then complete its systems’ rules.')}</div>
        <label className="row small">
          <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} /> {t('إظهار المؤرشف', 'Show archived')}
        </label>
        <div className="grid g3">
          {visible.map((b) => {
            const r = brandReadiness(db, b.id);
            const lv = LEVEL[r.level];
            return (
              <div key={b.id} className={`card ${sel?.id === b.id ? 'selected' : ''}`} style={{ cursor: 'pointer', outline: sel?.id === b.id ? '2px solid var(--teal-600)' : undefined }} onClick={() => go({ page: 'brands', brandId: b.id })}>
                <div className="row">
                  <h2 className="grow" style={{ margin: 0 }}>
                    {b.nameAr} <span className="muted small ltr">{b.nameEn}</span>
                  </h2>
                  {b.status === 'PLACEHOLDER' && <Badge tone="neutral">{t('بدون بيانات بعد', 'Placeholder')}</Badge>}
                  {b.status === 'ARCHIVED' && <Badge tone="neutral">{t('مؤرشف', 'Archived')}</Badge>}
                </div>
                <div className="small" style={{ marginTop: 8 }}>
                  <Badge tone={lv.tone}>{lang === 'ar' ? lv.ar : lv.en}</Badge>
                </div>
                <div className="small muted" style={{ marginTop: 8 }}>
                  {t('أصناف', 'Items')}: <b className="num">{r.materials}</b> — {t('مسعّرة', 'priced')}: <b className="num">{r.priced}</b> — {t('أنظمة', 'systems')}: <b className="num">{r.systems}</b>
                </div>
              </div>
            );
          })}
        </div>
        {sel && <BrandDetail b={sel} onAddSystem={() => setAddSys(sel.id)} />}
        <SuppliersCard />
      </div>
      {adding && (
        <NewBrandModal
          onClose={() => setAdding(false)}
          onCreate={(nameAr, nameEn) => {
            try {
              const b = createBrand(db, { nameAr, nameEn });
              setAdding(false);
              go({ page: 'brands', brandId: b.id });
              toast(t('تمت إضافة العلامة', 'Brand added'));
            } catch (e) {
              toast(errorText(e, lang), 'err');
            }
          }}
        />
      )}
      {addSys && <NewSystemModal brandId={addSys} onClose={() => setAddSys(null)} />}
      {suppliers.length === 0 && null}
    </>
  );
}

function BrandDetail({ b, onAddSystem }: { b: Brand; onAddSystem: () => void }) {
  const { db, rev, t, lang, go } = useApp();
  const r = useMemo(() => brandReadiness(db, b.id), [db, rev, b.id]);
  const systems = useMemo(() => db.systems.list({ brand_id: b.id }), [db, rev, b.id]);
  const setSys = (s: ProfileSystem, patch: Partial<ProfileSystem>) => db.systems.put({ ...s, ...patch, updatedAt: new Date().toISOString() });
  return (
    <div className="card stack">
      <div className="row">
        <h2 className="grow">{b.nameAr}</h2>
        <button className="btn sm" onClick={() => go({ page: 'catalog', brandId: b.id })}>
          ☰ {t('أصناف وأسعار العلامة', 'Brand catalog')}
        </button>
        <button className="btn sm" onClick={() => go({ page: 'import' })}>
          ⇪ {t('رفع قائمة أسعار', 'Import price list')}
        </button>
        <button className="btn sm" onClick={() => updateBrand(db, b.id, { status: b.status === 'ARCHIVED' ? 'ACTIVE' : 'ARCHIVED' })}>
          🗄 {b.status === 'ARCHIVED' ? t('استرجاع', 'Restore') : t('أرشفة', 'Archive')}
        </button>
      </div>
      <div className="grid g3">
        <Field label={t('الاسم بالعربي', 'Arabic name')}>
          <TextInput value={b.nameAr} onCommit={(v) => v && updateBrand(db, b.id, { nameAr: v })} />
        </Field>
        <Field label={t('الاسم بالإنجليزي', 'English name')}>
          <TextInput value={b.nameEn} className="ltr" onCommit={(v) => updateBrand(db, b.id, { nameEn: v })} />
        </Field>
        <Field label={t('أسماء أخرى (تساعد في التعرف على الملفات)', 'Aliases (help file recognition)')} hint={t('افصل بينها بفاصلة', 'Comma separated')}>
          <TextInput value={b.aliases.join('، ')} onCommit={(v) => updateBrand(db, b.id, { aliases: v.split(/[,،]/).map((x) => x.trim()).filter(Boolean) })} />
        </Field>
      </div>
      {r.messagesAr.length > 0 && (
        <div className="alert warn small">
          <ul style={{ margin: 0, paddingInlineStart: 18 }}>
            {r.messagesAr.map((m, i) => (
              <li key={i}>{m}</li>
            ))}
          </ul>
        </div>
      )}
      <div className="grid g4">
        <div className="kpi">
          <div className="l">{t('أصناف', 'Items')}</div>
          <div className="v num">{r.materials}</div>
        </div>
        <div className="kpi">
          <div className="l">{t('بدون سعر', 'Unpriced')}</div>
          <div className="v num">{r.unpriced}</div>
        </div>
        <div className="kpi">
          <div className="l">{t('وحدة غير محددة', 'Unit unknown')}</div>
          <div className="v num">{r.unitUnknown}</div>
        </div>
        <div className="kpi">
          <div className="l">{t('طول عود غير مؤكد', 'Bar length unconfirmed')}</div>
          <div className="v num">{r.stockLengthUnconfirmed}</div>
        </div>
      </div>
      <div className="row">
        <h3 className="grow">{t('الأنظمة (السيستم)', 'Systems')}</h3>
        <button className="btn sm primary" onClick={onAddSystem}>
          ＋ {t('نظام جديد', 'New system')}
        </button>
      </div>
      <div className="table-wrap">
        <table className="t">
          <thead>
            <tr>
              <th>{t('النظام', 'System')}</th>
              <th>{t('النوع', 'Family')}</th>
              <th>{t('السلسلة', 'Series')}</th>
              <th>{t('عمق الحلق مم', 'Frame depth mm')}</th>
              <th>{t('عدد الغرف', 'Chambers')}</th>
              <th>{t('الحالة الفنية', 'Technical status')}</th>
              <th>{t('وصفة التصنيع', 'Recipe')}</th>
            </tr>
          </thead>
          <tbody>
            {systems.map((s) => {
              const rec = r.recipes.filter((x) => db.recipes.get(x.id)?.systemId === s.id);
              return (
                <tr key={s.id}>
                  <td className="cell-edit">
                    <TextInput value={s.nameAr} onCommit={(v) => v && setSys(s, { nameAr: v })} />
                  </td>
                  <td className="small">{SYSTEM_FAMILY[s.family]?.[lang] ?? s.family}</td>
                  <td className="cell-edit" style={{ width: 110 }}>
                    <TextInput value={s.series} onCommit={(v) => setSys(s, { series: v })} />
                  </td>
                  <td className="cell-edit" style={{ width: 100 }}>
                    <NumInput value={s.frameDepthMm} integer min={1} onCommit={(v) => setSys(s, { frameDepthMm: v ? Number(v) : null })} />
                  </td>
                  <td className="cell-edit" style={{ width: 90 }}>
                    <NumInput value={s.chambers} integer min={1} onCommit={(v) => setSys(s, { chambers: v ? Number(v) : null })} />
                  </td>
                  <td className="cell-edit">
                    <select value={s.status} onChange={(e) => setSys(s, { status: e.target.value as TechStatus })}>
                      {(Object.keys(TECH) as TechStatus[]).map((k) => (
                        <option key={k} value={k}>
                          {TECH[k][lang]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td>
                    {rec.length === 0 && <span className="muted small">—</span>}
                    {rec.map((x) => (
                      <button key={x.id} className="btn ghost sm" onClick={() => go({ page: 'recipes', recipeId: x.id })}>
                        <TechBadge status={x.status} /> {x.missingParams > 0 && <Badge tone="err">{t(`${x.missingParams} قيمة ناقصة`, `${x.missingParams} missing`)}</Badge>}
                      </button>
                    ))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function NewBrandModal({ onClose, onCreate }: { onClose: () => void; onCreate: (ar: string, en: string) => void }) {
  const { t } = useApp();
  const [ar, setAr] = useState('');
  const [en, setEn] = useState('');
  return (
    <Modal
      title={t('علامة تجارية جديدة', 'New brand')}
      onClose={onClose}
      footer={
        <>
          <button className="btn primary" disabled={!ar.trim()} onClick={() => onCreate(ar.trim(), en.trim())}>
            {t('إضافة', 'Add')}
          </button>
          <button className="btn" onClick={onClose}>
            {t('إلغاء', 'Cancel')}
          </button>
        </>
      }
    >
      <div className="grid g2">
        <Field label={t('الاسم بالعربي', 'Arabic name')}>
          <input className="input" autoFocus value={ar} onChange={(e) => setAr(e.target.value)} />
        </Field>
        <Field label={t('الاسم بالإنجليزي', 'English name')}>
          <input className="input ltr" value={en} onChange={(e) => setEn(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function NewSystemModal({ brandId, onClose }: { brandId: string; onClose: () => void }) {
  const { db, t, lang, toast, go } = useApp();
  const [name, setName] = useState('');
  const [family, setFamily] = useState<SystemFamily>('sliding');
  const [series, setSeries] = useState('');
  return (
    <Modal
      title={t('نظام جديد', 'New system')}
      onClose={onClose}
      footer={
        <>
          <button
            className="btn primary"
            disabled={!name.trim()}
            onClick={() => {
              try {
                const { recipe } = createSystem(db, { brandId, nameAr: name.trim(), family, series });
                onClose();
                toast(recipe ? t('تم إنشاء النظام ووصفة تصنيع مسودة (كل القيم فارغة حتى تدخلها).', 'System and draft recipe created (all values empty).') : t('تم إنشاء النظام', 'System created'));
                if (recipe) go({ page: 'recipes', recipeId: recipe.id });
              } catch (e) {
                toast(errorText(e, lang), 'err');
              }
            }}
          >
            {t('إنشاء', 'Create')}
          </button>
          <button className="btn" onClick={onClose}>
            {t('إلغاء', 'Cancel')}
          </button>
        </>
      }
    >
      <div className="grid g3">
        <Field label={t('اسم النظام', 'System name')}>
          <input className="input" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('مثال: جرار 2 مجرى', 'e.g. 2-track sliding')} />
        </Field>
        <Field label={t('النوع', 'Family')}>
          <Select value={family} onChange={setFamily} options={Object.entries(SYSTEM_FAMILY).map(([k, v]) => ({ value: k as SystemFamily, label: v[lang] }))} />
        </Field>
        <Field label={t('السلسلة (اختياري)', 'Series (optional)')}>
          <input className="input" value={series} onChange={(e) => setSeries(e.target.value)} />
        </Field>
      </div>
    </Modal>
  );
}

function SuppliersCard() {
  const { db, rev, t, toast, lang } = useApp();
  const list = useMemo(() => db.suppliers.list(), [db, rev]);
  const [name, setName] = useState('');
  return (
    <div className="card">
      <h2>{t('الموردون', 'Suppliers')}</h2>
      <div className="table-wrap" style={{ maxHeight: 'none' }}>
        <table className="t">
          <thead>
            <tr>
              <th>{t('الاسم', 'Name')}</th>
              <th>{t('أسماء أخرى', 'Aliases')}</th>
              <th>{t('التواصل', 'Contact')}</th>
              <th>{t('خصم افتراضي %', 'Default discount %')}</th>
              <th>{t('نشط', 'Active')}</th>
            </tr>
          </thead>
          <tbody>
            {list.map((s) => (
              <tr key={s.id}>
                <td className="cell-edit">
                  <TextInput value={s.nameAr} onCommit={(v) => v && upsertSupplier(db, { ...s, nameAr: v })} />
                </td>
                <td className="cell-edit">
                  <TextInput value={s.aliases.join('، ')} onCommit={(v) => upsertSupplier(db, { ...s, aliases: v.split(/[,،]/).map((x) => x.trim()).filter(Boolean) })} />
                </td>
                <td className="cell-edit">
                  <TextInput value={s.contact} onCommit={(v) => upsertSupplier(db, { ...s, contact: v })} />
                </td>
                <td className="cell-edit" style={{ width: 120 }}>
                  <NumInput value={s.defaultDiscountPct} min={0} onCommit={(v) => upsertSupplier(db, { ...s, defaultDiscountPct: v })} />
                </td>
                <td>
                  <input type="checkbox" checked={s.active} onChange={(e) => upsertSupplier(db, { ...s, active: e.target.checked })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <input className="input" style={{ maxWidth: 280 }} placeholder={t('اسم مورد جديد', 'New supplier name')} value={name} onChange={(e) => setName(e.target.value)} />
        <button
          className="btn sm"
          disabled={!name.trim()}
          onClick={() => {
            try {
              upsertSupplier(db, { nameAr: name.trim() });
              setName('');
            } catch (e) {
              toast(errorText(e, lang), 'err');
            }
          }}
        >
          ＋ {t('إضافة مورد', 'Add supplier')}
        </button>
      </div>
    </div>
  );
}
