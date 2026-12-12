import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, KeyRound, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from '@/components/ui/sheet';
import ApiKeySetupGuide from '@/components/ai/ApiKeySetupGuide';
import ByokSettingsCard from '@/components/ai/ByokSettingsCard';
import AskAiChatPanel, { type AskAiQuestionContext } from '@/components/ai/AskAiChatPanel';
import {
  BYOK_CONFIG_EVENT,
  getByokConfig,
  isByokConfigured,
} from '@/lib/ai/byokClient';

export type { AskAiQuestionContext };

interface AskAiQuestionButtonProps {
  question: AskAiQuestionContext;
  selectedAnswer?: number | null;
  questionNumber?: number;
  className?: string;
  /**
   * When provided (e.g. Solutions / Quiz pages that have a right-hand palette
   * sidebar), clicking Ask AI when configured delegates opening the docked
   * sidebar to the host page instead of rendering a slide-over Sheet.
   */
  onOpenChat?: () => void;
  /** Indicates whether the host page's docked Ask AI sidebar is currently open. */
  isChatOpen?: boolean;
}

export default function AskAiQuestionButton({
  question,
  selectedAnswer,
  questionNumber,
  className = '',
  onOpenChat,
  isChatOpen = false,
}: AskAiQuestionButtonProps) {
  const [byokConfig, setByokConfig] = useState(() => getByokConfig());
  const [sheetOpen, setSheetOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [showInlineSetup, setShowInlineSetup] = useState(false);

  const configured = isByokConfigured(byokConfig);

  useEffect(() => {
    const sync = () => setByokConfig(getByokConfig());
    window.addEventListener(BYOK_CONFIG_EVENT, sync);
    return () => window.removeEventListener(BYOK_CONFIG_EVENT, sync);
  }, []);

  const openChatTarget = () => {
    if (onOpenChat) {
      onOpenChat();
    } else {
      setSheetOpen(true);
    }
  };

  const handleTriggerClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const latest = getByokConfig();
    setByokConfig(latest);
    if (isByokConfigured(latest)) {
      openChatTarget();
    } else {
      setShowInlineSetup(false);
      setSetupOpen(true);
    }
  };

  const active = onOpenChat ? isChatOpen : sheetOpen;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleTriggerClick}
        className={`h-7 px-2.5 text-xs font-medium gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
          active
            ? 'border-primary bg-primary/15 text-primary hover:bg-primary/20 hover:text-primary'
            : 'border-primary/30 text-primary hover:bg-primary/10 hover:text-primary'
        } ${className}`}
      >
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
        Ask AI
      </Button>

      {/* ── WARNING DIALOG WHEN NO API KEY IS CONFIGURED ─────────────────── */}
      <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
        <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              Add Your API Key to Use Ask AI
            </DialogTitle>
            <DialogDescription>
              Ask AI opens a question-aware tutor sidebar for your doubts. Because SquadPrep is 100% free and offline-first, it runs directly with your own free personal API key stored only in this browser.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-foreground">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              No AI API key is saved on this device yet. Follow the 1-minute guide below to get a free key (Google Gemini or Groq) and unlock Ask AI right away.
            </p>
          </div>

          {!showInlineSetup ? (
            <div className="rounded-lg border border-border bg-muted/20 p-3.5">
              <ApiKeySetupGuide compact />
            </div>
          ) : (
            <ByokSettingsCard
              compact
              onSaved={(saved) => {
                setByokConfig(saved);
                if (isByokConfigured(saved)) {
                  setSetupOpen(false);
                  setShowInlineSetup(false);
                  openChatTarget();
                }
              }}
            />
          )}

          <DialogFooter className="flex-col-reverse sm:flex-row sm:justify-between gap-2 pt-1">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setShowInlineSetup((v) => !v)}
              className="text-xs"
            >
              {showInlineSetup ? 'Back to Setup Guide' : 'Paste Key Right Here'}
            </Button>

            <div className="flex items-center justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setSetupOpen(false)}>
                Close
              </Button>
              <Button
                asChild
                size="sm"
                onClick={() => setSetupOpen(false)}
                className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90"
              >
                <Link to="/profile?tab=ai">
                  Add API Key in Profile
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── RIGHT-HAND SIDEBAR DRAWER FALLBACK (Mistakes / Bookmarks / QuestionDetail) ── */}
      {!onOpenChat && (
        <Sheet open={sheetOpen && configured} onOpenChange={setSheetOpen}>
          <SheetContent
            side="right"
            className="w-full max-w-full sm:max-w-[27rem] lg:max-w-[28rem] p-0 gap-0 flex flex-col border-l border-border overflow-hidden [&>button:last-child]:hidden"
          >
            <SheetTitle className="sr-only">Ask AI Tutor Sidebar</SheetTitle>
            <SheetDescription className="sr-only">
              Chat with AI about the selected question.
            </SheetDescription>
            <AskAiChatPanel
              question={question}
              selectedAnswer={selectedAnswer}
              questionNumber={questionNumber}
              onClose={() => setSheetOpen(false)}
              onMissingKey={() => {
                setShowInlineSetup(false);
                setSetupOpen(true);
              }}
            />
          </SheetContent>
        </Sheet>
      )}
    </>
  );
}
