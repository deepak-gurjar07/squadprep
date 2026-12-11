import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Download, HardDrive, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { downloadLocalDatabaseBackup } from '@/lib/offline/backup';
import {
  formatRelativeBackupTime,
  getBackupHealth,
  type BackupHealth,
} from '@/lib/offline/storageHealth';
import { isMigrationGuideEnabled, openMigrationGuide } from '@/components/MigrationBanner';

interface DashboardBackupNoteProps {
  totalAttempts: number;
}

export default function DashboardBackupNote({ totalAttempts }: DashboardBackupNoteProps) {
  const [exporting, setExporting] = useState(false);
  const [backupHealth, setBackupHealth] = useState<BackupHealth>(() =>
    getBackupHealth(totalAttempts),
  );
  const showMigrationLink = isMigrationGuideEnabled();

  useEffect(() => {
    setBackupHealth(getBackupHealth(totalAttempts));
  }, [totalAttempts]);

  useEffect(() => {
    const refresh = () => setBackupHealth(getBackupHealth(totalAttempts));
    window.addEventListener('squadprep:backup-updated', refresh);
    window.addEventListener('squadprep:data-restored', refresh);
    return () => {
      window.removeEventListener('squadprep:backup-updated', refresh);
      window.removeEventListener('squadprep:data-restored', refresh);
    };
  }, [totalAttempts]);

  const handleQuickExport = async () => {
    if (exporting) return;
    setExporting(true);
    try {
      const { filename, bytes } = await downloadLocalDatabaseBackup();
      const kb = Math.max(1, Math.round(bytes / 1024));
      toast.success(`Saved backup ${filename} (${kb} KB).`);
    } catch (err) {
      console.error('Quick backup export failed:', err);
      toast.error('Failed to save backup file.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <aside
      aria-label="Local backup reminder"
      className="mt-8 rounded-xl border border-border/70 bg-muted/25 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <HardDrive className="w-4 h-4 text-muted-foreground shrink-0 mt-0.5" />
        <div className="min-w-0 space-y-0.5">
          <p className="text-xs sm:text-sm text-foreground leading-snug">
            Your progress is saved only in this browser — export a{' '}
            <span className="font-mono text-[11px] sm:text-xs">.json</span> backup regularly so you never lose your history.
          </p>
          <p className="text-[11px] text-muted-foreground tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>Last backup: {formatRelativeBackupTime(backupHealth.lastBackupAt)}</span>
            {backupHealth.lastBackupAt && backupHealth.newAttemptsSinceBackup > 0 && (
              <>
                <span aria-hidden="true">·</span>
                <span>
                  +{backupHealth.newAttemptsSinceBackup} new{' '}
                  {backupHealth.newAttemptsSinceBackup === 1 ? 'test' : 'tests'} since then
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <Link to="/profile?tab=backup" className="text-primary hover:underline font-medium">
              Backup &amp; Import
            </Link>
            {showMigrationLink && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={openMigrationGuide}
                  className="text-primary hover:underline font-medium"
                >
                  Migration Guide
                </button>
              </>
            )}
          </p>
        </div>
      </div>

      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={handleQuickExport}
        disabled={exporting}
        className="h-8 px-3 text-xs gap-1.5 whitespace-nowrap shrink-0 self-start sm:self-center ml-6 sm:ml-0"
      >
        {exporting ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            Exporting…
          </>
        ) : (
          <>
            <Download className="w-3.5 h-3.5" />
            Export Backup
          </>
        )}
      </Button>
    </aside>
  );
}
