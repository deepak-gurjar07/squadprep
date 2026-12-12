import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, KeyRound, Sparkles, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import ApiKeySetupGuide from '@/components/ai/ApiKeySetupGuide';
import {
  BYOK_CONFIG_EVENT,
  getByokConfig,
  isByokConfigured,
} from '@/lib/ai/byokClient';

const DISMISS_KEY = 'squadprep_ask_ai_feature_banner_dismissed_v1';

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === 'true';
  } catch {
    return false;
  }
}

function persistDismissed(): void {
  try {
    localStorage.setItem(DISMISS_KEY, 'true');
  } catch {
    // ignore storage errors
  }
}

export default function AskAiFeatureBanner() {
  const location = useLocation();
  const [dismissed, setDismissed] = useState<boolean>(() => readDismissed());
  const [configured, setConfigured] = useState<boolean>(() => isByokConfigured(getByokConfig()));
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    const sync = () => setConfigured(isByokConfigured(getByokConfig()));
    window.addEventListener(BYOK_CONFIG_EVENT, sync);
    return () => window.removeEventListener(BYOK_CONFIG_EVENT, sync);
  }, []);

  const handleDismiss = () => {
    setDismissed(true);
    persistDismissed();
  };

  // Hide once dismissed, or when already on Profile → AI Key setup
  const isOnAiSettings =
    location.pathname === '/profile' &&
    new URLSearchParams(location.search).get('tab') === 'ai';

  if (dismissed || isOnAiSettings) {
    return null;
  }

  return (
    <>
      <div
        role="region"
        aria-label="New feature: Ask AI Tutor"
        className="border-b border-primary/20 bg-primary/[0.06] dark:bg-primary/[0.12] text-foreground"
      >
        <div className="container mx-auto px-4 py-2.5 sm:py-3">
          <div className="flex items-start sm:items-center justify-between gap-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2.5 md:gap-4 flex-1 min-w-0">
              {/* Announcement copy */}
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <div className="w-7 h-7 rounded-lg bg-primary/15 text-primary flex items-center justify-center shrink-0 mt-0.5 sm:mt-0">
                  <Sparkles className="w-3.5 h-3.5" />
                </div>
                <p className="text-xs sm:text-[13px] leading-snug text-foreground/90 min-w-0">
                  <span className="font-semibold text-primary">New · Ask AI Tutor:</span>{' '}
                  {configured
                    ? 'Your AI key is ready—tap Ask AI inside any quiz explanation, Learn Mode, or Revision Vault to clear doubts instantly.'
                    : 'Stuck on a quiz explanation? Open the Ask AI chat right inside any question review using your own free personal API key.'}
                </p>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap items-center gap-2 pl-9 sm:pl-0 shrink-0">
                {configured ? (
                  <Link
                    to="/mistakes"
                    onClick={handleDismiss}
                    className="inline-flex items-center gap-1 h-7 px-3 rounded-md text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors whitespace-nowrap"
                  >
                    Try in Revision Vault
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </Link>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setGuideOpen(true)}
                      className="inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-xs font-medium border border-primary/25 bg-background/80 text-foreground hover:bg-background transition-colors whitespace-nowrap"
                    >
                      How it works
                    </button>
                    <Link
                      to="/profile?tab=ai"
                      className="inline-flex items-center gap-1 h-7 px-3 rounded-md text-xs font-semibold bg-primary text-primary-foreground hover:bg-primary/90 transition-colors whitespace-nowrap"
                    >
                      Set up Free Key
                      <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    </Link>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss Ask AI feature banner"
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-primary/10 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="max-w-lg max-h-[88vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-primary shrink-0" />
              Meet Ask AI — Your Question-Aware Study Tutor
            </DialogTitle>
            <DialogDescription>
              Tap <strong>Ask AI</strong> inside any explanation (Solutions, Learn Mode, Revision Vault, or Bookmarks) to clear doubts with the full question, options, and official solution already attached.
            </DialogDescription>
          </DialogHeader>

          <div className="rounded-lg border border-border bg-muted/20 p-3.5">
            <ApiKeySetupGuide compact />
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setGuideOpen(false)}>
              Close
            </Button>
            <Button
              asChild
              size="sm"
              onClick={() => setGuideOpen(false)}
              className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90"
            >
              <Link to="/profile?tab=ai">
                Add API Key in Profile
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
