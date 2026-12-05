// Application entry: open the local database, seed reference data, mount the UI.
import '@fontsource/cairo/400.css';
import '@fontsource/cairo/600.css';
import '@fontsource/cairo/700.css';
import '@fontsource/cairo/800.css';
import './theme.css';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { WinxDb } from '../data/db';
import { IndexedDbAdapter, defaultAdapter } from '../data/storage';
import { seedDatabase } from '../data/seed';
import { createBackup } from '../data/archive';
import { configureOcr } from '../importer/ocr';
import { AppProvider } from './app';
import { Shell } from './Shell';
import { ocrConfigFor } from './ocrSetup';
import { BRAND } from '../brand';

async function boot(): Promise<WinxDb> {
  const adapter = defaultAdapter();
  const db = await WinxDb.open(adapter, {
    onBeforeMigrate: async (bytes, from) => void (await adapter.backup(bytes, `auto:before-migration-v${from}`)),
  });
  // Back up once whenever the application version changes (desktop updates, new beta file).
  const lastVersion = db.metaGet('appVersion');
  // (The desktop app copies the database file itself before starting a new version.)
  if (__WINX_TARGET__ !== 'desktop' && lastVersion && lastVersion !== __WINX_VERSION__) await createBackup(db, 'auto:before-update', db.appSettings?.autoBackupKeep ?? 20);
  seedDatabase(db);
  if (lastVersion !== __WINX_VERSION__) db.metaSet('appVersion', __WINX_VERSION__);
  await db.flush();
  if (adapter instanceof IndexedDbAdapter) void IndexedDbAdapter.requestPersistence();
  configureOcr(ocrConfigFor(!!db.getSetting<boolean>('ocrOnline')));
  window.addEventListener('beforeunload', () => void db.flush());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && void db.flush());
  return db;
}

function Root() {
  const [state, setState] = useState<{ db: WinxDb } | { error: string } | null>(null);
  useEffect(() => {
    boot().then(
      (db) => setState({ db }),
      (e) => setState({ error: String((e as Error)?.message ?? e) }),
    );
  }, []);
  if (!state)
    return (
      <div className="boot">
        <img src={BRAND.assets.logo256} alt="WINX" />
        <div>جاري التحميل…</div>
      </div>
    );
  if ('error' in state)
    return (
      <div className="boot">
        <img src={BRAND.assets.logo256} alt="WINX" />
        <h2>تعذر فتح قاعدة البيانات</h2>
        <p className="ltr mono small">{state.error}</p>
        <p>
          {state.error.includes('newer')
            ? 'هذه البيانات من إصدار أحدث من البرنامج. ثبّت الإصدار الأحدث.'
            : 'لم يتم تعديل أو مسح أي بيانات. أغلق البرنامج وأعد فتحه، وإن تكررت المشكلة استرجع نسخة احتياطية.'}
        </p>
      </div>
    );
  return (
    <AppProvider initialDb={state.db}>
      <Shell />
    </AppProvider>
  );
}

const icon = document.createElement('link');
icon.rel = 'icon';
icon.href = BRAND.assets.logo256;
document.head.appendChild(icon);

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
