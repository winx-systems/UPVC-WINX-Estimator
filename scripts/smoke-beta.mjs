// End-to-end smoke test of the single-file HTML beta in headless Chromium.
// Opens dist-beta/index.html straight from disk (file://, exactly as a user would),
// imports a real supplier PDF in the browser, creates an estimate, downloads a backup,
// and reloads to check the data persisted. Fails on any page error.
//   npm run build:beta && npm run test:e2e
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = resolve(import.meta.dirname, '..');
const html = resolve(root, 'dist-beta/index.html');
const pdf = resolve(root, 'UPVC Pannels & accessories Price List/قائمة أسعار قطاعات كرافت ( تحديث 20-11-2026 ).pdf');
const shots = process.env.SMOKE_SHOTS ? resolve(process.env.SMOKE_SHOTS) : null;
if (!existsSync(html)) throw new Error('dist-beta/index.html missing — run npm run build:beta first');
if (shots) mkdirSync(shots, { recursive: true });

const errors = [];
const step = (m) => console.log(`• ${m}`);
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, acceptDownloads: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`));
const shot = async (name) => shots && (await page.screenshot({ path: resolve(shots, `${name}.png`) }));
const route = async (h) => {
  await page.evaluate((x) => (location.hash = x), h);
  await page.waitForTimeout(300);
};

try {
  await page.goto(pathToFileURL(html).href);
  await page.waitForSelector('.sidebar', { timeout: 20000 });
  step('app loaded from file://');
  if ((await page.locator('html[dir=rtl]').count()) !== 1) throw new Error('document is not RTL');

  for (const r of ['projects', 'catalog', 'brands', 'recipes', 'compare', 'settings', 'help']) {
    await route(`#/${r}`);
    await shot(r);
  }
  step('all pages render');

  if (existsSync(pdf)) {
    await route('#/import');
    await page.setInputFiles('#imp-file', { name: 'kraft.pdf', mimeType: 'application/pdf', buffer: readFileSync(pdf) });
    await page.waitForFunction(() => location.hash.includes('batchId='), null, { timeout: 120000 });
    await page.waitForTimeout(500);
    const rows = await page.locator('table.t tbody tr').count();
    step(`KRAFT PDF parsed in the browser: ${rows} review rows`);
    if (rows < 60) throw new Error(`expected ≥60 review rows, got ${rows}`);
    await shot('import-review');
  } else step('supplier PDF not present — import step skipped');

  await route('#/projects');
  await page.getByRole('button', { name: /مقايسة سريعة/ }).first().click();
  await page.waitForFunction(() => location.hash.startsWith('#/project?'), null, { timeout: 10000 });
  await page.waitForSelector('.badge', { timeout: 10000 });
  await shot('project');
  await page.getByRole('tab', { name: /النتيجة/ }).click().catch(async () => page.getByText('النتيجة والحصر').first().click());
  await page.waitForTimeout(400);
  await shot('project-results');
  step('quick estimate created and evaluated');

  await route('#/settings?tab=backup');
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.getByRole('button', { name: /تنزيل نسخة احتياطية/ }).click()]);
  const size = (await dl.createReadStream()) ? (await readStream(await dl.createReadStream())).length : 0;
  if (size < 10_000) throw new Error(`backup too small: ${size} bytes`);
  const head = (await readStream(await dl.createReadStream())).subarray(0, 15).toString();
  if (head !== 'SQLite format 3') throw new Error('backup is not a SQLite file');
  step(`backup downloaded (${Math.round(size / 1024)} KB, SQLite)`);

  await page.waitForTimeout(1500); // debounced save
  await page.reload();
  await page.waitForSelector('.sidebar', { timeout: 20000 });
  await route('#/projects');
  const projects = await page.locator('table.t tbody tr a').count();
  if (projects < 1) throw new Error('project did not persist across reload');
  step('data persisted across reload (IndexedDB)');
} catch (e) {
  errors.push(`step failed: ${e.message}`);
  await shot('failure');
} finally {
  await browser.close();
}

async function readStream(s) {
  const chunks = [];
  for await (const c of s) chunks.push(c);
  return Buffer.concat(chunks);
}

if (errors.length) {
  console.error('\nSMOKE TEST FAILED:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('\nSmoke test passed.');
