/**
 * Client-side math / formula / table linting & safe auto-wrapping helper
 * for the SquadPrep Contribute JSON validator.
 *
 * Ensures LaTeX commands, mathematical expressions, science formulas (subscripts /
 * superscripts / arrows), special symbols, and Markdown pipe tables are properly
 * wrapped in `$ ... $` (or `$\begin{array}...\end{array}$` for tables) so
 * `LatexRenderer.tsx` renders them cleanly with KaTeX.
 */

const LATEX_ENV_RE =
  /\\begin\{(array|matrix|pmatrix|bmatrix|vmatrix|cases|aligned)\}[\s\S]*?\\end\{\1\}/g;

// Common LaTeX math, science, geometry, logic, and reasoning symbol commands
const LATEX_COMMAND_NAMES = [
  'frac', 'dfrac', 'tfrac', 'sqrt', 'cbrt',
  'times', 'div', 'pm', 'mp', 'cdot', 'ast', 'star', 'circ', 'degree',
  'neq', 'ne', 'le', 'leq', 'ge', 'geq', 'approx', 'equiv', 'propto', 'sim', 'cong',
  'infty', 'pi', 'theta', 'alpha', 'beta', 'gamma', 'delta', 'Delta', 'epsilon',
  'lambda', 'mu', 'nu', 'rho', 'sigma', 'Sigma', 'tau', 'phi', 'Phi', 'psi', 'omega', 'Omega',
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc', 'arcsin', 'arccos', 'arctan', 'log', 'ln', 'exp',
  'sum', 'prod', 'int', 'lim', 'partial', 'nabla',
  'angle', 'measuredangle', 'triangle', 'perp', 'parallel', 'therefore', 'because',
  'rightarrow', 'leftarrow', 'leftrightarrow', 'Rightarrow', 'Leftarrow', 'Leftrightarrow',
  'rightleftharpoons', 'to', 'mapsto',
  'text', 'textbf', 'mathrm', 'mathbf', 'mathit', 'vec', 'bar', 'hat', 'tilde',
  'overline', 'underline', 'binom', 'choose', 'left', 'right',
  'oplus', 'otimes', 'odot', 'bullet', 'cup', 'cap', 'subset', 'subseteq', 'supset',
  'in', 'notin', 'emptyset', 'forall', 'exists', 'neg', 'land', 'lor',
].join('|');

const RAW_LATEX_CMD_RE = new RegExp(`\\\\(?:${LATEX_COMMAND_NAMES})(?![A-Za-z])`);

// Exponent patterns outside math: x^2, 10^{-3}, 45^\circ, (a+b)^2, cm^2, Fe^{3+}, OH^-
const UNWRAPPED_SUP_RE =
  /(?:[A-Za-z0-9)\]}])\^(?:\{[^{}]+\}|\\(?:circ|degree)|[+-]?\d+[+-]?|[+-]|[a-zA-Z])/;

// Subscript patterns outside math (strictly avoids snake_case like pyq_afcat or question_1):
// Matches H_2, 2H_2O, CO_2, SO_4, a_1, x_{n+1}, Ca(OH)_2
const UNWRAPPED_SUB_RE =
  /(?<![a-z_])(?:[A-Z][a-z]?|[a-z]|\))_(?:\{[^{}]+\}|\d+|[a-z](?![a-z0-9_]))/;

// Markdown pipe table: header line with pipes + separator line like |---|---|
const MARKDOWN_TABLE_BLOCK_RE =
  /(?:^|\n)([ \t]*\|[^\n]+\|[ \t]*\n[ \t]*\|[ \t]*:?-{2,}:?[ \t]*(?:\|[ \t]*:?-{2,}:?[ \t]*)+\|[ \t]*(?:\n[ \t]*\|[^\n]+\|[ \t]*)+)/g;

/**
 * Splits a string into protected segments (existing math blocks & URLs) and
 * unprotected plain-text segments.
 */
function splitProtectedSegments(text: string): Array<{ text: string; protected: boolean }> {
  const segments: Array<{ text: string; protected: boolean }> = [];
  // Match already-wrapped \begin{array|matrix|...}...\end{...} blocks FIRST so
  // any inner `$...$` inside table cells can never prematurely close the outer `$`.
  const tokenRe =
    /\${1,2}[ \t]*\\begin\{(array|matrix|pmatrix|bmatrix|vmatrix|cases|aligned)\}[\s\S]*?\\end\{\1\}[ \t]*\${1,2}|\$\$[\s\S]*?\$\$|\$(?!\s)(?:\\.|[^$\\\n])+(?<!\s)\$|\\\[[\s\S]*?\\\]|\\\([\s\S]*?\\\)|https?:\/\/\S+|\/question-images\/\S+/g;

  let cursor = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > cursor) {
      segments.push({ text: text.slice(cursor, match.index), protected: false });
    }
    segments.push({ text: match[0], protected: true });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor), protected: false });
  }
  return segments;
}

/**
 * Returns true if the given string contains unwrapped LaTeX commands,
 * unwrapped math/science exponents or subscripts, unwrapped LaTeX array/matrix
 * environments, or Markdown pipe tables that need `$ ... $` wrapping.
 */
export function hasUnwrappedMath(text: string | null | undefined): boolean {
  if (!text || typeof text !== 'string') return false;
  const trimmed = text.trim();
  if (!trimmed) return false;

  const segments = splitProtectedSegments(trimmed);
  for (const seg of segments) {
    if (seg.protected) continue;
    const chunk = seg.text;
    if (!chunk.trim()) continue;

    LATEX_ENV_RE.lastIndex = 0;
    if (LATEX_ENV_RE.test(chunk)) return true;

    MARKDOWN_TABLE_BLOCK_RE.lastIndex = 0;
    if (MARKDOWN_TABLE_BLOCK_RE.test(chunk)) return true;

    if (RAW_LATEX_CMD_RE.test(chunk)) return true;
    if (UNWRAPPED_SUP_RE.test(chunk)) return true;
    if (UNWRAPPED_SUB_RE.test(chunk)) return true;
  }

  return false;
}

/**
 * Formats a Markdown pipe table cell for `$\begin{array}...\end{array}$` so
 * `LatexRenderer.tsx` renders plain text cleanly while rendering math with KaTeX.
 * Never emits nested `$` signs inside the array cell because `LatexRenderer`
 * already treats anything outside `\text{...}` / `\textbf{...}` as math.
 */
function formatArrayTableCell(rawCell: string, isHeader: boolean): string {
  const cell = rawCell.trim();
  if (!cell) return '';

  const cmd = isHeader ? '\\textbf' : '\\text';
  // First normalize any inline unwrapped math into temporary $...$ spans so we
  // cleanly separate math spans from plain prose, then strip the `$` wrappers
  // so the array block only has a single outer `$ ... $`.
  const normalized = autoWrapUnwrappedMath(cell);
  const parts = normalized.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+\$)/g).filter(Boolean);

  return parts
    .map((part) => {
      if (part.startsWith('$$') && part.endsWith('$$') && part.length >= 4) {
        return part.slice(2, -2).trim();
      }
      if (part.startsWith('$') && part.endsWith('$') && part.length >= 2) {
        return part.slice(1, -1).trim();
      }
      const escaped = part.replace(/([%&_#{}])/g, '\\$1');
      return escaped.trim() ? `${cmd}{${escaped}}` : '';
    })
    .filter(Boolean)
    .join(' ')
    .trim();
}

function convertMarkdownTablesToLatexArray(text: string): string {
  MARKDOWN_TABLE_BLOCK_RE.lastIndex = 0;
  return text.replace(MARKDOWN_TABLE_BLOCK_RE, (fullMatch, tableBlock: string) => {
    const leadingNewline = fullMatch.startsWith('\n') ? '\n' : '';
    const lines = tableBlock
      .trim()
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length < 3) return fullMatch;

    const parseRow = (line: string) =>
      line
        .replace(/^\|/, '')
        .replace(/\|$/, '')
        .split('|')
        .map((c) => c.trim());

    const headerCells = parseRow(lines[0]);
    const colCount = headerCells.length;
    if (colCount < 2) return fullMatch;

    const colSpec = `|${Array(colCount).fill('l').join('|')}|`;
    const bodyLines = lines.slice(2);

    const formattedHeader = headerCells.map((c) => formatArrayTableCell(c, true)).join(' & ');
    const formattedBody = bodyLines
      .map((line) => {
        const cells = parseRow(line);
        const padded = Array.from({ length: colCount }, (_, i) =>
          formatArrayTableCell(cells[i] ?? '', false),
        );
        return `${padded.join(' & ')} \\\\`;
      })
      .join(' ');

    return `${leadingNewline}$\\begin{array}{${colSpec}} \\hline ${formattedHeader} \\\\ \\hline ${formattedBody} \\hline \\end{array}$`;
  });
}

/**
 * Checks whether a whitespace-separated token looks like a raw math/science/symbol
 * token that should be wrapped inside `$ ... $`.
 */
function isMathTriggerToken(token: string): boolean {
  if (!token) return false;
  if (RAW_LATEX_CMD_RE.test(token)) return true;
  if (UNWRAPPED_SUP_RE.test(token)) return true;
  if (UNWRAPPED_SUB_RE.test(token)) return true;
  return false;
}

/**
 * Checks whether a neighboring token can safely extend an active math expression
 * (e.g. `+`, `=`, `3`, `2x`, `(a+b)`, `0`, `<`, `>`), without swallowing English prose.
 */
function isMathContinuationToken(token: string): boolean {
  const clean = token.replace(/^[([]+|[)\],.;:?!]+$/g, '');
  if (!clean) return false;
  if (isMathTriggerToken(clean)) return true;
  // Pure math operators / relations
  if (/^[+\-*/=<>±×÷≠≤≥≈∝→←↔:]+$/.test(clean)) return true;
  // Numbers, simple algebraic terms like 2x, 3y, -5, 4/5, (x+1), a, b, x, y, n
  if (/^[+-]?\d+(?:\.\d+)?(?:\/\d+)?[a-zA-Z]?$/.test(clean)) return true;
  if (/^[a-zA-Z][+-]\d+$/.test(clean)) return true;
  // Single variable letters (avoid swallowing English "a" or "I" unless preceded by operator)
  if (/^[b-hj-zB-HJ-Z]$/.test(clean)) return true;
  // Simple parenthesized math like (x+y), (2n-1)
  if (/^\([A-Za-z0-9+\-*/=^_{}\\]+\)$/.test(clean)) return true;
  return false;
}

/**
 * Wraps raw LaTeX commands, math expressions, and science formulas in an
 * unprotected plain-text segment with `$ ... $` without touching English words.
 */
function autoWrapInlineMathInPlainText(plain: string): string {
  if (!plain.trim()) return plain;

  // Quick bailout if nothing in this segment triggers math detection
  if (
    !RAW_LATEX_CMD_RE.test(plain) &&
    !UNWRAPPED_SUP_RE.test(plain) &&
    !UNWRAPPED_SUB_RE.test(plain)
  ) {
    return plain;
  }

  // Process line-by-line so newlines stay intact
  return plain
    .split('\n')
    .map((line) => {
      if (
        !RAW_LATEX_CMD_RE.test(line) &&
        !UNWRAPPED_SUP_RE.test(line) &&
        !UNWRAPPED_SUB_RE.test(line)
      ) {
        return line;
      }

      // Tokenize keeping whitespace separators intact
      const parts = line.split(/(\s+)/);
      // Word indices are even indices (0, 2, 4, ...)
      const wordIndices: number[] = [];
      for (let i = 0; i < parts.length; i += 2) {
        if (parts[i].length > 0) wordIndices.push(i);
      }

      const wrappedFlags = new Array<boolean>(parts.length).fill(false);

      for (let wi = 0; wi < wordIndices.length; wi += 1) {
        const idx = wordIndices[wi];
        if (!isMathTriggerToken(parts[idx])) continue;

        let startWi = wi;
        let endWi = wi;

        // Expand left across contiguous math terms/operators (e.g., "2 + \frac{1}{2}" or "y = x^2")
        while (startWi > 0) {
          const prevToken = parts[wordIndices[startWi - 1]];
          // Don't cross sentence punctuation
          if (/[.,;:?!]$/.test(prevToken)) break;
          if (isMathContinuationToken(prevToken)) {
            startWi -= 1;
          } else {
            break;
          }
        }

        // Expand right across contiguous math terms/operators (e.g., "x^2 + 3x - 5 = 0", "\angle ABC = 60^\circ")
        while (endWi < wordIndices.length - 1) {
          const curToken = parts[wordIndices[endWi]];
          if (/[.,;:?!]$/.test(curToken)) break;
          const nextToken = parts[wordIndices[endWi + 1]];
          const cleanNext = nextToken.replace(/^[([]+|[)\],.;:?!]+$/g, '');
          const isGeometryLabel =
            /\\(?:angle|measuredangle|triangle|overline|vec)\b/.test(curToken) &&
            /^[A-Z]{2,4}$/.test(cleanNext);
          if (isGeometryLabel || isMathContinuationToken(nextToken)) {
            endWi += 1;
          } else {
            break;
          }
        }

        for (let k = startWi; k <= endWi; k += 1) {
          wrappedFlags[wordIndices[k]] = true;
        }
        wi = endWi;
      }

      // Rebuild line, wrapping each contiguous run of flagged words in `$ ... $`
      let out = '';
      let i = 0;
      while (i < parts.length) {
        if (i % 2 === 0 && wrappedFlags[i]) {
          // Find end of contiguous flagged run
          let runEnd = i;
          while (runEnd + 2 < parts.length && wrappedFlags[runEnd + 2]) {
            runEnd += 2;
          }
          const rawSpan = parts.slice(i, runEnd + 1).join('');

          // Strip leading/trailing sentence punctuation outside `$ ... $`
          const leadMatch = /^([("'“‘[]+)/.exec(rawSpan);
          let lead = '';
          let body = rawSpan;
          if (leadMatch) {
            // Keep '(' if it's balanced inside the math span, e.g. (a+b)^2
            const candidateLead = leadMatch[1];
            if (candidateLead === '(' && body.includes(')')) {
              lead = '';
            } else {
              lead = candidateLead;
              body = body.slice(lead.length);
            }
          }

          let trail = '';
          const trailMatch = /([.,;:?!"'”’]+)$/.exec(body);
          if (trailMatch) {
            trail = trailMatch[1];
            body = body.slice(0, -trail.length);
          }

          // Balance a trailing unmatched ')' outside math if '(' wasn't inside body
          if (body.endsWith(')') && (body.match(/\(/g)?.length ?? 0) < (body.match(/\)/g)?.length ?? 0)) {
            trail = ')' + trail;
            body = body.slice(0, -1);
          }

          out += body.trim() ? `${lead}$${body}$${trail}` : rawSpan;
          i = runEnd + 1;
        } else {
          out += parts[i];
          i += 1;
        }
      }

      return out;
    })
    .join('\n');
}

/**
 * Safely wraps unwrapped LaTeX equations, science formulas, special symbols,
 * `\begin{array}...\end{array}` blocks, and Markdown pipe tables in `$ ... $`.
 * Already-wrapped `$ ... $` and `$$ ... $$` blocks are preserved untouched.
 */
export function autoWrapUnwrappedMath(text: string): string {
  if (!text || typeof text !== 'string') return text;

  // 1. Normalize \[...\] -> $$...$$ and \(...\) -> $...$
  let normalized = text
    .replace(/\\\[([\s\S]*?)\\\]/g, (_m, inner: string) => `$$${inner.trim()}$$`)
    .replace(/\\\(([\s\S]*?)\\\)/g, (_m, inner: string) => `$${inner.trim()}$`);

  // 2. Process only unprotected segments (leaving existing $...$, $$...$$, URLs untouched)
  const segments = splitProtectedSegments(normalized);
  normalized = segments
    .map((seg) => {
      if (seg.protected) return seg.text;

      // 2a. Wrap unwrapped \begin{array|matrix|...}...\end{...} blocks first
      const envPlaceholders: string[] = [];
      LATEX_ENV_RE.lastIndex = 0;
      let chunk = seg.text.replace(LATEX_ENV_RE, (envMatch) => {
        envPlaceholders.push(`$${envMatch.trim()}$`);
        return `\uE000ENV${envPlaceholders.length - 1}\uE001`;
      });

      // 2b. Convert Markdown pipe tables into $\begin{array}...\end{array}$
      const tablePlaceholders: string[] = [];
      chunk = convertMarkdownTablesToLatexArray(chunk).replace(
        /\$\\begin\{array\}[\s\S]*?\\end\{array\}\$/g,
        (tblMatch) => {
          tablePlaceholders.push(tblMatch);
          return `\uE000TBL${tablePlaceholders.length - 1}\uE001`;
        },
      );

      // 2c. Wrap remaining inline LaTeX commands, equations, formulas & symbols
      chunk = autoWrapInlineMathInPlainText(chunk);

      // Restore placeholders
      chunk = chunk
        .replace(/\uE000TBL(\d+)\uE001/g, (_m, i: string) => tablePlaceholders[Number(i)])
        .replace(/\uE000ENV(\d+)\uE001/g, (_m, i: string) => envPlaceholders[Number(i)]);

      return chunk;
    })
    .join('');

  return normalized;
}
