// Where the OCR engine comes from in each build.
//  - desktop: engine + Arabic/English language data are bundled under ./ocr (fully offline).
//  - beta: a single HTML file cannot carry the engine; the owner may opt in to loading it
//    from the tesseract.js CDN defaults. Images are still recognised locally, never uploaded.
import type { OcrConfig } from '../importer/ocr';

export function ocrConfigFor(onlineOptIn: boolean): OcrConfig | null {
  if (__WINX_TARGET__ === 'desktop') {
    const base = new URL('./ocr/', location.href).href;
    return { workerPath: `${base}worker.min.js`, corePath: base, langPath: `${base}lang`, languages: 'ara+eng' };
  }
  return onlineOptIn ? { languages: 'ara+eng' } : null;
}
