// Positioned text items: the common intermediate format for PDF text layers,
// OCR output and (degenerate) spreadsheets. y grows upward (PDF convention).
export interface TextItem {
  page: number;
  x: number; // left
  y: number; // baseline
  w: number;
  h: number;
  str: string;
  source: 'pdf_text' | 'ocr';
  confidence?: number; // OCR only (0..100)
}

export interface PageInfo {
  page: number;
  width: number;
  height: number;
  textItems: number;
  method: 'pdf_text' | 'ocr' | 'none';
  error?: string;
}

export interface ExtractedDocument {
  items: TextItem[];
  pages: PageInfo[];
}

type PdfJs = typeof import('pdfjs-dist');

let pdfjsPromise: Promise<PdfJs> | null = null;

/** Load pdf.js for the current environment. Browser/Electron run the worker on the main thread (offline, no extra files). */
export async function loadPdfJs(): Promise<PdfJs> {
  if (!pdfjsPromise) {
    pdfjsPromise = (async () => {
      const isNode = typeof window === 'undefined';
      if (isNode) {
        const lib = (await import('pdfjs-dist/legacy/build/pdf.mjs')) as unknown as PdfJs;
        return lib;
      }
      const lib = await import('pdfjs-dist');
      const worker = await import('pdfjs-dist/build/pdf.worker.min.mjs');
      (globalThis as unknown as { pdfjsWorker: unknown }).pdfjsWorker = worker;
      return lib;
    })();
  }
  return pdfjsPromise;
}

export interface PdfExtractOptions {
  /** Called for pages without a usable text layer; returns OCR items or null when OCR unavailable. */
  ocrPage?: (canvasLike: { render: () => Promise<{ imageData: Blob | Uint8Array; width: number; height: number }> }, page: number) => Promise<TextItem[] | null>;
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
  maxPages?: number;
}

export async function extractPdf(bytes: Uint8Array, opt: PdfExtractOptions = {}): Promise<ExtractedDocument> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0, disableFontFace: true, useSystemFonts: false }).promise;
  const items: TextItem[] = [];
  const pages: PageInfo[] = [];
  const total = Math.min(doc.numPages, opt.maxPages ?? 500);
  for (let p = 1; p <= total; p++) {
    if (opt.signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    const page = await doc.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    try {
      const tc = await page.getTextContent();
      let n = 0;
      for (const it of tc.items) {
        if (!('str' in it) || !it.str.trim()) continue;
        items.push({ page: p, x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]), str: it.str, source: 'pdf_text' });
        n++;
      }
      if (n >= 3) pages.push({ page: p, width: vp.width, height: vp.height, textItems: n, method: 'pdf_text' });
      else if (opt.ocrPage) {
        const ocr = await opt.ocrPage(
          {
            render: async () => {
              const scale = 2.5;
              const v2 = page.getViewport({ scale });
              const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(v2.width, v2.height) : null;
              if (!canvas) throw new Error('canvas_unavailable');
              const ctx = canvas.getContext('2d')!;
              await page.render({ canvas: canvas as unknown as HTMLCanvasElement, canvasContext: ctx as unknown as CanvasRenderingContext2D, viewport: v2 }).promise;
              const blob = await canvas.convertToBlob({ type: 'image/png' });
              return { imageData: blob, width: v2.width / scale, height: v2.height / scale };
            },
          },
          p,
        );
        if (ocr && ocr.length) {
          items.push(...ocr);
          pages.push({ page: p, width: vp.width, height: vp.height, textItems: ocr.length, method: 'ocr' });
        } else pages.push({ page: p, width: vp.width, height: vp.height, textItems: 0, method: 'none', error: 'no_text_layer_ocr_unavailable' });
      } else pages.push({ page: p, width: vp.width, height: vp.height, textItems: n, method: n ? 'pdf_text' : 'none', error: n ? undefined : 'no_text_layer' });
    } catch (e) {
      pages.push({ page: p, width: vp.width, height: vp.height, textItems: 0, method: 'none', error: String((e as Error).message ?? e) });
    }
    opt.onProgress?.(p, total);
  }
  await (doc as unknown as { loadingTask?: { destroy(): Promise<void> } }).loadingTask?.destroy?.();
  return { items, pages };
}

/** Render a PDF page to a PNG data URL (browser only) for the source evidence viewer. */
export async function renderPdfPagePreview(bytes: Uint8Array, pageNo: number, scale = 1.4): Promise<string> {
  const pdfjs = await loadPdfJs();
  const doc = await pdfjs.getDocument({ data: bytes.slice(), verbosity: 0 }).promise;
  const page = await doc.getPage(pageNo);
  const vp = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = vp.width;
  canvas.height = vp.height;
  await page.render({ canvas, canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
  const url = canvas.toDataURL('image/png');
  await (doc as unknown as { loadingTask?: { destroy(): Promise<void> } }).loadingTask?.destroy?.();
  return url;
}
