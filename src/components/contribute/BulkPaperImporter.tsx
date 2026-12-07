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
  FileUp,
  GitPullRequest,
  ImagePlus,
  Mail,
  Pencil,
  Plus,
  Trash2,
  Wand2,
  X,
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
import EmailContributionModal, {
  type EmailContributionPayload,
} from '@/components/contribute/EmailContributionModal';
import { computeSha256Hex, validatePackPayload } from '@/lib/offline/schema';
import { db } from '@/lib/offline/db';
import { fetchManifest } from '@/lib/offline/githubSync';
import {
  buildAiExtractionPrompt,
  extractTaxonomyFromManifest,
  type ExamTaxonomyMap,
} from '@/lib/contribute/extractionPrompt';
import {
  compressImageFileToDataUrl,
  isEmbeddedDataImage,
} from '@/lib/contribute/imageUpload';
import {
  autoWrapUnwrappedMath,
  hasUnwrappedMath,
} from '@/lib/contribute/mathLint';
import {
  getOptionImageUrl,
  getStemImageUrls,
  getTransformedImageUrl,
  onTransformError,
} from '@/lib/question-images';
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

const PACK_SUBJECTS_BY_EXAM: Record<ExamType, Subject[]> = {
  CDS: ['English', 'General Knowledge', 'Elementary Mathematics'],
  NDA: ['Mathematics', 'GAT'],
  AFCAT: ['Full', 'English', 'General Knowledge', 'Mathematics', 'Reasoning'],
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
const GITHUB_UPLOAD_PR_URL = `${GITHUB_REPO_URL}/upload/main/public/pyq-static/2026-08-17/papers`;

export interface BulkPackMeta {
  exam: ExamType;
  year: number;
  session: number | null;
  paper: number;
  defaultSubject: Subject;
  packTitle: string;
  titleManuallyEdited: boolean;
}

const BULK_META_STORAGE_KEY = 'squadprep:contribute:bulkPackMeta:v1';
const BULK_RAW_JSON_STORAGE_KEY = 'squadprep:contribute:bulkRawJson:v1';
const BULK_APPEND_TEXT_STORAGE_KEY = 'squadprep:contribute:bulkAppendText:v1';
const BULK_DRAFT_SESSION_KEY = 'contribute:bulkPaperDraft';
const LOCAL_STORAGE_MAX_CHARS = 1_500_000;

interface SavedBulkDraftPayload {
  rawJson: string;
  appendText: string;
  meta?: BulkPackMeta;
  updatedAt: string;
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

function sanitizeBulkPackMeta(raw: unknown): BulkPackMeta | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const exam: ExamType = EXAMS.includes(obj.exam as ExamType) ? (obj.exam as ExamType) : 'CDS';
  const allowedSubjects = PACK_SUBJECTS_BY_EXAM[exam];
  const defaultSubject: Subject = allowedSubjects.includes(obj.defaultSubject as Subject)
    ? (obj.defaultSubject as Subject)
    : allowedSubjects[0];
  const currentYear = new Date().getFullYear();
  const rawYear = Number(obj.year);
  const year = Number.isFinite(rawYear) && rawYear >= 1990 && rawYear <= 2100 ? rawYear : currentYear;
  const rawSession = obj.session === null || obj.session === '' ? null : Number(obj.session);
  const session =
    rawSession === null
      ? null
      : Number.isFinite(rawSession) && rawSession >= 1 && rawSession <= 4
        ? rawSession
        : 1;
  const rawPaper = Number(obj.paper);
  const paper = Number.isFinite(rawPaper) && rawPaper >= 1 && rawPaper <= 10 ? rawPaper : 1;
  const titleManuallyEdited = Boolean(obj.titleManuallyEdited);
  const packTitle =
    typeof obj.packTitle === 'string' && obj.packTitle.trim()
      ? obj.packTitle
      : buildDefaultPackTitle(exam, year, session, defaultSubject);
  return {
    exam,
    year,
    session,
    paper,
    defaultSubject,
    packTitle,
    titleManuallyEdited,
  };
}

export function loadSavedBulkPackMeta(): BulkPackMeta {
  try {
    const raw = window.localStorage.getItem(BULK_META_STORAGE_KEY);
    if (raw) {
      const parsed = sanitizeBulkPackMeta(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    // Ignore storage read errors (private browsing / restricted storage)
  }
  return createDefaultBulkPackMeta();
}

export function saveBulkPackMeta(meta: BulkPackMeta): void {
  try {
    window.localStorage.setItem(BULK_META_STORAGE_KEY, JSON.stringify(meta));
  } catch {
    // Ignore quota / privacy errors
  }
}

function readLocalStorageString(key: string): string {
  try {
    return window.localStorage.getItem(key) ?? '';
  } catch {
    return '';
  }
}

function persistBulkDraftSyncAndIdb(rawJson: string, appendText: string, meta: BulkPackMeta): void {
  saveBulkPackMeta(meta);
  try {
    if (!rawJson) {
      window.localStorage.removeItem(BULK_RAW_JSON_STORAGE_KEY);
    } else if (rawJson.length <= LOCAL_STORAGE_MAX_CHARS) {
      window.localStorage.setItem(BULK_RAW_JSON_STORAGE_KEY, rawJson);
    } else {
      // Too large for localStorage (e.g. many embedded diagrams); IndexedDB holds the full copy
      window.localStorage.removeItem(BULK_RAW_JSON_STORAGE_KEY);
    }

    if (!appendText) {
      window.localStorage.removeItem(BULK_APPEND_TEXT_STORAGE_KEY);
    } else if (appendText.length <= LOCAL_STORAGE_MAX_CHARS) {
      window.localStorage.setItem(BULK_APPEND_TEXT_STORAGE_KEY, appendText);
    } else {
      window.localStorage.removeItem(BULK_APPEND_TEXT_STORAGE_KEY);
    }
  } catch {
    // Quota exceeded or restricted storage — IndexedDB below still persists the full pack
    try {
      window.localStorage.removeItem(BULK_RAW_JSON_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }

  const now = new Date().toISOString();
  if (!rawJson && !appendText) {
    void db.sessions.delete(BULK_DRAFT_SESSION_KEY).catch(() => {});
    return;
  }

  const payload: SavedBulkDraftPayload = {
    rawJson,
    appendText,
    meta,
    updatedAt: now,
  };
  void db.sessions
    .put({
      sessionKey: BULK_DRAFT_SESSION_KEY,
      payload,
      updatedAt: now,
    })
    .catch(() => {});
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
  hasUnwrappedMath: boolean;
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
  const subjectLabel = subject === 'Full' ? 'Full Paper' : subject;
  return `${exam} ${year}${sessionLabel} — ${subjectLabel}`;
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
    /(?<!\\)\\(frac|forall|theta|times|tan|text|textbf|therefore|tilde|to|triangle|tau|beta|begin|because|binom|bar|big|bullet|right|rightarrow|Rightarrow|rightleftharpoons|rho|rceil|rfloor|neq|ne|notin|nu|nabla|natural|underline)/g;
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

// Exam-aware AI extraction prompt lives in @/lib/contribute/extractionPrompt.ts

const SAMPLE_QUESTIONS = (
  exam: ExamType,
  year: number,
  session: number | null,
  paper: number,
  subject: Subject,
) => {
  const paperId = buildPaperId(exam, year, session, paper);
  const prefix = `${exam}-${year}-${session ?? 0}-P${paper}`;
  const isFullAfcat = exam === 'AFCAT' && subject === 'Full';
  const subj1: Subject = isFullAfcat ? 'Mathematics' : subject;
  const subj2: Subject = isFullAfcat ? 'General Knowledge' : subject;
  const subj3: Subject = isFullAfcat ? 'English' : subject;
  return [
    {
      id: `${prefix}-Q001`,
      questionCode: `${prefix}-Q001`,
      paperId,
      exam,
      subject: subj1,
      part: isGatSubject(subj1) ? 'B' : null,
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
      subject: subj2,
      part: isGatSubject(subj2) ? 'B' : null,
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
      subject: subj3,
      part: isGatSubject(subj3) ? 'A' : null,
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
  const [manifestTaxonomy, setManifestTaxonomy] = useState<ExamTaxonomyMap | undefined>(undefined);

  useEffect(() => {
    let active = true;
    fetchManifest(false)
      .then((mf) => {
        if (active) setManifestTaxonomy(extractTaxonomyFromManifest(mf));
      })
      .catch(() => {
        // Fallback taxonomy inside extractionPrompt.ts will be used automatically
      });
    return () => {
      active = false;
    };
  }, []);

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
        manifestTaxonomy,
      }),
    [meta, manifestTaxonomy],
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
    <section className="rounded-xl border border-border bg-card p-5 space-y-4">
      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">PDF to Pack Guide</h2>
        <p className="text-xs text-muted-foreground leading-relaxed">
          Convert any UPSC or AFCAT PDF using ChatGPT, Gemini, or Claude.
        </p>
      </div>

      <div className="space-y-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          onClick={handleCopyPrompt}
          className="w-full gap-1.5 font-medium"
        >
          {copiedPrompt ? <Check className="w-4 h-4 text-success" /> : <Copy className="w-4 h-4" />}
          {copiedPrompt ? 'AI Prompt Copied' : 'Copy AI Extraction Prompt'}
        </Button>
        <div className="flex justify-center">
          <button
            type="button"
            onClick={() => setPromptPreviewOpen((prev) => !prev)}
            className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors"
          >
            {promptPreviewOpen ? 'Hide prompt' : 'Preview prompt'}
            <ChevronDown
              className={`w-3.5 h-3.5 transition-transform ${promptPreviewOpen ? 'rotate-180' : ''}`}
            />
          </button>
        </div>
      </div>

      {promptPreviewOpen && (
        <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[11px] font-medium text-foreground">
              Prompt for {meta.exam} {meta.year}
            </p>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={handleCopyPrompt}
              className="h-6 px-2 text-xs gap-1"
            >
              {copiedPrompt ? <Check className="w-3 h-3 text-success" /> : <Copy className="w-3 h-3" />}
              {copiedPrompt ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <pre className="p-2.5 rounded-md bg-background border border-border text-[11px] font-mono text-foreground overflow-x-auto max-h-56 overflow-y-auto whitespace-pre-wrap leading-relaxed">
            {aiPrompt}
          </pre>
        </div>
      )}

      <ol className="divide-y divide-border/60 text-xs">
        <li className="py-3 first:pt-1 space-y-1">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-muted text-foreground text-[11px] font-semibold shrink-0">
              1
            </span>
            Get official PDFs
          </div>
          <p className="text-muted-foreground leading-relaxed pl-7">
            Download the Question Paper PDF and Official Answer Key PDF from upsc.gov.in or the AFCAT portal.
          </p>
        </li>

        <li className="py-3 space-y-1">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-muted text-foreground text-[11px] font-semibold shrink-0">
              2
            </span>
            Extract 25 questions per batch
          </div>
          <p className="text-muted-foreground leading-relaxed pl-7">
            Set Exam &amp; Year on the right, copy the prompt above, attach both PDFs in your AI chat, and paste.
          </p>
        </li>

        <li className="py-3 last:pb-0 space-y-1">
          <div className="flex items-center gap-2 font-medium text-foreground">
            <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-muted text-foreground text-[11px] font-semibold shrink-0">
              3
            </span>
            Attach diagrams &amp; submit
          </div>
          <p className="text-muted-foreground leading-relaxed pl-7">
            Paste batches into the validator, use <span className="font-medium text-foreground">Fix</span> to attach any diagram images, then send via Email or GitHub PR.
          </p>
        </li>
      </ol>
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

  // Raw JSON input + drop state (restored synchronously from localStorage, hydrated from IndexedDB for large packs)
  const [rawJson, setRawJson] = useState<string>(() =>
    readLocalStorageString(BULK_RAW_JSON_STORAGE_KEY),
  );
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Append Batch modal (preserve in-progress batch paste across app-switch reloads)
  const [appendOpen, setAppendOpen] = useState(false);
  const [appendText, setAppendText] = useState<string>(() =>
    readLocalStorageString(BULK_APPEND_TEXT_STORAGE_KEY),
  );

  const rawJsonRef = useRef(rawJson);
  const appendTextRef = useRef(appendText);
  const metaRef = useRef(meta);
  const hydratedRef = useRef(false);
  const userTouchedRef = useRef(false);

  rawJsonRef.current = rawJson;
  appendTextRef.current = appendText;
  metaRef.current = meta;

  // Hydrate large packs (e.g. >1.5 MB with diagrams) from IndexedDB if localStorage didn't hold them
  useEffect(() => {
    let active = true;
    db.sessions
      .get(BULK_DRAFT_SESSION_KEY)
      .then((row) => {
        if (!active) return;
        const saved = row?.payload as SavedBulkDraftPayload | undefined;
        if (saved && !userTouchedRef.current) {
          if (!rawJsonRef.current && typeof saved.rawJson === 'string' && saved.rawJson) {
            setRawJson(saved.rawJson);
          }
          if (!appendTextRef.current && typeof saved.appendText === 'string' && saved.appendText) {
            setAppendText(saved.appendText);
          }
          if (saved.meta && !readLocalStorageString(BULK_META_STORAGE_KEY)) {
            const safeMeta = sanitizeBulkPackMeta(saved.meta);
            if (safeMeta) {
              onMetaChange(() => safeMeta);
            }
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) hydratedRef.current = true;
      });
    return () => {
      active = false;
    };
  }, [onMetaChange]);

  // Persist rawJson / appendText / meta after edits (short debounce for smooth typing + immediate flush on app switch)
  useEffect(() => {
    if (!hydratedRef.current && !userTouchedRef.current) return;
    const timer = window.setTimeout(() => {
      persistBulkDraftSyncAndIdb(rawJson, appendText, meta);
    }, 250);
    return () => window.clearTimeout(timer);
  }, [rawJson, appendText, meta]);

  useEffect(() => {
    const flushNow = () => {
      if (!hydratedRef.current && !userTouchedRef.current) return;
      persistBulkDraftSyncAndIdb(rawJsonRef.current, appendTextRef.current, metaRef.current);
    };
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushNow();
    };
    window.addEventListener('pagehide', flushNow);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      window.removeEventListener('pagehide', flushNow);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, []);

  // Quick-Fix / Preview modal for a single question in the pack
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editForm, setEditForm] = useState<NormalizedQuestion | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const stemImageInputRef = useRef<HTMLInputElement | null>(null);

  // Checklist filter
  const [showAllQuestions, setShowAllQuestions] = useState(false);

  // Precomputed SHA-256 digest so "Upload as Pull Request" stays synchronous for mobile popups
  const [packDigest, setPackDigest] = useState<string>('');

  // Export success modal
  const [exportModal, setExportModal] = useState<{
    filename: string;
    sha256: string;
    count: number;
    manifestSnippet: string;
    openedPrUpload: boolean;
  } | null>(null);
  const [emailModalPayload, setEmailModalPayload] = useState<EmailContributionPayload | null>(null);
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

      // Subject (each individual question in a Full AFCAT paper must map to a concrete subject)
      const fallbackSubject: Subject =
        defaultSubject === 'Full' ? SUBJECTS_BY_EXAM[resolvedExam][0] : defaultSubject;
      let resolvedSubject: Subject = fallbackSubject;
      const rawSubjectStr =
        raw.subject !== undefined && raw.subject !== null ? String(raw.subject).trim() : '';
      if (rawSubjectStr !== '') {
        if (rawSubjectStr === 'Full') {
          errors.push(
            `Question #${qNum}: assign a specific subject (${SUBJECTS_BY_EXAM[resolvedExam].join(', ')}) instead of "Full"`,
          );
        } else if (ALL_VALID_SUBJECTS.has(rawSubjectStr)) {
          resolvedSubject = rawSubjectStr as Subject;
        } else {
          errors.push(
            `Question #${qNum}: subject "${rawSubjectStr}" is not valid (use ${SUBJECTS_BY_EXAM[resolvedExam].join(', ')})`,
          );
        }
      } else if (defaultSubject === 'Full') {
        errors.push(
          `Question #${qNum}: missing "subject" — assign one of ${SUBJECTS_BY_EXAM[resolvedExam].join(', ')}`,
        );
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

      // Question text (allow short/empty text when a stem diagram image is attached)
      const question = typeof raw.question === 'string' ? raw.question.trim() : '';
      const hasStemImage =
        (typeof raw.image_url === 'string' && raw.image_url.trim().length > 0) ||
        (Array.isArray(raw.question_image_urls) &&
          raw.question_image_urls.some((u) => typeof u === 'string' && u.trim().length > 0));
      if (question.length < 3 && !hasStemImage) {
        errors.push(`Question #${qNum}: write the question text (or attach a diagram image URL)`);
      }

      // Options (allow empty text when an option image URL is provided for that index)
      const rawOptionImages = Array.isArray(raw.option_image_urls) ? raw.option_image_urls : null;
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
          const optImg = rawOptionImages?.[optIdx];
          const hasOptImg = typeof optImg === 'string' && optImg.trim().length > 0;
          if (!opt && !hasOptImg) {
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

      // Unwrapped math / science formulas / special symbols / Markdown tables
      const questionHasUnwrappedMath =
        hasUnwrappedMath(question) ||
        hasUnwrappedMath(passage) ||
        hasUnwrappedMath(explanation) ||
        options.some((opt) => hasUnwrappedMath(opt));
      if (questionHasUnwrappedMath) {
        warnings.push(
          `Question #${qNum} has unwrapped equation/formula/table missing $...$ (tap Auto-Fix Math above)`,
        );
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
        hasUnwrappedMath: questionHasUnwrappedMath,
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
    const unwrappedMathCount = checkedQuestions.filter((q) => q.hasUnwrappedMath).length;
    const embeddedImageCount = checkedQuestions.reduce((acc, q) => {
      const stemCount = getStemImageUrls(q.normalized).filter((u) => isEmbeddedDataImage(u)).length;
      const optCount = (q.normalized.option_image_urls ?? []).filter((u) => isEmbeddedDataImage(u)).length;
      return acc + stemCount + optCount;
    }, 0);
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
      unwrappedMathCount,
      embeddedImageCount,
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
    const nextRaw = JSON.stringify(combined, null, 2);
    userTouchedRef.current = true;
    setRawJson(nextRaw);
    persistBulkDraftSyncAndIdb(nextRaw, appendTextRef.current, metaRef.current);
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
      const nextRaw = JSON.stringify(merged, null, 2);
      userTouchedRef.current = true;
      setRawJson(nextRaw);
      setAppendText('');
      setAppendOpen(false);
      persistBulkDraftSyncAndIdb(nextRaw, '', metaRef.current);
      toast.success(`Appended ${retry.items.length} questions (total: ${merged.length}).`);
      return;
    }
    if (res.items.length === 0) {
      toast.error('Paste a JSON batch first.');
      return;
    }
    const base = parsed.parseError ? [] : parsed.items;
    const merged = [...base, ...res.items];
    const nextRaw = JSON.stringify(merged, null, 2);
    userTouchedRef.current = true;
    setRawJson(nextRaw);
    setAppendText('');
    setAppendOpen(false);
    persistBulkDraftSyncAndIdb(nextRaw, '', metaRef.current);
    toast.success(`Appended ${res.items.length} questions (total: ${merged.length}).`);
  };

  const handleAutoRepairJson = () => {
    const repaired = attemptAiJsonRepair(rawJson);
    const check = parseRawBulkJson(repaired);
    userTouchedRef.current = true;
    setRawJson(repaired);
    persistBulkDraftSyncAndIdb(repaired, appendTextRef.current, metaRef.current);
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
      const nextRaw = JSON.stringify(updated, null, 2);
      userTouchedRef.current = true;
      setRawJson(nextRaw);
      persistBulkDraftSyncAndIdb(nextRaw, appendTextRef.current, metaRef.current);
      toast.success(`Converted ${fixedCount} letter answer${fixedCount === 1 ? '' : 's'} (A–D → 0–3).`);
    }
  };

  const handleAutoFixUnwrappedMath = () => {
    if (parsed.parseError || parsed.items.length === 0) return;
    let fixedQuestions = 0;
    const updated = parsed.items.map((item) => {
      let changed = false;
      const next: RawQuestionRecord = { ...item };

      for (const field of ['question', 'passage', 'explanation'] as const) {
        if (typeof next[field] === 'string' && next[field].trim()) {
          const wrapped = autoWrapUnwrappedMath(next[field]);
          if (wrapped !== next[field]) {
            next[field] = wrapped;
            changed = true;
          }
        }
      }

      if (Array.isArray(next.options)) {
        const nextOpts = next.options.map((opt) => {
          if (typeof opt === 'string' && opt.trim()) {
            const wrapped = autoWrapUnwrappedMath(opt);
            if (wrapped !== opt) {
              changed = true;
              return wrapped;
            }
          }
          return opt;
        });
        if (changed) next.options = nextOpts;
      }

      if (changed) fixedQuestions += 1;
      return next;
    });

    if (fixedQuestions > 0) {
      const nextRaw = JSON.stringify(updated, null, 2);
      userTouchedRef.current = true;
      setRawJson(nextRaw);
      persistBulkDraftSyncAndIdb(nextRaw, appendTextRef.current, metaRef.current);
      toast.success(
        `Wrapped equations, formulas, and tables in $...$ across ${fixedQuestions} question${fixedQuestions === 1 ? '' : 's'}.`,
      );
    } else {
      toast.info('All equations and formulas are already wrapped in $...$.');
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

  const handleUploadStemImages = async (files: FileList | null) => {
    if (!files || files.length === 0 || !editForm) return;
    setUploadingSlot('stem');
    try {
      const existing = getStemImageUrls(editForm);
      const added: string[] = [];
      let totalKb = 0;
      for (const file of Array.from(files)) {
        const res = await compressImageFileToDataUrl(file, 1200);
        added.push(res.dataUrl);
        totalKb += res.sizeKb;
      }
      const combined = [...existing, ...added];
      setEditForm((prev) =>
        prev
          ? {
              ...prev,
              image_url: combined[0] ?? null,
              question_image_urls: combined,
            }
          : prev,
      );
      toast.success(
        `Attached ${added.length} diagram${added.length === 1 ? '' : 's'} (${totalKb} KB).`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not attach image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveStemImage = (removeIdx: number) => {
    setEditForm((prev) => {
      if (!prev) return prev;
      const next = getStemImageUrls(prev).filter((_, i) => i !== removeIdx);
      return {
        ...prev,
        image_url: next[0] ?? null,
        question_image_urls: next.length > 0 ? next : null,
      };
    });
  };

  const handleUploadOptionImage = async (optIdx: number, files: FileList | null) => {
    const file = files?.[0];
    if (!file || !editForm) return;
    setUploadingSlot(`opt-${optIdx}`);
    try {
      const res = await compressImageFileToDataUrl(file, 600);
      setEditForm((prev) => {
        if (!prev) return prev;
        const nextOptImgs: (string | null)[] = Array.from(
          { length: prev.options.length },
          (_, i) => prev.option_image_urls?.[i] ?? null,
        );
        nextOptImgs[optIdx] = res.dataUrl;
        return { ...prev, option_image_urls: nextOptImgs };
      });
      toast.success(`Attached Option ${String.fromCharCode(65 + optIdx)} image (${res.sizeKb} KB).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not attach option image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveOptionImage = (optIdx: number) => {
    setEditForm((prev) => {
      if (!prev) return prev;
      const nextOptImgs: (string | null)[] = Array.from(
        { length: prev.options.length },
        (_, i) => prev.option_image_urls?.[i] ?? null,
      );
      nextOptImgs[optIdx] = null;
      const anyRemaining = nextOptImgs.some((u) => typeof u === 'string' && u.trim().length > 0);
      return { ...prev, option_image_urls: anyRemaining ? nextOptImgs : null };
    });
  };

  const handleSaveQuickFix = () => {
    if (editingIndex === null || !editForm) return;
    const stemImgs = getStemImageUrls(editForm);
    const hasOptImgs = Array.isArray(editForm.option_image_urls)
      ? editForm.option_image_urls.some((u) => typeof u === 'string' && u.trim().length > 0)
      : false;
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
      image_url: stemImgs[0] ?? null,
      question_image_urls: stemImgs.length > 0 ? stemImgs : null,
      option_image_urls: hasOptImgs
        ? editForm.options.map((_, i) => editForm.option_image_urls?.[i] ?? null)
        : null,
      passage_image_url: editForm.passage_image_url ?? null,
      explanation_image_url: editForm.explanation_image_url ?? null,
      question: editForm.question.trim(),
      options: editForm.options.map((o) => o.trim()),
      correctAnswer: editForm.correctAnswer,
      explanation: editForm.explanation.trim(),
      pyqYear: editForm.pyqYear,
      pyqSession: editForm.pyqSession,
      pyqPaper: editForm.pyqPaper,
    };
    const nextRaw = JSON.stringify(nextItems, null, 2);
    userTouchedRef.current = true;
    setRawJson(nextRaw);
    persistBulkDraftSyncAndIdb(nextRaw, appendTextRef.current, metaRef.current);
    setEditingIndex(null);
    setEditForm(null);
    toast.success(`Updated Question #${editingIndex + 1}.`);
  };

  const handleDeleteQuestion = (index: number) => {
    const nextItems = parsed.items.filter((_, idx) => idx !== index);
    const nextRaw = nextItems.length > 0 ? JSON.stringify(nextItems, null, 2) : '';
    userTouchedRef.current = true;
    setRawJson(nextRaw);
    persistBulkDraftSyncAndIdb(nextRaw, appendTextRef.current, metaRef.current);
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
      openedPrUpload: false,
    });
    if (summary.withWarningsOnly.length > 0) {
      toast.warning(
        `Downloaded ${result.count} questions (${summary.withWarningsOnly.length} still missing an explanation — you can add them anytime).`,
      );
    } else {
      toast.success(`Downloaded ready pack (${result.count} questions)!`);
    }
  };

  const handleUploadAsPr = () => {
    const result = triggerDownloadPack();
    if (!result) return;

    const link = document.createElement('a');
    link.href = GITHUB_UPLOAD_PR_URL;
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
      openedPrUpload: true,
    });
    toast.success('Downloaded pack & opened GitHub PR upload — drop the .json file and tap Propose changes!');
  };

  const handleOpenEmailContribution = () => {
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
      return;
    }

    const schemaCheck = validatePackPayload(canonicalPackBuild.payload);
    if (!schemaCheck.valid) {
      toast.error(
        `Pack check failed: ${schemaCheck.issues[0]?.message ?? 'Please review highlighted questions.'}`,
      );
      return;
    }

    setEmailModalPayload({
      submissionType: 'Full Paper Pack',
      title: canonicalPackBuild.cleanTitle,
      exam,
      questionCount: summary.total,
      embeddedImageCount: summary.embeddedImageCount,
      filename: canonicalPackBuild.filename,
      packJson: canonicalPackBuild.jsonString,
    });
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
    <section className="rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5">
      <div className="border-b border-border/60 pb-3.5">
        <h2 className="text-base font-semibold text-foreground">Paper Pack Validator</h2>
        <p className="text-xs text-muted-foreground mt-0.5">
          Paste AI-extracted JSON or drop <span className="font-mono">.json</span> files (up to 150 questions) to validate and submit.
        </p>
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
              const nextSubj = PACK_SUBJECTS_BY_EXAM[nextExam][0];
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
            Subject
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
            {PACK_SUBJECTS_BY_EXAM[exam].map((s) => (
              <option key={s} value={s}>
                {s === 'Full' ? 'Full (All 4 Subjects — 100 Qs)' : s}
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

      {/* Unified Drop + Paste JSON Input */}
      <div className="space-y-2">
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
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-xs font-medium text-foreground">Questions JSON</label>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => fileInputRef.current?.click()}
              className="h-7 text-xs gap-1.5 whitespace-nowrap"
            >
              <FileUp className="w-3.5 h-3.5" />
              Upload .json
            </Button>
            {summary.total > 0 && !parsed.parseError && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setAppendOpen(true)}
                className="h-7 text-xs gap-1 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Batch
              </Button>
            )}
            {!rawJson.trim() && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  userTouchedRef.current = true;
                  const sample = JSON.stringify(
                    SAMPLE_QUESTIONS(exam, year, session, paper, defaultSubject),
                    null,
                    2,
                  );
                  setRawJson(sample);
                  persistBulkDraftSyncAndIdb(sample, appendTextRef.current, metaRef.current);
                }}
                className="h-7 text-xs text-primary whitespace-nowrap"
              >
                Try Sample
              </Button>
            )}
            {rawJson.trim() && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  userTouchedRef.current = true;
                  setRawJson('');
                  setAppendText('');
                  persistBulkDraftSyncAndIdb('', '', metaRef.current);
                }}
                className="h-7 text-xs text-muted-foreground hover:text-destructive gap-1 whitespace-nowrap"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </Button>
            )}
          </div>
        </div>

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
          className={`rounded-lg transition-colors ${
            isDragging ? 'ring-2 ring-primary/40 bg-primary/5' : ''
          }`}
        >
          <textarea
            rows={8}
            value={rawJson}
            onChange={(e) => {
              userTouchedRef.current = true;
              setRawJson(e.target.value);
            }}
            placeholder={`Paste the JSON list from ChatGPT / Gemini / Claude or drop .json file(s) here...\n\nExample:\n[\n  {\n    "topic": "Trigonometry",\n    "question": "If $\\\\sin\\\\theta = \\\\frac{3}{5}$, find $\\\\cos\\\\theta$.",\n    "options": ["4/5", "3/4", "5/4", "1/2"],\n    "correctAnswer": 0,\n    "explanation": "Using $\\\\sin^2\\\\theta + \\\\cos^2\\\\theta = 1$, we get $\\\\cos\\\\theta = 4/5$."\n  }\n]`}
            spellCheck={false}
            className={`w-full px-3 py-2.5 text-xs font-mono border rounded-lg bg-background resize-y leading-relaxed ${
              isDragging ? 'border-primary' : 'border-border'
            }`}
          />
        </div>

        <p className="text-[11px] text-muted-foreground">
          Drop multiple batch files or paste batches one after another — markdown fences are stripped automatically.
        </p>
      </div>

      {/* Live Validation Results (only shown once JSON is entered) */}
      {rawJson.trim() && (
        <div className="space-y-3">
          {parsed.parseError ? (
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
                        ? `${summary.withErrors.length} question${summary.withErrors.length === 1 ? '' : 's'} must be fixed before exporting.${summary.withWarningsOnly.length > 0 ? ` ${summary.withWarningsOnly.length} also have formatting or explanation warnings.` : ''}`
                        : summary.withWarningsOnly.length > 0
                          ? `All ${summary.total} questions pass format checks. ${summary.withWarningsOnly.length} question${summary.withWarningsOnly.length === 1 ? '' : 's'} have warnings (${summary.unwrappedMathCount > 0 ? 'unwrapped math/formulas or ' : ''}missing explanations).`
                          : `Every question has clean options, properly wrapped math, a valid answer key (A–D), and an explanation.`}
                  </p>
                </div>
              </div>

              {(summary.letterAnswerCount > 0 || summary.unwrappedMathCount > 0) && (
                <div className="flex flex-wrap items-center gap-2">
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
                  {summary.unwrappedMathCount > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleAutoFixUnwrappedMath}
                      className="h-7 text-xs gap-1.5"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Auto-Fix Math &amp; Tables ($...$) in {summary.unwrappedMathCount} Q{summary.unwrappedMathCount === 1 ? '' : 's'}
                    </Button>
                  )}
                </div>
              )}

              {Object.keys(summary.subjectCounts).length > 0 && (
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 text-[11px] text-muted-foreground border-t border-border/50">
                  <span className="font-semibold text-foreground">Subjects found:</span>
                  {Object.entries(summary.subjectCounts).map(([subj, count]) => (
                    <span key={subj}>
                      {subj} <span className="font-semibold text-foreground">({count})</span>
                    </span>
                  ))}
                  {summary.embeddedImageCount > 0 && (
                    <span className="inline-flex items-center gap-1 text-primary font-medium">
                      <ImagePlus className="w-3 h-3" />
                      {summary.embeddedImageCount} uploaded diagram{summary.embeddedImageCount === 1 ? '' : 's'} (auto-hosted on merge)
                    </span>
                  )}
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

            {visibleChecklistItems.length > 0 && (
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
            )}
          </>
          )}
        </div>
      )}

      {/* Submit Dock */}
      <div className="border-t border-border/60 pt-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {summary.canExport ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
              {summary.total} question{summary.total === 1 ? '' : 's'} ready to submit
            </span>
          ) : summary.total > 0 ? (
            'Resolve highlighted issues above to submit.'
          ) : (
            'Paste or upload questions above to enable submission.'
          )}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleDownloadPack}
            disabled={!summary.canExport}
            className="gap-1.5 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Download .json
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleUploadAsPr}
            disabled={!summary.canExport}
            className="gap-1.5 whitespace-nowrap"
          >
            <GitPullRequest className="w-3.5 h-3.5" />
            GitHub PR
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleOpenEmailContribution}
            disabled={!summary.canExport}
            className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90 whitespace-nowrap"
          >
            <Mail className="w-4 h-4" />
            Send via Email (No GitHub)
          </Button>
        </div>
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
            onChange={(e) => {
              userTouchedRef.current = true;
              setAppendText(e.target.value);
            }}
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
                <div className="flex items-center justify-between gap-2 mb-1">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Question Text *
                  </label>
                  <div>
                    <input
                      ref={stemImageInputRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                      multiple
                      onChange={(e) => {
                        void handleUploadStemImages(e.target.files);
                        e.target.value = '';
                      }}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={uploadingSlot !== null}
                      onClick={() => stemImageInputRef.current?.click()}
                      className="h-7 px-2 text-xs gap-1"
                    >
                      <ImagePlus className="w-3.5 h-3.5 text-primary" />
                      {uploadingSlot === 'stem' ? 'Compressing...' : 'Upload Question Diagram'}
                    </Button>
                  </div>
                </div>
                <textarea
                  rows={3}
                  value={editForm.question}
                  onChange={(e) =>
                    setEditForm((prev) => (prev ? { ...prev, question: e.target.value } : prev))
                  }
                  className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                />
                {getStemImageUrls(editForm).length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-2">
                    {getStemImageUrls(editForm).map((imgUrl, imgIdx) => (
                      <div
                        key={imgIdx}
                        className="relative group rounded-md border border-border bg-white p-1"
                      >
                        <img
                          src={getTransformedImageUrl(imgUrl, 400)}
                          onError={onTransformError}
                          alt={`Stem diagram ${imgIdx + 1}`}
                          className="h-20 w-auto max-w-[180px] object-contain rounded"
                        />
                        <button
                          type="button"
                          onClick={() => handleRemoveStemImage(imgIdx)}
                          aria-label={`Remove diagram ${imgIdx + 1}`}
                          className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow hover:opacity-90"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-medium text-muted-foreground">
                  Answer Options * (select the correct answer — use the image icon for figure options)
                </label>
                {editForm.options.map((opt, optIdx) => {
                  const optImg = getOptionImageUrl(editForm, optIdx);
                  const optLetter = String.fromCharCode(65 + optIdx);
                  const optInputId = `bulk-opt-img-${optIdx}`;
                  return (
                    <div key={optIdx} className="space-y-1.5">
                      <div className="flex items-center gap-2">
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
                          {optLetter}.
                        </span>
                        <input
                          type="text"
                          value={opt}
                          placeholder={optImg ? `Optional caption for Option ${optLetter}` : `Option ${optLetter}`}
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
                        <input
                          id={optInputId}
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                          onChange={(e) => {
                            void handleUploadOptionImage(optIdx, e.target.files);
                            e.target.value = '';
                          }}
                          className="hidden"
                        />
                        <label
                          htmlFor={optInputId}
                          title={optImg ? `Replace image for Option ${optLetter}` : `Upload image for Option ${optLetter}`}
                          aria-label={optImg ? `Replace image for Option ${optLetter}` : `Upload image for Option ${optLetter}`}
                          className={`inline-flex items-center justify-center w-8 h-8 rounded-md border transition-colors cursor-pointer shrink-0 ${
                            optImg
                              ? 'border-primary/40 bg-primary/10 text-primary'
                              : 'border-border bg-background hover:bg-muted text-muted-foreground hover:text-foreground'
                          }`}
                        >
                          <ImagePlus className="w-3.5 h-3.5" />
                        </label>
                      </div>
                      {optImg && (
                        <div className="pl-11 flex items-center gap-2">
                          <div className="relative rounded border border-border bg-white p-1">
                            <img
                              src={getTransformedImageUrl(optImg, 300)}
                              onError={onTransformError}
                              alt={`Option ${optLetter} diagram`}
                              className="h-14 w-auto max-w-[140px] object-contain rounded"
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveOptionImage(optIdx)}
                              aria-label={`Remove Option ${optLetter} image`}
                              className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow hover:opacity-90"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                          <span className="text-[11px] text-muted-foreground">
                            {isEmbeddedDataImage(optImg) ? 'Embedded image (auto-hosted on merge)' : optImg}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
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

              {/* Live Math & Diagram Preview */}
              <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" />
                  Live Exam Preview
                </p>
                <div className="text-sm text-foreground">
                  <LatexRenderer content={editForm.question || '(Empty question)'} />
                </div>
                {getStemImageUrls(editForm).length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {getStemImageUrls(editForm).map((imgUrl, idx) => (
                      <div key={idx} className="space-y-1">
                        <img
                          src={getTransformedImageUrl(imgUrl, 600)}
                          onError={onTransformError}
                          alt={`Question diagram ${idx + 1}`}
                          className="max-h-36 max-w-full rounded border border-border bg-white p-1"
                        />
                        <p className="text-[10px] font-mono text-muted-foreground break-all">
                          {isEmbeddedDataImage(imgUrl)
                            ? 'Embedded diagram (auto-hosted on merge)'
                            : imgUrl}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                  {editForm.options.map((opt, idx) => {
                    const optImg = getOptionImageUrl(editForm, idx);
                    return (
                      <div
                        key={idx}
                        className={`px-2.5 py-1.5 rounded border flex flex-wrap items-center gap-1.5 ${
                          idx === editForm.correctAnswer
                            ? 'border-success bg-success/10 text-foreground font-medium'
                            : 'border-border bg-background text-muted-foreground'
                        }`}
                      >
                        <span className="font-semibold">{String.fromCharCode(65 + idx)}.</span>
                        {optImg && (
                          <img
                            src={getTransformedImageUrl(optImg, 400)}
                            onError={onTransformError}
                            alt={`Option ${String.fromCharCode(65 + idx)}`}
                            className="max-h-20 w-auto object-contain rounded border border-border bg-white p-0.5"
                          />
                        )}
                        {opt ? (
                          <LatexRenderer content={opt} as="span" />
                        ) : !optImg ? (
                          <span className="italic">(Empty)</span>
                        ) : null}
                      </div>
                    );
                  })}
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
              <GitPullRequest className="w-5 h-5 text-success" />
              {exportModal?.openedPrUpload
                ? 'Almost Done — Drop Your Pack to Open a PR'
                : 'Ready Pack Downloaded'}
            </DialogTitle>
            <DialogDescription>
              Saved <span className="font-mono text-foreground">{exportModal?.filename}</span> (
              {exportModal?.count} questions) to your device.
            </DialogDescription>
          </DialogHeader>

          {exportModal && (
            <div className="space-y-4 text-xs">
              <ol className="list-decimal pl-5 space-y-1.5 text-muted-foreground leading-relaxed">
                <li>
                  {exportModal.openedPrUpload ? (
                    <>In the GitHub upload tab that just opened, sign in if prompted.</>
                  ) : (
                    <>
                      Open the{' '}
                      <a
                        href={GITHUB_UPLOAD_PR_URL}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-primary hover:underline inline-flex items-center gap-0.5"
                      >
                        GitHub Papers Upload Page
                        <ExternalLink className="w-3 h-3" />
                      </a>{' '}
                      and sign in if prompted.
                    </>
                  )}
                </li>
                <li>
                  Drag &amp; drop <span className="font-mono text-foreground">{exportModal.filename}</span> into the upload box (any diagrams you uploaded are already packed inside!).
                </li>
                <li>
                  Choose <span className="font-semibold text-foreground">Create a new branch / Propose changes</span> → tap <span className="font-semibold text-foreground">Create Pull Request</span>. Once merged, SquadPrep automatically extracts images, rebuilds subject packs, and publishes live!
                </li>
              </ol>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={GITHUB_UPLOAD_PR_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-cta text-cta-foreground font-medium hover:bg-cta/90 transition-colors"
                >
                  <GitPullRequest className="w-3.5 h-3.5" />
                  Open GitHub PR Upload Page
                  <ExternalLink className="w-3 h-3" />
                </a>
              </div>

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

      {/* ── No-GitHub Email Proposal Modal ── */}
      <EmailContributionModal
        payload={emailModalPayload}
        onClose={() => setEmailModalPayload(null)}
        onDownloadFallback={() => {
          triggerDownloadPack();
        }}
        onSwitchToPr={handleUploadAsPr}
      />
    </section>
  );
}

export default function BulkPaperImporter() {
  const [meta, setMeta] = useState<BulkPackMeta>(() => loadSavedBulkPackMeta());
  const handleMetaChange = (updater: (prev: BulkPackMeta) => BulkPackMeta) => {
    setMeta((prev) => {
      const next = updater(prev);
      saveBulkPackMeta(next);
      return next;
    });
  };
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <div className="lg:col-span-4 lg:sticky lg:top-20">
        <PdfToPackGuide meta={meta} />
      </div>
      <div className="lg:col-span-8">
        <BulkPaperValidator meta={meta} onMetaChange={handleMetaChange} />
      </div>
    </div>
  );
}
