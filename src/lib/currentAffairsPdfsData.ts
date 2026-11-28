import {
  CURRENT_AFFAIRS_PDFS,
  type CurrentAffairsPdf,
} from '@/data/currentAffairsPdfs';

export function isUuid(str: string): boolean {
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(str);
}

export function parsePdfDateScore(item: { publishedAt?: string; period?: string; title?: string }): number {
  const normalizeMonth = (str: string) =>
    str
      .replace(/sept\b/gi, 'Sep')
      .replace(/september\b/gi, 'Sep')
      .replace(/august\b/gi, 'Aug')
      .replace(/july\b/gi, 'Jul')
      .replace(/june\b/gi, 'Jun')
      .replace(/october\b/gi, 'Oct')
      .replace(/november\b/gi, 'Nov')
      .replace(/december\b/gi, 'Dec')
      .replace(/january\b/gi, 'Jan')
      .replace(/february\b/gi, 'Feb')
      .replace(/march\b/gi, 'Mar')
      .replace(/april\b/gi, 'Apr')
      .replace(/may\b/gi, 'May');

  const tryParseDate = (rawStr?: string): number => {
    if (!rawStr) return 0;
    const normalized = normalizeMonth(rawStr);

    const isoMatch = normalized.match(/(\d{4}-\d{2}-\d{2})/);
    if (isoMatch?.[1]) {
      const t = new Date(isoMatch[1]).getTime();
      if (!isNaN(t)) return t;
    }

    const dayMonthYearMatch = normalized.match(/(\d{1,2})\s+([A-Za-z]{3,9})\s+(\d{4})/);
    if (dayMonthYearMatch) {
      const [, day, month, year] = dayMonthYearMatch;
      const t = new Date(`${day} ${month} ${year}`).getTime();
      if (!isNaN(t)) return t;
    }

    const monthYearMatch = normalized.match(/([A-Za-z]{3,9})\s+(\d{4})/);
    if (monthYearMatch) {
      const [, month, year] = monthYearMatch;
      const t = new Date(`1 ${month} ${year}`).getTime();
      if (!isNaN(t)) return t;
    }

    const tDirect = new Date(normalized).getTime();
    if (!isNaN(tDirect)) return tDirect;
    return 0;
  };

  return tryParseDate(item.period) || tryParseDate(item.publishedAt) || tryParseDate(item.title) || 0;
}

export async function getPublishedPdfDigests(): Promise<CurrentAffairsPdf[]> {
  return [...CURRENT_AFFAIRS_PDFS].sort((a, b) => parsePdfDateScore(b) - parsePdfDateScore(a));
}
