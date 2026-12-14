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
import VaultAiCoachPanel from '@/components/ai/VaultAiCoachPanel';
import {
  BYOK_CONFIG_EVENT,
  getByokConfig,
  isByokConfigured,
} from '@/lib/ai/byokClient';
import type { VaultCoachFocus } from '@/lib/ai/vaultCoachContext';
import type { MistakeCategory, VaultItem } from '@/lib/mistakes/mistakeVault';
import type { ExamType } from '@/types/exam';

interface VaultAiCoachButtonProps {
  allCategoryItems: VaultItem[];
  examFilter: 'ALL' | ExamType;
  category: MistakeCategory;
  timeThresholdSec: number;
  hideFixed: boolean;
  subjectFilter: string;
  topicFilter: string;
  disabled?: boolean;
  onApplyFocusToVault?: (focus: VaultCoachFocus) => void;
}

export default function VaultAiCoachButton({
  allCategoryItems,
  examFilter,
  category,
  timeThresholdSec,
  hideFixed,
  subjectFilter,
  topicFilter,
  disabled = false,
  onApplyFocusToVault,
}: VaultAiCoachButtonProps) {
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

  const handleOpen = () => {
    const latest = getByokConfig();
    setByokConfig(latest);
    if (isByokConfigured(latest)) {
      setSheetOpen(true);
    } else {
      setShowInlineSetup(false);
      setSetupOpen(true);
    }
  };

  const focusHint =
    topicFilter !== 'ALL'
      ? topicFilter
      : subjectFilter !== 'ALL'
        ? subjectFilter
        : null;

  return (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={disabled || allCategoryItems.length === 0}
        onClick={handleOpen}
        title={
          focusHint
            ? `Open AI Coach focused on ${focusHint}`
            : 'Open AI Coach — pick a subject or topic to analyze mistake patterns'
        }
        className="gap-1.5 border-primary/35 bg-background text-primary hover:bg-primary/10 hover:text-primary"
      >
        <Sparkles className="w-3.5 h-3.5 shrink-0" />
        AI Coach
      </Button>

      {/* Missing API Key Setup Dialog (same BYOK flow as per-question Ask AI) */}
      <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
        <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
              Add Your API Key to Use Vault AI Coach
            </DialogTitle>
            <DialogDescription>
              Vault AI Coach analyzes your mistakes inside a single topic or subject so you can fix bigger conceptual gaps. It runs privately in your browser using your own free API key.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-foreground">
            <AlertTriangle className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              No AI API key is saved on this device yet. Follow the 1-minute guide below to add a free Google Gemini or Groq key and unlock Vault AI Coach.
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
                  setSheetOpen(true);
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

      {/* Right-hand Slide-Over Drawer for Vault AI Coach */}
      <Sheet open={sheetOpen && configured} onOpenChange={setSheetOpen}>
        <SheetContent
          side="right"
          className="w-full max-w-full sm:max-w-[28rem] lg:max-w-[30rem] p-0 gap-0 flex flex-col border-l border-border overflow-hidden [&>button:last-child]:hidden"
        >
          <SheetTitle className="sr-only">Revision Vault AI Coach</SheetTitle>
          <SheetDescription className="sr-only">
            Focused AI coaching on a single subject or topic from your Revision Vault.
          </SheetDescription>
          {sheetOpen && configured && (
            <VaultAiCoachPanel
              allCategoryItems={allCategoryItems}
              examFilter={examFilter}
              category={category}
              timeThresholdSec={timeThresholdSec}
              hideFixed={hideFixed}
              initialSubjectFilter={subjectFilter}
              initialTopicFilter={topicFilter}
              onClose={() => setSheetOpen(false)}
              onMissingKey={() => {
                setShowInlineSetup(false);
                setSetupOpen(true);
              }}
              onApplyFocusToVault={onApplyFocusToVault}
            />
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
