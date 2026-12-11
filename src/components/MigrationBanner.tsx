import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ArrowRightLeft,
  BookOpen,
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
const DEFAULT_LEGACY_URL = 'https://legacy-squadprep.vercel.app';
const OPEN_GUIDE_EVENT = 'squadprep:open-migration-guide';

export function isMigrationGuideEnabled(): boolean {
  const raw = import.meta.env.VITE_MIGRATION_BANNER_ENABLED;
  if (typeof raw === 'string' && raw.trim().toLowerCase() === 'false') {
    return false;
  }
  return true;
}

export function openMigrationGuide(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(OPEN_GUIDE_EVENT));
  }
}

function getLegacyExportUrl(): string {
  const raw = import.meta.env.VITE_LEGACY_EXPORT_URL;
  if (typeof raw !== 'string') return DEFAULT_LEGACY_URL;
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_LEGACY_URL;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export default function MigrationBanner() {
  const enabled = isMigrationGuideEnabled();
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

  // Auto-dismiss top banner once a user restores/imports a backup file
  useEffect(() => {
    const onRestored = () => {
      setDismissed(true);
      try {
        localStorage.setItem(DISMISS_KEY, 'true');
      } catch {
        // ignore storage errors
      }
    };
    const onOpenGuide = () => setGuideOpen(true);

    window.addEventListener('squadprep:data-restored', onRestored);
    window.addEventListener(OPEN_GUIDE_EVENT, onOpenGuide);
    return () => {
      window.removeEventListener('squadprep:data-restored', onRestored);
      window.removeEventListener(OPEN_GUIDE_EVENT, onOpenGuide);
    };
  }, []);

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
      {enabled && !dismissed && (
        <div
          role="region"
          aria-label="Offline-first transition notice"
          className="border-b-2 border-amber-400/80 dark:border-amber-500/50 bg-amber-100/95 dark:bg-amber-950/75 text-amber-950 dark:text-amber-50 shadow-sm"
        >
          <div className="container mx-auto px-4 py-4 sm:py-5">
            <div className="flex items-start justify-between gap-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 flex-1 min-w-0">
                {/* Message block */}
                <div className="flex items-start gap-3.5 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/20 dark:bg-amber-400/20 border border-amber-600/25 dark:border-amber-400/30 flex items-center justify-center shrink-0 mt-0.5">
                    <ArrowRightLeft className="w-5 h-5 text-amber-900 dark:text-amber-300" />
                  </div>

                  <div className="min-w-0 space-y-1">
                    <p className="text-sm sm:text-base font-bold leading-snug text-amber-950 dark:text-amber-50">
                      Important Update: SquadPrep is now 100% offline-first — no login required
                    </p>
                    <p className="text-xs sm:text-sm leading-relaxed text-amber-900/90 dark:text-amber-100/85">
                      Had an account on the old SquadPrep? Export your test history, bookmarks, and streaks from{' '}
                      <a
                        href={legacyUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold underline underline-offset-2 hover:text-amber-950 dark:hover:text-white inline-flex items-center gap-0.5"
                      >
                        legacy-squadprep.vercel.app
                        <ExternalLink className="w-3 h-3 inline shrink-0" />
                      </a>{' '}
                      before <strong className="font-semibold text-amber-950 dark:text-white">31 Dec 2026</strong> and import them here in 1 click.
                    </p>
                  </div>
                </div>

                {/* Action controls */}
                <div className="flex flex-wrap items-center gap-2.5 pl-13 lg:pl-0 shrink-0">
                  <button
                    type="button"
                    onClick={() => setGuideOpen(true)}
                    className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-md text-xs sm:text-sm font-semibold border border-amber-900/25 dark:border-amber-300/30 bg-white/80 dark:bg-amber-900/50 text-amber-950 dark:text-amber-50 hover:bg-white dark:hover:bg-amber-900/80 transition-colors whitespace-nowrap shrink-0"
                  >
                    <BookOpen className="w-4 h-4 shrink-0" />
                    Migration Guide
                  </button>

                  <Link
                    to="/profile?tab=backup&import=1"
                    className="inline-flex items-center gap-1.5 h-9 px-4 rounded-md text-xs sm:text-sm font-semibold bg-amber-950 text-amber-50 hover:bg-amber-900 dark:bg-amber-400 dark:text-amber-950 dark:hover:bg-amber-300 shadow-sm transition-colors whitespace-nowrap shrink-0"
                  >
                    Import Backup
                    <ArrowRight className="w-4 h-4 shrink-0" />
                  </Link>
                </div>
              </div>

              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Dismiss transition notice"
                className="p-1.5 rounded-md text-amber-900/75 dark:text-amber-200/75 hover:text-amber-950 dark:hover:text-white hover:bg-amber-950/10 dark:hover:bg-white/10 transition-colors shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Always mounted so Footer, Profile, and Dashboard can reopen the guide even after banner dismissal */}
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
                <p className="font-semibold text-foreground">Export your data from the old SquadPrep (before 31 Dec 2026)</p>
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Sign in once on the legacy SquadPrep site and click <strong>Export My Data</strong> to download your <span className="font-mono text-foreground">squadprep-backup.json</span> file.
                </p>
                <a
                  href={legacyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline pt-0.5"
                >
                  Open Legacy Export Portal
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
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
