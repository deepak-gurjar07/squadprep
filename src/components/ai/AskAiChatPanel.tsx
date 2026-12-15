import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  CornerDownRight,
  Grid3X3,
  Languages,
  Loader2,
  Send,
  Settings2,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import LatexRenderer from '@/components/LatexRenderer';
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
  buildContextAwareQuickPrompts,
  buildFollowUpQuickPrompts,
} from '@/lib/ai/quickPrompts';
import { loadQuestionChat, saveQuestionChat } from '@/lib/ai/chatStorage';
import {
  ASK_AI_LANGUAGES,
  ASK_AI_LANG_EVENT,
  appendTurnLanguageHint,
  buildLanguageDirective,
  getAskAiLanguage,
  getLanguageMeta,
  saveAskAiLanguage,
  type AskAiLanguageId,
} from '@/lib/ai/chatLanguage';

export interface AskAiQuestionContext {
  id: string;
  questionCode?: string | null;
  exam?: string;
  subject?: string;
  topic?: string;
  subtopic?: string | null;
  passage?: string | null;
  question?: string | null;
  options?: string[] | null;
  correctAnswer?: number | null;
  explanation?: string | null;
}

interface AskAiChatPanelProps {
  question: AskAiQuestionContext;
  selectedAnswer?: number | null;
  questionNumber?: number;
  onClose: () => void;
  /** Optional handler to switch directly back to the Question Palette sidebar. */
  onSwitchToPalette?: () => void;
  /** Called if the user removes their API key while the panel is open. */
  onMissingKey?: () => void;
  /** Shows a subtle bottom-sheet grab handle on small screens (< md). */
  mobileBottomSheet?: boolean;
}

function optionLetter(index: number | null | undefined): string {
  if (typeof index !== 'number' || !Number.isFinite(index) || index < 0) return '?';
  return String.fromCharCode(65 + index);
}

function buildQuestionSystemPrompt(
  q: AskAiQuestionContext,
  selectedAnswer?: number | null,
  language: AskAiLanguageId = 'en',
): string {
  const options = Array.isArray(q.options) ? q.options : [];
  const correctIdx = typeof q.correctAnswer === 'number' ? q.correctAnswer : -1;
  const metaParts = [q.exam, q.subject, q.topic, q.subtopic].filter(Boolean).join(' · ');
  const formattedOptions =
    options.length > 0
      ? options.map((opt, idx) => `${optionLetter(idx)}) ${opt || '[Image option]'}`).join('\n')
      : '(Options not available)';

  const correctLabel =
    correctIdx >= 0 && correctIdx < options.length
      ? `${optionLetter(correctIdx)}) ${options[correctIdx] || '[Image option]'}`
      : correctIdx >= 0
        ? optionLetter(correctIdx)
        : 'Not specified';

  let userAttemptLine = 'The student has not selected an option (viewing solution directly).';
  if (
    selectedAnswer !== undefined &&
    selectedAnswer !== null &&
    selectedAnswer >= 0
  ) {
    const chosenText =
      selectedAnswer < options.length
        ? `${optionLetter(selectedAnswer)}) ${options[selectedAnswer] || '[Image option]'}`
        : optionLetter(selectedAnswer);
    userAttemptLine =
      selectedAnswer === correctIdx
        ? `The student selected ${chosenText} (matches recorded answer key).`
        : `The student selected ${chosenText} (differs from recorded answer key).`;
  } else if (selectedAnswer === null) {
    userAttemptLine = 'The student skipped / left this question unattempted.';
  }

  return [
    'You are a concise, clear, and encouraging Indian defence-exam tutor helping an aspirant preparing for CDS, NDA, AFCAT, and CAPF.',
    'Help the student understand the question below using rigorous, independent subject-matter reasoning.',
    'Guidelines:',
    `- ${buildLanguageDirective(language)}`,
    '- Keep the tone direct, clear, encouraging, and strictly exam-focused.',
    '- Keep explanations crisp, exam-focused, and easy to read on small screens.',
    '- Use LaTeX ($...$ for inline math, $$...$$ for display math) for formulas and calculations.',
    '- Use **bold** for key concepts and concise bullet points or numbered steps when helpful.',
    '- Avoid excessive blank lines between sentences—keep paragraphs compact.',
    '- **Independent Answer-Key Verification (Critical):** Always solve or verify the question using your own independent reasoning, formulas, grammar rules, or factual knowledge before trusting the recorded answer key or explanation below. Never twist your logic or force wrong steps just to agree with the recorded key.',
    '- **If Your Reasoning Conflicts With the Recorded Answer Key:**',
    '  1. Clearly flag the conflict up front with **Possible Answer-Key Error**.',
    '  2. Present the answer supported by your own step-by-step reasoning and explain clearly why the recorded key appears incorrect (or note if none of the options match).',
    '  3. Ask the student to **double-check via an internet search or official UPSC/AFCAT source** as a backup, and to **report this question to the admin** (via Report Question / Feedback) so the answer key can be verified and updated.',
    '- If the question relies on a diagram image that isn’t visible in text, acknowledge that politely and explain based on the available text and options.',
    '',
    '--- QUESTION CONTEXT ---',
    metaParts ? `Exam/Topic: ${metaParts}` : '',
    q.questionCode ? `Code: ${q.questionCode}` : '',
    q.passage ? `Passage:\n${q.passage}` : '',
    `Question:\n${q.question || '[Diagram-based question]'}`,
    `Options:\n${formattedOptions}`,
    `Recorded Answer Key (verify independently; may occasionally have a typo): ${correctLabel}`,
    `Student Attempt: ${userAttemptLine}`,
    q.explanation ? `Recorded Explanation:\n${q.explanation}` : 'Recorded Explanation: (None provided)',
    '--- END CONTEXT ---',
  ]
    .filter(Boolean)
    .join('\n');
}

export default function AskAiChatPanel({
  question,
  selectedAnswer,
  questionNumber,
  onClose,
  onSwitchToPalette,
  onMissingKey,
  mobileBottomSheet = false,
}: AskAiChatPanelProps) {
  const [byokConfig, setByokConfig] = useState(() => getByokConfig());
  const [language, setLanguage] = useState<AskAiLanguageId>(() => getAskAiLanguage());
  const [showContext, setShowContext] = useState(false);
  const [messages, setMessages] = useState<ByokChatMessage[]>(
    () => loadQuestionChat(question.id),
  );
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [errorDetails, setErrorDetails] = useState<ByokErrorDetails | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [langSwitchedAfterReply, setLangSwitchedAfterReply] = useState(false);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const safeOptions = Array.isArray(question?.options) ? question.options : [];
  const providerMeta = BYOK_PROVIDERS[byokConfig.provider] ?? BYOK_PROVIDERS.gemini;
  const languageMeta = getLanguageMeta(language);

  // Sync live with BYOK key changes and language changes; auto-close if key was cleared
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

  const handleLanguageChange = (nextLang: AskAiLanguageId) => {
    if (nextLang === language) return;
    setLanguage(nextLang);
    saveAskAiLanguage(nextLang);
    if (messages.length > 0 && messages[messages.length - 1]?.role === 'assistant') {
      setLangSwitchedAfterReply(true);
    }
  };

  // Reset/load cached conversation whenever the active question changes
  useEffect(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setSending(false);
    setErrorDetails(null);
    setDraft('');
    setShowContext(false);
    setLangSwitchedAfterReply(false);
    setMessages(loadQuestionChat(question.id));
  }, [question.id]);

  // Auto-resize textarea height cleanly as the user types
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 112)}px`;
  }, [draft]);

  // Focus input gently on desktop mount (avoid popping up mobile keyboard immediately)
  useEffect(() => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) return;
    const timer = window.setTimeout(() => {
      textareaRef.current?.focus();
    }, 60);
    return () => window.clearTimeout(timer);
  }, []);

  // Auto-scroll to latest message or error banner
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, sending, errorDetails]);

  // Abort any in-flight request when unmounting
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const quickPrompts = useMemo(
    () => buildContextAwareQuickPrompts(question, selectedAnswer),
    [
      question.subject,
      question.topic,
      question.subtopic,
      question.passage,
      question.correctAnswer,
      selectedAnswer,
    ],
  );

  const followUpPrompts = useMemo(() => {
    const base = buildFollowUpQuickPrompts(question, selectedAnswer, messages);
    if (!langSwitchedAfterReply) return base;
    const reExplainPrompt = `Explain the previous answer in ${languageMeta.shortLabel}`;
    return [reExplainPrompt, ...base.slice(0, 2)];
  }, [
    question.subject,
    question.topic,
    question.subtopic,
    question.passage,
    question.correctAnswer,
    selectedAnswer,
    messages,
    langSwitchedAfterReply,
    languageMeta.shortLabel,
  ]);

  const showFollowUps =
    !sending &&
    !errorDetails &&
    messages.length > 0 &&
    messages[messages.length - 1]?.role === 'assistant' &&
    followUpPrompts.length > 0;

  const promptScopeLabel = question.subtopic || question.topic || question.subject || '';

  const sendMessage = async (rawText: string, overrideBaseHistory?: ByokChatMessage[]) => {
    const trimmed = rawText.trim();
    if (!trimmed || sending) return;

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
      {
        role: 'user',
        content: outgoingUserContent,
      },
    ];
    setMessages(nextHistory);
    saveQuestionChat(question.id, nextHistory);
    setDraft('');
    setErrorDetails(null);
    setLangSwitchedAfterReply(false);
    setSending(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const reply = await callByokChat({
        systemPrompt: buildQuestionSystemPrompt(question, selectedAnswer, language),
        messages: apiMessages,
        config: latestConfig,
        signal: controller.signal,
      });

      const updated: ByokChatMessage[] = [...nextHistory, { role: 'assistant', content: reply }];
      setMessages(updated);
      saveQuestionChat(question.id, updated);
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
    saveQuestionChat(question.id, []);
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

  const contextMeta = [question.exam, question.subject, question.topic].filter(Boolean).join(' · ');

  return (
    <div className="flex flex-col h-full min-h-0 bg-card text-foreground">
      {/* Subtle grab handle on mobile bottom sheet */}
      {mobileBottomSheet && (
        <div className="md:hidden shrink-0 flex justify-center pt-2 pb-0.5">
          <div className="w-10 h-1 rounded-full bg-border" aria-hidden="true" />
        </div>
      )}

      {/* Header */}
      <div className="shrink-0 px-3.5 sm:px-4 py-2.5 border-b border-border flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-foreground leading-none">Ask AI</h3>
              {questionNumber !== undefined && (
                <span className="text-[11px] font-medium text-muted-foreground tabular-nums">
                  · Q{questionNumber}
                </span>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground truncate mt-1 leading-none">
              {providerMeta.shortLabel} · {byokConfig.model}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {onSwitchToPalette && (
            <button
              type="button"
              onClick={onSwitchToPalette}
              title="Switch to Question Palette"
              className="h-8 sm:h-7 px-2 rounded-md inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors whitespace-nowrap"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Palette</span>
            </button>
          )}
          {messages.length > 0 && (
            <button
              type="button"
              onClick={handleClearChat}
              title="Clear chat for this question"
              aria-label="Clear chat for this question"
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
            title="Close Ask AI"
            aria-label="Close Ask AI"
            className="h-8 w-8 sm:h-7 sm:w-7 rounded-md inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Collapsible Question Context Peek + Reply Language Strip */}
      <div className="shrink-0 border-b border-border/70 bg-muted/25">
        <div className="px-3.5 sm:px-4 py-1.5 flex items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={() => setShowContext((v) => !v)}
            className="min-w-0 flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors text-left"
          >
            <span className="w-1.5 h-1.5 rounded-full bg-success shrink-0" />
            <span className="truncate">
              Ans: <strong className="text-foreground">{optionLetter(question.correctAnswer)}</strong>
              {selectedAnswer !== undefined && selectedAnswer !== null && (
                <>
                  {' · '}Yours:{' '}
                  <strong
                    className={
                      selectedAnswer === question.correctAnswer ? 'text-success' : 'text-destructive'
                    }
                  >
                    {optionLetter(selectedAnswer)}
                  </strong>
                </>
              )}
            </span>
            <span className="inline-flex items-center gap-0.5 shrink-0 font-medium text-foreground/80 pl-1">
              {showContext ? 'Hide Q' : 'Peek Q'}
              <ChevronDown
                className={`w-3 h-3 transition-transform ${showContext ? 'rotate-180' : ''}`}
              />
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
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
        </div>
        {showContext && (
          <div className="px-3.5 sm:px-4 pb-3 pt-2 max-h-44 overflow-y-auto overscroll-contain text-xs space-y-1.5 border-t border-border/50 bg-background/80">
            {contextMeta && <p className="text-[10px] text-muted-foreground">{contextMeta}</p>}
            <LatexRenderer
              content={question.question || ''}
              className="text-foreground font-medium leading-relaxed"
            />
            {safeOptions.length > 0 && (
              <div className="space-y-0.5 text-muted-foreground pt-0.5">
                {safeOptions.map((opt, idx) => (
                  <div
                    key={idx}
                    className={idx === question.correctAnswer ? 'text-success font-medium' : ''}
                  >
                    <strong>{optionLetter(idx)})</strong>{' '}
                    <LatexRenderer content={opt || '[Image option]'} as="span" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Scrollable Chat Thread */}
      <div className="flex-1 overflow-y-auto overscroll-contain px-3.5 sm:px-4 py-3.5 space-y-3 min-h-0">
        {messages.length === 0 ? (
          <div className="space-y-3.5 py-0.5">
            <p className="text-xs text-muted-foreground leading-relaxed">
              Ask any follow-up doubt about this question. The question, options, your answer, and
              explanation are already attached.
            </p>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] font-semibold text-foreground/80">Quick prompts</p>
                {promptScopeLabel && (
                  <span className="text-[10px] text-muted-foreground truncate max-w-[62%]">
                    {promptScopeLabel}
                  </span>
                )}
              </div>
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
              <span>Thinking with {providerMeta.shortLabel}…</span>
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
                ? 'Ask a doubt about this question…'
                : `Ask a doubt (AI will reply in ${languageMeta.shortLabel})…`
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
    </div>
  );
}
