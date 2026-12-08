/**
 * Resilient JSON repair utilities for AI-extracted question batches.
 *
 * AI models frequently emit valid LaTeX inside JSON strings using single
 * backslashes (e.g. "\sqrt{2}", "\frac{1}{2}", "\theta", "\underline{x}",
 * "\\\hline") or raw newlines/trailing commas, causing standard JSON.parse()
 * to fail with "Bad escaped character in JSON" or silently turn "\frac" into
 * a form-feed control character.
 *
 * This character-by-character JSON string scanner repairs illegal escape
 * sequences, LaTeX-vs-JSON escape collisions (\f, \b, \t, \r, \n, \u),
 * raw control characters inside strings, trailing commas, and stray prose/fences
 * without breaking already-escaped sequences (\\, \", \/, \uXXXX, or real \n).
 */

const LATEX_T_COMMANDS =
  /^(?:text|textbf|textit|textrm|texttt|textsf|textsc|tfrac|theta|Theta|times|tan|tanh|tau|to|top|triangle|triangledown|therefore|tilde|tiny|tt|thickapprox|thicksim)(?![a-zA-Z])/;

const LATEX_R_COMMANDS =
  /^(?:right|rightarrow|Rightarrow|rightleftharpoons|rightharpoonup|rightharpoondown|rho|rceil|rfloor|rangle|rm|rvert|rVert|ring|root)(?![a-zA-Z])/;

const LATEX_N_COMMANDS =
  /^(?:neq|ne|notin|nu|nabla|natural|neg|newline|nless|ngtr|nleq|ngeq|ni|not|normalsize|nparallel|nmid|nsim|nsubseteq)(?![a-zA-Z])/;

const FOUR_HEX_RE = /^[0-9a-fA-F]{4}$/;

export function stripMarkdownCodeFences(text: string): string {
  let cleaned = text.replace(/^\uFEFF/, '').trim();
  if (!cleaned) return '';

  if (cleaned.includes('```')) {
    cleaned = cleaned
      .replace(/```(?:json|JSON)?\s*\n?/g, '\n')
      .replace(/```/g, '\n')
      .trim();
  }

  // If the AI added short prose before/after the JSON payload, trim to outer delimiters
  const firstBracket = cleaned.indexOf('[');
  const firstBrace = cleaned.indexOf('{');
  const firstStart =
    firstBracket === -1
      ? firstBrace
      : firstBrace === -1
        ? firstBracket
        : Math.min(firstBracket, firstBrace);

  const lastBracket = cleaned.lastIndexOf(']');
  const lastBrace = cleaned.lastIndexOf('}');
  const lastEnd = Math.max(lastBracket, lastBrace);

  if (firstStart > 0 && lastEnd > firstStart) {
    cleaned = cleaned.slice(firstStart, lastEnd + 1).trim();
  } else if (firstStart === 0 && lastEnd > 0 && lastEnd < cleaned.length - 1) {
    cleaned = cleaned.slice(0, lastEnd + 1).trim();
  }

  return cleaned;
}

/**
 * Character-by-character repair of AI-generated JSON strings:
 * - Fixes all illegal JSON backslash escapes (\s, \c, \h, \d, \p, \, , \{, etc.)
 * - Fixes invalid \u escapes that aren't followed by 4 hex digits (\underline, \uparrow, etc.)
 * - Fixes \f and \b inside strings (always LaTeX like \frac, \begin, \beta in question banks)
 * - Fixes \t, \r, \n when immediately followed by an exact LaTeX command (\theta, \times, \right, \neq)
 *   while preserving legitimate JSON \n newlines and \t tabs
 * - Fixes odd-length backslash runs like \\\hline cleanly (consumed left-to-right in pairs)
 * - Escapes raw literal newlines/tabs/control chars inside quoted strings
 * - Removes trailing commas before } or ] outside strings
 */
export function repairAiJson(input: string): string {
  const cleaned = stripMarkdownCodeFences(input);
  if (!cleaned) return '';

  let out = '';
  let inString = false;
  let i = 0;
  const len = cleaned.length;

  while (i < len) {
    const ch = cleaned[i];

    if (!inString) {
      if (ch === '"') {
        inString = true;
        out += ch;
        i += 1;
        continue;
      }

      // Skip trailing commas immediately before } or ]
      if (ch === ',') {
        let j = i + 1;
        while (j < len && /\s/.test(cleaned[j])) j += 1;
        if (j < len && (cleaned[j] === '}' || cleaned[j] === ']')) {
          i += 1;
          continue;
        }
      }

      out += ch;
      i += 1;
      continue;
    }

    // Inside a JSON string literal
    if (ch === '"') {
      inString = false;
      out += ch;
      i += 1;
      continue;
    }

    if (ch === '\r') {
      if (cleaned[i + 1] === '\n') {
        out += '\\n';
        i += 2;
      } else {
        out += '\\n';
        i += 1;
      }
      continue;
    }

    if (ch === '\n') {
      out += '\\n';
      i += 1;
      continue;
    }

    if (ch === '\t') {
      out += '\\t';
      i += 1;
      continue;
    }

    if (ch === '\\') {
      const next = cleaned[i + 1];
      if (next === undefined) {
        out += '\\\\';
        i += 1;
        continue;
      }

      if (next === '\\') {
        // Consume valid escaped backslash pair cleanly so a 3rd backslash (e.g. \\\hline)
        // is inspected fresh on the next iteration
        out += '\\\\';
        i += 2;
        continue;
      }

      if (next === '"' || next === '/') {
        out += '\\' + next;
        i += 2;
        continue;
      }

      if (next === 'u') {
        const hex = cleaned.slice(i + 2, i + 6);
        if (FOUR_HEX_RE.test(hex)) {
          out += '\\u' + hex;
          i += 6;
        } else {
          // e.g. \underline, \uparrow, \upsilon, \underbrace
          out += '\\\\u';
          i += 2;
        }
        continue;
      }

      if (next === 'f' || next === 'b') {
        // Form-feed (\f) and backspace (\b) never belong in question text;
        // they are always unescaped LaTeX (\frac, \forall, \begin, \beta, \bar, \big, \binom).
        out += '\\\\' + next;
        i += 2;
        continue;
      }

      if (next === 't') {
        if (LATEX_T_COMMANDS.test(cleaned.slice(i + 1))) {
          out += '\\\\t';
        } else {
          out += '\\t';
        }
        i += 2;
        continue;
      }

      if (next === 'r') {
        if (LATEX_R_COMMANDS.test(cleaned.slice(i + 1))) {
          out += '\\\\r';
        } else {
          out += '\\r';
        }
        i += 2;
        continue;
      }

      if (next === 'n') {
        if (LATEX_N_COMMANDS.test(cleaned.slice(i + 1))) {
          out += '\\\\n';
        } else {
          out += '\\n';
        }
        i += 2;
        continue;
      }

      // Any other character after '\' is an illegal JSON escape (e.g. \sqrt, \sin, \cos,
      // \alpha, \hline, \circ, \degree, \div, \pm, \pi, \end, \left, \le, \ge, \, , \{)
      out += '\\\\' + next;
      i += 2;
      continue;
    }

    // Replace any other illegal raw ASCII control character inside a string
    if (ch.charCodeAt(0) < 0x20) {
      out += ' ';
      i += 1;
      continue;
    }

    out += ch;
    i += 1;
  }

  return out;
}

/**
 * Extract a helpful short context snippet from a JSON.parse SyntaxError message
 * when the error includes "position N".
 */
export function formatJsonErrorWithContext(text: string, err: unknown): string {
  const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
  const posMatch = msg.match(/position\s+(\d+)/i);
  if (!posMatch) return msg;
  const pos = Number(posMatch[1]);
  if (!Number.isFinite(pos) || pos < 0 || pos > text.length) return msg;
  const start = Math.max(0, pos - 30);
  const end = Math.min(text.length, pos + 30);
  const snippet = text.slice(start, end).replace(/\s+/g, ' ').trim();
  return snippet ? `${msg} — near: "${snippet}"` : msg;
}
