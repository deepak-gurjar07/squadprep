import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  CornerDownRight,
  Filter,
  Languages,
  Layers,
  Lightbulb,
  Loader2,
  Search,
  Send,
  Settings2,
  Sparkles,
  Square,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import AiErrorBanner from '@/components/ai/AiErrorBanner';
import AiMessageContent from '@/components/ai/AiMessageContent';
import {
  BYOK_CONFIG_EVENT,
  BYOK_PROVIDERS,
  callByokChat,
  getByokConfig,
  getByokErrorDetails,
  isByokConfigured,
  type ByokChatMessage,
  type ByokErrorDetails,
} from '@/lib/ai/byokClient';
import {
  ASK_AI_LANGUAGES,
  ASK_AI_LANG_EVENT,
  appendTurnLanguageHint,
  getAskAiLanguage,
  getLanguageMeta,
  saveAskAiLanguage,
  type AskAiLanguageId,
} from '@/lib/ai/chatLanguage';
import { loadQuestionChat, saveQuestionChat } from '@/lib/ai/chatStorage';
import {
  buildFocusOptions,
  buildVaultCoachPayload,
  buildVaultFollowUpPrompts,
  buildVaultQuickPrompts,
  resolveInitialFocus,
  type VaultCoachFocus,
} from '@/lib/ai/vaultCoachContext';
import {
  formatDurationShort,
  isQuestionHydrated,
  type MistakeCategory,
  type VaultItem,
} from '@/lib/mistakes/mistakeVault';
import type { ExamType } from '@/types/exam';

export interface VaultAiCoachPanelProps {
  /** All items in the current exam + category + threshold + hideFixed slice (prior to subject/topic filter). */
  allCategoryItems: VaultItem[];
  examFilter: 'ALL' | ExamType;
  category: MistakeCategory;
  timeThresholdSec: number;
  hideFixed: boolean;
  initialSubjectFilter: string;
  initialTopicFilter: string;
  onClose: () => void;
  onMissingKey?: () => void;
  /** Optional callback to sync the main Vault page filters with the chosen focus. */
  onApplyFocusToVault?: (focus: VaultCoachFocus) => void;
}

function categoryBadgeLabel(category: MistakeCategory, timeThresholdSec: number): string {
  if (category === 'wrong') return 'Wrong';
  if (category === 'skipped') return 'Skipped';
  if (category === 'slow') return `Slow >${timeThresholdSec}s`;
  return 'All Flagged';
}

export default function VaultAiCoachPanel({
  allCategoryItems,
  examFilter,
  category,
  timeThresholdSec,
  hideFixed,
  initialSubjectFilter,
  initialTopicFilter,
  onClose,
  onMissingKey,
  onApplyFocusToVault,
}: VaultAiCoachPanelProps) {
  const [byokConfig, setByokConfig] = useState(() => getByokConfig());
  const [language, setLanguage] = useState<AskAiLanguageId>(() => getAskAiLanguage());

  const [focus, setFocus] = useState<VaultCoachFocus | null>(() =>
    resolveInitialFocus(allCategoryItems, initialSubjectFilter, initialTopicFilter),
  );
  const [pickingFocus, setPickingFocus] = useState<boolean>(
    () =>
      resolveInitialFocus(allCategoryItems, initialSubjectFilter, initialTopicFilter) === null,
  );
  const [pickerTab, setPickerTab] = useState<'topic' | 'subject'>('topic');
  const [pickerSearch, setPickerSearch] = useState('');
  const [batchIndex, setBatchIndex] = useState(0);

  const [showContext, setShowContext] = useState(false);
  const [messages, setMessages] = useState<ByokChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorDetails, setErrorDetails] = useState<ByokErrorDetails | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [langSwitchedAfterReply, setLangSwitchedAfterReply] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const providerMeta = BYOK_PROVIDERS[byokConfig.provider] ?? BYOK_PROVIDERS.gemini;
  const languageMeta = getLanguageMeta(language);

  const { topics: focusTopics, subjects: focusSubjects } = useMemo(
    () => buildFocusOptions(allCategoryItems, timeThresholdSec),
    [allCategoryItems, timeThresholdSec],
  );

  // If the current focus no longer has items (e.g. filters changed underneath), fall back cleanly
  useEffect(() => {
    if (!focus) return;
    const stillValid = allCategoryItems.some((item) => {
      const subj = (item.question.subject || 'General').trim() || 'General';
      if (subj !== focus.subject) return false;
      if ((focus.mode === 'topic' || focus.mode === 'subtopic') && focus.topic) {
        if ((item.question.topic || '').trim() !== focus.topic) return false;
      }
      if (focus.mode === 'subtopic' && focus.subtopic) {
        if ((item.question.subtopic || '').trim() !== focus.subtopic) return false;
      }
      return true;
    });
    if (!stillValid) {
      const next = resolveInitialFocus(
        allCategoryItems,
        initialSubjectFilter,
        initialTopicFilter,
      );
      setFocus(next);
      setBatchIndex(0);
      setPickingFocus(next === null);
    }
  }, [allCategoryItems, focus, initialSubjectFilter, initialTopicFilter]);

  // Reset to Batch 1 whenever active focus or Vault slice filters change
  useEffect(() => {
    setBatchIndex(0);
  }, [
    focus?.mode,
    focus?.subject,
    focus?.topic,
    focus?.subtopic,
    examFilter,
    category,
    timeThresholdSec,
    hideFixed,
  ]);

  // Default to subject tab in picker if no topic metadata exists
  useEffect(() => {
    if (focusTopics.length === 0 && focusSubjects.length > 0) {
      setPickerTab('subject');
    }
  }, [focusTopics.length, focusSubjects.length]);

  const payload = useMemo(() => {
    if (!focus) return null;
    return buildVaultCoachPayload({
      allCategoryItems,
      focus,
      examFilter,
      category,
      timeThresholdSec,
      hideFixed,
      language,
      batchIndex,
    });
  }, [
    allCategoryItems,
    focus,
    examFilter,
    category,
    timeThresholdSec,
    hideFixed,
    language,
    batchIndex,
  ]);

  const activeThreadKey = payload?.threadKey ?? '';

  // Sync live with BYOK key and language updates
  useEffect(() => {
    const sync = () => {
      const latest = getByokConfig();
      setByokConfig(latest);
      if (!isByokConfigured(latest)) {
        onClose();
        onMissingKey?.();
      }
    };
    const syncLang = () => setLanguage(getAskAiLanguage());
    window.addEventListener(BYOK_CONFIG_EVENT, sync);
    window.addEventListener(ASK_AI_LANG_EVENT, syncLang);
    return () => {
      window.removeEventListener(BYOK_CONFIG_EVENT, sync);
      window.removeEventListener(ASK_AI_LANG_EVENT, syncLang);
    };
  }, [onClose, onMissingKey]);

  // Load saved thread whenever focus scope changes
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setErrorDetails(null);
    setDraft('');
    setShowContext(false);
    setLangSwitchedAfterReply(false);
    if (activeThreadKey) {
      setMessages(loadQuestionChat(activeThreadKey));
    } else {
      setMessages([]);
    }
  }, [activeThreadKey]);

  // Auto-resize composer textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [draft]);

  // Auto-scroll to latest message
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending, errorDetails]);

  // Abort in-flight requests on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleSelectFocus = (next: VaultCoachFocus) => {
    setFocus(next);
    setBatchIndex(0);
    setPickingFocus(false);
    setPickerSearch('');
  };

  const handleLanguageChange = (nextLang: AskAiLanguageId) => {
    if (nextLang === language) return;
    setLanguage(nextLang);
    saveAskAiLanguage(nextLang);
    if (messages.length > 0 && messages[messages.length - 1]?.role === 'assistant') {
      setLangSwitchedAfterReply(true);
    }
  };

  const quickPrompts = useMemo(() => {
    if (!focus) return [];
    return buildVaultQuickPrompts(focus, category, timeThresholdSec);
  }, [focus, category, timeThresholdSec]);

  const followUpPrompts = useMemo(() => {
    if (!focus) return [];
    const base = buildVaultFollowUpPrompts(focus, category, messages);
    if (!langSwitchedAfterReply) return base;
    return [`Explain the previous answer in ${languageMeta.shortLabel}`, ...base.slice(0, 2)];
  }, [focus, category, messages, langSwitchedAfterReply, languageMeta.shortLabel]);

  const showFollowUps =
    !sending &&
    !errorDetails &&
    messages.length > 0 &&
    messages[messages.length - 1]?.role === 'assistant' &&
    followUpPrompts.length > 0;

  const sendMessage = async (rawText: string, overrideBaseHistory?: ByokChatMessage[]) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending || !payload) return;

    const latestConfig = getByokConfig();
    if (!isByokConfigured(latestConfig)) {
      onClose();
      onMissingKey?.();
      return;
    }

    const baseHistory = overrideBaseHistory ?? messages;
    const hasPriorAssistantTurn = baseHistory.some((m) => m.role === 'assistant');
    const nextHistory: ByokChatMessage[] = [...baseHistory, { role: 'user', content: trimmed }];
    const outgoingUserContent = appendTurnLanguageHint(trimmed, language, hasPriorAssistantTurn);
    const apiMessages: ByokChatMessage[] = [
      ...baseHistory,
      { role: 'user', content: outgoingUserContent },
    ];

    setMessages(nextHistory);
    saveQuestionChat(payload.threadKey, nextHistory);
    setDraft('');
    setErrorDetails(null);
    setLangSwitchedAfterReply(false);
    setSending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const reply = await callByokChat({
        systemPrompt: payload.systemPrompt,
        messages: apiMessages,
        config: latestConfig,
        signal: controller.signal,
      });

      const updated: ByokChatMessage[] = [...nextHistory, { role: 'assistant', content: reply }];
      setMessages(updated);
      saveQuestionChat(payload.threadKey, updated);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to get AI response.';
      if (msg !== 'Request stopped.') {
        setErrorDetails(getByokErrorDetails(err, latestConfig.provider));
      }
    } finally {
      abortRef.current = null;
      setSending(false);
    }
  };

  const handleRetryLast = () => {
    const lastUserIdx = [...messages].reverse().findIndex((m) => m.role === 'user');
    if (lastUserIdx === -1) return;
    const actualIdx = messages.length - 1 - lastUserIdx;
    const lastPrompt = messages[actualIdx].content;
    const prior = messages.slice(0, actualIdx);
    void sendMessage(lastPrompt, prior);
  };

  const handleStop = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
  };

  const handleClearChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setErrorDetails(null);
    setLangSwitchedAfterReply(false);
    setMessages([]);
    if (activeThreadKey) {
      saveQuestionChat(activeThreadKey, []);
    }
  };

  const handleCopyReply = async (text: string, idx: number) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedIndex(idx);
      setTimeout(() => setCopiedIndex((prev) => (prev === idx ? null : prev)), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  const canSwitchFocus = focusTopics.length > 1 || focusSubjects.length > 1;
  const normalizedQuery = pickerSearch.trim().toLowerCase();

  const filteredFocusTopics = useMemo(() => {
    if (!normalizedQuery) return focusTopics;
    return focusTopics.filter(
      (t) =>
        t.topic.toLowerCase().includes(normalizedQuery) ||
        t.subject.toLowerCase().includes(normalizedQuery),
    );
  }, [focusTopics, normalizedQuery]);

  const filteredFocusSubjects = useMemo(() => {
    if (!normalizedQuery) return focusSubjects;
    return focusSubjects.filter(
      (s) =>
        s.subject.toLowerCase().includes(normalizedQuery) ||
        s.topTopics.some((t) => t.topic.toLowerCase().includes(normalizedQuery)),
    );
  }, [focusSubjects, normalizedQuery]);

  // Topics available to drill down into when currently focused on a single Subject
  const drillDownTopics = useMemo(() => {
    if (!focus || focus.mode !== 'subject') return [];
    return focusTopics.filter((t) => t.subject === focus.subject).slice(0, 6);
  }, [focus, focusTopics]);

  const showPickerView = pickingFocus || !focus || !payload;
  const activeFocusShortLabel =
    focus?.mode === 'subtopic' && focus.subtopic
      ? focus.subtopic
      : focus?.mode === 'topic' && focus.topic
        ? focus.topic
        : focus?.subject || '';
  const hasMultipleSubtopics =
    focus?.mode === 'topic' && (payload?.subtopicBreakdown.length ?? 0) > 1;
  const isOverBatchCap = (payload?.batch.total ?? 1) > 1;

  return (
    <div className="flex flex-col h-full min-h-0 bg-card text-foreground">
      {/* Header */}
      <div className="shrink-0 px-3.5 sm:px-4 py-2.5 border-b border-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-foreground leading-none">
                Vault AI Coach
              </h3>
              <span className="text-[11px] font-medium text-muted-foreground">
                · {categoryBadgeLabel(category, timeThresholdSec)}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground truncate mt-1 leading-none">
              {providerMeta.shortLabel} · {byokConfig.model}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {!showPickerView && messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              title="Clear chat for this focus"
              aria-label="Clear chat for this focus"
              className="h-8 w-8 sm:h-7 sm:w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-destructive hover:bg-muted transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <Link
            to="/profile?tab=ai"
            onClick={onClose}
            title="AI Key settings"
            aria-label="AI Key settings"
            className="h-8 w-8 sm:h-7 sm:w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-primary hover:bg-muted transition-colors"
          >
            <Settings2 className="w-3.5 h-3.5" />
          </Link>
          <button
            type="button"
            onClick={onClose}
            title="Close Vault AI Coach"
            aria-label="Close Vault AI Coach"
            className="h-8 w-8 sm:h-7 sm:w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {showPickerView ? (
        /* ── FOCUSED SCOPE PICKER (prevents mixed-subject context overload) ── */
        <div className="flex-1 flex flex-col min-h-0">
          <div className="shrink-0 px-4 pt-3.5 pb-3 border-b border-border/70 bg-muted/20 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {focus && (
                  <button
                    type="button"
                    onClick={() => setPickingFocus(false)}
                    className="h-6 px-1.5 rounded text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted inline-flex items-center gap-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    Back
                  </button>
                )}
                <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-primary" />
                  Choose 1 Focus Area
                </h4>
              </div>
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {allCategoryItems.length} Qs
                {examFilter !== 'ALL' ? ` · ${examFilter}` : ''}
              </span>
            </div>

            <p className="text-xs text-muted-foreground leading-relaxed">
              Focusing AI on a <strong>single topic</strong> (best for deep concept teaching) or a{' '}
              <strong>single subject</strong> avoids mixing unrelated subjects and keeps insights sharp.
            </p>

            {/* Topic vs Subject Toggle */}
            <div className="flex items-center gap-1 bg-muted rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setPickerTab('topic')}
                disabled={focusTopics.length === 0}
                className={`flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all disabled:opacity-40 ${
                  pickerTab === 'topic'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                By Topic ({focusTopics.length})
              </button>
              <button
                type="button"
                onClick={() => setPickerTab('subject')}
                className={`flex-1 px-2.5 py-1.5 rounded-md text-xs font-semibold transition-all ${
                  pickerTab === 'subject'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground'
                }`}
              >
                By Subject ({focusSubjects.length})
              </button>
            </div>

            {(focusTopics.length > 6 || focusSubjects.length > 6) && (
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder={
                    pickerTab === 'topic' ? 'Filter topics…' : 'Filter subjects…'
                  }
                  className="w-full h-8 rounded-md border border-border bg-background pl-8 pr-2.5 text-xs text-foreground placeholder:text-muted-foreground outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-3.5 space-y-2 min-h-0">
            {allCategoryItems.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <Layers className="w-8 h-8 text-muted-foreground/50 mx-auto" />
                <p className="text-xs text-muted-foreground">
                  No questions in this Vault view to analyze yet.
                </p>
              </div>
            ) : pickerTab === 'topic' ? (
              filteredFocusTopics.length === 0 ? (
                <p className="text-xs text-muted-foreground text-center py-6">
                  No topics match &ldquo;{pickerSearch}&rdquo;.
                </p>
              ) : (
                filteredFocusTopics.map((item) => {
                  const isCurrent =
                    focus?.mode === 'topic' &&
                    focus.subject === item.subject &&
                    focus.topic === item.topic;
                  return (
                    <button
                      key={`${item.subject}::${item.topic}`}
                      type="button"
                      onClick={() =>
                        handleSelectFocus({
                          mode: 'topic',
                          subject: item.subject,
                          topic: item.topic,
                        })
                      }
                      className={`group w-full text-left rounded-xl border p-3 transition-all flex items-center justify-between gap-3 ${
                        isCurrent
                          ? 'border-primary bg-primary/5'
                          : 'border-border bg-background hover:border-primary/40 hover:bg-muted/35'
                      }`}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-semibold text-foreground truncate">
                            {item.topic}
                          </span>
                          <span className="text-[10px] font-medium text-muted-foreground shrink-0">
                            · {item.subject}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums">
                          {item.wrongCount > 0 && (
                            <span className="text-destructive/90 font-medium">
                              {item.wrongCount} wrong
                              {item.repeatedCount > 0 ? ` (${item.repeatedCount} repeated)` : ''}
                            </span>
                          )}
                          {item.skippedCount > 0 && <span>{item.skippedCount} skipped</span>}
                          {item.slowCount > 0 && (
                            <span className="text-amber-600 dark:text-amber-400">
                              {item.slowCount} slow
                            </span>
                          )}
                          {item.avgTimeSec > 0 && (
                            <span>avg {formatDurationShort(item.avgTimeSec)}</span>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="text-xs font-bold text-foreground tabular-nums">
                          {item.count}
                        </span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground/60 group-hover:text-primary transition-colors" />
                      </div>
                    </button>
                  );
                })
              )
            ) : filteredFocusSubjects.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-6">
                No subjects match &ldquo;{pickerSearch}&rdquo;.
              </p>
            ) : (
              filteredFocusSubjects.map((item) => {
                const isCurrent =
                  focus?.mode === 'subject' && focus.subject === item.subject;
                return (
                  <button
                    key={item.subject}
                    type="button"
                    onClick={() =>
                      handleSelectFocus({
                        mode: 'subject',
                        subject: item.subject,
                      })
                    }
                    className={`group w-full text-left rounded-xl border p-3 transition-all flex items-center justify-between gap-3 ${
                      isCurrent
                        ? 'border-primary bg-primary/5'
                        : 'border-border bg-background hover:border-primary/40 hover:bg-muted/35'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-foreground truncate">
                          {item.subject}
                        </span>
                        <span className="text-[11px] text-muted-foreground tabular-nums">
                          {item.count} Qs
                        </span>
                      </div>
                      {item.topTopics.length > 0 && (
                        <p className="text-[11px] text-muted-foreground truncate">
                          Top areas:{' '}
                          {item.topTopics
                            .slice(0, 3)
                            .map((t) => `${t.topic} (${t.count})`)
                            .join(', ')}
                        </p>
                      )}
                    </div>
                    <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground/60 group-hover:text-primary shrink-0 transition-colors" />
                  </button>
                );
              })
            )}
          </div>
        </div>
      ) : (
        /* ── ACTIVE FOCUSED COACHING CHAT ── */
        <>
          {/* Active Focus Bar + Optional 1-click Topic/Subtopic Narrowing + Batch Stepper */}
          <div className="shrink-0 border-b border-border/70 bg-muted/25">
            <div className="px-3.5 sm:px-4 py-2 flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-1.5 text-xs">
                <Target className="w-3.5 h-3.5 text-primary shrink-0" />
                <span className="text-[10px] uppercase tracking-wide font-semibold text-primary shrink-0">
                  {focus.mode === 'subtopic'
                    ? 'Subtopic'
                    : focus.mode === 'topic'
                      ? 'Topic'
                      : 'Subject'}
                </span>
                <span className="text-muted-foreground" aria-hidden="true">
                  ·
                </span>
                <span className="font-semibold text-foreground truncate" title={payload.scopeLabel}>
                  {activeFocusShortLabel}
                </span>
                {focus.mode === 'subtopic' && focus.topic && (
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectFocus({
                        mode: 'topic',
                        subject: focus.subject,
                        topic: focus.topic,
                      })
                    }
                    title={`Back to all ${focus.topic}`}
                    className="hidden sm:inline-flex items-center gap-0.5 text-[11px] text-muted-foreground hover:text-primary transition-colors truncate"
                  >
                    ({focus.topic})
                  </button>
                )}
                {focus.mode === 'topic' && (
                  <span className="hidden sm:inline text-[11px] text-muted-foreground truncate">
                    ({focus.subject})
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {focus.mode === 'subtopic' && focus.topic && (
                  <button
                    type="button"
                    onClick={() =>
                      handleSelectFocus({
                        mode: 'topic',
                        subject: focus.subject,
                        topic: focus.topic,
                      })
                    }
                    title={`Return to full ${focus.topic} topic`}
                    className="h-6 px-2 rounded-md border border-border bg-background/80 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors"
                  >
                    All topic
                  </button>
                )}
                {onApplyFocusToVault && (
                  <button
                    type="button"
                    onClick={() => onApplyFocusToVault(focus)}
                    title="Filter the Revision Vault list to match this focus"
                    className="h-6 px-2 rounded-md border border-border bg-background/80 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:border-primary/40 transition-colors inline-flex items-center gap-1"
                  >
                    <Filter className="w-3 h-3" />
                    <span className="hidden sm:inline">Filter list</span>
                  </button>
                )}
                {canSwitchFocus && (
                  <button
                    type="button"
                    onClick={() => setPickingFocus(true)}
                    className="h-6 px-2 rounded-md border border-primary/30 bg-primary/5 text-[11px] font-medium text-primary hover:bg-primary/10 transition-colors"
                  >
                    Change
                  </button>
                )}
              </div>
            </div>

            {/* When focused on a Subject with multiple topics, offer 1-click drill-down into 1 topic */}
            {focus.mode === 'subject' && drillDownTopics.length > 1 && (
              <div className="px-3.5 sm:px-4 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[10px] font-medium text-muted-foreground shrink-0">
                  {isOverBatchCap ? 'Narrow to 1 topic (best):' : 'Narrow to 1 topic:'}
                </span>
                {drillDownTopics.map((t) => (
                  <button
                    key={t.topic}
                    type="button"
                    onClick={() =>
                      handleSelectFocus({
                        mode: 'topic',
                        subject: t.subject,
                        topic: t.topic,
                      })
                    }
                    className="shrink-0 px-2 py-0.5 rounded-md border border-border bg-background text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
                  >
                    {t.topic} ({t.count})
                  </button>
                ))}
              </div>
            )}

            {/* When focused on a Topic with multiple subtopics, offer 1-click subtopic narrowing */}
            {hasMultipleSubtopics && focus.topic && (
              <div className="px-3.5 sm:px-4 pb-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[10px] font-medium text-muted-foreground shrink-0">
                  {isOverBatchCap ? 'Narrow to subtopic (best):' : 'Subtopics:'}
                </span>
                {payload.subtopicBreakdown.slice(0, 8).map((st) => (
                  <button
                    key={st.subtopic}
                    type="button"
                    onClick={() =>
                      handleSelectFocus({
                        mode: 'subtopic',
                        subject: focus.subject,
                        topic: focus.topic,
                        subtopic: st.subtopic,
                      })
                    }
                    className="shrink-0 px-2 py-0.5 rounded-md border border-border bg-background text-[11px] text-muted-foreground hover:border-primary/40 hover:text-foreground transition-colors"
                  >
                    {st.subtopic} ({st.count})
                  </button>
                ))}
              </div>
            )}

            {/* Context Peek + Batch Stepper + Language Selector Strip */}
            <div className="px-3.5 sm:px-4 py-1.5 border-t border-border/50 flex items-center justify-between gap-2 text-[11px]">
              <div className="min-w-0 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowContext((v) => !v)}
                  className="min-w-0 flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors text-left"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
                  <span className="truncate tabular-nums">
                    {isOverBatchCap ? (
                      <>
                        Batch{' '}
                        <strong className="text-foreground">
                          {payload.batch.index + 1}/{payload.batch.total}
                        </strong>{' '}
                        (#{payload.batch.rangeStart}–{payload.batch.rangeEnd} of{' '}
                        {payload.totalMatchingCount})
                      </>
                    ) : (
                      <>
                        Context:{' '}
                        <strong className="text-foreground">
                          {payload.sampledItems.length} Qs
                        </strong>
                        {hideFixed ? ' · active only' : ''}
                      </>
                    )}
                  </span>
                  <span className="inline-flex items-center gap-0.5 shrink-0 font-medium text-foreground/80 pl-0.5">
                    {showContext ? 'Hide' : 'Inspect'}
                    <ChevronDown
                      className={`w-3 h-3 transition-transform ${showContext ? 'rotate-180' : ''}`}
                    />
                  </span>
                </button>

                {isOverBatchCap && (
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button
                      type="button"
                      disabled={payload.batch.index === 0 || sending}
                      onClick={() => setBatchIndex((b) => Math.max(0, b - 1))}
                      title="Previous batch of questions"
                      aria-label="Previous batch"
                      className="h-5 w-5 rounded border border-border bg-background inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-primary/40 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      disabled={payload.batch.index >= payload.batch.total - 1 || sending}
                      onClick={() =>
                        setBatchIndex((b) => Math.min(payload.batch.total - 1, b + 1))
                      }
                      title="Next batch of questions"
                      aria-label="Next batch"
                      className="h-5 w-5 rounded border border-border bg-background inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:border-primary/40 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>

              <label
                className="inline-flex items-center gap-1 shrink-0 rounded-md border border-border/80 bg-background/80 px-1.5 py-0.5 text-[11px] text-foreground hover:border-primary/40 transition-colors"
                title={`AI reply language: ${languageMeta.label}`}
              >
                <Languages className="w-3 h-3 text-primary shrink-0" />
                <span className="sr-only">Reply language</span>
                <select
                  value={language}
                  onChange={(e) => handleLanguageChange(e.target.value as AskAiLanguageId)}
                  aria-label="Reply language"
                  className="bg-transparent text-[11px] font-medium text-foreground outline-none cursor-pointer pr-0.5 max-w-[5.75rem] sm:max-w-[6.75rem]"
                >
                  {ASK_AI_LANGUAGES.map((opt) => (
                    <option key={opt.id} value={opt.id} className="bg-background text-foreground">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {showContext && (
              <div className="px-3.5 sm:px-4 pb-3 pt-2 max-h-48 overflow-y-auto overscroll-contain text-xs space-y-2 border-t border-border/50 bg-background/85">
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    Wrong: <strong className="text-foreground">{payload.stats.wrongItems}</strong>
                  </span>
                  {payload.stats.repeatedWrongItems > 0 && (
                    <span>
                      2+ misses:{' '}
                      <strong className="text-destructive">
                        {payload.stats.repeatedWrongItems}
                      </strong>
                    </span>
                  )}
                  <span>
                    Skipped:{' '}
                    <strong className="text-foreground">{payload.stats.skippedItems}</strong>
                  </span>
                  <span>
                    Slow (&gt;{timeThresholdSec}s):{' '}
                    <strong className="text-foreground">{payload.stats.slowItems}</strong>
                  </span>
                  {payload.stats.avgTimeSec > 0 && (
                    <span>
                      Avg time:{' '}
                      <strong className="text-foreground">
                        {formatDurationShort(payload.stats.avgTimeSec)}
                      </strong>
                    </span>
                  )}
                </div>

                {focus.mode === 'subject' && payload.topicBreakdown.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Topic summary sent to AI
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {payload.topicBreakdown.slice(0, 6).map((t) => (
                        <span
                          key={t.topic}
                          className="text-[11px] px-2 py-0.5 rounded bg-muted text-foreground"
                        >
                          {t.topic} ({t.count})
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {payload.sampledItems.length > 0 && (
                  <div className="space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {isOverBatchCap
                        ? `Batch ${payload.batch.index + 1} of ${payload.batch.total} (#${payload.batch.rangeStart}–#${payload.batch.rangeEnd} of ${payload.totalMatchingCount})`
                        : `Questions attached (${payload.sampledItems.length})`}
                    </p>
                    <ol
                      start={payload.batch.rangeStart}
                      className="space-y-1 text-[11px] text-muted-foreground list-decimal pl-5"
                    >
                      {payload.sampledItems.map((it) => (
                        <li key={it.questionId} className="truncate">
                          <span className="text-foreground">
                            {it.question.question?.replace(/\s+/g, ' ').trim() ||
                              (isQuestionHydrated(it.question)
                                ? '[Diagram question]'
                                : '[Question text not synced locally]')}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Scrollable Chat Thread */}
          <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 sm:px-4 py-3.5 space-y-3 min-h-0">
            {messages.length === 0 ? (
              <div className="space-y-3.5 py-0.5">
                <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 space-y-1.5">
                  <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5 text-primary shrink-0" />
                    Focused on {payload.scopeLabel}
                  </p>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    {focus.mode === 'subject'
                      ? `AI has your topic breakdown and ${payload.sampledItems.length} representative questions from ${focus.subject} (Batch ${payload.batch.index + 1} of ${payload.batch.total}).`
                      : `AI has ${payload.sampledItems.length} prioritized questions${isOverBatchCap ? ` (Batch ${payload.batch.index + 1} of ${payload.batch.total}, #${payload.batch.rangeStart}–#${payload.batch.rangeEnd})` : ''} and error stats for this ${focus.mode}.`}
                  </p>
                </div>

                {/* Clear user guidance when this focus contains more than 1 batch of questions */}
                {isOverBatchCap && (
                  <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 flex items-start gap-2 text-xs text-foreground">
                    <Lightbulb className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-1 leading-relaxed">
                      <p className="font-semibold">
                        Tip for best explanations ({payload.totalMatchingCount} questions here)
                      </p>
                      <p className="text-muted-foreground">
                        {focus.mode === 'subject'
                          ? `AI coaches on ${payload.batch.size} questions at a time so explanations stay sharp and accurate. Pick 1 topic above for deeper concept teaching, or use the Batch arrows above to cover all ${payload.batch.total} batches.`
                          : hasMultipleSubtopics
                            ? `AI coaches on ${payload.batch.size} questions at a time for deeper teaching. Narrow to a single subtopic above for laser focus, or use the Batch arrows above to review all ${payload.batch.total} batches.`
                            : `AI coaches on ${payload.batch.size} questions at a time so explanations stay deep and accurate. Use the Batch arrows above to step through Batches 1–${payload.batch.total} (most-missed first).`}
                      </p>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-[11px] font-semibold text-foreground/80">
                    Suggested coaching prompts
                  </p>
                  <div className="flex flex-col gap-1.5">
                    {quickPrompts.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => void sendMessage(prompt)}
                        className="group w-full text-left text-xs sm:text-[13px] leading-snug px-3 py-2.5 rounded-xl border border-border bg-background hover:border-primary/40 hover:bg-muted/40 active:scale-[0.99] text-foreground transition-all flex items-center justify-between gap-2"
                      >
                        <span>{prompt}</span>
                        <ArrowUpRight className="w-3.5 h-3.5 text-muted-foreground/60 group-hover:text-primary shrink-0 transition-colors" />
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const isUser = msg.role === 'user';
                return (
                  <div
                    key={idx}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={
                        isUser
                          ? 'max-w-[86%] rounded-2xl rounded-br-sm bg-primary text-primary-foreground px-3.5 py-2 text-[13px] sm:text-sm leading-snug shadow-xs'
                          : 'max-w-[96%] rounded-2xl rounded-bl-sm bg-muted/45 border border-border/70 px-3.5 py-2.5 text-[13px] sm:text-[13.5px] text-foreground'
                      }
                    >
                      {isUser ? (
                        <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                      ) : (
                        <AiMessageContent content={msg.content} />
                      )}
                    </div>
                    {!isUser && (
                      <button
                        type="button"
                        onClick={() => void handleCopyReply(msg.content, idx)}
                        className="mt-1 inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors px-1.5 py-0.5 rounded"
                      >
                        {copiedIndex === idx ? (
                          <>
                            <Check className="w-3 h-3 text-success" />
                            Copied
                          </>
                        ) : (
                          <>
                            <Copy className="w-3 h-3" />
                            Copy
                          </>
                        )}
                      </button>
                    )}
                  </div>
                );
              })
            )}

            {sending && (
              <div className="flex items-start">
                <div className="rounded-2xl rounded-bl-sm px-3.5 py-2.5 bg-muted/45 border border-border/70 text-xs text-muted-foreground inline-flex items-center gap-2">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                  <span>
                    Analyzing {activeFocusShortLabel} with {providerMeta.shortLabel}…
                  </span>
                </div>
              </div>
            )}

            {showFollowUps && (
              <div className="pt-1 space-y-1.5">
                <p className="text-[11px] font-medium text-muted-foreground px-0.5">
                  Follow-up prompts
                </p>
                <div className="flex flex-col gap-1.5">
                  {followUpPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="group w-full text-left text-xs leading-snug px-2.5 py-2 rounded-xl border border-border/80 bg-background/80 hover:border-primary/40 hover:bg-muted/40 active:scale-[0.99] text-foreground transition-all flex items-center gap-2"
                    >
                      <CornerDownRight className="w-3.5 h-3.5 text-muted-foreground/70 group-hover:text-primary shrink-0 transition-colors" />
                      <span className="flex-1">{prompt}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {errorDetails && (
              <AiErrorBanner
                error={errorDetails}
                onRetry={handleRetryLast}
                showSettingsLink
                onOpenSettings={onClose}
              />
            )}

            <div ref={scrollEndRef} />
          </div>

          {/* Sticky Auto-Growing Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(draft);
            }}
            className="shrink-0 border-t border-border bg-card/95 px-3 sm:px-3.5 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
          >
            <div className="flex items-end gap-1.5 rounded-xl border border-border bg-background px-2.5 py-1.5 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/15 transition-shadow">
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void sendMessage(draft);
                  }
                }}
                placeholder={
                  language === 'en'
                    ? `Ask about your ${activeFocusShortLabel} mistakes…`
                    : `Ask about ${activeFocusShortLabel} (${languageMeta.shortLabel})…`
                }
                rows={1}
                disabled={sending}
                className="flex-1 min-h-[28px] max-h-28 resize-none bg-transparent py-1 text-[15px] sm:text-sm text-foreground placeholder:text-muted-foreground outline-none leading-snug"
              />
              {sending ? (
                <button
                  type="button"
                  onClick={handleStop}
                  aria-label="Stop response"
                  title="Stop response"
                  className="h-8 w-8 rounded-lg border border-border bg-muted/60 text-foreground hover:bg-muted inline-flex items-center justify-center shrink-0 transition-colors"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={!draft.trim()}
                  aria-label="Send message"
                  title="Send message"
                  className="h-8 w-8 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center justify-center shrink-0 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <p className="hidden sm:block text-[10px] text-muted-foreground mt-1.5 px-0.5">
              Enter to send · Shift+Enter for new line
            </p>
          </form>
        </>
      )}
    </div>
  );
}
