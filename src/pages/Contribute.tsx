import { useCallback, useEffect, useMemo, useState } from 'react';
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
import SEO from '@/components/SEO';
import { db, type LocalQuestionDraft, type QuestionPool, type StoredQuestion } from '@/lib/offline/db';
import {
  computeSha256Hex,
  validatePackPayload,
  validateQuestionPayload,
} from '@/lib/offline/schema';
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
    contributorNote: '',
    createdAt: now,
    updatedAt: now,
  };
}

function draftToCanonicalQuestion(draft: LocalQuestionDraft) {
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

export default function ContributePage() {
  const [searchParams, setSearchParams] = useSearchParams();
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
  } | null>(null);
  const [copiedSnippet, setCopiedSnippet] = useState(false);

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
      contributorNote: '',
      sourceQuestionId: q.id,
      createdAt: now,
      updatedAt: now,
    };
    setActiveDraft(forked);
    setDirty(true);
    toast.info(`Loaded "${q.questionCode || q.id}" into editor for editing.`);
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

  const handleSaveDraft = async () => {
    const updated: LocalQuestionDraft = {
      ...activeDraft,
      updatedAt: new Date().toISOString(),
    };
    await db.drafts.put(updated);
    setActiveDraft(updated);
    setDirty(false);
    await loadDrafts();
    toast.success('Draft saved locally in IndexedDB.');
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

  const handleExportPrJson = async () => {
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
      toast.error(`Schema validation failed (${first.path}): ${first.message}`);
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
    });
    toast.success(`Exported PR-ready JSON (${canonicalQuestions.length} validated question${canonicalQuestions.length === 1 ? '' : 's'}).`);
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
        title="Question Editor & PR Contributor — SquadPrep"
        description="Draft new defence exam questions or fix existing ones locally in IndexedDB and export schema-validated PR-ready JSON for GitHub."
        noIndex
      />

      <div className="container mx-auto px-4 max-w-6xl">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground flex items-center gap-2.5">
              <FileEdit className="w-7 h-7 text-primary shrink-0" />
              Question Editor &amp; PR Export
            </h1>
            <p className="text-sm text-muted-foreground mt-1">
              Draft questions or fix typos locally in Dexie.js, preview KaTeX live, and export schema-validated JSON ready for a GitHub Pull Request.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setForkOpen(true)} className="gap-1.5">
              <Search className="w-4 h-4" />
              Fork Cached Question
            </Button>
            <Button type="button" variant="outline" size="sm" onClick={handleNewDraft} className="gap-1.5">
              <Plus className="w-4 h-4" />
              New Draft
            </Button>
            <Button type="button" size="sm" onClick={handleExportPrJson} className="gap-1.5">
              <GitPullRequest className="w-4 h-4" />
              Export PR-Ready JSON
              {selectedIds.size > 0 && ` (${selectedIds.size})`}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* ── Left Column: Local Drafts List ── */}
          <aside className="lg:col-span-3 rounded-xl border border-border bg-card p-4 shadow-sm space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-foreground">
                Local Drafts ({drafts.length})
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
                No saved drafts yet. Fill the editor and click &ldquo;Save Draft&rdquo;.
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
                <label className="block text-xs font-medium text-muted-foreground mb-1">Pool</label>
                <select
                  value={activeDraft.pool}
                  onChange={(e) => updateField('pool', e.target.value as QuestionPool)}
                  className="w-full px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                >
                  <option value="pyq">PYQ (Previous Year)</option>
                  <option value="mock">Mock Test</option>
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
                Passage / Direction (Optional, supports $LaTeX$)
              </label>
              <textarea
                rows={2}
                value={activeDraft.passage}
                onChange={(e) => updateField('passage', e.target.value)}
                placeholder="Shared comprehension passage or direction..."
                className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
              />
            </div>

            {/* Question Stem */}
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Question Stem * (supports inline $x^2 + y^2 = r^2$ LaTeX)
              </label>
              <textarea
                rows={3}
                value={activeDraft.question}
                onChange={(e) => updateField('question', e.target.value)}
                placeholder="Write the full question stem here..."
                className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
              />
            </div>

            {/* Options */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-muted-foreground">
                Options * (select the correct answer radio)
              </label>
              {activeDraft.options.map((opt, idx) => (
                <div key={idx} className="flex items-center gap-2">
                  <input
                    type="radio"
                    name="correctAnswer"
                    checked={activeDraft.correctAnswer === idx}
                    onChange={() => updateField('correctAnswer', idx)}
                    className="accent-primary w-4 h-4 shrink-0"
                    aria-label={`Mark option ${String.fromCharCode(65 + idx)} as correct`}
                  />
                  <span className="text-xs font-semibold text-muted-foreground w-5">
                    {String.fromCharCode(65 + idx)}.
                  </span>
                  <input
                    type="text"
                    value={opt}
                    onChange={(e) => updateOption(idx, e.target.value)}
                    placeholder={`Option ${String.fromCharCode(65 + idx)}`}
                    className="flex-1 px-2.5 py-1.5 text-sm border border-border rounded-md bg-background"
                  />
                </div>
              ))}
            </div>

            {/* Explanation */}
            <div>
              <label className="block text-xs font-medium text-muted-foreground mb-1">
                Explanation (supports $LaTeX$)
              </label>
              <textarea
                rows={3}
                value={activeDraft.explanation}
                onChange={(e) => updateField('explanation', e.target.value)}
                placeholder="Step-by-step reasoning and answer justification..."
                className="w-full px-3 py-2 text-sm border border-border rounded-md bg-background resize-y"
              />
            </div>
          </section>

          {/* ── Right Column: Live KaTeX Preview & Schema Validator ── */}
          <aside className="lg:col-span-4 space-y-4">
            {/* Schema Validation Status */}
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
                  {validation.valid ? 'PR Schema Check Passed' : 'Schema Validation Checklist'}
                </h3>
              </div>
              {validation.valid ? (
                <p className="text-xs text-muted-foreground">
                  Matches <span className="font-mono">squadprep-pack.schema.json</span>. Ready to export for GitHub Actions CI validation.
                </p>
              ) : (
                <ul className="space-y-1 text-xs text-amber-800 dark:text-amber-300 list-disc pl-4">
                  {validation.issues.map((issue, idx) => (
                    <li key={idx}>
                      <span className="font-mono font-semibold">{issue.path}</span>: {issue.message}
                    </li>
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
                ) : (
                  <span className="text-muted-foreground italic">
                    Type a question stem to preview KaTeX math and layout...
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                {activeDraft.options.map((opt, idx) => {
                  const isAns = idx === activeDraft.correctAnswer;
                  return (
                    <div
                      key={idx}
                      className={`exam-text px-3 py-2 rounded-md border text-xs flex items-start gap-2 ${
                        isAns
                          ? 'border-success bg-success/10 text-foreground font-medium'
                          : 'border-border bg-background text-muted-foreground'
                      }`}
                    >
                      <span className="font-semibold shrink-0">{String.fromCharCode(65 + idx)}.</span>
                      <span className="flex-1">
                        {opt.trim() ? <LatexRenderer content={opt} as="span" /> : <span className="italic opacity-60">Empty option</span>}
                      </span>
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
      </div>

      {/* ── Fork Existing Cached Question Modal ── */}
      <Dialog open={forkOpen} onOpenChange={setForkOpen}>
        <DialogContent className="max-w-2xl max-h-[80vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Fork Cached Question</DialogTitle>
            <DialogDescription>
              Search questions cached in your local IndexedDB to clone into a draft and fix typos, options, or explanations.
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
                No cached questions found. Sync a pack in Offline Library first.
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

      {/* ── PR Export Result Modal ── */}
      <Dialog open={Boolean(prExportModal)} onOpenChange={(o) => !o && setPrExportModal(null)}>
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Download className="w-5 h-5 text-success" />
              PR-Ready JSON Exported
            </DialogTitle>
            <DialogDescription>
              Downloaded <span className="font-mono text-foreground">{prExportModal?.filename}</span> ({prExportModal?.count} validated question{prExportModal?.count === 1 ? '' : 's'}).
            </DialogDescription>
          </DialogHeader>

          {prExportModal && (
            <div className="space-y-4 text-xs">
              <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                <p className="font-semibold text-foreground">SHA-256 Digest</p>
                <p className="font-mono text-muted-foreground break-all">{prExportModal.sha256}</p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <p className="font-semibold text-foreground">Manifest Entry Snippet (manifest.json)</p>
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
                    {copiedSnippet ? 'Copied' : 'Copy JSON'}
                  </Button>
                </div>
                <pre className="p-3 rounded-lg bg-muted border border-border overflow-x-auto font-mono text-[11px] leading-relaxed">
                  {prExportModal.manifestSnippet}
                </pre>
              </div>

              <ol className="list-decimal pl-5 space-y-1 text-muted-foreground">
                <li>Place <span className="font-mono text-foreground">{prExportModal.filename}</span> under <span className="font-mono">public/pyq-static/2026-08-17/papers/</span> in your fork.</li>
                <li>Add the snippet above to <span className="font-mono">manifest.json</span> and run <span className="font-mono">npm run validate:packs</span> locally.</li>
                <li>Open a Pull Request on GitHub — the automated JSON Schema action will verify it automatically.</li>
              </ol>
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
