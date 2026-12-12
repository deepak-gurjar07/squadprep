import { useEffect, useMemo, useRef } from 'react';
import renderMathInElement from 'katex/dist/contrib/auto-render';
import DOMPurify, { type Config as DOMPurifyConfig } from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';

// Tags/attributes permitted in rendered content. Covers the table markup and
// inline formatting used by passages/questions. KaTeX runs AFTER sanitization,
// so its generated spans/MathML are never subject to this allowlist.
const SANITIZE_CONFIG: DOMPurifyConfig = {
  ALLOWED_TAGS: [
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td',
    'br', 'p', 'div', 'span', 'strong', 'b', 'em', 'i', 'u',
    'sub', 'sup', 'ul', 'ol', 'li',
  ],
  ALLOWED_ATTR: ['class', 'colspan', 'rowspan'],
};

interface LatexRendererProps {
  content: string;
  className?: string;
  as?: 'p' | 'span' | 'div';
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

type InlineNode =
  | { type: 'text'; value: string }
  | { type: 'math'; value: string };

type ArrayCell = {
  nodes: InlineNode[];
  isHeader: boolean;
};

type ArrayRow = {
  cells: ArrayCell[];
  isHeader: boolean;
};

type ContentNode =
  | { type: 'rich'; value: string }
  | { type: 'table'; rows: ArrayRow[] };

// Match an array together with optional surrounding math delimiters. Array
// contents are parsed while still in their original math context; generated
// HTML is never fed back through a LaTeX-detection regex.
const ARRAY_RE = /(?:\n[ \t]*\${1,2}[ \t]*\n)?[ \t]*\${0,2}[ \t]*\\begin\{array\}\{[^}]*\}([\s\S]*?)\\end\{array\}[ \t]*\${0,2}[ \t]*(?:\n[ \t]*\${1,2}[ \t]*(?=\n|$))?/g;

function pushInlineNode(nodes: InlineNode[], node: InlineNode) {
  if (!node.value) return;
  const previous = nodes[nodes.length - 1];
  if (previous?.type === node.type) {
    previous.value += node.value;
  } else {
    nodes.push(node);
  }
}

function readBracedArgument(source: string, openBrace: number): { value: string; end: number } | null {
  let depth = 0;
  for (let i = openBrace; i < source.length; i += 1) {
    if (source[i] === '{' && source[i - 1] !== '\\') depth += 1;
    if (source[i] === '}' && source[i - 1] !== '\\') {
      depth -= 1;
      if (depth === 0) return { value: source.slice(openBrace + 1, i), end: i + 1 };
    }
  }
  return null;
}

function plainLatexText(value: string): string {
  return value
    .replace(/\\(?:textbf|text)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\([%&_#{}])/g, '$1')
    .replace(/\s+/g, ' ');
}

function pushMathChunk(nodes: InlineNode[], chunk: string) {
  const leadingSpace = /^\s+/.test(chunk);
  const trailingSpace = /\s+$/.test(chunk);
  const math = chunk.trim();
  if (leadingSpace) pushInlineNode(nodes, { type: 'text', value: ' ' });
  if (math) pushInlineNode(nodes, { type: 'math', value: math });
  if (trailingSpace) pushInlineNode(nodes, { type: 'text', value: ' ' });
}

function parseArrayCell(raw: string): ArrayCell {
  const nodes: InlineNode[] = [];
  let isHeader = false;
  let cursor = 0;

  while (cursor < raw.length) {
    const command = /\\(textbf|text)\s*\{/.exec(raw.slice(cursor));
    const dollar = raw.indexOf('$', cursor);
    const commandStart = command ? cursor + command.index : -1;
    const nextSpecial = [commandStart, dollar]
      .filter((index) => index >= 0)
      .sort((a, b) => a - b)[0] ?? -1;

    if (nextSpecial < 0) {
      pushMathChunk(nodes, raw.slice(cursor));
      break;
    }

    if (nextSpecial > cursor) pushMathChunk(nodes, raw.slice(cursor, nextSpecial));

    if (nextSpecial === dollar) {
      const delimiterLength = raw.startsWith('$$', dollar) ? 2 : 1;
      const closing = raw.indexOf('$'.repeat(delimiterLength), dollar + delimiterLength);
      if (closing < 0) {
        pushMathChunk(nodes, raw.slice(dollar));
        break;
      }
      pushInlineNode(nodes, {
        type: 'math',
        value: raw.slice(dollar + delimiterLength, closing),
      });
      cursor = closing + delimiterLength;
      continue;
    }

    const commandName = command?.[1];
    const openBrace = raw.indexOf('{', commandStart);
    const argument = readBracedArgument(raw, openBrace);
    if (!argument) {
      pushMathChunk(nodes, raw.slice(commandStart));
      break;
    }
    if (commandName === 'textbf') isHeader = true;
    pushInlineNode(nodes, { type: 'text', value: plainLatexText(argument.value) });
    cursor = argument.end;
  }

  return { nodes, isHeader };
}

function parseArrayRows(body: string): ArrayRow[] {
  const rows: ArrayRow[] = [];
  const sections = body
    .split(/\\hline/)
    .map((section) => section.trim())
    .filter(Boolean);

  for (const section of sections) {
    const rawRows = section
      .split(/\\\\(?:\\\\)?\s*/)
      .map((row) => row.trim())
      .filter(Boolean);

    for (const rawRow of rawRows) {
      const cells = rawRow.split(/(?<!\\)&/).map(parseArrayCell);
      rows.push({ cells, isHeader: cells.some((cell) => cell.isHeader) });
    }
  }

  return rows;
}

function parseContent(content: string | null | undefined): ContentNode[] {
  const safe = typeof content === 'string' ? content : '';
  const nodes: ContentNode[] = [];
  let cursor = 0;
  ARRAY_RE.lastIndex = 0;

  for (let match = ARRAY_RE.exec(safe); match; match = ARRAY_RE.exec(safe)) {
    if (match.index > cursor) nodes.push({ type: 'rich', value: safe.slice(cursor, match.index) });
    const rows = parseArrayRows(match[1]);
    if (rows.length > 0) {
      nodes.push({ type: 'table', rows });
    } else {
      nodes.push({ type: 'rich', value: match[0] });
    }
    cursor = match.index + match[0].length;
  }

  if (cursor < safe.length) nodes.push({ type: 'rich', value: safe.slice(cursor) });
  if (nodes.length === 0) nodes.push({ type: 'rich', value: safe });
  return nodes;
}

// Convert step-heading markers into styled headings. A line beginning with
// `## ` (markdown-style) becomes a bold, coloured block heading, letting
// authors write longer, step-by-step explanations. The heading text is
// HTML-escaped (it's plain prose, not math/markup); the `<strong>` tag and its
// class survive DOMPurify, and `.explanation-step` in index.css colours it.
// Runs BEFORE the math auto-wrap so the emitted `<` tags don't get treated as
// math, and BEFORE sanitize so the markup is validated like all other content.
function formatStepHeadings(content: string): string {
  return content.replace(/^[ \t]*##[ \t]+(.+?)[ \t]*$/gm, (_m, heading: string) => {
    return `<strong class="explanation-step">${escapeHtml(heading)}</strong>`;
  });
}

// Lightweight Markdown for explanations: **bold**, *italic*, `- ` bullet lists,
// and `1.` numbered lists. Parsed OUTSIDE math — $...$ / $$...$$ segments are
// swapped for placeholders first and restored last, so subscripts (x_1),
// products (2 * 3), etc. inside math are never touched. Emits only tags
// DOMPurify already allows (strong, em, ul, ol, li). Runs AFTER step headings
// (so a `## ` line is already a <strong> and won't be seen as list/emphasis)
// and BEFORE the math auto-wrap and sanitize.
function formatMarkdown(content: string): string {
  // 1. Protect math segments ($$...$$ first, then $...$).
  const math: string[] = [];
  const stash = (m: string) => {
    math.push(m);
    return `@@LATEX_MATH_${math.length - 1}@@`;
  };
  let s = content
    .replace(/\$\$[^$]*\$\$/g, stash)
    .replace(/\$[^$\n]*\$/g, stash);

  // 2. Line-based lists. Group consecutive `- ` (bullets) or `1.` (numbered)
  //    lines into a single <ul>/<ol>. A blank line or any other line ends it.
  const lines = s.split('\n');
  const out: string[] = [];
  let listType: 'ul' | 'ol' | null = null;
  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };
  for (const line of lines) {
    const bullet = /^[ \t]*-[ \t]+(.+)$/.exec(line);
    const numbered = /^[ \t]*\d+\.[ \t]+(.+)$/.exec(line);
    if (bullet) {
      if (listType !== 'ul') { closeList(); out.push('<ul>'); listType = 'ul'; }
      out.push(`<li>${bullet[1]}</li>`);
    } else if (numbered) {
      if (listType !== 'ol') { closeList(); out.push('<ol>'); listType = 'ol'; }
      out.push(`<li>${numbered[1]}</li>`);
    } else {
      closeList();
      out.push(line);
    }
  }
  closeList();
  s = out.join('\n');

  // 3. Inline emphasis. Bold (**) before italic (*) so ** isn't read as two *.
  //    Non-greedy, no line breaks inside, and italic requires a non-space next
  //    to the * so it doesn't grab stray asterisks or the '- ' we didn't touch.
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '<em>$1</em>');

  // 4. Restore math.
  s = s.replace(/@@LATEX_MATH_(\d+)@@/g, (_, i) => math[Number(i)]);
  return s;
}

// Clean up malformed HTML tables (e.g. a stray leading <br> in every cell and
// empty filler rows) that some imported match-list questions contain.
function cleanHtmlTables(content: string): string {
  if (!content.includes('<table')) return content;
  let s = content;
  // Drop a leading <br> (and surrounding whitespace) at the start of any cell.
  s = s.replace(/(<t[dh][^>]*>)\s*(?:<br\s*\/?>\s*)+/gi, '$1');
  // Remove rows whose cells are all empty/whitespace.
  s = s.replace(/<tr[^>]*>(?:\s*<t[dh][^>]*>\s*<\/t[dh]>\s*)+<\/tr>/gi, '');
  return s;
}

function RichContent({ content }: { content: string }) {
  const containerRef = useRef<HTMLElement>(null);
  const processedContent = useMemo(() => {
    let result = formatStepHeadings(content);
    result = formatMarkdown(result);
    result = cleanHtmlTables(result);
    if (result.includes('<table')) result = `<div class="table-wrapper">${result}</div>`;
    return String(DOMPurify.sanitize(result, SANITIZE_CONFIG));
  }, [content]);
  const hasBlockMarkup = /<(?:div|ol|p|table|ul)\b/i.test(processedContent);
  const Element = hasBlockMarkup ? 'div' : 'span';

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
        { left: '\\(', right: '\\)', display: false },
        { left: '\\[', right: '\\]', display: true },
      ],
      throwOnError: false,
    });

    // Wrap inline matrices/arrays (`.mtable`) or any single indivisible `.base`
    // atom wider than the container in a horizontal scroll wrapper so wide math
    // never overflows off-screen or breaks internal LaTeX layout.
    const maxWidth = el.clientWidth;
    const inlineKatexNodes = el.querySelectorAll('.katex');
    inlineKatexNodes.forEach((node) => {
      if (node.closest('.katex-display') || node.parentElement?.classList.contains('katex-inline-scroll')) {
        return;
      }
      const hasMatrix = Boolean(node.querySelector('.mtable'));
      const hasOverflowingAtom =
        maxWidth > 0 &&
        Array.from(node.querySelectorAll('.base')).some(
          (base) => (base as HTMLElement).getBoundingClientRect().width > maxWidth - 4,
        );
      if (hasMatrix || hasOverflowingAtom) {
        const wrapper = document.createElement('span');
        wrapper.className = 'katex-inline-scroll';
        node.parentNode?.insertBefore(wrapper, node);
        wrapper.appendChild(node);
      }
    });
  }, [processedContent]);

  return (
    <Element
      ref={containerRef as React.RefObject<HTMLDivElement & HTMLSpanElement>}
      dangerouslySetInnerHTML={{ __html: processedContent }}
    />
  );
}

function InlineKatex({ math }: { math: string }) {
  const html = useMemo(() => {
    try {
      return katex.renderToString(math, { throwOnError: false, displayMode: false });
    } catch {
      return null;
    }
  }, [math]);

  if (!html) return <span>{math}</span>;
  return <span dangerouslySetInnerHTML={{ __html: html }} />;
}

function CellContent({ nodes }: { nodes: InlineNode[] }) {
  return (
    <>
      {nodes.map((node, index) => node.type === 'text'
        ? node.value
        : <InlineKatex key={index} math={node.value} />)}
    </>
  );
}

function MatchListTable({ rows }: { rows: ArrayRow[] }) {
  const firstBodyRow = rows.findIndex((row) => !row.isHeader);
  const headerRows = firstBodyRow < 0 ? rows : rows.slice(0, firstBodyRow);
  const bodyRows = firstBodyRow < 0 ? [] : rows.slice(firstBodyRow);

  return (
    <div className="table-wrapper">
      <table className="match-list-table">
        {headerRows.length > 0 && (
          <thead>
            {headerRows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.cells.map((cell, cellIndex) => (
                  <th key={cellIndex}><CellContent nodes={cell.nodes} /></th>
                ))}
              </tr>
            ))}
          </thead>
        )}
        {bodyRows.length > 0 && (
          <tbody>
            {bodyRows.map((row, rowIndex) => (
              <tr key={rowIndex}>
                {row.cells.map((cell, cellIndex) => (
                  <td key={cellIndex}><CellContent nodes={cell.nodes} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        )}
      </table>
    </div>
  );
}

export default function LatexRenderer({ content, className = '', as: Component = 'div' }: LatexRendererProps) {
  const safeContent = typeof content === 'string' ? content : '';
  const nodes = useMemo(() => parseContent(safeContent), [safeContent]);

  return (
    <Component className={`prose-content whitespace-pre-wrap ${className}`}>
      {nodes.map((node, index) => node.type === 'rich'
        ? <RichContent key={index} content={node.value} />
        : <MatchListTable key={index} rows={node.rows} />)}
    </Component>
  );
}
