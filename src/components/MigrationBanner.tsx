import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowRightLeft,
  ExternalLink,
  HardDrive,
  Upload,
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

const DISMISS_KEY = 'squadprep_migration_banner_dismissed_v1';

function isBannerEnabledByEnv(): boolean {
  const raw = import.meta.env.VITE_MIGRATION_BANNER_ENABLED;
  if (typeof raw === 'string' && raw.trim().toLowerCase() === 'false') {
    return false;
  }
  return true;
}

function getLegacyExportUrl(): string | null {
  const raw = import.meta.env.VITE_LEGACY_EXPORT_URL;
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function MigrationBanner() {
  const enabled = isBannerEnabledByEnv();
  const legacyUrl = getLegacyExportUrl();

  const [dismissed, setDismissed] = useState<boolean>(() => {
    if (!enabled) return true;
    try {
      return localStorage.getItem(DISMISS_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [guideOpen, setGuideOpen] = useState(false);

  // Auto-dismiss once a user successfully restores/imports a backup file
  useEffect(() => {
    const onRestored = () => {
      setDismissed(true);
      try {
        localStorage.setItem(DISMISS_KEY, 'true');
      } catch {
        // ignore storage errors
      }
    };
    window.addEventListener('squadprep:data-restored', onRestored);
    return () => window.removeEventListener('squadprep:data-restored', onRestored);
  }, []);

  if (!enabled || dismissed) return null;

  const handleDismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, 'true');
    } catch {
      // ignore storage errors
    }
  };

  return (
    <>
      <div
        role="region"
        aria-label="Offline-first transition notice"
        className="border-b border-amber-500/30 bg-amber-500/10 dark:bg-amber-500/15"
      >
        <div className="container mx-auto px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs sm:text-sm">
          <div className="flex items-start sm:items-center gap-2.5 min-w-0">
            <ArrowRightLeft className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
            <p className="text-foreground leading-snug">
              <span className="font-semibold">SquadPrep is now offline-first — no login required.</span>{' '}
              <span className="text-muted-foreground">
                Returning from the old version? Move your history and bookmarks in 2 quick steps.
              </span>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0 pl-6 sm:pl-0">
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              className="px-2.5 py-1.5 rounded-md text-xs font-medium border border-amber-600/30 dark:border-amber-400/30 bg-background/80 text-foreground hover:bg-background transition-colors whitespace-nowrap shrink-0"
            >
              Migration Guide
            </button>

            <Link
              to="/profile?tab=backup&import=1"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md text-xs font-semibold bg-cta text-cta-foreground hover:bg-cta/90 transition-colors whitespace-nowrap shrink-0"
            >
              Import Backup
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>

            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Dismiss transition notice"
              className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/60 transition-colors shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <Dialog open={guideOpen} onOpenChange={setGuideOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Moving to Offline-First SquadPrep</DialogTitle>
            <DialogDescription>
              SquadPrep now stores your test history, bookmarks, streaks, and flashcards directly on your device—faster, private, and usable without an account.
            </DialogDescription>
          </DialogHeader>

          <ol className="space-y-4 py-1 text-sm">
            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                1
              </span>
              <div className="space-y-1.5 min-w-0">
                <p className="font-semibold text-foreground">Export your data from the old SquadPrep</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Sign in once on the legacy SquadPrep site and click <strong>Export My Data</strong> to download your <span className="font-mono text-foreground">squadprep-backup.json</span> file.
                </p>
                {legacyUrl && (
                  <a
                    href={legacyUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline pt-0.5"
                  >
                    Open Legacy Export Portal
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                )}
              </div>
            </li>

            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                2
              </span>
              <div className="space-y-1 min-w-0">
                <p className="font-semibold text-foreground">Import your backup file here</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Go to <strong>Profile → Backup &amp; Data</strong>, click <strong>Restore / Merge Backup</strong>, and pick the downloaded <span className="font-mono text-foreground">.json</span> file. Your attempts, bookmarks, folders, streak, and Recall cards merge automatically without duplicates.
                </p>
              </div>
            </li>

            <li className="flex items-start gap-3">
              <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                3
              </span>
              <div className="space-y-1 min-w-0">
                <p className="font-semibold text-foreground">Keep occasional local backups</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  New to SquadPrep? Skip straight to practicing—nothing to import. Whenever you switch phones or browsers, save a fresh backup file from your Profile page.
                </p>
              </div>
            </li>
          </ol>

          <div className="rounded-lg border border-border bg-muted/25 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-muted-foreground">
            <HardDrive className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Your data stays strictly in this browser on this domain. Avoid clearing site data without downloading a backup first.
            </p>
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button type="button" variant="outline" onClick={() => setGuideOpen(false)}>
              Close
            </Button>
            <Button asChild onClick={() => setGuideOpen(false)} className="gap-1.5 bg-cta text-cta-foreground hover:bg-cta/90">
              <Link to="/profile?tab=backup&import=1">
                <Upload className="w-4 h-4" />
                Go to Import Backup
              </Link>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
