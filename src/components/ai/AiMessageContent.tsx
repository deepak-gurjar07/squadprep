import { useEffect, useMemo, useRef } from 'react';
import renderMathInElement from 'katex/dist/contrib/auto-render';
import 'katex/dist/katex.min.css';
import DOMPurify, { type Config as DOMPurifyConfig } from 'dompurify';

const CHAT_SANITIZE_CONFIG: DOMPurifyConfig = {
  ALLOWED_TAGS: [
    'p', 'br', 'strong', 'b', 'em', 'i', 'code', 'pre',
    'h3', 'h4', 'ul', 'ol', 'li', 'blockquote', 'hr',
    'table', 'thead', 'tbody', 'tr', 'th', 'td', 'div', 'span',
  ],
  ALLOWED_ATTR: ['class'],
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Formats inline markdown (**bold**, *italic*, `code`) on a single line while
 * keeping KaTeX math segments untouched.
 */
function formatInline(raw: string): string {
  const tokens: string[] = [];
  const stash = (value: string) => {
    tokens.push(value);
    return `@@CHAT_TOK_${tokens.length - 1}@@`;
  };

  // Protect display math, inline math, \(...\), \[...\], and `inline code` first.
  let s = raw
    .replace(/\$\$[\s\S]*?\$\$/g, (m) => stash(escapeHtml(m)))
    .replace(/\\\[[\s\S]*?\\\]/g, (m) => stash(escapeHtml(m)))
    .replace(/\\\([\s\S]*?\\\)/g, (m) => stash(escapeHtml(m)))
    .replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (m) => stash(escapeHtml(m)))
    .replace(/`([^`\n]+)`/g, (_, code: string) => stash(`<code>${escapeHtml(code)}</code>`));

  s = escapeHtml(s);
  s = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/__([^_\n]+?)__/g, '<strong>$1</strong>');
  s = s.replace(/\*(?!\s)([^*\n]+?)(?<!\s)\*/g, '<em>$1</em>');

  return s.replace(/@@CHAT_TOK_(\d+)@@/g, (_, idx) => tokens[Number(idx)] ?? '');
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?[\s:-]+\|[\s|:-]*$/.test(line) && line.includes('-');
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

/**
 * Converts an LLM markdown + LaTeX response into clean semantic HTML blocks
 * (<p>, <ul>, <ol>, <h3>, <table>, etc.) without relying on `whitespace-pre-wrap`,
 * eliminating awkward double gaps after sentences and list items.
 */
function markdownToChatHtml(rawContent: string): string {
  const normalized = (rawContent || '').replace(/\r\n?/g, '\n').trim();
  if (!normalized) return '';

  // Protect multi-line $$...$$ or \[...\] blocks so they aren't split into paragraphs.
  const blockMath: string[] = [];
  const withPlaceholders = normalized
    .replace(/\$\$([\s\S]*?)\$\$/g, (m) => {
      blockMath.push(m);
      return `\n@@BLOCK_MATH_${blockMath.length - 1}@@\n`;
    })
    .replace(/\\\[([\s\S]*?)\\\]/g, (m) => {
      blockMath.push(m);
      return `\n@@BLOCK_MATH_${blockMath.length - 1}@@\n`;
    });

  const lines = withPlaceholders.split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Standalone display math block
    const mathMatch = /^@@BLOCK_MATH_(\d+)@@$/.exec(trimmed);
    if (mathMatch) {
      const mathSrc = blockMath[Number(mathMatch[1])] ?? '';
      html.push(`<div class="ai-math-block">${escapeHtml(mathSrc)}</div>`);
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1; // skip closing fence
      html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    // Horizontal rule
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      html.push('<hr />');
      i += 1;
      continue;
    }

    // Headings (# / ## / ### / ####)
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length <= 2 ? 'h3' : 'h4';
      html.push(`<${level}>${formatInline(headingMatch[2].trim())}</${level}>`);
      i += 1;
      continue;
    }

    // Markdown table
    if (line.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const headerCells = splitTableRow(line);
      i += 2; // skip header + separator
      const bodyRows: string[][] = [];
      while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
        bodyRows.push(splitTableRow(lines[i]));
        i += 1;
      }
      const thead = `<thead><tr>${headerCells
        .map((c) => `<th>${formatInline(c)}</th>`)
        .join('')}</tr></thead>`;
      const tbody =
        bodyRows.length > 0
          ? `<tbody>${bodyRows
              .map((row) => `<tr>${row.map((c) => `<td>${formatInline(c)}</td>`).join('')}</tr>`)
              .join('')}</tbody>`
          : '';
      html.push(`<div class="ai-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      html.push(`<blockquote>${quoteLines.map((l) => formatInline(l)).join('<br />')}</blockquote>`);
      continue;
    }

    // Unordered list (- or * or •)
    if (/^[ \t]*[-*•][ \t]+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^[ \t]*[-*•][ \t]+(.+)$/.exec(lines[i]);
        if (m) {
          items.push(m[1].trim());
          i += 1;
        } else if (lines[i].trim() && /^[ \t]{2,}\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
          i += 1;
        } else {
          break;
        }
      }
      html.push(`<ul>${items.map((item) => `<li>${formatInline(item)}</li>`).join('')}</ul>`);
      continue;
    }

    // Ordered list (1. or 1))
    if (/^[ \t]*\d+[.)][ \t]+/.test(line)) {
      const items: string[] = [];
      while (i < lines.length) {
        const m = /^[ \t]*\d+[.)][ \t]+(.+)$/.exec(lines[i]);
        if (m) {
          items.push(m[1].trim());
          i += 1;
        } else if (lines[i].trim() && /^[ \t]{2,}\S/.test(lines[i]) && items.length > 0) {
          items[items.length - 1] += ` ${lines[i].trim()}`;
          i += 1;
        } else {
          break;
        }
      }
      html.push(`<ol>${items.map((item) => `<li>${formatInline(item)}</li>`).join('')}</ol>`);
      continue;
    }

    // Paragraph: collect contiguous normal text lines until a blank line or block starter
    const paraLines: string[] = [];
    while (i < lines.length) {
      const cur = lines[i];
      const curTrim = cur.trim();
      if (
        !curTrim ||
        /^@@BLOCK_MATH_\d+@@$/.test(curTrim) ||
        curTrim.startsWith('```') ||
        /^(?:-{3,}|\*{3,}|_{3,})$/.test(curTrim) ||
        /^#{1,4}\s+/.test(curTrim) ||
        /^>\s?/.test(curTrim) ||
        /^[ \t]*[-*•][ \t]+/.test(cur) ||
        /^[ \t]*\d+[.)][ \t]+/.test(cur) ||
        (cur.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
      ) {
        break;
      }
      paraLines.push(curTrim);
      i += 1;
    }
    if (paraLines.length > 0) {
      html.push(`<p>${paraLines.map((l) => formatInline(l)).join('<br />')}</p>`);
    }
  }

  // Restore any inline occurrences of block math tokens (defensive)
  return html.join('').replace(/@@BLOCK_MATH_(\d+)@@/g, (_, idx) => escapeHtml(blockMath[Number(idx)] ?? ''));
}

interface AiMessageContentProps {
  content: string;
  className?: string;
}

export default function AiMessageContent({ content, className = '' }: AiMessageContentProps) {
  const containerRef = useRef<HTMLDivElement>(null);

  const sanitizedHtml = useMemo(() => {
    const rawHtml = markdownToChatHtml(content);
    return String(DOMPurify.sanitize(rawHtml, CHAT_SANITIZE_CONFIG));
  }, [content]);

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

    const maxWidth = el.clientWidth;
    el.querySelectorAll('.katex').forEach((node) => {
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
  }, [sanitizedHtml]);

  return (
    <div
      ref={containerRef}
      className={`ai-chat-prose ${className}`}
      dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
    />
  );
}
