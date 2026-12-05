import { BRAND } from '../brand';
import { useApp, type Route } from './app';
import { Dashboard } from './pages/Dashboard';
import { CatalogPage } from './pages/Catalog';
import { ImportPage } from './pages/Import';
import { ProjectsPage } from './pages/Projects';
import { ProjectPage } from './pages/Project';
import { BrandsPage } from './pages/Brands';
import { RecipesPage } from './pages/Recipes';
import { ComparePage } from './pages/Compare';
import { SettingsPage } from './pages/Settings';
import { QuotePage } from './pages/Quote';
import { HelpPage } from './pages/Help';

const NAV: { page: Route['page']; ico: string; ar: string; en: string }[] = [
  { page: 'home', ico: '⌂', ar: 'الرئيسية', en: 'Home' },
  { page: 'projects', ico: '▦', ar: 'المقايسات والمشاريع', en: 'Projects & estimates' },
  { page: 'catalog', ico: '☰', ar: 'الأصناف والأسعار', en: 'Catalog & prices' },
  { page: 'import', ico: '⇪', ar: 'رفع ملف أسعار', en: 'Import a price file' },
  { page: 'brands', ico: '◈', ar: 'العلامات والأنظمة', en: 'Brands & systems' },
  { page: 'recipes', ico: '⚙', ar: 'قواعد التصنيع', en: 'Manufacturing rules' },
  { page: 'compare', ico: '⇄', ar: 'مقارنة العلامات', en: 'Compare brands' },
];
const NAV2: typeof NAV = [
  { page: 'settings', ico: '⚒', ar: 'الإعدادات والنسخ الاحتياطي', en: 'Settings & backup' },
  { page: 'help', ico: '?', ar: 'المساعدة', en: 'Help' },
];

export function Shell() {
  const { route, go, t, lang, setLang, settings } = useApp();
  const advancedOnly = new Set<Route['page']>(settings.uiMode === 'simple' ? ['recipes', 'compare'] : []);
  const title = [...NAV, ...NAV2].find((n) => n.page === route.page || (route.page === 'project' && n.page === 'projects') || (route.page === 'quote' && n.page === 'projects'));
  const isBeta = __WINX_TARGET__ !== 'desktop';
  return (
    <div className="app">
      <nav className="sidebar no-print" aria-label={t('القائمة الرئيسية', 'Main menu')}>
        <div className="brand">
          <img className="mark" src={BRAND.assets.logo256} alt="WINX" />
          <div>
            <img className="word" src={BRAND.assets.wordmarkWhite} alt="WINX" />
            <small>{t('مقايسات شبابيك وأبواب UPVC', 'UPVC windows & doors estimating')}</small>
          </div>
        </div>
        {NAV.filter((n) => !advancedOnly.has(n.page)).map((n) => (
          <button key={n.page} className={`nav-item ${title?.page === n.page ? 'active' : ''}`} onClick={() => go({ page: n.page } as Route)}>
            <span className="ico">{n.ico}</span>
            {lang === 'ar' ? n.ar : n.en}
          </button>
        ))}
        <div className="nav-sep" />
        {NAV2.map((n) => (
          <button key={n.page} className={`nav-item ${title?.page === n.page ? 'active' : ''}`} onClick={() => go({ page: n.page } as Route)}>
            <span className="ico">{n.ico}</span>
            {lang === 'ar' ? n.ar : n.en}
          </button>
        ))}
        <div className="foot">
          <button className="nav-item" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')}>
            <span className="ico">🌐</span>
            {lang === 'ar' ? 'English' : 'العربية'}
          </button>
          {BRAND.productNameEn} {__WINX_VERSION__}
          {isBeta ? ' — beta' : ''}
        </div>
      </nav>
      <main className="main">
        {isBeta && (
          <div className="beta-banner no-print">
            {t('نسخة تجريبية تعمل داخل المتصفح: البيانات محفوظة في هذا المتصفح فقط — صدّر نسخة احتياطية بانتظام من الإعدادات.', 'Browser beta: data is stored in this browser only — export a backup regularly from Settings.')}
          </div>
        )}
        <Page route={route} />
      </main>
    </div>
  );
}

function Page({ route }: { route: Route }) {
  switch (route.page) {
    case 'catalog':
      return <CatalogPage brandId={route.brandId} materialId={route.materialId} />;
    case 'import':
      return <ImportPage batchId={route.batchId} />;
    case 'projects':
      return <ProjectsPage />;
    case 'project':
      return <ProjectPage id={route.id} tab={route.tab} />;
    case 'brands':
      return <BrandsPage brandId={route.brandId} />;
    case 'recipes':
      return <RecipesPage recipeId={route.recipeId} />;
    case 'compare':
      return <ComparePage />;
    case 'settings':
      return <SettingsPage tab={route.tab} />;
    case 'quote':
      return <QuotePage id={route.id} />;
    case 'help':
      return <HelpPage />;
    default:
      return <Dashboard />;
  }
}

export function TopBar({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="topbar no-print">
      <h1>{title}</h1>
      <div className="spacer" />
      {children}
    </div>
  );
}
