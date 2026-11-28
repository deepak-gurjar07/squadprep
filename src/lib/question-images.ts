/**
 * Helpers for resolving question, passage, option, and explanation image URLs.
 * Supports local static repo assets (e.g. /question-images/...) as well as
 * relative paths synced from community GitHub forks.
 */

export function getTransformedImageUrl(
  url: string | null | undefined,
  _width: number,
  _quality = 70,
): string {
  if (!url) return '';
  return url;
}

export function onTransformError(_e: React.SyntheticEvent<HTMLImageElement>) {
  // No-op: local static images render directly without cloud transform endpoints.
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
    return q.question_image_urls.filter((u): u is string => typeof u === 'string' && u.length > 0);
  }
  if (q.image_url) return [q.image_url];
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
  return typeof url === 'string' && url.length > 0 ? url : null;
}
