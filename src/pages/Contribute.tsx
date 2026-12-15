import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Plus,
  Trash2,
  Download,
  CheckCircle2,
  AlertTriangle,
  Search,
  Copy,
  Check,
  GitPullRequest,
  FileEdit,
  FileJson,
  FileUp,
  Eye,
  Save,
  ChevronDown,
  ExternalLink,
  ImagePlus,
  FileStack,
  FolderOpen,
  HelpCircle,
  Mail,
  RefreshCw,
  Wand2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  BulkPaperValidator,
  loadSavedBulkPackMeta,
  PdfToPackGuide,
  saveBulkPackMeta,
  type BulkPackMeta,
} from '@/components/contribute/BulkPaperImporter';
import EmailContributionModal, {
  type EmailContributionPayload,
} from '@/components/contribute/EmailContributionModal';
import LatexRenderer from '@/components/LatexRenderer';
import SEO from '@/components/SEO';
import { db, type LocalQuestionDraft, type QuestionPool, type StoredQuestion } from '@/lib/offline/db';
import { syncAllSubjectPacks, warmPacksForExamSubject } from '@/lib/offline/githubSync';
import {
  computeSha256Hex,
  validatePackPayload,
  validateQuestionPayload,
} from '@/lib/offline/schema';
import {
  compressImageFileToDataUrl,
  isEmbeddedDataImage,
} from '@/lib/contribute/imageUpload';
import {
  autoWrapUnwrappedMath,
  hasUnwrappedMath,
} from '@/lib/contribute/mathLint';
import {
  autoCleanSafeMetaText,
  detectMetaTextIssues,
  formatMetaTextFieldLabel,
} from '@/lib/contribute/metaTextLint';
import {
  formatJsonErrorWithContext,
  repairAiJson,
  stripMarkdownCodeFences,
} from '@/lib/contribute/jsonRepair';
import {
  getOptionImageUrl,
  getStemImageUrls,
  getTransformedImageUrl,
  onTransformError,
} from '@/lib/question-images';
import type { Difficulty, ExamType, GatPart, Question, Subject } from '@/types/exam';
import { isGatSubject } from '@/lib/nda-utils';
import { toast } from 'sonner';

const EXAMS: ExamType[] = ['CDS', 'NDA', 'AFCAT', 'CAPF'];

const SUBJECTS_BY_EXAM: Record<ExamType, Subject[]> = {
  CDS: ['English', 'General Knowledge', 'Elementary Mathematics'],
  NDA: ['Mathematics', 'GAT'],
  AFCAT: ['English', 'General Knowledge', 'Mathematics', 'Reasoning'],
  CAPF: ['General Ability & Intelligence'],
};

const DIFFICULTIES: Difficulty[] = ['easy', 'medium', 'hard', 'exam-level'];
const GITHUB_REPO_URL = 'https://github.com/deepak-gurjar07/squadprep';
const GITHUB_UPLOAD_PR_URL = `${GITHUB_REPO_URL}/upload/main/public/pyq-static/2026-08-17/papers`;

function createEmptyDraft(exam: ExamType = 'CDS'): LocalQuestionDraft {
  const now = new Date().toISOString();
  const id = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const defaultSubject = SUBJECTS_BY_EXAM[exam][0];
  return {
    draftId: id,
    action: 'new',
    targetPackId: `${exam.toLowerCase()}-${defaultSubject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    paperId: `${exam}-${new Date().getFullYear()}-1-1`,
    pool: 'pyq',
    exam,
    subject: defaultSubject,
    part: null,
    topic: '',
    subtopic: '',
    difficulty: 'medium',
    questionCode: `${exam}-${new Date().getFullYear()}-CUSTOM-${Math.floor(100 + Math.random() * 900)}`,
    pyqYear: new Date().getFullYear(),
    pyqSession: 1,
    pyqPaper: 1,
    mockId: '',
    passage: '',
    question: '',
    options: ['', '', '', ''],
    correctAnswer: 0,
    explanation: '',
    image_url: null,
    passage_image_url: null,
    explanation_image_url: null,
    question_image_urls: null,
    option_image_urls: null,
    contributorNote: '',
    createdAt: now,
    updatedAt: now,
  };
}

function draftToCanonicalQuestion(draft: LocalQuestionDraft) {
  const stemImages = getStemImageUrls(draft);
  const hasOptionImages = Array.isArray(draft.option_image_urls)
    ? draft.option_image_urls.some((u) => typeof u === 'string' && u.trim().length > 0)
    : false;
  return {
    id: draft.sourceQuestionId || draft.draftId,
    questionCode: draft.questionCode.trim() || undefined,
    paperId: draft.paperId.trim() || undefined,
    exam: draft.exam,
    subject: draft.subject,
    part: isGatSubject(draft.subject) ? draft.part : null,
    topic: draft.topic.trim(),
    subtopic: draft.subtopic.trim() || null,
    difficulty: draft.difficulty,
    passage: draft.passage.trim() || null,
    image_url: stemImages[0] ?? null,
    passage_image_url: draft.passage_image_url ?? null,
    explanation_image_url: draft.explanation_image_url ?? null,
    question_image_urls: stemImages.length > 0 ? stemImages : null,
    option_image_urls: hasOptionImages
      ? draft.options.map((_, idx) => draft.option_image_urls?.[idx] ?? null)
      : null,
    question: draft.question.trim(),
    options: draft.options.map((o) => o.trim()),
    correctAnswer: draft.correctAnswer,
    explanation: draft.explanation.trim(),
    pyqYear: draft.pool === 'pyq' && draft.pyqYear ? Number(draft.pyqYear) : undefined,
    pyqSession: draft.pool === 'pyq' ? (draft.pyqSession ?? null) : undefined,
    pyqPaper: draft.pool === 'pyq' && draft.pyqPaper ? Number(draft.pyqPaper) : undefined,
    mockId: draft.pool === 'mock' && draft.mockId?.trim() ? draft.mockId.trim() : undefined,
  };
}

function formatFriendlyValidationIssue(issue: { path: string; message: string }): string {
  const { path, message } = issue;
  if (path === 'topic') return 'Add a topic name (e.g. Modern History or Trigonometry)';
  if (path === 'question') return 'Write the question text (at least 3 characters)';
  if (path.startsWith('options.')) {
    const idx = Number(path.split('.')[1]);
    if (!Number.isNaN(idx) && idx >= 0 && idx < 6) {
      return `Fill in Option ${String.fromCharCode(65 + idx)}`;
    }
    return 'Fill in all answer options';
  }
  if (path === 'options') return 'Add at least 2 answer options';
  if (path === 'correctAnswer') return 'Pick one of the filled options as the correct answer';
  if (path === 'pyqYear') return 'Enter a valid exam year (for example, 2024)';
  if (path === 'pyqSession') return 'Enter a valid session number (1 to 4)';
  if (path === 'pyqPaper') return 'Enter a valid paper number (1 to 10)';
  return message;
}

const CONTRIBUTE_ACTIVE_TAB_KEY = 'squadprep:contribute:activeTab:v1';

interface ContributeReturnInfo {
  returnTo: string;
  returnState?: unknown;
  label: string;
}

function getReturnPageLabel(path: string): string {
  if (path.startsWith('/mistakes')) return 'Revision Vault';
  if (path.startsWith('/bookmarks')) return 'Bookmarks';
  if (path.startsWith('/solutions/')) return 'Solutions';
  if (path.startsWith('/results/')) return 'Result';
  if (path.startsWith('/questions/')) return 'Question';
  if (path.startsWith('/quiz') || path.includes('/quiz')) return 'Quiz';
  return 'Previous Page';
}

function inferExamFromQuestionId(idOrCode: string): ExamType | null {
  const upper = idOrCode.trim().toUpperCase();
  if (upper.startsWith('CDS')) return 'CDS';
  if (upper.startsWith('NDA')) return 'NDA';
  if (upper.startsWith('AFCAT')) return 'AFCAT';
  if (upper.startsWith('CAPF')) return 'CAPF';
  return null;
}

function hasMeaningfulDraftContent(d: LocalQuestionDraft): boolean {
  return (
    d.action === 'edit' ||
    d.question.trim().length > 0 ||
    d.topic.trim().length > 0 ||
    d.explanation.trim().length > 0 ||
    d.options.some((o) => o.trim().length > 0)
  );
}

export default function ContributePage() {
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const navState = location.state as {
    returnTo?: string;
    returnState?: unknown;
    editQuestion?: Question;
  } | null;

  const [returnInfo, setReturnInfo] = useState<ContributeReturnInfo | null>(() => {
    if (navState?.returnTo && navState.returnTo !== '/contribute') {
      return {
        returnTo: navState.returnTo,
        returnState: navState.returnState,
        label: getReturnPageLabel(navState.returnTo),
      };
    }
    return null;
  });

  useEffect(() => {
    if (navState?.returnTo && navState.returnTo !== '/contribute') {
      setReturnInfo({
        returnTo: navState.returnTo,
        returnState: navState.returnState,
        label: getReturnPageLabel(navState.returnTo),
      });
    }
  }, [navState?.returnTo, navState?.returnState]);

  const [activeTab, setActiveTab] = useState<'single' | 'bulk'>(() => {
    if (searchParams.get('edit')) return 'single';
    const mode = searchParams.get('mode');
    if (mode === 'bulk') return 'bulk';
    if (mode === 'single') return 'single';
    try {
      return window.localStorage.getItem(CONTRIBUTE_ACTIVE_TAB_KEY) === 'bulk' ? 'bulk' : 'single';
    } catch {
      return 'single';
    }
  });
  const [bulkPackMeta, setBulkPackMeta] = useState<BulkPackMeta>(() => loadSavedBulkPackMeta());
  const handleBulkPackMetaChange = useCallback(
    (updater: (prev: BulkPackMeta) => BulkPackMeta) => {
      setBulkPackMeta((prev) => {
        const next = updater(prev);
        saveBulkPackMeta(next);
        return next;
      });
    },
    [],
  );
  const handleTabChange = useCallback((val: string) => {
    const nextTab: 'single' | 'bulk' = val === 'bulk' ? 'bulk' : 'single';
    setActiveTab(nextTab);
    try {
      window.localStorage.setItem(CONTRIBUTE_ACTIVE_TAB_KEY, nextTab);
    } catch {
      // Ignore storage errors
    }
  }, []);
  const [drafts, setDrafts] = useState<LocalQuestionDraft[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeDraft, setActiveDraft] = useState<LocalQuestionDraft>(() => createEmptyDraft('CDS'));
  const [dirty, setDirty] = useState(false);

  const activeDraftRef = useRef(activeDraft);
  activeDraftRef.current = activeDraft;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const hasInitializedDraftsRef = useRef(false);
  const handledEditKeyRef = useRef<string | null>(null);

  // Fork existing question modal
  const [forkOpen, setForkOpen] = useState(false);
  const [forkQuery, setForkQuery] = useState('');
  const [forkExamFilter, setForkExamFilter] = useState<'ALL' | ExamType>('ALL');
  const [forkResults, setForkResults] = useState<StoredQuestion[]>([]);
  const [forkTotalCached, setForkTotalCached] = useState(0);
  const [forkMatchCount, setForkMatchCount] = useState(0);
  const [forkSearching, setForkSearching] = useState(false);
  const [forkSyncing, setForkSyncing] = useState(false);

  // Export PR-Ready JSON modal
  const [prExportModal, setPrExportModal] = useState<{
    filename: string;
    sha256: string;
    count: number;
    manifestSnippet: string;
    openedPrUpload: boolean;
  } | null>(null);
  const [emailModalPayload, setEmailModalPayload] = useState<EmailContributionPayload | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [draftsOpen, setDraftsOpen] = useState(false);
  const [jsonImportOpen, setJsonImportOpen] = useState(false);
  const [jsonImportText, setJsonImportText] = useState('');
  const [jsonImportAutoWrap, setJsonImportAutoWrap] = useState(false);
  const jsonImportFileRef = useRef<HTMLInputElement | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const stemImageInputRef = useRef<HTMLInputElement | null>(null);
  const explanationImageInputRef = useRef<HTMLInputElement | null>(null);

  const loadDrafts = useCallback(async () => {
    const rows = await db.drafts.orderBy('updatedAt').reverse().toArray();
    setDrafts(rows);
    return rows;
  }, []);

  const persistCurrentDraftIfDirty = useCallback(async () => {
    if (!dirtyRef.current) return;
    const current = activeDraftRef.current;
    if (!hasMeaningfulDraftContent(current)) return;
    const saved: LocalQuestionDraft = {
      ...current,
      updatedAt: new Date().toISOString(),
    };
    await db.drafts.put(saved);
    setDirty(false);
  }, []);

  const forkQuestionIntoDraft = useCallback(
    async (q: StoredQuestion | Question) => {
      // Preserve any unsaved work in the currently open draft before loading the new question
      await persistCurrentDraftIfDirty();

      const allSaved = await db.drafts.toArray();
      const existingForQuestion = allSaved.find((d) => d.sourceQuestionId === q.id);
      if (existingForQuestion) {
        setActiveDraft(existingForQuestion);
        setDirty(false);
        await loadDrafts();
        toast.info(`Resumed your saved draft for "${q.questionCode || q.id}".`);
        return;
      }

      const stored = q as Partial<StoredQuestion>;
      const now = new Date().toISOString();
      const opts: [string, string, string, string] = [
        q.options?.[0] ?? '',
        q.options?.[1] ?? '',
        q.options?.[2] ?? '',
        q.options?.[3] ?? '',
      ];
      const forked: LocalQuestionDraft = {
        draftId: `edit-${q.id}-${Date.now().toString(36)}`,
        action: 'edit',
        targetPackId: stored.packId || `${q.exam.toLowerCase()}-custom`,
        paperId:
          stored.paperId ||
          `${q.exam}-${q.pyqYear ?? new Date().getFullYear()}-${q.pyqSession ?? 1}-${q.pyqPaper ?? 1}`,
        pool: stored.pool || 'pyq',
        exam: q.exam,
        subject: q.subject,
        part: q.part ?? null,
        topic: q.topic || '',
        subtopic: q.subtopic || '',
        difficulty: q.difficulty || 'medium',
        questionCode: q.questionCode || q.id,
        pyqYear: q.pyqYear,
        pyqSession: q.pyqSession ?? null,
        pyqPaper: q.pyqPaper,
        mockId: stored.mockId || '',
        passage: q.passage || '',
        question: q.question || '',
        options: opts,
        correctAnswer: q.correctAnswer ?? 0,
        explanation: q.explanation || '',
        image_url: q.image_url ?? null,
        passage_image_url: q.passage_image_url ?? null,
        explanation_image_url: q.explanation_image_url ?? null,
        question_image_urls: q.question_image_urls ?? (q.image_url ? [q.image_url] : null),
        option_image_urls: q.option_image_urls ?? null,
        contributorNote: '',
        sourceQuestionId: q.id,
        createdAt: now,
        updatedAt: now,
      };
      // Save immediately to Drafts so editing multiple questions builds a clean multi-draft queue
      await db.drafts.put(forked);
      setActiveDraft(forked);
      setDirty(false);
      const updatedRows = await loadDrafts();
      if (updatedRows.length > 1) {
        setSelectedIds(new Set(updatedRows.map((d) => d.draftId)));
      }
      toast.success(
        updatedRows.length > 1
          ? `Loaded "${q.questionCode || q.id}" into editor (${updatedRows.length} drafts ready to batch).`
          : `Loaded "${q.questionCode || q.id}" into the editor.`,
      );
    },
    [loadDrafts, persistCurrentDraftIfDirty],
  );

  // Load existing drafts once on mount, and honor ?edit=<questionId> without
  // overwriting the newly loaded question when clearing the query param.
  useEffect(() => {
    let active = true;
    const editId = searchParams.get('edit');

    (async () => {
      if (editId) {
        const editKey = `${location.key}:${editId}`;
        if (handledEditKeyRef.current === editKey) return;
        handledEditKeyRef.current = editKey;
        hasInitializedDraftsRef.current = true;

        setActiveTab('single');

        // 1. Prefer full question object passed in router state (works even for mock/unsynced questions)
        let target: StoredQuestion | Question | undefined =
          navState?.editQuestion && navState.editQuestion.id === editId
            ? navState.editQuestion
            : undefined;

        // 2. Look up by primary ID or questionCode in IndexedDB
        if (!target) {
          target = await db.questions.get(editId);
        }
        if (!target) {
          target = await db.questions.where('questionCode').equalsIgnoreCase(editId).first();
        }

        // 3. If not cached yet, try warming the inferred exam's packs and retry
        if (!target) {
          const inferredExam = inferExamFromQuestionId(editId);
          if (inferredExam) {
            await warmPacksForExamSubject(inferredExam).catch(() => false);
            target =
              (await db.questions.get(editId)) ??
              (await db.questions.where('questionCode').equalsIgnoreCase(editId).first());
          }
        }

        if (!active) return;

        if (target) {
          await forkQuestionIntoDraft(target);
        } else {
          await loadDrafts();
          toast.error(
            `Could not find "${editId}" locally. Open "Fix Existing" and tap "Sync All Packs" to load it.`,
          );
        }

        if (active) {
          setSearchParams({}, { replace: true, state: location.state });
        }
        return;
      }

      if (hasInitializedDraftsRef.current) return;
      hasInitializedDraftsRef.current = true;

      const existing = await loadDrafts();
      if (!active) return;
      if (existing.length > 0) {
        setActiveDraft(existing[0]);
      }
    })();

    return () => {
      active = false;
    };
  }, [
    loadDrafts,
    location.key,
    location.state,
    navState?.editQuestion,
    searchParams,
    setSearchParams,
    forkQuestionIntoDraft,
  ]);

  const handleReturnToSource = async () => {
    if (!returnInfo) return;
    await persistCurrentDraftIfDirty();
    await loadDrafts();
    navigate(returnInfo.returnTo, { state: returnInfo.returnState });
  };

  // Live Zod validation of the active draft
  const validation = useMemo(() => {
    return validateQuestionPayload(draftToCanonicalQuestion(activeDraft));
  }, [activeDraft]);

  const updateField = <K extends keyof LocalQuestionDraft>(key: K, value: LocalQuestionDraft[K]) => {
    setActiveDraft((prev) => ({
      ...prev,
      [key]: value,
      updatedAt: new Date().toISOString(),
    }));
    setDirty(true);
  };

  const updateOption = (index: number, value: string) => {
    setActiveDraft((prev) => {
      const next: [string, string, string, string] = [...prev.options] as [string, string, string, string];
      next[index] = value;
      return { ...prev, options: next, updatedAt: new Date().toISOString() };
    });
    setDirty(true);
  };

  const handleUploadStemImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingSlot('stem');
    try {
      const existing = getStemImageUrls(activeDraft);
      const added: string[] = [];
      let totalKb = 0;
      for (const file of Array.from(files)) {
        const res = await compressImageFileToDataUrl(file, 1200);
        added.push(res.dataUrl);
        totalKb += res.sizeKb;
      }
      const combined = [...existing, ...added];
      setActiveDraft((prev) => ({
        ...prev,
        image_url: combined[0] ?? null,
        question_image_urls: combined,
        updatedAt: new Date().toISOString(),
      }));
      setDirty(true);
      toast.success(`Attached ${added.length} diagram${added.length === 1 ? '' : 's'} (${totalKb} KB).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not attach image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveStemImage = (removeIdx: number) => {
    setActiveDraft((prev) => {
      const next = getStemImageUrls(prev).filter((_, i) => i !== removeIdx);
      return {
        ...prev,
        image_url: next[0] ?? null,
        question_image_urls: next.length > 0 ? next : null,
        updatedAt: new Date().toISOString(),
      };
    });
    setDirty(true);
  };

  const handleUploadOptionImage = async (optIdx: number, files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadingSlot(`opt-${optIdx}`);
    try {
      const res = await compressImageFileToDataUrl(file, 600);
      setActiveDraft((prev) => {
        const nextOptImgs: (string | null)[] = Array.from(
          { length: prev.options.length },
          (_, i) => prev.option_image_urls?.[i] ?? null,
        );
        nextOptImgs[optIdx] = res.dataUrl;
        return {
          ...prev,
          option_image_urls: nextOptImgs,
          updatedAt: new Date().toISOString(),
        };
      });
      setDirty(true);
      toast.success(`Attached Option ${String.fromCharCode(65 + optIdx)} image (${res.sizeKb} KB).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not attach option image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveOptionImage = (optIdx: number) => {
    setActiveDraft((prev) => {
      const nextOptImgs: (string | null)[] = Array.from(
        { length: prev.options.length },
        (_, i) => prev.option_image_urls?.[i] ?? null,
      );
      nextOptImgs[optIdx] = null;
      const anyRemaining = nextOptImgs.some((u) => typeof u === 'string' && u.trim().length > 0);
      return {
        ...prev,
        option_image_urls: anyRemaining ? nextOptImgs : null,
        updatedAt: new Date().toISOString(),
      };
    });
    setDirty(true);
  };

  const handleUploadExplanationImage = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setUploadingSlot('explanation');
    try {
      const res = await compressImageFileToDataUrl(file, 1200);
      setActiveDraft((prev) => ({
        ...prev,
        explanation_image_url: res.dataUrl,
        updatedAt: new Date().toISOString(),
      }));
      setDirty(true);
      toast.success(`Attached explanation diagram (${res.sizeKb} KB).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not attach explanation image.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleRemoveExplanationImage = () => {
    setActiveDraft((prev) => ({
      ...prev,
      explanation_image_url: null,
      updatedAt: new Date().toISOString(),
    }));
    setDirty(true);
  };

  const handleSaveDraft = async () => {
    const updated: LocalQuestionDraft = {
      ...activeDraft,
      updatedAt: new Date().toISOString(),
    };
    await db.drafts.put(updated);
    setActiveDraft(updated);
    setDirty(false);
    await loadDrafts();
    toast.success('Draft saved on your device.');
  };

  const handleNewDraft = async () => {
    await persistCurrentDraftIfDirty();
    await loadDrafts();
    const fresh = createEmptyDraft(activeDraft.exam);
    setActiveDraft(fresh);
    setDirty(false);
  };

  const draftHasUnwrappedMath = useMemo(
    () =>
      hasUnwrappedMath(activeDraft.question) ||
      hasUnwrappedMath(activeDraft.passage) ||
      hasUnwrappedMath(activeDraft.explanation) ||
      activeDraft.options.some((opt) => hasUnwrappedMath(opt)),
    [activeDraft.question, activeDraft.passage, activeDraft.explanation, activeDraft.options],
  );

  const handleAutoFixDraftMath = () => {
    setActiveDraft((prev) => {
      const nextQuestion = autoWrapUnwrappedMath(prev.question);
      const nextPassage = autoWrapUnwrappedMath(prev.passage);
      const nextExplanation = autoWrapUnwrappedMath(prev.explanation);
      const nextOptions = prev.options.map((opt) =>
        autoWrapUnwrappedMath(opt),
      ) as [string, string, string, string];
      return {
        ...prev,
        question: nextQuestion,
        passage: nextPassage,
        explanation: nextExplanation,
        options: nextOptions,
        updatedAt: new Date().toISOString(),
      };
    });
    setDirty(true);
    toast.success('Wrapped equations, formulas, and tables in $...$.');
  };

  const draftMetaTextIssues = useMemo(
    () =>
      detectMetaTextIssues({
        question: activeDraft.question,
        passage: activeDraft.passage,
        options: activeDraft.options,
        explanation: activeDraft.explanation,
      }),
    [activeDraft.question, activeDraft.passage, activeDraft.explanation, activeDraft.options],
  );

  const handleAutoCleanDraftMetaText = () => {
    setActiveDraft((prev) => ({
      ...prev,
      question: autoCleanSafeMetaText(prev.question, 'question'),
      passage: autoCleanSafeMetaText(prev.passage, 'passage'),
      explanation: autoCleanSafeMetaText(prev.explanation, 'explanation'),
      options: prev.options.map((opt) =>
        autoCleanSafeMetaText(opt, 'options'),
      ) as [string, string, string, string],
      updatedAt: new Date().toISOString(),
    }));
    setDirty(true);
    toast.success('Stripped AI wrapper headings & tags from this draft.');
  };

  const parseAndLoadSingleJson = (rawInput: string, wrapMath: boolean) => {
    const cleaned = stripMarkdownCodeFences(rawInput);
    if (!cleaned) {
      toast.error('Paste a question JSON object or array first.');
      return false;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(cleaned);
    } catch {
      const repaired = repairAiJson(cleaned);
      try {
        parsed = JSON.parse(repaired);
      } catch (err) {
        toast.error(`Invalid JSON: ${formatJsonErrorWithContext(repaired, err)}`);
        return false;
      }
    }

    let record: Record<string, unknown> | null = null;
    let extraCount = 0;

    if (Array.isArray(parsed)) {
      if (parsed.length === 0 || !parsed[0] || typeof parsed[0] !== 'object') {
        toast.error('JSON array must contain at least one question object.');
        return false;
      }
      record = parsed[0] as Record<string, unknown>;
      extraCount = parsed.length - 1;
    } else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      if (Array.isArray(obj.questions)) {
        if (obj.questions.length === 0 || !obj.questions[0] || typeof obj.questions[0] !== 'object') {
          toast.error('The "questions" array is empty.');
          return false;
        }
        record = obj.questions[0] as Record<string, unknown>;
        extraCount = obj.questions.length - 1;
      } else {
        record = obj;
      }
    }

    if (!record) {
      toast.error('Expected a question JSON object { ... } or array [ { ... } ].');
      return false;
    }

    const rawExam = typeof record.exam === 'string' ? record.exam.trim().toUpperCase() : '';
    const resolvedExam: ExamType = EXAMS.includes(rawExam as ExamType)
      ? (rawExam as ExamType)
      : activeDraft.exam;

    const validSubjects = SUBJECTS_BY_EXAM[resolvedExam];
    const rawSubject = typeof record.subject === 'string' ? record.subject.trim() : '';
    const resolvedSubject: Subject = validSubjects.includes(rawSubject as Subject)
      ? (rawSubject as Subject)
      : validSubjects[0];

    const rawDifficulty = typeof record.difficulty === 'string' ? record.difficulty.trim() : '';
    const resolvedDifficulty: Difficulty = DIFFICULTIES.includes(rawDifficulty as Difficulty)
      ? (rawDifficulty as Difficulty)
      : 'medium';

    const rawOptions = Array.isArray(record.options)
      ? record.options.map((o) => (typeof o === 'string' ? o : o == null ? '' : String(o)))
      : ['', '', '', ''];
    const opts: [string, string, string, string] = [
      rawOptions[0] ?? '',
      rawOptions[1] ?? '',
      rawOptions[2] ?? '',
      rawOptions[3] ?? '',
    ];

    let resolvedAnswer = 0;
    if (
      typeof record.correctAnswer === 'number' &&
      Number.isInteger(record.correctAnswer) &&
      record.correctAnswer >= 0 &&
      record.correctAnswer <= 3
    ) {
      resolvedAnswer = record.correctAnswer;
    } else if (typeof record.correctAnswer === 'string') {
      const upper = record.correctAnswer.trim().toUpperCase();
      const map: Record<string, number> = { A: 0, B: 1, C: 2, D: 3, '0': 0, '1': 1, '2': 2, '3': 3 };
      if (upper in map) resolvedAnswer = map[upper];
    }

    const maybeWrap = (val: string) => (wrapMath ? autoWrapUnwrappedMath(val) : val);
    const questionText = maybeWrap(typeof record.question === 'string' ? record.question : '');
    const passageText = maybeWrap(typeof record.passage === 'string' ? record.passage : '');
    const explanationText = maybeWrap(typeof record.explanation === 'string' ? record.explanation : '');
    const finalOpts = opts.map((o) => maybeWrap(o)) as [string, string, string, string];

    const stemImgs = Array.isArray(record.question_image_urls)
      ? record.question_image_urls.filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      : typeof record.image_url === 'string' && record.image_url.trim()
        ? [record.image_url.trim()]
        : null;
    const optImgs = Array.isArray(record.option_image_urls)
      ? [0, 1, 2, 3].map((i) => {
          const v = (record!.option_image_urls as unknown[])[i];
          return typeof v === 'string' && v.trim() ? v.trim() : null;
        })
      : null;

    const now = new Date().toISOString();
    const pyqYear =
      typeof record.pyqYear === 'number' && Number.isInteger(record.pyqYear)
        ? record.pyqYear
        : new Date().getFullYear();
    const pyqSession =
      record.pyqSession === null
        ? null
        : typeof record.pyqSession === 'number' && Number.isInteger(record.pyqSession)
          ? record.pyqSession
          : 1;
    const pyqPaper =
      typeof record.pyqPaper === 'number' && Number.isInteger(record.pyqPaper)
        ? record.pyqPaper
        : 1;

    setActiveDraft((prev) => ({
      ...prev,
      action: 'new',
      sourceQuestionId: undefined,
      exam: resolvedExam,
      subject: resolvedSubject,
      part:
        isGatSubject(resolvedSubject) && (record!.part === 'A' || record!.part === 'B')
          ? record!.part
          : null,
      topic: typeof record!.topic === 'string' ? record!.topic : '',
      subtopic: typeof record!.subtopic === 'string' ? record!.subtopic : '',
      difficulty: resolvedDifficulty,
      passage: passageText,
      question: questionText,
      options: finalOpts,
      correctAnswer: resolvedAnswer,
      explanation: explanationText,
      pyqYear,
      pyqSession,
      pyqPaper,
      paperId:
        typeof record!.paperId === 'string' && record!.paperId.trim()
          ? record!.paperId.trim()
          : `${resolvedExam}-${pyqYear}-${pyqSession ?? 0}-${pyqPaper}`,
      questionCode:
        typeof record!.questionCode === 'string' && record!.questionCode.trim()
          ? record!.questionCode.trim()
          : typeof record!.id === 'string' && record!.id.trim()
            ? record!.id.trim()
            : prev.questionCode,
      image_url: stemImgs?.[0] ?? null,
      passage_image_url:
        typeof record!.passage_image_url === 'string' && record!.passage_image_url.trim()
          ? record!.passage_image_url.trim()
          : null,
      explanation_image_url:
        typeof record!.explanation_image_url === 'string' && record!.explanation_image_url.trim()
          ? record!.explanation_image_url.trim()
          : null,
      question_image_urls: stemImgs && stemImgs.length > 0 ? stemImgs : null,
      option_image_urls: optImgs && optImgs.some(Boolean) ? optImgs : null,
      updatedAt: now,
    }));
    setDirty(true);
    setJsonImportOpen(false);
    setJsonImportText('');

    if (extraCount > 0) {
      toast.success(
        `Loaded the first question into the editor (${extraCount} more found — use the Full Paper tab for multi-question packs).`,
      );
    } else {
      toast.success('Question loaded from JSON into the editor & preview.');
    }
    return true;
  };

  const handleImportSingleJsonFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      setJsonImportText(text);
    } catch {
      toast.error(`Could not read ${file.name}.`);
    }
  };

  const handleDeleteDraft = async (draftId: string) => {
    await db.drafts.delete(draftId);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(draftId);
      return next;
    });
    const remaining = await loadDrafts();
    if (activeDraft.draftId === draftId) {
      setActiveDraft(remaining[0] ?? createEmptyDraft('CDS'));
      setDirty(false);
    }
    toast.success('Draft deleted.');
  };

  const handleSearchCachedQuestions = useCallback(
    async (e?: React.FormEvent, overrideQuery?: string, overrideExam?: 'ALL' | ExamType) => {
      e?.preventDefault();
      const rawTerm = (overrideQuery ?? forkQuery).trim().toLowerCase();
      const activeExam = overrideExam ?? forkExamFilter;
      const tokens = rawTerm.split(/\s+/).filter(Boolean);

      setForkSearching(true);
      try {
        // Scan ALL cached questions in IndexedDB (no 3000-row truncation!)
        const all = await db.questions.toArray();
        setForkTotalCached(all.length);

        const scored: { q: StoredQuestion; score: number }[] = [];
        for (const q of all) {
          if (activeExam !== 'ALL' && q.exam !== activeExam) continue;

          if (tokens.length === 0) {
            scored.push({ q, score: 0 });
            continue;
          }

          const codeLower = (q.questionCode || '').toLowerCase();
          const idLower = q.id.toLowerCase();
          const topicLower = (q.topic || '').toLowerCase();
          const subtopicLower = (q.subtopic || '').toLowerCase();
          const optionsLower = Array.isArray(q.options) ? q.options.join(' ').toLowerCase() : '';
          const haystack = [
            codeLower,
            idLower,
            q.exam.toLowerCase(),
            (q.subject || '').toLowerCase(),
            topicLower,
            subtopicLower,
            (q.question || '').toLowerCase(),
            (q.passage || '').toLowerCase(),
            optionsLower,
          ].join(' ');

          let matchesAll = true;
          for (const tok of tokens) {
            if (!haystack.includes(tok)) {
              matchesAll = false;
              break;
            }
          }
          if (!matchesAll) continue;

          let score = 1;
          if (codeLower === rawTerm || idLower === rawTerm) score = 100;
          else if (codeLower.includes(rawTerm) || idLower.includes(rawTerm)) score = 60;
          else if (topicLower.includes(rawTerm) || subtopicLower.includes(rawTerm)) score = 20;
          else if ((q.question || '').toLowerCase().includes(rawTerm)) score = 10;

          scored.push({ q, score });
        }

        if (tokens.length > 0) {
          scored.sort((a, b) => b.score - a.score);
        }
        setForkMatchCount(scored.length);
        setForkResults(scored.slice(0, 50).map((s) => s.q));
      } finally {
        setForkSearching(false);
      }
    },
    [forkExamFilter, forkQuery],
  );

  const handleSyncAllPacksForSearch = async () => {
    setForkSyncing(true);
    try {
      await syncAllSubjectPacks();
      toast.success('All question packs synced to this device.');
      await handleSearchCachedQuestions();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not sync packs right now.');
    } finally {
      setForkSyncing(false);
    }
  };

  useEffect(() => {
    if (!forkOpen) return;
    const timer = window.setTimeout(() => {
      void handleSearchCachedQuestions();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [forkOpen, forkQuery, forkExamFilter, handleSearchCachedQuestions]);

  const prepareSingleExportData = async () => {
    // Save active draft first if dirty
    let workingDrafts = drafts;
    if (dirty) {
      const saved = { ...activeDraft, updatedAt: new Date().toISOString() };
      await db.drafts.put(saved);
      setActiveDraft(saved);
      setDirty(false);
      workingDrafts = await loadDrafts();
    }

    const toExport =
      selectedIds.size > 0
        ? workingDrafts.filter((d) => selectedIds.has(d.draftId))
        : workingDrafts.some((d) => d.draftId === activeDraft.draftId)
          ? [activeDraft]
          : workingDrafts;

    if (toExport.length === 0) {
      toast.error('Save at least one draft question before exporting.');
      return null;
    }

    const canonicalQuestions = toExport.map(draftToCanonicalQuestion);
    const primary = toExport[0];
    const packPayload = {
      version: 1,
      packId: primary.targetPackId || `${primary.exam.toLowerCase()}-contribution`,
      paperId: primary.paperId || undefined,
      pool: primary.pool,
      questions: canonicalQuestions,
    };

    const check = validatePackPayload(packPayload);
    if (!check.valid) {
      const first = check.issues[0];
      const normalizedPath = first.path.replace(/^questions\.\d+\./, '');
      toast.error(`Please finish the Quick Check first: ${formatFriendlyValidationIssue({ path: normalizedPath, message: first.message })}`);
      return null;
    }

    const jsonString = JSON.stringify(packPayload, null, 2) + '\n';
    const sha256 = await computeSha256Hex(jsonString);
    const slug = `${primary.exam.toLowerCase()}-${primary.subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const filename = `${slug}.json`;

    const embeddedImageCount = canonicalQuestions.reduce((acc, q) => {
      const stemCnt = getStemImageUrls(q).filter((u) => isEmbeddedDataImage(u)).length;
      const optCnt = (q.option_image_urls ?? []).filter((u) => isEmbeddedDataImage(u)).length;
      const expCnt = isEmbeddedDataImage(q.explanation_image_url) ? 1 : 0;
      const passCnt = isEmbeddedDataImage(q.passage_image_url) ? 1 : 0;
      return acc + stemCnt + optCnt + expCnt + passCnt;
    }, 0);

    return {
      canonicalQuestions,
      primary,
      jsonString,
      sha256,
      slug,
      filename,
      embeddedImageCount,
    };
  };

  const buildAndDownloadSinglePack = async (openPrUploadPage: boolean) => {
    const prepared = await prepareSingleExportData();
    if (!prepared) return;
    const { canonicalQuestions, primary, jsonString, sha256, slug, filename } = prepared;

    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    if (openPrUploadPage) {
      const link = document.createElement('a');
      link.href = GITHUB_UPLOAD_PR_URL;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }

    const subjectCounts: Record<string, number> = {};
    canonicalQuestions.forEach((q) => {
      subjectCounts[q.subject] = (subjectCounts[q.subject] || 0) + 1;
    });

    const manifestSnippet = JSON.stringify(
      {
        id: primary.paperId || slug.toUpperCase(),
        exam: primary.exam,
        pool: primary.pool,
        year: primary.pyqYear,
        session: primary.pyqSession ?? null,
        paper: primary.pyqPaper,
        subjects: Object.keys(subjectCounts),
        subjectCounts,
        count: canonicalQuestions.length,
        file: `/pyq-static/2026-08-17/papers/${filename}`,
        sha256,
      },
      null,
      2,
    );

    setPrExportModal({
      filename,
      sha256,
      count: canonicalQuestions.length,
      manifestSnippet,
      openedPrUpload: openPrUploadPage,
    });
    toast.success(
      openPrUploadPage
        ? 'Downloaded question file & opened GitHub PR upload — drop the .json file and tap Propose changes!'
        : `Downloaded question file (${canonicalQuestions.length} question${canonicalQuestions.length === 1 ? '' : 's'}).`,
    );
  };

  const handleExportPrJson = () => {
    void buildAndDownloadSinglePack(false);
  };

  const handleUploadViaGithubPr = () => {
    void buildAndDownloadSinglePack(true);
  };

  const handleOpenEmailProposal = async () => {
    const prepared = await prepareSingleExportData();
    if (!prepared) return;
    const { canonicalQuestions, primary, jsonString, filename, embeddedImageCount } = prepared;
    const code = primary.questionCode.trim() || primary.paperId.trim() || primary.subject;
    setEmailModalPayload({
      submissionType: 'Single Question / Fix',
      title:
        canonicalQuestions.length === 1
          ? `${primary.exam} ${primary.subject} — ${code}`
          : `${primary.exam} ${primary.subject} (${canonicalQuestions.length} questions)`,
      exam: primary.exam,
      questionCount: canonicalQuestions.length,
      embeddedImageCount,
      filename,
      packJson: jsonString,
      defaultNote: primary.contributorNote?.trim() || '',
    });
  };

  const toggleSelectDraft = (draftId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(draftId)) next.delete(draftId);
      else next.add(draftId);
      return next;
    });
  };

  const subjectsForExam = SUBJECTS_BY_EXAM[activeDraft.exam] || ['English'];

  return (
    <div className="min-h-[calc(100vh-3.5rem)] py-8 bg-background">
      <SEO
        title="Add or Fix a Question"
        description="Type a new question, fix a mistake, or convert an entire CDS, NDA, AFCAT, or CAPF exam PDF into a verified question pack — right from your phone or laptop."
      />

      <div className="container mx-auto px-4 max-w-6xl">
        {/* Clean Single-Row Page Header & Mode Switcher */}
        <Tabs
          value={activeTab}
          onValueChange={handleTabChange}
          className="space-y-6"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-border/70">
            <div className="space-y-1">
              {returnInfo && (
                <button
                  type="button"
                  onClick={() => void handleReturnToSource()}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline mb-1"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to {returnInfo.label}
                </button>
              )}
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
                Contribute Questions
              </h1>
              <p className="text-sm text-muted-foreground">
                Add a question, fix an error, or import a full PYQ paper — no account required.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <TabsList className="inline-grid grid-cols-2 h-auto p-1 bg-muted/80 border border-border rounded-lg">
                <TabsTrigger
                  value="single"
                  className="gap-1.5 py-1.5 px-3.5 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                >
                  <FileEdit className="w-3.5 h-3.5 shrink-0" />
                  <span>Single Question</span>
                </TabsTrigger>
                <TabsTrigger
                  value="bulk"
                  className="gap-1.5 py-1.5 px-3.5 text-xs sm:text-sm font-medium rounded-md whitespace-nowrap data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
                >
                  <FileStack className="w-3.5 h-3.5 shrink-0" />
                  <span>Full Paper (PDF)</span>
                </TabsTrigger>
              </TabsList>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setGuideOpen(true)}
                className="gap-1.5 text-muted-foreground hover:text-foreground whitespace-nowrap"
              >
                <HelpCircle className="w-4 h-4" />
                How it works
              </Button>
            </div>
          </div>

          <TabsContent value="single" className="mt-0">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* ── Left Column (7 cols): Focused Question Editor ── */}
              <section className="lg:col-span-7 rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5">
                {/* Compact Editor Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border/60">
                  <div className="min-w-0">
                    <h2 className="text-base font-semibold text-foreground">
                      {activeDraft.action === 'edit' ? 'Editing Existing Question' : 'New Question'}
                    </h2>
                    <p className="text-xs text-muted-foreground mt-0.5 truncate">
                      {activeDraft.exam} · {activeDraft.subject}
                      {activeDraft.sourceQuestionId ? ` · ${activeDraft.questionCode || activeDraft.sourceQuestionId}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setJsonImportOpen(true)}
                      className="h-8 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground"
                    >
                      <FileJson className="w-3.5 h-3.5" />
                      Import JSON
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setForkOpen(true)}
                      className="h-8 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground"
                    >
                      <Search className="w-3.5 h-3.5" />
                      Fix Existing
                    </Button>
                    <Button
                      type="button"
                      variant={draftsOpen ? 'secondary' : 'ghost'}
                      size="sm"
                      onClick={() => setDraftsOpen((prev) => !prev)}
                      className="h-8 px-2.5 text-xs gap-1.5 text-muted-foreground hover:text-foreground"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Drafts{drafts.length > 0 ? ` (${drafts.length})` : ''}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={handleNewDraft}
                      className="h-8 px-2.5 text-xs gap-1 text-muted-foreground hover:text-foreground"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      New
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleSaveDraft}
                      className="h-8 px-3 text-xs gap-1.5"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {dirty ? 'Save *' : 'Saved'}
                    </Button>
                  </div>
                </div>

                {/* Expandable Saved Drafts Drawer (only visible when toggled) */}
                {draftsOpen && (
                  <div className="rounded-lg border border-border bg-muted/25 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-foreground">
                        Saved on This Device ({drafts.length})
                      </span>
                      <div className="flex items-center gap-3">
                        {drafts.length > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedIds(
                                selectedIds.size === drafts.length
                                  ? new Set()
                                  : new Set(drafts.map((d) => d.draftId)),
                              )
                            }
                            className="text-primary hover:underline"
                          >
                            {selectedIds.size === drafts.length ? 'Clear selection' : 'Select all to batch'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDraftsOpen(false)}
                          className="text-muted-foreground hover:text-foreground"
                          aria-label="Close drafts"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {drafts.length === 0 ? (
                      <p className="text-xs text-muted-foreground py-2">
                        No saved drafts yet. Tap &ldquo;Save&rdquo; to keep a question on your device.
                      </p>
                    ) : (
                      <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                        {drafts.map((d) => {
                          const isActive = d.draftId === activeDraft.draftId;
                          const isChecked = selectedIds.has(d.draftId);
                          return (
                            <div
                              key={d.draftId}
                              className={`flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs transition-colors ${
                                isActive
                                  ? 'border-primary/60 bg-primary/5'
                                  : 'border-border/70 bg-background hover:bg-muted/40'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleSelectDraft(d.draftId)}
                                className="accent-primary shrink-0"
                                aria-label={`Select draft ${d.questionCode || d.draftId}`}
                              />
                              <button
                                type="button"
                                onClick={async () => {
                                  await persistCurrentDraftIfDirty();
                                  await loadDrafts();
                                  setActiveDraft(d);
                                  setDirty(false);
                                }}
                                className="flex-1 text-left min-w-0"
                              >
                                <span className="font-medium text-foreground">
                                  {d.exam} · {d.subject}
                                </span>
                                <span className="text-muted-foreground">
                                  {' · '}
                                  {d.action === 'edit' ? 'Edit' : 'New'}
                                </span>
                                <p className="text-muted-foreground truncate mt-0.5">
                                  {d.question.trim() || '(Untitled question)'}
                                </p>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteDraft(d.draftId)}
                                className="p-1 text-muted-foreground hover:text-destructive shrink-0"
                                title="Delete draft"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {/* Core 3 Fields: Exam, Subject, Topic */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">Exam</label>
                    <select
                      value={activeDraft.exam}
                      onChange={(e) => {
                        const nextExam = e.target.value as ExamType;
                        const nextSubj = SUBJECTS_BY_EXAM[nextExam][0];
                        setActiveDraft((prev) => ({
                          ...prev,
                          exam: nextExam,
                          subject: nextSubj,
                          part: null,
                          updatedAt: new Date().toISOString(),
                        }));
                        setDirty(true);
                      }}
                      className="w-full px-2.5 py-2 text-sm border border-border rounded-md bg-background"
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
                      value={activeDraft.subject}
                      onChange={(e) => updateField('subject', e.target.value as Subject)}
                      className="w-full px-2.5 py-2 text-sm border border-border rounded-md bg-background"
                    >
                      {subjectsForExam.map((s) => (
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
                      value={activeDraft.topic}
                      onChange={(e) => updateField('topic', e.target.value)}
                      placeholder="e.g. Modern History"
                      className="w-full px-2.5 py-2 text-sm border border-border rounded-md bg-background"
                    />
                  </div>
                </div>

                {isGatSubject(activeDraft.subject) && (
                  <div className="sm:w-1/2">
                    <label className="block text-xs font-medium text-muted-foreground mb-1">NDA GAT Part</label>
                    <select
                      value={activeDraft.part || ''}
                      onChange={(e) => updateField('part', (e.target.value || null) as GatPart | null)}
                      className="w-full px-2.5 py-2 text-sm border border-border rounded-md bg-background"
                    >
                      <option value="">Unspecified</option>
                      <option value="A">Part A (English)</option>
                      <option value="B">Part B (General Knowledge)</option>
                    </select>
                  </div>
                )}

                {/* Progressive Disclosure: Secondary Paper, Passage & Note Fields */}
                <div className="py-2.5 border-y border-border/60">
                  <button
                    type="button"
                    onClick={() => setDetailsOpen((prev) => !prev)}
                    aria-expanded={detailsOpen}
                    className="w-full flex items-center justify-between gap-2 py-1 text-left text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <span>
                      More details{' '}
                      <span className="font-normal opacity-80">
                        · {activeDraft.pool === 'pyq' ? `PYQ ${activeDraft.pyqYear ?? ''}` : 'Mock'} ·{' '}
                        {activeDraft.difficulty}
                        {activeDraft.passage.trim() ? ' · Passage added' : ''}
                      </span>
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 shrink-0 transition-transform duration-200 ${
                        detailsOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {detailsOpen && (
                    <div className="mt-3 space-y-3.5 pt-3 border-t border-border/40">
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-xs font-medium text-muted-foreground mb-1">Subtopic</label>
                          <input
                            type="text"
                            value={activeDraft.subtopic}
                            onChange={(e) => updateField('subtopic', e.target.value)}
                            placeholder="Optional"
                            className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-muted-foreground mb-1">Type</label>
                          <select
                            value={activeDraft.pool}
                            onChange={(e) => updateField('pool', e.target.value as QuestionPool)}
                            className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                          >
                            <option value="pyq">PYQ</option>
                            <option value="mock">Mock</option>
                          </select>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-muted-foreground mb-1">Difficulty</label>
                          <select
                            value={activeDraft.difficulty}
                            onChange={(e) => updateField('difficulty', e.target.value as Difficulty)}
                            className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background capitalize"
                          >
                            {DIFFICULTIES.map((d) => (
                              <option key={d} value={d}>
                                {d}
                              </option>
                            ))}
                          </select>
                        </div>

                        {activeDraft.pool === 'pyq' ? (
                          <>
                            <div>
                              <label className="block text-xs font-medium text-muted-foreground mb-1">Year</label>
                              <input
                                type="number"
                                min={1990}
                                max={2100}
                                value={activeDraft.pyqYear ?? ''}
                                onChange={(e) =>
                                  updateField('pyqYear', e.target.value ? Number(e.target.value) : undefined)
                                }
                                className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-muted-foreground mb-1">Session</label>
                              <input
                                type="number"
                                min={1}
                                max={4}
                                value={activeDraft.pyqSession ?? ''}
                                onChange={(e) =>
                                  updateField('pyqSession', e.target.value ? Number(e.target.value) : null)
                                }
                                className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-muted-foreground mb-1">Paper #</label>
                              <input
                                type="number"
                                min={1}
                                max={10}
                                value={activeDraft.pyqPaper ?? ''}
                                onChange={(e) =>
                                  updateField('pyqPaper', e.target.value ? Number(e.target.value) : undefined)
                                }
                                className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                              />
                            </div>
                          </>
                        ) : (
                          <div className="col-span-2 sm:col-span-3">
                            <label className="block text-xs font-medium text-muted-foreground mb-1">Mock ID</label>
                            <input
                              type="text"
                              value={activeDraft.mockId ?? ''}
                              onChange={(e) => updateField('mockId', e.target.value)}
                              placeholder="e.g. CDS-MOCK-01"
                              className="w-full px-2.5 py-1.5 text-sm font-mono border border-border rounded-md bg-background"
                            />
                          </div>
                        )}

                        <div className="col-span-1 sm:col-span-1">
                          <label className="block text-xs font-medium text-muted-foreground mb-1">Paper ID</label>
                          <input
                            type="text"
                            value={activeDraft.paperId}
                            onChange={(e) => updateField('paperId', e.target.value)}
                            placeholder="CDS-2025-1-2"
                            className="w-full px-2.5 py-1.5 text-sm font-mono border border-border rounded-md bg-background"
                          />
                        </div>

                        <div className="col-span-1 sm:col-span-2">
                          <label className="block text-xs font-medium text-muted-foreground mb-1">Question Code</label>
                          <input
                            type="text"
                            value={activeDraft.questionCode}
                            onChange={(e) => updateField('questionCode', e.target.value)}
                            placeholder="CDS-2025-1-GK-001"
                            className="w-full px-2.5 py-1.5 text-sm font-mono border border-border rounded-md bg-background"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">
                          Passage / Direction (Optional)
                        </label>
                        <textarea
                          rows={2}
                          value={activeDraft.passage}
                          onChange={(e) => updateField('passage', e.target.value)}
                          placeholder="Shared reading comprehension passage or direction..."
                          className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-medium text-muted-foreground mb-1">
                          Note for Reviewer (Optional)
                        </label>
                        <textarea
                          rows={2}
                          value={activeDraft.contributorNote ?? ''}
                          onChange={(e) => updateField('contributorNote', e.target.value)}
                          placeholder="Source paper reference or what mistake you fixed..."
                          className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Question Text + Diagram Upload */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-medium text-muted-foreground">
                      Question * <span className="font-normal opacity-80">(use $...$ for math)</span>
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
                      <button
                        type="button"
                        disabled={uploadingSlot !== null}
                        onClick={() => stemImageInputRef.current?.click()}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline disabled:opacity-50"
                      >
                        <ImagePlus className="w-3.5 h-3.5" />
                        {uploadingSlot === 'stem' ? 'Compressing...' : 'Add diagram'}
                      </button>
                    </div>
                  </div>
                  <textarea
                    rows={3}
                    value={activeDraft.question}
                    onChange={(e) => updateField('question', e.target.value)}
                    placeholder="Type the question text..."
                    className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                  />
                  {getStemImageUrls(activeDraft).length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {getStemImageUrls(activeDraft).map((imgUrl, imgIdx) => (
                        <div
                          key={imgIdx}
                          className="relative rounded-md border border-border bg-white p-1"
                        >
                          <img
                            src={getTransformedImageUrl(imgUrl, 400)}
                            onError={onTransformError}
                            alt={`Question diagram ${imgIdx + 1}`}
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

                {/* Options + Per-Option Image Upload */}
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-muted-foreground">
                    Options * <span className="font-normal opacity-80">(mark the correct answer)</span>
                  </label>
                  {activeDraft.options.map((opt, idx) => {
                    const optImg = getOptionImageUrl(activeDraft, idx);
                    const optLetter = String.fromCharCode(65 + idx);
                    const optInputId = `single-opt-img-${idx}`;
                    return (
                      <div key={idx} className="space-y-1.5">
                        <div className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="correctAnswer"
                            checked={activeDraft.correctAnswer === idx}
                            onChange={() => updateField('correctAnswer', idx)}
                            className="accent-primary w-4 h-4 shrink-0"
                            aria-label={`Mark option ${optLetter} as correct`}
                          />
                          <span className="text-xs font-semibold text-muted-foreground w-4 shrink-0">
                            {optLetter}.
                          </span>
                          <input
                            type="text"
                            value={opt}
                            onChange={(e) => updateOption(idx, e.target.value)}
                            placeholder={optImg ? `Caption (optional)` : `Option ${optLetter}`}
                            className="flex-1 px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                          />
                          <input
                            id={optInputId}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                            onChange={(e) => {
                              void handleUploadOptionImage(idx, e.target.files);
                              e.target.value = '';
                            }}
                            className="hidden"
                          />
                          <label
                            htmlFor={optInputId}
                            title={`Attach image for Option ${optLetter}`}
                            className={`inline-flex items-center justify-center w-9 h-9 rounded-md border transition-colors cursor-pointer shrink-0 ${
                              optImg
                                ? 'border-primary/50 bg-primary/10 text-primary'
                                : 'border-border bg-background text-muted-foreground hover:text-foreground hover:bg-muted/60'
                            }`}
                          >
                            <ImagePlus className="w-4 h-4" />
                          </label>
                        </div>
                        {optImg && (
                          <div className="pl-10 flex items-center gap-2">
                            <div className="relative rounded border border-border bg-white p-1">
                              <img
                                src={getTransformedImageUrl(optImg, 300)}
                                onError={onTransformError}
                                alt={`Option ${optLetter} diagram`}
                                className="h-14 w-auto max-w-[140px] object-contain rounded"
                              />
                              <button
                                type="button"
                                onClick={() => handleRemoveOptionImage(idx)}
                                aria-label={`Remove Option ${optLetter} image`}
                                className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow hover:opacity-90"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                            <span className="text-[11px] text-muted-foreground">
                              {isEmbeddedDataImage(optImg) ? 'Diagram attached' : optImg}
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Explanation */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-medium text-muted-foreground">
                      Explanation <span className="font-normal opacity-80">(optional)</span>
                    </label>
                    <div>
                      <input
                        ref={explanationImageInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
                        onChange={(e) => {
                          void handleUploadExplanationImage(e.target.files);
                          e.target.value = '';
                        }}
                        className="hidden"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={uploadingSlot !== null}
                        onClick={() => explanationImageInputRef.current?.click()}
                        className="h-7 px-2 text-xs gap-1"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-primary" />
                        {uploadingSlot === 'explanation'
                          ? 'Compressing...'
                          : activeDraft.explanation_image_url
                            ? 'Replace diagram'
                            : 'Add diagram'}
                      </Button>
                    </div>
                  </div>
                  <textarea
                    rows={2}
                    value={activeDraft.explanation}
                    onChange={(e) => updateField('explanation', e.target.value)}
                    placeholder="Short step-by-step solution or reason..."
                    className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
                  />
                  {activeDraft.explanation_image_url && (
                    <div className="mt-2 flex items-center gap-2">
                      <div className="relative rounded-md border border-border bg-white p-1">
                        <img
                          src={getTransformedImageUrl(activeDraft.explanation_image_url, 400)}
                          onError={onTransformError}
                          alt="Explanation diagram"
                          className="h-20 w-auto max-w-[180px] object-contain rounded"
                        />
                        <button
                          type="button"
                          onClick={handleRemoveExplanationImage}
                          aria-label="Remove explanation diagram"
                          className="absolute -top-2 -right-2 w-5 h-5 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow hover:opacity-90"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </div>
                      <span className="text-[11px] text-muted-foreground">
                        {isEmbeddedDataImage(activeDraft.explanation_image_url)
                          ? 'Diagram attached (auto-hosted on merge)'
                          : activeDraft.explanation_image_url}
                      </span>
                    </div>
                  )}
                </div>
              </section>

              {/* ── Right Column (5 cols): Sticky Preview + Submit Dock ── */}
              <aside className="lg:col-span-5 lg:sticky lg:top-20 rounded-xl border border-border bg-card p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between pb-3 border-b border-border/60">
                  <span className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <Eye className="w-3.5 h-3.5 text-muted-foreground" />
                    Exam Preview
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {activeDraft.exam} · {activeDraft.subject}
                  </span>
                </div>

                <div className="space-y-3.5">
                  {activeDraft.passage.trim() && (
                    <LatexRenderer
                      content={activeDraft.passage}
                      className="bg-muted/45 p-3 rounded-lg text-xs text-foreground leading-relaxed"
                    />
                  )}

                  <div className="text-sm font-medium text-foreground leading-relaxed">
                    {activeDraft.question.trim() ? (
                      <LatexRenderer content={activeDraft.question} />
                    ) : getStemImageUrls(activeDraft).length > 0 ? null : (
                      <span className="text-muted-foreground italic">
                        Start typing to preview how your question looks in an exam...
                      </span>
                    )}
                  </div>

                  {getStemImageUrls(activeDraft).length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {getStemImageUrls(activeDraft).map((imgUrl, idx) => (
                        <img
                          key={idx}
                          src={getTransformedImageUrl(imgUrl, 600)}
                          onError={onTransformError}
                          alt={`Question diagram ${idx + 1}`}
                          className="max-h-40 max-w-full rounded border border-border bg-white p-1"
                        />
                      ))}
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {activeDraft.options.map((opt, idx) => {
                      const isAns = idx === activeDraft.correctAnswer;
                      const optImg = getOptionImageUrl(activeDraft, idx);
                      return (
                        <div
                          key={idx}
                          className={`exam-text px-3 py-2 rounded-lg border text-xs flex flex-wrap items-center gap-2 ${
                            isAns
                              ? 'border-success/60 bg-success/10 text-foreground font-medium'
                              : 'border-border/80 bg-background text-muted-foreground'
                          }`}
                        >
                          <span className="font-semibold shrink-0">{String.fromCharCode(65 + idx)}.</span>
                          {optImg && (
                            <img
                              src={getTransformedImageUrl(optImg, 400)}
                              onError={onTransformError}
                              alt={`Option ${String.fromCharCode(65 + idx)}`}
                              className="max-h-20 w-auto object-contain rounded border border-border bg-white p-0.5"
                            />
                          )}
                          {opt.trim() ? (
                            <span className="flex-1">
                              <LatexRenderer content={opt} as="span" />
                            </span>
                          ) : !optImg ? (
                            <span className="italic opacity-60">Empty option</span>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>

                  {(activeDraft.explanation.trim() || activeDraft.explanation_image_url) && (
                    <div className="bg-muted/50 p-3 rounded-lg space-y-2">
                      <p className="text-xs font-semibold text-muted-foreground">Explanation</p>
                      {activeDraft.explanation_image_url && (
                        <img
                          src={getTransformedImageUrl(activeDraft.explanation_image_url, 600)}
                          onError={onTransformError}
                          alt="Explanation diagram"
                          className="max-h-40 max-w-full rounded border border-border bg-white p-1"
                        />
                      )}
                      {activeDraft.explanation.trim() && (
                        <LatexRenderer
                          content={activeDraft.explanation}
                          className="text-xs text-foreground leading-relaxed"
                        />
                      )}
                    </div>
                  )}
                </div>

                {/* Readiness & Submit Controls */}
                <div className="pt-4 border-t border-border/60 space-y-3">
                  {drafts.length > 1 && (
                    <div className="rounded-lg border border-primary/25 bg-primary/5 px-3 py-2 flex items-center justify-between gap-2 text-xs">
                      <span className="text-foreground">
                        <strong>{drafts.length} drafts</strong> saved on device
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedIds(
                            selectedIds.size === drafts.length
                              ? new Set()
                              : new Set(drafts.map((d) => d.draftId)),
                          )
                        }
                        className="font-semibold text-primary hover:underline shrink-0"
                      >
                        {selectedIds.size === drafts.length
                          ? 'Submit current only'
                          : `Batch all ${drafts.length}`}
                      </button>
                    </div>
                  )}

                  {validation.valid ? (
                    <div className="flex items-center gap-2 text-xs font-medium text-success">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>
                        Ready to submit
                        {selectedIds.size > 0 ? ` (${selectedIds.size} selected drafts)` : ''}
                      </span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 font-medium text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        <span>Complete before submitting:</span>
                      </div>
                      <ul className="space-y-0.5 text-muted-foreground list-disc pl-5">
                        {validation.issues.slice(0, 4).map((issue, idx) => (
                          <li key={idx}>{formatFriendlyValidationIssue(issue)}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {draftHasUnwrappedMath && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/5 p-3 space-y-2 text-xs">
                      <div className="flex items-start gap-2 text-amber-800 dark:text-amber-300">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          Unwrapped equation, formula, or table detected (missing <code className="font-mono">$...$</code>).
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleAutoFixDraftMath}
                        className="h-7 text-xs gap-1.5"
                      >
                        <Wand2 className="w-3.5 h-3.5" />
                        Auto-Fix Math &amp; Tables ($...$)
                      </Button>
                    </div>
                  )}

                  {draftMetaTextIssues.length > 0 && (
                    <div className="rounded-lg border border-amber-500/35 bg-amber-500/5 p-3 space-y-2 text-xs">
                      <div className="flex items-start gap-2 text-amber-800 dark:text-amber-300 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>
                          AI / editorial note detected — clean before submitting:
                        </span>
                      </div>
                      <ul className="space-y-1 pl-5 list-disc text-amber-900/90 dark:text-amber-200/90">
                        {draftMetaTextIssues.slice(0, 4).map((issue, idx) => (
                          <li key={idx}>
                            <span className="font-semibold">{formatMetaTextFieldLabel(issue)}:</span>{' '}
                            <code className="px-1 py-0.5 rounded bg-amber-500/15 font-mono text-[11px]">
                              {issue.match}
                            </code>{' '}
                            — {issue.reason}
                          </li>
                        ))}
                      </ul>
                      {draftMetaTextIssues.some((i) => i.autoCleanable) && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={handleAutoCleanDraftMetaText}
                          className="h-7 text-xs gap-1.5"
                        >
                          <Wand2 className="w-3.5 h-3.5" />
                          Strip AI Headings &amp; Tags
                        </Button>
                      )}
                    </div>
                  )}

                  <Button
                    type="button"
                    onClick={() => void handleOpenEmailProposal()}
                    className="w-full gap-2 bg-cta text-cta-foreground hover:bg-cta/90"
                  >
                    <Mail className="w-4 h-4" />
                    Send via Email (No GitHub)
                    {selectedIds.size > 0 && ` (${selectedIds.size})`}
                  </Button>

                  <div className="grid grid-cols-2 gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleUploadViaGithubPr}
                      className="gap-1.5 text-xs"
                    >
                      <GitPullRequest className="w-3.5 h-3.5" />
                      GitHub PR
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleExportPrJson}
                      className="gap-1.5 text-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download .json
                    </Button>
                  </div>
                </div>
              </aside>
            </div>
          </TabsContent>

          <TabsContent value="bulk" className="mt-0">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-4 lg:sticky lg:top-20">
                <PdfToPackGuide meta={bulkPackMeta} />
              </div>
              <div className="lg:col-span-8">
                <BulkPaperValidator meta={bulkPackMeta} onMetaChange={handleBulkPackMetaChange} />
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* ── Edit an Existing Question Modal ── */}
      <Dialog open={forkOpen} onOpenChange={setForkOpen}>
        <DialogContent className="max-w-2xl max-h-[84vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Edit an Existing Question</DialogTitle>
            <DialogDescription>
              Search all questions synced on your device by code, keyword, option text, topic, or subtopic.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2.5">
            <form onSubmit={(e) => void handleSearchCachedQuestions(e)} className="flex gap-2">
              <input
                type="text"
                value={forkQuery}
                onChange={(e) => setForkQuery(e.target.value)}
                placeholder="Search by question code, keyword, option, or topic…"
                className="flex-1 px-3 py-2 text-sm border border-border rounded-md bg-background"
              />
              <Button type="submit" size="sm" disabled={forkSearching}>
                {forkSearching ? 'Searching…' : 'Search'}
              </Button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
                {(['ALL', ...EXAMS] as const).map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => setForkExamFilter(ex)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold transition-all ${
                      forkExamFilter === ex
                        ? 'bg-background text-foreground shadow-sm'
                        : 'text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {ex === 'ALL' ? 'All Exams' : ex}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="tabular-nums">
                  {forkMatchCount > 0
                    ? `Showing ${forkResults.length} of ${forkMatchCount} (${forkTotalCached.toLocaleString()} cached)`
                    : `${forkTotalCached.toLocaleString()} cached locally`}
                </span>
                <button
                  type="button"
                  disabled={forkSyncing}
                  onClick={() => void handleSyncAllPacksForSearch()}
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline disabled:opacity-50"
                  title="Download any unsynced exam packs so every question is searchable"
                >
                  <RefreshCw className={`w-3 h-3 ${forkSyncing ? 'animate-spin' : ''}`} />
                  {forkSyncing ? 'Syncing…' : 'Sync all packs'}
                </button>
              </div>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 mt-2 pr-1">
            {forkResults.length === 0 ? (
              <div className="text-xs text-muted-foreground text-center py-8 space-y-2.5">
                <p>
                  {forkTotalCached === 0
                    ? 'No question packs are cached on this device yet.'
                    : `No matches found in the ${forkTotalCached.toLocaleString()} cached questions.`}
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={forkSyncing}
                  onClick={() => void handleSyncAllPacksForSearch()}
                  className="gap-1.5 text-xs"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${forkSyncing ? 'animate-spin' : ''}`} />
                  {forkSyncing ? 'Syncing all question packs…' : 'Sync All Question Packs'}
                </Button>
              </div>
            ) : (
              forkResults.map((q) => {
                const alreadyInDrafts = drafts.some((d) => d.sourceQuestionId === q.id);
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={async () => {
                      await forkQuestionIntoDraft(q);
                      setForkOpen(false);
                    }}
                    className="w-full text-left rounded-lg border border-border p-3 hover:bg-muted/50 transition-colors"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground mb-1">
                      <span className="font-semibold text-foreground">
                        {q.exam} · {q.subject} · {q.topic}
                        {q.subtopic ? ` · ${q.subtopic}` : ''}
                      </span>
                      <span className="flex items-center gap-1.5">
                        {alreadyInDrafts && (
                          <span className="px-1.5 py-0.5 rounded bg-primary/10 text-primary font-semibold text-[10px]">
                            In Drafts
                          </span>
                        )}
                        <span className="font-mono">{q.questionCode || q.id}</span>
                      </span>
                    </div>
                    <p className="text-xs text-foreground line-clamp-2">{q.question}</p>
                  </button>
                );
              })
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* ── Download Question File Modal ── */}
      <Dialog open={Boolean(prExportModal)} onOpenChange={(o) => !o && setPrExportModal(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <GitPullRequest className="w-5 h-5 text-success" />
              {prExportModal?.openedPrUpload
                ? 'Almost Done — Drop Your File to Open a PR'
                : 'Question File Downloaded'}
            </DialogTitle>
            <DialogDescription>
              Saved <span className="font-mono text-foreground">{prExportModal?.filename}</span> ({prExportModal?.count} question{prExportModal?.count === 1 ? '' : 's'}) to your device.
            </DialogDescription>
          </DialogHeader>

          {prExportModal && (
            <div className="space-y-4 text-xs">
              <ol className="list-decimal pl-5 space-y-1.5 text-muted-foreground leading-relaxed">
                <li>
                  {prExportModal.openedPrUpload ? (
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
                  Drag &amp; drop <span className="font-mono text-foreground">{prExportModal.filename}</span> into the upload box (any uploaded diagrams are already packed inside).
                </li>
                <li>
                  Choose <span className="font-semibold text-foreground">Create a new branch / Propose changes</span> → tap <span className="font-semibold text-foreground">Create Pull Request</span>. Once merged, it publishes automatically!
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
                    <p className="font-mono text-muted-foreground break-all">{prExportModal.sha256}</p>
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
                          await navigator.clipboard.writeText(prExportModal.manifestSnippet);
                          setCopiedSnippet(true);
                          setTimeout(() => setCopiedSnippet(false), 2000);
                        }}
                      >
                        {copiedSnippet ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                        {copiedSnippet ? 'Copied' : 'Copy'}
                      </Button>
                    </div>
                    <pre className="p-3 rounded-lg bg-muted border border-border overflow-x-auto font-mono text-[11px] leading-relaxed">
                      {prExportModal.manifestSnippet}
                    </pre>
                  </div>
                </div>
              </details>
            </div>
          )}

          <DialogFooter>
            <Button type="button" onClick={() => setPrExportModal(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── How It Works Dialog ── */}
      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>How Contributing Works</DialogTitle>
            <DialogDescription>
              Two easy ways to add questions or fix mistakes — both support diagrams and math formulas.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 text-xs text-muted-foreground leading-relaxed">
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-foreground">
                1. Send via Email (No GitHub Account Needed)
              </p>
              <p>
                Fill out a question (or paste a full paper from PDF), attach any stem or option A–D images right in the editor, and tap <span className="font-medium text-foreground">Send via Email</span>. Your verified <span className="font-mono text-foreground">.json</span> pack is emailed straight to the maintainer for review.
              </p>
            </div>

            <div className="pt-3 border-t border-border/60 space-y-1.5">
              <p className="text-sm font-semibold text-foreground">
                2. Direct GitHub Pull Request (Auto-Publish on Merge)
              </p>
              <p>
                Tap <span className="font-medium text-foreground">GitHub PR</span> to download the <span className="font-mono text-foreground">.json</span> file and open the repo&apos;s papers upload page directly. Drop the file and propose changes — once merged, images and subject packs publish automatically.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button type="button" size="sm" onClick={() => setGuideOpen(false)}>
              Got it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Import Single Question JSON Modal ── */}
      <Dialog open={jsonImportOpen} onOpenChange={setJsonImportOpen}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>Import Question from JSON</DialogTitle>
            <DialogDescription>
              Paste a single question JSON object <code className="font-mono">{'{ ... }'}</code>, a 1-question array <code className="font-mono">{'[ { ... } ]'}</code>, or choose a <code className="font-mono">.json</code> file to populate the editor and live preview.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-medium text-muted-foreground">Question JSON</label>
              <div>
                <input
                  ref={jsonImportFileRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={(e) => {
                    void handleImportSingleJsonFile(e.target.files);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => jsonImportFileRef.current?.click()}
                  className="h-7 text-xs gap-1.5"
                >
                  <FileUp className="w-3.5 h-3.5" />
                  Choose .json File
                </Button>
              </div>
            </div>

            <textarea
              rows={9}
              value={jsonImportText}
              onChange={(e) => setJsonImportText(e.target.value)}
              placeholder={`{\n  "exam": "AFCAT",\n  "subject": "Mathematics",\n  "topic": "Algebra",\n  "question": "If $x + \\\\frac{1}{x} = 3$, find $x^2 + \\\\frac{1}{x^2}$.",\n  "options": ["5", "7", "9", "11"],\n  "correctAnswer": 1,\n  "explanation": "Squaring both sides gives 7."\n}`}
              spellCheck={false}
              className="w-full px-3 py-2 text-xs font-mono border border-border rounded-lg bg-background resize-y leading-relaxed"
            />

            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer select-none">
              <input
                type="checkbox"
                checked={jsonImportAutoWrap}
                onChange={(e) => setJsonImportAutoWrap(e.target.checked)}
                className="accent-primary"
              />
              Auto-wrap unwrapped equations, formulas &amp; tables in <code className="font-mono">$...$</code> on import
            </label>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setJsonImportOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => parseAndLoadSingleJson(jsonImportText, jsonImportAutoWrap)}
              className="bg-cta text-cta-foreground hover:bg-cta/90"
            >
              Load into Editor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── No-GitHub Email Proposal Modal ── */}
      <EmailContributionModal
        payload={emailModalPayload}
        onClose={() => setEmailModalPayload(null)}
        onDownloadFallback={handleExportPrJson}
        onSwitchToPr={handleUploadViaGithubPr}
      />
    </div>
  );
}
