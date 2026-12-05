// Optional local OCR adapter (Tesseract.js, Arabic + English). Runs on-device.
// In the desktop app the engine and language data are bundled; in the HTML beta
// they are loaded on demand (see docs/USER_GUIDE_AR.md — limitation).
import type { TextItem } from './items';

export interface OcrConfig {
  workerPath?: string;
  corePath?: string;
  langPath?: string;
  languages?: string; // 'ara+eng'
}

let config: OcrConfig | null = null;
export function configureOcr(c: OcrConfig | null) {
  config = c;
}
export function ocrConfigured(): boolean {
  return config !== null;
}

type TWorker = { recognize: (img: unknown, opts?: unknown, out?: unknown) => Promise<{ data: unknown }>; terminate: () => Promise<unknown> };
let workerP: Promise<TWorker> | null = null;

async function getWorker(): Promise<TWorker> {
  if (!config) throw new Error('ocr_not_configured');
  if (!workerP) {
    workerP = (async () => {
      const T = await import('tesseract.js');
      const w = await T.createWorker(config!.languages ?? 'ara+eng', 1, {
        workerPath: config!.workerPath,
        corePath: config!.corePath,
        langPath: config!.langPath,
        gzip: true,
        logger: () => {},
      } as never);
      return w as unknown as TWorker;
    })();
    workerP.catch(() => {
      workerP = null;
    });
  }
  return workerP;
}

interface Bbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface Word {
  text: string;
  confidence: number;
  bbox: Bbox;
}

/** OCR an image (Blob/URL) into positioned items. `pageHeight` converts top-down to PDF-style y. */
export async function ocrImage(image: Blob | string, page: number, scaleBack = 1): Promise<TextItem[]> {
  const w = await getWorker();
  const res = await w.recognize(image, {}, { blocks: true });
  const data = res.data as { blocks?: { paragraphs: { lines: { words: Word[] }[] }[] }[]; imageHeight?: number };
  const words: Word[] = [];
  for (const b of data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) words.push(...l.words);
  const maxY = Math.max(1, ...words.map((x) => x.bbox.y1));
  return words
    .filter((x) => x.text.trim())
    .map((x) => ({
      page,
      x: x.bbox.x0 / scaleBack,
      y: (maxY - x.bbox.y1) / scaleBack,
      w: (x.bbox.x1 - x.bbox.x0) / scaleBack,
      h: (x.bbox.y1 - x.bbox.y0) / scaleBack,
      str: x.text,
      source: 'ocr' as const,
      confidence: x.confidence,
    }));
}

export async function terminateOcr() {
  if (workerP) {
    const w = await workerP;
    await w.terminate();
    workerP = null;
  }
}
