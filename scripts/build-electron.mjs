// Bundle the Electron main/preload scripts and copy the offline OCR engine into dist/ocr.
// Run after `vite build --mode desktop` (npm run build does both).
import { build } from 'esbuild';
import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const require = createRequire(join(root, 'package.json'));
const pkg = require('./package.json');

const common = { bundle: true, platform: 'node', target: 'node22', format: 'cjs', external: ['electron'], sourcemap: false, logLevel: 'info', define: { 'process.env.npm_package_version': JSON.stringify(pkg.version) } };
await build({ ...common, entryPoints: [join(root, 'electron/main.ts')], outfile: join(root, 'dist-electron/main.cjs') });
await build({ ...common, entryPoints: [join(root, 'electron/preload.ts')], outfile: join(root, 'dist-electron/preload.cjs') });

// ---- offline OCR assets (Tesseract.js worker + core + Arabic/English language data)
const dist = join(root, 'dist');
if (!existsSync(join(dist, 'index.html'))) throw new Error('dist/index.html missing — run `vite build --mode desktop` first');
const ocr = join(dist, 'ocr');
mkdirSync(join(ocr, 'lang'), { recursive: true });
const tjs = dirname(require.resolve('tesseract.js/package.json'));
copyFileSync(join(tjs, 'dist/worker.min.js'), join(ocr, 'worker.min.js'));
const core = dirname(require.resolve('tesseract.js-core/package.json'));
for (const f of readdirSync(core)) if (/^tesseract-core.*-lstm\.(js|wasm|wasm\.js)$/.test(f)) copyFileSync(join(core, f), join(ocr, f));
for (const lang of ['ara', 'eng']) {
  const d = dirname(require.resolve(`@tesseract.js-data/${lang}/package.json`));
  copyFileSync(join(d, '4.0.0', `${lang}.traineddata.gz`), join(ocr, 'lang', `${lang}.traineddata.gz`));
}
console.log('OCR assets copied to dist/ocr');
