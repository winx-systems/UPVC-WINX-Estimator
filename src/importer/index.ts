// Import orchestrator: file bytes -> identity + draft candidates + extraction report.
import { extractPdf, type PageInfo, type TextItem } from './items';
import { parseTable, type ColorDef } from './table';
import { interpretRows, type Candidate } from './interpret';
import { identifyDocument, type DocumentIdentity, type NamedAliases } from './detect';
import { parseCsv, readXlsx, sheetToCandidates } from './spreadsheet';
import { ocrConfigured, ocrImage } from './ocr';

export const MAX_IMPORT_BYTES = 40 * 1024 * 1024;

export type FileKind = 'pdf' | 'xlsx' | 'csv' | 'image' | 'unsupported';

export function detectFileKind(name: string, bytes: Uint8Array): FileKind {
  const n = name.toLowerCase();
  if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) return 'pdf';
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && (n.endsWith('.xlsx') || n.endsWith('.xlsm'))) return 'xlsx';
  if ((bytes[0] === 0x89 && bytes[1] === 0x50) || (bytes[0] === 0xff && bytes[1] === 0xd8)) return 'image';
  if (n.endsWith('.csv') || n.endsWith('.tsv') || n.endsWith('.txt')) return 'csv';
  return 'unsupported';
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle) {
    const h = await subtle.digest('SHA-256', bytes.slice().buffer);
    return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(bytes).digest('hex');
}

export interface ExtractionResult {
  fileKind: FileKind;
  sha256: string;
  identity: DocumentIdentity;
  candidates: Candidate[];
  pages: PageInfo[];
  titles: { page: number; text: string }[];
  stats: { pages: number; pagesWithText: number; pagesOcr: number; pagesFailed: number[]; pagesWithoutRows: number[]; rows: number; candidates: number; flagged: number };
  errors: string[];
}

export interface ExtractContext {
  brands: NamedAliases[];
  suppliers: NamedAliases[];
  colors?: ColorDef[];
  signal?: AbortSignal;
  onProgress?: (done: number, total: number) => void;
}

export async function extractDocument(name: string, bytes: Uint8Array, ctx: ExtractContext): Promise<ExtractionResult> {
  const errors: string[] = [];
  if (bytes.byteLength > MAX_IMPORT_BYTES) throw new Error('file_too_large');
  const kind = detectFileKind(name, bytes);
  const sha256 = await sha256Hex(bytes);
  let candidates: Candidate[] = [];
  let pages: PageInfo[] = [];
  let titles: { page: number; text: string }[] = [];
  let text = '';
  let rowsCount = 0;
  let pagesWithoutRows: number[] = [];
  let hasProfileCols = false;

  if (kind === 'pdf' || kind === 'image') {
    let items: TextItem[];
    if (kind === 'pdf') {
      const ex = await extractPdf(bytes, {
        signal: ctx.signal,
        onProgress: ctx.onProgress,
        ocrPage: ocrConfigured()
          ? async (r, page) => {
              const img = await r.render();
              return ocrImage(img.imageData as Blob, page, 2.5);
            }
          : undefined,
      });
      items = ex.items;
      pages = ex.pages;
    } else {
      if (!ocrConfigured()) {
        errors.push('ocr_unavailable');
        items = [];
        pages = [{ page: 1, width: 0, height: 0, textItems: 0, method: 'none', error: 'ocr_unavailable' }];
      } else {
        const blob = new Blob([bytes.slice().buffer], { type: name.toLowerCase().endsWith('.png') ? 'image/png' : 'image/jpeg' });
        items = await ocrImage(blob, 1);
        pages = [{ page: 1, width: 0, height: 0, textItems: items.length, method: 'ocr' }];
      }
    }
    const table = parseTable(items, ctx.colors);
    hasProfileCols = table.rows.filter((r) => r.columns.some((c) => c.type === 'price_bar')).length >= Math.max(1, table.rows.length * 0.5);
    text = table.allText;
    titles = table.titles;
    rowsCount = table.rows.length;
    pagesWithoutRows = table.pagesWithoutRows;
    const identity0 = identifyDocument({ filename: name, text, brands: ctx.brands, suppliers: ctx.suppliers, hasProfilePriceColumns: hasProfileCols });
    candidates = interpretRows(table.rows, { documentKind: identity0.kind, colors: ctx.colors });
  } else if (kind === 'xlsx' || kind === 'csv') {
    const sheets = kind === 'xlsx' ? await readXlsx(bytes) : [{ name: 'CSV', rows: parseCsv(new TextDecoder('utf-8').decode(bytes)) }];
    for (const sh of sheets) {
      const r = sheetToCandidates(sh, { colors: ctx.colors, method: kind });
      if (r.error) errors.push(`${sh.name}: ${r.error}`);
      candidates.push(...r.candidates);
      rowsCount += r.candidates.length;
      text += sh.rows.slice(0, 20).map((x) => x.join(' ')).join('\n') + '\n';
    }
    hasProfileCols = candidates.some((c) => c.pricePerBar);
    pages = sheets.map((s, i) => ({ page: i + 1, width: 0, height: 0, textItems: s.rows.length, method: 'pdf_text' as const }));
  } else {
    errors.push('unsupported_file_type');
  }
  const identity = identifyDocument({ filename: name, text, brands: ctx.brands, suppliers: ctx.suppliers, hasProfilePriceColumns: hasProfileCols });
  return {
    fileKind: kind,
    sha256,
    identity,
    candidates,
    pages,
    titles,
    stats: {
      pages: pages.length,
      pagesWithText: pages.filter((p) => p.method === 'pdf_text').length,
      pagesOcr: pages.filter((p) => p.method === 'ocr').length,
      pagesFailed: pages.filter((p) => p.method === 'none').map((p) => p.page),
      pagesWithoutRows,
      rows: rowsCount,
      candidates: candidates.length,
      flagged: candidates.filter((c) => c.flags.length).length,
    },
    errors,
  };
}

export type { Candidate } from './interpret';
