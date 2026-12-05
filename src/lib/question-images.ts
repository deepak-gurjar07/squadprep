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

