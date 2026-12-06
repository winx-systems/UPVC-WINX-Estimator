// Lets the owner choose which catalog item fills a recipe role for one or more systems.
// The choice is saved as a role mapping (per system, optionally per colour) and is reused by every estimate.
import { useMemo } from 'react';
import { useApp, errorText } from './app';
import { Combo } from './components';
import { roleMappingFor, setRoleMapping } from '../services/catalog';
import { ROLE_MAP } from '../domain/roles';
import { catLabel } from './labels';

export function RoleItemPicker({ systemIds, role, colorGroup, compact }: { systemIds: string[]; role: string; colorGroup: string | null; compact?: boolean }) {
  const { db, rev, t, lang, toast } = useApp();
  const category = ROLE_MAP.get(role)?.category;
  const brands = useMemo(() => new Map(db.brands.list().map((b) => [b.id, b.nameAr])), [db, rev]);
  const options = useMemo(() => {
    const mats = db.materials.list().filter((m) => !m.archived);
    // Items already tagged with this role first, then the same category, then everything else (searchable).
    const rank = (m: (typeof mats)[number]) => (m.role === role ? 0 : category && m.category === category ? 1 : 2);
    return mats
      .sort((a, b) => rank(a) - rank(b) || a.nameAr.localeCompare(b.nameAr, 'ar'))
      .map((m) => ({ value: m.id, label: `${m.code ? m.code + ' — ' : ''}${m.nameAr}`, hint: [m.brandId ? brands.get(m.brandId) : null, catLabel(m.category, lang)].filter(Boolean).join(' · ') }));
  }, [db, rev, role, category, brands, lang]);
  const current = systemIds.length ? roleMappingFor(db, systemIds[0], role, colorGroup)?.materialId ?? null : null;
  if (!systemIds.length) return null;
  return (
    <div style={{ minWidth: compact ? 200 : 260 }}>
      <Combo
        value={current}
        allowEmpty
        emptyLabel={t('— اختر الصنف المستخدم —', '— choose the item used —')}
        options={options}
        ariaLabel={t('اختيار الصنف', 'Choose item')}
        onChange={(v) => {
          try {
            for (const sid of systemIds) setRoleMapping(db, { systemId: sid, role, colorGroup, materialId: v });
            toast(v ? t('تم ربط الصنف — سيُستخدم في كل المقايسات لهذا النظام.', 'Item linked — used by every estimate for this system.') : t('تم إلغاء الربط', 'Link removed'));
          } catch (e) {
            toast(errorText(e, lang), 'err');
          }
        }}
      />
    </div>
  );
}
