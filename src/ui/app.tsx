// Application context: database handle, language, navigation, notifications.
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { WinxDb } from '../data/db';
import type { AppSettings } from '../data/records';
import { defaultAppSettings } from '../data/seed';
import type { Lang } from './labels';

export type Route =
  | { page: 'home' }
  | { page: 'catalog'; brandId?: string | null; materialId?: string }
  | { page: 'import'; batchId?: string }
  | { page: 'projects' }
  | { page: 'project'; id: string; tab?: string }
  | { page: 'brands'; brandId?: string }
  | { page: 'recipes'; recipeId?: string }
  | { page: 'compare' }
  | { page: 'settings'; tab?: string }
  | { page: 'quote'; id: string }
  | { page: 'help' };

interface Toast {
  id: number;
  text: string;
  tone: 'ok' | 'err';
}

interface Ctx {
  db: WinxDb;
  setDb: (db: WinxDb) => void;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (ar: string, en: string) => string;
  route: Route;
  go: (r: Route) => void;
  toast: (text: string, tone?: 'ok' | 'err') => void;
  settings: AppSettings;
  saveSettings: (s: AppSettings) => void;
  /** Increments on every database change: include in hook deps to re-read data. */
  rev: number;
}

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const c = useContext(AppCtx);
  if (!c) throw new Error('no_app_context');
  return c;
}

function routeFromHash(): Route {
  try {
    const h = decodeURIComponent(location.hash.replace(/^#\/?/, ''));
    if (!h) return { page: 'home' };
    const [page, q] = h.split('?');
    const params = Object.fromEntries(new URLSearchParams(q ?? ''));
    return { page, ...params } as Route;
  } catch {
    return { page: 'home' };
  }
}
function hashFromRoute(r: Route): string {
  const { page, ...rest } = r as Record<string, string>;
  const q = new URLSearchParams(Object.entries(rest).filter(([, v]) => v != null && v !== '') as [string, string][]).toString();
  return `#/${page}${q ? `?${q}` : ''}`;
}

export function AppProvider({ initialDb, children }: { initialDb: WinxDb; children: ReactNode }) {
  const [db, setDb] = useState(initialDb);
  const [rev, setRev] = useState(0);
  useEffect(() => {
    let pending = false;
    const off = db.onChange(() => {
      if (pending) return;
      pending = true;
      queueMicrotask(() => {
        pending = false;
        setRev((c) => c + 1);
      });
    });
    return () => void off();
  }, [db]);
  const [route, setRoute] = useState<Route>(routeFromHash);
  useEffect(() => {
    const on = () => setRoute(routeFromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = useCallback((r: Route) => {
    const h = hashFromRoute(r);
    if (location.hash !== h) location.hash = h;
    else setRoute(r);
    document.querySelector('.main')?.scrollTo(0, 0);
  }, []);
  const settings = useMemo(() => db.appSettings ?? defaultAppSettings(), [db, rev]);
  const [lang, setLangState] = useState<Lang>(settings.language);
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);
  const setLang = useCallback(
    (l: Lang) => {
      setLangState(l);
      db.setSetting('app', { ...(db.appSettings ?? defaultAppSettings()), language: l });
    },
    [db],
  );
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toast = useCallback((text: string, tone: 'ok' | 'err' = 'ok') => {
    const id = Date.now() + Math.random();
    setToasts((ts) => [...ts, { id, text, tone }]);
    setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), tone === 'err' ? 7000 : 3500);
  }, []);
  const t = useCallback((ar: string, en: string) => (lang === 'ar' ? ar : en), [lang]);
  const saveSettings = useCallback((s: AppSettings) => db.setSetting('app', s), [db]);
  const value: Ctx = { db, setDb, lang, setLang, t, route, go, toast, settings, saveSettings, rev };
  return (
    <AppCtx.Provider value={value}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((x) => (
          <div key={x.id} className={`toast ${x.tone === 'err' ? 'err' : ''}`}>
            {x.text}
          </div>
        ))}
      </div>
    </AppCtx.Provider>
  );
}

/** Translate an error thrown by a service into a friendly message. */
export function errorText(e: unknown, lang: Lang): string {
  const code = String((e as Error)?.message ?? e);
  const map: Record<string, [string, string]> = {
    name_required: ['الاسم مطلوب.', 'Name is required.'],
    brand_exists: ['توجد علامة بنفس الاسم.', 'A brand with this name exists.'],
    invalid_price: ['السعر غير صحيح.', 'Invalid price.'],
    unit_required: ['اختر وحدة السعر أولاً.', 'Choose the price unit first.'],
    pack_size_required: ['أدخل عدد القطع في العبوة.', 'Enter the pack size.'],
    invalid_stock_length: ['طول العود غير صحيح.', 'Invalid bar length.'],
    effective_date_required: ['أدخل تاريخ سريان الأسعار.', 'Enter the effective date.'],
    file_too_large: ['الملف أكبر من الحد المسموح (40 ميجا).', 'File is larger than 40 MB.'],
    not_a_winx_database: ['هذا الملف ليس نسخة احتياطية من وينكس.', 'Not a WINX backup file.'],
    not_sqlite: ['هذا الملف ليس نسخة احتياطية صحيحة.', 'Not a valid backup file.'],
    not_a_winx_project_archive: ['هذا الملف ليس ملف مشاريع وينكس.', 'Not a WINX project file.'],
    edit_conflict: ['تم تعديل الصنف في مكان آخر — أعد فتحه.', 'Edited elsewhere — reopen it.'],
    estimate_blocked: ['لا يمكن إصدار عرض سعر لمقايسة متوقفة.', 'Cannot quote a blocked estimate.'],
    undo_approval_first: ['ألغِ الاعتماد أولاً.', 'Undo the approval first.'],
  };
  const hit = Object.entries(map).find(([k]) => code.startsWith(k));
  return hit ? hit[1][lang === 'ar' ? 0 : 1] : code;
}
