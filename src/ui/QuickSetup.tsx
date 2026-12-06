// Owner action that prepares the app for fast sales quoting with approximate, clearly labelled values.
// Everything is previewed before it is applied; nothing the owner entered is overwritten.
import { useMemo, useState } from 'react';
import { useApp, errorText } from './app';
import { Badge, Field, Modal, NumInput, Select, TextInput } from './components';
import { applyQuickSetup, planQuickSetup, type QuickAction, type QuickGlassChoice } from '../services/quickSetup';

export function QuickSetupCard({ compact }: { compact?: boolean }) {
  const { t, settings } = useApp();
  const [open, setOpen] = useState(false);
  const done = settings.quickSetupAppliedAt;
  return (
    <div className="card" style={done ? undefined : { borderColor: 'var(--teal-600)', borderWidth: 2 }}>
      <div className="row">
        <h2 className="grow">⚡ {t('تجهيز سريع للتسعير', 'Quick setup for fast quoting')}</h2>
        {done && <Badge tone="ok">{t('تم التجهيز', 'Applied')} {done.slice(0, 10)}</Badge>}
      </div>
      {!compact && (
        <p className="muted">
          {t(
            'خطوة واحدة لصاحب الشغل: تملأ البيانات الناقصة بقيم تقريبية (سمك المنشار، وزن متر الحديد، طول لفة السلك، قيم قواعد التصنيع) وتختار الأصناف الافتراضية (مسمار، سبلونة، عجلة سلك…). بعدها فريق المبيعات يكتب المساحة ويختار النظام فقط ويطلع حصر خامات وسعر مبدئي. كل قيمة تقريبية تظهر في "الافتراضات" ويمكن تعديلها لاحقاً، ولا تُغيّر أي قيمة أدخلتها أنت.',
            'One owner step: fills missing data with approximate values (saw kerf, steel kg/m, mesh roll length, recipe values) and picks default items (screws, locks, screen wheels…). Sales then only enter the area and system to get a provisional bill of materials and price. Every approximation is listed under "Assumptions", can be edited later, and none of your own values is changed.',
          )}
        </p>
      )}
      <button className="btn primary" onClick={() => setOpen(true)}>
        {done ? t('مراجعة / تطبيق مرة أخرى', 'Review / apply again') : t('ابدأ التجهيز السريع', 'Start quick setup')}
      </button>
      {open && <QuickSetupDialog onClose={() => setOpen(false)} />}
    </div>
  );
}

export function QuickSetupDialog({ onClose }: { onClose: () => void }) {
  const { db, rev, t, lang, toast, settings } = useApp();
  const initial = settings.lineDefaults?.glazing.mode === 'READY_MADE' ? 'double_ready' : 'single';
  const [glassChoice, setGlassChoice] = useState<QuickGlassChoice>(initial);
  const [glassPrice, setGlassPrice] = useState<string | null>(null);
  const [glassName, setGlassName] = useState('');
  const input = { glassChoice, glassPricePerM2: glassPrice, glassNameAr: glassName };
  const plan = useMemo(() => {
    try {
      return planQuickSetup(db, input);
    } catch {
      return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [db, rev, glassChoice, glassPrice, glassName]);

  const groups = useMemo(() => {
    const by = (k: QuickAction['kind']) => (plan?.actions ?? []).filter((a) => a.kind === k);
    return { setting: by('setting'), material: by('material'), link: by('link'), glass: by('glass') };
  }, [plan]);
  const colors = new Map(db.colors.list().map((c) => [c.id, c.nameAr]));
  const missingGlass = plan && !plan.glassExists && !groups.glass.length;

  const apply = () => {
    if (!plan) return;
    try {
      const rep = applyQuickSetup(db, input, plan);
      toast(
        t(
          `تم التجهيز: ${rep.materials} صنف، ${rep.links} ربط، ${rep.projects} مشروع${rep.glassCreated ? '، وصنف زجاج جديد' : ''}.`,
          `Applied: ${rep.materials} items, ${rep.links} links, ${rep.projects} projects${rep.glassCreated ? ', new glass item' : ''}.`,
        ),
      );
      onClose();
    } catch (e) {
      toast(errorText(e, lang), 'err');
    }
  };

  return (
    <Modal
      title={t('تجهيز سريع للتسعير', 'Quick setup for fast quoting')}
      onClose={onClose}
      wide
      footer={
        <>
          <button className="btn" onClick={onClose}>
            {t('إلغاء', 'Cancel')}
          </button>
          <button className="btn primary" onClick={apply} disabled={!plan}>
            {t('تطبيق', 'Apply')}
          </button>
        </>
      }
    >
      <div className="stack">
        <div className="alert warn">
          {t(
            'هذه قيم تقريبية للتسعير المبدئي وليست بيانات المورد أو المصنع. المقايسة تظهر "مبدئي" وكل قيمة تُذكر في الافتراضات. للإنتاج وقوائم القص أدخل قيم مصنعك.',
            'These are approximations for provisional pricing, not supplier or factory data. Estimates show "Provisional" and list each value as an assumption. Enter your factory values for production cut lists.',
          )}
        </div>

        <div className="grid g3">
          <Field label={t('الزجاج الافتراضي للفتحة الجديدة', 'Default glass for a new opening')}>
            <Select
              value={glassChoice}
              onChange={setGlassChoice}
              options={[
                { value: 'single', label: t('سنجل (لوح واحد)', 'Single pane') },
                { value: 'double_ready', label: t('دبل جاهز بسعر المتر', 'Ready-made double, priced per m²') },
              ]}
            />
          </Field>
          {plan && !plan.glassExists && (
            <>
              <Field label={t('سعر متر الزجاج', 'Glass price per m²')} hint={t('سعرك أنت — مطلوب ليكتمل التسعير', 'Your price — needed to complete pricing')}>
                <NumInput value={glassPrice} unit={t('ج.م/م²', 'EGP/m²')} min={0} onCommit={setGlassPrice} />
              </Field>
              <Field label={t('اسم صنف الزجاج', 'Glass item name')}>
                <TextInput value={glassName} placeholder={glassChoice === 'single' ? 'زجاج سادة 6 مم' : 'زجاج دبل جاهز 6+12+6'} onCommit={setGlassName} />
              </Field>
            </>
          )}
          {plan?.glassExists && (
            <div className="muted small" style={{ alignSelf: 'end' }}>
              {t('✓ يوجد صنف زجاج لهذا النوع في الأصناف.', '✓ A glass item of this type exists in the catalog.')}
            </div>
          )}
        </div>
        {missingGlass && <div className="alert err small">{t('بدون سعر الزجاج سيظل بند الزجاج ناقصاً في كل مقايسة. اكتب السعر أعلاه.', 'Without a glass price the glass line stays missing. Enter it above.')}</div>}

        {!plan && <div className="alert err">{t('السعر غير صحيح.', 'Invalid price.')}</div>}
        {plan && (
          <>
            <h3>{t('ما سيتم تطبيقه', 'What will be applied')}</h3>
            <div className="table-wrap" style={{ maxHeight: 360 }}>
            <table className="t">
              <thead>
                <tr>
                  <th>{t('البند', 'Item')}</th>
                  <th>{t('القيمة', 'Value')}</th>
                  <th>{t('ملاحظة', 'Note')}</th>
                </tr>
              </thead>
              <tbody>
                {groups.setting.map((a, i) => a.kind === 'setting' && (
                  <tr key={`s${i}`}>
                    <td>{a.labelAr}</td>
                    <td className="num">{a.value}</td>
                    <td className="small muted">{a.noteAr}</td>
                  </tr>
                ))}
                {groups.glass.map((a, i) => a.kind === 'glass' && (
                  <tr key={`g${i}`}>
                    <td>{t('صنف زجاج جديد', 'New glass item')}: {a.nameAr}</td>
                    <td className="num">{a.price} {t('ج.م/م²', 'EGP/m²')}</td>
                    <td className="small muted">{a.noteAr}</td>
                  </tr>
                ))}
                {groups.material.map((a, i) => a.kind === 'material' && (
                  <tr key={`m${i}`}>
                    <td>
                      {a.itemAr} — {a.labelAr}
                    </td>
                    <td className="num">
                      {a.value} {a.field === 'kgPerM' ? t('كجم/م', 'kg/m') : t('مم', 'mm')}
                    </td>
                    <td className="small muted">
                      {a.assumed ? <Badge tone="warn">{t('تقريبي', 'approx.')}</Badge> : <Badge tone="ok">{t('من القائمة', 'from list')}</Badge>} {a.noteAr}
                    </td>
                  </tr>
                ))}
                {groups.link.map((a, i) => a.kind === 'link' && (
                  <tr key={`l${i}`}>
                    <td>
                      {a.systemAr}: {a.roleAr}
                      {a.colorGroup ? ` (${colors.get(a.colorGroup) ?? a.colorGroup})` : ''}
                    </td>
                    <td>{a.itemAr}</td>
                    <td className="small muted">{a.noteAr}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
            {plan.projectsUpdated > 0 && (
              <div className="muted small">
                {t(`سيتم أيضاً ملء الخانات الفارغة في ${plan.projectsUpdated} مشروع موجود.`, `Empty fields in ${plan.projectsUpdated} existing project(s) will also be filled.`)}
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
