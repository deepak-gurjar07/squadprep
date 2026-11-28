/**
 * Local/static question image path helper (zero cloud storage dependency).
 */
export function getPublicImageUrl(path: string): string {
  if (!path) return '';
  if (/^https?:\/\//i.test(path) || path.startsWith('/') || path.startsWith('data:')) {
    return path;
  }
  return `/${path}`;
}

export async function uploadQuestionImage(
  _file: File,
  _table: string,
  _questionId: string,
  _slot: string,
): Promise<string> {
  throw new Error('Cloud image uploads are disabled in offline mode. Place static assets in public/question-images/ for PRs.');
}

export async function deleteQuestionImage(_url: string): Promise<void> {
  // No-op in local offline mode
}
