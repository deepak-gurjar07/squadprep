/**
 * Minimal card markup (**bold**, *italic*, `code`, newlines) → HTML.
 * Ported unchanged from the static page. `rich()` HTML-escapes FIRST and
 * only then substitutes its own tags, so card content (the user's own local
 * data) can never inject markup — same sanitization the old page shipped.
 */
export function escapeHtml(s: string): string {
  return (s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function rich(raw: string): string {
  let s = escapeHtml(raw);
  s = s
    .replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__([^_]+?)__/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*]+?)\*(?!\*)/g, '$1<em>$2</em>')
    .replace(/`([^`]+?)`/g, '<code>$1</code>')
    .replace(/\n/g, '<br/>');
  return s;
}

/**
 * Markup stripped + whitespace collapsed — for one-line list rows rendered
 * as React text (React does its own escaping, so none happens here).
 */
export function plainText(raw: string): string {
  return (raw || '').replace(/\*+/g, '').replace(/`/g, '').replace(/\s+/g, ' ').trim();
}
