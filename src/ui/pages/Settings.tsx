import { useEffect, useState } from 'react';
import { useApp, errorText } from '../app';
import { TopBar } from '../Shell';
import { Confirm, Field, FileButton, NumInput, Select, Tabs, TextInput, saveBytes } from '../components';
import { BACKUP_EXT, createBackup, inspectDatabaseBytes, restoreDatabase } from '../../data/archive';
import { desktopBridge, type BackupInfo } from '../../data/storage';
import type { CompanyProfile } from '../../data/records';
import { configureOcr } from '../../importer/ocr';
import { ocrConfigFor } from '../ocrSetup';
import { QuickSetupCard } from '../QuickSetup';

type Tab = 'quick' | 'company' | 'backup' | 'general';

export function SettingsPage({ tab }: { tab?: string }) {
  const { t } = useApp();
  const [cur, setCur] = useState<Tab>((tab as Tab) || 'quick');
  return (
    <>
      <TopBar title={t('الإعدادات والنسخ الاحتياطي', 'Settings & backup')} />
      <div className="content stack">
        <Tabs
          value={cur}
          onChange={setCur}
          tabs={[
            { id: 'quick', label: t('تجهيز سريع', 'Quick setup') },
            { id: 'company', label: t('بيانات الشركة وعرض السعر', 'Company & quote') },
            { id: 'backup', label: t('النسخ الاحتياطي والاسترجاع', 'Backup & restore') },
            { id: 'general', label: t('عام', 'General') },
          ]}
        />
        {cur === 'quick' && <QuickSetupCard />}
        {cur === 'company' && <CompanyTab />}
        {cur === 'backup' && <BackupTab />}
        {cur === 'general' && <GeneralTab />}
      </div>
    </>
  );
}

function CompanyTab() {
  const { t, settings, saveSettings } = useApp();
  const c = settings.company;
  const set = (patch: Partial<CompanyProfile>) => saveSettings({ ...settings, company: { ...c, ...patch } });
  return (
    <div className="card">
      <div className="grid g3">
        <Field label={t('اسم الشركة بالعربي', 'Company name (Arabic)')}>
          <TextInput value={c.nameAr} onCommit={(v) => set({ nameAr: v })} />
        </Field>
        <Field label={t('اسم الشركة بالإنجليزي', 'Company name (English)')}>
          <TextInput value={c.nameEn} className="ltr" onCommit={(v) => set({ nameEn: v })} />
        </Field>
        <Field label={t('التليفون', 'Phone')}>
          <TextInput value={c.phone} className="ltr" onCommit={(v) => set({ phone: v })} />
        </Field>
        <Field label={t('العنوان', 'Address')}>
          <TextInput value={c.address} onCommit={(v) => set({ address: v })} />
        </Field>
        <Field label={t('البريد الإلكتروني', 'Email')}>
          <TextInput value={c.email} className="ltr" onCommit={(v) => set({ email: v })} />
        </Field>
        <Field label={t('الرقم الضريبي', 'Tax number')}>
          <TextInput value={c.taxNumber} className="ltr" onCommit={(v) => set({ taxNumber: v })} />
        </Field>
        <Field label={t('صلاحية عرض السعر (أيام)', 'Quote validity (days)')}>
          <NumInput value={c.quoteValidityDays} integer min={1} allowEmpty={false} onCommit={(v) => set({ quoteValidityDays: Number(v) })} />
        </Field>
      </div>
      <Field label={t('شروط عرض السعر', 'Quote terms')}>
        <textarea className="input" rows={5} defaultValue={c.quoteTermsAr} onBlur={(e) => e.target.value !== c.quoteTermsAr && set({ quoteTermsAr: e.target.value })} />
      </Field>
    </div>
  );
}

function BackupTab() {
  const { db, setDb, rev, t, lang, toast } = useApp();
  const [list, setList] = useState<BackupInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ bytes: Uint8Array; label: string; counts?: Record<string, number> } | null>(null);
  const desk = desktopBridge();
  useEffect(() => {
    db.storage.listBackups().then(setList, () => setList([]));
  }, [db, rev]);
  const refresh = () => db.storage.listBackups().then(setList);
  const download = async () => {
    await db.flush();
    const ok = await saveBytes(`winx-backup-${new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-')}${BACKUP_EXT}`, db.exportBytes(), 'application/octet-stream');
    if (ok) {
      db.setSetting('lastExportAt', new Date().toISOString());
      toast(t('تم حفظ ملف النسخة الاحتياطية', 'Backup file saved'));
    }
  };
  const ask = async (bytes: Uint8Array, label: string) => {
    const chk = await inspectDatabaseBytes(bytes);
    if (!chk.ok) {
      toast(t('الملف ليس قاعدة بيانات WINX صالحة.', 'Not a valid WINX database file.') + ` (${chk.error})`, 'err');
      return;
    }
    setPending({ bytes, label, counts: chk.counts });
  };
  const doRestore = async () => {
    if (!pending) return;
    setBusy(true);
    try {
      const ndb = await restoreDatabase(db, pending.bytes);
      setDb(ndb);
      toast(t('تم الاسترجاع. تم حفظ نسخة من البيانات السابقة تلقائياً.', 'Restored. The previous data was backed up automatically.'));
    } catch (e) {
      toast(errorText(e, lang), 'err');
    } finally {
      setBusy(false);
      setPending(null);
    }
  };
  const lastExport = db.getSetting<string>('lastExportAt');
  return (
    <div className="stack">
      <div className="card stack">
        <h2>{t('ملف نسخة احتياطية', 'Backup file')}</h2>
        <p className="small muted">{t('ملف النسخة الاحتياطية يحتوي كل البيانات: العلامات والأصناف والأسعار وتاريخها والمشاريع وعروض الأسعار والملفات المرفوعة. احفظه على فلاشة أو في مكان آمن. يمكن نقله بين النسخة التجريبية في المتصفح وبرنامج ويندوز.', 'The backup file contains everything. Keep it somewhere safe. It moves data between the browser beta and the Windows app.')}</p>
        {lastExport && (
          <p className="small">
            {t('آخر تصدير:', 'Last export:')} <span className="num">{lastExport.slice(0, 16).replace('T', ' ')}</span>
          </p>
        )}
        <div className="row">
          <button className="btn primary" onClick={download}>
            ⬇ {t('تنزيل نسخة احتياطية كاملة', 'Download full backup')}
          </button>
          <FileButton accept={`${BACKUP_EXT},.sqlite,.db`} onFile={async (f) => ask(new Uint8Array(await f.arrayBuffer()), f.name)}>
            ⬆ {t('استرجاع من ملف', 'Restore from file')}
          </FileButton>
          {desk && (
            <button className="btn" onClick={() => desk.openDataDir()}>
              📁 {t('فتح مجلد البيانات', 'Open data folder')}
            </button>
          )}
        </div>
      </div>
      <div className="card">
        <div className="row">
          <h2 className="grow">{t('النسخ المحفوظة داخل البرنامج', 'Stored backups')}</h2>
          <button
            className="btn sm"
            disabled={busy}
            onClick={async () => {
              await createBackup(db, `manual:${new Date().toISOString()}`);
              refresh();
              toast(t('تم إنشاء نسخة احتياطية', 'Backup created'));
            }}
          >
            ＋ {t('نسخة الآن', 'Back up now')}
          </button>
        </div>
        <p className="small muted">{t('يتم إنشاء نسخة تلقائياً قبل كل تحديث للبرنامج، وقبل الاسترجاع، وقبل تعديل الأسعار بالجملة.', 'Automatic backups are made before updates, restores and bulk price changes.')}</p>
        <table className="t">
          <thead>
            <tr>
              <th>{t('التاريخ', 'Date')}</th>
              <th>{t('النوع', 'Kind')}</th>
              <th>{t('الحجم', 'Size')}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {list.map((b) => (
              <tr key={b.id}>
                <td className="num small">{b.createdAt.slice(0, 16).replace('T', ' ')}</td>
                <td className="small">{backupLabel(b.label, lang)}</td>
                <td className="num small">{(b.sizeBytes / 1024).toFixed(0)} KB</td>
                <td>
                  <div className="row" style={{ gap: 2, flexWrap: 'nowrap' }}>
                    <button
                      className="btn ghost sm"
                      onClick={async () => {
                        const bytes = await db.storage.readBackup(b.id);
                        if (bytes) saveBytes(`winx-${b.createdAt.slice(0, 10)}${BACKUP_EXT}`, bytes);
                      }}
                    >
                      ⬇
                    </button>
                    <button
                      className="btn ghost sm"
                      onClick={async () => {
                        const bytes = await db.storage.readBackup(b.id);
                        if (bytes) ask(bytes, b.createdAt);
                      }}
                    >
                      ↺ {t('استرجاع', 'Restore')}
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {!list.length && (
              <tr>
                <td colSpan={4} className="muted">
                  {t('لا توجد نسخ بعد.', 'No backups yet.')}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {pending && (
        <Confirm
          danger
          yes={t('استرجاع', 'Restore')}
          text={
            t('سيتم استبدال كل البيانات الحالية بمحتوى النسخة', 'All current data will be replaced by the backup') +
            ` (${pending.label}). ` +
            (pending.counts ? `${t('أصناف', 'items')}: ${pending.counts.materials ?? 0}، ${t('مشاريع', 'projects')}: ${pending.counts.projects ?? 0}. ` : '') +
            t('سيتم حفظ نسخة من البيانات الحالية أولاً.', 'The current data is backed up first.')
          }
          onNo={() => setPending(null)}
          onYes={doRestore}
        />
      )}
    </div>
  );
}

function backupLabel(l: string, lang: 'ar' | 'en'): string {
  const m: Record<string, [string, string]> = {
    'auto:before-restore': ['تلقائية قبل الاسترجاع', 'Auto, before restore'],
    'auto:before-bulk-price': ['تلقائية قبل تعديل الأسعار', 'Auto, before bulk price'],
    'auto:before-update': ['تلقائية قبل تحديث البرنامج', 'Auto, before update'],
  };
  if (m[l]) return m[l][lang === 'ar' ? 0 : 1];
  if (l.startsWith('auto:before-migration')) return lang === 'ar' ? 'تلقائية قبل ترقية قاعدة البيانات' : 'Auto, before migration';
  if (l.startsWith('manual:')) return lang === 'ar' ? 'يدوية' : 'Manual';
  return l;
}

function GeneralTab() {
  const { t, settings, saveSettings, lang, setLang, db } = useApp();
  return (
    <div className="card">
      <div className="grid g3">
        <Field label={t('لغة الواجهة', 'Language')}>
          <Select value={lang} onChange={setLang} options={[{ value: 'ar', label: 'العربية' }, { value: 'en', label: 'English' }]} />
        </Field>
        <Field label={t('وضع الاستخدام', 'Mode')} hint={settings.uiMode === 'simple' ? t('يخفي قواعد التصنيع والمقارنات المتقدمة', 'Hides manufacturing rules and advanced comparison') : t('كل الأدوات ظاهرة', 'All tools visible')}>
          <Select value={settings.uiMode} onChange={(v) => saveSettings({ ...settings, uiMode: v })} options={[{ value: 'simple', label: t('مبسط', 'Simple') }, { value: 'advanced', label: t('متقدم', 'Advanced') }]} />
        </Field>
        <Field label={t('عدد النسخ التلقائية المحفوظة', 'Automatic backups kept')}>
          <NumInput value={settings.autoBackupKeep} integer min={3} allowEmpty={false} onCommit={(v) => saveSettings({ ...settings, autoBackupKeep: Number(v) })} />
        </Field>
      </div>
      {__WINX_TARGET__ !== 'desktop' && (
        <label className="row small" style={{ marginTop: 12 }}>
          <input
            type="checkbox"
            checked={!!db.getSetting<boolean>('ocrOnline')}
            onChange={(e) => {
              db.setSetting('ocrOnline', e.target.checked);
              configureOcr(ocrConfigFor(e.target.checked));
            }}
          />
          {t('تفعيل قراءة صور قوائم الأسعار (OCR): يحمّل محرك القراءة من الإنترنت مرة واحدة. الصور نفسها لا تُرسل لأي مكان وتُقرأ على جهازك.', 'Enable OCR for image price lists: downloads the OCR engine from the internet once. Images never leave your device.')}
        </label>
      )}
      <p className="small muted" style={{ marginTop: 12 }}>
        {t('إصدار قاعدة البيانات', 'Database schema')}: <span className="num">{db.schemaVersion}</span> — {t('البيانات محفوظة على هذا الجهاز فقط ولا تُرسل لأي خادم.', 'Data stays on this device; nothing is sent to any server.')}
      </p>
    </div>
  );
}
