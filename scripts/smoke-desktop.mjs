// Smoke test of the packaged-equivalent desktop app (dist/ + dist-electron/) driven by Playwright.
// Checks: app:// protocol + CSP load the UI, the preload bridge persists the database to the
// data folder, backups are written as files, and offline OCR (bundled engine) reads an image.
//   npm run build && node scripts/smoke-desktop.mjs [image.png]
// On Linux CI run under xvfb-run.
import { createRequire } from 'node:module';
import { existsSync, mkdtempSync, readdirSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const require = createRequire(import.meta.url);
const { _electron: electron } = require('playwright');
const root = resolve(import.meta.dirname, '..');
const image = process.argv[2];
const home = mkdtempSync(join(tmpdir(), 'winx-desktop-'));
const errors = [];
const step = (m) => console.log(`• ${m}`);

const app = await electron.launch({
  executablePath: require('electron'),
  args: [join(root, 'dist-electron/main.cjs'), ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
  env: { ...process.env, XDG_CONFIG_HOME: home, APPDATA: home, ELECTRON_ENABLE_LOGGING: '0' },
});
try {
  const page = await app.firstWindow();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
  await page.waitForSelector('.sidebar', { timeout: 30000 });
  step(`UI loaded from ${page.url()}`);
  if (await page.locator('.beta-banner').count()) throw new Error('beta banner shown in desktop build');

  const dataDir = await page.evaluate(() => window.winxDesktop.dataDir());
  await page.evaluate(() => (location.hash = '#/settings?tab=backup'));
  await page.getByRole('button', { name: /نسخة الآن/ }).click();
  await page.waitForTimeout(1500);
  const files = readdirSync(join(dataDir, 'backups')).filter((f) => f.endsWith('.winxbackup'));
  if (!files.length) throw new Error('no backup file written');
  if (!existsSync(join(dataDir, 'winx.sqlite'))) throw new Error('database file not written');
  if (readFileSync(join(dataDir, 'winx.sqlite')).subarray(0, 15).toString() !== 'SQLite format 3') throw new Error('database file is not SQLite');
  step(`database + ${files.length} backup file(s) in ${dataDir}`);

  if (image) {
    await page.evaluate(() => (location.hash = '#/import'));
    await page.setInputFiles('#imp-file', image);
    await page.waitForFunction(() => location.hash.includes('batchId='), null, { timeout: 180000 });
    await page.waitForTimeout(500);
    const text = await page.locator('.content').innerText();
    if (/OCR|قراءة الصور/.test(text) && /غير مفعلة|not enabled/.test(text)) throw new Error('OCR not available in desktop build');
    const rows = await page.locator('table.t tbody tr').count();
    step(`offline OCR read the image: ${rows} review rows`);
    if (rows < 1) throw new Error('OCR produced no rows');
  }
} catch (e) {
  errors.push(`step failed: ${e.message}`);
} finally {
  await app.close();
}
if (errors.length) {
  console.error('\nDESKTOP SMOKE TEST FAILED:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('\nDesktop smoke test passed.');
