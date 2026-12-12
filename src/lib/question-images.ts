/**
 * Helpers for resolving question, passage, option, and explanation image URLs.
 * Supports local static repo assets (e.g. /question-images/...) as well as
 * automatic remapping of legacy Supabase Storage URLs (which may be blocked
 * by regional ISPs or unavailable offline) to the mirrored local assets.
 */

const LEGACY_SUPABASE_IMAGES_RE =
  /^https?:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\/question-images\/(.+)$/i;

export function normalizeQuestionImageUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  const match = trimmed.match(LEGACY_SUPABASE_IMAGES_RE);
  if (match && match[1]) {
    return `/question-images/${match[1].replace(/^\/+/, '')}`;
  }
  return trimmed;
}

export function getTransformedImageUrl(
  url: string | null | undefined,
  _width: number,
  _quality = 70,
): string {
  return normalizeQuestionImageUrl(url);
}

export function onTransformError(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  // Prevent infinite error loops if a fallback also fails
  if (img.dataset.fallbackTried === '1') return;
  const currentSrc = img.getAttribute('src') || '';
  const normalized = normalizeQuestionImageUrl(currentSrc);
  if (normalized && normalized !== currentSrc) {
    img.dataset.fallbackTried = '1';
    img.src = normalized;
  }
}

/**
 * Resolve the list of stem image URLs to render above the question text.
 * Prefers the question_image_urls array; falls back to legacy single image_url.
 */
export function getStemImageUrls(q: {
  question_image_urls?: string[] | null;
  image_url?: string | null;
}): string[] {
  if (q.question_image_urls && q.question_image_urls.length > 0) {
    return q.question_image_urls
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      .map(normalizeQuestionImageUrl);
  }
  if (q.image_url && q.image_url.trim().length > 0) {
    return [normalizeQuestionImageUrl(q.image_url)];
  }
  return [];
}

/**
 * Resolve the per-option image URL for a given option index, or null if none.
 */
export function getOptionImageUrl(
  q: { option_image_urls?: (string | null)[] | null },
  index: number,
): string | null {
  const url = q.option_image_urls?.[index];
  if (typeof url !== 'string' || url.trim().length === 0) return null;
  return normalizeQuestionImageUrl(url);
}

export interface QuestionImageLike {
  image_url?: string | null;
  passage_image_url?: string | null;
  explanation_image_url?: string | null;
  question_image_urls?: string[] | null;
  option_image_urls?: (string | null)[] | null;
}

/**
 * Collects all deduplicated, normalized diagram URLs belonging to a question.
 */
export function collectQuestionImageUrls(
  q: QuestionImageLike | null | undefined,
  options?: { includeExplanation?: boolean },
): string[] {
  if (!q) return [];
  const urls = new Set<string>();
  if (q.passage_image_url) {
    const normalized = normalizeQuestionImageUrl(q.passage_image_url);
    if (normalized) urls.add(normalized);
  }
  for (const stemUrl of getStemImageUrls(q)) {
    if (stemUrl) urls.add(stemUrl);
  }
  if (Array.isArray(q.option_image_urls)) {
    for (let i = 0; i < q.option_image_urls.length; i += 1) {
      const optUrl = getOptionImageUrl(q, i);
      if (optUrl) urls.add(optUrl);
    }
  }
  if (options?.includeExplanation && q.explanation_image_url) {
    const expUrl = normalizeQuestionImageUrl(q.explanation_image_url);
    if (expUrl) urls.add(expUrl);
  }
  return Array.from(urls);
}

const PRELOADED_IMAGE_URLS = new Set<string>();
const MAX_PRELOADED_URLS = 250;

function isDataSaverEnabled(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

/**
 * Quietly preloads and async-decodes upcoming question diagrams during browser
 * idle time so moving to the next question paints diagrams immediately with
 * zero flash. Respects Save-Data mode and deduplicates URLs per session.
 */
export function preloadQuestionsDiagrams(
  upcomingQuestions: Array<QuestionImageLike | null | undefined>,
  options?: { includeExplanation?: boolean },
): () => void {
  if (typeof window === 'undefined' || isDataSaverEnabled() || upcomingQuestions.length === 0) {
    return () => {};
  }

  const pendingUrls: string[] = [];
  for (const q of upcomingQuestions) {
    for (const url of collectQuestionImageUrls(q, options)) {
      if (!PRELOADED_IMAGE_URLS.has(url)) {
        pendingUrls.push(url);
      }
    }
  }
  if (pendingUrls.length === 0) return () => {};

  let cancelled = false;
  const runPreload = () => {
    if (cancelled) return;
    for (const url of pendingUrls) {
      if (PRELOADED_IMAGE_URLS.size >= MAX_PRELOADED_URLS) {
        const oldest = PRELOADED_IMAGE_URLS.values().next().value;
        if (oldest) PRELOADED_IMAGE_URLS.delete(oldest);
      }
      PRELOADED_IMAGE_URLS.add(url);
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      if (typeof img.decode === 'function') {
        img.decode().catch(() => {});
      }
    }
  };

  const w = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };

  if (typeof w.requestIdleCallback === 'function') {
    const id = w.requestIdleCallback(runPreload, { timeout: 600 });
    return () => {
      cancelled = true;
      w.cancelIdleCallback?.(id);
    };
  }

  const timer = window.setTimeout(runPreload, 120);
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}


