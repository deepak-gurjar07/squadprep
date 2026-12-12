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

/**
 * Extracts an optional leading bracketed context anchor such as
 * `[Polity · 1976 Emergency] Which Amendment...` so the front of a Recall card
 * can show the context cue distinctly above the main question prompt.
 */
export function parseQuestionParts(raw: string): { context: string | null; body: string } {
  const trimmed = (raw || '').trim();
  const match = trimmed.match(/^\[([^[\]]{2,64})\]\s+([\s\S]+)$/);
  if (!match) {
    return { context: null, body: trimmed };
  }
  return { context: match[1].trim(), body: match[2].trim() };
}

/**
 * Splits a Recall answer into its primary retrieval target plus optional
 * `Memory:` / `Hook:` and `Trap:` lines for scannable visual callouts.
 * Fully backwards-compatible with plain answers and Trap-only cards.
 */
export function parseAnswerSections(raw: string): {
  core: string;
  memory: string | null;
  trap: string | null;
} {
  const lines = (raw || '').split(/\r?\n/);
  const coreLines: string[] = [];
  const memoryLines: string[] = [];
  const trapLines: string[] = [];

  for (const line of lines) {
    const t = line.trim();
    const memMatch = t.match(/^(?:\*\*)?(?:Memory|Hook)(?:\*\*)?:\s*(?:\*\*)?([\s\S]*)$/i);
    if (memMatch) {
      const val = memMatch[1].replace(/^\*\*\s*/, '').trim();
      if (val) memoryLines.push(val);
      continue;
    }
    const trapMatch = t.match(/^(?:\*\*)?Trap(?:\*\*)?:\s*(?:\*\*)?([\s\S]*)$/i);
    if (trapMatch) {
      const val = trapMatch[1].replace(/^\*\*\s*/, '').trim();
      if (val) trapLines.push(val);
      continue;
    }
    if (t || coreLines.length > 0) {
      coreLines.push(line);
    }
  }

  return {
    core: coreLines.join('\n').trim() || (raw || '').trim(),
    memory: memoryLines.length ? memoryLines.join('\n') : null,
    trap: trapLines.length ? trapLines.join('\n') : null,
  };
}
