import { useCallback, useEffect, useState } from 'react';
import { Download, Loader2, ShieldAlert, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { db } from '@/lib/offline/db';
import { downloadLocalDatabaseBackup } from '@/lib/offline/backup';
import {
  dismissBackupNudge,
  getBackupHealth,
  type BackupHealth,
} from '@/lib/offline/storageHealth';
import { toast } from 'sonner';

interface BackupNudgeBannerProps {
  className?: string;
}

export default function BackupNudgeBanner({ className = '' }: BackupNudgeBannerProps) {
  const [health, setHealth] = useState<BackupHealth | null>(null);
  const [saving, setSaving] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const totalAttempts = await db.attempts.count();
      setHealth(getBackupHealth(totalAttempts));
    } catch {
      setHealth(null);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const onUpdate = () => void refresh();
    window.addEventListener('squadprep:backup-updated', onUpdate);
    window.addEventListener('squadprep:data-restored', onUpdate);
    return () => {
      window.removeEventListener('squadprep:backup-updated', onUpdate);
      window.removeEventListener('squadprep:data-restored', onUpdate);
    };
  }, [refresh]);

  if (!health?.shouldNudge || !health.nudgeReason) return null;

  const handleSaveBackup = async () => {
    setSaving(true);
    try {
      const { filename, bytes } = await downloadLocalDatabaseBackup();
      const kb = Math.max(1, Math.round(bytes / 1024));
      toast.success(`Backup saved (${filename}, ${kb} KB). Your progress is safe!`);
    } catch (err) {
      console.error('Quick backup failed:', err);
      toast.error('Could not save backup file. Try again from Profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`rounded-xl border border-amber-500/35 bg-amber-500/5 px-4 py-3.5 flex flex-col sm:flex-row sm:items-center gap-3 ${className}`}
    >
      <div className="flex items-start gap-2.5 flex-1 min-w-0">
        <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">
            Back up your study progress
          </p>
          <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
            {health.nudgeReason} Save a quick <span className="font-mono text-foreground">.json</span> backup file so you never lose your scores if you clear browser data or switch phones.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          size="sm"
          onClick={handleSaveBackup}
          disabled={saving}
          className="gap-1.5"
        >
          {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
          Save Backup File
        </Button>
        <button
          type="button"
          onClick={() => dismissBackupNudge()}
          className="p-1.5 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted/60 transition-colors"
          title="Remind me in a few days"
          aria-label="Dismiss backup reminder"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
