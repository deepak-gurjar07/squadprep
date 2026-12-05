import { useState, useEffect } from 'react';
import { Download, CheckCircle2, Trash2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { generateQuiz } from '@/lib/quiz-utils';
import { saveOfflineQuiz, deleteOfflineQuiz, isQuizDownloaded, preCacheQuizImages } from '@/lib/offline-storage';
import { getSessionKey } from '@/lib/quiz-session';
import { QuizConfig } from '@/types/exam';
import { toast } from 'sonner';

interface OfflineDownloadButtonProps {
  config: QuizConfig;
  title: string;
  onStateChange?: () => void;
}

export default function OfflineDownloadButton({ config, title, onStateChange }: OfflineDownloadButtonProps) {
  const [isDownloaded, setIsDownloaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const sessionKey = getSessionKey(config);

  useEffect(() => {
    let active = true;
    isQuizDownloaded(config).then(downloaded => {
      if (active) setIsDownloaded(downloaded);
    });
    return () => { active = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionKey]);

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setLoading(true);
    try {
      // 1. Fetch questions from cloud / local packs
      const questions = await generateQuiz(config);
      if (!questions || questions.length === 0) {
        toast.error('Failed to download test: No questions found.');
        setLoading(false);
        return;
      }
      
      // 2. Pre-cache images in background
      await preCacheQuizImages(questions);

      // 3. Save to IndexedDB local offline store
      await saveOfflineQuiz(config, questions, title);
      
      setIsDownloaded(true);
      window.dispatchEvent(new Event('squadprep:storage-updated'));
      toast.success(`"${title}" downloaded for offline use.`);
      if (onStateChange) onStateChange();
    } catch (err: any) {
      console.error('Failed to download offline quiz:', err);
      toast.error('Failed to download offline quiz: ' + (err.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  const handleConfirmDelete = async () => {
    setConfirmOpen(false);
    setLoading(true);
    try {
      await deleteOfflineQuiz(config);
      setIsDownloaded(false);
      window.dispatchEvent(new Event('squadprep:storage-updated'));
      toast.success('Offline download removed.');
      if (onStateChange) onStateChange();
    } catch (err: any) {
      console.error('Failed to delete offline quiz:', err);
      toast.error('Failed to delete download.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <Button variant="outline" size="icon" className="h-9 w-9 shrink-0 cursor-not-allowed" disabled title="Working...">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
      </Button>
    );
  }

  if (isDownloaded) {
    return (
      <>
        <div className="flex items-center gap-0.5 shrink-0 bg-success/5 border border-success/20 rounded-md p-1 h-9 select-none">
          <div className="flex items-center justify-center h-7 w-7 text-success shrink-0" title="Offline Ready">
            <CheckCircle2 className="w-4 h-4 fill-success/10" />
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
            onClick={(e) => {
              e.stopPropagation();
              setConfirmOpen(true);
            }}
            title="Delete offline download"
            aria-label={`Remove ${title} from offline downloads`}
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>

        <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
          <AlertDialogContent onClick={(e) => e.stopPropagation()}>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove offline download?</AlertDialogTitle>
              <AlertDialogDescription>
                Remove &ldquo;{title}&rdquo; from offline downloads on this device? You can download it again anytime.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={handleConfirmDelete}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Remove
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className="h-9 w-9 shrink-0 text-muted-foreground hover:text-success hover:border-success/30"
      onClick={handleDownload}
      title="Download for offline use"
      aria-label={`Download ${title} for offline use`}
    >
      <Download className="w-4 h-4" />
    </Button>
  );
}
