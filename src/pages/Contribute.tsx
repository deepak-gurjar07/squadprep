import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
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
  Eye,
  Save,
  ChevronDown,
  ExternalLink,
  ImagePlus,
  FileStack,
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
  createDefaultBulkPackMeta,
  PdfToPackGuide,
  type BulkPackMeta,
} from '@/components/contribute/BulkPaperImporter';
import LatexRenderer from '@/components/LatexRenderer';
import SEO from '@/components/SEO';
import { db, type LocalQuestionDraft, type QuestionPool, type StoredQuestion } from '@/lib/offline/db';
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

export default function ContributePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [activeTab, setActiveTab] = useState<'single' | 'bulk'>(() =>
    searchParams.get('mode') === 'bulk' && !searchParams.get('edit') ? 'bulk' : 'single',
  );
  const [bulkPackMeta, setBulkPackMeta] = useState<BulkPackMeta>(() => createDefaultBulkPackMeta());
  const [drafts, setDrafts] = useState<LocalQuestionDraft[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [activeDraft, setActiveDraft] = useState<LocalQuestionDraft>(() => createEmptyDraft('CDS'));
  const [dirty, setDirty] = useState(false);

  // Fork existing question modal
  const [forkOpen, setForkOpen] = useState(false);
  const [forkQuery, setForkQuery] = useState('');
  const [forkResults, setForkResults] = useState<StoredQuestion[]>([]);
  const [forkSearching, setForkSearching] = useState(false);

  // Export PR-Ready JSON modal
  const [prExportModal, setPrExportModal] = useState<{
    filename: string;
    sha256: string;
    count: number;
    manifestSnippet: string;
    openedPrUpload: boolean;
  } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const stemImageInputRef = useRef<HTMLInputElement | null>(null);

  const loadDrafts = useCallback(async () => {
    const rows = await db.drafts.orderBy('updatedAt').reverse().toArray();
    setDrafts(rows);
    return rows;
  }, []);

  const forkQuestionIntoDraft = useCallback((q: StoredQuestion) => {
    const now = new Date().toISOString();
    const opts: [string, string, string, string] = [
      q.options[0] ?? '',
      q.options[1] ?? '',
      q.options[2] ?? '',
      q.options[3] ?? '',
    ];
    const forked: LocalQuestionDraft = {
      draftId: `edit-${q.id}-${Date.now().toString(36)}`,
      action: 'edit',
      targetPackId: q.packId || `${q.exam.toLowerCase()}-custom`,
      paperId: q.paperId || `${q.exam}-${q.pyqYear ?? new Date().getFullYear()}-${q.pyqSession ?? 1}-${q.pyqPaper ?? 1}`,
      pool: q.pool || 'pyq',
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
      mockId: q.mockId || '',
      passage: q.passage || '',
      question: q.question || '',
      options: opts,
      correctAnswer: q.correctAnswer ?? 0,
      explanation: q.explanation || '',
      image_url: q.image_url ?? null,
      question_image_urls: q.question_image_urls ?? (q.image_url ? [q.image_url] : null),
      option_image_urls: q.option_image_urls ?? null,
      contributorNote: '',
      sourceQuestionId: q.id,
      createdAt: now,
      updatedAt: now,
    };
    setActiveDraft(forked);
    setDirty(true);
    toast.info(`Loaded "${q.questionCode || q.id}" into the form so you can edit it.`);
  }, []);

  // Load existing drafts + honor ?edit=<questionId> query param
  useEffect(() => {
    let active = true;
    (async () => {
      const existing = await loadDrafts();
      if (!active) return;

      const editId = searchParams.get('edit');
      if (editId) {
        const found = await db.questions.get(editId);
        if (found && active) {
          setActiveTab('single');
          forkQuestionIntoDraft(found);
          setSearchParams({}, { replace: true });
          return;
        }
      }

      if (existing.length > 0) {
        setActiveDraft(existing[0]);
      }
    })();
    return () => {
      active = false;
    };
  }, [loadDrafts, searchParams, setSearchParams, forkQuestionIntoDraft]);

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

  const handleNewDraft = () => {
    const fresh = createEmptyDraft(activeDraft.exam);
    setActiveDraft(fresh);
    setDirty(true);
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

  const handleSearchCachedQuestions = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const term = forkQuery.trim().toLowerCase();
    setForkSearching(true);
    try {
      const all = await db.questions.limit(3000).toArray();
      const matched = all
        .filter((q) => {
          if (!term) return true;
          return (
            (q.questionCode && q.questionCode.toLowerCase().includes(term)) ||
            q.id.toLowerCase().includes(term) ||
            q.question.toLowerCase().includes(term) ||
            q.topic.toLowerCase().includes(term) ||
            q.subject.toLowerCase().includes(term)
          );
        })
        .slice(0, 25);
      setForkResults(matched);
    } finally {
      setForkSearching(false);
    }
  };

  useEffect(() => {
    if (forkOpen) {
      void handleSearchCachedQuestions();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [forkOpen]);

  const buildAndDownloadSinglePack = async (openPrUploadPage: boolean) => {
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
      return;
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
      return;
    }

    const jsonString = JSON.stringify(packPayload, null, 2) + '\n';
    const sha256 = await computeSha256Hex(jsonString);
    const slug = `${primary.exam.toLowerCase()}-${primary.subject.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    const filename = `${slug}.json`;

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
        {/* Header */}
        <div className="mb-5">
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground flex items-center gap-2.5">
            <FileEdit className="w-7 h-7 text-primary shrink-0" />
            Add or Fix a Question
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Type a single question, fix a mistake, or turn an entire 100+ question exam PDF into a ready-to-practice pack — right from your phone or laptop, no coding needed.
          </p>
        </div>

        {/* Mode Switcher Tabs */}
        <Tabs
          value={activeTab}
          onValueChange={(val) => setActiveTab(val === 'bulk' ? 'bulk' : 'single')}
          className="space-y-6"
        >
          <TabsList className="grid w-full sm:w-auto sm:inline-grid grid-cols-1 sm:grid-cols-2 h-auto p-1 bg-muted/80 border border-border rounded-xl gap-1">
            <TabsTrigger
              value="single"
              className="gap-2 py-2.5 px-4 text-xs sm:text-sm font-semibold rounded-lg whitespace-normal text-center data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              <FileEdit className="w-4 h-4 shrink-0" />
              <span>Single Question</span>
            </TabsTrigger>
            <TabsTrigger
              value="bulk"
              className="gap-2 py-2.5 px-4 text-xs sm:text-sm font-semibold rounded-lg whitespace-normal text-center data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-sm"
            >
              <FileStack className="w-4 h-4 shrink-0" />
              <span>Full Paper from PDF</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="single" className="mt-0 space-y-6">
            {/* Single Question Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 shadow-sm">
              <p className="text-xs text-muted-foreground">
                Adding one question or fixing a typo? Fill in the form below and send it in one tap.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => setForkOpen(true)} className="gap-1.5">
                  <Search className="w-4 h-4" />
                  Edit an Existing Question
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleNewDraft} className="gap-1.5">
                  <Plus className="w-4 h-4" />
                  New Draft
                </Button>
                <Button type="button" variant="outline" size="sm" onClick={handleExportPrJson} className="gap-1.5">
                  <Download className="w-4 h-4" />
                  Download File (.json)
                  {selectedIds.size > 0 && ` (${selectedIds.size})`}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleUploadViaGithubPr}
                  className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90"
                >
                  <GitPullRequest className="w-4 h-4" />
                  Upload as Pull Request
                  {selectedIds.size > 0 && ` (${selectedIds.size})`}
                </Button>
              </div>
            </div>

        {/* Collapsible Mobile & Beginner Contribution Guide */}
        <section className="mb-6 rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <button
            type="button"
            onClick={() => setGuideOpen((prev) => !prev)}
            aria-expanded={guideOpen}
            className="w-full flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 text-left hover:bg-muted/40 transition-colors"
          >
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-semibold text-foreground">
                How to Contribute a Question or Fix a Mistake (Direct PR — No Coding Needed)
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                Attach diagrams right here, then drop the single <span className="font-mono">.json</span> file onto GitHub to open a Pull Request.
              </p>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-muted-foreground shrink-0 transition-transform duration-200 ${
                guideOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {guideOpen && (
            <div className="border-t border-border/60 px-4 sm:px-5 py-4 space-y-4 text-xs sm:text-sm text-foreground">
              <div className="rounded-lg border border-cta/30 bg-cta/5 p-4 space-y-2">
                <p className="font-semibold text-foreground">
                  3 Quick Steps (Works on Phone &amp; Laptop)
                </p>
                <ol className="list-decimal pl-4 space-y-1.5 text-xs text-muted-foreground leading-relaxed">
                  <li>
                    Fill in the question below (or tap <span className="font-medium text-foreground">Edit an Existing Question</span> to fix a typo) until <span className="font-medium text-foreground">Ready to Send!</span> turns green.
                  </li>
                  <li>
                    Tap <span className="font-semibold text-foreground">Upload as Pull Request</span> — this downloads your <span className="font-mono text-foreground">.json</span> file and opens GitHub&apos;s papers upload page directly.
                  </li>
                  <li>
                    Drop that file into GitHub and tap <span className="font-semibold text-foreground">Propose changes → Create Pull Request</span>. Once merged, SquadPrep automatically extracts images, updates subject packs, and publishes live!
                  </li>
                </ol>
              </div>

              {/* Diagram / Image Attachment Tip */}
              <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 flex items-start gap-2.5 text-xs text-muted-foreground leading-relaxed">
                <ImagePlus className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <p>
                  <span className="font-semibold text-foreground">Diagrams &amp; Figure Options Built-In:</span>{' '}
                  Use <span className="font-medium text-foreground">Upload Question Diagram</span> or the <span className="font-medium text-foreground">Image</span> button next to any option A–D below. Images are compressed into your <span className="font-mono">.json</span> file automatically and hosted cleanly when your PR is merged.
                </p>
              </div>
            </div>
          )}
        </section>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ── Left Column: Saved Drafts List ── */}
          <aside className="lg:col-span-3 rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                Saved Drafts ({drafts.length})
              </h2>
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
                  className="text-[11px] text-primary hover:underline"
                >
                  {selectedIds.size === drafts.length ? 'Clear sel.' : 'Select all'}
                </button>
              )}
            </div>

            {drafts.length === 0 ? (
              <p className="text-xs text-muted-foreground py-4 text-center border border-dashed border-border rounded-lg">
                No saved drafts yet. Fill in the form and tap &ldquo;Save Draft&rdquo;.
              </p>
            ) : (
              <div className="space-y-2 max-h-[60vh] overflow-y-auto pr-1">
                {drafts.map((d) => {
                  const isActive = d.draftId === activeDraft.draftId;
                  const isChecked = selectedIds.has(d.draftId);
                  return (
                    <div
                      key={d.draftId}
                      className={`rounded-lg border p-2.5 text-xs transition-colors ${
                        isActive ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/40'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectDraft(d.draftId)}
                          className="mt-0.5 accent-primary"
                          aria-label={`Select draft ${d.questionCode || d.draftId}`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            setActiveDraft(d);
                            setDirty(false);
                          }}
                          className="flex-1 text-left min-w-0"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-semibold text-foreground">{d.exam}</span>
                            <span className="text-[10px] uppercase px-1.5 py-0.2 rounded bg-muted text-muted-foreground">
                              {d.action}
                            </span>
                          </div>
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
                    </div>
                  );
                })}
              </div>
            )}
          </aside>

          {/* ── Middle Column: Question Form ── */}
          <section className="lg:col-span-5 rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between border-b border-border/60 pb-3">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  {activeDraft.action === 'edit' ? 'Editing Existing Question' : 'New Question Draft'}
                </h2>
                <p className="text-[11px] font-mono text-muted-foreground">
                  ID: {activeDraft.sourceQuestionId || activeDraft.draftId}
                </p>
              </div>
              <Button type="button" size="sm" variant="secondary" onClick={handleSaveDraft} className="gap-1.5">
                <Save className="w-3.5 h-3.5" />
                {dirty ? 'Save Draft *' : 'Saved'}
              </Button>
            </div>

            {/* Metadata Grid */}
            <div className="grid grid-cols-2 gap-3">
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
                  value={activeDraft.subject}
                  onChange={(e) => updateField('subject', e.target.value as Subject)}
                  className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                >
                  {subjectsForExam.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              {isGatSubject(activeDraft.subject) && (
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">NDA GAT Part</label>
                  <select
                    value={activeDraft.part || ''}
                    onChange={(e) => updateField('part', (e.target.value || null) as GatPart | null)}
                    className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                  >
                    <option value="">Unspecified</option>
                    <option value="A">Part A (English)</option>
                    <option value="B">Part B (General Knowledge)</option>
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Question Type</label>
                <select
                  value={activeDraft.pool}
                  onChange={(e) => updateField('pool', e.target.value as QuestionPool)}
                  className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                >
                  <option value="pyq">Previous Year Question (PYQ)</option>
                  <option value="mock">Mock Test Question</option>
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

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Topic *</label>
                <input
                  type="text"
                  value={activeDraft.topic}
                  onChange={(e) => updateField('topic', e.target.value)}
                  placeholder="e.g. Modern History, Trigonometry"
                  className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                />
              </div>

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
                <label className="block text-xs font-medium text-muted-foreground mb-1">Paper ID</label>
                <input
                  type="text"
                  value={activeDraft.paperId}
                  onChange={(e) => updateField('paperId', e.target.value)}
                  placeholder="e.g. CDS-2025-1-2"
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-border rounded-md bg-background"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-muted-foreground mb-1">Question Code</label>
                <input
                  type="text"
                  value={activeDraft.questionCode}
                  onChange={(e) => updateField('questionCode', e.target.value)}
                  placeholder="e.g. CDS-2025-1-GK-001"
                  className="w-full px-2.5 py-1.5 text-sm font-mono border border-border rounded-md bg-background"
                />
              </div>

              {activeDraft.pool === 'pyq' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-muted-foreground mb-1">PYQ Year</label>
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
                  <div className="grid grid-cols-2 gap-2">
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
                        className="w-full px-2 py-1.5 text-sm border border-border rounded-md bg-background"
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
                        className="w-full px-2 py-1.5 text-sm border border-border rounded-md bg-background"
                      />
                    </div>
                  </div>
                </>
              ) : (
                <div className="col-span-2">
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
            </div>

            {/* Passage */}
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Passage / Direction (Optional — wrap math in $...$)
              </label>
              <textarea
                rows={2}
                value={activeDraft.passage}
                onChange={(e) => updateField('passage', e.target.value)}
                placeholder="Shared comprehension passage or direction..."
                className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
              />
            </div>

            {/* Question Text + Diagram Upload */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-muted-foreground">
                  Question Text * (wrap math in $...$)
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
                value={activeDraft.question}
                onChange={(e) => updateField('question', e.target.value)}
                placeholder="Type the full question here..."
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
                Answer Options * (select correct answer — attach images for figure options)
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
                      <span className="text-xs font-semibold text-muted-foreground w-5">
                        {optLetter}.
                      </span>
                      <input
                        type="text"
                        value={opt}
                        onChange={(e) => updateOption(idx, e.target.value)}
                        placeholder={optImg ? `Optional caption for Option ${optLetter}` : `Option ${optLetter}`}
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
                        title={`Upload image for Option ${optLetter}`}
                        className="inline-flex items-center justify-center h-8 px-2 rounded-md border border-border bg-background hover:bg-muted text-xs text-muted-foreground hover:text-foreground cursor-pointer shrink-0 gap-1"
                      >
                        <ImagePlus className="w-3.5 h-3.5 text-primary" />
                        <span className="hidden sm:inline">
                          {uploadingSlot === `opt-${idx}` ? '...' : optImg ? 'Replace' : 'Image'}
                        </span>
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
                            onClick={() => handleRemoveOptionImage(idx)}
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

            {/* Explanation */}
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Explanation (Optional — wrap math in $...$)
              </label>
              <textarea
                rows={3}
                value={activeDraft.explanation}
                onChange={(e) => updateField('explanation', e.target.value)}
                placeholder="Step-by-step solution or reason why the answer is correct..."
                className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
              />
            </div>

            {/* Optional Note for Team */}
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Note for Our Team (Optional)
              </label>
              <textarea
                rows={2}
                value={activeDraft.contributorNote ?? ''}
                onChange={(e) => updateField('contributorNote', e.target.value)}
                placeholder="Source paper reference, what mistake you fixed, or diagram notes..."
                className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
              />
            </div>
          </section>

          {/* ── Right Column: Live Preview & Quick Check ── */}
          <aside className="lg:col-span-4 space-y-4">
            {/* Quick Check Status */}
            <div
              className={`rounded-xl border p-4 shadow-sm ${
                validation.valid
                  ? 'border-success/30 bg-success/5'
                  : 'border-amber-500/30 bg-amber-500/5'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                {validation.valid ? (
                  <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <h3 className="text-sm font-semibold text-foreground">
                  {validation.valid ? 'Ready to Send!' : 'Quick Check Before Sending'}
                </h3>
              </div>
              {validation.valid ? (
                <p className="text-xs text-muted-foreground">
                  Everything looks complete. Tap <span className="font-semibold text-foreground">Upload as Pull Request</span> above to submit directly.
                </p>
              ) : (
                <ul className="space-y-1 text-xs text-amber-800 dark:text-amber-300 list-disc pl-4">
                  {validation.issues.map((issue, idx) => (
                    <li key={idx}>{formatFriendlyValidationIssue(issue)}</li>
                  ))}
                </ul>
              )}
            </div>

            {/* Live Exam Preview */}
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-border/60 pb-2">
                <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" />
                  Live Exam Preview
                </span>
                <span className="text-[11px] font-medium text-muted-foreground">
                  {activeDraft.exam} · {activeDraft.subject}
                </span>
              </div>

              {activeDraft.passage.trim() && (
                <LatexRenderer
                  content={activeDraft.passage}
                  className="bg-muted/50 p-3 rounded-md text-xs text-foreground border-l-2 border-primary/50 italic"
                />
              )}

              <div className="text-sm font-medium text-foreground leading-relaxed">
                {activeDraft.question.trim() ? (
                  <LatexRenderer content={activeDraft.question} />
                ) : getStemImageUrls(activeDraft).length > 0 ? null : (
                  <span className="text-muted-foreground italic">
                    Type your question to see how it will look in an exam...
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
                      className={`exam-text px-3 py-2 rounded-md border text-xs flex flex-wrap items-center gap-2 ${
                        isAns
                          ? 'border-success bg-success/10 text-foreground font-medium'
                          : 'border-border bg-background text-muted-foreground'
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

              {activeDraft.explanation.trim() && (
                <div className="bg-muted p-3 rounded-md">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-1">
                    Explanation
                  </p>
                  <LatexRenderer content={activeDraft.explanation} className="text-xs text-foreground leading-relaxed" />
                </div>
              )}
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
                <BulkPaperValidator meta={bulkPackMeta} onMetaChange={setBulkPackMeta} />
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </div>

      {/* ── Edit an Existing Question Modal ── */}
      <Dialog open={forkOpen} onOpenChange={setForkOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Edit an Existing Question</DialogTitle>
            <DialogDescription>
              Search questions saved on your device to fix a typo, wrong answer key, or explanation.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSearchCachedQuestions} className="flex gap-2">
            <input
              type="text"
              value={forkQuery}
              onChange={(e) => setForkQuery(e.target.value)}
              placeholder="Search by question code, keyword, or topic..."
              className="flex-1 px-3 py-2 text-sm border border-border rounded-md bg-background"
            />
            <Button type="submit" size="sm" disabled={forkSearching}>
              Search
            </Button>
          </form>
          <div className="flex-1 overflow-y-auto space-y-2 mt-2 pr-1">
            {forkResults.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-8">
                No questions saved on your device yet. Download a subject pack in Offline Library first.
              </p>
            ) : (
              forkResults.map((q) => (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => {
                    forkQuestionIntoDraft(q);
                    setForkOpen(false);
                  }}
                  className="w-full text-left rounded-lg border border-border p-3 hover:bg-muted/50 transition-colors"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground mb-1">
                    <span className="font-semibold text-foreground">
                      {q.exam} · {q.subject} · {q.topic}
                    </span>
                    <span className="font-mono">{q.questionCode || q.id}</span>
                  </div>
                  <p className="text-xs text-foreground line-clamp-2">{q.question}</p>
                </button>
              ))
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
    </div>
  );
}
