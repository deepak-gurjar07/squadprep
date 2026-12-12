import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  Brain,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Download,
  Edit3,
  ExternalLink,
  Loader2,
  Settings2,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { Question, QuizResult } from '@/types/exam';
import {
  buildCombinedRecallPrompt,
  buildRecallExport,
  buildRecallItemsFromQuestions,
  parseRecallCardsJson,
  type DraftRecallCard,
} from '@/lib/recall-export';
import {
  createDeck,
  deckName,
  loadRecallState,
  mergeCards,
  persistRecallState,
} from '@/lib/recall/store';
import { parseAnswerSections, parseQuestionParts, rich } from '@/lib/recall/richtext';
import {
  BYOK_CONFIG_EVENT,
  BYOK_PROVIDERS,
  convertMistakesWithByok,
  getByokConfig,
  isByokConfigured,
  type BatchConvertProgress,
} from '@/lib/ai/byokClient';
import ByokSettingsCard from '@/components/ai/ByokSettingsCard';

interface MistakesToRecallDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Pass either a completed QuizResult OR an arbitrary list of questions (e.g. from Mistake Vault). */
  result?: QuizResult;
  questions?: Question[];
  /** Suggested name when creating a new deck (e.g. "CDS · English"). */
  defaultDeckName?: string;
}

type ModeTab = 'external' | 'byok';
type Stage = 'convert' | 'review' | 'done';

export default function MistakesToRecallDialog({
  open,
  onOpenChange,
  result,
  questions,
  defaultDeckName,
}: MistakesToRecallDialogProps) {
  const [includeScope, setIncludeScope] = useState<'wrong' | 'wrong+skipped'>('wrong+skipped');
  const [byokConfig, setByokConfig] = useState(() => getByokConfig());
  const byokReady = isByokConfigured(byokConfig);

  const [mode, setMode] = useState<ModeTab>(() => (isByokConfigured() ? 'byok' : 'external'));
  const [stage, setStage] = useState<Stage>('convert');
  const [showKeySettings, setShowKeySettings] = useState(false);

  // Recall deck target state
  const [decks, setDecks] = useState(() => loadRecallState().decks);
  const [targetDeckId, setTargetDeckId] = useState<string>('__new__');
  const [newDeckName, setNewDeckName] = useState('');

  // External AI path state
  const [copiedCombined, setCopiedCombined] = useState(false);
  const [copiedJsonOnly, setCopiedJsonOnly] = useState(false);
  const [pastedResponse, setPastedResponse] = useState('');
  const [parseError, setParseError] = useState('');

  // BYOK generation state
  const [generating, setGenerating] = useState(false);
  const [progress, setProgress] = useState<BatchConvertProgress | null>(null);
  const [genError, setGenError] = useState('');
  const [genWarnings, setGenWarnings] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);

  // Review & edit state
  const [draftCards, setDraftCards] = useState<DraftRecallCard[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [importSummary, setImportSummary] = useState<{ added: number; dup: number; deck: string } | null>(null);

  // Derive suggested deck name from result or props
  const suggestedDeckName = useMemo(() => {
    if (defaultDeckName) return defaultDeckName;
    if (result) {
      const exam = result.config?.exam || 'SquadPrep';
      const subj = result.config?.subject || result.questions?.[0]?.subject || 'Mistakes';
      return `${exam} · ${subj}`;
    }
    return 'Mistake Revision';
  }, [defaultDeckName, result]);

  // Compute export payload from either result or questions array
  const exportData = useMemo(() => {
    if (result) {
      return buildRecallExport(result, { include: includeScope });
    }
    const base = buildRecallItemsFromQuestions(questions || []);
    return { ...base, wrongCount: base.count, skippedCount: 0 };
  }, [result, questions, includeScope]);

  // Refresh decks & BYOK config whenever dialog opens
  useEffect(() => {
    if (!open) return;
    const state = loadRecallState();
    setDecks(state.decks);
    const matchingDeck = state.decks.find(
      (d) => d.name.trim().toLowerCase() === suggestedDeckName.trim().toLowerCase(),
    );
    if (matchingDeck) {
      setTargetDeckId(matchingDeck.id);
    } else if (state.decks.length > 0 && state.settings.currentDeck !== 'all') {
      const valid = state.decks.some((d) => d.id === state.settings.currentDeck);
      setTargetDeckId(valid ? state.settings.currentDeck : '__new__');
    } else {
      setTargetDeckId('__new__');
    }
    setNewDeckName(suggestedDeckName);

    const freshCfg = getByokConfig();
    setByokConfig(freshCfg);
    setMode(isByokConfigured(freshCfg) ? 'byok' : 'external');
    setShowKeySettings(false);
    setStage('convert');
    setPastedResponse('');
    setParseError('');
    setGenError('');
    setGenWarnings([]);
    setDraftCards([]);
    setSelectedIds(new Set());
    setEditingId(null);
    setImportSummary(null);
  }, [open, suggestedDeckName]);

  useEffect(() => {
    const sync = () => setByokConfig(getByokConfig());
    window.addEventListener(BYOK_CONFIG_EVENT, sync);
    return () => window.removeEventListener(BYOK_CONFIG_EVENT, sync);
  }, []);

  // Abort any in-flight AI request if closed
  useEffect(() => {
    if (!open && abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
      setGenerating(false);
    }
  }, [open]);

  const enterReviewStage = (cards: DraftRecallCard[], warnings: string[] = []) => {
    setDraftCards(cards);
    setSelectedIds(new Set(cards.map((c) => c.id)));
    setGenWarnings(warnings);
    setEditingId(null);
    setStage('review');
  };

  const handleCopyCombined = async () => {
    if (!exportData.count) {
      toast.info('No questions selected to copy.');
      return;
    }
    const combined = buildCombinedRecallPrompt(exportData.items);
    try {
      await navigator.clipboard.writeText(combined);
      setCopiedCombined(true);
      toast.success(`Prompt + ${exportData.count} question${exportData.count === 1 ? '' : 's'} copied! Paste into ChatGPT, Gemini, or Claude.`);
      setTimeout(() => setCopiedCombined(false), 2500);
    } catch {
      toast.error('Clipboard blocked by browser. Use Download .json instead.');
    }
  };

  const handleCopyJsonOnly = async () => {
    if (!exportData.count) return;
    try {
      await navigator.clipboard.writeText(exportData.json);
      setCopiedJsonOnly(true);
      toast.success(`${exportData.count} question${exportData.count === 1 ? '' : 's'} copied as JSON.`);
      setTimeout(() => setCopiedJsonOnly(false), 2000);
    } catch {
      toast.error('Could not access clipboard.');
    }
  };

  const handleDownloadJson = () => {
    if (!exportData.count) return;
    const blob = new Blob([exportData.json], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'squadprep-mistakes.json';
    a.click();
    URL.revokeObjectURL(a.href);
    toast.success(`Downloaded ${exportData.count} mistakes as JSON.`);
  };

  const handleParsePasted = () => {
    setParseError('');
    const parsed = parseRecallCardsJson(pastedResponse);
    if (parsed.error || parsed.cards.length === 0) {
      setParseError(parsed.error || 'No valid flashcards found.');
      return;
    }
    enterReviewStage(parsed.cards);
  };

  const handleGenerateWithByok = async () => {
    if (!exportData.count) {
      toast.info('No mistakes to convert.');
      return;
    }
    const cfg = getByokConfig();
    if (!isByokConfigured(cfg)) {
      setShowKeySettings(true);
      toast.error('Configure your AI key first.');
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setGenerating(true);
    setGenError('');
    setGenWarnings([]);
    setProgress({
      currentBatch: 1,
      totalBatches: Math.max(1, Math.ceil(exportData.count / 15)),
      processedQuestions: 0,
      totalQuestions: exportData.count,
      cardsSoFar: 0,
    });

    try {
      const res = await convertMistakesWithByok(exportData.items, {
        batchSize: 15,
        config: cfg,
        onProgress: (p) => setProgress(p),
        signal: controller.signal,
      });
      enterReviewStage(res.cards, res.warnings);
    } catch (err) {
      setGenError(err instanceof Error ? err.message : 'Failed to convert mistakes.');
    } finally {
      setGenerating(false);
      abortRef.current = null;
    }
  };

  const handleToggleCard = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleUpdateDraft = (id: string, patch: Partial<DraftRecallCard>) => {
    setDraftCards((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const handleRemoveDraft = (id: string) => {
    setDraftCards((prev) => prev.filter((c) => c.id !== id));
    setSelectedIds((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    if (editingId === id) setEditingId(null);
  };

  const handleImportToRecall = () => {
    const chosen = draftCards.filter((c) => selectedIds.has(c.id));
    if (chosen.length === 0) {
      toast.error('Select at least one card to import.');
      return;
    }

    const current = loadRecallState();
    let nextDecks = [...current.decks];
    let finalDeckId = targetDeckId;

    if (finalDeckId === '__new__' || !nextDecks.some((d) => d.id === finalDeckId)) {
      const created = createDeck(nextDecks, newDeckName.trim() || suggestedDeckName);
      nextDecks = [...nextDecks, created];
      finalDeckId = created.id;
    }

    const merged = mergeCards(current.cards, chosen, finalDeckId);
    if (!merged) {
      toast.error('No valid cards to import.');
      return;
    }

    persistRecallState({
      ...current,
      cards: merged.cards,
      decks: nextDecks,
      settings: {
        ...current.settings,
        currentDeck: finalDeckId,
      },
    });

    const targetName = deckName(nextDecks, finalDeckId);
    setDecks(nextDecks);
    setImportSummary({ added: merged.added, dup: merged.dup, deck: targetName });
    setStage('done');
    toast.success(
      `Imported ${merged.added} card${merged.added === 1 ? '' : 's'} into "${targetName}"${
        merged.dup ? ` (${merged.dup} duplicate skipped)` : ''
      }.`,
    );
  };

  const selectedCount = draftCards.filter((c) => selectedIds.has(c.id)).length;
  const totalBatches = Math.max(1, Math.ceil(exportData.count / 15));
  const activeProviderMeta = BYOK_PROVIDERS[byokConfig.provider];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-lg">
            <Brain className="w-5 h-5 text-primary" />
            Turn Mistakes into Recall Cards
          </DialogTitle>
          <DialogDescription>
            Recall builds context-anchored flashcards (context cue + bold answer + Memory hook + personalized Trap) using the exact options you missed.
          </DialogDescription>
        </DialogHeader>

        {/* ─── STAGE 1: CONVERT ────────────────────────────────────────────── */}
        {stage === 'convert' && (
          <div className="space-y-4 pt-1">
            {/* Scope + Target Deck Controls */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-border bg-muted/20 p-3.5">
              {result ? (
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1.5">
                    Questions to convert
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIncludeScope('wrong')}
                      className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        includeScope === 'wrong'
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background text-foreground hover:bg-muted/60'
                      }`}
                    >
                      Wrong only ({exportData.wrongCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncludeScope('wrong+skipped')}
                      className={`rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                        includeScope === 'wrong+skipped'
                          ? 'border-primary bg-primary/10 text-primary'
                          : 'border-border bg-background text-foreground hover:bg-muted/60'
                      }`}
                    >
                      Wrong + Skipped ({exportData.wrongCount + exportData.skippedCount})
                    </button>
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">
                    Selected Questions
                  </label>
                  <p className="text-sm font-semibold text-foreground pt-1">
                    {exportData.count} question{exportData.count === 1 ? '' : 's'} ready
                  </p>
                </div>
              )}

              <div>
                <label htmlFor="recall-target-deck" className="block text-xs font-medium text-muted-foreground mb-1.5">
                  Save into Recall Deck
                </label>
                <select
                  id="recall-target-deck"
                  value={targetDeckId}
                  onChange={(e) => setTargetDeckId(e.target.value)}
                  className="w-full h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground outline-none focus:ring-2 focus:ring-primary/20"
                >
                  {decks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                  <option value="__new__">+ Create new deck</option>
                </select>
                {targetDeckId === '__new__' && (
                  <Input
                    value={newDeckName}
                    onChange={(e) => setNewDeckName(e.target.value)}
                    placeholder="New deck name (e.g. CDS · Polity)"
                    className="mt-1.5 h-8 text-xs"
                  />
                )}
              </div>
            </div>

            {exportData.count === 0 ? (
              <div className="rounded-lg border border-border bg-muted/20 p-6 text-center space-y-2">
                <CheckCircle2 className="w-8 h-8 text-success mx-auto" />
                <p className="text-sm font-medium text-foreground">No mistakes in this selection!</p>
                <p className="text-xs text-muted-foreground">
                  {includeScope === 'wrong' && exportData.skippedCount > 0
                    ? `You have ${exportData.skippedCount} skipped question${exportData.skippedCount === 1 ? '' : 's'} — switch to "Wrong + Skipped" above if you want cards for those.`
                    : 'Clean attempt — nothing needs flashcard conversion.'}
                </p>
              </div>
            ) : (
              <Tabs value={mode} onValueChange={(v) => setMode(v as ModeTab)}>
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="external" className="gap-1.5 text-xs sm:text-sm">
                    <ClipboardCopy className="w-3.5 h-3.5" />
                    External AI (Free, No Key)
                  </TabsTrigger>
                  <TabsTrigger value="byok" className="gap-1.5 text-xs sm:text-sm">
                    <Sparkles className="w-3.5 h-3.5" />
                    Your AI Key (1-Click)
                  </TabsTrigger>
                </TabsList>

                {/* ─── PATH A: EXTERNAL AI (ZERO KEY) ──────────────────────── */}
                <TabsContent value="external" className="space-y-4 pt-2">
                  <div className="rounded-lg border border-border bg-card p-4 space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-sm font-semibold text-foreground">
                          Step 1: Copy prompt + {exportData.count} mistake{exportData.count === 1 ? '' : 's'}
                        </p>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Paste once into ChatGPT, Gemini, or Claude—Recall&apos;s exact card rules are already bundled inside.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        onClick={handleCopyCombined}
                        className="bg-cta text-cta-foreground hover:bg-cta/90 gap-1.5"
                      >
                        {copiedCombined ? <Check className="w-4 h-4" /> : <ClipboardCopy className="w-4 h-4" />}
                        {copiedCombined ? 'Copied Prompt + Mistakes!' : 'Copy Prompt + Mistakes'}
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={handleCopyJsonOnly} className="gap-1.5">
                        {copiedJsonOnly ? <Check className="w-3.5 h-3.5" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                        JSON only
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={handleDownloadJson} className="gap-1.5">
                        <Download className="w-3.5 h-3.5" />
                        Download .json
                      </Button>
                    </div>
                    {exportData.count > 25 && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Tip: You have {exportData.count} mistakes—some free chats shorten very long replies. If the JSON looks cut off, switch to &ldquo;Wrong only&rdquo; or use Your AI Key for automatic batching.
                      </p>
                    )}
                  </div>

                  <div className="rounded-lg border border-border bg-card p-4 space-y-2.5">
                    <label htmlFor="external-ai-paste" className="block text-sm font-semibold text-foreground">
                      Step 2: Paste the AI&apos;s JSON reply here
                    </label>
                    <p className="text-xs text-muted-foreground">
                      Code fences (```json) are cleaned up automatically. You&apos;ll preview and approve every card before it enters Recall.
                    </p>
                    <Textarea
                      id="external-ai-paste"
                      value={pastedResponse}
                      onChange={(e) => {
                        setPastedResponse(e.target.value);
                        setParseError('');
                      }}
                      placeholder='Paste the JSON array [ { "question": "...", "answer": "..." } ] from your AI chat...'
                      className="min-h-[120px] font-mono text-xs"
                    />
                    {parseError && <p className="text-xs text-destructive">{parseError}</p>}
                    <div className="flex justify-end">
                      <Button type="button" onClick={handleParsePasted} disabled={!pastedResponse.trim()} className="gap-1.5">
                        <Wand2 className="w-4 h-4" />
                        Preview &amp; Import Cards
                      </Button>
                    </div>
                  </div>
                </TabsContent>

                {/* ─── PATH B: BRING YOUR OWN KEY (1-CLICK) ────────────────── */}
                <TabsContent value="byok" className="space-y-4 pt-2">
                  {!byokReady || showKeySettings ? (
                    <div className="space-y-3">
                      <ByokSettingsCard
                        compact
                        onSaved={(cfg) => {
                          setByokConfig(cfg);
                          if (isByokConfigured(cfg)) {
                            setShowKeySettings(false);
                          }
                        }}
                      />
                      {byokReady && (
                        <div className="flex justify-end">
                          <Button type="button" size="sm" variant="ghost" onClick={() => setShowKeySettings(false)}>
                            Back to converter
                          </Button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-lg border border-border bg-card p-4 space-y-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/60">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 px-2 py-1 font-medium text-primary">
                            <Sparkles className="w-3.5 h-3.5" />
                            {activeProviderMeta.shortLabel}
                          </span>
                          <span className="font-mono text-muted-foreground">{byokConfig.model}</span>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setShowKeySettings(true)}
                          className="h-7 px-2 text-xs gap-1 text-muted-foreground"
                        >
                          <Settings2 className="w-3.5 h-3.5" />
                          Change key
                        </Button>
                      </div>

                      <div className="space-y-1.5">
                        <p className="text-sm font-semibold text-foreground">
                          Ready to convert {exportData.count} mistake{exportData.count === 1 ? '' : 's'}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {totalBatches === 1
                            ? 'Sent directly from your browser to your AI provider in 1 batch. You can review and edit every card before saving.'
                            : `Automatically split into ${totalBatches} safe batches (15 questions each) so no mistakes get skipped. You can review and edit every card before saving.`}
                        </p>
                      </div>

                      {generating && progress && (
                        <div className="rounded-lg border border-primary/20 bg-primary/5 p-3.5 space-y-2">
                          <div className="flex items-center justify-between text-xs font-medium text-foreground">
                            <span className="inline-flex items-center gap-2">
                              <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                              Converting batch {progress.currentBatch} of {progress.totalBatches}…
                            </span>
                            <span className="text-muted-foreground">{progress.cardsSoFar} cards so far</span>
                          </div>
                          <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                            <div
                              className="h-full bg-primary transition-all duration-300"
                              style={{
                                width: `${Math.max(
                                  12,
                                  Math.round(((progress.currentBatch - 0.3) / progress.totalBatches) * 100),
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      )}

                      {genError && (
                        <div className="rounded-lg border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive space-y-1.5">
                          <p className="font-medium">{genError}</p>
                          <p className="text-muted-foreground">
                            You can also switch to the <strong>External AI (Free, No Key)</strong> tab above anytime.
                          </p>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {generating ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => abortRef.current?.abort()}
                          >
                            Cancel
                          </Button>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            Uses your personal key directly from this browser.
                          </span>
                        )}
                        <Button
                          type="button"
                          onClick={handleGenerateWithByok}
                          disabled={generating}
                          className="bg-cta text-cta-foreground hover:bg-cta/90 gap-1.5"
                        >
                          {generating ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Wand2 className="w-4 h-4" />
                          )}
                          {generating ? 'Generating…' : 'Generate Recall Cards'}
                        </Button>
                      </div>
                    </div>
                  )}
                </TabsContent>
              </Tabs>
            )}
          </div>
        )}

        {/* ─── STAGE 2: REVIEW & EDIT GENERATED CARDS ─────────────────────── */}
        {stage === 'review' && (
          <div className="space-y-4 pt-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setStage('convert')}
                className="gap-1.5 -ml-2 text-muted-foreground"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </Button>
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <span>
                  <strong className="text-foreground">{selectedCount}</strong> of {draftCards.length} cards selected
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedIds(
                      selectedCount === draftCards.length
                        ? new Set()
                        : new Set(draftCards.map((c) => c.id)),
                    )
                  }
                  className="text-primary hover:underline font-medium"
                >
                  {selectedCount === draftCards.length ? 'Deselect all' : 'Select all'}
                </button>
              </div>
            </div>

            {genWarnings.length > 0 && (
              <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                <p className="font-semibold">Some batches had partial issues:</p>
                {genWarnings.map((w, i) => (
                  <p key={i}>• {w}</p>
                ))}
              </div>
            )}

            <div className="space-y-2.5 max-h-[45vh] overflow-y-auto pr-1">
              {draftCards.map((card, idx) => {
                const checked = selectedIds.has(card.id);
                const isEditing = editingId === card.id;
                return (
                  <div
                    key={card.id}
                    className={`rounded-lg border p-3.5 transition-colors ${
                      checked ? 'border-border bg-card' : 'border-border/50 bg-muted/20 opacity-65'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-2.5">
                        <div>
                          <label className="block text-[11px] font-medium text-muted-foreground mb-1">Question</label>
                          <Textarea
                            value={card.question}
                            onChange={(e) => handleUpdateDraft(card.id, { question: e.target.value })}
                            className="min-h-[60px] text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-muted-foreground mb-1">
                            Answer (supports **bold**, Memory:, and Trap:)
                          </label>
                          <Textarea
                            value={card.answer}
                            onChange={(e) => handleUpdateDraft(card.id, { answer: e.target.value })}
                            className="min-h-[60px] text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-medium text-muted-foreground mb-1">Explanation</label>
                          <Textarea
                            value={card.explanation}
                            onChange={(e) => handleUpdateDraft(card.id, { explanation: e.target.value })}
                            className="min-h-[54px] text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-[11px] font-medium text-muted-foreground mb-1">Category</label>
                            <Input
                              value={card.category}
                              onChange={(e) => handleUpdateDraft(card.id, { category: e.target.value })}
                              className="h-8 text-xs"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-medium text-muted-foreground mb-1">Difficulty (1–5)</label>
                            <Input
                              type="number"
                              min={1}
                              max={5}
                              value={card.difficulty}
                              onChange={(e) =>
                                handleUpdateDraft(card.id, {
                                  difficulty: Math.min(5, Math.max(1, Number(e.target.value) || 3)),
                                })
                              }
                              className="h-8 text-xs"
                            />
                          </div>
                        </div>
                        <div className="flex justify-end">
                          <Button type="button" size="sm" onClick={() => setEditingId(null)}>
                            Done editing
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-start gap-3">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => handleToggleCard(card.id)}
                          aria-label={`Select card ${idx + 1}`}
                          className="mt-1 h-4 w-4 accent-primary shrink-0 cursor-pointer"
                        />
                        <div className="flex-1 min-w-0 space-y-1.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-muted-foreground truncate">
                              {card.category} · Diff {card.difficulty}/5
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                onClick={() => setEditingId(card.id)}
                                className="p-1 text-muted-foreground hover:text-foreground rounded"
                                aria-label="Edit card"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveDraft(card.id)}
                                className="p-1 text-muted-foreground hover:text-destructive rounded"
                                aria-label="Remove card"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                          {(() => {
                            const qParts = parseQuestionParts(card.question);
                            const aParts = parseAnswerSections(card.answer);
                            return (
                              <>
                                {qParts.context && (
                                  <span className="inline-block text-[10.5px] font-bold uppercase tracking-wider text-secondary dark:text-[hsl(70_40%_52%)]">
                                    {qParts.context}
                                  </span>
                                )}
                                <p className="text-sm font-medium text-foreground leading-snug">{qParts.body}</p>
                                <div
                                  className="text-xs text-primary/90 bg-primary/5 border border-primary/15 rounded px-2.5 py-1.5 leading-relaxed"
                                  dangerouslySetInnerHTML={{ __html: rich(aParts.core) }}
                                />
                                {aParts.memory && (
                                  <div className="text-xs bg-secondary/10 border border-secondary/25 rounded px-2.5 py-1.5 leading-relaxed text-foreground">
                                    <span className="font-bold uppercase text-[10px] tracking-wider text-secondary dark:text-[hsl(70_40%_52%)] mr-1.5">
                                      Memory
                                    </span>
                                    <span dangerouslySetInnerHTML={{ __html: rich(aParts.memory) }} />
                                  </div>
                                )}
                                {aParts.trap && (
                                  <div className="text-xs bg-warning/10 border border-warning/30 rounded px-2.5 py-1.5 leading-relaxed text-foreground">
                                    <span className="font-bold uppercase text-[10px] tracking-wider text-warning mr-1.5">
                                      Trap
                                    </span>
                                    <span dangerouslySetInnerHTML={{ __html: rich(aParts.trap) }} />
                                  </div>
                                )}
                              </>
                            );
                          })()}
                          {card.explanation && (
                            <p className="text-xs text-muted-foreground leading-relaxed">{card.explanation}</p>
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
              <div className="text-xs text-muted-foreground">
                Target deck:{' '}
                <strong className="text-foreground">
                  {targetDeckId === '__new__'
                    ? newDeckName.trim() || suggestedDeckName
                    : deckName(decks, targetDeckId)}
                </strong>
              </div>
              <Button
                type="button"
                disabled={selectedCount === 0}
                onClick={handleImportToRecall}
                className="bg-cta text-cta-foreground hover:bg-cta/90 gap-1.5"
              >
                <Check className="w-4 h-4" />
                Import {selectedCount} Card{selectedCount === 1 ? '' : 's'} to Recall
              </Button>
            </div>
          </div>
        )}

        {/* ─── STAGE 3: DONE ──────────────────────────────────────────────── */}
        {stage === 'done' && importSummary && (
          <div className="py-6 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-success/15 text-success flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-foreground">
                Added {importSummary.added} card{importSummary.added === 1 ? '' : 's'} to {importSummary.deck}
              </h3>
              <p className="text-xs text-muted-foreground">
                {importSummary.dup > 0
                  ? `${importSummary.dup} duplicate card${importSummary.dup === 1 ? '' : 's'} already in that deck were skipped.`
                  : 'Your new flashcards are scheduled and ready to review in Recall.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <Button asChild className="bg-cta text-cta-foreground hover:bg-cta/90 gap-1.5" onClick={() => onOpenChange(false)}>
                <Link to="/recall">
                  <Brain className="w-4 h-4" />
                  Study Now in Recall
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </Button>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Stay Here
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
