import { useRef, useState } from 'react';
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
import {
  applyBackupImport,
  downloadLocalDatabaseBackup,
  previewBackupImport,
  type BackupImportPreview,
} from '@/lib/offline/backup';

interface DataBackupPanelProps {
  onRestored?: () => void;
}

export default function DataBackupPanel({ onRestored }: DataBackupPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [preview, setPreview] = useState<BackupImportPreview | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const [restoreMode, setRestoreMode] = useState<'merge' | 'replace'>('merge');
  const [modalOpen, setModalOpen] = useState(false);

  const handleExport = async () => {
    setExporting(true);
    try {
      const { filename, bytes } = await downloadLocalDatabaseBackup();
      const kb = Math.max(1, Math.round(bytes / 1024));
      toast.success(`Exported ${filename} (${kb} KB).`);
    } catch (err) {
      console.error('Backup export failed:', err);
      toast.error('Failed to export local database.');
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
          ? `Merged +${summary.attemptsAdded} attempts, ${summary.bookmarksMerged} bookmarks, and ${summary.draftsMerged} drafts.`
          : `Restored ${summary.attemptsAdded} attempts, ${summary.bookmarksMerged} bookmarks, and ${summary.draftsMerged} drafts.`,
      );
      setModalOpen(false);
      setPreview(null);
      onRestored?.();
    } catch (err) {
      console.error('Restore failed:', err);
      toast.error('Restore failed. Your existing local data was not modified.');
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
          <h2 className="text-lg font-semibold text-foreground">Local Data &amp; Manual Backup</h2>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            All your exam history, analytics, bookmarks, folders, FSRS Recall flashcards, streak, and draft questions live 100% locally in your browser&apos;s IndexedDB. Export a backup anytime or smart-merge across devices.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Button onClick={handleExport} disabled={exporting} className="gap-2">
          {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          Export Local Database (.json)
        </Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => fileInputRef.current?.click()}
          className="gap-2"
        >
          <Upload className="w-4 h-4" />
          Import / Smart-Merge Backup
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
        Exports include a SHA-256 integrity checksum. Smart Merge deduplicates attempts, bookmarks, and Recall cards automatically.
      </p>

      {/* Dry-Run Preview & Merge Dialog */}
      <Dialog open={modalOpen} onOpenChange={setModalOpen}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Import Backup Preview</DialogTitle>
            <DialogDescription>
              Inspecting <span className="font-mono text-foreground">{selectedFileName}</span>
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
              {/* Checksum status */}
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
                    ? 'SHA-256 checksum verified'
                    : 'Checksum missing or file was edited manually'}
                </span>
                <span className="text-muted-foreground">
                  {preview.exportedAt ? new Date(preview.exportedAt).toLocaleDateString() : ''}
                </span>
              </div>

              {/* Diff Summary */}
              <div className="rounded-lg border border-border bg-muted/20 p-4 space-y-2 text-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  {restoreMode === 'merge' ? 'Smart Merge Dry-Run Diff' : 'Incoming File Contents (Replace All)'}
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
                  Import Strategy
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
                      Smart Merge
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Recommended. Keeps all local records and adds missing items from the backup.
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
                      Replace All
                    </div>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      Overwrites current device attempts, bookmarks, drafts, and Recall cards.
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
                      Backup Current First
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
                    Applying...
                  </>
                ) : restoreMode === 'merge' ? (
                  'Apply Smart Merge'
                ) : (
                  'Replace Local Data'
                )}
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
