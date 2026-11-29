import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  Download,
  ExternalLink,
  Eye,
  FileJson,
  FileUp,
  ListChecks,
  MessageSquarePlus,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import LatexRenderer from '@/components/LatexRenderer';
import { computeSha256Hex, validatePackPayload } from '@/lib/offline/schema';
import type { Difficulty, ExamType, GatPart, Subject } from '@/types/exam';
import { isGatSubject } from '@/lib/nda-utils';
import { toast } from 'sonner';

const EXAMS: ExamType[] = ['CDS', 'NDA', 'AFCAT', 'CAPF'];

const SUBJECTS_BY_EXAM: Record<ExamType, Subject[]> = {
  CDS: ['English', 'General Knowledge', 'Elementary Mathematics'],
  NDA: ['Mathematics', 'GAT'],
  AFCAT: ['English', 'General Knowledge', 'Mathematics', 'Reasoning'],
  CAPF: ['General Ability & Intelligence'],
};

const ALL_VALID_SUBJECTS = new Set<string>([
  'English',
  'General Knowledge',
  'Elementary Mathematics',
  'GAT',
  'Mathematics',
  'Reasoning',
  'Full',
  'General Ability & Intelligence',
]);

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'exam-level'];
const MAX_PACK_QUESTIONS = 150;
const GITHUB_REPO_URL = 'https://github.com/deepak-gurjar07/squadprep';
const GITHUB_NEW_ISSUE_URL = `${GITHUB_REPO_URL}/issues/new`;

export interface BulkPackMeta {
  exam: ExamType;
  year: number;
  session: number | null;
  paper: number;
  defaultSubject: Subject;
  packTitle: string;
  titleManuallyEdited: boolean;
}

export function createDefaultBulkPackMeta(): BulkPackMeta {
  const year = new Date().getFullYear();
  const exam: ExamType = 'CDS';
  const defaultSubject = SUBJECTS_BY_EXAM[exam][0];
  return {
    exam,
    year,
    session: 1,
    paper: 1,
    defaultSubject,
    packTitle: buildDefaultPackTitle(exam, year, 1, defaultSubject),
    titleManuallyEdited: false,
  };
}

interface RawQuestionRecord {
  id?: unknown;
  questionCode?: unknown;
  paperId?: unknown;
  exam?: unknown;
  subject?: unknown;
  part?: unknown;
  topic?: unknown;
  subtopic?: unknown;
  difficulty?: unknown;
  passage?: unknown;
  question?: unknown;
  options?: unknown;
  correctAnswer?: unknown;
  explanation?: unknown;
  pyqYear?: unknown;
  pyqSession?: unknown;
  pyqPaper?: unknown;
  image_url?: unknown;
  passage_image_url?: unknown;
  explanation_image_url?: unknown;
  question_image_urls?: unknown;
  option_image_urls?: unknown;
  [key: string]: unknown;
}

interface NormalizedQuestion {
  id: string;
  questionCode: string;
  paperId: string;
  exam: ExamType;
  subject: Subject;
  part: GatPart | null;
  topic: string;
  subtopic: string | null;
  difficulty: Difficulty;
  passage: string | null;
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  pyqYear: number;
  pyqSession: number | null;
  pyqPaper: number;
  image_url?: string | null;
  passage_image_url?: string | null;
  explanation_image_url?: string | null;
  question_image_urls?: string[] | null;
  option_image_urls?: (string | null)[] | null;
}

interface QuestionCheckItem {
  index: number; // 0-based
  number: number; // 1-based
  raw: RawQuestionRecord;
  normalized: NormalizedQuestion;
  errors: string[];
  warnings: string[];
  hasLetterAnswer: boolean;
}

interface ParseResult {
  items: RawQuestionRecord[];
  parseError: string | null;
  detectedTitle?: string;
}

function toRomanSession(session: number | null): string {
  if (session === 1) return 'I';
  if (session === 2) return 'II';
  if (session === 3) return 'III';
  if (session === 4) return 'IV';
  return '';
}

function buildDefaultPackTitle(exam: ExamType, year: number, session: number | null, subject: Subject): string {
  const roman = toRomanSession(session);
  const sessionLabel = roman ? ` (${roman})` : '';
  return `${exam} ${year}${sessionLabel} — ${subject}`;
}

function slugifyPackName(exam: ExamType, year: number, session: number | null, paper: number): string {
  const parts = [exam.toLowerCase(), String(year)];
  if (session) parts.push(`session-${session}`);
  parts.push(`paper-${paper}`);
  return parts.join('-');
}

function buildPaperId(exam: ExamType, year: number, session: number | null, paper: number): string {
  return `${exam}-${year}-${session ?? 0}-${paper}`;
}

function stripMarkdownCodeFences(text: string): string {
  const trimmed = text.trim();
  if (!trimmed.includes('```')) return trimmed;
  return trimmed
    .replace(/```(?:json|JSON)?\s*\n?/g, '\n')
    .replace(/```/g, '\n')
    .trim();
}

function parseRawBulkJson(input: string): ParseResult {
  const cleaned = stripMarkdownCodeFences(input);
  if (!cleaned) {
    return { items: [], parseError: null };
  }

  try {
    const parsed: unknown = JSON.parse(cleaned);
    return extractItemsFromParsed(parsed);
  } catch {
    // Fall through to multi-batch array/object splitter
  }

  const chunks: string[] = [];
  let depth = 0;
  let inString = false;
  let escaped = false;
  let startIdx = -1;

  for (let i = 0; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }

    if (ch === '"') {
      inString = true;
      continue;
    }

    if (ch === '[' || ch === '{') {
      if (depth === 0) startIdx = i;
      depth += 1;
    } else if (ch === ']' || ch === '}') {
      depth -= 1;
      if (depth === 0 && startIdx !== -1) {
        chunks.push(cleaned.slice(startIdx, i + 1));
        startIdx = -1;
      }
    }
  }

  if (chunks.length >= 2) {
    const merged: RawQuestionRecord[] = [];
    let detectedTitle: string | undefined;
    try {
      for (const chunk of chunks) {
        const parsed: unknown = JSON.parse(chunk);
        const extracted = extractItemsFromParsed(parsed);
        if (extracted.parseError) {
          return { items: [], parseError: extracted.parseError };
        }
        if (!detectedTitle && extracted.detectedTitle) {
          detectedTitle = extracted.detectedTitle;
        }
        merged.push(...extracted.items);
      }
      return { items: merged, parseError: null, detectedTitle };
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid JSON syntax';
      return {
        items: [],
        parseError: `Could not read one of the pasted JSON batches (${msg}). Check for missing commas, cut-off text, or single backslashes in math formulas.`,
      };
    }
  }

  try {
    JSON.parse(cleaned);
    return { items: [], parseError: null };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Invalid JSON';
    return {
      items: [],
      parseError: `Could not read this JSON (${msg}). Tip: if the AI used math formulas like \\frac or left a trailing comma, tap "Auto-Fix Common AI Typos" below.`,
    };
  }
}

function extractItemsFromParsed(parsed: unknown): ParseResult {
  if (Array.isArray(parsed)) {
    const validObjects = parsed.map((item) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? (item as RawQuestionRecord)
        : ({} as RawQuestionRecord),
    );
    return { items: validObjects, parseError: null };
  }
  if (parsed && typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.questions)) {
      const validObjects = obj.questions.map((item) =>
        item && typeof item === 'object' && !Array.isArray(item)
          ? (item as RawQuestionRecord)
          : ({} as RawQuestionRecord),
      );
      return {
        items: validObjects,
        parseError: null,
        detectedTitle: typeof obj.title === 'string' ? obj.title : undefined,
      };
    }
    return {
      items: [],
      parseError: 'Expected a list of questions starting with [ ... ] or a pack object containing a "questions" list.',
    };
  }
  return {
    items: [],
    parseError: 'Expected a JSON list of questions starting with [ and ending with ].',
  };
}

function attemptAiJsonRepair(input: string): string {
  let text = stripMarkdownCodeFences(input);
  text = text.replace(/,\s*([}\]])/g, '$1');

  const latexCollisionPattern =
    /(?<!\\)\\(frac|forall|theta|times|tan|text|to|triangle|tau|beta|binom|bar|big|right|rho|rceil|rfloor|neq|nu|nabla|natural)/g;
  text = text.replace(latexCollisionPattern, '\\\\$1');

  text = text.replace(/(?<!\\)\\(?!["\\/bfnrtu])/g, '\\\\');
  return text;
}

function letterToAnswerIndex(val: unknown): number | null {
  if (typeof val !== 'string') return null;
  const clean = val.trim().toUpperCase();
  if (clean === 'A' || clean === '0') return 0;
  if (clean === 'B' || clean === '1') return 1;
  if (clean === 'C' || clean === '2') return 2;
  if (clean === 'D' || clean === '3') return 3;
  if (clean === 'E' || clean === '4') return 4;
  if (clean === 'F' || clean === '5') return 5;
  return null;
}

function buildAiExtractionPrompt(params: {
  exam: ExamType;
  year: number;
  session: number | null;
  paper: number;
  defaultSubject: Subject;
  packTitle: string;
}): string {
  const { exam, year, session, paper, defaultSubject, packTitle } = params;
  const allowedSubjects = SUBJECTS_BY_EXAM[exam].map((s) => `"${s}"`).join(', ');
  const paperId = buildPaperId(exam, year, session, paper);
  const codePrefix = `${exam}-${year}-${session ?? 0}-P${paper}`;
  const ndaPartNote =
    exam === 'NDA'
      ? `\n- For NDA "GAT" questions, set "part": "A" for English (Q1–50) and "part": "B" for General Knowledge (Q51–150). For "Mathematics", set "part": null.`
      : `\n- Set "part": null.`;

  return `You are helping digitize an official defence exam paper into SquadPrep's exact JSON format.

I have attached the official Question Paper PDF and Official Answer Key PDF for:
- Pack: ${packTitle}
- Exam: ${exam}
- Year: ${year}
- Session: ${session ?? 'N/A'}
- Paper #: ${paper}
- Paper ID: ${paperId}

CRITICAL BATCHING RULE (DO NOT SKIP QUESTIONS):
- Do NOT try to output all 100+ questions in one response.
- Extract strictly in batches of 25 questions at a time so no questions are cut off or skipped.
- Start NOW with Questions 1 to 25 ONLY, then stop and wait for me to say "Next batch" (Q26–50, Q51–75, Q76–100, etc.).

OUTPUT FORMAT RULES:
- Return ONLY a raw JSON array [ ... ] with no extra commentary outside the JSON.
- Every question object MUST follow this exact schema:
  {
    "id": "${codePrefix}-Q001",
    "questionCode": "${codePrefix}-Q001",
    "paperId": "${paperId}",
    "exam": "${exam}",
    "subject": "${defaultSubject}",
    "part": null,
    "topic": "Short topic name (e.g. Modern History, Trigonometry, Synonyms)",
    "subtopic": "Optional specific subtopic or null",
    "difficulty": "easy" | "medium" | "hard" | "exam-level",
    "passage": "Shared reading passage / directions if applicable, else null",
    "question": "Full question text",
    "options": ["Option A text", "Option B text", "Option C text", "Option D text"],
    "correctAnswer": 0,
    "explanation": "Clear, concise step-by-step explanation of why the answer is correct",
    "pyqYear": ${year},
    "pyqSession": ${session ?? 'null'},
    "pyqPaper": ${paper}
  }

STRICT FIELD RULES:
- "exam" must be exactly "${exam}".
- "subject" must be one of: ${allowedSubjects}.${ndaPartNote}
- "options" must be an array of 4 non-empty strings (do NOT include "A.", "(a)", "B." prefixes inside the option strings).
- "correctAnswer" MUST be a 0-based integer: 0 = Option A, 1 = Option B, 2 = Option C, 3 = Option D. Verify EVERY answer strictly against the attached Official Answer Key PDF.
- "explanation" must be filled in for every question (2–4 helpful sentences or math steps).
- "id" and "questionCode" must be unique per question (e.g. "${codePrefix}-Q001", "${codePrefix}-Q002", ...).
- If a question depends on a diagram/figure that cannot be written in text, still include it and add "[Diagram needed]" in the question text.

KATEX MATH FORMATTING RULES:
- Wrap inline math in single dollar signs: $x^2 + y^2 = r^2$
- Wrap display equations in double dollar signs: $$\\frac{a+b}{2}$$
- IMPORTANT FOR VALID JSON: Always double-escape LaTeX backslashes inside JSON strings! Write "\\\\frac{3}{4}", "\\\\sqrt{2}", "\\\\sin\\\\theta", "\\\\times", "\\\\pi" (NOT single backslashes like "\\frac" or "\\theta").

Please extract Questions 1 to 25 now as a valid JSON array.`;
}

const SAMPLE_QUESTIONS = (
  exam: ExamType,
  year: number,
  session: number | null,
  paper: number,
  subject: Subject,
) => {
  const paperId = buildPaperId(exam, year, session, paper);
  const prefix = `${exam}-${year}-${session ?? 0}-P${paper}`;
  return [
    {
      id: `${prefix}-Q001`,
      questionCode: `${prefix}-Q001`,
      paperId,
      exam,
      subject,
      part: isGatSubject(subject) ? 'B' : null,
      topic: 'Sample Topic — Algebra',
      subtopic: 'Quadratic Equations',
      difficulty: 'medium',
      passage: null,
      question: 'If $x + \\frac{1}{x} = 3$, what is the value of $x^2 + \\frac{1}{x^2}$?',
      options: ['5', '7', '9', '11'],
      correctAnswer: 1,
      explanation: 'Squaring both sides gives $x^2 + 2 + \\frac{1}{x^2} = 9$, so $x^2 + \\frac{1}{x^2} = 7$.',
      pyqYear: year,
      pyqSession: session,
      pyqPaper: paper,
    },
    {
      id: `${prefix}-Q002`,
      questionCode: `${prefix}-Q002`,
      paperId,
      exam,
      subject,
      part: isGatSubject(subject) ? 'B' : null,
      topic: 'Sample Topic — Polity',
      subtopic: 'Fundamental Rights',
      difficulty: 'easy',
      passage: null,
      question: 'Which Article of the Indian Constitution abolishes Untouchability?',
      options: ['Article 14', 'Article 15', 'Article 17', 'Article 21'],
      correctAnswer: 2,
      explanation: 'Article 17 of the Constitution of India abolishes untouchability and forbids its practice in any form.',
      pyqYear: year,
      pyqSession: session,
      pyqPaper: paper,
    },
    {
      id: `${prefix}-Q003`,
      questionCode: `${prefix}-Q003`,
      paperId,
      exam,
      subject,
      part: isGatSubject(subject) ? 'A' : null,
      topic: 'Sample Topic — Vocabulary',
      subtopic: 'Synonyms',
      difficulty: 'medium',
      passage: null,
      question: 'Choose the word nearest in meaning to "METICULOUS".',
      options: ['Careless', 'Thorough', 'Hasty', 'Vague'],
      correctAnswer: 1,
      explanation: '',
      pyqYear: year,
      pyqSession: session,
      pyqPaper: paper,
    },
  ];
};

/* ═══════════════════════════════════════════════════════════════
   SECTION A — Step-by-Step "PDF to Question Pack" Guide
═══════════════════════════════════════════════════════════════ */
export function PdfToPackGuide({ meta }: { meta: BulkPackMeta }) {
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [promptPreviewOpen, setPromptPreviewOpen] = useState(false);

  const aiPrompt = useMemo(
    () =>
      buildAiExtractionPrompt({
        exam: meta.exam,
        year: meta.year,
        session: meta.session,
        paper: meta.paper,
        defaultSubject: meta.defaultSubject,
        packTitle:
          meta.packTitle.trim() ||
          buildDefaultPackTitle(meta.exam, meta.year, meta.session, meta.defaultSubject),
      }),
    [meta],
  );

  const handleCopyPrompt = async () => {
    try {
      await navigator.clipboard.writeText(aiPrompt);
      setCopiedPrompt(true);
      toast.success('AI extraction prompt copied! Paste it along with your PDFs.');
      setTimeout(() => setCopiedPrompt(false), 2500);
    } catch {
      toast.error('Could not copy automatically. Open "Preview prompt" to copy it manually.');
    }
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
      <div className="space-y-1">
        <h2 className="text-base font-bold text-foreground flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-primary shrink-0" />
          Step-by-Step: PDF to Pack
        </h2>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Zero coding needed. Convert any 100+ question UPSC or AFCAT PDF using any free AI chat (ChatGPT, Gemini, or Claude).
        </p>
      </div>

      <Button
        type="button"
        size="sm"
        onClick={handleCopyPrompt}
        className="w-full gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90"
      >
        {copiedPrompt ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
        {copiedPrompt ? 'Prompt Copied!' : '1-Tap Copy AI Prompt'}
      </Button>

      <div className="space-y-3">
        {/* Step 1 */}
        <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/15 text-primary text-[11px] font-bold shrink-0">
              1
            </span>
            <h3 className="text-xs sm:text-sm font-semibold text-foreground">Get Official PDFs</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Download the official <span className="font-medium text-foreground">Question Paper PDF</span> and <span className="font-medium text-foreground">Official Answer Key PDF</span> (e.g., from <span className="font-medium text-foreground">upsc.gov.in</span> or the AFCAT portal).
          </p>
        </div>

        {/* Step 2 */}
        <div className="rounded-lg border border-cta/30 bg-cta/5 p-3.5 space-y-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-cta/20 text-cta text-[11px] font-bold shrink-0">
              2
            </span>
            <h3 className="text-xs sm:text-sm font-semibold text-foreground">Extract in Batches of 25–30</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Pick the Exam &amp; Year in the checker, tap <span className="font-semibold text-foreground">1-Tap Copy AI Prompt</span> above, attach both PDFs in your AI chat, and paste. It extracts <span className="font-medium text-foreground">25 questions per reply</span> so zero questions get skipped and math stays clean.
          </p>
          <button
            type="button"
            onClick={() => setPromptPreviewOpen((prev) => !prev)}
            className="text-xs font-medium text-primary hover:underline inline-flex items-center gap-1"
          >
            {promptPreviewOpen ? 'Hide prompt preview' : 'Preview AI prompt'}
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${promptPreviewOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>

        {/* Step 3 */}
        <div className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-1.5">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/15 text-primary text-[11px] font-bold shrink-0">
              3
            </span>
            <h3 className="text-xs sm:text-sm font-semibold text-foreground">Check, Download &amp; Send</h3>
          </div>
          <p className="text-xs text-muted-foreground leading-relaxed">
            Paste each batch (or drop your <span className="font-mono text-foreground">.json</span> file) in the validator, fix any flagged questions, then tap <span className="font-semibold text-foreground">Send Pack to Team (1-Tap)</span> or upload directly at{' '}
            <a
              href={GITHUB_REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 font-medium text-primary hover:underline"
            >
              github.com/deepak-gurjar07/squadprep
              <ExternalLink className="w-3 h-3" />
            </a>{' '}
            (<span className="font-medium text-foreground">Add file → Upload files</span>).
          </p>
        </div>
      </div>

      {/* Collapsible AI Prompt Preview */}
      {promptPreviewOpen && (
        <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-semibold text-foreground">
              Prompt for {meta.exam} {meta.year}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyPrompt}
              className="h-7 text-xs gap-1"
            >
              {copiedPrompt ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
              {copiedPrompt ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <pre className="p-2.5 rounded-md bg-background border border-border text-[11px] font-mono text-foreground overflow-x-auto max-h-60 overflow-y-auto whitespace-pre-wrap leading-relaxed">
            {aiPrompt}
          </pre>
        </div>
      )}
    </section>
  );
}

/* ═══════════════════════════════════════════════════════════════
   SECTION B — Bulk Paper Checker & Pack Exporter (JSON Validator)
═══════════════════════════════════════════════════════════════ */
export function BulkPaperValidator({
  meta,
  onMetaChange,
}: {
  meta: BulkPackMeta;
  onMetaChange: (updater: (prev: BulkPackMeta) => BulkPackMeta) => void;
}) {
  const currentYear = new Date().getFullYear();
  const { exam, year, session, paper, defaultSubject, packTitle, titleManuallyEdited } = meta;

  // Raw JSON input + drop state
  const [rawJson, setRawJson] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Append Batch modal
  const [appendOpen, setAppendOpen] = useState(false);
  const [appendText, setAppendText] = useState('');

  // Quick-Fix / Preview modal for a single question in the pack
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<NormalizedQuestion | null>(null);

  // Checklist filter
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  // Precomputed SHA-256 digest so "Send Pack to Team" stays synchronous for mobile popups
  const [packDigest, setPackDigest] = useState<string>('');

  // Export success modal
  const [exportModal, setExportModal] = useState<{
    filename: string;
    sha256: string;
    count: number;
    manifestSnippet: string;
    openedIssue: boolean;
  } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

  // Parse raw JSON input
  const parsed = useMemo(() => parseRawBulkJson(rawJson), [rawJson]);

  // Validate every question at once with plain-English messages
  const checkedQuestions = useMemo<QuestionCheckItem[]>(() => {
    const paperId = buildPaperId(exam, year, session, paper);
    const codePrefix = `${exam}-${year}-${session ?? 0}-P${paper}`;
    const seenIds = new Set<string>();

    return parsed.items.map((raw, idx) => {
      const qNum = idx + 1;
      const errors: string[] = [];
      const warnings: string[] = [];

      const rawId =
        typeof raw.id === 'string' && raw.id.trim()
          ? raw.id.trim()
          : `${codePrefix}-Q${String(qNum).padStart(3, '0')}`;
      const rawCode =
        typeof raw.questionCode === 'string' && raw.questionCode.trim()
          ? raw.questionCode.trim()
          : rawId;
      const rawPaperId =
        typeof raw.paperId === 'string' && raw.paperId.trim() ? raw.paperId.trim() : paperId;

      if (seenIds.has(rawId)) {
        errors.push(`Question #${qNum}: duplicate question ID (${rawId})`);
      }
      seenIds.add(rawId);

      // Exam
      let resolvedExam: ExamType = exam;
      if (raw.exam !== undefined && raw.exam !== null && String(raw.exam).trim() !== '') {
        const candidateExam = String(raw.exam).trim().toUpperCase();
        if (EXAMS.includes(candidateExam as ExamType)) {
          resolvedExam = candidateExam as ExamType;
        } else {
          errors.push(`Question #${qNum}: exam "${String(raw.exam)}" must be CDS, NDA, AFCAT, or CAPF`);
        }
      }

      // Subject
      let resolvedSubject: Subject = defaultSubject;
      if (raw.subject !== undefined && raw.subject !== null && String(raw.subject).trim() !== '') {
        const candidateSubject = String(raw.subject).trim();
        if (ALL_VALID_SUBJECTS.has(candidateSubject)) {
          resolvedSubject = candidateSubject as Subject;
        } else {
          errors.push(
            `Question #${qNum}: subject "${candidateSubject}" is not valid (use ${SUBJECTS_BY_EXAM[resolvedExam].join(', ')})`,
          );
        }
      }

      // NDA GAT part
      let resolvedPart: GatPart | null = null;
      if (raw.part === 'A' || raw.part === 'B') {
        resolvedPart = raw.part;
      } else if (raw.part !== undefined && raw.part !== null && String(raw.part).trim() !== '') {
        errors.push(`Question #${qNum}: NDA GAT part must be A or B`);
      }
      if (isGatSubject(resolvedSubject) && !resolvedPart) {
        warnings.push(`Question #${qNum}: pick NDA GAT Part A (English) or Part B (GK)`);
      }

      // Topic
      const topic = typeof raw.topic === 'string' ? raw.topic.trim() : '';
      if (!topic) {
        errors.push(`Question #${qNum}: add a topic name`);
      }

      // Subtopic
      const subtopic =
        typeof raw.subtopic === 'string' && raw.subtopic.trim() ? raw.subtopic.trim() : null;

      // Difficulty
      let difficulty: Difficulty = 'medium';
      if (typeof raw.difficulty === 'string' && DIFFICULTIES.includes(raw.difficulty as Difficulty)) {
        difficulty = raw.difficulty as Difficulty;
      }

      // Passage
      const passage =
        typeof raw.passage === 'string' && raw.passage.trim() ? raw.passage.trim() : null;

      // Question text
      const question = typeof raw.question === 'string' ? raw.question.trim() : '';
      if (question.length < 3) {
        errors.push(`Question #${qNum}: write the question text`);
      }

      // Options
      let options: string[] = ['', '', '', ''];
      if (!Array.isArray(raw.options)) {
        errors.push(`Question #${qNum}: add 4 answer options (A, B, C, D)`);
      } else {
        options = raw.options.map((o) =>
          typeof o === 'string' ? o.trim() : o === null || o === undefined ? '' : String(o).trim(),
        );
        if (options.length < 2) {
          errors.push(`Question #${qNum}: add at least 2 answer options`);
        } else if (options.length > 6) {
          errors.push(`Question #${qNum}: too many options (${options.length}, max 6)`);
        }
        options.forEach((opt, optIdx) => {
          if (!opt) {
            errors.push(`Question #${qNum}: fill in Option ${String.fromCharCode(65 + optIdx)}`);
          }
        });
      }

      // Correct answer (0-based integer)
      let correctAnswer = 0;
      let hasLetterAnswer = false;
      const maxValidIdx = Math.max(options.length - 1, 3);
      if (
        typeof raw.correctAnswer === 'number' &&
        Number.isInteger(raw.correctAnswer) &&
        raw.correctAnswer >= 0 &&
        raw.correctAnswer < options.length
      ) {
        correctAnswer = raw.correctAnswer;
      } else {
        const mappedFromLetter = letterToAnswerIndex(raw.correctAnswer);
        if (mappedFromLetter !== null && mappedFromLetter < options.length) {
          hasLetterAnswer = true;
          correctAnswer = mappedFromLetter;
          errors.push(
            `Question #${qNum}: answer is written as "${String(raw.correctAnswer)}" — must be number 0, 1, 2, or 3 (tap Auto-Fix below)`,
          );
        } else {
          const letters = options
            .slice(0, Math.min(options.length || 4, 6))
            .map((_, i) => String.fromCharCode(65 + i));
          const labelList =
            letters.length >= 2
              ? `${letters.slice(0, -1).join(', ')}, or ${letters[letters.length - 1]}`
              : 'A, B, C, or D';
          errors.push(`Question #${qNum}: answer must be ${labelList} (0–${maxValidIdx})`);
        }
      }

      // Explanation
      const explanation = typeof raw.explanation === 'string' ? raw.explanation.trim() : '';
      if (!explanation) {
        warnings.push(`Question #${qNum} needs an explanation`);
      }

      // PYQ metadata
      const pyqYear =
        typeof raw.pyqYear === 'number' &&
        Number.isInteger(raw.pyqYear) &&
        raw.pyqYear >= 1990 &&
        raw.pyqYear <= 2100
          ? raw.pyqYear
          : year;
      const pyqSession =
        raw.pyqSession === null
          ? null
          : typeof raw.pyqSession === 'number' &&
              Number.isInteger(raw.pyqSession) &&
              raw.pyqSession >= 1 &&
              raw.pyqSession <= 4
            ? raw.pyqSession
            : session;
      const pyqPaper =
        typeof raw.pyqPaper === 'number' &&
        Number.isInteger(raw.pyqPaper) &&
        raw.pyqPaper >= 1 &&
        raw.pyqPaper <= 10
          ? raw.pyqPaper
          : paper;

      const normalized: NormalizedQuestion = {
        id: rawId,
        questionCode: rawCode,
        paperId: rawPaperId,
        exam: resolvedExam,
        subject: resolvedSubject,
        part: isGatSubject(resolvedSubject) ? resolvedPart : null,
        topic,
        subtopic,
        difficulty,
        passage,
        question,
        options,
        correctAnswer,
        explanation,
        pyqYear,
        pyqSession,
        pyqPaper,
        ...(typeof raw.image_url === 'string' ? { image_url: raw.image_url } : {}),
        ...(typeof raw.passage_image_url === 'string' ? { passage_image_url: raw.passage_image_url } : {}),
        ...(typeof raw.explanation_image_url === 'string'
          ? { explanation_image_url: raw.explanation_image_url }
          : {}),
        ...(Array.isArray(raw.question_image_urls)
          ? { question_image_urls: raw.question_image_urls.filter((u): u is string => typeof u === 'string') }
          : {}),
        ...(Array.isArray(raw.option_image_urls)
          ? {
              option_image_urls: raw.option_image_urls.map((u) => (typeof u === 'string' ? u : null)),
            }
          : {}),
      };

      return {
        index: idx,
        number: qNum,
        raw,
        normalized,
        errors,
        warnings,
        hasLetterAnswer,
      };
    });
  }, [parsed.items, exam, year, session, paper, defaultSubject]);

  // Pack-level stats
  const summary = useMemo(() => {
    const total = checkedQuestions.length;
    const withErrors = checkedQuestions.filter((q) => q.errors.length > 0);
    const withWarningsOnly = checkedQuestions.filter((q) => q.errors.length === 0 && q.warnings.length > 0);
    const fullyValid = checkedQuestions.filter((q) => q.errors.length === 0 && q.warnings.length === 0);
    const letterAnswerCount = checkedQuestions.filter((q) => q.hasLetterAnswer).length;
    const subjectCounts: Record<string, number> = {};
    checkedQuestions.forEach((q) => {
      subjectCounts[q.normalized.subject] = (subjectCounts[q.normalized.subject] || 0) + 1;
    });

    const tooMany = total > MAX_PACK_QUESTIONS;
    const invalidYear = !Number.isInteger(year) || year < 1990 || year > 2100;
    const missingTitle = !packTitle.trim();

    const canExport =
      !parsed.parseError &&
      total >= 1 &&
      !tooMany &&
      !invalidYear &&
      !missingTitle &&
      withErrors.length === 0;

    return {
      total,
      withErrors,
      withWarningsOnly,
      fullyValid,
      letterAnswerCount,
      subjectCounts,
      tooMany,
      invalidYear,
      missingTitle,
      canExport,
    };
  }, [checkedQuestions, parsed.parseError, year, packTitle]);

  // Build canonical pack JSON string eagerly when exportable so SHA-256 is precomputed
  const canonicalPackBuild = useMemo(() => {
    if (!summary.canExport) return null;
    const packSlug = slugifyPackName(exam, year, session, paper);
    const paperId = buildPaperId(exam, year, session, paper);
    const cleanTitle = packTitle.trim() || buildDefaultPackTitle(exam, year, session, defaultSubject);
    const payload = {
      version: 1,
      packId: packSlug,
      paperId,
      pool: 'pyq' as const,
      title: cleanTitle,
      questions: checkedQuestions.map((c) => c.normalized),
    };
    const jsonString = JSON.stringify(payload, null, 2) + '\n';
    const filename = `${packSlug}.json`;
    return { payload, jsonString, filename, packSlug, paperId, cleanTitle };
  }, [summary.canExport, exam, year, session, paper, packTitle, defaultSubject, checkedQuestions]);

  useEffect(() => {
    let active = true;
    if (!canonicalPackBuild) {
      setPackDigest('');
      return;
    }
    void computeSha256Hex(canonicalPackBuild.jsonString).then((hash) => {
      if (active) setPackDigest(hash);
    });
    return () => {
      active = false;
    };
  }, [canonicalPackBuild]);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const existingItems = parsed.parseError ? [] : parsed.items;
    const incomingItems: RawQuestionRecord[] = [];
    let detectedTitle: string | undefined;

    for (const file of Array.from(files)) {
      try {
        const text = await file.text();
        const res = parseRawBulkJson(text);
        if (res.parseError) {
          toast.error(`${file.name}: ${res.parseError}`);
          return;
        }
        if (res.detectedTitle && !detectedTitle) detectedTitle = res.detectedTitle;
        incomingItems.push(...res.items);
      } catch {
        toast.error(`Could not read ${file.name}.`);
        return;
      }
    }

    const combined = existingItems.length > 0 ? [...existingItems, ...incomingItems] : incomingItems;
    setRawJson(JSON.stringify(combined, null, 2));
    if (detectedTitle && !titleManuallyEdited) {
      onMetaChange((prev) => ({ ...prev, packTitle: detectedTitle }));
    }
    toast.success(
      existingItems.length > 0
        ? `Added ${incomingItems.length} questions (total: ${combined.length}).`
        : `Loaded ${incomingItems.length} question${incomingItems.length === 1 ? '' : 's'} from file.`,
    );
  };

  const handleAppendBatch = () => {
    const res = parseRawBulkJson(appendText);
    if (res.parseError) {
      const repaired = attemptAiJsonRepair(appendText);
      const retry = parseRawBulkJson(repaired);
      if (retry.parseError || retry.items.length === 0) {
        toast.error(res.parseError);
        return;
      }
      const base = parsed.parseError ? [] : parsed.items;
      const merged = [...base, ...retry.items];
      setRawJson(JSON.stringify(merged, null, 2));
      setAppendText('');
      setAppendOpen(false);
      toast.success(`Appended ${retry.items.length} questions (total: ${merged.length}).`);
      return;
    }
    if (res.items.length === 0) {
      toast.error('Paste a JSON batch first.');
      return;
    }
    const base = parsed.parseError ? [] : parsed.items;
    const merged = [...base, ...res.items];
    setRawJson(JSON.stringify(merged, null, 2));
    setAppendText('');
    setAppendOpen(false);
    toast.success(`Appended ${res.items.length} questions (total: ${merged.length}).`);
  };

  const handleAutoRepairJson = () => {
    const repaired = attemptAiJsonRepair(rawJson);
    const check = parseRawBulkJson(repaired);
    setRawJson(repaired);
    if (!check.parseError) {
      toast.success(`Fixed formatting! Found ${check.items.length} questions.`);
    } else {
      toast.error(
        'Fixed common typos, but a syntax issue still remains. Check the end of your JSON in case the AI stopped mid-sentence.',
      );
    }
  };

  const handleAutoFixLetterAnswers = () => {
    if (parsed.parseError || parsed.items.length === 0) return;
    let fixedCount = 0;
    const updated = parsed.items.map((item) => {
      const mapped = letterToAnswerIndex(item.correctAnswer);
      if (mapped !== null && typeof item.correctAnswer !== 'number') {
        fixedCount += 1;
        return { ...item, correctAnswer: mapped };
      }
      return item;
    });
    if (fixedCount > 0) {
      setRawJson(JSON.stringify(updated, null, 2));
      toast.success(`Converted ${fixedCount} letter answer${fixedCount === 1 ? '' : 's'} (A–D → 0–3).`);
    }
  };

  const openQuickFix = (index: number) => {
    const target = checkedQuestions[index];
    if (!target) return;
    const opts =
      target.normalized.options.length >= 4
        ? [...target.normalized.options]
        : [...target.normalized.options, ...Array(4 - target.normalized.options.length).fill('')];
    setEditingIndex(index);
    setEditForm({ ...target.normalized, options: opts });
  };

  const handleSaveQuickFix = () => {
    if (editingIndex === null || !editForm) return;
    const nextItems = [...parsed.items];
    nextItems[editingIndex] = {
      ...nextItems[editingIndex],
      id: editForm.id.trim() || nextItems[editingIndex]?.id,
      questionCode: editForm.questionCode.trim() || editForm.id.trim(),
      paperId: editForm.paperId.trim() || buildPaperId(exam, year, session, paper),
      exam: editForm.exam,
      subject: editForm.subject,
      part: isGatSubject(editForm.subject) ? editForm.part : null,
      topic: editForm.topic.trim(),
      subtopic: editForm.subtopic?.trim() || null,
      difficulty: editForm.difficulty,
      passage: editForm.passage?.trim() || null,
      question: editForm.question.trim(),
      options: editForm.options.map((o) => o.trim()),
      correctAnswer: editForm.correctAnswer,
      explanation: editForm.explanation.trim(),
      pyqYear: editForm.pyqYear,
      pyqSession: editForm.pyqSession,
      pyqPaper: editForm.pyqPaper,
    };
    setRawJson(JSON.stringify(nextItems, null, 2));
    setEditingIndex(null);
    setEditForm(null);
    toast.success(`Updated Question #${editingIndex + 1}.`);
  };

  const handleDeleteQuestion = (index: number) => {
    const nextItems = parsed.items.filter((_, idx) => idx !== index);
    setRawJson(nextItems.length > 0 ? JSON.stringify(nextItems, null, 2) : '');
    toast.success(`Removed Question #${index + 1}.`);
  };

  const triggerDownloadPack = () => {
    if (!canonicalPackBuild) {
      if (parsed.parseError) {
        toast.error('Please fix the JSON formatting error first.');
      } else if (summary.total === 0) {
        toast.error('Paste or upload at least 1 question first.');
      } else if (summary.tooMany) {
        toast.error(`Please keep each paper pack to ${MAX_PACK_QUESTIONS} questions or fewer.`);
      } else if (summary.missingTitle) {
        toast.error('Please enter a Pack Title first.');
      } else if (summary.withErrors.length > 0) {
        toast.error(
          `Please fix ${summary.withErrors.length} highlighted question issue${summary.withErrors.length === 1 ? '' : 's'} first.`,
        );
      }
      return null;
    }

    const schemaCheck = validatePackPayload(canonicalPackBuild.payload);
    if (!schemaCheck.valid) {
      toast.error(
        `Pack check failed: ${schemaCheck.issues[0]?.message ?? 'Please review highlighted questions.'}`,
      );
      return null;
    }

    const blob = new Blob([canonicalPackBuild.jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = canonicalPackBuild.filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    const manifestSnippet = JSON.stringify(
      {
        id: canonicalPackBuild.paperId,
        exam,
        pool: 'pyq',
        year,
        session,
        paper,
        title: canonicalPackBuild.cleanTitle,
        subjects: Object.keys(summary.subjectCounts),
        subjectCounts: summary.subjectCounts,
        count: summary.total,
        file: `/pyq-static/2026-08-17/papers/${canonicalPackBuild.filename}`,
        sha256: packDigest || '<compute-sha256>',
      },
      null,
      2,
    );

    return {
      filename: canonicalPackBuild.filename,
      sha256: packDigest || '(calculating...)',
      count: summary.total,
      manifestSnippet,
      cleanTitle: canonicalPackBuild.cleanTitle,
      paperId: canonicalPackBuild.paperId,
    };
  };

  const handleDownloadPack = () => {
    const result = triggerDownloadPack();
    if (!result) return;
    setExportModal({
      filename: result.filename,
      sha256: result.sha256,
      count: result.count,
      manifestSnippet: result.manifestSnippet,
      openedIssue: false,
    });
    if (summary.withWarningsOnly.length > 0) {
      toast.warning(
        `Downloaded ${result.count} questions (${summary.withWarningsOnly.length} still missing an explanation — you can add them anytime).`,
      );
    } else {
      toast.success(`Downloaded ready pack (${result.count} questions)!`);
    }
  };

  const handleSendPackToTeam = () => {
    const result = triggerDownloadPack();
    if (!result) return;

    const subjectBreakdown = Object.entries(summary.subjectCounts)
      .map(([subj, count]) => `- **${subj}**: ${count} questions`)
      .join('\n');

    const roman = toRomanSession(session);
    const issueTitle = `[Full Paper Pack] ${exam} ${year}${roman ? ` (${roman})` : ''} — ${result.cleanTitle} (${result.count} Qs)`;

    const issueBody = [
      '### Full Question Paper Submission',
      '',
      `- **Pack Title:** ${result.cleanTitle}`,
      `- **Exam:** ${exam}`,
      `- **Year / Session / Paper:** ${year}${roman ? ` · Session ${roman}` : ''} · Paper ${paper}`,
      `- **Total Questions:** ${result.count}`,
      `- **Downloaded File:** \`${result.filename}\``,
      summary.withWarningsOnly.length > 0
        ? `- **Notes:** ${summary.withWarningsOnly.length} question(s) still need explanations.`
        : '- **Quality Check:** All questions verified with explanations.',
      '',
      '### Subject Breakdown',
      subjectBreakdown,
      '',
      '### Step to Finish (Takes 5 Seconds)',
      `1. **Attach \`${result.filename}\`** (just downloaded to your device) by dragging it into this box or tapping the upload/paperclip button below.`,
      '2. Tap **Submit new issue** — our team will review and publish this paper for all aspirants!',
      '',
      '---',
      `<details><summary>Pack Index Details (for maintainers)</summary>\n\n\`\`\`json\n${result.manifestSnippet}\n\`\`\`\n</details>`,
    ].join('\n');

    const params = new URLSearchParams({
      title: issueTitle,
      body: issueBody,
    });
    const issueUrl = `${GITHUB_NEW_ISSUE_URL}?${params.toString()}`;

    const link = document.createElement('a');
    link.href = issueUrl;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    setExportModal({
      filename: result.filename,
      sha256: result.sha256,
      count: result.count,
      manifestSnippet: result.manifestSnippet,
      openedIssue: true,
    });
    toast.success('Downloaded your pack & opened GitHub — attach the .json file and tap Submit!');
  };

  const flaggedQuestions = useMemo(
    () => checkedQuestions.filter((q) => q.errors.length > 0 || q.warnings.length > 0),
    [checkedQuestions],
  );

  const visibleChecklistItems = showAllQuestions ? checkedQuestions : flaggedQuestions;

  const firstHighlightMessage = useMemo(() => {
    if (summary.withErrors.length > 0) return summary.withErrors[0].errors[0];
    if (summary.withWarningsOnly.length > 0) return summary.withWarningsOnly[0].warnings[0];
    return null;
  }, [summary.withErrors, summary.withWarningsOnly]);

  return (
    <section className="rounded-xl border border-border bg-card p-5 sm:p-6 shadow-sm space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border/60 pb-4">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-foreground flex items-center gap-2">
            <ListChecks className="w-5 h-5 text-primary shrink-0" />
            Bulk Paper Checker &amp; Pack Exporter
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Drop a <span className="font-mono">.json</span> file or paste 1–150 questions. We check every question at once and highlight anything that needs fixing.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDownloadPack}
            disabled={!summary.canExport}
            className="gap-1.5"
          >
            <Download className="w-4 h-4" />
            Download Ready Pack (.json)
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSendPackToTeam}
            disabled={!summary.canExport}
            className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90"
          >
            <MessageSquarePlus className="w-4 h-4" />
            Send Pack to Team (1-Tap)
          </Button>
        </div>
      </div>

      {/* Pack Metadata Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        <div className="sm:col-span-2 md:col-span-2">
          <label className="block text-xs font-medium text-muted-foreground mb-1">
            Pack Title *
          </label>
          <input
            type="text"
            value={packTitle}
            onChange={(e) =>
              onMetaChange((prev) => ({
                ...prev,
                packTitle: e.target.value,
                titleManuallyEdited: true,
              }))
            }
            placeholder="e.g. CDS 2026 (I) — English"
            className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Exam *</label>
          <select
            value={exam}
            onChange={(e) => {
              const nextExam = e.target.value as ExamType;
              const nextSubj = SUBJECTS_BY_EXAM[nextExam][0];
              onMetaChange((prev) => ({
                ...prev,
                exam: nextExam,
                defaultSubject: nextSubj,
                packTitle: prev.titleManuallyEdited
                  ? prev.packTitle
                  : buildDefaultPackTitle(nextExam, prev.year, prev.session, nextSubj),
              }));
            }}
            className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
          >
            {EXAMS.map((ex) => (
              <option key={ex} value={ex}>
                {ex}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">
            Default Subject
          </label>
          <select
            value={defaultSubject}
            onChange={(e) => {
              const nextSubj = e.target.value as Subject;
              onMetaChange((prev) => ({
                ...prev,
                defaultSubject: nextSubj,
                packTitle: prev.titleManuallyEdited
                  ? prev.packTitle
                  : buildDefaultPackTitle(prev.exam, prev.year, prev.session, nextSubj),
              }));
            }}
            className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
          >
            {SUBJECTS_BY_EXAM[exam].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-muted-foreground mb-1">Year *</label>
          <input
            type="number"
            min={1990}
            max={2100}
            value={year}
            onChange={(e) => {
              const nextYear = Number(e.target.value) || currentYear;
              onMetaChange((prev) => ({
                ...prev,
                year: nextYear,
                packTitle: prev.titleManuallyEdited
                  ? prev.packTitle
                  : buildDefaultPackTitle(prev.exam, nextYear, prev.session, prev.defaultSubject),
              }));
            }}
            className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">Session</label>
            <select
              value={session ?? ''}
              onChange={(e) => {
                const nextSession = e.target.value ? Number(e.target.value) : null;
                onMetaChange((prev) => ({
                  ...prev,
                  session: nextSession,
                  packTitle: prev.titleManuallyEdited
                    ? prev.packTitle
                    : buildDefaultPackTitle(prev.exam, prev.year, nextSession, prev.defaultSubject),
                }));
              }}
              className="w-full px-2 py-1.5 text-sm border border-border rounded-md bg-background"
            >
              <option value="1">1 (I)</option>
              <option value="2">2 (II)</option>
              <option value="3">3 (III)</option>
              <option value="4">4 (IV)</option>
              <option value="">None</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-muted-foreground mb-1">Paper #</label>
            <input
              type="number"
              min={1}
              max={10}
              value={paper}
              onChange={(e) =>
                onMetaChange((prev) => ({
                  ...prev,
                  paper: Math.max(1, Math.min(10, Number(e.target.value) || 1)),
                }))
              }
              className="w-full px-2 py-1.5 text-sm border border-border rounded-md bg-background"
            />
          </div>
        </div>
      </div>

      {/* Drag & Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          void handleFilesSelected(e.dataTransfer.files);
        }}
        className={`rounded-lg border-2 border-dashed p-4 text-center transition-colors ${
          isDragging ? 'border-primary bg-primary/10' : 'border-border bg-muted/20 hover:bg-muted/35'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          multiple
          onChange={(e) => {
            void handleFilesSelected(e.target.files);
            e.target.value = '';
          }}
          className="hidden"
        />
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-left">
            <FileUp className="w-5 h-5 text-primary shrink-0" />
            <div>
              <p className="text-xs sm:text-sm font-semibold text-foreground">
                Drop your .json file(s) here
              </p>
              <p className="text-[11px] text-muted-foreground">
                Select multiple batch files at once to merge them automatically.
              </p>
            </div>
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => fileInputRef.current?.click()}
            className="gap-1.5 shrink-0"
          >
            <FileJson className="w-3.5 h-3.5" />
            Choose .json File
          </Button>
        </div>
      </div>

      {/* Paste JSON Textarea */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-semibold text-foreground">
            Or Paste Question List Here (JSON Array)
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            {summary.total > 0 && !parsed.parseError && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setAppendOpen(true)}
                className="h-7 text-xs gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Next Batch
              </Button>
            )}
            {!rawJson.trim() && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() =>
                  setRawJson(
                    JSON.stringify(
                      SAMPLE_QUESTIONS(exam, year, session, paper, defaultSubject),
                      null,
                      2,
                    ),
                  )
                }
                className="h-7 text-xs text-primary"
              >
                Try Sample (3 Qs)
              </Button>
            )}
            {rawJson.trim() && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setRawJson('')}
                className="h-7 text-xs text-muted-foreground hover:text-destructive gap-1"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </Button>
            )}
          </div>
        </div>

        <textarea
          rows={9}
          value={rawJson}
          onChange={(e) => setRawJson(e.target.value)}
          placeholder={`Paste the JSON list from ChatGPT / Gemini / Claude here...\n\nExample:\n[\n  {\n    "topic": "Trigonometry",\n    "question": "If $\\\\sin\\\\theta = \\\\frac{3}{5}$, find $\\\\cos\\\\theta$.",\n    "options": ["4/5", "3/4", "5/4", "1/2"],\n    "correctAnswer": 0,\n    "explanation": "Using $\\\\sin^2\\\\theta + \\\\cos^2\\\\theta = 1$, we get $\\\\cos\\\\theta = 4/5$."\n  }\n]`}
          spellCheck={false}
          className="w-full px-3 py-2.5 text-xs font-mono border border-border rounded-lg bg-background resize-y leading-relaxed"
        />

        <p className="text-[11px] text-muted-foreground">
          Tip: Paste multiple 25-question batches one after another — we automatically strip <code className="font-mono">```json</code> wrappers and combine them.
        </p>
      </div>

      {/* Live Plain-English Validation Checklist */}
      <div className="space-y-3 pt-1">
        {!rawJson.trim() ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 p-5 text-center space-y-1.5">
            <ListChecks className="w-7 h-7 text-muted-foreground/60 mx-auto" />
            <p className="text-sm font-semibold text-foreground">Waiting for your questions</p>
            <p className="text-xs text-muted-foreground max-w-md mx-auto leading-relaxed">
              Paste your AI-extracted JSON above or drop a <span className="font-mono">.json</span> file. Every question will be validated automatically right here.
            </p>
          </div>
        ) : parsed.parseError ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
              <div className="space-y-1 min-w-0">
                <h3 className="text-sm font-semibold text-foreground">
                  Couldn&apos;t read the pasted file
                </h3>
                <p className="text-xs text-muted-foreground leading-relaxed">{parsed.parseError}</p>
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleAutoRepairJson}
              className="gap-1.5 border-destructive/30 hover:bg-destructive/10"
            >
              <Wand2 className="w-3.5 h-3.5" />
              Auto-Fix Common AI Typos
            </Button>
          </div>
        ) : (
          <>
            <div
              className={`rounded-xl border p-4 space-y-2.5 ${
                summary.withErrors.length === 0 && !summary.tooMany && summary.withWarningsOnly.length === 0
                  ? 'border-success/40 bg-success/5'
                  : summary.withErrors.length > 0 || summary.tooMany
                    ? 'border-destructive/40 bg-destructive/5'
                    : 'border-amber-500/40 bg-amber-500/5'
              }`}
            >
              <div className="flex items-start gap-2.5">
                {summary.withErrors.length === 0 && !summary.tooMany && summary.withWarningsOnly.length === 0 ? (
                  <CheckCircle2 className="w-5 h-5 text-success shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle
                    className={`w-5 h-5 shrink-0 mt-0.5 ${
                      summary.withErrors.length > 0 || summary.tooMany
                        ? 'text-destructive'
                        : 'text-amber-600 dark:text-amber-400'
                    }`}
                  />
                )}
                <div>
                  <h3 className="text-sm font-bold text-foreground">
                    {summary.fullyValid.length}/{summary.total} questions valid
                    {firstHighlightMessage ? ` — ${firstHighlightMessage}` : ' — Ready to export!'}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {summary.tooMany
                      ? `Found ${summary.total} questions. Please keep each paper pack to 1–${MAX_PACK_QUESTIONS} questions.`
                      : summary.withErrors.length > 0
                        ? `${summary.withErrors.length} question${summary.withErrors.length === 1 ? '' : 's'} must be fixed before exporting.${summary.withWarningsOnly.length > 0 ? ` ${summary.withWarningsOnly.length} also missing an explanation.` : ''}`
                        : summary.withWarningsOnly.length > 0
                          ? `All ${summary.total} questions pass format checks. ${summary.withWarningsOnly.length} question${summary.withWarningsOnly.length === 1 ? '' : 's'} still need an explanation (tap Fix to add them, or download as-is).`
                          : `Every question has clean options, a valid answer key (A–D), and an explanation.`}
                  </p>
                </div>
              </div>

              {summary.letterAnswerCount > 0 && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleAutoFixLetterAnswers}
                  className="h-7 text-xs gap-1.5"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  Auto-Fix {summary.letterAnswerCount} Letter Answer{summary.letterAnswerCount === 1 ? '' : 's'} (A–D → 0–3)
                </Button>
              )}

              {Object.keys(summary.subjectCounts).length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-muted-foreground border-t border-border/50">
                  <span className="font-semibold text-foreground">Subjects found:</span>
                  {Object.entries(summary.subjectCounts).map(([subj, count]) => (
                    <span key={subj}>
                      {subj} <span className="font-semibold text-foreground">({count})</span>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-foreground">
                {showAllQuestions
                  ? `All Questions (${summary.total})`
                  : flaggedQuestions.length > 0
                    ? `Items to Review (${flaggedQuestions.length})`
                    : `All ${summary.total} Questions Look Great`}
              </p>
              <button
                type="button"
                onClick={() => setShowAllQuestions((prev) => !prev)}
                className="text-xs font-medium text-primary hover:underline"
              >
                {showAllQuestions
                  ? `Show only issues (${flaggedQuestions.length})`
                  : `Browse & preview all ${summary.total} questions`}
              </button>
            </div>

            {visibleChecklistItems.length > 0 ? (
              <div className="max-h-[380px] overflow-y-auto space-y-2 pr-1">
                {visibleChecklistItems.map((item) => {
                  const hasError = item.errors.length > 0;
                  const hasWarn = item.warnings.length > 0;
                  return (
                    <div
                      key={`${item.normalized.id}-${item.index}`}
                      className={`rounded-lg border p-3 text-xs space-y-1.5 ${
                        hasError
                          ? 'border-destructive/35 bg-destructive/5'
                          : hasWarn
                            ? 'border-amber-500/35 bg-amber-500/5'
                            : 'border-border bg-background'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-foreground">Q#{item.number}</span>
                            <span className="text-[11px] text-muted-foreground">
                              {item.normalized.subject}
                              {item.normalized.topic ? ` · ${item.normalized.topic}` : ''}
                            </span>
                            {!hasError && !hasWarn && (
                              <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-success">
                                <CheckCircle2 className="w-3 h-3" /> Valid
                              </span>
                            )}
                          </div>
                          <p className="text-muted-foreground line-clamp-1 mt-0.5">
                            {item.normalized.question || '(Missing question text)'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => openQuickFix(item.index)}
                            className="h-7 px-2 text-xs gap-1"
                          >
                            {hasError || hasWarn ? (
                              <>
                                <Pencil className="w-3 h-3" /> Fix
                              </>
                            ) : (
                              <>
                                <Eye className="w-3 h-3" /> View
                              </>
                            )}
                          </Button>
                          <button
                            type="button"
                            onClick={() => handleDeleteQuestion(item.index)}
                            className="p-1.5 text-muted-foreground hover:text-destructive rounded"
                            title={`Remove Question #${item.number}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {(hasError || hasWarn) && (
                        <ul className="space-y-0.5 pl-4 list-disc">
                          {item.errors.map((err, i) => (
                            <li key={`e-${i}`} className="text-destructive font-medium">
                              {err}
                            </li>
                          ))}
                          {item.warnings.map((warn, i) => (
                            <li key={`w-${i}`} className="text-amber-700 dark:text-amber-400">
                              {warn}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-lg border border-success/30 bg-success/5 p-4 text-xs text-muted-foreground flex items-center justify-between gap-3">
                <span>No issues found across all {summary.total} questions.</span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setShowAllQuestions(true)}
                  className="h-7 text-xs gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview Questions
                </Button>
              </div>
            )}
          </>
        )}
      </div>

      {/* ── Append Another Batch Modal ── */}
      <Dialog open={appendOpen} onOpenChange={setAppendOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Add Next Batch of Questions</DialogTitle>
            <DialogDescription>
              Paste the next 25–30 question JSON array from your AI chat. We&apos;ll append it to your existing {summary.total} questions automatically.
            </DialogDescription>
          </DialogHeader>
          <textarea
            rows={10}
            value={appendText}
            onChange={(e) => setAppendText(e.target.value)}
            placeholder="Paste the next [ ... ] batch here..."
            spellCheck={false}
            className="w-full px-3 py-2 text-xs font-mono border border-border rounded-md bg-background resize-y"
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAppendOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={handleAppendBatch} className="gap-1.5">
              <Plus className="w-4 h-4" />
              Append Batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Inline Quick-Fix & Preview Modal ── */}
      <Dialog
        open={editingIndex !== null && editForm !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingIndex(null);
            setEditForm(null);
          }
        }}
      >
        <DialogContent className="max-w-2xl max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Edit Question #{editingIndex !== null ? editingIndex + 1 : ''}
            </DialogTitle>
            <DialogDescription>
              Fix any missing field or check how math formulas render below. Changes update your pack immediately.
            </DialogDescription>
          </DialogHeader>

          {editForm && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Exam</label>
                  <select
                    value={editForm.exam}
                    onChange={(e) => {
                      const nextExam = e.target.value as ExamType;
                      setEditForm((prev) =>
                        prev
                          ? {
                              ...prev,
                              exam: nextExam,
                              subject: SUBJECTS_BY_EXAM[nextExam].includes(prev.subject)
                                ? prev.subject
                                : SUBJECTS_BY_EXAM[nextExam][0],
                            }
                          : prev,
                      );
                    }}
                    className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                  >
                    {EXAMS.map((ex) => (
                      <option key={ex} value={ex}>
                        {ex}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Subject</label>
                  <select
                    value={editForm.subject}
                    onChange={(e) =>
                      setEditForm((prev) =>
                        prev ? { ...prev, subject: e.target.value as Subject } : prev,
                      )
                    }
                    className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                  >
                    {SUBJECTS_BY_EXAM[editForm.exam].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Topic *</label>
                  <input
                    type="text"
                    value={editForm.topic}
                    onChange={(e) =>
                      setEditForm((prev) => (prev ? { ...prev, topic: e.target.value } : prev))
                    }
                    placeholder="e.g. Modern History"
                    className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                  />
                </div>

                {isGatSubject(editForm.subject) && (
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">NDA GAT Part</label>
                    <select
                      value={editForm.part || ''}
                      onChange={(e) =>
                        setEditForm((prev) =>
                          prev ? { ...prev, part: (e.target.value || null) as GatPart | null } : prev,
                        )
                      }
                      className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                    >
                      <option value="">Select Part</option>
                      <option value="A">Part A (English)</option>
                      <option value="B">Part B (General Knowledge)</option>
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Passage / Direction (Optional)
                </label>
                <textarea
                  rows={2}
                  value={editForm.passage ?? ''}
                  onChange={(e) =>
                    setEditForm((prev) => (prev ? { ...prev, passage: e.target.value } : prev))
                  }
                  className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Question Text *
                </label>
                <textarea
                  rows={3}
                  value={editForm.question}
                  onChange={(e) =>
                    setEditForm((prev) => (prev ? { ...prev, question: e.target.value } : prev))
                  }
                  className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                />
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-muted-foreground">
                  Answer Options * (select the correct answer)
                </label>
                {editForm.options.map((opt, optIdx) => (
                  <div key={optIdx} className="flex items-center gap-2">
                    <input
                      type="radio"
                      name="bulkEditCorrect"
                      checked={editForm.correctAnswer === optIdx}
                      onChange={() =>
                        setEditForm((prev) => (prev ? { ...prev, correctAnswer: optIdx } : prev))
                      }
                      className="accent-primary w-4 h-4 shrink-0"
                    />
                    <span className="text-xs font-semibold text-muted-foreground w-5">
                      {String.fromCharCode(65 + optIdx)}.
                    </span>
                    <input
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setEditForm((prev) => {
                          if (!prev) return prev;
                          const nextOpts = [...prev.options];
                          nextOpts[optIdx] = e.target.value;
                          return { ...prev, options: nextOpts };
                        })
                      }
                      className="flex-1 px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                    />
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">
                  Explanation
                </label>
                <textarea
                  rows={3}
                  value={editForm.explanation}
                  onChange={(e) =>
                    setEditForm((prev) => (prev ? { ...prev, explanation: e.target.value } : prev))
                  }
                  placeholder="Why is this option correct?"
                  className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                />
              </div>

              {/* Live Math Preview */}
              <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" />
                  Live Exam Preview
                </p>
                <div className="text-sm text-foreground">
                  <LatexRenderer content={editForm.question || '(Empty question)'} />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                  {editForm.options.map((opt, idx) => (
                    <div
                      key={idx}
                      className={`px-2.5 py-1.5 rounded border ${
                        idx === editForm.correctAnswer
                          ? 'border-success bg-success/10 text-foreground font-medium'
                          : 'border-border bg-background text-muted-foreground'
                      }`}
                    >
                      <span className="font-semibold mr-1">{String.fromCharCode(65 + idx)}.</span>
                      <LatexRenderer content={opt || '(Empty)'} as="span" />
                    </div>
                  ))}
                </div>
                {editForm.explanation.trim() && (
                  <div className="text-xs text-muted-foreground pt-1 border-t border-border/50">
                    <span className="font-semibold text-foreground">Explanation: </span>
                    <LatexRenderer content={editForm.explanation} as="span" />
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setEditingIndex(null);
                setEditForm(null);
              }}
            >
              Cancel
            </Button>
            <Button type="button" onClick={handleSaveQuickFix}>
              Save Question
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Pack Exported Modal ── */}
      <Dialog open={Boolean(exportModal)} onOpenChange={(open) => !open && setExportModal(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="w-5 h-5 text-success" />
              {exportModal?.openedIssue
                ? 'Almost Done — Attach Your Pack on GitHub'
                : 'Ready Pack Downloaded'}
            </DialogTitle>
            <DialogDescription>
              Saved <span className="font-mono text-foreground">{exportModal?.filename}</span> (
              {exportModal?.count} questions) to your device.
            </DialogDescription>
          </DialogHeader>

          {exportModal && (
            <div className="space-y-4 text-xs">
              {exportModal.openedIssue ? (
                <ol className="list-decimal pl-5 space-y-1.5 text-muted-foreground leading-relaxed">
                  <li>
                    In the GitHub tab that just opened, sign in to your free GitHub account if asked.
                  </li>
                  <li>
                    Drag <span className="font-mono text-foreground">{exportModal.filename}</span> into the message box (or tap the upload/paperclip button on your phone) to attach the full paper.
                  </li>
                  <li>
                    Tap <span className="font-semibold text-foreground">Submit new issue</span> — we&apos;ll verify and publish the paper for everyone!
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal pl-5 space-y-1.5 text-muted-foreground leading-relaxed">
                  <li>
                    Open{' '}
                    <a
                      href={GITHUB_REPO_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-medium text-primary hover:underline"
                    >
                      github.com/deepak-gurjar07/squadprep
                    </a>{' '}
                    and sign in to a free GitHub account.
                  </li>
                  <li>
                    Tap <span className="font-semibold text-foreground">Add file → Upload files</span> and select <span className="font-mono text-foreground">{exportModal.filename}</span> from your device.
                  </li>
                  <li>
                    Tap <span className="font-semibold text-foreground">Propose changes</span> — we&apos;ll review and add the full paper to SquadPrep!
                  </li>
                </ol>
              )}

              <details className="rounded-lg border border-border bg-muted/20 p-3">
                <summary className="cursor-pointer font-semibold text-foreground">
                  Advanced details (for developers)
                </summary>
                <div className="mt-3 space-y-3">
                  <div className="rounded-md border border-border bg-background p-2.5 space-y-1">
                    <p className="font-semibold text-foreground">File Verification Code (SHA-256)</p>
                    <p className="font-mono text-muted-foreground break-all">{exportModal.sha256}</p>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <p className="font-semibold text-foreground">Pack Index Entry</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs gap-1.5"
                        onClick={async () => {
                          await navigator.clipboard.writeText(exportModal.manifestSnippet);
                          setCopiedSnippet(true);
                          setTimeout(() => setCopiedSnippet(false), 2000);
                        }}
                      >
                        {copiedSnippet ? (
                          <Check className="w-3.5 h-3.5 text-success" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        {copiedSnippet ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    <pre className="p-3 rounded-lg bg-muted border border-border overflow-x-auto font-mono text-[11px] leading-relaxed">
                      {exportModal.manifestSnippet}
                    </pre>
                  </div>
                </div>
              </details>
            </div>
          )}

          <DialogFooter>
            <Button type="button" onClick={() => setExportModal(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}

export default function BulkPaperImporter() {
  const [meta, setMeta] = useState<BulkPackMeta>(() => createDefaultBulkPackMeta());
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-4 lg:sticky lg:top-20">
        <PdfToPackGuide meta={meta} />
      </div>
      <div className="lg:col-span-8">
        <BulkPaperValidator meta={meta} onMetaChange={setMeta} />
      </div>
    </div>
  );
}
