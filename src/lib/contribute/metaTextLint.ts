/**
 * Client-side editorial / AI meta-text linter for the SquadPrep Contribute page.
 *
 * Detects copy-pasted AI wrappers, uploader/OCR/watermark placeholders,
 * answer-key dodges, dropped-question disclaimers, and blind-diagram notes
 * before a paper pack or single question is submitted.
 */

export type MetaTextField = 'question' | 'passage' | 'options' | 'explanation';

export type MetaTextCategory =
  | 'uploader_or_ocr_note'
  | 'answer_key_dodge'
  | 'typo_or_blind_diagram_note'
  | 'ai_wrapper_or_chatter';

export interface MetaTextIssue {
  field: MetaTextField;
  /** 0-based option index when field === 'options'. */
  optionIndex?: number;
  category: MetaTextCategory;
  /** Short snippet of the matched text so contributors can spot it immediately. */
  match: string;
  /** Plain-language explanation of why this was flagged and how to fix it. */
  reason: string;
  /** True only when the match can be stripped mechanically without losing meaning. */
  autoCleanable: boolean;
}

export interface MetaTextLintInput {
  question?: string | null;
  passage?: string | null;
  options?: Array<string | null | undefined> | null;
  explanation?: string | null;
}

interface LintRule {
  category: MetaTextCategory;
  pattern: RegExp;
  fields: MetaTextField[];
  reason: string;
  autoCleanable?: boolean;
}

/**
 * Rules tuned against 9,400+ real CDS, NDA, and AFCAT PYQs to catch AI/editorial
 * leakage while avoiding false positives on legitimate GK, English, or Math copy
 * (e.g., "official language", "key role", "obscure" vocab, "currency watermark",
 * "None of the above", or structured "## Step 1:" explanation headings).
 */
const LINT_RULES: LintRule[] = [
  // 1. Safe-to-strip bracketed memory-based / PDF tags
  {
    category: 'uploader_or_ocr_note',
    pattern: /\[\s*numericals?\s+may\s+differ[^\]]*\]/gi,
    fields: ['question', 'passage', 'options', 'explanation'],
    reason: 'Contains a memory-based uploader tag — remove it for clean exam presentation.',
    autoCleanable: true,
  },

  // 2. Uploader / watermark / OCR / source-PDF placeholders (need manual fix)
  {
    category: 'uploader_or_ocr_note',
    pattern:
      /\[\s*(?:(?:word|text|line|part|option|figure|diagram|image)\s+)?(?:obscured|covered|blocked|hidden|cut\s+off|damaged)(?:\s+by\s+watermark)?[^\]]*\]|\[\s*[^\]]*watermark[^\]]*\]/gi,
    fields: ['question', 'passage', 'options', 'explanation'],
    reason: 'Contains a watermark/OCR placeholder — fill in the actual exam text.',
  },
  {
    category: 'uploader_or_ocr_note',
    pattern:
      /\[\s*(?:todo|fixme|tbd|placeholder|check\s+(?:this|answer|key|text)|verify\s+(?:this|answer|key|text)|(?:missing|insert|add)\s+(?:image|diagram|figure|text|option|word|passage|table)[^\]]*|(?:image|diagram|figure)\s+(?:missing|needed|here)|not\s+clear|illegible|unreadable|unclear\s+in\s+(?:pdf|scan))\s*\]/gi,
    fields: ['question', 'passage', 'options', 'explanation'],
    reason: 'Contains an unfinished placeholder note — replace it with the real content or diagram.',
  },
  {
    category: 'uploader_or_ocr_note',
    pattern:
      /\b(?:(?:obscured|covered|blocked|hidden|cut\s+off|damaged)\s+by\s+(?:a\s+|the\s+)?watermark|watermark\s+(?:obscur\w*|cover\w*|block\w*|hid\w*|overlap\w*|on\s+the\s+(?:page|pdf|scan|question))|(?:source|original|uploaded)\s+pdf|in\s+the\s+(?:question\s+)?pdf|from\s+the\s+pdf|ocr\s+(?:error|mistake|typo|artifact|issue|misread|garble\w*)|memory[- ]based\s+(?:paper|question|recall|data|version)|(?:hindi|english)\s+version\s+of\s+the\s+(?:paper|question))\b/gi,
    fields: ['question', 'passage', 'options', 'explanation'],
    reason: 'References the source PDF, OCR scan, or watermark — rewrite cleanly for students.',
  },

  // 3. Answer-key dodges & dropped-question disclaimers
  {
    category: 'answer_key_dodge',
    pattern:
      /\b(?:official\s+(?:upsc\s+|afcat\s+|iaf\s+)?(?:answer\s+)?key|upsc\s+(?:official\s+)?(?:answer\s+)?key|authoritative\s+(?:answer\s+)?key|(?:provided|given)\s+(?:answer\s+)?key|as\s+per\s+the\s+(?:official\s+|upsc\s+|provided\s+|given\s+)?(?:answer\s+)?key|according\s+to\s+the\s+(?:official\s+|upsc\s+|provided\s+|given\s+)?(?:answer\s+)?key|treat\s+the\s+keyed|officially\s+keyed|keyed\s+(?:option|answer|choice|response)|marked\s+(?:as\s+)?correct\s+in\s+the\s+(?:official\s+|upsc\s+)?key|dropped\s+by\s+(?:upsc|the\s+commission|afcat|iaf)|dropped\s+question|question\s+(?:was|is)\s+(?:later\s+)?dropped|bonus\s+marks?\s+(?:awarded|given|for\s+this)|(?:contains\s+a\s+|key\s+)discrepancy|discrepancy\s+in\s+the\s+(?:question|options?|answer\s+key)|does\s+not\s+follow\s+from\s+the\s+(?:given|stated))\b/gi,
    fields: ['question', 'passage', 'options', 'explanation'],
    reason:
      'References an answer-key discrepancy or dropped-question note — verify the answer and write a direct student-facing explanation.',
  },

  // 4. Typo / misprint / blind-diagram disclaimers
  {
    category: 'typo_or_blind_diagram_note',
    pattern:
      /\b(?:typographical\s+error|typological\s+error|assuming\s+a\s+typo|likely\s+a\s+typo|appears\s+to\s+(?:have|be|contain)\s+a\s+typo|typo\s+in\s+the\s+(?:paper|question|equation|options?|statement|prompt|original)|(?:misprint|printing\s+error)\s+in\s+the\s+(?:paper|question|equation|options?|statement|original))\b/gi,
    fields: ['question', 'passage', 'options', 'explanation'],
    reason:
      'Mentions a typo or misprint in the question — fix the question/options directly and keep the explanation clean.',
  },
  {
    category: 'typo_or_blind_diagram_note',
    pattern:
      /\b(?:not\s+fully\s+describable\s+without\s+the\s+visual|without\s+(?:seeing\s+|viewing\s+|access\s+to\s+)?the\s+(?:actual\s+|original\s+|given\s+)?(?:diagram|figure|image|picture|visual|graph|chart)|cannot\s+(?:see|view|inspect|read)\s+the\s+(?:diagram|figure|image|picture|visual)|(?:diagram|figure|image|visual)\s+(?:is\s+|was\s+)?(?:missing|not\s+provided|not\s+included|not\s+attached|not\s+visible|unavailable|omitted)|structural\s+logic\s+present\s+in\s+the\s+other)\b/gi,
    fields: ['explanation'],
    reason:
      'Says the diagram/visual is missing — attach the diagram image and explain the solution directly.',
  },

  // 5. Raw copy-pasted AI section headings (safe to strip)
  {
    category: 'ai_wrapper_or_chatter',
    pattern:
      /^[ \t]*#{1,4}[ \t]*(?:Correct\s+Answer|Final\s+Answer|Step[- ]by[- ]step\s+Solution|Detailed\s+Explanation|Explanation|Solution|Conclusion|1\.\s+Analyze(?:\s+the\s+\w+)?)[ \t]*:?[ \t]*$/gim,
    fields: ['explanation'],
    reason: 'Contains a copy-pasted AI Markdown heading — strip the wrapper heading.',
    autoCleanable: true,
  },

  // 6. Conversational AI / assistant chatter
  {
    category: 'ai_wrapper_or_chatter',
    pattern:
      /\b(?:as\s+an\s+ai(?:\s+(?:language\s+)?model)?|as\s+a\s+language\s+model|chatgpt|openai|here\s+is\s+the\s+(?:detailed\s+|step-by-step\s+)?(?:explanation|solution|answer)|(?:sure|certainly)[,!]\s+here|i\s+apologize\s+for\s+the\s+(?:confusion|error|mistake)|self-correction\s*:|(?:wait,\s+)?let\s+me\s+(?:re-?check|re-?calculate|re-?evaluate|correct\s+my)|let's\s+re-?check\s+that|actually,\s+let\s+me\s+re-?calculate)\b/gi,
    fields: ['question', 'passage', 'options', 'explanation'],
    reason: 'Contains AI assistant chatter or self-correction text — rewrite as clean exam copy.',
  },
];

function formatMatchSnippet(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  return collapsed.length > 48 ? `${collapsed.slice(0, 45)}…` : collapsed;
}

function scanTextForField(
  text: string | null | undefined,
  field: MetaTextField,
  optionIndex?: number,
): MetaTextIssue[] {
  if (!text || typeof text !== 'string' || !text.trim()) return [];

  const found: MetaTextIssue[] = [];
  const seenKey = new Set<string>();

  for (const rule of LINT_RULES) {
    if (!rule.fields.includes(field)) continue;
    rule.pattern.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = rule.pattern.exec(text)) !== null) {
      const snippet = formatMatchSnippet(m[0]);
      const dedupeKey = `${field}:${optionIndex ?? ''}:${rule.category}:${snippet.toLowerCase()}`;
      if (!seenKey.has(dedupeKey)) {
        seenKey.add(dedupeKey);
        found.push({
          field,
          ...(optionIndex !== undefined ? { optionIndex } : {}),
          category: rule.category,
          match: snippet,
          reason: rule.reason,
          autoCleanable: Boolean(rule.autoCleanable),
        });
      }
      if (m[0].length === 0) {
        rule.pattern.lastIndex += 1;
      }
    }
  }

  return found;
}

/**
 * Scans a question's passage, stem, options, and explanation for AI meta-text,
 * uploader/OCR/watermark notes, answer-key dodges, and typo/blind-diagram disclaimers.
 */
export function detectMetaTextIssues(input: MetaTextLintInput): MetaTextIssue[] {
  const issues: MetaTextIssue[] = [];
  issues.push(...scanTextForField(input.passage, 'passage'));
  issues.push(...scanTextForField(input.question, 'question'));
  if (Array.isArray(input.options)) {
    input.options.forEach((opt, idx) => {
      issues.push(...scanTextForField(opt, 'options', idx));
    });
  }
  issues.push(...scanTextForField(input.explanation, 'explanation'));
  return issues;
}

export function formatMetaTextFieldLabel(issue: Pick<MetaTextIssue, 'field' | 'optionIndex'>): string {
  switch (issue.field) {
    case 'question':
      return 'Question';
    case 'passage':
      return 'Passage';
    case 'explanation':
      return 'Explanation';
    case 'options':
      return issue.optionIndex !== undefined
        ? `Option ${String.fromCharCode(65 + issue.optionIndex)}`
        : 'Options';
  }
}

export function formatMetaTextWarning(questionNumber: number, issue: MetaTextIssue): string {
  const fieldLabel = formatMetaTextFieldLabel(issue);
  return `Question #${questionNumber} (${fieldLabel}): flagged AI/editorial note "${issue.match}" — ${issue.reason}`;
}

/**
 * Safely strips ONLY unambiguous mechanical artifacts (e.g. copy-pasted
 * `## Explanation` / `## Correct Answer` headings and `[Numerical may differ]` tags)
 * without altering any substantive text.
 */
export function autoCleanSafeMetaText(text: string, field: MetaTextField): string {
  if (!text || typeof text !== 'string') return text;

  let next = text;
  for (const rule of LINT_RULES) {
    if (!rule.autoCleanable || !rule.fields.includes(field)) continue;
    rule.pattern.lastIndex = 0;
    next = next.replace(rule.pattern, '');
  }

  // Collapse extra blank lines or leftover spaces created by removing a heading/tag
  next = next
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/ +([.,;:?!])/g, '$1')
    .trim();

  return next;
}
