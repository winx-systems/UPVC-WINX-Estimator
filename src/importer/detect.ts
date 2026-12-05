// Document-level identification: brand, supplier, date, kind. Suggestions only.
import { cleanText, matchKey } from '../domain/text';

export interface NamedAliases {
  id: string;
  names: string[];
}

export interface DocumentIdentity {
  brandId: string | null;
  brandEvidence: string | null;
  supplierId: string | null;
  supplierEvidence: string | null;
  date: string | null; // YYYY-MM-DD
  dateEvidence: string | null;
  kind: 'PROFILE_PRICE_LIST' | 'ACCESSORY_PRICE_LIST' | 'UNKNOWN';
  currency: string;
  currencyAssumed: boolean;
  notesAr: string[];
}

function findAlias(text: string, list: NamedAliases[]): { id: string; alias: string } | null {
  const k = matchKey(text);
  let best: { id: string; alias: string } | null = null;
  for (const b of list)
    for (const a of b.names) {
      const ak = matchKey(a);
      if (ak.length >= 3 && k.includes(ak) && (!best || ak.length > matchKey(best.alias).length)) best = { id: b.id, alias: a };
    }
  return best;
}

const pad = (n: string | number) => String(n).padStart(2, '0');

export function detectDate(text: string): { date: string; evidence: string } | null {
  const t = cleanText(text).replace(/(\d)\s+(?=\d)/g, '$1').replace(/\s*([/\-])\s*/g, '$1');
  const ymd = t.match(/(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})/);
  if (ymd && +ymd[2] <= 12 && +ymd[3] <= 31) return { date: `${ymd[1]}-${pad(ymd[2])}-${pad(ymd[3])}`, evidence: ymd[0] };
  const dmy = t.match(/(\d{1,2})[/\-.](\d{1,2})[/\-.](20\d{2})/);
  if (dmy && +dmy[2] <= 12 && +dmy[1] <= 31) return { date: `${dmy[3]}-${pad(dmy[2])}-${pad(dmy[1])}`, evidence: dmy[0] };
  return null;
}

export function identifyDocument(args: { filename: string; text: string; brands: NamedAliases[]; suppliers: NamedAliases[]; hasProfilePriceColumns: boolean }): DocumentIdentity {
  const notes: string[] = [];
  const head = args.text.slice(0, 4000);
  const brandF = findAlias(args.filename, args.brands);
  const brandT = findAlias(head, args.brands);
  const brand = brandT ?? brandF;
  if (brandF && brandT && brandF.id !== brandT.id) notes.push('اسم الملف والمحتوى يشيران لماركتين مختلفتين — اختر الماركة يدوياً.');
  const supplier = findAlias(head, args.suppliers) ?? findAlias(args.filename, args.suppliers);
  const dF = detectDate(args.filename);
  const dT = detectDate(head);
  const d = dT ?? dF;
  if (dF && dT && dF.date !== dT.date) notes.push(`تاريخ اسم الملف (${dF.date}) يختلف عن تاريخ المحتوى (${dT.date}).`);
  const k = matchKey(head);
  const kind: DocumentIdentity['kind'] = args.hasProfilePriceColumns ? 'PROFILE_PRICE_LIST' : k.includes('اكسسوار') || k.includes('الاكسسوارت') || matchKey(args.filename).includes('اكسسوار') ? 'ACCESSORY_PRICE_LIST' : 'UNKNOWN';
  const currencyStated = /EGP|جنيه|ج\.م/i.test(head);
  if (!currencyStated) notes.push('العملة غير مذكورة في المستند — تم افتراض الجنيه المصري (EGP) ويحتاج تأكيد.');
  return {
    brandId: kind === 'ACCESSORY_PRICE_LIST' && !brandT ? null : brand?.id ?? null,
    brandEvidence: brand ? `${brand.alias} (${brand === brandT ? 'المحتوى' : 'اسم الملف'})` : null,
    supplierId: supplier?.id ?? null,
    supplierEvidence: supplier?.alias ?? null,
    date: d?.date ?? null,
    dateEvidence: d?.evidence ?? null,
    kind,
    currency: 'EGP',
    currencyAssumed: !currencyStated,
    notesAr: notes,
  };
}
