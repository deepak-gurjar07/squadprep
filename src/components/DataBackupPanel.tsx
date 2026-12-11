import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Download,
  Upload,
  ShieldCheck,
  AlertTriangle,
  Database,
  CheckCircle2,
  Loader2,
  GitMerge,
  RefreshCw,
  HardDrive,
  Lock,
  Clock,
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
import { toast } from 'sonner';
import { db } from '@/lib/offline/db';
import {
  applyBackupImport,
  downloadLocalDatabaseBackup,
  previewBackupImport,
  type BackupImportPreview,
} from '@/lib/offline/backup';
import {
  formatRelativeBackupTime,
  formatStorageSize,
  getBackupHealth,
  getStorageHealth,
  requestPersistentStorage,
  type BackupHealth,
  type StorageHealth,
} from '@/lib/offline/storageHealth';
import { isMigrationGuideEnabled, openMigrationGuide } from '@/components/MigrationBanner';

interface DataBackupPanelProps {
  onRestored?: () => void;
  highlightImport?: boolean;
}

export default function DataBackupPanel({ onRestored, highlightImport = false }: DataBackupPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<BackupImportPreview | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [modalOpen, setModalOpen] = useState(false);
  const [storageHealth, setStorageHealth] = useState<StorageHealth | null>(null);
  const [backupHealth, setBackupHealth] = useState<BackupHealth | null>(null);
  const [protectingStorage, setProtectingStorage] = useState(false);

  const refreshHealth = useCallback(async () => {
    const [storage, attemptCount] = await Promise.all([
      getStorageHealth(),
      db.attempts.count().catch(() => 0),
    ]);
    setStorageHealth(storage);
    setBackupHealth(getBackupHealth(attemptCount));
  }, []);

  useEffect(() => {
    void refreshHealth();
    const onUpdate = () => void refreshHealth();
    window.addEventListener('squadprep:backup-updated', onUpdate);
    window.addEventListener('squadprep:storage-updated', onUpdate);
    window.addEventListener('squadprep:packs-updated', onUpdate);
    window.addEventListener('squadprep:data-restored', onUpdate);
    return () => {
      window.removeEventListener('squadprep:backup-updated', onUpdate);
      window.removeEventListener('squadprep:storage-updated', onUpdate);
      window.removeEventListener('squadprep:packs-updated', onUpdate);
      window.removeEventListener('squadprep:data-restored', onUpdate);
    };
  }, [refreshHealth]);

  const handleProtectStorage = async () => {
    setProtectingStorage(true);
    try {
      const granted = await requestPersistentStorage(true);
      await refreshHealth();
      if (granted) {
        toast.success('Device storage protected! Your browser will keep your study data safe.');
      } else {
        toast.info('Your browser manages storage automatically. Installing SquadPrep as an app also helps keep data protected.');
      }
    } finally {
      setProtectingStorage(false);
    }
  };

  const handleExport = async () => {
    setExporting(true);
    try {
      const { filename, bytes } = await downloadLocalDatabaseBackup();
      const kb = Math.max(1, Math.round(bytes / 1024));
      toast.success(`Saved backup ${filename} (${kb} KB).`);
    } catch (err) {
      console.error('Backup export failed:', err);
      toast.error('Failed to save backup file.');
    } finally {
      setExporting(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setSelectedFileName(file.name);
    try {
      const text = await file.text();
      const result = await previewBackupImport(text);
      setPreview(result);
      setRestoreMode('merge');
      setModalOpen(true);
    } catch (err) {
      console.error('Failed to inspect backup file:', err);
      toast.error('Could not read the selected backup file.');
    }
  };

  const handleConfirmRestore = async () => {
    if (!preview?.valid || !preview.parsed) return;
    setImporting(true);
    try {
      const summary = await applyBackupImport(preview.parsed, restoreMode);
      toast.success(
        restoreMode === 'merge'
          ? `Merged +${summary.attemptsAdded} new tests, ${summary.bookmarksMerged} bookmarks, and ${summary.draftsMerged} drafts.`
          : `Restored ${summary.attemptsAdded} tests, ${summary.bookmarksMerged} bookmarks, and ${summary.draftsMerged} drafts.`,
      );
      setModalOpen(false);
      setPreview(null);
      onRestored?.();
    } catch (err) {
      console.error('Restore failed:', err);
      toast.error('Restore failed. Your existing progress was not changed.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="border border-border rounded-xl p-6 bg-card shadow-sm">
      <div className="flex items-start gap-3 border-b border-border/50 pb-4 mb-5">
        <div className="w-10 h-10 rounded-full bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <Database className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <h2 className="text-lg font-semibold text-foreground">Backup &amp; Transfer Progress</h2>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            All your test history, scores, bookmarks, folders, flashcards, streak, and question drafts are saved privately on your device. Save a backup anytime or move your progress to another phone or laptop.
          </p>
        </div>
      </div>

      {highlightImport && (
        <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2.5 text-xs text-foreground leading-relaxed">
          Moving from the old SquadPrep? Select your exported <span className="font-mono">.json</span> file using <strong>Restore / Merge Backup</strong> below—your test history, bookmarks, folders, and streak will be merged safely.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Button onClick={handleExport} disabled={exporting} variant={highlightImport ? 'outline' : 'default'} className="gap-2">
          {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Save Backup File (.json)
        </Button>

        <Button
          type="button"
          variant={highlightImport ? 'default' : 'outline'}
          onClick={() => fileInputRef.current?.click()}
          className={`gap-2 ${highlightImport ? 'bg-cta text-cta-foreground hover:bg-cta/90 ring-2 ring-cta/30' : ''}`}
        >
          <Upload className="w-4 h-4" />
          Restore / Merge Backup
        </Button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="application/json,.json"
        className="hidden"
        onChange={handleFileChange}
      />

      <p className="text-[11px] text-muted-foreground mt-3 flex items-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-success shrink-0" />
        Backups are automatically verified for safety. Merging combines your devices without duplicating tests or bookmarks.
      </p>

      {/* Device Storage & Backup Health Strip */}
      <div className="mt-4 pt-4 border-t border-border/60 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <div className="min-w-0">
              <p className="text-[11px] text-muted-foreground">Last Backup</p>
              <p className="font-semibold text-foreground truncate">
                {formatRelativeBackupTime(backupHealth?.lastBackupAt ?? null)}
              </p>
            </div>
          </div>
          {backupHealth && backupHealth.newAttemptsSinceBackup > 0 && backupHealth.lastBackupAt && (
            <span className="text-[11px] text-muted-foreground shrink-0">
              +{backupHealth.newAttemptsSinceBackup} new
            </span>
          )}
        </div>

        <div className="rounded-lg border border-border/70 bg-muted/20 px-3 py-2.5 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <HardDrive className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] text-muted-foreground">Device Storage</p>
                <p className="font-semibold text-foreground truncate">
                  {storageHealth?.supported
                    ? `${formatStorageSize(storageHealth.usageBytes)} used`
                    : 'Saved in browser'}
                </p>
              </div>
            </div>
            {storageHealth?.persisted === true ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-success shrink-0">
                <Lock className="w-3 h-3" />
                Protected
              </span>
            ) : storageHealth?.persisted === false ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleProtectStorage}
                disabled={protectingStorage}
                className="h-6 px-2 text-[11px] gap-1 shrink-0"
              >
                {protectingStorage ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <Lock className="w-3 h-3" />
                )}
                Protect
              </Button>
            ) : null}
          </div>
          {storageHealth?.supported && storageHealth.quotaBytes > 0 && (
            <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-all"
                style={{ width: `${Math.max(2, Math.min(100, storageHealth.usagePercent))}%` }}
              />
            </div>
          )}
        </div>
      </div>

      {isMigrationGuideEnabled() && (
        <div className="mt-4 pt-3.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>Moving your history from the old SquadPrep account?</span>
          <button
            type="button"
            onClick={openMigrationGuide}
            className="font-medium text-primary hover:underline whitespace-nowrap"
          >
            View Migration Guide
          </button>
        </div>
      )}

      {/* Preview & Merge Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Review Backup Before Restoring</DialogTitle>
            <DialogDescription>
              Checking <span className="font-mono text-foreground">{selectedFileName}</span>
            </DialogDescription>
          </DialogHeader>

          {!preview ? null : !preview.valid ? (
            <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-destructive">Invalid backup file</p>
                <p className="text-muted-foreground mt-1">{preview.error}</p>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {/* Verification status */}
              <div
                className={`rounded-lg border p-3 flex items-center justify-between gap-2 text-xs ${
                  preview.checksumValid
                    ? 'border-success/30 bg-success/5 text-success'
                    : 'border-amber-500/30 bg-amber-500/5 text-amber-700 dark:text-amber-400'
                }`}
              >
                <span className="flex items-center gap-2 font-medium">
                  {preview.checksumValid ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  {preview.checksumValid
                    ? 'Backup file verified — safe to restore'
                    : 'File was edited manually (you can still restore it)'}
                </span>
                <span className="text-muted-foreground">
                  {preview.exportedAt ? new Date(preview.exportedAt).toLocaleDateString() : ''}
                </span>
              </div>

              {/* Diff Summary */}
              <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-2 text-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  {restoreMode === 'merge' ? 'What Will Be Added (Preview)' : 'Inside This Backup (Replaces Saved Progress)'}
                </p>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="flex justify-between rounded bg-background border border-border/60 px-2.5 py-2">
                    <span className="text-muted-foreground">Test Attempts</span>
                    <span className="font-semibold text-foreground">
                      {restoreMode === 'merge'
                        ? `+${preview.mergeDiff.attemptsToAdd} new (${preview.mergeDiff.attemptsSkipped} existing)`
                        : `${preview.incomingCounts.attempts} total`}
                    </span>
                  </div>
                  <div className="flex justify-between rounded bg-background border border-border/60 px-2.5 py-2">
                    <span className="text-muted-foreground">Bookmarks</span>
                    <span className="font-semibold text-foreground">
                      {restoreMode === 'merge'
                        ? `+${preview.mergeDiff.bookmarksToAdd} new · ${preview.mergeDiff.bookmarksToUpdate} upd`
                        : `${preview.incomingCounts.bookmarks} total`}
                    </span>
                  </div>
                  <div className="flex justify-between rounded bg-background border border-border/60 px-2.5 py-2">
                    <span className="text-muted-foreground">Folders</span>
                    <span className="font-semibold text-foreground">
                      {restoreMode === 'merge'
                        ? `+${preview.mergeDiff.foldersToAdd} new`
                        : `${preview.incomingCounts.bookmarkFolders} total`}
                    </span>
                  </div>
                  <div className="flex justify-between rounded bg-background border border-border/60 px-2.5 py-2">
                    <span className="text-muted-foreground">Recall Cards</span>
                    <span className="font-semibold text-foreground">
                      {restoreMode === 'merge'
                        ? `${preview.mergeDiff.recallCardsAfterMerge} after merge`
                        : `${preview.incomingCounts.recallCards} total`}
                    </span>
                  </div>
                  <div className="flex justify-between rounded bg-background border border-border/60 px-2.5 py-2">
                    <span className="text-muted-foreground">Local Drafts</span>
                    <span className="font-semibold text-foreground">
                      {restoreMode === 'merge'
                        ? `+${preview.mergeDiff.draftsToAdd} new · ${preview.mergeDiff.draftsToUpdate} upd`
                        : `${preview.incomingCounts.drafts} total`}
                    </span>
                  </div>
                  <div className="flex justify-between rounded bg-background border border-border/60 px-2.5 py-2">
                    <span className="text-muted-foreground">Streak Days</span>
                    <span className="font-semibold text-foreground">
                      {restoreMode === 'merge'
                        ? `+${preview.mergeDiff.streakDaysToAdd} days`
                        : `${preview.incomingCounts.streakDays} days`}
                    </span>
                  </div>
                </div>
              </div>

              {/* Mode Selector */}
              <div className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  How Should We Restore?
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRestoreMode('merge')}
                    className={`text-left rounded-lg border p-3 transition-colors ${
                      restoreMode === 'merge'
                        ? 'border-primary bg-primary/5'
                        : 'border-border hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <GitMerge className="w-4 h-4 text-primary" />
                      Merge with Existing Progress
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Recommended. Keeps everything on this device and only adds missing tests, bookmarks, and flashcards.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setRestoreMode('replace')}
                    className={`text-left rounded-lg border p-3 transition-colors ${
                      restoreMode === 'replace'
                        ? 'border-destructive bg-destructive/5'
                        : 'border-border hover:bg-muted/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                      <RefreshCw className="w-4 h-4 text-destructive" />
                      Replace Everything
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Replaces all tests, bookmarks, drafts, and flashcards on this device with the backup file.
                    </p>
                  </button>
                </div>

                {restoreMode === 'replace' && (
                  <div className="rounded-md border border-destructive/30 bg-destructive/5 p-3 flex items-center justify-between gap-3 text-xs">
                    <span className="text-muted-foreground">
                      Want a safety copy before replacing?
                    </span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs shrink-0"
                      onClick={handleExport}
                    >
                      Save Current Progress First
                    </Button>
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)} disabled={importing}>
              Cancel
            </Button>
            {preview?.valid && (
              <Button
                type="button"
                variant={restoreMode === 'replace' ? 'destructive' : 'default'}
                onClick={handleConfirmRestore}
                disabled={importing}
              >
                {importing ? (
                  <>
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                    Restoring...
                  </>
                ) : restoreMode === 'merge' ? (
                  'Merge Progress'
                ) : (
                  'Replace Saved Data'
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
